// Nick 9 Dec: hide the Generate/Regenerate button once a plan exists. The
// results follow the brief live, so there is nothing to regenerate: the
// button is only for building the first plan. This test pins that: visible
// while filling, gone once the plan is on screen, and edits still update the
// results without it, on phone and desktop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { handleFixtureAuthRequest, seedPlannerFixture } from './planner-auth-fixture.mjs';

test('the Generate button hides once a plan exists and edits still update live', { timeout: 120000 }, async () => {
  const s = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {
      let out = ''; const t = setTimeout(() => reject(Error('Preview not ready')), 10000);
      s.stdout.on('data', c => { out += c.toString(); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) { clearTimeout(t); resolve(m[0]); } });
    });
    browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    for (const width of [320, 390, 1440]) {
      const p = await (await browser.createBrowserContext()).newPage();
      await p.setViewport({ width, height: 900 });
      await seedPlannerFixture(p, false);
      await p.setRequestInterception(true); p.on('request', r => { if (handleFixtureAuthRequest(r)) return; if (r.url().includes('data-api.ecb.europa.eu')) return void r.respond({ status: 200, contentType: 'application/json', body: '{}' }); r.continue(); });
      await p.goto(url + '#/planner'); await p.waitForSelector('#f-name'); await p.locator('#f-name').fill('Lab campaign');
      const click = t => p.evaluate(t => [...document.querySelectorAll('button')].find(e => e.textContent.trim() === t)?.click(), t);
      for (const t of ['UK', 'France']) { const on = await p.evaluate(t => [...document.querySelectorAll('[aria-labelledby=g-market] button')].find(b => b.textContent.trim() === t)?.getAttribute('aria-pressed'), t); if (on !== 'true') await click(t); }
      for (const t of ['Consideration', 'Laboratory Manager']) await click(t);
      await p.evaluate(() => { const c = [...document.querySelectorAll('.objkpi-row .kpipill:not(:disabled)')].find(b => b.textContent.trim() === 'Registrations'); c?.click(); });
      await p.locator('#f-budget').fill('60000');
      await p.evaluate(() => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; for (const [el, val] of [...document.querySelectorAll('input[type=date]')].map((e, i) => [e, i ? ((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(119) : ((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(30)])) { set.call(el, val); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } });

      const gen = () => p.$('button.gen');
      assert.ok(await gen(), `${width}: the Generate button shows while the brief is being filled`);
      assert.match(await p.$eval('button.gen', e => e.textContent), /Generate my plan/, `${width}: it offers to generate, not regenerate, before a plan exists`);
      await p.$eval('button.gen', button => button.focus());
      await p.keyboard.press('Enter');
      await p.waitForSelector('.sp-option');
      assert.equal(await p.evaluate(() => document.activeElement?.matches('.planhead h2') ? document.activeElement.textContent : document.activeElement?.tagName), 'Your media options', `${width}: keyboard Generate hands focus to the results heading`);
      assert.equal(await gen(), null, `${width}: the button hides once a plan exists`);

      await p.$eval('#f-budget', input => input.focus());
      // Edits still update the results live, with no button to press.
      const resultsText = () => p.$eval('.sp-results', e => e.textContent);
      const before = await resultsText();
      await click('France');
      await p.waitForFunction(b => document.querySelector('.sp-results')?.textContent !== b, { timeout: 5000 }, before);
      assert.equal(await gen(), null, `${width}: the button stays hidden after a live edit`);
      assert.equal(await p.evaluate(() => document.activeElement?.id), 'f-budget', `${width}: a live update does not take focus from the brief`);
      await p.close();
    }
  } finally { await browser?.close(); s.kill(); }
});
