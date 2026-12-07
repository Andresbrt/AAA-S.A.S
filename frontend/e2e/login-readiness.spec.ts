import { test, expect } from '@playwright/test';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';

// Build with NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3098 before running this suite.
// Next embeds that trusted origin at build time; production CSRF checks stay enabled.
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

test.describe.serial('Login readiness and cancellation', () => {
  let mockServer: http.Server;
  let nextProc: ChildProcess;
  let baseUrl: string;

  const state = {
    healthFailuresRemaining: 0,
    backendDown: false,
    loginPostCount: 0,
    mfa: false,
  };

  test.beforeAll(async () => {
    test.setTimeout(60000);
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
        if (state.mfa) {
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ mfaRequired: true, mfaToken: "mock-mfa-token" }));
        }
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
    const nextPort = 3098;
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
      },
      stdio: 'pipe',
    });
    await waitForHttp(`${baseUrl}/portal-asesores`, 30000);
  });

  test.afterAll(async () => {
    if (nextProc && !nextProc.killed) nextProc.kill('SIGTERM');
    if (mockServer) await new Promise<void>((r) => mockServer.close(() => r()));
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
    state.healthFailuresRemaining = 0;
    await page.getByRole('button', { name: /Ingresar|Iniciar/i }).click();
    await expect(page.getByText(/Credenciales inv/i)).toBeVisible();
    expect(state.loginPostCount).toBe(1);
  });

  test('3. Un servidor listo permite continuar a MFA sin duplicar credenciales', async ({ page }) => {
    state.healthFailuresRemaining = 0;
    state.loginPostCount = 0;
    state.mfa = true;
    await page.goto(`${baseUrl}/portal-asesores`, { waitUntil: 'networkidle' });
    await page.fill('#login-email', 'admin@test.com');
    await page.fill('#login-password', 'SomePass123!');
    await page.getByRole('button', { name: /Ingresar|Iniciar/i }).click();
    await expect(page.locator('input[maxlength="1"]')).toHaveCount(6);
    expect(state.loginPostCount).toBe(1);
  });
});
