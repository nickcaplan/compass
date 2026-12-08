import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {stripVTControlCharacters} from 'node:util';
import puppeteer from 'puppeteer-core';
import {seedPlannerFixture} from './planner-auth-fixture.mjs';
// Nick, 29 Nov 22:06: the "Your brief" card after Generate shows Objective and KPI (paired), Market, Audience, Budget and Dates, like the saved-plan summary.
test('submitted brief card pairs each objective with its KPIs and shows market, audience, budget and dates', {timeout: 120000}, async () => {
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '0'], {stdio: ['ignore', 'pipe', 'pipe']});
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {let out = ''; const t = setTimeout(() => reject(Error('server timeout')), 10000); server.stdout.on('data', d => {out += stripVTControlCharacters(d.toString()); const m = out.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) {clearTimeout(t); resolve(m[0]);}});});
    browser = await puppeteer.launch({executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox']});
    const scenarios = [
      {objectives: ['Awareness', 'Performance'], kpis: ['Reach', 'Clicks', 'CPL'], lines: ['Awareness: Reach, Clicks', 'Performance: CPL']},
      {objectives: ['Awareness', 'Consideration'], kpis: ['Clicks'], lines: ['Awareness: Clicks', 'Consideration: Clicks']},
    ];
    for (const width of [390, 1440]) for (const sc of scenarios) {
      const c = await browser.createBrowserContext(), p = await c.newPage();
      p.setDefaultTimeout(15000);
      await seedPlannerFixture(p);
      await p.setViewport({width, height: 1000});
      await p.goto(url + '#/planner');
      await p.waitForSelector('#f-name');
      const pill = (group, text) => p.evaluate((g, t) => { const b = [...document.querySelectorAll(g === 'g-kpi' ? '.kpipill:not(:disabled)' : '.objpill')].find(x => x.textContent.trim() === t); if (!b) throw Error('no pill ' + t); b.click(); }, group, text);
      await p.type('#f-name', 'Test campaign');
      await p.locator('[aria-labelledby=g-market] button').click();
      for (const o of sc.objectives) await pill('g-objective', o);
      await p.waitForSelector('.kpipill:not(:disabled)');
      // Clear KPIs the form pre-selects, then choose exactly the scenario's.
      const selected = await p.$$eval('.kpipill', es => [...new Set(es.filter(e => e.getAttribute('aria-pressed') === 'true').map(e => e.textContent.trim()))]);
      for (const k of selected) if (!sc.kpis.includes(k)) await pill('g-kpi', k);
      for (const k of sc.kpis) if (!selected.includes(k)) await pill('g-kpi', k);
      await p.locator('[aria-labelledby=g-audience] button').click();
      await p.locator('#f-budget').fill('100000');
      await p.waitForFunction(() => !document.querySelector('.gen').disabled);
      await p.locator('.gen').click();
      await p.waitForSelector('.sp-context');
      const card = await p.$eval('.sp-context', e => ({
        label: [...e.querySelectorAll('dt')].map(x => x.textContent.trim()),
        pairs: [...e.querySelectorAll('.sp-ctx-pairs li')].map(x => x.textContent.trim()),
        market: [...e.querySelectorAll('dt')].find(x => x.textContent === 'Market').nextElementSibling.textContent.trim(),
        dates: [...e.querySelectorAll('dt')].find(x => x.textContent === 'Dates').nextElementSibling.textContent.trim(),
        overflow: e.scrollWidth > e.clientWidth || document.documentElement.scrollWidth > innerWidth,
      }));
      assert.deepEqual(card.label, ['Objective and KPI', 'Market', 'Audience', 'Budget', 'Dates'], `${width}: card fields in order`);
      assert.deepEqual(card.pairs, sc.lines, `${width}: objective and KPI pairs`);
      assert.ok(card.market.length > 0 && card.market !== 'Not specified', `${width}: market shown`);
      assert.match(card.dates, /\d{4} to .*\d{4}, \d+ weeks?$/, `${width}: dates with weeks`);
      assert.equal(card.overflow, false, `${width}: no horizontal overflow`);
      const lay = await p.$eval('.sp-context', e => { const r = x => x.getBoundingClientRect(); const f = n => [...e.querySelectorAll('dt')].find(x => x.textContent === n).parentElement; const rg = e.querySelector('.sp-range'); return { mTop: r(f('Market')).top, aTop: r(f('Audience')).top, bTop: r(f('Budget')).top, dTop: r(f('Dates')).top, mLeft: r(f('Market')).left, bLeft: r(f('Budget')).left, aLeft: r(f('Audience')).left, dLeft: r(f('Dates')).left, rangeLines: Math.round(r(rg).height / parseFloat(getComputedStyle(rg).lineHeight)) }; });
      assert.equal(lay.rangeLines, 1, `${width}: date range stays on one line`);
      if (width >= 700) {
        assert.ok(Math.abs(lay.mTop - lay.aTop) <= 1 && Math.abs(lay.bTop - lay.dTop) <= 1, `${width}: market and audience share a row, budget and dates share a row`);
        assert.ok(Math.abs(lay.mLeft - lay.bLeft) <= 1 && Math.abs(lay.aLeft - lay.dLeft) <= 1, `${width}: columns line up`);
      }
      // 200% text (every element's size doubled): nothing may leave the card, and no column may squeeze text into a letter stack.
      await p.evaluate(() => { const sizes = [...document.querySelectorAll('*')].map(e => [e, parseFloat(getComputedStyle(e).fontSize)]); for (const [e, s] of sizes) e.style.fontSize = s * 2 + 'px'; });
      await p.evaluate(() => new Promise(requestAnimationFrame));
      const big = await p.$eval('.sp-context', e => { const cr = e.getBoundingClientRect(); const kids = [...e.querySelectorAll('dt, dd, .sp-d, li')]; const lh = parseFloat(getComputedStyle(e.querySelector('dd')).lineHeight) || 40; return { out: kids.filter(k => k.getBoundingClientRect().right > cr.right + 1).map(k => k.textContent.trim()), scroll: e.scrollWidth - e.clientWidth, tallest: Math.max(...[...e.querySelectorAll('.sp-ctx-pairs li, dd')].map(k => k.getBoundingClientRect().height / lh)) }; });
      assert.deepEqual(big.out, [], `${width}: nothing leaves the card at 200% text`);
      assert.ok(big.scroll <= 1, `${width}: the card does not scroll sideways at 200% text`);
      assert.ok(big.tallest <= 4, `${width}: no field is squeezed into a tall letter stack at 200% text (${big.tallest} lines)`);
      await c.close();
    }
  } finally {await browser?.close(); server.kill();}
});
