'use strict';
// Headless core-only baseline. Timings are observations, never CI latency gates.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),{performance}=require('node:perf_hooks'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'population-profile-'));
const sizes=[128,256,512,1024,2048],kinds=['distribution','density','collider','peer','spacing','combined'];
const samples=12,warmup=3,seed=19;
const v=(x=0,y=0,z=0)=>({x,y,z});
const frame=x=>({position:v(x),forward:v(1),up:v(0,1),distance:x});
function stats(values){
 const sorted=values.slice().sort((a,b)=>a-b),quantile=q=>sorted[Math.ceil(q*sorted.length)-1];
 return {samples:values.length,minMs:sorted[0],medianMs:(sorted[5]+sorted[6])/2,p95Ms:quantile(.95),maxMs:sorted.at(-1)};
}
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',tmp],{stdio:'pipe'});
 const {compilePopulationGraph,PopulationGraphRunner}=require(path.join(tmp,'Core/SplinePopulationGraph.js'));
 const {populationGate}=require(path.join(tmp,'Core/SplinePopulationMath.js'));
 const {createPlacementReport,summarizePlacementDiagnostics}=require(path.join(tmp,'Core/SplinePlacementDiagnostics.js'));
 const {referencePlacementReport}=require('../tests/fixtures/placement-report-reference.cjs');
 const {formatPlacementCsv}=require(path.join(root,'dist/contributions/inspector/common.js'));
 const results=[],occupancyComparison=[],spacingComparison=[],colliderComparison=[],traceComparison=[],reportComparison=[];
 const {referenceTrace}=require('../tests/fixtures/population-trace-reference.cjs');
 const {filterPopulationShapeCandidates,filterPopulationShapeCandidatesForRadii}=require(path.join(tmp,'Core/SplinePopulationPreciseMath.js'));
 const {sphereMeshContact}=require(path.join(tmp,'Core/SplineProximityMesh.js'));
 const {referenceCollider}=require('../tests/fixtures/population-collider-reference.cjs');
 const {planPopulation}=require(path.join(tmp,'Core/SplinePopulationMath.js'));
 const {referenceMinimumSpacing}=require('../tests/fixtures/minimum-spacing-reference.cjs');
 const {filterSharedOccupancy}=require(path.join(tmp,'Core/SplineSharedOccupancyMath.js'));
 const {referenceSharedOccupancy}=require('../tests/fixtures/shared-occupancy-reference.cjs');
 function fixture(n,kind){
  const active=k=>kind===k||kind==='combined';
  const nodes=[{id:'source',type:'spline'},{id:'dist',type:'count',input:'source',count:n,includeEnd:true}];
  const add=node=>nodes.push({...node,input:nodes.at(-1).id});
  if(active('collider'))add({id:'collider',type:'obstacle',clearance:0,footprintRadius:0});
  if(active('peer'))add({id:'peer',type:'sharedOccupancy',clearance:.25,footprintRadius:.5});
  if(active('density'))add({id:'density',type:'density',density:.75,seed});
  if(active('spacing'))add({id:'spacing',type:'density',density:1,minWorldSpacing:3});
  add({id:'prefab',type:'prefab',weights:[0,1],seed:55});add({id:'output',type:'output'});
  // Keep host list sizes fixed across candidate sizes. Hit some indexes, pad with far-away entries.
  const blocked=new Set(Array.from({length:Math.min(32,Math.ceil(n/16))},(_,j)=>j*16));
  const occupied=new Set(Array.from({length:Math.ceil(n/8)},(_,j)=>j*8+3).filter(i=>i<n));
  const box=(x,y=0)=>({kind:'aabb',bounds:{center:v(x,y),halfExtents:v(.25,.25,.25)}});
  const shapes=[...blocked].map(i=>box(2*i));
  while(shapes.length<64)shapes.push(box(100+shapes.length*2,1000));
  const occupants=[...occupied].map(i=>({position:v(2*i),radius:1}));
  while(occupants.length<512)occupants.push({position:v(100+occupants.length*2,1000),radius:1});
  const ctx={sources:[{frames:[frame(0),frame(2*(n-1))],revision:'line-'+n,closed:false}],prefabSlotCount:2,
   ...(active('collider')?{obstacles:{revision:'boxes',shapes}}:{}),
   ...(active('peer')?{occupancy:{revision:'occupants',occupants}}:{})};
  // Independent index-based oracle for the analytic two-unit line.
  // Reuse the public seeded RNG only; no filter/grid or graph implementation is reused.
  const expected=[],accepted=[];let lastAccepted=-Infinity;
  for(let i=0;i<n;i++){
   let reason='accepted';
   if(active('collider')&&blocked.has(i))reason='collider';
   else if(active('peer')&&occupied.has(i))reason='peer';
   else if(active('density')&&populationGate(seed,i)>=.75)reason='density';
   else if(active('spacing')&&i-lastAccepted<1.5)reason='spacing';
   if(reason==='accepted'){accepted.push(i);lastAccepted=i;}
   expected.push(reason);
  }
  const plan=compilePopulationGraph({version:1,nodes,output:'output'});
  const edited=compilePopulationGraph({version:1,nodes:nodes.map(x=>x.id==='prefab'?{...x,weights:[1,0]}:x),output:'output'});
  return {ctx,plan,edited,expected,accepted,obstacles:active('collider')?shapes.length:0,peers:active('peer')?occupants.length:0};
 }
 function verify(r,f,n,trace,slot){
  assert.deepEqual(r.instances.map(p=>p.index),f.accepted);
  assert(r.instances.every(p=>p.prefabSlot===slot&&Math.abs(p.position.x-p.index*2)<1e-8));
  if(!trace){assert.equal(r.diagnostics,undefined);return;}
  assert.equal(r.diagnostics.length,n);assert.deepEqual(r.diagnostics.map(p=>p.index),Array.from({length:n},(_,i)=>i));
  assert.deepEqual(r.diagnostics.map(p=>p.reason),f.expected);
  let last=0,rejected=0;
  for(const stage of r.stages){
   assert.equal(stage.input,last);
   if(stage.id==='dist'){assert.equal(stage.output,n);assert.equal(stage.rejected,0);}
   else assert.equal(stage.output+stage.rejected,stage.input);
   last=stage.output;rejected+=stage.rejected;
  }
  assert.equal(last,f.accepted.length);assert.equal(rejected,n-f.accepted.length);
 }
 for(const n of sizes)for(const kind of kinds){
  const f=fixture(n,kind),nodes=f.plan.nodes.length;
  const runner=new PopulationGraphRunner(),reference=runner.evaluate(f.plan,f.ctx,true);
  verify(reference,f,n,true,1);
  assert.deepEqual(reference.metrics,{computed:nodes,reused:0,nodes});
  const report=createPlacementReport(reference.diagnostics,reference.instances,reference.stages);
  const csv=formatPlacementCsv(report.summary,report.rows);
  const profiles={},timings={};
  const modes=['cold','coldTrace','warm','warmTrace','prefabEdit','reportCsv'];
  // All setup and all correctness checks run outside the measured interval.
  const execute=mode=>{
   let r,used=runner,trace=mode==='coldTrace'||mode==='warmTrace'||mode==='prefabEdit',plan=f.plan;
   if(mode==='cold'||mode==='coldTrace')used=new PopulationGraphRunner();
   else if(mode==='prefabEdit'){used=new PopulationGraphRunner();used.evaluate(f.plan,f.ctx);plan=f.edited;}
   const start=performance.now();
   if(mode==='reportCsv'){
    const snapshot=createPlacementReport(reference.diagnostics,reference.instances,reference.stages);
    r=formatPlacementCsv(snapshot.summary,snapshot.rows);
   }else r=used.evaluate(plan,f.ctx,trace);
   const elapsed=performance.now()-start;
   if(mode==='reportCsv')assert.equal(r,csv);
   else{
    const computed=mode==='cold'||mode==='coldTrace'?nodes:mode==='prefabEdit'?2:0;
    assert.deepEqual(r.metrics,{computed,reused:nodes-computed,nodes});
    verify(r,f,n,trace,mode==='prefabEdit'?0:1);
    if(trace&&mode!=='prefabEdit'){assert.deepEqual(r.diagnostics,reference.diagnostics);assert.deepEqual(r.stages,reference.stages);}
    if(mode==='prefabEdit'){assert.deepEqual(r.diagnostics,reference.diagnostics);assert.deepEqual(r.stages,reference.stages);}
    profiles[mode]=r.metrics;
   }
   return elapsed;
  };
  for(const mode of modes)timings[mode]=[];
  // Rotate mode order to reduce systematic warmup/order bias.
  for(let pass=0;pass<warmup+samples;pass++)for(let j=0;j<modes.length;j++){
   const mode=modes[(j+pass)%modes.length],ms=execute(mode);
   if(pass>=warmup)timings[mode].push(ms);
  }
  const row={kind,candidates:n,obstacles:f.obstacles,peers:f.peers,accepted:report.summary.accepted,rejected:report.summary.rejected,
   byReason:report.summary.byReason,stages:reference.stages.map(s=>[s.id,s.input,s.output,s.rejected]),
   csvSha256:crypto.createHash('sha256').update(csv).digest('hex'),metrics:profiles,latency:Object.fromEntries(modes.map(m=>[m,stats(timings[m])]))};
  results.push(row);

  // Both implementations validate and construct the same detached report.
  // CSV formatting is deliberately excluded from this isolated comparison.
  const reportModes={
   reference:()=>referencePlacementReport(reference.diagnostics,reference.instances,reference.stages,summarizePlacementDiagnostics),
   optimized:()=>createPlacementReport(reference.diagnostics,reference.instances,reference.stages)
  };
  const reportTimes={reference:[],optimized:[]},reportNames=Object.keys(reportModes);
  for(let pass=0;pass<warmup+samples;pass++)for(let j=0;j<reportNames.length;j++){
   const key=reportNames[(j+pass)%reportNames.length],start=performance.now();
   const actual=reportModes[key](),elapsed=performance.now()-start;
   assert.deepEqual(actual,report);assert.equal(formatPlacementCsv(actual.summary,actual.rows),csv);
   if(pass>=warmup)reportTimes[key].push(elapsed);
  }
  const oldReport=stats(reportTimes.reference),newReport=stats(reportTimes.optimized);
  reportComparison.push({kind,candidates:n,reference:oldReport,optimized:newReport,observedSpeedup:oldReport.medianMs/Math.max(newReport.medianMs,Number.EPSILON)});
  console.log('REPORT PROFILE',kind,n,'referenceMedianMs='+oldReport.medianMs.toFixed(3),'optimizedMedianMs='+newReport.medianMs.toFixed(3));


  // Same-process warm graph evaluations: both runners share all production
  // logic except the private trace implementation, with independent caches.
  const oldRunner=new PopulationGraphRunner(),newRunner=new PopulationGraphRunner();
  oldRunner.trace=referenceTrace;
  assert.deepEqual(oldRunner.evaluate(f.plan,f.ctx,true),newRunner.evaluate(f.plan,f.ctx,true));
  const traceModes={reference:oldRunner,optimized:newRunner},traceTimes={reference:[],optimized:[]},traceNames=Object.keys(traceModes);
  for(let pass=0;pass<warmup+samples;pass++)for(let j=0;j<traceNames.length;j++){
   const key=traceNames[(j+pass)%traceNames.length],start=performance.now();
   const actual=traceModes[key].evaluate(f.plan,f.ctx,true),elapsed=performance.now()-start;
   assert.deepEqual(actual.instances,reference.instances);
   assert.deepEqual(actual.diagnostics,reference.diagnostics);
   assert.deepEqual(actual.stages,reference.stages);
   assert.deepEqual(actual.metrics,{computed:0,reused:nodes,nodes});
   if(pass>=warmup)traceTimes[key].push(elapsed);
  }
  const oldTrace=stats(traceTimes.reference),newTrace=stats(traceTimes.optimized);
  traceComparison.push({kind,candidates:n,reference:oldTrace,optimized:newTrace,observedSpeedup:oldTrace.medianMs/Math.max(newTrace.medianMs,Number.EPSILON)});
  console.log('TRACE PROFILE',kind,n,'referenceMedianMs='+oldTrace.medianMs.toFixed(3),'optimizedMedianMs='+newTrace.medianMs.toFixed(3));

  if(kind==='peer'){
   const candidates=Array.from({length:n},(_,index)=>({index,progress:index/(n-1),position:v(2*index),radius:.5}));
   const occupied=f.ctx.occupancy.occupants,clearance=.25,expected=referenceSharedOccupancy(candidates,occupied,clearance);
   const modes={reference:referenceSharedOccupancy,optimized:filterSharedOccupancy};
   const times={reference:[],optimized:[]},names=Object.keys(modes);
   for(let pass=0;pass<warmup+samples;pass++)for(let j=0;j<names.length;j++){
    const key=names[(j+pass)%names.length],start=performance.now();
    const result=modes[key](candidates,occupied,clearance),elapsed=performance.now()-start;
    assert.deepEqual(result,expected);
    if(pass>=warmup)times[key].push(elapsed);
   }
   const reference=stats(times.reference),optimized=stats(times.optimized);
   occupancyComparison.push({candidates:n,peers:occupied.length,accepted:expected.length,reference,optimized,observedSpeedup:reference.medianMs/Math.max(optimized.medianMs,Number.EPSILON)});
   console.log('OCCUPANCY GRID PROFILE',n,'referenceMedianMs='+reference.medianMs.toFixed(3),'optimizedMedianMs='+optimized.medianMs.toFixed(3));
  }


  if(kind==='spacing'){
   const candidates=Array.from({length:n},(_,index)=>({index,progress:index/(n-1),position:v(2*index)}));
   const policy={density:1,densityKeys:[],exclusions:[],minWorldSpacing:3,seed:0,closed:false};
   const expected=referenceMinimumSpacing(candidates,policy.minWorldSpacing);
   assert.deepEqual(expected,f.accepted);
   const modes={reference:cb=>referenceMinimumSpacing(candidates,policy.minWorldSpacing,cb),optimized:cb=>planPopulation(candidates,policy,cb)};
   const times={reference:[],optimized:[]},names=Object.keys(modes);
   const expectedRejected=candidates.filter(c=>c.index%2===1).map(c=>[c.index,'spacing']);
   for(let pass=0;pass<warmup+samples;pass++)for(let j=0;j<names.length;j++){
    const key=names[(j+pass)%names.length],rejected=[],start=performance.now();
    const result=modes[key]((index,reason)=>rejected.push([index,reason])),elapsed=performance.now()-start;
    assert.deepEqual(result,expected);assert.deepEqual(rejected,expectedRejected);
    if(pass>=warmup)times[key].push(elapsed);
   }
   const reference=stats(times.reference),optimized=stats(times.optimized);
   spacingComparison.push({candidates:n,accepted:expected.length,reference,optimized,observedSpeedup:reference.medianMs/Math.max(optimized.medianMs,Number.EPSILON)});
   console.log('SPACING GRID PROFILE',n,'referenceMedianMs='+reference.medianMs.toFixed(3),'optimizedMedianMs='+optimized.medianMs.toFixed(3));
  }

  if(kind==='collider'){
   const candidates=Array.from({length:n},(_,index)=>({index,progress:index/(n-1),position:v(2*index)}));
   for(const variant of ['aabb','obb','mixed']){
    const obstacles=f.ctx.obstacles.shapes.map((o,i)=>{
     if(variant==='aabb'||variant==='mixed'&&i%3===0)return o;
     if(variant==='mixed'&&i%3===2)return {kind:'capsule',capsule:{a:o.bounds.center,b:o.bounds.center,radius:.25}};
     return {kind:'obb',box:{center:o.bounds.center,half:o.bounds.halfExtents,axes:[v(1),v(0,1),v(0,0,1)]}};
    });
    const radii=candidates.map((_,i)=>i%4*.1);
    for(const radiusMode of ['fixed','perCandidate']){
     const rs=radiusMode==='fixed'?0:radii;
     const expected=referenceCollider(candidates,obstacles,0,rs,sphereMeshContact);
     assert.deepEqual(expected.map(x=>x.index),f.accepted);
     const modes={reference:()=>referenceCollider(candidates,obstacles,0,rs,sphereMeshContact),optimized:()=>radiusMode==='fixed'?filterPopulationShapeCandidates(candidates,obstacles,0,0):filterPopulationShapeCandidatesForRadii(candidates,obstacles,0,radii)};
     const times={reference:[],optimized:[]},names=Object.keys(modes);
     for(let pass=0;pass<warmup+samples;pass++)for(let j=0;j<names.length;j++){
      const key=names[(j+pass)%names.length],start=performance.now();
      const result=modes[key](),elapsed=performance.now()-start;
      assert.deepEqual(result,expected);
      if(pass>=warmup)times[key].push(elapsed);
     }
     const reference=stats(times.reference),optimized=stats(times.optimized);
     colliderComparison.push({candidates:n,obstacles:obstacles.length,variant,radiusMode,accepted:expected.length,reference,optimized,observedSpeedup:reference.medianMs/Math.max(optimized.medianMs,Number.EPSILON)});
     console.log('COLLIDER PROFILE',n,variant,radiusMode,'referenceMedianMs='+reference.medianMs.toFixed(3),'optimizedMedianMs='+optimized.medianMs.toFixed(3));
    }
   }
  }
  console.log('POPULATION PROFILE',kind,n,'accepted='+row.accepted,'coldTraceMedianMs='+row.latency.coldTrace.medianMs.toFixed(3),'warmTraceMedianMs='+row.latency.warmTrace.medianMs.toFixed(3));
 }
 const output={schema:'cocos-splines/population-profile/v1',environment:'node-headless-not-native-cocos',nativeAcceptance:'NOT_CERTIFIED',node:process.version,platform:process.platform,arch:process.arch,commit:process.env.GITHUB_SHA||process.env.BUILD_SHA||null,generatedAt:new Date().toISOString(),
  samples,warmup,notes:'Core graph evaluation only, synthetic host snapshots, no native scene collection/physics. Timings are observational. Deterministic oracle, cache and CSV parity are the only gates.',scenarios:results,reportComparison,reportComparisonNotes:'Same-process validated report construction, CSV excluded from timing and checked outside interval. No heap measurements.',traceComparison,traceComparisonNotes:'Warm graph evaluation including validation/copies; only private trace implementation differs. No heap measurements.',colliderComparison,colliderComparisonNotes:'Frozen valid-input reference excludes validation; optimized includes it. No mesh latency measured.',spacingComparison,spacingComparisonNotes:'Frozen valid-input spacing grid excludes validation and density/exclusion passes; optimized includes them. Same-process observational comparison only.',occupancyComparison,occupancyComparisonNotes:'Frozen prior valid-input grid reference excludes validation; optimized includes validation. Observational same-process comparison only.'};
 require('../docs/native-qa/compare-population-profiles.cjs').validateProfile(output);
 const dir=path.join(root,'builds');fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'population-profile-v2.json'),JSON.stringify(output,null,2)+'\n');
 const lines=['# Population Graph headless baseline','','Observational median milliseconds; NOT_CERTIFIED. No native physics or Scene collection.','','| Scenario | Candidates | Accepted | Cold | Cold trace | Warm | Warm trace | Prefab edit + trace | Report CSV |','|---|---:|---:|---:|---:|---:|---:|---:|---:|'];
 for(const r of results)lines.push('| '+[r.kind,r.candidates,r.accepted,...['cold','coldTrace','warm','warmTrace','prefabEdit','reportCsv'].map(m=>r.latency[m].medianMs.toFixed(3))].join(' | ')+' |');
 lines.push('','## Shared Occupancy grid comparison','','Prior grid reference (valid inputs only, excludes validation) versus production optimized (includes validation). Observational.','','| Candidates | Reference median ms | Optimized median ms | Observed speedup |','|---:|---:|---:|---:|');
 for(const r of occupancyComparison)lines.push('| '+[r.candidates,r.reference.medianMs.toFixed(3),r.optimized.medianMs.toFixed(3),r.observedSpeedup.toFixed(2)+'x'].join(' | ')+' |');
 lines.push('','## Minimum Spacing grid comparison','','Frozen spacing-only reference versus complete production policy (includes validation and neutral density/exclusion). Observational.','','| Candidates | Reference median ms | Optimized median ms | Observed speedup |','|---:|---:|---:|---:|');
 for(const r of spacingComparison)lines.push('| '+[r.candidates,r.reference.medianMs.toFixed(3),r.optimized.medianMs.toFixed(3),r.observedSpeedup.toFixed(2)+'x'].join(' | ')+' |');
 lines.push('','## Collider query comparison','','Frozen valid-input reference versus production including validation. Observational.','','| Candidates | Shape mix | Radius | Reference median ms | Optimized median ms | Observed speedup |','|---:|---|---|---:|---:|---:|');
 for(const r of colliderComparison)lines.push('| '+[r.candidates,r.variant,r.radiusMode,r.reference.medianMs.toFixed(3),r.optimized.medianMs.toFixed(3),r.observedSpeedup.toFixed(2)+'x'].join(' | ')+' |');
 lines.push('','## Diagnostics trace comparison','','Same-process warm graph evaluation; only trace implementation differs. Observational.','','| Scenario | Candidates | Reference median ms | Optimized median ms | Observed speedup |','|---|---:|---:|---:|---:|');
 for(const r of traceComparison)lines.push('| '+[r.kind,r.candidates,r.reference.medianMs.toFixed(3),r.optimized.medianMs.toFixed(3),r.observedSpeedup.toFixed(2)+'x'].join(' | ')+' |');
 lines.push('','## Placement Report comparison','','Same-process report construction with validation; CSV excluded from timing. Observational.','','| Scenario | Candidates | Reference median ms | Optimized median ms | Observed speedup |','|---|---:|---:|---:|---:|');
 for(const r of reportComparison)lines.push('| '+[r.kind,r.candidates,r.reference.medianMs.toFixed(3),r.optimized.medianMs.toFixed(3),r.observedSpeedup.toFixed(2)+'x'].join(' | ')+' |');
 fs.writeFileSync(path.join(dir,'population-profile-v2.md'),lines.join('\n')+'\n');
 console.log('POPULATION PROFILE PASS: '+results.length+' scenarios; deterministic oracle and cache parity; NOT_CERTIFIED.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
