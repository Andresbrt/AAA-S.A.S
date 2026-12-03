"use client";
import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { CONSENT_CHANGE_EVENT, getCookieConsent } from '@/lib/analytics';
import { PiInstagramLogoLight, PiTiktokLogoLight, PiFacebookLogoLight, PiX } from 'react-icons/pi';

export default function SocialPopup() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (
      pathname?.startsWith('/admin') || 
      pathname?.startsWith('/portal-asesores') || 
      pathname?.startsWith('/login')
    ) {
      setIsOpen(false);
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      // Let visitors make their privacy choice before displaying promotional UI.
      if (getCookieConsent() === null) return;
      try {
        if (sessionStorage.getItem('hasSeenSocialPopup')) return;
      } catch { return; }
      timer = setTimeout(() => setIsOpen(true), 3000);
    };
    schedule();
    window.addEventListener(CONSENT_CHANGE_EVENT, schedule);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(CONSENT_CHANGE_EVENT, schedule);
    };
  }, [pathname]);

  const closePopup = () => {
    setIsOpen(false);
    try { sessionStorage.setItem('hasSeenSocialPopup', 'true'); } catch { /* Storage may be unavailable. */ }
  };

  if (
    !isOpen ||
    pathname?.startsWith('/admin') || 
    pathname?.startsWith('/portal-asesores') || 
    pathname?.startsWith('/login')
  ) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-300">
      <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl relative overflow-hidden animate-in slide-in-from-bottom-10 duration-500">
        
        {/* Decorative Header */}
        <div className="h-32 bg-[var(--color-caribbean-dark)] relative overflow-hidden flex items-center justify-center">
          <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1500382017468-9049fed747ef?q=80&w=2064&auto=format&fit=crop')] bg-cover bg-center opacity-20" />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--color-caribbean-dark)] to-transparent" />
          
          <h3 className="relative z-10 text-white font-sans text-2xl font-bold tracking-tight">
            ¡Únete al Grupo AAA!
          </h3>
        </div>

        {/* Close Button */}
        <button
          type="button"
          aria-label="Cerrar invitación a redes sociales"
          onClick={closePopup}
          className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center bg-white hover:bg-gray-100 text-black rounded-full transition-colors z-20 shadow-md"
        >
          <PiX className="w-5 h-5 text-black" />
        </button>

        {/* Content */}
        <div className="p-8 text-center">
          <p className="text-gray-600 mb-8 font-light leading-relaxed">
            Descubre los mejores proyectos campestres y síguenos para estar al tanto de 
            nuevos lanzamientos, avances de obra y <strong className="text-[var(--color-gold-accent)] font-medium">ofertas exclusivas</strong>.
          </p>

          <div className="flex justify-center gap-4 mb-6">
            <a 
              href="https://www.instagram.com/grupoaaa_inversiones?stkn=M204eDJoaWJuZXRs" 
              target="_blank" 
              rel="noopener noreferrer"
              onClick={closePopup}
              className="w-14 h-14 rounded-2xl bg-white border border-gray-200 shadow-sm flex items-center justify-center text-black hover:bg-black hover:text-white transition-all duration-300 hover:shadow-lg hover:-translate-y-1"
            >
              <PiInstagramLogoLight className="w-8 h-8 text-black" />
            </a>
            
            <a 
              href="https://www.tiktok.com/@grupo.aaa?_r=1&_t=ZS-9A6rSjywCjl" 
              target="_blank" 
              rel="noopener noreferrer"
              onClick={closePopup}
              className="w-14 h-14 rounded-2xl bg-white border border-gray-200 shadow-sm flex items-center justify-center text-black hover:bg-black hover:text-white transition-all duration-300 hover:shadow-lg hover:-translate-y-1"
            >
              <PiTiktokLogoLight className="w-8 h-8 text-black" />
            </a>
            
            <a 
              href="https://www.facebook.com/share/1CYRi2nCtT/?mibextid=wwXIfr" 
              target="_blank" 
              rel="noopener noreferrer"
              onClick={closePopup}
              className="w-14 h-14 rounded-2xl bg-white border border-gray-200 shadow-sm flex items-center justify-center text-black hover:bg-black hover:text-white transition-all duration-300 hover:shadow-lg hover:-translate-y-1"
            >
              <PiFacebookLogoLight className="w-8 h-8 text-black" />
            </a>
          </div>

          <button onClick={closePopup} className="text-sm text-gray-400 hover:text-gray-600 underline underline-offset-4 transition-colors">
            En otro momento
          </button>
        </div>
      </div>
    </div>
  );
}
