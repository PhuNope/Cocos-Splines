'use strict';
// Bounded, detached static simulation evidence. No Scene/Editor calls here.
const {formatPlacementSummary}=require('./contributions/inspector/common');
const SCHEMA='cocos-splines/population-batch-evidence/v1',MAX_BYTES=8*1024*1024;
const REASONS=['accepted','surface','collider','peer','exclusion','density','spacing'];
const check=(v,msg)=>{if(!v)throw Error(msg);};
const count=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const string=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max;
const plain=(v,max)=>string(v,max)&&! /[\u0000-\u001f\u007f]/.test(v);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function identity(x){
 check(x&&plain(x.uuid,128)&&typeof x.name==='string'&&x.name.length<=120,'Invalid batch member identity.');
 return {uuid:x.uuid,name:x.name};
}
function normalizeSummary(s){
 check(s&&Array.isArray(s.rows)&&Array.isArray(s.skipped)&&s.rows.length+s.skipped.length+(s.failed?1:0)<=64,
  'Invalid batch evidence summary.');
 const seen=new Set(),inputs=new Set(),completed=new Map();
 const unique=x=>{const id=identity(x);check(!seen.has(id.uuid),'Duplicate batch member.');seen.add(id.uuid);return id;};
 let last=null,total=0,accepted=0;
 const rows=Array.from(s.rows,r=>{
  const id=unique(r);
  check(count(r.priority,32767)&&count(r.inputIndex,63)&&!inputs.has(r.inputIndex)&&
   (!last||r.priority>last.priority||r.priority===last.priority&&r.inputIndex>last.inputIndex)&&
   ['ordinary','graph'].includes(r.mode)&&Array.isArray(r.internalPeers)&&Array.isArray(r.externalPeers)&&
   r.internalPeers.length+r.externalPeers.length<=16&&count(r.internalOccupantCount,32768)&&count(r.externalOccupantCount,32768)&&
   ['publishesRoot','spawnOnStart','rebuildOnChange'].every(k=>typeof r[k]==='boolean'),'Invalid batch evidence row.');
  last=r;inputs.add(r.inputIndex);
  const stats=r.summary;
  formatPlacementSummary(stats);
  check(Array.isArray(stats.prefabVariants)&&(r.mode==='graph')===Array.isArray(stats.graphStages),
   'Missing batch variant or stage evidence.');
  const indices=r.acceptedIndices;
  check(Array.isArray(indices)&&indices.length===stats.accepted&&Array.from(indices).every((n,i)=>count(n,2047)&&(i===0||n>indices[i-1]))&&
   equal(r.acceptedExamples,indices.slice(0,3)),'Invalid batch accepted indices.');
  const samples=new Set(indices);
  const examples={};
  for(const reason of REASONS.slice(1)){
   const list=stats.examples[reason];
   check(list.length===Math.min(3,stats.byReason[reason])&&Array.from(list).every((n,i)=>count(n,2047)&&(i===0||n>list[i-1])&&!samples.has(n)),
    'Invalid batch rejection examples.');
   for(const n of list)samples.add(n);
   examples[reason]=list.slice();
  }
  const peers=new Set();
  const copyPeers=(list,internal)=>Array.from(list,x=>{
   const p=identity(x);
   check(p.uuid!==id.uuid&&!peers.has(p.uuid)&&(!internal||completed.has(p.uuid)),'Invalid batch peer identity/order.');
   peers.add(p.uuid);return p;
  });
  const internalPeers=copyPeers(r.internalPeers,true),externalPeers=copyPeers(r.externalPeers,false);
  check(internalPeers.reduce((n,p)=>n+completed.get(p.uuid).summary.accepted,0)===r.internalOccupantCount,
   'Invalid batch internal occupant count.');
  const summary={total:stats.total,accepted:stats.accepted,rejected:stats.rejected,
   byReason:Object.fromEntries(REASONS.map(k=>[k,stats.byReason[k]])),examples,
   prefabVariants:Array.from(stats.prefabVariants,v=>({slot:v.slot,accepted:v.accepted}))};
  if(r.mode==='graph')summary.graphStages=Array.from(stats.graphStages,g=>({id:g.id,type:g.type,input:g.input,output:g.output,rejected:g.rejected,examples:g.examples.slice()}));
  const row={...id,priority:r.priority,inputIndex:r.inputIndex,mode:r.mode,internalPeers,externalPeers,
   internalOccupantCount:r.internalOccupantCount,externalOccupantCount:r.externalOccupantCount,publishesRoot:r.publishesRoot,
   spawnOnStart:r.spawnOnStart,rebuildOnChange:r.rebuildOnChange,acceptedExamples:indices.slice(0,3),acceptedIndices:indices.slice(),summary};
  total+=stats.total;accepted+=stats.accepted;completed.set(id.uuid,row);return row;
 });
 const failed=s.failed===null?null:unique(s.failed),skipped=Array.from(s.skipped,unique);
 check(total===s.total&&accepted===s.accepted&&s.rejected===total-accepted&&
  (failed?string(s.error,500):s.error===null&&skipped.length===0),'Invalid batch evidence totals or partial state.');
 for(const r of rows)for(const p of r.externalPeers)check(!seen.has(p.uuid),'External peer is also a batch member.');
 return {rows,total,accepted,rejected:total-accepted,failed,error:s.error,skipped};
}
function makeBatchEvidence(s,capture){
 check(capture&&plain(capture.nodeUuid,128)&&plain(capture.pluginVersion,64)&&
  (capture.buildSha===null||typeof capture.buildSha==='string'&&/^[a-f0-9]{40}$/.test(capture.buildSha))&&
  typeof capture.capturedAt==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(capture.capturedAt)&&
  Number.isFinite(Date.parse(capture.capturedAt))&&new Date(capture.capturedAt).toISOString()===capture.capturedAt,'Invalid batch evidence metadata.');
 const summary=normalizeSummary(s);
 return {schema:SCHEMA,capture:{nodeUuid:capture.nodeUuid,pluginVersion:capture.pluginVersion,buildSha:capture.buildSha,capturedAt:capture.capturedAt},
  status:summary.failed?'PARTIAL_SIMULATION':'COMPLETE_SIMULATION',nativeAcceptance:'NOT_CERTIFIED',summary};
}
function serializeBatchEvidence(s,capture){
 const json=JSON.stringify(makeBatchEvidence(s,capture));
 check(Buffer.byteLength(json,'utf8')<=MAX_BYTES,'Batch evidence exceeds size budget.');
 return json;
}
function parseBatchEvidence(raw){
 check(typeof raw==='string'&&Buffer.byteLength(raw,'utf8')<=MAX_BYTES,'Batch evidence exceeds size budget.');
 const parsed=JSON.parse(raw);
 check(parsed?.schema===SCHEMA&&parsed.nativeAcceptance==='NOT_CERTIFIED','Invalid batch evidence schema.');
 const normalized=makeBatchEvidence(parsed.summary,parsed.capture);
 check(parsed.status===normalized.status,'Invalid batch evidence status.');
 return normalized;
}
/** Compare observations only, not scene equivalence. A partial report has
 * no complete outcome: missing members are unobserved, not removed. */
