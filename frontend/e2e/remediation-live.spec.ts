import { test, expect } from '@playwright/test';
import http from 'node:http';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';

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
  let lastError = '';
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
      lastError = `HTTP ${status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url} (last error: ${lastError})`);
}

interface MockPublicState {
  projectsStatus: number;
  detailStatusBySlug: Record<string, number>;
  propertiesStatus: number;
  allSoldProperties: boolean;
  nextLeadStatus: 201 | 422;
  leadCalls: Array<{ turnstileToken?: string; email?: string }>;
}

function createMockPublicBackend() {
  const state: MockPublicState = {
    projectsStatus: 200,
    detailStatusBySlug: {},
    propertiesStatus: 200,
    allSoldProperties: false,
    nextLeadStatus: 201,
    leadCalls: [],
  };

  const sampleProject = {
    id: '8b6c778a-7393-415d-9bb2-ba01dcdf6a41',
    name: 'Condominio Campestre Corales del Viento',
    slug: 'corales-del-viento',
    shortDescription:
      'En el caribe colombiano a solo 5 min del mar Caribe en zona turística de alta valorización.',
    longDescription:
      'Condominio Campestre Corales del Viento con escritura individual.',
    status: 'EN_VENTAS',
    minPrice: 260000,
    maxPrice: 260000,
    address: 'San Bernardo del Viento, Córdoba',
    cityName: 'San Bernardo del Viento',
    departmentName: 'Córdoba',
    mapUrl:
      'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d23158.5!2d-76.01!3d9.34!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2sCorales!5e1!3m2!1ses!2sco!4v1!5m2!1ses!2sco',
    mainImageUrl: '/images/corales/porteria-frontal.jpg',
    bannerImageUrl: '/images/corales/porteria-frontal.jpg',
    logoUrl: '/images/logo-corales.png',
    galleryUrls: [
      '/images/corales/porteria-frontal.jpg',
      '/images/corales/amenities.jpg',
    ],
    tags: ['Portería 24 horas', 'Piscina & Club Social'],
    featured: true,
    published: true,
    hasFinancingCalculator: true,
    reservationAmount: 1000000,
    downPaymentPercentage: 20,
    interestFreeMonths: 12,
    interestMonths: 24,
    monthlyInterestRate: 1.0,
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

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/public/company') {
      return sendJson(200, {
        company: {
          id: 'c1000000-0000-0000-0000-000000000001',
          name: 'GRUPO AAA S.A.S.',
          contactEmail: 'aaagrupo.med@gmail.com',
          contactPhone: '+57 312 238 4172',
          whatsappNumber: '573122384172',
          heroTitle: 'Vive el lujo en tu lugar ideal',
          heroSubtitle: 'Proyectos costeros',
          heroVideoUrl: '/videos/hero-background.mp4',
        },
        team: [],
      });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/public/projects/featured') {
      if (state.projectsStatus !== 200) {
        return sendJson(state.projectsStatus, { detail: 'Error consultando destacados' });
      }
      return sendJson(200, [sampleProject]);
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/public/projects') {
      if (state.projectsStatus !== 200) {
        return sendJson(state.projectsStatus, { detail: 'Error consultando catálogo' });
      }
      return sendJson(200, { content: [sampleProject], totalPages: 1 });
    }

    if (
      req.method === 'GET' &&
      reqUrl.pathname.startsWith('/api/v1/public/projects/')
    ) {
      const slug = decodeURIComponent(
        reqUrl.pathname.slice('/api/v1/public/projects/'.length)
      );
      const overrideStatus = state.detailStatusBySlug[slug];
      if (overrideStatus && overrideStatus !== 200) {
        return sendJson(overrideStatus, {
          detail:
            overrideStatus === 404
              ? 'Proyecto no encontrado'
              : 'Falla temporal en base de datos',
        });
      }
      if (slug === 'corales-del-viento') {
        return sendJson(200, sampleProject);
      }
      return sendJson(404, { detail: 'Proyecto no encontrado' });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/v1/public/properties') {
      if (state.propertiesStatus !== 200) {
        return sendJson(state.propertiesStatus, {
          detail: 'Inventario no disponible',
        });
      }
      // Lote 03 is explicitly VENDIDO in DB — must NOT be resurrected by fallback!
      return sendJson(200, {
        content: [
          {
            id: 'prop-03',
            name: 'Lote 03',
            type: 'LOTE',
            privateArea: 196.27,
            price: 51030200,
            status: 'VENDIDO',
            floorOrTower: 'Frente al Mar',
          },
          {
            id: 'prop-04',
            name: 'Lote 04',
            type: 'LOTE',
            privateArea: 195.34,
            price: 50788400,
            status: state.allSoldProperties ? 'RESERVADO' : 'DISPONIBLE',
            floorOrTower: 'Frente al Mar',
          },
        ],
        totalPages: 1,
      });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/v1/public/leads') {
      const parsed = JSON.parse(rawBody.toString('utf8')) as {
        turnstileToken?: string;
        email?: string;
      };
      state.leadCalls.push(parsed);
      if (state.nextLeadStatus === 422) {
        return sendJson(422, {
          code: 'INVALID_CAPTCHA',
          detail: 'La verificación CAPTCHA expiró o es inválida. Intenta de nuevo.',
        });
      }
      return sendJson(201, {
        id: 'lead-mock-1',
        status: 'NUEVO',
      });
    }

    return sendJson(404, { detail: 'Unhandled' });
  });

  return { server, state };
}

