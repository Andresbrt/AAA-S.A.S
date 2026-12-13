import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = ts.transpileModule(fs.readFileSync('src/lib/public-project-data.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
function setup(live, published = true) {
  const snapshots = new Map([['public-projects-p0-s50', { updatedAt: '2026-12-12', data: { content: [{ id: 'p1', slug: 'corales', name: 'Corales', published }] } }]]);
  const jobs = [];
  let calls = 0;
  const modules = {
    react: { cache: fn => fn },
    'next/server': { after: fn => jobs.push(fn) },
    './api': { getProjectBySlug: async () => { calls++; return live; } },
    './public-snapshot': { readPublicSnapshot: key => snapshots.get(key), writePublicSnapshot: (key, data) => snapshots.set(key, { updatedAt: 'now', data }) },
  };
  const exports = {};
  new Function('require', 'exports', 'process', source)(id => modules[id], exports, { env: {} });
  return { ...exports, snapshots, jobs, calls: () => calls };
}
test('catalog survives a timeout without waiting or claiming live data', async () => {
  const s = setup({ status: 'error', reason: 'timeout' });
  const data = await s.getPublicProjectData('corales');
  assert.equal(data.result.data.name, 'Corales');
  assert.ok(data.savedAt);
  assert.equal(s.calls(), 0);
  await s.jobs.shift()();
  assert.equal((await s.getPublicProjectData('corales')).result.status, 'ok');
});
test('successful refresh saves full detail; confirmed deletion overrides bundled catalog', async () => {
  const s = setup({ status: 'ok', data: { slug: 'corales', name: 'Corales', longDescription: 'Verified description' } });
  await s.getPublicProjectData('corales'); await s.jobs.shift()();
  assert.equal((await s.getPublicProjectData('corales')).result.data.longDescription, 'Verified description');
  const removed = setup({ status: 'not_found' });
  await removed.getPublicProjectData('corales'); await removed.jobs.shift()();
  assert.equal((await removed.getPublicProjectData('corales')).result.status, 'not_found');
});
test('unknown and unpublished projects are never invented from catalog', async () => {
  const s = setup({ status: 'not_found' }, false);
  assert.equal((await s.getPublicProjectData('corales')).result.status, 'not_found');
  assert.equal((await s.getPublicProjectData('missing')).result.status, 'not_found');
  assert.equal(s.calls(), 2);
});
