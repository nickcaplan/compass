import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import puppeteer from 'puppeteer-core';

const chromePath = process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : '/usr/bin/google-chrome';

// Accounts switched off at build time (VITE_COMPASS_ACCOUNTS=off), used while
// the auth project is paused: the public planner keeps working, account entry
// points disappear, saved plans open without a log-in gate, and the browser
// makes no auth requests. Runs its own build so the default dist is untouched.
test('accounts-off build hides sign-in, opens saved plans without a gate and makes no auth requests', { timeout: 300000 }, async () => {
  const temp = await mkdtemp(join(tmpdir(), 'compass-accounts-off-'));
  const dist = join(temp, 'dist');
  const downloads = join(temp, 'downloads');
  let browser, server;
  try {
    await mkdir(downloads);
    const build = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', dist, '--emptyOutDir'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', VITE_COMPASS_ACCOUNTS: 'off' } });
    await new Promise((resolve, reject) => { build.once('error', reject); build.once('exit', code => code === 0 ? resolve() : reject(new Error(`accounts-off build exited ${code}`))); });
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', dist, '--host', '127.0.0.1', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
    const url = await new Promise((resolve, reject) => {
      let out = ''; const t = setTimeout(() => reject(Error('Preview not ready')), 10000);
      server.once('error', reject); server.once('exit', code => reject(Error(`Preview exited ${code}`)));
      server.stdout.on('data', c => { out += c.toString(); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) { clearTimeout(t); resolve(m[0]); } });
    });
    browser = await puppeteer.launch({ executablePath: chromePath, headless: true, args: ['--no-sandbox'] });
    const authRequests = [];
    const open = async (path) => {
      const p = await (await browser.createBrowserContext()).newPage();
      await p.setRequestInterception(true);
      p.on('request', req => {
        if (req.url().includes('supabase.co')) { authRequests.push(req.url()); void req.respond({ status: 503, contentType: 'application/json', body: '{"error":"paused"}' }); }
        else void req.continue();
      });
      await p.setViewport({ width: 1440, height: 900 });
      await p.goto(url + path);
      return p;
    };

    // Header loses only the Sign in button, at phone and laptop widths.
    for (const width of [390, 1440]) {
      const p = await open('#/planner');
      await p.setViewport({ width, height: 900 });
      await p.waitForSelector('.navlinks');
      assert.deepEqual(
        await p.$$eval('.navlinks > button', bs => bs.map(b => b.textContent.trim()).filter(t => t.length > 0)),
        ['Planner', 'My plans'],
      );
      assert.equal(await p.$('.navlinks .signin'), null, `no Sign in button at ${width}px`);
      await p.close();
    }

    // A bookmarked or emailed sign-in link lands on the planner instead.
    const signin = await open('#/sign-in');
    await signin.waitForSelector('#f-name');
    assert.equal(await signin.evaluate(() => window.location.hash), '#/planner');
    assert.equal(await signin.evaluate(() => document.body.innerText.includes('Log in to Compass')), false, 'no log-in page');
    await signin.close();

    // A saved plan opens straight away: no log-in gate, no profile gate.
    const plans = await open('#/my-plans');
    await plans.waitForSelector('.pc-open');
    await plans.locator('.pc-open').click();
    await plans.waitForSelector('.saved-page-head');
    assert.equal(await plans.evaluate(() => document.body.innerText.includes('Log in to see it')), false, 'no log-in gate on a saved plan');
    assert.equal(await plans.evaluate(() => document.body.innerText.includes('Add your details to see it')), false, 'no profile gate on a saved plan');
    await plans.close();

    // Saving keeps the same results-footer actions, in the same order, where the visitor clicked.
    for (const width of [390, 1440]) {
      const demo = await open('?demo=1&autofill=1#/planner');
      await demo.setViewport({ width, height: 900 });
      await demo.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await demo.waitForSelector('.sp-option', { timeout: 60000 });
      const cdp = await demo.createCDPSession();
      await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
      const actions = () => demo.$$eval('.secondary button', items => items.map(b => b.textContent.trim()));
      assert.deepEqual(await actions(), ['Save plan', 'Download PDF', 'Create another']);
      await demo.$eval('.secondary', row => row.scrollIntoView({ block: 'center' }));
      const top = await demo.$eval('.secondary', row => row.getBoundingClientRect().top);
      const targets = () => demo.$$eval('.secondary button', items => items.map(b => { const r = b.getBoundingClientRect(); return [r.width, r.height]; }));
      const sizes = await targets();
      await demo.$eval('.secondary .lead', button => button.focus({ preventScroll: true }));
      await demo.keyboard.press('Enter');
      await demo.waitForSelector('.secondary .saved:disabled', { visible: true });
      assert.deepEqual(await actions(), ['Saved', 'Download PDF', 'Create another']);
      assert.ok(Math.abs(await demo.$eval('.secondary', row => row.getBoundingClientRect().top) - top) <= 2, `${width}: the row stays pinned after Save`);
      assert.equal(await demo.evaluate(() => document.activeElement === document.querySelector('.secondary .pdf-report button')), true, 'keyboard focus moves to Download PDF without scrolling');
      assert.deepEqual(await targets(), sizes, `${width}: action sizing is unchanged after Save`);
      const savedUrl = demo.url();
      assert.match(new URL(savedUrl).hash, /^#\/planner\/\d+$/);
      await demo.locator('.secondary [aria-label="Download PDF"]').click();
      await demo.waitForFunction(() => document.querySelector('.secondary .pdf-report [role=status]')?.textContent === 'PDF ready', { timeout: 20000 });
      const deadline = Date.now() + 10000;
      let pdf;
      while (!pdf && Date.now() < deadline) {
        pdf = (await readdir(downloads)).find(name => name.startsWith('Compass-') && name.endsWith('.pdf'));
        if (!pdf) await delay(100);
      }
      assert.ok(pdf, `${width}: saved plan downloads a PDF`);
      assert.equal((await readFile(join(downloads, pdf))).subarray(0, 5).toString(), '%PDF-');
      await rm(join(downloads, pdf));
      assert.equal(demo.url(), savedUrl);
      await demo.reload();
      await demo.waitForSelector('.saved-brief-tools [aria-label="Download PDF"]');
      assert.deepEqual(await actions(), [], 'the results-footer confirmation is only shown immediately after Save');
      await demo.close();
    }

    // Some browsers activate a pointer-clicked button without focusing it.
    // In that case Save must not replace the focus already on Create another.
    const pointer = await open('?demo=1&autofill=1#/planner');
    await pointer.waitForSelector('.sp-option');
    await pointer.evaluate(() => {
      const buttons = document.querySelectorAll('.secondary button');
      const save = buttons[0];
      buttons[2].focus({ preventScroll: true });
      save.addEventListener('mousedown', event => event.preventDefault(), { once: true });
    });
    await pointer.locator('.secondary .lead').click();
    await pointer.waitForSelector('.secondary .saved:disabled');
    assert.equal(await pointer.evaluate(() => document.activeElement?.textContent.trim()), 'Create another');
    await pointer.close();

    assert.deepEqual(authRequests, [], 'no requests to the auth project while it is paused');
  } finally { await browser?.close(); server?.kill(); await rm(temp, { recursive: true, force: true }); }
});
