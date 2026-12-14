import {useState,useEffect,useRef} from 'react';
import type {MouseEvent} from 'react';
import {MARKETS, OBJECTIVES, KPI_ROW_VALUES, usd, formatDate, marketLabels, campaignWeeks, weeksLabel} from './data';
import type {Brief} from './data';
import inventory from './inventory.mock.json';
import {selectSourceOptions,kpiRepeatsDelivery} from './plannerSourceOptions';
import type {SourceOption} from './plannerSourceOptions';
import './SourcePlannerResults.css';
const listAnd=(a:readonly string[])=>a.length<2?a.join(''):`${a.slice(0,-1).join(', ')} and ${a[a.length-1]}`;
const number=(n:number)=>n.toLocaleString('en-GB',{maximumFractionDigits:2});
const basisText:Record<string,string>={
 volume:'Delivery is the package volume.',
 volume_x_rate:'Clicks or views = volume × the KPI rate. The cost is the package price.',
 package_count:'Delivery and cost are the package deliverable and package price.',
 cpl_package_100_leads:'100 leads per package. Cost = 100 × cost per lead.',
};
const calcText=(row:{calc_basis:string;raw:Record<string,string|number>})=>row.raw['Buying Model']==='CPM'?'Cost = volume ÷ 1,000 × CPM rate. Delivery is the volume (5,000 if the source has none).':basisText[row.calc_basis]||'';


// Nick 9 Dec: picking an alternative must never make anything on screen jump.
// An instant collapse removes the list in one step: content below it (the next
// tactics, the specialist strip, the footer) teleports up, and the sticky brief
// card on the left is yanked by its container shrinking. So the fold and the
// glide are one motion here: the list folds away over 380ms while the page
// glides to the picked tactic, with the scroll clamped to the shrinking page
// each frame, so everything on screen slides instead of jumping. Reduced
// motion keeps the instant behaviour.
let finishActiveFold: (() => void) | null = null;
function foldAndGlide(dd: Element, target: Element) {
  finishActiveFold?.();
  const box = dd.querySelector(':scope > .sp-options');
  const D = 380;
  const finalY = Math.max(0, target.getBoundingClientRect().top + window.scrollY - 16);
  const startY = window.scrollY;
  const t0 = performance.now();
  const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
  if (box instanceof HTMLElement) {
    box.style.height = `${box.getBoundingClientRect().height}px`;
    box.style.overflow = 'hidden';
    void box.offsetHeight;
    box.style.transition = `height ${D}ms ease-in-out, margin-top ${D}ms ease-in-out`;
    box.style.height = '0px';
    box.style.marginTop = '0px';
  }
  const finish = () => {
    if (finishActiveFold !== finish) return;
    finishActiveFold = null;
    dd.removeAttribute('open');
    if (box instanceof HTMLElement) { box.style.transition = ''; box.style.height = ''; box.style.overflow = ''; box.style.marginTop = ''; }
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo(0, Math.min(finalY, maxY));
  };
  const step = () => {
    if (finishActiveFold !== finish) return;
    const p = Math.min(1, (performance.now() - t0) / D);
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo(0, Math.min(startY + (finalY - startY) * ease(p), maxY));
    if (p < 1) requestAnimationFrame(step);
    else finish();
  };
  finishActiveFold = finish;
  requestAnimationFrame(step);
}

