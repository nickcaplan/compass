import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {stripVTControlCharacters} from 'node:util';
import puppeteer from 'puppeteer-core';
import {seedPlannerFixture} from './planner-auth-fixture.mjs';
// Nick, 29 Nov: no gap between a tactic's description and its Recommended option card.
test('each tactic keeps a clear gap above the recommended card and under it before the alternatives, with a readable label',{timeout:120000},async()=>{
 const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','0'],{stdio:['ignore','pipe','pipe']});let browser;
 try{
 const url=await new Promise((resolve,reject)=>{let out='';const t=setTimeout(()=>reject(Error('server timeout')),10000);server.stdout.on('data',d=>{out+=stripVTControlCharacters(d.toString());const m=out.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(t);resolve(m[0])}})});
 browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 for(const [width,scheme,zoom] of [[320,'dark',1],[390,'dark',1],[390,'light',1],[390,'dark',2],[1440,'light',1]]){
  const c=await browser.createBrowserContext(),p=await c.newPage();p.setDefaultTimeout(15000);
  await p.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme},{name:'prefers-reduced-motion',value:'reduce'}]);
  await seedPlannerFixture(p);await p.setViewport({width,height:900});await p.goto(url+'#/planner');await p.waitForSelector('#f-name');
  await p.locator('#f-name').fill('Spacing campaign');
  for(const text of ['UK','Consideration','Laboratory Manager'])await p.evaluate(t=>[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===t).click(),text);
  await p.locator('.objkpi-row .kpipill:not(:disabled)').click();
  await p.locator('#f-budget').fill('60000');
  await p.evaluate(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [el,val] of [...document.querySelectorAll('input[type=date]')].map((e,i)=>[e,i?((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(119):((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(30)])){set.call(el,val);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}});
  await p.locator('button.gen').click();await p.waitForSelector('.sp-tactic .sp-option');
  if(zoom>1)await p.evaluate(z=>{document.documentElement.style.fontSize=`${16*z}px`},zoom);
  const gaps=await p.evaluate(()=>[...document.querySelectorAll('.sp-tactic')].map(t=>{
   const desc=t.querySelector('h4').getBoundingClientRect(),card=t.querySelector('.sp-options .sp-option').getBoundingClientRect(),alts=t.querySelector('.sp-alts'),badge=t.querySelector('.sp-badge');
   return {above:card.top-desc.bottom,below:alts?alts.getBoundingClientRect().top-card.bottom:99,badgePx:parseFloat(getComputedStyle(badge).fontSize),weight:parseInt(getComputedStyle(badge).fontWeight)};
  }));
  assert.ok(gaps.length>0);
  for(const g of gaps){assert.ok(g.above>=12,`${width} ${scheme} x${zoom}: gap above card ${g.above}`);assert.ok(g.below>=12,`${width} ${scheme} x${zoom}: gap under card ${g.below}`);assert.ok(g.badgePx>=15&&g.weight>=700,`${width}: label ${g.badgePx}px w${g.weight}`)}
  await c.close();
 }
 }finally{await browser?.close();server.kill()}
});
