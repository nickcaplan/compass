import assert from 'node:assert/strict';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

// Every control a visitor can tap on the review page is at least 44px, and
// choosing an objective does not move the page under the pointer: the slice
// dropdowns keep one height whatever they are showing.
test('review page targets are 44px and choosing a slice value holds the page still', { timeout: 90000 }, async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  let browser;
  try {
    const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
    browser = await puppeteer.launch({
      executablePath: process.env.CHROME_PATH ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome'),
      args: ['--no-sandbox'],
    });
    for (const width of [320, 390]) {
      const context = await browser.createBrowserContext();
      try {
        const page = await context.newPage();
        await page.setViewport({ width, height: 900, hasTouch: true });
        await page.setRequestInterception(true);
        page.on('request', (request) => (request.url().startsWith(origin) ? request.continue() : request.abort()));
        await page.goto(`${origin}/data-review`);
        await page.waitForSelector('.ir-dd-btn');

        const targets = await page.evaluate(async () => {
          await document.fonts.ready;
          const selector = '.ir-nav button, .ir-nav a, .prodhome, .ir-prodhome, .ir-dd-btn, input[type="date"], .pill, .ir-checkbox';
          return [...document.querySelectorAll(selector)]
            .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
            .map((el) => {
              const r = el.getBoundingClientRect();
              return {
                name: (el.getAttribute('aria-label') || el.textContent || el.id || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40),
                width: r.width,
                height: r.height,
                shown: `${Math.round(r.width)}×${Math.round(r.height)}`,
              };
            });
        });
        assert.ok(targets.length >= 5, `${width}px: expected the page's controls, measured ${targets.length}`);
        for (const target of targets) {
          assert.ok(target.width >= 44 && target.height >= 44, `${width}px: ${target.name} is ${target.shown}`);
        }

        // What sits below the two slice dropdowns must not move when a value is
        // chosen in either of them.
        for (const [slice, label] of [['#market', 'a market'], ['#objective', 'an objective']]) {
          const before = await page.evaluate(() => document.querySelector('.ir-missing').getBoundingClientRect().top);
          await page.click(slice);
          await page.waitForSelector('.ir-dd-list li');
          await page.click('.ir-dd-list li:nth-child(3)');
          const after = await page.evaluate(() => document.querySelector('.ir-missing').getBoundingClientRect().top);
          assert.equal(after, before, `${width}px: selecting ${label} moved the content below it by ${after - before}px`);
        }
      } finally {
        await context.close();
      }
    }
    // The Planner carries the three controls the review page does not: the brand
    // button, the market/objective/audience pills, and the two calendar buttons
    // inside the campaign dates.
    for (const width of [320, 390]) {
      const context = await browser.createBrowserContext();
      try {
        const page = await context.newPage();
        await page.setViewport({ width, height: 900, hasTouch: true });
        await page.setRequestInterception(true);
        page.on('request', (request) => (request.url().startsWith(origin) ? request.continue() : request.abort()));
        await page.goto(`${origin}/#/planner`);
        await page.waitForSelector('.pill');
        const measured = await page.evaluate(async () => {
          await document.fonts.ready;
          const read = (el) => {
            const r = el.getBoundingClientRect();
            return { name: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40), width: r.width, height: r.height, shown: `${Math.round(r.width)}×${Math.round(r.height)}` };
          };
          const shown = (selector) => [...document.querySelectorAll(selector)].filter((el) => el.getBoundingClientRect().width > 0).map(read);
          return { brand: shown('.prodhome'), pills: shown('.pill'), calendar: shown('.calbtn') };
        });
        assert.ok(measured.brand.length >= 1, `${width}px: the Planner brand button is missing`);
        assert.ok(measured.pills.length >= 5, `${width}px: expected the Planner pills, measured ${measured.pills.length}`);
        assert.equal(measured.calendar.length, 2, `${width}px: expected two calendar buttons, measured ${measured.calendar.length}`);
        for (const target of [...measured.brand, ...measured.pills, ...measured.calendar]) {
          assert.ok(target.width >= 44 && target.height >= 44, `${width}px: Planner ${target.name} is ${target.shown}`);
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.httpServer.close(resolve));
  }
});
