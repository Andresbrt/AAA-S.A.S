import crypto from 'node:crypto';
import type { NextRequest, NextResponse } from 'next/server';

export const ACCESS_COOKIE = 'aaa_access_token';
export const REFRESH_COOKIE = 'aaa_refresh_token';
export const MFA_COOKIE = 'aaa_mfa_token';
export const CSRF_COOKIE = 'aaa_csrf_token';
export const LEGACY_AUTH_COOKIE = 'auth_token';

const ALLOWED_ADMIN_ROLES = new Set(['SUPER_ADMIN', 'ADMIN', 'EDITOR']);
const REFRESH_GRACE_TTL_MS = 5000;
const MAX_REFRESH_GRACE_ENTRIES = 100;

export interface AuthUser {
  id: string;
  email: string;
  role: string;
  exp: number;
}

export type RefreshResult =
  | {
      ok: true;
      accessToken: string;
      refreshToken: string;
      expiresIn: number;
      user: AuthUser;
    }
  | {
      ok: false;
      status: number;
      message?: string;
    };

interface RefreshCacheState {
  inFlight: Map<string, Promise<RefreshResult>>;
  grace: Map<string, { result: RefreshResult; expiresAt: number }>;
  lastLogoutSeqByUser: Map<string, number>;
  seq: number;
}

const globalForRefresh = globalThis as typeof globalThis & {
  __aaaRefreshCacheState?: RefreshCacheState;
};

function getRefreshState(): RefreshCacheState {
  if (!globalForRefresh.__aaaRefreshCacheState) {
    globalForRefresh.__aaaRefreshCacheState = {
      inFlight: new Map(),
      grace: new Map(),
      lastLogoutSeqByUser: new Map(),
      seq: 0,
    };
  }
  if (!globalForRefresh.__aaaRefreshCacheState.lastLogoutSeqByUser) {
    globalForRefresh.__aaaRefreshCacheState.lastLogoutSeqByUser = new Map();
  }
  if (typeof globalForRefresh.__aaaRefreshCacheState.seq !== 'number') {
    globalForRefresh.__aaaRefreshCacheState.seq = 0;
  }
  return globalForRefresh.__aaaRefreshCacheState;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function isSafeAdminNextPath(nextPath?: string | null): string {
  if (
    typeof nextPath === 'string' &&
    nextPath.startsWith('/admin') &&
    !nextPath.startsWith('//') &&
    !nextPath.includes('\\') &&
    !/[\r\n\0]/.test(nextPath)
  ) {
    return nextPath;
  }
  return '/admin';
}

export function isSecureCookie(request?: NextRequest): boolean {
  if (request) {
    const forwardedProto = request.headers
      .get('x-forwarded-proto')
      ?.split(',')[0]
      ?.trim()
      .toLowerCase();
    if (forwardedProto) {
      return forwardedProto === 'https';
    }
    if (request.nextUrl.protocol === 'https:') {
      return true;
    }
    const rawHost =
      request.headers.get('x-forwarded-host') ||
      request.headers.get('host') ||
      request.nextUrl.hostname ||
      '';
    const host = rawHost.split(',')[0].trim().toLowerCase();
    const hostname = host.startsWith('[')
      ? host.slice(0, host.indexOf(']') + 1)
      : host.split(':')[0];
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '[::1]' ||
      hostname === '::1'
    ) {
      return false;
    }
  }

  if (process.env.NODE_ENV === 'production') {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || '';
    if (
      siteUrl.startsWith('http://localhost') ||
      siteUrl.startsWith('http://127.0.0.1')
    ) {
      return false;
    }
    return true;
  }

  return false;
}

export function getBackendApiBaseUrl(): string {
  const raw =
    process.env.API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:8080/api/v1');

  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error(
      'API_INTERNAL_URL o NEXT_PUBLIC_API_URL no está configurada en producción.'
    );
  }
  return trimmed;
}

