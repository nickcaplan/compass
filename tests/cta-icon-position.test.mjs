// Nick 27 Dec 2026: "Generate my plan ->" centred the label and arrow as one
// group, so the label sat well right of the space between the button's left
// edge and the arrow. The arrow now pins to the right edge and the label
// centres in the space left of it. This test measures that geometry on the
// primary button and on the saved-plan "Open plan" action, at phone, tablet
// and desktop widths, in both themes and at enlarged text.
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
    if (node.parentElement?.classList.contains('gen-arrow')) continue;
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    label = label
      ? { left: Math.min(label.left, r.left), right: Math.max(label.right, r.right) }
      : { left: r.left, right: r.right };
  }
  const icon = el.querySelector(iconSelector).getBoundingClientRect();
  return {
    width: button.width,
    labelLeft: label.left - button.left,
    labelRight: label.right - button.left,
    iconLeft: icon.left - button.left,
    iconRight: icon.right - button.left,
    iconToRightEdge: button.right - icon.right,
    labelCentre: (label.left + label.right) / 2 - button.left,
    spaceCentre: (icon.left - button.left) / 2,
    overflow: el.scrollWidth - el.clientWidth,
  };
}

test('trailing CTA arrows sit at the right edge with the label centred in the space left of them', { timeout: 180000 }, async () => {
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
      assert.match(await page.$eval('.gen', e => e.textContent), /Generate my plan/, `${width}: the primary button offers to generate`);
      const gen = await page.evaluate(fn => eval('(' + fn + ')')(document.querySelector('.gen'), '.gen-arrow'), measure.toString());
      assert.ok(Math.abs(gen.labelCentre - gen.spaceCentre) <= 1, `${width} ${theme}: the label centres between the button edge and the arrow (label ${gen.labelCentre.toFixed(1)}, space ${gen.spaceCentre.toFixed(1)})`);
      assert.ok(gen.iconToRightEdge >= 16 && gen.iconToRightEdge <= 20, `${width} ${theme}: the arrow keeps 18px of edge spacing (${gen.iconToRightEdge.toFixed(1)}px)`);
      assert.ok(gen.labelRight < gen.iconLeft, `${width} ${theme}: the label never runs into the arrow`);
      assert.equal(gen.overflow, 0, `${width} ${theme}: the button does not overflow`);

      // Enlarged text must not push the label into the arrow or off the button.
      await page.addStyleTag({ content: '.gen{font-size:31px}' });
      await page.evaluate(() => document.fonts.ready);
      const big = await page.evaluate(fn => eval('(' + fn + ')')(document.querySelector('.gen'), '.gen-arrow'), measure.toString());
      assert.ok(big.labelRight < big.iconLeft, `${width} ${theme}: enlarged text keeps the label clear of the arrow`);
      assert.ok(Math.abs(big.labelCentre - big.spaceCentre) <= 1, `${width} ${theme}: enlarged text keeps the label centred in the space left of the arrow`);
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
      assert.ok(Math.abs(open.labelCentre - open.spaceCentre) <= 1.5, `${width} ${theme}: Open plan centres its label left of the arrow (label ${open.labelCentre.toFixed(1)}, space ${open.spaceCentre.toFixed(1)})`);
      assert.ok(open.iconToRightEdge >= 10 && open.iconToRightEdge <= 14, `${width} ${theme}: Open plan keeps its icon inside the right edge (${open.iconToRightEdge.toFixed(1)}px)`);
      assert.ok(open.labelRight < open.iconLeft, `${width} ${theme}: Open plan never runs its label into the icon`);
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
