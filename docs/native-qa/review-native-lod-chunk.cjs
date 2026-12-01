'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const MAX=262144,PREFIX='[CocosSplinesNativeLodChunk] ';
const SCHEDULE=[[0,1,35],[1,2,90],[2,1,35],[1,0,5],[0,0,5]];
const METRICS=['meanMs','p50Ms','p95Ms','p99Ms','maxMs'];
const SCOPE='synchronous runtime graph update/rebuild; rendering disabled; deferred cleanup not measured';
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const finite=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/i.test(s);
const bool=b=>typeof b==='boolean';
const str=(s,n)=>typeof s==='string'&&s.length<=n;
function parseReport(raw){
 check(typeof raw==='string'&&Buffer.byteLength(raw)<=MAX,'Report exceeds 256 KiB.');
 raw=raw.trim();if(raw.startsWith('{'))return JSON.parse(raw);
 const lines=raw.split(/\r?\n/).filter(l=>l.includes(PREFIX));
 check(lines.length===1,'Expected exactly one probe Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(PREFIX)+PREFIX.length));
}
function timing(values){
 const sorted=values.slice().sort((a,b)=>a-b),samples=values.length,totalMs=values.reduce((a,b)=>a+b,0);
 const p=q=>sorted[Math.ceil(samples*q)-1];
 const stats={samples,totalMs,meanMs:totalMs/samples,minMs:sorted[0],p50Ms:p(.5),p95Ms:p(.95),p99Ms:p(.99),maxMs:sorted[samples-1],
 over16_67ms:values.filter(v=>v>1000/60).length,over33_33ms:values.filter(v=>v>1000/30).length,fps:totalMs>0?samples*1000/totalMs:0};
 check(Object.values(stats).every(finite),'Timing aggregate overflow.');
 return stats;
}
function validateReport(r,expectedSha){
 check(r?.schema==='cocos-splines-native-lod-chunk-v1'&&r.nativeAcceptance==='NOT_CERTIFIED','Unsupported report schema or acceptance.');
 check(['matched','mismatch','blocked','canceled'].includes(r.status)&&str(r.reason,512),'Invalid status/reason.');
 if(expectedSha!==undefined)check(sha(expectedSha),'Invalid expected build SHA.');
 const done=['matched','mismatch'].includes(r.status),issues=[];
 check(done?r.reason==='':r.reason.trim().length>0,'Invalid completion reason.');
 const base={schema:'cocos-splines-lod-chunk-review-v1',reportedStatus:r.status,nativeAcceptance:'NOT_CERTIFIED'};
 if(r.config===undefined&&r.status==='blocked'){
  check(r.steps===undefined,'Startup failure cannot contain samples.');
  return {...base,status:'review-required',issues:['Probe startup blocked: '+r.reason],steps:[],buildSha:null};
 }
 const c=r.config;
 check(c&&bool(c.chunked)&&bool(c.collider)&&int(c.warmupCycles,1,10)&&int(c.sampleCycles,3,60)&&c.samplesPerCurve===64&&c.chunkTriangles===256&&str(c.buildSha,64)&&str(c.runLabel,256),'Invalid fixture configuration.');
 check(['performance.now','Date.now'].includes(r.clock)&&r.scope===SCOPE&&r.fullTriangles===512&&bool(r.cleanupRequested)&&bool(r.bindingsReleased)&&Array.isArray(r.steps)&&r.steps.length===5,'Invalid fixture metadata.');
 if(!sha(c.buildSha)||expectedSha&&c.buildSha.toLowerCase()!==expectedSha.toLowerCase())issues.push('Missing or different full build SHA.');
 if(!done)issues.push('Incomplete probe: '+r.status);
 if(!r.cleanupRequested||!r.bindingsReleased)issues.push('Cleanup request or binding release not confirmed.');
 let count=0,mismatches=0;const steps=[];
 for(const [i,s] of r.steps.entries()){
  const [from,to,distance]=SCHEDULE[i];
  check(s?.from===from&&s.to===to&&s.distance===distance&&Array.isArray(s.samples)&&s.samples.length<=c.sampleCycles,'Invalid schedule at step '+i);
  const same=from===to,expected=512/(2**to),priorExpected=512/(2**from);
  let failures=0;
  for(const row of s.samples){
   check(row&&row.expectedFrom===from&&row.expectedTo===to&&int(row.from,-1,2)&&int(row.to,-1,2)&&bool(row.matched)&&bool(row.colliderReused)&&finite(row.durationMs),'Invalid row at step '+i);
   const fields=['meshCount','triangles','vertices','reusedMeshes','priorMeshCount','maxMeshTriangles','colliderTriangles','frameBuilds','frameReuses','planParses'];
   check(fields.every(k=>int(row[k],0,Number.MAX_SAFE_INTEGER)),'Invalid counters at step '+i);
   const matched=row.from===from&&row.to===to&&row.triangles===expected&&row.vertices>0&&row.meshCount>0&&row.priorMeshCount>0&&row.maxMeshTriangles>0&&row.maxMeshTriangles<=row.triangles&&row.reusedMeshes<=Math.min(row.meshCount,row.priorMeshCount)&&row.frameBuilds===0&&row.frameReuses===1&&row.planParses===0&&
    (c.chunked?row.maxMeshTriangles<=256&&(!same||row.reusedMeshes===row.meshCount&&row.meshCount===row.priorMeshCount):row.meshCount===1&&row.reusedMeshes===0&&row.maxMeshTriangles===row.triangles)&&
    (c.collider?row.colliderTriangles===512&&row.colliderReused===!same:row.colliderTriangles===0&&!row.colliderReused);
   check(row.matched===matched,'Reported matched flag disagrees at step '+i);
   if(!matched)failures++;
   // Independent structural checks beyond the producer predicate.
   if(row.meshCount>row.triangles||row.triangles>row.meshCount*row.maxMeshTriangles||row.priorMeshCount>priorExpected||(!c.chunked&&row.priorMeshCount!==1))issues.push('Impossible mesh counts at step '+i+'.');
  }
  const stats=s.samples.length?timing(s.samples.map(x=>x.durationMs)):null;
  check(stats===null?s.timing===null:s.timing&&Object.keys(stats).every(k=>s.timing[k]===stats[k]),'Timing summary disagrees at step '+i);
  count+=s.samples.length;mismatches+=failures;
  steps.push({from,to,distance,samples:s.samples.length,mismatches:failures,timing:stats,geometry:s.samples.map(x=>[x.meshCount,x.triangles,x.vertices,x.priorMeshCount,x.reusedMeshes,x.maxMeshTriangles,x.colliderTriangles])});
 }
 // Reports group samples by step, but acquisition is round-robin.
 check(steps.every((s,i)=>s.samples===Math.floor(count/5)+(i<count%5?1:0)),'Invalid partial cycle ordering.');
 if(done)check(count===5*c.sampleCycles&&(r.status==='matched')===(mismatches===0),'Completion status disagrees with samples.');
 if(mismatches)issues.push('Observed mismatches: '+mismatches);
 // Warmup ends with the same fixed LOD0 rebuild as each recorded cycle.
 // Compare the initial recorded prior count to the first observed cycle end.
 for(let cycle=0;cycle<Math.ceil(count/5);cycle++)for(let i=0;i<5;i++){
  const row=r.steps[i].samples[cycle];if(!row)continue;
  const prior=i?r.steps[i-1].samples[cycle]:cycle?r.steps[4].samples[cycle-1]:r.steps[4].samples[0];
  if(prior&&row.priorMeshCount!==prior.meshCount)issues.push('Mesh count discontinuity at cycle '+cycle+', step '+i+'.');
 }
 return {...base,status:issues.length?'review-required':'matched-reported-evidence',buildSha:c.buildSha,clock:r.clock,workload:{chunked:c.chunked,collider:c.collider,warmupCycles:c.warmupCycles,sampleCycles:c.sampleCycles,samplesPerCurve:c.samplesPerCurve,chunkTriangles:c.chunkTriangles},steps,issues:[...new Set(issues)]};
}
function median(values){const s=values.slice().sort((a,b)=>a-b),i=Math.floor(s.length/2);return s.length%2?s[i]:s[i-1]/2+s[i]/2;}
function compareReports(m,load){
 check(m?.schema==='cocos-splines-lod-chunk-comparison-v1','Unsupported comparison manifest.');
 const seen=new Set(),issues=[],groups=[];
 const envKeys=['creatorVersion','target','device','os','physicsBackend','settings'];
 for(const side of ['baseline','candidate']){
  const g=m[side];check(g&&sha(g.buildSha)&&g.environment&&envKeys.every(k=>str(g.environment[k],512)&&g.environment[k].trim())&&Array.isArray(g.reports)&&int(g.reports.length,3,30),'Invalid '+side+' metadata (3–30 runs required).');
  const runs=[];
  for(const file of g.reports){
   check(str(file,512)&&file.trim(),'Invalid report filename.');
   const raw=load(file);
   check(typeof raw==='string'||Buffer.isBuffer(raw),'Invalid evidence bytes.');
   check(Buffer.byteLength(raw)<=MAX,'Report exceeds 256 KiB.');
   const hash=crypto.createHash('sha256').update(raw).digest('hex');
   if(seen.has(hash))issues.push('Duplicate report bytes: '+file);seen.add(hash);
   const review=validateReport(parseReport(raw.toString()),g.buildSha);
   if(review.status!=='matched-reported-evidence')issues.push(side+' '+file+': '+review.issues.join('; '));
   runs.push({file,hash,review});
  }
  groups.push({side,buildSha:g.buildSha,environment:Object.fromEntries(envKeys.map(k=>[k,g.environment[k]])),runs});
 }
 const first=groups[0].runs[0].review;
 if(groups[0].buildSha.toLowerCase()===groups[1].buildSha.toLowerCase())issues.push('Build SHAs must differ.');
 if(JSON.stringify(groups[0].environment)!==JSON.stringify(groups[1].environment))issues.push('Environment differs.');
 for(const g of groups)for(const {file,review:r} of g.runs){
  if(JSON.stringify(r.workload)!==JSON.stringify(first.workload)||r.clock!==first.clock)issues.push('Workload or clock differs: '+file);
  if(r.steps.length===5&&r.steps.some(s=>!s.timing||s.timing.p95Ms===0||s.timing.p99Ms===0))issues.push('Insufficient timing resolution: '+file);
  if(r.steps.length===5&&first.steps.length===5&&r.steps.some((s,i)=>JSON.stringify(s.geometry)!==JSON.stringify(first.steps[i].geometry)))issues.push('Geometry/reuse counts differ: '+file);
 }
 const summary=issues.length?null:SCHEDULE.map(([from,to],i)=>({from,to,metrics:Object.fromEntries(METRICS.map(k=>{
  const [a,b]=groups.map(g=>g.runs.map(x=>x.review.steps[i].timing[k]));
  const baseline=median(a),candidate=median(b);
  return [k,{baseline,candidate,baselineRange:[Math.min(...a),Math.max(...a)],candidateRange:[Math.min(...b),Math.max(...b)],deltaMs:candidate-baseline}];
 }))}));
 return {schema:'cocos-splines-lod-chunk-comparison-result-v1',status:issues.length?'NOT_COMPARABLE':'COMPARABLE',issues,summary,groups,nativeAcceptance:'NOT_CERTIFIED'};
}
// Explicit thresholds per transition; no implicit default or aggregate hiding regressions.
function validateBudgets(rules){
 check(Array.isArray(rules)&&rules.length>=10&&rules.length<=25,'Provide P95 and P99 budgets for all five transitions.');
 const seen=new Set();
 for(const r of rules){
  check(r&&int(r.step,0,4)&&METRICS.includes(r.metric)&&Object.keys(r).every(k=>['step','metric','maxIncreaseAbsolute','maxIncreasePercent','maxCandidateMedian'].includes(k)),'Invalid LOD budget metric or step.');
  const key=r.step+':'+r.metric;
  check(!seen.has(key),'Duplicate LOD budget metric: '+key);seen.add(key);
  check(finite(r.maxIncreaseAbsolute)&&finite(r.maxIncreasePercent)&&r.maxIncreasePercent<=1000,'Invalid LOD budget tolerance.');
  if(r.maxCandidateMedian!==undefined)check(finite(r.maxCandidateMedian),'Invalid candidate timing cap.');
 }
 check(SCHEDULE.every((_,i)=>seen.has(i+':p95Ms')&&seen.has(i+':p99Ms')),'P95 and P99 budgets required for every transition.');
 return rules;
}
function reviewBudgets(manifest,load){
 check(manifest?.schema==='cocos-splines-lod-chunk-budget-v1','Unsupported LOD budget manifest.');
 const rules=validateBudgets(manifest.budgets);
 const comparison=compareReports({...manifest,schema:'cocos-splines-lod-chunk-comparison-v1'},load);
 const checks=[];
 if(comparison.status==='COMPARABLE')for(const r of rules){
  const step=comparison.summary[r.step],m=step.metrics[r.metric];
  const allowed=Math.max(r.maxIncreaseAbsolute,m.baseline*(r.maxIncreasePercent/100));
  check(finite(allowed),'LOD budget tolerance overflow.');
  const cap=r.maxCandidateMedian??null;
  checks.push({step:r.step,from:step.from,to:step.to,metric:r.metric,baselineMedian:m.baseline,candidateMedian:m.candidate,deltaMs:m.deltaMs,allowedIncreaseMs:allowed,candidateMedianCapMs:cap,status:m.deltaMs<=allowed&&(cap===null||m.candidate<=cap)?'within-budget':'over-budget'});
 }
 return {schema:'cocos-splines-lod-chunk-budget-result-v1',status:comparison.status!=='COMPARABLE'?'NOT_COMPARABLE':checks.some(c=>c.status==='over-budget')?'OVER_BUDGET':'WITHIN_REPORTED_BUDGET',checks,comparison,nativeAcceptance:'NOT_CERTIFIED',scope:'synchronous graph call timing; not frame, GPU, physics cook or native acceptance evidence'};
}
// Evaluate each fixture separately against the same pair of builds.
function reviewBudgetMatrix(m,load){
 check(m?.schema==='cocos-splines-lod-chunk-budget-matrix-v1','Unsupported LOD budget matrix manifest.');
 check(sha(m.baselineBuildSha)&&sha(m.candidateBuildSha)&&m.environment&&Array.isArray(m.configurations)&&m.configurations.length===4,'Matrix requires build metadata and all four configurations.');
 const keys=new Set(),paths=new Set(),hashes=new Set(),issues=[],configurations=[];
 let evidenceBytes=0,reference=null;
 for(const c of m.configurations){
  check(c&&Object.keys(c).every(k=>['chunked','collider','baselineReports','candidateReports','budgets'].includes(k))&&bool(c.chunked)&&bool(c.collider),'Invalid LOD budget matrix configuration.');
  const key=Number(c.chunked)+':'+Number(c.collider);
  check(!keys.has(key),'Duplicate LOD budget matrix configuration: '+key);keys.add(key);
  validateBudgets(c.budgets);
  check(Array.isArray(c.baselineReports)&&int(c.baselineReports.length,3,30)&&Array.isArray(c.candidateReports)&&int(c.candidateReports.length,3,30),'Each configuration requires 3–30 reports per build.');
  for(const file of [...c.baselineReports,...c.candidateReports]){
   check(str(file,512)&&file.trim()&&!paths.has(file),'Invalid or reused matrix evidence path: '+file);paths.add(file);
  }
 }
 for(const c of m.configurations){
  const key=Number(c.chunked)+':'+Number(c.collider),local=[];
  const result=reviewBudgets({schema:'cocos-splines-lod-chunk-budget-v1',
   baseline:{buildSha:m.baselineBuildSha,environment:m.environment,reports:c.baselineReports},
   candidate:{buildSha:m.candidateBuildSha,environment:m.environment,reports:c.candidateReports},budgets:c.budgets},file=>{
    const raw=load(file);
    check(typeof raw==='string'||Buffer.isBuffer(raw),'Invalid matrix evidence bytes.');
    const size=Buffer.byteLength(raw);check(size<=MAX,'Matrix report exceeds 256 KiB.');
    evidenceBytes+=size;check(evidenceBytes<=60*1024*1024,'Matrix evidence exceeds 60 MiB.');
    return raw;
   });
  const inputs=[];
  for(const g of result.comparison.groups)for(const run of g.runs){
   if(hashes.has(run.hash))local.push('Duplicate matrix report bytes: '+run.file);
   hashes.add(run.hash);
   const r=run.review,w=r.workload;
   inputs.push({side:g.side,path:run.file,sha256:run.hash,status:r.status});
   if(!w||w.chunked!==c.chunked||w.collider!==c.collider)local.push('Declared configuration differs from report: '+run.file);
   if(w){
    const fingerprint=JSON.stringify([w.warmupCycles,w.sampleCycles,w.samplesPerCurve,w.chunkTriangles,r.clock]);
    if(reference===null)reference=fingerprint;
    else if(fingerprint!==reference)local.push('Matrix workload or clock differs: '+run.file);
   }
  }
  const status=local.length?'NOT_COMPARABLE':result.status;
  issues.push(...local.map(s=>key+': '+s),...result.comparison.issues.map(s=>key+': '+s));
  configurations.push({chunked:c.chunked,collider:c.collider,status,checks:status==='NOT_COMPARABLE'?[]:result.checks,inputs,issues:[...local,...result.comparison.issues]});
 }
 const totals={WITHIN_REPORTED_BUDGET:0,OVER_BUDGET:0,NOT_COMPARABLE:0};
 for(const c of configurations)totals[c.status]++;
 return {schema:'cocos-splines-lod-chunk-budget-matrix-result-v1',status:totals.NOT_COMPARABLE?'NOT_COMPARABLE':totals.OVER_BUDGET?'OVER_BUDGET':'WITHIN_REPORTED_BUDGET',
  baselineBuildSha:m.baselineBuildSha,candidateBuildSha:m.candidateBuildSha,environment:m.environment,totals,configurations,issues,evidenceBytes,nativeAcceptance:'NOT_CERTIFIED',
  scope:'four independent synchronous graph-call workloads; no native acceptance, frame, GPU or physics cook certification'};
}
function readBounded(file){
 const s=fs.lstatSync(file);check(s.isFile()&&s.size<=MAX,'Expected bounded regular file: '+file);
 const bytes=fs.readFileSync(file);check(bytes.length===s.size&&bytes.length<=MAX,'Evidence changed during read: '+file);return bytes;
}
function main(args){
 if(['compare','budget','budget-matrix'].includes(args[0])){
  check(args.length===2,'Usage: review-native-lod-chunk.cjs compare|budget|budget-matrix manifest.json');
  const file=path.resolve(args[1]),root=fs.realpathSync(path.dirname(file)),m=JSON.parse(readBounded(file));
  const load=name=>{
   check(!path.isAbsolute(name)&&!name.includes('\\')&&name.split('/').every(x=>x&&x!=='.'&&x!=='..'),'Use relative report paths without traversal.');
   const p=path.resolve(root,name);check(fs.realpathSync(p)===p,'Symlink evidence path rejected.');
   return readBounded(p);
  };
  const result=args[0]==='budget-matrix'?reviewBudgetMatrix(m,load):args[0]==='budget'?reviewBudgets(m,load):compareReports(m,load);
  console.log(JSON.stringify(result,null,2));return ['COMPARABLE','WITHIN_REPORTED_BUDGET'].includes(result.status)?0:1;
 }
 check(args[0]==='validate'&&(args.length===2||args.length===3),'Usage: review-native-lod-chunk.cjs validate report.json [expected-build-sha]');
 const result=validateReport(parseReport(readBounded(args[1]).toString('utf8')),args[2]);
 console.log(JSON.stringify(result,null,2));return result.status==='matched-reported-evidence'?0:1;
}
if(require.main===module)try{process.exitCode=main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=2;}
module.exports={parseReport,validateReport,compareReports,validateBudgets,reviewBudgets,reviewBudgetMatrix,timing};
