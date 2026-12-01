'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const catalog=require('./lod-qa-cases.json');
const {parseProbe,validateProbe}=require('./validate-lod-camera-probe.cjs');
const {parseInspection,compareInspection}=require('./compare-lod-textures.cjs');
const {parseSnapshot,validateSnapshot}=require('./compare-lod-serialization.cjs');
const {validateSequence,sequenceSteps}=require('./validate-lod-serialization-sequence.cjs');
const {parseLifecycle,validateLifecycle,validateCreationLifecycle}=require('./validate-lod-creation-lifecycle.cjs');
const {readLodPackage}=require('../../dist/SplinePbrLodGroup');
const {parseReport:parseChunkReport,validateReport:validateChunkReport}=require('./review-native-lod-chunk.cjs');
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
// Compare the exact buffers hashed by review, never reopen mutable evidence.
// The virtual filesystem admits only the declared sibling files and their
// directory ancestors, all previously validated by evidencePath.
function texturePackagePaths(lod0){
 check(str(lod0,1024)&&lod0.endsWith('_LOD0.glb'),'Texture evidence needs a _LOD0.glb path.');
 return [0,1,2].map(i=>lod0.slice(0,-'_LOD0.glb'.length)+'_LOD'+i+'.glb');
}
function textureEvidenceKey(e){return JSON.stringify([e.inspection,e.lod0]);}
function serializationEvidenceKey(e){return JSON.stringify([e.profile,e.snapshots]);}
function snapshotPackage(base,lod0,buffers){
 const paths=texturePackagePaths(lod0),files=new Map(),directories=new Set([base]);
 for(const relative of paths){
  const absolute=path.resolve(base,relative),bytes=buffers.get(relative);
  check(Buffer.isBuffer(bytes),'Missing captured GLB bytes: '+relative);
  check(absolute.startsWith(base+path.sep),'Captured GLB escapes evidence directory.');
  files.set(absolute,bytes);
  for(let dir=path.dirname(absolute);dir!==base;dir=path.dirname(dir))directories.add(dir);
 }
 const filesystem={
  lstatSync(file){
   if(files.has(file))return {isFile:()=>true,isDirectory:()=>false,isSymbolicLink:()=>false,size:files.get(file).length};
   if(directories.has(file))return {isFile:()=>false,isDirectory:()=>true,isSymbolicLink:()=>false,size:0};
   throw Error('Undeclared evidence snapshot path: '+file);
  },
  readFileSync(file){check(files.has(file),'Undeclared GLB snapshot read.');return files.get(file);}
 };
 return readLodPackage(path.resolve(base,lod0),base,{filesystem,verifyTextures:true,diagnoseOrientation:true});
}
// Optional independent four-configuration matrix; existing PBR manifests remain valid.
const chunkKey=(chunked,collider)=>Number(chunked)+':'+Number(collider);
function reviewChunkMatrix(entries,base,buildSha,cache,totalBytes){
 check(Array.isArray(entries)&&entries.length<=4,'Runtime LOD chunk matrix requires at most four entries.');
 const keys=new Set(),paths=new Set(),digests=new Set(),issues=[],reports=[];
 for(const entry of entries){
  check(entry&&Object.keys(entry).length===3&&typeof entry.chunked==='boolean'&&typeof entry.collider==='boolean'&&str(entry.path,1024),'Invalid runtime LOD chunk matrix entry.');
  const key=chunkKey(entry.chunked,entry.collider);
  check(!keys.has(key)&&!paths.has(entry.path),'Duplicate runtime LOD configuration or path.');
  keys.add(key);paths.add(entry.path);
  const bytes=readBounded(evidencePath(base,entry.path),262144),digest=crypto.createHash('sha256').update(bytes).digest('hex');
  check(bytes.length>0,'Empty runtime LOD evidence.');
  if(cache.has(entry.path))check(cache.get(entry.path).sha256===digest,'Evidence changed during review: '+entry.path);
  else{
   check(totalBytes+bytes.length<=MAX_TOTAL,'Excessive evidence bytes.');
   totalBytes+=bytes.length;cache.set(entry.path,{path:entry.path,bytes:bytes.length,sha256:digest});
  }
  if(digests.has(digest))issues.push('Duplicate runtime LOD report bytes: '+entry.path);
  digests.add(digest);
  const result=validateChunkReport(parseChunkReport(bytes.toString('utf8')),buildSha);
  if(result.workload&&(result.workload.chunked!==entry.chunked||result.workload.collider!==entry.collider))issues.push('Configuration differs from report: '+entry.path);
  if(result.status!=='matched-reported-evidence')issues.push('Runtime LOD report requires review: '+entry.path);
  reports.push({chunked:entry.chunked,collider:entry.collider,path:entry.path,sha256:digest,status:result.status,buildSha:result.buildSha,clock:result.clock||null,issues:result.issues,steps:result.steps.map(s=>({from:s.from,to:s.to,samples:s.samples,mismatches:s.mismatches,timing:s.timing}))});
 }
 for(const chunked of [false,true])for(const collider of [false,true])if(!keys.has(chunkKey(chunked,collider)))issues.push('Missing configuration: chunked='+chunked+', collider='+collider);
 return {matrix:{status:issues.length?'review-required':'matched-reported-matrix',reports,issues,nativeAcceptance:'NOT_CERTIFIED'},totalBytes};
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
  if(r.textureEvidence!==undefined){
   check(Array.isArray(r.textureEvidence)&&r.textureEvidence.length<=2,'At most two texture comparisons per case: '+r.id);
   const seen=new Set();
   for(const e of r.textureEvidence){
    check(e&&Object.keys(e).length===2&&str(e.inspection,1024)&&str(e.lod0,1024),'Invalid texture evidence link: '+r.id);
    const required=[e.inspection,...texturePackagePaths(e.lod0)];
    check(new Set(required).size===4&&required.every(v=>r.evidence.includes(v)),'Texture evidence requires inspection and all three listed GLBs: '+r.id);
    const key=textureEvidenceKey(e);check(!seen.has(key),'Duplicate texture evidence link.');seen.add(key);
   }
  }
  if(r.serializationEvidence!==undefined){
   check(Array.isArray(r.serializationEvidence)&&r.serializationEvidence.length<=2,'At most two serialization sequences per case: '+r.id);
   const seen=new Set();
   for(const e of r.serializationEvidence){
    check(e&&Object.keys(e).length===2&&typeof e.profile==='string'&&Array.isArray(e.snapshots),'Invalid serialization evidence link: '+r.id);
    const steps=sequenceSteps(e.profile);
    check(e.snapshots.length===steps.length&&new Set(e.snapshots).size===steps.length&&e.snapshots.every(v=>str(v,1024)&&r.evidence.includes(v)),'Serialization sequence requires distinct listed snapshot files in profile order: '+r.id);
    const key=serializationEvidenceKey(e);check(!seen.has(key),'Duplicate serialization evidence link.');seen.add(key);
   }
  }
  if(r.creationLifecycleEvidence!==undefined){
   check(Array.isArray(r.creationLifecycleEvidence)&&r.creationLifecycleEvidence.length<=2,'At most two creation lifecycle sequences per case: '+r.id);
   const seen=new Set();
   for(const e of r.creationLifecycleEvidence){
    check(e&&Object.keys(e).length===1&&Array.isArray(e.snapshots)&&e.snapshots.length===4&&new Set(e.snapshots).size===4&&e.snapshots.every(v=>str(v,1024)&&r.evidence.includes(v)),'Creation lifecycle requires four distinct listed snapshot files in Before/Created/Undo/Redo order: '+r.id);
    const key=JSON.stringify(e.snapshots);check(!seen.has(key),'Duplicate creation lifecycle evidence link.');seen.add(key);
   }
  }
  rows.set(r.id,r);
 }
 const base=fs.realpathSync(folder),cache=new Map(),probeCache=new Map(),probePaths=new Set(manifest.cases.flatMap(r=>r.cameraProbeEvidence||[])),groups={},totals=Object.fromEntries(statuses.map(s=>[s,0])),cases=[];
 const textureLinks=new Map(),texturePaths=new Set(),inspectionPaths=new Set(),snapshots=new Map(),packageCache=new Map(),textureCache=new Map();
 for(const row of rows.values())for(const e of row.textureEvidence||[]){
  textureLinks.set(textureEvidenceKey(e),e);inspectionPaths.add(e.inspection);
  for(const relative of [e.inspection,...texturePackagePaths(e.lod0)])texturePaths.add(relative);
 }
 check(textureLinks.size<=16,'At most sixteen unique texture comparisons per review.');
 const serializationLinks=new Set(),serializationPaths=new Set(),serializationSnapshots=new Map(),serializationCache=new Map();
 for(const row of rows.values())for(const e of row.serializationEvidence||[]){
  serializationLinks.add(serializationEvidenceKey(e));for(const relative of e.snapshots)serializationPaths.add(relative);
 }
 check(serializationLinks.size<=32,'At most thirty-two unique serialization sequences per review.');
 const lifecycleLinks=new Set(),lifecyclePaths=new Set(),lifecycleSnapshots=new Map(),lifecycleCache=new Map();
 for(const row of rows.values())for(const e of row.creationLifecycleEvidence||[]){
  lifecycleLinks.add(JSON.stringify(e.snapshots));for(const relative of e.snapshots)lifecyclePaths.add(relative);
 }
 check(lifecycleLinks.size<=16,'At most sixteen unique creation lifecycle sequences per review.');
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
    if(texturePaths.has(relative)){
     if(inspectionPaths.has(relative))check(bytes.length<=4*1024*1024,'Texture inspection evidence exceeds 4 MiB: '+relative);
     snapshots.set(relative,bytes);
    }
    if(serializationPaths.has(relative)){
     check(bytes.length<=65536,'Serialization snapshot evidence exceeds 64 KiB: '+relative);
     serializationSnapshots.set(relative,validateSnapshot(parseSnapshot(bytes.toString('utf8'))));
    }
    if(lifecyclePaths.has(relative)){
     check(bytes.length<=2*1024*1024,'Creation lifecycle snapshot exceeds 2 MiB: '+relative);
     lifecycleSnapshots.set(relative,validateLifecycle(parseLifecycle(bytes.toString('utf8'))));
    }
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
  const textureComparisons=(row.textureEvidence||[]).map(e=>{
   const key=textureEvidenceKey(e);
   if(!textureCache.has(key)){
    if(!packageCache.has(e.lod0))packageCache.set(e.lod0,snapshotPackage(base,e.lod0,snapshots));
    const pack=packageCache.get(e.lod0),result=compareInspection(parseInspection(snapshots.get(e.inspection).toString('utf8')),pack);
    const glbs=texturePackagePaths(e.lod0).map((relative,i)=>{
     const file=cache.get(relative);check(file.sha256===pack.files[i].digest,'Texture proof input digest mismatch.');
     return {path:relative,sha256:file.sha256};
    });
    // Keep bounded summaries; detailed comparator CLI remains available.
    const issueCounts={};for(const issue of result.issues)issueCounts[issue.kind]=(issueCounts[issue.kind]||0)+1;
    textureCache.set(key,{inspection:e.inspection,lod0:e.lod0,inspectionSha256:cache.get(e.inspection).sha256,glbs,
      status:result.status,association:result.association,packageId:result.packageId,checks:result.checks.length,
      issueCount:result.issues.length,issueCounts,issues:result.issues.slice(0,16),nativeAcceptance:'NOT_CERTIFIED'});
   }
   return textureCache.get(key);
  });
  const serializationSequences=(row.serializationEvidence||[]).map(e=>{
   const key=serializationEvidenceKey(e);
   if(!serializationCache.has(key)){
    const result=validateSequence(e.profile,e.snapshots.map(relative=>serializationSnapshots.get(relative)));
    const issues=result.issues.slice();
    if(result.pluginVersion!==manifest.environment.pluginVersion)issues.push({kind:'manifest-version-mismatch',expected:manifest.environment.pluginVersion,actual:result.pluginVersion});
    serializationCache.set(key,{...result,status:issues.length?'review-required':result.status,issues,
     inputs:e.snapshots.map((relative,i)=>({step:result.captures[i].step,path:relative,sha256:cache.get(relative).sha256})),
     buildAssociation:'operator-manifest-only'});
   }
   return serializationCache.get(key);
  });
  const creationLifecycles=(row.creationLifecycleEvidence||[]).map(e=>{
   const key=JSON.stringify(e.snapshots);
   if(!lifecycleCache.has(key)){
    const result=validateCreationLifecycle(e.snapshots.map(relative=>lifecycleSnapshots.get(relative)));
    const issues=result.issues.slice();
    if(result.pluginVersion!==manifest.environment.pluginVersion)issues.push({kind:'manifest-version-mismatch',expected:manifest.environment.pluginVersion,actual:result.pluginVersion});
    const issueCounts={};for(const issue of issues)issueCounts[issue.kind]=(issueCounts[issue.kind]||0)+1;
    lifecycleCache.set(key,{...result,status:issues.length?'review-required':result.status,issues:issues.slice(0,16),issueCount:issues.length,issueCounts,
     inputs:e.snapshots.map((relative,i)=>({step:result.captures[i].step,path:relative,sha256:cache.get(relative).sha256})),
     buildAssociation:'operator-manifest-only'});
   }
   return lifecycleCache.get(key);
  });
  cases.push({...c,status:row.status,observations:row.observations,evidence:files,...(cameraProbes.length?{cameraProbes}:{}),...(textureComparisons.length?{textureComparisons}:{}),...(serializationSequences.length?{serializationSequences}:{}),...(creationLifecycles.length?{creationLifecycles}:{})});
 }
 const evidenceBlockers=cases.flatMap(c=>c.status==='PASS'?(c.cameraProbes||[]).filter(p=>p.status!=='matched-reported-evidence').map(p=>({id:c.id,path:p.path,issues:p.issues})):[]);
 for(const c of cases)if(c.status==='PASS')for(const t of c.textureComparisons||[])if(t.status!=='matched-reported-fields')evidenceBlockers.push({id:c.id,path:t.inspection,lod0:t.lod0,issues:t.issues,issueCount:t.issueCount});
 for(const c of cases)if(c.status==='PASS')for(const s of c.serializationSequences||[])if(s.status!=='matched-reported-sequence')evidenceBlockers.push({id:c.id,profile:s.profile,paths:s.inputs.map(i=>i.path),issues:s.issues});
 for(const c of cases)if(c.status==='PASS')for(const l of c.creationLifecycles||[])if(l.status!=='matched-reported-lifecycle')evidenceBlockers.push({id:c.id,kind:'creation-lifecycle',paths:l.inputs.map(i=>i.path),issues:l.issues,issueCount:l.issueCount});
 let runtimeLodChunkMatrix;
 if(manifest.runtimeLodChunkEvidence!==undefined){
  const reviewed=reviewChunkMatrix(manifest.runtimeLodChunkEvidence,base,manifest.environment.buildSha,cache,totalBytes);
  runtimeLodChunkMatrix=reviewed.matrix;totalBytes=reviewed.totalBytes;
  if(runtimeLodChunkMatrix.issues.length)evidenceBlockers.push({kind:'runtime-lod-chunk-matrix',issues:runtimeLodChunkMatrix.issues});
 }
 const complete=totals.PASS===catalog.cases.length&&!evidenceBlockers.length;
 return {schema:'cocos-splines-lod-qa-review-v1',environment:manifest.environment,scope:'PBR LOD checklist only',status:complete?'reported-pass-review-required':'incomplete-or-failed',
  totals,groups,uniqueEvidenceFiles:cache.size,evidenceBytes:totalBytes,cases,evidenceBlockers,...(runtimeLodChunkMatrix?{runtimeLodChunkMatrix}:{}),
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
