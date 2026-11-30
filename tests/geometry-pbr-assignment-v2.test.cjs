'use strict';
const assert=require('node:assert/strict');
const {prepareAssignment,commitAssignment}=require('../dist/SplinePbrMaterialAssignment');
const ids=Array.from({length:5},(_,i)=>'12345678-1234-1234-1234-123456789ab'+i);
const base={ok:true,sceneUuid:'scene',componentUuid:'comp',componentIndex:2,
 groups:[{outputId:'other',slot:0},{outputId:'road',slot:1},{outputId:'road',slot:3}],
 slots:[ids[0],ids[1],ids[2],null],geometry:{positions:[1,2,3],uvs:[0,1]}};
const clone=o=>JSON.parse(JSON.stringify(o));
const plan=prepareAssignment(base,'road');assert.deepEqual(plan.indices,[1,2]);
assert.throws(()=>prepareAssignment({...base,slots:[ids[0],null,ids[2],null]},'road'),/explicit/);
assert.throws(()=>prepareAssignment(base,'missing'),/not rendered/);
assert.throws(()=>prepareAssignment({...base,groups:[base.groups[0],base.groups[0]]},'other'),/layout/);
function harness(){
 let s=clone(base),calls=[],snapshots=0,failAt=-1,ignoreAt=-1,failSnapshot=false,stale=false;
 return {get state(){return s;},calls,get snapshots(){return snapshots;},fail(i){failAt=i;},ignore(i){ignoreAt=i;},rejectSnapshot(){failSnapshot=true;},stale(){stale=true;},
  adapter:{read:async()=>clone(s),assertCurrent(){if(stale)throw Error('selection changed');},
   async write(i,v){calls.push([i,v]);if(i===ignoreAt&&v===ids[4])return;s.slots[i]=v;if(i===failAt&&v===ids[4])throw Error('write failed after mutation');},
   async snapshot(){snapshots++;return !failSnapshot;}}};
}
(async()=>{
 let h=harness();const result=await commitAssignment(plan,ids[4],h.adapter);
 assert.deepEqual(h.state.slots,[ids[0],ids[4],ids[4],null]);assert.equal(h.snapshots,1);assert.equal(result.count,2);
 h=harness();h.fail(2);await assert.rejects(commitAssignment(plan,ids[4],h.adapter),/restored/);assert.deepEqual(h.state,base);assert.equal(h.snapshots,0);
 h=harness();h.ignore(2);await assert.rejects(commitAssignment(plan,ids[4],h.adapter),/mismatch|changed/);assert.deepEqual(h.state,base);assert.equal(h.snapshots,0);
 h=harness();h.rejectSnapshot();await assert.rejects(commitAssignment(plan,ids[4],h.adapter),/history may be uncertain/);assert.deepEqual(h.state,base);assert.equal(h.snapshots,1);
 h=harness();h.state.geometry.uvs[1]=.5;await assert.rejects(commitAssignment(plan,ids[4],h.adapter),/changed/);assert.equal(h.calls.length,0);
 h=harness();h.state.componentUuid='replacement';await assert.rejects(commitAssignment(plan,ids[4],h.adapter),/changed/);assert.equal(h.calls.length,0);
 h=harness();h.stale();await assert.rejects(commitAssignment(plan,ids[4],h.adapter),/selection changed/);assert.equal(h.calls.length,0);
 h=harness();h.state.slots[1]=ids[4];h.state.slots[2]=ids[4];
 const noChange=await commitAssignment(prepareAssignment(h.state,'road'),ids[4],h.adapter);assert.equal(noChange.changed,false);assert.equal(h.snapshots,0);
 // Persistent history and per-slot restoration across a simulated reload.
 const {prepareRecordedAssignment,commitRecordedAssignment,prepareMaterialSwitch,commitMaterialSwitch}=require('../dist/SplinePbrMaterialAssignment');
 let s={...clone(base),history:''},writes=0,snapshots=0,failHistory=false;
 const adapter={read:async()=>clone(s),assertCurrent(){},write:async(i,v)=>{writes++;s.slots[i]=v;},
  writeHistory:async v=>{s.history=v;if(failHistory&&v!=='')throw Error('history write failed');},snapshot:async()=>{snapshots++;return true;}};
 await commitRecordedAssignment(prepareRecordedAssignment(s,'road'),ids[4],adapter);
 assert.equal(s.slots[0],ids[0]);assert.equal(s.slots[1],ids[4]);assert.equal(s.slots[2],ids[4]);
 const saved=JSON.stringify(s);s=JSON.parse(saved);
 assert.throws(()=>prepareRecordedAssignment(s,'road'),/Restore Original/);
 await commitMaterialSwitch(prepareMaterialSwitch(s,'road','original'),adapter);
 assert.deepEqual(s.slots,base.slots);assert(s.history);
 await commitMaterialSwitch(prepareMaterialSwitch(s,'road','baked'),adapter);
 assert.equal(JSON.stringify(s),saved);assert.equal(snapshots,3);
 s.slots[1]=ids[3];assert.throws(()=>prepareMaterialSwitch(s,'road','original'),/independently/);s=JSON.parse(saved);
 s.geometry.uvs[1]=.5;await commitMaterialSwitch(prepareMaterialSwitch(s,'road','original'),adapter);
 assert.deepEqual(s.slots,base.slots);assert.throws(()=>prepareMaterialSwitch(s,'road','baked'),/Geometry changed/);
 await commitRecordedAssignment(prepareRecordedAssignment(s,'road'),ids[3],adapter);
 assert.equal(s.slots[1],ids[3]);
 const beforeForget=s.slots.slice();
 await commitMaterialSwitch(prepareMaterialSwitch(s,'road','forget'),adapter);
 assert.equal(s.history,'');assert.deepEqual(s.slots,beforeForget);
 assert.throws(()=>prepareMaterialSwitch(s,'road','original'),/No saved/);
 s={...clone(base),history:''};failHistory=true;
 await assert.rejects(commitRecordedAssignment(prepareRecordedAssignment(s,'road'),ids[4],adapter),/restored/);
 assert.deepEqual(s.slots,base.slots);assert.equal(s.history,'');
 failHistory=false;
 // Records for two outputs remain independent even when one changes.
 s={...clone(base),history:''};
 await commitRecordedAssignment(prepareRecordedAssignment(s,'road'),ids[4],adapter);
 await commitRecordedAssignment(prepareRecordedAssignment(s,'other'),ids[3],adapter);
 assert.equal(JSON.parse(s.history).records.length,2);
 await commitMaterialSwitch(prepareMaterialSwitch(s,'road','original'),adapter);
 assert.deepEqual(s.slots,[ids[3],ids[1],ids[2],null]);
 await commitMaterialSwitch(prepareMaterialSwitch(s,'other','original'),adapter);
 assert.deepEqual(s.slots,base.slots);
 await commitMaterialSwitch(prepareMaterialSwitch(s,'road','forget'),adapter);
 assert.deepEqual(JSON.parse(s.history).records.map(r=>r.outputId),['other']);
 const template=JSON.parse(s.history).records[0];
 s.history=JSON.stringify({version:1,records:['a','b','c','d'].map(outputId=>({...template,outputId,groups:[{outputId,slot:0}]}))});
 assert.throws(()=>prepareRecordedAssignment(s,'road'),/history is full/);
 s.history='malformed';assert.throws(()=>prepareRecordedAssignment(s,'road'),/history/);
 const {inspectMaterialHistory,resolveMaterialHistoryAssets}=require('../dist/SplinePbrMaterialAssignment');
 s={...clone(base),history:''};
 const blank=inspectMaterialHistory(s,'road');assert.equal(blank.status,'unrecorded');assert.equal(blank.geometryMatches,null);
 assert.deepEqual(blank.slots.map(x=>[x.index,x.logicalSlot,x.current]),[[1,1,ids[1]],[2,3,ids[2]]]);
 await commitRecordedAssignment(prepareRecordedAssignment(s,'road'),ids[4],adapter);
 const beforeInspect=JSON.stringify(s),baked=inspectMaterialHistory(s,'road');
 assert.equal(baked.status,'baked');assert.equal(baked.geometryMatches,true);assert.equal(baked.allowed.original,true);
 assert.deepEqual(baked.slots.map(x=>[x.original,x.baked,x.current]),[[ids[1],ids[4],ids[4]],[ids[2],ids[4],ids[4]]]);
 let lookups=[];
 const resolved=await resolveMaterialHistoryAssets(baked,{assertCurrent(){},request:async(_,cmd,uuid)=>{
  assert.equal(cmd,'query-asset-info');lookups.push(uuid);
  if(uuid===ids[1])return {uuid,type:'cc.Material',name:'<unsafe>',url:'db://assets/source.mtl'};
  if(uuid===ids[2])return {uuid,type:'cc.Texture2D'};
  throw Error('AssetDB unavailable');
 }});
 assert.equal(lookups.length,3);assert.equal(new Set(lookups).size,3);
 assert.deepEqual(resolved.assets.map(a=>a.state),['available','unknown','missing']);
 assert.equal(JSON.stringify(s),beforeInspect);
 await assert.rejects(resolveMaterialHistoryAssets(baked,{assertCurrent(){throw Error('stale selection');},request:async()=>null}),/stale selection/);
 s.geometry.uvs[1]=.25;
 assert.equal(inspectMaterialHistory(s,'road').geometryMatches,false);
 await commitMaterialSwitch(prepareMaterialSwitch(s,'road','original'),adapter);
 const stale=inspectMaterialHistory(s,'road');assert.equal(stale.status,'original');assert.equal(stale.allowed.baked,false);
 s.slots[1]=ids[3];assert.equal(inspectMaterialHistory(s,'road').status,'reference-conflict');
 s.groups=[s.groups[1],s.groups[2],s.groups[0]];
 const conflict=inspectMaterialHistory(s,'road');assert.equal(conflict.status,'layout-conflict');assert(conflict.slots.every(x=>x.current===null));
 assert.equal(conflict.allowed.original,false);assert.equal(conflict.allowed.forget,true);
 s.history='invalid';assert.throws(()=>inspectMaterialHistory(s,'road'),/history/);
 const {compareSourceFingerprint}=require('../dist/SplinePbrMaterialAssignment');
 const fp={version:1,settingsDigest:'a'.repeat(64),pixelsDigest:'b'.repeat(64)};
 s={...clone(base),history:''};
 await commitRecordedAssignment(prepareRecordedAssignment(s,'road'),ids[4],adapter,fp);
 assert.deepEqual(inspectMaterialHistory(s,'road').sourceCheck.fingerprint,fp);
 await commitMaterialSwitch(prepareMaterialSwitch(s,'road','original'),adapter);
 const checked=prepareMaterialSwitch(s,'road','baked'),beforeCheck=JSON.stringify(s);
 await assert.rejects(commitMaterialSwitch(checked,adapter),/verification required/);
 const staleContent=compareSourceFingerprint(fp,{...fp,pixelsDigest:'c'.repeat(64)});
 assert.deepEqual(staleContent,{status:'stale',settingsMatch:true,pixelsMatch:false});
 await assert.rejects(commitMaterialSwitch(checked,{...adapter,checkSource:async()=>staleContent}),/content changed/);
 assert.equal(JSON.stringify(s),beforeCheck);
 await commitMaterialSwitch(checked,{...adapter,checkSource:async()=>compareSourceFingerprint(fp,fp)});
 assert.equal(inspectMaterialHistory(s,'road').status,'baked');
 await commitMaterialSwitch(prepareMaterialSwitch(s,'road','original'),adapter);
 assert.deepEqual(s.slots,base.slots);
 assert.equal(compareSourceFingerprint(null,fp).status,'unrecorded');
 await assert.rejects(commitRecordedAssignment(prepareRecordedAssignment(s,'road'),ids[3],adapter,{version:1}),/fingerprint/);
 console.log('PBR MATERIAL HISTORY INSPECTOR: read-only status, stale atlas, physical layout and asset lookup states.');
 console.log('PBR MATERIAL HISTORY: persistent refs, original/baked switch, geometry and conflict guards, record rollback.');
 console.log('PBR ASSIGNMENT V2 PASS: physical slots, stale guards, rollback, snapshot and no-op.');
})().catch(e=>{console.error(e);process.exitCode=1;});
