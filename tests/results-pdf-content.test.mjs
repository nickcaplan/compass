import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { seedPlannerFixture } from './planner-auth-fixture.mjs';

// The PDF mirrors the results page: rationale per tactic, the recommended option, and any alternative the user picked.
test('the PDF carries the results page content and the picked alternative', { timeout: 90000 }, async t => {
  if (spawnSync('pdftotext', ['-v']).error) return t.skip('pdftotext is not installed');
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  const dir = await mkdtemp(join(tmpdir(), 'compass-pdf-content-'));
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {
      let out = ''; const timer = setTimeout(() => reject(Error('Preview not ready')), 10000);
      server.stdout.on('data', c => { out += c.toString(); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) { clearTimeout(timer); resolve(m[0]); } });
    });
    browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    const p = await (await browser.createBrowserContext()).newPage();
    await seedPlannerFixture(p);
    await p.setViewport({ width: 1440, height: 900 });
    await (await p.createCDPSession()).send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
    await p.goto(url + '?demo=1');
    await p.waitForSelector('.demofill');
    await p.locator('.demofill').click();
    await p.waitForSelector('.sp-results .sp-option');
    const download = async () => {
      for (const f of await readdir(dir)) await rm(join(dir, f), { force: true });
      await p.waitForSelector('.secondary .pdf-report button');
      await p.evaluate(() => document.querySelector('.secondary .pdf-report button').click());
      await p.waitForFunction(() => document.querySelector('.secondary .pdf-report [role=status]').textContent === 'PDF ready', { timeout: 20000 });
      for (let i = 0; i < 50; i++) { const f = (await readdir(dir)).find(f => f.endsWith('.pdf')); if (f) { await delay(300); return spawnSync('pdftotext', ['-layout', join(dir, f), '-'], { encoding: 'utf8' }).stdout.replace(/\s+/g, ' '); } await delay(200); }
      throw Error('no PDF written');
    };
    const page = await p.evaluate(() => ({
      rationale: [...document.querySelectorAll('.sp-market:not([hidden]) .sp-channels td')].map(e => e.textContent.trim()),
      tactics: [...document.querySelectorAll('.sp-market:not([hidden]) .sp-tactic > h4')].map(e => e.textContent.trim()),
      recommended: [...document.querySelectorAll('.sp-market:not([hidden]) .sp-selected h5')].map(e => e.textContent.trim()),
    }));
    assert.ok(page.tactics.length > 0 && page.rationale.length > 0);
    let text = await download();
    assert.match(text, /Your brief/);
    assert.match(text, /Recommended channels and rationale/);
    assert.match(text, /Recommended options total/);
    for (const tactic of page.tactics) assert.ok(text.includes(tactic), `tactic ${tactic}`);
    for (const r of page.rationale) assert.ok(text.includes(r.replace(/\s+/g, ' ')), `rationale ${r.slice(0, 40)}`);
    for (const r of page.recommended) assert.ok(text.includes(r), `recommended product ${r}`);
    assert.equal(text.includes('You picked this alternative'), false);
    // Pick an alternative on the page: the PDF follows it.
    const picked = await p.evaluate(() => { const d = document.querySelector('.sp-market:not([hidden]) .sp-alts'); d.open = true; const card = d.querySelector('.sp-option'); const name = card.querySelector('h5').textContent.trim(); d.querySelector('.sp-select').click(); return name; });
    await p.waitForFunction(() => document.querySelector('.sp-market:not([hidden]) .sp-badge')?.textContent === 'Selected option');
    text = await download();
    assert.match(text, /Selected options total/);
    assert.match(text, /You picked this alternative/);
    assert.ok(text.includes(picked), `picked product ${picked}`);
  } finally { await browser?.close(); server.kill(); await rm(dir, { recursive: true, force: true }); }
});
