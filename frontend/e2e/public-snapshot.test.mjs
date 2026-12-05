import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  readPublicSnapshot,
  writePublicSnapshot,
} from '../src/lib/public-snapshot.ts';
import {
  FALLBACK_PROJECT_IMAGE,
  resolveProjectCardImage,
  resolveProjectHeroImage,
  resolveProjectLogo,
} from '../src/lib/project-media.ts';

test('writePublicSnapshot y readPublicSnapshot persisten en disco y sobreviven reinicios', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aaa-snap-test-'));
  process.env.PUBLIC_SNAPSHOT_DIR = tmpDir;
  process.env.PUBLIC_SNAPSHOT_SEED_DIR = path.join(tmpDir, "seed");
  try {
    writePublicSnapshot('public-projects-featured', [{ id: 'p1', name: 'Corales' }]);
    const snap = readPublicSnapshot('public-projects-featured');
    assert.ok(snap);
    assert.equal(snap.data.length, 1);
    assert.equal(snap.data[0].name, 'Corales');
  } finally {
    delete process.env.PUBLIC_SNAPSHOT_DIR;
    delete process.env.PUBLIC_SNAPSHOT_SEED_DIR;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Una respuesta válida vacía ([]) se guarda y se respeta sin devolver proyectos antiguos', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aaa-snap-empty-'));
  process.env.PUBLIC_SNAPSHOT_DIR = tmpDir;
  process.env.PUBLIC_SNAPSHOT_SEED_DIR = path.join(tmpDir, "seed");
  try {
    writePublicSnapshot('public-projects-featured', [{ id: 'p1' }]);
    writePublicSnapshot('public-projects-featured', []);
    const snap = readPublicSnapshot('public-projects-featured');
    assert.ok(snap);
    assert.deepEqual(snap.data, []);
  } finally {
    delete process.env.PUBLIC_SNAPSHOT_DIR;
    delete process.env.PUBLIC_SNAPSHOT_SEED_DIR;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Snapshots caducados (> maxAgeMs) se descartan para no mostrar datos obsoletos indefinidamente', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aaa-snap-exp-'));
  process.env.PUBLIC_SNAPSHOT_DIR = tmpDir;
  process.env.PUBLIC_SNAPSHOT_SEED_DIR = path.join(tmpDir, "seed");
  try {
    const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    fs.writeFileSync(
      path.join(tmpDir, 'public-projects-featured.json'),
      JSON.stringify({ updatedAt: oldDate, data: [{ id: 'old' }] }),
      'utf8'
    );
    const snap = readPublicSnapshot('public-projects-featured', 7 * 24 * 60 * 60 * 1000);
    assert.equal(snap, null);
  } finally {
    delete process.env.PUBLIC_SNAPSHOT_DIR;
    delete process.env.PUBLIC_SNAPSHOT_SEED_DIR;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('galleryUrls sirve como respaldo cuando faltan mainImageUrl y bannerImageUrl, sin afectar logoUrl', () => {
  const g1 = 'https://xvderakdvfvmnuczamla.supabase.co/storage/v1/object/public/media/project/g1.webp';
  assert.equal(resolveProjectCardImage({ galleryUrls: [g1] }), g1);
  assert.equal(resolveProjectHeroImage({ galleryUrls: [g1] }), g1);
  assert.equal(resolveProjectLogo({ galleryUrls: [g1] }), null);

  // Prioridad de portada/banner conservada
  const main = 'https://xvderakdvfvmnuczamla.supabase.co/storage/v1/object/public/media/project/main.webp';
  const banner = 'https://xvderakdvfvmnuczamla.supabase.co/storage/v1/object/public/media/project/banner.webp';
  assert.equal(resolveProjectCardImage({ mainImageUrl: main, bannerImageUrl: banner, galleryUrls: [g1] }), main);
  assert.equal(resolveProjectHeroImage({ mainImageUrl: main, bannerImageUrl: banner, galleryUrls: [g1] }), banner);
  assert.equal(resolveProjectCardImage({ galleryUrls: [] }), FALLBACK_PROJECT_IMAGE);
});
