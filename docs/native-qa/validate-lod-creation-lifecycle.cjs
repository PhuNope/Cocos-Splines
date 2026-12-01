'use strict';
const fs=require('node:fs');
const {validateSnapshot,compareSnapshots}=require('./compare-lod-serialization.cjs');
const PREFIX='[CocosSplinesLodCreationLifecycle] ',MAX_BYTES=2*1024*1024;
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const id=v=>typeof v==='string'&&v.length>0&&v.length<=160;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const count=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
function parseLifecycle(text){
 check(typeof text==='string'&&Buffer.byteLength(text)<=MAX_BYTES,'Lifecycle report exceeds 2 MiB.');
 const raw=text.trim();if(raw.startsWith('{'))return JSON.parse(raw);
 const lines=raw.split(/\r?\n/).filter(l=>l.includes(PREFIX));
 check(lines.length===1,'Expected one creation lifecycle Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(PREFIX)+PREFIX.length));
}
function validateLifecycle(r){
 check(r?.version===1&&r.mode==='lod-creation-lifecycle-snapshot'&&r.scope==='scene-inventory-and-top-level-generated-lod'&&r.nativeAcceptance==='NOT_CERTIFIED'&&['captured','limited','incomplete'].includes(r.status)&&Array.isArray(r.limitations)&&r.limitations.length<=8&&r.limitations.every(v=>typeof v==='string'&&v.length<=512)&&Array.isArray(r.roots)&&r.roots.length<=256,'Invalid lifecycle capture.');
 check(r.status!=='incomplete','Incomplete Scene scan cannot establish lifecycle evidence.');
 check(id(r.sceneUuid)&&hex(r.sceneFingerprint)&&count(r.visitedNodes,1,10000)&&count(r.visitedComponents,0,20000)&&(r.status==='captured'?r.limitations.length===0:r.limitations.length>0),'Invalid Scene inventory.');
 const seen=new Set();let nodes=1;
 for(const root of r.roots){
  check(id(root?.uuid)&&root.uuid!==r.sceneUuid&&!seen.has(root.uuid)&&hex(root.fingerprint)&&count(root.nodes,1,10000),'Invalid or duplicate top-level root.');
  seen.add(root.uuid);nodes+=root.nodes;
  if(root.lod!==null){
   validateSnapshot(root.lod);
   check(root.lod.sceneUuid===r.sceneUuid&&root.lod.rootUuid===root.uuid,'LOD snapshot identity differs from inventory.');
   if(r.status==='captured')check(root.lod.status==='captured','Incomplete LOD snapshot in captured inventory.');
  }
 }
 check(nodes===r.visitedNodes,'Scene inventory node total disagrees.');
 return r;
}
function validateCreationLifecycle(snapshots){
 check(Array.isArray(snapshots)&&snapshots.length===4,'Expected Before, Created, Undo and Redo captures.');
 const rows=snapshots.map(validateLifecycle),[before,created,undo,redo]=rows,steps=['before','created','undo','redo'],issues=[];
 check(id(before.pluginVersion)&&rows.every(r=>r.sceneUuid===before.sceneUuid&&r.pluginVersion===before.pluginVersion),'Scene UUID or plugin version differs.');
 let previous=-Infinity;
 const captures=rows.map((r,i)=>{
  const time=Date.parse(r.capturedAt);
  check(typeof r.capturedAt==='string'&&Number.isFinite(time)&&new Date(time).toISOString()===r.capturedAt&&time>previous,'Capture timestamps must be strictly increasing ISO UTC values.');
  previous=time;if(r.status==='limited')issues.push({kind:'limited-capture',step:steps[i],limitations:r.limitations});
  return {step:steps[i],capturedAt:r.capturedAt,roots:r.roots.length,nodes:r.visitedNodes};
 });
 const old=new Set(before.roots.map(r=>r.uuid)),added=created.roots.filter(r=>!old.has(r.uuid));
 const target=added.length===1?added[0]:null;
 if(!target)issues.push({kind:'expected-one-new-root',actual:added.map(r=>r.uuid)});
 else if(target.lod?.status!=='captured'||target.lod.baselineStatus!=='matched')issues.push({kind:'created-root-not-verified-structure',rootUuid:target.uuid});
 function inventory(from,to,exclude,kind){
  const a=from.roots.filter(r=>r.uuid!==exclude),b=to.roots.filter(r=>r.uuid!==exclude);
  if(from.sceneFingerprint!==to.sceneFingerprint)issues.push({kind,field:'sceneFingerprint'});
  if(JSON.stringify(a.map(r=>r.uuid))!==JSON.stringify(b.map(r=>r.uuid)))issues.push({kind,field:'root-order-or-membership'});
  const right=new Map(b.map(r=>[r.uuid,r]));
  for(const r of a){
   const other=right.get(r.uuid);if(!other)continue;
   if(r.fingerprint!==other.fingerprint||r.nodes!==other.nodes)issues.push({kind,rootUuid:r.uuid,field:'inventory'});
   if(r.lod===null&&other.lod===null)continue;
   if(r.lod?.status!=='captured'||other.lod?.status!=='captured'){issues.push({kind,rootUuid:r.uuid,field:'lod-snapshot-unavailable'});continue;}
   const diff=compareSnapshots(r.lod,other.lod);
   if(diff.status!=='unchanged-reported-fields')issues.push({kind,rootUuid:r.uuid,field:'lod',changed:diff.changed});
  }
 }
 inventory(before,created,target?.uuid,'creation-collateral-drift');
 inventory(before,undo,undefined,'undo-drift');
 inventory(created,redo,undefined,'redo-drift');
 if(target&&undo.roots.some(r=>r.uuid===target.uuid))issues.push({kind:'root-still-present-after-undo',rootUuid:target.uuid});
 if(target&&!redo.roots.some(r=>r.uuid===target.uuid))issues.push({kind:'root-missing-after-redo',rootUuid:target.uuid});
 return {schema:'cocos-splines-lod-creation-lifecycle-review-v1',status:issues.length?'review-required':'matched-reported-lifecycle',
  sceneUuid:before.sceneUuid,pluginVersion:before.pluginVersion,createdRootUuid:target?.uuid??null,captures,issues,nativeAcceptance:'NOT_CERTIFIED',
  scope:'reported top-level root inventory and generated LOD fingerprints only; not actual history execution, arbitrary component properties or GPU proof'};
}
function read(file){const st=fs.lstatSync(file);check(st.isFile()&&st.size<=MAX_BYTES,'Expected bounded regular lifecycle report.');return parseLifecycle(fs.readFileSync(file,'utf8'));}
if(require.main===module)try{
 check(process.argv.length===6,'Usage: validate-lod-creation-lifecycle.cjs before.json created.json undo.json redo.json');
 const result=validateCreationLifecycle(process.argv.slice(2).map(read));
 console.log(JSON.stringify(result,null,2));process.exitCode=result.status==='matched-reported-lifecycle'?0:1;
}catch(e){console.error(String(e?.message||e));process.exitCode=2;}
module.exports={parseLifecycle,validateLifecycle,validateCreationLifecycle};
