'use strict';
// Always re-read raw native evidence. Previously summarized JSON is not
// sufficient for a budget decision; no defaults imply an approved budget.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {CASES,reviewTrain}=require('./review-native-train.cjs');
const SCHEMA='cocos-splines-native-train-budget-v1',MAX=256*1024;
const METRICS=['coldSeekMs','p95Ms','p99Ms'];
const required=CASES.flatMap(f=>METRICS.map(metric=>({case:f.id,metric})));
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const number=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max;
const key=(id,metric)=>id+'/'+metric;
function template(){
 return {schema:SCHEMA,rules:required.map(r=>({...r,maxIncreaseAbsoluteMs:null,maxIncreasePercent:null}))};
}
function validateBudgets(policy){
 check(obj(policy)&&policy.schema===SCHEMA&&Object.keys(policy).length===2&&Array.isArray(policy.rules)&&policy.rules.length===required.length,'Expected exactly 48 explicit train budgets.');
 const rules=new Map();
 for(const r of policy.rules){
  check(obj(r)&&Object.keys(r).every(k=>['case','metric','maxIncreaseAbsoluteMs','maxIncreasePercent','maxCandidateMedianMs'].includes(k))&&
   CASES.some(f=>f.id===r.case)&&METRICS.includes(r.metric),'Invalid train budget selector.');
  const k=key(r.case,r.metric);
  check(!rules.has(k),'Duplicate train budget: '+k);
  check(number(r.maxIncreaseAbsoluteMs,60000)&&number(r.maxIncreasePercent,1000),'Fill explicit nonnegative budget tolerances: '+k);
  if(Object.hasOwn(r,'maxCandidateMedianMs'))check(number(r.maxCandidateMedianMs,60000),'Invalid candidate median cap: '+k);
  rules.set(k,{maxIncreaseAbsoluteMs:r.maxIncreaseAbsoluteMs,maxIncreasePercent:r.maxIncreasePercent,maxCandidateMedianMs:r.maxCandidateMedianMs??null});
 }
 check(required.every(r=>rules.has(key(r.case,r.metric))),'Missing train budget selector.');
 return rules;
}
function reviewBudget(manifest,folder,policy){
 const rules=validateBudgets(policy),review=reviewTrain(manifest,folder),blockers=review.blockers.slice(),checks=[];
 // The observational reviewer supports the low-resolution fallback.
 // A budget decision requires the high-resolution clock on both builds.
 for(const side of ['baseline','candidate']){
  const g=review[side];
  if(!g.protocol||g.protocol[1]!=='performance.now')blockers.push(side+': performance.now required for budget evaluation.');
  for(const f of CASES)if(g.cases[f.id].reports<3)blockers.push(side+'/'+f.id+': at least three reports required.');
 }
 if(!blockers.length){
  check(review.status==='REPORTED_COMPARABLE'&&review.comparisons.length===CASES.length,'Unexpected incomplete train comparison.');
  for(const f of CASES)for(const metric of METRICS){
   const rule=rules.get(key(f.id,metric));
   const before=review.baseline.cases[f.id].stats[metric].median,after=review.candidate.cases[f.id].stats[metric].median;
   const allowedIncreaseMs=Math.max(rule.maxIncreaseAbsoluteMs,before*(rule.maxIncreasePercent/100));
   const increaseMs=after-before;
   check(Number.isFinite(allowedIncreaseMs)&&Number.isFinite(increaseMs),'Train budget arithmetic overflow.');
   const relativeOk=increaseMs<=allowedIncreaseMs,capOk=rule.maxCandidateMedianMs===null||after<=rule.maxCandidateMedianMs;
   checks.push({case:f.id,mode:f.mode,cars:f.cars,metric,baselineMedianMs:before,candidateMedianMs:after,
    increaseMs,allowedIncreaseMs,maxCandidateMedianMs:rule.maxCandidateMedianMs,relativeOk,capOk,status:relativeOk&&capOk?'within-budget':'over-budget'});
  }
 }
 const failed=checks.filter(c=>c.status==='over-budget');
 return {schema:'cocos-splines-native-train-budget-result-v1',nativeAcceptance:'NOT_CERTIFIED',
  status:blockers.length?'NOT_COMPARABLE':failed.length?'OVER_BUDGET':'WITHIN_REPORTED_BUDGET',blockers,
  totals:{expected:required.length,evaluated:checks.length,within:checks.length-failed.length,over:failed.length},
  rules:required.map(r=>({...r,...rules.get(key(r.case,r.metric))})),checks,review,
  limitations:['Requires all 16 comparable cases, equal 3–5 repeats per build, complete fixed tick sequences and performance.now.','Cold seek is one sample per run; tails are medians of per-run nearest-rank P95/P99, not pooled samples. No outlier removal.','Allowed increase is the larger of absolute and percentage tolerances; optional candidate median cap is an additional independent condition.','Thresholds are operator-defined. Evidence and environment are reported, not attested. No scene FPS, native certification or release approval.']};
}
function load(file){
 const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=MAX,'Invalid manifest or budget file.');
 const bytes=fs.readFileSync(file);check(bytes.length===st.size,'Input changed during read.');
 return {data:JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,'')),sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
}
if(require.main===module){
 try{
  const args=process.argv.slice(2);let result,out,code=0;
  if(args.length===2&&args[0]==='init'){result=template();out=args[1];}
  else{
   check(args.length===4&&args[0]==='check','Usage: node gate-native-train.cjs init budgets.json | check manifest.json budgets.json result.json');
   const file=path.resolve(args[1]),manifest=load(file),policy=load(path.resolve(args[2]));
   result=reviewBudget(manifest.data,path.dirname(file),policy.data);
   result.inputSha256={manifest:manifest.sha256,budgets:policy.sha256};out=args[3];code=result.status==='WITHIN_REPORTED_BUDGET'?0:1;
  }
  fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(result.status??'Budget template created; fill every tolerance.');process.exitCode=code;
 }catch(e){console.error(e.message);process.exitCode=2;}
}
module.exports={METRICS,template,validateBudgets,reviewBudget};
