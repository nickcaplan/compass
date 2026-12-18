import assert from 'node:assert/strict';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

async function checkHeader(page, label) {
  const measured = await page.evaluate(async () => {
    await document.fonts.ready;
    const brand = document.querySelector('.brand.lockup').getBoundingClientRect();
    const buttons = [...document.querySelectorAll('.navlinks > button')];
    const targets = buttons.map(button => {
      const r = button.getBoundingClientRect();
      return { name: button.getAttribute('aria-label') ?? button.textContent.trim(),
        left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height, width: r.width };
    });
    const intersects = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
    return { viewport: innerWidth, scroll: document.documentElement.scrollWidth, targets,
      overlap: targets.some((a, i) => intersects(a, brand) || targets.slice(i + 1).some(b => intersects(a, b))) };
  });
  assert.ok(measured.targets.length >= 3);
  for (const target of measured.targets) {
    assert.ok(target.width >= 44 && target.height >= 44, `${label}: ${target.name} is ${target.width}×${target.height}`);
    assert.ok(target.left >= 0 && target.right <= measured.viewport, `${label}: ${target.name} fits viewport`);
  }
  assert.equal(measured.overlap, false, `${label}: header targets do not overlap each other or brand`);
  assert.equal(measured.scroll, measured.viewport, `${label}: no horizontal overflow`);
}

test('visible Planner header controls stay at least 44px at normal and doubled text', { timeout: 90000 }, async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  let browser;
  try {
    const origin = server.resolvedUrls.local[0];
    browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome'), args: ['--no-sandbox'] });
    for (const width of [320, 390, 768, 1440]) for (const theme of ['light', 'dark']) {
      const context = await browser.createBrowserContext();
      try {
        const page = await context.newPage();
        await page.setViewport({ width, height: 900, hasTouch: width <= 768 });
        await page.evaluateOnNewDocument(value => localStorage.setItem('compass-theme', value), theme);
        await page.setRequestInterception(true);
        page.on('request', request => request.url().startsWith(origin) ? request.continue() : request.abort());
        await page.goto(`${origin}#/planner`);
        await page.waitForSelector('.navlinks > button');
        const label = `${width}px ${theme}`;
        await checkHeader(page, `${label} 100%`);
        const sizes = await page.evaluate(() => {
          const button = document.querySelector('.navlinks > button');
          const font = node => parseFloat(getComputedStyle(node).fontSize);
          const before = font(button);
          [...document.querySelectorAll('body *')].filter(node => node instanceof HTMLElement)
            .map(node => [node, font(node)]).forEach(([node, size]) => { node.style.fontSize = `${size * 2}px`; });
          return [before, font(button)];
        });
        assert.equal(sizes[1], sizes[0] * 2, `${label}: computed font size doubled`);
        await checkHeader(page, `${label} 200%`);
        if (width === 320) {
          await page.tap('.themebtn');
          await page.waitForFunction(original => document.documentElement.dataset.theme !== original, {}, theme);
          await page.tap('.navlinks > button:nth-child(2)');
          await page.waitForFunction(() => location.hash === '#/my-plans');
          await page.tap('.navlinks > button:first-child');
          await page.waitForFunction(() => location.hash === '#/planner');
        }
      } finally { await context.close(); }
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
});
