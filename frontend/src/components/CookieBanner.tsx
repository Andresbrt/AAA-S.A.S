'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CONSENT_CHANGE_EVENT,
  COOKIE_BANNER_VISIBILITY_EVENT,
  COOKIE_CONSENT_KEY,
  getCookieConsent,
  isAnalyticsExcludedPath,
  setCookieConsent,
} from '@/lib/analytics';

export default function CookieBanner() {
  const pathname = usePathname();
  const [isVisible, setIsVisible] = useState(false);

  const isExcluded = isAnalyticsExcludedPath(pathname);

  useEffect(() => {
    if (isExcluded) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    if (getCookieConsent() === null) {
      // Small delay so it doesn't pop up instantly on page load
      timer = setTimeout(() => setIsVisible(true), 1500);
    }

    const handleConsentChange = () => {
      if (getCookieConsent() !== null) {
        setIsVisible(false);
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === COOKIE_CONSENT_KEY) {
        handleConsentChange();
      }
    };

    window.addEventListener(CONSENT_CHANGE_EVENT, handleConsentChange);
    window.addEventListener('storage', handleStorage);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(CONSENT_CHANGE_EVENT, handleConsentChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, [isExcluded, pathname]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent<boolean>(COOKIE_BANNER_VISIBILITY_EVENT, {
        detail: isVisible && !isExcluded,
      })
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent<boolean>(COOKIE_BANNER_VISIBILITY_EVENT, {
          detail: false,
        })
      );
    };
  }, [isVisible, isExcluded]);

  if (isExcluded) {
    return null;
  }

  const acceptCookies = () => {
    setCookieConsent('accepted');
    setIsVisible(false);
  };

  const rejectCookies = () => {
    setCookieConsent('rejected');
    setIsVisible(false);
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="fixed bottom-0 left-0 w-full z-50 p-4 sm:p-6 md:px-10"
        >
          <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-gray-200 p-6 flex flex-col md:flex-row items-center justify-between max-w-6xl mx-auto gap-6 relative overflow-hidden">
            {/* Decorative accent */}
            <div className="absolute top-0 left-0 w-1 h-full bg-[var(--color-caribbean-blue)]"></div>
            
            <div className="flex-1">
              <h3 className="text-lg font-bold text-[var(--color-caribbean-dark)] mb-2 flex items-center gap-2">
                <span>🍪</span> Preferencias de Privacidad y Cookies
              </h3>
              <p className="text-sm text-gray-600 leading-relaxed">
                Utilizamos cookies esenciales para el funcionamiento del sitio y, solo con tu autorización, cookies opcionales de analítica para medir el tráfico. Puedes aceptarlas o rechazarlas en cualquier momento. Consulta nuestra{' '}
                <Link
                  href="/legal/politica-de-privacidad"
                  className="text-[var(--color-caribbean-blue)] underline hover:text-[var(--color-caribbean-dark)] font-medium transition-colors"
                >
                  Política de Tratamiento de Datos Personales
                </Link>.
              </p>
            </div>
            
            <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto shrink-0">
              <Link 
                href="/legal/politica-de-privacidad" 
                onClick={() => setIsVisible(false)}
                className="px-5 py-3 rounded-xl border border-gray-200 text-gray-600 font-medium hover:bg-gray-50 text-sm transition-colors text-center"
              >
                Más información
              </Link>
              <button
                type="button"
                onClick={rejectCookies}
                className="px-6 py-3 rounded-xl border border-gray-300 text-gray-700 font-semibold hover:bg-gray-100 text-sm transition-colors text-center cursor-pointer"
              >
                Rechazar
              </button>
              <button 
                type="button"
                onClick={acceptCookies}
                className="px-8 py-3 rounded-xl bg-[var(--color-caribbean-blue)] text-white font-bold hover:bg-[var(--color-caribbean-dark)] text-sm transition-all hover:-translate-y-0.5 shadow-lg shadow-[var(--color-caribbean-blue)]/30 cursor-pointer"
              >
                Aceptar
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
