import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { seedPlannerFixture } from './planner-auth-fixture.mjs';

// The Building your plan screen shows one short loader, not a list of steps.
test('Building your plan shows a single loader and no step list', { timeout: 90000 }, async () => {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {
      let out = ''; const t = setTimeout(() => reject(Error('Preview not ready')), 10000);
      server.stdout.on('data', c => { out += c.toString(); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) { clearTimeout(t); resolve(m[0]); } });
    });
    browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    const p = await (await browser.createBrowserContext()).newPage();
    await seedPlannerFixture(p);
    await p.setViewport({ width: 390, height: 900 });
    await p.goto(url + '?demo=1&autofill=1#/planner');
    await p.waitForFunction(() => document.body.innerText.includes('Building your plan'), { timeout: 30000 });
    await p.waitForSelector('.check', { timeout: 30000 });
    const text = await p.$eval('.check', e => e.innerText);
    assert.match(text, /Building your plan\.\.\./);
    assert.ok(await p.$('.check .pdf-spinner'), 'with a spinner');
    assert.equal(await p.$$eval('.check .row', r => r.length), 1, 'one row, no bullets');
    for (const gone of ['Reading exact market', 'Matching your audience', 'Comparing costs', 'Grouping source options', 'Excluding rows that require review', 'Keeping whole source packages and their currencies']) assert.ok(!text.includes(gone), `no longer shows: ${gone}`);
    await p.waitForSelector('.sp-option', { timeout: 10000 });
  } finally { await browser?.close(); server.kill(); }
});
