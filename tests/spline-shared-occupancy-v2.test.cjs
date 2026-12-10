'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'shared-occupancy-v2-'));
try{
 cp.execFileSync('tsc',['-p',root+'/tsconfig.runtime.json','--noEmit','false','--outDir',tmp],{stdio:'pipe'});
 const {filterSharedOccupancy}=require(tmp+'/Core/SplineSharedOccupancyMath.js');
 const pos=(x=0)=>({x,y:0,z:0});
 const candidates=[0,2,4,6,8,10].map((x,index)=>({index,progress:index/5,position:pos(x),radius:.5}));
 const peers=[{position:pos(0),radius:1},{position:pos(10),radius:1}];
 assert.deepEqual(filterSharedOccupancy(candidates,peers,.5).map(x=>x.index),[2,3]);
 assert.deepEqual(filterSharedOccupancy(candidates,[],.5).map(x=>x.index),[0,1,2,3,4,5]);
 assert.deepEqual(filterSharedOccupancy([{index:0,progress:0,position:pos(-.0001),radius:0},
   {index:1,progress:1,position:pos(.0001),radius:0}],
   [{position:pos(0),radius:0}],.00011),[]);
 assert.deepEqual(filterSharedOccupancy([{index:0,progress:0,position:pos(4),radius:0}],
   [{position:pos(0),radius:0}],0).map(x=>x.index),[0]);
 for(const args of [
   [candidates,[{position:pos(),radius:-1}],0],
   [candidates,[{position:pos(NaN),radius:1}],0],
   [[{index:0,progress:0,position:pos(NaN),radius:0}],[],0],
   [[{index:0,progress:0,position:pos(),radius:-1}],[],0],
   [[candidates[0],candidates[0]],[],0],
   [candidates,[],NaN],[candidates,[],10001],
   [Array.from({length:2049},(_,index)=>({index,progress:0,position:pos(index),radius:0})),[],0],
   [candidates,Array(32769).fill(peers[0]),0],
 ])assert.throws(()=>filterSharedOccupancy(...args));
 const before=JSON.stringify({candidates,peers});
 filterSharedOccupancy(candidates,peers,.5);
 assert.equal(JSON.stringify({candidates,peers}),before,'Pure core must be read-only');

 // Frozen grid parity and independent exhaustive sphere oracle for valid inputs.
 const {referenceSharedOccupancy}=require('./fixtures/shared-occupancy-reference.cjs');
 const brute=(cs,os,clearance)=>cs.filter(c=>!os.some(o=>{
  const x=c.position.x-o.position.x,y=c.position.y-o.position.y,z=c.position.z-o.position.z,r=clearance+c.radius+o.radius;
  return x*x+y*y+z*z<=r*r;
 }));
 const parity=(cs,os,clearance)=>{
  const input=JSON.stringify([cs,os]);
  const actual=filterSharedOccupancy(cs,os,clearance),expected=referenceSharedOccupancy(cs,os,clearance);
  assert.deepEqual(actual,expected);assert.deepEqual(actual,brute(cs,os,clearance));
  actual.forEach((item,i)=>assert.equal(item,expected[i]));
  assert.equal(JSON.stringify([cs,os]),input);
 };
 let rng=0xced1f00d;
 const random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
 for(let pass=0;pass<180;pass++){
  const extent=[.001,.02,2,200,1e6][pass%5],clearance=[0,.0001,.25,4,10000][pass%5];
  const center=()=>({x:(random()*2-1)*extent,y:(random()*2-1)*extent,z:(random()*2-1)*extent});
  const radius=()=>pass%3===0?0:Math.min(100,random()*extent);
  const cs=Array.from({length:48},(_,i)=>({index:i*2,progress:i/47,position:center(),radius:radius()}));
  const os=Array.from({length:64},()=>({position:center(),radius:radius()}));
  if(pass%2===0)os.push({position:{...cs[0].position},radius:0});
  parity(cs,os,clearance);
 }
 const boundaryCandidates=[-2,-1,-.001,0,.001,1,2,1e7,-1e7].map((x,index)=>({index,progress:index/8,position:pos(x),radius:0}));
 parity(boundaryCandidates,[{position:pos(0),radius:0},{position:pos(1e7),radius:0},{position:pos(-1e7),radius:0}],0);
 parity(boundaryCandidates,[{position:pos(0),radius:1}],0);
 const denseCandidates=Array.from({length:2048},(_,index)=>({index,progress:index/2047,position:{x:index*.01,y:0,z:0},radius:.1}));
 const manyPeers=Array.from({length:32768},(_,i)=>({position:{x:i%64,y:100+Math.floor(i/64),z:-100},radius:.1}));
 // Full-cap sparse input: old-grid parity, avoid 67M brute-force checks in the suite.
 assert.deepEqual(filterSharedOccupancy(denseCandidates,manyPeers,.25),referenceSharedOccupancy(denseCandidates,manyPeers,.25));
 parity(denseCandidates.slice(0,64),Array.from({length:512},(_,i)=>({position:pos(i*.0001),radius:.001})),0);

 class Vec3 {
  constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}
  clone(){return new Vec3(this.x,this.y,this.z);}
  set(x,y,z){if(x&&typeof x==='object')return this.set(x.x,x.y,x.z);Object.assign(this,{x,y,z});return this;}
  static add(o,a,b){return o.set(a.x+b.x,a.y+b.y,a.z+b.z);}
  static transformQuat(o,a){return o.set(a);}
 }
 class Quat {static multiply(o){return o;}static fromEuler(o){return o;}}
 class Node {
  constructor(name='node'){this.name=name;this.uuid=name;this.parent=null;this.children=[];
    this.components=[];this.isValid=true;this.activeInHierarchy=true;this.scale=new Vec3(1,1,1);
    this.worldPosition=new Vec3();this.worldRotation=new Quat();
    this.worldMatrix={m00:1,m01:0,m02:0,m04:0,m05:1,m06:0,m08:0,m09:0,m10:1};}
  getComponent(c){return this.components.find(x=>x instanceof c)||null;}
  setParent(p){this.removeFromParent();this.parent=p;if(p)p.children.push(this);}
  removeFromParent(){if(!this.parent)return;const a=this.parent.children,i=a.indexOf(this);if(i>=0)a.splice(i,1);this.parent=null;}
  setWorldPosition(p){this.worldPosition=p.clone();}
  setWorldRotation(q){this.worldRotation=q;}
  setScale(s){this.scale=s.clone();}
  destroy(){this.isValid=false;}
 }
 class Component{constructor(){this.node=new Node();this.enabled=true;}}
 let instantiateCalls=0,failAt=-1;
 const env={EDITOR_NOT_IN_PREVIEW:false};
 const cc={_decorator:{ccclass:()=>c=>c,property:()=>{},menu:()=>c=>c},Component,Node,Vec3,Quat,
   Prefab:class{},Enum:x=>x,Collider:class{},
   instantiate:()=>{if(++instantiateCalls===failAt)throw Error('synthetic instantiate failure');return new Node('Instance');}};
 const previousLoad=Module._load;
 Module._load=function(name,parent,isMain){
  if(name==='cc')return cc;
  if(name==='cc/env')return env;
  if(name==='../Core/SplineContainer')return {SplineContainer:class SplineContainer{}};
  if(name==='./SplineModifiers')return {SplineModifiers:class SplineModifiers{}};
  if(name==='./SplineNoise')return {SplineNoise:class SplineNoise{}};
  if(name==='./SplineInstantiate')return {InstantiateMethod:{Count:0,Distance:1}};
  return previousLoad.call(this,name,parent,isMain);
 };
 try {
  const {SplineObjectController}=require(tmp+'/Components/SplineObjectController.js');
  const scene=new Node('Scene'),other=new Node('Other');
  const peer=new SplineObjectController(),child=new SplineObjectController();
  peer.node=new Node('P');child.node=new Node('C');
  peer.node.components=[peer];child.node.components=[child];
  peer.node.setParent(scene);child.node.setParent(scene);
  const spline={count:2,closed:false,length:10,node:new Node('Spline'),getRevision:()=>1,
    evaluateWorldPosition:t=>new Vec3(t*10,0,0),evaluateRotation:()=>new Quat()};
  peer.spline=spline;child.spline=spline;peer.prefabs=[{}];child.prefabs=[{}];
  peer.count=2;child.count=6;peer.alignToSpline=false;child.alignToSpline=false;
  peer.occupancyPriority=0;peer.sharedOccupancyRadius=1;
  child.occupancyPriority=1;child.sharedOccupancyRadius=.5;child.peerOccupancyClearance=.5;
  child.avoidPeerPopulation=true;child.occupancyPeerNodes=[peer.node];
  assert.equal(peer.respawn(),2);
  const source=peer.spawnedRoot.children.slice();
  assert.equal(child.respawn(),2);
  assert.deepEqual(child.spawnedRoot.children.map(x=>x.name),['Spline Object 002','Spline Object 003']);
  assert.deepEqual(peer.spawnedRoot.children,source,'Follower must not mutate existing owner');
  const previous=child.spawnedRoot.children.slice();
  const reject=()=>{
    assert.throws(()=>child.respawn());
    assert.deepEqual(child.spawnedRoot.children,previous);
    assert(previous.every(n=>n.isValid),'Preflight errors preserve follower nodes');
  };
  child.occupancyPriority=0;reject();child.occupancyPriority=1;
  child.occupancyPeerNodes=[child.node];reject();
  child.occupancyPeerNodes=[peer.node,peer.node];reject();
  child.occupancyPeerNodes=[peer.node];peer.node.setParent(other);reject();peer.node.setParent(scene);
  peer.spawnedRoot.isValid=false;reject();peer.spawnedRoot.isValid=true;
  const oldSignature=child.signature();
  source[0].worldPosition.x=4;
  assert.notEqual(child.signature(),oldSignature);
  assert.equal(child.respawn(),1);
  assert.equal(child.spawnedRoot.children[0].name,'Spline Object 000');
  assert.deepEqual(peer.spawnedRoot.children,source);
  source[0].worldPosition.x=0;
  child.enablePopulationRules=true;child.minWorldSpacing=3;
  assert.equal(child.respawn(),1,'Peer occupied points filtered before World spacing');
  assert.equal(child.spawnedRoot.children[0].name,'Spline Object 002');
  child.enablePopulationRules=false;child.avoidPeerPopulation=false;
  assert.equal(child.respawn(),6,'Opt-out preserves 6 legacy candidates');
  const stableSignature=child.signature();
  peer.sharedOccupancyRadius=5;source[1].worldPosition.x=6;
  assert.equal(child.signature(),stableSignature,'Peer signature ignored while opted out');
  // Explicit runtime batch: included peers need not have spawned yet.
  const a=new SplineObjectController(),b=new SplineObjectController(),c=new SplineObjectController();
  for(const [i,x] of [a,b,c].entries()){
   x.node=new Node('Batch'+i);x.node.components=[x];x.node.setParent(scene);
   x.spline=spline;x.prefabs=[{}];x.count=i===0?2:6;x.alignToSpline=false;
   x.occupancyPriority=i;x.sharedOccupancyRadius=i===0?1:.5;
  }
  b.prefabs=[null,{},null,{}];b.usePrefabWeights=true;b.prefabWeights=[0,0,0,1];
  b.avoidPeerPopulation=true;b.occupancyPeerNodes=[a.node];b.peerOccupancyClearance=.5;
  c.avoidPeerPopulation=true;c.occupancyPeerNodes=[a.node,b.node];
  assert.equal(a.spawnedRoot,null);assert.equal(b.spawnedRoot,null);
  const plan=SplineObjectController.previewBatch([c,b,a]);
  assert.deepEqual(plan.map(x=>x.controller),[a,b,c]);
  assert.deepEqual(plan.map(x=>x.inputIndex),[2,1,0]);
  assert.deepEqual(plan.map(x=>x.internalPeers),[[],[a],[a,b]]);
  assert.deepEqual(plan.map(x=>x.externalOccupantCount),[0,0,0]);
  assert.equal(a.spawnedRoot,null);assert.equal(b.spawnedRoot,null);assert.equal(c.spawnedRoot,null);
  plan[1].internalPeers.length=0;plan.pop();
  assert.equal(SplineObjectController.previewBatch([c,b,a])[1].internalPeers.length,1);
  const preview=SplineObjectController.previewBatchPlacement([c,b,a]);
  assert.equal(preview.failed,null);assert.equal(preview.error,null);
  assert.deepEqual(preview.completed.map(x=>x.controller),[a,b,c]);
  assert.deepEqual(preview.completed.map(x=>x.acceptedIndices),[[0,1],[2,3],[1,4]]);
  assert.deepEqual(preview.completed.map(x=>x.internalOccupantCount),[0,2,4]);
  assert.deepEqual(preview.completed.map(x=>x.summary.byReason.peer),[0,4,4]);
  assert.equal(preview.total,14);assert.equal(preview.accepted,6);assert.equal(preview.rejected,8);
  assert.deepEqual(preview.completed.map(x=>x.summary.prefabVariants),[[{slot:0,accepted:2}],[{slot:3,accepted:2}],[{slot:0,accepted:2}]]);
  preview.completed[1].summary.prefabVariants[0].accepted=999;
  assert.deepEqual(SplineObjectController.previewBatchPlacement([c,b,a]).completed[1].summary.prefabVariants,[{slot:3,accepted:2}]);
  assert.equal(a.spawnedRoot,null);assert.equal(b.spawnedRoot,null);assert.equal(c.spawnedRoot,null);
  preview.completed[1].acceptedIndices.length=0;preview.completed[1].summary.byReason.peer=0;
  assert.equal(SplineObjectController.previewBatchPlacement([c,b,a]).completed[1].summary.byReason.peer,4);
  const firstBatch=SplineObjectController.respawnBatch([c,b,a]);
  assert.equal(firstBatch.failed,null);assert.equal(firstBatch.error,null);
  assert.deepEqual(firstBatch.completed.map(x=>x.controller),[a,b,c]);
  assert.deepEqual(firstBatch.completed.map(x=>x.count),[2,2,2]);
  assert.deepEqual(firstBatch.skipped,[]);
  const originalA=a.spawnedRoot.children.slice();
  // Stale generated children from an internal peer must not influence simulation.
  originalA[0].worldPosition.x=4;
  const refreshed=SplineObjectController.previewBatchPlacement([c,b,a]);
  assert.deepEqual(refreshed.completed.map(x=>x.acceptedIndices),[[0,1],[2,3],[1,4]]);
  assert.equal(originalA[0].worldPosition.x,4);originalA[0].worldPosition.x=0;
  assert.deepEqual([a,b,c].map(x=>x.spawnedRoot.children.map(n=>Number(n.name.slice(-3)))),
   refreshed.completed.map(x=>x.acceptedIndices));
  const fresh=new SplineObjectController();fresh.node=new Node('EmptyPublisher');fresh.node.components=[fresh];
  fresh.node.setParent(scene);fresh.spline=spline;fresh.prefabs=[{}];fresh.alignToSpline=false;
  fresh.enablePopulationRules=true;fresh.density=0;fresh.occupancyPriority=0;
  const originalPeers=b.occupancyPeerNodes;b.occupancyPeerNodes=[fresh.node];
  const empty=SplineObjectController.previewBatchPlacement([b,fresh,c]);
  // C still depends on external A and internal B. B cannot consume an uncreated root.
  assert.equal(empty.failed,b);assert.match(empty.error,/no valid generated root/);
  assert.deepEqual(empty.skipped,[c]);assert.equal(empty.completed[0].publishesRoot,false);
  assert.equal(fresh.spawnedRoot,null);
  fresh.useObjectPool=true;
  const pooledEmpty=SplineObjectController.previewBatchPlacement([b,fresh]);
  assert.equal(pooledEmpty.failed,null);assert.equal(pooledEmpty.completed[0].publishesRoot,true);
  assert.equal(pooledEmpty.completed[1].summary.accepted,6);assert.equal(fresh.spawnedRoot,null);
  assert.deepEqual(pooledEmpty.completed[0].summary.prefabVariants,[]);
  assert.deepEqual(pooledEmpty.completed[1].summary.prefabVariants,[{slot:3,accepted:6}]);
  fresh.poolCapacity=-1;
  const invalidPool=SplineObjectController.previewBatchPlacement([b,fresh]);
  assert.equal(invalidPool.failed,fresh);assert.deepEqual(invalidPool.skipped,[b]);
  b.occupancyPeerNodes=originalPeers;
  // Graph publishers use their evaluated diagnostics and published manual radius.
  const originalGraph=a.prepareGraphPlacement;a.usePopulationGraph=true;
  a.prepareGraphPlacement=()=>({diagnostics:[{index:0,progress:0,position:pos(4),radius:0,reason:'accepted'}],instances:[{index:0,prefabSlot:0}],stages:[]});
  const mixed=SplineObjectController.previewBatchPlacement([b,a]);
  assert.equal(mixed.failed,null);assert.equal(mixed.completed[0].mode,'graph');
  assert.deepEqual(mixed.completed[1].acceptedIndices,[0,4,5]);
  a.prepareGraphPlacement=originalGraph;a.usePopulationGraph=false;
  b.occupancyPeerNodes=[c.node];
  assert.throws(()=>SplineObjectController.respawnBatch([a,b,c]),/LOWER priority/);
  assert.throws(()=>SplineObjectController.previewBatch([a,b,c]),/LOWER priority/);
  assert.deepEqual(a.spawnedRoot.children,originalA);
  b.occupancyPeerNodes=[a.node];
  assert.throws(()=>SplineObjectController.respawnBatch([a,a]),/Duplicate/);
  assert.throws(()=>SplineObjectController.respawnBatch([a,,b]),/active controllers/);
  assert.throws(()=>SplineObjectController.respawnBatch([]),/1–64/);
  b.node.setParent(other);assert.throws(()=>SplineObjectController.respawnBatch([a,b]),/one Scene/);b.node.setParent(scene);
  const saved=a.spawnedRoot;a.spawnedRoot=null;
  assert.throws(()=>SplineObjectController.respawnBatch([b]),/already exist/);a.spawnedRoot=saved;
  const externalPlan=SplineObjectController.previewBatch([b]);
  assert.deepEqual(externalPlan[0].externalPeers,[a]);
  assert.equal(externalPlan[0].externalOccupantCount,2);
  assert.equal(externalPlan[0].internalPeers.length,0);
  const externalPlacement=SplineObjectController.previewBatchPlacement([b]);
  assert.equal(externalPlacement.completed[0].externalOccupantCount,2);
  assert.deepEqual(externalPlacement.completed[0].acceptedIndices,[2,3]);
  const savedX=originalA[0].worldPosition.x;originalA[0].worldPosition.x=NaN;
  assert.throws(()=>SplineObjectController.previewBatch([b]),/invalid World position/);
  assert.throws(()=>SplineObjectController.respawnBatch([b]),/invalid World position/);
  originalA[0].worldPosition.x=savedX;
  assert.equal(SplineObjectController.respawnBatch([b]).failed,null);
  assert.deepEqual(a.spawnedRoot.children,originalA,'External peer not respawned');
  const oldB=b.respawn,oldA=a.respawn;
  b.respawn=()=>{throw Error('synthetic spawn failure');};
  const partial=SplineObjectController.respawnBatch([c,b,a]);
  assert.deepEqual(partial.completed.map(x=>x.controller),[a]);
  assert.equal(partial.failed,b);assert.match(partial.error,/synthetic/);assert.deepEqual(partial.skipped,[c]);
  b.respawn=oldB;
  a.respawn=function(){assert.throws(()=>SplineObjectController.respawnBatch([a]),/already running/);b.occupancyPriority=3;return oldA.call(a);};
  const changed=SplineObjectController.respawnBatch([a,b]);
  assert.equal(changed.failed,b);assert.match(changed.error,/topology changed/);
  b.occupancyPriority=1;a.respawn=oldA;
  c.avoidPeerPopulation=false;c.occupancyPriority=0;
  assert.deepEqual(SplineObjectController.respawnBatch([c,a]).completed.map(x=>x.controller),[c,a]);
  assert.equal(SplineObjectController.respawnBatch([b,a]).failed,null,'Lease released after failure');
  const {SplinePopulationBatchController}=require(tmp+'/Components/SplinePopulationBatchController.js');
  const batch=new SplinePopulationBatchController();
  batch.node=new Node('BatchOwner');batch.node.setParent(scene);
  batch.controllers=[b,a];assert.equal(batch.runOnStart,false);assert.equal(batch.state,'idle');
  batch.start();assert.equal(batch.state,'idle','Default startup is opt-in');
  const componentPlan=batch.previewBatch();
  assert.deepEqual(componentPlan.map(x=>x.controller),[a,b]);
  assert.equal(componentPlan[0].spawnOnStart,true);
  assert.throws(()=>batch.previewBatch(true),/Disable Spawn On Start/);
  assert.equal(batch.state,'idle');assert.equal(batch.lastReport,null);assert.equal(batch.lastError,'');
  const report=batch.runBatch();assert.equal(batch.state,'completed');assert.equal(batch.lastError,'');
  assert.deepEqual(report.completed.map(x=>x.controller),[a,b]);
  batch.previewBatch();assert.equal(batch.state,'completed');assert.equal(batch.lastReport.completed.length,2);
  const batchPlacement=batch.previewBatchPlacement();
  assert.equal(batchPlacement.accepted,4);assert.equal(batch.state,'completed');
  assert.equal(batch.lastReport.completed.length,2);
  assert.throws(()=>batch.previewBatchPlacement(true),/Disable Spawn On Start/);
  assert.equal(batch.lastError,'');
  report.completed[0].count=999;report.completed.pop();
  assert.equal(batch.lastReport.completed[0].count,2);assert.equal(batch.lastReport.completed.length,2);
  const preserved=a.spawnedRoot.children.slice();
  batch.controllers=[a,a];assert.equal(batch.runBatch(),null);assert.equal(batch.state,'failed');
  assert.match(batch.lastError,/Duplicate/);assert.equal(batch.lastReport,null);
  assert.deepEqual(a.spawnedRoot.children,preserved);
  batch.controllers=[a,b];batch.node.setParent(other);
  assert.equal(batch.runBatch(),null);assert.match(batch.lastError,/same Scene/);batch.node.setParent(scene);
  batch.enabled=false;assert.equal(batch.runBatch(),null);assert.match(batch.lastError,/active/);batch.enabled=true;
  b.respawn=()=>{throw Error('component partial failure');};
  const partialReport=batch.runBatch();
  assert.equal(batch.state,'failed');assert.equal(partialReport.failed,b);assert.match(batch.lastError,/partial failure/);
  assert.deepEqual(batch.lastReport.completed.map(x=>x.controller),[a]);b.respawn=oldB;
  a.respawn=function(){assert.throws(()=>batch.runBatch(),/already running/);return oldA.call(a);};
  assert.equal(batch.runBatch().failed,null);a.respawn=oldA;
  const startup=new SplinePopulationBatchController();startup.node=batch.node;startup.controllers=[b,a];startup.runOnStart=true;
  a.spawnOnStart=false;b.spawnOnStart=false;
  startup.start();assert.equal(startup.state,'completed');const startupNodes=a.spawnedRoot.children.slice();
  startup.start();assert.deepEqual(a.spawnedRoot.children,startupNodes,'Start only runs once');
  const invalidStartup=new SplinePopulationBatchController();invalidStartup.node=batch.node;
  invalidStartup.controllers=[a,b];invalidStartup.runOnStart=true;b.spawnOnStart=true;
  invalidStartup.start();
  assert.equal(invalidStartup.state,'failed');assert.match(invalidStartup.lastError,/Disable Spawn On Start/);
  assert.deepEqual(a.spawnedRoot.children,startupNodes);b.spawnOnStart=false;
  assert.equal(invalidStartup.runBatch().failed,null,'Explicit request can recover startup failure');
  // Opt-in footprint publication: planned scale varies by candidate; no
  // dependency on child order, name, or nonserialized runtime maps.
  const publisher=new SplineObjectController(),consumer=new SplineObjectController();
  for(const [i,x] of [publisher,consumer].entries()){
   x.node=new Node('Footprint'+i);x.node.components=[x];x.node.setParent(scene);
   x.spline=spline;x.prefabs=[{}];x.count=i===0?2:6;x.alignToSpline=false;x.occupancyPriority=i;
  }
  publisher.publishPrefabFootprints=true;publisher.sharedOccupancyRadius=.25;
  publisher.inferPrefabRadius=()=>1;
  publisher.modifiers={sample:p=>({offset:pos(),scale:{x:1+2*p,y:1,z:1},roll:0}),getRevision:()=>1};
  consumer.avoidPeerPopulation=true;consumer.occupancyPeerNodes=[publisher.node];
  const footprintPreview=SplineObjectController.previewBatchPlacement([consumer,publisher]);
  assert.equal(footprintPreview.failed,null);
  assert.deepEqual(footprintPreview.completed[1].acceptedIndices,[1,2,3]);
  assert.equal(SplineObjectController.respawnBatch([consumer,publisher]).failed,null);
  assert.deepEqual(publisher.occupancySnapshotRadii,[1,3]);
  assert.deepEqual(consumer.spawnedRoot.children.map(n=>Number(n.name.slice(-3))),[1,2,3]);
  const footprintNodes=publisher.spawnedRoot.children.slice();
  publisher.spawnedRoot.children.reverse();
  assert.deepEqual(consumer.peerOccupants().map(x=>x.radius),[3,1]);
  const manual=new Node('Manual');manual.setParent(publisher.spawnedRoot);
  assert.deepEqual(consumer.peerOccupants().map(x=>x.radius),[3,1,.25]);
  const sig=consumer.signature();publisher.occupancySnapshotRadii[0]=2;
  assert.notEqual(consumer.signature(),sig);
  publisher.occupancySnapshotRadii[0]=NaN;
  assert.throws(()=>consumer.respawn(),/Invalid published footprint radius/);
  publisher.occupancySnapshotRadii[0]=1;
  publisher.publishPrefabFootprints=false;
  assert.deepEqual(consumer.peerOccupants().map(x=>x.radius),[.25,.25,.25]);
  publisher.publishPrefabFootprints=true;
  publisher.clear();assert.deepEqual(publisher.occupancySnapshotNodes,[]);assert.deepEqual(publisher.occupancySnapshotRadii,[]);
  assert(footprintNodes.every(n=>!n.isValid));
  // A graph consumer participates in batch dependency preflight even with
  // the legacy ordinary-mode toggle disabled.
  const graphConsumer=new SplineObjectController();
  graphConsumer.node=new Node('GraphConsumer');graphConsumer.node.components=[graphConsumer];graphConsumer.node.setParent(scene);
  graphConsumer.spline=spline;graphConsumer.prefabs=[{}];graphConsumer.occupancyPriority=2;
  graphConsumer.occupancyPeerNodes=[a.node];graphConsumer.usePopulationGraph=true;
  graphConsumer.populationGraphJson=JSON.stringify({version:1,output:'out',nodes:[
   {id:'path',type:'spline'},{id:'dist',type:'count',input:'path',count:6},
   {id:'peer',type:'sharedOccupancy',input:'dist',clearance:.5,footprintRadius:.5},
   {id:'prefab',type:'prefab',input:'peer',weights:[1]},{id:'out',type:'output',input:'prefab'}]});
  assert.equal(graphConsumer.avoidPeerPopulation,false);
  assert.deepEqual(SplineObjectController.previewBatch([graphConsumer,a])[1].internalPeers,[a]);
  const {PopulationGraphRunner,parsePopulationGraph}=require(tmp+'/Core/SplinePopulationGraph.js');
  const frame=x=>({position:pos(x),distance:x,forward:{x:1,y:0,z:0},up:{x:0,y:1,z:0}});
  // Stub only the Cocos world-frame adapter (the real graph evaluator runs).
  graphConsumer.prepareGraphPlacement=function(trace=false,occupied){
   return {...new PopulationGraphRunner().evaluate(parsePopulationGraph(this.populationGraphJson),{
    sources:[{frames:[frame(0),frame(10)],closed:false,revision:'s'}],prefabSlotCount:1,
    occupancy:{revision:'peer',occupants:occupied??this.peerOccupants()}},trace),signature:'fixture'};
  };
  const graphBatch=SplineObjectController.previewBatchPlacement([graphConsumer,a]);
  assert.equal(graphBatch.failed,null);
  assert.deepEqual(graphBatch.completed[1].acceptedIndices,[2,3]);
  assert.equal(graphBatch.completed[1].summary.byReason.peer,4);
  assert.deepEqual(graphBatch.completed[1].summary.prefabVariants,[{slot:0,accepted:2}]);
  assert.deepEqual(graphBatch.completed[1].summary.graphStages.map(s=>[s.id,s.input,s.output]),[
   ['dist',0,6],['peer',6,2],['prefab',2,2],['out',2,2]]);
  graphBatch.completed[1].summary.graphStages[1].output=999;
  assert.equal(SplineObjectController.previewBatchPlacement([graphConsumer,a]).completed[1].summary.graphStages[1].output,2);
  assert.equal(graphConsumer.spawnedRoot,null);
  graphConsumer.occupancyPriority=0;
  assert.throws(()=>SplineObjectController.previewBatch([graphConsumer,a]),/LOWER priority/);
  graphConsumer.occupancyPriority=2;
  assert.throws(()=>batch.respawnEditorBatch(),/Edit mode/);
  env.EDITOR_NOT_IN_PREVIEW=true;
  try{
   batch.controllers=[b,a];
   const originalRoots=[a.spawnedRoot,b.spawnedRoot],oldChildren=originalRoots.map(r=>r.children.slice());
   const callsBefore=instantiateCalls;
   b.occupancyPeerNodes=[b.node];
   assert.throws(()=>batch.respawnEditorBatch(),/distinct/);
   assert.equal(instantiateCalls,callsBefore,'Topology errors instantiate nothing');
   b.occupancyPeerNodes=[a.node];
   failAt=instantiateCalls+3;
   assert.throws(()=>batch.respawnEditorBatch(),/synthetic instantiate failure/);
   failAt=-1;
   for(let i=0;i<2;i++){
    assert.deepEqual(originalRoots[i].children,oldChildren[i]);
    assert(oldChildren[i].every(n=>n.isValid));
   }
   const result=batch.respawnEditorBatch();
   assert.deepEqual(result.completed.map(x=>x.controller),[a,b]);
   assert.deepEqual(result.completed.map(x=>x.count),[2,2]);assert.deepEqual(result.cleanupErrors,[]);
   batch.controllers=[consumer,publisher];
   const footprintEditor=batch.respawnEditorBatch();
   assert.deepEqual(footprintEditor.completed.map(x=>x.count),[2,3]);
   assert.deepEqual(publisher.occupancySnapshotRadii,[1,3]);
   assert.deepEqual(publisher.occupancySnapshotNodes,publisher.spawnedRoot.children);
   batch.controllers=[b,a];
   assert.deepEqual([a.spawnedRoot,b.spawnedRoot],originalRoots);
   assert(oldChildren.flat().every(n=>!n.isValid));
   const kept=a.spawnedRoot.children.slice();
   b.parentNode=a.spawnedRoot;
   assert.throws(()=>batch.respawnEditorBatch(),/generated population root|overlaps/);
   assert.deepEqual(a.spawnedRoot.children,kept);b.parentNode=null;
   // A fresh empty publisher receives an empty root in the Editor transaction.
   fresh.useObjectPool=false;fresh.poolCapacity=0;b.occupancyPeerNodes=[fresh.node];
   batch.controllers=[b,fresh];
   const emptyEditor=batch.respawnEditorBatch();
   assert.deepEqual(emptyEditor.completed.map(x=>x.count),[0,6]);
   assert(fresh.spawnedRoot?.isValid);assert.equal(fresh.spawnedRoot.children.length,0);
   b.occupancyPeerNodes=[a.node];
   const {stagePopulationBatch}=require(tmp+'/Core/SplinePopulationStaging.js');
   const standalone=new Node('Parent');standalone.setParent(scene);
   const rootA=new Node('GeneratedA');rootA.setParent(standalone);
   const oldA1=new Node('Old1'),oldA2=new Node('Old2');oldA1.setParent(rootA);oldA2.setParent(rootA);
   const otherParent=new Node('OtherParent');otherParent.setParent(scene);
   assert.throws(()=>stagePopulationBatch([
    {previous:rootA,parent:standalone,placements:[{prefab:{},configure:()=>{}}]},
    {previous:null,parent:otherParent,placements:[{prefab:{},configure:()=>{throw Error('configure failure');}}]}
   ]),/configure failure/);
   assert.deepEqual(rootA.children,[oldA1,oldA2]);assert.equal(otherParent.children.length,0);
   const originalDetach=oldA2.removeFromParent;
   let detachFailed=false;
   oldA2.removeFromParent=function(){originalDetach.call(this);if(!detachFailed){detachFailed=true;throw Error('detach failure');}};
   assert.throws(()=>stagePopulationBatch([{previous:rootA,parent:standalone,placements:[{prefab:{},configure:()=>{}}]}]),/detach failure/);
   oldA2.removeFromParent=originalDetach;
   assert.deepEqual(rootA.children,[oldA1,oldA2]);assert(oldA1.isValid&&oldA2.isValid);
  }finally{failAt=-1;env.EDITOR_NOT_IN_PREVIEW=false;}
 }finally{Module._load=previousLoad;}
 const pkg=require(root+'/package.json');
 assert(pkg.scripts.test.includes('spline-shared-occupancy-v2.test.cjs'));
 const ui=require(root+'/dist/contributions/inspector/ObjectController.js');
 for(const field of ['avoidPeerPopulation','occupancyPeerNodes','occupancyPriority','sharedOccupancyRadius','publishPrefabFootprints','peerOccupancyClearance'])
  assert(ui.template.includes('spl-field-'+field),'Missing Shared Occupancy Inspector '+field);
 console.log('SHARED OCCUPANCY V2 PASS: spatial hash, ordered owners, Scene safety, read-only snapshots, deterministic filtering and legacy opt-out.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
