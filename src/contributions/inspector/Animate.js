'use strict';
const base=require('./common').makeInspector('animate');
const {formatFollowerLaneDiagnostics}=require('../../SplineFollowerLaneDiagnostics');
const initial='Read-only lane/traffic snapshot. Refresh when the running Scene is accessible.';
const template=base.template+`
<details class="spl-section"><summary>Lane Runtime Diagnostics</summary>
 <div class="spl-btns"><button type="button" class="spl-btn spl-follower-lanes-refresh" disabled>Refresh Runtime Snapshot</button></div>
 <div class="spl-placement-results spl-follower-lanes-results" role="status">${initial}</div>
</details>`;
const $={...base.$,runtimeRefresh:'.spl-follower-lanes-refresh',runtimeResults:'.spl-follower-lanes-results'};
function selection(){const ids=globalThis.Editor?.Selection?.getSelected?.('node')||[];return ids.length===1?ids[0]:null;}
function multi(dump){return [dump?.values,...Object.values(dump?.value||{}).map(v=>v?.values)].some(a=>Array.isArray(a)&&a.length>1);}
function key(dump){return JSON.stringify([selection(),multi(dump)]);}
function buttons(p){p.$.runtimeRefresh.disabled=!p._splineDump||!selection()||multi(p._splineDump)||!!p._followerLanesBusy;}
module.exports={...base,template,$,formatFollowerLaneDiagnostics,
 update(dump){
  base.update.call(this,dump);const k=key(dump);
  if(this._followerLanesKey!==k){this._followerLanesKey=k;this._followerLanesEpoch=(this._followerLanesEpoch||0)+1;this.$.runtimeResults.textContent=initial;}
  buttons(this);
 },
 ready(){base.ready.call(this);
  this.$.runtimeRefresh.addEventListener('click',async()=>{
   const uuid=selection(),k=key(this._splineDump);
   if(!this._splineDump||!uuid||multi(this._splineDump)||this._followerLanesBusy)return;
   const epoch=this._followerLanesEpoch=(this._followerLanesEpoch||0)+1;
   this._followerLanesBusy=true;buttons(this);this.$.runtimeResults.textContent='Reading runtime snapshot…';
   const current=()=>this._followerLanesEpoch===epoch&&!!this._splineDump&&selection()===uuid&&key(this._splineDump)===k;
   try{
    const r=await Editor.Message.request('cocos-splines','query-follower-lane-diagnostics',uuid);
    if(current())this.$.runtimeResults.textContent=r?.ok===true?formatFollowerLaneDiagnostics(r.diagnostics):String(r?.error||'Runtime Scene unavailable.').slice(0,512);
   }catch(e){if(current())this.$.runtimeResults.textContent=String(e?.message||e).slice(0,512);}
   finally{this._followerLanesBusy=false;buttons(this);}
  });
 },
 close(){this._followerLanesEpoch=(this._followerLanesEpoch||0)+1;this._followerLanesKey=null;base.close.call(this);this.$.runtimeResults.textContent=initial;buttons(this);}
};
