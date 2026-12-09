'use strict';
const {makeInspector}=require('./common');
const base=makeInspector('routeController');
const initial='Optimize from the hypothetical Gizmo Preview Progress / Reverse. Order only; no runtime direction constraint.';
const template=base.template+`
<details class="spl-section" open><summary>Optimize authored waypoint order</summary>
 <div class="spl-btns"><button type="button" class="spl-btn spl-route-optimize">Optimize &amp; Preview</button>
 <button type="button" class="spl-btn spl-route-apply" disabled>Apply Order…</button>
 <button type="button" class="spl-btn spl-route-clear">Clear Preview</button></div>
 <div class="spl-placement-results spl-route-results" role="status">${initial}</div>
</details>`;
const $={...base.$,optimize:'.spl-route-optimize',apply:'.spl-route-apply',clear:'.spl-route-clear',results:'.spl-route-results'};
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
function buttons(p){const off=!selection()||multi(p._splineDump)||!!p._routeBusy;p.$.optimize.disabled=p.$.clear.disabled=off;p.$.apply.disabled=off||!p._routeToken;}
module.exports={...base,template,$,formatPlan,
 update(dump){base.update.call(this,dump);const k=key(dump);if(this._routeKey!==k){this._routeKey=k;this._routeEpoch=(this._routeEpoch||0)+1;this._routeToken=null;this.$.results.textContent=initial;}buttons(this);},
 ready(){base.ready.call(this);
  const run=async(action)=>{
   const uuid=selection(),k=key(this._splineDump),token=this._routeToken;
   if(!uuid||multi(this._splineDump)||this._routeBusy||action==='apply'&&!token)return;
   const epoch=this._routeEpoch=(this._routeEpoch||0)+1;
   this._routeToken=null;this._routeBusy=true;buttons(this);
   const current=()=>this._routeEpoch===epoch&&selection()===uuid&&key(this._splineDump)===k;
   try{
    const r=await Editor.Message.request('cocos-splines',action==='optimize'?'query-authored-itinerary-order':action==='apply'?'apply-authored-itinerary-order':'clear-authored-itinerary-order',uuid,...(action==='apply'?[token]:[]));
    if(!current())return;
    if(!r?.ok){this.$.results.textContent=r?.error||'Action failed.';return;}
    if(action==='optimize'){this.$.results.textContent=formatPlan(r);if(r.status==='reachable')this._routeToken=r.token;}
    else this.$.results.textContent=r.message||initial;
   }catch(e){if(current())this.$.results.textContent=String(e?.message||e);}
   finally{this._routeBusy=false;buttons(this);}
  };
  this.$.optimize.addEventListener('click',()=>run('optimize'));
  this.$.apply.addEventListener('click',()=>run('apply'));
  this.$.clear.addEventListener('click',()=>run('clear'));
 },
 close(){this._routeEpoch=(this._routeEpoch||0)+1;this._routeToken=null;this._routeKey=null;base.close.call(this);}
};
