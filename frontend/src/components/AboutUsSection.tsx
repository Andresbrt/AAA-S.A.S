"use client";

import { useEffect, useRef, useState } from 'react';
import Image from '@/components/ResilientImage';
import { motion, Variants } from 'framer-motion';
import { Building2, ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import type { AboutGalleryItem, CompanyInfo } from '@/lib/api';

interface AboutUsSectionProps {
  company?: Partial<CompanyInfo> | null;
  aboutGallery?: AboutGalleryItem[] | null;
}

export default function AboutUsSection({ company, aboutGallery }: AboutUsSectionProps) {
  const images = Array.isArray(aboutGallery) ? aboutGallery : [];
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const safeIndex = images.length > 0 ? activeIndex % images.length : 0;
  const currentImage = images.length > 0 ? images[safeIndex] : null;
  const hasMultiple = images.length > 1;

  const goPrev = () => {
    if (!hasMultiple) return;
    setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const goNext = () => {
    if (!hasMultiple) return;
    setActiveIndex((prev) => (prev + 1) % images.length);
  };

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowLeft' && hasMultiple) {
        setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
      }
      if (e.key === 'ArrowRight' && hasMultiple) {
        setActiveIndex((prev) => (prev + 1) % images.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, hasMultiple, images.length]);

  const staggerContainer: Variants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.2 }
    }
  };

  const slideUp: Variants = {
    hidden: { opacity: 0, y: 30 },
    show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: "easeOut" } }
  };

  const slideLeft: Variants = {
    hidden: { opacity: 0, x: 50 },
    show: { opacity: 1, x: 0, transition: { duration: 0.8, ease: "easeOut" } }
  };

  return (
    <section
      id="nosotros"
      aria-label="Información corporativa de Grupo AAA"
      title="Acerca de nuestra constructora inmobiliaria Grupo AAA"
      className="py-16 lg:py-24 px-4 sm:px-6 lg:px-8 bg-white border-t border-gray-100 overflow-hidden"
    >
      <div className="container mx-auto max-w-7xl">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-center">
          {/* Text Content */}
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, margin: "-100px" }}
          >
            <motion.p
              variants={slideUp}
              title="Nuestros valores corporativos"
              className="text-black uppercase tracking-widest text-xs font-bold mb-4 bg-gray-100 inline-block px-4 py-1.5 rounded-full border border-gray-200"
            >
              TRAYECTORIA & CONFIANZA
            </motion.p>
            <motion.h2
              variants={slideUp}
              title="Quiénes somos - Grupo AAA S.A.S Constructora"
              className="text-4xl lg:text-5xl font-bold text-[var(--color-caribbean-dark)] mb-6 leading-tight"
            >
              Quiénes Somos · Grupo AAA S.A.S
            </motion.h2>
            <motion.div
              variants={slideUp}
              className="text-gray-600 text-sm md:text-base leading-relaxed space-y-6 mb-10"
            >
              <div
                className="relative pl-6 border-l-2 border-gray-100 hover:border-black transition-colors duration-300"
                title="Misión corporativa de Grupo AAA"
              >
                <div className="absolute left-[-5px] top-1 w-2 h-2 rounded-full bg-black" />
                <h3 className="font-bold text-[var(--color-caribbean-dark)] mb-2 uppercase tracking-wide text-sm">
                  Misión
                </h3>
                <p>
                  {company?.mission ||
                    "Desarrollar y comercializar proyectos inmobiliarios que generen valor y bienestar para nuestros clientes, ofreciendo inmuebles con potencial de crecimiento, calidad y ubicación estratégica. Trabajamos con compromiso, transparencia y responsabilidad, acompañando a nuestros clientes durante el proceso de adquisición y construyendo relaciones basadas en la confianza."}
                </p>
              </div>
              <div
                className="relative pl-6 border-l-2 border-gray-100 hover:border-black transition-colors duration-300"
                title="Visión corporativa de Grupo AAA"
              >
                <div className="absolute left-[-5px] top-1 w-2 h-2 rounded-full bg-black" />
                <h3 className="font-bold text-[var(--color-caribbean-dark)] mb-2 uppercase tracking-wide text-sm">
                  Visión
                </h3>
                <p>
                  {company?.vision ||
                    "Consolidarnos como una empresa referente en el sector inmobiliario, reconocida por la calidad de nuestros proyectos, la confianza de nuestros clientes y nuestra capacidad para identificar y desarrollar oportunidades de inversión. Buscamos crecer de manera sostenible, ampliando nuestro portafolio y contribuyendo al desarrollo de espacios que mejoren la calidad de vida y generen valor a largo plazo."}
                </p>
              </div>
            </motion.div>

            {/* Stats Grid */}
            <motion.div
              variants={slideUp}
              className="grid grid-cols-2 md:grid-cols-4 gap-4"
              aria-label="Estadísticas de la empresa"
            >
              <div
                className="group bg-gray-50 hover:bg-white rounded-2xl p-4 text-center border border-gray-100 hover:shadow-lg transition-all duration-300 cursor-default hover:-translate-y-1"
                title="Más de 5 años de trayectoria en el sector inmobiliario"
              >
                <p className="text-2xl font-bold text-[var(--color-caribbean-blue)] mb-1 group-hover:scale-110 transition-transform">
                  +5
                </p>
                <p className="text-xs text-gray-500 font-medium">
                  Años de<br />Trayectoria
                </p>
              </div>
              <div
                className="group bg-gray-50 hover:bg-white rounded-2xl p-4 text-center border border-gray-100 hover:shadow-lg transition-all duration-300 cursor-default hover:-translate-y-1"
                title="2 grandes proyectos inmobiliarios desarrollados"
              >
                <p className="text-2xl font-bold text-[var(--color-caribbean-blue)] mb-1 group-hover:scale-110 transition-transform">
                  +2
                </p>
                <p className="text-xs text-gray-500 font-medium">
                  Grandes<br />Proyectos
                </p>
              </div>
              <div
                className="group bg-gray-50 hover:bg-white rounded-2xl p-4 text-center border border-gray-100 hover:shadow-lg transition-all duration-300 cursor-default hover:-translate-y-1"
                title="Más de 10 hectáreas de tierra gestionadas para proyectos campestres"
              >
                <p className="text-2xl font-bold text-[var(--color-caribbean-blue)] mb-1 group-hover:scale-110 transition-transform">
                  +10
                </p>
                <p className="text-xs text-gray-500 font-medium">
                  Hectáreas<br />Gestionadas
                </p>
              </div>
              <div
                className="group bg-gray-50 hover:bg-white rounded-2xl p-4 text-center border border-gray-100 hover:shadow-lg transition-all duration-300 cursor-default hover:-translate-y-1"
                title="Garantizamos seguridad jurídica con 100% blindaje notarial en nuestras ventas"
              >
                <p className="text-2xl font-bold text-[var(--color-caribbean-blue)] mb-1 group-hover:scale-110 transition-transform">
                  100%
                </p>
                <p className="text-xs text-gray-500 font-medium">
                  Blindaje<br />Notarial
                </p>
              </div>
            </motion.div>
          </motion.div>

          {/* Managed Gallery Carousel / Discreet Empty State */}
          <motion.div
            variants={slideLeft}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, margin: "-100px" }}
            className="relative pb-10 md:pb-6"
          >
            {currentImage ? (
              <div
                role="region"
                aria-roledescription={hasMultiple ? "carousel" : undefined}
                aria-label="Galería fotográfica de Quiénes Somos"
                tabIndex={hasMultiple ? 0 : undefined}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') goPrev();
                  if (e.key === 'ArrowRight') goNext();
                }}
                onTouchStart={(e) => {
                  touchStartX.current = e.touches[0]?.clientX ?? null;
                }}
                onTouchEnd={(e) => {
                  if (touchStartX.current === null || !hasMultiple) return;
                  const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
                  const delta = endX - touchStartX.current;
                  touchStartX.current = null;
                  if (Math.abs(delta) > 40) {
                    if (delta > 0) goPrev();
                    else goNext();
                  }
                }}
                className="relative h-[440px] sm:h-[500px] w-full rounded-[2rem] overflow-hidden shadow-[0_20px_50px_rgba(55,111,135,0.2)] bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-caribbean-blue)]"
              >
                <Image
                  key={currentImage.mediaFileId}
                  src={currentImage.url}
                  alt={
                    currentImage.altText?.trim() ||
                    `Fotografía institucional de Grupo AAA (${safeIndex + 1} de ${images.length})`
                  }
                  fill
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#376F87]/55 via-transparent to-black/25 pointer-events-none" />

                {/* Top Controls Bar: indicators + expand button (never overlapped by bottom quote) */}
                <div className="absolute top-4 inset-x-4 z-20 flex items-center justify-between gap-2">
                  {hasMultiple ? (
                    <div
                      className="inline-flex items-center gap-1.5 rounded-full bg-black/55 backdrop-blur-md px-3 py-1.5"
                      aria-label="Indicadores de la galería"
                    >
                      {images.map((img, idx) => (
                        <button
                          key={img.mediaFileId}
                          type="button"
                          onClick={() => setActiveIndex(idx)}
                          aria-label={`Ver imagen ${idx + 1} de ${images.length}`}
                          aria-current={idx === safeIndex ? "true" : undefined}
                          className={`h-2 rounded-full transition-all cursor-pointer ${
                            idx === safeIndex
                              ? "w-6 bg-white"
                              : "w-2 bg-white/50 hover:bg-white/80"
                          }`}
                        />
                      ))}
                    </div>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    aria-label="Ampliar fotografía"
                    className="inline-flex items-center gap-1.5 rounded-full bg-black/55 hover:bg-black/75 text-white text-xs font-medium px-3 py-1.5 backdrop-blur-md transition-colors cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    Ampliar
                  </button>
                </div>

                {/* Prev / Next Arrows (only when 2+ images, centered vertically above quote) */}
                {hasMultiple && (
                  <>
                    <button
                      type="button"
                      onClick={goPrev}
                      aria-label="Imagen anterior"
                      className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      aria-label="Siguiente imagen"
                      className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>
            ) : (
              /* Discreet institutional empty state (no external stock photos) */
              <div
                aria-label="Galería institucional en preparación"
                className="relative h-[440px] sm:h-[500px] w-full rounded-[2rem] overflow-hidden border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-[#376F87]/10 flex flex-col items-center justify-center text-center px-8 pb-20 shadow-sm"
              >
                <div className="w-16 h-16 rounded-2xl bg-[#376F87]/10 text-[var(--color-caribbean-blue)] flex items-center justify-center mb-4">
                  <Building2 className="w-8 h-8" />
                </div>
                <p className="text-base font-bold text-[var(--color-caribbean-dark)]">
                  Grupo AAA S.A.S · Caribe Colombiano
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs">
                  Galería institucional administrada desde el panel corporativo.
                </p>
              </div>
            )}

            {/* Floating Quote Card (kept cleanly at bottom, never overlapping arrows/top controls) */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.3, duration: 0.5 }}
              viewport={{ once: true }}
              className="relative -mt-12 mx-auto w-[92%] md:w-[88%] bg-white/95 backdrop-blur-md p-5 md:p-6 rounded-2xl shadow-xl border-l-4 border-[var(--color-caribbean-blue)] z-10"
              title="Promesa de valor de la Dirección General de Grupo AAA"
            >
              <p className="text-sm italic text-gray-700 mb-3 font-medium">
                &quot;Transformamos la tierra caribeña en un patrimonio seguro para tu familia y tus futuras generaciones.&quot;
              </p>
              <p className="text-xs font-bold text-[var(--color-caribbean-dark)] uppercase tracking-wider flex items-center gap-2">
                <span className="w-4 h-[1px] bg-[var(--color-gold-accent)] inline-block"></span>
                Dirección General Grupo AAA
              </p>
            </motion.div>
          </motion.div>
        </div>
      </div>

      {/* Fullscreen Lightbox Modal */}
      {lightboxOpen && currentImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Vista ampliada de fotografía de Quiénes Somos"
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="relative w-full max-w-5xl h-[80vh] flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Cerrar vista ampliada"
              className="absolute -top-2 right-0 z-30 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative w-full h-full">
              <Image
                src={currentImage.url}
                alt={
                  currentImage.altText?.trim() ||
                  `Fotografía ampliada de Grupo AAA (${safeIndex + 1} de ${images.length})`
                }
                fill
                sizes="100vw"
                className="object-contain"
              />
            </div>

            {hasMultiple && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Imagen anterior en vista ampliada"
                  className="absolute left-2 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Siguiente imagen en vista ampliada"
                  className="absolute right-2 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
