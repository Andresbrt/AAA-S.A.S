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

async function fetchJson(endpoint) {
  const url = `${rawApi}${endpoint}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${endpoint}`);
  return res.json();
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
    const age = Date.now() - Date.parse(saved?.updatedAt);
    if (!saved || !Number.isFinite(age) || age < 0 || age > 7 * 86400000 || !t.validate(saved.data)) {
      throw new Error(`No recent valid snapshot for ${t.key}. Build stopped to preserve the existing deployment.`);
    }
    console.log(`[public-snapshot] Using verified bundled ${t.key}.json`);
  }));
}

main().catch((err) => { console.error(err.message); process.exitCode = 1; });
