'use strict';
/** Native Scene assignment transaction; never edits asset files.
 * Strictly explicit source overrides make rollback independent of automatic
 * imported-material/fallback binding and preserve unrelated physical slots. */
const crypto=require('node:crypto');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:@[0-9a-f]{5,32})?$/i;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=128;
const digest=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function state(raw,outputId){
 if(!raw?.ok)throw Error(raw?.error||'Cannot read PBR assignment state.');
 if(!id(raw.sceneUuid)||!id(raw.componentUuid)||!Number.isInteger(raw.componentIndex)||raw.componentIndex<0||raw.componentIndex>1024||
    !Array.isArray(raw.groups)||raw.groups.length<1||raw.groups.length>4||!Array.isArray(raw.slots)||raw.slots.length!==4||
    Array.from(raw.slots).some(v=>v!==null&&typeof v!=='string')||!raw.geometry)
  throw Error('Invalid PBR assignment state.');
 const seen=new Set(),indices=[];
 const groups=Array.from(raw.groups,(g,i)=>{
  if(!g||typeof g.outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(g.outputId)||
     !Number.isInteger(g.slot)||g.slot<0||g.slot>3||seen.has(g.outputId+':'+g.slot))throw Error('Invalid physical material layout.');
  seen.add(g.outputId+':'+g.slot);if(g.outputId===outputId)indices.push(i);
  return {outputId:g.outputId,slot:g.slot};
 });
 if(!indices.length)throw Error('Selected output is not rendered.');
 return {sceneUuid:raw.sceneUuid,componentUuid:raw.componentUuid,componentIndex:raw.componentIndex,
  outputId,groups,indices,slots:raw.slots.slice(),geometryDigest:digest(raw.geometry),history:raw.history??''};
}
function prepareAssignment(raw,outputId){
 const s=state(raw,outputId);
 if(s.indices.some(i=>!UUID.test(s.slots[i]||'')))
  throw Error('Assign explicit saved source Material assets to every target physical slot before Bake + Assign.');
 return s;
}
function sameLayout(a,b){
 return a.sceneUuid===b.sceneUuid&&a.componentUuid===b.componentUuid&&a.componentIndex===b.componentIndex&&
  a.geometryDigest===b.geometryDigest&&same(a.groups,b.groups);
}
async function commitAssignment(plan,materialUuid,adapter){
 if(!UUID.test(materialUuid||''))throw Error('Invalid material UUID.');
 const slots=plan.slots.slice();for(const i of plan.indices)slots[i]=materialUuid;
 return commitMaterialState(plan,slots,plan.history,adapter);
}
async function commitMaterialState(plan,target,nextHistory,adapter){
 if(!plan||!Array.isArray(target)||target.length!==4||!adapter||['read','write','snapshot','assertCurrent'].some(k=>typeof adapter[k]!=='function'))
  throw Error('Invalid PBR assignment transaction.');
 const changeHistory=nextHistory!==plan.history;
 if(changeHistory&&typeof adapter.writeHistory!=='function')throw Error('Missing serialized history writer.');
 if(target.some((v,i)=>v!==plan.slots[i]&&(!plan.indices.includes(i)||!UUID.test(v||''))))throw Error('Invalid target material references.');
 const read=async()=>state(await adapter.read(),plan.outputId);
 let expectedHistory=plan.history;
 const check=(actual,expected)=>{
  if(!sameLayout(actual,plan)||!same(actual.slots,expected)||actual.history!==expectedHistory)
   throw Error('Renderer layout or material references changed; assignment aborted.');
 };
 adapter.assertCurrent();check(await read(),plan.slots);adapter.assertCurrent();
 const expected=plan.slots.slice(),writes=plan.indices.filter(i=>expected[i]!==target[i]),attempted=[];
 if(!writes.length&&!changeHistory)return {changed:false,count:0};
 let snapshotAttempted=false,historyAttempted=false;
 try{
  for(const i of writes){
   adapter.assertCurrent();check(await read(),expected);adapter.assertCurrent();
   attempted.push(i);await adapter.write(i,target[i]);expected[i]=target[i];
   check(await read(),expected);adapter.assertCurrent();
  }
  if(changeHistory){
   adapter.assertCurrent();check(await read(),expected);adapter.assertCurrent();
   historyAttempted=true;await adapter.writeHistory(nextHistory);expectedHistory=nextHistory;
   check(await read(),expected);adapter.assertCurrent();
  }
  snapshotAttempted=true;
  const result=await adapter.snapshot();
  if(result===false||result?.ok===false)throw Error('Scene snapshot rejected.');
  return {changed:true,count:writes.length,snapshotRecorded:true};
 }catch(error){
  const failures=[];
  if(historyAttempted)try{
   const actual=await read();
   if(!sameLayout(actual,plan))throw Error('Renderer identity/layout changed.');
   if(actual.history!==plan.history){
    if(actual.history!==nextHistory)throw Error('History changed independently.');
    await adapter.writeHistory(plan.history);
    const verified=await read();if(!sameLayout(verified,plan)||verified.history!==plan.history)throw Error('History rollback verification failed.');
   }
  }catch(e){failures.push('history: '+String(e?.message||e));}
  // Never overwrite a concurrent third-party change, or a replaced component.
  for(const i of attempted.reverse()){
   try{
    const actual=await read();
    if(!sameLayout(actual,plan))throw Error('Renderer identity/layout changed.');
    if(actual.slots[i]===plan.slots[i])continue;
    if(actual.slots[i]!==target[i])throw Error('Material was changed independently.');
    await adapter.write(i,plan.slots[i]);
    const verified=await read();
    if(!sameLayout(verified,plan)||verified.slots[i]!==plan.slots[i])throw Error('Rollback verification failed.');
   }catch(e){failures.push('ABCD'[i]+': '+String(e?.message||e));}
  }
  throw Error(String(error?.message||error)+(failures.length?'; rollback incomplete: '+failures.join(', '):'; attempted writes restored.')+
   (snapshotAttempted?' Scene history may be uncertain; inspect native Undo before retrying.':''));
 }
}
// Bounded versioned records stored as one hidden serialized string. Never
// trust edited Scene JSON; validate before use, including physical group IDs.
function validSourceFingerprint(v){
 return !!v&&v.version===1&&typeof v.settingsDigest==='string'&&/^[0-9a-f]{64}$/.test(v.settingsDigest)&&
  typeof v.pixelsDigest==='string'&&/^[0-9a-f]{64}$/.test(v.pixelsDigest);
}
function compareSourceFingerprint(expected,current){
 if(!expected)return {status:'unrecorded'};
 if(!validSourceFingerprint(expected)||!validSourceFingerprint(current))throw Error('Invalid source content fingerprint.');
 const settingsMatch=expected.settingsDigest===current.settingsDigest,pixelsMatch=expected.pixelsDigest===current.pixelsDigest;
 return {status:settingsMatch&&pixelsMatch?'matched':'stale',settingsMatch,pixelsMatch};
}
function readHistory(value){
 if(value==='')return [];
 if(typeof value!=='string'||value.length>16384)throw Error('Invalid PBR material history.');
 let h;try{h=JSON.parse(value);}catch{throw Error('Invalid PBR material history JSON.');}
 const validOutput=id=>typeof id==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(id);
 if(h?.version!==1||!Array.isArray(h.records)||h.records.length>4)throw Error('Unsupported PBR material history.');
 const ids=new Set();
 for(const r of h.records){
  if(!r||!validOutput(r.outputId)||ids.has(r.outputId)||!UUID.test(r.baked||'')||
     typeof r.geometryDigest!=='string'||!/^[0-9a-f]{64}$/.test(r.geometryDigest)||
     (r.sourceFingerprint!==undefined&&!validSourceFingerprint(r.sourceFingerprint))||
     !Array.isArray(r.groups)||r.groups.length<1||r.groups.length>4||
     !Array.isArray(r.original)||r.original.length<1||r.original.length>4)
   throw Error('Invalid PBR material history record.');
  ids.add(r.outputId);
  const keys=new Set(),indices=[];
  for(let i=0;i<r.groups.length;i++){
   const g=r.groups[i];
   if(!g||!validOutput(g.outputId)||!Number.isInteger(g.slot)||g.slot<0||g.slot>3||keys.has(g.outputId+':'+g.slot))
    throw Error('Invalid recorded material layout.');
   keys.add(g.outputId+':'+g.slot);if(g.outputId===r.outputId)indices.push(i);
  }
  if(!indices.length||indices.length!==r.original.length||r.original.some((v,i)=>v?.index!==indices[i]||!UUID.test(v.uuid||'')))
   throw Error('Invalid recorded original material references.');
 }
 return h.records;
}
function encodeHistory(records){return records.length?JSON.stringify({version:1,records}):'';}
function requireOriginal(plan){
 const records=readHistory(plan.history),record=records.find(r=>r.outputId===plan.outputId);
 if(!record&&records.length>=4)throw Error('PBR material history is full; forget an existing record first.');
 if(record&&(!same(record.groups,plan.groups)||record.original.some(v=>plan.slots[v.index]!==v.uuid)))
  throw Error('Restore Original Materials or forget the previous record before Bake + Assign.');
 return records;
}
function prepareRecordedAssignment(raw,outputId){
 const plan=prepareAssignment(raw,outputId);requireOriginal(plan);return plan;
}
async function commitRecordedAssignment(plan,uuid,adapter,sourceFingerprint){
 if(sourceFingerprint!==undefined&&!validSourceFingerprint(sourceFingerprint))throw Error('Invalid source content fingerprint.');
 if(!UUID.test(uuid||''))throw Error('Invalid baked Material UUID.');
 const records=requireOriginal(plan),record={outputId:plan.outputId,groups:plan.groups,geometryDigest:plan.geometryDigest,
  original:plan.indices.map(index=>({index,uuid:plan.slots[index]})),baked:uuid,
  ...(sourceFingerprint?{sourceFingerprint:{...sourceFingerprint}}:{})};
 const next=encodeHistory([...records.filter(r=>r.outputId!==plan.outputId),record]);
 readHistory(next);
 const slots=plan.slots.slice();for(const i of plan.indices)slots[i]=uuid;
 return commitMaterialState(plan,slots,next,adapter);
}
function prepareMaterialSwitch(raw,outputId,action){
 if(!['original','baked','forget'].includes(action))throw Error('Invalid material history action.');
 const plan=state(raw,outputId),records=readHistory(plan.history),record=records.find(r=>r.outputId===outputId);
 if(!record)throw Error('No saved PBR material record for this output. Bake + Assign first.');
 if(action==='forget')return {plan,slots:plan.slots.slice(),history:encodeHistory(records.filter(r=>r!==record)),required:[]};
 if(!same(record.groups,plan.groups))throw Error('Material layout changed; refusing to restore references.');
 const original=record.original.every(v=>plan.slots[v.index]===v.uuid);
 const baked=record.original.every(v=>plan.slots[v.index]===record.baked);
 if(!original&&!baked)throw Error('Material references changed independently; refusing to overwrite.');
 // Original restoration remains safe when only geometry changes. Reapplying
 // a stale atlas is not safe, even if the material references still match.
 if(action==='baked'&&record.geometryDigest!==plan.geometryDigest)throw Error('Geometry changed since bake; bake again from Original Materials.');
 const slots=plan.slots.slice();
 for(const v of record.original)slots[v.index]=action==='original'?v.uuid:record.baked;
 return {plan,slots,history:plan.history,required:[...new Set(record.original.map(v=>slots[v.index]))],
  ...(action==='baked'?{sourceCheck:{original:record.original,fingerprint:record.sourceFingerprint??null}}:{})};
}
async function commitMaterialSwitch(change,adapter){
 if(change.sourceCheck?.fingerprint){
  if(typeof adapter.checkSource!=='function')throw Error('Source content verification required before reapplying baked atlas.');
  adapter.assertCurrent();const result=await adapter.checkSource(change.sourceCheck);adapter.assertCurrent();
  if(result?.status!=='matched')throw Error('Original PBR material or texture content changed or could not be verified; bake again from Original Materials.');
 }
 return commitMaterialState(change.plan,change.slots,change.history,adapter);
}
/** Read-only inspection. Keep it independent of write transaction state;
 * all actions still revalidate their own fresh plan. */
