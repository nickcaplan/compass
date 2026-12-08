import { handleFixtureAuthRequest } from './planner-auth-fixture.mjs';
import { installAuthFixture } from './helpers/auth-fixtures.mjs';
import {stripVTControlCharacters} from 'node:util';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

// Run npm run build first. Chrome is preinstalled on GitHub's ubuntu-latest
// runner; on macOS this uses the standard Google Chrome application path.
const chromePath = process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : '/usr/bin/google-chrome';

async function clickButton(page, label) {
  // The mobile toast temporarily overlays navigation; wait for it to clear.
  await page.waitForSelector('.toast', { hidden: true });
  // Wait for stable geometry before the physical click: web fonts can shift it.
  const findButton = new Function(
    `return [...document.querySelectorAll('button')].find(button => button.textContent.trim().replace(/\\s*→$/, '') === ${JSON.stringify(label)})`);
  await page.locator(findButton).click();
}

// The results fade in the first time they appear after Generate, never when the user comes back.
for (const reduced of [false, true]) test(`results fade once after generating (reduced motion: ${reduced})`, { timeout: 60000 }, async () => {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  let browser;
  try {
    const previewUrl = await new Promise((resolve, reject) => {
      let output = '';
      const timeout = setTimeout(() => reject(new Error('Preview server did not become ready')), 10000);
      server.stdout.on('data', chunk => { output += chunk.toString(); const m = stripVTControlCharacters(output).match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) { clearTimeout(timeout); resolve(m[0]); } });
    });
    browser = await puppeteer.launch({ executablePath: chromePath, headless: true, args: ['--no-sandbox'] });
    const page = await browser.newPage();
    await page.setRequestInterception(true); page.on('request', req => { if (!handleFixtureAuthRequest(req)) void req.continue(); });
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }]);
    await page.setViewport({ width: 1440, height: 900 });
    await installAuthFixture(page);
    await page.evaluateOnNewDocument(async () => (await window.fixtureAuth.setItem('sb-ctailpmcoyvaplwbwskf-auth-token', JSON.stringify({ access_token: 'test', refresh_token: 'test', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'planner-test-fixture', email: 'planner-fixture@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { full_name: 'Planner fixture', compass_profile_complete: true }, created_at: '2026-01-01T00:00:00Z' } }))));
    await page.goto(previewUrl + '?demo=1');
    await page.waitForSelector('.demofill');
    await page.waitForFunction(() => location.hash === '#/planner');
    await clickButton(page, 'Fill it in for me');
    await page.waitForSelector('.planin .sp-results');
    const fades = () => page.$eval('.planin', e => e.getAnimations().filter(a => a.animationName === 'planin').length);
    // Reduced motion is switched off by the stylesheet override, which is also checked here.
    const first = await fades();
    assert.equal(first, reduced ? 0 : 1, 'first appearance after generating');
    await page.waitForFunction(() => document.querySelector('.planin').classList.contains('planin-still'), { timeout: 5000 });
    // Coming back to the tab (hidden, then visible, plus focus) must not replay the fade.
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await delay(300);
    assert.equal(await fades(), 0, 'returning to the tab shows the results at once');
    assert.equal(await page.$eval('.planin', e => getComputedStyle(e).animationName), 'none');
    // Creating another plan is a fresh generate, so that one fades in again.
    await clickButton(page, 'Create another');
    await page.waitForSelector('[role=alertdialog]');
    await page.locator('.confirm .btn').click();
    await page.waitForSelector('[role=alertdialog]', { hidden: true });
    await clickButton(page, 'Fill it in for me');
    await page.waitForSelector('.planin .sp-results');
    assert.equal(await fades(), reduced ? 0 : 1, 'the next generate fades in again');
  } finally { await browser?.close(); server.kill(); }
});
