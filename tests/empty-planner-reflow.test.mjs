import assert from 'node:assert/strict';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

test('empty Planner text fits narrow screens without splitting words at 200%', { timeout: 60000 }, async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  let browser;
  try {
    const origin = server.resolvedUrls.local[0];
    browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    for (const width of [320, 390]) {
      const page = await browser.newPage();
      try {
        await page.setViewport({ width, height: 850, isMobile: true, hasTouch: true });
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await page.setRequestInterception(true);
        page.on('request', request => request.url().startsWith(origin) ? request.continue() : request.abort());
        await page.goto(`${origin}#/planner`);
        await page.waitForSelector('.plan > .empty h3');
        const { scroll, viewport, state, title, word, recommendation, strap, titleFont, normalFont } = await page.evaluate(async () => {
          await document.fonts.ready;
          const h1 = document.querySelector('.hero h1');
          const normalFont = parseFloat(getComputedStyle(h1).fontSize);
          const state = getComputedStyle(document.querySelector('.industry-reel')).display;
          const nodes = [...document.querySelectorAll('body, body *')].filter(node => node instanceof HTMLElement);
          const sizes = nodes.map(node => parseFloat(getComputedStyle(node).fontSize));
          nodes.forEach((node, i) => { node.style.fontSize = `${sizes[i] * 2}px`; });
          const partsOf = (node, value) => {
            const range = document.createRange();
            const offset = node.textContent.indexOf(value);
            range.setStart(node, offset);
            range.setEnd(node, offset + value.length);
            return [...range.getClientRects()].map(({left, right}) => [left, right]);
          };
          const strap = document.querySelector('.industry-accessible');
          return { scroll: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth,
            state, title: h1.textContent.trim(), word: partsOf(h1.querySelector('em').firstChild, 'minutes.'),
            recommendation: partsOf(document.querySelector('.plan > .empty h3').firstChild, 'recommended'),
            strap: { position: getComputedStyle(strap).position, text: strap.textContent,
              decorative: [...strap.parentElement.querySelectorAll(':scope > [aria-hidden="true"]')].map(node => getComputedStyle(node).display),
              width: strap.getBoundingClientRect().width },
            titleFont: parseFloat(getComputedStyle(h1).fontSize), normalFont };
        });
        const desc = `${width}px`;
        assert.notEqual(state, 'none', `${desc}: the reel remains at normal text`);
        assert.equal(title, 'Your media plan, in minutes.');
        assert.equal(titleFont, normalFont * 2, `${desc}: headline is still twice its normal text size`);
        assert.deepEqual([scroll, viewport], [width, width], `${desc}: no horizontal scrolling`);
        for (const [label, rects] of [['minutes.', word], ['recommended', recommendation]]) {
          assert.equal(rects.length, 1, `${desc}: ${label} does not split across lines`);
          assert.ok(rects[0][0] >= 0 && rects[0][1] <= width, `${desc}: ${label} stays in the viewport`);
        }
        assert.equal(strap.position, 'static', `${desc}: headline strap becomes ordinary visible text`);
        assert.deepEqual(strap.decorative, ['none', 'none'], `${desc}: no duplicate decorative label`);
        assert.equal(strap.text, 'Life Sciences Media Planning');
        assert.ok(strap.width > 100 && strap.width <= width);
      } finally { await page.close(); }
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
});
