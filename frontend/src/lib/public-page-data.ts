import { after } from 'next/server';
import type { ApiResult } from './api';
import { readPublicSnapshot, writePublicSnapshot } from './public-snapshot';

const refreshing = new Map<string, Promise<void>>();

/** Serve verified public data immediately; a sleeping API must not block cards. */
export async function getPublicPageData<T>(key: string, fetchLive: () => Promise<ApiResult<T>>) {
  const snapshot = readPublicSnapshot<T>(key);
  if (snapshot) {
    if (process.env.IS_BUILD_TIME !== 'true') {
      after(async () => {
        let task = refreshing.get(key);
        if (!task) {
          task = (async () => {
            const result = await fetchLive();
            // Empty successful responses are authoritative; errors never erase data.
            if (result.status === 'ok') writePublicSnapshot(key, result.data);
          })().catch(() => {}).finally(() => refreshing.delete(key));
          refreshing.set(key, task);
        }
        await task;
      });
    }
    return { result: { status: 'ok', data: snapshot.data } as ApiResult<T>,
      savedAt: snapshot.updatedAt };
  }
  const result = await fetchLive();
  if (result.status === 'ok') writePublicSnapshot(key, result.data);
  return { result, savedAt: undefined };
}
