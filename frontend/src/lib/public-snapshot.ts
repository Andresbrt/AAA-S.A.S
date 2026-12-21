import fs from 'node:fs';
import path from 'node:path';

export interface PublicSnapshot<T> {
  updatedAt: string;
  data: T;
  isStale?: boolean;
}

const STALE_WARNING_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days freshness threshold
const DEFAULT_MAX_STALE_AGE_MS = 90 * 24 * 60 * 60 * 1000; // 90 days max reference fallback

function getRuntimeDir(): string {
  return (
    process.env.PUBLIC_SNAPSHOT_DIR?.trim() ||
    path.join(process.cwd(), '.next', 'cache', 'grupo-aaa-public-snapshots')
  );
}

function getBuildSeedDir(): string {
  return (
    process.env.PUBLIC_SNAPSHOT_SEED_DIR?.trim() ||
    path.join(process.cwd(), 'data', 'public-snapshots')
  );
}

function safeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function readSnapshotFile<T>(filePath: string, maxAgeMs: number): PublicSnapshot<T> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PublicSnapshot<T>>;
    if (!parsed || typeof parsed.updatedAt !== 'string' || !('data' in parsed)) {
      return null;
    }
    const ts = Date.parse(parsed.updatedAt);
    if (!Number.isFinite(ts)) return null;
    const ageMs = Date.now() - ts;
    if (ageMs < 0 || ageMs > maxAgeMs) return null;
    return {
      updatedAt: parsed.updatedAt,
      data: parsed.data as T,
      isStale: ageMs > STALE_WARNING_AGE_MS,
    };
  } catch {
    return null;
  }
}

export function writePublicSnapshot<T>(key: string, data: T): void {
  if (typeof window !== 'undefined') return;
  try {
    const dir = getRuntimeDir();
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${safeKey(key)}.json`);
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    const payload: PublicSnapshot<T> = {
      updatedAt: new Date().toISOString(),
      data,
    };
    fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmp, file);
  } catch {
    // Non-fatal: snapshot persistence must never break live responses
  }
}

export function readPublicSnapshot<T>(
  key: string,
  maxAgeMs = DEFAULT_MAX_STALE_AGE_MS
): PublicSnapshot<T> | null {
  if (typeof window !== 'undefined') return null;
  const filename = `${safeKey(key)}.json`;
  const runtimeSnap = readSnapshotFile<T>(path.join(getRuntimeDir(), filename), maxAgeMs);
  if (runtimeSnap) return runtimeSnap;
  return readSnapshotFile<T>(path.join(getBuildSeedDir(), filename), maxAgeMs);
}
