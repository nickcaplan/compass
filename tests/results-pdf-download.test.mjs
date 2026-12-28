import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { seedPlannerFixture } from './planner-auth-fixture.mjs';

// The Download PDF button under fresh results must download a real PDF without saving the plan first.
test('the results footer Download PDF downloads a real PDF', { timeout: 180000 }, async () => {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  const dir = await mkdtemp(join(tmpdir(), 'compass-results-pdf-'));
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {
      let out = ''; const t = setTimeout(() => reject(Error('Preview not ready')), 10000);
      server.stdout.on('data', c => { out += c.toString(); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) { clearTimeout(t); resolve(m[0]); } });
    });
    browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    for (const width of [390, 1440]) {
      const p = await (await browser.createBrowserContext()).newPage();
      await seedPlannerFixture(p);
      await p.setViewport({ width, height: 900 });
      await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: width === 1440 ? 'reduce' : 'no-preference' }]);
      const cdp = await p.createCDPSession();
      await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
      await p.goto(url + '?demo=1');
      await p.waitForSelector('.demofill', { timeout: 60000 });
      await p.locator('.demofill').click();
      await p.waitForSelector('.sp-results', { timeout: 60000 });
      await p.waitForFunction(() => [...document.querySelector('.planin').getAnimations()].every(a => a.playState !== 'running'), { timeout: 5000 });
      await p.evaluate(() => document.fonts.ready);
      const before = await p.evaluate(() => ({ saved: localStorage.getItem('compass-saved-plans'), href: location.href }));
      const btn = await p.$('.secondary .pdf-report button');
      assert.ok(btn, `${width}: the footer has the real Download PDF button`);
      assert.equal(await btn.evaluate(e => e.textContent.trim()), 'Download PDF', `${width}: labelled`);
      await btn.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const geometry = e => {
        const rect = node => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
        return { button: rect(e), label: rect(e.querySelector('.cta-label')) };
      };
      const beforeGeometry = await btn.evaluate(geometry);
      await btn.click();
      await p.waitForSelector('.secondary .pdf-report .pdf-spinner', { timeout: 5000 });
      const loadingGeometry = await btn.evaluate(geometry);
      for (const target of ['button', 'label']) {
        for (const key of ['x', 'y', 'width', 'height']) {
          assert.ok(Math.abs(loadingGeometry[target][key] - beforeGeometry[target][key]) <= 0.5,
            `${width}: ${target} ${key} remains stable while the spinner is visible (${beforeGeometry[target][key]} → ${loadingGeometry[target][key]})`);
        }
      }
      const spinner = await p.$eval('.secondary .pdf-report .pdf-spinner', e => {
        const style = getComputedStyle(e);
        return { position: style.position, width: parseFloat(style.width), height: parseFloat(style.height), animation: style.animationName, visibility: style.visibility, opacity: style.opacity, border: style.borderColor, top: style.borderTopColor };
      });
      assert.equal(spinner.position, 'absolute', `${width}: spinner does not change the button layout`);
      assert.ok(spinner.width >= 12 && spinner.height >= 12, `${width}: spinner has visible dimensions (${spinner.width}x${spinner.height})`);
      assert.equal(spinner.visibility, 'visible', `${width}: spinner is not hidden`);
      assert.notEqual(Number(spinner.opacity), 0, `${width}: spinner is not transparent`);
      const reducedMotion = await p.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (reducedMotion) {
        assert.equal(spinner.animation, 'none', `${width}: reduced motion stops spinner animation`);
        assert.equal(spinner.top, spinner.border, `${width}: reduced motion removes the spinner's rotating edge`);
      } else {
        assert.equal(spinner.animation, 'spin', `${width}: spinner animates while the PDF is prepared`);
        assert.notEqual(spinner.top, spinner.border, `${width}: spinner has a contrasting leading edge`);
      }
      assert.equal(await btn.evaluate(e => e.getAttribute('aria-busy')), 'true', `${width}: spinner shows while preparing`);
      await p.waitForFunction(() => document.querySelector('.secondary .pdf-report [role=status]').textContent === 'PDF ready', { timeout: 20000 });
      await p.waitForSelector('.secondary .pdf-report .pdf-tick', { timeout: 5000 });
      assert.equal(await p.$('.secondary .pdf-report .pdf-icon-notice'), null, `${width}: no toast when the PDF is ready, the tick is enough`);
      assert.equal(await p.$eval('.secondary .pdf-report [role=status]', e => e.textContent), 'PDF ready', `${width}: screen readers still hear that it is ready`);
      assert.equal(await p.$('.secondary .pdf-report .pdf-spinner'), null, `${width}: spinner gone once ready`);
      assert.notEqual(await p.$eval('.secondary .pdf-report .pdf-tick', e => getComputedStyle(e).maskImage || getComputedStyle(e).webkitMaskImage), 'none', `${width}: tick is drawn`);
      assert.ok(await p.$eval('.secondary .pdf-report button', e => e.classList.contains('pdf-got')), `${width}: the button turns yellow once the PDF is ready`);
      assert.match(await p.$eval('.secondary .pdf-report button', e => getComputedStyle(e).backgroundImage), /linear-gradient/, `${width}: the yellow is the accent gradient`);
      await delay(250);
      assert.equal(await p.$eval('.secondary .pdf-report button', e => getComputedStyle(e).color), 'rgb(20, 20, 20)', `${width}: dark text on the yellow`);
      await delay(3300);
      assert.ok(await p.$eval('.secondary .pdf-report button', e => e.classList.contains('pdf-got')), `${width}: still yellow after the ready state clears`);
      assert.equal(await p.$eval('.secondary .pdf-report [role=status]', e => e.textContent), '', `${width}: the ready message itself still clears`);
      await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await p.evaluate(() => { const s = document.createElement('span'); s.className = 'pdf-spinner'; s.id = 'probe'; document.body.append(s); });
      assert.equal(await p.$eval('#probe', e => getComputedStyle(e).animationName), 'none', `${width}: reduced motion stops the spinner`);
      assert.equal(await p.evaluate(() => /Coming soon/.test(document.body.innerText)), false, `${width}: no Coming soon text`);
      const after = await p.evaluate(() => ({ saved: localStorage.getItem('compass-saved-plans'), href: location.href }));
      assert.deepEqual(after, before, `${width}: downloading does not save the plan or navigate`);
      const deadline = Date.now() + 10000; let ok = false;
      while (Date.now() < deadline && !ok) {
        for (const f of (await readdir(dir)).filter(f => f.startsWith('Compass-') && f.endsWith('.pdf'))) {
          const bytes = await readFile(join(dir, f));
          if (bytes.length > 10000 && bytes.subarray(0, 5).toString() === '%PDF-') ok = true;
        }
        if (!ok) await delay(200);
      }
      assert.ok(ok, `${width}: a real PDF was written`);
      for (const f of await readdir(dir)) await rm(join(dir, f), { force: true });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${width}: no overflow`);
      // an edit to the brief makes the downloaded copy stale, so the yellow clears
      await p.evaluate(() => [...document.querySelectorAll('.audience-pills .pill')].find(b => b.getAttribute('aria-pressed') === 'false').click());
      await p.waitForFunction(() => !document.querySelector('.secondary .pdf-report button').classList.contains('pdf-got'), { timeout: 5000 });
      await p.close();
    }
  } finally { await browser?.close(); server.kill(); await rm(dir, { recursive: true, force: true }); }
});
