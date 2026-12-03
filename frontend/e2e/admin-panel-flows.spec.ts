import { test, expect, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const TEST_JWT_SECRET = 'admin-panel-e2e-jwt-secret-at-least-32-bytes!';

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function signJwt(payload: Record<string, unknown>, secret = TEST_JWT_SECRET): string {
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64Url(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        const port = addr.port;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error('Could not resolve free port')));
      }
    });
  });
}

async function waitForHttpReady(url: string, timeoutMs = 25000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const status = await new Promise<number>((resolve, reject) => {
        const req = http.get(url, (res) => {
          res.resume();
          resolve(res.statusCode || 500);
        });
        req.on('error', reject);
        req.setTimeout(2000, () => req.destroy(new Error('timeout')));
      });
      if (status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function createStatefulAdminBackend() {
  const state = {
    failNextCompanyPut: false,
    projects: [
      {
        id: '8b6c778a-7393-415d-9bb2-ba01dcdf6a41',
        name: 'Corales del Viento',
        slug: 'corales-del-viento',
        shortDescription: 'En el caribe colombiano a solo 5 min del mar Caribe',
        longDescription: 'Descripción oficial',
        status: 'EN_PLANOS',
        minPrice: 260000,
        address: 'San Bernardo del Viento, Córdoba',
        published: true,
        featured: true,
        hasFinancingCalculator: true,
        reservationAmount: 1000000,
        downPaymentPercentage: 20,
        interestFreeMonths: 12,
        interestMonths: 24,
        monthlyInterestRate: 1.0,
        tags: ['Portería 24 horas'],
        galleryUrls: [],
      },
    ],
    properties: [
      {
        id: 'prop-1',
        projectId: '8b6c778a-7393-415d-9bb2-ba01dcdf6a41',
        name: 'Lote 04',
        type: 'LOTE',
        privateArea: 195.34,
        price: 50788400,
        status: 'DISPONIBLE',
        floorOrTower: 'Frente al Mar',
      },
    ],
    leads: [
      {
        id: 'lead-1',
        fullName: '=SUM(A1:A2) "Juan"',
        email: 'juan@example.com',
        phone: '3001234567',
        status: 'NUEVO',
        projectName: 'Corales del Viento',
        createdAt: '2026-11-30T10:00:00Z',
      },
      {
        id: 'lead-2',
        fullName: 'María Contactada',
        email: 'maria@example.com',
        phone: '3009998888',
        status: 'CONTACTADO',
        projectName: 'Corales del Viento',
        createdAt: '2026-11-29T10:00:00Z',
      },
    ],
    media: [] as Array<Record<string, unknown>>,
    company: {
      id: 'c1000000-0000-0000-0000-000000000001',
      name: 'GRUPO AAA S.A.S.',
      contactEmail: 'aaagrupo.med@gmail.com',
      contactPhone: '+57 312 238 4172',
      whatsappNumber: '573122384172',
      whatsappMessage: 'Hola',
      instagramUrl: '',
      facebookUrl: '',
      youtubeUrl: '',
      heroTitle: 'Vive el lujo en tu lugar ideal',
      heroSubtitle: 'Proyectos costeros',
      heroVideoUrl: 'https://storage.test.local/media/hero-custom.mp4',
    },
  };

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const rawBody = Buffer.concat(chunks);
    const sendJson = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    // Auth
    if (req.method === 'POST' && reqUrl.pathname === '/api/v1/auth/login') {
      const { email } = JSON.parse(rawBody.toString('utf8')) as { email: string };
      const role = email.startsWith('editor') ? 'EDITOR' : 'SUPER_ADMIN';
      const now = Math.floor(Date.now() / 1000);
      const accessToken = signJwt({
        sub: '00000000-0000-0000-0000-000000000001',
        email,
        role,
        token_type: 'access',
        iat: now,
        exp: now + 3600,
      });
      return sendJson(200, {
        accessToken,
        refreshToken: 'rt_mock_1',
        tokenType: 'Bearer',
        expiresIn: 3600,
        mfaRequired: false,
        user: { id: '00000000-0000-0000-0000-000000000001', email, fullName: 'Admin UI', role },
      });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/auth/me') {
      const auth = req.headers.authorization || '';
      const token = auth.replace(/^Bearer\s+/i, '');
      const parts = token.split('.');
      const payload = JSON.parse(Buffer.from(parts[1] || 'e30', 'base64url').toString('utf8'));
      return sendJson(200, {
        id: payload.sub,
        email: payload.email,
        fullName: 'Admin UI',
        role: payload.role,
      });
    }

    // Extract role for RBAC checks
    const authHeader = req.headers.authorization || '';
    const jwtParts = authHeader.replace(/^Bearer\s+/i, '').split('.');
    let callerRole = '';
    if (jwtParts.length === 3) {
      try {
        callerRole = JSON.parse(Buffer.from(jwtParts[1], 'base64url').toString('utf8')).role || '';
      } catch {
        callerRole = '';
      }
    }

    // Dashboard (ADMIN / SUPER_ADMIN only)
    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/admin/dashboard/stats') {
      if (callerRole === 'EDITOR') {
        return sendJson(403, { detail: 'No tienes permisos para acceder al Dashboard.' });
      }
      return sendJson(200, {
        activeProjects: state.projects.length,
        availableLots: state.properties.filter((p) => p.status === 'DISPONIBLE').length,
        soldLots: state.properties.filter((p) => p.status === 'VENDIDO').length,
        newLeads: state.leads.filter((l) => l.status === 'NUEVO').length,
      });
    }

    // Leads (ADMIN / SUPER_ADMIN only)
    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/admin/leads') {
      if (callerRole === 'EDITOR') {
        return sendJson(403, { detail: 'No tienes permisos para acceder a Leads.' });
      }
      return sendJson(200, { content: state.leads, totalPages: 1 });
    }
    if (req.method === 'PATCH' && reqUrl.pathname.startsWith('/api/v1/admin/leads/')) {
      const id = reqUrl.pathname.split('/')[5];
      const nextStatus = reqUrl.searchParams.get('status') || 'CONTACTADO';
      const lead = state.leads.find((l) => l.id === id);
      if (lead) lead.status = nextStatus;
      res.writeHead(204);
      return res.end();
    }

    // Projects
    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/admin/projects') {
      return sendJson(200, { content: state.projects, totalPages: 1 });
    }
    if (req.method === 'PUT' && reqUrl.pathname.startsWith('/api/v1/admin/projects/')) {
      const id = reqUrl.pathname.split('/')[5];
      const body = JSON.parse(rawBody.toString('utf8'));
      const idx = state.projects.findIndex((p) => p.id === id);
      if (idx >= 0) {
        state.projects[idx] = { ...state.projects[idx], ...body };
        return sendJson(200, state.projects[idx]);
      }
      return sendJson(404, { detail: 'Not found' });
    }
    if (req.method === 'GET' && reqUrl.pathname.startsWith('/api/v1/public/projects/')) {
      const slug = reqUrl.pathname.slice('/api/v1/public/projects/'.length);
      const proj = state.projects.find((p) => p.slug === slug && p.published);
      if (!proj) return sendJson(404, { detail: 'No encontrado' });
      return sendJson(200, proj);
    }

    // Properties
    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/public/properties') {
      return sendJson(200, { content: state.properties, totalPages: 1 });
    }
    if (req.method === 'PUT' && reqUrl.pathname.startsWith('/api/v1/admin/properties/')) {
      const id = reqUrl.pathname.split('/')[5];
      const body = JSON.parse(rawBody.toString('utf8'));
      const idx = state.properties.findIndex((p) => p.id === id);
      if (idx >= 0) {
        state.properties[idx] = { ...state.properties[idx], ...body };
        return sendJson(200, state.properties[idx]);
      }
      return sendJson(404, { detail: 'Not found' });
    }

    // Media
    if (req.method === 'POST' && reqUrl.pathname === '/api/v1/admin/media/presign') {
      return sendJson(422, { detail: 'Subida directa deshabilitada; use la subida multipart.' });
    }
    if (req.method === 'POST' && reqUrl.pathname === '/api/v1/admin/media') {
      const item = {
        id: `media-${state.media.length + 1}`,
        url: 'https://storage.test.local/media/uploaded.webp',
        originalName: 'uploaded.webp',
        contentType: 'image/webp',
        fileSize: 2048,
        mediaType: 'GALLERY_IMAGE',
        displayOrder: 0,
        altText: '',
        entityType: 'PROJECT',
        entityId: state.projects[0].id,
      };
      state.media.push(item);
      return sendJson(201, item);
    }
    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/admin/media') {
      return sendJson(200, state.media);
    }
    if (req.method === 'DELETE' && reqUrl.pathname.startsWith('/api/v1/admin/media/')) {
      const id = reqUrl.pathname.split('/')[5];
      state.media = state.media.filter((m) => m.id !== id);
      res.writeHead(204);
      return res.end();
    }

    // Company
    if (req.method === 'GET' && (reqUrl.pathname === '/api/v1/public/company' || reqUrl.pathname === '/api/v1/company')) {
      return sendJson(200, { company: state.company, team: [] });
    }
    if (req.method === 'PUT' && reqUrl.pathname.startsWith('/api/v1/admin/company/')) {
      if (state.failNextCompanyPut) {
        state.failNextCompanyPut = false;
        return sendJson(500, { detail: 'Error simulado al guardar empresa' });
      }
      const body = JSON.parse(rawBody.toString('utf8'));
      state.company = { ...state.company, ...body };
      return sendJson(200, state.company);
    }

    return sendJson(404, { detail: 'Unhandled' });
  });

  return { server, state };
}

