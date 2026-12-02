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
 await p.evaluate(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [el,val] of [...document.querySelectorAll('input[type=date]')].map((e,i)=>[e,i?'2027-03-31':'2027-01-01'])){set.call(el,val);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}});
 await p.locator('button.gen').click();await p.waitForSelector('.sp-option');return p;
}
const visible=p=>p.$$eval('.sp-market',els=>els.filter(e=>!e.hidden&&e.offsetParent!==null).map(e=>e.querySelector('h3').textContent));
test('market tabs switch one market at a time, and the plan fades until it is regenerated',{timeout:150000},async()=>{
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
  // stale plan: edit the brief, plan fades and switches off, regenerate button appears
  assert.equal(await p.$('.sp-stale'),null);assert.equal(await p.$('.regen-top'),null);
  await p.locator('#f-budget').fill('75000');await p.waitForSelector('.stale-plan-note');
  assert.equal(await p.$eval('.sp-stale',e=>e.hasAttribute('inert')),true,'stale plan is inert');
  assert.ok(Number(await p.$eval('.sp-stale',e=>getComputedStyle(e).opacity))<0.6,'stale plan is faded');
  assert.equal(await p.$eval('.regen-top',e=>!e.disabled&&e.offsetParent!==null),true);
  assert.equal(await p.$eval('.stale-plan-note',e=>getComputedStyle(e).opacity),'1','note stays at full strength');
  await p.$eval('.regen-top',e=>e.click());await p.waitForFunction(()=>!document.querySelector('.sp-stale')&&!document.querySelector('.stale-plan-note')&&document.querySelector('.sp-option'));
  await new Promise(r=>setTimeout(r,500));
  assert.equal(await p.evaluate(()=>document.activeElement?.tagName+'|'+document.activeElement?.textContent),'H2|Your media options','focus moves to the results heading after Regenerate');
  assert.equal(await p.$('.regen-top'),null);assert.match(await p.$eval('.sp-context',e=>e.textContent),/75,000/);
  await p.close();
 }
 } finally { await browser?.close(); s.kill(); }
});
