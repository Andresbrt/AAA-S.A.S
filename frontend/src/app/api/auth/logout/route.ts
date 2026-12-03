import { NextRequest, NextResponse } from 'next/server';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearAllAuthCookies,
  extractAccessTokenUserId,
  getBackendApiBaseUrl,
  invalidateRefreshGraceCache,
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
  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const userId = extractAccessTokenUserId(accessToken);

  invalidateRefreshGraceCache({ refreshToken, userId });

  if (refreshToken || accessToken) {
    try {
      const baseUrl = getBackendApiBaseUrl();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      await fetch(`${baseUrl}/auth/logout`, {
        method: 'POST',
        headers,
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // Best-effort backend revocation; always clear local cookies
    }
  }

  const response = new NextResponse(null, {
    status: 204,
    headers: { 'Cache-Control': 'no-store' },
  });
  clearAllAuthCookies(response, request);
  return response;
}
