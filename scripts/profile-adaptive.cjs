'use strict';
/** Headless baseline. Timing is observational; only deterministic
 * geometry and work-count invariants gate CI. No native Cocos claims. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),
 cp=require('node:child_process'),{performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'..'),core=path.join(root,'assets/splines/Core');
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
const corner=[linear(v()),linear(v(8)),linear(v(8,2))];
const worldLinear=[2,.5,0,0,3,0,0,0,-1];
const scenarios=[];
for(const n of sizes)scenarios.push({name:'straight_'+n,source:straight(n),closed:false,tolerance:.02,expected:2,corners:0,linearGate:true});
for(const n of [16,128,512])scenarios.push({name:'square_'+n,source:square(n),closed:true,tolerance:.02,expected:4,corners:4,linearGate:true});
scenarios.push({name:'square_world_128',source:square(128),closed:true,tolerance:.04,expected:4,corners:4,linearGate:true,worldLinear});
scenarios.push({name:'curved_lobe',source:lobe,closed:false,tolerance:.05,corners:0});
scenarios.push({name:'unprotected_corner',source:corner,closed:false,tolerance:.02,cornerAngleDegrees:0,corners:0});
function stats(values){
 const sorted=values.slice().sort((a,b)=>a-b);
 return {samples:sorted.length,minMs:sorted[0],medianMs:sorted[Math.floor(sorted.length/2)],maxMs:sorted.at(-1)};
}
try{
 // Compile only the pure math dependency graph, not engine stubs.
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs',
  '--rootDir',core,'--outDir',tmp,path.join(core,'SplineResampleMath.ts')],{stdio:'pipe'});
 const {adaptiveResampleSpline}=require(path.join(tmp,'SplineResampleMath.js'));
 const {verifyTopologyReadback,boundPairedCubicDeviation}=require(path.join(tmp,'SplineCubicDeviation.js'));
 const subdivisionCases=[{name:'within',tolerance:.3},{name:'witness',tolerance:.2},{name:'budget',tolerance:.3,maxNodes:2}];
 const subdivision={};
 const zero=[v(),v(),v(),v()],curve=[v(),v(0,1),v(0,-1),v()];
 for(const c of subdivisionCases){
  const options={maxDepth:24,...(c.maxNodes?{maxNodes:c.maxNodes}:{})};
  const reference=boundPairedCubicDeviation(zero,curve,c.tolerance,options);
  assert.equal(reference.status,c.name==='within'?'within':c.name==='witness'?'exceeds':'unresolved');
  const latency=[];
  for(let i=-1;i<3;i++){
   const start=performance.now();
   for(let j=0;j<256;j++)assert.deepEqual(boundPairedCubicDeviation(zero,curve,c.tolerance,options),reference);
   if(i>=0)latency.push((performance.now()-start)/256);
  }
  subdivision[c.name]={proof:reference,latency:stats(latency)};
  console.log('SUBDIVISION PROFILE '+c.name+' '+JSON.stringify(subdivision[c.name]));
 }
 const report={};
 for(const s of scenarios){
  const original=JSON.stringify(s.source),options={tolerance:s.tolerance,samplesPerCurve:steps,
   cornerAngleDegrees:s.cornerAngleDegrees??45,...(s.worldLinear?{space:'world',worldLinear:s.worldLinear}:{})};
  const timings={seed:[],complete:[],uncached:[],readback:[]};
  let reference,seedReference,readbackReference;
  // One warmup, then three measured independent runs. Every run uses
  // a fresh per-call cache; warmup cannot affect correctness gates.
  for(let run=-1;run<3;run++){
   let start=performance.now();
   const seed=adaptiveResampleSpline(s.source,s.closed,{...options,maxRefinementAttempts:0});
   const seedMs=performance.now()-start;
   start=performance.now();
   const result=adaptiveResampleSpline(s.source,s.closed,options);
   const fullMs=performance.now()-start;
   start=performance.now();
   const uncached=adaptiveResampleSpline(s.source,s.closed,{...options,proofCacheEntries:0,correspondenceCachePieces:0});
   const uncachedMs=performance.now()-start;
   const omitCache=({adaptiveCache,correspondenceCache,...value})=>value;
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
   if(s.linearGate){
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
   if(run>=0){timings.seed.push(seedMs);timings.complete.push(fullMs);timings.uncached.push(uncachedMs);timings.readback.push(readbackMs);}
  }
  const row={sourceKnots:s.source.length,outputKnots:reference.count,seedKnots:seedReference.count,
   closed:s.closed,space:s.worldLinear?'world':'local',tolerance:s.tolerance,
   arcSamples:(s.closed?s.source.length:s.source.length-1)*steps,
   seedWork:seedReference.adaptiveWork,completeWork:reference.adaptiveWork,cache:reference.adaptiveCache,correspondenceCache:reference.correspondenceCache,uncachedCorrespondencePieces:reference.correspondenceCache.builtPieces+reference.correspondenceCache.reusedPieces,uncachedComputedNodes:reference.adaptiveWork.proofNodes,
   proofPieces:reference.continuousBound.pieces,upperSquared:reference.continuousBound.upperSquared,
   readbackNodes:readbackReference.visited,latency:{seed:stats(timings.seed),complete:stats(timings.complete),uncached:stats(timings.uncached),readback:stats(timings.readback)}};
  report[s.name]=row;
  console.log('ADAPTIVE PROFILE '+s.name+' '+JSON.stringify(row));
 }
 const output=path.join(root,'builds','adaptive-profile-v2.json');
 fs.mkdirSync(path.dirname(output),{recursive:true});
 fs.writeFileSync(output,JSON.stringify({schema:'cocos-splines/adaptive-profile/v1',
  environment:'node-headless-not-native-cocos',node:process.version,platform:process.platform,
  arch:process.arch,commit:process.env.GITHUB_SHA||process.env.BUILD_SHA||null,
  notes:'Wall-clock timings are observational. Seed and complete are independent runs; their difference is not an isolated pruning timing. Work counts gate CI.',
  subdivision,scenarios:report},null,2)+'\n');
 console.log('ADAPTIVE PROFILE PASS: '+scenarios.length+' scenarios; '+output);
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
