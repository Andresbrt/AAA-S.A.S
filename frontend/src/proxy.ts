import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  ACCESS_COOKIE,
  CSRF_COOKIE,
  clearAccessOnlyCookies,
  ensureCsrfCookie,
  isSafeAdminNextPath,
  verifyServerAccessToken,
} from '@/lib/auth-session';

function applySecurityHeaders(response: NextResponse): void {
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const existingCsrf = request.cookies.get(CSRF_COOKIE)?.value;

  if (pathname.startsWith('/admin')) {
    const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
    const verifiedUser = await verifyServerAccessToken(accessToken, {
      alwaysVerifyBackend: true,
    });

    if (!verifiedUser) {
      const loginUrl = new URL('/portal-asesores', request.url);
      const safeNext = isSafeAdminNextPath(`${pathname}${search}`);
      if (safeNext && safeNext !== '/admin') {
        loginUrl.searchParams.set('next', safeNext);
      }

      const redirectResponse = NextResponse.redirect(loginUrl, 307);
      clearAccessOnlyCookies(redirectResponse, request);
      ensureCsrfCookie(redirectResponse, request, existingCsrf);
      applySecurityHeaders(redirectResponse);
      redirectResponse.headers.set('Cache-Control', 'no-store');
      return redirectResponse;
    }

    const response = NextResponse.next();
    ensureCsrfCookie(response, request, existingCsrf);
    applySecurityHeaders(response);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }

  const response = NextResponse.next();
  if (
    pathname.startsWith('/portal-asesores') ||
    pathname.startsWith('/login')
  ) {
    ensureCsrfCookie(response, request, existingCsrf);
  }
  applySecurityHeaders(response);
  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API BFF routes handle their own auth and large multipart bodies)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, sitemap.xml, robots.txt (metadata files)
     */
    '/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)',
  ],
};
