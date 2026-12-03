import { test, expect, type Page } from '@playwright/test';
import zlib from 'node:zlib';

const FRONTEND_URL = 'http://127.0.0.1:3005';
const BACKEND_URL = 'http://127.0.0.1:8080/api/v1';

/** Builds a valid solid-color PNG of width x height (no external deps). */
function createSolidPng(width: number, height: number, r: number, g: number, b: number): Buffer {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      raw[rowStart + 1 + x * 3] = r;
      raw[rowStart + 1 + x * 3 + 1] = g;
      raw[rowStart + 1 + x * 3 + 2] = b;
    }
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function loginAdmin(page: Page) {
  await page.goto(`${FRONTEND_URL}/portal-asesores`);
  await page.fill('input[type="email"]', 'admin@e2e.local');
  await page.fill('input[type="password"]', 'AdminPass123!');
  await page.getByRole('button', { name: /Ingresar|Iniciar/i }).click();
  await page.waitForURL(/\/admin/);
}

test.describe.serial('Quiénes Somos — Galería de imágenes (Real Local Stack)', () => {
  const img1 = createSolidPng(120, 80, 55, 111, 135);
  const img2 = createSolidPng(120, 80, 212, 175, 55);
  const img3 = createSolidPng(120, 80, 30, 120, 90);

  test('1-3. Subir dos fotos desde /admin/settings, comprobar carga real en Quiénes Somos y persistencia al recargar', async ({ page }) => {
    await loginAdmin(page);
    await page.goto(`${FRONTEND_URL}/admin/settings`);
    await expect(page.getByRole('heading', { name: /Quiénes Somos — Galería de imágenes/i })).toBeVisible({ timeout: 15000 });

    await page.locator('#about-gallery-upload-input').setInputFiles([
      { name: 'quienes-foto-1.png', mimeType: 'image/png', buffer: img1 },
      { name: 'quienes-foto-2.png', mimeType: 'image/png', buffer: img2 },
    ]);

    await expect(page.getByText('quienes-foto-1.png')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('quienes-foto-2.png')).toBeVisible({ timeout: 15000 });

    // Edit alt texts and save
    const altInputs = page.locator('input[id^="about-alt-"]');
    await altInputs.nth(0).fill('Equipo Grupo AAA en obra');
    await altInputs.nth(1).fill('Terrenos campestres en el Caribe');
    await page.getByRole('button', { name: /Guardar galería/i }).click();
    await expect(page.getByText(/guardados/i).first()).toBeVisible();

    // Reload admin settings and verify persistence
    await page.reload();
    await expect(page.getByText('quienes-foto-1.png')).toBeVisible();
    await expect(page.getByText('quienes-foto-2.png')).toBeVisible();

    // Public page: verify both images load with real dimensions (120x80), keyboard nav & lightbox
    await page.goto(`${FRONTEND_URL}/`);
    const carousel = page.getByRole('region', { name: 'Galería fotográfica de Quiénes Somos' });
    await carousel.scrollIntoViewIfNeeded();
    await expect(carousel).toBeVisible();

    const firstImg = carousel.locator('img').first();
    await expect(firstImg).toHaveAttribute('alt', 'Equipo Grupo AAA en obra');
    const dims1 = await firstImg.evaluate((el: HTMLImageElement) => ({
      complete: el.complete,
      w: el.naturalWidth,
      h: el.naturalHeight,
    }));
    expect(dims1).toEqual({ complete: true, w: 120, h: 80 });

    // Keyboard navigation (ArrowRight) -> second image
    await carousel.focus();
    await page.keyboard.press('ArrowRight');
    const secondImg = carousel.locator('img').first();
    await expect(secondImg).toHaveAttribute('alt', 'Terrenos campestres en el Caribe');

    // Lightbox open & close with Escape
    await page.getByRole('button', { name: 'Ampliar fotografía' }).click();
    await expect(page.getByRole('dialog', { name: /Vista ampliada/i })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /Vista ampliada/i })).toHaveCount(0);

    // Reload public page and verify persistence
    await page.reload();
    await expect(
      page.getByRole('region', { name: 'Galería fotográfica de Quiénes Somos' }).locator('img').first()
    ).toHaveAttribute('alt', 'Equipo Grupo AAA en obra');
  });

  test('4. Reordenar con Subir/Bajar y comprobar el nuevo orden en la página pública', async ({ page }) => {
    await loginAdmin(page);
    await page.goto(`${FRONTEND_URL}/admin/settings`);
    await expect(page.getByText('quienes-foto-1.png')).toBeVisible();

    await page.getByRole('button', { name: 'Bajar quienes-foto-1.png' }).click();
    await page.getByRole('button', { name: /Guardar galería/i }).click();
    await expect(page.getByText(/guardados/i).first()).toBeVisible();

    await page.goto(`${FRONTEND_URL}/`);
    const carousel = page.getByRole('region', { name: 'Galería fotográfica de Quiénes Somos' });
    await carousel.scrollIntoViewIfNeeded();
    await expect(carousel.locator('img').first()).toHaveAttribute('alt', 'Terrenos campestres en el Caribe');
  });

  test('5-6. Reemplazar una foto y simular un reemplazo fallido conservando la anterior', async ({ page }) => {
    await loginAdmin(page);
    await page.goto(`${FRONTEND_URL}/admin/settings`);
    await expect(page.getByText('quienes-foto-2.png')).toBeVisible();

    // Successful replacement of quienes-foto-2.png -> quienes-foto-3.png
    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Reemplazar quienes-foto-2.png' }).click();
    const chooser = await fileChooserPromise;
    await chooser.setFiles({ name: 'quienes-foto-3.png', mimeType: 'image/png', buffer: img3 });
    await expect(page.getByText('quienes-foto-3.png')).toBeVisible({ timeout: 15000 });

    // Simulated failed replacement (500 on PUT about-gallery) -> must keep quienes-foto-3.png
    await page.route('**/about-gallery', async (route) => {
      if (route.request().method() === 'PUT') {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'Error simulado al reemplazar' }) });
        return;
      }
      await route.continue();
    });
    const failChooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Reemplazar quienes-foto-3.png' }).click();
    const failChooser = await failChooserPromise;
    await failChooser.setFiles({ name: 'quienes-fallida.png', mimeType: 'image/png', buffer: img1 });
    await expect(page.getByText(/Error simulado al reemplazar/i).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('quienes-foto-3.png')).toBeVisible();
    await page.unroute('**/about-gallery');
  });

  test('7-8 & 10. Retirar imágenes, verificar vista de 1 imagen sin flechas, móvil y estado vacío discreto', async ({ page }) => {
    await loginAdmin(page);
    await page.goto(`${FRONTEND_URL}/admin/settings`);

    // Retire first image
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Retirar quienes-foto-3.png' }).click();
    await expect(page.getByText('quienes-foto-3.png')).toHaveCount(0, { timeout: 10000 });

    // Mobile viewport with 1 image -> no prev/next arrows, image still loads
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${FRONTEND_URL}/`);
    const carousel = page.getByRole('region', { name: 'Galería fotográfica de Quiénes Somos' });
    await carousel.scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Imagen anterior' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Siguiente imagen' })).toHaveCount(0);
    await expect(carousel.locator('img').first()).toHaveAttribute('alt', 'Equipo Grupo AAA en obra');

    // Retire remaining image -> discreet empty state (no Unsplash external photos)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${FRONTEND_URL}/admin/settings`);
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Retirar quienes-foto-1.png' }).click();
    await expect(page.getByText('Aún no hay fotografías asignadas a Quiénes Somos')).toBeVisible({ timeout: 10000 });

    await page.goto(`${FRONTEND_URL}/`);
    const emptyState = page.getByLabel('Galería institucional en preparación');
    await emptyState.scrollIntoViewIfNeeded();
    await expect(emptyState).toBeVisible();
  });

  test('9. Seguridad: 401 sin autenticación y rechazo de archivos ajenos (PROJECT) o duplicados', async ({ request }) => {
    const companyRes = await request.get(`${BACKEND_URL}/public/company`);
    const companyId = (await companyRes.json()).company.id;

    // Anonymous PUT -> 401
    const anonRes = await request.put(`${BACKEND_URL}/admin/company/${companyId}/about-gallery`, {
      data: { items: [] },
    });
    expect(anonRes.status()).toBe(401);

    // Login as ADMIN
    const loginRes = await request.post(`${BACKEND_URL}/auth/login`, {
      data: { email: 'admin@e2e.local', password: 'AdminPass123!' },
    });
    const { accessToken } = await loginRes.json();

    // Foreign PROJECT mediaFileId -> 422
    const projMediaRes = await request.get(
      `${BACKEND_URL}/admin/media?entityType=PROJECT&entityId=8b6c778a-7393-415d-9bb2-ba01dcdf6a41`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const projMedia = await projMediaRes.json();
    expect(projMedia.length).toBeGreaterThan(0);

    const foreignRes = await request.put(`${BACKEND_URL}/admin/company/${companyId}/about-gallery`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: { items: [{ mediaFileId: projMedia[0].id, altText: 'Ajeno' }] },
    });
    expect(foreignRes.status()).toBe(422);

    // Duplicate IDs -> 422
    const dupRes = await request.put(`${BACKEND_URL}/admin/company/${companyId}/about-gallery`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: {
        items: [
          { mediaFileId: projMedia[0].id, altText: 'Dup 1' },
          { mediaFileId: projMedia[0].id, altText: 'Dup 2' },
        ],
      },
    });
    expect(dupRes.status()).toBe(422);
  });
});
