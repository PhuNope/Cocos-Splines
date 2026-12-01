'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const catalog=require('./lod-qa-cases.json');
const {parseProbe,validateProbe}=require('./validate-lod-camera-probe.cjs');
const SCHEMA='cocos-splines-lod-qa-manifest-v1',MAX_MANIFEST=2*1024*1024,MAX_FILE=32*1024*1024,MAX_TOTAL=256*1024*1024;
const statuses=['NOT RUN','PASS','FAIL','BLOCKED'];
const check=(ok,message)=>{if(!ok)throw Error(message);};
const str=(v,max=256)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/i.test(v);
function readBounded(file,max){
 const stat=fs.lstatSync(file);check(stat.isFile()&&stat.size<=max,'Expected a regular bounded file: '+file);
 const bytes=fs.readFileSync(file);check(bytes.length<=max,'File grew beyond limit: '+file);return bytes;
}
function previewMetadata(text){
 const commit=text.match(/^Commit: ([0-9a-f]{40})\s*$/mi),version=text.match(/^Extension package version: ([^\r\n]+)$/m);
 check(commit&&version&&str(version[1],64),'Expected full commit SHA and extension version in PREVIEW_BUILD.txt.');
 return {buildSha:commit[1].toLowerCase(),pluginVersion:version[1].trim()};
}
function validateEnvironment(e){
 check(e&&sha(e.buildSha)&&str(e.pluginVersion,64)&&str(e.creator,64)&&str(e.gizmos,64)&&str(e.target)&&str(e.device),'Missing build/environment metadata.');
}
function createManifest(environment){
 validateEnvironment(environment);
 return {schema:SCHEMA,environment,cases:catalog.cases.map(c=>({id:c.id,status:'NOT RUN',observations:'',evidence:[]}))};
}
function evidencePath(base,relative){
 check(str(relative,1024)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&relative.split('/').every(s=>s&&s!=='.'&&s!=='..'),'Evidence paths must be relative, forward-slash paths without traversal.');
 let current=base;
 for(const part of relative.split('/')){
  current=path.join(current,part);
  check(!fs.lstatSync(current).isSymbolicLink(),'Evidence symlink is not allowed: '+relative);
 }
 return current;
}
function review(manifest,folder){
 check(manifest?.schema===SCHEMA,'Invalid manifest schema.');validateEnvironment(manifest.environment);
 check(Array.isArray(manifest.cases)&&manifest.cases.length===catalog.cases.length,'Manifest must contain exactly the scoped checklist cases.');
 const rows=new Map(),known=new Set(catalog.cases.map(c=>c.id));
 for(const r of manifest.cases){
  check(known.has(r?.id)&&!rows.has(r.id)&&statuses.includes(r.status)&&typeof r.observations==='string'&&r.observations.length<=8192&&Array.isArray(r.evidence)&&r.evidence.length<=8&&new Set(r.evidence).size===r.evidence.length,'Invalid or duplicate case: '+r?.id);
  if(r.status==='PASS'||r.status==='FAIL')check(str(r.observations,8192)&&r.evidence.length>0,'PASS/FAIL requires observations and evidence: '+r.id);
  if(r.status==='BLOCKED')check(str(r.observations,8192),'BLOCKED requires reason: '+r.id);
  if(r.status==='NOT RUN')check(r.evidence.length===0,'NOT RUN cannot have evidence: '+r.id);
  if(r.cameraProbeEvidence!==undefined)check(Array.isArray(r.cameraProbeEvidence)&&r.cameraProbeEvidence.length<=8&&new Set(r.cameraProbeEvidence).size===r.cameraProbeEvidence.length&&r.cameraProbeEvidence.every(e=>r.evidence.includes(e)),'Camera probe evidence must reference listed evidence files: '+r.id);
  rows.set(r.id,r);
 }
 const base=fs.realpathSync(folder),cache=new Map(),probeCache=new Map(),probePaths=new Set(manifest.cases.flatMap(r=>r.cameraProbeEvidence||[])),groups={},totals=Object.fromEntries(statuses.map(s=>[s,0])),cases=[];
 let totalBytes=0;
 for(const c of catalog.cases){
  const row=rows.get(c.id),files=[];
  for(const relative of row.evidence){
   if(!cache.has(relative)){
    const absolute=evidencePath(base,relative),stat=fs.lstatSync(absolute);
    check(stat.isFile()&&stat.size>0&&stat.size<=MAX_FILE&&totalBytes+stat.size<=MAX_TOTAL,'Invalid or excessive evidence bytes: '+relative);
    const bytes=readBounded(absolute,Math.min(MAX_FILE,MAX_TOTAL-totalBytes));
    check(bytes.length>0,'Empty evidence: '+relative);totalBytes+=bytes.length;
    cache.set(relative,{path:relative,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
    if(probePaths.has(relative)){
     check(bytes.length<=262144,'Camera probe evidence exceeds 256 KiB: '+relative);
     probeCache.set(relative,validateProbe(parseProbe(bytes.toString('utf8')),{expectedBuildSha:manifest.environment.buildSha}));
    }
   }
   files.push(cache.get(relative));
  }
  if(!groups[c.group])groups[c.group]=Object.fromEntries(statuses.map(s=>[s,0]));
  groups[c.group][row.status]++;totals[row.status]++;
  const cameraProbes=(row.cameraProbeEvidence||[]).map(relative=>({path:relative,...probeCache.get(relative)}));
  cases.push({...c,status:row.status,observations:row.observations,evidence:files,...(cameraProbes.length?{cameraProbes}:{})});
 }
 const evidenceBlockers=cases.flatMap(c=>c.status==='PASS'?(c.cameraProbes||[]).filter(p=>p.status!=='matched-reported-evidence').map(p=>({id:c.id,path:p.path,issues:p.issues})):[]);
 const complete=totals.PASS===catalog.cases.length&&!evidenceBlockers.length;
 return {schema:'cocos-splines-lod-qa-review-v1',environment:manifest.environment,scope:'PBR LOD checklist only',status:complete?'reported-pass-review-required':'incomplete-or-failed',
  totals,groups,uniqueEvidenceFiles:cache.size,evidenceBytes:totalBytes,cases,evidenceBlockers,
  outstanding:cases.filter(c=>c.status!=='PASS').map(c=>({id:c.id,status:c.status})),nativeAcceptance:'NOT_CERTIFIED'};
}
function main(args){
 const [cmd,file,preview,creator,gizmos,target,device]=args;
 if(cmd==='init'){
  check(args.length===7&&path.isAbsolute(file)&&path.extname(file).toLowerCase()==='.json','Usage: init /absolute/qa.json /absolute/PREVIEW_BUILD.txt creator gizmos target device');
  const meta=previewMetadata(readBounded(preview,65536).toString('utf8'));
  fs.writeFileSync(file,JSON.stringify(createManifest({...meta,creator,gizmos,target,device}),null,2)+'\n',{flag:'wx'});
  console.log('Created '+file+'; '+catalog.cases.length+' cases NOT RUN.');return 0;
 }
 if(cmd==='review'){
  check(args.length===2,'Usage: review qa.json');
  const report=review(JSON.parse(readBounded(file,MAX_MANIFEST).toString('utf8')),path.dirname(path.resolve(file)));
  console.log(JSON.stringify(report,null,2));return report.status==='reported-pass-review-required'?0:1;
 }
 throw Error('Usage: lod-qa-acceptance.cjs init ... | review qa.json');
}
if(require.main===module)try{process.exitCode=main(process.argv.slice(2));}catch(e){console.error(String(e?.message||e));process.exitCode=2;}
module.exports={previewMetadata,createManifest,review};
