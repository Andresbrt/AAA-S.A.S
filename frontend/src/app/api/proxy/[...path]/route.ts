import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  type RefreshResult,
  clearAllAuthCookies,
  getBackendApiBaseUrl,
  parseAccessTokenClaims,
  refreshWithBackend,
  setSessionCookies,
  verifyCsrfRequest,
  verifyJwtHmacIfConfigured,
} from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 65 * 1024 * 1024; // 65 MB (aligns with Spring 60 MB multipart limit)
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const SAFE_PATH_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;
const PUBLIC_REVALIDATION_PREFIXES = [
  'admin/projects',
  'admin/properties',
  'admin/company',
  'admin/media',
];

function revalidatePublicRoutesIfNeeded(
  method: string,
  targetPath: string,
  ok: boolean
): void {
  if (!ok || !MUTATING_METHODS.has(method)) return;
  const shouldRevalidate = PUBLIC_REVALIDATION_PREFIXES.some(
    (prefix) => targetPath === prefix || targetPath.startsWith(`${prefix}/`)
  );
  if (!shouldRevalidate) return;

  try {
    revalidatePath('/', 'layout');
    revalidatePath('/proyectos');
    revalidatePath('/proyectos/[slug]', 'page');
  } catch {
    // Outside Next.js request async storage (e.g., direct Node in-process tests)
  }
}

function validateProxyTargetPath(segments: string[] | undefined): string | null {
  if (!segments || segments.length === 0) return null;

  for (const seg of segments) {
    if (
      !seg ||
      seg === '.' ||
      seg === '..' ||
      seg.startsWith('..') ||
      seg.includes(';') ||
      seg.includes('/') ||
      seg.includes('\\') ||
      seg.includes('%') ||
      /[\x00-\x1f\x7f\s]/.test(seg) ||
      !SAFE_PATH_SEGMENT_RE.test(seg)
    ) {
      return null;
    }
  }

  const joined = segments.join('/');
  if (
    joined === 'admin' ||
    joined.startsWith('admin/') ||
    joined === 'auth/change-password'
  ) {
    return joined;
  }
  return null;
}

function buildUpstreamHeaders(
  request: NextRequest,
  accessToken: string
): Headers {
  const headers = new Headers();
  headers.set('Authorization', `Bearer ${accessToken}`);

  const contentType = request.headers.get('content-type');
  if (contentType) {
    headers.set('Content-Type', contentType);
  }

  const accept = request.headers.get('accept');
  if (accept) {
    headers.set('Accept', accept);
  }

  return headers;
}

function buildDownstreamHeaders(upstreamRes: Response): Headers {
  const headers = new Headers();
  const copyKeys = [
    'content-type',
    'content-disposition',
    'content-length',
    'retry-after',
  ];
  for (const key of copyKeys) {
    const val = upstreamRes.headers.get(key);
    if (val) {
      headers.set(key, val);
    }
  }
  headers.set('Cache-Control', 'no-store');
  return headers;
}

