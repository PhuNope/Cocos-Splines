'use strict';
// Offline cross-build comparison of the fixed v1 headless benchmark matrix.
const fs=require('node:fs'),crypto=require('node:crypto');
const SCHEMA='cocos-splines/population-profile/v1',MAX=4*1024*1024;
const SIZES=[128,256,512,1024,2048],KINDS=['distribution','density','collider','peer','spacing','combined'];
const MODES=['cold','coldTrace','warm','warmTrace','prefabEdit','reportCsv'];
const REASONS=['accepted','surface','collider','peer','exclusion','density','spacing'];
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,ks)=>obj(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const count=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const str=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\u0000-\u001f\u007f]/.test(v);
const sha=(v,n)=>typeof v==='string'&&new RegExp('^[a-f0-9]{'+n+'}$','i').test(v);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function stageIds(kind){
 return ['dist',...(kind==='combined'?['collider','peer','density','spacing']:kind==='distribution'?[]:[kind]),'prefab','output'];
}
function latency(v,samples){
 check(obj(v)&&v.samples===samples&&['minMs','medianMs','p95Ms','maxMs'].every(k=>typeof v[k]==='number'&&Number.isFinite(v[k])&&v[k]>=0)&&
  v.minMs<=v.medianMs&&v.medianMs<=v.p95Ms&&v.p95Ms<=v.maxMs,'Invalid timing statistics');
 return {minMs:v.minMs,medianMs:v.medianMs,p95Ms:v.p95Ms,maxMs:v.maxMs};
}
function validateProfile(p){
 check(obj(p)&&p.schema===SCHEMA&&p.environment==='node-headless-not-native-cocos'&&p.nativeAcceptance==='NOT_CERTIFIED','Invalid headless population profile schema/environment');
 check(['node','platform','arch'].every(k=>str(p[k]))&&(p.commit===null||sha(p.commit,40))&&typeof p.generatedAt==='string'&&Number.isFinite(Date.parse(p.generatedAt)),'Invalid profile metadata');
 check(Number.isInteger(p.samples)&&p.samples>=2&&p.samples<=1000&&count(p.warmup,1000),'Invalid sampling protocol');
 check(Array.isArray(p.scenarios)&&p.scenarios.length===SIZES.length*KINDS.length,'Expected full 30-scenario matrix');
 const rows=new Map();
 for(const r of p.scenarios){
  check(obj(r)&&KINDS.includes(r.kind)&&SIZES.includes(r.candidates),'Invalid scenario key');
  const n=r.candidates,key=r.kind+'/'+n;
  check(!rows.has(key),'Duplicate scenario '+key);
  const ids=stageIds(r.kind),nodes=ids.length+1;
  check(r.obstacles===(['collider','combined'].includes(r.kind)?64:0)&&r.peers===(['peer','combined'].includes(r.kind)?512:0),'Invalid fixture counts '+key);
  check(count(r.accepted,n)&&count(r.rejected,n)&&r.accepted+r.rejected===n&&keys(r.byReason,REASONS)&&REASONS.every(k=>count(r.byReason[k],n))&&
   REASONS.reduce((a,k)=>a+r.byReason[k],0)===n&&r.byReason.accepted===r.accepted&&sha(r.csvSha256,64),'Invalid candidate totals/hash '+key);
  check(Array.isArray(r.stages)&&r.stages.length===ids.length,'Invalid stage list '+key);
  let last=0,drops=0;
  const expectedDrops={collider:0,peer:0,density:0,spacing:0};
  for(let i=0;i<ids.length;i++){
   const s=r.stages[i],id=ids[i];
   check(Array.isArray(s)&&s.length===4&&s[0]===id&&s.slice(1).every(v=>count(v,n))&&s[1]===last&&
    (i===0?s[2]===n&&s[3]===0:s[2]+s[3]===s[1])&&
    (!['prefab','output'].includes(id)||s[3]===0),'Invalid stage flow '+key);
   if(Object.hasOwn(expectedDrops,id))expectedDrops[id]=s[3];
   last=s[2];drops+=s[3];
  }
  check(last===r.accepted&&drops===r.rejected&&r.byReason.surface===0&&r.byReason.exclusion===0&&
   Object.entries(expectedDrops).every(([k,v])=>r.byReason[k]===v),'Stage/reason mismatch '+key);
  check(keys(r.metrics,MODES.filter(m=>m!=='reportCsv'))&&keys(r.latency,MODES),'Invalid mode matrix '+key);
  const metrics={},timings={};
  for(const m of MODES){
   timings[m]=latency(r.latency[m],p.samples);
   if(m==='reportCsv')continue;
   const v=r.metrics[m],computed=m==='cold'||m==='coldTrace'?nodes:m==='prefabEdit'?2:0;
   check(keys(v,['computed','reused','nodes'])&&v.computed===computed&&v.reused===nodes-computed&&v.nodes===nodes,'Invalid cache metrics '+key+'/'+m);
   metrics[m]={computed:v.computed,reused:v.reused,nodes:v.nodes};
  }
  rows.set(key,{kind:r.kind,candidates:n,obstacles:r.obstacles,peers:r.peers,accepted:r.accepted,rejected:r.rejected,
   byReason:Object.fromEntries(REASONS.map(k=>[k,r.byReason[k]])),stages:r.stages.map(s=>s.slice()),csvSha256:r.csvSha256.toLowerCase(),metrics,timings});
 }
 return {metadata:{node:p.node,platform:p.platform,arch:p.arch,commit:p.commit?.toLowerCase()??null,generatedAt:p.generatedAt,samples:p.samples,warmup:p.warmup},rows};
}
function comparison(a,b){
 const x=validateProfile(a),y=validateProfile(b),warnings=['Cross-run timings are observational; matching metadata does not prove identical hardware or load.'];
 for(const k of ['node','platform','arch','samples','warmup'])if(x.metadata[k]!==y.metadata[k])warnings.push('Different '+k+'; latency comparison is not like-for-like.');
 if(!x.metadata.commit||!y.metadata.commit)warnings.push('Missing build SHA.');
 else if(x.metadata.commit===y.metadata.commit)warnings.push('Same commit; this is repeatability, not a cross-build change.');
 const comparable=['node','platform','arch','samples','warmup'].every(k=>x.metadata[k]===y.metadata[k]);
 const scenarios=[],issues=[];
 for(const n of SIZES)for(const kind of KINDS){
  const key=kind+'/'+n,p=x.rows.get(key),q=y.rows.get(key),mismatches=[];
  for(const k of ['obstacles','peers','accepted','rejected','byReason','stages','csvSha256','metrics'])if(!same(p[k],q[k]))mismatches.push(k);
  if(mismatches.length)issues.push({kind,candidates:n,fields:mismatches});
  const latency=Object.fromEntries(MODES.map(m=>{
   const before=p.timings[m],after=q.timings[m];
   const ratio=(a,b)=>b>0&&Number.isFinite(a/b)?a/b:null;
   return [m,{before,after,medianDeltaMs:after.medianMs-before.medianMs,
    medianRatio:ratio(before.medianMs,after.medianMs),p95Ratio:ratio(before.p95Ms,after.p95Ms)}];
  }));
  scenarios.push({kind,candidates:n,parity:mismatches.length===0,mismatches,
   before:{accepted:p.accepted,rejected:p.rejected,byReason:p.byReason,stages:p.stages,csvSha256:p.csvSha256,metrics:p.metrics},
   after:{accepted:q.accepted,rejected:q.rejected,byReason:q.byReason,stages:q.stages,csvSha256:q.csvSha256,metrics:q.metrics},latency});
 }
 return {schema:'cocos-splines/population-profile-comparison/v1',nativeAcceptance:'NOT_CERTIFIED',status:issues.length?'parity-mismatch':'reported-parity-match',
  timingPolicy:'observational-only',matchingTimingMetadata:comparable,before:x.metadata,after:y.metadata,warnings,issues,
  totals:{scenarios:scenarios.length,matched:scenarios.length-issues.length,mismatched:issues.length},scenarios};
}
function load(file){
 const s=fs.lstatSync(file);check(s.isFile()&&s.size>0&&s.size<=MAX,'Expected bounded regular profile file');
 const bytes=fs.readFileSync(file);check(bytes.length===s.size&&bytes.length<=MAX,'Profile size changed');
 return {profile:JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,'')),sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
}
if(require.main===module){
 try{
  const [a,b,out]=process.argv.slice(2);check(a&&b&&out&&process.argv.length===5,'Usage: node compare-population-profiles.cjs before.json after.json comparison.json');
  const x=load(a),y=load(b),result=comparison(x.profile,y.profile);
  result.inputSha256={before:x.sha256,after:y.sha256};
  fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(result.status+'; '+result.totals.matched+'/30; NOT_CERTIFIED');
  process.exitCode=result.issues.length?1:0;
 }catch(e){console.error(e.message);process.exitCode=2;}
}
module.exports={validateProfile,comparison};
