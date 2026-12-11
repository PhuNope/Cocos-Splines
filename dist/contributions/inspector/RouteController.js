'use strict';
const {makeInspector}=require('./common');
const base=makeInspector('routeController');
const {formatRouteTelemetry}=require('../../SplineRouteTelemetry');
const runtimeInitial='Read-only runtime snapshot. Refresh when the running Scene is accessible; separate Preview processes may not be accessible.';
const initial='Optimize from the hypothetical Gizmo Preview Progress / Reverse. Compare Fixed Order keeps all authored rows (up to 128); reachable guides are paged, preview only.';
const template=base.template+`
<details class="spl-section" open><summary>Optimize authored waypoint order</summary>
 <div class="spl-btns"><button type="button" class="spl-btn spl-route-optimize">Optimize &amp; Preview</button>
 <button type="button" class="spl-btn spl-route-directions">Compare Directions</button>
 <button type="button" class="spl-btn spl-route-fixed">Compare Fixed Order</button>
 <button type="button" class="spl-btn spl-route-apply" disabled>Apply Order…</button>
 <button type="button" class="spl-btn spl-route-clear">Clear Preview</button></div>
 <div class="spl-btns"><button type="button" class="spl-btn spl-route-prev" disabled>Previous 8 Legs</button>
 <button type="button" class="spl-btn spl-route-next" disabled>Next 8 Legs</button></div>
 <div class="spl-route-page" role="status">No fixed-order guide.</div>
 <div class="spl-placement-results spl-route-results" role="status">${initial}</div>
</details>
<details class="spl-section"><summary>Runtime Diagnostics</summary>
 <div class="spl-btns"><button type="button" class="spl-btn spl-route-runtime-refresh">Refresh Runtime Snapshot</button></div>
 <div class="spl-placement-results spl-route-runtime-results" role="status">${runtimeInitial}</div>
</details>`;
const $={...base.$,optimize:'.spl-route-optimize',directions:'.spl-route-directions',fixed:'.spl-route-fixed',prev:'.spl-route-prev',next:'.spl-route-next',page:'.spl-route-page',apply:'.spl-route-apply',clear:'.spl-route-clear',results:'.spl-route-results',runtimeRefresh:'.spl-route-runtime-refresh',runtimeResults:'.spl-route-runtime-results'};
function selection(){const ids=Editor.Selection.getSelected('node')||[];return ids.length===1?ids[0]:null;}
function multi(dump){return [dump?.values,...Object.values(dump?.value||{}).map(v=>v?.values)].some(a=>Array.isArray(a)&&a.length>1);}
function key(dump){return JSON.stringify([selection(),multi(dump),...['follower','waypoints','repeat','gizmoPreviewProgress','gizmoReverse'].map(k=>dump?.value?.[k]?.value??null)]);}
function formatPlan(r){
 if(!r||!['reachable','unreachable','invalid'].includes(r.status)||typeof r.message!=='string'||!Array.isArray(r.order)||r.order.length>8)
  throw Error('Invalid itinerary result.');
 if(r.status!=='reachable')return r.status+': '+r.message;
 if(!Number.isSafeInteger(r.token)||r.token<1||r.order.length<1||new Set(r.order).size!==r.order.length||
    r.order.some(i=>!Number.isInteger(i)||i<0||i>=r.order.length)||![r.cost,r.distance,r.switchCount,r.dwellSeconds].every(v=>Number.isFinite(v)&&v>=0)||
    !['local','world'].includes(r.costSpace))throw Error('Invalid itinerary summary.');
 return 'Order (authored rows): '+r.order.map(i=>i+1).join(' → ')+'\nCost: '+r.cost.toFixed(3)+' · Distance: '+r.distance.toFixed(3)+' ('+r.costSpace+')\nSwitches: '+r.switchCount+' · Dwell: '+r.dwellSeconds+' s\n'+
 (r.repeat?'Includes one return leg; not a direction-closed cycle proof.\n':'')+'Enable Show Gizmos to see the optimized guide. Apply revalidates before writing.';
}
function formatComparison(r){
 if(!r||!r.ordinary||r.directional!==true||r.ordinary.directional!==false||
    typeof r.repeat!=='boolean'||r.repeat!==r.ordinary.repeat||
    r.requiresCycleClosure!==r.repeat)throw Error('Invalid directional comparison.');
 const ordinary=formatPlan(r.ordinary);
 let selected=formatPlan(r);
 if(r.status==='reachable'){
  const count=r.order.length+(r.repeat?1:0);
  if(!Array.isArray(r.arrivals)||r.arrivals.length!==count||r.arrivals.some(d=>d!==1&&d!==-1)||
     r.repeat&&r.arrivals[0]!==r.arrivals[count-1])throw Error('Invalid directional arrival sequence.');
  selected=selected.replace('Includes one return leg; not a direction-closed cycle proof.\n','')
      .replace('Enable Show Gizmos to see the optimized guide. Apply revalidates before writing.','');
  selected+='Arrival directions: '+r.arrivals.map((d,i)=>(i===r.order.length?'Return':String(r.order[i]+1))+': '+(d===1?'Forward (+1)':'Backward (-1)')).join(' · ')+'\n';
  if(r.repeat)selected+='Return direction matches first arrival (static graph).\n';
  if(r.ordinary.status==='reachable'&&r.ordinary.costSpace===r.costSpace)
   selected+='Cost difference (directional − ordinary): '+(r.cost-r.ordinary.cost).toFixed(3)+'\n';
 }
 return 'Order-only baseline\n'+ordinary.replace('Enable Show Gizmos to see the optimized guide. Apply revalidates before writing.','')+
   '\n\nDirectional comparison\n'+selected+'\nPreview only. Apply Order disabled. Enable Show Gizmos to view a reachable directional plan.';
}
/** Validate compact plain IPC. Incomplete greedy prefixes are not
 * comparable to complete or direction-closed optimized costs. */
