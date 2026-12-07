import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { seedPlannerFixture } from './planner-auth-fixture.mjs';

// ?demo=1&autofill=1 runs the example fill on load. Without both flags nothing is filled.
test('?demo=1&autofill=1 fills the planner on load and builds results; other URLs do not', { timeout: 120000 }, async () => {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {
      let out = ''; const t = setTimeout(() => reject(Error('Preview not ready')), 10000);
      server.stdout.on('data', c => { out += c.toString(); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) { clearTimeout(t); resolve(m[0]); } });
    });
    browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    const open = async (query) => {
      const p = await (await browser.createBrowserContext()).newPage();
      await seedPlannerFixture(p);
      await p.setViewport({ width: 390, height: 900 });
      await p.goto(url + query + '#/planner');
      await p.waitForSelector('#f-name');
      return p;
    };
    const on = await open('?demo=1&autofill=1');
    await on.waitForSelector('.sp-option', { timeout: 60000 });
    assert.ok(await on.$eval('#f-name', e => e.value), 'name is filled');
    assert.ok(await on.$('.secondary .pdf-report button'), 'results footer has Download PDF');
    for (const q of ['?demo=1', '?autofill=1', '']) {
      const p = await open(q);
      await new Promise(r => setTimeout(r, 2500));
      assert.equal(await p.$eval('#f-name', e => e.value), '', `${q || 'bare'}: not filled`);
      assert.equal(await p.$('.sp-option'), null, `${q || 'bare'}: no results`);
    }
  } finally { await browser?.close(); server.kill(); }
});