function OptionCard({row,recommended,badge,tactic,onSelect,selectLabel}:{row:SourceOption;recommended?:boolean;badge?:string;tactic?:string;onSelect?:(e:MouseEvent<HTMLButtonElement>)=>void;selectLabel?:string}) {
 const kpiDup=kpiRepeatsDelivery(row);
 const pub=String(row.raw.Publication??'');
 return <article className={`sp-option${recommended?' sp-selected':''}${row.priority===1?' sp-p1':''}${onSelect?' sp-selectable':''}`}>
  <div className="sp-id">
   {recommended&&<p className="sp-badge">{badge??'Recommended option'}</p>}
   <p className="sp-publisher">{row.publisher}{!recommended&&badge&&<span className="sp-tag"> · {badge}</span>}</p><h5 tabIndex={recommended?-1:undefined}>{row.product}</h5><p>{[pub.trim().toLowerCase()===row.publisher.trim().toLowerCase()?'':pub,row.placement].filter(Boolean).join(' · ')}</p>
  </div>
  <dl><div><dt>Delivery</dt><dd>{number(row.expected_result)} {row.forecast_unit}</dd></div><div><dt>Cost · USD</dt><dd>{usd(row.estimated_source_cost)}</dd></div>{!kpiDup&&<div><dt>KPI</dt><dd>{row.primary_kpi}{['CTR','VTR'].includes(row.primary_kpi)?` · ${number((row.raw['KPI Assumption'] as number)*100)}%`:''}</dd></div>}</dl>
  {onSelect&&<button type="button" className="sp-select" onClick={onSelect} aria-label={`${selectLabel??'Select'}: ${row.publisher}, ${row.product}${tactic?`, for ${tactic}`:''}`}>{selectLabel??'Select'}</button>}
  <details><summary>Source and assumptions</summary><p>Whole source package · {row.raw['Buying Model']} · source volume {number(row.raw['Forecast Base Volume'] as number)}.</p><p>{calcText(row)}</p><p>Priority {row.priority} of 5 (source mock score). Source audience: {row.source_audiences.join(', ')}.</p><p>Workbook row {row.source_excel_row} · {row.id} · {row.raw['Source File']} · page {row.source_page}</p></details>
 </article>;
}

