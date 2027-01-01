import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import puppeteer from 'puppeteer-core';
import {handleFixtureAuthRequest, seedPlannerFixture} from './planner-auth-fixture.mjs';
test('after Generate on desktop the brief card and the media options card start at the same height',{timeout:120000},async()=>{
 const s=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','0'],{stdio:['ignore','pipe','pipe'],env:{...process.env,NO_COLOR:'1',FORCE_COLOR:'0'}});let browser;
 try{
 const url=await new Promise((resolve,reject)=>{let out='';const t=setTimeout(()=>reject(Error('Server timeout')),10000);s.stdout.on('data',d=>{out+=d;const m=out.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(t);resolve(m[0])}})});
 browser=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 for(const [w,h] of [[1280,800],[1440,900],[1920,1080]]){
  const p=await browser.newPage();await p.setViewport({width:w,height:h});await p.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await seedPlannerFixture(p,false);await p.setRequestInterception(true);p.on('request',r=>{if(handleFixtureAuthRequest(r))return;if(r.url().includes('data-api.ecb.europa.eu'))return r.abort();r.continue()});
  await p.goto(url);await p.waitForSelector('#f-name');await p.locator('#f-name').fill('Laboratory manager campaign');
  for(const text of ['UK','Consideration','Laboratory Manager']) await p.evaluate(text=>[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===text).click(),text);
  await p.locator('.objkpi-row .kpipill:not(:disabled)').click();await p.locator('#f-budget').fill('60000');
  await p.evaluate(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [el,val] of [...document.querySelectorAll('input[type=date]')].map((e,i)=>[e,i?((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(119):((n)=>{const d=new Date();d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})(30)])){set.call(el,val);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}});
  await p.locator('button.gen').click();await p.waitForSelector('.sp-option');await new Promise(r=>setTimeout(r,800));
  const tops=await p.evaluate(()=>['.card.form','.card.plan'].map(q=>Math.round(document.querySelector(q).getBoundingClientRect().top)));
  assert.ok(Math.abs(tops[0]-tops[1])<=1,`${w}px: brief card top ${tops[0]}, media options card top ${tops[1]}`);
  await p.close();
 }
 } finally { await browser?.close(); s.kill(); }
});