test.describe.serial('Milestone M4 — Remediation Live Verification', () => {
  let mockServer: http.Server;
  let mockState: MockPublicState;
  let mockPort = 0;
  let nextProcess: ChildProcess;
  let baseUrl: string;

  test.beforeAll(async () => {
    test.setTimeout(60000);
    const mock = createMockPublicBackend();
    mockServer = mock.server;
    mockState = mock.state;

    await new Promise<void>((resolve) =>
      mockServer.listen(0, '127.0.0.1', resolve)
    );
    const mockAddress = mockServer.address();
    if (!mockAddress || typeof mockAddress !== 'object') {
      throw new Error('Failed to bind mock public backend');
    }
    mockPort = mockAddress.port;
    const nextPort = await getFreePort();
    baseUrl = `http://127.0.0.1:${nextPort}`;

    const frontendDir = path.resolve(__dirname, '..');
    const nextBin = path.resolve(frontendDir, 'node_modules/next/dist/bin/next');
    nextProcess = spawn(
      process.execPath,
      [nextBin, 'start', '-p', String(nextPort), '-H', '127.0.0.1'],
      {
        cwd: frontendDir,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          API_INTERNAL_URL: `http://127.0.0.1:${mockPort}/api/v1`,
          NEXT_PUBLIC_API_URL: `http://127.0.0.1:${mockPort}/api/v1`,
          NEXT_PUBLIC_SITE_URL: baseUrl,
          NEXT_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
        },
        stdio: 'pipe',
      }
    );

    let nextLogs = '';
    nextProcess.stdout?.on('data', (d) => {
      nextLogs += d.toString();
    });
    nextProcess.stderr?.on('data', (d) => {
      nextLogs += d.toString();
    });

    try {
      await waitForHttpReady(`${baseUrl}/proyectos`, 30000);
    } catch (err) {
      throw new Error(`Next server failed to start: ${String(err)}\nLogs:\n${nextLogs}`);
    }
  });

  test.afterAll(async () => {
    if (nextProcess && !nextProcess.killed) {
      nextProcess.kill('SIGTERM');
    }
    if (mockServer) {
      await new Promise<void>((resolve) => mockServer.close(() => resolve()));
    }
  });

  test.beforeEach(() => {
    mockState.projectsStatus = 200;
    mockState.detailStatusBySlug = {};
    mockState.propertiesStatus = 200;
    mockState.allSoldProperties = false;
    mockState.leadCalls = [];
  });

  test('1. Real project renders calculator, accessible gallery, Maps title, resilient image fallback, and live-only available lots', async ({
    page,
  }) => {
    await page.route('**/_next/image?**', (route) => route.abort());
    await page.goto(`${baseUrl}/proyectos/corales-del-viento`);

    const calculator = page.getByRole('region', {
      name: 'Calculadora de Financiamiento',
    });
    await expect(calculator).toBeVisible();

    // Lote 03 is VENDIDO in mock DB, Lote 04 is DISPONIBLE -> selector must ONLY show 1 available lot (Lote 04)
    await expect(calculator).toContainText('1 Lotes Disponibles');
    const dropdownOptions = await calculator
      .locator('#lot-select-dropdown option')
      .allTextContents();
    expect(dropdownOptions.length).toBe(1);
    expect(dropdownOptions[0]).toContain('Lote #04');

    const area = page.locator('#custom-area-input');
    await area.fill('200');
    await expect(calculator).toContainText('52.000.000');

    const next = page.getByRole('button', {
      name: 'Siguiente foto',
      exact: true,
    });
    await expect(next).toBeVisible();
    await next.click();
    await expect(
      page.getByRole('button', { name: 'Ver foto 2', exact: true })
    ).toHaveAttribute('aria-current', 'true');

    // Maps iframe has descriptive title
    const mapFrame = page.locator('iframe[title*="Ubicación en Google Maps"]');
    await expect(mapFrame).toHaveCount(1);

    // ResilientImage fallback triggers on /_next/image abort
    await expect(
      page.locator('img[src="/images/image-unavailable.svg"]').first()
    ).toBeVisible();
  });

  test('2. Project detail discriminates genuine 404 vs 500 error/retry with contact channels', async ({
    page,
  }) => {
    // 1. Genuine 404 -> because app/proyectos/[slug]/loading.tsx exists, Next.js App Router
    // streams an initial HTTP 200 shell before resolving notFound() into the not-found.tsx UI
    // and injecting <meta name="robots" content="noindex" />. Verify all three explicitly.
    const res404 = await page.goto(`${baseUrl}/proyectos/proyecto-inexistente-xyz`);
    expect([200, 404]).toContain(res404?.status());
    await expect(page.getByRole('heading', { name: /La propiedad o página no existe/i })).toBeVisible();
    await expect(page.getByText('Error 404 · Página No Encontrada')).toBeVisible();
    expect(
      await page.locator('meta[name="robots"][content*="noindex"]').count()
    ).toBeGreaterThanOrEqual(1);

    // 2. Backend 500 on corales-del-viento -> NOT 404, renders error/retry + WhatsApp/phone/email, NO calculator/fake price
    mockState.detailStatusBySlug['corales-del-viento'] = 500;
    const res500 = await page.goto(`${baseUrl}/proyectos/corales-del-viento`);
    expect(res500?.status()).toBe(200);
    await expect(
      page.getByRole('alert').filter({ hasText: 'No fue posible consultar este proyecto en tiempo real' })
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
    await expect(page.getByRole('link', { name: /WhatsApp/i }).first()).toBeVisible();
    await expect(page.locator('#financing-calculator')).toHaveCount(0);
  });

  test('3. Master plan & calculator show unverified availability banner when properties API fails (no 66-lot fallback)', async ({
    page,
  }) => {
    mockState.propertiesStatus = 503;
    await page.goto(`${baseUrl}/proyectos/corales-del-viento`);

    await expect(
      page.locator('#mapa-interactivo [role="alert"]')
    ).toContainText(
      'Disponibilidad de lotes en tiempo real temporalmente no disponible'
    );
    await expect(
      page.getByRole('region', { name: 'Calculadora de Financiamiento' })
    ).toContainText('Disponibilidad no verificada');
    await expect(page.locator('#lot-select-dropdown')).toHaveCount(0);
  });

  test('4. ContactForm enforces Turnstile token (never sends bypass-test), FAQ ARIA, Navbar Escape, and CookieBanner vs WhatsApp', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript(() => {
      try {
        sessionStorage.setItem('social_popup_seen', 'true');
        localStorage.setItem('social_popup_seen', 'true');
      } catch {}
    });

    await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: `
          window.__turnstileResetCount = 0;
          window.turnstile = {
            render: function(container, options) {
              window.__turnstileCallbacks = options || {};
              window.__triggerTurnstileSuccess = function(token) {
                if (window.__turnstileCallbacks && typeof window.__turnstileCallbacks.callback === 'function') {
                  window.__turnstileCallbacks.callback(token);
                }
              };
              return 'mock-widget-id';
            },
            reset: function() { window.__turnstileResetCount = (window.__turnstileResetCount || 0) + 1; },
            remove: function() {},
            getResponse: function() { return ''; },
          };
          if (typeof window.onloadTurnstileCallback === 'function') {
            window.onloadTurnstileCallback();
          }
        `,
      });
    });

    await page.route('**/api/v1/public/leads', async (route) => {
      const req = route.request();
      const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      };
      if (req.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: corsHeaders });
        return;
      }
      const resp = await page.request.post(`http://127.0.0.1:${mockPort}/api/v1/public/leads`, {
        data: req.postData() || '{}',
        headers: { 'Content-Type': 'application/json' },
      });
      await route.fulfill({
        status: resp.status(),
        contentType: 'application/json',
        headers: corsHeaders,
        body: await resp.text(),
      });
    });

    await page.goto(`${baseUrl}/`);

    // 1. CookieBanner appears and hides FloatingWhatsApp to avoid mobile overlap
    await expect(page.getByRole('button', { name: 'Aceptar' })).toBeVisible({
      timeout: 5000,
    });
    await expect(
      page.getByRole('link', { name: 'Hablar por WhatsApp' })
    ).toHaveCount(0);

    await page.getByRole('button', { name: 'Rechazar' }).click();
    await expect(
      page.getByRole('link', { name: 'Hablar por WhatsApp' })
    ).toBeVisible();

    // 2. Mobile Navbar drawer has role="dialog" and closes on Escape
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    const drawer = page.getByRole('dialog', {
      name: 'Menú de navegación móvil',
    });
    await expect(drawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);

    // 3. FAQ accordion exposes aria-expanded and aria-controls
    const firstFaqBtn = page.locator('#faq-button-0');
    await expect(firstFaqBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(firstFaqBtn).toHaveAttribute('aria-controls', 'faq-panel-0');
    await firstFaqBtn.click();
    await expect(firstFaqBtn).toHaveAttribute('aria-expanded', 'false');

    // 4. ContactForm deterministic Turnstile + Leads test (zero real Cloudflare or prod calls)
    // 4a. Missing token -> validation message and ZERO backend requests (never sends 'bypass-test')
    await page.fill('#fullName', 'Carlos Prueba');
    await page.fill('#email', 'carlos@example.com');
    await page.fill('#phone', '3001234567');
    await page.locator('input[name="dataConsent"]').check();
    await page.getByRole('button', { name: 'Solicitar Asesoría' }).click();

    await expect(page.locator('#contacto [role="alert"]')).toContainText(
      'Por favor completa la verificación de seguridad'
    );
    expect(mockState.leadCalls.length).toBe(0);

    // 4b. CAPTCHA rejection (422 INVALID_CAPTCHA) -> error message, Turnstile reset, and retry allowed
    mockState.nextLeadStatus = 422;
    await page.evaluate(() => {
      (window as unknown as { __triggerTurnstileSuccess?: (t: string) => void }).__triggerTurnstileSuccess?.('mock-rejected-token');
    });
    await page.getByRole('button', { name: 'Solicitar Asesoría' }).click();

    await expect(page.locator('#contacto [role="alert"]')).toContainText(
      'La verificación CAPTCHA expiró o es inválida. Intenta de nuevo.'
    );
    expect(mockState.leadCalls.length).toBe(1);
    expect(mockState.leadCalls[0]?.turnstileToken).toBe('mock-rejected-token');
    const resetCount = await page.evaluate(
      () => (window as unknown as { __turnstileResetCount?: number }).__turnstileResetCount || 0
    );
    expect(resetCount).toBeGreaterThanOrEqual(1);

    // 4c. Valid mocked token -> retry succeeds (201) against local mock backend
    mockState.nextLeadStatus = 201;
    await page.evaluate(() => {
      (window as unknown as { __triggerTurnstileSuccess?: (t: string) => void }).__triggerTurnstileSuccess?.('mock-valid-token-123');
    });
    await page.locator('#contacto button[type="submit"]').dispatchEvent('click');

    await expect(page.locator('#contacto')).toContainText(/Solicitud Recibida|Gracias|enviada/i);
    expect(mockState.leadCalls.length).toBe(2);
    expect(mockState.leadCalls[1]?.turnstileToken).toBe('mock-valid-token-123');
  });

  test('5. All-sold DB lots never emit sold-lot separation CTA in MasterPlan or FinancingCalculator', async ({
    page,
  }) => {
    mockState.allSoldProperties = true;
    await page.goto(`${baseUrl}/proyectos/corales-del-viento`);

    const masterPlan = page.locator('#mapa-interactivo');
    await expect(masterPlan).toContainText('Disponibilidad Agotada en Plano');
    await expect(masterPlan.getByRole('button', { name: /SEPARAR TU LOTE/i })).toHaveCount(0);

    const calculator = page.getByRole('region', {
      name: 'Calculadora de Financiamiento',
    });
    await expect(calculator).toContainText('0 Lotes Disponibles');
    const waHref = await page.locator('#calc-whatsapp-cta').getAttribute('href');
    expect(waHref).toBeTruthy();
    expect(decodeURIComponent(waHref || '')).not.toContain('Lote 03');
    expect(decodeURIComponent(waHref || '')).not.toContain('deseo separar el Lote');
  });
});
