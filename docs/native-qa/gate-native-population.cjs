'use strict';
// Re-read raw evidence through the independent reviewer. Never accept a
// previously generated comparison JSON as sufficient budget evidence.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {CASES,MODES,reviewPopulation}=require('./review-native-population.cjs');
const WORKLOADS=['neutral','physics'],PLACEMENTS=['ordinary','graph'],TAILS=['p95Ms','p99Ms'];
const SCHEMA='cocos-splines-native-population-budget-v1',MAX=2*1024*1024;
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const number=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max;
const key=(w,p,m,t)=>[w,p,m,t].join('/');
const required=WORKLOADS.flatMap(w=>PLACEMENTS.flatMap(p=>MODES.flatMap(m=>TAILS.map(t=>({workload:w,placement:p,mode:m,metric:t})))));
function template(){
 return {schema:SCHEMA,rules:required.map(r=>({...r,maxIncreaseAbsoluteMs:null,maxIncreasePercent:null}))};
}
function validateBudgets(policy){
 check(obj(policy)&&policy.schema===SCHEMA&&Object.keys(policy).length===2&&Array.isArray(policy.rules)&&policy.rules.length===required.length,'Expected exactly 24 explicit tail budgets.');
 const rules=new Map();
 for(const r of policy.rules){
  check(obj(r)&&Object.keys(r).every(k=>['workload','placement','mode','metric','maxIncreaseAbsoluteMs','maxIncreasePercent','maxCandidateMedianMs'].includes(k))&&
   WORKLOADS.includes(r.workload)&&PLACEMENTS.includes(r.placement)&&MODES.includes(r.mode)&&TAILS.includes(r.metric),'Invalid population budget selector.');
  const k=key(r.workload,r.placement,r.mode,r.metric);
  check(!rules.has(k),'Duplicate population budget: '+k);
  check(number(r.maxIncreaseAbsoluteMs,60000)&&number(r.maxIncreasePercent,1000),'Fill explicit nonnegative budget tolerances: '+k);
  if(Object.hasOwn(r,'maxCandidateMedianMs'))check(number(r.maxCandidateMedianMs,60000),'Invalid candidate median cap: '+k);
  rules.set(k,{maxIncreaseAbsoluteMs:r.maxIncreaseAbsoluteMs,maxIncreasePercent:r.maxIncreasePercent,maxCandidateMedianMs:r.maxCandidateMedianMs??null});
 }
 check(required.every(r=>rules.has(key(r.workload,r.placement,r.mode,r.metric))),'Missing population budget selector.');
 return rules;
}
function reviewBudget(manifest,folder,policy){
 const rules=validateBudgets(policy),review=reviewPopulation(manifest,folder),blockers=review.blockers.slice(),checks=[];
 // Observational reviewer accepts one repeat; a budget decision needs
 // at least three separate reports per case and 30 measured samples/mode.
 for(const side of ['baseline','candidate']){
  const g=review[side];
  if(!g.protocol||g.protocol[1]<30)blockers.push(side+': at least 30 measured samples per mode required.');
  for(const f of CASES)if(g.cases[f.id].reports<3)blockers.push(side+'/'+f.id+': at least 3 reports required.');
 }
 if(!blockers.length)for(const f of CASES)for(const mode of MODES)for(const metric of TAILS){
  const placement=f.graph?'graph':'ordinary',selector=key(f.workload,placement,mode,metric),rule=rules.get(selector);
  const before=review.baseline.cases[f.id].stats[mode].timing[metric].median,after=review.candidate.cases[f.id].stats[mode].timing[metric].median;
  const allowedIncreaseMs=Math.max(rule.maxIncreaseAbsoluteMs,before*rule.maxIncreasePercent/100),increaseMs=after-before;
  const relativeOk=increaseMs<=allowedIncreaseMs,capOk=rule.maxCandidateMedianMs===null||after<=rule.maxCandidateMedianMs;
  checks.push({case:f.id,workload:f.workload,placement,candidates:f.count,mode,metric,baselineMedianMs:before,candidateMedianMs:after,
   increaseMs,allowedIncreaseMs,maxCandidateMedianMs:rule.maxCandidateMedianMs,relativeOk,capOk,status:relativeOk&&capOk?'within-budget':'over-budget'});
 }
 const failed=checks.filter(c=>c.status==='over-budget');
 return {schema:'cocos-splines-native-population-budget-result-v1',nativeAcceptance:'NOT_CERTIFIED',
  status:blockers.length?'NOT_COMPARABLE':failed.length?'OVER_BUDGET':'WITHIN_REPORTED_BUDGET',blockers,
  totals:{expected:CASES.length*MODES.length*TAILS.length,evaluated:checks.length,within:checks.length-failed.length,over:failed.length},
  rules:required.map(r=>({...r,...rules.get(key(r.workload,r.placement,r.mode,r.metric))})),checks,review,
  limitations:['At least 3 reports per case and 30 samples per mode; independent runs remain operator-reported.','Median of per-run nearest-rank tails, not pooled samples. No automatic outlier removal.','Budget is synchronous operation timing only, not frame, GPU, heap or native release certification.']};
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
   check(args.length===4&&args[0]==='check','Usage: node gate-native-population.cjs init budgets.json | check manifest.json budgets.json result.json');
   const file=path.resolve(args[1]),manifest=load(file),policy=load(path.resolve(args[2]));
   result=reviewBudget(manifest.data,path.dirname(file),policy.data);
   result.inputSha256={manifest:manifest.sha256,budgets:policy.sha256};out=args[3];
   code=result.status==='WITHIN_REPORTED_BUDGET'?0:1;
  }
  fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(result.status??'Budget template created; fill every tolerance before measuring.');process.exitCode=code;
 }catch(e){console.error(e.message);process.exitCode=2;}
}
module.exports={template,validateBudgets,reviewBudget};
