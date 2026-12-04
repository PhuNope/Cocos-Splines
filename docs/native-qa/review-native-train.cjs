'use strict';
// Offline review of reported native evidence; no native execution or attestation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const MODES=['geometric-loop','dynamic-shared-loop','dynamic-propagated-loop','dynamic-endpoint'];
const CASES=MODES.flatMap((mode,i)=>[1,4,8,16].map((cars,j)=>({id:'NT'+String(i*4+j+1).padStart(2,'0'),mode,cars})));
const ENV=['creator','gizmos','target','os','cpu','ram','gpu','scene','powerMode','fpsCap','settings'];
const METRICS=['meanMs','p50Ms','p95Ms','p99Ms','maxMs'];
const MAX_FILE=256*1024,MAX_TOTAL=64*1024*1024;
const SCOPE='synchronous controller call on native spline and Node transforms; no rendering or physics; deferred cleanup not attested';
const check=(ok,m)=>{if(!ok)throw Error(m);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,ks)=>obj(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const near=(a,b,tol=1e-7)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol;
const wrap=(d,L)=>((d%L)+L)%L;
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
function parseReport(raw){
 check(typeof raw==='string'&&Buffer.byteLength(raw)<=MAX_FILE,'Train report exceeds 256 KiB.');
 raw=raw.trim();if(raw.startsWith('{'))return JSON.parse(raw);
 const prefix='[CocosSplinesNativeTrain] ',lines=raw.split(/\r?\n/).filter(l=>l.includes(prefix));
 check(lines.length===1,'Expected exactly one native train Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(prefix)+prefix.length));
}
function summarize(values){
 check(Array.isArray(values)&&values.length>=1&&values.length<=60&&values.every(num),'Invalid timing samples.');
 const s=values.slice().sort((a,b)=>a-b),samples=s.length,totalMs=values.reduce((a,b)=>a+b,0),p=q=>s[Math.ceil(q*samples)-1];
 const result={samples,totalMs,meanMs:totalMs/samples,minMs:s[0],p50Ms:p(.5),p95Ms:p(.95),p99Ms:p(.99),maxMs:s.at(-1),
  over16_67ms:values.filter(v=>v>1000/60).length,over33_33ms:values.filter(v=>v>1000/30).length,fps:totalMs>0?samples*1000/totalMs:0};
 check(Object.values(result).every(num),'Timing aggregate overflow.');return result;
}
// Independent absolute-time oracle: integrate prescribed constant-acceleration
// phases from t=0, not the controller's per-tick planner. Cascade step response
// is evaluated as a superposition of command changes (no mutable filter state).
function expectedMotion(mode,cars,L,tick){
 const t=(tick+1)*.05,endpoint=mode==='dynamic-endpoint',start=endpoint?112:L-.25;
 if(mode==='geometric-loop'){
  const elapsed=Math.min(t,1)+Math.max(0,t-2);
  return {head:wrap(start+4*elapsed,L),speed:0,biases:[],playing:true};
 }
 let phases;
 if(endpoint){
  const left=L-2-start,peak=Math.min(4,Math.sqrt(2*4*6*left/(4+6)));
  const ramp=peak/4,brake=peak/6,cruise=Math.max(0,(left-peak*peak/8-peak*peak/12)/peak);
  phases=[[ramp,4],[cruise,0],[brake,-6]];
 }else phases=[[1,4],[2/3,-6],[1/3,0],[1,4]];
 const end=phases.reduce((s,p)=>s+p[0],0);
 let speed=0,travel=0,elapsed=0,prior=0;const changes=[];
 for(const [duration,accel] of phases){
  if(duration<=0)continue;
  const input=Math.sign(accel);if(input!==prior){changes.push([elapsed,input-prior]);prior=input;}
  const used=Math.max(0,Math.min(duration,t-elapsed));
  travel+=speed*used+accel*used*used/2;speed+=accel*used;
  elapsed+=duration;
  if(t<elapsed-1e-12)break;
 }
 const arrived=endpoint&&t>=end-1e-9;
 if(arrived){speed=0;travel=L-2-start;}
 const at=Math.min(t,end);
 const biases=Array.from({length:cars-1},(_,i)=>{
  const order=mode==='dynamic-shared-loop'?0:i;
  let result=0;
  for(const [when,delta] of changes){
   const x=(at-when)/.3;if(x<=0)continue;
   let term=1,sum=1;for(let k=1;k<=order;k++){term*=x/k;sum+=term;}
   result+=delta*(1-Math.exp(-x)*sum);
  }
  return Math.max(-1,Math.min(1,result));
 });
 return {head:endpoint?start+travel:wrap(start+travel,L),speed:Math.max(0,speed),biases,playing:!arrived};
}
function inspectReport(r,fixture,build){
 check(obj(r)&&r.schema==='cocos-splines-native-train-v1'&&r.nativeAcceptance==='NOT_CERTIFIED'&&
  ['matched','mismatch','blocked','canceled'].includes(r.status)&&typeof r.reason==='string'&&r.reason.length<=512&&typeof r.cleanupRequested==='boolean','Invalid train report header.');
 const issues=[];
 if(r.status!=='matched')issues.push('Reported status: '+r.status+' '+r.reason);
 if(r.status==='matched'&&r.reason!=='')issues.push('Matched report has a failure reason.');
 if(!r.cleanupRequested)issues.push('Cleanup request not confirmed.');
 if(r.status==='blocked'&&r.config===undefined){
  check(r.samples===undefined&&str(r.reason,512),'Malformed startup failure.');
  return {issues,config:null};
 }
 const c=r.config;
 check(keys(c,['mode','cars','warmup','runLabel','buildSha'])&&MODES.includes(c.mode)&&[1,4,8,16].includes(c.cars)&&int(c.warmup,1,30)&&sha(c.buildSha)&&str(c.runLabel,256),'Invalid train config.');
 if(c.mode!==fixture.mode||c.cars!==fixture.cars)issues.push('Report fixture differs from matrix case.');
 if(c.buildSha!==build)issues.push('Build SHA differs.');
 const endpoint=c.mode==='dynamic-endpoint',dynamic=c.mode!=='geometric-loop',L=r.routeLength;
 check(['performance.now','Date.now'].includes(r.clock)&&r.dt===.05&&r.scope===SCOPE&&num(r.coldSeekMs)&&num(L)&&
  (endpoint?Math.abs(L-120)<=.02:L>=156&&L<=158)&&Array.isArray(r.samples)&&r.samples.length<=60,'Invalid route, clock or report scope.');
 const rows=r.samples,expected=Array.from({length:60},(_,i)=>expectedMotion(c.mode,c.cars,L,i));
 const arrivalIndex=expected.findIndex(x=>!x.playing);
 const expectedCount=endpoint?arrivalIndex+1:60;
 check(expectedCount>0,'Invalid endpoint oracle.');
 let sawBrake=false,priorSpeed=0,priorHead=endpoint?112:L-.25,wraps=0;
 const trace=[];
 for(const [i,s] of rows.entries()){
  check(keys(s,['tick','durationMs','head','speed','biases','locations','gaps','wheelbases','playing'])&&s.tick===i&&num(s.durationMs)&&num(s.head)&&s.head<=L&&num(s.speed)&&s.speed<=4.000001&&typeof s.playing==='boolean'&&
   Array.isArray(s.locations)&&s.locations.length===c.cars&&Array.isArray(s.gaps)&&s.gaps.length===c.cars-1&&Array.isArray(s.wheelbases)&&s.wheelbases.length===Math.ceil(c.cars/4)&&Array.isArray(s.biases)&&s.biases.length===(dynamic?c.cars-1:0),'Invalid row structure at tick '+i);
  const exp=expected[i],tol=.0002;
  if(!near(s.head,exp.head,tol)||!near(s.speed,exp.speed,1e-6)||s.playing!==exp.playing||s.biases.some((b,j)=>Math.abs(b)>1||!near(b,exp.biases[j],1e-6)))issues.push('Motion or slack oracle mismatch at tick '+i);
  let prev=-1;
  const offsets=s.locations.map((d,j)=>{
   check(num(d)&&d<=L,'Invalid car location at tick '+i);
   const offset=endpoint?s.head-d:wrap(s.head-d,L);
   if(j===0?!near(d,s.head,tol):offset<=prev)issues.push('Car ordering mismatch at tick '+i);
   if(endpoint?d<2-tol:offset>L-5+tol)issues.push('Arc budget mismatch at tick '+i);
   prev=offset;return offset;
  });
  if(s.gaps.some(g=>!num(g)||g<.6-tol||g>1.4+tol)||s.wheelbases.some(w=>!near(w,2,tol)))issues.push('Anchor gap or wheelbase mismatch at tick '+i);
  if(endpoint&&(s.head<priorHead-tol||s.speed*s.speed/12>L-2-s.head+tol))issues.push('Stopping envelope mismatch at tick '+i);
  if(!endpoint&&s.head<priorHead-tol)wraps++;
  if(s.speed>0&&s.speed<priorSpeed-1e-8)sawBrake=true;
  priorHead=s.head;priorSpeed=s.speed;
  trace.push({offsets,gaps:s.gaps,wheelbases:s.wheelbases});
 }
 if(rows.length!==expectedCount)issues.push('Incomplete or excessive sample count.');
 if(endpoint?!sawBrake||rows.at(-1)?.playing!==false:wraps!==1||rows.at(-1)?.playing!==true)issues.push('Expected braking/arrival or exactly one seam traversal missing.');
 const timing=rows.length?summarize(rows.map(s=>s.durationMs)):null;
 check(timing===null?r.timing===null:keys(r.timing,Object.keys(timing))&&Object.keys(timing).every(k=>near(r.timing[k],timing[k],1e-8*Math.max(1,timing[k]))),'Timing summary disagrees with raw samples.');
 if(!timing||timing.p95Ms===0||timing.p99Ms===0||r.coldSeekMs===0)issues.push('Insufficient timing resolution.');
 return {config:c,clock:r.clock,routeLength:L,timing,coldSeekMs:r.coldSeekMs,trace,issues:[...new Set(issues)]};
}
function readEvidence(base,relative){
 check(str(relative,1024)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&relative.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Evidence path must be relative without traversal.');
 let file=base;for(const part of relative.split('/')){file=path.join(file,part);check(!fs.lstatSync(file).isSymbolicLink(),'Evidence symlink forbidden.');}
 const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=MAX_FILE,'Invalid evidence file size.');
 const bytes=fs.readFileSync(file);check(bytes.length===st.size,'Evidence changed during read.');return bytes;
}
const aggregate=values=>{const s=values.slice().sort((a,b)=>a-b),i=Math.floor(s.length/2);return {median:s.length%2?s[i]:(s[i-1]+s[i])/2,min:s[0],max:s.at(-1)};};
function parity(a,b){
 return near(a.routeLength,b.routeLength,.002)&&a.trace.length===b.trace.length&&a.trace.every((s,i)=>['offsets','gaps','wheelbases'].every(k=>s[k].length===b.trace[i][k].length&&s[k].every((v,j)=>near(v,b.trace[i][k][j],.002))));
}
function reviewTrain(manifest,folder){
 check(manifest?.schema==='cocos-splines-native-train-review-v1','Invalid train review manifest.');
 const base=fs.realpathSync(folder),inputs=[],blockers=[],paths=new Set(),hashes=new Set(),normalized=new Set();let bytesTotal=0;
 const references=new Map();
 const group=side=>{
  const g=manifest[side];check(obj(g)&&sha(g.build)&&keys(g.environment,ENV)&&ENV.every(k=>str(g.environment[k],256))&&keys(g.cases,CASES.map(c=>c.id)),'Invalid group '+side);
  const cases={},labels=new Set();let protocol=null;
  for(const f of CASES){
   const files=g.cases[f.id];check(Array.isArray(files)&&files.length<=5,'Expected 0–5 reports per case.');
   const issues=[],runs=[];
   if(files.length<3)issues.push('At least three runs required.');
   for(const file of files){
    check(!paths.has(file),'Evidence path reused.');paths.add(file);
    const bytes=readEvidence(base,file);bytesTotal+=bytes.length;check(bytesTotal<=MAX_TOTAL,'Evidence exceeds 64 MiB.');
    const digest=hash(bytes),raw=parseReport(bytes.toString('utf8'));
    // Strip Console wrapper and normalize parsed content. Distinct labels
    // are also required, but neither test proves independent native runs.
    const canonical=hash(JSON.stringify(raw));
    if(hashes.has(digest)||normalized.has(canonical))issues.push('Duplicate report: '+file);
    hashes.add(digest);normalized.add(canonical);
    inputs.push({side,case:f.id,path:file,bytes:bytes.length,sha256:digest});
    const r=inspectReport(raw,f,g.build);runs.push(r);
    issues.push(...r.issues.map(x=>file+': '+x));
    if(r.config){
     const label=f.id+':'+r.config.runLabel;
     if(labels.has(label))issues.push('Duplicate run label: '+label);labels.add(label);
     const p=[r.config.warmup,r.clock];
     if(protocol===null)protocol=p;else if(!same(protocol,p))issues.push('Warmup or clock differs.');
     if(!r.issues.length){
      const first=references.get(f.id);
      if(!first)references.set(f.id,r);else if(!parity(first,r))issues.push('Reported geometry trace differs beyond .002 world units: '+file);
     }
    }
   }
   const stats=issues.length?null:{coldSeekMs:aggregate(runs.map(r=>r.coldSeekMs)),...Object.fromEntries(METRICS.map(k=>[k,aggregate(runs.map(r=>r.timing[k]))]))};
   blockers.push(...issues.map(s=>side+'/'+f.id+': '+s));
   cases[f.id]={reports:files.length,stats,issues};
  }
  return {build:g.build,environment:Object.fromEntries(ENV.map(k=>[k,g.environment[k].trim()])),protocol,cases};
 };
 const baseline=group('baseline'),candidate=group('candidate');
 if(baseline.build===candidate.build)blockers.push('Build SHAs must differ.');
 if(!same(baseline.environment,candidate.environment))blockers.push('Environment differs.');
 if(!same(baseline.protocol,candidate.protocol))blockers.push('Warmup or clock differs across builds.');
 for(const f of CASES)if(baseline.cases[f.id].reports!==candidate.cases[f.id].reports)blockers.push(f.id+': unequal repeat counts.');
 const comparisons=blockers.length?[]:CASES.map(f=>({...f,metrics:Object.fromEntries(['coldSeekMs',...METRICS].map(k=>{
  const a=baseline.cases[f.id].stats[k],b=candidate.cases[f.id].stats[k];
  return [k,{baseline:a,candidate:b,deltaMs:b.median-a.median,speedup:b.median>0&&Number.isFinite(a.median/b.median)?a.median/b.median:null}];
 }))}));
 return {schema:'cocos-splines-native-train-review-result-v1',nativeAcceptance:'NOT_CERTIFIED',status:blockers.length?'NOT_COMPARABLE':'REPORTED_COMPARABLE',
  timingPolicy:'observational-only',blockers,inputs,baseline,candidate,comparisons,
  limitations:['Native execution and environment are operator-reported; distinct labels and hashes do not attest independent runs.','Geometry checks use reported distances, not raw world transforms or collision geometry.','Synchronous controller timing, not scene FPS, rendering, physics or memory.','No latency budget or release approval.']};
}
function template(){
 const group=()=>({build:'',environment:Object.fromEntries(ENV.map(k=>[k,''])),cases:Object.fromEntries(CASES.map(c=>[c.id,[]]))});
 return {schema:'cocos-splines-native-train-review-v1',baseline:group(),candidate:group()};
}
if(require.main===module){
 try{
  const a=process.argv.slice(2);let result,out,code=0;
  if(a.length===2&&a[0]==='init'){result=template();out=a[1];}
  else{
   check(a.length===3&&a[0]==='review','Usage: node review-native-train.cjs init manifest.json | review manifest.json result.json');
   const file=path.resolve(a[1]),st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=MAX_FILE,'Invalid manifest file.');
   result=reviewTrain(JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')),path.dirname(file));out=a[2];code=result.blockers.length?1:0;
  }
  fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(result.status??'Manifest created.');process.exitCode=code;
 }catch(e){console.error(e.message);process.exitCode=2;}
}
module.exports={CASES,ENV,METRICS,parseReport,summarize,expectedMotion,inspectReport,reviewTrain,template};
