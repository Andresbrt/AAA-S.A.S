export const dynamic = 'force-dynamic';

import { Metadata } from 'next';
import { Suspense } from 'react';
import { getPublicProjectData } from '@/lib/public-project-data';
import { getPublicPageData } from '@/lib/public-page-data';
import type { ProjectDetail } from '@/lib/api';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  resolveProjectHeroImage,
  resolveProjectLogo,
} from '@/lib/project-media';
import {
  DEFAULT_COMPANY_INFO,
  getCompanyInfo,
  getProperties,
} from '@/lib/api';
import { getBrowserApiBaseUrl } from '@/lib/api-url';
import Image from '@/components/ResilientImage';
import PublicFooter from '@/components/PublicFooter';
import PublicNavbar from '@/components/PublicNavbar';
import InteractiveMasterPlan from '@/components/InteractiveMasterPlan';
import ProjectGallery from '@/components/ProjectGallery';
import RetryButton from '@/components/RetryButton';
import { PiMapPinLight, PiWhatsappLogoLight } from 'react-icons/pi';
import {
  ShieldCheck,
  Waves,
  Sparkles,
  Flame,
  Trees,
  Car,
  Plane,
  CheckCircle2,
  Ruler,
  MapPin,
  AlertCircle,
  PhoneCall,
  Mail,
} from 'lucide-react';
import {
  buildWhatsAppUrl,
  COMPANY_EMAIL,
  getCompanyPhoneDisplay,
} from '@/lib/contact';

function getAmenityIcon(tag: string) {
  const t = tag.toLowerCase();
  if (t.includes('portería') || t.includes('seguridad'))
    return <ShieldCheck className="w-5 h-5 text-black stroke-[2.2]" />;
  if (t.includes('piscina') || t.includes('playa') || t.includes('mar'))
    return <Waves className="w-5 h-5 text-black stroke-[2.2]" />;
  if (t.includes('juegos') || t.includes('parque'))
    return <Sparkles className="w-5 h-5 text-black stroke-[2.2]" />;
  if (t.includes('bbq') || t.includes('asador'))
    return <Flame className="w-5 h-5 text-black stroke-[2.2]" />;
  if (t.includes('verde') || t.includes('ecol'))
    return <Trees className="w-5 h-5 text-black stroke-[2.2]" />;
  if (t.includes('vía') || t.includes('pavimentada'))
    return <Car className="w-5 h-5 text-black stroke-[2.2]" />;
  if (
    t.includes('montería') ||
    t.includes('tolú') ||
    t.includes('aeropuerto') ||
    t.includes('garzones') ||
    t.includes('morrosquillo')
  )
    return <Plane className="w-5 h-5 text-black stroke-[2.2]" />;
  if (
    t.includes('barranquilla') ||
    t.includes('santa marta') ||
    t.includes('isla fuerte') ||
    t.includes('coveñas') ||
    t.includes('conexión') ||
    t.includes('cerca')
  )
    return <MapPin className="w-5 h-5 text-black stroke-[2.2]" />;
  return <CheckCircle2 className="w-5 h-5 text-black stroke-[2.2]" />;
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

// SEO Metadata dinámico
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { result: projectRes } = await getPublicProjectData(slug);

  if (projectRes.status === 'not_found') {
    return {
      title: 'Proyecto No Encontrado',
      robots: { index: false, follow: false },
    };
  }

  if (projectRes.status === 'error') {
    return {
      title: 'Proyecto Inmobiliario',
      robots: { index: false, follow: false },
      description:
        'Información temporalmente no disponible. Contáctanos para conocer disponibilidad y precios vigentes.',
    };
  }

  const project = projectRes.data;
  const ogImage =
    project.bannerImageUrl ||
    project.mainImageUrl ||
    'https://xvderakdvfvmnuczamla.supabase.co/storage/v1/object/public/media/project/8b6c778a-7393-415d-9bb2-ba01dcdf6a41/72bd118c-ea71-4e02-9780-d98100681e0f-IMG_0533.JPG.webp';

  const canonicalSlug = project.slug || slug;
  const rawTitle = (project.metaTitle || project.name || 'Proyecto Inmobiliario')
    .replace(/\s*\|\s*Grupo AAA S\.A\.S\.?$/i, '')
    .trim();

  return {
    title: rawTitle,
    description: project.metaDescription || project.shortDescription,
    openGraph: {
      title: `${rawTitle} | Grupo AAA S.A.S`,
      description: project.metaDescription || project.shortDescription,
      url: `/proyectos/${canonicalSlug}`,
      images: [ogImage],
      type: 'website',
    },
    alternates: {
      canonical: `/proyectos/${canonicalSlug}`,
    },
  };
}

