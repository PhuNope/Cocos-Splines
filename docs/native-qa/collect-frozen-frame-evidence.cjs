'use strict';
// Deterministic operator capture plan and original-log intake. Does not
// execute Creator or attest that different files came from separate Plays.
const fs=require('node:fs'),path=require('node:path');
const gate=require('./review-frozen-frame-unified.cjs');
const matrix=require('./review-frozen-frame-matrix.cjs');
const readback=require('./review-frozen-frame-readback.cjs');
const rejection=require('./review-frozen-frame-rejection.cjs');
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const specs={positive:matrix.CELLS,identity:readback.CELLS,hierarchy:readback.CELLS,rejection:rejection.CELLS};
const prefixes={positive:'[CocosSplinesFrozenFrameFixture]',identity:'[CocosSplinesFrozenFrameReadback]',
 hierarchy:'[CocosSplinesFrozenFrameReadback]',rejection:'[CocosSplinesFrozenFrameRejection]'};
const allPrefixes=[...new Set(Object.values(prefixes))];
function plan(config){
 // Reuse the gate's exact configuration validation; this is an empty
 // evidence manifest, not a second set of acceptance rules.
 check(config&&config.groups&&gate.GROUPS.every(k=>Array.isArray(config.groups[k])&&config.groups[k].length===0),
  'Capture plan requires an empty unified template.');
 gate.review(config,()=>{throw Error('Unexpected evidence read.');});
 const steps=[];
 for(let repeat=1;repeat<=config.repeats;repeat++)for(const group of gate.GROUPS)for(const cell of specs[group]){
  const [id,shape,dir]=cell.split('/'),capsule=shape==='capsule',reverse=dir==='reverse';
  const label=group+'-'+id+'-'+shape+'-'+dir+'-r'+repeat;
  const runLabel=group==='positive'?label+'-'+shape+'-'+dir:label;
  const inspector={buildSha:config.buildSha,runLabel:label,autoStart:true,capsule,reverse};
  let component;
  if(group==='positive'){
   component='CocosSplinesNativeFrozenFrameFixture';Object.assign(inspector,{caseId:id,warmupFrames:8,timeoutFrames:120});
  }else if(group==='rejection'){
   component='CocosSplinesNativeFrozenFrameRejection';Object.assign(inspector,{caseId:id,settleFrames:8,timeoutFrames:120});
  }else{
   component='CocosSplinesNativeFrozenFrameReadback';Object.assign(inspector,{curved:id==='curved',hierarchy:group==='hierarchy',
    samples:config.readbackSamples,settleFrames:config.settleFrames,timeoutFrames:config.timeoutFrames,modelAllowance:config.modelAllowance});
  }
  steps.push({index:steps.length+1,repeat,group,cell,component,inspector,expectedRunLabel:runLabel,
   file:'captures/'+label+'.log'});
 }
 return steps;
}
function inspectLog(raw,step,buildSha){
 check(typeof raw==='string'&&Buffer.byteLength(raw)>0&&Buffer.byteLength(raw)<=512*1024,'Invalid bounded capture log.');
 // Only original console text with one completion marker; raw JSON
 // summaries and matrix runner logs are deliberately not accepted here.
 check(!raw.includes('[CocosSplinesFrozenFrameMatrix]'),'Same-session matrix log is screening-only.');
 const lines=raw.split(/\r?\n/),matches=lines.filter(l=>allPrefixes.some(p=>l.includes(p)));
 check(matches.length===1&&matches[0].includes(prefixes[step.group]),'Expected exactly one planned completion marker.');
 const line=matches[0],prefix=prefixes[step.group],r=JSON.parse(line.slice(line.indexOf(prefix)+prefix.length).trim());
 check(r&&r.buildSha===buildSha&&r.runLabel===step.expectedRunLabel,'Capture build or run label mismatch.');
 const [id,shape,dir]=step.cell.split('/');
 check(r.capsule===(shape==='capsule')&&r.direction===(dir==='forward'?1:-1),'Capture collider or direction mismatch.');
 if(step.group==='positive'||step.group==='rejection'){
  const schema=step.group==='positive'?'cocos-splines/frozen-frame-fixture-run/v1':'cocos-splines/frozen-frame-rejection/v1';
  check(r.schema===schema&&r.caseId===id,'Capture case or schema mismatch.');
 }else check(r.schema==='cocos-splines/frozen-frame-readback/v2'&&r.profile===step.group&&r.curved===(id==='curved'),
   'Capture readback profile or schema mismatch.');
 return r;
}
function collect(config,read){
 check(typeof read==='function','Expected capture reader.');
 const steps=plan(config),manifest={...config,groups:Object.fromEntries(gate.GROUPS.map(k=>[k,[]]))};
 const missing=[],received=[],raws=new Map();let bytes=0;
 for(const step of steps){
  const raw=read(step.file);
  if(raw===null){missing.push(step);continue;}
  const r=inspectLog(raw,step,config.buildSha);
  bytes+=Buffer.byteLength(raw);check(bytes<=64*1024*1024,'Capture intake exceeds 64 MiB.');
  raws.set(step.file,raw);
  manifest.groups[step.group].push(step.file);
  received.push({index:step.index,file:step.file,reportedStatus:r.status});
 }
 // Replay all present original logs, including blocked/canceled ones.
 const review=gate.review(manifest,file=>raws.get(file));
 return {manifest,review,received,missing,next:missing[0]??null};
}
function readBounded(file,max){
 const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=max,'Expected bounded regular file: '+file);
 const b=fs.readFileSync(file);check(b.length>0&&b.length<=max,'File size changed.');return b.toString('utf8');
}
module.exports={plan,inspectLog,collect};
if(require.main===module){
 try{
  const [cmd,file]=process.argv.slice(2);
  check(['plan','collect'].includes(cmd)&&file,'Usage: node collect-frozen-frame-evidence.cjs plan|collect native-evidence-config.json');
  const config=JSON.parse(readBounded(file,256*1024)),steps=plan(config);
  if(cmd==='plan')console.log(JSON.stringify({schema:'cocos-splines/frozen-frame-capture-plan/v1',
   buildSha:config.buildSha,executionScope:config.executionScope,steps},null,2));
  else{
   const base=fs.realpathSync(path.dirname(path.resolve(file))),dir=path.join(base,'captures');
   let names=[];try{
    check(fs.lstatSync(dir).isDirectory(),'Capture directory must be a real directory.');
    names=fs.readdirSync(dir);
   }catch(e){if(e.code!=='ENOENT')throw e;}
   const allowed=new Set(steps.map(s=>path.basename(s.file)));
   // Unexpected logs are never silently ignored (e.g. a failed retry).
   for(const name of names)check(allowed.has(name),'Unexpected capture file: '+name);
   const present=new Set(names),result=collect(config,relative=>present.has(path.basename(relative))?
    readBounded(path.join(base,relative),512*1024):null);
   // Output a gate-compatible manifest only; keep log originals in place.
   console.log(JSON.stringify(result.manifest,null,2));
   console.error(JSON.stringify({received:result.received.length,missing:result.missing.length,
    next:result.next,status:result.review.status,issues:result.review.issues},null,2));
   if(result.review.issues.length)process.exitCode=2;
  }
 }catch(e){console.error(String(e));process.exitCode=1;}
}
