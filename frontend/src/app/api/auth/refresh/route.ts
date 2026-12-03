import { NextRequest, NextResponse } from 'next/server';
import {
  CSRF_COOKIE,
  REFRESH_COOKIE,
  clearAllAuthCookies,
  ensureCsrfCookie,
  refreshWithBackend,
  setSessionCookies,
  verifyCsrfRequest,
} from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!verifyCsrfRequest(request)) {
    return NextResponse.json(
      { message: 'Solicitud inválida (CSRF o origen no autorizado).' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) {
    const response = NextResponse.json(
      { message: 'No hay token de renovación activo.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
    clearAllAuthCookies(response, request);
    return response;
  }

  const result = await refreshWithBackend(refreshToken);
  if (!result.ok) {
    const response = NextResponse.json(
      { message: result.message || 'Sesión expirada.' },
      { status: result.status === 502 ? 502 : 401, headers: { 'Cache-Control': 'no-store' } }
    );
    clearAllAuthCookies(response, request);
    return response;
  }

  const existingCsrf = request.cookies.get(CSRF_COOKIE)?.value;
  const response = NextResponse.json(
    {
      authenticated: true,
      user: {
        id: result.user.id,
        email: result.user.email,
        role: result.user.role,
      },
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
  setSessionCookies(response, request, {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    expiresIn: result.expiresIn,
  });
  ensureCsrfCookie(response, request, existingCsrf);
  return response;
}
