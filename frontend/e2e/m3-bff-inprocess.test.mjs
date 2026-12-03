import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import module from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const srcDir = path.join(frontendDir, 'src');

// Register Node ESM hooks so @/* aliases and next/server resolve cleanly in-process
module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/server') {
      return nextResolve('next/server.js', context);
    }
    if (specifier === 'next/cache') {
      return nextResolve('next/cache.js', context);
    }
    if (specifier.startsWith('@/')) {
      const rel = specifier.slice(2);
      const candidates = [
        path.join(srcDir, `${rel}.ts`),
        path.join(srcDir, `${rel}.tsx`),
        path.join(srcDir, rel, 'index.ts'),
      ];
      for (const cand of candidates) {
        try {
          return nextResolve(pathToFileURL(cand).href, context);
        } catch {
          // Try next extension
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const { NextRequest } = await import('next/server.js');
const { proxy } = await import('../src/proxy.ts');
const sessionRoute = await import('../src/app/api/auth/session/route.ts');
const loginRoute = await import('../src/app/api/auth/login/route.ts');
const mfaRoute = await import('../src/app/api/auth/mfa/verify/route.ts');
const refreshRoute = await import('../src/app/api/auth/refresh/route.ts');
const logoutRoute = await import('../src/app/api/auth/logout/route.ts');
const proxyRoute = await import('../src/app/api/proxy/[...path]/route.ts');
const analytics = await import('../src/lib/analytics.ts');

const TEST_SECRET = 'm3-inprocess-test-jwt-secret-32bytes!';

function signJwt(payload, secret = TEST_SECRET, alg = 'HS256') {
  const header = Buffer.from(JSON.stringify({ alg, typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  if (alg === 'none') {
    return `${header}.${body}.sig`;
  }
  const sig = crypto
    .createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token) {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const expected = crypto
    .createHmac('sha256', Buffer.from(TEST_SECRET, 'utf8'))
    .update(`${parts[0]}.${parts[1]}`)
    .digest();
  const actual = Buffer.from(parts[2], 'base64url');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return null;
  }
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (typeof payload.exp !== 'number' || payload.exp <= Math.floor(Date.now() / 1000)) {
    return null;
  }
  return payload;
}

function createMockBackendFetch() {
  const state = {
    activeRefreshTokens: new Set(),
    revokedAccessTokens: new Set(),
    refreshCalls: 0,
    refreshConflicts: 0,
    logoutPayloads: [],
    forceOneUpstream401ForToken: null,
    retriedMultipartVerified: false,
  };

  const issuePair = (email = 'admin@grupoaaa.com', role = 'ADMIN') => {
    const now = Math.floor(Date.now() / 1000);
    const accessToken = signJwt({
      sub: 'user-1',
      email,
      role,
      token_type: 'access',
      iat: now,
      exp: now + 3600,
      jti: crypto.randomUUID(),
    });
    const refreshToken = `rt_${crypto.randomUUID()}`;
    state.activeRefreshTokens.add(refreshToken);
    return { accessToken, refreshToken, tokenType: 'Bearer', expiresIn: 3600 };
  };

  const mockFetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = (init.method || 'GET').toUpperCase();
    const headers = new Headers(init.headers || undefined);
    const authHeader = headers.get('authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';

    const jsonRes = (status, data) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    if (method === 'POST' && url.pathname === '/api/v1/auth/login') {
      const body = JSON.parse(String(init.body || '{}'));
      if (body.email === 'admin@grupoaaa.com' && body.password === 'ValidPass123!') {
        return jsonRes(200, issuePair(body.email));
      }
      if (body.email === 'mfa@grupoaaa.com' && body.password === 'ValidPass123!') {
        const now = Math.floor(Date.now() / 1000);
        const mfaToken = signJwt({
          sub: 'user-mfa',
          email: body.email,
          role: 'ADMIN',
          token_type: 'mfa',
          iat: now,
          exp: now + 300,
        });
        return jsonRes(200, { mfaRequired: true, mfaToken });
      }
      return jsonRes(401, { detail: 'Credenciales inválidas' });
    }

    if (method === 'POST' && url.pathname === '/api/v1/auth/mfa/verify') {
      const body = JSON.parse(String(init.body || '{}'));
      const claims = body.mfaToken ? verifyJwt(body.mfaToken) : null;
      if (!claims || claims.token_type !== 'mfa' || body.code !== '123456') {
        return jsonRes(401, { detail: 'Código MFA inválido o expirado' });
      }
      return jsonRes(200, issuePair(claims.email));
    }

    if (method === 'POST' && url.pathname === '/api/v1/auth/refresh') {
      const body = JSON.parse(String(init.body || '{}'));
      const rt = body.refreshToken || '';
      if (!rt || !state.activeRefreshTokens.has(rt)) {
        state.refreshConflicts++;
        return jsonRes(401, { detail: 'Refresh token inválido o revocado' });
      }
      state.activeRefreshTokens.delete(rt);
      state.refreshCalls++;
      return jsonRes(200, issuePair());
    }

    if (method === 'POST' && url.pathname === '/api/v1/auth/logout') {
      const body = JSON.parse(String(init.body || '{}'));
      state.logoutPayloads.push(body);
      if (body.refreshToken) state.activeRefreshTokens.delete(body.refreshToken);
      return new Response(null, { status: 204 });
    }

    if (method === 'GET' && url.pathname === '/api/v1/auth/me') {
      return jsonRes(404, { detail: 'Not found' });
    }

    const claims = bearer && !state.revokedAccessTokens.has(bearer) ? verifyJwt(bearer) : null;
    if (!claims || claims.token_type !== 'access') {
      return jsonRes(401, { detail: 'No autorizado' });
    }

    if (state.forceOneUpstream401ForToken && bearer === state.forceOneUpstream401ForToken) {
      return jsonRes(401, { detail: 'Token revocado en backend' });
    }

    if (method === 'GET' && url.pathname === '/api/v1/admin/mfa/status') {
      return jsonRes(200, { enabled: false });
    }

    if (method === 'GET' && url.pathname === '/api/v1/admin/dashboard/stats') {
      return jsonRes(200, { activeProjects: 2, availableLots: 18, newLeads: 3, soldLots: 12 });
    }

    if (method === 'GET' && url.pathname === '/api/v1/admin/leads') {
      return jsonRes(200, { content: [{ id: 'lead-1', fullName: 'Ana Pérez', status: 'NEW' }] });
    }

    if (method === 'DELETE' && url.pathname.startsWith('/api/v1/admin/projects/')) {
      return new Response(null, { status: 204 });
    }

    if (method === 'POST' && url.pathname === '/api/v1/admin/media') {
      const ct = headers.get('content-type') || '';
      if (!ct.startsWith('multipart/form-data;')) {
        return jsonRes(400, { detail: 'Expected multipart' });
      }
      const buf = Buffer.from(init.body);
      const text = buf.toString('utf8');
      if (!text.includes('brochure.pdf')) {
        return jsonRes(400, { detail: 'Missing file in body' });
      }
      state.retriedMultipartVerified = true;
      return jsonRes(201, {
        id: 'media-1',
        originalName: 'brochure.pdf',
        url: 'https://xvderakdvfvmnuczamla.supabase.co/storage/v1/object/public/media/brochure.pdf',
      });
    }

    return jsonRes(404, { detail: 'Unhandled' });
  };

  return { state, mockFetch };
}

function getSetCookiesMap(response) {
  const map = new Map();
  const raw = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  for (const header of raw) {
    const [pair, ...attrs] = header.split(';').map((s) => s.trim());
    const eqIdx = pair.indexOf('=');
    const name = pair.slice(0, eqIdx);
    const value = pair.slice(eqIdx + 1);
    map.set(name, { value, raw: header, attrs: attrs.map((a) => a.toLowerCase()) });
  }
  return map;
}

test('F8/F9: proxy.ts rejects unauthenticated, forged, expired, wrong-type, and non-admin tokens', async () => {
  const prevApi = process.env.API_INTERNAL_URL;
  const prevSecret = process.env.JWT_SECRET;
  const prevFetch = globalThis.fetch;

  const { state, mockFetch } = createMockBackendFetch();
  globalThis.fetch = mockFetch;
  process.env.API_INTERNAL_URL = 'http://mock-backend.internal/api/v1';
  delete process.env.JWT_SECRET;

  try {
    // 1. Unauthenticated /admin/leads -> 307 to /portal-asesores?next=%2Fadmin%2Fleads
    const unauthReq = new NextRequest('http://localhost:3000/admin/leads?tab=new');
    const unauthRes = await proxy(unauthReq);
    assert.equal(unauthRes.status, 307);
    const loc = unauthRes.headers.get('location');
    assert.ok(loc?.includes('/portal-asesores?next=%2Fadmin%2Fleads%3Ftab%3Dnew'));
    assert.equal(unauthRes.headers.get('cache-control'), 'no-store');
    assert.equal(unauthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(unauthRes.headers.get('x-frame-options'), 'SAMEORIGIN');

    // 2. Forged JWT (backend verification rejects with 401 -> redirect)
    const now = Math.floor(Date.now() / 1000);
    const forged = signJwt(
      { sub: '1', email: 'a@b.com', role: 'ADMIN', token_type: 'access', exp: now + 3600 },
      'wrong-secret'
    );
    const forgedRes = await proxy(
      new NextRequest('http://localhost:3000/admin', {
        headers: { cookie: `aaa_access_token=${forged}` },
      })
    );
    assert.equal(forgedRes.status, 307);

    // 3. With JWT_SECRET configured: alg=none, wrong role, mfa token_type, expired -> all rejected
    process.env.JWT_SECRET = TEST_SECRET;
    const tokensToReject = [
      signJwt({ sub: '1', email: 'a@b.com', role: 'ADMIN', token_type: 'access', exp: now + 3600 }, TEST_SECRET, 'none'),
      signJwt({ sub: '1', email: 'a@b.com', role: 'CUSTOMER', token_type: 'access', exp: now + 3600 }),
      signJwt({ sub: '1', email: 'a@b.com', role: 'ADMIN', token_type: 'mfa', exp: now + 3600 }),
      signJwt({ sub: '1', email: 'a@b.com', role: 'ADMIN', token_type: 'access', exp: now - 10 }),
    ];
    for (const bad of tokensToReject) {
      const r = await proxy(
        new NextRequest('http://localhost:3000/admin', {
          headers: { cookie: `aaa_access_token=${bad}` },
        })
      );
      assert.equal(r.status, 307);
    }

    // 4. Valid HMAC JWT passes when backend confirms active session
    const valid = signJwt({ sub: '1', email: 'a@b.com', role: 'ADMIN', token_type: 'access', exp: now + 3600 });
    const okRes = await proxy(
      new NextRequest('http://localhost:3000/admin', {
        headers: { cookie: `aaa_access_token=${valid}` },
      })
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('cache-control'), 'no-store');

    // 5. M3 Hardening: Even with JWT_SECRET configured, backend-revoked token (e.g. tokenVersion bump) is rejected
    state.revokedAccessTokens.add(valid);
    const revokedRes = await proxy(
      new NextRequest('http://localhost:3000/admin', {
        headers: { cookie: `aaa_access_token=${valid}` },
      })
    );
    assert.equal(revokedRes.status, 307);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevApi === undefined) delete process.env.API_INTERNAL_URL;
    else process.env.API_INTERNAL_URL = prevApi;
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('F8: Full BFF login, MFA, CSRF, concurrent Promise.all refresh rotation, multipart retry, 204 DELETE, and logout', async () => {
  const prevApi = process.env.API_INTERNAL_URL;
  const prevSecret = process.env.JWT_SECRET;
  const prevFetch = globalThis.fetch;

  const { state, mockFetch } = createMockBackendFetch();
  globalThis.fetch = mockFetch;
  process.env.API_INTERNAL_URL = 'http://mock-backend.internal/api/v1';
  delete process.env.JWT_SECRET;

  try {
    // 1. Prime CSRF via GET /api/auth/session
    const sessRes1 = await sessionRoute.GET(new NextRequest('http://localhost:3000/api/auth/session'));
    const sessJson1 = await sessRes1.json();
    assert.equal(sessJson1.authenticated, false);
    assert.ok(sessJson1.csrfToken && sessJson1.csrfToken.length >= 32);
    const csrfToken = sessJson1.csrfToken;

    // 2. CSRF rejection checks (missing header, cross-origin, null origin)
    const noCsrfRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000', cookie: `aaa_csrf_token=${csrfToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'admin@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    assert.equal(noCsrfRes.status, 403);

    const crossOriginRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          origin: 'https://attacker.example',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'admin@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    assert.equal(crossOriginRes.status, 403);

    // 3. MFA 2-step flow: login sets HttpOnly aaa_mfa_token without leaking token in body
    const mfaStartRes = await loginRoute.POST(
      new NextRequest('https://aaa-s-a-s.onrender.com/api/auth/login', {
        method: 'POST',
        headers: {
          origin: 'https://aaa-s-a-s.onrender.com',
          'x-forwarded-proto': 'https',
          'x-forwarded-host': 'aaa-s-a-s.onrender.com',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'mfa@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    assert.equal(mfaStartRes.status, 200);
    const mfaStartJson = await mfaStartRes.json();
    assert.deepEqual(mfaStartJson, { mfaRequired: true });
    const mfaStartCookies = getSetCookiesMap(mfaStartRes);
    const mfaCookie = mfaStartCookies.get('aaa_mfa_token');
    assert.ok(mfaCookie?.value);
    assert.ok(mfaCookie.attrs.includes('httponly'));
    assert.ok(mfaCookie.attrs.includes('secure'));
    assert.ok(mfaCookie.attrs.includes('path=/api/auth'));

    // Complete MFA step 2
    const mfaVerifyRes = await mfaRoute.POST(
      new NextRequest('https://aaa-s-a-s.onrender.com/api/auth/mfa/verify', {
        method: 'POST',
        headers: {
          origin: 'https://aaa-s-a-s.onrender.com',
          'x-forwarded-proto': 'https',
          'x-forwarded-host': 'aaa-s-a-s.onrender.com',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}; aaa_mfa_token=${mfaCookie.value}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ code: '123456' }),
      })
    );
    assert.equal(mfaVerifyRes.status, 200);
    const mfaVerifyJson = await mfaVerifyRes.json();
    assert.equal(mfaVerifyJson.mfaRequired, false);
    assert.equal(mfaVerifyJson.user.email, 'mfa@grupoaaa.com');
    const sessionCookies = getSetCookiesMap(mfaVerifyRes);
    const accessCookie = sessionCookies.get('aaa_access_token');
    const refreshCookie = sessionCookies.get('aaa_refresh_token');
    assert.ok(accessCookie?.attrs.includes('httponly'));
    assert.ok(accessCookie?.attrs.includes('path=/'));
    assert.ok(refreshCookie?.attrs.includes('httponly'));
    assert.ok(refreshCookie?.attrs.includes('path=/api'));
    assert.equal(sessionCookies.get('aaa_mfa_token')?.value, '');

    // 4. Concurrent Promise.all with expired/revoked access token -> single refresh rotation
    state.forceOneUpstream401ForToken = accessCookie.value;
    const cookieHeader = `aaa_access_token=${accessCookie.value}; aaa_refresh_token=${refreshCookie.value}; aaa_csrf_token=${csrfToken}`;
    const [statsRes, leadsRes] = await Promise.all([
      proxyRoute.GET(
        new NextRequest('http://localhost:3000/api/proxy/admin/dashboard/stats', {
          headers: { cookie: cookieHeader },
        }),
        { params: Promise.resolve({ path: ['admin', 'dashboard', 'stats'] }) }
      ),
      proxyRoute.GET(
        new NextRequest('http://localhost:3000/api/proxy/admin/leads?page=0&size=10', {
          headers: { cookie: cookieHeader },
        }),
        { params: Promise.resolve({ path: ['admin', 'leads'] }) }
      ),
    ]);
    assert.equal(statsRes.status, 200);
    assert.equal(leadsRes.status, 200);
    assert.equal(state.refreshCalls, 1);
    assert.equal(state.refreshConflicts, 0);

    const rotatedCookies = getSetCookiesMap(statsRes);
    const newAccess = rotatedCookies.get('aaa_access_token').value;
    const newRefresh = rotatedCookies.get('aaa_refresh_token').value;
    assert.notEqual(newAccess, accessCookie.value);
    assert.notEqual(newRefresh, refreshCookie.value);

    // 5. Proxy path traversal / non-allowlisted target rejected with 403
    const traversalRes = await proxyRoute.GET(
      new NextRequest('http://localhost:3000/api/proxy/public/leads', {
        headers: { cookie: `aaa_access_token=${newAccess}` },
      }),
      { params: Promise.resolve({ path: ['public', 'leads'] }) }
    );
    assert.equal(traversalRes.status, 403);

    // 6. Proxy 204 No Content DELETE
    const delRes = await proxyRoute.DELETE(
      new NextRequest('http://localhost:3000/api/proxy/admin/projects/proj-1', {
        method: 'DELETE',
        headers: {
          origin: 'http://localhost:3000',
          'x-csrf-token': csrfToken,
          cookie: `aaa_access_token=${newAccess}; aaa_refresh_token=${newRefresh}; aaa_csrf_token=${csrfToken}`,
        },
      }),
      { params: Promise.resolve({ path: ['admin', 'projects', 'proj-1'] }) }
    );
    assert.equal(delRes.status, 204);

    // 7. Multipart/form-data upload + 401 retry buffering
    state.forceOneUpstream401ForToken = newAccess;
    const fd = new FormData();
    fd.append('file', new File(['%PDF-1.4 sample'], 'brochure.pdf', { type: 'application/pdf' }));
    fd.append('mediaType', 'BROCHURE');
    const uploadReq = new NextRequest('http://localhost:3000/api/proxy/admin/media', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'x-csrf-token': csrfToken,
        cookie: `aaa_access_token=${newAccess}; aaa_refresh_token=${newRefresh}; aaa_csrf_token=${csrfToken}`,
      },
      body: fd,
    });
    const uploadRes = await proxyRoute.POST(uploadReq, {
      params: Promise.resolve({ path: ['admin', 'media'] }),
    });
    assert.equal(uploadRes.status, 201);
    assert.equal(state.retriedMultipartVerified, true);
    const uploadCookies = getSetCookiesMap(uploadRes);
    const finalAccess = uploadCookies.get('aaa_access_token').value;
    const finalRefresh = uploadCookies.get('aaa_refresh_token').value;

    // 8. Logout revokes refresh token on backend and clears all cookies
    const logoutRes = await logoutRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/logout', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'x-csrf-token': csrfToken,
          cookie: `aaa_access_token=${finalAccess}; aaa_refresh_token=${finalRefresh}; aaa_csrf_token=${csrfToken}`,
        },
      })
    );
    assert.equal(logoutRes.status, 204);
    assert.equal(state.logoutPayloads.length, 1);
    assert.equal(state.logoutPayloads[0].refreshToken, finalRefresh);
    const clearedCookies = getSetCookiesMap(logoutRes);
    assert.equal(clearedCookies.get('aaa_access_token')?.value, '');
    assert.equal(clearedCookies.get('aaa_refresh_token')?.value, '');

    // 9. Revoked refresh token cannot refresh via /api/auth/refresh or /api/auth/session
    const failedRefresh = await refreshRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/refresh', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'x-csrf-token': csrfToken,
          cookie: `aaa_refresh_token=${finalRefresh}; aaa_csrf_token=${csrfToken}`,
        },
      })
    );
    assert.equal(failedRefresh.status, 401);

    const silentSess = await sessionRoute.GET(
      new NextRequest('http://localhost:3000/api/auth/session', {
        headers: { cookie: `aaa_refresh_token=${finalRefresh}; aaa_csrf_token=${csrfToken}` },
      })
    );
    const silentJson = await silentSess.json();
    assert.equal(silentJson.authenticated, false);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevApi === undefined) delete process.env.API_INTERNAL_URL;
    else process.env.API_INTERNAL_URL = prevApi;
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('F10: next.config.ts CSP is environment-aware and excludes unsafe-eval/localhost in production', async () => {
  const originalEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    const prodConfig = (await import(`../next.config.ts?env=prod-${Date.now()}`)).default;
    const prodHeaders = await prodConfig.headers();
    const prodCsp = prodHeaders[0].headers.find((h) => h.key === 'Content-Security-Policy').value;

    assert.ok(!prodCsp.includes("'unsafe-eval'"));
    assert.ok(!prodCsp.includes('http://localhost:8080'));
    assert.ok(prodCsp.includes("object-src 'none'"));
    assert.ok(prodCsp.includes("frame-ancestors 'self'"));
    assert.ok(prodCsp.includes('upgrade-insecure-requests;'));
    assert.ok(prodCsp.includes('https://www.googletagmanager.com'));
    assert.ok(prodCsp.includes('https://*.google-analytics.com'));
    assert.ok(prodCsp.includes('https://*.supabase.co'));
    assert.ok(prodCsp.includes('https://www.transparenttextures.com'));

    process.env.NODE_ENV = 'development';
    const devConfig = (await import(`../next.config.ts?env=dev-${Date.now()}`)).default;
    const devHeaders = await devConfig.headers();
    const devCsp = devHeaders[0].headers.find((h) => h.key === 'Content-Security-Policy').value;

    assert.ok(devCsp.includes("'unsafe-eval'"));
    assert.ok(devCsp.includes('http://localhost:8080'));
    assert.ok(!devCsp.includes('upgrade-insecure-requests'));
  } finally {
    process.env.NODE_ENV = originalEnv;
  }
});

test('F10: analytics.ts gates pageview and events on explicit accepted consent and non-admin paths', () => {
  const store = new Map();
  const events = [];
  const gtagCalls = [];
  const prevWindow = globalThis.window;

  globalThis.window = {
    location: { pathname: '/', href: 'http://localhost:3000/' },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    dispatchEvent: (ev) => events.push(ev),
    gtag: (...args) => gtagCalls.push(args),
  };
  globalThis.document = { title: 'Grupo AAA' };

  try {
    // 1. Missing consent -> blocked
    assert.equal(analytics.getCookieConsent(), null);
    assert.equal(analytics.hasAnalyticsConsent(), false);
    analytics.pageview('/');
    analytics.trackWhatsAppClick('hero');
    assert.equal(gtagCalls.length, 0);

    // 2. Legacy 'true' does NOT count as explicit opt-in
    store.set('cookie_consent', 'true');
    assert.equal(analytics.getCookieConsent(), null);
    assert.equal(analytics.hasAnalyticsConsent(), false);

    // 3. Rejected -> blocked
    analytics.setCookieConsent('rejected');
    assert.equal(analytics.getCookieConsent(), 'rejected');
    assert.equal(events.at(-1)?.type, analytics.CONSENT_CHANGE_EVENT);
    analytics.pageview('/');
    assert.equal(gtagCalls.length, 0);

    // 4. Excluded routes (/admin, /portal-asesores, /login) -> blocked even if accepted
    analytics.setCookieConsent('accepted');
    assert.equal(analytics.hasAnalyticsConsent(), true);
    for (const p of ['/admin', '/admin/leads', '/portal-asesores', '/login']) {
      assert.equal(analytics.isAnalyticsExcludedPath(p), true);
      globalThis.window.location.pathname = p;
      analytics.pageview(p);
      analytics.trackEvent('test_event');
    }
    assert.equal(gtagCalls.length, 0);
  } finally {
    globalThis.window = prevWindow;
    delete globalThis.document;
  }
});

test('F8 regression (Challenge 1): post-logout purges pre-rotation refresh grace cache (with or without access cookie)', async () => {
  const prevApi = process.env.API_INTERNAL_URL;
  const prevSecret = process.env.JWT_SECRET;
  const prevFetch = globalThis.fetch;

  const { mockFetch } = createMockBackendFetch();
  globalThis.fetch = mockFetch;
  process.env.API_INTERNAL_URL = 'http://mock-backend.internal/api/v1';
  delete process.env.JWT_SECRET;

  try {
    const sessRes = await sessionRoute.GET(new NextRequest('http://localhost:3000/api/auth/session'));
    const { csrfToken } = await sessRes.json();

    // Case A: login -> refresh1 -> refresh2 -> logout with refresh2 only -> replay refresh1 must fail
    const loginRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'admin@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    assert.equal(loginRes.status, 200);
    const loginCookies = getSetCookiesMap(loginRes);
    const refresh1 = loginCookies.get('aaa_refresh_token').value;

    const refreshRes = await refreshRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/refresh', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'x-csrf-token': csrfToken,
          cookie: `aaa_refresh_token=${refresh1}; aaa_csrf_token=${csrfToken}`,
        },
      })
    );
    assert.equal(refreshRes.status, 200);
    const refresh2 = getSetCookiesMap(refreshRes).get('aaa_refresh_token').value;
    assert.notEqual(refresh2, refresh1);

    // Logout passing ONLY refresh2 (no access cookie) — must still purge sha256(refresh1) via userId linkage
    const logoutRes = await logoutRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/logout', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'x-csrf-token': csrfToken,
          cookie: `aaa_refresh_token=${refresh2}; aaa_csrf_token=${csrfToken}`,
        },
      })
    );
    assert.equal(logoutRes.status, 204);

    // Immediate replay of refresh1 to /api/auth/session & /api/auth/refresh must NOT resurrect session
    const replaySess = await sessionRoute.GET(
      new NextRequest('http://localhost:3000/api/auth/session', {
        headers: { cookie: `aaa_refresh_token=${refresh1}; aaa_csrf_token=${csrfToken}` },
      })
    );
    assert.equal((await replaySess.json()).authenticated, false);

    const replayRefresh = await refreshRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/refresh', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'x-csrf-token': csrfToken,
          cookie: `aaa_refresh_token=${refresh1}; aaa_csrf_token=${csrfToken}`,
        },
      })
    );
    assert.equal(replayRefresh.status, 401);

    // Case B: logout with expired accessToken and NO refreshToken still purges user's grace entries
    const loginRes2 = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'admin@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    const rA = getSetCookiesMap(loginRes2).get('aaa_refresh_token').value;
    const refRes2 = await refreshRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/refresh', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'x-csrf-token': csrfToken,
          cookie: `aaa_refresh_token=${rA}; aaa_csrf_token=${csrfToken}`,
        },
      })
    );
    assert.equal(refRes2.status, 200);

    const expiredAccess = signJwt({
      sub: 'user-1',
      email: 'admin@grupoaaa.com',
      role: 'ADMIN',
      token_type: 'access',
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    const logoutExpiredOnly = await logoutRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/logout', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'x-csrf-token': csrfToken,
          cookie: `aaa_access_token=${expiredAccess}; aaa_csrf_token=${csrfToken}`,
        },
      })
    );
    assert.equal(logoutExpiredOnly.status, 204);

    const replayAfterExpiredLogout = await sessionRoute.GET(
      new NextRequest('http://localhost:3000/api/auth/session', {
        headers: { cookie: `aaa_refresh_token=${rA}; aaa_csrf_token=${csrfToken}` },
      })
    );
    assert.equal((await replayAfterExpiredLogout.json()).authenticated, false);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevApi === undefined) delete process.env.API_INTERNAL_URL;
    else process.env.API_INTERNAL_URL = prevApi;
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('F8 regression (Challenge 2): proxy rejects matrix-parameter ..; segments and special characters with 403', async () => {
  const now = Math.floor(Date.now() / 1000);
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;

  try {
    const valid = signJwt({
      sub: 'user-1',
      email: 'admin@grupoaaa.com',
      role: 'ADMIN',
      token_type: 'access',
      exp: now + 3600,
    });

    const blockedSegments = [
      ['admin', '..;jsessionid=1', 'auth', 'login'],
      ['admin', '..foo', 'leads'],
      ['admin', 'leads;matrix=1'],
      ['admin', 'leads$1'],
    ];

    for (const segments of blockedSegments) {
      const res = await proxyRoute.GET(
        new NextRequest(`http://localhost:3000/api/proxy/${segments.join('/')}`, {
          headers: { cookie: `aaa_access_token=${valid}` },
        }),
        { params: Promise.resolve({ path: segments }) }
      );
      assert.equal(res.status, 403, `Expected 403 for segments ${JSON.stringify(segments)}`);
    }
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('F8 regression (Challenge 3): CSRF rejects X-Forwarded-Host spoofing and comma-separated chains', async () => {
  const prevApi = process.env.API_INTERNAL_URL;
  const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const prevFetch = globalThis.fetch;

  const { mockFetch } = createMockBackendFetch();
  globalThis.fetch = mockFetch;
  process.env.API_INTERNAL_URL = 'http://mock-backend.internal/api/v1';
  delete process.env.NEXT_PUBLIC_SITE_URL;

  try {
    const sessRes = await sessionRoute.GET(new NextRequest('http://localhost:3000/api/auth/session'));
    const { csrfToken } = await sessRes.json();

    // 1. Comma-separated X-Forwarded-Host chain with evil.com first -> 403
    const chainedRes = await loginRoute.POST(
      new NextRequest('https://aaa-s-a-s.onrender.com/api/auth/login', {
        method: 'POST',
        headers: {
          origin: 'https://evil.com',
          'x-forwarded-proto': 'https',
          'x-forwarded-host': 'evil.com, aaa-s-a-s.onrender.com',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'admin@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    assert.equal(chainedRes.status, 403);

    // 2. Single-value X-Forwarded-Host ignored when Host is non-internal -> 403
    const nonInternalHostRes = await loginRoute.POST(
      new NextRequest('https://aaa-s-a-s.onrender.com/api/auth/login', {
        method: 'POST',
        headers: {
          origin: 'https://evil.com',
          host: 'aaa-s-a-s.onrender.com',
          'x-forwarded-proto': 'https',
          'x-forwarded-host': 'evil.com',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'admin@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    assert.equal(nonInternalHostRes.status, 403);

    // 3. When NEXT_PUBLIC_SITE_URL is configured, X-Forwarded-Host is never trusted -> 403
    process.env.NEXT_PUBLIC_SITE_URL = 'https://aaa-s-a-s.onrender.com';
    const siteUrlRes = await loginRoute.POST(
      new NextRequest('http://0.0.0.0:10000/api/auth/login', {
        method: 'POST',
        headers: {
          origin: 'https://evil.com',
          host: '0.0.0.0:10000',
          'x-forwarded-proto': 'https',
          'x-forwarded-host': 'evil.com',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'admin@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    assert.equal(siteUrlRes.status, 403);

    // 4. Legitimate Render proxy without NEXT_PUBLIC_SITE_URL (internal bind host :10000 + single X-Forwarded-Host) -> 200
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const validRenderProxyRes = await loginRoute.POST(
      new NextRequest('http://0.0.0.0:10000/api/auth/login', {
        method: 'POST',
        headers: {
          origin: 'https://aaa-s-a-s.onrender.com',
          host: '0.0.0.0:10000',
          'x-forwarded-proto': 'https',
          'x-forwarded-host': 'aaa-s-a-s.onrender.com',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'admin@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    assert.equal(validRenderProxyRes.status, 200);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevApi === undefined) delete process.env.API_INTERNAL_URL;
    else process.env.API_INTERNAL_URL = prevApi;
    if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
  }
});

test('F10 regression: resolveApiOrigin() rejects non-HTTP(S) schemes and localhost in production CSP', async () => {
  const originalEnv = process.env.NODE_ENV;
  const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;
  try {
    process.env.NODE_ENV = 'production';

    process.env.NEXT_PUBLIC_API_URL = 'javascript:alert(1)';
    const jsConfig = (await import(`../next.config.ts?env=js-${Date.now()}`)).default;
    const jsCsp = (await jsConfig.headers())[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
    assert.ok(!jsCsp.includes(' null '));
    assert.ok(!jsCsp.includes('javascript:'));

    process.env.NEXT_PUBLIC_API_URL = 'http://localhost:8080/api/v1';
    const localConfig = (await import(`../next.config.ts?env=local-${Date.now()}`)).default;
    const localCsp = (await localConfig.headers())[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
    assert.ok(!localCsp.includes('http://localhost:8080'));
    assert.ok(!localCsp.includes('http://127.0.0.1:8080'));

    process.env.NEXT_PUBLIC_API_URL = 'https://api.grupoaaa.example/api/v1';
    const validConfig = (await import(`../next.config.ts?env=valid-${Date.now()}`)).default;
    const validCsp = (await validConfig.headers())[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
    assert.ok(validCsp.includes('https://api.grupoaaa.example'));
  } finally {
    process.env.NODE_ENV = originalEnv;
    if (originalApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
  }
});

test('F8 regression (Challenger Host): configured NEXT_PUBLIC_SITE_URL rejects arbitrary Host header and prod localhost origins', async () => {
  const prevApi = process.env.API_INTERNAL_URL;
  const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevFetch = globalThis.fetch;

  const { mockFetch } = createMockBackendFetch();
  globalThis.fetch = mockFetch;
  process.env.API_INTERNAL_URL = 'http://mock-backend.internal/api/v1';
  process.env.NEXT_PUBLIC_SITE_URL = 'https://aaa-s-a-s.onrender.com';

  try {
    const sessRes = await sessionRoute.GET(new NextRequest('http://localhost:3000/api/auth/session'));
    const { csrfToken } = await sessRes.json();

    // 1. Spoofed Host: evil.com + Origin: https://evil.com -> 403 even in non-production
    process.env.NODE_ENV = 'test';
    const evilHostTestRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          host: 'evil.com',
          origin: 'https://evil.com',
          'x-forwarded-proto': 'https',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'admin@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    assert.equal(evilHostTestRes.status, 403);

    // 2. In production with NEXT_PUBLIC_SITE_URL set, localhost origin is ALSO rejected -> 403
    process.env.NODE_ENV = 'production';
    const prodLocalhostRes = await loginRoute.POST(
      new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'admin@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    assert.equal(prodLocalhostRes.status, 403);

    // 3. In production with NEXT_PUBLIC_SITE_URL set, configured origin succeeds even with internal bind Host -> 200
    const prodValidSiteRes = await loginRoute.POST(
      new NextRequest('http://0.0.0.0:10000/api/auth/login', {
        method: 'POST',
        headers: {
          host: '0.0.0.0:10000',
          origin: 'https://aaa-s-a-s.onrender.com',
          'x-csrf-token': csrfToken,
          cookie: `aaa_csrf_token=${csrfToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'admin@grupoaaa.com', password: 'ValidPass123!' }),
      })
    );
    assert.equal(prodValidSiteRes.status, 200);
  } finally {
    globalThis.fetch = prevFetch;
    process.env.NODE_ENV = prevNodeEnv;
    if (prevApi === undefined) delete process.env.API_INTERNAL_URL;
    else process.env.API_INTERNAL_URL = prevApi;
    if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
  }
});
