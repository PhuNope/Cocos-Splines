'use strict';
// Synthetic core-only benchmark. Native engine frame cost is not measured.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),{performance}=require('node:perf_hooks');
const reference=require('../tests/fixtures/train-wheelbase-reference.cjs');
const couplerReference=require('../tests/fixtures/train-coupler-reference.cjs');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'train-profile-'));
const p=(x,y=0,z=0)=>({x,y,z}),samples=12,warmups=3;
const stats=values=>{const s=values.slice().sort((a,b)=>a-b);return {minMs:s[0],medianMs:(s[5]+s[6])/2,p95Ms:s[Math.ceil(.95*s.length)-1],maxMs:s.at(-1)};};
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',tmp],{stdio:'pipe'});
 const {compileTrainRoute,solveTrainWheelbase,solveTrainCoupler}=require(path.join(tmp,'Core/SplineTrainMath.js'));
 const route=(length,loop=false)=>compileTrainRoute([{arc:[{progress:0,distance:0},{progress:1,distance:length}],backwards:false}],loop);
 const line=route(1000),circle=route(20*Math.PI,true);
 const circular=d=>p(10*Math.cos(d/10),0,10*Math.sin(d/10));
 const fixtures=[
  {name:'straight-interior',route:line,center:i=>100+i*5,target:3.1,point:d=>p(d)},
  {name:'open-start',route:line,center:i=>i%2*.1,target:3.1,point:d=>p(d)},
  {name:'open-end',route:line,center:i=>1000-i%2*.1,target:3.1,point:d=>p(d)},
  {name:'circle-seam',route:circle,center:i=>i%2?circle.length-.1:.1,target:8,point:circular},
  {name:'impossible-circle',route:circle,center:i=>i%2?circle.length-.1:.1,target:21,point:circular}
 ];
 const results=[];
 for(const f of fixtures)for(const count of [1,8,32,128]){
  const centers=Array.from({length:count},(_,i)=>f.center(i));
  const execute=solver=>{
   let reads=0;const start=performance.now();
   const solutions=centers.map(center=>solver(f.route,center,f.target,d=>{reads++;return f.point(d);}));
   return {solutions,reads,ms:performance.now()-start};
  };
  const baseline=execute(reference),optimized=execute(solveTrainWheelbase);
  assert.deepEqual(optimized.solutions,baseline.solutions);
  assert(optimized.reads<=baseline.reads&&baseline.reads<=128*count);
  if(f.name.startsWith('open-'))assert(optimized.reads<baseline.reads);
  const solved=optimized.solutions.filter(Boolean).length;
  assert.equal(solved,f.name==='impossible-circle'?0:count);
  for(const s of optimized.solutions)if(s)assert(Math.abs(s.measured-f.target)<=Math.max(1e-6,f.target*1e-6));
  const times={reference:[],optimized:[]},modes={reference,optimized:solveTrainWheelbase};
  for(let pass=0;pass<warmups+samples;pass++)for(const key of pass%2?['optimized','reference']:['reference','optimized']){
   const actual=execute(modes[key]);assert.deepEqual(actual.solutions,baseline.solutions);
   assert.equal(actual.reads,key==='reference'?baseline.reads:optimized.reads);
   if(pass>=warmups)times[key].push(actual.ms);
  }
  results.push({scenario:f.name,cars:count,solved,referenceReads:baseline.reads,optimizedReads:optimized.reads,reference:stats(times.reference),optimized:stats(times.optimized)});
 }
 // Nested analytic wheelbase + coupler benchmark. Independent pairs
 // deliberately cover repeatable nominal, scan and impossible cases.
 const couplerScenarios=[];
 for(const mode of ['straight','curve','limited-repeat','impossible'])for(const count of [1,4,8,15]){
  const execute=solver=>{
   let probes=0,reads=0;
   const start=performance.now(),solutions=[];
   for(let i=0;i<count;i++){
    const curved=mode==='curve',r=curved?circle:line,center=curved?30+i*.1:100+i*6;
    const point=d=>{reads++;return curved?circular(d):p(d);};
    const body=d=>{
     const s=solveTrainWheelbase(r,d,2,point);assert(s);
     const a=point(s.rearDistance),b=point(s.frontDistance),n=Math.hypot(b.x-a.x,b.z-a.z);
     const axis=p((b.x-a.x)/n,0,(b.z-a.z)/n);
     const mid=p((a.x+b.x)/2,0,(a.z+b.z)/2);
     const anchor=offset=>p(mid.x+axis.x*offset,0,mid.z+axis.z*offset);
     return {front:anchor(2),rear:anchor(-2),forward:axis};
    };
    const ahead=body(center);
    const available=mode==='limited-repeat'?7.5:mode==='impossible'?2.5:10;
    // Use 0.5 shifted trailing anchor only in the repeat fixture to
    // force a scan past the exact nominal grid point.
    const sol=solver(ahead.rear,ahead.forward,5,available,1,g=>{
     probes++;
     const trailing=body(center-g);
     if(mode==='limited-repeat')trailing.front.x+=.5;
     if(mode==='impossible')trailing.front=p(ahead.rear.x+1,ahead.rear.y,ahead.rear.z);
     return trailing;
    });
    solutions.push(sol);
   }
   return {solutions,probes,reads,ms:performance.now()-start};
  };
  const baseline=execute(couplerReference),optimized=execute(solveTrainCoupler);
  assert.deepEqual(optimized.solutions,baseline.solutions);
  assert(optimized.probes<=baseline.probes&&baseline.probes<=50*count);
  assert(optimized.reads<=baseline.reads);
  if(mode==='limited-repeat')assert(optimized.probes<baseline.probes&&optimized.reads<baseline.reads);
  assert.equal(optimized.solutions.filter(Boolean).length,mode==='impossible'?0:count);
  for(const s of optimized.solutions)if(s)assert(Math.abs(s.measured-1)<=1e-5);
  const times={reference:[],optimized:[]},modes={reference:couplerReference,optimized:solveTrainCoupler};
  for(let pass=0;pass<warmups+samples;pass++)for(const key of pass%2?['optimized','reference']:['reference','optimized']){
   const actual=execute(modes[key]);assert.deepEqual(actual.solutions,baseline.solutions);
   const expected=key==='reference'?baseline:optimized;
   assert.equal(actual.probes,expected.probes);assert.equal(actual.reads,expected.reads);
   if(pass>=warmups)times[key].push(actual.ms);
  }
  couplerScenarios.push({scenario:mode,pairs:count,solved:optimized.solutions.filter(Boolean).length,referenceProbes:baseline.probes,optimizedProbes:optimized.probes,referenceReads:baseline.reads,optimizedReads:optimized.reads,reference:stats(times.reference),optimized:stats(times.optimized)});
 }
 const dynamicController=require('./profile-train-controller.cjs')(tmp);
 const report={schema:'cocos-splines/train-wheelbase-profile/v1',environment:'node-headless-analytic-not-native-cocos',nativeAcceptance:'NOT_CERTIFIED',commit:process.env.GITHUB_SHA||process.env.BUILD_SHA||null,node:process.version,generatedAt:new Date().toISOString(),samples,warmups,notes:'Analytic pairs and separate stubbed full-controller runs. Exact solution/trace and operation counts gated; timings observational, not native.',scenarios:results,couplerScenarios,dynamicController};
 const dir=path.join(root,'builds');fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'train-profile-v2.json'),JSON.stringify(report,null,2)+'\n');
 const lines=['# Train wheelbase headless profile','','NOT_CERTIFIED. Analytic solver only; no native frame or Scene costs.','','| Scenario | Cars | Reference reads | Optimized reads | Reference median ms | Optimized median ms |','|---|---:|---:|---:|---:|---:|'];
 for(const r of results)lines.push('| '+[r.scenario,r.cars,r.referenceReads,r.optimizedReads,r.reference.medianMs.toFixed(3),r.optimized.medianMs.toFixed(3)].join(' | ')+' |');
 lines.push('','## Coupler nested analytic pairs','','| Scenario | Pairs | Reference probes | Optimized probes | Reference reads | Optimized reads | Reference median ms | Optimized median ms |','|---|---:|---:|---:|---:|---:|---:|---:|');
 for(const r of couplerScenarios)lines.push('| '+[r.scenario,r.pairs,r.referenceProbes,r.optimizedProbes,r.referenceReads,r.optimizedReads,r.reference.medianMs.toFixed(3),r.optimized.medianMs.toFixed(3)].join(' | ')+' |');
 lines.push('','## Full dynamic controller (Cocos stubs)','','| Mode | Cars | Ticks | Max wheelbase solves/tick | Max candidate probes/tick | Max frame reads/tick | Median tick ms | p95 tick ms |','|---|---:|---:|---:|---:|---:|---:|---:|');
 for(const r of dynamicController.scenarios)lines.push('| '+[r.mode,r.cars,r.ticks,r.maxPerTick.wheelbaseCalls,r.maxPerTick.candidateProbes,r.maxPerTick.frameReads,r.tickLatency.medianMs.toFixed(3),r.tickLatency.p95Ms.toFixed(3)].join(' | ')+' |');
 fs.writeFileSync(path.join(dir,'train-profile-v2.md'),lines.join('\n')+'\n');
 console.log('TRAIN PROFILE PASS: exact solver parity and bounded sample counts for '+results.length+' wheelbase and '+couplerScenarios.length+' coupler and '+dynamicController.scenarios.length+' controller scenarios');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
