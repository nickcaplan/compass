import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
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
  const build = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', 'dist-accounts-off', '--emptyOutDir'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', VITE_COMPASS_ACCOUNTS: 'off' } });
  await new Promise((resolve, reject) => { build.once('error', reject); build.once('exit', code => code === 0 ? resolve() : reject(new Error(`accounts-off build exited ${code}`))); });
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', 'dist-accounts-off', '--host', '127.0.0.1', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  let browser;
  try {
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

    // The public planner still fills and builds results with no account.
    const demo = await open('?demo=1&autofill=1#/planner');
    await demo.waitForSelector('.sp-option', { timeout: 60000 });
    assert.ok(await demo.$eval('#f-name', e => e.value), 'demo brief is filled');
    await demo.close();

    assert.deepEqual(authRequests, [], 'no requests to the auth project while it is paused');
  } finally { await browser?.close(); server.kill(); }
});
