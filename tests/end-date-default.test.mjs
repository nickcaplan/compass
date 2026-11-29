import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {stripVTControlCharacters} from 'node:util';
import puppeteer from 'puppeteer-core';
import {seedPlannerFixture} from './planner-auth-fixture.mjs';
// Nick, 29 Nov: setting the campaign start date should default the end date to two months later (a fresh brief starts prefilled).
test('end date defaults to two months after the start date until the user sets their own', {timeout: 120000}, async () => {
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
      await p.waitForSelector('[aria-label="Start date"]');
      const set = (label, value) => p.evaluate((l, v) => {
        const el = document.querySelector(`[aria-label="${l}"]`);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
        el.dispatchEvent(new Event('input', {bubbles: true}));
        el.dispatchEvent(new Event('change', {bubbles: true}));
      }, label, value);
      const end = () => p.$eval('[aria-label="End date"]', e => e.value);
      assert.notEqual(await end(), '', `${width}: a fresh brief starts with an end date`);
      await set('Start date', '');
      assert.equal(await end(), '', `${width}: clearing the default start clears the default end`);
      await set('Start date', '2027-03-15');
      assert.equal(await end(), '2027-05-15', `${width}: two months after 15 Mar`);
      await set('Start date', '2026-12-31');
      assert.equal(await end(), '2027-02-28', `${width}: month end is clamped (31 Dec)`);
      await set('Start date', '2027-12-20');
      assert.equal(await end(), '2028-02-20', `${width}: crosses the year`);
      await set('Start date', '');
      assert.equal(await end(), '', `${width}: clearing the start clears the default end`);
      await set('Start date', '2027-05-10');
      assert.equal(await end(), '2027-07-10', `${width}: a re-picked start gets the default end again`);
      await set('End date', '2028-03-01');
      await set('Start date', '2027-12-22');
      assert.equal(await end(), '2028-03-01', `${width}: a typed end date is never overwritten`);
      await set('Start date', '');
      assert.equal(await end(), '2028-03-01', `${width}: clearing the start keeps a typed end date`);
      await c.close();
    }
  } finally {await browser?.close(); server.kill();}
});
