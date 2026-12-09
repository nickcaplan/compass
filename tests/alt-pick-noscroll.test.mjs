import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { seedPlannerFixture, handleFixtureAuthRequest } from './planner-auth-fixture.mjs';

// Nick 9 Dec: on desktop, selecting an alternative tactic option made the page
// jump (felt as layout shift on the left column). The cause: the pick collapsed
// the alternatives list out from under the scroll position, so the browser
// clamped the scroll to the new page bottom and the whole viewport jumped. The
// list now stays open after a pick (the chosen card and the list update in
// place), and the focus management after a pick must not scroll either.
test('selecting an alternative moves focus but never scrolls the page', { timeout: 120000 }, async () => {
  const s = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {
      let out = ''; const t = setTimeout(() => reject(Error('Preview not ready')), 10000);
      s.stdout.on('data', c => { out += c.toString(); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) { clearTimeout(t); resolve(m[0]); } });
    });
    browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    for (const width of [1440, 390]) {
      const p = await (await browser.createBrowserContext()).newPage();
      await p.setViewport({ width, height: 800 });
      await seedPlannerFixture(p, false);
      await p.setRequestInterception(true); p.on('request', r => { if (handleFixtureAuthRequest(r)) return; if (r.url().includes('data-api.ecb.europa.eu')) return void r.respond({ status: 200, contentType: 'application/json', body: '{}' }); r.continue(); });
      await p.goto(url + '#/planner'); await p.waitForSelector('#f-name'); await p.locator('#f-name').fill('Lab campaign');
      const click = t => p.evaluate(t => [...document.querySelectorAll('button')].find(e => e.textContent.trim() === t)?.click(), t);
      for (const t of ['UK', 'France']) { const on = await p.evaluate(t => [...document.querySelectorAll('[aria-labelledby=g-market] button')].find(b => b.textContent.trim() === t)?.getAttribute('aria-pressed'), t); if (on !== 'true') await click(t); }
      for (const t of ['Consideration', 'Laboratory Manager']) await click(t);
      await p.evaluate(() => { const c = [...document.querySelectorAll('.objkpi-row .kpipill:not(:disabled)')].find(b => b.textContent.trim() === 'Registrations'); c?.click(); });
      await p.locator('#f-budget').fill('60000');
      await p.evaluate(() => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; for (const [el, val] of [...document.querySelectorAll('input[type=date]')].map((e, i) => [e, i ? '2027-03-31' : '2027-01-01'])) { set.call(el, val); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } });
      await p.locator('button.gen').click(); await p.waitForSelector('.sp-option'); await wait(1200);
      // the dropdown open with the chosen card scrolled just out of view above it,
      // like Nick clicking through the alternatives on desktop
      await p.evaluate(() => { document.querySelector('.sp-market:not([hidden]) .sp-alts').open = true; });
      await wait(300);
      await p.evaluate(() => { const h5 = document.querySelector('.sp-market:not([hidden]) .sp-selected h5'); window.scrollTo(0, h5.getBoundingClientRect().bottom + window.scrollY + 20); });
      await wait(300);
      assert.ok(await p.evaluate(() => document.querySelector('.sp-market:not([hidden]) .sp-selected h5').getBoundingClientRect().bottom < 0), `${width}: setup - the chosen card is above the viewport`);
      const top0 = await p.evaluate(() => document.querySelector('.sp-market:not([hidden]) .sp-alts>summary').getBoundingClientRect().top);
      await p.evaluate(() => { [...document.querySelectorAll('.sp-market:not([hidden]) .sp-alts .sp-select')].find(x => /^\s*Select\s*$/.test(x.textContent)).click(); });
      await wait(700);
      const top1 = await p.evaluate(() => document.querySelector('.sp-market:not([hidden]) .sp-alts>summary').getBoundingClientRect().top);
      assert.ok(Math.abs(top1 - top0) <= 2, `${width}: what is on screen does not jump when an alternative is selected (moved ${Math.round(top1 - top0)}px)`);
      assert.ok(await p.evaluate(() => document.querySelector('.sp-market:not([hidden]) .sp-alts').open), `${width}: the alternatives stay open after a pick, so the page cannot collapse under the scroll position`);
      await p.waitForFunction(() => document.activeElement && document.activeElement.closest('.sp-selected'), { timeout: 3000 });
      await p.close();
    }
  } finally { await browser?.close(); s.kill(); }
});
