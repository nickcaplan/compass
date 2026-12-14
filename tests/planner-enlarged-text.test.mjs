import assert from 'node:assert/strict';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

test('settled planner results fit narrow screens at doubled text size', { timeout: 60000 }, async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const url = server.resolvedUrls.local[0];
    for (const width of [320, 390]) {
      for (const example of [0.01, 0.22, 0.64]) {
        const context = await browser.createBrowserContext();
        try {
          const page = await context.newPage();
          await page.setViewport({ width, height: 900 });
          await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
          await page.evaluateOnNewDocument(value => { Math.random = () => value; }, example);
          await page.setRequestInterception(true);
          page.on('request', request => request.url().startsWith(url) ? request.continue() : request.abort());
          await page.goto(url + '?demo=1&autofill=1#/planner');
          await page.waitForSelector('.sp-channels tbody tr');
          await page.waitForSelector('.sp-option');
          const measured = await page.evaluate(async () => {
            await document.fonts.ready;
            const nodes = [...document.querySelectorAll('body *')].filter(node => node instanceof HTMLElement);
            const sizes = nodes.map(node => parseFloat(getComputedStyle(node).fontSize));
            const tableHeader = document.querySelector('.sp-channels th');
            const initial = parseFloat(getComputedStyle(tableHeader).fontSize);
            nodes.forEach((node, i) => { node.style.fontSize = `${sizes[i] * 2}px`; });
            const channel = document.querySelector('.sp-channels tbody th');
            const rationale = channel.nextElementSibling;
            const channelBounds = channel.getBoundingClientRect();
            const rationaleBounds = rationale.getBoundingClientRect();
            const stacked = rationaleBounds.left === channelBounds.left && rationaleBounds.top >= channelBounds.bottom;
            const table = tableHeader.closest('table').getBoundingClientRect();
            const callout = tableHeader.closest('.sp-channels').getBoundingClientRect();
            return { viewport: innerWidth, scroll: document.documentElement.scrollWidth, tableFits: table.left >= callout.left && table.right <= callout.right, stacked, initial, enlarged: parseFloat(getComputedStyle(tableHeader).fontSize) };
          });
          assert.equal(measured.enlarged, measured.initial * 2);
          assert.equal(measured.scroll, measured.viewport, `${width}px example ${example}: ${JSON.stringify(measured)}`);
          assert.ok(measured.stacked, `${width}px: channel and rationale reflow into one column`);
          assert.ok(measured.tableFits, `${width}px example ${example}: rationale table fits its callout`);
        } finally { await context.close(); }
      }
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
});
