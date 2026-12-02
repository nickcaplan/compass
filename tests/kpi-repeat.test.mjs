import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const code=stripTypeScriptTypes(readFileSync('src/plannerSourceOptions.ts','utf8')).replace(/^import type.*;$/m,'').replace(/^export /gm,'');
const kpiRepeatsDelivery=new Function(code+';return kpiRepeatsDelivery')();
const {records}=JSON.parse(readFileSync('src/inventory.mock.json','utf8'));
test('KPI stat is only dropped when it repeats the delivery unit',()=>{
 assert.equal(kpiRepeatsDelivery({primary_kpi:'Registrations',forecast_unit:'registrations'}),true);
 assert.equal(kpiRepeatsDelivery({primary_kpi:' Impressions ',forecast_unit:'impressions'}),true);
 assert.equal(kpiRepeatsDelivery({primary_kpi:'CTR',forecast_unit:'clicks'}),false);
 assert.equal(kpiRepeatsDelivery({primary_kpi:'CTR',forecast_unit:'CTR'}),false,'CTR and VTR always keep their rate');
 assert.equal(kpiRepeatsDelivery({primary_kpi:'VTR',forecast_unit:'views'}),false);
 assert.equal(kpiRepeatsDelivery({primary_kpi:'Clicks',forecast_unit:'impressions'}),false);
});
test('inventory has both kinds, so the rule is exercised on real rows',()=>{
 const ctr=records.filter(r=>['CTR','VTR'].includes(r.primary_kpi));const dup=records.filter(r=>kpiRepeatsDelivery(r));
 assert.ok(ctr.length>0,'inventory has CTR or VTR rows');assert.ok(dup.length>0,'inventory has rows whose KPI repeats the delivery unit');
 assert.ok(ctr.every(r=>!kpiRepeatsDelivery(r)),'no CTR or VTR row is treated as a repeat');
});
