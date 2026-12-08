import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { seedPlannerFixture } from './planner-auth-fixture.mjs';

// The Building your plan screen lists plain steps, not the old review/currency wording.
test('Building your plan shows the new steps and not the removed ones', { timeout: 90000 }, async () => {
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
    for (const want of ['Reading exact market and objective source rows', 'Matching your audience and KPIs to each option', 'Comparing costs and expected results', 'Grouping source options by tactic']) assert.ok(text.includes(want), `shows: ${want}`);
    for (const gone of ['Excluding rows that require review', 'Keeping whole source packages and their currencies']) assert.ok(!text.includes(gone), `no longer shows: ${gone}`);
    assert.equal((text.match(/\n/g) ?? []).length + 1 >= 4, true);
  } finally { await browser?.close(); server.kill(); }
});