/** Source inspection only. Never construct a legacy allocated Plan from these rows. */
export default function SourcePlannerResults({brief,onChoiceChange}:{brief:Brief;onChoiceChange?:(choice:Record<string,string>)=>void}) {
 const [choice,setChoice]=useState<Record<string,string>>({});
 const [tabId,setTabId]=useState<string|null>(null);
 const [removed,setRemoved]=useState<{key:string;text:string;optId?:string}[]>([]);
 const [phase,setPhase]=useState<'idle'|'updating'|'done'>('idle');
 const focusKey=useRef<string|null>(null);
 const lastTotals=useRef<string|null>(null);
 const ctxRef=useRef<HTMLElement|null>(null);
 useEffect(()=>{if(focusKey.current){const k=focusKey.current;focusKey.current=null;document.querySelector<HTMLElement>(`[data-sp-key="${CSS.escape(k)}"] .sp-selected h5`)?.focus({preventScroll:true})}},[choice]);
 useEffect(()=>{onChoiceChange?.(choice)},[choice,onChoiceChange]);
 const markets=MARKETS.filter(m=>brief.markets?.includes(m.id));
 const objectives=OBJECTIVES.filter(o=>brief.objectives.includes(o.id));
 const views=markets.map(m=>{const result=selectSourceOptions(inventory.records,{market:m.label,objectives:objectives.map(o=>({label:o.label,kpis:o.kpis})),kpis:brief.kpis,audiences:brief.audiences,kpiRowValues:KPI_ROW_VALUES});const groups=result.groups.map(g=>{const all=[g.selected,...g.alternatives];const key=`${m.id}|${g.tactic}`;const chosen=all.find(o=>o.id===choice[key])??g.selected;return {...g,key,chosen,changed:chosen!==g.selected,others:all.filter(o=>o!==chosen)}});const cost=groups.reduce((sum,g)=>sum+g.chosen.estimated_source_cost,0);const word=groups.some(g=>g.changed)?'Selected':'Recommended'; return {m,result,groups,cost,word}});
 const optionsKey=views.flatMap(v=>v.groups.map(g=>g.key+':'+[g.selected,...g.alternatives].map(o=>o.id).join(','))).join('\n');
 const offeredKeys=views.flatMap(v=>v.groups.map(g=>g.key)).join('\n');
 useEffect(()=>{const offered=new Set(offeredKeys.split('\n'));const options=new Map(views.flatMap(v=>v.groups.map(g=>[g.key,new Set([g.selected,...g.alternatives].map(o=>o.id))] as const)));const gone:{key:string;text:string;optId?:string}[]=[];for(const [k,id] of Object.entries(choice)){const [mid,...rest]=k.split('|');const tactic=rest.join('|');const label=MARKETS.find(m=>m.id===mid)?.label??mid;if(!offered.has(k))gone.push({key:k,text:markets.some(m=>m.id===mid)?`Your pick for ${tactic} in ${label} was removed because ${tactic} is no longer offered for this brief.`:`Your pick for ${tactic} in ${label} was removed because ${label} is no longer in your brief.`});else if(!options.get(k)?.has(id))gone.push({key:k,optId:id,text:`Your pick for ${tactic} in ${label} was removed because that option no longer matches your brief.`})}const dead=new Set(gone.map(x=>x.key));if(dead.size)setChoice(c=>Object.fromEntries(Object.entries(c).filter(([k])=>!dead.has(k))));const still=(x:{key:string;optId?:string})=>x.optId?!options.get(x.key)?.has(x.optId):!offered.has(x.key);setRemoved(r=>{const keep=r.filter(x=>!dead.has(x.key)&&still(x));return keep.length===r.length&&gone.length===0?r:[...keep,...gone]})},[offeredKeys,optionsKey]);
 const totalsKey=views.map(v=>v.m.id+':'+v.result.selectedCount+':'+v.groups.reduce((sum,g)=>sum+g.selected.estimated_source_cost,0)).join('|');
 useEffect(()=>{if(lastTotals.current===null){lastTotals.current=totalsKey;return}if(lastTotals.current===totalsKey)return;lastTotals.current=totalsKey;setPhase('updating');{const el=(document.querySelector('.planhead') as HTMLElement|null)??ctxRef.current;if(el){const top=el.getBoundingClientRect().top;if(top<64||top>window.innerHeight*0.45)el.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}}const t1=window.setTimeout(()=>setPhase('done'),500);const t2=window.setTimeout(()=>setPhase('idle'),3600);return()=>{window.clearTimeout(t1);window.clearTimeout(t2)}},[totalsKey]);
 const activeId=markets.some(m=>m.id===tabId)?tabId:markets[0]?.id;
 function onTabKey(e:React.KeyboardEvent){const i=markets.findIndex(m=>m.id===activeId);let n=i;if(e.key==='ArrowRight')n=(i+1)%markets.length;else if(e.key==='ArrowLeft')n=(i-1+markets.length)%markets.length;else if(e.key==='Home')n=0;else if(e.key==='End')n=markets.length-1;else return;e.preventDefault();setTabId(markets[n].id);requestAnimationFrame(()=>document.getElementById(`sp-tab-${markets[n].id}`)?.focus())}
 return <section className="sp-results" aria-label="Source options">
  <section className="sp-context" ref={ctxRef} aria-label="Your submitted brief">
   <h3><span className="sp-context-label">Your brief</span>{" "}{brief.name || 'Untitled campaign'}</h3>
   <dl>
    <div className="sp-ctx-wide"><dt>Objective and KPI</dt><dd>{objectives.length===0?'-':<ul className="sp-ctx-pairs">{objectives.map(o=>{const kpis=o.kpis.filter(k=>brief.kpis.includes(k));return <li key={o.id}><b>{o.label}</b>{': '}{kpis.length?kpis.join(', '):'-'}</li>;})}</ul>}</dd></div>
    <div><dt>Market</dt><dd>{marketLabels(brief.markets)||'Not specified'}</dd></div>
    <div><dt>Audience</dt><dd>{brief.audiences.join(' or ')}</dd></div>
    <div><dt>Budget</dt><dd>{brief.budget===null?'No budget':usd(brief.budget)}</dd></div>
    <div className="sp-ctx-wide"><dt>Dates</dt><dd><span className="sp-range"><span className="sp-d">{formatDate(brief.start)}</span> to <span className="sp-d">{formatDate(brief.end)}</span></span>{campaignWeeks(brief.start,brief.end)>0&&<><span className="sp-sep">{', '}</span><span className="sp-weeks">{weeksLabel(campaignWeeks(brief.start,brief.end))}</span></>}</dd></div>
   </dl>
  </section>
  <div className="sp-live" role="status" aria-live="polite">
   {phase==='updating'&&<p className="sp-banner sp-updating"><span className="pdf-spinner" aria-hidden="true"/>Updating your plan...</p>}
   {phase==='done'&&<p className="sp-banner sp-done"><span className="sp-tick" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>Plan updated</p>}
      {removed.length>0&&<div className="sp-removed">{removed.map(r=><p key={r.key}>{r.text}</p>)}<button type="button" className="sp-removed-x" onClick={()=>{setRemoved([]);setPhase('idle')}}>Dismiss</button></div>}
  </div>
  {markets.length===0&&<p role="status">Choose a market in your brief. No substitute market has been used.</p>}
  {markets.length>1&&<div className="sp-tabs" role="tablist" aria-label="Markets" onKeyDown={onTabKey}>{views.map(v=>{const on=v.m.id===activeId;return <button key={v.m.id} type="button" role="tab" id={`sp-tab-${v.m.id}`} aria-selected={on} aria-controls={`sp-panel-${v.m.id}`} tabIndex={on?0:-1} className="sp-tab" onClick={()=>setTabId(v.m.id)}>{v.m.label}{v.result.selectedCount>0&&<small>{usd(v.cost)}</small>}</button>})}</div>}
  {views.map(({m,result,groups,cost,word})=>{const multi=markets.length>1;return <section className="sp-market" key={m.id} aria-label={`${m.label} source options`} {...(multi?{role:'tabpanel',id:`sp-panel-${m.id}`,'aria-labelledby':`sp-tab-${m.id}`,hidden:m.id!==activeId}:{})}>
   <header><div className="sp-head"><h3>{m.label}</h3>{result.selectedCount>0&&<p className="sp-total"><strong>{word} options total {usd(cost)}</strong> across {result.selectedCount} {result.selectedCount===1?"tactic":"tactics"}</p>}</div><p className="sp-sub">{objectives.map(o=>o.label).join(' + ')} · {result.selectedCount} {word==='Selected'?'chosen':'recommended'}, one per tactic · {result.matchCount-result.selectedCount} alternatives · USD</p></header>
   <p className="sp-note">Options suit any of the audiences you chose. Budget and dates are context only. Each market is separate. All costs are in US dollars. One option per tactic is recommended: priority 1 first, then lowest cost. Alternatives are not counted in the total.</p>
   {!result.selectedCount&&<div className="sp-empty"><h4>No source options match this brief</h4><p>Try another KPI or audience. This is a data limitation, not proof that no publishers exist. No other market or objective has been substituted.</p></div>}
   {result.selectedCount>0&&<section className="sp-channels" aria-label={`${m.label} recommended channels`}>
    <p><strong>Recommended channels:</strong> {listAnd(result.groups.map(g=>g.tactic))}.</p>
    <table role="table" aria-label="Recommended channels and rationale"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Recommended channel</th><th role="columnheader" scope="col">Rationale</th></tr></thead>
     <tbody role="rowgroup">{result.groups.map(g=><tr role="row" key={g.tactic}><th role="rowheader" scope="row">{g.tactic}</th><td role="cell">{g.selected.why_tactic||g.description}</td></tr>)}</tbody></table>
   </section>}
   {groups.map(g=><section className="sp-tactic" key={g.tactic} data-sp-key={g.key}><h4>{g.tactic}</h4><div className="sp-options"><OptionCard row={g.chosen} recommended badge={g.changed?'Selected option':'Recommended option'}/></div>{g.others.length>0&&<details className="sp-alts"><summary>{g.others.length} alternative{g.others.length===1?'':'s'}</summary><div className="sp-options">{g.others.map(a=>{const isDefault=a===g.selected;return <OptionCard key={a.id} row={a} tactic={g.tactic} badge={isDefault?'Recommended':undefined} selectLabel={isDefault?'Use recommended':'Select'} onSelect={e=>{const dd=e.currentTarget.closest('details');let target:Element|null=null;if(dd){const sum=dd.querySelector('summary');if(sum){const contentH=dd.getBoundingClientRect().height-sum.getBoundingClientRect().height;const maxAfter=document.documentElement.scrollHeight-contentH-window.innerHeight;const sumDocTop=sum.getBoundingClientRect().top+window.scrollY;if(window.scrollY>sumDocTop||window.scrollY>maxAfter)target=dd.closest('.sp-tactic')}}focusKey.current=g.key;setChoice(c=>{const n={...c};if(isDefault)delete n[g.key];else n[g.key]=a.id;return n});if(!dd)return;if(!target){dd.removeAttribute('open');return}const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;if(reduce){target.scrollIntoView({block:'start',behavior:'auto'});dd.removeAttribute('open');return}foldAndGlide(dd,target)}}/>})}</div></details>}</section>)}
  </section>})}
 </section>;
}