async function loginAdmin(page: Page, baseUrl: string, email: string) {
  await page.goto(`${baseUrl}/portal-asesores`);
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', 'TestPassword123!');
  await page.getByRole('button', { name: /Ingresar|Iniciar/i }).click();
  await page.waitForURL(/\/admin/);
}

test.describe.serial('Admin Panel UI Flows (Browser + Stateful Mock Backend)', () => {
  let mockServer: http.Server;
  let mockPort: number;
  let mockState: ReturnType<typeof createStatefulAdminBackend>['state'];
  let nextProcess: ChildProcess;
  let baseUrl: string;

  test.beforeAll(async () => {
    test.setTimeout(60000);
    const mock = createStatefulAdminBackend();
    mockServer = mock.server;
    mockState = mock.state;
    await new Promise<void>((r) => mockServer.listen(0, '127.0.0.1', r));
    mockPort = (mockServer.address() as net.AddressInfo).port;
    const nextPort = await getFreePort();
    baseUrl = `http://127.0.0.1:${nextPort}`;

    const frontendDir = path.resolve(__dirname, '..');
    const nextBin = path.resolve(frontendDir, 'node_modules/next/dist/bin/next');
    nextProcess = spawn(process.execPath, [nextBin, 'start', '-p', String(nextPort), '-H', '127.0.0.1'], {
      cwd: frontendDir,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        API_INTERNAL_URL: `http://127.0.0.1:${mockPort}/api/v1`,
        NEXT_PUBLIC_API_URL: `http://127.0.0.1:${mockPort}/api/v1`,
        NEXT_PUBLIC_SITE_URL: baseUrl,
        JWT_SECRET: TEST_JWT_SECRET,
      },
      stdio: 'pipe',
    });
    await waitForHttpReady(`${baseUrl}/portal-asesores`, 30000);
  });

  test.afterAll(async () => {
    if (nextProcess && !nextProcess.killed) nextProcess.kill('SIGTERM');
    if (mockServer) await new Promise<void>((r) => mockServer.close(() => r()));
  });

  test('1. Dashboard CSV export neutralizes formulas and escapes quotes', async ({ page }) => {
    await loginAdmin(page, baseUrl, 'admin@test.com');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Descargar Reporte|Exportar/i }).click(),
    ]);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const csv = await fs.readFile(filePath!, 'utf8');
    expect(csv).toContain(`"'=SUM(A1:A2) ""Juan"""`);
  });

  test('2. Leads search, status filter, Atender (NUEVO -> CONTACTADO) and persistence on reload', async ({ page }) => {
    await loginAdmin(page, baseUrl, 'admin@test.com');
    await page.goto(`${baseUrl}/admin/leads`);

    // Filter by NUEVO
    await page.getByLabel('Filtrar leads por estado').selectOption('NUEVO');
    await expect(page.getByText('juan@example.com')).toBeVisible();
    await expect(page.getByText('maria@example.com')).toHaveCount(0);

    // Search
    await page.getByLabel('Buscar leads por nombre, correo o teléfono').fill('juan');
    await expect(page.getByText('juan@example.com')).toBeVisible();

    // Click Atender -> transitions NUEVO -> CONTACTADO
    await page.getByRole('button', { name: /Atender/i }).click();
    await page.getByLabel('Filtrar leads por estado').selectOption('CONTACTADO');
    await expect(page.getByText('juan@example.com')).toBeVisible();

    // Reload and verify persistence
    await page.reload();
    await page.getByLabel('Filtrar leads por estado').selectOption('CONTACTADO');
    await expect(page.getByText('juan@example.com')).toBeVisible();
  });

  test('3. Projects Modal keyboard close (Escape) without submit + Financing Calculator update reflected publicly', async ({ page }) => {
    await loginAdmin(page, baseUrl, 'admin@test.com');
    await page.goto(`${baseUrl}/admin/projects`);

    // Open modal & close with Escape (must NOT submit)
    await page.getByRole('button', { name: /Crear Proyecto/i }).click();
    await expect(page.getByRole('button', { name: 'Cerrar modal' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Cerrar modal' })).toHaveCount(0);
    expect(mockState.projects.length).toBe(1);

    // Edit Corales del Viento financing reservation amount and verify persistence + public reflection
    await page.locator('#btn-edit-project').first().click();
    const resInput = page.locator('#reservationAmount');
    await resInput.fill('2000000');
    await page.getByRole('button', { name: /Guardar Cambios/i }).click();
    await expect(page.getByRole('button', { name: 'Cerrar modal' })).toHaveCount(0);

    await page.reload();
    expect(mockState.projects[0].reservationAmount).toBe(2000000);

    await page.goto(`${baseUrl}/proyectos/corales-del-viento`);
    await expect(page.getByRole('region', { name: 'Calculadora de Financiamiento' })).toContainText('$2.000.000');
  });

  test('4. Settings save persists and Hero Video removal 500 error preserves previous video without fake success', async ({ page }) => {
    await page.route('https://api-mock.grupoaaa.test/api/v1/**', async (route) => {
      const targetUrl = route.request().url().replace('https://api-mock.grupoaaa.test', `http://127.0.0.1:${mockPort}`);
      const res = await route.fetch({ url: targetUrl });
      await route.fulfill({ response: res });
    });
    await loginAdmin(page, baseUrl, 'admin@test.com');
    await page.goto(`${baseUrl}/admin/settings`);

    // Save company name
    await page.locator('input[name="name"]').fill('Grupo AAA Persistido UI');
    await page.getByRole('button', { name: /Guardar Cambios/i }).first().click();
    await page.reload();
    await expect(page.locator('input[name="name"]')).toHaveValue('Grupo AAA Persistido UI');

    // Simulate 500 on Hero Video removal -> must NOT lose previous heroVideoUrl
    mockState.failNextCompanyPut = true;
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: /Restaurar video por defecto/i }).click();
    await expect(page.getByText(/Error/i).first()).toBeVisible();
    await page.reload();
    expect(mockState.company.heroVideoUrl).toBe('https://storage.test.local/media/hero-custom.mp4');
    await expect(page.locator('input[name="heroVideoUrl"]')).toHaveValue('https://storage.test.local/media/hero-custom.mp4');
  });

  test('5. EDITOR role receives clear 403 error on /admin Dashboard without crash', async ({ page }) => {
    await loginAdmin(page, baseUrl, 'editor@test.com');
    await expect(
      page.getByRole('alert').filter({ hasText: 'No tienes permisos para acceder al Dashboard' })
    ).toBeVisible();
  });
});
