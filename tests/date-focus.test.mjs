import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {stripVTControlCharacters} from 'node:util';
import puppeteer from 'puppeteer-core';
import {seedPlannerFixture} from './planner-auth-fixture.mjs';
// Nick, 29 Nov 16:00: a quieter keyboard focus marker on the start and end date inputs only (thin border colour, no thick outline).
const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const rgb = s => s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
test('date inputs show a thin visible border on focus instead of the thick outline; other inputs keep the outline', {timeout: 120000}, async () => {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], {stdio: ['ignore', 'pipe', 'pipe']});
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {let out = ''; const t = setTimeout(() => reject(Error('server timeout')), 10000); server.stdout.on('data', d => {out += stripVTControlCharacters(d.toString()); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) {clearTimeout(t); resolve(m[0]);}});});
    browser = await puppeteer.launch({executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox']});
    for (const width of [390, 1440]) for (const theme of ['dark', 'light']) {
      const c = await browser.createBrowserContext(), p = await c.newPage();
      p.setDefaultTimeout(15000);
      await seedPlannerFixture(p);
      await p.setViewport({width, height: 900});
      await p.goto(url + '#/planner');
      await p.waitForSelector('[aria-label="Start date"]');
      await p.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
      const style = sel => p.$eval(sel, e => { const s = getComputedStyle(e); return {outline: s.outlineStyle, ow: s.outlineWidth, border: s.borderTopColor, bw: s.borderTopWidth, bg: s.backgroundColor}; });
      for (const label of ['Start date', 'End date']) {
        const sel = `[aria-label="${label}"]`;
        const before = await style(sel);
        await p.evaluate(s => document.querySelector(s).focus(), sel);
        await p.keyboard.press('Shift'); // keyboard modality makes :focus-visible apply
        assert.equal(await p.$eval(sel, e => e.matches(':focus-visible')), true, `${width} ${theme} ${label}: focus-visible`);
        const after = await style(sel);
        assert.ok(after.outline === 'none' || parseFloat(after.ow) === 0, `${width} ${theme} ${label}: no thick outline (${after.outline} ${after.ow})`);
        assert.equal(after.bw, before.bw, `${width} ${theme} ${label}: border width unchanged (thin)`);
        assert.notEqual(after.border, before.border, `${width} ${theme} ${label}: border colour changes`);
        const r = ratio(rgb(after.border), rgb(after.bg));
        assert.ok(r >= 3, `${width} ${theme} ${label}: focus border contrast ${r.toFixed(2)} against the field is at least 3:1`);
      }
      await p.evaluate(() => document.querySelector('#f-budget').focus());
      await p.keyboard.press('Shift');
      const b = await style('#f-budget');
      assert.equal(b.outline, 'solid', `${width} ${theme}: budget input keeps the existing outline`);
      assert.equal(parseFloat(b.ow), 2);
      await c.close();
    }
  } finally {await browser?.close(); server.kill();}
});
