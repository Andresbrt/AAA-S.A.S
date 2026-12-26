/**
 * Build-time read-only snapshot generator for public pages (/ and /proyectos).
 * Captures last-known-good public JSON into frontend/data/public-snapshots/
 * so first visits after a Render container restart still show real cards & photos
 * while the Backend wakes up. Never invents data; refuses a build without a recent verified public snapshot.
 */
import fs from 'node:fs';
import path from 'node:path';

const rawApi = (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
const outDir = path.resolve(process.cwd(), 'data', 'public-snapshots');

if (!rawApi || rawApi.includes('.grupoaaa.test') || process.env.SKIP_PUBLIC_SNAPSHOT_CAPTURE === 'true') {
  console.log('[public-snapshot] Using bundled snapshots (capture disabled).');
}

// The free-tier Backend sleeps when idle and can take minutes to boot, so one
// timed-out request only means "still waking up". Keep trying until the deadline.
const ATTEMPT_TIMEOUT_MS = 30_000;
const RETRY_DELAY_MS = 5_000;
const WAKE_UP_DEADLINE = Date.now() + 4 * 60_000;

async function fetchJson(endpoint) {
  for (let attempt = 1; ; attempt++) {
    let error;
    try {
      const res = await fetch(`${rawApi}${endpoint}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });
      if (res.ok) return await res.json();
      error = new Error(`HTTP ${res.status} on ${endpoint}`);
      // Other 4xx responses are definitive; waiting will not change them.
      if (res.status < 500 && res.status !== 408 && res.status !== 429) error.permanent = true;
    } catch (err) {
      error = err;
    }
    if (error.permanent || Date.now() + RETRY_DELAY_MS >= WAKE_UP_DEADLINE) throw error;
    console.log(`[public-snapshot] ${endpoint}: attempt ${attempt} failed (${error.message}); retrying while the Backend wakes up.`);
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
}

function writeSnapshot(key, data) {
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `${key}.json`);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ updatedAt: new Date().toISOString(), data }), 'utf8');
  fs.renameSync(tmp, file);
}

async function main() {
  const targets = [
    {
      key: 'public-company',
      endpoint: '/public/company',
      validate: (d) => d && typeof d === 'object' && d.company && typeof d.company === 'object',
    },
    {
      key: 'public-projects-featured',
      endpoint: '/public/projects/featured',
      validate: (d) => Array.isArray(d),
    },
    {
      key: 'public-projects-p0-s50',
      endpoint: '/public/projects?page=0&size=50',
      validate: (d) => d && typeof d === 'object' && Array.isArray(d.content),
    },
  ];

  const capture = rawApi && !rawApi.includes('.grupoaaa.test') && process.env.SKIP_PUBLIC_SNAPSHOT_CAPTURE !== 'true';
  await Promise.all(targets.map(async (t) => {
    if (capture) {
      try {
        const data = await fetchJson(t.endpoint);
        if (!t.validate(data)) throw new Error('Invalid public payload');
        writeSnapshot(t.key, data);
        console.log(`[public-snapshot] Saved ${t.key}.json`);
        return;
      } catch (err) {
        console.warn(`[public-snapshot] ${t.key}: ${err.message}; checking bundled copy.`);
      }
    }
    const file = path.join(outDir, `${t.key}.json`);
    let saved;
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    const parsedTs = Date.parse(saved?.updatedAt);
    const age = Date.now() - parsedTs;
    const MAX_FALLBACK_AGE_MS = 90 * 86400000; // 90 days max reference fallback
    const STALE_WARN_AGE_MS = 7 * 86400000;   // 7 days freshness threshold
    if (!saved || !Number.isFinite(parsedTs) || age < 0 || age > MAX_FALLBACK_AGE_MS || !t.validate(saved.data)) {
      throw new Error(`No valid bundled snapshot for ${t.key}. Build stopped to preserve the existing deployment.`);
    }
    if (age > STALE_WARN_AGE_MS) {
      const days = Math.floor(age / 86400000);
      console.warn(
        `[public-snapshot] Using stale bundled reference for ${t.key}.json (captured ${saved.updatedAt}, ${days}d old; real timestamp preserved).`
      );
    } else {
      console.log(`[public-snapshot] Using verified bundled ${t.key}.json (captured ${saved.updatedAt})`);
    }
  }));
}

main().catch((err) => { console.error(err.message); process.exitCode = 1; });
