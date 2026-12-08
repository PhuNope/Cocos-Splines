'use strict';
// Assemble reported evidence only. No actual Creator or release attestation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {reviewBudget,ENV}=require('./review-native-broadphase-budget.cjs');
const SCHEMA='cocos-splines-native-broadphase-acceptance-v1';
const CASES=Object.freeze(['sparse','dense','mixed-recovery'].flatMap(mode=>
 ['round-robin','age-priority','cohort-recovery'].map(policy=>Object.freeze({id:mode+'-'+policy,mode,policy}))));
const CHECKS=Object.freeze([
 'install-and-import','clean-console','build-and-environment','independent-play-runs',
 'sparse-and-dense-fixtures','mixed-recovery-transition','budget-and-hold-diagnostics',
 'cancel-disable-destroy','isolated-registry-cleanup','production-traffic-smoke'
]);
const STATUS=['NOT RUN','PASS','FAIL','BLOCKED'];
const MAX_JSON=256*1024,MAX_OBSERVATION=16*1024*1024,MAX_DIRECT=64*1024*1024,MAX_RAW=256*1024*1024;
const check=(ok,m)=>{if(!ok)throw Error(m);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,ks)=>obj(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const envString=v=>str(v,512)&&v.trim()===v&&!/[\x00-\x1f\x7f]/.test(v)&&!/^REPLACE/i.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function template(){
 return {schema:SCHEMA,baselineBuild:'',candidateBuild:'',operator:'',environment:Object.fromEntries(ENV.map(k=>[k,''])),
  workload:{owners:64,warmup:16,samples:128},
  cases:CASES.map(c=>({id:c.id,budgetManifest:null})),
  observations:CHECKS.map(id=>({id,status:'NOT RUN',notes:'',evidence:[]}))};
}
function reviewAcceptance(m,folder){
 check(keys(m,['schema','baselineBuild','candidateBuild','operator','environment','workload','cases','observations'])&&
  m.schema===SCHEMA&&sha(m.baselineBuild)&&sha(m.candidateBuild)&&m.baselineBuild!==m.candidateBuild&&str(m.operator,128)&&
  keys(m.environment,ENV)&&ENV.every(k=>envString(m.environment[k])),'Invalid acceptance build/operator/environment.');
 const w=m.workload;
 check(keys(w,['owners','warmup','samples'])&&[64,256,1024].includes(w.owners)&&int(w.warmup,0,120)&&
  int(w.samples,16,600)&&w.samples%2===0,'Invalid acceptance workload.');
 check(Array.isArray(m.cases)&&m.cases.length===CASES.length&&Array.isArray(m.observations)&&
  m.observations.length===CHECKS.length,'Acceptance requires complete case and observation lists.');
 const base=fs.realpathSync(folder),inputs=[],issues=[],used=new Set(),directHashes=new Set(),
  rawPaths=new Set(),rawHashes=new Set(),payloadHashes=new Set();let total=0,rawTotal=0;
 const read=(relative,max)=>{
  check(str(relative,1024)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&
   !/[\x00-\x1f\x7f]/.test(relative)&&relative.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Acceptance evidence path traversal rejected.');
  check(!used.has(relative),'Acceptance path reused: '+relative);used.add(relative);
  let file=base;
  for(const p of relative.split('/')){file=path.join(file,p);check(!fs.lstatSync(file).isSymbolicLink(),'Evidence symlink rejected.');}
  const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=max,'Invalid evidence size: '+relative);
  const bytes=fs.readFileSync(file);check(bytes.length===st.size,'Evidence changed during read.');
  total+=bytes.length;check(total<=MAX_DIRECT,'Direct acceptance evidence exceeds 64 MiB.');
  const h=digest(bytes);
  if(directHashes.has(h))issues.push('Duplicate acceptance input bytes: '+relative);directHashes.add(h);
  const entry={path:relative,sha256:h,bytes:bytes.length};inputs.push(entry);return {file,bytes,entry};
 };
 const cases=[],seenCases=new Set();
 let clock=null;
 for(const c of m.cases){
  const expected=CASES.find(x=>x.id===c?.id);
  check(keys(c,['id','budgetManifest'])&&expected&&!seenCases.has(c.id)&&
   (c.budgetManifest===null||str(c.budgetManifest,1024)),'Invalid or duplicate acceptance case.');
  seenCases.add(c.id);
  if(c.budgetManifest===null){
   issues.push(c.id+': NOT RUN');cases.push({id:c.id,status:'NOT RUN',budget:null});continue;
  }
  const source=read(c.budgetManifest,MAX_JSON),manifest=JSON.parse(source.bytes.toString('utf8'));
  // Reconstruct from the raw evidence, never accept precomputed gate results.
  const result=reviewBudget(manifest,path.dirname(source.file));
  if(result.baselineBuild!==m.baselineBuild||result.candidateBuild!==m.candidateBuild)
   issues.push(c.id+': build mismatch.');
  for(const side of ['baseline','candidate'])for(const k of ENV)
   if(manifest[side].environment[k]!==m.environment[k])issues.push(c.id+': '+side+' environment mismatch: '+k);
  const cfg=result.config;
  if(!cfg||cfg.mode!==expected.mode||cfg.policy!==expected.policy||cfg.owners!==w.owners||cfg.warmup!==w.warmup||cfg.samples!==w.samples)
   issues.push(c.id+': fixture configuration mismatch.');
  if(result.clock){if(clock===null)clock=result.clock;else if(clock!==result.clock)issues.push(c.id+': clock mismatch across cases.');}
  if(result.status!=='WITHIN_REPORTED_BUDGET')issues.push(c.id+': '+result.status);
  rawTotal+=result.evidenceBytes;check(rawTotal<=MAX_RAW,'Matrix raw evidence exceeds 256 MiB.');
  const evidence=result.evidence.map(e=>{
   const full=path.resolve(path.dirname(source.file),e.path),relative=path.relative(base,full).split(path.sep).join('/');
   if(rawPaths.has(full)||rawHashes.has(e.sha256)||payloadHashes.has(e.payloadSha256))
    issues.push(c.id+': raw report reused across evidence: '+relative);
   rawPaths.add(full);rawHashes.add(e.sha256);payloadHashes.add(e.payloadSha256);
   return {...e,path:relative};
  });
  cases.push({id:c.id,status:result.status,budget:{config:cfg,clock:result.clock,checks:result.checks,blockers:result.blockers,evidence}});
 }
 const observations=[],seen=new Set();
 for(const o of m.observations){
  check(keys(o,['id','status','notes','evidence'])&&CHECKS.includes(o.id)&&!seen.has(o.id)&&STATUS.includes(o.status)&&
   typeof o.notes==='string'&&o.notes.length<=8192&&Array.isArray(o.evidence)&&o.evidence.length<=8,'Invalid manual observation.');
  seen.add(o.id);
  if(o.status==='NOT RUN')check(!o.notes.trim()&&o.evidence.length===0,'NOT RUN cannot contain observations.');
  else check(str(o.notes,8192),'Observation requires notes.');
  if(o.status==='PASS'||o.status==='FAIL')check(o.evidence.length>0,'PASS/FAIL requires evidence.');
  const evidence=o.evidence.map(relative=>{
   check(typeof relative==='string'&&/\.(txt|log|md|png|jpg|jpeg|webp)$/i.test(relative),'Use independent log, notes or image evidence.');
   const e=read(relative,MAX_OBSERVATION);
   if(rawPaths.has(e.file)||rawHashes.has(e.entry.sha256))issues.push(o.id+': duplicates raw benchmark evidence.');
   return e.entry;
  });
  if(o.status!=='PASS')issues.push(o.id+': '+o.status);
  observations.push({id:o.id,reportedStatus:o.status,notes:o.notes,evidence});
 }
 for(const e of inputs)if(rawHashes.has(e.sha256))issues.push('Direct input duplicates benchmark bytes: '+e.path);
 return {schema:'cocos-splines-native-broadphase-acceptance-result-v1',
  status:issues.length?'INCOMPLETE_OR_INCONSISTENT':'REPORTED_READY_FOR_MANUAL_REVIEW',
  nativeAcceptance:'NOT_CERTIFIED',releaseApproval:'NOT_GRANTED',baselineBuild:m.baselineBuild,candidateBuild:m.candidateBuild,
  operator:m.operator,environment:{...m.environment},workload:{...w},clock,issues,cases,observations,inputs,
  totals:{casesExpected:CASES.length,casesWithinBudget:cases.filter(c=>c.status==='WITHIN_REPORTED_BUDGET').length,
   manualExpected:CHECKS.length,manualReportedPass:observations.filter(o=>o.reportedStatus==='PASS').length,
   directEvidenceBytes:total,rawEvidenceBytes:rawTotal},
  limitations:['One matrix covers one owner count only; repeat separately for 64, 256 and 1024.',
   'Manual evidence content, device/build metadata and independence are operator assertions. Hashes identify bytes only.',
   'No native execution, actual gameplay collision safety, GPU/physics performance, N01–N10 acceptance or release approval is inferred.']};
}
module.exports={CASES,CHECKS,template,reviewAcceptance};
if(require.main===module)try{
 const args=process.argv.slice(2);let result,out,code=0;
 if(args.length===2&&args[0]==='init'){result=template();out=args[1];}
 else{
  check(args.length===3&&args[0]==='review','Usage: review-native-broadphase-acceptance.cjs init acceptance.json | review acceptance.json result.json');
  const file=path.resolve(args[1]),st=fs.lstatSync(file);
  check(st.isFile()&&!st.isSymbolicLink()&&st.size>0&&st.size<=MAX_JSON,'Invalid acceptance manifest.');
  const bytes=fs.readFileSync(file);check(bytes.length===st.size,'Manifest changed during read.');
  result=reviewAcceptance(JSON.parse(bytes.toString('utf8')),path.dirname(file));result.manifestSha256=digest(bytes);
  out=args[2];code=result.issues.length?1:0;
 }
 fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
 console.log(result.status??'Acceptance template created; NOT RUN.');process.exitCode=code;
}catch(e){console.error(String(e));process.exitCode=2;}
