import { NextRequest, NextResponse } from 'next/server';
import {
  ACCESS_COOKIE,
  CSRF_COOKIE,
  LEGACY_AUTH_COOKIE,
  REFRESH_COOKIE,
  clearAccessOnlyCookies,
  clearAllAuthCookies,
  ensureCsrfCookie,
  generateCsrfToken,
  refreshWithBackend,
  setSessionCookies,
  verifyServerAccessToken,
} from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  const existingCsrf = request.cookies.get(CSRF_COOKIE)?.value;
  const csrfToken =
    existingCsrf && existingCsrf.length >= 32
      ? existingCsrf
      : generateCsrfToken();

  const verifiedUser = await verifyServerAccessToken(accessToken, {
    alwaysVerifyBackend: true,
  });

  if (verifiedUser) {
    const response = NextResponse.json(
      {
        authenticated: true,
        user: {
          id: verifiedUser.id,
          email: verifiedUser.email,
          role: verifiedUser.role,
        },
        csrfToken,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
    ensureCsrfCookie(response, request, existingCsrf, csrfToken);
    return response;
  }

  if (refreshToken) {
    const refreshed = await refreshWithBackend(refreshToken);
    if (refreshed.ok) {
      const response = NextResponse.json(
        {
          authenticated: true,
          user: {
            id: refreshed.user.id,
            email: refreshed.user.email,
            role: refreshed.user.role,
          },
          csrfToken,
        },
        {
          status: 200,
          headers: { 'Cache-Control': 'no-store' },
        }
      );
      setSessionCookies(response, request, {
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
        expiresIn: refreshed.expiresIn,
      });
      ensureCsrfCookie(response, request, existingCsrf, csrfToken);
      return response;
    }

    const failResponse = NextResponse.json(
      {
        authenticated: false,
        user: null,
        csrfToken,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
    clearAllAuthCookies(failResponse, request);
    ensureCsrfCookie(failResponse, request, existingCsrf, csrfToken);
    return failResponse;
  }

  const unauthResponse = NextResponse.json(
    {
      authenticated: false,
      user: null,
      csrfToken,
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
  if (accessToken || request.cookies.get(LEGACY_AUTH_COOKIE)?.value) {
    clearAccessOnlyCookies(unauthResponse, request);
  }
  ensureCsrfCookie(unauthResponse, request, existingCsrf, csrfToken);
  return unauthResponse;
}