function decodeBase64UrlJson<T = Record<string, unknown>>(segment: string): T | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed === 'object') {
      return parsed as T;
    }
    return null;
  } catch {
    return null;
  }
}

export function parseAccessTokenClaims(token?: string | null): AuthUser | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return null;
  }

  const payload = decodeBase64UrlJson<{
    sub?: unknown;
    email?: unknown;
    role?: unknown;
    token_type?: unknown;
    exp?: unknown;
  }>(parts[1]);

  if (!payload) return null;

  if (payload.token_type !== 'access') return null;
  if (typeof payload.sub !== 'string' || !payload.sub) return null;
  if (typeof payload.email !== 'string' || !payload.email) return null;
  if (typeof payload.role !== 'string' || !ALLOWED_ADMIN_ROLES.has(payload.role)) {
    return null;
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return null;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (payload.exp <= nowSeconds + 5) {
    return null;
  }

  return {
    id: payload.sub,
    email: payload.email,
    role: payload.role,
    exp: payload.exp,
  };
}

export function verifyJwtHmacIfConfigured(
  token: string
): 'valid' | 'invalid' | 'unconfigured' {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return 'unconfigured';
  }

  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return 'invalid';
  }

  const header = decodeBase64UrlJson<{ alg?: unknown }>(parts[0]);
  if (!header || typeof header.alg !== 'string') {
    return 'invalid';
  }

  const algMap: Record<string, string> = {
    HS256: 'sha256',
    HS384: 'sha384',
    HS512: 'sha512',
  };
  const hashAlg = algMap[header.alg];
  if (!hashAlg) {
    return 'invalid';
  }

  try {
    const expectedSig = crypto
      .createHmac(hashAlg, Buffer.from(secret, 'utf8'))
      .update(`${parts[0]}.${parts[1]}`)
      .digest();
    const actualSig = Buffer.from(parts[2], 'base64url');
    if (expectedSig.length !== actualSig.length) {
      return 'invalid';
    }
    return crypto.timingSafeEqual(expectedSig, actualSig) ? 'valid' : 'invalid';
  } catch {
    return 'invalid';
  }
}

