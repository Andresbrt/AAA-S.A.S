import { NextResponse } from 'next/server';
import { getBackendApiBaseUrl } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

/**
 * Read-only Backend health check used by /portal-asesores before submitting
 * credentials so Render Free cold starts can wake up cleanly without retrying POST /login.
 */
export async function GET() {
  try {
    const apiBase = getBackendApiBaseUrl();
    const origin = apiBase.replace(/\/api\/v1\/?$/, '');
    const res = await fetch(`${origin}/actuator/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });

    const health = res.ok ? await res.json().catch(() => null) : null;
    if (res.ok && health?.status === "UP") {
      return NextResponse.json(
        { ready: true },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      { ready: false, status: res.status },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { ready: false },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
