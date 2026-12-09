'use strict';
/** Headless baseline. Timing is observational; only deterministic
 * geometry and work-count invariants gate CI. No native Cocos claims. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),
 cp=require('node:child_process'),{performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'..'),core=path.join(root,'assets/splines/Core');
const {comparePaired,classifyReuse,reviewAlternatives}=require('./adaptive-policy-review.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spline-adaptive-profile-'));
const v=(x=0,y=0,z=0)=>({x,y,z});
const linear=(position)=>({position,tangentIn:v(),tangentOut:v(),mode:1});
const sizes=[16,32,64,128,256,512],steps=32;
const straight=n=>Array.from({length:n},(_,i)=>linear(v(8*i/(n-1))));
const square=n=>Array.from({length:n},(_,i)=>{
 const side=Math.floor(i/(n/4)),u=(i%(n/4))/(n/4);
 return linear([v(4*u,0),v(4,4*u),v(4*(1-u),4),v(0,4*(1-u))][side]);
});
const lobe=[
 {position:v(),tangentIn:v(),tangentOut:v(1,3),mode:4},
 {position:v(5),tangentIn:v(-1,3),tangentOut:v(),mode:4}
];
// Exact subdivision of the same analytic cubic into many authored knots.
 // Handles use the derivative divided by 3*(n-1), preserving the source
 // curve up to binary64 arithmetic, rather than approximating with lines.
 const denseLobe=n=>Array.from({length:n},(_,i)=>{
  const t=i/(n-1),u=1-t;
  const position=v(3*u*u*t+12*u*t*t+5*t*t*t,9*u*t);
  const dx=3*u*u+18*u*t+3*t*t,dy=9*(1-2*t),h=1/(3*(n-1));
  return {position,mode:4,tangentIn:i?v(-dx*h,-dy*h):v(),tangentOut:i<n-1?v(dx*h,dy*h):v()};
 });
 // Repeated independent analytic lobes. At joins the incoming and outgoing
 // directions differ, so the original corner anchor is retained. Local
 // refinements on one lobe leave other target spans available for reuse.
 const repeatedLobes=(count,perLobe)=>{
  const knots=[];
  for(let j=0;j<count;j++){
   const part=denseLobe(perLobe).map(k=>({...k,position:v(k.position.x+5*j,k.position.y,k.position.z)}));
   if(j){
    knots[knots.length-1].tangentOut=part[0].tangentOut;
    knots.push(...part.slice(1));
   }else knots.push(...part);
  }
  return knots;
 };
 const corner=[linear(v()),linear(v(8)),linear(v(8,2))];
const worldLinear=[2,.5,0,0,3,0,0,0,-1];
const scenarios=[];
for(const n of sizes)scenarios.push({name:'straight_'+n,source:straight(n),closed:false,tolerance:.02,expected:2,corners:0,linearGate:true});
for(const n of [16,128,512])scenarios.push({name:'square_'+n,source:square(n),closed:true,tolerance:.02,expected:4,corners:4,linearGate:true});
scenarios.push({name:'square_world_128',source:square(128),closed:true,tolerance:.04,expected:4,corners:4,linearGate:true,worldLinear});
scenarios.push({name:'curved_lobe',source:lobe,closed:false,tolerance:.05,corners:0});
for(const n of [128,256])scenarios.push({name:'dense_lobe_'+n,source:denseLobe(n),closed:false,tolerance:.10,corners:0,multiGate:true});
scenarios.push({name:'unprotected_corner',source:corner,closed:false,tolerance:.02,cornerAngleDegrees:0,corners:0});
for(const perLobe of [9,33])scenarios.push({name:'repeated_lobes_'+perLobe,source:repeatedLobes(3,perLobe),
 closed:false,tolerance:.1,corners:2,reuseGate:true});
function stats(values){
 const sorted=values.slice().sort((a,b)=>a-b);
 return {samples:sorted.length,minMs:sorted[0],medianMs:sorted[Math.floor(sorted.length/2)],maxMs:sorted.at(-1)};
}
const ratio=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&b>0?a/b:null;
const variants={
 uncached:{proofCacheEntries:0,correspondenceCachePieces:0},
 proofOnly:{correspondenceCachePieces:0,cacheAdmission:'eager'},
 correspondenceOnly:{proofCacheEntries:0,cacheAdmission:'eager'},
 eagerBoth:{cacheAdmission:'eager'},
 deferredFixed:{proofCacheEntries:4096,correspondenceCachePieces:32768},
 overlap:{cacheAdmission:'overlap'},
 stableSpans:{cacheAdmission:'stableSpans'},
 complete:{}
};
const omitCache=({adaptiveCache,correspondenceCache,...value})=>value;
try{
 // Compile only the pure math dependency graph, not engine stubs.
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs',
  '--rootDir',core,'--outDir',tmp,path.join(core,'SplineResampleMath.ts')],{stdio:'pipe'});
 const {adaptiveResampleSpline}=require(path.join(tmp,'SplineResampleMath.js'));
 const {verifyTopologyReadback,boundPairedCubicDeviation}=require(path.join(tmp,'SplineCubicDeviation.js'));
 const refOut=path.join(tmp,'reference');
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',refOut,
  path.join(root,'tests/fixtures/cubic-subdivision-reference.ts')],{stdio:'pipe'});
 const {referenceBound}=require(path.join(refOut,'cubic-subdivision-reference.js'));
 const subdivisionCases=[{name:'within',tolerance:.3},{name:'witness',tolerance:.2},{name:'budget',tolerance:.3,maxNodes:2}];
 const subdivision={};
 const zero=[v(),v(),v(),v()],curve=[v(),v(0,1),v(0,-1),v()];
 for(const c of subdivisionCases){
  const options={maxDepth:24,...(c.maxNodes?{maxNodes:c.maxNodes}:{})};
  const reference=boundPairedCubicDeviation(zero,curve,c.tolerance,options);
  assert.equal(reference.status,c.name==='within'?'within':c.name==='witness'?'exceeds':'unresolved');
  const latency={workspace:[],nestedReference:[]};
  const methods={workspace:()=>boundPairedCubicDeviation(zero,curve,c.tolerance,options),
   nestedReference:()=>referenceBound(zero,curve,c.tolerance,24,c.maxNodes??8191)};
  for(let i=-1;i<3;i++){
   const order=i%2===0?Object.keys(methods):Object.keys(methods).reverse();
   for(const name of order){
    assert.deepEqual(methods[name](),reference);
    const start=performance.now();
    let last;
    for(let j=0;j<256;j++)last=methods[name]();
    const elapsed=(performance.now()-start)/256;
    assert.deepEqual(last,reference);
    if(i>=0)latency[name].push(elapsed);
   }
  }
  subdivision[c.name]={proof:reference,latency:{workspace:stats(latency.workspace),nestedReference:stats(latency.nestedReference)},
   speedup:ratio(stats(latency.nestedReference).medianMs,stats(latency.workspace).medianMs)};
  console.log('SUBDIVISION PROFILE '+c.name+' '+JSON.stringify(subdivision[c.name]));
 }
 // Same-run restriction microprofile, including a collapsed interval.
 const {loadRestrictionPair}=require(path.join(root,'tests/fixtures/cubic-restriction-reference.cjs'));
 const restrictionPair=loadRestrictionPair(path.join(tmp,'SplineCubicDeviation.js'));
 const restriction={};
 const cubic=[v(0,0),v(1,3),v(4,3),v(5,0)];
 for(const [name,from,to,oldLerps,newLerps] of [
  ['nonDyadic',.123456789,.731234567,24,16],['stationary',.3333333333333333,.3333333333333333,24,6]]){
  const methods={reference:()=>restrictionPair.reference.testRestrict(cubic,from,to),
   shared:()=>restrictionPair.optimized.testRestrict(cubic,from,to)};
  const expected=methods.reference();assert.deepEqual(methods.shared(),expected);
  const samples={reference:[],shared:[]};
  for(let round=-1;round<5;round++){
   for(const mode of round%2===0?['reference','shared']:['shared','reference']){
    const start=performance.now();let last;
    for(let i=0;i<2048;i++)last=methods[mode]();
    const elapsed=(performance.now()-start)/2048;
    assert.deepEqual(last,expected);
    if(round>=0)samples[mode].push(elapsed);
   }
  }
  restriction[name]={pointLerps:{reference:oldLerps,shared:newLerps},
   latency:{reference:stats(samples.reference),shared:stats(samples.shared)},
   speedup:ratio(stats(samples.reference).medianMs,stats(samples.shared).medianMs)};
  console.log('RESTRICTION PROFILE '+name+' '+JSON.stringify(restriction[name]));
 }
 // Same-run isolated arc construction profile, without proof timing.
 const {loadArcSessionPair}=require(path.join(root,'tests/fixtures/arc-session-reference.cjs'));
 const arcPair=loadArcSessionPair(path.join(tmp,'SplineCubicDeviation.js'));
 const M=require(path.join(tmp,'SplineMath.js'));
 const correspondence={};
 for(const n of [128,512]){
  const lut=M.buildArcLUT(straight(n),false,32);
  const d=lut.total,cuts=[0,d*.2134567,d*.6123456,d],shifted=[0,d*.1,...cuts.slice(1)];
  for(const [mode,capacity,sequence] of [
   ['missNoStore',1,[cuts,cuts]],['admitThenHit',32768,[cuts,cuts]],
   ['mixed',32768,[cuts,shifted,cuts]]]){
   const samples={reference:[],packed:[]},methods={reference:arcPair.reference,packed:arcPair.optimized};
   const run=name=>{
    const session=methods[name](lut,capacity);
    return {results:sequence.map(x=>session.build(x)),stats:session.stats()};
   };
   const expected=run('reference');assert.deepEqual(run('packed'),expected);
   for(let round=-1;round<5;round++){
    for(const name of round%2===0?['reference','packed']:['packed','reference']){
     const start=performance.now(),last=run(name),elapsed=performance.now()-start;
     assert.deepEqual(last,expected);if(round>=0)samples[name].push(elapsed);
    }
   }
   const name=n+'_'+mode,statsRef=expected.stats;
   correspondence[name]={sourceKnots:n,capacity,builds:sequence.length,cache:statsRef,
    packedNumericPayloadBytes:statsRef.storedPieces*5*8,
    missPieceObjects:{reference:statsRef.builtPieces*6,packed:statsRef.builtPieces*3},
    latency:{reference:stats(samples.reference),packed:stats(samples.packed)},
    speedup:ratio(stats(samples.reference).medianMs,stats(samples.packed).medianMs)};
   console.log('CORRESPONDENCE PROFILE '+name+' '+JSON.stringify(correspondence[name]));
  }
 }
 const report={};
 for(const s of scenarios){
  const original=JSON.stringify(s.source),options={tolerance:s.tolerance,samplesPerCurve:steps,
   cornerAngleDegrees:s.cornerAngleDegrees??45,...(s.worldLinear?{space:'world',worldLinear:s.worldLinear}:{})};
  const timings={seed:[],complete:[],uncached:[],proofOnly:[],correspondenceOnly:[],eagerBoth:[],deferredFixed:[],overlap:[],stableSpans:[],readback:[]};
  let variantReference;
  let reference,seedReference,readbackReference;
  // One warmup, then three measured independent runs. Every run uses
  // a fresh per-call cache; warmup cannot affect correctness gates.
  for(let run=-1;run<3;run++){
   let start=performance.now();
   const seed=adaptiveResampleSpline(s.source,s.closed,{...options,maxRefinementAttempts:0});
   const seedMs=performance.now()-start;
   const names=Object.keys(variants),offset=(run+1)%names.length;
   const values={},elapsed={};
   // Rotate configuration order across warmup + three measured rounds.
   for(const name of [...names.slice(offset),...names.slice(0,offset)]){
    start=performance.now();
    values[name]=adaptiveResampleSpline(s.source,s.closed,{...options,...variants[name]});
    elapsed[name]=performance.now()-start;
   }
   const {complete:result,uncached}=values;
   for(const name of names){
    const value=values[name];
    assert.deepEqual(omitCache(value),omitCache(uncached),s.name+' '+name+' changed result');
    assert(value.adaptiveCache.computedNodes<=uncached.adaptiveCache.computedNodes);
    assert(value.correspondenceCache.builtPieces<=uncached.correspondenceCache.builtPieces);
    assert(value.adaptiveCache.sourceEntries<=value.adaptiveCache.capacity);
    assert(value.adaptiveCache.proofEntries<=value.adaptiveCache.capacity);
    assert(value.correspondenceCache.storedPieces<=value.correspondenceCache.capacity);
    if(variantReference)assert.deepEqual(value,variantReference[name],s.name+' '+name+' nondeterministic');
   }
   if(!variantReference)variantReference=values;
   assert.equal(values.proofOnly.correspondenceCache.spanHits,0);
   assert.equal(values.correspondenceOnly.adaptiveCache.proofHits,0);
   assert.deepEqual(omitCache(result),omitCache(uncached),s.name+' cache changed result');
   assert(result.adaptiveCache.computedNodes<=uncached.adaptiveCache.computedNodes);
   assert(result.correspondenceCache.builtPieces<=uncached.correspondenceCache.builtPieces);
   assert(result.correspondenceCache.storedPieces<=32768);
   assert.equal(uncached.correspondenceCache.spanHits,0);
   assert.equal(uncached.adaptiveCache.computedNodes,uncached.adaptiveWork.proofNodes);
   start=performance.now();
   const readback=verifyTopologyReadback(s.source,result.knots,s.closed,steps,s.tolerance,
    s.worldLinear,undefined,result.adaptiveBoundaries,options.cornerAngleDegrees);
   const readbackMs=performance.now()-start;
   assert.equal(JSON.stringify(s.source),original,s.name+' mutated source');
   for(const value of [seed,result]){
    const w=value.adaptiveWork;
    assert.equal(value.continuousBound.status,'within',s.name);
    assert(value.continuousBound.upperSquared<=s.tolerance**2,s.name+' bound');
    assert.equal(value.continuousBound.examinedPieces,value.continuousBound.pieces);
    assert(w.fits<=256&&w.proofWork<=262144&&w.proofNodes<=w.proofWork);
    assert(w.refinementAttempts<=32&&w.removedKnots<=w.refinementAttempts);
    assert.equal(w.protectedCorners,s.corners);
    assert(value.count<=(128)&&value.count>=(s.closed?3:2));
    assert.equal(value.adaptiveBoundaries[0],0);
    assert.equal(value.adaptiveBoundaries.at(-1),value.sourceLength);
    assert(value.adaptiveBoundaries.every((x,i,a)=>!i||x>a[i-1]));
   }
   assert.equal(seed.count-result.count,result.adaptiveWork.removedKnots);
   assert.equal(readback.status,'within',s.name+' readback');
   assert(readback.upperSquared<=s.tolerance**2);
   if(s.multiGate){
    assert(result.adaptiveWork.attempts>1,s.name+' must exercise multiple candidates');
    // These dense analytic lobes exercise a full-path split followed by
    // merge trial. There is no unchanged adjacent boundary pair between
    // consecutive candidates in this measured fixture.
    for(const gated of [values.overlap,values.stableSpans]){
    assert.equal(gated.adaptiveCache.proofEntries,0,s.name+' overlap admission');
    assert.equal(gated.adaptiveCache.sourceEntries,0);
    assert.equal(gated.correspondenceCache.storedPieces,0);
    assert.equal(gated.correspondenceCache.fallbackCalls,gated.correspondenceCache.calls);
    }
   }
   if(s.reuseGate){
    // Verify the workload actually exercises stable span reuse, not merely
    // a large source. Never gate on elapsed time.
    assert(result.adaptiveWork.attempts>1,s.name+' multiple candidate coverage');
    assert(values.overlap.correspondenceCache.spanHits>0,s.name+' overlap must reuse stable spans');
    assert(values.overlap.correspondenceCache.reusedPieces>0);
    assert(values.overlap.adaptiveCache.proofHits>0,s.name+' complete proof reuse');
    assert(values.overlap.adaptiveCache.computedNodes<uncached.adaptiveCache.computedNodes);
    assert(values.overlap.correspondenceCache.builtPieces<uncached.correspondenceCache.builtPieces);
    const stable=values.stableSpans;
    assert(stable.adaptiveCache.proofHits>0,s.name+' stable-span proof reuse');
    assert(stable.correspondenceCache.spanHits>0,s.name+' stable-span correspondence reuse');
    assert(stable.adaptiveCache.computedNodes<uncached.adaptiveCache.computedNodes);
    assert(stable.correspondenceCache.builtPieces<uncached.correspondenceCache.builtPieces);
   }
   if(s.linearGate){
    assert.equal(result.adaptiveCache.sourceEntries,0,s.name+' first proof must not retain source cache');
    assert.equal(result.adaptiveCache.proofEntries,0);
    assert.equal(result.correspondenceCache.storedPieces,0);
    assert.equal(result.correspondenceCache.fallbackCalls,1);
    // Exactly one fit per target span and one successful topology attempt.
    // Straight/rectangular inputs must not regress into repeated fitting.
    const pieces=(s.closed?s.source.length:s.source.length-1)*steps;
    assert.equal(result.count,s.expected);
    assert.equal(result.adaptiveWork.fits,s.closed?s.expected:s.expected-1);
    assert.equal(result.adaptiveWork.attempts,1);
    assert.equal(result.adaptiveWork.refinementAttempts,0);
    assert.equal(result.continuousBound.pieces,pieces);
    assert(result.adaptiveWork.proofWork<=pieces*2,s.name+' linear proof complexity regression');
   }
   if(reference){
    assert.deepEqual(result,reference,s.name+' nondeterministic full result');
    assert.deepEqual(seed,seedReference,s.name+' nondeterministic seed');
    assert.deepEqual(readback,readbackReference,s.name+' nondeterministic readback');
   }else{reference=result;seedReference=seed;readbackReference=readback;}
   if(run>=0){timings.seed.push(seedMs);for(const name of names)timings[name].push(elapsed[name]);timings.readback.push(readbackMs);}
  }
  const row={sourceKnots:s.source.length,outputKnots:reference.count,seedKnots:seedReference.count,
   closed:s.closed,space:s.worldLinear?'world':'local',tolerance:s.tolerance,
   arcSamples:(s.closed?s.source.length:s.source.length-1)*steps,
   seedWork:seedReference.adaptiveWork,completeWork:reference.adaptiveWork,cache:reference.adaptiveCache,correspondenceCache:reference.correspondenceCache,uncachedCorrespondencePieces:reference.correspondenceCache.builtPieces+reference.correspondenceCache.reusedPieces,uncachedComputedNodes:reference.adaptiveWork.proofNodes,
   proofPieces:reference.continuousBound.pieces,upperSquared:reference.continuousBound.upperSquared,
   readbackNodes:readbackReference.visited,latency:Object.fromEntries(Object.entries(timings).map(([name,values])=>[name,stats(values)])),
   ...classifyReuse(...[variantReference.complete,variantReference.overlap].map(v=>({
    calls:v.correspondenceCache.calls,sourceHits:v.adaptiveCache.sourceHits,
    proofHits:v.adaptiveCache.proofHits,spanHits:v.correspondenceCache.spanHits}))),
   overlapComparison:comparePaired(timings.complete,timings.overlap),
   stableSpanComparison:comparePaired(timings.complete,timings.stableSpans),
   pairedTimingsMs:{adaptive:timings.complete.slice(),overlap:timings.overlap.slice(),stableSpans:timings.stableSpans.slice()},
   comparison:Object.fromEntries(Object.keys(variants).map(name=>{
    const value=variantReference[name],median=stats(timings[name]).medianMs;
    return [name,{medianMs:median,speedup:ratio(stats(timings.uncached).medianMs,median),
      computedNodes:value.adaptiveCache.computedNodes,builtPieces:value.correspondenceCache.builtPieces,
      sourceHits:value.adaptiveCache.sourceHits,proofHits:value.adaptiveCache.proofHits,spanHits:value.correspondenceCache.spanHits,
      sourceEntries:value.adaptiveCache.sourceEntries,proofEntries:value.adaptiveCache.proofEntries,
      storedPieces:value.correspondenceCache.storedPieces,proofCapacity:value.adaptiveCache.capacity,arcCapacity:value.correspondenceCache.capacity}];
   }))};
  if(s.reuseGate)assert.equal(row.workloadClass,'positiveReuse');
  if(s.multiGate)assert.equal(row.workloadClass,'noStableReuse');
  report[s.name]=row;
  console.log('ADAPTIVE PROFILE '+s.name+' '+JSON.stringify(row));
 }
 const policyReview=reviewAlternatives(report);
 assert(policyReview.coverageComplete,'Policy profile must cover single, no-stable-reuse and positive-reuse candidates.');
 const output=path.join(root,'builds','adaptive-profile-v2.json');
 fs.mkdirSync(path.dirname(output),{recursive:true});
 fs.writeFileSync(output,JSON.stringify({schema:'cocos-splines/adaptive-profile/v4',
  environment:'node-headless-not-native-cocos',node:process.version,platform:process.platform,
  arch:process.arch,commit:process.env.GITHUB_SHA||process.env.BUILD_SHA||null,
  notes:'Wall-clock timings are observational. Seed and complete are independent runs; their difference is not an isolated pruning timing. Work counts gate CI.',
  runId:process.env.GITHUB_RUN_ID||null,runAttempt:process.env.GITHUB_RUN_ATTEMPT||null,
  cpuModel:os.cpus()[0]?.model||null,policyReview,subdivision,restriction,correspondence,scenarios:report},null,2)+'\n');
 const fmt=n=>n===null?'n/a':n.toFixed(3);
 const md=['# Adaptive performance comparison','',
  'Node headless only; timing is observational, not a native Creator SLA.',
  'Speedup = uncached median / variant median. Above 1 is faster; below 1 is slower.',
  'Same-run comparisons, rotating order, three measured rounds per variant.','',
  '| Scenario | Uncached ms | Eager proof ms | Eager arc ms | Eager both ms | Deferred fixed ms | Workload-aware ms | Overlap ms | Stable spans ms | Adaptive speedup | Proof nodes saved | Pieces saved |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|'];
 for(const [name,row] of Object.entries(report)){
  const c=row.comparison,u=c.uncached,b=c.complete;
  md.push('| '+[name,fmt(u.medianMs),fmt(c.proofOnly.medianMs),fmt(c.correspondenceOnly.medianMs),
   fmt(c.eagerBoth.medianMs),fmt(c.deferredFixed.medianMs),fmt(b.medianMs),fmt(c.overlap.medianMs),fmt(c.stableSpans.medianMs),fmt(b.speedup),u.computedNodes-b.computedNodes,u.builtPieces-b.builtPieces].join(' | ')+' |');
 }
 md.push('','## Overlap policy — paired rounds','','Candidate/default ratio below 1 is faster. Five percent descriptive margin; no timing threshold gates CI.','',
  'Stable reuse means a complete proof hit or an arc span hit; source-only interval hits are reported separately.','',
  '| Workload | Class | Reuse kind | Median ratio | Range | Faster / neutral / slower | Observation |','|---|---|---|---:|---:|---:|---|');
 for(const [name,row] of Object.entries(report)){
  const p=row.overlapComparison;
  md.push('| '+[name,row.workloadClass,row.reuseKind,fmt(p.medianRatio),fmt(p.minRatio)+'–'+fmt(p.maxRatio),
   p.faster+' / '+p.neutral+' / '+p.slower,p.observation].join(' | ')+' |');
 }
 md.push('','### Stable-span reuse work savings (overlap policy)','','| Workload | Proof nodes uncached → overlap | Correspondence pieces uncached → overlap | Source / proof / span hits |','|---|---:|---:|---:|');
 for(const [name,row] of Object.entries(report).filter(([,r])=>r.workloadClass==='positiveReuse')){
  const u=row.comparison.uncached,o=row.comparison.overlap;
  md.push('| '+[name,u.computedNodes+' → '+o.computedNodes,u.builtPieces+' → '+o.builtPieces,
   o.sourceHits+' / '+o.proofHits+' / '+o.spanHits].join(' | ')+' |');
 }
 md.push('','### Stable spans — paired comparison and cache retention','','| Workload | Ratio vs adaptive | Observation | Proof entries overlap → stable | Arc pieces retained overlap → stable | Proof hits stable | Span hits stable |','|---|---:|---|---:|---:|---:|---:|');
 for(const [name,row] of Object.entries(report)){
  const p=row.stableSpanComparison,o=row.comparison.overlap,s=row.comparison.stableSpans;
  md.push('| '+[name,fmt(p.medianRatio),p.observation,o.proofEntries+' → '+s.proofEntries,
   o.storedPieces+' → '+s.storedPieces,s.proofHits,s.spanHits].join(' | ')+' |');
 }
 md.push('','### Policy decision summary','','| Policy | Faster / neutral / slower / mixed | More proof work | More arc work | Less retained proof | Less retained arc |','|---|---:|---:|---:|---:|---:|');
 for(const [name,a] of Object.entries(policyReview.alternatives)){
  const c=a.observations;
  md.push('| '+[name,[c.CONSISTENTLY_FASTER,c.WITHIN_MARGIN,c.CONSISTENTLY_SLOWER,c.MIXED].join(' / '),
   a.moreProofWork.length,a.moreArcWork.length,a.lessRetainedProof.length,a.lessRetainedArc.length].join(' | ')+' |');
  if(a.regressions.length)md.push('','Consistent slowdowns ('+name+'): '+a.regressions.map(r=>r.name+' ('+fmt(r.medianRatio)+'× time)').join(', '),'');
 }
 md.push('',policyReview.recommendation+': '+policyReview.reason,'');
 md.push('','## Subdivision microprofile','',
  '| Case | Nested reference ms | Workspace ms | Speedup |','|---|---:|---:|---:|');
 for(const [name,row] of Object.entries(subdivision))md.push('| '+[name,fmt(row.latency.nestedReference.medianMs),
  fmt(row.latency.workspace.medianMs),fmt(row.speedup)].join(' | ')+' |');
 md.push('','## Cubic restriction microprofile','','| Case | Reference ms | Shared ms | Speedup | Point lerps (reference → shared) |','|---|---:|---:|---:|---:|');
 for(const [name,row] of Object.entries(restriction))md.push('| '+[name,fmt(row.latency.reference.medianMs),fmt(row.latency.shared.medianMs),fmt(row.speedup),row.pointLerps.reference+' → '+row.pointLerps.shared].join(' | ')+' |');
 md.push('','## Arc correspondence allocation microprofile','','| Case | Object-cache ms | Packed-cache ms | Speedup | Miss piece/range objects (reference → packed) | Packed numeric payload bytes |','|---|---:|---:|---:|---:|---:|');
 for(const [name,row] of Object.entries(correspondence))md.push('| '+[name,fmt(row.latency.reference.medianMs),fmt(row.latency.packed.medianMs),fmt(row.speedup),row.missPieceObjects.reference+' → '+row.missPieceObjects.packed,row.packedNumericPayloadBytes].join(' | ')+' |');
 md.push('','Object counts are structural counts on cache misses only. Numeric payload excludes typed array, Map and engine overhead; not a heap measurement.','Every cache variant and subdivision reference must produce identical proof results. Cache entry counts are not measured heap bytes.',
  'Default adaptive admission skips storing first-candidate results; eager variants preserve the previous policy for comparison. Workload-aware default caps use source cell count and logical work budget; deferred fixed isolates capacity effects. Experimental overlap skips lookup/admission when the immediately preceding completed candidate shares no exact adjacent span; stableSpans gates each target span independently. Default remains unchanged.','');
 const summary=md.join('\n');
 fs.writeFileSync(path.join(root,'builds','adaptive-profile-v2.md'),summary);
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary);
 console.log('ADAPTIVE PROFILE PASS: '+scenarios.length+' scenarios; '+output);
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
