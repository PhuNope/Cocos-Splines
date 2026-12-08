'use strict';
// Offline consistency review only. Owner IDs are fixture-local indices;
// neither a matched report nor its hash attests to actual Creator execution.
const fs=require('node:fs'),crypto=require('node:crypto');
const MAX_FILE=2*1024*1024,SCHEMA='cocos-splines-native-broadphase-v2';
const SCOPE='Isolated pure scheduler inside Creator lateUpdate; excludes request generation, report inspection, rendering, physics and GC attribution.';
const MODES=['sparse','dense','mixed-recovery'],POLICIES=['round-robin','age-priority','cohort-recovery'];
const check=(v,m)=>{if(!v)throw Error(m);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,k)=>obj(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function parseReport(raw){
 check(typeof raw==='string'&&Buffer.byteLength(raw)<=MAX_FILE,'Report exceeds 2 MiB.');
 const t=raw.trim();if(t.startsWith('{'))return JSON.parse(t);
 const prefix='[CocosSplinesNativeBroadphase] ',lines=t.split(/\r?\n/).filter(x=>x.includes(prefix));
 check(lines.length===1,'Expected exactly one broadphase Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(prefix)+prefix.length));
}
function summarize(values){
 check(values.length>0&&values.length<=600&&values.every(num),'Invalid timing values.');
 const sorted=[...values].sort((a,b)=>a-b),samples=values.length,totalMs=values.reduce((a,b)=>a+b,0),p=q=>sorted[Math.ceil(samples*q)-1];
 const result={samples,totalMs,meanMs:totalMs/samples,minMs:sorted[0],p50Ms:p(.5),p95Ms:p(.95),p99Ms:p(.99),maxMs:sorted.at(-1),
  over16_67ms:values.filter(v=>v>1000/60).length,over33_33ms:values.filter(v=>v>1000/30).length,fps:totalMs>0?samples*1000/totalMs:0};
 check(Object.values(result).every(num),'Timing overflow.');return result;
}
function sameTiming(actual,expected){
 return keys(actual,Object.keys(expected))&&Object.keys(expected).every(k=>num(actual[k])&&
  Math.abs(actual[k]-expected[k])<=1e-9*Math.max(1,expected[k]));
}
function inspectReport(r){
 check(obj(r)&&r.nativeAcceptance==='NOT_CERTIFIED'&&['matched','blocked','canceled'].includes(r.status)&&
  typeof r.reason==='string'&&r.reason.length<=512,'Invalid broadphase report header.');
 const issues=[];
 if(r.schema==='cocos-splines-native-broadphase-v1')return {issues:['V1 lacks completed owner IDs; rerun the V2 probe.'],config:null,metrics:null};
 check(r.schema===SCHEMA,'Unsupported broadphase report schema.');
 if(r.status!=='matched')issues.push('Reported status: '+r.status+' '+r.reason);
 if(r.status==='blocked'&&r.config===undefined){
  check(r.reason.length>0&&r.samples===undefined,'Malformed startup failure.');
  return {issues,config:null,metrics:null};
 }
 const c=r.config;
 check(keys(c,['mode','policy','owners','warmup','samples'])&&MODES.includes(c.mode)&&POLICIES.includes(c.policy)&&
  [64,256,1024].includes(c.owners)&&int(c.warmup,0,120)&&int(c.samples,16,600)&&c.samples%2===0,'Invalid configuration.');
 check(typeof r.buildSha==='string'&&/^[a-f0-9]{40}$/.test(r.buildSha)&&typeof r.runLabel==='string'&&r.runLabel.length<=256&&
  ['performance.now','Date.now'].includes(r.clock)&&r.scope===SCOPE,'Invalid build, clock or scope.');
 const mixed=c.mode==='mixed-recovery',dense=c.mode==='dense',cohort=c.policy==='cohort-recovery';
 const limits={maxDispatches:16,maxPairTests:256,maxRigidIntervals:256,maxBroadphaseCells:mixed?32:128,maxBroadphaseCandidates:dense?2*c.owners:128};
 check(keys(r.limits,Object.keys(limits))&&Object.keys(limits).every(k=>r.limits[k]===limits[k]),'Fixture limits mismatch.');
 check(r.recoveryFrame===(mixed?c.samples/2:null)&&Array.isArray(r.samples)&&r.samples.length<=c.samples,'Invalid recovery frame or sample count.');
 if(r.status==='matched'&&(r.reason!==''||r.samples.length!==c.samples))issues.push('Incomplete matched sample window or failure reason.');
 if(!keys(r.cleanup,['remainingOccupants'])||r.cleanup.remainingOccupants!==0)issues.push('Private registry cleanup not zero.');
 const served=Array(c.owners).fill(0),firstRecovery=Array(4).fill(null),wait=Array(c.owners).fill(0);
 let maxWait=0,completed=0,clear=0,uncertain=0,held=0,exhaustions=0,probes=0,woken=0,emptyFrames=0;
 const work={dispatches:0,pairTests:0,rigidIntervals:0,cells:0,candidates:0};
 const caps={dispatches:limits.maxDispatches,pairTests:limits.maxPairTests,rigidIntervals:limits.maxRigidIntervals,cells:limits.maxBroadphaseCells,candidates:limits.maxBroadphaseCandidates};
 const peak={...work},trace=[];
 for(const [i,row] of r.samples.entries()){
  check(keys(row,['tick','clear','uncertain','held','exhaustions','recoveredOwners','completedIds','dispatches','pairTests','rigidIntervals','cells','candidates','probes','woken','schedulerMs','engineDeltaMs'])&&row.tick===i&&num(row.schedulerMs)&&num(row.engineDeltaMs),'Invalid sample '+i);
  for(const k of Object.keys(work)){
   check(int(row[k],0,caps[k]),'Work cap exceeded: '+k+' at '+i);work[k]+=row[k];peak[k]=Math.max(peak[k],row[k]);
  }
  for(const k of ['clear','uncertain','held','exhaustions'])check(int(row[k],0,c.owners),'Invalid count '+k+' at '+i);
  check(int(row.probes,0,1)&&int(row.woken,0,4)&&int(row.recoveredOwners,0,4),'Invalid retry/recovery count.');
  check(cohort||row.probes+row.woken===0,'Unexpected retry activity.');
  check(mixed||row.probes+row.woken===0,'Unexpected retry in homogeneous fixture.');
  check(row.woken===0||mixed&&cohort&&i===r.recoveryFrame,'Wake outside recovery transition.');
  check(row.clear+row.uncertain+row.held===c.owners&&row.exhaustions<=row.held&&
   row.clear+row.uncertain+row.exhaustions<=row.dispatches,'Dispatch/status accounting mismatch.');
  check(Array.isArray(row.completedIds)&&row.completedIds.length===row.clear+row.uncertain&&
   new Set(row.completedIds).size===row.completedIds.length,'Completed owner count or duplicate ID.');
  let contacts=0,recovered=0;
  for(const id of row.completedIds){
   check(int(id,0,c.owners-1),'Invalid owner ID.');
   check(!(mixed&&i<r.recoveryFrame&&id<4),'Impossible owner completed before recovery.');
   if(dense||mixed&&id>=4&&id%3===0)contacts++;
   if(id<4&&i>=c.samples/2){
    recovered++;
    if(mixed&&firstRecovery[id]===null)firstRecovery[id]=i-r.recoveryFrame+1;
   }
   served[id]++;
  }
  check(contacts===row.uncertain&&recovered===row.recoveredOwners,'Independent contact/recovery count mismatch.');
  if(!mixed)check(row.completedIds.length===(dense?2:16),'Homogeneous throughput mismatch.');
  const ids=new Set(row.completedIds);
  for(let n=0;n<c.owners;n++){wait[n]=ids.has(n)?0:wait[n]+1;maxWait=Math.max(maxWait,wait[n]);}
  completed+=ids.size;clear+=row.clear;uncertain+=row.uncertain;held+=row.held;exhaustions+=row.exhaustions;probes+=row.probes;woken+=row.woken;emptyFrames+=Number(ids.size===0);
  trace.push({tick:i,completedIds:[...row.completedIds],clear:row.clear,uncertain:row.uncertain,exhaustions:row.exhaustions,
   work:Object.fromEntries(Object.keys(work).map(k=>[k,row[k]])),probes:row.probes,woken:row.woken});
 }
 const service={min:Math.min(...served),max:Math.max(...served),neverServed:served.filter(x=>x===0).length};
 check(keys(r.service,Object.keys(service))&&Object.keys(service).every(k=>r.service[k]===service[k]),'Service summary mismatch.');
 check(equal(r.firstRecovery,mixed?firstRecovery:null),'First recovery summary mismatch.');
 let schedulerTiming=null,engineDelta=null;
 if(r.samples.length){
  schedulerTiming=summarize(r.samples.map(s=>s.schedulerMs));engineDelta=summarize(r.samples.map(s=>s.engineDeltaMs));
  check(sameTiming(r.schedulerTiming,schedulerTiming)&&sameTiming(r.engineDelta,engineDelta),'Timing summary mismatch.');
  if(schedulerTiming.p95Ms===0||schedulerTiming.p99Ms===0)issues.push('Insufficient scheduler clock resolution for performance comparison.');
 }else check(r.schedulerTiming===null&&r.engineDelta===null,'Unexpected empty-window timing.');
 const square=served.reduce((a,b)=>a+b*b,0);
 return {issues,config:{...c},buildSha:r.buildSha,clock:r.clock,metrics:{completed,clear,uncertain,held,exhaustions,probes,woken,emptyFrames,
  service:{...service,maxConsecutiveDeferrals:maxWait,jain:square?completed*completed/(c.owners*square):null},
  firstRecovery:mixed?firstRecovery:null,totalWork:work,peakWork:peak,schedulerTiming,engineDelta},
  // Trace digest is timing-independent; identical deterministic traces do
  // not prove independent runs or native origin.
  traceSha256:crypto.createHash('sha256').update(JSON.stringify(trace)).digest('hex')};
}
function reviewReport(raw){
 const result=inspectReport(parseReport(raw));
 return {schema:'cocos-splines-native-broadphase-review-v1',status:result.issues.length?'NOT_REVIEWABLE':'CONSISTENT_REPORTED_EVIDENCE',
  nativeAcceptance:'NOT_CERTIFIED',releaseApproval:'NOT_GRANTED',inputSha256:crypto.createHash('sha256').update(raw).digest('hex'),
  ...result,limitations:'Offline aggregate/owner-completion checks only; held-owner geometry, native execution, device metadata and run independence are not attested.'};
}
module.exports={parseReport,summarize,inspectReport,reviewReport};
if(require.main===module){
 try{
  check(process.argv.length===3,'Usage: node docs/native-qa/review-native-broadphase.cjs report.json');
  const path=process.argv[2],stat=fs.lstatSync(path);
  check(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=MAX_FILE,'Expected regular report file up to 2 MiB.');
  const result=reviewReport(fs.readFileSync(path,'utf8'));console.log(JSON.stringify(result,null,2));
  process.exitCode=result.status==='CONSISTENT_REPORTED_EVIDENCE'?0:1;
 }catch(e){console.error(String(e));process.exitCode=2;}
}
