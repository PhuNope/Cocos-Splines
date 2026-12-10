'use strict';
const {makeInspector,formatPlacementSummary}=require('./common');
const {normalizeSummary,serializeBatchEvidence}=require('../../SplinePopulationBatchEvidence');
const base=makeInspector('populationBatch');
const initial='Snapshot · press Analyze Batch to refresh.';
const template=base.template+`
<details class="spl-section" open>
 <summary>Batch diagnostics · read-only</summary>
 <div class="spl-btns"><button type="button" class="spl-btn spl-batch-analyze">Analyze Batch</button></div>
 <div class="spl-placement-results spl-batch-results" role="status">${initial}</div>
 <div class="spl-btns"><button type="button" class="spl-btn spl-batch-evidence-select" disabled>Select Batch Evidence JSON</button></div>
 <textarea class="spl-placement-evidence spl-batch-evidence" aria-label="Batch QA Evidence JSON" rows="5" readonly hidden></textarea>
</details>
<details class="spl-section" open>
 <summary>Batch actions · Edit mode</summary>
 <div class="spl-btns"><button type="button" class="spl-btn spl-batch-respawn">Respawn Batch…</button></div>
 <div class="spl-placement-results spl-batch-action-result" role="status"></div>
</details>`;
const $={...base.$,analyze:'.spl-batch-analyze',results:'.spl-batch-results',respawn:'.spl-batch-respawn',actionResult:'.spl-batch-action-result',evidence:'.spl-batch-evidence',evidenceSelect:'.spl-batch-evidence-select'};
function selection(){
 const ids=Editor.Selection.getSelected('node')||[];
 return ids.length===1?ids[0]:null;
}
function multi(dump){
 return [dump?.values,dump?.value?.controllers?.values,dump?.value?.runOnStart?.values].some(a=>Array.isArray(a)&&a.length>1);
}
function key(dump){
 return JSON.stringify([selection(),multi(dump),dump?.value?.controllers?.value??null,dump?.value?.runOnStart?.value??null]);
}
function formatBatchSummary(s){
 s=normalizeSummary(s);
 if(!s||!Array.isArray(s.rows)||!Array.isArray(s.skipped)||s.rows.length+s.skipped.length+(s.failed?1:0)>64)
  throw Error('Invalid batch summary.');
 const name=x=>{
  if(!x||typeof x.name!=='string'||x.name.length>120||typeof x.uuid!=='string'||!x.uuid||x.uuid.length>128)
   throw Error('Invalid batch member.');
  return x.name.replace(/[\r\n]/g,' ');
 };
 const count=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
 let total=0,accepted=0;
 const rows=s.rows.map((r,i)=>{
  if(!count(r.priority,32767)||!count(r.inputIndex,63)||!['ordinary','graph'].includes(r.mode)||
     !Array.isArray(r.internalPeers)||!Array.isArray(r.externalPeers)||r.internalPeers.length+r.externalPeers.length>16||
     !count(r.internalOccupantCount,32768)||!count(r.externalOccupantCount,32768)||
     !Array.isArray(r.acceptedExamples)||r.acceptedExamples.length>3||r.acceptedExamples.some(n=>!count(n,2047)))
   throw Error('Invalid batch summary row.');
  const summary=formatPlacementSummary(r.summary).replace(/\nSnapshot:.*$/,'');
  total+=r.summary.total;accepted+=r.summary.accepted;
  return (i+1)+'. '+name(r)+' · Priority '+r.priority+' · '+r.mode+'\n'+summary+
   '\nInternal peers: '+(r.internalPeers.map(name).join(', ')||'—')+' ('+r.internalOccupantCount+' occupants)'+
   '\nExternal peers: '+(r.externalPeers.map(name).join(', ')||'—')+' ('+r.externalOccupantCount+' occupants)'+
   '\nAccepted indexes: '+(r.acceptedExamples.join(', ')||'—')+
   '\nGenerated root: '+(r.publishesRoot?'expected':'not available')+
   (r.spawnOnStart?' · Spawn On Start enabled':'')+(r.rebuildOnChange?' · Rebuild On Change enabled':'');
 });
 if(s.total!==total||s.accepted!==accepted||s.rejected!==total-accepted||(!s.failed&&(s.skipped.length||s.error)))
  throw Error('Invalid batch summary totals.');
 const failure=s.failed?'\nFailed: '+name(s.failed)+' · '+String(s.error||'Unknown error').slice(0,500)+
  '\nSkipped: '+(s.skipped.map(name).join(', ')||'—'):'';
 return (s.failed?'Partial simulation':'Simulation complete')+'\nTotal: '+total+' | Accepted: '+accepted+' | Rejected: '+(total-accepted)+
  failure+'\n\n'+rows.join('\n\n')+'\n\nStatic-input estimate · '+initial;
}
function clearEvidence(panel){
 panel.$.evidence.value='';panel.$.evidence.hidden=true;panel.$.evidenceSelect.disabled=true;
}
function refresh(panel,dump){
 const next=key(dump);
 if(panel._batchKey!==next){
  panel._batchKey=next;panel._batchEpoch=(panel._batchEpoch||0)+1;
  panel.$.results.textContent=initial;panel.$.actionResult.textContent='';panel._batchBusy=false;clearEvidence(panel);
 }
 panel.$.analyze.disabled=panel.$.respawn.disabled=!selection()||multi(dump)||!!panel._batchBusy||!!panel._batchEditBusy;
}
module.exports={...base,template,$,formatBatchSummary,
 update(dump){base.update.call(this,dump);refresh(this,dump);},
 ready(){
  base.ready.call(this);
  clearEvidence(this);
  this.$.evidenceSelect.addEventListener('click',()=>{
   if(this.$.evidence.hidden||!this.$.evidence.value||this.$.evidenceSelect.disabled)return;
   this.$.evidence.focus();this.$.evidence.select();
  });
  this.$.analyze.addEventListener('click',async()=>{
   const uuid=selection(),dump=this._splineDump;
   if(!uuid||multi(dump)||this.$.analyze.disabled||this._batchBusy||this._batchEditBusy)return;
   const epoch=this._batchEpoch=(this._batchEpoch||0)+1,currentKey=key(dump);
   this._batchBusy=true;this.$.analyze.disabled=this.$.respawn.disabled=true;this.$.results.textContent='Analyzing batch…';clearEvidence(this);
   const current=()=>this._batchEpoch===epoch&&selection()===uuid&&key(this._splineDump)===currentKey;
   try{
    const result=await Editor.Message.request('cocos-splines','query-population-batch-summary',uuid);
    if(current()){
     if(result?.ok!==true)throw Error(result?.error||'Unknown error');
     if(result.capture?.nodeUuid!==uuid)throw Error('Batch evidence selection mismatch.');
     const summary=formatBatchSummary(result.summary),evidence=serializeBatchEvidence(result.summary,result.capture);
     this.$.results.textContent=summary;
     this.$.evidence.value=evidence;this.$.evidence.hidden=false;this.$.evidenceSelect.disabled=false;
    }
   }catch(error){if(current()){clearEvidence(this);this.$.results.textContent='Analysis failed: '+String(error?.message||error);}}
   finally{
    if(this._batchEpoch===epoch){
     this._batchBusy=false;
     if(!current()){this.$.results.textContent=initial;clearEvidence(this);}
     this.$.analyze.disabled=this.$.respawn.disabled=!selection()||multi(this._splineDump)||!!this._batchEditBusy;
    }
   }
  });
  this.$.respawn.addEventListener('click',async()=>{
   const uuid=selection(),dump=this._splineDump;
   if(!uuid||multi(dump)||this.$.respawn.disabled||this._batchBusy||this._batchEditBusy)return;
   const currentKey=key(dump),epoch=this._batchEpoch;
   const current=()=>this._batchEpoch===epoch&&selection()===uuid&&key(this._splineDump)===currentKey;
   this._batchEditBusy=true;this.$.analyze.disabled=this.$.respawn.disabled=true;
   this.$.actionResult.textContent='Confirm Respawn Batch…';
   try{
    const result=await Editor.Message.request('cocos-splines','respawn-population-batch',uuid);
    if(current()){
     if(result?.canceled){this.$.actionResult.textContent='Canceled.';return;}
     if(result?.committed===true||result?.committed===null){this.$.results.textContent=initial;clearEvidence(this);}
     if(result?.ok===true&&result.snapshotRecorded===true){
      const warnings=Array.isArray(result.cleanupErrors)?result.cleanupErrors:[];
      this.$.actionResult.textContent=String(result.message||'Batch committed.')+
       '\nScene snapshot accepted. Native Undo/Redo not yet certified.'+
       (warnings.length?'\nCleanup warnings: '+warnings.join('; '):'');
     }else this.$.actionResult.textContent=String(result?.error||'Batch outcome unknown. Inspect Scene before retrying.');
    }
   }catch(error){
    if(current()){this.$.results.textContent=initial;clearEvidence(this);this.$.actionResult.textContent='Batch outcome unknown: '+String(error?.message||error);}
   }finally{
    this._batchEditBusy=false;
    if(this._splineDump)this.$.analyze.disabled=this.$.respawn.disabled=!selection()||multi(this._splineDump)||!!this._batchBusy;
   }
  });
 },
 close(){this._batchEpoch=(this._batchEpoch||0)+1;this._batchBusy=false;this._batchKey=null;clearEvidence(this);base.close.call(this);}
};
