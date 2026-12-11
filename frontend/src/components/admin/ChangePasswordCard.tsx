"use client";

import { useState } from "react";
import { Eye, EyeOff, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { changePassword, logoutSession } from "@/lib/api";

const PASSWORD_POLICY =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s])\S+$/;

export default function ChangePasswordCard() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setErrorMsg("Completa todos los campos de contraseña.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("La nueva contraseña y su confirmación no coinciden.");
      return;
    }
    if (newPassword.length < 10 || newPassword.length > 72) {
      setErrorMsg("La nueva contraseña debe tener entre 10 y 72 caracteres.");
      return;
    }
    if (!PASSWORD_POLICY.test(newPassword)) {
      setErrorMsg(
        "Debe incluir mayúscula, minúscula, número, carácter especial y no contener espacios."
      );
      return;
    }

    setSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success(
        "Contraseña actualizada. Por seguridad, inicia sesión nuevamente."
      );
      try {
        await logoutSession();
      } catch {
        // Ignore logout errors if token was already revoked by backend
      }
      window.location.href = "/portal-asesores";
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "No se pudo cambiar la contraseña.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="change-password-heading"
      className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 xl:col-span-2"
    >
      <div className="border-b border-slate-100 pb-4 mb-5">
        <h3
          id="change-password-heading"
          className="text-lg font-bold text-slate-900 flex items-center gap-2"
        >
          <KeyRound className="w-5 h-5 text-blue-600" />
          Seguridad de la Cuenta — Cambiar Contraseña
        </h3>
        <p className="text-sm text-slate-500 mt-1">
          Al cambiar tu contraseña se cerrará la sesión actual y deberás ingresar nuevamente con la nueva clave.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
        <div>
          <label
            htmlFor="current-password"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Contraseña actual
          </label>
          <div className="relative">
            <input
              id="current-password"
              type={showCurrent ? "text" : "password"}
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full border border-slate-200 rounded-lg pl-3 pr-9 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
            />
            <button
              type="button"
              onClick={() => setShowCurrent((v) => !v)}
              aria-label={showCurrent ? "Ocultar contraseña actual" : "Ver contraseña actual"}
              className="absolute inset-y-0 right-0 px-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="new-password"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Nueva contraseña
          </label>
          <div className="relative">
            <input
              id="new-password"
              type={showNew ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={10}
              maxLength={72}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full border border-slate-200 rounded-lg pl-3 pr-9 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
            />
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              aria-label={showNew ? "Ocultar nueva contraseña" : "Ver nueva contraseña"}
              className="absolute inset-y-0 right-0 px-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label
            htmlFor="confirm-password"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Confirmar nueva contraseña
          </label>
          <input
            id="confirm-password"
            type={showNew ? "text" : "password"}
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={72}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
          />
        </div>

        <div className="md:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            Mínimo 10 caracteres, mayúscula, minúscula, número, carácter especial y sin espacios.
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
            {submitting ? "Actualizando..." : "Cambiar contraseña"}
          </button>
        </div>
      </form>
    </section>
  );
}