function formatFixedComparison(r){
 const fail=()=>{throw Error('Invalid fixed-order comparison.');};
 const dir=v=>v===1||v===-1,number=v=>Number.isFinite(v)&&v>=0;
 const count=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
 const status=v=>['reachable','unreachable','invalid'].includes(v);
 const message=v=>typeof v==='string'&&v.length<=500;
 if(!r||r.fixedOrder!==true||!count(r.waypointCount,128)||r.waypointCount===0||typeof r.repeat!=='boolean'||
    !dir(r.startDirection)||!r.optimized||!r.greedy)fail();
 const n=r.waypointCount,length=n+Number(r.repeat),o=r.optimized;
 if(o.preservesAuthoredOrder!==true||o.requiresCycleClosure!==r.repeat||!status(o.status)||!message(o.message)||
    !count(o.plannerQueries,2+4*(length-1))||!count(o.visitedStates,4*n)||!Array.isArray(o.order))fail();
 const validate=(p,complete)=>{
  if(!p||!status(p.status)||!message(p.message)||!['local','world'].includes(p.costSpace)||
     ![p.cost,p.distance,p.dwellSeconds].every(number)||!Number.isSafeInteger(p.switchCount)||p.switchCount<0||
     !Array.isArray(p.legs)||p.legs.length!==length||p.dwellSeconds>n*3600)fail();
  let cost=0,distance=0,switches=0,prior=r.startDirection,failed=null,reachable=0;
  for(const [i,l] of p.legs.entries()){
   const back=r.repeat&&i===n;
   if(!l||l.waypointIndex!==(back?0:i)||l.repeatReturn!==back||!message(l.message))fail();
   if(failed!==null){
    if(l.status!=='unchecked'||l.startDirection!==null||l.arrivalDirection!==null)fail();
   }else{
    if(l.startDirection!==prior||!status(l.status))fail();
    if(l.status==='reachable'){
     if(!dir(l.arrivalDirection)||!number(l.cost)||!number(l.distance)||!Number.isSafeInteger(l.switchCount)||l.switchCount<0)fail();
     prior=l.arrivalDirection;cost+=l.cost;distance+=l.distance;switches+=l.switchCount;reachable++;continue;
    }
    failed=l.status;if(l.arrivalDirection!==null)fail();
   }
   if(l.cost!==null||l.distance!==null||l.switchCount!==null)fail();
  }
  if(p.status!==(failed??'reachable')||complete&&failed!==null||p.cost!==cost||p.distance!==distance||p.switchCount!==switches)fail();
  return {reachable,closed:p.status==='reachable'&&(!r.repeat||p.legs[0].arrivalDirection===p.legs[length-1].arrivalDirection)};
 };
 const g=r.greedy,gs=validate(g,false);
 let p=null,ps=null;
 if(o.status==='reachable'){
  if(o.order.length!==n||o.order.some((v,i)=>v!==i)||!o.preview||o.preview.status!=='reachable')fail();
  p=o.preview;ps=validate(p,true);if(!ps.closed||p.costSpace!==g.costSpace)fail();
  if(g.status==='reachable'&&g.dwellSeconds!==p.dwellSeconds)fail();
 }else if(o.order.length!==0||o.preview!==null)fail();
 const label=d=>d===1?'Forward (+1)':d===-1?'Backward (-1)':'—';
 const fmt=p=>p.cost.toFixed(3)+' · Distance '+p.distance.toFixed(3)+' ('+p.costSpace+') · Switches '+p.switchCount+' · Dwell '+p.dwellSeconds+' s';
 const lines=['Fixed authored order: '+n+' waypoints'+(r.repeat?' + return to row 1':''),
  'Greedy: '+g.status+' ('+gs.reachable+'/'+length+' legs reachable)'+(g.status==='reachable'?'':' — prefix totals only'),
  fmt(g),'Optimized: '+o.status+' — '+o.message,
  'Planner queries: '+o.plannerQueries+' · Visited states: '+o.visitedStates];
 if(p)lines.push(fmt(p));
 if(r.repeat)lines.push('Greedy return direction: '+(g.status!=='reachable'?'unchecked':gs.closed?'closed':'not closed'),
  'Optimized requires direction closure (static graph).');
 if(p&&g.status==='reachable'&&gs.closed)lines.push('Cost difference (optimized − greedy): '+(p.cost-g.cost).toFixed(3));
 else lines.push('Cost difference: not comparable (incomplete or different closure condition).');
 lines.push('Leg | Greedy arrival / cost | Optimized arrival / cost');
 for(let i=0;i<length;i++){
  const a=g.legs[i],b=p?.legs[i],leg=l=>!l?'—':l.status==='reachable'?label(l.arrivalDirection)+' / '+l.cost.toFixed(3):l.status+' — '+l.message;
  lines.push((i===n?'Return to 1':String(i+1))+' | '+leg(a)+' | '+leg(b));
 }
 lines.push('Preview only. Authored rows unchanged; no Apply token. Fixed-order Gizmo guide shows one page of locally revalidated legs, not a fresh global optimum. Static planner, not live traffic.');
 return lines.join('\n');
}
function validateGuideWindow(g,legCount,token){
 if(!g||!Number.isSafeInteger(g.token)||g.token<1||token!==undefined&&g.token!==token||
    !Number.isInteger(legCount)||legCount<1||legCount>129||g.legCount!==legCount||
    g.pageCount!==Math.ceil(legCount/8)||!Number.isInteger(g.page)||g.page<0||g.page>=g.pageCount||
    g.firstLeg!==g.page*8||g.lastLeg!==Math.min(legCount-1,g.firstLeg+7))
    throw Error('Invalid fixed-order guide window.');
 return {...g};
}
function runtimeButtons(p){
 p.$.runtimeRefresh.disabled=!p._splineDump||!selection()||multi(p._splineDump)||!!p._runtimeBusy;
}
function buttons(p){
 const off=!selection()||multi(p._splineDump)||!!p._routeBusy,g=p._routeGuide;
 p.$.optimize.disabled=p.$.directions.disabled=p.$.fixed.disabled=p.$.clear.disabled=off;
 p.$.apply.disabled=off||!p._routeToken;
 p.$.prev.disabled=off||!g||g.page===0;p.$.next.disabled=off||!g||g.page+1>=g.pageCount;
 p.$.page.textContent=g?'Guide page '+(g.page+1)+' / '+g.pageCount+' · Legs '+(g.firstLeg+1)+'–'+(g.lastLeg+1)+' / '+g.legCount+
    ' · Marker ticks are page-local. Enable Show Gizmos.':'No fixed-order guide.';
}
module.exports={...base,template,$,formatPlan,formatComparison,formatFixedComparison,validateGuideWindow,formatRouteTelemetry,
 update(dump){base.update.call(this,dump);const k=key(dump);if(this._routeKey!==k){this._routeKey=k;this._routeEpoch=(this._routeEpoch||0)+1;this._routeToken=null;this._routeGuide=null;this.$.results.textContent=initial;this._runtimeEpoch=(this._runtimeEpoch||0)+1;this.$.runtimeResults.textContent=runtimeInitial;}buttons(this);runtimeButtons(this);},
 ready(){base.ready.call(this);
  this.$.runtimeRefresh.addEventListener('click',async()=>{
   const uuid=selection(),k=key(this._splineDump);
   if(!this._splineDump||!uuid||multi(this._splineDump)||this._runtimeBusy)return;
   const epoch=this._runtimeEpoch=(this._runtimeEpoch||0)+1;
   this._runtimeBusy=true;runtimeButtons(this);this.$.runtimeResults.textContent='Reading runtime snapshot…';
   const current=()=>this._runtimeEpoch===epoch&&selection()===uuid&&key(this._splineDump)===k;
   try{
    const r=await Editor.Message.request('cocos-splines','query-route-runtime-telemetry',uuid);
    if(current())this.$.runtimeResults.textContent=r?.ok===true?formatRouteTelemetry(r.telemetry):String(r?.error||'Runtime Scene unavailable.').slice(0,512);
   }catch(e){if(current())this.$.runtimeResults.textContent=String(e?.message||e).slice(0,512);}
   finally{this._runtimeBusy=false;runtimeButtons(this);}
  });
  const run=async(action)=>{
   const uuid=selection(),k=key(this._splineDump),token=this._routeToken;
   if(!uuid||multi(this._splineDump)||this._routeBusy||action==='apply'&&!token)return;
   const epoch=this._routeEpoch=(this._routeEpoch||0)+1;
   const guide=this._routeGuide,pageAction=action==='prev'||action==='next';
   if(pageAction&&(!guide||guide.page+(action==='prev'?-1:1)<0||guide.page+(action==='prev'?-1:1)>=guide.pageCount))return;
   this._routeToken=null;if(!pageAction)this._routeGuide=null;this._routeBusy=true;buttons(this);
   const current=()=>this._routeEpoch===epoch&&selection()===uuid&&key(this._splineDump)===k;
   try{
    const r=pageAction?await Editor.Message.request('cocos-splines','select-authored-fixed-order-guide',uuid,guide.token,guide.page+(action==='prev'?-1:1)):
      await Editor.Message.request('cocos-splines',(action==='optimize'||action==='directions'||action==='fixed')?'query-authored-itinerary-order':action==='apply'?'apply-authored-itinerary-order':'clear-authored-itinerary-order',uuid,...(action==='apply'?[token]:action==='fixed'?[true,true]:action==='directions'?[true]:[]));
    if(!current())return;
    if(!r?.ok){this.$.results.textContent=r?.error||'Action failed.';return;}
    if(pageAction){this._routeGuide=validateGuideWindow(r.guide,guide.legCount,guide.token);
      if(this._routeGuide.page!==guide.page+(action==='prev'?-1:1))throw Error('Unexpected guide page.');return;}
    if(action==='optimize'){this.$.results.textContent=formatPlan(r);if(r.status==='reachable')this._routeToken=r.token;}
    else if(action==='directions')this.$.results.textContent=formatComparison(r);
    else if(action==='fixed'){
      this.$.results.textContent=formatFixedComparison(r);
      if(r.guide!==null&&r.guide!==undefined){if(r.optimized.status!=='reachable')throw Error('Unexpected fixed-order guide.');
        this._routeGuide=validateGuideWindow(r.guide,r.waypointCount+Number(r.repeat));
        if(this._routeGuide.page!==0)throw Error('Unexpected initial guide page.');}
    }
    else this.$.results.textContent=r.message||initial;
   }catch(e){if(current()){this._routeGuide=null;this.$.results.textContent=String(e?.message||e);}}
   finally{this._routeBusy=false;buttons(this);}
  };
  this.$.optimize.addEventListener('click',()=>run('optimize'));
  this.$.directions.addEventListener('click',()=>run('directions'));
  this.$.fixed.addEventListener('click',()=>run('fixed'));
  this.$.prev.addEventListener('click',()=>run('prev'));
  this.$.next.addEventListener('click',()=>run('next'));
  this.$.apply.addEventListener('click',()=>run('apply'));
  this.$.clear.addEventListener('click',()=>run('clear'));
 },
 close(){this._runtimeEpoch=(this._runtimeEpoch||0)+1;this._routeEpoch=(this._routeEpoch||0)+1;this._routeToken=null;this._routeGuide=null;this._routeKey=null;base.close.call(this);}
};
