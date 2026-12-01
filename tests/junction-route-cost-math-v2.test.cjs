'use strict';
const assert=require('node:assert/strict');
const {validateRouteCost,measureSplineWorldArc,measureAdaptiveSplineWorldArc,costRoute}=
  require('../dist/SplineJunctionRouteCost');
const v=(x=0,y=0,z=0)=>({x,y,z});
const near=(x,y,eps=1e-6)=>assert(Math.abs(x-y)<=eps,
  String(x)+' does not match '+String(y));
assert.deepEqual(validateRouteCost(),{mode:'switches',penalty:10});
assert.deepEqual(validateRouteCost('balanced',0),{mode:'balanced',penalty:0});
for(const mode of ['DISTANCE','shortest',null,undefined==='no'?'invalid':42])
  assert.throws(()=>validateRouteCost(mode),/Invalid Join route cost/);
for(const penalty of [-1,100001,NaN,Infinity,'10',null])
  assert.throws(()=>validateRouteCost('balanced',penalty),/switch penalty/);
const quadratic={
 knots:[{},{}],
 evaluateWorldPositionAtT:t=>v(10*t*t,0,0),
 tAtProgress:p=>Math.sqrt(p),
};
const length=measureSplineWorldArc(quadratic);
assert.equal(length.samples,64);
near(length.total,10);
near(length.at(.25),2.5,1e-4);
near(length.at(.81),8.1,1e-3); // chord-interpolated arc lookup is approximate
near(length.at(0),0);
near(length.at(1),10);
assert.throws(()=>length.at(-.1),/progress/);
assert.throws(()=>measureSplineWorldArc({...quadratic,
 tAtProgress:()=>NaN}).at(.4),/geometric/);
assert.throws(()=>measureSplineWorldArc({...quadratic,
 evaluateWorldPositionAtT:()=>v(NaN)}),/invalid position/);
const reverse={knots:[{},{}],
 evaluateWorldPositionAtT:t=>v(10*(1-t)),
 tAtProgress:p=>p};
near(measureSplineWorldArc(reverse).at(.6),6);
const scaled={knots:[{},{}],
 evaluateWorldPositionAtT:t=>v(30*t),
 tAtProgress:p=>p};
near(measureSplineWorldArc(scaled).total,30);

// Adaptive quarter-chord refinement covers curvature and nonuniform t speed.
const adaptive=measureAdaptiveSplineWorldArc(quadratic);
near(adaptive.total,10);near(adaptive.at(.25),2.5,1e-5);near(adaptive.at(.81),8.1,.001);
const ring={knots:[{},{},{},{}],tAtProgress:p=>p,
 evaluateWorldPositionAtT:t=>v(3*Math.cos(2*Math.PI*t),2*Math.sin(2*Math.PI*t))};
