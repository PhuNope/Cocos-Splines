'use strict';
// Offline review of raw synchronous Geometry Rebuild Probe samples.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const MODES=['stable-update','warm-rebuild','dirty-rebuild'];
const ENV=['creator','gizmos','target','os','cpu','gpu','resolution','fpsCap','vsync','powerMode','scene','workload'];
const METRICS=['meanMs','p50Ms','p95Ms','p99Ms','maxMs'];
const MAX_FILE=2*1024*1024,MAX_TOTAL=64*1024*1024;
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const count=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/i.test(v);
const near=(a,b)=>num(a)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
function parseGeometryReport(text){
 check(typeof text==='string'&&Buffer.byteLength(text)<=MAX_FILE,'Geometry report exceeds 2 MiB.');
 const raw=text.trim(),prefix='[CocosSplinesNativeGeometry] ';
 if(raw.startsWith('{'))return JSON.parse(raw);
 const lines=raw.split(/\r?\n/).filter(l=>l.includes(prefix));
 check(lines.length===1,'Expected exactly one geometry probe Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(prefix)+prefix.length));
}
function summarize(values){
 const a=values.slice().sort((x,y)=>x-y),samples=a.length;
 check(samples>0,'Empty geometry sample window.');
 const totalMs=values.reduce((s,v)=>s+v,0),p=n=>a[Math.ceil(samples*n)-1];
 const t={samples,totalMs,meanMs:totalMs/samples,minMs:a[0],p50Ms:p(.5),p95Ms:p(.95),p99Ms:p(.99),maxMs:a[samples-1],
  over16_67ms:values.filter(v=>v>1000/60).length,over33_33ms:values.filter(v=>v>1000/30).length,fps:totalMs>0?samples*1000/totalMs:0};
 check(Object.values(t).every(num),'Nonfinite geometry timing summary.');
 return t;
}
function inspectGeometryReport(r,expectedBuild){
 check(r?.schema==='cocos-splines-native-geometry-rebuild-v1'&&r.nativeAcceptance==='NOT_CERTIFIED'&&['matched','mismatch','blocked','canceled'].includes(r.status)&&typeof r.reason==='string'&&r.reason.length<=512,'Invalid geometry probe report.');
 const issues=[],stats={},geometry=[];
 if(r.status!=='matched')issues.push('Reported probe status: '+r.status+(r.reason?': '+r.reason:''));
 // Setup may fail before a config or measurement window exists.
 if(r.status==='blocked'&&r.config===undefined)return {config:null,clock:null,stats,geometry,issues};
 const c=r.config;
 check(c&&count(c.samplesPerCurve,2,64)&&count(c.warmupCycles,1,30)&&count(c.sampleCycles,3,120)&&typeof c.buildSha==='string'&&c.buildSha.length<=64&&typeof c.runLabel==='string'&&c.runLabel.length<=256,'Invalid geometry probe config.');
 if(!sha(c.buildSha)||c.buildSha.toLowerCase()!==expectedBuild.toLowerCase())issues.push('Report build SHA differs from expected build or is missing.');
 check(['performance.now','Date.now'].includes(r.clock)&&r.scope==='synchronous graph call; excludes rendering and deferred cleanup'&&typeof r.cleanupRequested==='boolean','Invalid geometry probe scope or clock.');
 if(!r.cleanupRequested)issues.push('Fixture cleanup not requested.');
 check(Array.isArray(r.modes)&&r.modes.length===3,'Expected all three geometry modes.');
 let mismatches=0,previousRows=[];
 for(const [i,m] of r.modes.entries()){
  const mode=MODES[i];
  check(m?.mode===mode&&Array.isArray(m.samples)&&m.samples.length<=c.sampleCycles,'Invalid mode or sample count.');
  if(m.samples.length!==c.sampleCycles)issues.push(mode+': incomplete sample window.');
  let bad=0;
  for(const s of m.samples){
   check(s&&num(s.durationMs)&&s.durationMs<=60000&&num(s.mutationMs)&&s.mutationMs<=60000&&count(s.vertices,1,10000000)&&count(s.triangles,1,10000000)&&typeof s.meshChanged==='boolean'&&typeof s.matched==='boolean'&&['computed','reused','frameBuilds','frameReuses','planParses'].every(k=>count(s[k],0,1000000)),'Invalid raw geometry sample.');
   const graphCounts=s.computed+s.reused===5;
   const matched=s.planParses===0&&graphCounts&&(mode==='stable-update'?!s.meshChanged&&s.frameBuilds===0&&s.frameReuses===0:
    mode==='warm-rebuild'?s.meshChanged&&s.computed===0&&s.reused===5&&s.frameBuilds===0&&s.frameReuses===1:
    s.meshChanged&&s.computed>0&&s.frameBuilds===1&&s.frameReuses===0);
   if(!matched||s.matched!==matched||mode!=='dirty-rebuild'&&s.mutationMs!==0)bad++;
  }
  mismatches+=bad;if(bad)issues.push(mode+': '+bad+' raw cache/mesh expectation failures.');
  if(m.samples.length){
   const t=summarize(m.samples.map(s=>s.durationMs));
   check(m.timing&&Object.keys(t).every(k=>near(m.timing[k],t[k])),'Recorded timing summary disagrees with raw samples: '+mode);
   if(t.p95Ms===0||t.p99Ms===0)issues.push(mode+': clock resolution insufficient for tail comparison.');
   stats[mode]={timing:t,mutation:m.mode==='dirty-rebuild'?summarize(m.samples.map(s=>s.mutationMs)):null};
  }else check(m.timing===null,'Empty samples must have null timing.');
  geometry.push(m.samples.map(s=>[s.vertices,s.triangles]));
 }
 // Interleaved cycle: stable/warm inspect the same state, then dirty
 // changes it. Next cycle starts from that last dirty result.
 const [stable,warm,dirty]=geometry,key=v=>JSON.stringify(v);
 if(stable.some((v,i)=>warm[i]&&key(v)!==key(warm[i]))||
    dirty.some((v,i)=>stable[i+1]&&key(v)!==key(stable[i+1])))issues.push('Geometry counts drift between equivalent states in a run.');
 if(r.status==='matched'&&mismatches)issues.push('Reported matched status disagrees with recomputed sample predicates.');
 return {config:[c.samplesPerCurve,c.warmupCycles,c.sampleCycles],clock:r.clock,stats,geometry,issues};
}
function validateBudgets(rules){
 check(Array.isArray(rules)&&rules.length>=6&&rules.length<=15,'Provide explicit P95/P99 budgets for each mode.');
 const seen=new Set();
 for(const r of rules){
  check(r&&typeof r.metric==='string'&&MODES.some(m=>METRICS.some(k=>r.metric===m+'.'+k))&&!seen.has(r.metric)&&Object.keys(r).every(k=>['metric','maxIncreaseAbsolute','maxIncreasePercent','maxCandidateMedian'].includes(k)),'Unknown or duplicate geometry budget metric.');
  seen.add(r.metric);check(num(r.maxIncreaseAbsolute)&&num(r.maxIncreasePercent)&&r.maxIncreasePercent<=1000,'Invalid geometry budget tolerance.');
  if(r.maxCandidateMedian!==undefined)check(num(r.maxCandidateMedian),'Invalid candidate timing cap.');
 }
 check(MODES.every(m=>seen.has(m+'.p95Ms')&&seen.has(m+'.p99Ms')),'P95 and P99 budgets required for each mode.');
 return rules;
}
function readEvidence(base,relative){
 check(str(relative,1024)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&relative.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Evidence path must be relative without traversal.');
 let file=base;
 for(const part of relative.split('/')){file=path.join(file,part);check(!fs.lstatSync(file).isSymbolicLink(),'Evidence symlink is not allowed.');}
 const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=MAX_FILE,'Invalid evidence size.');
 const bytes=fs.readFileSync(file);check(bytes.length===st.size,'Evidence changed during read.');return bytes;
}
const median=a=>{const b=a.slice().sort((x,y)=>x-y),i=Math.floor(b.length/2);return b.length%2?b[i]:(b[i-1]+b[i])/2;};
function reviewGeometry(manifest,folder){
 check(manifest?.schema==='cocos-splines-native-geometry-review-v1','Invalid geometry review schema.');
 const rules=validateBudgets(manifest.budgets),base=fs.realpathSync(folder),blockers=[],inputs=[],paths=new Set(),hashes=new Set();
 let total=0;
 const group=side=>{
  const g=manifest[side];check(g&&sha(g.build)&&g.environment&&ENV.every(k=>str(g.environment[k],256))&&Array.isArray(g.reports)&&g.reports.length>=3&&g.reports.length<=30,'Invalid geometry comparison group: '+side);
  const rows=[];
  for(const file of g.reports){
   check(!paths.has(file),'Report path reused within or across builds.');paths.add(file);
   const bytes=readEvidence(base,file);total+=bytes.length;check(total<=MAX_TOTAL,'Geometry evidence exceeds 64 MiB.');
   const digest=crypto.createHash('sha256').update(bytes).digest('hex');
   if(hashes.has(digest))blockers.push('Duplicate report bytes: '+file);hashes.add(digest);
   inputs.push({side,path:file,bytes:bytes.length,sha256:digest});
   const r=inspectGeometryReport(parseGeometryReport(bytes.toString('utf8')),g.build);
   blockers.push(...r.issues.map(s=>file+': '+s));rows.push(r);
  }
  const first=rows[0],key=JSON.stringify;
  if(rows.some(r=>key(r.config)!==key(first.config)||r.clock!==first.clock))blockers.push(side+': configuration or clock differs.');
  if(rows.some(r=>key(r.geometry)!==key(first.geometry)))blockers.push(side+': geometry counts differ across runs.');
  const stats={};
  for(const m of MODES)if(rows.every(r=>r.stats[m])){
   stats[m]={};
   for(const k of METRICS){const v=rows.map(r=>r.stats[m].timing[k]);stats[m][k]={median:median(v),min:Math.min(...v),max:Math.max(...v)};}
   if(m==='dirty-rebuild'){const v=rows.map(r=>r.stats[m].mutation.meanMs);stats[m].mutationMeanMs={median:median(v),min:Math.min(...v),max:Math.max(...v)};}
  }
  return {build:g.build.toLowerCase(),environment:ENV.map(k=>g.environment[k].trim()),config:first.config,clock:first.clock,geometry:first.geometry,stats,runs:rows.map((r,i)=>({path:g.reports[i],issues:r.issues}))};
 };
 const baseline=group('baseline'),candidate=group('candidate'),key=JSON.stringify;
 if(baseline.build===candidate.build)blockers.push('Build SHA must differ.');
 if(key(baseline.environment)!==key(candidate.environment))blockers.push('Environment differs: '+ENV.filter((_,i)=>baseline.environment[i]!==candidate.environment[i]).join(', '));
 if(key(baseline.config)!==key(candidate.config)||baseline.clock!==candidate.clock)blockers.push('Configuration or clock differs across builds.');
 if(key(baseline.geometry)!==key(candidate.geometry))blockers.push('Geometry counts differ across builds.');
 const checks=[];
 if(!blockers.length)for(const r of rules){
  const [mode,k]=r.metric.split('.'),a=baseline.stats[mode][k].median,b=candidate.stats[mode][k].median;
  const allowed=Math.max(r.maxIncreaseAbsolute,a*r.maxIncreasePercent/100),increase=b-a,cap=r.maxCandidateMedian??null;
  checks.push({metric:r.metric,baselineMedian:a,candidateMedian:b,increase,allowedIncrease:allowed,candidateMedianCap:cap,status:increase<=allowed&&(cap===null||b<=cap)?'within-budget':'over-budget'});
 }
 return {schema:'cocos-splines-native-geometry-review-result-v1',status:blockers.length?'NOT_COMPARABLE':checks.some(c=>c.status==='over-budget')?'OVER_BUDGET':'WITHIN_REPORTED_BUDGET',
  blockers,checks,baseline,candidate,environmentKeys:ENV,inputs,evidenceBytes:total,nativeAcceptance:'NOT_CERTIFIED',
  scope:'synchronous graph call timing and reported mesh counts; no mesh content parity, GPU, heap, GC or native history proof'};
}
if(require.main===module)try{
 check(process.argv.length===3,'Usage: review-native-geometry.cjs manifest.json');
 const file=path.resolve(process.argv[2]),st=fs.lstatSync(file);check(st.isFile()&&st.size<=MAX_FILE,'Invalid geometry manifest size.');
 const result=reviewGeometry(JSON.parse(fs.readFileSync(file,'utf8')),path.dirname(file));
 console.log(JSON.stringify(result,null,2));process.exitCode=result.status==='WITHIN_REPORTED_BUDGET'?0:1;
}catch(e){console.error(String(e?.message||e));process.exitCode=2;}
module.exports={parseGeometryReport,inspectGeometryReport,summarize,validateBudgets,reviewGeometry};
