import assert from 'node:assert/strict';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';
import { seedPlannerFixture, handleFixtureAuthRequest } from './planner-auth-fixture.mjs';

test('specialist link contains its enlarged label on narrow screens', { timeout: 40000 }, async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  const url = server.resolvedUrls.local[0];
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 900 });
    await seedPlannerFixture(page, false);
    await page.setRequestInterception(true);
    page.on('request', request => {
      if (handleFixtureAuthRequest(request)) return;
      return request.url().startsWith(url) ? request.continue() : request.abort();
    });
    await page.goto(url + '?demo=1&autofill=1#/planner');
    await page.waitForSelector('.sp-option');
    await page.waitForSelector('.specialist-link');
    for (const width of [320, 390]) {
      await page.setViewport({ width, height: 900 });
      const fit = await page.$eval('.specialist-link', link => {
        // Model actual text enlargement as well as the root enlargement. A
        // fixed pixel size would otherwise appear to pass at 200%.
        const normal = parseFloat(getComputedStyle(link).fontSize);
        document.documentElement.style.fontSize = '200%';
        const automatic = parseFloat(getComputedStyle(link).fontSize);
        link.style.fontSize = `${normal * 2}px`;
        const range = new Range();
        range.selectNodeContents(link);
        const b = link.getBoundingClientRect();
        const c = link.closest('.cta').getBoundingClientRect();
        const lines = [...range.getClientRects()].filter(r => r.width > 0);
        const inside = lines.every(r => r.left >= b.left && r.right <= b.right && r.top >= b.top && r.bottom <= b.bottom);
        link.style.fontSize = '';
        document.documentElement.style.fontSize = '';
        return { normal, automatic, inside, count: lines.length, withinCallout: b.left >= c.left && b.right <= c.right };
      });
      assert.ok(fit.inside && fit.withinCallout && fit.count > 1, `${width}px: enlarged multi-line label fits the link and callout: ${JSON.stringify(fit)}`);
      assert.equal(fit.automatic, fit.normal * 2, `${width}px: normal CSS responds to root text enlargement`);
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
});
