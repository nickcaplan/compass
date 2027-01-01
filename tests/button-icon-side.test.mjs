// Nick 27 Dec 2026: icons are always on the right of a button label, on every
// site. This fails if any button that carries a label draws its icon to the
// left of the words, on the pages that have icon buttons.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { seedPlannerFixture } from './planner-auth-fixture.mjs';

const CHROME = process.env.CHROME_PATH ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome');

function audit() {
  const out = [];
  for (const button of document.querySelectorAll('button')) {
    if (button.closest('.prodhome, .calbtn, .themebtn, .password-reveal')) continue;
    const svg = button.querySelector(':scope > svg, :scope .cta-icon, :scope .gen-arrow');
    if (!svg) continue;
    const text = button.textContent.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const range = document.createRange();
    const walk = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    let label = null;
    while (walk.nextNode()) {
      const node = walk.currentNode;
      if (!node.textContent.trim()) continue;
      if (node.parentElement && node.parentElement.closest('svg')) continue;
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      label = label ? { left: Math.min(label.left, r.left), right: Math.max(label.right, r.right) } : { left: r.left, right: r.right };
    }
    if (!label) continue;
    const icon = svg.getBoundingClientRect();
    // Masked icons are empty inline boxes: the painted icon is the last 1em of the box.
    const masked = svg.classList.contains('cta-icon') || svg.classList.contains('gen-arrow');
    const iconLeft = masked ? icon.right - parseFloat(getComputedStyle(button).fontSize) : icon.left;
    out.push({ text, labelRight: label.right, iconLeft, gap: iconLeft - label.right, cls: button.className });
  }
  return out;
}

test('button icons sit to the right of the label', { timeout: 120000 }, async () => {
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

    for (const width of [320, 390, 1440]) {
      const page = await (await browser.createBrowserContext()).newPage();
      await page.setViewport({ width, height: 900 });
      await seedPlannerFixture(page);
      await page.goto(url + '?demo=1#/my-plans');
      await page.waitForSelector('.pc-open');
      await page.evaluate(() => document.fonts.ready);
      const plans = await page.evaluate(audit);
      assert.ok(plans.length >= 2, `${width}: the saved cards have labelled icon buttons to check`);
      for (const b of plans) assert.ok(b.gap >= -1, `${width}: "${b.text}" (${b.cls}) draws its icon ${b.gap.toFixed(1)}px left of the label`);

      await page.goto(url + '?demo=1#/planner');
      await page.waitForSelector('#f-name');
      await page.locator('#f-name').fill('Lab campaign');
      const click = l => page.evaluate(l => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === l)?.click(), l);
      for (const l of ['UK', 'Consideration', 'Laboratory Manager']) await click(l);
      await page.evaluate(() => document.querySelector('.objkpi-row .kpipill:not(:disabled)')?.click());
      await page.locator('#f-budget').fill('60000');
      await page.evaluate(() => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        for (const [el, v] of [...document.querySelectorAll('input[type=date]')].map((e, i) => [e, i ? ((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(119) : ((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(30)])) {
          set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      await page.waitForFunction(() => { const g = document.querySelector('.gen'); return g && !g.disabled; });
      const brief = await page.evaluate(audit);
      assert.ok(brief.some(b => /\bopill\b|\bmktpill\b/.test(b.cls)), `${width}: the objective, KPI and market pills are in the audit`);
      for (const b of brief) assert.ok(b.gap >= -1, `${width}: "${b.text}" (${b.cls}) draws its icon ${b.gap.toFixed(1)}px left of the label`);

      await page.evaluate(() => document.querySelector('.gen').click());
      await page.waitForSelector('.sp-option');
      const results = await page.evaluate(audit);
      assert.ok(results.length >= 3, `${width}: the results actions are labelled icon buttons`);
      for (const b of results) assert.ok(b.gap >= -1, `${width}: "${b.text}" (${b.cls}) draws its icon ${b.gap.toFixed(1)}px left of the label`);
      await page.close();
    }
  } finally {
    await browser?.close();
    server.kill();
  }
});
