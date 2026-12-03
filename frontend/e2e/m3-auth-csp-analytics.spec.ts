import { test, expect, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';

const TEST_JWT_SECRET = 'm3-test-jwt-secret-at-least-32-bytes-long!';

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function signJwt(payload: Record<string, unknown>, secret = TEST_JWT_SECRET): string {
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64Url(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token: string, secret = TEST_JWT_SECRET): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const expected = crypto
    .createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(`${parts[0]}.${parts[1]}`)
    .digest();
  const actual = Buffer.from(parts[2], 'base64url');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>;
    if (typeof payload.exp !== 'number' || payload.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        const port = addr.port;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error('Could not resolve free port')));
      }
    });
  });
}

async function waitForHttpReady(url: string, timeoutMs = 25000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError = '';
  while (Date.now() < deadline) {
    try {
      const status = await new Promise<number>((resolve, reject) => {
        const req = http.get(url, (res) => {
          res.resume();
          resolve(res.statusCode || 500);
        });
        req.on('error', reject);
        req.setTimeout(2000, () => req.destroy(new Error('timeout')));
      });
      if (status < 500) return;
      lastError = `HTTP ${status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url} (last error: ${lastError})`);
}

interface MockBackendState {
  activeRefreshTokens: Set<string>;
  revokedRefreshTokens: Set<string>;
  revokedAccessTokens: Set<string>;
  refreshCalls: number;
  refreshConflicts: number;
  logoutPayloads: Array<{ refreshToken?: string }>;
  forceNextStatsAndLeads401Once: boolean;
  rejected401TokensOnNextStats: Set<string>;
}

function createMockBackendServer() {
  const state: MockBackendState = {
    activeRefreshTokens: new Set(),
    revokedRefreshTokens: new Set(),
    revokedAccessTokens: new Set(),
    refreshCalls: 0,
    refreshConflicts: 0,
    logoutPayloads: [],
    forceNextStatsAndLeads401Once: false,
    rejected401TokensOnNextStats: new Set(),
  };

  const issuePair = (email: string, role = 'ADMIN') => {
    const now = Math.floor(Date.now() / 1000);
    const accessToken = signJwt({
      sub: '00000000-0000-0000-0000-000000000001',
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

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const rawBody = Buffer.concat(chunks);

    const sendJson = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    const getBearer = () => {
      const auth = req.headers.authorization || '';
      return auth.startsWith('Bearer ') ? auth.slice(7) : '';
    };

    const requireValidAccess = () => {
      const token = getBearer();
      if (!token || state.revokedAccessTokens.has(token)) return null;
      const claims = verifyJwt(token);
      if (!claims || claims.token_type !== 'access') return null;
      return { token, claims };
    };

    if (req.method === 'POST' && reqUrl.pathname === '/api/v1/auth/login') {
      const parsed = JSON.parse(rawBody.toString('utf8')) as {
        email?: string;
        password?: string;
      };
      if (parsed.email === 'admin@grupoaaa.com' && parsed.password === 'ValidPass123!') {
        return sendJson(200, issuePair(parsed.email));
      }
      if (parsed.email === 'mfa@grupoaaa.com' && parsed.password === 'ValidPass123!') {
        const now = Math.floor(Date.now() / 1000);
        const mfaToken = signJwt({
          sub: '00000000-0000-0000-0000-000000000002',
          email: parsed.email,
          role: 'ADMIN',
          token_type: 'mfa',
          iat: now,
          exp: now + 300,
        });
        return sendJson(200, { mfaRequired: true, mfaToken });
      }
      return sendJson(401, { detail: 'Credenciales inválidas' });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/v1/auth/mfa/verify') {
      const parsed = JSON.parse(rawBody.toString('utf8')) as {
        mfaToken?: string;
        code?: string;
      };
      const claims = parsed.mfaToken ? verifyJwt(parsed.mfaToken) : null;
      if (!claims || claims.token_type !== 'mfa' || parsed.code !== '123456') {
        return sendJson(401, { detail: 'Código MFA inválido o expirado' });
      }
      return sendJson(200, issuePair(String(claims.email || 'mfa@grupoaaa.com')));
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/v1/auth/refresh') {
      const parsed = JSON.parse(rawBody.toString('utf8')) as { refreshToken?: string };
      const rt = parsed.refreshToken || '';
      if (!rt || !state.activeRefreshTokens.has(rt)) {
        state.refreshConflicts++;
        return sendJson(401, { detail: 'Refresh token inválido o revocado' });
      }
      state.activeRefreshTokens.delete(rt);
      state.revokedRefreshTokens.add(rt);
      state.refreshCalls++;
      return sendJson(200, issuePair('admin@grupoaaa.com'));
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/v1/auth/logout') {
      const parsed = JSON.parse(rawBody.toString('utf8')) as { refreshToken?: string };
      state.logoutPayloads.push(parsed);
      if (parsed.refreshToken) {
        state.activeRefreshTokens.delete(parsed.refreshToken);
        state.revokedRefreshTokens.add(parsed.refreshToken);
      }
      res.writeHead(204);
      return res.end();
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/admin/mfa/status') {
      const auth = requireValidAccess();
      if (!auth) return sendJson(401, { detail: 'No autorizado' });
      return sendJson(200, { enabled: false });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/admin/dashboard/stats') {
      const auth = requireValidAccess();
      if (!auth) return sendJson(401, { detail: 'No autorizado' });
      if (state.forceNextStatsAndLeads401Once) {
        // Reject this access token once; retries with the newly issued token must succeed.
        state.forceNextStatsAndLeads401Once = false;
        state.rejected401TokensOnNextStats.add(auth.token);
        state.revokedAccessTokens.add(auth.token);
        return sendJson(401, { detail: 'Token expirado simulado' });
      }
      return sendJson(200, {
        activeProjects: 2,
        availableLots: 18,
        newLeads: 3,
        soldLots: 12,
      });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/admin/leads') {
      const auth = requireValidAccess();
      if (!auth) return sendJson(401, { detail: 'No autorizado' });
      if (state.forceNextStatsAndLeads401Once && state.rejected401TokensOnNextStats.has(auth.token)) {
        return sendJson(401, { detail: 'Token expirado simulado' });
      }
      if (state.forceNextStatsAndLeads401Once) {
        state.forceNextStatsAndLeads401Once = false;
      }
      return sendJson(200, {
        content: [
          {
            id: 'lead-1',
            fullName: 'María Gómez',
            email: 'maria@example.com',
            phone: '3001112233',
            status: 'NEW',
            createdAt: '2026-12-01T00:00:00Z',
            projectName: 'Corales del Viento',
          },
        ],
      });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/admin/projects') {
      const auth = requireValidAccess();
      if (!auth) return sendJson(401, { detail: 'No autorizado' });
      return sendJson(200, {
        content: [
          {
            id: 'proj-1',
            name: 'Corales del Viento',
            slug: 'corales-del-viento',
            status: 'EN_PLANOS',
            published: true,
          },
        ],
      });
    }

    if (req.method === 'DELETE' && reqUrl.pathname.startsWith('/api/v1/admin/projects/')) {
      const auth = requireValidAccess();
      if (!auth) return sendJson(401, { detail: 'No autorizado' });
      res.writeHead(204);
      return res.end();
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/v1/admin/media') {
      const auth = requireValidAccess();
      if (!auth) return sendJson(401, { detail: 'No autorizado' });
      const contentType = req.headers['content-type'] || '';
      if (!contentType.startsWith('multipart/form-data;')) {
        return sendJson(400, { detail: 'Expected multipart/form-data' });
      }
      const bodyStr = rawBody.toString('utf8');
      if (!bodyStr.includes('test-upload.pdf')) {
        return sendJson(400, { detail: 'Missing uploaded file in multipart body' });
      }
      return sendJson(201, {
        id: 'media-1',
        url: 'https://xvderakdvfvmnuczamla.supabase.co/storage/v1/object/public/media/test-upload.pdf',
        originalName: 'test-upload.pdf',
        contentType: 'application/pdf',
        fileSize: rawBody.byteLength,
        mediaType: 'BROCHURE',
        displayOrder: 0,
        entityType: 'PROJECT',
        entityId: 'proj-1',
      });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/public/company') {
      return sendJson(200, {
        company: {
          id: 'c1000000-0000-0000-0000-000000000001',
          name: 'GRUPO AAA S.A.S.',
          contactEmail: 'aaagrupo.med@gmail.com',
          contactPhone: '+57 312 238 4172',
          whatsappNumber: '573122384172',
          whatsappMessage: 'Hola',
          heroTitle: 'Vive el lujo en tu lugar ideal',
          heroSubtitle: 'Proyectos costeros',
          heroVideoUrl: '/videos/hero-background.mp4',
        },
        team: [],
      });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/public/projects/featured') {
      return sendJson(200, []);
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/public/projects') {
      return sendJson(200, { content: [] });
    }

    return sendJson(404, { detail: `Unhandled mock route ${req.method} ${reqUrl.pathname}` });
  });

  return { server, state };
}

test.describe.serial('Milestone M3 — BFF Auth, Cookies, CSRF, Proxy, CSP & GA4 Consent', () => {
  let mockServer: http.Server;
  let mockState: MockBackendState;
  let nextProcess: ChildProcess;
  let baseUrl: string;

  test.beforeAll(async () => {
    test.setTimeout(60000);
    const mock = createMockBackendServer();
    mockServer = mock.server;
    mockState = mock.state;

    await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
    const mockAddress = mockServer.address();
    if (!mockAddress || typeof mockAddress !== 'object') {
      throw new Error('Failed to bind mock backend server');
    }
    const mockPort = mockAddress.port;
    const nextPort = await getFreePort();
    baseUrl = `http://127.0.0.1:${nextPort}`;

    const frontendDir = path.resolve(__dirname, '..');
    const nextBin = path.resolve(frontendDir, 'node_modules/next/dist/bin/next');
    nextProcess = spawn(
      process.execPath,
      [nextBin, 'start', '-p', String(nextPort), '-H', '127.0.0.1'],
      {
        cwd: frontendDir,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          API_INTERNAL_URL: `http://127.0.0.1:${mockPort}/api/v1`,
          NEXT_PUBLIC_API_URL: `http://127.0.0.1:${mockPort}/api/v1`,
          NEXT_PUBLIC_SITE_URL: baseUrl,
        },
        stdio: 'pipe',
      }
    );

    let nextLogs = '';
    nextProcess.stdout?.on('data', (d) => {
      nextLogs += d.toString();
    });
    nextProcess.stderr?.on('data', (d) => {
      nextLogs += d.toString();
    });

    try {
      await waitForHttpReady(`${baseUrl}/portal-asesores`, 30000);
    } catch (err) {
      throw new Error(`Next server failed to start: ${String(err)}\nLogs:\n${nextLogs}`);
    }
  });

  test.afterAll(async () => {
    if (nextProcess && !nextProcess.killed) {
      nextProcess.kill('SIGTERM');
    }
    if (mockServer) {
      await new Promise<void>((resolve) => mockServer.close(() => resolve()));
    }
  });

  async function loginViaUi(page: Page, email: string, password: string) {
    await page.goto(`${baseUrl}/portal-asesores`);
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', password);
    await page.click('button[type="submit"]');
  }

  test('1. Unauthenticated /admin and /admin/leads redirect to /portal-asesores without loops or spinner lock', async ({ page }) => {
    const adminRes = await page.request.get(`${baseUrl}/admin`, { maxRedirects: 0 });
    expect(adminRes.status()).toBe(307);
    expect(adminRes.headers()['location']).toContain('/portal-asesores');

    await page.goto(`${baseUrl}/admin/leads`);
    await expect(page).toHaveURL(/\/portal-asesores\?next=%2Fadmin%2Fleads/);
    await expect(page.locator('h1')).toContainText('Portal Asesores');
  });

  test('2. Forged or invalid aaa_access_token is rejected by proxy.ts and /api/proxy/*', async ({ context, page }) => {
    const forgedJwt = signJwt(
      {
        sub: 'attacker',
        email: 'attacker@evil.com',
        role: 'SUPER_ADMIN',
        token_type: 'access',
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      'wrong-signing-secret-that-fails-backend-verification'
    );

    await context.addCookies([
      {
        name: 'aaa_access_token',
        value: forgedJwt,
        url: baseUrl,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);

    const res = await page.request.get(`${baseUrl}/admin`, { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers()['location']).toContain('/portal-asesores');

    const proxyRes = await page.request.get(`${baseUrl}/api/proxy/admin/leads`);
    expect(proxyRes.status()).toBe(401);
  });

  test('3. Login sets HttpOnly cookies (aaa_access_token & aaa_refresh_token) and exposes zero tokens to JS', async ({ context, page }) => {
    await loginViaUi(page, 'admin@grupoaaa.com', 'ValidPass123!');
    await page.waitForURL(`${baseUrl}/admin`);
    await expect(page.locator('h1')).toContainText('Dashboard General');

    const lsToken = await page.evaluate(() => localStorage.getItem('admin_token'));
    expect(lsToken).toBeNull();

    const docCookies = await page.evaluate(() => document.cookie);
    expect(docCookies).not.toContain('aaa_access_token');
    expect(docCookies).not.toContain('aaa_refresh_token');
    expect(docCookies).not.toContain('auth_token');
    expect(docCookies).toContain('aaa_csrf_token=');

    const browserCookies = await context.cookies();
    const accessCookie = browserCookies.find((c) => c.name === 'aaa_access_token');
    const refreshCookie = browserCookies.find((c) => c.name === 'aaa_refresh_token');
    const csrfCookie = browserCookies.find((c) => c.name === 'aaa_csrf_token');

    expect(accessCookie?.httpOnly).toBe(true);
    expect(accessCookie?.path).toBe('/');
    expect(refreshCookie?.httpOnly).toBe(true);
    expect(refreshCookie?.path).toBe('/api');
    expect(csrfCookie?.httpOnly).toBe(false);
  });

  test('4. MFA 2-step flow uses HttpOnly aaa_mfa_token and never exposes mfaToken to client', async ({ context, page }) => {
    await loginViaUi(page, 'mfa@grupoaaa.com', 'ValidPass123!');
    await expect(page.locator('h2')).toContainText('Verificación de Seguridad');

    const mfaCookies = await context.cookies(`${baseUrl}/api/auth`);
    const mfaCookie = mfaCookies.find((c) => c.name === 'aaa_mfa_token');
    expect(mfaCookie?.httpOnly).toBe(true);

    const htmlAndStorage = await page.evaluate(() => ({
      html: document.body.innerHTML,
      lsKeys: Object.keys(localStorage),
      docCookie: document.cookie,
    }));
    expect(htmlAndStorage.lsKeys).not.toContain('admin_token');
    expect(htmlAndStorage.docCookie).not.toContain('aaa_mfa_token');
    expect(htmlAndStorage.html).not.toContain(mfaCookie?.value || 'impossible-sentinel');

    const inputs = page.locator('input[inputmode="numeric"]');
    for (let i = 0; i < 6; i++) {
      await inputs.nth(i).fill(String(i + 1));
    }
    await page.click('button[type="submit"]');
    await page.waitForURL(`${baseUrl}/admin`);
    await expect(page.locator('h1')).toContainText('Dashboard General');
  });

  test('5. CSRF validation rejects missing X-CSRF-Token or cross-site Origin with 403', async ({ page }) => {
    await loginViaUi(page, 'admin@grupoaaa.com', 'ValidPass123!');
    await page.waitForURL(`${baseUrl}/admin`);

    const missingCsrfStatus = await page.evaluate(async () => {
      const r = await fetch('/api/proxy/admin/projects/proj-1', {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      return r.status;
    });
    expect(missingCsrfStatus).toBe(403);

    const cookies = await page.context().cookies();
    const csrfToken = cookies.find((c) => c.name === 'aaa_csrf_token')?.value || '';
    const crossOriginRes = await page.request.post(`${baseUrl}/api/auth/logout`, {
      headers: {
        Origin: 'https://evil.example.com',
        'X-CSRF-Token': csrfToken,
      },
    });
    expect(crossOriginRes.status()).toBe(403);
  });

  test('6. Concurrent Promise.all requests on /admin with expired access token perform single refresh rotation', async ({ page }) => {
    await loginViaUi(page, 'admin@grupoaaa.com', 'ValidPass123!');
    await page.waitForURL(`${baseUrl}/admin`);

    const beforeRefreshes = mockState.refreshCalls;
    const beforeConflicts = mockState.refreshConflicts;
    mockState.forceNextStatsAndLeads401Once = true;

    const results = await page.evaluate(async () => {
      const [statsRes, leadsRes] = await Promise.all([
        fetch('/api/proxy/admin/dashboard/stats', { credentials: 'same-origin' }),
        fetch('/api/proxy/admin/leads?page=0&size=10', { credentials: 'same-origin' }),
      ]);
      return {
        statsStatus: statsRes.status,
        leadsStatus: leadsRes.status,
      };
    });

    expect(results.statsStatus).toBe(200);
    expect(results.leadsStatus).toBe(200);
    expect(mockState.refreshCalls).toBe(beforeRefreshes + 1);
    expect(mockState.refreshConflicts).toBe(beforeConflicts);
  });

  test('7. Proxy forwards 204 No Content DELETE and multipart/form-data upload cleanly', async ({ page }) => {
    await loginViaUi(page, 'admin@grupoaaa.com', 'ValidPass123!');
    await page.waitForURL(`${baseUrl}/admin`);

    const outcome = await page.evaluate(async () => {
      const csrfMatch = document.cookie.match(/(?:^|;\s*)aaa_csrf_token=([^;]+)/);
      const csrf = csrfMatch ? decodeURIComponent(csrfMatch[1]) : '';

      const delRes = await fetch('/api/proxy/admin/projects/proj-1', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': csrf },
      });

      const fd = new FormData();
      fd.append('file', new File(['%PDF-1.4 test'], 'test-upload.pdf', { type: 'application/pdf' }));
      fd.append('mediaType', 'BROCHURE');
      fd.append('entityType', 'PROJECT');
      fd.append('entityId', 'proj-1');

      const uploadRes = await fetch('/api/proxy/admin/media', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': csrf },
        body: fd,
      });

      return {
        delStatus: delRes.status,
        uploadStatus: uploadRes.status,
        uploadJson: await uploadRes.json(),
      };
    });

    expect(outcome.delStatus).toBe(204);
    expect(outcome.uploadStatus).toBe(201);
    expect(outcome.uploadJson.originalName).toBe('test-upload.pdf');
  });

  test('8. Logout revokes refresh token on backend, clears cookies, and blocks subsequent /admin access', async ({ context, page }) => {
    await loginViaUi(page, 'admin@grupoaaa.com', 'ValidPass123!');
    await page.waitForURL(`${baseUrl}/admin`);

    const logoutCountBefore = mockState.logoutPayloads.length;
    await page.click('button:has-text("Cerrar Sesión")');
    await page.waitForURL(`${baseUrl}/portal-asesores`);

    expect(mockState.logoutPayloads.length).toBe(logoutCountBefore + 1);
    expect(mockState.logoutPayloads[mockState.logoutPayloads.length - 1]?.refreshToken).toMatch(/^rt_/);

    const remainingCookies = await context.cookies();
    expect(remainingCookies.find((c) => c.name === 'aaa_access_token')).toBeUndefined();
    expect(remainingCookies.find((c) => c.name === 'aaa_refresh_token')).toBeUndefined();

    await page.goto(`${baseUrl}/admin/leads`);
    await expect(page).toHaveURL(/\/portal-asesores/);
  });

  test('9. Revoked refresh token clears session and avoids redirect loop on /portal-asesores', async ({ context, page }) => {
    await loginViaUi(page, 'admin@grupoaaa.com', 'ValidPass123!');
    await page.waitForURL(`${baseUrl}/admin`);

    // Revoke all refresh tokens on backend and clear access token cookie
    mockState.activeRefreshTokens.clear();
    await context.clearCookies({ name: 'aaa_access_token' });

    await page.goto(`${baseUrl}/admin/leads`);
    await expect(page).toHaveURL(/\/portal-asesores/);
    await expect(page.locator('h1')).toContainText('Portal Asesores');

    const cookiesAfter = await context.cookies();
    expect(cookiesAfter.find((c) => c.name === 'aaa_refresh_token')).toBeUndefined();
  });

  test('10. Production CSP header is strict and excludes unsafe-eval / localhost:8080', async ({ page }) => {
    const response = await page.goto(`${baseUrl}/`);
    expect(response).not.toBeNull();
    const csp = response!.headers()['content-security-policy'] || '';

    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toContain('http://localhost:8080');
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain('https://www.googletagmanager.com');
    expect(csp).toContain('https://*.google-analytics.com');
    expect(csp).toContain('https://*.supabase.co');
    expect(csp).toContain('https://www.transparenttextures.com');
  });

  test('11. GA4 consent gating: disabled before consent / on Reject / on /admin; fires 1 page_view on Accept', async ({ page }) => {
    let gtagScriptRequests = 0;
    let gaCollectRequests = 0;

    await page.route('https://www.googletagmanager.com/gtag/js*', async (route) => {
      gtagScriptRequests++;
      await route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: 'window.dataLayer = window.dataLayer || [];',
      });
    });

    await page.route('https://www.google-analytics.com/**', async (route) => {
      gaCollectRequests++;
      await route.fulfill({ status: 204, body: '' });
    });

    await page.goto(`${baseUrl}/`);
    // Before any consent decision: zero GA4 script loads or hits
    await expect(page.getByRole('button', { name: 'Rechazar' })).toBeVisible({ timeout: 5000 });
    expect(gtagScriptRequests).toBe(0);
    expect(gaCollectRequests).toBe(0);

    // Reject consent
    await page.getByRole('button', { name: 'Rechazar' }).click();
    const rejectedVal = await page.evaluate(() => localStorage.getItem('cookie_consent'));
    expect(rejectedVal).toBe('rejected');
    expect(gtagScriptRequests).toBe(0);

    // Clear and reload to test Accept
    await page.evaluate(() => localStorage.removeItem('cookie_consent'));
    await page.reload();
    await expect(page.getByRole('button', { name: 'Aceptar' })).toBeVisible({ timeout: 5000 });

    await page.getByRole('button', { name: 'Aceptar' }).click();
    const acceptedVal = await page.evaluate(() => localStorage.getItem('cookie_consent'));
    expect(acceptedVal).toBe('accepted');

    await expect.poll(() => gtagScriptRequests).toBe(1);

    // Verify gtag('config', ..., { send_page_view: false }) and exactly ONE page_view event
    const pageViews = await page.evaluate(() => {
      const dl = (window.dataLayer || []) as Array<IArguments | unknown[]>;
      const entries = dl.map((item) => Array.from(item as ArrayLike<unknown>));
      return {
        configs: entries.filter((e) => e[0] === 'config'),
        pageViews: entries.filter((e) => e[0] === 'event' && e[1] === 'page_view'),
      };
    });

    expect(pageViews.configs.length).toBe(1);
    expect(pageViews.configs[0]?.[2]).toEqual({ send_page_view: false });
    expect(pageViews.pageViews.length).toBe(1);

    // Navigating to /portal-asesores disables GA4 on excluded routes
    await page.goto(`${baseUrl}/portal-asesores`);
    const gaDisabledOnLogin = await page.evaluate(() => {
      const keys = Object.keys(window).filter((k) => k.startsWith('ga-disable-'));
      return keys.some((k) => (window as unknown as Record<string, unknown>)[k] === true);
    });
    expect(gaDisabledOnLogin).toBe(true);
  });
});
