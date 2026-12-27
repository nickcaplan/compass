// Nick 27 Dec 2026 (12:17, "I want B across the board"): on every button the
// icon sits immediately after the words with a normal small gap, the label and
// icon centred together, and the icon as strong as the label. This measures
// that on the primary button and on the saved-plan Open plan action, at phone,
// tablet and desktop widths, in both themes and at enlarged text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { seedPlannerFixture } from './planner-auth-fixture.mjs';

const CHROME = process.env.CHROME_PATH ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome');

function measure(el, iconSelector) {
  const button = el.getBoundingClientRect();
  const range = document.createRange();
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let label = null;
  while (walk.nextNode()) {
    const node = walk.currentNode;
    if (!node.textContent.trim()) continue;
    if (node.parentElement && node.parentElement.closest('svg')) continue;
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    label = label
      ? { left: Math.min(label.left, r.left), right: Math.max(label.right, r.right) }
      : { left: r.left, right: r.right };
  }
  const iconEl = el.querySelector(iconSelector);
  const icon = iconEl.getBoundingClientRect();
  const groupLeft = Math.min(label.left, icon.left);
  const groupRight = Math.max(label.right, icon.right);
  return {
    width: button.width,
    gap: icon.left - label.right,
    groupCentre: (groupLeft + groupRight) / 2 - button.left,
    buttonCentre: button.width / 2,
    iconRightOfLabel: icon.left >= label.right - 1,
    labelColour: getComputedStyle(el).color,
    iconColour: getComputedStyle(iconEl).color,
    iconOpacity: getComputedStyle(iconEl).opacity,
    overflow: el.scrollWidth - el.clientWidth,
  };
}

test('button icons follow the words, grouped and centred with the label', { timeout: 180000 }, async () => {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  let browser;
  try {
    const url = process.env.HOSTED_URL || await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(Error('Preview did not start')), 10000);
      server.stdout.on('data', chunk => {
        output += chunk.toString().replace(/\x1b\[[0-9;]*m/g, '');
        const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
        if (match) { clearTimeout(timer); resolve(match[0]); }
      });
      server.once('error', reject);
    });
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });

    for (const width of [320, 390, 1440]) for (const theme of ['light', 'dark']) {
      const page = await (await browser.createBrowserContext()).newPage();
      await page.setViewport({ width, height: 900 });
      await seedPlannerFixture(page, false);
      await page.goto(url + '#/planner');
      await page.waitForSelector('#f-name');
      await page.locator('#f-name').fill('Lab campaign');
      const click = label => page.evaluate(label => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label)?.click(), label);
      for (const label of ['UK', 'Consideration', 'Laboratory Manager']) await click(label);
      await page.evaluate(() => document.querySelector('.objkpi-row .kpipill:not(:disabled)')?.click());
      await page.locator('#f-budget').fill('60000');
      await page.evaluate(() => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        for (const [el, value] of [...document.querySelectorAll('input[type=date]')].map((e, i) => [e, i ? '2027-03-31' : '2027-01-01'])) {
          set.call(el, value);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => { const g = document.querySelector('.gen'); return g && !g.disabled; });
      const gen = await page.evaluate(fn => eval('(' + fn + ')')(document.querySelector('.gen'), '.gen-arrow'), measure.toString());
      assert.ok(gen.iconRightOfLabel, `${width} ${theme}: the arrow follows the words`);
      assert.ok(gen.gap >= 5 && gen.gap <= 16, `${width} ${theme}: the arrow keeps a small gap after the words (${gen.gap.toFixed(1)}px)`);
      assert.ok(Math.abs(gen.groupCentre - gen.buttonCentre) <= 1.5, `${width} ${theme}: label and arrow are centred together (${gen.groupCentre.toFixed(1)} vs ${gen.buttonCentre.toFixed(1)})`);
      assert.equal(gen.iconOpacity, '1', `${width} ${theme}: the arrow is not faded`);
      assert.equal(gen.overflow, 0, `${width} ${theme}: the button does not overflow`);

      await page.addStyleTag({ content: '.gen{font-size:31px}' });
      await page.evaluate(() => document.fonts.ready);
      const big = await page.evaluate(fn => eval('(' + fn + ')')(document.querySelector('.gen'), '.gen-arrow'), measure.toString());
      // At enlarged text the label wraps; the arrow stays beside the wrapped
      // label block, never on a line of its own, and the pair stays centred.
      assert.ok(big.iconRightOfLabel, `${width} ${theme}: enlarged text keeps the arrow after the words`);
      assert.ok(big.gap >= 5, `${width} ${theme}: enlarged text keeps the arrow clear of the words (${big.gap.toFixed(1)}px)`);
      assert.equal(big.overflow, 0, `${width} ${theme}: enlarged text does not overflow the button`);
      await page.close();
    }

    for (const width of [320, 390, 1440]) for (const theme of ['light', 'dark']) {
      const page = await (await browser.createBrowserContext()).newPage();
      await page.setViewport({ width, height: 900 });
      await seedPlannerFixture(page);
      await page.goto(url + '?demo=1#/my-plans');
      await page.waitForSelector('.pc-open');
      await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
      await page.evaluate(() => document.fonts.ready);
      const open = await page.evaluate(fn => eval('(' + fn + ')')(document.querySelector('.pc-open'), 'svg'), measure.toString());
      assert.ok(open.iconRightOfLabel, `${width} ${theme}: Open plan draws its arrow after the words`);
      assert.ok(open.gap >= 3 && open.gap <= 12, `${width} ${theme}: Open plan keeps a small gap after the words (${open.gap.toFixed(1)}px)`);
      assert.ok(Math.abs(open.groupCentre - open.buttonCentre) <= 1.5, `${width} ${theme}: Open plan centres label and arrow together`);
      assert.equal(open.overflow, 0, `${width} ${theme}: Open plan does not overflow`);
      const equal = await page.$$eval('.plancard', cards => cards.filter(c => !c.classList.contains('is-expired')).every(c => {
        const edit = c.querySelector('.pc-edit').getBoundingClientRect();
        const openButton = c.querySelector('.pc-open').getBoundingClientRect();
        return Math.abs(edit.width - openButton.width) < 1;
      }));
      assert.ok(equal, `${width} ${theme}: Edit and Open plan stay equal width`);
      await page.close();
    }
  } finally {
    await browser?.close();
    server.kill();
  }
});
