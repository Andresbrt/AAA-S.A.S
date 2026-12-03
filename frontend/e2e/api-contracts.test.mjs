import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getBrowserApiBaseUrl,
  getProperties,
  getProjectBySlug,
  getAllPublicProjects,
  getFeaturedProjects,
  createLead,
  logoutSession,
  uploadMedia,
} from '../src/lib/api.ts';
import { getBrowserApiBaseUrl as getBrowserApiBaseUrlFromModule } from '../src/lib/api-url.ts';

const originalFetch = globalThis.fetch;
const originalNodeEnv = process.env.NODE_ENV;
const originalPublicApi = process.env.NEXT_PUBLIC_API_URL;
const originalInternalApi = process.env.API_INTERNAL_URL;

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env.NODE_ENV = originalNodeEnv;
  if (originalPublicApi === undefined) delete process.env.NEXT_PUBLIC_API_URL;
  else process.env.NEXT_PUBLIC_API_URL = originalPublicApi;
  if (originalInternalApi === undefined) delete process.env.API_INTERNAL_URL;
  else process.env.API_INTERNAL_URL = originalInternalApi;
});

test('inventory loads all pages and encodes the project identifier', async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(url);
    assert.equal(options.cache, 'no-store');
    const page = Number(new URL(url).searchParams.get('page'));
    return Response.json({ content: [{ id: String(page) }], totalPages: 3 });
  };
  const result = await getProperties('project&published=false');
  assert.equal(result.status, 'ok');
  assert.deepEqual(
    result.data.content.map((item) => item.id),
    ['0', '1', '2']
  );
  assert.equal(calls.length, 3);
  assert.equal(
    new URL(calls[0]).searchParams.get('projectId'),
    'project&published=false'
  );
});

test('inventory rejects partial success and malformed responses as error', async () => {
  let count = 0;
  globalThis.fetch = async () =>
    ++count === 1
      ? Response.json({ content: [{ id: '1' }], totalPages: 3 })
      : new Response('', { status: 503 });
  const partialRes = await getProperties('project-partial');
  assert.equal(partialRes.status, 'error');
  assert.equal(partialRes.reason, 'http');
  assert.equal(partialRes.httpStatus, 503);

  globalThis.fetch = async () =>
    Response.json({ content: 'invalid', totalPages: 1 });
  const malformedRes = await getProperties('project-malformed');
  assert.equal(malformedRes.status, 'error');
  assert.equal(malformedRes.reason, 'invalid');
});

test('getProjectBySlug discriminates 404 not_found vs 500 http vs timeout vs network', async () => {
  globalThis.fetch = async () => new Response('', { status: 404 });
  const notFoundRes = await getProjectBySlug('slug-404');
  assert.equal(notFoundRes.status, 'not_found');

  globalThis.fetch = async () =>
    Response.json({ detail: 'Base de datos no disponible' }, { status: 500 });
  const httpErrRes = await getProjectBySlug('slug-500');
  assert.equal(httpErrRes.status, 'error');
  assert.equal(httpErrRes.reason, 'http');
  assert.equal(httpErrRes.httpStatus, 500);
  assert.match(httpErrRes.message, /Base de datos no disponible/);

  globalThis.fetch = async () => {
    const err = new Error('The operation was aborted');
    err.name = 'AbortError';
    throw err;
  };
  const timeoutRes = await getProjectBySlug('slug-timeout');
  assert.equal(timeoutRes.status, 'error');
  assert.equal(timeoutRes.reason, 'timeout');

  globalThis.fetch = async () => {
    throw new TypeError('fetch failed');
  };
  const netErrRes = await getProjectBySlug('slug-network');
  assert.equal(netErrRes.status, 'error');
  assert.equal(netErrRes.reason, 'network');
});

test('getAllPublicProjects and getFeaturedProjects distinguish valid empty from API error', async () => {
  globalThis.fetch = async () => Response.json({ content: [] });
  const emptyCatalog = await getAllPublicProjects(0, 12);
  assert.equal(emptyCatalog.status, 'ok');
  assert.deepEqual(emptyCatalog.data.content, []);

  globalThis.fetch = async () => new Response('', { status: 502 });
  const failedFeatured = await getFeaturedProjects();
  assert.equal(failedFeatured.status, 'error');
  assert.equal(failedFeatured.reason, 'http');
  assert.equal(failedFeatured.httpStatus, 502);
});

test('production public API calls never fall back to localhost:8080 when env vars are missing', async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.NEXT_PUBLIC_API_URL;
  delete process.env.API_INTERNAL_URL;

  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return Response.json({ content: [] });
  };

  const res = await getAllPublicProjects(9, 9);
  assert.equal(res.status, 'error');
  assert.equal(res.reason, 'config');
  assert.equal(fetchCalled, false);

  await assert.rejects(
    createLead({
      fullName: 'Test',
      email: 'test@example.com',
      phone: '123',
      turnstileToken: 'tok',
    }),
    /NEXT_PUBLIC_API_URL/
  );
  assert.equal(fetchCalled, false);
});

