'use strict';
const {makeInspector}=require('./common');
const base=makeInspector('routeController');
const initial='Optimize from the hypothetical Gizmo Preview Progress / Reverse. Compare Directions checks reordered arrivals. Compare Fixed Order keeps all authored rows (up to 128); report only.';
const template=base.template+`
<details class="spl-section" open><summary>Optimize authored waypoint order</summary>
 <div class="spl-btns"><button type="button" class="spl-btn spl-route-optimize">Optimize &amp; Preview</button>
 <button type="button" class="spl-btn spl-route-directions">Compare Directions</button>
 <button type="button" class="spl-btn spl-route-fixed">Compare Fixed Order</button>
 <button type="button" class="spl-btn spl-route-apply" disabled>Apply Order…</button>
 <button type="button" class="spl-btn spl-route-clear">Clear Preview</button></div>
 <div class="spl-placement-results spl-route-results" role="status">${initial}</div>
</details>`;
const $={...base.$,optimize:'.spl-route-optimize',directions:'.spl-route-directions',fixed:'.spl-route-fixed',apply:'.spl-route-apply',clear:'.spl-route-clear',results:'.spl-route-results'};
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
 lines.push('Report only. Authored rows unchanged; no Apply token or optimized Gizmo guide. Static planner, not live traffic.');
 return lines.join('\n');
}
function buttons(p){const off=!selection()||multi(p._splineDump)||!!p._routeBusy;p.$.optimize.disabled=p.$.directions.disabled=p.$.fixed.disabled=p.$.clear.disabled=off;p.$.apply.disabled=off||!p._routeToken;}
module.exports={...base,template,$,formatPlan,formatComparison,formatFixedComparison,
 update(dump){base.update.call(this,dump);const k=key(dump);if(this._routeKey!==k){this._routeKey=k;this._routeEpoch=(this._routeEpoch||0)+1;this._routeToken=null;this.$.results.textContent=initial;}buttons(this);},
 ready(){base.ready.call(this);
  const run=async(action)=>{
   const uuid=selection(),k=key(this._splineDump),token=this._routeToken;
   if(!uuid||multi(this._splineDump)||this._routeBusy||action==='apply'&&!token)return;
   const epoch=this._routeEpoch=(this._routeEpoch||0)+1;
   this._routeToken=null;this._routeBusy=true;buttons(this);
   const current=()=>this._routeEpoch===epoch&&selection()===uuid&&key(this._splineDump)===k;
   try{
    const r=await Editor.Message.request('cocos-splines',(action==='optimize'||action==='directions'||action==='fixed')?'query-authored-itinerary-order':action==='apply'?'apply-authored-itinerary-order':'clear-authored-itinerary-order',uuid,...(action==='apply'?[token]:action==='fixed'?[true,true]:action==='directions'?[true]:[]));
    if(!current())return;
    if(!r?.ok){this.$.results.textContent=r?.error||'Action failed.';return;}
    if(action==='optimize'){this.$.results.textContent=formatPlan(r);if(r.status==='reachable')this._routeToken=r.token;}
    else if(action==='directions')this.$.results.textContent=formatComparison(r);
    else if(action==='fixed')this.$.results.textContent=formatFixedComparison(r);
    else this.$.results.textContent=r.message||initial;
   }catch(e){if(current())this.$.results.textContent=String(e?.message||e);}
   finally{this._routeBusy=false;buttons(this);}
  };
  this.$.optimize.addEventListener('click',()=>run('optimize'));
  this.$.directions.addEventListener('click',()=>run('directions'));
  this.$.fixed.addEventListener('click',()=>run('fixed'));
  this.$.apply.addEventListener('click',()=>run('apply'));
  this.$.clear.addEventListener('click',()=>run('clear'));
 },
 close(){this._routeEpoch=(this._routeEpoch||0)+1;this._routeToken=null;this._routeKey=null;base.close.call(this);}
};
