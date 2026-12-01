'use strict';
const assert=require('node:assert/strict'),cp=require('node:child_process'),
 fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spline-adaptive-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),
   '--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {compileTrafficCycle,nextTrafficGreenSeconds,forecastTrafficQueue,sampleTrafficCycle}=require(path.join(out,'Core','SplineTrafficCycle.js'));
 const {SplineAdaptiveTraffic,validateAdaptiveTraffic}=
     require(path.join(out,'Core','SplineAdaptiveTraffic.js'));
 const program=compileTrafficCycle([
   {greenExits:[0],greenSeconds:4,yellowSeconds:1},
   {greenExits:[1],greenSeconds:4,yellowSeconds:1},
   {greenExits:[2],greenSeconds:4,yellowSeconds:1},
 ],[{firstExit:0,secondExit:1}],3,1);
 // Exact fixed-schedule forecast, including initial clearance, Yellow and wrap.
 assert.equal(nextTrafficGreenSeconds(program,0,0),1);
 assert.equal(nextTrafficGreenSeconds(program,0,1),7);
 assert.equal(nextTrafficGreenSeconds(program,1,0),0);
 assert.equal(nextTrafficGreenSeconds(program,5,0),14);
 assert.equal(nextTrafficGreenSeconds(program,6,1),1);
 assert.equal(nextTrafficGreenSeconds(program,18,0),1);
 assert.equal(nextTrafficGreenSeconds(program,19,0),0);
 assert.equal(nextTrafficGreenSeconds(program,1,99),null);
 assert.throws(()=>nextTrafficGreenSeconds(program,0,-1),/Invalid traffic exit/);
 const options={serviceSeconds:1,horizonSeconds:30,capacityPolicy:'current-free-slots'};
 const estimate=(elapsed,exit,waiting,occupied,capacity,o=options)=>forecastTrafficQueue(program,elapsed,exit,waiting,occupied,capacity,o);
 const near=(a,b)=>assert(Math.abs(a-b)<1e-6,JSON.stringify({a,b}));
 let q=estimate(0,0,5,0,0);assert.equal(q.status,'cleared-within-horizon');near(q.estimatedClearanceSeconds,20);near(q.availableGreenSeconds,8);
 q=estimate(3,0,3,0,0);near(q.estimatedClearanceSeconds,17);
 q=estimate(5,0,1,0,0);near(q.estimatedClearanceSeconds,15);
 q=estimate(0,0,5,2,3);assert.equal(q.status,'capacity-limited');assert.equal(q.estimatedServed,1);assert.equal(q.estimatedRemaining,4);assert.equal(q.estimatedClearanceSeconds,null);
 q=estimate(0,0,5,5,3,{...options,capacityPolicy:'assume-replenished'});near(q.estimatedClearanceSeconds,20);
 q=estimate(0,0,2,0,0,{...options,horizonSeconds:2});assert.equal(q.status,'beyond-horizon');assert.equal(q.estimatedServed,1);
 assert.equal(estimate(0,99,1,0,0).status,'unscheduled');
 assert.equal(estimate(0,99,0,0,0).estimatedClearanceSeconds,0);
 assert.throws(()=>estimate(0,0,1,0,0,{...options,serviceSeconds:0}),/Invalid/);
 assert.throws(()=>estimate(0,0,1,0,0,{...options,horizonSeconds:86401}),/Invalid/);
 const fast=compileTrafficCycle([{greenExits:[0],greenSeconds:.05,yellowSeconds:0}],[],2,.05);
 q=forecastTrafficQueue(fast,0,0,1000000,0,0,{serviceSeconds:.01,horizonSeconds:86400,capacityPolicy:'current-free-slots'});
 assert.equal(q.status,'cleared-within-horizon');near(q.estimatedClearanceSeconds,20000);
 for(let elapsed=0;elapsed<20;elapsed+=.25)for(let exit=0;exit<3;exit++){
  let expected=0;for(let t=0;t<25;t+=.25){const p=sampleTrafficCycle(program,elapsed+t+.125);if(p.stage==='green'&&p.greenExits.includes(exit))expected+=.25;}
  q=estimate(elapsed,exit,100,0,0,{...options,horizonSeconds:25});
  near(q.availableGreenSeconds,expected);assert.equal(q.estimatedServed,Math.floor(expected));
 }
 const config={minGreenSeconds:2,maxGreenSeconds:6,maxDemandWaitSeconds:3};
 const sample=(scheduler,dt,counts)=>scheduler.tick(dt,counts);
 let s=new SplineAdaptiveTraffic(program,config);
 assert.equal(s.sample.stage,'all-red');
 let p=sample(s,1,[0,4,0]);
 assert.equal(p.stage,'green');assert.equal(p.phaseIndex,1);
 assert.deepEqual(p.greenExits,[1]);
 p=sample(s,2,[0,4,0]);
 assert.equal(p.stage,'green','Only demanded direction should extend Green');
 p=sample(s,4,[0,4,0]);
 assert.equal(p.stage,'yellow');assert.equal(p.phaseIndex,1);
 p=sample(s,1,[0,4,0]);assert.equal(p.stage,'all-red');
 p=sample(s,1,[0,4,0]);assert.equal(p.stage,'green');assert.equal(p.phaseIndex,1);
 assert.deepEqual(s.currentDemand,[0,4,0]);
 assert.notStrictEqual(s.currentDemand,s.currentDemand,'Demand getters are defensive copies');
 const separate=s.currentDemand;separate[1]=0;
 assert.equal(s.currentDemand[1],4,'External mutation cannot alter scheduler demand');
 s=new SplineAdaptiveTraffic(program,config);
 sample(s,1,[4,0,0]);assert.equal(s.sample.phaseIndex,0);
 p=sample(s,1,[4,3,0]);
 assert.equal(p.stage,'green','Cannot preempt before min Green');
 p=sample(s,1,[4,3,0]);
 assert.equal(p.stage,'green','Waiting threshold not reached at 2 seconds');
 p=sample(s,1,[4,3,0]);
 assert.equal(p.stage,'yellow','Overdue demand forces Yellow after minimum Green');
 assert.equal(p.phaseIndex,0);
 assert.deepEqual(p.greenExits,[0],
   'Yellow still identifies the formerly Green exits; they do not admit');
 p=sample(s,1,[4,3,0]);assert.equal(p.stage,'all-red');
 p=sample(s,1,[4,3,0]);assert.equal(p.stage,'green');assert.equal(p.phaseIndex,1);
 // Choose highest queue on equal overdue ages, rotate rather than always
 // selecting the heavily trafficked phase. No phase is skipped indefinitely
 // merely because a second direction has higher raw queue demand.
 s=new SplineAdaptiveTraffic(program,config);
 sample(s,1,[9,3,2]);assert.equal(s.sample.phaseIndex,0);
 sample(s,2,[9,3,2]);assert.equal(s.sample.stage,'yellow',
   'Initial All-Red also contributes to waiting demand age');
 sample(s,1,[9,3,2]);assert.equal(s.sample.stage,'all-red');
 p=sample(s,1,[9,3,2]);assert.equal(p.phaseIndex,1);
 sample(s,2,[9,3,2]);assert.equal(s.sample.stage,'yellow');
 sample(s,1,[9,3,2]);assert.equal(s.sample.stage,'all-red');
 p=sample(s,1,[9,3,2]);assert.equal(p.phaseIndex,2,
   'Oldest unserved phase gets an opportunity even if it has lower demand');
 s=new SplineAdaptiveTraffic(program,config);
 sample(s,1,[0,0,0]);assert.equal(s.sample.phaseIndex,0);
 sample(s,4,[0,0,0]);assert.equal(s.sample.stage,'yellow');
 sample(s,1,[0,0,0]);assert.equal(s.sample.stage,'all-red');
 sample(s,1,[0,0,0]);assert.equal(s.sample.phaseIndex,1,
   'Without demand, fall back to deterministic cyclic phase order');
 assert.throws(()=>validateAdaptiveTraffic({...config,minGreenSeconds:0}),/Invalid/);
 assert.throws(()=>validateAdaptiveTraffic({...config,maxGreenSeconds:1}),/Invalid/);
 assert.throws(()=>validateAdaptiveTraffic({...config,maxDemandWaitSeconds:Infinity}),/Invalid/);
 assert.throws(()=>s.tick(-1,[0,0,0]),/Invalid/);
 assert.throws(()=>s.tick(1,[0,1]),/Invalid/);
 assert.throws(()=>s.tick(1,[0,-1,0]),/Invalid/);
 assert.doesNotThrow(()=>s.tick(1e7,[0,0,0]),
   'Huge dt must be bounded and not loop through millions of cycles');
 // Cocos component adapter: read actual FIFO queues, issue events, preserve
 // controller ownership and original manual signals on disable.
 const deco=(...args)=>args.length>1?undefined:()=>{};
 class Node{constructor(name){this.uuid=name;this.isValid=true;this.events=[];}
   emit(name,payload){this.events.push({name,payload});}
   getComponent(){return null;}}
 class Component{constructor(){this.enabled=true;}getComponent(){return null;}}
 const cc={_decorator:{ccclass:()=>v=>v,property:deco,menu:()=>v=>v,
   executeInEditMode:()=>v=>v},Component,Node,Enum:v=>v,Color:class{},
   Vec3:class{},Quat:class{}};
 const load=Module._load;
 Module._load=function(name,parent,isMain){
   if(name==='cc')return cc;
   if(name==='cc/env')return {EDITOR_NOT_IN_PREVIEW:false};
   return load.call(this,name,parent,isMain);
 };
 try{
   const {SplineJunction,SplineJunctionLink,JunctionTrafficSignal:Signal}=
       require(path.join(out,'Components','SplineJunction.js'));
   const {SplineTrafficController,SplineTrafficPhase}=
       require(path.join(out,'Components','SplineTrafficController.js'));
   const {splineTrafficGate}=require(path.join(out,'Core','SplineTrafficGate.js'));
   splineTrafficGate.clear();
   const j=new SplineJunction();j.node=new Node('junction');
   j.connections=[new SplineJunctionLink(),new SplineJunctionLink(),new SplineJunctionLink()];
   j.setTrafficSignal(2,Signal.Red);
   const ctrl=new SplineTrafficController();ctrl.node=new Node('controller');ctrl.junction=j;
   ctrl.allRedSeconds=1;ctrl.adaptiveTraffic=true;
   ctrl.minGreenSeconds=2;ctrl.maxGreenSeconds=6;ctrl.maxDemandWaitSeconds=3;
   for(let i=0;i<3;i++){
       const phase=new SplineTrafficPhase();
       phase.greenExits=[i];phase.greenSeconds=4;phase.yellowSeconds=1;
       ctrl.phases.push(phase);
   }
   const manual=j.connections.map(x=>x.trafficSignal);
   ctrl.onEnable();assert.equal(ctrl.stage,'all-red');
   const owners=[{},{}];
   assert(!splineTrafficGate.move(owners[0],j,2,0,false,0));
   assert(!splineTrafficGate.move(owners[1],j,2,0,false,0));
   assert.deepEqual(ctrl.phaseDemand,[0,0,2]);
   j.connections[2].maxFollowers=2;
   let snapshot=ctrl.getCongestionSnapshot();
   assert.equal(snapshot.mode,'adaptive');assert.equal(snapshot.totalWaiting,2);
   assert.equal(ctrl.forecastQueueDischarge(2,options),null);
   assert.equal(snapshot.exits[2].freeSlots,2);assert.equal(snapshot.exits[2].immediateAdmissionSlots,0);
   assert.equal(snapshot.exits[2].nextGreenSeconds,null);
   snapshot.exits[2].waiting=99;assert.equal(ctrl.getCongestionSnapshot().exits[2].waiting,2);
   ctrl.update(1);
   assert.equal(ctrl.phaseIndex,2,'Demand-responsive first phase');
   assert.deepEqual(j.connections.map(x=>x.trafficSignal),
     [Signal.Red,Signal.Red,Signal.Green]);
   snapshot=ctrl.getCongestionSnapshot();
   assert.equal(snapshot.exits[2].nextGreenSeconds,0);assert.equal(snapshot.exits[2].immediateAdmissionSlots,2);
   const reservation={};assert(splineTrafficGate.move(reservation,j,2,2,true,10));
   snapshot=ctrl.getCongestionSnapshot();assert.equal(snapshot.totalOccupied,1);
   assert.equal(snapshot.exits[2].immediateAdmissionSlots,1);assert.equal(snapshot.totalWaiting,2);
   splineTrafficGate.release(reservation);
   ctrl.update(2);assert.equal(ctrl.stage,'green');
   assert.equal(ctrl.phaseDemandAges.length,3);
   ctrl.update(4);assert.equal(ctrl.stage,'yellow');
   assert.equal(j.getTrafficSignal(2),Signal.Yellow);
   ctrl.update(1);assert.equal(ctrl.stage,'all-red');
   ctrl.update(1);assert.equal(ctrl.phaseIndex,2);
   assert(ctrl.node.events.some(e=>e.name==='spline-traffic-cycle-stage'));
   // Runtime settings switch mode only after resetting to all-red.
   ctrl.adaptiveTraffic=false;ctrl.update(.1);
   assert.equal(ctrl.stage,'all-red');
   snapshot=ctrl.getCongestionSnapshot();assert.equal(snapshot.mode,'fixed');
   assert(Math.abs(snapshot.exits[0].nextGreenSeconds-.9)<1e-9);
   assert(Math.abs(snapshot.exits[1].nextGreenSeconds-6.9)<1e-9);
   q=ctrl.forecastQueueDischarge(2,options);assert.equal(q.estimatedServed,2);near(q.estimatedClearanceSeconds,14.9);
   assert.equal(ctrl.getCongestionSnapshot().totalWaiting,2);
   j.setTrafficSignal(2,Signal.Green);assert.equal(ctrl.forecastQueueDischarge(2,options),null);j.setTrafficSignal(2,Signal.Red);
   ctrl.update(.9);assert.equal(ctrl.phaseIndex,0,
     'Fixed-mode still preserves original authoring order');
   ctrl.adaptiveTraffic=true;ctrl.minGreenSeconds=7;ctrl.maxGreenSeconds=6;
   ctrl.update(.2);assert.equal(ctrl.stage,'invalid');
   assert.deepEqual(j.connections.map(x=>x.trafficSignal),
     [Signal.Red,Signal.Red,Signal.Red]);
   assert.match(ctrl.validationError,/adaptive/);
   ctrl.maxGreenSeconds=8;ctrl.update(.1);
   assert.equal(ctrl.stage,'all-red');
   ctrl.pauseCycle();ctrl.update(50);assert.equal(ctrl.isCycling,false);
   snapshot=ctrl.getCongestionSnapshot();assert.equal(snapshot.mode,'paused');assert(snapshot.exits.every(e=>e.nextGreenSeconds===null&&e.immediateAdmissionSlots===0));
   assert.equal(ctrl.forecastQueueDischarge(2,options),null);
   ctrl.resumeCycle();assert.equal(ctrl.stage,'all-red');
   ctrl.onDisable();assert.equal(ctrl.getCongestionSnapshot().mode,'inactive');assert.deepEqual(ctrl.getCongestionSnapshot().exits,[]);
   assert.deepEqual(j.connections.map(x=>x.trafficSignal),manual,
     'Manual signals restored after adaptive controller disable');
   splineTrafficGate.clear();
   console.log('ADAPTIVE TRAFFIC PASS: queued demand, min/max Green, overdue fairness, Yellow/All-Red, invalidation, fixed fallback and Cocos adapter.');
 }finally{Module._load=load;}
}finally{fs.rmSync(out,{recursive:true,force:true});}
