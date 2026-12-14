'use strict';
const base=require('./common').makeInspector('junction');
const {formatJunctionLaneDiagnostics}=require('../../SplineJunctionLaneDiagnostics');
const initial='Read-only authoring snapshot. Refresh in Edit Mode.';
const template=base.template+`
<details class="spl-section"><summary>Lane Mapping Diagnostics</summary>
 <div class="spl-btns"><button type="button" class="spl-btn spl-junction-lanes-refresh" disabled>Inspect Lane Mapping</button></div>
 <div class="spl-placement-results spl-junction-lanes-results" role="status">${initial}</div>
</details>`;
const $={...base.$,runtimeRefresh:'.spl-junction-lanes-refresh',runtimeResults:'.spl-junction-lanes-results'};
function selection(){const ids=Editor.Selection.getSelected('node')||[];return ids.length===1?ids[0]:null;}
function multi(dump){return [dump?.values,...Object.values(dump?.value||{}).map(v=>v?.values)].some(a=>Array.isArray(a)&&a.length>1);}
function key(dump){return JSON.stringify([selection(),multi(dump)]);}
function buttons(p){p.$.runtimeRefresh.disabled=!p._splineDump||!selection()||multi(p._splineDump)||!!p._junctionLanesBusy;}
module.exports={...base,template,$,formatJunctionLaneDiagnostics,
 update(dump){
  base.update.call(this,dump);const k=key(dump);
  if(this._junctionLanesKey!==k){this._junctionLanesKey=k;this._junctionLanesEpoch=(this._junctionLanesEpoch||0)+1;this.$.runtimeResults.textContent=initial;}
  buttons(this);
 },
 ready(){base.ready.call(this);
  this.$.runtimeRefresh.addEventListener('click',async()=>{
   const uuid=selection(),k=key(this._splineDump);
   if(!this._splineDump||!uuid||multi(this._splineDump)||this._junctionLanesBusy)return;
   const epoch=this._junctionLanesEpoch=(this._junctionLanesEpoch||0)+1;
   this._junctionLanesBusy=true;buttons(this);this.$.runtimeResults.textContent='Reading lane mapping…';
   const current=()=>this._junctionLanesEpoch===epoch&&!!this._splineDump&&selection()===uuid&&key(this._splineDump)===k;
   try{
    const r=await Editor.Message.request('cocos-splines','query-junction-lane-diagnostics',uuid);
    if(current())this.$.runtimeResults.textContent=r?.ok===true?formatJunctionLaneDiagnostics(r.diagnostics):String(r?.error||'Scene unavailable.').slice(0,512);
   }catch(e){if(current())this.$.runtimeResults.textContent=String(e?.message||e).slice(0,512);}
   finally{this._junctionLanesBusy=false;buttons(this);}
  });
 },
 close(){this._junctionLanesEpoch=(this._junctionLanesEpoch||0)+1;this._junctionLanesKey=null;base.close.call(this);this.$.runtimeResults.textContent=initial;buttons(this);}
};