export default async function ProjectDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const [projectData, companyData] = await Promise.all([
    getPublicProjectData(slug),
    getPublicPageData('public-company', getCompanyInfo),
  ]);
  const projectRes = projectData.result;
  const companyRes = companyData.result;

  const company =
    companyRes.status === 'ok'
      ? companyRes.data.company
      : DEFAULT_COMPANY_INFO.company;
  const contactPhone = getCompanyPhoneDisplay(company?.contactPhone);
  const contactEmail = company?.contactEmail || COMPANY_EMAIL;

  if (projectRes.status === 'not_found') {
    notFound();
  }

  if (projectRes.status === 'error') {
    return (
      <main className="min-h-screen flex flex-col bg-[var(--background)]">
        <PublicNavbar variant="solid" />

        <section className="flex-grow flex items-center justify-center px-6 pt-36 pb-24">
          <div
            role="alert"
            className="max-w-2xl w-full bg-white rounded-[2rem] border border-amber-200 shadow-xl p-8 sm:p-12 text-center"
          >
            <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto mb-6">
              <AlertCircle className="w-8 h-8" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--color-caribbean-dark)] mb-3">
              No fue posible consultar este proyecto en tiempo real
            </h1>
            <p className="text-gray-600 text-sm sm:text-base leading-relaxed mb-8">
              {projectRes.message} Por seguridad comercial no mostramos precios ni disponibilidad de lotes sin verificar la información vigente en el servidor.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 mb-8">
              <RetryButton label="Reintentar" />
              <a
                href={buildWhatsAppUrl(
                  `Hola, quisiera recibir información actualizada y disponibilidad de lotes del proyecto (${slug}).`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#25D366] hover:bg-[#1ebd5b] text-white font-semibold text-sm transition-colors"
              >
                <PiWhatsappLogoLight className="w-5 h-5" />
                Consultar por WhatsApp
              </a>
              <Link
                href="/proyectos"
                className="inline-flex items-center justify-center px-5 py-3 rounded-xl border border-gray-300 text-[var(--color-caribbean-dark)] font-semibold text-sm hover:bg-gray-50 transition-colors"
              >
                Volver al catálogo
              </Link>
            </div>

            <div className="pt-6 border-t border-gray-100 flex flex-wrap justify-center gap-6 text-sm text-gray-600">
              <a
                href={buildWhatsAppUrl('Hola, necesito atención telefónica sobre un proyecto.')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 hover:text-[var(--color-caribbean-dark)] font-medium"
              >
                <PhoneCall className="w-4 h-4" />
                {contactPhone}
              </a>
              <a
                href={`mailto:${contactEmail}`}
                className="inline-flex items-center gap-2 hover:text-[var(--color-caribbean-dark)] font-medium"
              >
                <Mail className="w-4 h-4" />
                {contactEmail}
              </a>
            </div>
          </div>
        </section>

        <PublicFooter company={company} />
      </main>
    );
  }

  const project = projectRes.data;

  const unitPriceText = project.minPrice
    ? `$${project.minPrice.toLocaleString('es-CO')}`
    : '$260.000';

  const whatsappUrl = buildWhatsAppUrl(
    `Hola! Estoy interesado en el proyecto ${project.name} (${unitPriceText}/m²). ¿Me podrían brindar asesoría para separar mi lote?`
  );

  const officialMapUrl =
    'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d23158.58947186937!2d-76.01472060247147!3d9.349420335356847!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x8e59bf0031585ccb%3A0x778be77018f3c7ec!2sCondominio%20campestre%20corales%20del%20viento!5e1!3m2!1ses!2sco!4v1793217623126!5m2!1ses!2sco';
  let finalMapUrl = project.mapUrl || officialMapUrl;
  if (finalMapUrl && finalMapUrl.includes('<iframe') && finalMapUrl.includes('src="')) {
    const match = finalMapUrl.match(/src="([^"]+)"/);
    if (match) finalMapUrl = match[1];
  }

  const schemaJson = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: project.name,
    description:
      project.shortDescription ||
      project.description ||
      'Condominio Campestre en el Caribe Colombiano',
    url: `https://grupoaaa.com.co/proyectos/${project.slug}`,
    image:
      project.bannerImageUrl ||
      project.mainImageUrl ||
      '/images/image-unavailable.svg',
    address: {
      '@type': 'PostalAddress',
      addressLocality: project.cityName || 'San Bernardo del Viento',
      addressRegion: 'Córdoba',
      addressCountry: 'CO',
    },

  };

  // Determinar imagen de fondo del Hero y logotipo estrictamente por tipo asignado
  const heroBgImage = resolveProjectHeroImage(project);
  const logoDisplay = resolveProjectLogo(project);

  const browserApiBaseUrl = getBrowserApiBaseUrl();
  const brochureHref =
    project.brochureUrl ||
    (browserApiBaseUrl
      ? `${browserApiBaseUrl}/public/projects/${encodeURIComponent(project.slug)}/brochure`
      : null);

  const cityLabel = project.cityName || 'San Bernardo del Viento';
  const totalFinancingMonths =
    (project.interestFreeMonths || 0) + (project.interestMonths || 0);
  const financingAnswer = project.hasFinancingCalculator
    ? `Sí. ${project.name} cuenta con opciones de financiación directa con Grupo AAA S.A.S${
        totalFinancingMonths > 0 ? ` hasta en ${totalFinancingMonths} cuotas mensuales` : ''
      }${
        project.downPaymentPercentage
          ? ` y cuota inicial desde el ${project.downPaymentPercentage}%`
          : ''
      }. Puedes simular tu plan de pagos según el área del lote directamente en la calculadora de esta página.`
    : `Puedes consultar con nuestros asesores las modalidades de pago y planes vigentes para ${project.name} a través de WhatsApp o el formulario de contacto.`;

  const faqItems = [
    {
      question: `¿Dónde está ubicado ${project.name} y qué tan cerca queda del mar?`,
      answer: `${project.name} está ubicado en ${cityLabel}, Córdoba, en el Caribe colombiano, a pocos minutos del mar Caribe por vía de acceso conformada. Puedes explorar el entorno y las vías de llegada en el mapa interactivo de esta ficha.`,
    },
    {
      question: `¿Cuál es el valor de los lotes campestres en ${cityLabel} y cómo veo la disponibilidad?`,
      answer: `El valor de referencia en ${project.name} es desde ${unitPriceText} por m² en terreno 100 % plano. La disponibilidad actualizada de cada lote, su área exacta y su valor total pueden consultarse directamente en el plano interactivo superior.`,
    },
    {
      question: `¿Los lotes en ${cityLabel} cuentan con financiación directa?`,
      answer: financingAnswer,
    },
    {
      question: `¿Cómo es el proceso de compra y la escrituración de los lotes?`,
      answer: `Los lotes de ${project.name} cuentan con escritura individual registrada y el acompañamiento jurídico y comercial de Grupo AAA S.A.S durante todo el proceso de separación y adquisición.`,
    },
    {
      question: `¿Cómo puedo agendar una visita o solicitar el brochure de ${project.name}?`,
      answer: `Puedes descargar o solicitar el brochure oficial desde esta misma página, o escribirnos directamente por WhatsApp al ${contactPhone} para coordinar asesoría personalizada y agendar tu visita al proyecto.`,
    },
  ];

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://grupoaaa.com.co').replace(/\/+$/, '');
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${siteUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'Proyectos', item: `${siteUrl}/proyectos` },
      {
        '@type': 'ListItem',
        position: 3,
        name: project.name,
        item: `${siteUrl}/proyectos/${project.slug}`,
      },
    ],
  };

  return (
    <main className="min-h-screen flex flex-col bg-[var(--background)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaJson) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <PublicNavbar variant="transparent-light" />

      {/* Hero Section Ultra Lujo */}
      <section className="relative h-[70vh] lg:h-[80vh] w-full flex items-center justify-center bg-black overflow-hidden">
        {/* Background Image en Alta Resolución */}
        <Image
          src={heroBgImage}
          alt={project.name}
          fill
          sizes="100vw"
          className="object-cover transition-transform duration-1000 scale-105"
          priority
        />

        {/* Degradado y overlay para legibilidad cinematográfica */}
        <div className="absolute inset-0 bg-black/45"></div>
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--background)] via-black/25 to-black/30"></div>

        <div className="relative z-10 text-center px-4 max-w-4xl mx-auto mt-20">
          {/* Si existe logotipo oficial, dejar EXCLUSIVAMENTE el logo */}
          {logoDisplay ? (
            <>
              <div className="relative w-56 h-24 md:w-72 md:h-28 mx-auto mb-6 drop-shadow-2xl">
                <Image
                  src={logoDisplay}
                  alt={project.name}
                  fill
                  className="object-contain"
                  priority
                />
              </div>
              <h1 className="sr-only">{project.name}</h1>
            </>
          ) : (
            <h1 className="text-3xl sm:text-4xl md:text-6xl font-extrabold font-sans text-white mb-6 drop-shadow-2xl tracking-tight">
              {project.name}
            </h1>
          )}

          <div className="flex items-center justify-center gap-2 text-sm md:text-base font-light text-white/90 tracking-wide drop-shadow-md">
            <PiMapPinLight className="w-5 h-5 text-[var(--color-gold-accent)]" />
            {project.address || 'San Bernardo del Viento, Córdoba'}
          </div>
        </div>
      </section>

      {/* Main Content */}
      <section className="py-16 md:py-24 px-6 relative z-20 -mt-20">
        <div className="container mx-auto max-w-6xl">
          <div className="bg-white/80 backdrop-blur-xl border border-white/60 shadow-[0_20px_50px_rgba(55,111,135,0.08)] rounded-[2.5rem] p-8 md:p-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-20">
              {/* Left Col: Details */}
              <div className="lg:col-span-7">
                <h2 className="text-3xl font-bold text-[var(--color-caribbean-dark)] mb-6">
                  Sobre el Proyecto
                </h2>
                <div className="prose prose-lg text-gray-600 font-light leading-relaxed mb-10">
                  <p>
                    {project.longDescription ||
                      project.shortDescription ||
                      'Sin descripción disponible.'}
                  </p>
                </div>

                {/* Carrusel de Galería Minimalista */}
                <div className="mb-12">
                  <ProjectGallery images={project.galleryUrls} />
                </div>

                <h3 className="text-xl font-bold text-[var(--color-caribbean-dark)] mb-6">
                  Amenidades Exclusivas
                </h3>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
                  {project.tags && project.tags.length > 0 ? (
                    project.tags.map((tag: string, index: number) => (
                      <div
                        key={index}
                        className="flex flex-col items-center p-4 bg-gradient-to-b from-gray-50/80 to-white rounded-2xl border border-gray-100 hover:border-gray-300 shadow-sm hover:shadow-md transition-all text-center group"
                      >
                        <div className="w-10 h-10 rounded-xl bg-white text-black flex items-center justify-center mb-3 transition-colors border border-gray-200 shadow-sm group-hover:scale-105">
                          {getAmenityIcon(tag)}
                        </div>
                        <span className="text-xs md:text-sm font-bold text-gray-700 leading-snug">
                          {tag}
                        </span>
                      </div>
                    ))
                  ) : (
                    <>
                      <div className="flex flex-col items-center p-4 bg-gradient-to-b from-gray-50/80 to-white rounded-2xl border border-gray-100 text-center">
                        <div className="w-10 h-10 rounded-xl bg-white text-black flex items-center justify-center mb-3 border border-gray-200 shadow-sm">
                          <Waves className="w-5 h-5 text-black stroke-[2.2]" />
                        </div>
                        <span className="text-xs md:text-sm font-bold text-gray-700">
                          Club Social
                        </span>
                      </div>
                      <div className="flex flex-col items-center p-4 bg-gradient-to-b from-gray-50/80 to-white rounded-2xl border border-gray-100 text-center">
                        <div className="w-10 h-10 rounded-xl bg-white text-black flex items-center justify-center mb-3 border border-gray-200 shadow-sm">
                          <Ruler className="w-5 h-5 text-black stroke-[2.2]" />
                        </div>
                        <span className="text-xs md:text-sm font-bold text-gray-700">
                          Lotes XL
                        </span>
                      </div>
                      <div className="flex flex-col items-center p-4 bg-gradient-to-b from-gray-50/80 to-white rounded-2xl border border-gray-100 text-center">
                        <div className="w-10 h-10 rounded-xl bg-white text-black flex items-center justify-center mb-3 border border-gray-200 shadow-sm">
                          <Car className="w-5 h-5 text-black stroke-[2.2]" />
                        </div>
                        <span className="text-xs md:text-sm font-bold text-gray-700">
                          Vías Pavimentadas
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Right Col: Pricing & CTA */}
              <div className="lg:col-span-5">
                <div className="bg-gradient-to-br from-gray-50 to-white rounded-3xl p-8 shadow-sm border border-[var(--color-gold-accent)]/20 sticky top-32">
                  <span className="text-[10px] text-gray-400 uppercase tracking-widest font-bold mb-2 block">
                    Valor Inversión
                  </span>
                  <div className="text-3xl md:text-4xl font-extrabold font-sans text-[var(--color-caribbean-dark)] tracking-tight tabular-nums mb-2">
                    {unitPriceText}{' '}
                    <span className="text-base md:text-lg font-sans font-medium text-gray-500 tracking-normal">
                      el m²
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mb-6 font-medium">
                    Terreno 100% plano · Escritura individual
                  </p>

                  <div className="space-y-4">
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full bg-[var(--color-gold-accent)] hover:bg-[#0369A1] text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2 transition-all shadow-[0_10px_20px_rgba(2,132,199,0.25)] hover:-translate-y-1 tracking-wider text-sm uppercase"
                    >
                      <PiWhatsappLogoLight className="w-5 h-5" />
                      SEPARAR TU LOTE
                    </a>
                    {brochureHref ? (
                      <a
                        href={brochureHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full bg-white border border-gray-200 hover:border-[var(--color-caribbean-blue)] text-[var(--color-caribbean-dark)] hover:text-[var(--color-caribbean-blue)] font-bold py-4 rounded-xl flex items-center justify-center gap-2 transition-all tracking-wider text-sm uppercase shadow-xs hover:shadow-md"
                      >
                        Descargar Brochure
                      </a>
                    ) : (
                      <a
                        href={buildWhatsAppUrl(
                          `Hola, me gustaría solicitar el brochure en PDF del proyecto ${project.name}.`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full bg-white border border-gray-200 hover:border-[var(--color-caribbean-blue)] text-[var(--color-caribbean-dark)] hover:text-[var(--color-caribbean-blue)] font-bold py-4 rounded-xl flex items-center justify-center gap-2 transition-all tracking-wider text-sm uppercase shadow-xs hover:shadow-md"
                      >
                        Solicitar Brochure por WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Ubicación Google Maps - Apartado Dedicado */}
      {finalMapUrl && (
        <section className="py-16 md:py-24 bg-white relative border-t border-slate-100">
          <div className="max-w-7xl mx-auto px-4 lg:px-8 relative z-10">
            <div className="text-center mb-12">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white shadow-sm border border-gray-200 text-black font-semibold mb-6">
                <PiMapPinLight className="text-xl text-black" />
                <span>Ubicación</span>
              </div>
              <h2 className="text-3xl md:text-5xl font-bold text-[var(--color-caribbean-dark)] mb-6">
                Conoce el Entorno
              </h2>
              <p className="text-gray-500 max-w-2xl mx-auto text-lg">
                Explora el mapa interactivo y descubre las vías de acceso, la cercanía a solo 5 min del mar Caribe (por la vía de acceso conformada) y la ubicación exacta de {project.name}.
              </p>
            </div>
            <div className="w-full h-[500px] md:h-[650px] rounded-[2.5rem] overflow-hidden shadow-2xl shadow-blue-900/5 border border-white">
              <iframe
                title={`Ubicación en Google Maps de ${project.name}`}
                src={finalMapUrl}
                width="100%"
                height="100%"
                style={{ border: 0 }}
                allowFullScreen
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              ></iframe>
            </div>
          </div>
        </section>
      )}

      {projectData.savedAt && (
        <p role="status" className="px-6 py-4 text-center text-sm text-gray-600">
          Información de referencia del proyecto. Confirma precios y condiciones vigentes con un asesor.
        </p>
      )}
      {/* Interactive Master Plan */}
      <Suspense fallback={<section className="p-8 text-center" role="status">Consultando disponibilidad de lotes…</section>}>
        <LiveProjectInventory project={project} contactPhone={contactPhone} />
      </Suspense>

      {/* Preguntas Frecuentes sobre lotes en la zona */}
      <section
        aria-labelledby="project-faq-heading"
        className="py-16 md:py-24 bg-white border-t border-slate-100"
      >
        <div className="max-w-4xl mx-auto px-4 lg:px-8">
          <div className="text-center mb-12">
            <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-[var(--color-caribbean-blue)] mb-3">
              Información clave para compradores
            </span>
            <h2
              id="project-faq-heading"
              className="text-3xl md:text-4xl font-bold text-[var(--color-caribbean-dark)] mb-4"
            >
              Preguntas frecuentes sobre lotes en {cityLabel}
            </h2>
            <p className="text-gray-500 max-w-2xl mx-auto text-base">
              Resuelve las dudas más comunes sobre la venta de lotes campestres en {project.name}, ubicación cerca al mar, escrituración y financiación directa.
            </p>
          </div>

          <div className="space-y-4">
            {faqItems.map((item) => (
              <details
                key={item.question}
                className="group rounded-2xl border border-slate-200 bg-[var(--background)] px-6 py-5 transition-colors open:bg-white open:border-[var(--color-caribbean-blue)]/40 open:shadow-sm"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-[var(--color-caribbean-dark)] text-base md:text-lg [&::-webkit-details-marker]:hidden">
                  <span>{item.question}</span>
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-sm font-bold text-[var(--color-caribbean-dark)] transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="mt-3 pt-3 border-t border-slate-100 text-gray-600 text-sm md:text-base leading-relaxed">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter company={company} />
    </main>
  );
}

async function LiveProjectInventory({ project, contactPhone }: { project: ProjectDetail; contactPhone: string }) {
  const response = project.id ? await getProperties(project.id) : null;
  return <InteractiveMasterPlan
    projectSlug={project.slug}
    companyPhone={contactPhone}
    properties={response?.status === 'ok' ? response.data.content : []}
    propertiesError={response?.status !== 'ok'}
    project={project}
  />;
}
