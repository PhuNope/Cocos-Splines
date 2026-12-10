'use strict';
// Offline validation of supplied CPU reports, never native attestation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const PREFIX='[CocosSplinesNativeRollLod] ',PROBE='cocos-splines-native-roll-lod-v1',SCHEMA='cocos-splines-native-roll-lod-review-v1';
const SCOPE='synchronous runtime update and CPU mesh readback; no GPU or physics contact certification';
const STEPS=Object.freeze([[10.5,0,0],[12,0,1],[9.5,1,1],[8,1,0],[25,0,1],[42,1,1],[45,1,2],[38,2,2],[35,2,1],[8,1,0],[70,0,2],[0,2,0]].map(Object.freeze));
const IDS=Object.freeze(Array.from({length:10},(_,i)=>'RL'+String(i+1).padStart(2,'0')));
const check=(ok,message)=>{if(!ok)throw Error(message);};
const str=(v,max=256)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const integer=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const bool=v=>typeof v==='boolean';
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const counts=(v,min=4)=>v&&integer(v.vertices,min,65536)&&integer(v.indices,3,393216)&&integer(v.triangles,1,131072)&&v.indices===3*v.triangles;
const equalCounts=(a,b)=>a.vertices===b.vertices&&a.indices===b.indices&&a.triangles===b.triangles;
function parseProbe(text){
 check(typeof text==='string'&&Buffer.byteLength(text)<=131072,'Invalid or oversized Roll LOD log.');
 const trimmed=text.trim();
 if(trimmed.startsWith('{'))return JSON.parse(trimmed);
 const lines=text.split(/\r?\n/).filter(l=>l.includes(PREFIX));
 check(lines.length===1,'Expected exactly one Roll LOD Console line.');
 const line=lines[0],offset=line.indexOf(PREFIX);
 check(line.indexOf(PREFIX,offset+PREFIX.length)===-1,'Duplicate Roll LOD Console prefix.');
 return JSON.parse(line.slice(offset+PREFIX.length));
}
function validateProbe(r,expectedSha,expectedClosed){
 check(r&&r.schema===PROBE&&r.nativeAcceptance==='NOT_CERTIFIED'&&r.scope===SCOPE&&
  ['matched','mismatch','blocked','canceled'].includes(r.status)&&bool(r.closed)&&
  typeof r.buildSha==='string'&&r.buildSha.length<=64&&typeof r.reason==='string'&&r.reason.length<=512,
  'Invalid Roll LOD report header.');
 const issues=[];
 if(!sha(r.buildSha)||expectedSha!==undefined&&r.buildSha!==expectedSha)issues.push('Build SHA missing or differs.');
 if(expectedClosed!==undefined&&r.closed!==expectedClosed)issues.push('Fixture configuration differs.');
 if(r.status==='matched')check(r.reason==='','Matched report has a failure reason.');
 else check(str(r.reason,512),'Unsuccessful report requires reason.');
 // Start-up failure has no initialized fixture evidence.
 if(r.rows===undefined){
  check(r.status==='blocked'&&r.expected===undefined&&r.rings===undefined&&r.initialColliderCounts===undefined&&
   r.cleanupRequested===undefined&&r.colliderReleased===undefined,'Invalid startup-blocked report.');
  return {status:'REVIEW_REQUIRED',closed:r.closed,runLabel:null,steps:0,issues:[...issues,'Startup blocked: '+r.reason]};
 }
 check(typeof r.runLabel==='string'&&r.runLabel.length<=256&&Array.isArray(r.rows)&&r.rows.length<=12&&
  bool(r.cleanupRequested)&&bool(r.colliderReleased)&&Array.isArray(r.expected)&&r.expected.length===3&&
  r.expected.every(v=>counts(v)&&v.id==='output')&&Array.isArray(r.rings)&&r.rings.length===3&&
  r.rings.every(v=>integer(v,r.closed?4:2,1025))&&counts(r.initialColliderCounts,3),'Invalid Roll LOD fixture metrics.');
 if(!str(r.runLabel))issues.push('Distinct nonempty run label required.');
 const full=r.expected[0];
 if(r.initialColliderCounts.triangles>full.triangles||r.initialColliderCounts.vertices>full.vertices)issues.push('Collider exceeds full mesh.');
 const bands=r.closed?4:1;
 for(let i=0;i<3;i++){
  const v=r.expected[i],rings=r.rings[i];
  if(i&&rings>r.rings[i-1])issues.push('Non-nested ring counts.');
  // Fixed thin Ribbon or uncapped rectangle Extrude. No topology changes.
  if(v.vertices!==rings*bands*2||v.triangles!==(rings-1)*bands*2)issues.push('Unexpected fixed fixture topology at LOD'+i+'.');
 }
 const observed=[];
 for(const [i,row] of r.rows.entries()){
  const [distance,from,to]=STEPS[i];
  check(row&&row.distance===distance&&integer(row.from,0,2)&&integer(row.to,0,2)&&counts(row.counts)&&
   ['meshReused','colliderReused','fullBakeUnchanged','retainedUv','fullRestored','matched'].every(k=>bool(row[k]))&&
   Number.isFinite(row.seamError)&&row.seamError>=0&&integer(row.frameBuilds,0,1024),'Invalid Roll LOD observation at step '+(i+1)+'.');
  const matched=row.from===from&&row.to===to&&equalCounts(row.counts,r.expected[to])&&
   row.meshReused===(from===to)&&row.colliderReused&&row.fullBakeUnchanged&&row.retainedUv&&
   (to!==0||row.fullRestored)&&row.seamError<=1e-6&&row.frameBuilds===0;
  check(row.matched===matched,'Inconsistent matched flag at step '+(i+1)+'.');
  if(!matched)issues.push('Observation mismatch at step '+(i+1)+'.');
  if(!r.closed&&row.seamError!==0)issues.push('Open fixture seam metric must be zero.');
  if(!matched&&i!==r.rows.length-1)issues.push('Rows continued after mismatch.');
  observed.push({step:i+1,distance,from:row.from,to:row.to,matched});
 }
 if(r.status==='matched')check(r.rows.length===12&&r.rows.every(x=>x.matched),'Incomplete matched report.');
 if(r.status==='mismatch')check(r.rows.length>0&&!r.rows[r.rows.length-1].matched,'Mismatch report lacks failed observation.');
 if(r.status!=='matched')issues.push('Probe '+r.status+': '+r.reason);
 if(!r.cleanupRequested||!r.colliderReleased)issues.push('Cleanup or collider release not confirmed.');
 return {status:issues.length?'REVIEW_REQUIRED':'MATCHED_REPORTED_CPU',closed:r.closed,runLabel:r.runLabel,
  steps:r.rows.length,rings:r.rings.slice(),geometry:r.expected.map(v=>({vertices:v.vertices,indices:v.indices,triangles:v.triangles})),
  observed,issues};
}
function createManifest(preview){
 check(typeof preview==='string'&&Buffer.byteLength(preview)<=65536,'Invalid preview metadata.');
 const commits=[...preview.matchAll(/^Commit: ([0-9a-f]{40})[ \t]*\r?$/gmi)],versions=[...preview.matchAll(/^Extension package version: ([^\r\n]+)$/gm)];
 check(commits.length===1&&versions.length===1&&str(versions[0][1],64),'Expected unique full commit and package version in PREVIEW_BUILD.txt.');
 return {schema:SCHEMA,environment:{buildSha:commits[0][1].toLowerCase(),pluginVersion:versions[0][1].trim(),
  creator:'',gizmos:'',platform:'',device:'',gpu:'',physicsBackend:'',date:''},cpuLogs:{open:null,closed:null},
  cases:IDS.map(id=>({id,status:'NOT RUN',observations:'',evidence:[]}))};
}
function readBounded(file,max){
 const st=fs.lstatSync(file);check(st.isFile()&&!st.isSymbolicLink()&&st.size<=max,'Expected bounded regular file: '+file);
 const bytes=fs.readFileSync(file);check(bytes.length<=max,'File exceeded limit.');return bytes;
}
function review(m,base){
 check(m&&m.schema===SCHEMA&&m.environment&&sha(m.environment.buildSha)&&str(m.environment.pluginVersion,64)&&
  m.cpuLogs&&Object.keys(m.cpuLogs).length===2&&Object.hasOwn(m.cpuLogs,'open')&&Object.hasOwn(m.cpuLogs,'closed')&&
  Array.isArray(m.cases)&&m.cases.length===10,'Invalid Roll LOD QA manifest.');
 const env=m.environment,issues=[],manual=[],ids=new Set(),cache=new Map();let total=0;
 const complete=['creator','gizmos','platform','device','gpu','physicsBackend','date'].every(k=>str(env[k]))&&
  env.creator==='3.8.8'&&/^\d{4}-\d{2}-\d{2}$/.test(env.date);
 if(!complete)issues.push('Creator 3.8.8/environment/date details incomplete.');
 function capture(relative,max){
  check(str(relative,512)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&
   relative.split('/').every(s=>s&&s!=='.'&&s!=='..'),'Invalid relative evidence path.');
  if(cache.has(relative)){const prior=cache.get(relative);check(prior.bytes.length<=max,'Evidence exceeds size limit.');return prior;}
  let file=base;
  for(const part of relative.split('/')){file=path.join(file,part);check(!fs.lstatSync(file).isSymbolicLink(),'Evidence symlink is not allowed.');}
  const bytes=readBounded(file,max);check(bytes.length>0&&total+bytes.length<=128*1024*1024,'Empty or excessive evidence.');
  total+=bytes.length;const value={bytes,sha256:digest(bytes)};cache.set(relative,value);return value;
 }
 const cpu={};let failed=false;
 const seenHashes=new Set(),labels=new Set();
 for(const key of ['open','closed']){
  const file=m.cpuLogs[key];
  if(file===null){cpu[key]={status:'NOT RUN',issues:[]};issues.push(key+' CPU log missing.');continue;}
  const f=capture(file,131072),r=validateProbe(parseProbe(f.bytes.toString('utf8')),env.buildSha,key==='closed');
  cpu[key]={...r,path:file,sha256:f.sha256};
  if(seenHashes.has(f.sha256)||r.runLabel&&labels.has(r.runLabel)){issues.push('Duplicate CPU evidence or run label.');failed=true;}
  seenHashes.add(f.sha256);if(r.runLabel)labels.add(r.runLabel);
  if(r.status!=='MATCHED_REPORTED_CPU'){issues.push(key+' CPU probe: '+r.status);failed=true;}
 }
 for(const c of m.cases){
  check(c&&IDS.includes(c.id)&&!ids.has(c.id)&&['PASS','FAIL','BLOCKED','NOT RUN'].includes(c.status)&&
   typeof c.observations==='string'&&c.observations.length<=4096&&Array.isArray(c.evidence)&&c.evidence.length<=8&&
   new Set(c.evidence).size===c.evidence.length,'Invalid or duplicate manual Roll LOD case.');
  ids.add(c.id);
  const files=c.evidence.map(p=>{const f=capture(p,32*1024*1024);return {path:p,bytes:f.bytes.length,sha256:f.sha256};});
  if(c.status==='NOT RUN'&&(files.length||c.observations.trim()))issues.push(c.id+': unrun case has evidence/observations.');
  if(c.status!=='NOT RUN'&&!str(c.observations,4096))issues.push(c.id+': missing observations.');
  if(c.status==='PASS'&&!files.length)issues.push(c.id+': missing manual evidence.');
  if(c.status!=='PASS')issues.push(c.id+': '+c.status);
  if(c.status==='FAIL')failed=true;
  if(c.status==='PASS'&&['RL01','RL02'].includes(c.id)){
   const key=c.id==='RL01'?'open':'closed';
   if(cpu[key].status!=='MATCHED_REPORTED_CPU'||!files.some(f=>f.sha256===cpu[key].sha256)){
    issues.push(c.id+': PASS must cite its matched raw CPU log.');failed=true;
   }
  }
  manual.push({id:c.id,status:c.status,observations:c.observations,evidence:files});
 }
 return {schema:SCHEMA,buildSha:env.buildSha,cpu,manual,issues,
  status:failed?'REVIEW_REQUIRED':issues.length?'INCOMPLETE':'READY_FOR_HUMAN_REVIEW',
  nativeAcceptance:'NOT_CERTIFIED',scope:'Declared build/environment and supplied evidence only; no native origin, independent session, visual or physics attestation.'};
}
if(require.main===module){
 try{
  const [mode,input,output,...rest]=process.argv.slice(2);
  check(!rest.length&&((mode==='init'&&input&&output)||(mode==='review'&&input&&!output)),
   'Usage: node review-native-roll-lod.cjs init PREVIEW_BUILD.txt manifest.json | review manifest.json');
  if(mode==='init'){
   const m=createManifest(readBounded(input,65536).toString('utf8'));
   fs.writeFileSync(output,JSON.stringify(m,null,2)+'\n',{flag:'wx'});
   console.log('Created NOT RUN manifest: '+output);
  }else{
   const result=review(JSON.parse(readBounded(input,262144).toString('utf8')),path.dirname(path.resolve(input)));
   console.log(JSON.stringify(result,null,2));if(result.status!=='READY_FOR_HUMAN_REVIEW')process.exitCode=1;
  }
 }catch(error){console.error(String(error.message||error));process.exitCode=2;}
}
module.exports={parseProbe,validateProbe,createManifest,review};
