import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const source = ts.transpileModule(fs.readFileSync('src/lib/backend-readiness.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

test('warmup shares the request with submit, expires and retries failures without credentials', async () => {
  let now = 1000;
  let calls = 0;
  let release;
  let handler = () => new Promise(resolve => { release = resolve; });
  const exports = {};
  new Function('exports', 'fetch', 'Date', source)(exports, (url, options) => {
    assert.equal(url, '/api/auth/health');
    assert.equal(options.method, 'GET');
    assert.equal(options.body, undefined);
    calls++;
    return handler();
  }, { now: () => now });
  const probe = exports.createBackendReadinessProbe();
  const signal = new AbortController().signal;
  const warm = probe(signal);
  const submit = probe(signal);
  assert.equal(calls, 1);
  release({ ok: true, json: async () => ({ ready: true }) });
  assert.equal(await warm, true);
  assert.equal(await submit, true);
  assert.equal(await probe(signal), true);
  assert.equal(calls, 1);
  now += 31000;
  handler = async () => ({ ok: false });
  assert.equal(await probe(signal), false);
  assert.equal(calls, 2);
  handler = async () => ({ ok: true, json: async () => ({ ready: true }) });
  assert.equal(await probe(signal), true);
  assert.equal(calls, 3);
  const abort = new AbortController();
  abort.abort();
  assert.equal(await probe(abort.signal), false);
  assert.equal(calls, 3);
});
