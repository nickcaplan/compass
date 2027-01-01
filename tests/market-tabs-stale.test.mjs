import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import puppeteer from 'puppeteer-core';
import {handleFixtureAuthRequest, seedPlannerFixture} from './planner-auth-fixture.mjs';
async function open(browser,url,w,markets){
 const p=await browser.newPage();await p.setViewport({width:w,height:900});await p.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await seedPlannerFixture(p,false);await p.setRequestInterception(true);p.on('request',r=>{if(handleFixtureAuthRequest(r))return;if(r.url().includes('data-api.ecb.europa.eu'))return r.abort();r.continue()});
 await p.goto(url);await p.waitForSelector('#f-name');await p.locator('#f-name').fill('Laboratory manager campaign');
 for(const text of [...markets,'Consideration','Laboratory Manager']) await p.evaluate(text=>[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===text).click(),text);
 await p.locator('.objkpi-row .kpipill:not(:disabled)').click();await p.locator('#f-budget').fill('60000');
 await p.evaluate(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [el,val] of [...document.querySelectorAll('input[type=date]')].map((e,i)=>[e,i?((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(119):((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(30)])){set.call(el,val);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}});
 await p.locator('button.gen').click();await p.waitForSelector('.sp-option');return p;
}
const visible=p=>p.$$eval('.sp-market',els=>els.filter(e=>!e.hidden&&e.offsetParent!==null).map(e=>e.querySelector('h3').textContent));
test('market tabs switch one market at a time, and results follow the brief live',{timeout:150000},async()=>{
 const s=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','0'],{stdio:['ignore','pipe','pipe'],env:{...process.env,NO_COLOR:'1',FORCE_COLOR:'0'}});let browser;
 try{
 const url=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Server timeout')),10000);let out='';s.stdout.on('data',d=>{out+=d;const m=out.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(t);resolve(m[0])}})});
 browser=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 // five markets at desktop width: the strip wraps, so no tab is cut off
 {const p=await open(browser,url,1440,['UK','France','North America','Germany','Global']);assert.equal(await p.$$eval('[role=tab]',e=>e.length),5);assert.equal(await p.$eval('.sp-tabs',e=>e.scrollWidth<=e.clientWidth),true,'no tab is cut off at 1440');await p.close()}
 // one market: no tab strip
 {const p=await open(browser,url,1440,['UK']);assert.equal(await p.$('.sp-tabs'),null);assert.deepEqual(await visible(p),['UK']);await p.close()}
 for(const w of [1440,390]){
  const p=await open(browser,url,w,['UK','France','North America']);
  const tabs=await p.$$eval('[role=tab]',els=>els.map(e=>({t:e.textContent,sel:e.getAttribute('aria-selected'),ti:e.tabIndex})));
  assert.equal(tabs.length,3);assert.equal(tabs.filter(t=>t.sel==='true').length,1);assert.ok(tabs.every(t=>/\$[\d,]+$/.test(t.t)),'each tab shows its total');
  assert.equal((await visible(p)).length,1);
  const first=(await visible(p))[0];
  await p.evaluate(()=>document.querySelectorAll('[role=tab]')[1].click());
  const second=(await visible(p));assert.equal(second.length,1);assert.notEqual(second[0],first);
  assert.equal(await p.$eval('[role=tab][aria-selected=true]',e=>document.getElementById(e.getAttribute('aria-controls')).querySelector('h3').textContent),second[0]);
  await p.focus('[role=tab][aria-selected=true]');await p.keyboard.press('ArrowRight');
  assert.notEqual((await visible(p))[0],second[0]);assert.equal(await p.evaluate(()=>document.activeElement.getAttribute('role')),'tab');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${w}px: no sideways page scroll`);
  // live: a complete brief updates the results straight away, no Regenerate and no fade
  assert.equal(await p.$('.sp-stale'),null);assert.equal(await p.$('.regen-top'),null);
  await p.locator('#f-budget').fill('75000');await p.waitForFunction(()=>/75,000/.test(document.querySelector('.sp-context')?.textContent||''));
  assert.equal(await p.$('.sp-stale'),null,'no fade for a complete brief');assert.equal(await p.$('.stale-plan-note'),null);
  const before=await p.evaluate(()=>[...document.querySelectorAll('.sp-market:not([hidden]) .sp-total')].map(e=>e.textContent).join('|'));
  // adding an objective and its KPI changes the tactics and the total with no Regenerate
  await p.evaluate(()=>[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Awareness').click());
  await p.evaluate(()=>{const r=[...document.querySelectorAll('.objkpi-row')].find(x=>/Awareness/.test(x.innerText));[...r.querySelectorAll('.kpipill')].find(b=>b.textContent.trim()==='Reach').click()});
  await p.waitForFunction(b=>[...document.querySelectorAll('.sp-market:not([hidden]) .sp-total')].map(e=>e.textContent).join('|')!==b,{},before);
  assert.equal(await p.$('.sp-stale'),null);assert.match(await p.$eval('.sp-context',e=>e.textContent),/Awareness/);
  // a pick survives edits that keep its tactic, and is cleared when its market or tactic goes away
  await p.evaluate(()=>{const m=document.querySelector('.sp-market:not([hidden])');m.querySelector('.sp-alts').open=true;[...m.querySelectorAll('.sp-select')].find(b=>b.textContent.trim()==='Select').click()});
  assert.equal(await p.$$eval('.sp-market:not([hidden]) .sp-selected .sp-badge, .sp-market:not([hidden]) .sp-selected',els=>els.some(e=>/Selected option/.test(e.textContent))),true,'pick made');
  await p.locator('#f-budget').fill('80000');await p.waitForFunction(()=>/80,000/.test(document.querySelector('.sp-context')?.textContent||''));
  assert.equal(await p.$$eval('.sp-market:not([hidden]) .sp-selected',els=>els.some(e=>/Selected option/.test(e.textContent))),true,'pick survives a budget edit');
  const tabLabel=await p.$eval('.sp-market:not([hidden]) h3',e=>e.textContent);
  const toggleMarket=()=>p.evaluate(l=>[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===l&&!e.closest('.sp-results')).click(),tabLabel);
  await toggleMarket();await new Promise(r=>setTimeout(r,300));await toggleMarket();await new Promise(r=>setTimeout(r,300));
  assert.equal(await p.$$eval('.sp-market .sp-selected',els=>els.some(e=>/Selected option/.test(e.textContent))),false,'pick is cleared once its market was removed');
  await p.locator('#f-budget').fill('75000');await p.waitForFunction(()=>/75,000/.test(document.querySelector('.sp-context')?.textContent||''));
  // an incomplete brief keeps the last results, faded, with a note and no button
  await p.evaluate(()=>{const e=document.querySelectorAll('input[type=date]')[1];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))});await p.waitForSelector('.stale-plan-note');
  assert.equal(await p.$eval('.sp-stale',e=>e.hasAttribute('inert')),true,'stale plan is inert');
  assert.ok(Number(await p.$eval('.sp-stale',e=>getComputedStyle(e).opacity))<0.6,'stale plan is faded');
  assert.equal(await p.$eval('.stale-plan-note',e=>getComputedStyle(e).opacity),'1','note stays at full strength');
  assert.equal(await p.$('.regen-top'),null);
  await p.evaluate(()=>{const e=document.querySelectorAll('input[type=date]')[1];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(119));e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))});await p.waitForFunction(()=>!document.querySelector('.sp-stale')&&!document.querySelector('.stale-plan-note'));
  await p.close();
 }
 } finally { await browser?.close(); s.kill(); }
});
