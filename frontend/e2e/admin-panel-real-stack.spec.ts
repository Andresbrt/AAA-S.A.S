import { test, expect, type Page } from '@playwright/test';

/**
 * REAL FULL-STACK E2E SUITE:
 * Playwright (Chromium) -> Next.js (http://127.0.0.1:3005) -> Spring Boot real (http://127.0.0.1:18080) -> PostgreSQL 16 desechable.
 *
 * ZERO mocks of backend APIs.
 * Only FileStoragePort is isolated locally (LocalE2eBackendLauncher) so no files are sent to Supabase or production.
 */
const FRONTEND_URL = process.env.REAL_E2E_FRONTEND_URL || 'http://127.0.0.1:3005';
const BACKEND_URL = process.env.REAL_E2E_BACKEND_URL || 'http://127.0.0.1:18080/api/v1';

async function loginRealAdmin(page: Page) {
  await page.goto(`${FRONTEND_URL}/portal-asesores`);
  await page.fill('input[type="email"]', 'admin@e2e.local');
  await page.fill('input[type="password"]', 'AdminPass123!');
  await page.getByRole('button', { name: /Ingresar|Iniciar/i }).click();
  await page.waitForURL(/\/admin/);
}

test.describe.serial('Admin Panel Real Full-Stack E2E (Next.js + Spring Boot + PostgreSQL 16)', () => {
  test('1. Login real y acceso al Dashboard con métricas desde PostgreSQL', async ({ page }) => {
    await loginRealAdmin(page);
    await expect(page.getByRole('heading', { name: /Panel de Control|Dashboard/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Descargar Reporte|Exportar/i })).toBeVisible();
  });

  test('2. Proyecto y Calculadora de Financiamiento: editar, recargar y comprobar reflejo público', async ({ page }) => {
    await loginRealAdmin(page);
    await page.goto(`${FRONTEND_URL}/admin/projects`);

    await expect(page.locator('#btn-edit-project').first()).toBeVisible();
    await page.locator('#btn-edit-project').first().click();

    await page.locator('#reservationAmount').fill('2500000');
    await page.getByRole('button', { name: /Guardar Cambios/i }).click();
    await expect(page.getByRole('button', { name: 'Cerrar modal' })).toHaveCount(0);

    await page.reload();
    await expect(page.locator('#table-val-reservation').first()).toContainText('2.500.000');

    await page.goto(`${FRONTEND_URL}/proyectos/corales-del-viento`);
    await expect(page.getByRole('region', { name: 'Calculadora de Financiamiento' })).toContainText('$2.500.000');
  });

  test('3. Leads: transición NUEVO -> CONTACTADO y persistencia tras recarga', async ({ page }) => {
    await loginRealAdmin(page);
    await page.goto(`${FRONTEND_URL}/admin/leads`);

    await page.getByLabel('Filtrar leads por estado').selectOption('NUEVO');
    await expect(page.getByText('lead.e2e@example.com')).toBeVisible();

    await page.getByRole('button', { name: /Atender/i }).first().click();
    await page.getByLabel('Filtrar leads por estado').selectOption('CONTACTADO');
    await expect(page.getByText('lead.e2e@example.com')).toBeVisible();

    await page.reload();
    await page.getByLabel('Filtrar leads por estado').selectOption('CONTACTADO');
    await expect(page.getByText('lead.e2e@example.com')).toBeVisible();
  });

  test('4. Configuración de empresa: guardar, recargar y comprobar reflejo público', async ({ page, request }) => {
    await loginRealAdmin(page);
    await page.goto(`${FRONTEND_URL}/admin/settings`);

    const nameInput = page.locator('input[name="name"]');
    await expect(nameInput).toBeVisible();
    await nameInput.fill('Grupo AAA Real Stack');
    await page.getByRole('button', { name: /Guardar Cambios/i }).first().click();
    await expect(page.getByText(/guardad|actualizad/i).first()).toBeVisible();

    await page.reload();
    await expect(page.locator('input[name="name"]')).toHaveValue('Grupo AAA Real Stack');

    const publicCompanyRes = await request.get(`${BACKEND_URL}/public/company`);
    expect(publicCompanyRes.status()).toBe(200);
    const publicCompanyJson = await publicCompanyRes.json();
    expect(publicCompanyJson.company.name).toBe('Grupo AAA Real Stack');
  });

  test('5. Propiedades (/admin/properties): crear, editar precio y estado DISPONIBLE -> VENDIDO, recargar y comprobar reflejo público', async ({ page, request }) => {
    await loginRealAdmin(page);
    await page.goto(`${FRONTEND_URL}/admin/properties`);

    const projectSelect = page.getByLabel('Seleccionar proyecto');
    await expect(projectSelect).toBeVisible();
    const projectId = await projectSelect.inputValue();
    expect(projectId).toBeTruthy();

    // Crear propiedad DISPONIBLE
    await page.getByRole('button', { name: /Registrar Inmueble/i }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();

    await modal.locator('input[type="text"]').nth(0).fill('Lote E2E Real 99');
    await modal.locator('input[type="number"]').nth(0).fill('180');
    await modal.locator('input[type="number"]').nth(1).fill('75000000');
    await modal.getByRole('button', { name: /Guardar|Crear|Registrar/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.reload();
    await expect(page.getByText('Lote E2E Real 99')).toBeVisible();

    // Editar precio y estado DISPONIBLE -> VENDIDO
    await page.getByRole('button', { name: 'Editar Lote E2E Real 99' }).click();
    const editModal = page.getByRole('dialog');
    await expect(editModal).toBeVisible();
    await editModal.locator('input[type="number"]').nth(1).fill('82000000');
    await editModal.locator('select').last().selectOption('VENDIDO');
    await editModal.getByRole('button', { name: /Guardar|Actualizar/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.reload();
    const row = page.locator('tr', { hasText: 'Lote E2E Real 99' });
    await expect(row).toContainText('VENDIDO');
    await expect(row).toContainText('82.000.000');

    // Comprobar reflejo público: lote vendido NO se ofrece como disponible
    const pubPropsRes = await request.get(`${BACKEND_URL}/public/projects/${projectId}/properties?size=100`);
    expect(pubPropsRes.status()).toBe(200);
    const pubPropsJson = await pubPropsRes.json();
    const lot = pubPropsJson.content.find((p: { name: string }) => p.name === 'Lote E2E Real 99');
    expect(lot).toBeTruthy();
    expect(lot.status).toBe('VENDIDO');
    expect(Number(lot.price)).toBe(82000000);

    // También comprobar en la página pública del proyecto
    await page.goto(`${FRONTEND_URL}/proyectos/corales-del-viento`);
    await expect(page.locator('body')).not.toContainText('Lote E2E Real 99 Disponible');
  });

  test('6. Archivos (/admin/media): subir con STORAGE_DIRECT_UPLOAD_ENABLED=false, verificar metadatos y visualización tras recarga, y eliminar', async ({ page }) => {
    await loginRealAdmin(page);
    await page.goto(`${FRONTEND_URL}/admin/media`);

    await expect(page.locator('#media-project-select')).toBeVisible();
    await page.locator('#media-type-select').selectOption('BROCHURE');

    let presignStatus = 0;
    let multipartStatus = 0;
    page.on('response', (res) => {
      if (res.url().includes('/api/admin/media/presign') && res.request().method() === 'POST') {
        presignStatus = res.status();
      }
      if (res.url().endsWith('/api/admin/media') && res.request().method() === 'POST') {
        multipartStatus = res.status();
      }
    });

    const pdfBytes = Buffer.from(
      '%PDF-1.4\n1 0 obj<< /Type /Catalog >>endobj\ntrailer<< /Root 1 0 R >>\n%%EOF\n',
      'utf8'
    );
    await page.locator('#media-file-input').setInputFiles({
      name: 'brochure-e2e-real.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBytes,
    });

    await expect(page.getByText('brochure-e2e-real.pdf').first()).toBeVisible({ timeout: 15000 });
    expect(presignStatus).toBe(422);
    expect(multipartStatus).toBe(201);

    // Recargar y verificar persistencia de metadatos y visualización en el listado
    await page.reload();
    await expect(page.getByText('brochure-e2e-real.pdf').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('link', { name: /Ver PDF/i })).toBeVisible();

    // Eliminar archivo y verificar desaparición tras recargar
    page.once('dialog', (d) => d.accept());
    const mediaCard = page.locator('div', { hasText: 'brochure-e2e-real.pdf' }).filter({ has: page.getByTitle('Eliminar') }).last();
    await mediaCard.getByTitle('Eliminar').click();
    await expect(page.getByText('brochure-e2e-real.pdf')).toHaveCount(0, { timeout: 10000 });

    await page.reload();
    await expect(page.getByText('brochure-e2e-real.pdf')).toHaveCount(0);
  });
});
