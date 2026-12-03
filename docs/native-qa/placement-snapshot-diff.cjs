'use strict';
// Compare historical planned placement snapshots; candidate indexes are not persistent identities.
const fs=require('node:fs'),crypto=require('node:crypto');
const {parseCsv,parseEvidence,summarize}=require('./population-qa-acceptance.cjs');
const EPS=1e-5;
const check=(ok,message)=>{if(!ok)throw Error(message);};
function loadSnapshot(file){
 const json=file.endsWith('.json'),csv=file.endsWith('.csv');
 check(json||csv,'Snapshot must be .json or .csv');
 const max=json?1024*1024:512*1024,stat=fs.lstatSync(file);
 check(stat.isFile()&&stat.size>0&&stat.size<=max,'Expected bounded regular snapshot file');
 const bytes=fs.readFileSync(file);check(bytes.length>0&&bytes.length<=max,'Snapshot size changed');
 const text=bytes.toString('utf8');
 const v=json?parseEvidence(text):{rows:parseCsv(text),mode:null,stages:null,capture:null};
 return {...v,summary:summarize(v.rows),format:json?'json':'csv',sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
}
function delta(a,b){return {before:a,after:b,delta:b-a};}
function slotDiff(a,b){
 const x=new Map(a.map(r=>[r.slot,r.accepted])),y=new Map(b.map(r=>[r.slot,r.accepted]));
 return [...new Set([...x.keys(),...y.keys()])].sort((a,b)=>a-b).map(slot=>({slot,...delta(x.get(slot)||0,y.get(slot)||0)}));
}
function stageDiff(a,b){
 if(a.mode!=='graph'||b.mode!=='graph')return {comparable:false,orderChanged:null,changes:[]};
 const x=new Map(a.stages.map(r=>[r[0],r])),y=new Map(b.stages.map(r=>[r[0],r]));
 const commonA=a.stages.filter(r=>y.has(r[0])).map(r=>r[0]),commonB=b.stages.filter(r=>x.has(r[0])).map(r=>r[0]);
 const changes=[];
 for(const id of new Set([...x.keys(),...y.keys()])){
  const p=x.get(id),q=y.get(id);
  if(!p||!q)changes.push({id,kind:p?'removed':'added',before:p??null,after:q??null});
  else if(p.slice(1).some((n,i)=>n!==q[i+1]))changes.push({id,kind:'changed',input:delta(p[1],q[1]),output:delta(p[2],q[2]),rejected:delta(p[3],q[3])});
 }
 return {comparable:true,orderChanged:JSON.stringify(commonA)!==JSON.stringify(commonB),changes};
}
function compareSnapshots(before,after,{tolerance=EPS,allowDifferentNode=false}={}){
 check(Number.isFinite(tolerance)&&tolerance>=0&&tolerance<=1,'Tolerance must be finite and within 0–1');
 check(typeof allowDifferentNode==='boolean','Invalid node comparison option');
 const a=before.capture,b=after.capture,warnings=[];
 if(!a||!b)warnings.push('CSV has no capture metadata; source identity and build cannot be checked.');
 if(a&&b){
  check(a.nodeUuid===b.nodeUuid||allowDifferentNode,'Different Node UUIDs; explicit --allow-different-node required');
  if(a.nodeUuid!==b.nodeUuid)warnings.push('Different Node UUIDs; index correspondence is only nominal.');
  if(!a.buildSha||!b.buildSha)warnings.push('Build SHA unavailable.');
  else if(a.buildSha!==b.buildSha)warnings.push('Different build SHAs.');
  if(a.pluginVersion!==b.pluginVersion)warnings.push('Different plugin versions.');
  if(a.capturedAt>b.capturedAt)warnings.push('After capture predates before capture.');
 }
 const x=new Map(before.rows.map(r=>[r.index,r])),y=new Map(after.rows.map(r=>[r.index,r]));
 const counts={added:0,removed:0,changed:0,unchanged:0,newlyAccepted:0,newlyRejected:0,reasonChanged:0,prefabSlotChanged:0,positionChanged:0,progressChanged:0,radiusChanged:0};
 const changes=[],transitions=new Map();let maxPositionDistance=0,maxProgressDelta=0,maxRadiusDelta=0;
 for(const index of [...new Set([...x.keys(),...y.keys()])].sort((a,b)=>a-b)){
  const p=x.get(index),q=y.get(index);
  if(!p||!q){const kind=p?'removed':'added';counts[kind]++;changes.push({index,kind,before:p??null,after:q??null});continue;}
  const fields=[];
  const positionDistance=Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z),progressDelta=q.progress-p.progress,radiusDelta=q.radius-p.radius;
  maxPositionDistance=Math.max(maxPositionDistance,positionDistance);
  maxProgressDelta=Math.max(maxProgressDelta,Math.abs(progressDelta));maxRadiusDelta=Math.max(maxRadiusDelta,Math.abs(radiusDelta));
  const mark=(field,key)=>{fields.push(field);counts[key]++;};
  if(p.reason!==q.reason){
   mark('reason','reasonChanged');
   const key=p.reason+'>'+q.reason;transitions.set(key,(transitions.get(key)||0)+1);
   if(q.reason==='accepted')counts.newlyAccepted++;
   if(p.reason==='accepted')counts.newlyRejected++;
  }
  // Null-to-slot transitions belong to acceptance, not reassignment between accepted prefabs.
  if(p.slot!==null&&q.slot!==null&&p.slot!==q.slot)mark('prefabSlot','prefabSlotChanged');
  if(positionDistance>tolerance)mark('position','positionChanged');
  if(Math.abs(progressDelta)>tolerance)mark('progress','progressChanged');
  if(Math.abs(radiusDelta)>tolerance)mark('radius','radiusChanged');
  if(fields.length){counts.changed++;changes.push({index,kind:'changed',fields,before:p,after:q,positionDistance,progressDelta,radiusDelta});}
  else counts.unchanged++;
 }
 const s=before.summary,t=after.summary,stages=stageDiff(before,after);
 const modeChanged=before.mode!==null&&after.mode!==null&&before.mode!==after.mode;
 const totals=Object.fromEntries(['total','accepted','rejected'].map(k=>[k,delta(s[k],t[k])]));
 const byReason=Object.fromEntries(Object.keys(s.byReason).map(k=>[k,delta(s.byReason[k],t.byReason[k])]));
 const prefabVariants=slotDiff(s.prefabVariants,t.prefabVariants);
 const different=!!(changes.length||modeChanged||stages.orderChanged||stages.changes.length);
 return {schema:'cocos-splines/placement-snapshot-diff/v1',status:different?'changed':'no-detected-change',nativeAcceptance:'NOT_CERTIFIED',
  matching:'candidate-index-only',tolerance,modeChanged,warnings,
  before:{format:before.format,sha256:before.sha256,mode:before.mode,capture:a},
  after:{format:after.format,sha256:after.sha256,mode:after.mode,capture:b},
  counts,totals,byReason,prefabVariants,reasonTransitions:[...transitions].map(([key,count])=>{const [from,to]=key.split('>');return {from,to,count};}).sort((a,b)=>a.from<b.from?-1:a.from>b.from?1:a.to<b.to?-1:a.to>b.to?1:0),
  maxima:{positionDistance:maxPositionDistance,progressDelta:maxProgressDelta,radiusDelta:maxRadiusDelta},stages,changes};
}
function cli(args){
 const [before,after,out,...flags]=args;
 check(before&&after&&out,'Usage: node placement-snapshot-diff.cjs before.csv|json after.csv|json report.json [--tolerance N] [--allow-different-node]');
 const options={},seen=new Set();
 for(let i=0;i<flags.length;i++){
  const flag=flags[i];check(!seen.has(flag),'Duplicate flag: '+flag);seen.add(flag);
  if(flag==='--allow-different-node')options.allowDifferentNode=true;
  else if(flag==='--tolerance'){
   const v=flags[++i];check(typeof v==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v),'Invalid tolerance');options.tolerance=Number(v);
  }else throw Error('Unknown flag: '+flag);
 }
 const report=compareSnapshots(loadSnapshot(before),loadSnapshot(after),options);
 fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log(report.status+'; '+report.nativeAcceptance);
 return report.status==='changed'?1:0;
}
if(require.main===module){try{process.exitCode=cli(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=2;}}
module.exports={loadSnapshot,compareSnapshots};
