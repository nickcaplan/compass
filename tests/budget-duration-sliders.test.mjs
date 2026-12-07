import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {stripVTControlCharacters} from 'node:util';
import puppeteer from 'puppeteer-core';
import {seedPlannerFixture} from './planner-auth-fixture.mjs';
// Nick, 29 Nov 15:28: budget and duration sliders (design C) with gold readouts and a weekly cost.
test('budget and duration sliders drive the typed budget and the end date, and keep the end-date rules', {timeout: 120000}, async () => {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], {stdio: ['ignore', 'pipe', 'pipe']});
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {let out = ''; const t = setTimeout(() => reject(Error('server timeout')), 10000); server.stdout.on('data', d => {out += stripVTControlCharacters(d.toString()); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) {clearTimeout(t); resolve(m[0]);}});});
    browser = await puppeteer.launch({executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox']});
    for (const width of [390, 1440]) {
      const c = await browser.createBrowserContext(), p = await c.newPage();
      p.setDefaultTimeout(15000);
      await seedPlannerFixture(p);
      await p.setViewport({width, height: 900});
      await p.goto(url + '#/planner');
      await p.waitForSelector('#s-budget');
      const setNative = (sel, v) => p.evaluate((s, val) => {
        const el = document.querySelector(s);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, val);
        el.dispatchEvent(new Event('input', {bubbles: true}));
        el.dispatchEvent(new Event('change', {bubbles: true}));
      }, sel, String(v));
      const val = sel => p.$eval(sel, e => e.value);
      const text = sel => p.$eval(sel, e => e.textContent.trim());
      const budgetReadout = () => p.$eval('#l-budget + .readout', e => e.textContent.trim());
      const durReadout = () => p.$eval('#l-duration + .readout', e => e.textContent.trim());
      // Touch target and labels.
      const box = await p.$eval('#s-budget', e => {const r = e.getBoundingClientRect(); return {h: r.height, w: r.width};});
      assert.ok(box.h >= 44, `${width}: budget slider is at least 44px tall (${box.h})`);
      assert.equal(await p.$eval('#s-budget', e => e.getAttribute('aria-labelledby')), 'l-budget');
      assert.equal(await budgetReadout(), 'Not set', `${width}: empty budget readout`);
      // Nick, 29 Nov 21:06: a fresh brief starts on tomorrow and ends two months later.
      const tom0 = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); });
      assert.equal(await val('[aria-label="Start date"]'), tom0, `${width}: fresh load starts on tomorrow`);
      const end0 = await val('[aria-label="End date"]');
      const e0 = new Date(tom0 + 'T00:00:00'); e0.setMonth(e0.getMonth() + 2);
      assert.ok(end0 > tom0 && Math.abs(new Date(end0 + 'T00:00:00') - e0) <= 3 * 86400000, `${width}: fresh load ends about two months later (${end0})`);
      assert.equal(await p.$eval('#s-duration', e => e.disabled), false, `${width}: duration slider is usable on load`);
      await setNative('[aria-label="Start date"]', '');
      assert.equal(await val('[aria-label="End date"]'), '', `${width}: clearing the start clears the default end`);
      assert.equal(await p.$eval('#s-duration', e => e.disabled), true, `${width}: duration slider waits for a start date`);
      assert.equal(await durReadout(), 'Not set');
      // Budget slider fills the typed field.
      await setNative('#s-budget', 100000);
      assert.equal(await val('#f-budget'), '$100,000', `${width}: slider sets the typed budget`);
      assert.equal(await budgetReadout(), '$100,000');
      // Typed budget moves the slider and keeps values outside the slider range.
      await p.type('#f-budget', '0');
      assert.equal(await val('#f-budget'), '$1,000,000', `${width}: typing still works`);
      assert.equal(await val('#s-budget'), '1000000', `${width}: slider follows a typed value inside its range`);
      await p.type('#f-budget', '00');
      assert.equal(await val('#f-budget'), '$100,000,000', `${width}: typing still works above the slider range`);
      assert.equal(await val('#s-budget'), '3000000', `${width}: slider pins at its max for a larger typed value`);
      assert.equal(await budgetReadout(), '$100,000,000', `${width}: readout shows the typed value`);
      await setNative('#s-budget', 100000);
      // Dates: start default end (#150, #152) and the duration slider.
      await setNative('[aria-label="Start date"]', '2027-03-15');
      assert.equal(await val('[aria-label="End date"]'), '2027-05-15', `${width}: default end is two months after the start`);
      await setNative('[aria-label="End date"]', '2027-04-15');
      assert.equal(await p.$eval('#s-duration', e => e.disabled), false);
      assert.equal(await durReadout(), '4 weeks', `${width}: 15 Mar to 15 Apr rounds to 4 weeks`);
      assert.equal(await text('.means-main'), 'About $25,000 a week', `${width}: weekly cost`);
      assert.equal(await text('.means .dur'), '$100,000 over 4 weeks, ending 15 Apr 2027.', `${width}: what this means line`);
      assert.deepEqual(await p.$$eval('.slider-ends', es => es.map(e => e.innerText.replace(/\s+/g, ' '))), ['$10k $3M', '1 week 52 weeks'], `${width}: end labels`);
      const geo = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); const b = r('#s-budget'), d = r('#s-duration'), st = r('[aria-label="Start date"]'); return { bt: b.top, dt: d.top, gap: st.top - d.bottom, sw: document.documentElement.scrollWidth, iw: innerWidth }; });
      if (width >= 1200) assert.ok(Math.abs(geo.bt - geo.dt) <= 1, `${width}: sliders level (${geo.bt} vs ${geo.dt})`);
      assert.ok(geo.gap >= 24, `${width}: duration slider clears the date inputs (${geo.gap}px)`);
      assert.ok(geo.sw <= geo.iw, `${width}: no horizontal overflow`);
      await setNative('#s-duration', 8);
      assert.equal(await val('[aria-label="End date"]'), '2027-05-10', `${width}: 8 weeks after 15 Mar`);
      assert.equal(await durReadout(), '8 weeks');
      assert.equal(await text('.means-main'), 'About $12,500 a week');
      await setNative('#s-duration', 1);
      assert.equal(await durReadout(), '1 week');
      assert.equal(await text('.means-main'), 'About $100,000 a week');
      // Typed end date moves the slider; a typed end is never overwritten by the start rules.
      await setNative('[aria-label="End date"]', '2027-06-14');
      assert.equal(await val('#s-duration'), '13');
      await setNative('[aria-label="Start date"]', '');
      assert.equal(await val('[aria-label="End date"]'), '2027-06-14', `${width}: clearing the start keeps a typed end`);
      assert.equal(await p.$eval('#s-duration', e => e.disabled), true);
      // Clearing a default end still clears it.
      await setNative('[aria-label="End date"]', '');
      await setNative('[aria-label="Start date"]', '2027-05-10');
      assert.equal(await val('[aria-label="End date"]'), '2027-07-10');
      await setNative('[aria-label="Start date"]', '');
      assert.equal(await val('[aria-label="End date"]'), '', `${width}: #152 still clears the default end`);
      // Nick, 29 Nov 15:59: opening an empty start picker fills tomorrow, and the end follows the two-month default.
      const tom = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); });
      await p.focus('[aria-label="End date"]');
      assert.equal(await val('[aria-label="Start date"]'), '', `${width}: keyboard focus elsewhere does not fill the start`);
      await p.click('[aria-label="Start date"]');
      assert.equal(await val('[aria-label="Start date"]'), tom, `${width}: clicking an empty start fills tomorrow`);
      assert.notEqual(await val('[aria-label="End date"]'), '', `${width}: end follows`);
      assert.equal(await p.$eval('#s-duration', e => e.disabled), false, `${width}: duration slider enabled`);
      await p.keyboard.press('Escape');
      assert.equal(await val('[aria-label="Start date"]'), tom, `${width}: closing the picker keeps the default`);
      await setNative('[aria-label="Start date"]', '2027-03-15');
      await p.click('[aria-label="Start date"]');
      assert.equal(await val('[aria-label="Start date"]'), '2027-03-15', `${width}: a set start is never replaced`);
      // Keyboard: arrow keys change the budget slider by one step.
      await setNative('#s-budget', 100000);
      await p.focus('#s-budget');
      await p.keyboard.press('ArrowRight');
      assert.equal(await val('#f-budget'), '$105,000', `${width}: arrow key moves one step`);
      await c.close();
    }
  } finally {await browser?.close(); server.kill();}
});
