import { seedPlannerFixture } from './planner-auth-fixture.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {spawn} from 'node:child_process';
import {stripVTControlCharacters} from 'node:util';
import puppeteer from 'puppeteer-core';

// Ben's 27 Nov brief: "Restore clickable KPI and audience controls"; Nick, 28 Nov:
// go with Ben's direction. Choosing an objective offers its KPIs (Ben's workbook
// names), unselected; Nick, 29 Nov: deselected by default, user picks at least one.
test('KPI chips use the workbook names, start unselected and can be clicked',{timeout:100000},async()=>{
 const server=process.env.HOSTED_URL?null:spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','0'],{stdio:['ignore','pipe','pipe']});let browser;
 try{
 const url=process.env.HOSTED_URL||await new Promise((resolve,reject)=>{let out='';const t=setTimeout(()=>reject(Error('server timeout')),10000);server.stdout.on('data',d=>{out+=stripVTControlCharacters(d.toString());const m=out.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(t);resolve(m[0])}})});
 browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 const c=await browser.createBrowserContext(),p=await c.newPage();p.setDefaultTimeout(10000);
 await p.setViewport({width:1440,height:1000});await seedPlannerFixture(p);await p.goto(url+'#/planner');await p.waitForSelector('[aria-labelledby=g-objective]');await p.evaluate(()=>document.fonts.ready);

 const obj=n=>`.objkpi-row:nth-child(${n}) .objpill`;
 const kpiIn=(n,k)=>`.objkpi-row:nth-child(${n}) .kpipill:nth-child(${k})`;
 const rowKpis=n=>p.$$eval(`.objkpi-row:nth-child(${n}) .kpipill`,es=>es.map(e=>[e.textContent,e.getAttribute('aria-pressed'),e.disabled]));
 assert.equal(await p.$eval('#g-objective',e=>e.textContent),'Objective and KPI');
 assert.equal(await p.$$eval('#g-kpi',e=>e.length),0,'the separate KPI field is gone');
 assert.deepEqual(await p.$$eval('.objkpi-row',rs=>rs.map(r=>[...r.querySelectorAll('.kpipill')].map(k=>k.textContent))),[['Reach','Impressions','Clicks','Listens'],['Registrations','Clicks','Impressions'],['CPL']]);
 assert.equal(await p.$eval('.objkpi-hint',e=>e.textContent),'Choose an objective, then its KPIs. 0 KPIs selected.');
 assert.equal(await p.$$eval('.kpipill:not(:disabled)',e=>e.length),0,'no objective chosen: every KPI is disabled');
 await p.locator(obj(1)).click();
 assert.deepEqual(await rowKpis(1),[['Reach','false',false],['Impressions','false',false],['Clicks','false',false],['Listens','false',false]],'KPIs start unselected');
 assert.equal(await rowKpis(2).then(r=>r.every(k=>k[2])),true,'an unchosen objective keeps its KPIs disabled');
 assert.match(await p.$eval('.brief-progress',e=>e.textContent),/2 OF 6 ANSWERED/);
 assert.equal(await p.$eval('.gen',e=>e.disabled),true,'no KPI chosen: Generate stays disabled');
 // Click Clicks on, then off again.
 await p.locator(kpiIn(1,3)).click();
 assert.deepEqual((await rowKpis(1)).map(k=>k[1]),['false','false','true','false']);
 assert.equal(await p.$eval('.objkpi-hint',e=>e.textContent),'Choose an objective, then its KPIs. 1 KPI selected.');
 assert.match(await p.$eval('.brief-progress',e=>e.textContent),/3 OF 6 ANSWERED/);
 await p.locator(kpiIn(1,3)).click();
 assert.deepEqual((await rowKpis(1)).map(k=>k[1]),['false','false','false','false']);
 assert.match(await p.$eval('.brief-progress',e=>e.textContent),/2 OF 6 ANSWERED/);
 // A shared KPI (Clicks) ticks under both Awareness and Consideration; brief.kpis stays flat.
 await p.locator(kpiIn(1,1)).click();
 await p.locator(obj(2)).click();
 await p.locator(kpiIn(1,3)).click();
 assert.deepEqual((await rowKpis(2)).map(k=>k[1]),['false','true','false'],'Clicks is ticked under Consideration too');
 assert.equal(await p.$eval('.objkpi-hint',e=>e.textContent),'Choose an objective, then its KPIs. 2 KPIs selected.','a shared KPI counts once');
 // Removing Awareness keeps the shared Clicks (Consideration still offers it) and drops Reach.
 await p.locator(obj(1)).click();
 assert.deepEqual((await rowKpis(1)).every(k=>k[2]&&k[1]==='false'),true);
 assert.deepEqual((await rowKpis(2)).map(k=>k[1]),['false','true','false']);
 assert.equal(await p.$eval('.objkpi-hint',e=>e.textContent),'Choose an objective, then its KPIs. 1 KPI selected.');
 await p.locator(obj(2)).click();
 assert.equal(await p.$eval('.objkpi-hint',e=>e.textContent),'Choose an objective, then its KPIs. 0 KPIs selected.');
 await c.close();


 // A full plan: Performance only offers CPL, and the options use one pick per tactic.
 const c2=await browser.createBrowserContext(),p2=await c2.newPage();p2.setDefaultTimeout(10000);
 await p2.setViewport({width:1440,height:1000});await seedPlannerFixture(p2);await p2.goto(url+'#/planner');await p2.waitForSelector('[aria-labelledby=g-objective]');
 await p2.type('#f-name','Clickable KPI campaign');
 await p2.locator('[aria-labelledby=g-market] button').click();
 await p2.locator('.objkpi-row:nth-child(3) .objpill').click();
 await p2.locator('.objkpi-row:nth-child(3) .kpipill').click();
 await p2.locator('[aria-labelledby=g-audience] button').click();
 await p2.locator('#f-budget').fill('50000');
 const iso=days=>{const d=new Date();d.setDate(d.getDate()+days);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
 for(const[label,value]of[['Start date',iso(30)],['End date',iso(90)]])await p2.$eval(`input[aria-label="${label}"]`,(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))},value);
 assert.equal(await p2.$eval('.gen',e=>e.disabled),false);
 await p2.locator('.gen').click();
 await p2.waitForSelector('.sp-results',{timeout:30000});
 assert.equal(await p2.$$eval('.sp-market',e=>e.length),1);
 assert.match(await p2.$eval('.sp-results',e=>e.textContent),/Recommended options total \$/);
 await c2.close();

 // An older saved plan keeps its stored KPIs read-only; retired KPI names fall back on edit.
 const legacy={id:'legacy-kpi',savedAt:new Date().toISOString(),brief:{name:'Legacy KPI plan',objectives:['awareness'],markets:['uk'],kpis:['Audience penetration'],audiences:['Procurement'],budget:40000,start:iso(30),end:iso(90)}};
 const c3=await browser.createBrowserContext(),p3=await c3.newPage();p3.setDefaultTimeout(10000);
 await p3.setViewport({width:1440,height:1000});await seedPlannerFixture(p3);
 await p3.evaluateOnNewDocument(plan=>localStorage.setItem('compass-saved-plans',JSON.stringify([plan])),legacy);
 await p3.goto(url+'#/my-plans');await p3.waitForSelector('.pc-actions .pc-open');
 await p3.locator('.pc-actions .pc-open').click();await p3.waitForSelector('.bsum');
 const kpiRow=await p3.$$eval('.bsum>div',ds=>ds.find(d=>d.querySelector('.k')?.textContent==='KPI')?.querySelector('.v')?.textContent);
 assert.equal(kpiRow,'Audience penetration','read-only view keeps the stored KPIs');
 await p3.locator('.saved-plan-edit').click();await p3.waitForSelector('#f-name');
 await p3.waitForFunction(()=>document.querySelectorAll('.objkpi-row:nth-child(1) .kpipill[aria-pressed=true]').length===4);
 await c3.close();
 }finally{await browser?.close();server?.kill()}
});
