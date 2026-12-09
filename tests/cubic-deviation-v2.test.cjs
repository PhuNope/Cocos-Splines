'use strict';
const assert=require('node:assert/strict'),cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spline-cubic-bound-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',tmp]);
 const {boundPairedCubicDeviation:bound,boundPiecewiseCubicDeviation:piecewise,buildArcCubicCorrespondence:arcPairs,createPiecewiseDeviationSession,createArcCorrespondenceSession}=require(path.join(tmp,'Core/SplineCubicDeviation.js'));
 const M=require(path.join(tmp,'Core/SplineMath.js'));
 const refOut=path.join(tmp,'reference');
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',refOut,path.join(root,'tests/fixtures/cubic-subdivision-reference.ts')]);
 const {referenceBound}=require(path.join(refOut,'cubic-subdivision-reference.js'));
 const v=(x=0,y=0,z=0)=>({x,y,z}),zero=[v(),v(),v(),v()];
 const c=[v(),v(0,1),v(0,-1),v()];
 assert.equal(bound(c,c,1e-12).upperSquared,0);
 assert.equal(bound(zero,c,.3,{maxDepth:0}).status,'unresolved');
 const tight=bound(zero,c,.3);
 assert.equal(tight.status,'within');assert(tight.upperSquared<=.09);
 const fail=bound(zero,c,.2);
 assert.equal(fail.status,'exceeds');assert(fail.lowerSquared>.04);
 assert(fail.witnessParameter>0&&fail.witnessParameter<1);
 const witnessDistance=M.distance(M.bezier(...zero,fail.witnessParameter),M.bezier(...c,fail.witnessParameter));
 assert(witnessDistance**2>=fail.lowerSquared-1e-12&&witnessDistance>.2);
 assert.equal(tight.witnessParameter,undefined);
 assert.equal(bound(zero,c,.3,{maxDepth:0}).witnessParameter,undefined);
 assert.equal(bound(zero,c,.3,{maxNodes:1}).status,'unresolved');
 const shift=c.map(p=>v(p.x+2,p.y,p.z));
 assert.equal(bound(c,shift,1).status,'exceeds');
 assert.equal(bound(c,shift,2.01).status,'within');
 const affine=p=>v(2*p.x+3*p.y+20,4*p.y-7,p.z*.5);
 assert.equal(bound(zero.map(affine),c.map(affine),1).status,'exceeds');
 const snapshot=JSON.stringify(c);
 let seed=89;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296*4-2;};
 for(let i=0;i<60;i++){
   const a=Array.from({length:4},()=>v(rand(),rand(),rand()));
   const b=Array.from({length:4},()=>v(rand(),rand(),rand()));
   const tolerance=.5+i%5*.8,r=bound(a,b,tolerance);
   let measured=0;
   for(let j=0;j<=1024;j++){const t=j/1024,d=M.distance(M.bezier(...a,t),M.bezier(...b,t));measured=Math.max(measured,d*d);}
   if(r.status==='within')assert(measured<=tolerance*tolerance+1e-12);
   if(r.upperSquared!==null)assert(measured<=r.upperSquared+1e-12);
   assert(r.lowerSquared<=measured+.001);
 }
 // Exact previous DFS parity, not just dense sampled geometric agreement.
 const matrices=[undefined,[0,-3,0,2,0,0,0,0,.5],[1,-.2,0,0,2,0,0,0,-1],Array(9).fill(0)];
 for(let i=0;i<240;i++){
   const a=Array.from({length:4},()=>v(rand(),rand(),rand())),b=Array.from({length:4},()=>v(rand(),rand(),rand()));
   const tolerance=.1+(i%19)*.25,maxDepth=i%9,maxNodes=[1,2,3,7,63,8191][i%6],worldLinear=matrices[i%4];
   assert.deepEqual(bound(a,b,tolerance,{maxDepth,maxNodes,worldLinear}),referenceBound(a,b,tolerance,maxDepth,maxNodes,worldLinear));
 }
 for(const tolerance of [.2,.3,Number.MIN_VALUE,1e308])for(const maxDepth of [0,1,4,16,24])for(const maxNodes of [1,2,3,7,65535]){
   assert.deepEqual(bound(zero,c,tolerance,{maxDepth,maxNodes}),referenceBound(zero,c,tolerance,maxDepth,maxNodes));
 }
 for(const magnitude of [1e-150,1e150,1e308]){
   const large=c.map(p=>v(p.x*magnitude,p.y*magnitude,p.z*magnitude));
   assert.deepEqual(bound(zero,large,magnitude*.3),referenceBound(zero,large,magnitude*.3));
 }
 assert.equal(JSON.stringify(c),snapshot);
 assert.equal(bound(zero,zero,Number.MIN_VALUE).status,'unresolved');
 assert.equal(bound(zero,[v(1e308),v(),v(),v()],1).status,'unresolved');
 assert.throws(()=>bound(zero,c,0),/Invalid/);
 assert.throws(()=>bound(zero,c,1,{maxNodes:0}),/Invalid/);
 assert.throws(()=>bound(zero,[v(),v(NaN),v(),v()],1),/Invalid/);
 // Shared blossom restriction must reproduce the original outward interval
 // endpoints exactly, including stationary ranges and extreme finite input.
 const {loadRestrictionPair}=require('./fixtures/cubic-restriction-reference.cjs');
 const restriction=loadRestrictionPair(path.join(tmp,'Core/SplineCubicDeviation.js'));
 const compareRestriction=(controls,from,to)=>{
  assert.deepEqual(restriction.optimized.testRestrict(controls,from,to),
   restriction.reference.testRestrict(controls,from,to));
 };
 for(let i=0;i<240;i++){
  const scale=[1,1e-150,1e150,1e308][i%4];
  const a=Array.from({length:4},()=>v(rand()*.25*scale,rand()*.25*scale,rand()*.25*scale));
  const bounds=[0,Number.MIN_VALUE,.1,.3333333333333333,.5,1-Number.EPSILON,1].sort((a,b)=>a-b);
  for(let j=0;j<bounds.length;j++){
   compareRestriction(a,bounds[j],bounds[j]);
   if(j+1<bounds.length)compareRestriction(a,bounds[j],bounds[j+1]);
  }
  const x=(rand()+2)/4,y=(rand()+2)/4;
  compareRestriction(a,Math.min(x,y),Math.max(x,y));
 }
 // Compare complete piecewise proof, including budget and witness fields,
 // through the same public validation path with the frozen restriction.
 for(let i=0;i<120;i++){
  const a=[Array.from({length:4},()=>v(rand(),rand(),rand()))];
  const b=[Array.from({length:4},()=>v(rand(),rand(),rand()))];
  const x=.1+(i%7)*.11,y=.2+(i%5)*.13;
  const pieces=[
   {source:{segment:0,from:0,to:x},target:{segment:0,from:0,to:y}},
   {source:{segment:0,from:x,to:x},target:{segment:0,from:y,to:(1+y)/2}},
   {source:{segment:0,from:x,to:1},target:{segment:0,from:(1+y)/2,to:1}}];
  const opts={maxDepth:i%9,maxNodes:[1,2,7,63,8191][i%5],worldLinear:matrices[i%4]};
  assert.deepEqual(restriction.optimized.boundPiecewiseCubicDeviation(a,b,pieces,.1+i%11*.3,opts),
   restriction.reference.boundPiecewiseCubicDeviation(a,b,pieces,.1+i%11*.3,opts));
 }
 // Exact linear parameter correspondence between one and two cubics.
 const line=(a,b)=>[v(a),v((2*a+b)/3),v((a+2*b)/3),v(b)];
 const range=(segment,from,to)=>({segment,from,to});
 const pair=(source,target)=>({source,target});
 const two=[pair(range(0,0,.5),range(0,0,1)),pair(range(0,.5,1),range(1,0,1))];
 const source=[line(0,6)],target=[line(0,3),line(3,6)];
 const proof=piecewise(source,target,two,1e-8);
 assert.equal(proof.status,'within');assert.equal(proof.examinedPieces,2);
 assert(proof.upperSquared<=1e-16);
 // Cache parity: source snapshot, same controls under different indices,
 // changed controls, tighter budget and bounded storage.
 const session=createPiecewiseDeviationSession(source,1e-8,{},8);
 assert.deepEqual(session.bound(target,two),proof);
 assert.deepEqual(session.bound(target,two),proof);
 assert.equal(session.stats().proofHits,2);
 assert.equal(session.stats().computedNodes,proof.visited);
 assert.deepEqual(session.bound(target,two,1),piecewise(source,target,two,1e-8,{maxNodes:1}));
 const deferred=createPiecewiseDeviationSession(source,1e-8,{},8,true);
 assert.deepEqual(deferred.bound(target,two),proof);
 assert.equal(deferred.stats().sourceEntries,0);assert.equal(deferred.stats().proofEntries,0);
 assert.equal(deferred.stats().computedNodes,proof.visited);
 assert.deepEqual(deferred.bound(target,two),proof);
 assert.equal(deferred.stats().proofEntries,2);assert.equal(deferred.stats().proofHits,0);
 assert.deepEqual(deferred.bound(target,two),proof);
 assert.equal(deferred.stats().proofHits,2);assert.equal(deferred.stats().computedNodes,proof.visited*2);
 const mutable=[line(0,6)],fixed=createPiecewiseDeviationSession(mutable,1e-8,{},1);
 mutable[0][0].x=999;
 assert.deepEqual(fixed.bound(target,two),proof);
 assert.deepEqual(fixed.bound(target,two),proof);
 assert(fixed.stats().sourceEntries<=1&&fixed.stats().proofEntries<=1);
 const disabled=createPiecewiseDeviationSession(source,1e-8,{},0);
 assert.deepEqual(disabled.bound(target,two),proof);
 assert.equal(disabled.stats().proofEntries,0);
 assert.equal(disabled.stats().computedNodes,proof.visited);
 assert.throws(()=>createPiecewiseDeviationSession(source,1e-8,{},16385),/capacity/);
 const shifted=[line(0,3),line(3,7)];
 const violation=piecewise(source,shifted,two,.1);
 assert.equal(violation.status,'exceeds');assert.equal(violation.witnessPiece,1);
 const shiftedExpected=piecewise(source,shifted,two,1e-8);
 assert.deepEqual(session.bound(shifted,two),shiftedExpected);
 assert.deepEqual(session.bound(shifted,two),shiftedExpected);
 assert(session.stats().sourceHits>0);
 const wp=two[violation.witnessPiece],wu=violation.witnessParameter;
 assert(wu>=0&&wu<=1);
 const wd=M.distance(M.bezier(...source[wp.source.segment],wp.source.from+(wp.source.to-wp.source.from)*wu),M.bezier(...shifted[wp.target.segment],wp.target.from+(wp.target.to-wp.target.from)*wu));
 assert(wd>.1&&wd**2>=violation.lowerSquared-1e-12);
 assert.equal(piecewise(source,target,two,1e-8,{maxNodes:1}).status,'unresolved');
 assert.equal(piecewise(source,target,two,1e-8,{maxNodes:1}).upperSquared,null);
 // Constant parameter on one path covers a genuine degenerate span on the other.
 const pause=[pair(range(0,0,0),range(0,0,1)),pair(range(0,0,1),range(1,0,1))];
 assert.equal(piecewise(source,[line(0,0),line(0,6)],pause,1e-8).status,'within');
 const loop=[line(0,6),line(6,0)],loopSplit=[...target,line(6,3),line(3,0)];
 const loopPairs=[...two,pair(range(1,0,.5),range(2,0,1)),pair(range(1,.5,1),range(3,0,1))];
 assert.equal(piecewise(loop,loopSplit,loopPairs,1e-8,{closed:true}).status,'within');
 assert.throws(()=>piecewise(source,target,two,1,{closed:true}),/seam/);
 assert.throws(()=>piecewise(source,target,two.slice(0,1),1),/Incomplete/);
 assert.throws(()=>piecewise(source,target,[two[0],pair(range(0,.6,1),range(1,0,1))],1),/gap/);
 assert.throws(()=>piecewise(source,target,[two[0],pair(range(0,.4,1),range(1,0,1))],1),/overlap/);
 assert.throws(()=>piecewise(source,[line(0,3),line(4,6)],two,1),/Disconnected/);
 assert.throws(()=>piecewise(source,target,[pair(range(0,0,0),range(0,0,0)),...two],1),/no parameter progress/);
 // Non-dyadic interval restriction: sample a deliberately perturbed pairing.
 const boundary=.37;
 const custom=[pair(range(0,0,boundary),range(0,0,1)),pair(range(0,boundary,1),range(1,0,1))];
 const broad=piecewise(source,target,custom,2);
 assert.equal(broad.status,'within');
 let observed=0;
 for(const piece of custom)for(let i=0;i<=1024;i++){
   const t=i/1024,a=piece.source,b=piece.target;
   const p=M.bezier(...source[a.segment],a.from+(a.to-a.from)*t);
   const q=M.bezier(...target[b.segment],b.from+(b.to-b.from)*t);
   observed=Math.max(observed,M.distance(p,q)**2);
 }
 assert(observed<=broad.upperSquared+1e-12);
 // Automatically sweep source chord LUT cells and fit-span boundaries.
 const knot=x=>({position:v(x),tangentIn:v(-1),tangentOut:v(1),mode:4});
 const uniformLut=M.buildArcLUT([knot(0),knot(3),knot(6)],false,4);
 const automatic=arcPairs(uniformLut,[0,1.3,4.7,uniformLut.total]);
 assert.equal(automatic.sourceSegments,2);assert.equal(automatic.targetSegments,3);
 assert.equal(automatic.pieces.length,10);
 assert.equal(piecewise([line(0,3),line(3,6)],[line(0,1.3),line(1.3,4.7),line(4.7,6)],automatic.pieces,1e-8).status,'within');
 const frozen=JSON.stringify(uniformLut);arcPairs(uniformLut,[0,uniformLut.total]);assert.equal(JSON.stringify(uniformLut),frozen);
 // Source flat interval at beginning and target zero spans at both ends.
 const flatLut={...uniformLut,lengths:[0,0,0,0,0,.75,1.5,2.25,3],total:3};
 const flat=arcPairs(flatLut,[0,0,3,3]);
 assert.equal(flat.sourceZeroCells,4);assert.equal(flat.targetZeroSpans,2);
 assert.equal(piecewise([line(0,0),line(0,3)],[line(0,0),line(0,3),line(3,3)],flat.pieces,1e-8).status,'within');
 // A zero-chord cell is not proof of constant geometry: an excursion fails.
 const excursion=piecewise([[v(),v(0,4),v(0,4),v()],line(0,3)],[line(0,0),line(0,3),line(3,3)],flat.pieces,.1);
 assert.equal(excursion.status,'exceeds');
 const loopLut={...uniformLut,closed:true};
 const autoLoop=arcPairs(loopLut,[0,1.5,3,4.5,6]);
 assert.equal(autoLoop.closed,true);
 assert.equal(piecewise([line(0,3),line(3,0)],[line(0,1.5),line(1.5,3),line(3,1.5),line(1.5,0)],autoLoop.pieces,1e-8,{closed:autoLoop.closed}).status,'within');
 assert.throws(()=>arcPairs(uniformLut,[0,7,6]),/monotone/);
 assert.throws(()=>arcPairs(uniformLut,[0,5]),/coverage/);
 assert.throws(()=>arcPairs({...uniformLut,ts:[...uniformLut.ts.slice(0,8),.99]},[0,6]),/uniform/);
 assert.throws(()=>arcPairs({...uniformLut,lengths:[0,1,2,3,2,4,5,5.5,6]},[0,6]),/monotone/);
 assert.throws(()=>arcPairs({...uniformLut,steps:257},[0,6]),/Invalid/);
 // A legitimate generated non-dyadic grid must not produce a gap at a knot.
 const nonDyadic=M.buildArcLUT([knot(0),knot(3),knot(6)],false,7);
 const nonDyadicPairs=arcPairs(nonDyadic,[0,2.1,nonDyadic.total]);
 assert.equal(piecewise([line(0,3),line(3,6)],[line(0,2.1),line(2.1,6)],nonDyadicPairs.pieces,1e-8).status,'within');
 // Span cache parity with exact legacy sweep, including target index shifts,
 // non-dyadic grids, source mutation isolation, output aliasing and zero cells.
 const arcSession=createArcCorrespondenceSession(nonDyadic,128);
 const bounds=[0,1.3,4.7,nonDyadic.total];
 const expected=arcPairs(nonDyadic,bounds);
 const cachedArc=arcSession.build(bounds);
 assert.deepEqual(cachedArc,expected);
 cachedArc.pieces[0].source.from=.9;
 assert.deepEqual(arcSession.build(bounds),expected);
 const shiftedBounds=[0,.5,1.3,4.7,nonDyadic.total];
 assert.deepEqual(arcSession.build(shiftedBounds),arcPairs(nonDyadic,shiftedBounds));
 assert(arcSession.stats().spanHits>=5);
 assert(arcSession.stats().reusedPieces>0);
 assert(arcSession.stats().storedPieces<=128);
 for(let i=0;i<80;i++){
   const cuts=[0,...Array.from({length:1+i%8},()=>((rand()+2)/4)*nonDyadic.total),nonDyadic.total].sort((a,b)=>a-b);
   assert.deepEqual(arcSession.build(cuts),arcPairs(nonDyadic,cuts));
 }
 const deferredArc=createArcCorrespondenceSession(nonDyadic,128,true);
 assert.deepEqual(deferredArc.build(bounds),expected);
 assert.equal(deferredArc.stats().entries,0);assert.equal(deferredArc.stats().storedPieces,0);
 assert.equal(deferredArc.stats().fallbackCalls,1);
 assert.deepEqual(deferredArc.build(bounds),expected);
 assert.equal(deferredArc.stats().entries,3);
 assert.deepEqual(deferredArc.build(shiftedBounds),arcPairs(nonDyadic,shiftedBounds));
 assert.equal(deferredArc.stats().spanHits,2);
 const tinyArc=createArcCorrespondenceSession(uniformLut,1);
 assert.deepEqual(tinyArc.build([0,6]),arcPairs(uniformLut,[0,6]));
 assert(tinyArc.stats().storedPieces<=1);
 const mutableGrid={...uniformLut,lengths:uniformLut.lengths.slice(),ts:uniformLut.ts.slice()};
 const isolated=createArcCorrespondenceSession(mutableGrid);
 mutableGrid.lengths[1]=999;mutableGrid.ts[1]=.9;
 assert.deepEqual(isolated.build([0,6]),arcPairs(uniformLut,[0,6]));
 const stationaryArc=createArcCorrespondenceSession(flatLut);
 assert.deepEqual(stationaryArc.build([0,0,3,3]),flat);
 assert.equal(stationaryArc.stats().fallbackCalls,1);
 assert.deepEqual(arcSession.build([0,0,nonDyadic.total]),arcPairs(nonDyadic,[0,0,nonDyadic.total]));
 const closedArc=createArcCorrespondenceSession(loopLut);
 assert.deepEqual(closedArc.build([0,1.5,3,4.5,6]),autoLoop);
 assert.throws(()=>arcSession.build([0,7,6]),/monotone/);
 assert.throws(()=>createArcCorrespondenceSession(uniformLut,65537),/capacity/);
 const offArc=createArcCorrespondenceSession(uniformLut,0);
 assert.deepEqual(offArc.build([0,6]),arcPairs(uniformLut,[0,6]));
 assert.equal(offArc.stats().fallbackCalls,1);
 // Packed cache parity with the former object cache, including mutable
 // output isolation, stationary fallback and exact successful-call counters.
 const {loadArcSessionPair}=require('./fixtures/arc-session-reference.cjs');
 const arcPair=loadArcSessionPair(path.join(tmp,'Core/SplineCubicDeviation.js'));
 for(const grid of [uniformLut,nonDyadic,loopLut,flatLut]){
  for(const capacity of [0,1,8,128,65536])for(const deferred of [false,true]){
   const a=arcPair.optimized(grid,capacity,deferred),b=arcPair.reference(grid,capacity,deferred);
   const total=grid.total,cuts=[0,total*.123456789,total*.731234567,total];
   const sequence=[[0,total],cuts,cuts,[0,total*.05,...cuts.slice(1)],cuts,[0,0,total,total]];
   for(let i=0;i<12;i++)sequence.push([0,...Array.from({length:1+i%7},()=>((rand()+2)/4)*total),total].sort((x,y)=>x-y));
   for(const distances of sequence){
    const actual=a.build(distances),expected=b.build(distances);
    assert.deepEqual(actual,expected);assert.deepEqual(a.stats(),b.stats());
    assert.deepEqual(actual,arcPairs(grid,distances));
    actual.pieces[0].source.segment=999;actual.pieces[0].source.from=-1;
    actual.pieces[0].target.segment=999;actual.pieces[0].target.to=-1;
    actual.pieces.pop();
    assert.deepEqual(a.build(distances),b.build(distances));assert.deepEqual(a.stats(),b.stats());
   }
  }
 }
 const maxN=65536,capGrid={...uniformLut,segments:256,steps:256,total:maxN,
  ts:Array.from({length:maxN+1},(_,i)=>i/maxN),lengths:Array.from({length:maxN+1},(_,i)=>i)};
 const capArc=arcPair.optimized(capGrid,65536);
 assert.throws(()=>capArc.build([0,.5,maxN]),/piece budget/);
 assert.deepEqual(capArc.build([0,maxN]),arcPairs(capGrid,[0,maxN]));
 // Per-invocation cache suspension: do not look up or retain anything
 // while disabled; re-enable prior entries without changing logical proof.
 {
  const arc=createArcCorrespondenceSession(nonDyadic,128);
  const expected=arcPairs(nonDyadic,bounds);
  assert.deepEqual(arc.build(bounds,false),expected);
  assert.equal(arc.stats().storedPieces,0);assert.equal(arc.stats().fallbackCalls,1);
  assert.deepEqual(arc.build(bounds,true),expected);
  const admitted=arc.stats();
  assert(admitted.storedPieces>0);
  assert.deepEqual(arc.build(bounds,false),expected);
  assert.equal(arc.stats().storedPieces,admitted.storedPieces);
  assert.equal(arc.stats().spanHits,admitted.spanHits);
  assert.deepEqual(arc.build(bounds,true),expected);
  assert(arc.stats().spanHits>admitted.spanHits);
  assert.throws(()=>arc.build(bounds,null),/eligibility/);
  const p=createPiecewiseDeviationSession(source,1e-7,{},128);
  const baseline=piecewise(source,target,two,1e-7);
  assert.deepEqual(p.bound(target,two,8191,false),baseline);
  assert.equal(p.stats().sourceEntries,0);assert.equal(p.stats().proofEntries,0);
  assert.deepEqual(p.bound(target,two),baseline);
  const saved=p.stats();assert(saved.proofEntries>0);
  assert.deepEqual(p.bound(target,two,8191,false),baseline);
  assert.equal(p.stats().sourceHits,saved.sourceHits);assert.equal(p.stats().proofHits,saved.proofHits);
  assert.equal(p.stats().proofEntries,saved.proofEntries);
  assert.throws(()=>p.bound(target,two,0,false),/Invalid/);
  assert.throws(()=>p.bound(target,two,8191,'false'),/eligibility/);
  assert.deepEqual(p.bound(target,two),baseline);
  assert(p.stats().proofHits>saved.proofHits);
  assert.deepEqual(p.bound(target,two,1,true),piecewise(source,target,two,1e-7,{maxNodes:1}));
  const deferred=createPiecewiseDeviationSession(source,1e-7,{},128,true);
  assert.deepEqual(deferred.bound(target,two,8191,false),baseline);
  assert.equal(deferred.stats().proofEntries,0);
  assert.deepEqual(deferred.bound(target,two),baseline);
  assert(deferred.stats().proofEntries>0);
 }
 // Per-target-span mask: bypass changed spans even if their data is
 // already cached. Stable spans are matched by current target index.
 {
  const p=createPiecewiseDeviationSession(source,1e-8,{},128);
  assert.deepEqual(p.bound(target,two,8191,true,[true,false]),proof);
  assert.equal(p.stats().proofEntries,1);assert.equal(p.stats().sourceEntries,1);
  assert.deepEqual(p.bound(target,two,8191,true,[true,false]),proof);
  assert.equal(p.stats().proofHits,1);
  assert.deepEqual(p.bound(target,two,8191,true,[false,true]),proof);
  assert.equal(p.stats().proofEntries,2);assert.equal(p.stats().proofHits,1);
  assert.deepEqual(p.bound(target,two,8191,true,[false,false]),proof);
  assert.equal(p.stats().proofHits,1);
  assert.deepEqual(p.bound(shifted,two,8191,true,[true,false]),shiftedExpected);
  assert.deepEqual(p.bound(target,two,1,true,[true,false]),piecewise(source,target,two,1e-8,{maxNodes:1}));
  for(const invalid of [null,[],[true],[true,1],Array(2)]){
   const before=p.stats();assert.throws(()=>p.bound(target,two,8191,true,invalid),/mask/);
   assert.deepEqual(p.stats(),before);
  }
  const arc=createArcCorrespondenceSession(nonDyadic,128);
  const expected=arcPairs(nonDyadic,bounds);
  const count=expected.pieces.filter(p=>p.target.segment===1).length;
  assert.deepEqual(arc.build(bounds,true,[false,true,false]),expected);
  assert.equal(arc.stats().entries,1);assert.equal(arc.stats().storedPieces,count);
  assert.equal(arc.stats().spanMisses,1);
  const shiftedBounds=[0,.5,...bounds.slice(1)];
  assert.deepEqual(arc.build(shiftedBounds,true,[false,false,true,false]),arcPairs(nonDyadic,shiftedBounds));
  assert.equal(arc.stats().spanHits,1);assert.equal(arc.stats().reusedPieces,count);
  assert.deepEqual(arc.build(bounds,true,[false,false,false]),expected);
  assert.equal(arc.stats().fallbackCalls,1);assert.equal(arc.stats().storedPieces,count);
  for(const invalid of [null,[],[true,false,1],Array(3)]){
   const before=arc.stats();assert.throws(()=>arc.build(bounds,true,invalid),/mask/);
   assert.deepEqual(arc.stats(),before);
  }
  const stationary=createArcCorrespondenceSession(flatLut,128);
  assert.deepEqual(stationary.build([0,0,3,3],true,[true,false,true]),flat);
  assert.equal(stationary.stats().storedPieces,0);
 }
 // Explicit affine linear metric is applied to the interval difference.
 const matrix=[0,-3,0,2,0,0,0,0,.5];
 const offset=[v(1),v(1),v(1),v(1)];
 assert.equal(bound(zero,offset,1.5,{worldLinear:matrix}).status,'exceeds');
 const worldProof=bound(zero,offset,2.01,{worldLinear:matrix});
 assert.equal(worldProof.status,'within');assert(worldProof.upperSquared>=4);
 const identity=[1,0,0,0,1,0,0,0,1];
 assert.equal(bound(c,c,1e-12,{worldLinear:identity}).upperSquared,0);
 const shear=[1,-1,0,0,1,0,0,0,-2];
 const diagonal=[v(1,1),v(1,1),v(1,1),v(1,1)];
 assert.equal(bound(zero,diagonal,1.01,{worldLinear:shear}).status,'within');
 const singular=[0,0,0,0,0,0,0,0,0];
 assert.equal(bound(zero,offset,1e-6,{worldLinear:singular}).upperSquared,0);
 assert.equal(bound(zero,offset,1,{worldLinear:[1e308,0,0,0,1,0,0,0,1]}).status,'unresolved');
 assert.throws(()=>bound(zero,offset,1,{worldLinear:[1,2]}),/affine/);
 assert.throws(()=>bound(zero,offset,1,{worldLinear:[1,0,0,0,1,0,0,0,NaN]}),/affine/);
 const metricProof=piecewise(source,target,two,1e-7,{worldLinear:matrix});
 assert.equal(metricProof.status,'within');
 assert.equal(piecewise(source,shifted,two,.1,{worldLinear:matrix}).status,'exceeds');
 const {verifyTopologyReadback:readback}=require(path.join(tmp,'Core/SplineCubicDeviation.js'));
 const {resampleSpline}=require(path.join(tmp,'Core/SplineResampleMath.js'));
 const {simplifySpline}=require(path.join(tmp,'Core/SplineSimplifyMath.js'));
 const readSource=[knot(0),knot(3),knot(6)];
 const readPlan=resampleSpline(readSource,false,{mode:'count',target:5,tolerance:.01,errorMode:'continuous'});
 assert.equal(readback(readSource,readPlan.knots,false,64,.01).status,'within');
 const damaged=JSON.parse(JSON.stringify(readPlan.knots));damaged[2].position.y=1;
 assert.equal(readback(readSource,damaged,false,64,.01).status,'exceeds');
 const simple=simplifySpline(readSource,false,{tolerance:.01,errorMode:'continuous'});
 assert.equal(readback(readSource,simple.knots,false,64,.01,undefined,simple.sourceIndices).status,'within');
 assert.throws(()=>readback(readSource,simple.knots,false,64,.01,undefined,[1,2]),/mapping/);
 const worldPlan=resampleSpline(readSource,false,{mode:'count',target:5,tolerance:.01,errorMode:'continuous',space:'world',worldLinear:matrix});
 assert.equal(readback(readSource,worldPlan.knots,false,64,.01,matrix).status,'within');
 console.log('CUBIC DEVIATION PASS: interval hull, adaptive proof, witness, budget, affine controls and dense oracle.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
