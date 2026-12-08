'use strict';
// Unified offline evidence gate. Replays raw reports, never accepts a
// precomputed review summary as evidence. Not a native certificate.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const matrix=require('./review-frozen-frame-matrix.cjs');
const readback=require('./review-frozen-frame-readback.cjs');
const rejection=require('./review-frozen-frame-rejection.cjs');
const SCHEMA='cocos-splines/frozen-frame-unified-evidence/v1';
const ENV=matrix.ENV;
const GROUPS=['positive','identity','hierarchy','rejection'];
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const str=(v,max=256)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const validPath=s=>str(s,512)&&!path.isAbsolute(s)&&!s.includes('\\')&&!s.includes(':')&&s.split('/').every(x=>x&&x!=='.'&&x!=='..');
const templates=()=>({positive:matrix.template(),identity:{...readback.template(),profile:'identity'},
 hierarchy:{...readback.template(),profile:'hierarchy'},rejection:rejection.template()});
const sizes={positive:24,identity:8,hierarchy:8,rejection:28};
function template(){
 return {schema:SCHEMA,buildSha:'',environment:Object.fromEntries(ENV.map(k=>[k,''])),
  repeats:3,readbackSamples:17,settleFrames:8,timeoutFrames:120,modelAllowance:.001,
  executionScope:'operator-reported-independent-play',
  groups:Object.fromEntries(GROUPS.map(k=>[k,[]]))};
}
function review(m,read){
 check(m&&m.schema===SCHEMA&&sha(m.buildSha)&&m.environment&&ENV.every(k=>str(m.environment[k]))&&
  Number.isInteger(m.repeats)&&m.repeats>=3&&m.repeats<=5&&
  m.readbackSamples===17&&m.settleFrames===8&&m.timeoutFrames===120&&m.modelAllowance===.001&&
  m.executionScope==='operator-reported-independent-play'&&m.groups&&
  Object.keys(m.groups).length===GROUPS.length&&GROUPS.every(k=>Array.isArray(m.groups[k])&&m.groups[k].length<=sizes[k]*5)&&
  typeof read==='function','Invalid unified evidence manifest or acceptance settings.');
 const ts=templates(),paths=new Set(),hashes=new Set(),issues=[],groups={};let bytes=0;
 for(const name of GROUPS){
  const files=m.groups[name],manifest={...ts[name],buildSha:m.buildSha,environment:{...m.environment},
    repeats:m.repeats,runs:files};
  if(name==='identity'||name==='hierarchy')Object.assign(manifest,{samples:m.readbackSamples,
    settleFrames:m.settleFrames,timeoutFrames:m.timeoutFrames,modelAllowance:m.modelAllowance});
  const readRaw=file=>{
   check(validPath(file)&&!paths.has(file),'Invalid or reused evidence path across groups.');paths.add(file);
   const raw=read(file);check(typeof raw==='string'&&Buffer.byteLength(raw)>0&&Buffer.byteLength(raw)<=512*1024,'Invalid evidence size.');
   bytes+=Buffer.byteLength(raw);check(bytes<=64*1024*1024,'Unified evidence exceeds 64 MiB.');
   const hash=digest(raw);check(!hashes.has(hash),'Duplicate evidence bytes across groups.');hashes.add(hash);
   // Require current v2 readback matrices for BOTH profiles; legacy
   // identity records may be reviewed separately but cannot satisfy gate.
   if(name==='identity'||name==='hierarchy'){
    const record=readback.parse(raw);
    if(record.schema!=='cocos-splines/frozen-frame-readback/v2')
     issues.push(name+'/'+file+': legacy readback lacks matrix evidence.');
   }
   // Session blobs are not fixture reports. The matrix reviewer also
   // checks schema; these cannot be replayed as independent runs.
   if(name==='positive'){
    const record=matrix.parseRun(raw);
    check(record.schema==='cocos-splines/frozen-frame-fixture-run/v1','Expected standalone fixture report, not session or summary.');
   }
   return raw;
  };
  const result=name==='positive'?matrix.reviewMatrix(manifest,readRaw):
    name==='rejection'?rejection.review(manifest,readRaw):readback.review(manifest,readRaw);
  check(result.nativeCertified===false&&Array.isArray(result.issues)&&Array.isArray(result.cells)&&
    result.cells.length===sizes[name],'Unexpected reviewer result.');
  issues.push(...result.issues.map(x=>name+': '+x));
  groups[name]={status:result.status,requiredRuns:sizes[name]*m.repeats,suppliedRuns:files.length,
    matchedRuns:result.cells.reduce((sum,c)=>sum+c.matched,0),cells:result.cells};
 }
 return {schema:'cocos-splines/frozen-frame-unified-evidence-result/v1',buildSha:m.buildSha,
  environment:{...m.environment},executionScope:m.executionScope,requiredRuns:68*m.repeats,
  suppliedRuns:paths.size,matchedRuns:Object.values(groups).reduce((sum,g)=>sum+g.matchedRuns,0),
  status:issues.length?'incomplete-or-inconsistent':'ready-for-manual-review',
  nativeCertified:false,continuousBound:false,runtimeAuthority:'orbit-sphere',admissionRelaxationAllowed:false,
  groups,issues,limitations:'Raw report consistency only. Operator-reported independent Play scope is not attested; extracted session records cannot be distinguished by hashes alone. No continuous native arithmetic, interpolation or deferred destruction proof. Manual native review remains mandatory.'};
}
function readBounded(file,max){
 const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=max,'Expected bounded regular file.');
 const b=fs.readFileSync(file);check(b.length>0&&b.length<=max,'File size changed.');return b.toString('utf8');
}
module.exports={template,review,GROUPS,ENV};
if(require.main===module){
 try{
  const [cmd,file]=process.argv.slice(2);
  if(cmd==='template')console.log(JSON.stringify(template(),null,2));
  else if(cmd==='review'&&file){
   const manifest=JSON.parse(readBounded(file,256*1024)),base=fs.realpathSync(path.dirname(path.resolve(file)));
   const result=review(manifest,relative=>{
    check(validPath(relative),'Invalid evidence path.');
    let p=base;for(const part of relative.split('/')){p=path.join(p,part);check(!fs.lstatSync(p).isSymbolicLink(),'Rejected evidence symlink.');}
    return readBounded(p,512*1024);
   });
   console.log(JSON.stringify(result,null,2));if(result.issues.length)process.exitCode=2;
  }else throw Error('Usage: node review-frozen-frame-unified.cjs template | review manifest.json');
 }catch(e){console.error(String(e));process.exitCode=1;}
}
