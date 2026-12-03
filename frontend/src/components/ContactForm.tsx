'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import axios from 'axios';
import { apiClient } from '@/services/apiClient';
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import { toast } from 'sonner';
import { trackLeadSubmit } from '@/lib/analytics';
import { buildWhatsAppUrl, COMPANY_PHONE_DISPLAY } from '@/lib/contact';

function extractLeadErrorMessage(error: unknown): string {
  const fallback =
    'Ocurrió un error al enviar el formulario. Por favor intenta nuevamente o contáctanos por WhatsApp.';

  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | { detail?: string; message?: string; code?: string }
      | undefined;

    if (data?.code === 'INVALID_CAPTCHA') {
      return (
        data.detail ||
        data.message ||
        'La verificación de seguridad (CAPTCHA) expiró o no es válida. Por favor complétala nuevamente.'
      );
    }

    if (typeof data?.detail === 'string' && data.detail.trim()) {
      return data.detail;
    }
    if (typeof data?.message === 'string' && data.message.trim()) {
      return data.message;
    }
    if (error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED') {
      return 'No fue posible conectar con el servidor en este momento. Por favor intenta nuevamente o escríbenos por WhatsApp.';
    }
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return fallback;
}

export default function ContactForm() {
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    message: '',
    dataConsent: false,
    honeypot: '', // Anti-spam fallback
  });

  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [turnstileToken, setTurnstileToken] = useState<string>('');
  const turnstileRef = useRef<TurnstileInstance | null>(null);

  const siteKey =
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
    (process.env.NODE_ENV !== 'production' ? '1x00000000000000000000AA' : '');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData((prev) => ({ ...prev, [name]: checked }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const resetCaptcha = () => {
    setTurnstileToken('');
    turnstileRef.current?.reset();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.dataConsent) {
      toast.error('Debes autorizar el tratamiento de datos personales (Ley 1581).');
      return;
    }

    if (!siteKey) {
      const configMsg =
        'La verificación de seguridad no está configurada en este entorno. Por favor contáctanos directamente por WhatsApp.';
      setStatus('error');
      setErrorMessage(configMsg);
      toast.error(configMsg);
      return;
    }

    if (!turnstileToken) {
      const missingCaptchaMsg =
        'Por favor completa la verificación de seguridad antes de continuar.';
      setStatus('error');
      setErrorMessage(missingCaptchaMsg);
      toast.error(missingCaptchaMsg);
      return;
    }

    setStatus('loading');
    setErrorMessage('');

    try {
      await apiClient.post('/public/leads', {
        ...formData,
        turnstileToken,
        origin: 'WEBSITE_CONTACT_FORM',
      });

      setStatus('success');
      trackLeadSubmit(formData.message || 'Contacto General Web');
      toast.success('¡Solicitud enviada con éxito! Un asesor VIP se comunicará contigo.');
      setFormData({
        fullName: '',
        email: '',
        phone: '',
        message: '',
        dataConsent: false,
        honeypot: '',
      });
      resetCaptcha();
    } catch (error: unknown) {
      console.error(error);
      const msg = extractLeadErrorMessage(error);
      setStatus('error');
      setErrorMessage(msg);
      resetCaptcha();
      toast.error(msg);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white/90 backdrop-blur-md p-8 md:p-10 max-w-2xl mx-auto w-full rounded-[2rem] shadow-[0_20px_50px_rgba(55,111,135,0.1)] border border-gray-100"
    >
      {status === 'success' && (
        <div
          role="alert"
          aria-live="polite"
          className="bg-green-50/80 border border-green-200 text-green-800 p-4 rounded-xl mb-6 text-center"
        >
          <p className="font-medium">¡Gracias por contactarnos!</p>
          <p className="text-sm mt-1">
            Hemos recibido tu solicitud y un asesor se pondrá en contacto contigo pronto.
          </p>
        </div>
      )}

      {status === 'error' && (
        <div
          role="alert"
          aria-live="polite"
          className="bg-red-50/80 border border-red-200 text-red-800 p-4 rounded-xl mb-6 text-center"
        >
          <p className="font-medium">No fue posible enviar tu solicitud</p>
          <p className="text-sm mt-1">
            {errorMessage ||
              'Por favor, intenta nuevamente o contáctanos directamente por WhatsApp.'}
          </p>
          <p className="text-xs mt-2">
            También puedes escribirnos por{' '}
            <a
              href={buildWhatsAppUrl('Hola, quiero solicitar asesoría sobre los proyectos de Grupo AAA.')}
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold"
            >
              WhatsApp ({COMPANY_PHONE_DISPLAY})
            </a>
            .
          </p>
        </div>
      )}

      {/* HONEYPOT (Invisible para usuarios) */}
      <input
        type="text"
        name="honeypot"
        value={formData.honeypot}
        onChange={handleChange}
        className="hidden"
        tabIndex={-1}
        autoComplete="off"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div>
          <label htmlFor="fullName" className="block text-sm font-medium text-gray-700 mb-2">
            Nombre Completo *
          </label>
          <input
            type="text"
            id="fullName"
            name="fullName"
            required
            value={formData.fullName}
            onChange={handleChange}
            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-caribbean-blue)] bg-white transition-all text-base md:text-sm"
            placeholder="Ej. Juan Pérez"
          />
        </div>
        <div>
          <label htmlFor="phone" className="block text-sm font-medium text-gray-700 mb-2">
            Teléfono / WhatsApp
          </label>
          <input
            type="tel"
            id="phone"
            name="phone"
            value={formData.phone}
            onChange={handleChange}
            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-caribbean-blue)] bg-white transition-all text-base md:text-sm"
            placeholder="Ej. +57 300 000 0000"
          />
        </div>
      </div>

      <div className="mb-6">
        <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
          Correo Electrónico *
        </label>
        <input
          type="email"
          id="email"
          name="email"
          required
          value={formData.email}
          onChange={handleChange}
          className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-caribbean-blue)] bg-white transition-all text-base md:text-sm"
          placeholder="tucorreo@ejemplo.com"
        />
      </div>

      <div className="mb-6">
        <label htmlFor="message" className="block text-sm font-medium text-gray-700 mb-2">
          ¿En qué proyecto estás interesado?
        </label>
        <textarea
          id="message"
          name="message"
          rows={4}
          value={formData.message}
          onChange={handleChange}
          className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-caribbean-blue)] bg-white transition-all resize-none text-base md:text-sm"
          placeholder="Escribe tu mensaje aquí..."
        ></textarea>
      </div>

      <div className="mb-8">
        <label className="flex items-start gap-3 cursor-pointer group">
          <div className="relative flex items-center pt-1">
            <input
              type="checkbox"
              name="dataConsent"
              required
              checked={formData.dataConsent}
              onChange={handleChange}
              className="peer h-5 w-5 cursor-pointer appearance-none rounded-md border border-gray-300 transition-all checked:border-[var(--color-caribbean-dark)] checked:bg-[var(--color-caribbean-dark)] hover:shadow-md"
            />
            <span className="absolute text-white opacity-0 peer-checked:opacity-100 top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 pointer-events-none">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-3.5 w-3.5"
                viewBox="0 0 20 20"
                fill="currentColor"
                stroke="currentColor"
                strokeWidth="1"
              >
                <path
                  fillRule="evenodd"
                  d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                  clipRule="evenodd"
                ></path>
              </svg>
            </span>
          </div>
          <span className="text-sm text-gray-600 font-light leading-relaxed">
            Autorizo el tratamiento de mis datos personales de acuerdo con la{' '}
            <Link
              href="/legal/politica-de-privacidad"
              className="text-[var(--color-caribbean-blue)] underline hover:text-[var(--color-caribbean-dark)] font-medium"
            >
              Política de Tratamiento de Datos (Ley 1581 de 2012)
            </Link>
            .
          </span>
        </label>
      </div>

      {/* Cloudflare Turnstile CAPTCHA */}
      {siteKey && (
        <div className="mb-8 flex justify-center">
          <Turnstile
            ref={turnstileRef}
            siteKey={siteKey}
            onSuccess={(token) => {
              setTurnstileToken(token);
              if (status === 'error') {
                setErrorMessage('');
              }
            }}
            onError={() => {
              setTurnstileToken('');
              turnstileRef.current?.reset();
              setErrorMessage(
                'No fue posible completar la verificación de seguridad. Por favor intenta nuevamente.'
              );
            }}
            onExpire={() => {
              setTurnstileToken('');
              turnstileRef.current?.reset();
              setErrorMessage(
                'La verificación de seguridad expiró. Por favor complétala nuevamente antes de enviar.'
              );
            }}
            options={{
              theme: 'light',
              language: 'es',
            }}
          />
        </div>
      )}

      <button
        type="submit"
        disabled={status === 'loading'}
        className="w-full bg-gradient-to-r from-[var(--color-caribbean-blue)] to-[#376F87] hover:from-[#2B586C] hover:to-[var(--color-caribbean-blue)] text-white shadow-lg shadow-[#376F87]/30 hover:shadow-xl hover:shadow-[#376F87]/40 transition-all duration-300 rounded-xl font-bold flex justify-center items-center py-4 text-lg hover:-translate-y-1 disabled:opacity-60"
      >
        {status === 'loading' ? (
          <span className="flex items-center gap-2">
            <svg
              className="animate-spin h-5 w-5 text-white"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              ></circle>
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              ></path>
            </svg>
            Procesando...
          </span>
        ) : (
          'Solicitar Asesoría'
        )}
      </button>
    </form>
  );
}
