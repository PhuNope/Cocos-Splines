'use strict';
// Assemble review evidence, not a native certification or release approval.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {reviewBudget}=require('./gate-native-population.cjs');
const {review:reviewPlacement}=require('./population-qa-acceptance.cjs');
const {CASES}=require('./review-native-population.cjs');
const SCHEMA='cocos-splines-native-population-acceptance-v1';
const CHECKS=['install-and-import','clean-console','independent-play-runs','fixture-content-and-environment','preview-read-only','physics-and-pool-observation','cancel-and-cleanup'];
const STATUS=['NOT RUN','PASS','FAIL','BLOCKED'];
const check=(ok,m)=>{if(!ok)throw Error(m);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function template(){
 return {schema:SCHEMA,candidateBuild:'',performanceManifest:'performance/manifest.json',budgets:'performance/budgets.json',
  placementManifest:'placement/manifest.json',operator:'',observations:CHECKS.map(id=>({id,status:'NOT RUN',notes:'',evidence:[]}))};
}
function reviewAcceptance(m,folder){
 check(obj(m)&&m.schema===SCHEMA&&sha(m.candidateBuild)&&str(m.operator,128)&&Array.isArray(m.observations)&&m.observations.length===CHECKS.length,'Invalid acceptance manifest.');
 const base=fs.realpathSync(folder),inputs=[],issues=[],used=new Set(),hashes=new Set();let total=0;
 const read=(relative,max)=>{
  check(str(relative,1024)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&relative.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Evidence path traversal rejected.');
  check(!used.has(relative),'Acceptance evidence path reused.');used.add(relative);
  let f=base;
  for(const p of relative.split('/')){f=path.join(f,p);check(!fs.lstatSync(f).isSymbolicLink(),'Evidence symlink rejected.');}
  const s=fs.lstatSync(f);check(s.isFile()&&s.size>0&&s.size<=max,'Invalid evidence size: '+relative);
  const b=fs.readFileSync(f);check(b.length===s.size,'Evidence changed during read.');
  total+=b.length;check(total<=64*1024*1024,'Acceptance evidence exceeds 64 MiB.');
  const h=digest(b);if(hashes.has(h))issues.push('Duplicate acceptance input bytes: '+relative);hashes.add(h);
  inputs.push({path:relative,sha256:h,bytes:b.length});return {file:f,bytes:b};
 };
 const json=relative=>{const r=read(relative,2*1024*1024);return {file:r.file,data:JSON.parse(r.bytes.toString('utf8').replace(/^\uFEFF/,''))};};
 const perf=json(m.performanceManifest),policy=json(m.budgets),placement=json(m.placementManifest);
 // Do not use precomputed or editable review outputs as trusted inputs.
 const budget=reviewBudget(perf.data,path.dirname(perf.file),policy.data);
 const pd=reviewPlacement(placement.data,path.dirname(placement.file));
 if(budget.review.candidate.build!==m.candidateBuild)issues.push('Performance candidate build differs from acceptance build.');
 if(pd.environment.buildSha.toLowerCase()!==m.candidateBuild)issues.push('Placement evidence build differs from acceptance build.');
 const env=budget.review.candidate.environment;
 for(const k of ['creator','gizmos','os'])if(pd.environment[k].trim()!==env[k])issues.push('Placement/performance environment differs: '+k);
 if(budget.status!=='WITHIN_REPORTED_BUDGET')issues.push('Performance: '+budget.status);
 if(pd.status!=='reported-pass-review-required')issues.push('Placement: '+pd.status);
 // Independent observation files cannot be reused raw reports or placement captures,
 // even via a different path; hashes identify bytes, not the truth of their contents.
 const captureHashes=new Set([...budget.review.inputs.map(x=>x.sha256),...pd.cases.flatMap(c=>c.evidence.map(e=>e.sha256))]);
 const seen=new Set(),observations=[];
 for(const r of m.observations){
  check(obj(r)&&CHECKS.includes(r.id)&&!seen.has(r.id)&&STATUS.includes(r.status)&&typeof r.notes==='string'&&r.notes.length<=8192&&Array.isArray(r.evidence)&&r.evidence.length<=8,'Invalid observation.');
  seen.add(r.id);
  if(r.status==='NOT RUN')check(r.evidence.length===0&&!r.notes.trim(),'NOT RUN cannot contain observations.');
  if(r.status!=='NOT RUN')check(str(r.notes,8192),'Observation needs notes.');
  if(r.status==='PASS'||r.status==='FAIL')check(r.evidence.length>0,'PASS/FAIL requires independent evidence.');
  const evidence=r.evidence.map(p=>{
   check(typeof p==='string'&&/\.(txt|log|md|png|jpg|jpeg|webp)$/i.test(p),'Use independent log, notes or image evidence.');
   read(p,16*1024*1024);const e=inputs.at(-1);
   if(captureHashes.has(e.sha256))issues.push(r.id+': observation duplicates raw benchmark/placement evidence.');
   return e;
  });
  if(r.status!=='PASS')issues.push(r.id+': '+r.status);
  observations.push({id:r.id,reportedStatus:r.status,notes:r.notes,evidence});
 }
 const ready=issues.length===0;
 return {schema:'cocos-splines-native-population-acceptance-result-v1',nativeAcceptance:'NOT_CERTIFIED',releaseApproval:'NOT_GRANTED',
  status:ready?'REPORTED_READY_FOR_MANUAL_REVIEW':'INCOMPLETE_OR_INCONSISTENT',candidateBuild:m.candidateBuild,operator:m.operator,
  issues,observations,inputs,performance:{status:budget.status,totals:budget.totals,blockers:budget.blockers,
   failed:budget.checks.filter(c=>c.status==='over-budget'),inputs:budget.review.inputs,baseline:budget.review.baseline.build,candidate:budget.review.candidate.build},
  placement:{status:pd.status,totals:pd.totals,issues:pd.issues,cases:pd.cases},
  limitations:['Operator-reported observations and probe outputs are not independently attested.','Hash matches identify bytes only; screenshots/logs are not interpreted by this tool.','Separate capture folders are intentional; placement and performance scenes differ.','No actual Creator execution, release approval or native certification is inferred.']};
}
if(require.main===module){
 try{
  const args=process.argv.slice(2);let result,out,code=0;
  if(args.length===2&&args[0]==='init'){result=template();out=args[1];}
  else{
   check(args.length===3&&args[0]==='review','Usage: node review-population-acceptance.cjs init acceptance.json | review acceptance.json result.json');
   const file=path.resolve(args[1]),s=fs.lstatSync(file);check(s.isFile()&&s.size>0&&s.size<=2*1024*1024,'Invalid acceptance manifest.');
   const bytes=fs.readFileSync(file);check(bytes.length===s.size,'Manifest changed during read.');
   result=reviewAcceptance(JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,'')),path.dirname(file));
   result.manifestSha256=digest(bytes);out=args[2];code=result.issues.length?1:0;
  }
  fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(result.status??'Acceptance template created; NOT RUN.');process.exitCode=code;
 }catch(e){console.error(e.message);process.exitCode=2;}
}
module.exports={CHECKS,template,reviewAcceptance};
