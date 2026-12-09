'use strict';
const assert=require('node:assert/strict');
const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const project=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spline-resample-math-'));
try{
 cp.execFileSync('tsc',['-p',path.join(project,'tsconfig.runtime.json'),
  '--noEmit','false','--outDir',tmp]);
 const {resampleSpline,adaptiveResampleSpline,chooseAdaptiveSplit}=require(path.join(tmp,'Core/SplineResampleMath.js'));
 const M=require(path.join(tmp,'Core/SplineMath.js'));
 const v=(x=0,y=0,z=0)=>({x,y,z}),linear=(x)=>({
  position:v(x),tangentIn:v(),tangentOut:v(),mode:1,
 });
 const options=(mode,target,tolerance=0.25,space='local')=>({mode,target,tolerance,space});
 const near=(a,b,tol=0.005)=>assert(Math.abs(a-b)<=tol,String(a)+' != '+String(b));
 const straight=[linear(0),linear(4)];
 let result=resampleSpline(straight,false,options('count',9,0.005));
 assert.equal(result.count,9);assert.equal(result.knots.length,9);
 assert(result.estimatedMaxError<0.005);
 near(result.actualSpacing,.5);
 for(let i=0;i<9;i++){
  near(result.knots[i].position.x,i/2);
  near(result.knots[i].position.y,0);
  assert.equal(result.knots[i].mode,4);
 }
 const last=result.knots.at(-1);
 near(last.tangentOut.x,0);
 near(result.knots[0].tangentIn.x,0);
 assert(straight.every(k=>k.mode===1),'No source tangent modes changed');
 result=resampleSpline(straight,false,options('spacing',1,.005));
 assert.equal(result.count,5);
 near(result.actualSpacing,1);
 const world=p=>({x:2*p.x,y:3*p.y,z:4*p.z});
 result=resampleSpline(straight,false,options('spacing',1,.01,'world'),world);
 assert.equal(result.count,9,'World scale doubles curve length and changes count');
 near(result.sourceLength,8);
 near(result.knots[4].position.x,2);

 const rounded=[
  {position:v(0,0),tangentIn:v(0,0),tangentOut:v(1,3),mode:4},
  {position:v(5,0),tangentIn:v(-1,3),tangentOut:v(0,0),mode:4},
 ];
 result=resampleSpline(rounded,false,options('count',12,.25));
 assert.equal(result.knots.length,12);assert(result.estimatedMaxError<=.25);
 near(result.knots[0].position.x,0);near(result.knots.at(-1).position.x,5);
 assert(result.knots.some(k=>Math.abs(k.position.y)>.1));
 const original=M.buildArcLUT(rounded,false,128);
 near(result.sourceLength,original.total,.01);

 const closed=[linear(0),linear(4),{position:v(4,4),tangentIn:v(),tangentOut:v(),mode:1},
  {position:v(0,4),tangentIn:v(),tangentOut:v(),mode:1}];
 result=resampleSpline(closed,true,options('count',16,1));
 assert.equal(result.count,16);assert(result.closed);
 assert(result.knots.every(k=>Number.isFinite(k.tangentIn.x)&&Number.isFinite(k.tangentOut.y)));
 near(result.knots[0].position.x,0);near(result.knots[0].position.y,0);
 near(result.actualSpacing,result.sourceLength/16);

 const corner=[linear(0),linear(2),{position:v(2,5),tangentIn:v(),tangentOut:v(),mode:1},
  {position:v(5,5),tangentIn:v(),tangentOut:v(),mode:1}];
 assert.throws(()=>resampleSpline(corner,false,options('count',2,0.0001)),/deviation|tolerance/);
 assert.throws(()=>resampleSpline(straight,false,options('count',1,.1)),/Knot count/);
 assert.throws(()=>resampleSpline(straight,false,options('count',129,.1)),/Knot count/);
 assert.throws(()=>resampleSpline(straight,true,options('count',2,.1)),/Knot count/);
 assert.throws(()=>resampleSpline(straight,false,options('count',3.5,.1)),/integer/);
 assert.throws(()=>resampleSpline(straight,false,options('spacing',0,.1)),/spacing/);
 assert.throws(()=>resampleSpline(straight,false,options('count',5,0)),/tolerance/);
 assert.throws(()=>resampleSpline(straight,false,options('count',5,.1,'invalid')),/metric/);
 assert.throws(()=>resampleSpline([linear(0),linear(0)],false,options('count',3,.1)),/zero-length/);
 assert.throws(()=>resampleSpline([linear(0),{...linear(2),position:v(NaN)}],false,options('count',3,.1)),/finite/);
 assert.throws(()=>resampleSpline(straight,false,options('count',3,.1),()=>v(Infinity)),/invalid|non-finite/);
 // Valid projected XY/XZ inputs retain their projected inactive axis.
 const xy=[linear(0),{position:v(3,4,0),tangentIn:v(),tangentOut:v(),mode:1}];
 result=resampleSpline(xy,false,options('count',6,.1));
 assert(result.knots.every(k=>k.position.z===0&&k.tangentIn.z===0&&k.tangentOut.z===0));

 // Opt-in proof checks returned cubic controls, not only fitted sample points.
 const continuous=(mode,target,tolerance)=>({...options(mode,target,tolerance),errorMode:'continuous'});
 const snapshot=JSON.stringify(rounded);
 const proved=resampleSpline(rounded,false,continuous('count',12,.25));
 assert.equal(proved.continuousBound.status,'within');
 assert(proved.continuousBound.upperSquared<=.25**2);
 assert.equal(proved.continuousBound.examinedPieces,proved.continuousBound.pieces);
 assert.equal(JSON.stringify(rounded),snapshot);
 const {buildArcCubicCorrespondence}=require(path.join(tmp,'Core/SplineCubicDeviation.js'));
 const sourceLut=M.buildArcLUT(rounded,false,64);
 const boundaries=Array.from({length:proved.count},(_,i)=>i===proved.count-1?sourceLut.total:proved.actualSpacing*i);
 const correspondence=buildArcCubicCorrespondence(sourceLut,boundaries);
 let observed=0;
 for(const {source:a,target:b} of correspondence.pieces){
   for(let j=0;j<=16;j++){
     const t=j/16;
     const p=M.bezier(...M.segment(sourceLut.knots,a.segment,false),a.from+(a.to-a.from)*t);
     const q=M.bezier(...M.segment(proved.knots,b.segment,false),b.from+(b.to-b.from)*t);
     observed=Math.max(observed,M.distance(p,q)**2);
   }
 }
 assert(observed<=proved.continuousBound.upperSquared+1e-12);
 const straightProof=resampleSpline(straight,false,continuous('spacing',1,.005));
 assert.equal(straightProof.count,5);assert.equal(straightProof.continuousBound.status,'within');
 const closedProof=resampleSpline(closed,true,continuous('count',16,1));
 assert.equal(closedProof.continuousBound.status,'within');assert.equal(closedProof.count,16);
 const stationary=resampleSpline([linear(0),linear(4),linear(4)],false,continuous('count',9,.005));
 assert.equal(stationary.continuousBound.status,'within');
 assert.deepEqual(stationary.knots.at(-1).position,v(4));
 assert.throws(()=>resampleSpline(corner,false,continuous('count',2,.0001)),/Continuous Resample deviation/);
 assert.throws(()=>resampleSpline(straight,false,{...continuous('count',9,.005),continuousBudget:{maxNodes:1}}),/unresolved/);
 assert.throws(()=>resampleSpline(straight,false,{...continuous('count',9,.005),space:'world'}),/built-in local metric/);
 assert.throws(()=>resampleSpline(straight,false,continuous('count',9,.005),p=>p),/built-in local metric/);
 assert.throws(()=>resampleSpline(straight,false,{...options('count',9),errorMode:'invalid'}),/error mode/);
 assert.throws(()=>resampleSpline(straight,false,{...options('count',9),continuousBudget:{maxNodes:10}}),/requires continuous/);
 assert.equal(resampleSpline(straight,false,options('count',9,.005)).continuousBound,undefined);
 const worldLinear=[0,-3,0,2,0,0,0,0,-4];
 const worldContinuous={...continuous('spacing',1,.01),space:'world',worldLinear};
 const worldProved=resampleSpline(straight,false,worldContinuous);
 assert.equal(worldProved.count,9);near(worldProved.sourceLength,8);
 assert.equal(worldProved.continuousBound.status,'within');
 assert(worldProved.continuousBound.upperSquared<=.0001);
 assert.throws(()=>resampleSpline(straight,false,{...continuous('count',9,.01),worldLinear}),/requires continuous world/);
 assert.throws(()=>resampleSpline(straight,false,worldContinuous,p=>p),/custom callback/);
 assert.throws(()=>resampleSpline(straight,false,{...worldContinuous,worldLinear:[1,2]}),/affine/);
 assert.throws(()=>resampleSpline(straight,false,{...worldContinuous,worldLinear:Array(9).fill(0)}),/zero-length/);
 // Adaptive nonuniform fit: proof is mandatory and unchanged source is verified.
 const {verifyTopologyReadback}=require(path.join(tmp,'Core/SplineCubicDeviation.js'));
 const adaptLine=adaptiveResampleSpline(straight,false,{tolerance:.005});
 assert.equal(adaptLine.count,2);assert.equal(adaptLine.continuousBound.status,'within');
 assert.deepEqual(adaptLine.adaptiveBoundaries,[0,adaptLine.sourceLength]);
 const adaptiveCorner=[linear(0),linear(8),{...linear(8),position:v(8,2)}];
 const originalCorner=JSON.stringify(adaptiveCorner);
 const adaptive=adaptiveResampleSpline(adaptiveCorner,false,{cornerAngleDegrees:0,tolerance:.02});
 assert(adaptive.count>=3);assert(adaptive.adaptiveWork.knotBoundarySplits>=1);
 assert(adaptive.adaptiveBoundaries.some(d=>Math.abs(d-8)<1e-8));
 assert(adaptive.continuousBound.upperSquared<=.02**2);
 assert.equal(JSON.stringify(adaptiveCorner),originalCorner);
 assert.equal(verifyTopologyReadback(adaptiveCorner,adaptive.knots,false,64,.02,undefined,undefined,adaptive.adaptiveBoundaries).status,'within');
 assert.deepEqual(adaptiveResampleSpline(adaptiveCorner,false,{cornerAngleDegrees:0,tolerance:.02}),adaptive);
 const widths=adaptive.adaptiveBoundaries.slice(1).map((x,i)=>x-adaptive.adaptiveBoundaries[i]);
 assert(Math.max(...widths)>Math.min(...widths)*1.1);
 const loopAdaptive=adaptiveResampleSpline(closed,true,{tolerance:.25});
 assert(loopAdaptive.closed&&loopAdaptive.count>=3);
 assert.equal(verifyTopologyReadback(closed,loopAdaptive.knots,true,64,.25,undefined,undefined,loopAdaptive.adaptiveBoundaries).status,'within');
 const worldAdaptive=adaptiveResampleSpline(straight,false,{tolerance:.01,space:'world',worldLinear});
 near(worldAdaptive.sourceLength,8);assert.equal(worldAdaptive.continuousBound.status,'within');
 assert(worldAdaptive.adaptiveWork.proofWork<=262144);
 assert(worldAdaptive.adaptiveWork.proofNodes<=worldAdaptive.adaptiveWork.proofWork);
 assert.throws(()=>adaptiveResampleSpline(adaptiveCorner,false,{cornerAngleDegrees:0,tolerance:.02,maxKnots:2}),/Knot limit/);
 assert.throws(()=>adaptiveResampleSpline(adaptiveCorner,false,{cornerAngleDegrees:0,tolerance:.02,maxFits:1}),/fitting budget/);
 assert.throws(()=>adaptiveResampleSpline(straight,false,{tolerance:.005,maxProofWork:1}),/proof work budget/);
 assert.throws(()=>adaptiveResampleSpline(straight,false,{tolerance:.005,space:'world'}),/affine/);
 assert.throws(()=>adaptiveResampleSpline(straight,false,{tolerance:.005,maxKnots:129}),/budget/);
 assert.throws(()=>verifyTopologyReadback(adaptiveCorner,adaptive.knots,false,64,.02,undefined,undefined,[0,0,10]),/boundaries/);
 // Refinement never sacrifices the proved seed or exceeds shared budgets.
 const unrefined=adaptiveResampleSpline(adaptiveCorner,false,{cornerAngleDegrees:0,tolerance:.02,maxRefinementAttempts:0});
 assert.equal(unrefined.adaptiveWork.refinementAttempts,0);
 assert.equal(unrefined.adaptiveWork.removedKnots,0);
 assert.equal(adaptive.count,unrefined.count-adaptive.adaptiveWork.removedKnots);
 assert(adaptive.adaptiveWork.refinementAttempts>0);
 assert(adaptive.adaptiveWork.refinementAttempts<=32);
 assert.equal(adaptive.adaptiveBoundaries[0],0);
 assert.equal(adaptive.adaptiveBoundaries.at(-1),adaptive.sourceLength);
 assert(adaptive.adaptiveBoundaries.every(d=>unrefined.adaptiveBoundaries.includes(d)));
 const exhausted=adaptiveResampleSpline(adaptiveCorner,false,{cornerAngleDegrees:0,tolerance:.02,maxFits:unrefined.adaptiveWork.fits,maxProofWork:unrefined.adaptiveWork.proofWork});
 assert.deepEqual(exhausted.knots,unrefined.knots);
 assert.deepEqual(exhausted.continuousBound,unrefined.continuousBound);
 assert.equal(exhausted.adaptiveWork.refinementLimited,true);
 assert(exhausted.adaptiveWork.fits<=unrefined.adaptiveWork.fits);
 assert(exhausted.adaptiveWork.proofWork<=unrefined.adaptiveWork.proofWork);
 assert.equal(verifyTopologyReadback(adaptiveCorner,exhausted.knots,false,64,.02,undefined,undefined,exhausted.adaptiveBoundaries).status,'within');
 const capped=adaptiveResampleSpline(closed,true,{tolerance:.25,maxRefinementAttempts:1});
 assert(capped.adaptiveWork.refinementAttempts<=1);
 assert(capped.count>=3);assert.deepEqual(capped.knots[0].position,v());
 assert.equal(verifyTopologyReadback(closed,capped.knots,true,64,.25,undefined,undefined,capped.adaptiveBoundaries).status,'within');
 assert.throws(()=>adaptiveResampleSpline(straight,false,{tolerance:.005,maxRefinementAttempts:-1}),/budget/);
 assert.throws(()=>adaptiveResampleSpline(straight,false,{tolerance:.005,maxRefinementAttempts:129}),/budget/);
 // Piece-local witness is mapped through the target parameter interval.
 assert.deepEqual(chooseAdaptiveSplit(10,20,.4,.8,.5,new Set()),{distance:16,kind:'witness'});
 assert.deepEqual(chooseAdaptiveSplit(0,10,0,.1,0,new Set()),{distance:2,kind:'witness'});
 assert.deepEqual(chooseAdaptiveSplit(0,10,.9,1,1,new Set()),{distance:8,kind:'witness'});
 assert.deepEqual(chooseAdaptiveSplit(0,10,.1,.2,undefined,new Set()),{distance:5,kind:'midpoint'});
 assert.deepEqual(chooseAdaptiveSplit(0,10,.3,.5,.5,new Set([5,3])),{distance:3,kind:'authored'});
 assert.deepEqual(chooseAdaptiveSplit(0,10,0,0,0,new Set([0,10])),{distance:2,kind:'witness'});
 assert.throws(()=>chooseAdaptiveSplit(1,1,0,1,.5,new Set()),/split evidence/);
 assert.throws(()=>chooseAdaptiveSplit(0,10,0,1,NaN,new Set()),/split evidence/);
 assert.throws(()=>chooseAdaptiveSplit(1,1+Number.EPSILON,0,1,.5,new Set()),/progress/);
 assert(adaptive.adaptiveWork.witnessPositionSplits+adaptive.adaptiveWork.knotBoundarySplits<adaptive.adaptiveWork.attempts);
 assert.equal(adaptLine.adaptiveWork.witnessPositionSplits,0);
 const lobe=adaptiveResampleSpline(rounded,false,{tolerance:.05,maxRefinementAttempts:0});
 assert(lobe.adaptiveWork.witnessPositionSplits>0);
 assert.equal(verifyTopologyReadback(rounded,lobe.knots,false,64,.05,undefined,undefined,lobe.adaptiveBoundaries).status,'within');
 // Default protected corners are seeded and cannot be pruned, even under loose tolerance.
 const protectedFit=adaptiveResampleSpline(adaptiveCorner,false,{tolerance:10});
 assert.equal(protectedFit.count,3);assert.equal(protectedFit.adaptiveWork.protectedCorners,1);
 assert.deepEqual(protectedFit.knots[1].position,v(8));
 const pc=protectedFit.knots[1];assert(pc.tangentIn.x<0&&pc.tangentOut.y>0);
 near(pc.tangentIn.y,0,1e-10);near(pc.tangentOut.x,0,1e-10);
 assert.deepEqual(protectedFit.adaptiveBoundaries,[0,8,protectedFit.sourceLength]);
 assert.equal(verifyTopologyReadback(adaptiveCorner,protectedFit.knots,false,64,10,undefined,undefined,protectedFit.adaptiveBoundaries,45).status,'within');
 const changed=JSON.parse(JSON.stringify(protectedFit.knots));changed[1].position.y=.00001;
 assert.throws(()=>verifyTopologyReadback(adaptiveCorner,changed,false,64,10,undefined,undefined,protectedFit.adaptiveBoundaries,45),/protected corner/);
 const wrongDirection=JSON.parse(JSON.stringify(protectedFit.knots));wrongDirection[1].tangentOut=v(1,0);
 assert.throws(()=>verifyTopologyReadback(adaptiveCorner,wrongDirection,false,64,10,undefined,undefined,protectedFit.adaptiveBoundaries,45),/corner tangent/);
 assert.equal(verifyTopologyReadback(adaptiveCorner,wrongDirection,false,64,10,undefined,undefined,protectedFit.adaptiveBoundaries,0).status,'within');
 assert.throws(()=>adaptiveResampleSpline(adaptiveCorner,false,{tolerance:10,maxKnots:2}),/protected corners/);
 const loose=adaptiveResampleSpline(adaptiveCorner,false,{tolerance:10,cornerAngleDegrees:0});
 assert.equal(loose.count,2);assert.equal(loose.adaptiveWork.protectedCorners,0);
 const square=adaptiveResampleSpline(closed,true,{tolerance:10});
 assert.equal(square.count,4);assert.equal(square.adaptiveWork.protectedCorners,4);
 assert.deepEqual(square.knots.map(k=>k.position),closed.map(k=>k.position));
 assert(square.knots[0].tangentIn.y>0&&square.knots[0].tangentOut.x>0);
 assert.equal(verifyTopologyReadback(closed,square.knots,true,64,10,undefined,undefined,square.adaptiveBoundaries,45).status,'within');
 const diagonal=[linear(0),linear(4),{...linear(4),position:v(8,2)}];
 const localCorner=adaptiveResampleSpline(diagonal,false,{tolerance:10});
 assert.equal(localCorner.adaptiveWork.protectedCorners,0);
 const scaleY=[1,0,0,0,4,0,0,0,1];
 const worldCorner=adaptiveResampleSpline(diagonal,false,{tolerance:10,space:'world',worldLinear:scaleY});
 assert.equal(worldCorner.adaptiveWork.protectedCorners,1);
 assert.deepEqual(worldCorner.knots[1].position,v(4));
 assert.equal(verifyTopologyReadback(diagonal,worldCorner.knots,false,64,10,scaleY,undefined,worldCorner.adaptiveBoundaries,45).status,'within');
 assert.throws(()=>adaptiveResampleSpline(straight,false,{tolerance:.1,cornerAngleDegrees:181}),/corner angle/);
 // Cached vs uncached is bit-for-bit identical excluding cache telemetry.
 const withoutCache=({adaptiveCache,correspondenceCache,...result})=>result;
 const uncached=adaptiveResampleSpline(rounded,false,{tolerance:.05,proofCacheEntries:0});
 const cached=adaptiveResampleSpline(rounded,false,{tolerance:.05,cacheAdmission:'eager'});
 assert.deepEqual(withoutCache(cached),withoutCache(uncached));
 assert(cached.adaptiveCache.sourceHits>0);
 assert(cached.adaptiveCache.computedNodes<=uncached.adaptiveCache.computedNodes);
 assert.equal(uncached.adaptiveCache.computedNodes,uncached.adaptiveWork.proofNodes);
 assert.equal(uncached.adaptiveCache.proofHits,0);
 assert.throws(()=>adaptiveResampleSpline(straight,false,{tolerance:.01,proofCacheEntries:-1}),/capacity/);
 const noArcCache=adaptiveResampleSpline(rounded,false,{tolerance:.05,correspondenceCachePieces:0});
 assert.deepEqual(withoutCache(cached),withoutCache(noArcCache));
 assert(cached.correspondenceCache.spanHits>0);
 assert(cached.correspondenceCache.builtPieces<noArcCache.correspondenceCache.builtPieces);
 assert(cached.correspondenceCache.storedPieces<=32768);
 assert.equal(noArcCache.correspondenceCache.spanHits,0);
 assert.throws(()=>adaptiveResampleSpline(straight,false,{tolerance:.01,correspondenceCachePieces:-1}),/capacity/);
 // Default admission retains nothing for a single-candidate success.
 for(const one of [adaptLine,protectedFit,square]){
   assert.equal(one.adaptiveWork.attempts,1);
   assert.equal(one.adaptiveWork.refinementAttempts,0);
   assert.equal(one.adaptiveCache.sourceEntries,0);
   assert.equal(one.adaptiveCache.proofEntries,0);
   assert.equal(one.adaptiveCache.computedNodes,one.adaptiveWork.proofNodes);
   assert.equal(one.correspondenceCache.storedPieces,0);
   assert.equal(one.correspondenceCache.fallbackCalls,1);
 }
 const lazy=adaptiveResampleSpline(rounded,false,{tolerance:.05});
 assert.deepEqual(withoutCache(lazy),withoutCache(cached));
 assert.deepEqual(withoutCache(lazy),withoutCache(uncached));
 assert(lazy.adaptiveCache.proofHits>0);
 assert(lazy.correspondenceCache.spanHits>0);
 assert(lazy.adaptiveCache.computedNodes<=uncached.adaptiveCache.computedNodes);
 assert(lazy.correspondenceCache.storedPieces<=32768);
 const fixedCapacity=adaptiveResampleSpline(rounded,false,{tolerance:.05,proofCacheEntries:4096,correspondenceCachePieces:32768});
 assert.deepEqual(withoutCache(lazy),withoutCache(fixedCapacity));
 assert.equal(fixedCapacity.adaptiveCache.capacity,4096);
 assert.equal(fixedCapacity.correspondenceCache.capacity,32768);
 assert(lazy.adaptiveCache.capacity<4096&&lazy.correspondenceCache.capacity<32768);
 assert(lazy.adaptiveCache.sourceEntries<=lazy.adaptiveCache.capacity);
 assert(lazy.adaptiveCache.proofEntries<=lazy.adaptiveCache.capacity);
 assert(lazy.correspondenceCache.storedPieces<=lazy.correspondenceCache.capacity);
 const tinyCapacity=adaptiveResampleSpline(rounded,false,{tolerance:.05,proofCacheEntries:1,correspondenceCachePieces:1});
 assert.deepEqual(withoutCache(lazy),withoutCache(tinyCapacity));
 assert(tinyCapacity.adaptiveCache.proofEntries<=1&&tinyCapacity.correspondenceCache.storedPieces<=1);
 const {adaptiveCacheCapacity}=require(path.join(tmp,'Core/SplineResampleMath.js'));
 assert.deepEqual(adaptiveCacheCapacity(32,262144),{proofEntries:128,correspondencePieces:256});
 assert.deepEqual(adaptiveCacheCapacity(16384,262144),{proofEntries:4096,correspondencePieces:32768});
 assert.deepEqual(adaptiveCacheCapacity(128,64),{proofEntries:64,correspondencePieces:64});
 assert.throws(()=>adaptiveCacheCapacity(0,64),/workload/);
 assert.throws(()=>adaptiveCacheCapacity(32,NaN),/workload/);
 // Experimental overlap policy cannot alter geometry, proof or work budgets.
 const overlap=adaptiveResampleSpline(rounded,false,{tolerance:.05,cacheAdmission:'overlap'});
 assert.deepEqual(withoutCache(overlap),withoutCache(lazy));
 assert(overlap.adaptiveCache.proofEntries<=overlap.adaptiveCache.capacity);
 assert(overlap.correspondenceCache.storedPieces<=overlap.correspondenceCache.capacity);
 const overlapRepeat=adaptiveResampleSpline(rounded,false,{tolerance:.05,cacheAdmission:'overlap'});
 assert.deepEqual(overlapRepeat,overlap);
 for(const options of [
  {tolerance:.05,maxRefinementAttempts:0},
  {tolerance:.05,proofCacheEntries:0,correspondenceCachePieces:0},
  {tolerance:.05,proofCacheEntries:1,correspondenceCachePieces:1}]){
  assert.deepEqual(withoutCache(adaptiveResampleSpline(rounded,false,{...options,cacheAdmission:'overlap'})),
   withoutCache(adaptiveResampleSpline(rounded,false,options)));
 }
 const stable=adaptiveResampleSpline(rounded,false,{tolerance:.05,cacheAdmission:'stableSpans'});
 assert.deepEqual(withoutCache(stable),withoutCache(lazy));
 assert.deepEqual(adaptiveResampleSpline(rounded,false,{tolerance:.05,cacheAdmission:'stableSpans'}),stable);
 for(const opts of [{tolerance:.05,maxRefinementAttempts:0},{tolerance:.05,proofCacheEntries:0,correspondenceCachePieces:0},
  {tolerance:.05,proofCacheEntries:1,correspondenceCachePieces:1},
  {tolerance:.1,space:'world',worldLinear}]){
  assert.deepEqual(withoutCache(adaptiveResampleSpline(rounded,false,{...opts,cacheAdmission:'stableSpans'})),
   withoutCache(adaptiveResampleSpline(rounded,false,opts)));
 }
 const noCaches=adaptiveResampleSpline(rounded,false,{tolerance:.05,proofCacheEntries:0,correspondenceCachePieces:0});
 assert.deepEqual(withoutCache(lazy),withoutCache(noCaches));
 assert.equal(noCaches.adaptiveCache.proofEntries,0);assert.equal(noCaches.correspondenceCache.storedPieces,0);
 assert.throws(()=>adaptiveResampleSpline(straight,false,{tolerance:.01,cacheAdmission:'invalid'}),/admission/);
 // Actual installable JSON fixtures, interpreted as resolved Broken knots.
 const {parseSplineJSON}=require('../src/SplineJsonInterop');
 const fixtureFolder=path.join(project,'examples/installable/Topology/AdaptiveResample');
 function checkFixture(file,tolerance,cornerAngleDegrees,expectedCount,expectedCorners,world=false){
  const model=parseSplineJSON(fs.readFileSync(path.join(fixtureFolder,file),'utf8'));
  const source=model.knots.map(k=>({position:v(...k.position),tangentIn:v(...k.tangentIn),tangentOut:v(...k.tangentOut),mode:4,tension:1/3}));
  const matrix=world?[model.localTransform.scale[0],0,0,0,model.localTransform.scale[1],0,0,0,model.localTransform.scale[2]]:undefined;
  const opts={tolerance,cornerAngleDegrees,samplesPerCurve:model.samplesPerCurve,...(matrix?{space:'world',worldLinear:matrix}:{})};
  const plan=adaptiveResampleSpline(source,model.closed,opts);
  if(expectedCount!==null)assert.equal(plan.count,expectedCount,file);
  else assert(plan.count<source.length,file+' must reduce knots');
  assert.equal(plan.adaptiveWork.protectedCorners,expectedCorners,file);
  assert.equal(verifyTopologyReadback(source,plan.knots,model.closed,model.samplesPerCurve,tolerance,matrix,undefined,plan.adaptiveBoundaries,cornerAngleDegrees).status,'within');
  const hidden=model.dimension===1?'z':model.dimension===2?'y':null;
  if(hidden)assert(plan.knots.every(k=>[k.position,k.tangentIn,k.tangentOut].every(p=>p[hidden]===0)));
  return {source,plan,opts};
 }
 checkFixture('Straight17.json',.02,45,2,0);
 const fixtureCorner=checkFixture('CornerXY.json',.02,45,3,1);
 checkFixture('ClosedRectangleXZ.json',.02,45,4,4);
 const denseFixture=checkFixture('DenseCurve3D.json',.15,45,null,0);
 assert(denseFixture.plan.knots.some(k=>Math.abs(k.position.z)+Math.abs(k.tangentOut.z)>0));
 checkFixture('WorldCornerXY.json',10,45,2,0);
 checkFixture('WorldCornerXY.json',10,45,3,1,true);
 checkFixture('CornerXY.json',10,0,2,0);
 assert.throws(()=>adaptiveResampleSpline(fixtureCorner.source,false,{...fixtureCorner.opts,maxKnots:2}),/protected corners/);
 console.log('RESAMPLE MATH PASS: Count/spacing, affine World length, curved fit, closed seam, tolerance, finite/2D guards.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
