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
const click=(p,t)=>p.evaluate(t=>[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===t&&!e.closest('.sp-results')).click(),t);
const pick=p=>p.evaluate(()=>{const m=document.querySelector('.sp-market:not([hidden])');m.querySelector('.sp-alts').open=true;[...m.querySelectorAll('.sp-select')].find(b=>b.textContent.trim()==='Select').click()});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
test('live results tell the user when totals change and when a pick is dropped',{timeout:150000},async()=>{
 const s=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','0'],{stdio:['ignore','pipe','pipe'],env:{...process.env,NO_COLOR:'1',FORCE_COLOR:'0'}});let browser;
 try{
 const url=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Server timeout')),10000);let out='';s.stdout.on('data',d=>{out+=d;const m=out.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(t);resolve(m[0])}})});
 browser=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 const notice=p=>p.$eval('.sp-live',e=>({role:e.getAttribute('role'),live:e.getAttribute('aria-live'),updated:document.querySelector('.sp-banner')?.textContent||null,removed:[...e.querySelectorAll('.sp-removed p')].map(x=>x.textContent)}));
 {
  const p=await open(browser,url,1440,['UK','France']);
  let n=await notice(p);assert.deepEqual([n.role,n.live,n.updated,n.removed],['status','polite',null,[]],'nothing announced for a fresh result');
  // an edit that does not move the totals says nothing
  await p.locator('#f-budget').fill('90000');await p.waitForFunction(()=>/90,000/.test(document.querySelector('.sp-context').textContent));await wait(400);
  assert.equal((await notice(p)).updated,null,'a budget edit changes no total, so no notice');
  // the user's own pick moves the shown total but is not an update to the brief
  await pick(p);await wait(400);n=await notice(p);assert.equal(n.updated,null,'own pick is not announced');assert.deepEqual(n.removed,[]);
  const tabsTop=()=>p.evaluate(()=>Math.round(document.querySelector('.sp-tabs').getBoundingClientRect().top-document.querySelector('.sp-context').getBoundingClientRect().bottom));const top0=await tabsTop();
  // a second audience changes the options and totals: announced, then fades
  await p.evaluate(()=>[...document.querySelectorAll('.audience-pills .pill')].find(b=>b.getAttribute('aria-pressed')==='false').click());
  await p.waitForFunction(()=>document.querySelector('.sp-updating'));assert.equal((await notice(p)).updated,'Updating your plan...','a half second "updating" state first');
  assert.ok(await p.$('.sp-updating .pdf-spinner'),'with a spinner');
  assert.equal(await tabsTop(),top0,'the banner takes no space, so the tabs do not move (no layout shift)');const h0=await p.evaluate(()=>document.documentElement.scrollHeight);assert.ok(await p.$eval('.sp-banner',e=>getComputedStyle(e).position==='fixed'&&e.getBoundingClientRect().top>=0&&e.getBoundingClientRect().top<40),'a fixed notice at the top of the screen, always visible');
  await p.waitForFunction(()=>document.querySelector('.sp-done'),{timeout:2000});assert.equal((await notice(p)).updated,'Plan updated');
  assert.ok(await p.$('.sp-done .sp-tick svg'),'then a tick');
  assert.equal(await tabsTop(),top0,'no shift when it changes to updated');assert.equal(await p.evaluate(()=>document.documentElement.scrollHeight),h0,'page height unchanged');
  await p.waitForFunction(()=>!document.querySelector('.sp-banner'),{timeout:6000});assert.equal(await p.evaluate(()=>document.querySelector('.sp-live').getBoundingClientRect().height),0,'no reserved whitespace once it is gone');
  assert.equal(await tabsTop(),top0,'the tabs return to where they were');
  // an update while scrolled down brings the top of the plan back into view
  await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await wait(300);
  assert.ok(await p.evaluate(()=>document.querySelector('.sp-context').getBoundingClientRect().top<0),'scrolled past the brief');
  await p.evaluate(()=>[...document.querySelectorAll('.audience-pills .pill')].filter(b=>b.getAttribute('aria-pressed')==='true')[0].click());
  await p.waitForFunction(()=>document.querySelector('.sp-banner'));await wait(900);
  assert.ok(await p.evaluate(()=>{const t=document.querySelector('.planhead').getBoundingClientRect().top;return t>=60&&t<innerHeight/2}),'the Your media options heading lands below the floating notice, so the notice covers neither it nor the brief card');
  // an update while the page is at the top (form in view) scrolls down so the plan is the focus
  await wait(4000);await p.evaluate(()=>window.scrollTo(0,0));await wait(300);
  await p.evaluate(()=>[...document.querySelectorAll('.audience-pills .pill')].find(b=>b.getAttribute('aria-pressed')==='false').click());
  await p.waitForFunction(()=>document.querySelector('.sp-updating'));await wait(1000);
  assert.ok(await p.evaluate(()=>{const t=document.querySelector('.planhead').getBoundingClientRect().top;return t>=60&&t<=innerHeight*0.45+2}),'after an update from the top of the page the plan heading is in focus near the top of the screen');
  await p.close();
 }
 {
  // a pick whose market is removed is dropped with a clear message that can be dismissed
  const p=await open(browser,url,390,['UK','France']);
  await pick(p);
  await click(p,'UK');await p.waitForSelector('.sp-removed');
  const n=await notice(p);assert.equal(n.removed.length,1);assert.match(n.removed[0],/^Your pick for .+ in UK was removed because UK is no longer in your brief\.$/);
  assert.equal(await p.$eval('.sp-live',e=>e.getAttribute('role')),'status');
  assert.ok(await p.$eval('.sp-removed-x',e=>e.getBoundingClientRect().height)>=44,'Dismiss is a 44px target');
  // adding the market back makes the message untrue, so it goes
  await click(p,'UK');await p.waitForFunction(()=>!document.querySelector('.sp-removed'),{timeout:4000});
  await pick(p);await click(p,'UK');await p.waitForSelector('.sp-removed');
  await p.locator('.sp-removed-x').click();assert.equal(await p.$('.sp-removed'),null);
  await wait(300);assert.equal(await p.$('.sp-banner'),null,'dismissing the message inside the update window does not bring the updated line back');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll with the message');
  await p.close();
 }
 {
  // a pick whose tactic leaves the brief is dropped with a message too
  const p=await open(browser,url,1440,['UK','France']);
  await pick(p);
  await click(p,'Awareness');await p.evaluate(()=>{const r=[...document.querySelectorAll('.objkpi-row')].find(x=>/Awareness/.test(x.innerText));[...r.querySelectorAll('.kpipill')].find(b=>b.textContent.trim()==='Reach').click()});
  await wait(500);assert.equal(await p.$('.sp-removed'),null,'adding an objective keeps the pick and says nothing about picks');
  await click(p,'Consideration');await p.waitForSelector('.sp-removed');
  assert.match((await notice(p)).removed[0],/^Your pick for .+ was removed because (.+ is no longer offered for this brief|that option no longer matches your brief)\.$/);
  await p.close();
 }
 } finally { await browser?.close(); s.kill(); }
});
