import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Run after npm run build. No requests are made to the real Backend.
test('real project images survive reload and a new frontend process while API hangs', { timeout: 120000 }, async () => {
  const backend = http.createServer(() => {});
  await new Promise(resolve => backend.listen(0, '127.0.0.1', resolve));
  const api = `http://127.0.0.1:${backend.address().port}/api/v1`;
  const browser = await chromium.launch();
  const snapshot = JSON.parse(fs.readFileSync('data/public-snapshots/public-projects-featured.json', 'utf8'));
  const project = snapshot.data[0];
  assert.ok(project, 'This production smoke test requires a real published project');
  const expected = project.mainImageUrl || project.bannerImageUrl || project.galleryUrls[0];
  try {
    for (let restart = 0; restart < 2; restart++) {
      const probe = http.createServer();
      await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
      const port = probe.address().port;
      await new Promise(resolve => probe.close(resolve));
      const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'aaa-cold-'));
      const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port)], {
        env: { ...process.env, IS_BUILD_TIME: '', NODE_ENV: 'production', API_INTERNAL_URL: api,
          PUBLIC_SNAPSHOT_DIR: cache, NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${port}` },
        stdio: 'pipe',
      });
      let logs = '';
      child.stdout.on('data', chunk => { logs += chunk; });
      child.stderr.on('data', chunk => { logs += chunk; });
      try {
        for (let i = 0; i < 100 && !logs.includes('Ready'); i++) await new Promise(r => setTimeout(r, 100));
        assert.ok(logs.includes('Ready'), logs);
        const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
        for (const route of ['/', '/proyectos']) {
          const start = Date.now();
          await page.goto(`http://127.0.0.1:${port}${route}`, { waitUntil: 'domcontentloaded', timeout: 10000 });
          assert.ok(Date.now() - start < 5000, 'Page must not wait for the API timeout');
          for (let reload = 0; reload < 2; reload++) {
            if (reload) await page.reload({ waitUntil: 'domcontentloaded', timeout: 10000 });
            const photo = page.getByAltText(project.name, { exact: true }).first();
            await photo.scrollIntoViewIfNeeded();
            await photo.evaluate(img => img.decode());
            const image = await photo.evaluate(img => ({ src: decodeURIComponent(img.currentSrc), width: img.naturalWidth }));
            assert.ok(image.width > 0);
            assert.ok(image.src.includes(expected), `Must show real assigned photo, not placeholder: ${image.src}`);
            assert.equal(await page.getByText('No pudimos consultar el portafolio en tiempo real').count(), 0);
            assert.equal(await page.getByText('Tiempo de espera agotado al consultar el servidor.').count(), 0);
          }
          fs.mkdirSync('test-results/portfolio-cold-start', { recursive: true });
          await page.screenshot({ path: `test-results/portfolio-cold-start/${restart}-${route === '/' ? 'home' : 'catalog'}.png` });
        }
        await page.close();
      } finally {
        child.kill('SIGTERM');
        await new Promise(resolve => child.once('exit', resolve));
        fs.rmSync(cache, { recursive: true, force: true });
      }
    }
  } finally {
    await browser.close();
    backend.closeAllConnections();
    await new Promise(resolve => backend.close(resolve));
  }
});