const dense=(s,end=1)=>{
 let last=s.evaluateWorldPositionAtT(0),sum=0;
 for(let i=1;i<=20000;i++){const p=s.evaluateWorldPositionAtT(end*i/20000);sum+=Math.hypot(p.x-last.x,p.y-last.y,p.z-last.z);last=p;}
 return sum;
};
const ellipse=measureAdaptiveSplineWorldArc(ring);
near(ellipse.total,dense(ring),.002);near(ellipse.at(.317),dense(ring,.317),.002);
assert(ellipse.evaluations<=16385);
for(const arc of [adaptive,ellipse]){
 const d=arc.diagnostics;
 assert.equal(d.acceptedIntervals,d.seedIntervals+d.subdivisions);
 assert.equal(arc.samples,4*d.acceptedIntervals);
 assert.equal(arc.evaluations,arc.samples+1);
 assert(d.maxAcceptedLengthRatio>=0&&d.maxAcceptedLengthRatio<=1);
 assert(d.maxAcceptedLookupRatio>=0&&d.maxAcceptedLookupRatio<=1);
 assert(d.acceptedChordDefect>=0);
 assert(d.deepestLevel<=d.maxDepth);
}
assert(ellipse.diagnostics.subdivisions>0);
const scratch=v();
const reuse={knots:[{},{}],tAtProgress:p=>p,evaluateWorldPositionAtT:t=>{scratch.x=10*t;scratch.y=0;return scratch;}};
near(measureAdaptiveSplineWorldArc(reuse).total,10);
const nonlinear={knots:[{},{}],tAtProgress:p=>p,evaluateWorldPositionAtT:t=>v(1000*(4*t*t*t-6*t*t+3*t))};
const n=measureAdaptiveSplineWorldArc(nonlinear);
near(n.at(.317),nonlinear.evaluateWorldPositionAtT(.317).x,.002);
assert(n.evaluations>257);
assert.throws(()=>measureAdaptiveSplineWorldArc(nonlinear,{maxEvaluations:257}),/budget exhausted/);
assert.throws(()=>measureAdaptiveSplineWorldArc(nonlinear,{maxDepth:0}),/depth exhausted/);
assert.throws(()=>measureAdaptiveSplineWorldArc({...reuse,evaluateWorldPositionAtT:()=>v(NaN)}),/invalid position/);
assert.throws(()=>measureAdaptiveSplineWorldArc({...reuse,evaluateWorldPositionAtT:()=>v()}),/positive length/);
const L=(junctionId,linkIndex,splineId,progress,x,worldArc,worldTotal)=>({
 junctionId,linkIndex,splineId,progress,world:v(x),worldArc,worldTotal,
});
// A→B→D has 2 switches, world distance 26.
// A→C→E→D has 3 switches, world distance 20.
const links=[
 L('j1',0,'a',1,10,10,10),
 L('j1',1,'b',0,10,0,10),
 L('j2',0,'b',1,20,10,10),
 L('j2',1,'d',0,20,0,6),
 L('j1',2,'c',0,10,0,2),
 L('j3',0,'c',1,12,2,2),
 L('j3',1,'e',0,12,0,2),
 L('j4',0,'e',1,14,2,2),
 L('j4',1,'d',1,14,6,6),
];
const anchor={junctionId:'j1',linkIndex:0};
const snapshot=JSON.stringify(links);
let route=costRoute(links,anchor,'d',{mode:'distance'});
assert.deepEqual(route.path.map(x=>x.splineId),['a','c','e','d']);
assert.equal(route.switchCount,3);
near(route.estimatedWorldDistance,20);
near(route.estimatedRouteCost,20);
route=costRoute(links,anchor,'d',{mode:'balanced',penalty:10});
assert.deepEqual(route.path.map(x=>x.splineId),['a','b','d']);
assert.equal(route.switchCount,2);
near(route.estimatedWorldDistance,26);
near(route.estimatedRouteCost,46);
route=costRoute(links,anchor,'d',{mode:'balanced',penalty:0});
assert.deepEqual(route.path.map(x=>x.splineId),['a','c','e','d']);
near(route.estimatedRouteCost,20);
route=costRoute(links,anchor,'d',{mode:'switches'});
assert.deepEqual(route.path.map(x=>x.splineId),['a','b','d']);
route=costRoute([...links].reverse(),anchor,'d',{mode:'distance'});
assert.deepEqual(route.path.map(x=>x.splineId),['a','c','e','d'],
 'Route must not depend on original link array insertion order');
assert.equal(JSON.stringify(links),snapshot,'Planner never mutates Scene data');
// Mid-spline link positions use sampled arc distances, not normalized
// progress multiplied by sampled TOTAL: an arbitrary nonlinear scale.
const partial=[
 L('j1',0,'a',.5,10,10,20),
 L('j1',1,'b',.1,10,1,10),
 L('j2',0,'b',.9,20,9,10),
 L('j2',1,'d',.1,20,1,6),
 L('j1',2,'c',.25,10,.5,2),
 L('j3',0,'c',.75,12,1.5,2),
 L('j3',1,'e',.25,12,.5,2),
 L('j4',0,'e',.75,14,1.5,2),
 L('j4',1,'d',.9,14,5.4,6),
];
route=costRoute(partial,anchor,'d',{mode:'distance',routeMode:'partial',
 startSide:0,goalSide:0});
assert.deepEqual(route.path.map(x=>x.splineId),['a','c','e','d']);
assert.deepEqual(route.path.map(x=>[x.fromProgress,x.toProgress]),
 [[0,.5],[.25,.75],[.25,.75],[.9,0]]);
near(route.estimatedWorldDistance,17.4);
route=costRoute(partial,anchor,'d',{mode:'balanced',penalty:10,
 routeMode:'partial',startSide:0,goalSide:0});
assert.deepEqual(route.path.map(x=>x.splineId),['a','b','d']);
near(route.estimatedWorldDistance,19);
near(route.estimatedRouteCost,39);
assert.throws(()=>costRoute(links,anchor,'d',{mode:'distance',
 routeMode:'invalid'}),/Invalid cost-aware/);
assert.throws(()=>costRoute(links,anchor,'a',{mode:'distance'}),/differ/);
assert.throws(()=>costRoute(links.slice(0,3),anchor,'d',{
 mode:'distance'}),/No cost-aware/);
assert.throws(()=>costRoute([...links,L('j1',0,'z',0,10,0,3)],
 anchor,'d',{mode:'distance'}),/Duplicate/);
assert.throws(()=>costRoute(links.map((l,i)=>i===3?{...l,worldArc:7}:l),
 anchor,'d',{mode:'distance'}),/sampled world arc/);
assert.throws(()=>costRoute(links.map((l,i)=>i===8?{...l,worldTotal:5}:l),
 anchor,'d',{mode:'distance'}),/Inconsistent|sampled world arc/);
console.log('JUNCTION COST MATH PASS: world-arc sampling, shorter-vs-fewer paths, custom penalty, stable tie-breaking, partial, invalid bounds.');