async function handleProxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const method = request.method.toUpperCase();

  if (MUTATING_METHODS.has(method) && !verifyCsrfRequest(request)) {
    return NextResponse.json(
      { message: 'Solicitud inválida (CSRF o origen no autorizado).' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { path: segments } = await context.params;
  const targetPath = validateProxyTargetPath(segments);
  if (!targetPath) {
    return NextResponse.json(
      { message: 'Ruta de proxy no permitida.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let bodyBuffer: ArrayBuffer | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    const contentLengthHeader = request.headers.get('content-length');
    if (contentLengthHeader) {
      const parsedLength = Number(contentLengthHeader);
      if (Number.isFinite(parsedLength) && parsedLength > MAX_BODY_BYTES) {
        return NextResponse.json(
          { message: 'El archivo o solicitud excede el tamaño máximo permitido.' },
          { status: 413, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    const reader = request.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_BODY_BYTES) {
            await reader.cancel();
            break;
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
    }
    if (size > MAX_BODY_BYTES) {
      return NextResponse.json(
        { message: 'El archivo o solicitud excede el tamaño máximo permitido.' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const joined = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      joined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    bodyBuffer = joined.buffer;
  }

  const rawAccessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const rawRefreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  let effectiveAccessToken: string | null = null;
  let rotatedSession: Extract<RefreshResult, { ok: true }> | null = null;

  if (rawAccessToken) {
    const claims = parseAccessTokenClaims(rawAccessToken);
    const sigStatus = verifyJwtHmacIfConfigured(rawAccessToken);
    if (claims && sigStatus !== 'invalid') {
      effectiveAccessToken = rawAccessToken;
    }
  }

  if (!effectiveAccessToken) {
    if (!rawRefreshToken) {
      const unauth = NextResponse.json(
        { message: 'Sesión expirada o no autenticada.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
      clearAllAuthCookies(unauth, request);
      return unauth;
    }

    const refreshed = await refreshWithBackend(rawRefreshToken);
    if (!refreshed.ok) {
      const unauth = NextResponse.json(
        { message: refreshed.message || 'Sesión expirada.' },
        {
          status: refreshed.status === 502 ? 502 : 401,
          headers: { 'Cache-Control': 'no-store' },
        }
      );
      if (refreshed.status !== 502) {
        clearAllAuthCookies(unauth, request);
      }
      return unauth;
    }
    effectiveAccessToken = refreshed.accessToken;
    rotatedSession = refreshed;
  }

  try {
    const baseUrl = getBackendApiBaseUrl();
    const targetUrl = `${baseUrl}/${targetPath}${request.nextUrl.search}`;

    const doUpstreamFetch = (token: string) =>
      fetch(targetUrl, {
        method,
        headers: buildUpstreamHeaders(request, token),
        body:
          bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
        cache: 'no-store',
        signal: AbortSignal.timeout(60000),
      });

    let upstreamRes = await doUpstreamFetch(effectiveAccessToken);

    if (upstreamRes.status === 401 && !rotatedSession && rawRefreshToken) {
      // Drain previous response body before retrying
      await upstreamRes.body?.cancel().catch(() => {});
      const refreshed = await refreshWithBackend(rawRefreshToken);
      if (!refreshed.ok) {
        const unauth = NextResponse.json(
          { message: refreshed.message || 'Sesión expirada.' },
          {
            status: refreshed.status === 502 ? 502 : 401,
            headers: { 'Cache-Control': 'no-store' },
          }
        );
        if (refreshed.status !== 502) {
          clearAllAuthCookies(unauth, request);
        }
        return unauth;
      }

      rotatedSession = refreshed;
      upstreamRes = await doUpstreamFetch(refreshed.accessToken);
    }

    if (upstreamRes.status === 401) {
      await upstreamRes.body?.cancel().catch(() => {});
      const unauth = NextResponse.json(
        { message: 'Sesión expirada. Inicia sesión nuevamente.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
      clearAllAuthCookies(unauth, request);
      return unauth;
    }

    revalidatePublicRoutesIfNeeded(method, targetPath, upstreamRes.ok);

    if (
      upstreamRes.status === 204 ||
      upstreamRes.status === 205 ||
      upstreamRes.status === 304
    ) {
      const emptyRes = new NextResponse(null, {
        status: upstreamRes.status,
        headers: { 'Cache-Control': 'no-store' },
      });
      if (rotatedSession) {
        setSessionCookies(emptyRes, request, rotatedSession);
      }
      return emptyRes;
    }

    const resHeaders = buildDownstreamHeaders(upstreamRes);
    const response = new NextResponse(upstreamRes.body, {
      status: upstreamRes.status,
      headers: resHeaders,
    });
    if (rotatedSession) {
      setSessionCookies(response, request, rotatedSession);
    }
    return response;
  } catch {
    return NextResponse.json(
      { message: 'Error de comunicación con el servidor.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
