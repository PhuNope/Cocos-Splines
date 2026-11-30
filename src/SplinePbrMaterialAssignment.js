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
  outputId,groups,indices,slots:raw.slots.slice(),geometryDigest:digest(raw.geometry)};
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
 if(!plan||!UUID.test(materialUuid||'')||!adapter||['read','write','snapshot','assertCurrent'].some(k=>typeof adapter[k]!=='function'))
  throw Error('Invalid PBR assignment transaction.');
 const read=async()=>state(await adapter.read(),plan.outputId);
 const check=(actual,expected)=>{
  if(!sameLayout(actual,plan)||!same(actual.slots,expected))
   throw Error('Renderer layout or material references changed; assignment aborted.');
 };
 adapter.assertCurrent();check(await read(),plan.slots);adapter.assertCurrent();
 const expected=plan.slots.slice(),writes=plan.indices.filter(i=>expected[i]!==materialUuid),attempted=[];
 if(!writes.length)return {changed:false,count:0};
 let snapshotAttempted=false;
 try{
  for(const i of writes){
   adapter.assertCurrent();check(await read(),expected);adapter.assertCurrent();
   attempted.push(i);await adapter.write(i,materialUuid);expected[i]=materialUuid;
   check(await read(),expected);adapter.assertCurrent();
  }
  snapshotAttempted=true;
  const result=await adapter.snapshot();
  if(result===false||result?.ok===false)throw Error('Scene snapshot rejected.');
  return {changed:true,count:writes.length,snapshotRecorded:true};
 }catch(error){
  const failures=[];
  // Never overwrite a concurrent third-party change, or a replaced component.
  for(const i of attempted.reverse()){
   try{
    const actual=await read();
    if(!sameLayout(actual,plan))throw Error('Renderer identity/layout changed.');
    if(actual.slots[i]===plan.slots[i])continue;
    if(actual.slots[i]!==materialUuid)throw Error('Material was changed independently.');
    await adapter.write(i,plan.slots[i]);
    const verified=await read();
    if(!sameLayout(verified,plan)||verified.slots[i]!==plan.slots[i])throw Error('Rollback verification failed.');
   }catch(e){failures.push('ABCD'[i]+': '+String(e?.message||e));}
  }
  throw Error(String(error?.message||error)+(failures.length?'; rollback incomplete: '+failures.join(', '):'; attempted writes restored.')+
   (snapshotAttempted?' Scene history may be uncertain; inspect native Undo before retrying.':''));
 }
}
module.exports={prepareAssignment,commitAssignment,digest};
