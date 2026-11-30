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
 console.log('PBR ASSIGNMENT V2 PASS: physical slots, stale guards, rollback, snapshot and no-op.');
})().catch(e=>{console.error(e);process.exitCode=1;});