function compareBatchEvidence(before,after){
 const a=makeBatchEvidence(before.summary,before.capture),b=makeBatchEvidence(after.summary,after.capture);
 check(a.capture.nodeUuid===b.capture.nodeUuid,'Different batch controller UUIDs.');
 const partial=!!(a.summary.failed||b.summary.failed);
 const am=new Map(a.summary.rows.map(r=>[r.uuid,r])),bm=new Map(b.summary.rows.map(r=>[r.uuid,r]));
 const rows=[];
 for(const [uuid,x] of am){
  const y=bm.get(uuid);if(!y)continue;
  const old=new Set(x.acceptedIndices),next=new Set(y.acceptedIndices);
  const changedFields=['name','priority','inputIndex','mode','internalPeers','externalPeers','internalOccupantCount','externalOccupantCount',
   'publishesRoot','spawnOnStart','rebuildOnChange','summary','acceptedIndices'].filter(k=>!equal(x[k],y[k]));
  rows.push({uuid,beforeName:x.name,afterName:y.name,changedFields,
   acceptedDelta:y.summary.accepted-x.summary.accepted,
   addedAcceptedIndices:y.acceptedIndices.filter(i=>!old.has(i)),removedAcceptedIndices:x.acceptedIndices.filter(i=>!next.has(i))});
 }
 const onlyBefore=[...am.keys()].filter(k=>!bm.has(k)),onlyAfter=[...bm.keys()].filter(k=>!am.has(k));
 const changed=onlyBefore.length>0||onlyAfter.length>0||rows.some(r=>r.changedFields.length>0)||
  !equal(a.summary.rows.map(r=>r.uuid),b.summary.rows.map(r=>r.uuid));
 return {schema:'cocos-splines/population-batch-comparison/v1',before:a.capture,after:b.capture,
  status:partial?'PARTIAL_NOT_COMPARABLE':changed?'OBSERVED_DIFFERENCES':'OBSERVED_MATCH',
  nativeAcceptance:'NOT_CERTIFIED',scope:'Reported static simulation only; inputs, prefab asset identity, positions and native execution not attested.',
  totals:partial?null:{total:b.summary.total-a.summary.total,accepted:b.summary.accepted-a.summary.accepted,rejected:b.summary.rejected-a.summary.rejected},
  onlyBefore,onlyAfter,rows,beforeFailure:a.summary.failed,afterFailure:b.summary.failed};
}
module.exports={MAX_BYTES,normalizeSummary,makeBatchEvidence,serializeBatchEvidence,parseBatchEvidence,compareBatchEvidence};
