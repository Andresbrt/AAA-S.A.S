import { test, expect } from '@playwright/test';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address() as net.AddressInfo;
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

async function waitForHttp(url: string, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

test.describe.serial('Resilience: Login Wake-up Preflight & Public Snapshot Fallback', () => {
  let mockServer: http.Server;
  let nextProc: ChildProcess;
  let baseUrl: string;
  let snapshotDir: string;
  let seedDir: string;

  const state = {
    healthFailuresRemaining: 0,
    backendDown: false,
    loginPostCount: 0,
  };

  test.beforeAll(async () => {
    test.setTimeout(60000);
    snapshotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aaa-e2e-snap-'));
    seedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aaa-e2e-seed-'));

    // Build-time seed snapshot using real Supabase photo in galleryUrls (no mainImageUrl/bannerImageUrl)
    const realSupabaseImg =
      'https://xvderakdvfvmnuczamla.supabase.co/storage/v1/object/public/media/project/8b6c778a-7393-415d-9bb2-ba01dcdf6a41/72bd118c-ea71-4e02-9780-d98100681e0f-IMG_0533.JPG.webp';
    const seedProject = {
      id: '8b6c778a-7393-415d-9bb2-ba01dcdf6a41',
      name: 'Condominio Campestre Corales del Viento',
      slug: 'condominio-campestre-corales-del-viento',
      shortDescription: 'En el caribe colombiano a solo 5 min del mar Caribe',
      status: 'EN_PLANOS',
      minPrice: 260000,
      cityName: 'San Bernardo del Viento',
      departmentName: 'Córdoba',
      galleryUrls: [realSupabaseImg],
    };
    const nowIso = new Date().toISOString();
    fs.writeFileSync(
      path.join(seedDir, 'public-projects-featured.json'),
      JSON.stringify({ updatedAt: nowIso, data: [seedProject] })
    );
    fs.writeFileSync(
      path.join(seedDir, 'public-projects-p0-s50.json'),
      JSON.stringify({ updatedAt: nowIso, data: { content: [seedProject], totalElements: 1, totalPages: 1 } })
    );

    mockServer = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (url.pathname === '/actuator/health') {
        if (state.healthFailuresRemaining > 0) {
          state.healthFailuresRemaining--;
          res.writeHead(503, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ status: 'DOWN' }));
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ status: 'UP' }));
      }
      if (url.pathname === '/api/v1/auth/login' && req.method === 'POST') {
        state.loginPostCount++;
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ detail: 'Credenciales inválidas.' }));
      }
      if (state.backendDown) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ detail: 'Backend sleeping' }));
      }
      if (url.pathname === '/api/v1/public/company') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          company: { id: 'c1', name: 'Grupo AAA S.A.S' },
          team: [],
          aboutGallery: [],
        }));
      }
      if (url.pathname === '/api/v1/public/projects/featured') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify([
          {
            id: 'p1',
            name: 'Condominio Campestre Corales del Viento',
            slug: 'condominio-campestre-corales-del-viento',
            shortDescription: 'A 5 min del mar Caribe',
            status: 'EN_PLANOS',
            minPrice: 260000,
            galleryUrls: ['/images/image-unavailable.svg'],
          },
        ]));
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((r) => mockServer.listen(0, '127.0.0.1', r));
    const mockPort = (mockServer.address() as net.AddressInfo).port;
    const nextPort = await getFreePort();
    baseUrl = `http://127.0.0.1:${nextPort}`;

    const frontendDir = path.resolve(__dirname, '..');
    const nextBin = path.resolve(frontendDir, 'node_modules/next/dist/bin/next');
    nextProc = spawn(process.execPath, [nextBin, 'start', '-p', String(nextPort), '-H', '127.0.0.1'], {
      cwd: frontendDir,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        API_INTERNAL_URL: `http://127.0.0.1:${mockPort}/api/v1`,
        NEXT_PUBLIC_API_URL: `http://127.0.0.1:${mockPort}/api/v1`,
        NEXT_PUBLIC_SITE_URL: baseUrl,
        JWT_SECRET: 'test-secret-key-for-unit-tests-must-be-at-least-256-bits-long-for-hmac-sha',
        PUBLIC_SNAPSHOT_DIR: snapshotDir,
        PUBLIC_SNAPSHOT_SEED_DIR: seedDir,
      },
      stdio: 'pipe',
    });
    await waitForHttp(`${baseUrl}/portal-asesores`, 30000);
  });

  test.afterAll(async () => {
    if (nextProc && !nextProc.killed) nextProc.kill('SIGTERM');
    if (mockServer) await new Promise<void>((r) => mockServer.close(() => r()));
    fs.rmSync(snapshotDir, { recursive: true, force: true });
    fs.rmSync(seedDir, { recursive: true, force: true });
  });

  test('1. Login espera al despertar del Backend, envía POST una sola vez y muestra 401 claro', async ({ page }) => {
    state.healthFailuresRemaining = 1;
    state.loginPostCount = 0;

    await page.goto(`${baseUrl}/portal-asesores`, { waitUntil: 'networkidle' });
    await page.fill('#login-email', 'admin@test.com');
    await page.fill('#login-password', 'WrongPass123!');
    await page.getByRole('button', { name: /Ingresar|Iniciar/i }).click();

    await expect(page.getByText(/Preparando el acceso/i)).toBeVisible();
    await expect(page.getByText(/Credenciales inv/i)).toBeVisible({ timeout: 15000 });
    expect(state.loginPostCount).toBe(1);
  });

  test('2. Login permite cancelar la espera mientras el Backend despierta sin enviar POST', async ({ page }) => {
    state.healthFailuresRemaining = 10;
    state.loginPostCount = 0;

    await page.goto(`${baseUrl}/portal-asesores`, { waitUntil: 'networkidle' });
    await page.fill('#login-email', 'admin@test.com');
    await page.fill('#login-password', 'SomePass123!');
    await page.getByRole('button', { name: /Ingresar|Iniciar/i }).click();

    await expect(page.getByRole('button', { name: 'Cancelar' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByText(/Espera cancelada/i)).toBeVisible();
    expect(state.loginPostCount).toBe(0);
  });

  test('3. Inicio (/) y Catálogo (/proyectos) muestran tarjetas, foto real de Supabase (vía galleryUrls) y aviso stale con Backend caído (503) y sin caché previa', async ({ page }) => {
    state.backendDown = true;
    const artifactDir = '/Users/andresbermudez/.gemini/antigravity/brain/89420c7f-d421-446b-b57e-7c6cb1f0f4c6';

    // Home /
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    const portfolioSection = page.locator('#proyectos');
    await portfolioSection.scrollIntoViewIfNeeded();
    await expect(portfolioSection.getByText('Condominio Campestre Corales del Viento')).toBeVisible();
    await expect(portfolioSection.getByText(/Precios y disponibilidad sujetos a confirmación/i)).toBeVisible();
    const homeImg = portfolioSection.locator('img').first();
    await expect(homeImg).toBeVisible();
    const homeDims = await homeImg.evaluate((el: HTMLImageElement) => ({
      complete: el.complete,
      w: el.naturalWidth,
      h: el.naturalHeight,
    }));
    expect(homeDims.complete).toBe(true);
    expect(homeDims.w).toBeGreaterThan(0);
    await portfolioSection.screenshot({ path: path.join(artifactDir, 'portfolio_backend_down.png') });

    // Catalog /proyectos
    await page.goto(`${baseUrl}/proyectos`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Condominio Campestre Corales del Viento')).toBeVisible();
    await expect(page.getByText(/Precios y disponibilidad sujetos a confirmación/i)).toBeVisible();
    const catalogImg = page.locator('a[href*="/proyectos/"] img').first();
    await expect(catalogImg).toBeVisible();
    const catDims = await catalogImg.evaluate((el: HTMLImageElement) => ({
      complete: el.complete,
      w: el.naturalWidth,
      h: el.naturalHeight,
    }));
    expect(catDims.complete).toBe(true);
    expect(catDims.w).toBeGreaterThan(0);
    await page.screenshot({ path: path.join(artifactDir, 'catalog_backend_down.png'), fullPage: false });
  });
});
