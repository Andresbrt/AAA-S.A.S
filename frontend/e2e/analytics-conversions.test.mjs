import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { chromium } from '@playwright/test';
const code = ts.transpileModule(readFileSync(new URL('../src/lib/analytics.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
test('WhatsApp tracking respects consent, avoids duplicate clicks and excludes private data/routes', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route('https://test.invalid/**', route => route.fulfill({ contentType: 'text/html', body: '<footer><a href="https://wa.me/573001234567?text=private-message"><span>WhatsApp</span></a></footer>' }));
    await page.goto('https://test.invalid/');
    const result = await page.evaluate(code => {
      const api = {};
      new Function('exports', 'process', code)(api, { env: { NEXT_PUBLIC_GA_MEASUREMENT_ID: 'G-TEST' } });
      const events = [];
      window.gtag = (...args) => events.push(args);
      for (const type of ['click', 'auxclick']) {
        document.addEventListener(type, api.trackWhatsAppLinkClick);
        document.addEventListener(type, e => e.preventDefault());
      }
      const click = (type = 'click', button = 0) => document.querySelector('span').dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button }));
      click();
      localStorage.setItem('cookie_consent', 'rejected');
      click();
      const deniedCount = events.length;
      localStorage.setItem('cookie_consent', 'accepted');
      click();
      click('auxclick', 1);
      click('auxclick', 2);
      document.querySelector('a').dataset.analyticsPlacement = 'floating_button';
      click();
      document.querySelector('a').href = 'https://wa.me.attacker.invalid/';
      click();
      api.trackLeadSubmit('private-message');
      history.replaceState({}, '', '/admin/leads');
      document.querySelector('a').href = 'https://wa.me/573001234567';
      click();
      api.trackLeadSubmit();
      return { deniedCount, events };
    }, code);
    assert.equal(result.deniedCount, 0);
    assert.deepEqual(result.events.map(e => e[1]), ['whatsapp_click', 'whatsapp_click', 'whatsapp_click', 'lead_form_submitted']);
    assert.equal(result.events[0][2].placement, 'footer');
    assert.equal(result.events[2][2].placement, 'floating_button');
    assert.doesNotMatch(JSON.stringify(result), /private-message|573001234567/);
  } finally { await browser.close(); }
});
