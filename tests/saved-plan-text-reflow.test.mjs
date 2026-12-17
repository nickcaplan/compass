import assert from 'node:assert/strict';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';
import { seedPlannerFixture } from './planner-auth-fixture.mjs';

async function measure(page, selectors) {
  return page.evaluate(async selectors => {
    await document.fonts.ready;
    const before = parseFloat(getComputedStyle(document.querySelector('h2')).fontSize);
    const sizes = [...document.querySelectorAll('body *')]
      .filter(node => node instanceof HTMLElement)
      .map(node => [node, parseFloat(getComputedStyle(node).fontSize)]);
    sizes.forEach(([node, size]) => { node.style.fontSize = `${size * 2}px`; });
    const bad = [...document.querySelectorAll(selectors)].filter(node => {
      const bounds = node.getBoundingClientRect();
      return bounds.width && (bounds.right > innerWidth + 1 || bounds.left < -1 || node.scrollWidth > node.clientWidth + 1);
    });
    return { before, after: parseFloat(getComputedStyle(document.querySelector('h2')).fontSize),
      width: innerWidth, scroll: document.documentElement.scrollWidth, bad: bad.map(node => node.textContent.trim().slice(0, 80)) };
  }, selectors);
}

function assertFits(result, label) {
  assert.equal(result.after, result.before * 2, `${label}: computed text doubled`);
  assert.equal(result.scroll, result.width, `${label}: page must not scroll sideways`);
  assert.deepEqual(result.bad, [], `${label}: cards and actions must fit without clipping`);
}

test('My plans and saved details reflow at 200% text without losing actions', { timeout: 60000 }, async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome'), args: ['--no-sandbox'] });
    const url = `${server.resolvedUrls.local[0]}?demo=1#/my-plans`;
    for (const width of [320, 390]) for (const theme of ['light', 'dark']) {
      const context = await browser.createBrowserContext();
      try {
        const page = await context.newPage();
        await page.setViewport({ width, height: 900 });
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await seedPlannerFixture(page);
        await page.evaluateOnNewDocument(value => localStorage.setItem('compass-theme', value), theme);
        await page.goto(url);
        await page.waitForSelector('.plancard .pc-edit');
        await page.waitForSelector('.plancard.is-expired .pc-open');
        const list = await measure(page, '.plancard, .plancard .chip, .pc-actions button');
        await page.reload();
        await page.locator('.plancard:not(.is-expired) .pc-open').click();
        await page.waitForSelector('.saved-page-navigation');
        await page.waitForSelector('.sp-option');
        const detail = await measure(page, '.saved-page-navigation button, .saved-brief-tools button');
        assertFits(list, `${width}px ${theme} My plans`);
        assertFits(detail, `${width}px ${theme} saved detail`);
        await page.locator('.saved-back').click();
        await page.waitForSelector('.plancard .pc-open');
      } finally { await context.close(); }
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
});
