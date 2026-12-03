import { NextRequest, NextResponse } from 'next/server';
import {
  CSRF_COOKIE,
  MFA_COOKIE,
  ensureCsrfCookie,
  extractBackendErrorMessage,
  getBackendApiBaseUrl,
  parseAccessTokenClaims,
  setSessionCookies,
  verifyCsrfRequest,
  verifyJwtHmacIfConfigured,
} from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!verifyCsrfRequest(request)) {
    return NextResponse.json(
      { message: 'Solicitud inválida (CSRF o origen no autorizado).' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const mfaToken = request.cookies.get(MFA_COOKIE)?.value;
  if (!mfaToken) {
    return NextResponse.json(
      { message: 'La sesión de verificación MFA expiró. Inicia sesión nuevamente.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: { code?: unknown };
  try {
    body = (await request.json()) as { code?: unknown };
  } catch {
    return NextResponse.json(
      { message: 'Cuerpo de solicitud JSON inválido.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const code = typeof body.code === 'string' ? body.code.trim() : '';
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json(
      { message: 'Ingresa un código numérico de 6 dígitos.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const baseUrl = getBackendApiBaseUrl();
    const backendRes = await fetch(`${baseUrl}/auth/mfa/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ mfaToken, code }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    if (!backendRes.ok) {
      const msg = await extractBackendErrorMessage(
        backendRes,
        'Código MFA inválido o expirado'
      );
      return NextResponse.json(
        { message: msg },
        { status: backendRes.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const data = (await backendRes.json()) as {
      accessToken?: string;
      refreshToken?: string;
      expiresIn?: number;
    };

    if (!data.accessToken || !data.refreshToken) {
      return NextResponse.json(
        { message: 'No se recibió una sesión válida tras verificar MFA.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const user = parseAccessTokenClaims(data.accessToken);
    const sigStatus = verifyJwtHmacIfConfigured(data.accessToken);
    if (!user || sigStatus === 'invalid') {
      return NextResponse.json(
        { message: 'El token MFA verificado no es válido.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const existingCsrf = request.cookies.get(CSRF_COOKIE)?.value;
    const response = NextResponse.json(
      {
        mfaRequired: false,
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
        },
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
    setSessionCookies(response, request, {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      expiresIn: data.expiresIn,
    });
    ensureCsrfCookie(response, request, existingCsrf);
    return response;
  } catch {
    return NextResponse.json(
      { message: 'Error al validar el código MFA con el servidor.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
