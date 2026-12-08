'use strict';
// Compare reported Creator-hosted scheduler evidence, never certify native execution.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {parseReport,reviewReport}=require('./review-native-broadphase.cjs');
const MAX_FILE=2*1024*1024,MAX_TOTAL=64*1024*1024;
const ENV=['creator','gizmos','target','os','cpu','gpu','ram','resolution','fpsCap','vsync','powerMode','scene','settings'];
const DIRECTIONS=Object.freeze({'schedulerTiming.p95Ms':'lower','schedulerTiming.p99Ms':'lower',
 'schedulerTiming.meanMs':'lower','schedulerTiming.maxMs':'lower','engineDelta.p95Ms':'lower',
 completed:'higher','service.neverServed':'lower','service.maxConsecutiveDeferrals':'lower',
 emptyFrames:'lower',exhaustions:'lower','totalWork.cells':'lower','totalWork.candidates':'lower',
 unrecovered:'lower',recoveryWindowPenaltyFrames:'lower'});
const REQUIRED=['schedulerTiming.p95Ms','schedulerTiming.p99Ms','completed','service.neverServed'];
const MIXED=['unrecovered','recoveryWindowPenaltyFrames'];
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,k)=>obj(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const str=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=512&&!/[\x00-\x1f\x7f]/.test(v)&&!/^REPLACE/i.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const canonical=v=>Array.isArray(v)?v.map(canonical):obj(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
function relativePath(v){
 check(typeof v==='string'&&v.length>0&&v.length<=1024&&!path.isAbsolute(v)&&!v.includes('\\')&&!v.includes(':')&&
  !/[\x00-\x1f\x7f]/.test(v)&&v.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Invalid relative evidence path.');
 return v;
}
function capture(base,relative){
 let file=base;
 for(const part of relativePath(relative).split('/')){
  file=path.join(file,part);check(!fs.lstatSync(file).isSymbolicLink(),'Evidence symlink not allowed: '+relative);
 }
 const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=MAX_FILE,'Expected bounded regular report: '+relative);
 const bytes=fs.readFileSync(file);check(bytes.length===st.size,'Evidence changed during read: '+relative);return bytes;
}
function validatePolicy(rules){
 check(Array.isArray(rules)&&rules.length>=REQUIRED.length&&rules.length<=Object.keys(DIRECTIONS).length,'Explicit budgets required.');
 const seen=new Set();
 for(const r of rules){
  check(obj(r)&&Object.hasOwn(DIRECTIONS,r.metric)&&!seen.has(r.metric)&&
   Object.keys(r).every(k=>['metric','maxRegressionAbsolute','maxRegressionPercent','candidateBound'].includes(k)),'Unknown or duplicate budget metric.');
  seen.add(r.metric);
  check(num(r.maxRegressionAbsolute)&&num(r.maxRegressionPercent)&&r.maxRegressionPercent<=1000,'Explicit nonnegative budget tolerances required.');
  if(r.candidateBound!==undefined)check(num(r.candidateBound),'Invalid candidate bound.');
 }
 check(REQUIRED.every(k=>seen.has(k)),'P95, P99, completion and never-served budgets required.');
 return rules;
}
function stats(values){
 check(values.length>=3&&values.every(num),'Invalid metric samples.');
 const sorted=[...values].sort((a,b)=>a-b),n=sorted.length,m=Math.floor(n/2);
 return {min:sorted[0],median:n%2?sorted[m]:sorted[m-1]/2+sorted[m]/2,max:sorted.at(-1)};
}
function extract(r,metric){
 const m=r.metrics;
 if(metric==='unrecovered')return m.firstRecovery.filter(v=>v===null).length;
 if(metric==='recoveryWindowPenaltyFrames')return Math.max(...m.firstRecovery.map(v=>v===null?r.config.samples/2+1:v));
 return metric.split('.').reduce((v,k)=>v[k],m);
}
function reviewBudget(manifest,folder){
 check(keys(manifest,['schema','baseline','candidate','budgets','requireTraceParity'])&&
  manifest.schema==='cocos-splines-native-broadphase-budget-v1'&&typeof manifest.requireTraceParity==='boolean','Invalid budget manifest.');
 const rules=validatePolicy(manifest.budgets),base=fs.realpathSync(folder);
 const blockers=[],evidence=[],rawHashes=new Map(),payloadHashes=new Map(),paths=new Set();let total=0;
 const groups={baseline:[],candidate:[]};
 for(const side of ['baseline','candidate']){
  const group=manifest[side];
  check(keys(group,['build','environment','reports'])&&sha(group.build)&&keys(group.environment,ENV)&&
   ENV.every(k=>str(group.environment[k]))&&Array.isArray(group.reports)&&group.reports.length>=3&&group.reports.length<=30,
   'Expected full build SHA, explicit environment and 3–30 reports: '+side);
  for(const relative of group.reports){
   relativePath(relative);
   check(!paths.has(relative),'Evidence path reused: '+relative);paths.add(relative);
   const bytes=capture(base,relative);total+=bytes.length;check(total<=MAX_TOTAL,'Evidence exceeds 64 MiB.');
   const raw=bytes.toString('utf8'),rawHash=hash(bytes),payload=parseReport(raw),payloadHash=hash(JSON.stringify(canonical(payload)));
   const label=side+'/'+relative;
   if(rawHashes.has(rawHash)||payloadHashes.has(payloadHash))blockers.push('Duplicate report evidence: '+label);
   rawHashes.set(rawHash,label);payloadHashes.set(payloadHash,label);
   const reviewed=reviewReport(raw);
   evidence.push({side,path:relative,bytes:bytes.length,sha256:rawHash,payloadSha256:payloadHash,
    traceSha256:reviewed.traceSha256??null,status:reviewed.status,issues:reviewed.issues});
   if(reviewed.status!=='CONSISTENT_REPORTED_EVIDENCE')blockers.push(label+': '+reviewed.issues.join('; '));
   if(reviewed.buildSha!==group.build)blockers.push(label+': build SHA mismatch.');
   groups[side].push(reviewed);
  }
 }
 if(manifest.baseline.build===manifest.candidate.build)blockers.push('Builds must differ.');
 if(!same(manifest.baseline.environment,manifest.candidate.environment))blockers.push('Environment mismatch.');
 const anchor=groups.baseline[0],config=anchor.config,clock=anchor.clock;
 for(const side of ['baseline','candidate']){
  const rows=groups[side];
  for(const r of rows)if(!same(r.config,config)||r.clock!==clock){blockers.push(side+': fixture configuration or clock mismatch.');break;}
  if(new Set(rows.map(r=>r.traceSha256)).size!==1)blockers.push(side+': deterministic work traces differ within build.');
 }
 if(manifest.requireTraceParity&&anchor.traceSha256!==groups.candidate[0].traceSha256)blockers.push('Cross-build trace parity required.');
 if(config?.mode==='mixed-recovery'){
  check(MIXED.every(k=>rules.some(r=>r.metric===k)),'Mixed recovery requires both recovery budgets.');
 }else check(!rules.some(r=>MIXED.includes(r.metric)),'Recovery budgets require mixed-recovery fixture.');
 const checks=[];
 if(!blockers.length)for(const rule of rules){
  const direction=DIRECTIONS[rule.metric],a=stats(groups.baseline.map(r=>extract(r,rule.metric))),b=stats(groups.candidate.map(r=>extract(r,rule.metric)));
  const regression=direction==='lower'?b.median-a.median:a.median-b.median;
  const allowed=Math.max(rule.maxRegressionAbsolute,a.median*rule.maxRegressionPercent/100);
  check(Number.isFinite(regression)&&Number.isFinite(allowed),'Nonfinite budget calculation.');
  const bound=rule.candidateBound??null,within=regression<=allowed&&(bound===null||(direction==='lower'?b.median<=bound:b.median>=bound));
  checks.push({metric:rule.metric,direction,baseline:a,candidate:b,regression,allowedRegression:allowed,candidateBound:bound,status:within?'within-budget':'over-budget'});
 }
 return {schema:'cocos-splines-native-broadphase-budget-result-v1',
  status:blockers.length?'NOT_COMPARABLE':checks.some(c=>c.status==='over-budget')?'OVER_BUDGET':'WITHIN_REPORTED_BUDGET',
  nativeAcceptance:'NOT_CERTIFIED',releaseApproval:'NOT_GRANTED',blockers,checks,evidence,evidenceBytes:total,config,clock,
  baselineBuild:manifest.baseline.build,candidateBuild:manifest.candidate.build,
  notes:['Median of per-run metrics; min/max retained. Positive regression is worse. Candidate bound is a maximum for lower-is-better and minimum for higher-is-better.',
   'Missing recovery is penalized as recovery window length + 1, not a measured recovery latency.',
   'Same-config within-build traces must agree; optional cross-build parity blocks deterministic work changes. Duplicate raw or canonical report payloads blocked.',
   'Operator must retain all independent runs and verify device/build metadata. No native execution, independence, FPS, GPU/GC or release attestation.']};
}
module.exports={reviewBudget,validatePolicy,DIRECTIONS,ENV};
if(require.main===module)try{
 check(process.argv.length===3,'Usage: node docs/native-qa/review-native-broadphase-budget.cjs manifest.json');
 const file=path.resolve(process.argv[2]),st=fs.lstatSync(file);
 check(st.isFile()&&!st.isSymbolicLink()&&st.size>0&&st.size<=MAX_FILE,'Expected bounded regular manifest.');
 const result=reviewBudget(JSON.parse(fs.readFileSync(file,'utf8')),path.dirname(file));
 console.log(JSON.stringify(result,null,2));process.exitCode=result.status==='WITHIN_REPORTED_BUDGET'?0:1;
}catch(e){console.error(String(e));process.exitCode=2;}
