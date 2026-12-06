'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-traffic-lookahead-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {compileTrafficWorldArc:compile,trafficArcSpan:span,forecastTrafficStop:forecast}=require(path.join(out,'Core/SplineTrafficLookahead.js'));
 const {SplineHeadwayRegistry}=require(path.join(out,'Core/SplineHeadway.js'));
 const {SplineTrafficGate}=require(path.join(out,'Core/SplineTrafficGate.js'));
 const {planTrafficMotion}=require(path.join(out,'Core/SplineTrafficMotion.js'));
 const near=(a,b)=>assert(Math.abs(a-b)<1e-8,JSON.stringify({a,b}));
 const rows=[{progress:0,distance:0},{progress:.25,distance:2},{progress:.5,distance:8},{progress:.75,distance:8},{progress:1,distance:12}];
 const arc=compile(rows);rows[1].distance=99;assert.equal(arc.samples[1].distance,2);
 assert(Object.isFrozen(arc)&&Object.isFrozen(arc.samples)&&Object.isFrozen(arc.samples[1]));
 let s=span(arc,.25,1);near(s.availableDistance,10);near(s.distanceTo(.5),6);near(s.progressAtTravel(6),.5);
 near(s.progressAtTravel(10),1);near(s.progressAtTravel(0),.25);
 s=span(arc,1,-1,.25);near(s.progressAtTravel(4),.75);near(s.progressAtTravel(10),.25);
 assert.throws(()=>s.progressAtTravel(11),/outside/);assert.throws(()=>s.distanceTo(0),/outside/);
 s=span(arc,.6,1,.7);near(s.availableDistance,0);near(s.progressAtTravel(0),.6);
 for(const dir of [1,-1])for(let i=0;i<=100;i++){
   const s=span(arc,dir===1?.1:.9,dir),d=s.availableDistance*i/100;
   near(s.distanceTo(s.progressAtTravel(d)),d);
 }
 for(const bad of [[],[{progress:0,distance:1},{progress:1,distance:2}],[{progress:0,distance:0},{progress:1,distance:0}],
   [{progress:0,distance:0},{progress:.5,distance:2},{progress:1,distance:1}]])assert.throws(()=>compile(bad),/Invalid/);
 const owner={},track={},leader={},otherLane={},junction={},held={},queued={};
 const h=new SplineHeadwayRegistry(),g=new SplineTrafficGate();
 const base={owner,track,arc,progress:.25,direction:1,closed:false,stopAtBoundary:true,minGap:1,laneIds:[0],gates:[],headway:h,gate:g};
 let r=forecast(base);assert.equal(r.reason,'boundary');near(r.stopDistance,10);
 h.set(leader,track,.5,1,0);h.set(otherLane,track,.3,1,1);
 const before=h.getTelemetry();r=forecast(base);near(r.stopDistance,5);assert.equal(r.leader,leader);
 assert.deepEqual(h.getTelemetry(),before);
 r=forecast({...base,laneIds:[0,1]});near(r.stopDistance,.2);assert.equal(r.leader,otherLane);
 const row={junction,exitIndex:0,progress:.4,capacity:1,green:true};
 g.move(held,junction,0,1);g.enqueue(queued,junction,0);
 const gateBefore=g.getTelemetry();
 r=forecast({...base,gates:[row]});near(r.stopDistance,3.6);assert.equal(r.reason,'junction');
 assert(Object.isFrozen(r.blockedGate));assert.equal(g.queuePosition(owner,junction,0),-1);
 assert.deepEqual(g.getTelemetry(),gateBefore);assert.equal(g.reservation(held).exitIndex,0);
 g.release(held);r=forecast({...base,gates:[row]});assert.equal(r.reason,'junction'); // FIFO
 r=forecast({...base,gates:[{...row,priority:1}]});assert.equal(r.reason,'headway');
 assert.equal(g.queuePosition(queued,junction,0),0);
 r=forecast({...base,gates:[{...row,capacity:0,green:false}]});assert.equal(r.reason,'junction');
 r=forecast({...base,gates:[{...row,progress:.1,green:false}]});assert.equal(r.reason,'headway');
 r=forecast({...base,laneIds:[],boundary:.4,gates:[{...row,green:false}]});assert.equal(r.reason,'junction');
 r=forecast({...base,laneIds:[],gates:[],stopAtBoundary:false});assert.equal(r.stopDistance,null);
 // Across the closed seam the leader is visible, but the span still
 // cannot wrap until actual traversal admits the boundary.
 h.clear();h.set(leader,track,.25,1,0);
 r=forecast({...base,progress:.9,closed:true,stopAtBoundary:false});assert(r.stopDistance>r.span.availableDistance);
 near(r.span.progressAtTravel(r.span.availableDistance),1);
 r=forecast({...base,progress:.75,direction:-1,closed:false});near(r.stopDistance,5);
 const motion=planTrafficMotion({speed:3,targetSpeed:10,acceleration:2,deceleration:4,seconds:5,stopDistance:r.stopDistance});
 assert(motion.distance<=r.stopDistance);near(motion.endSpeed,0);
 assert.throws(()=>forecast({...base,gates:[{...row,capacity:-1}]}),/Invalid/);
 assert.throws(()=>forecast({...base,laneIds:[0,0]}),/Invalid/);
 console.log('TRAFFIC LOOKAHEAD PASS: world arc inverse, plateau/seam, lane/priority/FIFO nonmutation and motion boundary.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
