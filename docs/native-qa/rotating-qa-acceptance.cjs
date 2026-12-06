'use strict';
// Offline evidence review. This does not execute Creator or certify native QA.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const SCHEMA='cocos-splines/rotating-native-qa/v1';
const IDS=Object.freeze(Array.from({length:8},(_,i)=>'RC0'+(i+1)));
const ENV=Object.freeze(['creator','gizmos','target','physicsBackend','os','cpu','gpu','scene','fpsCap','operator']);
const statuses=['NOT RUN','PASS','FAIL','BLOCKED'];
const check=(ok,message)=>{if(!ok)throw Error(message);};
const str=(v,max=256)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const obj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function template(){
 return {schema:SCHEMA,buildSha:'',environment:Object.fromEntries(ENV.map(k=>[k,''])),
  cases:IDS.map(id=>({id,status:'NOT RUN',observations:'',evidence:[],comparisonLog:null}))};
}
function parseComparison(text){
 const prefix='[Rotating Proximity Example]';
 const raw=text.trim();
 if(raw.startsWith('{'))return JSON.parse(raw);
 const lines=raw.split(/\r?\n/).filter(s=>s.includes(prefix));
 check(lines.length===1,'Expected one rotating comparison log line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(prefix)+prefix.length).trim());
}
function checkComparison(r){
 check(obj(r)&&['envelope','toward','away','mesh'].every(k=>Number.isFinite(r[k])&&r[k]>=0&&r[k]<=1),'Invalid comparison fractions.');
 const fields=['candidates','segments','clear','contact','uncertain','budgetExhausted','fallback','intervals','queryBudgetFallback','meshWork'];
 for(const k of ['towardMetrics','awayMetrics','meshMetrics']){
  const c=r[k];check(obj(c)&&fields.every(f=>count(c[f])),'Missing rotating metrics: '+k);
  check(c.clear+c.contact+c.uncertain<=c.segments&&c.budgetExhausted<=c.uncertain&&c.queryBudgetFallback<=c.fallback&&
   c.segments<=1024&&c.intervals<=4096&&c.meshWork<=65536,'Inconsistent rotating counters: '+k);
 }
 check(count(r.meshBvhNodes)&&count(r.meshTriangleTests),'Invalid BVH counters.');
 const issues=[];
 const expect=(ok,message)=>{if(!ok)issues.push(message);};
 expect(r.envelope===0,'Envelope must stop.');
 expect(r.toward>.90&&r.toward<.91,'Toward fraction outside fixture range.');
 expect(r.away===1,'Away scenario must be clear.');
 expect(r.mesh>.97&&r.mesh<1,'Mesh orbit fraction outside fixture range.');
 expect(r.towardMetrics.candidates===1&&r.towardMetrics.contact+r.towardMetrics.uncertain>0,'Toward must report blocking interval.');
 expect(r.awayMetrics.clear===16&&r.awayMetrics.candidates===1,'Away must clear all 16 segments.');
 expect(r.meshMetrics.candidates===1&&r.meshMetrics.meshWork>0&&r.meshBvhNodes>0&&r.meshTriangleTests>0,'Missing rotating mesh traversal.');
 expect(['towardMetrics','awayMetrics','meshMetrics'].every(k=>r[k].fallback===0&&r[k].budgetExhausted===0),'Unexpected fixture fallback.');
 return issues;
}
function readBounded(file,max){
 const s=fs.lstatSync(file);check(s.isFile()&&s.size>0&&s.size<=max,'Expected bounded regular file: '+file);
 const b=fs.readFileSync(file);check(b.length>0&&b.length<=max,'Evidence size changed.');return b;
}
function review(manifest,folder){
 check(obj(manifest)&&manifest.schema===SCHEMA&&typeof manifest.buildSha==='string'&&/^[a-f0-9]{40}$/i.test(manifest.buildSha),'Missing full build SHA or schema.');
 check(obj(manifest.environment)&&ENV.every(k=>str(manifest.environment[k])),'Missing native environment fields.');
 check(Array.isArray(manifest.cases)&&manifest.cases.length===8,'Expected exactly RC01–RC08.');
 const base=fs.realpathSync(folder),seen=new Set(),files=new Map(),issues=[],cases=[];let total=0;
 function capture(relative){
  check(str(relative,1024)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&relative.split('/').every(x=>x&&x!=='.'&&x!=='..'),'Rejected evidence path.');
  if(files.has(relative))return files.get(relative);
  let f=base;for(const part of relative.split('/')){f=path.join(f,part);check(!fs.lstatSync(f).isSymbolicLink(),'Rejected evidence symlink.');}
  const bytes=readBounded(f,16*1024*1024);total+=bytes.length;check(total<=64*1024*1024,'Evidence exceeds 64 MiB.');
  const entry={bytes,sha256:hash(bytes)};files.set(relative,entry);return entry;
 }
 for(const row of manifest.cases){
  check(obj(row)&&IDS.includes(row.id)&&!seen.has(row.id)&&statuses.includes(row.status),'Invalid or duplicate RC case.');
  seen.add(row.id);
  check(typeof row.observations==='string'&&row.observations.length<=8192&&Array.isArray(row.evidence)&&row.evidence.length<=8&&new Set(row.evidence).size===row.evidence.length,'Invalid observations/evidence.');
  if(row.status==='PASS'||row.status==='FAIL')check(row.observations.trim()&&row.evidence.length,'PASS/FAIL requires notes and evidence.');
  if(row.status==='BLOCKED')check(row.observations.trim(),'BLOCKED requires reason.');
  if(row.status==='NOT RUN')check(row.evidence.length===0&&row.comparisonLog===null,'NOT RUN must not claim evidence.');
  check(row.comparisonLog===null||(row.id==='RC01'&&row.evidence.includes(row.comparisonLog)),'Comparison log must be declared RC01 evidence.');
  const evidence=row.evidence.map(relative=>({path:relative,sha256:capture(relative).sha256}));
  let comparisonIssues=[];
  if(row.comparisonLog!==null){
   const bytes=capture(row.comparisonLog).bytes;check(bytes.length<=256*1024,'Comparison log exceeds 256 KiB.');
   comparisonIssues=checkComparison(parseComparison(bytes.toString('utf8')));
  }
  if(row.id==='RC01'&&row.status==='PASS'&&row.comparisonLog===null)comparisonIssues.push('RC01 PASS requires comparison log.');
  if(row.status!=='PASS')issues.push(row.id+': '+row.status);
  for(const issue of comparisonIssues)issues.push(row.id+': '+issue);
  cases.push({id:row.id,reportedStatus:row.status,evidence,comparisonIssues});
 }
 return {schema:'cocos-splines/rotating-native-qa-review/v1',buildSha:manifest.buildSha,
  environment:{...manifest.environment},status:issues.length?'incomplete-or-inconsistent':'ready-for-manual-review',
  nativeCertified:false,issues,cases,limitations:'Operator reports and file hashes do not independently establish native execution, correctness or performance.'};
}
module.exports={template,review,parseComparison,checkComparison,IDS,ENV};
if(require.main===module){
 try{
  const [command,file]=process.argv.slice(2);
  if(command==='template')console.log(JSON.stringify(template(),null,2));
  else if(command==='review'&&file){
   const m=JSON.parse(readBounded(file,256*1024).toString('utf8'));
   const r=review(m,path.dirname(path.resolve(file)));console.log(JSON.stringify(r,null,2));
   if(r.issues.length)process.exitCode=2;
  }else throw Error('Usage: node rotating-qa-acceptance.cjs template | review manifest.json');
 }catch(error){console.error(String(error));process.exitCode=1;}
}
