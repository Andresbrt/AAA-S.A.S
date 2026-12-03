import { NextRequest, NextResponse } from 'next/server';
import {
  CSRF_COOKIE,
  clearAllAuthCookies,
  ensureCsrfCookie,
  extractBackendErrorMessage,
  getBackendApiBaseUrl,
  parseAccessTokenClaims,
  setMfaCookie,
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

  let body: { email?: unknown; password?: unknown };
  try {
    body = (await request.json()) as { email?: unknown; password?: unknown };
  } catch {
    return NextResponse.json(
      { message: 'Cuerpo de solicitud JSON inválido.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) {
    return NextResponse.json(
      { message: 'Correo y contraseña requeridos.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const baseUrl = getBackendApiBaseUrl();
    const backendRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ email, password }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    if (!backendRes.ok) {
      const msg = await extractBackendErrorMessage(
        backendRes,
        backendRes.status === 429
          ? 'Demasiados intentos. Intenta nuevamente en unos minutos.'
          : 'Credenciales inválidas'
      );
      return NextResponse.json(
        { message: msg },
        { status: backendRes.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const data = (await backendRes.json()) as {
      mfaRequired?: boolean;
      mfaToken?: string;
      accessToken?: string;
      refreshToken?: string;
      expiresIn?: number;
    };

    const existingCsrf = request.cookies.get(CSRF_COOKIE)?.value;

    if (data.mfaRequired) {
      if (!data.mfaToken) {
        return NextResponse.json(
          { message: 'Respuesta MFA inválida del servidor.' },
          { status: 502, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const response = NextResponse.json(
        { mfaRequired: true },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
      clearAllAuthCookies(response, request);
      setMfaCookie(response, request, data.mfaToken);
      ensureCsrfCookie(response, request, existingCsrf);
      return response;
    }

    if (!data.accessToken || !data.refreshToken) {
      return NextResponse.json(
        { message: 'No se recibió una sesión válida del servidor.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const user = parseAccessTokenClaims(data.accessToken);
    const sigStatus = verifyJwtHmacIfConfigured(data.accessToken);
    if (!user || sigStatus === 'invalid') {
      return NextResponse.json(
        { message: 'El token recibido no es válido o no tiene permisos administrativos.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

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
      { message: 'Error al comunicarse con el servidor de autenticación.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
