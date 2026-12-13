'use strict';
const assert=require('node:assert/strict'),cp=require('node:child_process'),
 fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spline-lane-proximity-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',tmp],{stdio:'pipe'});
 const {laneLateralOffset,laneChangeOffset,buildLaneSweepSampler,compileJunctionLaneMap,planActiveLaneTransfer,inspectJunctionLaneMap}=require(path.join(tmp,'Core/SplineLaneLayout.js'));
 const {SplineHeadwayRegistry}=require(path.join(tmp,'Core/SplineHeadway.js'));
 const {SplineProximityRegistry,planSplineProximity}=
   require(path.join(tmp,'Core/SplineProximity.js'));
 const near=(a,b,t=2e-4)=>assert(Math.abs(a-b)<t,a+' != '+b);
 assert.equal(laneLateralOffset({enabled:false,laneId:31,laneCount:0,laneWidth:0}),0);
 const lane=id=>laneLateralOffset({enabled:true,laneId:id,laneCount:4,laneWidth:3.5});
 near(lane(0),-5.25);near(lane(1),-1.75);near(lane(2),1.75);near(lane(3),5.25);
 assert.equal(laneLateralOffset({enabled:true,laneId:0,laneCount:1,laneWidth:3}),0);
 assert.throws(()=>laneLateralOffset({enabled:true,laneId:2,laneCount:2,laneWidth:3}),/Invalid/);
 assert.throws(()=>laneLateralOffset({enabled:true,laneId:1,laneCount:2,laneWidth:0}),/Invalid/);
 near(laneChangeOffset(-2,2,0,1),-2);near(laneChangeOffset(-2,2,.5,1),0);near(laneChangeOffset(-2,2,1,1),2);
 assert(laneChangeOffset(0,1,.1,1)<.1);
 assert.throws(()=>laneChangeOffset(0,1,0,0),/Invalid/);
 // Directed mapping supports lane-count/width changes, explicit merges,
 // reverse pairs, sparse routes and immutable snapshots.
 {
  const layouts=[{laneCount:3,laneWidth:3.5},{laneCount:2,laneWidth:4},{laneCount:1,laneWidth:2}];
  const rows=[
   {entryIndex:0,exitIndex:1,fromLane:0,toLane:0},
   {entryIndex:0,exitIndex:1,fromLane:1,toLane:0},
   {entryIndex:0,exitIndex:1,fromLane:2,toLane:1},
   {entryIndex:1,exitIndex:0,fromLane:0,toLane:2},
   {entryIndex:0,exitIndex:2,fromLane:1,toLane:0}
  ];
  const compiled=compileJunctionLaneMap(layouts,rows);
  const left=compiled.resolve(0,1,0),middle=compiled.resolve(0,1,1),right=compiled.resolve(0,1,2);
  assert.equal(left.toLane,0);assert.equal(middle.toLane,0);assert.equal(right.toLane,1);
  near(left.fromOffset,-3.5);near(left.toOffset,-2);near(middle.fromOffset,0);near(right.toOffset,2);
  near(compiled.resolve(0,2,1).toOffset,0);
  assert.equal(compiled.resolve(1,0,0).toLane,2,'reverse pair is authored independently');
  assert.equal(compiled.resolve(1,0,1),null);assert.equal(compiled.resolve(0,2,2),null);
  assert.equal(compiled.resolve(2,0,0),null);
  layouts[0].laneCount=1;rows[0].toLane=1;left.destinationLayout.laneWidth=99;left.toLane=1;
  assert.equal(compiled.resolve(0,1,0).toLane,0);near(compiled.resolve(0,1,0).toOffset,-2);
  assert.equal(compiled.resolve(0,1,2).sourceLayout.laneCount,3);
  for(const query of [[0,0,0],[-1,1,0],[0,3,0],[0,1,3],[0,1,.5],[0,1,NaN]])
   assert.throws(()=>compiled.resolve(...query),/Invalid|distinct/);
  const pair=[{laneCount:2,laneWidth:3},{laneCount:1,laneWidth:4}],row={entryIndex:0,exitIndex:1,fromLane:0,toLane:0};
  assert.equal(compileJunctionLaneMap(pair,[]).resolve(0,1,0),null);
  assert.throws(()=>compileJunctionLaneMap(pair,[row,{...row}]),/Duplicate/);
  for(const patch of [{entryIndex:1},{exitIndex:2},{fromLane:2},{toLane:1},{fromLane:NaN},{exitIndex:.5}])
   assert.throws(()=>compileJunctionLaneMap(pair,[{...row,...patch}]),/Invalid|distinct/);
  for(const layout of [{laneCount:0,laneWidth:3},{laneCount:33,laneWidth:3},{laneCount:2,laneWidth:0},{laneCount:2,laneWidth:Infinity}])
   assert.throws(()=>compileJunctionLaneMap([layout,pair[1]],[]),/Invalid/);
  assert.throws(()=>compileJunctionLaneMap([pair[0]],[]),/size/);
  assert.throws(()=>compileJunctionLaneMap(Array(33).fill(pair[0]),[]),/size/);
  assert.throws(()=>compileJunctionLaneMap(pair,Array(1025).fill(row)),/size/);
  assert.throws(()=>compileJunctionLaneMap(Array(2),[]),/Invalid/);
  assert.throws(()=>compileJunctionLaneMap(pair,Array(1)),/Invalid/);
  // Full 32-lane table in both directions is deterministic and row order independent.
  const wide=[{laneCount:32,laneWidth:100},{laneCount:32,laneWidth:.05}];
  const all=Array.from({length:32},(_,i)=>({entryIndex:0,exitIndex:1,fromLane:i,toLane:31-i}));
  const forward=compileJunctionLaneMap(wide,all),reordered=compileJunctionLaneMap(wide,[...all].reverse());
  for(let i=0;i<32;i++){
   assert.deepEqual(forward.resolve(0,1,i),reordered.resolve(0,1,i));
   assert.equal(forward.resolve(0,1,i).toLane,31-i);
  }
 }
 // Adjacent-pair transfer keeps normalized lateral phase, including return.
 {
  const layouts=[{laneCount:3,laneWidth:3.5},{laneCount:2,laneWidth:4}];
  const row=(fromLane,toLane)=>({entryIndex:0,exitIndex:1,fromLane,toLane});
  const table=compileJunctionLaneMap(layouts,[row(0,0),row(1,1)]);
  const a=table.resolve(0,1,0),b=table.resolve(0,1,1);
  const change={from:0,to:1,start:-3.5,end:0,elapsed:.5,duration:1,returning:false};
  assert.deepEqual(planActiveLaneTransfer(a,b,change),{from:0,to:1,start:-2,end:2,offset:0});
  assert.deepEqual(planActiveLaneTransfer(a,b,{...change,start:-1.75,end:-3.5,returning:true}),
   {from:0,to:1,start:0,end:-2,offset:-1});
  const flipped=compileJunctionLaneMap(layouts,[row(0,1),row(1,0)]);
  assert.deepEqual(planActiveLaneTransfer(flipped.resolve(0,1,0),flipped.resolve(0,1,1),change),
   {from:1,to:0,start:2,end:-2,offset:0});
  const wider=[layouts[0],{laneCount:4,laneWidth:4}];
  const shifted=compileJunctionLaneMap(wider,[row(0,2),row(1,3)]);
  assert.deepEqual(planActiveLaneTransfer(shifted.resolve(0,1,0),shifted.resolve(0,1,1),change),
   {from:2,to:3,start:2,end:6,offset:4});
  const skipped=compileJunctionLaneMap(wider,[row(0,0),row(1,3)]);
  assert.equal(planActiveLaneTransfer(skipped.resolve(0,1,0),skipped.resolve(0,1,1),change),null);
  const merged=compileJunctionLaneMap(layouts,[row(0,0),row(1,0)]);
  assert.equal(planActiveLaneTransfer(merged.resolve(0,1,0),merged.resolve(0,1,1),change),null);
  for(const patch of [{elapsed:NaN},{elapsed:2},{start:1},{end:-1},{duration:0}])
   assert.equal(planActiveLaneTransfer(a,b,{...change,...patch}),null);
  assert.deepEqual(planActiveLaneTransfer(b,a,{from:1,to:0,start:0,end:-3.5,elapsed:.5,duration:1,returning:false}),
   {from:1,to:0,start:2,end:-2,offset:0});
 }
 // Authoring report: directed merges, uncovered lanes and detached data.
 {
  const layouts=[{laneCount:3,laneWidth:3.5},{laneCount:2,laneWidth:4},{laneCount:1,laneWidth:2}];
  const rows=[{entryIndex:0,exitIndex:1,fromLane:0,toLane:0},
    {entryIndex:0,exitIndex:1,fromLane:1,toLane:0},
    {entryIndex:2,exitIndex:1,fromLane:0,toLane:0}];
  const report=inspectJunctionLaneMap(layouts,rows);
  assert.deepEqual(report.rows.map(r=>r.merge),[true,true,false]);
  assert.deepEqual(report.uncovered.map(r=>[r.entryIndex,r.fromLane]),[[0,2],[1,0],[1,1]]);
  near(report.uncovered[0].offset,3.5);
  report.rows[0].destinationLayout.laneWidth=99;report.rows[0].toLane=1;
  assert.equal(inspectJunctionLaneMap(layouts,rows).rows[0].destinationLayout.laneWidth,4);
  assert.equal(rows[0].toLane,0);
  assert.throws(()=>inspectJunctionLaneMap(layouts,[...rows,rows[0]]),/Duplicate/);
  assert.equal(inspectJunctionLaneMap(layouts,[]).uncovered.length,6);
 }
 const seam=buildLaneSweepSampler([{from:.9,to:1,seconds:.1},{from:0,to:.2,seconds:.2}],.2,.4);
 near(seam(0),.9);near(seam(.125),.95);near(seam(.25),0);near(seam(.5),.1);near(seam(.9),.2);
 const reverse=buildLaneSweepSampler([{from:.1,to:0,seconds:.1},{from:0,to:.1,seconds:.1}],.1,.2);
 near(reverse(.25),.05);near(reverse(.75),.05);
 near(buildLaneSweepSampler([], .4, .25)(.5),.4);
 assert.throws(()=>buildLaneSweepSampler([{from:0,to:1,seconds:1}],1,.25),/budget/);
 const registry=new SplineHeadwayRegistry(),track={},changing={},lanePeer={};
 const arc=[{progress:0,distance:0},{progress:1,distance:10}];
 registry.set(changing,track,.6,1,0,1);
 assert(!registry.laneClear(lanePeer,track,.59,arc,false,1,.5));
 assert(!registry.laneClear(lanePeer,track,.61,arc,false,0,.5));
 assert(registry.laneClear(lanePeer,track,.59,arc,false,2,.5));
 for(const id of [0,1])near(registry.limit(lanePeer,track,.2,.9,1,arc,false,1,0,id).progress,.5);
 registry.set(changing,track,.6,1,1);
 assert(registry.laneClear(lanePeer,track,.59,arc,false,0,.5));
 registry.set(changing,track,.98,1,0,1);
 assert(!registry.laneClear(lanePeer,track,.01,arc,true,1,.5));
 registry.remove(changing);
 assert(registry.laneClear(lanePeer,track,.01,arc,true,1,.5));
 const p=(x,y=0,z=0)=>({x,y,z});
 const gate=new SplineProximityRegistry(),owner={},blocker={},bridge={};
 gate.set(blocker,p(5),.5);
 const world=t=>p(t*10);
 let result=gate.limit(owner,world,.5,0);
 assert(result.limited);assert(!result.stopped);assert.equal(result.obstacle,blocker);
 near(result.fraction,.4);
 result=gate.limit(owner,t=>p(t*100),.5,0);
 near(result.fraction,.04,2e-4); // Sweep across obstacle with a large step
 result=gate.limit(owner,t=>p(t*10,4),.5,0);
 assert(!result.limited,'Different physical lane is not blocked');
 gate.set(bridge,p(8,5),1);
 result=gate.limit(owner,t=>p(t*10,0),.5,0);
 assert.equal(result.obstacle,blocker,'Elevated bridge does not collide');
 const other={};gate.set(other,p(2),.5);
 result=gate.limit(owner,world,.5,0);
 near(result.fraction,.1);assert.equal(result.obstacle,other);
 gate.remove(other);gate.remove(blocker);
 result=gate.limit(owner,world,.5,0);
 assert(!result.limited);
 gate.set(blocker,p(5),.5);
 result=gate.limit(owner,t=>p(t*10),.5,.5);
 near(result.fraction,.35);
 result=gate.limit(owner,t=>p(5+t*2),.5,0);
 assert(result.stopped&&result.limited,'Initial overlap must fail closed');
 result=gate.limit(owner,t=>p(-5-10*t),.5,0);
 assert(!result.limited,'Moving away from a distant obstacle is safe');
 // A smooth bend is sampled as multiple segments rather than a single chord.
 gate.clear();gate.set(blocker,p(5,2),.4);
 result=gate.limit(owner,t=>p(t*10,2*Math.sin(Math.PI*t)),.4,0);
 assert(result.limited&&result.fraction>.25&&result.fraction<.55);
 const snapshot=gate.get(blocker);snapshot.position.x=100;
 assert.equal(gate.get(blocker).position.x,5,'Registry snapshots cannot be edited externally');
 assert.throws(()=>gate.set({},p(0),-1),/Invalid/);
 assert.throws(()=>gate.limit({},()=>p(0),.5,-1),/Invalid/);
 assert.throws(()=>planSplineProximity({},()=>p(NaN),new Map(),.5,0),/Invalid/);
 gate.clear();assert.equal(gate.size,0);
 console.log('LANE/PROXIMITY PASS: centered physical lanes, 3D swept spheres, elevated separation, large steps, safe stops and lifecycle.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