function inspectMaterialHistory(raw,outputId){
 const plan=state(raw,outputId),records=readHistory(plan.history),record=records.find(r=>r.outputId===outputId);
 const layoutMatches=!!record&&same(record.groups,plan.groups);
 const original=layoutMatches&&record.original.every(v=>plan.slots[v.index]===v.uuid);
 const baked=layoutMatches&&record.original.every(v=>plan.slots[v.index]===record.baked);
 const geometryMatches=record?record.geometryDigest===plan.geometryDigest:null;
 const status=!record?'unrecorded':!layoutMatches?'layout-conflict':original&&baked?'original-and-baked':original?'original':baked?'baked':'reference-conflict';
 // On layout conflict display old recorded slot identity separately; never
 // label a different output's currently occupied physical slot as its own.
 const slots=record?record.original.map(v=>({index:v.index,logicalSlot:record.groups[v.index].slot,
  original:v.uuid,baked:record.baked,current:layoutMatches?plan.slots[v.index]:null})):
  plan.indices.map(index=>({index,logicalSlot:plan.groups[index].slot,original:null,baked:null,current:plan.slots[index]}));
 return {outputId,status,recordCount:records.length,recordedOutputs:records.map(r=>r.outputId),
  geometryMatches,layoutMatches:record?layoutMatches:null,slots,
  sourceCheck:record&&layoutMatches?{original:record.original,fingerprint:record.sourceFingerprint??null}:null,
  allowed:{original:!!(record&&layoutMatches&&(original||baked)&&!original),
   baked:!!(record&&layoutMatches&&(original||baked)&&!baked&&geometryMatches),
   forget:!!record}};
}
/** Query only bounded, unique recorded/current Material UUIDs. Distinguish
 * missing/wrong type from an AssetDB request failure. Never trust HTML names. */
async function resolveMaterialHistoryAssets(report,{request,assertCurrent}){
 const ids=[...new Set(report.slots.flatMap(s=>[s.original,s.baked,s.current]).filter(v=>UUID.test(v||'')))];
 const assets=[];
 for(const uuid of ids){
  assertCurrent();
  let info;
  try{info=await request('asset-db','query-asset-info',uuid);}
  catch{assertCurrent();assets.push({uuid,state:'unknown'});continue;}
  assertCurrent();
  if(info?.uuid!==uuid||info.type!=='cc.Material'){assets.push({uuid,state:'missing'});continue;}
  assets.push({uuid,state:'available',name:typeof info.name==='string'?info.name.slice(0,256):uuid,
   url:typeof info.url==='string'?info.url.slice(0,1024):''});
 }
 return {...report,assets};
}
module.exports={prepareAssignment,commitAssignment,prepareRecordedAssignment,commitRecordedAssignment,prepareMaterialSwitch,commitMaterialSwitch,inspectMaterialHistory,resolveMaterialHistoryAssets,compareSourceFingerprint,digest};
