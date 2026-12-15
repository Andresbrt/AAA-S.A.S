"use client";

import {
  resolveProjectCardImage,
  resolveProjectLogo,
} from '@/lib/project-media';
import Image from '@/components/ResilientImage';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { PiSparkleLight, PiMapPinLight, PiCubeLight, PiWhatsappLogoLight } from 'react-icons/pi';
import { AlertCircle, Mail, PhoneCall, RotateCw } from 'lucide-react';
import type { CompanyInfo, ProjectSummary } from '@/lib/api';
import { buildWhatsAppUrl, COMPANY_EMAIL, getCompanyPhoneDisplay } from '@/lib/contact';
import { formatProjectPrice, getProjectSeaDistance } from '@/lib/project-presentation';

export default function ProjectsPortfolio({
  projects,
  loadError = false,
  errorMessage,
  staleUpdatedAt,
  company,
}: {
  projects: ProjectSummary[];
  loadError?: boolean;
  errorMessage?: string;
  staleUpdatedAt?: string;
  company?: CompanyInfo;
}) {
  const router = useRouter();
  const displayProjects = projects || [];
  const contactPhone = getCompanyPhoneDisplay(company?.contactPhone);
  const contactEmail = company?.contactEmail || COMPANY_EMAIL;

  return (
    <section id="proyectos" className="py-32 px-6 lg:px-8 relative bg-[#F9F8F6]">
      {/* Elementos decorativos */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none opacity-20">
        <div className="absolute -top-40 -right-40 w-96 h-96 bg-[var(--color-gold-accent)] rounded-full blur-[100px]" />
        <div className="absolute bottom-20 -left-20 w-72 h-72 bg-[var(--color-caribbean-blue)] rounded-full blur-[80px]" />
      </div>

      <div className="container mx-auto max-w-7xl relative z-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8 }}
          className="text-center mb-16"
        >
          <p className="text-[var(--color-gold-accent)] uppercase tracking-[0.2em] text-xs font-bold mb-3">
            DESARROLLOS INMOBILIARIOS EXCLUSIVOS
          </p>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-[var(--color-caribbean-dark)] mb-4 tracking-tight font-sans">
            Portafolio de Proyectos
          </h2>
          <div className="w-16 h-1 bg-[var(--color-gold-accent)] mx-auto mb-6"></div>
          <p className="text-gray-500 max-w-2xl mx-auto text-lg">
            Conoce nuestros proyectos campestres, residenciales y costeros estratégicamente estructurados en Córdoba y el Caribe colombiano.
          </p>
        </motion.div>

        {loadError ? (
          <div
            role="alert"
            className="max-w-3xl mx-auto bg-white rounded-3xl border border-amber-200 shadow-lg p-8 sm:p-10 text-center"
          >
            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto mb-4">
              <AlertCircle className="w-7 h-7" />
            </div>
            <h3 className="text-2xl font-bold text-[var(--color-caribbean-dark)] mb-3">
              No pudimos consultar el portafolio en tiempo real
            </h3>
            <p className="text-gray-600 text-sm sm:text-base mb-6 leading-relaxed">
              {errorMessage ||
                'En este momento no fue posible cargar los proyectos destacados ni sus precios vigentes desde el servidor.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 mb-6">
              <button
                type="button"
                onClick={() => router.refresh()}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[var(--color-caribbean-dark)] text-white font-semibold text-sm hover:bg-[#2b596d] transition-colors cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
                Reintentar
              </button>
              <a
                href={buildWhatsAppUrl('Hola, quiero recibir información actualizada sobre los proyectos de Grupo AAA.')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#25D366] hover:bg-[#1ebd5b] text-white font-semibold text-sm transition-colors"
              >
                <PiWhatsappLogoLight className="w-5 h-5" />
                Escribir por WhatsApp
              </a>
            </div>
            <div className="pt-4 border-t border-gray-100 flex flex-wrap justify-center gap-6 text-xs text-gray-600">
              <a
                href={buildWhatsAppUrl('Hola, quiero recibir información por teléfono.')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-[var(--color-caribbean-dark)] font-medium"
              >
                <PhoneCall className="w-4 h-4" />
                {contactPhone}
              </a>
              <a
                href={`mailto:${contactEmail}`}
                className="inline-flex items-center gap-1.5 hover:text-[var(--color-caribbean-dark)] font-medium"
              >
                <Mail className="w-4 h-4" />
                {contactEmail}
              </a>
            </div>
          </div>
        ) : displayProjects.length === 0 ? (
          <div className="max-w-2xl mx-auto bg-white rounded-3xl border border-gray-200 shadow-sm p-8 sm:p-10 text-center">
            <h3 className="text-xl font-bold text-[var(--color-caribbean-dark)] mb-2">
              No hay proyectos destacados publicados en este momento
            </h3>
            <p className="text-gray-600 text-sm mb-6">
              Explora el catálogo completo o comunícate con un asesor para conocer los desarrollos disponibles.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/proyectos" className="btn-primary-glow text-sm">
                Ver Catálogo Completo
              </Link>
              <a
                href={buildWhatsAppUrl('Hola, quisiera conocer los proyectos disponibles de Grupo AAA.')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-gray-300 text-[var(--color-caribbean-dark)] font-semibold text-sm hover:bg-gray-50"
              >
                <PiWhatsappLogoLight className="w-5 h-5" />
                WhatsApp: {contactPhone}
              </a>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {staleUpdatedAt && (
              <div
                role="status"
                className="max-w-2xl mx-auto px-4 py-2 text-center text-xs text-gray-500"
              >
                Precios y disponibilidad sujetos a confirmación con un asesor.
              </div>
            )}
            <div className={`grid grid-cols-1 ${displayProjects.length > 1 ? 'lg:grid-cols-2' : 'max-w-2xl mx-auto'} gap-10`}>
            {displayProjects.map((project, index) => {
              const cardBgImage = resolveProjectCardImage(project);
              const logo = resolveProjectLogo(project);

              return (
                <motion.div
                  key={project.id || index}
                  initial={{ opacity: 0, y: 40 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.8, delay: index * 0.2 }}
                  className="glass-card overflow-hidden flex flex-col group bg-white/60 shadow-lg hover:shadow-2xl transition-all duration-500 rounded-3xl border border-white/60"
                >
                  {/* Header Tags */}
                  <div className="flex justify-between items-center px-6 py-4 border-b border-white/40 text-xs font-medium text-gray-700 bg-white/40 backdrop-blur-md">
                    <span className="flex items-center gap-1.5 text-[var(--color-caribbean-dark)] font-bold tracking-wider uppercase">
                      <PiSparkleLight className="text-black" size={16} /> {project.tag || 'Proyecto Insignia'}
                    </span>
                    <span className="flex items-center gap-1.5 text-gray-800">
                      <PiMapPinLight className="text-black" size={16} /> {project.location || (project.cityName ? `${project.cityName}, ${project.departmentName || ''}`.replace(/,\s*$/, '') : 'San Bernardo del Viento, Córdoba')}
                    </span>
                  </div>

                  {/* Image Fotográfica Real (Sin distorsión) */}
                  <div className="relative h-72 w-full overflow-hidden bg-slate-900">
                    <Image
                      src={cardBgImage}
                      alt={project.name}
                      fill
                      sizes="(max-width: 768px) 100vw, 50vw"
                      className="object-cover transition-transform duration-700 group-hover:scale-105"
                    />

                    {/* Dark overlay cinemático */}
                    <div className="absolute inset-0 bg-gradient-to-t from-[var(--color-caribbean-dark)]/85 via-black/20 to-transparent" />

                    {/* Badge en la foto */}
                    <div className="absolute bottom-4 left-6 right-6 flex items-end justify-between">
                      <div>
                        <span className="inline-block px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-white/90 text-[var(--color-caribbean-dark)] shadow-md mb-2">
                          {project.status?.replace('_', ' ') || 'EN VENTAS'}
                        </span>
                        <h3 className="text-xl sm:text-2xl font-extrabold text-white font-sans tracking-tight drop-shadow-md">
                          {project.name}
                        </h3>
                      </div>

                      {(project.has3D || project.slug === 'corales-del-viento') && (
                        <div className="text-[11px] font-bold px-3 py-1.5 rounded-full shadow-lg backdrop-blur-md flex items-center gap-1.5 bg-white/95 text-black border border-white">
                          <PiCubeLight size={15} className="text-black" /> 3D Activo
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Content */}
                  <div className="p-8 flex flex-col flex-grow relative z-10 bg-white/40">
                    {logo && (
                      <div className="relative h-12 w-44 mb-4">
                        <Image
                          src={logo}
                          alt={`Logo ${project.name}`}
                          fill
                          className="object-contain object-left"
                        />
                      </div>
                    )}
                    <p className="text-gray-600 text-sm leading-relaxed mb-8 font-light">
                      {project.description || project.shortDescription || 'Consulta los detalles, ubicación y disponibilidad vigente de este proyecto.'}
                    </p>

                    {/* Metrics */}
                    <div className="grid grid-cols-3 gap-4 mb-8 pt-6 border-t border-[var(--color-gold-accent)]/20">
                      <div>
                        <p className="text-[10px] text-gray-500 mb-1 uppercase tracking-wider font-bold">Área</p>
                        <p className="text-sm font-bold text-[var(--color-caribbean-dark)]">{project.area || 'Consultar'}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-gray-500 mb-1 uppercase tracking-wider font-bold">
                          {project.priceUnit ? `Valor (${project.priceUnit})` : 'Valor Referencia'}
                        </p>
                        <p className="text-sm font-extrabold text-[var(--color-caribbean-blue)] tabular-nums">
                          {formatProjectPrice(project.minPrice, project.priceUnit)?.full ?? 'Consultar'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-gray-500 mb-1 uppercase tracking-wider font-bold">Ubicación</p>
                        <p className="text-sm font-bold text-[var(--color-caribbean-dark)]">
                          {getProjectSeaDistance(project) || project.cityName || project.location || 'Ver ficha'}
                        </p>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="mt-auto flex flex-col sm:flex-row gap-3">
                      <Link href={`/proyectos/${project.slug || 'condominio-campestre-corales-del-viento'}`} prefetch={true} className="w-full text-center btn-primary-glow shadow-none text-sm">
                        <span className="relative z-10">Ver Detalles del Proyecto</span>
                      </Link>
                    </div>
                  </div>
                </motion.div>
              );
            })}
            </div>
          </div>
        )}

        <div className="mt-16 text-center">
          <Link href="/proyectos" prefetch={true} className="inline-block btn-outline-gold px-10 py-4">
            Ver Portafolio Completo
          </Link>
        </div>
      </div>
    </section>
  );
}
