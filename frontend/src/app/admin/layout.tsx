import { type ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AdminShell from "@/components/admin/AdminShell";
import { ACCESS_COOKIE, verifyServerAccessToken } from "@/lib/auth-session";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value;
  const verifiedUser = await verifyServerAccessToken(accessToken, {
    alwaysVerifyBackend: true,
  });

  if (!verifiedUser) {
    redirect("/portal-asesores");
  }

  const apiUrl = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "";
  const isLocalContext =
    process.env.NODE_ENV === "development" ||
    apiUrl.includes("127.0.0.1") ||
    apiUrl.includes("localhost");

  let verifiedIsolatedLocalE2e = false;
  if (isLocalContext && apiUrl) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1000);
      const statusRes = await fetch(`${apiUrl.replace(/\/$/, "")}/public/local-e2e-status`, {
        cache: "no-store",
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (statusRes.ok) {
        const payload = (await statusRes.json()) as { isolatedLocalE2e?: boolean };
        verifiedIsolatedLocalE2e = payload.isolatedLocalE2e === true;
      }
    } catch {
      verifiedIsolatedLocalE2e = false;
    }
  }

  return (
    <AdminShell>
      {isLocalContext && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 flex items-center justify-between gap-2"
        >
          {verifiedIsolatedLocalE2e ? (
            <span>
              <strong>ENTORNO LOCAL AISLADO VERIFICADO</strong> · Base de datos desechable y almacenamiento temporal en /tmp (no definitivo).
            </span>
          ) : (
            <span>
              <strong>Entorno local:</strong> destino de datos por verificar.
            </span>
          )}
        </div>
      )}
      {children}
    </AdminShell>
  );
}