export async function verifyAccessTokenAgainstBackend(
  accessToken: string
): Promise<boolean> {
  try {
    const baseUrl = getBackendApiBaseUrl();
    const res = await fetch(`${baseUrl}/auth/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });

    if (res.ok) {
      return true;
    }

    if (res.status === 404 || res.status === 405) {
      const fallbackRes = await fetch(`${baseUrl}/admin/mfa/status`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
      return fallbackRes.ok;
    }

    return false;
  } catch {
    return false;
  }
}

export function extractAccessTokenUserId(token?: string | null): string | null {
  const validClaims = parseAccessTokenClaims(token);
  if (validClaims) return validClaims.id;
  if (!token || typeof token !== 'string') return null;
  if (verifyJwtHmacIfConfigured(token) === 'invalid') return null;

  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;

  const payload = decodeBase64UrlJson<{
    sub?: unknown;
    token_type?: unknown;
  }>(parts[1]);
  if (!payload || payload.token_type !== 'access') return null;
  return typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
}

export async function verifyServerAccessToken(
  accessToken?: string | null,
  options?: { alwaysVerifyBackend?: boolean }
): Promise<AuthUser | null> {
  if (!accessToken) return null;

  const claims = parseAccessTokenClaims(accessToken);
  if (!claims) return null;

  const sigStatus = verifyJwtHmacIfConfigured(accessToken);
  if (sigStatus === 'invalid') {
    return null;
  }

  if (sigStatus === 'unconfigured' || options?.alwaysVerifyBackend) {
    const backendOk = await verifyAccessTokenAgainstBackend(accessToken);
    if (!backendOk) {
      return null;
    }
  }

  return claims;
}

function pruneGraceCache(state: RefreshCacheState): void {
  const now = Date.now();
  for (const [key, entry] of state.grace.entries()) {
    if (entry.expiresAt <= now) {
      state.grace.delete(key);
    }
  }
  while (state.grace.size > MAX_REFRESH_GRACE_ENTRIES) {
    const oldestKey = state.grace.keys().next().value;
    if (oldestKey === undefined) break;
    state.grace.delete(oldestKey);
  }
}

export function invalidateRefreshGraceCache(
  input?:
    | string
    | null
    | { refreshToken?: string | null; userId?: string | null }
): void {
  const refreshToken =
    typeof input === 'string' ? input : (input?.refreshToken ?? null);
  const initialUserId =
    typeof input === 'object' && input !== null ? (input.userId ?? null) : null;

  if (!refreshToken && !initialUserId) return;

  const state = getRefreshState();
  const targetKey = refreshToken ? hashToken(refreshToken) : null;
  const targetUserIds = new Set<string>();
  if (initialUserId) {
    targetUserIds.add(initialUserId);
  }

  if (refreshToken) {
    for (const [key, entry] of state.grace.entries()) {
      if (
        key === targetKey ||
        (entry.result.ok && entry.result.refreshToken === refreshToken)
      ) {
        if (entry.result.ok && entry.result.user?.id) {
          targetUserIds.add(entry.result.user.id);
        }
      }
    }
  }

  for (const [key, entry] of state.grace.entries()) {
    const matchesKey = Boolean(targetKey && key === targetKey);
    const matchesResultToken = Boolean(
      refreshToken &&
        entry.result.ok &&
        entry.result.refreshToken === refreshToken
    );
    const matchesUser = Boolean(
      entry.result.ok &&
        entry.result.user?.id &&
        targetUserIds.has(entry.result.user.id)
    );
    if (matchesKey || matchesResultToken || matchesUser) {
      state.grace.delete(key);
    }
  }

  if (targetKey) {
    state.inFlight.delete(targetKey);
  }

  if (targetUserIds.size > 0) {
    const logoutSeq = ++state.seq;
    for (const uid of targetUserIds) {
      state.lastLogoutSeqByUser.set(uid, logoutSeq);
    }
    while (state.lastLogoutSeqByUser.size > MAX_REFRESH_GRACE_ENTRIES) {
      const oldestUser = state.lastLogoutSeqByUser.keys().next().value;
      if (oldestUser === undefined) break;
      state.lastLogoutSeqByUser.delete(oldestUser);
    }
  }
}

export async function refreshWithBackend(
  refreshToken: string
): Promise<RefreshResult> {
  if (!refreshToken) {
    return { ok: false, status: 401, message: 'Refresh token ausente' };
  }

  const state = getRefreshState();
  pruneGraceCache(state);

  const key = hashToken(refreshToken);
  const cached = state.grace.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const existingPromise = state.inFlight.get(key);
  if (existingPromise) {
    return existingPromise;
  }

  const flightSeq = ++state.seq;
  let refreshPromise: Promise<RefreshResult> | null = null;
  refreshPromise = (async (): Promise<RefreshResult> => {
    try {
      const baseUrl = getBackendApiBaseUrl();
      const res = await fetch(`${baseUrl}/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        let message = 'Sesión expirada o revocada';
        try {
          const errBody = await res.json();
          if (typeof errBody?.detail === 'string') message = errBody.detail;
          else if (typeof errBody?.message === 'string') message = errBody.message;
        } catch {
          // Ignore non-JSON error
        }
        return { ok: false, status: res.status, message };
      }

      const data = (await res.json()) as {
        accessToken?: string;
        refreshToken?: string;
        expiresIn?: number;
      };

      if (!data.accessToken || !data.refreshToken) {
        return {
          ok: false,
          status: 502,
          message: 'Respuesta de renovación inválida del servidor',
        };
      }

      const claims = parseAccessTokenClaims(data.accessToken);
      const sigStatus = verifyJwtHmacIfConfigured(data.accessToken);
      if (!claims || sigStatus === 'invalid') {
        return {
          ok: false,
          status: 401,
          message: 'Token renovado inválido',
        };
      }

      const result: RefreshResult = {
        ok: true,
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        expiresIn:
          typeof data.expiresIn === 'number' && data.expiresIn > 0
            ? data.expiresIn
            : 86400,
        user: claims,
      };

      const userLogoutSeq = state.lastLogoutSeqByUser.get(claims.id) ?? 0;
      if (state.inFlight.get(key) !== refreshPromise || userLogoutSeq > flightSeq) {
        return {
          ok: false,
          status: 401,
          message: 'Sesión expirada o revocada',
        };
      }

      state.grace.set(key, {
        result,
        expiresAt: Date.now() + REFRESH_GRACE_TTL_MS,
      });
      pruneGraceCache(state);

      return result;
    } catch {
      return {
        ok: false,
        status: 502,
        message: 'No fue posible contactar el servidor de autenticación',
      };
    } finally {
      if (state.inFlight.get(key) === refreshPromise) {
        state.inFlight.delete(key);
      }
    }
  })();

  state.inFlight.set(key, refreshPromise);
  return refreshPromise;
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

