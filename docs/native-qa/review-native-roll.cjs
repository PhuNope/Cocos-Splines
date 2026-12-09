'use strict';
// Read-only evidence review. A consistent report is not authentication of
// its origin, nor proof of GPU appearance or native acceptance.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const SCHEMA='cocos-splines-native-roll-review-v1',PREFIX='[Cocos Splines Roll QA] ';
const IDS=Object.freeze(Array.from({length:12},(_,i)=>'RR'+String(i+1).padStart(2,'0')));
const check=(ok,message)=>{if(!ok)throw Error(message);};
const str=(v,max=256)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const integer=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/i.test(v);
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function parseProbe(text){
 check(typeof text==='string'&&Buffer.byteLength(text)<=65536,'Invalid or oversized Roll QA log.');
 const lines=text.split(/\r?\n/).filter(l=>l.includes(PREFIX));
 check(lines.length===1,'Expected exactly one Roll QA Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(PREFIX)+PREFIX.length));
}
function validateProbe(report){
 check(report&&report.scope==='native-cpu-probe'&&report.visualAcceptance==='MANUAL'&&
  typeof report.passed==='boolean'&&Array.isArray(report.cases)&&report.cases.length===6,'Invalid Roll QA report.');
 const ids=new Set(),issues=[];
 for(const c of report.cases){
  check(c&&IDS.slice(0,6).includes(c.id)&&!ids.has(c.id)&&typeof c.ok==='boolean','Invalid or duplicate Roll QA case.');
  ids.add(c.id);
  if(!c.ok){check(str(c.error,4096),'Failed CPU case requires error.');issues.push(c.id+': '+c.error);continue;}
  check(integer(c.segments,1,1024)&&integer(c.overBudget,0,c.segments)&&integer(c.vertices,1,65536)&&
   Number.isFinite(c.seamError)&&c.seamError>=0,'Invalid Roll QA metrics: '+c.id);
  if((c.overBudget>0)!==(c.id==='RR01'))issues.push(c.id+': unexpected sampling budget.');
  if(c.id==='RR05'?c.seamError>1e-6:c.seamError!==0)issues.push(c.id+': invalid seam error.');
 }
 check(report.passed===report.cases.every(c=>c.ok),'Inconsistent CPU passed flag.');
 const by=id=>report.cases.find(c=>c.id===id);
 if(by('RR01').ok&&by('RR02').ok&&(by('RR02').segments<=by('RR01').segments||by('RR02').vertices<=by('RR01').vertices))
  issues.push('RR02: adaptive mesh did not refine coarse reference.');
 for(const [a,b] of [['RR03','RR04'],['RR02','RR06']]){
  const x=by(a),y=by(b);
  if(x.ok&&y.ok&&(x.segments!==y.segments||x.vertices!==y.vertices))issues.push(a+'/'+b+': comparison topology counts differ.');
 }
 return {status:issues.length?'REVIEW_REQUIRED':'MATCHED_REPORTED_CPU',issues};
}
function createManifest(preview){
 check(typeof preview==='string'&&Buffer.byteLength(preview)<=65536,'Invalid preview metadata.');
 const commit=preview.match(/^Commit: ([0-9a-f]{40})\s*$/mi),version=preview.match(/^Extension package version: ([^\r\n]+)$/m);
 check(commit&&version&&str(version[1],64),'Expected full commit and package version in PREVIEW_BUILD.txt.');
 return {schema:SCHEMA,environment:{buildSha:commit[1].toLowerCase(),pluginVersion:version[1].trim(),
  creator:'',gizmos:'',platform:'',gpu:'',date:''},cpuLog:null,
  cases:IDS.map(id=>({id,status:'NOT RUN',observations:'',evidence:[]}))};
}
function readBounded(file,max){
 const stat=fs.lstatSync(file);check(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=max,'Expected bounded regular file: '+file);
 const bytes=fs.readFileSync(file);check(bytes.length<=max,'File exceeded limit.');return bytes;
}
function review(manifest,base){
 check(manifest&&manifest.schema===SCHEMA&&manifest.environment&&sha(manifest.environment.buildSha)&&
  str(manifest.environment.pluginVersion,64)&&Array.isArray(manifest.cases)&&manifest.cases.length===12,'Invalid Roll QA manifest.');
 const env=manifest.environment,issues=[],rows=[],ids=new Set(),cache=new Map();let total=0;
 const complete=['creator','gizmos','platform','gpu','date'].every(k=>str(env[k]))&&env.creator==='3.8.8'&&
  /^\d{4}-\d{2}-\d{2}$/.test(env.date);
 if(!complete)issues.push('Creator 3.8.8/environment/date details are incomplete.');
 function capture(relative,max){
  check(str(relative,512)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&
   relative.split('/').every(s=>s&&s!=='.'&&s!=='..'),'Invalid relative evidence path.');
  if(cache.has(relative)){const prior=cache.get(relative);check(prior.bytes.length<=max,'Evidence exceeds size limit.');return prior;}
  let file=base;
  for(const part of relative.split('/')){file=path.join(file,part);check(!fs.lstatSync(file).isSymbolicLink(),'Evidence symlink is not allowed.');}
  const bytes=readBounded(file,max);check(bytes.length>0&&total+bytes.length<=128*1024*1024,'Empty or excessive evidence.');
  total+=bytes.length;const value={bytes,sha256:digest(bytes)};cache.set(relative,value);return value;
 }
 let cpu={status:'NOT RUN',issues:[]};
 if(manifest.cpuLog!==null){
  check(str(manifest.cpuLog,512),'Invalid CPU log path.');
  const captured=capture(manifest.cpuLog,65536);
  cpu={...validateProbe(parseProbe(captured.bytes.toString('utf8'))),sha256:captured.sha256};
 }
 for(const c of manifest.cases){
  check(c&&IDS.includes(c.id)&&!ids.has(c.id)&&['PASS','FAIL','BLOCKED','NOT RUN'].includes(c.status)&&
   typeof c.observations==='string'&&c.observations.length<=4096&&Array.isArray(c.evidence)&&c.evidence.length<=8&&
   new Set(c.evidence).size===c.evidence.length,'Invalid or duplicate manual QA case.');
  ids.add(c.id);
  const files=c.evidence.map(p=>{const f=capture(p,32*1024*1024);return {path:p,bytes:f.bytes.length,sha256:f.sha256};});
  if(c.status!=='NOT RUN'&&!str(c.observations,4096))issues.push(c.id+': missing observations.');
  if(c.status==='PASS'&&!files.length)issues.push(c.id+': missing manual evidence.');
  if(c.status!=='PASS')issues.push(c.id+': '+c.status);
  rows.push({id:c.id,status:c.status,observations:c.observations,evidence:files});
 }
 if(cpu.status!=='MATCHED_REPORTED_CPU')issues.push('CPU probe: '+cpu.status);
 const failed=rows.some(c=>c.status==='FAIL')||cpu.status==='REVIEW_REQUIRED';
 return {schema:SCHEMA,buildSha:env.buildSha,cpu,manual:rows,issues,
  status:failed?'REVIEW_REQUIRED':issues.length?'INCOMPLETE':'READY_FOR_HUMAN_REVIEW',
  nativeAcceptance:'NOT_CERTIFIED',scope:'Declared build metadata and supplied evidence only; origin, content and native visual verdict require human review.'};
}
if(require.main===module){
 try{
  const [mode,input,output,...rest]=process.argv.slice(2);
  check(!rest.length&&((mode==='init'&&input&&output)||(mode==='review'&&input&&!output)),
   'Usage: node review-native-roll.cjs init PREVIEW_BUILD.txt manifest.json | review manifest.json');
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
