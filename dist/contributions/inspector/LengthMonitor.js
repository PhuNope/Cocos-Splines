'use strict';
const base=require('./common').makeInspector('length');
const {formatLengthDiagnostics}=require('../../SplineLengthDiagnostics');
const initial='Read-only recorded runtime baseline. Refresh when the running Scene is accessible; separate Preview processes may not be accessible.';
const template=base.template+`
<details class="spl-section"><summary>Runtime Diagnostics</summary>
 <div class="spl-btns"><button type="button" class="spl-btn spl-length-runtime-refresh" disabled>Refresh Runtime Snapshot</button></div>
 <div class="spl-placement-results spl-length-runtime-results" role="status">${initial}</div>
</details>`;
const $={...base.$,runtimeRefresh:'.spl-length-runtime-refresh',runtimeResults:'.spl-length-runtime-results'};
function selection(){const ids=Editor.Selection.getSelected('node')||[];return ids.length===1?ids[0]:null;}
function multi(dump){return [dump?.values,...Object.values(dump?.value||{}).map(v=>v?.values)].some(a=>Array.isArray(a)&&a.length>1);}
function key(dump){return JSON.stringify([selection(),multi(dump)]);}
function buttons(p){p.$.runtimeRefresh.disabled=!p._splineDump||!selection()||multi(p._splineDump)||!!p._lengthBusy;}
module.exports={...base,template,$,formatLengthDiagnostics,
 update(dump){
  base.update.call(this,dump);const k=key(dump);
  if(this._lengthKey!==k){this._lengthKey=k;this._lengthEpoch=(this._lengthEpoch||0)+1;this.$.runtimeResults.textContent=initial;}
  buttons(this);
 },
 ready(){base.ready.call(this);
  this.$.runtimeRefresh.addEventListener('click',async()=>{
   const uuid=selection(),k=key(this._splineDump);
   if(!this._splineDump||!uuid||multi(this._splineDump)||this._lengthBusy)return;
   const epoch=this._lengthEpoch=(this._lengthEpoch||0)+1;
   this._lengthBusy=true;buttons(this);this.$.runtimeResults.textContent='Reading runtime snapshot…';
   const current=()=>this._lengthEpoch===epoch&&!!this._splineDump&&selection()===uuid&&key(this._splineDump)===k;
   try{
    const r=await Editor.Message.request('cocos-splines','query-length-runtime-diagnostics',uuid);
    if(current())this.$.runtimeResults.textContent=r?.ok===true?formatLengthDiagnostics(r.diagnostics):String(r?.error||'Runtime Scene unavailable.').slice(0,512);
   }catch(e){if(current())this.$.runtimeResults.textContent=String(e?.message||e).slice(0,512);}
   finally{this._lengthBusy=false;buttons(this);}
  });
 },
 close(){this._lengthEpoch=(this._lengthEpoch||0)+1;this._lengthKey=null;base.close.call(this);this.$.runtimeResults.textContent=initial;buttons(this);}
};
