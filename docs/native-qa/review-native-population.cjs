'use strict';
// Offline reviewer of reported native population probe evidence, not attestation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const MODES=['preview','respawn-off','respawn-on'];
const PHASES=['graphHost','graphEvaluate','ordinaryPrepare','physics','ordinaryDiagnostics','report','commit'];
const POOL=['active','idle','created','reused','destroyed'];
const ENV=['creator','gizmos','target','os','cpu','ram','gpu','physicsBackend','scene','powerMode','fpsCap','prefabContentSha256'];
const METRICS=['meanMs','p50Ms','p95Ms','p99Ms','maxMs'];
const MAX_FILE=2*1024*1024,MAX_TOTAL=128*1024*1024;
const CASES=Array.from({length:20},(_,i)=>({id:'NP'+String(i+1).padStart(2,'0'),count:[128,256,512,1024,2048][i%5],graph:i%10>=5,workload:i>=10?'physics':'neutral'}));
const check=(ok,m)=>{if(!ok)throw Error(m);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,ks)=>obj(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const count=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const sha=(v,n)=>typeof v==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(v);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const near=(a,b)=>num(a)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function expectedFor(c){
 const n=c.count,a=Math.floor(n/4),b=Math.floor(n/2),d=Math.floor(3*n/4),physics=c.workload==='physics';
 return {accepted:physics?n-d+a:n,collider:physics?b-a:0,peer:physics?d-b:0,raycasts:physics?n:0};
}
function summarize(values){
 check(values.length>0&&values.length<=120&&values.every(num),'Invalid timing window.');
 const sorted=values.slice().sort((a,b)=>a-b),samples=values.length,totalMs=values.reduce((s,v)=>s+v,0),p=q=>sorted[Math.ceil(samples*q)-1];
 check(Number.isFinite(totalMs),'Timing overflow.');
 return {samples,totalMs,meanMs:totalMs/samples,minMs:sorted[0],p50Ms:p(.5),p95Ms:p(.95),p99Ms:p(.99),maxMs:sorted.at(-1)};
}
function checkSummary(actual,expected){
 check(keys(actual,Object.keys(expected))&&Object.keys(expected).every(k=>near(actual[k],expected[k])),'Reported timing differs from raw samples.');
}
function parseReport(text){
 check(typeof text==='string'&&Buffer.byteLength(text)<=MAX_FILE,'Population report exceeds 2 MiB.');
 const raw=text.trim(),prefix='[CocosSplinesNativePopulation] ';
 if(raw.startsWith('{'))return JSON.parse(raw);
 const lines=raw.split(/\r?\n/).filter(l=>l.includes(prefix));
 check(lines.length===1,'Expected exactly one population probe Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(prefix)+prefix.length));
}
function inspectReport(r,fixture,build){
 check(obj(r)&&r.schema==='cocos-splines-native-population-probe-v1'&&r.nativeAcceptance==='NOT_CERTIFIED'&&
  ['matched','mismatch','blocked','canceled'].includes(r.status)&&typeof r.reason==='string'&&r.reason.length<=512&&typeof r.cleanupRequested==='boolean','Invalid population probe report.');
 const issues=[],stats={},clocks=new Set();
 if(r.status!=='matched')issues.push('Reported status: '+r.status+(r.reason?': '+r.reason:''));
 if(!r.cleanupRequested)issues.push('Cleanup was not requested.');
 if(r.status==='blocked'&&r.config===undefined)return {config:null,clock:null,stats,issues};
 const c=r.config;
 check(obj(c)&&count(c.count,1,2048)&&typeof c.graph==='boolean'&&['neutral','physics'].includes(c.workload)&&
  count(c.warmupCycles,2,30)&&count(c.sampleCycles,3,120)&&sha(c.buildSha,40)&&str(c.prefabUuid,128)&&typeof c.runLabel==='string'&&c.runLabel.length<=256,'Invalid population config; use physics-capable probe version.');
 if(c.count!==fixture.count||c.graph!==fixture.graph||c.workload!==fixture.workload)issues.push('Report belongs to a different matrix case.');
 if(c.buildSha!==build)issues.push('Build SHA mismatch.');
 if(c.workload==='physics'&&c.count<8)issues.push('Invalid physics candidate count.');
 const exp=expectedFor(c);
 check(keys(r.expected,Object.keys(exp))&&Object.keys(exp).every(k=>count(r.expected[k],0,c.count)),'Invalid expected counts.');
 if(Object.keys(exp).some(k=>r.expected[k]!==exp[k]))issues.push('Reported fixture counts disagree with analytic oracle.');
 check(r.scope==='Synchronous operation time; inclusive phases, no frame FPS, rendering or deferred destruction measurement.'&&Array.isArray(r.modes)&&r.modes.length===3,'Invalid population scope/mode list.');
 for(const [i,m] of r.modes.entries()){
  const mode=MODES[i],preview=mode==='preview',pooled=mode==='respawn-on';
  check(m?.mode===mode&&Array.isArray(m.samples)&&m.samples.length<=c.sampleCycles,'Invalid mode or sample count.');
  if(m.samples.length!==c.sampleCycles)issues.push(mode+': incomplete sample window.');
  let bad=0,previous=null;
  for(const s of m.samples){
   check(obj(s)&&s.schema==='cocos-splines/population-operation-profile/v1'&&s.nativeAcceptance==='NOT_CERTIFIED'&&
    ['performance.now','Date.now'].includes(s.clock)&&typeof s.valid==='boolean'&&typeof s.matched==='boolean'&&num(s.totalMs)&&s.totalMs<=60000&&
    count(s.accepted,0,2048)&&(s.totalCandidates===null||count(s.totalCandidates,0,2048))&&['preview','respawn'].includes(s.operation)&&['graph','ordinary'].includes(s.mode)&&
    [s.poolBefore,s.poolAfter].every(p=>keys(p,POOL)&&POOL.every(k=>count(p[k],0,10000000)))&&
    keys(s.phases,PHASES)&&PHASES.every(k=>keys(s.phases[k],['calls','elapsedMs'])&&count(s.phases[k].calls,0,2048)&&num(s.phases[k].elapsedMs)&&s.phases[k].elapsedMs<=60000),'Invalid raw population sample.');
   clocks.add(s.clock);
   const calls={graphHost:+c.graph,graphEvaluate:+c.graph,ordinaryPrepare:+!c.graph,physics:exp.raycasts,
    ordinaryDiagnostics:+(!c.graph&&preview),report:+preview,commit:+!preview};
   const a=s.poolBefore,b=s.poolAfter,n=exp.accepted;
   let ok=s.valid&&s.matched&&s.accepted===n&&s.totalCandidates===(preview?c.count:null)&&s.operation===(preview?'preview':'respawn')&&s.mode===(c.graph?'graph':'ordinary')&&
    PHASES.every(k=>s.phases[k].calls===calls[k]&&(calls[k]!==0||s.phases[k].elapsedMs===0)&&s.phases[k].elapsedMs<=s.totalMs+1e-7);
   if(pooled){
    // Staging keeps the old generation active until the new one is ready.
    // Two warmups create exactly two populations; every later lease is reused.
    const reused=(c.warmupCycles-2)*n+m.samples.indexOf(s)*n;
    ok=ok&&a.active===n&&b.active===n&&a.idle===n&&b.idle===n&&a.created===2*n&&b.created===2*n&&
     a.destroyed===0&&b.destroyed===0&&a.reused===reused&&b.reused===reused+n;
    if(previous)ok=ok&&POOL.every(k=>previous[k]===a[k]);previous=b;
   }else ok=ok&&POOL.every(k=>a[k]===0&&b[k]===0);
   if(!ok)bad++;
  }
  if(bad)issues.push(mode+': '+bad+' raw sample/ownership or pool expectation failures.');
  const valid=m.samples.length>0&&m.samples.every(s=>s.valid);
  if(valid){
   const timing=summarize(m.samples.map(s=>s.totalMs));checkSummary(m.timing,timing);
   check(keys(m.phases,PHASES),'Invalid phase summaries.');
   const phases={};
   for(const p of PHASES){phases[p]=summarize(m.samples.map(s=>s.phases[p].elapsedMs));checkSummary(m.phases[p],phases[p]);}
   if(timing.p95Ms===0||timing.p99Ms===0)issues.push(mode+': insufficient clock resolution for tail comparison.');
   stats[mode]={timing,phases};
  }else check(m.timing===null&&m.phases===null,'Invalid/empty sample window must have null summaries.');
 }
 if(clocks.size!==1)issues.push('Missing or mixed measurement clocks.');
 return {config:{count:c.count,graph:c.graph,workload:c.workload,warmupCycles:c.warmupCycles,sampleCycles:c.sampleCycles,prefabUuid:c.prefabUuid},
  clock:clocks.size===1?[...clocks][0]:null,stats,issues};
}
function readEvidence(base,relative){
 check(str(relative,1024)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&relative.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Evidence path must be relative without traversal.');
 let file=base;
 for(const part of relative.split('/')){file=path.join(file,part);check(!fs.lstatSync(file).isSymbolicLink(),'Evidence symlink forbidden.');}
 const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=MAX_FILE,'Invalid evidence size.');
 const bytes=fs.readFileSync(file);check(bytes.length===st.size,'Evidence changed during read.');return bytes;
}
const median=values=>{const a=values.slice().sort((x,y)=>x-y),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;};
const aggregate=values=>({median:median(values),min:Math.min(...values),max:Math.max(...values)});
const ratio=(a,b)=>b>0&&Number.isFinite(a/b)?a/b:null;
function reviewPopulation(manifest,folder){
 check(manifest?.schema==='cocos-splines-native-population-review-v1','Invalid population review schema.');
 const base=fs.realpathSync(folder),inputs=[],blockers=[],paths=new Set(),hashes=new Set();let total=0;
 const group=side=>{
  const g=manifest[side];
  check(obj(g)&&sha(g.build,40)&&keys(g.environment,ENV)&&ENV.every(k=>str(g.environment[k],256))&&sha(g.environment.prefabContentSha256,64)&&
   keys(g.cases,CASES.map(c=>c.id)),'Invalid comparison group: '+side);
  const cases={};let common=null;
  for(const f of CASES){
   const files=g.cases[f.id];check(Array.isArray(files)&&files.length<=5,'Expected 0–5 reports per case.');
   const issues=[],runs=[];
   if(!files.length)issues.push('No evidence.');
   for(const file of files){
    check(!paths.has(file),'Evidence path reused.');paths.add(file);
    const bytes=readEvidence(base,file);total+=bytes.length;check(total<=MAX_TOTAL,'Population evidence exceeds 128 MiB.');
    const hash=digest(bytes);if(hashes.has(hash))issues.push('Duplicate report bytes: '+file);hashes.add(hash);
    inputs.push({side,case:f.id,path:file,bytes:bytes.length,sha256:hash});
    const r=inspectReport(parseReport(bytes.toString('utf8')),f,g.build);runs.push(r);
    issues.push(...r.issues.map(s=>file+': '+s));
    if(r.config){const protocol=[r.config.warmupCycles,r.config.sampleCycles,r.config.prefabUuid,r.clock];
     if(common===null)common=protocol;else if(!same(common,protocol))issues.push('Sampling protocol, prefab UUID or clock differs within build.');}
   }
   const stats={};
   if(runs.length&&!issues.length)for(const m of MODES){
    const get=(phase,k)=>aggregate(runs.map(r=>(phase===null?r.stats[m].timing:r.stats[m].phases[phase])[k]));
    stats[m]={timing:Object.fromEntries(METRICS.map(k=>[k,get(null,k)])),
     phases:Object.fromEntries(PHASES.map(p=>[p,Object.fromEntries(METRICS.map(k=>[k,get(p,k)]))]))};
   }
   blockers.push(...issues.map(s=>side+'/'+f.id+': '+s));
   cases[f.id]={reports:files.length,issues,stats};
  }
  return {build:g.build,environment:Object.fromEntries(ENV.map(k=>[k,g.environment[k].trim()])),protocol:common,cases};
 };
 const baseline=group('baseline'),candidate=group('candidate');
 if(baseline.build===candidate.build)blockers.push('Build SHA must differ.');
 if(!same(baseline.environment,candidate.environment))blockers.push('Environment differs.');
 if(!same(baseline.protocol,candidate.protocol))blockers.push('Sampling protocol, prefab UUID or clock differs across builds.');
 for(const f of CASES)if(baseline.cases[f.id].reports!==candidate.cases[f.id].reports)blockers.push(f.id+': unequal repeat counts.');
 const comparisons=[];
 // Never emit a speedup conclusion from an incomplete or incompatible matrix.
 if(!blockers.length)for(const f of CASES){
  const a=baseline.cases[f.id].stats,b=candidate.cases[f.id].stats;
  const modes=Object.fromEntries(MODES.map(m=>[m,Object.fromEntries(METRICS.map(k=>[k,{before:a[m].timing[k].median,after:b[m].timing[k].median,ratio:ratio(a[m].timing[k].median,b[m].timing[k].median)}]))]));
  const poolSpeedup=Object.fromEntries(METRICS.map(k=>[k,{baseline:ratio(a['respawn-off'].timing[k].median,a['respawn-on'].timing[k].median),candidate:ratio(b['respawn-off'].timing[k].median,b['respawn-on'].timing[k].median)}]));
  comparisons.push({case:f.id,...f,expected:expectedFor(f),modes,poolSpeedup});
 }
 return {schema:'cocos-splines-native-population-review-result-v1',nativeAcceptance:'NOT_CERTIFIED',status:blockers.length?'NOT_COMPARABLE':'REPORTED_COMPARABLE',
  timingPolicy:'observational-only',blockers,inputs,baseline,candidate,comparisons,
  limitations:['Environment, prefab content hash and native ownership/position checks are operator/probe-reported, not independently attested.','Only exact duplicate file bytes are detected; independent Play runs are not proven.','Inclusive synchronous timing; no GPU, heap, deferred destruction or full placement transform evidence.','No performance budget or release approval.']};
}
function template(){
 const group=()=>({build:'',environment:Object.fromEntries(ENV.map(k=>[k,''])),cases:Object.fromEntries(CASES.map(c=>[c.id,[]]))});
 return {schema:'cocos-splines-native-population-review-v1',baseline:group(),candidate:group()};
}
if(require.main===module){
 try{
  const args=process.argv.slice(2);let result,out,code=0;
  if(args.length===2&&args[0]==='init'){result=template();out=args[1];}
  else{
   check(args.length===3&&args[0]==='review','Usage: node review-native-population.cjs init manifest.json | review manifest.json result.json');
   const file=path.resolve(args[1]),st=fs.lstatSync(file);
   check(st.isFile()&&st.size>0&&st.size<=MAX_FILE,'Invalid manifest file.');
   result=reviewPopulation(JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')),path.dirname(file));out=args[2];code=result.blockers.length?1:0;
  }
  fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(result.status??'Manifest created; fill metadata and evidence paths.');process.exitCode=code;
 }catch(e){console.error(e.message);process.exitCode=2;}
}
module.exports={CASES,MODES,PHASES,ENV,expectedFor,summarize,parseReport,inspectReport,reviewPopulation,template};
