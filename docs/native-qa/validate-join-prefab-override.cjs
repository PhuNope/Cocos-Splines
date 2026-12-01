'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {parseSnapshot,validateSnapshot}=require('./validate-join-qa.cjs');
const MAX=262144,STEPS=['baseline','overridden','reopened','reverted','reopened-reverted'];
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const id=v=>typeof v==='string'&&v.length>0&&v.length<=160;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
function validateManifest(m){
 check(m?.schema==='cocos-splines-join-prefab-position-override-v1'&&/^[a-f0-9]{40}$/i.test(m.buildSha||'')&&m.creatorVersion==='3.8.8'&&id(m.prefabAssetUuid)&&[m.originalUuid,m.instanceUuid,m.controlUuid].every(id)&&new Set([m.originalUuid,m.instanceUuid,m.controlUuid]).size===3&&vector(m.overridePosition,3),'Invalid Prefab override manifest.');
}
function extended(r){
 validateSnapshot(r);
 for(const s of r.splines)check(hex(s.topologyHash)&&Array.isArray(s.placement)&&s.placement.length===3&&vector(s.placement[0],3)&&vector(s.placement[1],4)&&vector(s.placement[2],3)&&hash(s.placement)===s.placementHash,'Missing or inconsistent extended placement evidence.');
 return r;
}
function reviewPrefabOverride(m,captures){
 validateManifest(m);
 check(Array.isArray(captures)&&captures.length===5,'Expected five ordered override captures.');
 const rows=captures.map(extended),baseline=rows[0],issues=[];
 check(rows.every((r,i)=>r.sceneUuid===baseline.sceneUuid&&r.pluginVersion===baseline.pluginVersion&&(!i||Date.parse(r.capturedAt)>Date.parse(rows[i-1].capturedAt))),'Scene/version mismatch or non-increasing timestamps.');
 const base=new Map(baseline.splines.map(s=>[s.uuid,s]));
 const original=base.get(m.originalUuid),target=base.get(m.instanceUuid),control=base.get(m.controlUuid);
 check(original&&target&&control,'Missing baseline original, target or control spline.');
 const near=(a,b)=>Math.abs(a-b)<=1e-5+1e-7*Math.max(Math.abs(a),Math.abs(b));
 const sameVector=(a,b)=>a.every((v,i)=>near(v,b[i]));
 check(!sameVector(target.placement[0],m.overridePosition),'Override position must differ from baseline beyond tolerance.');
 for(const s of [original,target,control])if(s.knots<4||s.closed||s.reversed||!s.independentBroken||s.contentHash!==original.contentHash||s.knots!==original.knots)
  issues.push({step:'baseline',kind:'instance-content-or-shape',uuid:s.uuid});
 const fields=['parentUuid','knots','closed','reversed','independentBroken','contentHash','topologyHash'];
 for(let i=1;i<rows.length;i++){
  const r=rows[i],step=STEPS[i],live=new Map(r.splines.map(s=>[s.uuid,s]));
  if(r.junctionHash!==baseline.junctionHash)issues.push({step,kind:'junction-drift'});
  for(const [uuid,b] of base){
   const s=live.get(uuid);
   if(!s){issues.push({step,kind:'missing-spline',uuid});continue;}
   for(const field of fields)if(s[field]!==b[field])issues.push({step,kind:'content-or-topology-drift',uuid,field});
   if(uuid!==m.instanceUuid){
    for(const field of ['placementHash','identityHash'])if(s[field]!==b[field])issues.push({step,kind:'collateral-drift',uuid,field});
    continue;
   }
   const position=i<=2?m.overridePosition:b.placement[0];
   if(!sameVector(s.placement[0],position))issues.push({step,kind:'target-position-mismatch',uuid});
   if(!sameVector(s.placement[1],b.placement[1])||!sameVector(s.placement[2],b.placement[2]))issues.push({step,kind:'target-rotation-scale-drift',uuid});
   // Exact hash comparison across the Save/Reopen boundary; restored
   // identity must also match the original baseline snapshot.
   const prior=i===2?rows[1].splines.find(x=>x.uuid===uuid):i>=3?b:null;
   if(prior)for(const field of ['placementHash','identityHash'])if(s[field]!==prior[field])issues.push({step,kind:'persistence-or-revert-drift',uuid,field});
  }
  for(const uuid of live.keys())if(!base.has(uuid))issues.push({step,kind:'unexpected-spline',uuid});
 }
 return {schema:'cocos-splines-join-prefab-position-override-review-v1',status:issues.length?'review-required':'matched-reported-override-sequence',buildSha:m.buildSha,creatorVersion:m.creatorVersion,prefabAssetUuid:m.prefabAssetUuid,sceneUuid:baseline.sceneUuid,pluginVersion:baseline.pluginVersion,originalUuid:m.originalUuid,instanceUuid:m.instanceUuid,controlUuid:m.controlUuid,captures:rows.map((r,i)=>({step:STEPS[i],capturedAt:r.capturedAt})),issues,nativeAcceptance:'NOT_CERTIFIED',scope:'root local position override and scoped spline/Junction snapshot persistence; asset identity and native actions are operator assertions'};
}
function read(file){
 const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=MAX,'Expected bounded regular evidence file.');
 const bytes=fs.readFileSync(file);check(bytes.length===st.size,'Evidence changed during read.');return bytes;
}
function main(args){
 check(args.length===1,'Usage: validate-join-prefab-override.cjs manifest.json');
 const manifestPath=path.resolve(args[0]),root=fs.realpathSync(path.dirname(manifestPath));
 const m=JSON.parse(read(manifestPath).toString('utf8'));validateManifest(m);
 check(m.snapshots&&Object.keys(m.snapshots).length===5,'Expected five named snapshot paths.');
 const inputs=[],seen=new Set(),paths=new Set();
 const captures=STEPS.map(step=>{
  const file=m.snapshots[step];
  check(typeof file==='string'&&file.length<=512&&!path.isAbsolute(file)&&!file.includes('\\')&&file.split('/').every(s=>s&&s!=='.'&&s!=='..'),'Use bounded relative snapshot paths.');
  const full=path.resolve(root,file);
  check(fs.realpathSync(full)===full&&!paths.has(full),'Symlink or duplicate evidence path.');paths.add(full);
  const bytes=read(full),sha256=crypto.createHash('sha256').update(bytes).digest('hex');
  check(!seen.has(sha256),'Duplicate evidence bytes.');seen.add(sha256);inputs.push({step,file,sha256});
  return parseSnapshot(bytes.toString('utf8'));
 });
 const result={...reviewPrefabOverride(m,captures),inputs};console.log(JSON.stringify(result,null,2));return result.status==='matched-reported-override-sequence'?0:1;
}
if(require.main===module)try{process.exitCode=main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=2;}
module.exports={reviewPrefabOverride};
