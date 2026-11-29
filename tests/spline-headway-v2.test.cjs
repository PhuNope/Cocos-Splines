'use strict';
const assert=require('node:assert/strict');
const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const project=path.resolve(__dirname,'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spline-headway-'));
try {
 cp.execFileSync('tsc',['-p',path.join(project,'tsconfig.runtime.json'),'--noEmit','false','--outDir',tmp],{stdio:'pipe'});
 const {SplineHeadwayRegistry,planHeadway}=require(path.join(tmp,'Core/SplineHeadway.js'));
 const {headwayWorldArc}=require(path.join(tmp,'Core/SplineHeadwayWorldArc.js'));
 const {buildWorldArcLength}=require(path.join(tmp,'Core/SplineWorldArcLength.js'));
 const near=(a,b,t=1e-5)=>assert(Math.abs(a-b)<t,String(a)+' != '+String(b));
 const arc=buildWorldArcLength(p=>({x:p*10,y:0,z:0}),1,32);
 const gate=new SplineHeadwayRegistry(),track={},other={};
 const leader={},follower={},opposite={};
 gate.set(leader,track,.6,1);gate.set(follower,track,.2,1);
 assert.equal(gate.size,2);
 let r=gate.limit(follower,track,.2,.9,1,arc,false,1,0);
 near(r.progress,.5);near(r.nearestWorldGap,4);near(r.availableWorldDistance,3);
 assert(r.limited&&!r.stopped);assert.equal(r.leader,leader);
 r=gate.limit(follower,track,.5,.6,1,arc,false,1,0);
 assert(r.limited&&r.stopped);near(r.progress,.5);
 gate.set(leader,track,.7,1);
 r=gate.limit(follower,track,.5,.6,1,arc,false,1,0);
 near(r.progress,.6);assert(!r.limited);
 r=gate.limit(follower,track,.5,.6,1,arc,false,1,4);
 near(r.progress,.525);assert(r.limited,'Soft brake tapers movement in last 4 world units');
 const unrelated={};gate.set(unrelated,other,.51,1);
 r=gate.limit(follower,track,.5,.6,1,arc,false,1,0);
 assert(!r.limited,'Different splines cannot limit each other');
 gate.remove(follower);gate.remove(leader);gate.remove(unrelated);
 gate.set(opposite,track,.2,-1);gate.set(follower,track,.8,-1);
 r=gate.limit(follower,track,.8,.1,-1,arc,false,2,0);
 near(r.progress,.4);assert(r.limited);
 gate.clear();
 gate.set(leader,track,.04,1);gate.set(follower,track,.95,1);
 r=gate.limit(follower,track,.95,1,1,arc,true,.7,0);
 near(r.progress,.97);assert(r.limited,'Closed seam sees ahead leader near progress 0');
 gate.set(leader,track,.96,-1);gate.set(follower,track,.03,-1);
 r=gate.limit(follower,track,.03,0,-1,arc,true,.5,0);
 near(r.progress,.01);assert(r.limited,'Closed seam sees leader near progress 1 while reversing');
 gate.set(leader,track,.03,1);gate.set(follower,track,.03,1);
 r=gate.limit(follower,track,.03,.5,1,arc,true,.5,0);
 assert(r.stopped,'Coincident followers cannot move forward into each other');
 gate.remove(leader);r=gate.limit(follower,track,.03,.5,1,arc,true,.5,0);
 assert(!r.limited,'Release from scene frees headway');
 assert.throws(()=>gate.set({},track,2,1),/Invalid/);
 assert.throws(()=>gate.limit({},track,.7,.2,1,arc,false,1,0),/Invalid/);
 assert.throws(()=>gate.limit({},track,0,1,1,arc,false,-1,0),/Invalid/);
 const rotated=buildWorldArcLength(p=>({x:p*20,y:p*3,z:0}),1,32);
 near(rotated.at(-1).distance,Math.hypot(20,3));
 // Cached World arc recalculates on revision/transform, not every follower update.
 let samples=0;
 const mock={
   count:2,length:10,closed:false,reversed:false,segmentCount:1,samplesPerCurve:32,
   revision:'one',node:{worldMatrix:{m00:1,m05:1,m10:1,m12:0,m13:0,m14:0}},
   getRevision(){return this.revision;},
   evaluateWorldPosition(p){samples++;return {x:p*10*this.node.worldMatrix.m00,y:0,z:0};},
 };
 const first=headwayWorldArc(mock);
 const observed=samples;
 const again=headwayWorldArc(mock);
 assert.strictEqual(first,again);assert.equal(samples,observed);
 mock.node.worldMatrix.m00=2;
 const scaled=headwayWorldArc(mock);
 near(scaled.at(-1).distance,20);assert(samples>observed);
 const afterTransform=samples;
 mock.revision='two';
 const revised=headwayWorldArc(mock);
 assert(samples>afterTransform);assert.notStrictEqual(revised,scaled);
 // Two logical lanes on the SAME SplineContainer must be independent.
 gate.clear();
 const laneLeader={},laneFollower={};
 gate.set(laneLeader,track,.6,1,1);
 gate.set(laneFollower,track,.2,1,2);
 let laneReport=gate.limit(laneFollower,track,.2,.9,1,arc,false,1,0,2);
 assert.equal(laneReport.limited,false,'Another lane cannot block centerline headway');
 laneReport=gate.limit(laneFollower,track,.2,.9,1,arc,false,1,0,1);
 assert.equal(laneReport.limited,true,'Same lane restricts progress');
 near(laneReport.progress,.5);
 gate.set(laneLeader,track,.6,1,2); // Dynamic lane switch is immediately visible
 laneReport=gate.limit(laneFollower,track,.2,.9,1,arc,false,1,0,2);
 assert.equal(laneReport.limited,true);
 assert.equal(gate.get(laneLeader).laneId,2);
 gate.remove(laneLeader);
 assert.equal(gate.limit(laneFollower,track,.2,.9,1,arc,false,1,0,2).limited,false);
 assert.throws(()=>gate.set({},track,.5,1,32),/Invalid/);
 assert.throws(()=>gate.limit({},track,0,1,1,arc,false,1,0,-1),/Invalid/);
 assert.equal(gate.get(laneFollower).progress,.2);
 // Registry parity with the original full scan, including ties after
 // migration, reverse, seam wrap, dual claims and delete/re-register.
 {
   const indexed=new SplineHeadwayRegistry(),reference=new Map();
   const tracks=Array.from({length:10},()=>({})),owners=Array.from({length:1000},()=>({}));
   const put=(owner,track,progress,direction,laneId,secondaryLaneId)=>{
     indexed.set(owner,track,progress,direction,laneId,secondaryLaneId);
     reference.set(owner,{track,progress,direction,laneId,secondaryLaneId});
   };
   for(let i=0;i<1000;i++)put(owners[i],tracks[i%10],(i%101)/100,i%2?1:-1,Math.floor(i/10)%10);
   // 100 and 1000 occupants in separate lane partitions; the query scans
   // at most 10 matching registrations instead of the entire registry.
   for(let i=0;i<1000;i++){
     const owner=owners[i],state=reference.get(owner),dir=i%2?1:-1;
     const from=state.progress,to=dir===1?Math.min(1,from+.15):Math.max(0,from-.15);
     const args=[owner,state.track,from,to,dir],tail=[arc,i%3===0,.2,1,state.laneId];
     assert.deepEqual(indexed.limit(...args,...tail),planHeadway(...args,reference,...tail));
     assert(indexed.getTelemetry().lastCandidates<=10);
   }
   assert.equal(indexed.getTelemetry().totalCandidates,10000);
   const a=owners[0],b=owners[1],tieTrack={};
   put(a,tieTrack,.5,1,1);put(b,tieTrack,.5,-1,0);
   put(a,tieTrack,.5,1,0,1); // a entered this bucket later, but was registered earlier
   const query=()=>indexed.limit({},tieTrack,0,.9,1,arc,false,1,0,0);
   assert.equal(query().leader,a);
   assert.equal(indexed.limit({},tieTrack,0,.9,1,arc,false,1,0,1).leader,a);
   const snapshot=indexed.get(a);snapshot.progress=0;assert.equal(indexed.get(a).progress,.5);
   indexed.remove(a);reference.delete(a);put(a,tieTrack,.5,1,0,1);
   assert.equal(query().leader,b);
   put(a,tracks[0],.9,-1,2);assert.equal(indexed.limit({},tieTrack,0,.9,1,arc,false,1,0,1).leader,null);
   for(const owner of owners.slice(100)){indexed.remove(owner);reference.delete(owner);}
   assert.equal(indexed.size,100);
   for(const [owner,state] of reference){
     const from=state.progress,to=Math.max(0,from-.1),args=[owner,state.track,from,to,-1],tail=[arc,true,.5,0,state.laneId];
     assert.deepEqual(indexed.limit(...args,...tail),planHeadway(...args,reference,...tail));
     assert(indexed.getTelemetry().lastCandidates<=2);
   }
   for(const owner of owners)indexed.remove(owner);
   assert.equal(indexed.size,0);assert.equal(indexed.getTelemetry().tracks,0);
   indexed.clear();assert.equal(indexed.getTelemetry().queries,0);
   console.log('HEADWAY COMPLEXITY PASS: 1000 queries x 10 candidates vs 1000 full-registry candidates; 100/1000 occupant parity.');
 }
 {
   const {SplineProximityRegistry}=require(path.join(tmp,'Core','SplineProximity.js'));
   const proximity=new SplineProximityRegistry(),owners=Array.from({length:1000},()=>({}));
   // The positive-only maximum indexes stay empty for stationary objects.
   for(let i=0;i<1000;i++)proximity.set(owners[i],{x:i*2,y:0,z:0},.5);
   for(const owner of owners.slice(1))proximity.remove(owner);
   const stationary=proximity.getMaximumTelemetry();
   assert.equal(stationary.speedIndex.comparisons,0);assert.equal(stationary.accelerationIndex.comparisons,0);
   assert.equal(stationary.radiusIndex.entries,1);
   proximity.setVelocity(owners[0],{x:1,y:0,z:0});
   proximity.setAcceleration(owners[0],{x:1,y:0,z:0});
   proximity.remove(owners[0]);
   const cleared=proximity.getMaximumTelemetry();
   assert.equal(cleared.radius,0);assert.equal(cleared.speed,0);assert.equal(cleared.acceleration,0);assert.equal(proximity.size,0);
   console.log('PROXIMITY CLEANUP COMPLEXITY PASS: zero prediction scans for 999 stationary removals.');
 }
 // Dense single-lane oracle: trusted immutable world arc, moving owners,
 // arbitrary reverse/wrap queries, duplicate progress and plateau ties.
 {
   const dense=new SplineHeadwayRegistry(),reference=new Map(),track={},owners=Array.from({length:1000},()=>({}));
   const put=(owner,progress,direction,laneId=0,secondaryLaneId)=>{
     dense.set(owner,track,progress,direction,laneId,secondaryLaneId);
     reference.set(owner,{track,progress,direction,laneId,secondaryLaneId});
   };
   const source={count:2,segmentCount:1,samplesPerCurve:32,length:1000,closed:true,
       node:{worldMatrix:{m00:1}},getRevision:()=> 'dense',
       evaluateWorldPosition:p=>({x:p*1000,y:0,z:0})};
   const trusted=headwayWorldArc(source);
   assert(Object.isFrozen(trusted)&&trusted.every(Object.isFrozen));
   for(let i=0;i<1000;i++)put(owners[i],i/999,i%2?1:-1);
   const compare=(owner,from,to,dir,arc,closed,lane=0)=>{
     const args=[owner,track,from,to,dir],tail=[arc,closed,.2,1,lane];
     assert.deepEqual(dense.limit(...args,...tail),planHeadway(...args,reference,...tail));
   };
   for(let i=0;i<1000;i++){
     const from=i/999,dir=i%2?1:-1,to=Math.max(0,Math.min(1,from+dir*.025));
     compare(owners[i],from,to,dir,trusted,i%3===0);
     assert(dense.getTelemetry().lastCandidates<=34);
   }
   const perf=dense.getTelemetry();
   assert.equal(perf.indexedQueries,1000);assert(perf.totalCandidates<=34000);
   // Changes between bins, secondary occupancy, removal/reinsert.
   for(let i=0;i<1000;i++){
     const from=((i*71)%1000)/999,dir=i%2?1:-1;
     put(owners[i],from,dir,0,i%5===0?1:undefined);
     compare(owners[i],from,Math.max(0,Math.min(1,from+dir*.01)),dir,trusted,i%2===0);
     if(i%5===0)compare(owners[i],from,Math.min(1,from+.01),1,trusted,true,1);
   }
   // Mutable external arc uses full-scan even when it happens to match.
   const copy=trusted.map(s=>({...s}));
   compare({},.5,.6,1,copy,false);assert.equal(dense.getTelemetry().lastCandidates,1000);
   // A plateau spans many bins: equal-gap ties across bins must never be pruned.
   const plateau=headwayWorldArc({...source,node:{worldMatrix:{m00:1}},
       evaluateWorldPosition:p=>({x:p<.25?p*1000:p>.75?(p-.5)*1000:250,y:0,z:0})});
   for(const from of [0,.1,.249999999999,.25,.4,.5,.75,.9,1])for(const dir of [1,-1])
     for(const closed of [true,false])compare({},from,Math.max(0,Math.min(1,from+dir*.05)),dir,plateau,closed);
   // Near-negative open tolerance and closed seam, equal registrations.
   const earliest=owners[0],next=owners[1];
   put(earliest,.5-5e-12,1);put(next,.5,1);
   compare({},.5,.51,1,trusted,false);
   compare({},1,1,1,trusted,true);compare({},0,0,-1,trusted,true);
   dense.remove(earliest);reference.delete(earliest);put(earliest,.5,1);
   compare({},.5,.6,1,trusted,true);
   // Worst case: all coincident positions still require a linear bin scan.
   for(const owner of owners)put(owner,.5,1);
   compare(owners[0],.5,.6,1,trusted,false);
   assert.equal(dense.getTelemetry().lastCandidates,1000);
   for(const owner of owners)dense.remove(owner);
   assert.equal(dense.getTelemetry().tracks,0);
   console.log('DENSE HEADWAY COMPLEXITY PASS: 1000 queries, '+perf.totalCandidates+' candidate visits vs 1000000 full scan; exact plan parity.');
 }
 console.log('SPLINE HEADWAY PASS: world arc clearances, soft braking, forward/backward, closed seams, pause/registration, transform and revision cache.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
