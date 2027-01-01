import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import { seedPlannerFixture, handleFixtureAuthRequest } from './planner-auth-fixture.mjs';

// Nick 9 Dec: on desktop, selecting an alternative tactic option made the page
// jump (felt as layout shift on the left side). Two causes, both fixed. First,
// the pick collapsed the alternatives list out from under the scroll position,
// so the browser clamped the scroll instantly and the whole viewport
// teleported. Second, the instant collapse removed the list in one step, so
// everything below it (next tactics, the specialist strip, the footer) jumped
// up by the folded height in a single frame, and the sticky brief card on the
// left was yanked by its container shrinking. The list still collapses after a
// pick (Nick: the user moves on to the next one), but the fold and the glide
// are now one motion: the list folds over 380ms while the page glides to the
// picked tactic, scroll clamped to the shrinking page each frame, so content
// slides instead of teleporting. When the collapse cannot move the view,
// nothing scrolls at all. Reduced motion stays instant.
test('selecting an alternative collapses the list without the page jumping', { timeout: 120000 }, async () => {
  const s = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {
      let out = ''; const t = setTimeout(() => reject(Error('Preview not ready')), 10000);
      s.stdout.on('data', c => { out += c.toString(); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) { clearTimeout(t); resolve(m[0]); } });
    });
    browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
    const motion = (p, v) => p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: v }]);
    for (const width of [1440, 390]) {
      const p = await (await browser.createBrowserContext()).newPage();
      await p.setViewport({ width, height: 800 });
      await seedPlannerFixture(p, false);
      await p.setRequestInterception(true); p.on('request', r => { if (handleFixtureAuthRequest(r)) return; if (r.url().includes('data-api.ecb.europa.eu')) return void r.respond({ status: 200, contentType: 'application/json', body: '{}' }); r.continue(); });
      await p.goto(url + '#/planner'); await p.waitForSelector('#f-name'); await p.locator('#f-name').fill('Lab campaign');
      const click = t => p.evaluate(t => [...document.querySelectorAll('button')].find(e => e.textContent.trim() === t)?.click(), t);
      for (const t of ['UK', 'France']) { const on = await p.evaluate(t => [...document.querySelectorAll('[aria-labelledby=g-market] button')].find(b => b.textContent.trim() === t)?.getAttribute('aria-pressed'), t); if (on !== 'true') await click(t); }
      for (const t of ['Consideration', 'Laboratory Manager']) await click(t);
      await p.evaluate(() => { const c = [...document.querySelectorAll('.objkpi-row .kpipill:not(:disabled)')].find(b => b.textContent.trim() === 'Registrations'); c?.click(); });
      await p.locator('#f-budget').fill('60000');
      await p.evaluate(() => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; for (const [el, val] of [...document.querySelectorAll('input[type=date]')].map((e, i) => [e, i ? ((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(119) : ((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(30)])) { set.call(el, val); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } });
      await p.locator('button.gen').click(); await p.waitForSelector('.sp-option'); await wait(1200);
      const alts = i => `[...document.querySelectorAll('.sp-market:not([hidden]) .sp-alts')][${i}]`;
      const pickIn = i => p.evaluate(sel => { const d = eval(sel); [...d.querySelectorAll('.sp-select')].find(x => /^\s*Select\s*$/.test(x.textContent)).click(); }, alts(i));
      const isOpen = i => p.evaluate(sel => eval(sel).open, alts(i));
      const cardRect = i => p.evaluate(i => { const r = [...document.querySelectorAll('.sp-market:not([hidden]) .sp-tactic')][i].querySelector('.sp-selected').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; }, i);

      // case 1 (reduced motion): viewing the summary region, not scrolled into
      // the list and within the page length the collapse leaves behind. The
      // collapse must not move what is on screen at all.
      await motion(p, 'reduce');
      await p.evaluate(sel => { eval(sel).open = true; }, alts(0));
      await wait(300);
      await p.evaluate(sel => { const d = eval(sel); const sum = d.querySelector('summary'); const contentH = d.getBoundingClientRect().height - sum.getBoundingClientRect().height; const maxAfter = document.documentElement.scrollHeight - contentH - innerHeight; const sumDocTop = sum.getBoundingClientRect().top + window.scrollY; window.scrollTo(0, Math.min(sumDocTop - 300, maxAfter)); }, alts(0));
      await wait(300);
      assert.ok(await p.evaluate(sel => { const t = eval(sel).querySelector('summary').getBoundingClientRect().top; return t > 0 && t < innerHeight; }, alts(0)), `${width}: setup - the summary is in view`);
      const top0 = await p.evaluate(sel => eval(sel).querySelector('summary').getBoundingClientRect().top, alts(0));
      await pickIn(0);
      await wait(700);
      assert.equal(await isOpen(0), false, `${width}: the list collapses after a pick`);
      const top1 = await p.evaluate(sel => eval(sel).querySelector('summary').getBoundingClientRect().top, alts(0));
      assert.ok(Math.abs(top1 - top0) <= 2, `${width}: when the collapse cannot move the view, nothing scrolls (moved ${Math.round(top1 - top0)}px)`);
      await p.waitForFunction(() => document.activeElement && document.activeElement.closest('.sp-selected'), { timeout: 3000 }, );

      // case 2 (full motion): scrolled deep into the list, like Nick clicking
      // through the alternatives on desktop. The collapse must not teleport
      // the viewport; the page glides to the picked tactic and lands with its
      // card in view.
      await motion(p, 'no-preference');
      await p.evaluate(sel => { eval(sel).open = true; }, alts(0));
      await wait(300);
      await p.evaluate(sel => { const d = eval(sel); const sel2 = [...d.querySelectorAll('.sp-select')].filter(x => /^\s*Select\s*$/.test(x.textContent)); sel2[Math.floor(sel2.length / 2)].scrollIntoView({ block: 'center' }); }, alts(0));
      await wait(300);
      assert.ok(await p.evaluate(sel => { const sum = eval(sel).querySelector('summary'); return window.scrollY > sum.getBoundingClientRect().top + window.scrollY; }, alts(0)), `${width}: setup - the scroll position is inside the list`);
      const contentH = await p.evaluate(sel => { const d = eval(sel); return d.getBoundingClientRect().height - d.querySelector('summary').getBoundingClientRect().height; }, alts(0));
      const probe = await p.evaluate(sel => new Promise(resolve => {
        const foot = document.querySelector('footer');
        const ys = [Math.round(window.scrollY)];
        let prevDoc = foot.getBoundingClientRect().top + window.scrollY;
        let maxStep = 0;
        const t0 = performance.now();
        const loop = () => {
          const y = Math.round(window.scrollY); if (y !== ys[ys.length - 1]) ys.push(y);
          const doc = foot.getBoundingClientRect().top + window.scrollY;
          const step = Math.abs(doc - prevDoc); if (step > maxStep) maxStep = step; prevDoc = doc;
          if (performance.now() - t0 < 1500) requestAnimationFrame(loop); else resolve({ ys, maxStep: Math.round(maxStep) });
        };
        requestAnimationFrame(loop);
        const d = eval(sel); [...d.querySelectorAll('.sp-select')].find(x => /^\s*Select\s*$/.test(x.textContent)).click();
      }), alts(0));
      const samples = probe.ys;
      assert.ok(probe.maxStep <= contentH / 4, `${width}: nothing on screen teleports when the list folds (largest single-frame move ${probe.maxStep}px of a ${Math.round(contentH)}px fold)`);
      await wait(400);
      assert.equal(await isOpen(0), false, `${width}: the list collapses after a deep pick`);
      const card = await cardRect(0);
      assert.ok(card.top >= -1 && card.bottom <= 801, `${width}: a deep pick lands with the picked card in view (top ${card.top}, bottom ${card.bottom})`);
      const h4top = await p.evaluate(() => Math.round(document.querySelector('.sp-market:not([hidden]) .sp-tactic h4').getBoundingClientRect().top));
      assert.ok(h4top >= 0, `${width}: the tactic heading is not clipped at the top of the screen after the glide (top ${h4top}px)`);
      assert.ok(samples.length >= 4, `${width}: the page glides to the picked tactic instead of teleporting (${samples.length} scroll positions: ${samples.slice(0, 5).join(',')}${samples.length > 5 ? ',...' : ''})`);

      // case 3 (reduced motion): a deep pick still lands on the picked card,
      // instantly, with the list collapsed.
      await motion(p, 'reduce');
      await p.evaluate(sel => { eval(sel).open = true; }, alts(0));
      await wait(300);
      await p.evaluate(sel => { const d = eval(sel); const sel2 = [...d.querySelectorAll('.sp-select')].filter(x => /^\s*Select\s*$/.test(x.textContent)); sel2[Math.floor(sel2.length / 2)].scrollIntoView({ block: 'center' }); }, alts(0));
      await wait(300);
      await pickIn(0);
      await wait(700);
      assert.equal(await isOpen(0), false, `${width}: reduced motion - the list collapses after a deep pick`);
      const card3 = await cardRect(0);
      assert.ok(card3.top >= -1 && card3.bottom <= 801, `${width}: reduced motion - a deep pick lands with the picked card in view (top ${card3.top}, bottom ${card3.bottom})`);
      const h4top3 = await p.evaluate(() => Math.round(document.querySelector('.sp-market:not([hidden]) .sp-tactic h4').getBoundingClientRect().top));
      assert.ok(h4top3 >= 0, `${width}: reduced motion - the tactic heading is not clipped after the pick (top ${h4top3}px)`);
      await p.close();
    }
  } finally { await browser?.close(); s.kill(); }
});