test('lead errors preserve Problem Details', async () => {
  globalThis.fetch = async () =>
    Response.json({ detail: 'Captcha inválido' }, { status: 400 });
  await assert.rejects(
    createLead({
      fullName: 'Test',
      email: 'test@example.com',
      phone: '123',
      turnstileToken: 'bad-token',
    }),
    /Captcha inválido/
  );
});

test('logout failure is not reported as success', async () => {
  globalThis.fetch = async (url) =>
    url.endsWith('/session')
      ? Response.json({ csrfToken: 'a'.repeat(64) })
      : new Response('', { status: 503 });
  await assert.rejects(logoutSession(), /No se pudo cerrar/);
});

test('uploadMedia rejects raw SVG files before presign or multipart upload', async () => {
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return Response.json({});
  };
  const svgFile = new File(['<svg></svg>'], 'logo.svg', {
    type: 'image/svg+xml',
  });
  await assert.rejects(
    uploadMedia(svgFile, 'LOGO', 'PROJECT', 'proj-1'),
    /SVG deben convertirse/
  );
  assert.equal(fetchCalled, false);
});

test('getBrowserApiBaseUrl ignores API_INTERNAL_URL and reads NEXT_PUBLIC_API_URL', () => {
  process.env.NODE_ENV = 'production';
  process.env.API_INTERNAL_URL = 'http://internal-backend:10000/api/v1';
  process.env.NEXT_PUBLIC_API_URL = 'https://api.grupoaaa.example/api/v1/';

  assert.equal(getBrowserApiBaseUrl(), 'https://api.grupoaaa.example/api/v1');
  assert.equal(
    getBrowserApiBaseUrlFromModule(),
    'https://api.grupoaaa.example/api/v1'
  );

  delete process.env.NEXT_PUBLIC_API_URL;
  assert.equal(getBrowserApiBaseUrl(), '');
  assert.equal(getBrowserApiBaseUrlFromModule(), '');
});

test('uploadMedia surfaces 4xx rejection from complete-direct-upload without multipart retry', async () => {
  const calledEndpoints = [];
  globalThis.fetch = async (url) => {
    const str = String(url);
    calledEndpoints.push(str);
    if (str.endsWith('/api/auth/session')) {
      return Response.json({ csrfToken: 'a'.repeat(64) });
    }
    if (str.endsWith('/api/proxy/admin/media/presign')) {
      return Response.json({
        uploadId: 'up-1',
        fileKey: 'pending/up-1/foto.webp',
        uploadUrl: 'https://storage.example/put',
        publicUrl: 'https://storage.example/public/foto.webp',
        httpMethod: 'PUT',
      });
    }
    if (str === 'https://storage.example/put') {
      return new Response('', { status: 200 });
    }
    if (str.endsWith('/api/proxy/admin/media/complete-direct-upload')) {
      return Response.json(
        { detail: 'El archivo real no coincide con el tipo declarado' },
        { status: 422 }
      );
    }
    if (str.endsWith('/api/proxy/admin/media')) {
      return Response.json({ id: 'should-not-happen' }, { status: 201 });
    }
    return new Response('', { status: 404 });
  };

  const imgFile = new File(['fake-webp'], 'foto.webp', { type: 'image/webp' });
  await assert.rejects(
    uploadMedia(imgFile, 'GALLERY_IMAGE', 'PROJECT', 'proj-1'),
    /El archivo real no coincide con el tipo declarado/
  );
  assert.equal(
    calledEndpoints.some((u) => u.endsWith('/api/proxy/admin/media')),
    false
  );
});

test('uploadMedia falls back to multipart when presign returns 422 direct-upload disabled', async () => {
  const calledEndpoints = [];
  let multipartBody = null;
  globalThis.fetch = async (url, init) => {
    const str = String(url);
    calledEndpoints.push(str);
    if (str.endsWith('/api/auth/session')) {
      return Response.json({ csrfToken: 'a'.repeat(64) });
    }
    if (str.endsWith('/api/proxy/admin/media/presign')) {
      return Response.json(
        { detail: 'Subida directa deshabilitada; use la subida multipart.' },
        { status: 422 }
      );
    }
    if (str.endsWith('/api/proxy/admin/media')) {
      multipartBody = init?.body ?? null;
      return Response.json(
        { id: 'media-multipart-422', originalName: 'foto.webp', mediaType: 'GALLERY_IMAGE' },
        { status: 201 }
      );
    }
    return new Response('', { status: 404 });
  };

  const imgFile = new File(['fake-webp'], 'foto.webp', { type: 'image/webp' });
  const uploaded = await uploadMedia(imgFile, 'GALLERY_IMAGE', 'PROJECT', 'proj-1');
  assert.equal(uploaded.id, 'media-multipart-422');
  assert.equal(calledEndpoints.filter((u) => u.endsWith('/api/proxy/admin/media/presign')).length, 1);
  assert.equal(calledEndpoints.filter((u) => u.endsWith('/api/proxy/admin/media')).length, 1);
  assert.ok(multipartBody instanceof FormData);
  assert.equal(multipartBody.get('mediaType'), 'GALLERY_IMAGE');
  assert.equal(multipartBody.get('entityType'), 'PROJECT');
  assert.equal(multipartBody.get('entityId'), 'proj-1');
});
