import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {stripVTControlCharacters} from 'node:util';
import puppeteer from 'puppeteer-core';
import {installAuthFixture, fixtureNavigation} from './helpers/auth-fixtures.mjs';
// Main CI run 46262692073 (commit 77104cf): 'signed-out visitor sees source options immediately' once timed out
// waiting for results after "Fill it in for me". Not reproduced, so this is hardening: the walkthrough must still
// generate on a slow page and when scrolling or focusing the Generate button does nothing.
test('Fill it in for me still generates on a throttled page with scroll and focus disabled', {timeout: 120000}, async () => {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], {stdio: ['ignore', 'pipe', 'pipe']});
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {let out = ''; const t = setTimeout(() => reject(Error('server timeout')), 10000); server.stdout.on('data', d => {out += stripVTControlCharacters(d.toString()); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) {clearTimeout(t); resolve(m[0]);}});});
    browser = await puppeteer.launch({executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox']});
    for (const rate of [1, 6]) {
      const page = await (await browser.createBrowserContext()).newPage();
      page.setDefaultTimeout(30000);
      await page.setViewport({width: 1440, height: 900});
      await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'reduce'}]);
      await (await page.createCDPSession()).send('Emulation.setCPUThrottlingRate', {rate});
      await page.evaluateOnNewDocument(() => {
        Element.prototype.scrollIntoView = () => {throw new Error('scroll unavailable');};
        HTMLElement.prototype.focus = () => {throw new Error('focus unavailable');};
      });
      await installAuthFixture(page);
      await fixtureNavigation(page, url + '?demo=1');
      const fill = () => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Fill it in for me');
      await page.waitForFunction(fill);
      await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Fill it in for me').click());
      await page.waitForSelector('.sp-results');
      assert.notEqual(await page.$eval('#f-name', e => e.value), '', `throttle ${rate}x: brief stays filled`);
      await page.close();
    }
  } finally {await browser?.close(); server.kill();}
});