const VALID_HOST_HEADER_RE = /^[a-zA-Z0-9.-]+(:\d+)?$/;

function isInternalBindHost(host: string): boolean {
  if (!host) return true;
  const hostname = host.split(':')[0].toLowerCase();
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    host.endsWith(':10000')
  );
}

function isDevLocalOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

function getAllowedRequestOrigins(request: NextRequest): Set<string> {
  const allowed = new Set<string>();

  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configuredSiteUrl) {
    try {
      const parsedSiteUrl = new URL(configuredSiteUrl);
      if (
        parsedSiteUrl.protocol === 'http:' ||
        parsedSiteUrl.protocol === 'https:'
      ) {
        allowed.add(parsedSiteUrl.origin);

        // In non-production environments, also allow local dev origins (localhost / 127.0.0.1)
        // without trusting arbitrary Host or X-Forwarded-Host headers.
        if (process.env.NODE_ENV !== 'production') {
          if (isDevLocalOrigin(request.nextUrl.origin)) {
            allowed.add(request.nextUrl.origin);
          }
          const rawHost = request.headers.get('host')?.trim() || '';
          const validHost =
            rawHost && VALID_HOST_HEADER_RE.test(rawHost) ? rawHost : '';
          if (validHost) {
            const hostHostname = validHost.split(':')[0].toLowerCase();
            if (hostHostname === 'localhost' || hostHostname === '127.0.0.1') {
              const scheme =
                request.nextUrl.protocol === 'https:' ? 'https' : 'http';
              try {
                allowed.add(new URL(`${scheme}://${validHost}`).origin);
              } catch {
                // Ignore malformed host origin
              }
            }
          }
        }

        return allowed;
      }
    } catch {
      // Ignore malformed env URL and fall back to request host resolution
    }
  }

  allowed.add(request.nextUrl.origin);

  const rawForwardedProto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  const scheme =
    rawForwardedProto === 'http' || rawForwardedProto === 'https'
      ? rawForwardedProto
      : request.nextUrl.protocol === 'https:'
        ? 'https'
        : 'http';

  const rawHost = request.headers.get('host')?.trim() || '';
  const validHost =
    rawHost && VALID_HOST_HEADER_RE.test(rawHost) ? rawHost : '';
  if (validHost) {
    try {
      allowed.add(new URL(`${scheme}://${validHost}`).origin);
    } catch {
      // Ignore malformed host origin
    }
  }

  const rawForwardedHost = request.headers.get('x-forwarded-host');
  if (rawForwardedHost && !rawForwardedHost.includes(',')) {
    const forwardedHost = rawForwardedHost.trim();
    if (
      forwardedHost &&
      VALID_HOST_HEADER_RE.test(forwardedHost) &&
      (!validHost || isInternalBindHost(validHost))
    ) {
      try {
        allowed.add(new URL(`${scheme}://${forwardedHost}`).origin);
      } catch {
        // Ignore malformed forwarded host origin
      }
    }
  }

  return allowed;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyCsrfRequest(request: NextRequest): boolean {
  const allowedOrigins = getAllowedRequestOrigins(request);
  const originHeader = request.headers.get('origin');
  const refererHeader = request.headers.get('referer');

  let originValid = false;
  if (originHeader) {
    if (originHeader === 'null') return false;
    try {
      originValid = allowedOrigins.has(new URL(originHeader).origin);
    } catch {
      return false;
    }
  } else if (refererHeader) {
    try {
      originValid = allowedOrigins.has(new URL(refererHeader).origin);
    } catch {
      return false;
    }
  }

  if (!originValid) {
    return false;
  }

  const cookieToken = request.cookies.get(CSRF_COOKIE)?.value || '';
  const headerToken = request.headers.get('x-csrf-token') || '';
  if (!cookieToken || !headerToken) {
    return false;
  }

  return constantTimeEqual(cookieToken, headerToken);
}

