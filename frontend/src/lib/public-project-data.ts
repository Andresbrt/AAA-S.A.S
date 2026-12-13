import { cache } from 'react';
import { after } from 'next/server';
import { getProjectBySlug, type ApiResult, type PageResult, type ProjectDetail, type ProjectSummary } from './api';
import { readPublicSnapshot, writePublicSnapshot } from './public-snapshot';

const refreshing = new Map<string, Promise<void>>();

/** Public descriptions/photos can survive API downtime; inventory is always fetched live. */
export const getPublicProjectData = cache(async (slug: string) => {
  const key = `public-project-detail-${slug}`;
  const saved = readPublicSnapshot<ApiResult<ProjectDetail>>(key);
  const catalog = readPublicSnapshot<PageResult<ProjectSummary>>('public-projects-p0-s50');
  const summary = catalog?.data.content.find(p => p.slug === slug && p.published !== false);
  const result: ApiResult<ProjectDetail> | undefined = saved?.data
    ?? (summary ? { status: 'ok', data: summary } : undefined);
  const refresh = async () => {
    const live = await getProjectBySlug(slug);
    // A removed project must not keep reappearing from the bundled catalog.
    if (live.status === 'ok' || live.status === 'not_found') writePublicSnapshot(key, live);
    return live;
  };
  if (result && (result.status === 'ok' || result.status === 'not_found')) {
    if (process.env.IS_BUILD_TIME !== 'true') {
      after(async () => {
        let task = refreshing.get(key);
        if (!task) {
          task = refresh().then(() => {}).catch(() => {}).finally(() => refreshing.delete(key));
          refreshing.set(key, task);
        }
        await task;
      });
    }
    return { result, savedAt: saved?.updatedAt ?? catalog?.updatedAt };
  }
  return { result: await refresh(), savedAt: undefined };
});
