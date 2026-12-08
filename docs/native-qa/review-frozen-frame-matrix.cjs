'use strict';
// Review operator-reported fixture runs. Never certify native execution.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {checkReport,inspectErrorMeasurement,IDS}=require('./review-frozen-frame.cjs');
const SCHEMA='cocos-splines/frozen-frame-matrix/v1';
const RUN='cocos-splines/frozen-frame-fixture-run/v1';
const ENV=['creator','gizmos','target','physicsBackend','os','device','scene','operator'];
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const str=(v,max=256)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<=1e-8;
const cell=(id,capsule,dir)=>id+'/'+(capsule?'capsule':'box')+'/'+(dir===1?'forward':'reverse');
const CELLS=IDS.flatMap(id=>[false,true].flatMap(c=>[1,-1].map(dir=>cell(id,c,dir))));
function template(){
 return {schema:SCHEMA,buildSha:'',repeats:3,environment:Object.fromEntries(ENV.map(k=>[k,''])),runs:[]};
}
function parseRun(raw){
 const prefix='[CocosSplinesFrozenFrameFixture]';
 const value=raw.trim();
 if(value.startsWith('{'))return JSON.parse(value);
 const lines=value.split(/\r?\n/).filter(l=>l.includes(prefix));
 check(lines.length===1,'Expected exactly one fixture completion record.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(prefix)+prefix.length).trim());
}
function inspectRun(r,buildSha){
 check(r&&r.schema===RUN&&sha(r.buildSha)&&r.buildSha===buildSha&&str(r.runLabel,128)&&
  IDS.includes(r.caseId)&&typeof r.capsule==='boolean'&&[1,-1].includes(r.direction)&&
  ['captured','blocked','canceled'].includes(r.status)&&r.nativeAcceptance==='NOT_CERTIFIED'&&
  integer(r.warmupFrames,2,120)&&integer(r.timeoutFrames,r.warmupFrames+2,600)&&
  integer(r.frames,0,r.timeoutFrames)&&typeof r.ownedOccupantsRemoved==='boolean'&&
  typeof r.reason==='string'&&r.reason.length<=4096,'Invalid fixture identity or lifecycle.');
 const issues=[],expect=(ok,msg)=>{if(!ok)issues.push(msg);};
 const k=r.config,id=r.caseId,dir=r.direction,from=dir===1?.2:.8,to=id==='FF04'?from:from+dir*.2;
 const budget=id==='FF06',hasObstacle=id!=='FF01'&&id!=='FF05',lateral=id==='FF02'||budget;
 check(k&&k.caseId===id&&k.capsule===r.capsule&&k.direction===dir,'Mismatched fixture config.');
 expect(near(k.from,from)&&near(k.to,to)&&k.length===10&&
   k.boxHalf&&k.boxHalf.x===.2&&k.boxHalf.y===.2&&k.boxHalf.z===2&&
   k.capsuleRadius===.2&&k.capsuleCylinderHeight===3.6&&k.gap===.1&&
   k.tolerance===.05&&k.modelAllowance===.001&&
   k.maxPairTests===(budget?0:4096)&&k.maxIntervals===(budget?0:256)&&
   k.unsupportedUp===(id==='FF05'),'Fixture constants mismatch.');
 expect(hasObstacle?!!k.obstacle&&k.obstacle.x===(lateral?1.2:0)&&k.obstacle.y===0&&
   near(k.obstacle.z,(from+to)*5)&&k.obstacle.radius===.2:k.obstacle===null,'Obstacle mismatch.');
 expect(r.ownedOccupantsRemoved,'Owned registry cleanup not observed.');
 const result={cell:cell(id,r.capsule,dir),runLabel:r.runLabel,reportedStatus:r.status,issues,
   work:null,errorMeasurement:null};
 if(r.status!=='captured'){
  check(r.probeJson===null&&str(r.reason,4096),'Blocked/canceled run needs reason and no probe.');
  issues.push(r.status+': '+r.reason);return result;
 }
 check(typeof r.probeJson==='string'&&Buffer.byteLength(r.probeJson)<=128*1024,'Missing bounded embedded probe.');
 expect(r.frames>=r.warmupFrames&&r.reason==='','Capture lifecycle mismatch.');
 const p=JSON.parse(r.probeJson);
 check(p&&p.buildSha===r.buildSha&&p.caseId===id&&p.runLabel===r.runLabel&&p.dir===dir,
  'Probe/cleanup identity mismatch.');
 issues.push(...checkReport(p));
 const measured=inspectErrorMeasurement(p);
 result.errorMeasurement={observedMax:measured.observedMax,sampleCount:measured.sampleCount};
 expect(p.options.errorSamples===17,'Automatic fixture must use 17 error samples.');
 expect(near(p.from,from)&&near(p.to,to)&&p.options.tolerance===k.tolerance&&
  p.options.modelAllowance===k.modelAllowance&&p.options.maxPairTests===k.maxPairTests&&
  p.options.maxIntervals===k.maxIntervals,'Probe options/range mismatch.');
 // Fixed identity scene: actual starting pivot must be on fixture Z axis.
 expect(near(p.before[1],0)&&near(p.before[2],0)&&Math.abs(p.before[3]-from*10)<=1e-5,
  'Unexpected fixture start position.');
 const q=p.before.slice(4),n=Math.hypot(...q);
 expect(Math.abs(n-1)<=1e-5,'Invalid start quaternion norm.');
 if(id!=='FF05')expect(dir===1?Math.abs(q[0])+Math.abs(q[1])+Math.abs(q[2])<=1e-5:
    Math.abs(q[0])+Math.abs(q[2])+Math.abs(q[3])<=1e-5,'Unexpected fixture start orientation.');
 if(id==='FF05')expect(p.shadow.reason==='alignment-settings'&&p.write.reason==='alignment-settings',
    'Unsupported case did not reject expected alignment.');
 result.work={pieces:p.shadow.status==='compared'?p.shadow.pieceCount:null,
   pairTests:p.shadow.status==='compared'?p.shadow.frozen.pairTests:null,
   intervals:p.write.status==='compared'?p.write.intervals:null};
 return result;
}
function reviewMatrix(manifest,read){
 check(manifest&&manifest.schema===SCHEMA&&sha(manifest.buildSha)&&integer(manifest.repeats,2,5)&&
  manifest.environment&&ENV.every(k=>str(manifest.environment[k]))&&Array.isArray(manifest.runs)&&
  manifest.runs.length<=240&&typeof read==='function','Invalid matrix manifest.');
 const seen=new Set(),hashes=new Set(),labels=new Set(),rows=new Map(CELLS.map(k=>[k,[]]));
 let bytes=0;
 for(const file of manifest.runs){
  check(str(file,512)&&!path.isAbsolute(file)&&!file.includes('\\')&&!file.includes(':')&&
   file.split('/').every(x=>x&&x!=='.'&&x!=='..')&&!seen.has(file),'Invalid or duplicate report path.');
  seen.add(file);
  const raw=read(file);check(typeof raw==='string'&&Buffer.byteLength(raw)>0&&Buffer.byteLength(raw)<=256*1024,'Invalid report size.');
  bytes+=Buffer.byteLength(raw);check(bytes<=32*1024*1024,'Matrix exceeds 32 MiB.');
  const digest=hash(raw);check(!hashes.has(digest),'Duplicate report bytes.');hashes.add(digest);
  const row=inspectRun(parseRun(raw),manifest.buildSha);
  const key=row.cell+'/'+row.runLabel;check(!labels.has(key),'Duplicate run label in cell.');labels.add(key);
  rows.get(row.cell).push({...row,file,sha256:digest});
 }
 const issues=[],cells=[];
 const spread=(runs,key)=>{
  const vals=runs.map(r=>r.work?.[key]).filter(Number.isFinite).sort((a,b)=>a-b);
  if(!vals.length)return null;
  const mid=(vals.length-1)/2;
  return {count:vals.length,min:vals[0],median:(vals[Math.floor(mid)]+vals[Math.ceil(mid)])/2,max:vals.at(-1)};
 };
 for(const [id,runs] of rows){
  const matched=runs.filter(r=>r.issues.length===0).length;
  if(runs.length<manifest.repeats)issues.push(id+': insufficient runs '+runs.length+'/'+manifest.repeats);
  for(const r of runs)for(const e of r.issues)issues.push(id+'/'+r.runLabel+': '+e);
  const errorValues=runs.map(r=>r.errorMeasurement?.observedMax).filter(Number.isFinite);
  cells.push({id,runs:runs.length,matched,errorMeasurement:{measuredRuns:errorValues.length,
    sampleCount:runs.reduce((n,r)=>n+(r.errorMeasurement?.sampleCount??0),0),
    observedMax:errorValues.length?Math.max(...errorValues):null},work:{pieces:spread(runs,'pieces'),pairTests:spread(runs,'pairTests'),intervals:spread(runs,'intervals')},reports:runs});
 }
 return {schema:'cocos-splines/frozen-frame-matrix-review/v1',buildSha:manifest.buildSha,
  environment:{...manifest.environment},requiredRepeats:manifest.repeats,requiredRuns:24*manifest.repeats,
  suppliedRuns:manifest.runs.length,matchedRuns:cells.reduce((n,c)=>n+c.matched,0),
  status:issues.length?'incomplete-or-inconsistent':'ready-for-manual-review',nativeCertified:false,issues,cells,
  limitations:'Operator-reported runs, build/environment and cleanup; hashes do not establish independent execution, native interpolation, arithmetic allowance or deferred destruction. No timing claims.'};
}
function readFile(file,max){
 const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=max,'Expected bounded regular file.');
 const data=fs.readFileSync(file);check(data.length>0&&data.length<=max,'File size changed.');return data.toString('utf8');
}
/** One Play session is useful screening, never independent-run acceptance. */
function reviewSession(session,environment){
 check(session&&session.schema==='cocos-splines/frozen-frame-matrix-session/v1'&&
  session.sessionScope==='single-play'&&session.nativeAcceptance==='NOT_CERTIFIED'&&sha(session.buildSha)&&
  str(session.runLabel,64)&&integer(session.repeats,2,5)&&session.expectedRuns===24*session.repeats&&
  ['completed','blocked','canceled'].includes(session.status)&&typeof session.reason==='string'&&
  integer(session.cleanupFrames,2,120)&&integer(session.settledRuns,0,session.expectedRuns)&&
  Array.isArray(session.records)&&session.records.length>=session.settledRuns&&
  session.records.length<=Math.min(session.expectedRuns,session.settledRuns+1),'Invalid session record.');
 const manifest={...template(),buildSha:session.buildSha,repeats:session.repeats,environment,
  runs:session.records.map((_,i)=>'session-'+i+'.json')};
 const result=reviewMatrix(manifest,file=>session.records[Number(file.slice(8,-5))]);
 // Bind records to the repeat-major schedule, including labels. A partial
 // capture may contain at most one unsettled terminal record.
 for(let i=0;i<session.records.length;i++){
  const r=parseRun(session.records[i]),expected=CELLS[i%24],repeat=Math.floor(i/24)+1;
  check(cell(r.caseId,r.capsule,r.direction)===expected&&
   r.runLabel===session.runLabel+'-r'+repeat+'-'+(r.capsule?'capsule':'box')+'-'+
      (r.direction===1?'forward':'reverse'),'Session schedule or label mismatch.');
 }
 if(session.status!=='completed'||session.settledRuns!==session.expectedRuns||
    session.records.length!==session.expectedRuns||session.reason!=='')
  result.issues.push('Session incomplete or cleanup not settled: '+session.status+' '+session.reason);
 return {...result,status:result.issues.length?'incomplete-or-inconsistent':'same-session-screening-matched',
  sessionScope:'single-play',independentRuns:false,nativeCertified:false,
  limitations:result.limitations+' Same-session repeats cannot substitute for independent Play sessions.'};
}
module.exports={template,reviewMatrix,reviewSession,inspectRun,parseRun,CELLS,ENV};
if(require.main===module){
 try{
  const [command,file]=process.argv.slice(2);
  if(command==='template')console.log(JSON.stringify(template(),null,2));
  else if(command==='review'&&file){
   const manifest=JSON.parse(readFile(file,256*1024)),base=fs.realpathSync(path.dirname(path.resolve(file)));
   const result=reviewMatrix(manifest,relative=>{
    let p=base;for(const part of relative.split('/')){p=path.join(p,part);check(!fs.lstatSync(p).isSymbolicLink(),'Rejected evidence symlink.');}
    return readFile(p,256*1024);
   });
   console.log(JSON.stringify(result,null,2));if(result.issues.length)process.exitCode=2;
  }else if(command==='session'&&file&&process.argv[4]){
   const raw=readFile(file,32*1024*1024),prefix='[CocosSplinesFrozenFrameMatrix]';
   const trimmed=raw.trim();
   const lines=trimmed.split(/\r?\n/).filter(l=>l.includes(prefix));
   check(trimmed.startsWith('{')||lines.length===1,'Expected one session report.');
   const session=JSON.parse(trimmed.startsWith('{')?trimmed:lines[0].slice(lines[0].indexOf(prefix)+prefix.length).trim());
   const environment=JSON.parse(readFile(process.argv[4],256*1024));
   const result=reviewSession(session,environment);console.log(JSON.stringify(result,null,2));
   if(result.issues.length)process.exitCode=2;
  }else throw Error('Usage: node review-frozen-frame-matrix.cjs template | review manifest.json | session session.json environment.json');
 }catch(e){console.error(String(e));process.exitCode=1;}
}
