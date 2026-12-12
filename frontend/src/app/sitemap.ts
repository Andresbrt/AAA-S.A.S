import type { MetadataRoute } from 'next';
import { getAllPublicProjects, type ProjectSummary, type PageResult } from '@/lib/api';
import { readPublicSnapshot } from '@/lib/public-snapshot';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://grupoaaa.com.co').replace(/\/+$/, '');

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Static public indexable routes (do not invent fake "new Date()" lastModified on every request)
  const routes: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/`,
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/proyectos`,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/legal/politica-de-privacidad`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/legal/terminos`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];

  // Dynamic canonical project routes from API (with read-only build/disk snapshot fallback)
  let projects: ProjectSummary[] = [];
  try {
    const projectsRes = await getAllPublicProjects(0, 100);
    if (projectsRes.status === 'ok' && Array.isArray(projectsRes.data.content)) {
      projects = projectsRes.data.content;
    } else {
      const snap = readPublicSnapshot<PageResult<ProjectSummary>>('public-projects-p0-s50');
      if (snap && Array.isArray(snap.data.content)) {
        projects = snap.data.content;
      }
    }
  } catch {
    const snap = readPublicSnapshot<PageResult<ProjectSummary>>('public-projects-p0-s50');
    if (snap && Array.isArray(snap.data.content)) {
      projects = snap.data.content;
    }
  }

  const seen = new Set(routes.map((r) => r.url));
  for (const p of projects) {
    if (!p?.slug) continue;
    const url = `${SITE_URL}/proyectos/${encodeURIComponent(p.slug)}`;
    if (seen.has(url)) continue;
    seen.add(url);
    routes.push({
      url,
      ...(p.updatedAt ? { lastModified: new Date(p.updatedAt) } : {}),
      changeFrequency: 'weekly',
      priority: 0.9,
    });
  }

  return routes;
}
