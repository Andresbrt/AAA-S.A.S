import { Metadata } from 'next';
import {
  DEFAULT_COMPANY_INFO,
  getAllPublicProjects,
  getCompanyInfo,
} from '@/lib/api';
import { getPublicPageData } from '@/lib/public-page-data';
import PublicNavbar from '@/components/PublicNavbar';
import PublicFooter from '@/components/PublicFooter';
import Image from '@/components/ResilientImage';
import ProjectsCatalog, { ProjectItem } from '@/components/ProjectsCatalog';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Catálogo de Proyectos y Lotes en Córdoba',
  description:
    'Explora los proyectos campestres y lotes en San Bernardo del Viento y Córdoba con escritura individual y financiación directa de Grupo AAA S.A.S.',
  alternates: {
    canonical: '/proyectos',
  },
  openGraph: {
    title: 'Catálogo de Proyectos y Lotes en Córdoba | Grupo AAA S.A.S',
    description:
      'Conoce los proyectos inmobiliarios y lotes con financiación directa en Córdoba desarrollados por Grupo AAA S.A.S.',
    url: '/proyectos',
    type: 'website',
  },
};

export default async function ProyectosPage() {
  const [projectsData, companyData] = await Promise.all([
    getPublicPageData('public-projects-p0-s50', () => getAllPublicProjects(0, 50)),
    getPublicPageData('public-company', getCompanyInfo),
  ]);
  const projectsRes = projectsData.result;
  const companyRes = companyData.result;
  const company = companyRes.status === 'ok' ? companyRes.data.company : DEFAULT_COMPANY_INFO.company;
  const projects: ProjectItem[] = projectsRes.status === 'ok' ? projectsRes.data.content : [];
  const isStaleSnapshot = Boolean(projectsData.savedAt);
  const loadError = projectsRes.status === 'error' ? projectsRes.message : null;

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://grupoaaa.com.co').replace(/\/+$/, '');
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${siteUrl}/` },
      { '@type': 'ListItem', position: 2, name: 'Proyectos', item: `${siteUrl}/proyectos` },
    ],
  };

  return (
    <main className="min-h-screen flex flex-col bg-[var(--background)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <PublicNavbar />

      {/* Premium Hero Header */}
      <section className="pt-40 pb-24 px-6 relative overflow-hidden flex flex-col items-center justify-center min-h-[45vh]">
        {/* Background Layer with architectural image */}
        <div className="absolute inset-0 z-0">
          <Image
            src="https://images.unsplash.com/photo-1500382017468-9049fed747ef?q=80&w=2064&auto=format&fit=crop"
            alt="Luxury Real Estate Background"
            fill
            className="object-cover"
            priority
          />
        </div>

        {/* Luxury Overlays: Dark Caribbean Blue blending with the image */}
        <div className="absolute inset-0 bg-[var(--color-caribbean-dark)]/80 z-10 mix-blend-multiply"></div>
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-[var(--color-caribbean-dark)]/90 z-10"></div>

        <div className="container mx-auto max-w-5xl relative z-20 text-center">
          <div className="inline-flex items-center gap-3 px-5 py-2 rounded-full border border-[var(--color-gold-accent)]/30 bg-black/30 backdrop-blur-md mb-8 shadow-xl">
            <span className="w-2 h-2 rounded-full bg-[var(--color-gold-accent)] animate-pulse shadow-[0_0_10px_var(--color-gold-accent)]"></span>
            <span className="text-[var(--color-gold-accent)] text-[10px] md:text-xs font-bold uppercase tracking-[0.3em]">
              Colección Exclusiva
            </span>
          </div>

          <h1 className="text-5xl md:text-7xl lg:text-8xl font-extrabold font-sans text-white mb-6 drop-shadow-2xl tracking-tight">
            Nuestros Proyectos
          </h1>
          <p className="text-lg md:text-xl text-white/90 max-w-2xl mx-auto font-light leading-relaxed tracking-wide drop-shadow-md">
            Descubre nuestra selección de lotes campestres, condominios y proyectos costeros diseñados para un estilo de vida excepcional.
          </p>
        </div>
      </section>

      {isStaleSnapshot && (
        <div
          role="status"
          className="mx-auto mt-6 max-w-3xl px-6"
        >
          <div className="px-4 py-2 text-center text-xs text-gray-500">
            Precios y disponibilidad sujetos a confirmación con un asesor.
          </div>
        </div>
      )}

      {/* Interactive Catalog Component with Live Filter and Search */}
      <ProjectsCatalog
        initialProjects={projects}
        loadError={loadError}
        company={company}
      />

      <PublicFooter company={company} />
    </main>
  );
}
