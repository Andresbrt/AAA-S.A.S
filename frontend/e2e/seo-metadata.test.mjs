import test from 'node:test';
import assert from 'node:assert/strict';
import robots from '../src/app/robots.ts';
import nextConfig from '../next.config.ts';

test('robots.ts expone sitemap en grupoaaa.com.co y restringe rutas privadas', () => {
  const result = robots();
  assert.equal(result.sitemap, 'https://grupoaaa.com.co/sitemap.xml');
  const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
  assert.ok(Array.isArray(rule.disallow));
  assert.ok(rule.disallow.includes('/admin/'));
  assert.ok(rule.disallow.includes('/portal-asesores'));
  assert.ok(rule.disallow.includes('/login'));
  assert.ok(rule.disallow.includes('/api/'));
});

test('next.config.ts redirige permanentemente /proyectos/corales-del-viento al slug canónico', async () => {
  assert.equal(typeof nextConfig.redirects, 'function');
  const redirects = await nextConfig.redirects();
  const match = redirects.find((r) => r.source === '/proyectos/corales-del-viento');
  assert.ok(match);
  assert.equal(match.destination, '/proyectos/condominio-campestre-corales-del-viento');
  assert.equal(match.permanent, true);
});
