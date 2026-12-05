'use strict';
// Assemble native train evidence. Never grants native certification or release.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {reviewBudget}=require('./gate-native-train.cjs');
const {ENV}=require('./review-native-train.cjs');
const SCHEMA='cocos-splines-native-train-acceptance-v1';
const CHECKS=Object.freeze([
 'install-and-import','clean-console','independent-play-runs','fixture-and-environment',
 'legacy-and-disabled-modes','bogie-hierarchy-and-wheelbase','spacing-offsets-and-reorder',
 'open-end-reversed-join-loop','dynamic-slack-and-propagation','endpoint-braking-and-controls',
 'invalid-settings-and-rollback','serialization-and-cleanup'
]);
const STATUS=['NOT RUN','PASS','FAIL','BLOCKED'];
const MAX_JSON=256*1024,MAX_OBSERVATION=16*1024*1024,MAX_DIRECT=64*1024*1024;
const check=(ok,m)=>{if(!ok)throw Error(m);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,ks)=>obj(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function template(){
 return {schema:SCHEMA,candidateBuild:'',operator:'',environment:Object.fromEntries(ENV.map(k=>[k,''])),
  performanceManifest:'performance/manifest.json',budgets:'performance/budgets.json',
  observations:CHECKS.map(id=>({id,status:'NOT RUN',notes:'',evidence:[]}))};
}
function reviewAcceptance(m,folder){
 check(keys(m,['schema','candidateBuild','operator','environment','performanceManifest','budgets','observations'])&&m.schema===SCHEMA&&sha(m.candidateBuild)&&str(m.operator,128)&&
  keys(m.environment,ENV)&&ENV.every(k=>str(m.environment[k],256)&&! /[\x00-\x1f\x7f]/.test(m.environment[k]))&&
  Array.isArray(m.observations)&&m.observations.length===CHECKS.length,'Invalid train acceptance manifest.');
 const base=fs.realpathSync(folder),inputs=[],issues=[],used=new Set(),hashes=new Set();let total=0;
 const read=(relative,max)=>{
  check(str(relative,1024)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&
    !/[\x00-\x1f\x7f]/.test(relative)&&relative.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Acceptance evidence path traversal rejected.');
  check(!used.has(relative),'Acceptance evidence path reused: '+relative);used.add(relative);
  let f=base;
  for(const p of relative.split('/')){f=path.join(f,p);check(!fs.lstatSync(f).isSymbolicLink(),'Evidence symlink rejected.');}
  const s=fs.lstatSync(f);check(s.isFile()&&s.size>0&&s.size<=max,'Invalid evidence size: '+relative);
  const b=fs.readFileSync(f);check(b.length===s.size,'Evidence changed during read.');
  total+=b.length;check(total<=MAX_DIRECT,'Direct acceptance evidence exceeds 64 MiB.');
  const h=digest(b);if(hashes.has(h))issues.push('Duplicate acceptance input bytes: '+relative);hashes.add(h);
  const entry={path:relative,sha256:h,bytes:b.length};inputs.push(entry);
  return {file:f,bytes:b,entry};
 };
 const json=relative=>{const r=read(relative,MAX_JSON);return {file:r.file,data:JSON.parse(r.bytes.toString('utf8').replace(/^\uFEFF/,''))};};
 const perf=json(m.performanceManifest),policy=json(m.budgets);
 // Always reconstruct the review from source reports and policy, never accept
 // editable precomputed summaries. The reviewer has its own 64 MiB limit.
 const budget=reviewBudget(perf.data,path.dirname(perf.file),policy.data);
 if(budget.review.candidate.build!==m.candidateBuild)issues.push('Performance candidate build differs from acceptance build.');
 for(const k of ENV)if(m.environment[k].trim()!==budget.review.candidate.environment[k])issues.push('Manual/performance environment differs: '+k);
 if(budget.status!=='WITHIN_REPORTED_BUDGET')issues.push('Performance: '+budget.status);
 const rawHashes=new Set(budget.review.inputs.map(x=>x.sha256));
 const rawPaths=new Set(budget.review.inputs.map(x=>path.resolve(path.dirname(perf.file),x.path)));
 for(const x of inputs)if(rawHashes.has(x.sha256))issues.push('Acceptance input duplicates raw performance evidence: '+x.path);
 const seen=new Set(),observations=[];
 for(const r of m.observations){
  check(keys(r,['id','status','notes','evidence'])&&CHECKS.includes(r.id)&&!seen.has(r.id)&&STATUS.includes(r.status)&&
   typeof r.notes==='string'&&r.notes.length<=8192&&Array.isArray(r.evidence)&&r.evidence.length<=8,'Invalid train observation.');
  seen.add(r.id);
  if(r.status==='NOT RUN')check(r.evidence.length===0&&!r.notes.trim(),'NOT RUN cannot contain observations.');
  else check(str(r.notes,8192),'Observation needs notes.');
  if(r.status==='PASS'||r.status==='FAIL')check(r.evidence.length>0,'PASS/FAIL requires independent evidence.');
  const evidence=r.evidence.map(p=>{
   check(typeof p==='string'&&/\.(txt|log|md|png|jpg|jpeg|webp)$/i.test(p),'Use independent log, notes or image evidence.');
   const e=read(p,MAX_OBSERVATION);
   if(rawPaths.has(e.file)||rawHashes.has(e.entry.sha256))issues.push(r.id+': observation duplicates raw benchmark evidence.');
   return e.entry;
  });
  if(r.status!=='PASS')issues.push(r.id+': '+r.status);
  observations.push({id:r.id,reportedStatus:r.status,notes:r.notes,evidence});
 }
 const ready=issues.length===0;
 return {schema:'cocos-splines-native-train-acceptance-result-v1',nativeAcceptance:'NOT_CERTIFIED',releaseApproval:'NOT_GRANTED',
  status:ready?'REPORTED_READY_FOR_MANUAL_REVIEW':'INCOMPLETE_OR_INCONSISTENT',candidateBuild:m.candidateBuild,operator:m.operator,
  environment:Object.fromEntries(ENV.map(k=>[k,m.environment[k].trim()])),issues,observations,inputs,
  totals:{manualExpected:CHECKS.length,manualReportedPass:observations.filter(o=>o.reportedStatus==='PASS').length,
   manualWithEvidence:observations.filter(o=>o.evidence.length>0).length,budgetExpected:budget.totals.expected,budgetEvaluated:budget.totals.evaluated,budgetOver:budget.totals.over},
  performance:{status:budget.status,totals:budget.totals,blockers:budget.blockers,failed:budget.checks.filter(c=>c.status==='over-budget'),
   baseline:budget.review.baseline.build,candidate:budget.review.candidate.build,inputs:budget.review.inputs},
  limitations:['Manual observations, native execution, environment and independent Play runs are operator-reported, not independently attested.',
   'File hashes identify bytes, not the truth or meaning of logs, notes or images. No automatic interpretation of evidence content.',
   'Geometry and budgets cover the reported fixture; no claim of physical collision clearance, scene FPS or traffic compatibility.',
   'No actual Creator execution, native certification, tag or release approval is inferred.']};
}
if(require.main===module){
 try{
  const args=process.argv.slice(2);let result,out,code=0;
  if(args.length===2&&args[0]==='init'){result=template();out=args[1];}
  else{
   check(args.length===3&&args[0]==='review','Usage: node review-native-train-acceptance.cjs init acceptance.json | review acceptance.json result.json');
   const file=path.resolve(args[1]),s=fs.lstatSync(file);check(s.isFile()&&s.size>0&&s.size<=MAX_JSON,'Invalid acceptance manifest.');
   const bytes=fs.readFileSync(file);check(bytes.length===s.size,'Manifest changed during read.');
   result=reviewAcceptance(JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,'')),path.dirname(file));
   result.manifestSha256=digest(bytes);out=args[2];code=result.issues.length?1:0;
  }
  fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(result.status??'Acceptance template created; NOT RUN.');process.exitCode=code;
 }catch(e){console.error(e.message);process.exitCode=2;}
}
module.exports={CHECKS,template,reviewAcceptance};