export function ensureCsrfCookie(
  response: NextResponse,
  request: NextRequest,
  existingToken?: string | null,
  preferredToken?: string
): string {
  const hasValidExisting = Boolean(existingToken && existingToken.length >= 32);
  const token = hasValidExisting
    ? existingToken!
    : preferredToken && preferredToken.length >= 32
      ? preferredToken
      : generateCsrfToken();

  if (!hasValidExisting) {
    response.cookies.set(CSRF_COOKIE, token, {
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
      secure: isSecureCookie(request),
      maxAge: 604800,
    });
  }

  return token;
}

export function setSessionCookies(
  response: NextResponse,
  request: NextRequest,
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn?: number;
  }
): void {
  const secure = isSecureCookie(request);
  const accessMaxAge =
    typeof tokens.expiresIn === 'number' && tokens.expiresIn > 0
      ? tokens.expiresIn
      : 86400;

  response.cookies.set(ACCESS_COOKIE, tokens.accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure,
    maxAge: accessMaxAge,
  });

  response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api',
    secure,
    maxAge: 604800,
  });

  // Clear temporary MFA token & legacy JS-accessible auth cookie
  response.cookies.set(MFA_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/auth',
    secure,
    maxAge: 0,
  });

  response.cookies.set(LEGACY_AUTH_COOKIE, '', {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    secure,
    maxAge: 0,
  });
}

export function setMfaCookie(
  response: NextResponse,
  request: NextRequest,
  mfaToken: string
): void {
  const secure = isSecureCookie(request);
  response.cookies.set(MFA_COOKIE, mfaToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/auth',
    secure,
    maxAge: 300,
  });
}

export function clearAccessOnlyCookies(
  response: NextResponse,
  request: NextRequest
): void {
  const secure = isSecureCookie(request);
  response.cookies.set(ACCESS_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure,
    maxAge: 0,
  });
  response.cookies.set(LEGACY_AUTH_COOKIE, '', {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    secure,
    maxAge: 0,
  });
}

export function clearAllAuthCookies(
  response: NextResponse,
  request: NextRequest
): void {
  const secure = isSecureCookie(request);
  response.cookies.set(ACCESS_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure,
    maxAge: 0,
  });
  response.cookies.set(REFRESH_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api',
    secure,
    maxAge: 0,
  });
  response.cookies.set(MFA_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/auth',
    secure,
    maxAge: 0,
  });
  response.cookies.set(LEGACY_AUTH_COOKIE, '', {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    secure,
    maxAge: 0,
  });
}

export async function extractBackendErrorMessage(
  res: Response,
  fallbackMessage: string
): Promise<string> {
  try {
    const data = (await res.json()) as {
      detail?: string;
      message?: string;
      error?: string;
    };
    return data.detail || data.message || data.error || fallbackMessage;
  } catch {
    return fallbackMessage;
  }
}
