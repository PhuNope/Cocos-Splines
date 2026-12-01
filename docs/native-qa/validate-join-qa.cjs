'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const MAX=262144,PREFIX='[CocosSplinesJoinQa] ';
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const id=v=>typeof v==='string'&&v.length>0&&v.length<=160;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const bool=v=>typeof v==='boolean';
function parseSnapshot(text){
 check(typeof text==='string'&&Buffer.byteLength(text)<=MAX,'Join QA report exceeds 256 KiB.');
 const raw=text.trim();if(raw.startsWith('{'))return JSON.parse(raw);
 const lines=raw.split(/\r?\n/).filter(l=>l.includes(PREFIX));
 check(lines.length===1,'Expected exactly one Join QA Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(PREFIX)+PREFIX.length));
}
function validateSnapshot(r){
 check(r?.schema==='cocos-splines-join-qa-snapshot-v1'&&r.nativeAcceptance==='NOT_CERTIFIED'&&id(r.sceneUuid)&&id(r.pluginVersion)&&hex(r.junctionHash)&&Array.isArray(r.splines)&&r.splines.length<=256,'Invalid Join QA snapshot.');
 const t=Date.parse(r.capturedAt);
 check(typeof r.capturedAt==='string'&&Number.isFinite(t)&&new Date(t).toISOString()===r.capturedAt,'Invalid capture timestamp.');
 const seen=new Set();
 for(const s of r.splines){
  check(id(s?.uuid)&&id(s.parentUuid)&&s.uuid!==s.parentUuid&&s.uuid!==r.sceneUuid&&!seen.has(s.uuid)&&Number.isInteger(s.knots)&&s.knots>=0&&s.knots<=128&&[s.closed,s.reversed,s.independentBroken].every(bool)&&[s.contentHash,s.placementHash,s.identityHash].every(hex),'Invalid or duplicate spline row.');
  seen.add(s.uuid);
 }
 return r;
}
function reviewSequence(snapshots){
 check(Array.isArray(snapshots)&&[4,5].includes(snapshots.length),'Expected Before, Joined, Undo, Redo and optional Prefab instance.');
 const rows=snapshots.map(validateSnapshot),[before,joined,undo,redo,prefab]=rows,issues=[];
 check(rows.every((r,i)=>r.sceneUuid===before.sceneUuid&&r.pluginVersion===before.pluginVersion&&(!i||Date.parse(r.capturedAt)>Date.parse(rows[i-1].capturedAt))),'Scene/version mismatch or non-increasing capture timestamps.');
 const map=r=>new Map(r.splines.map(s=>[s.uuid,s]));
 const old=map(before),added=joined.splines.filter(s=>!old.has(s.uuid)),target=added.length===1?added[0]:null;
 if(!target)issues.push({kind:'expected-one-joined-spline',actual:added.length});
 else if(target.knots<4||target.closed||target.reversed||!target.independentBroken)issues.push({kind:'invalid-joined-shape',uuid:target.uuid});
 function compare(a,b,excluded,kind){
  if(a.junctionHash!==b.junctionHash)issues.push({kind,field:'junctionHash'});
  const left=map(a),right=map(b);for(const uuid of excluded){left.delete(uuid);right.delete(uuid);}
  for(const [uuid,s] of left){
   const t=right.get(uuid);
   if(!t||['parentUuid','knots','closed','reversed','independentBroken','contentHash','placementHash','identityHash'].some(k=>s[k]!==t[k]))issues.push({kind,uuid});
  }
  for(const uuid of right.keys())if(!left.has(uuid))issues.push({kind,uuid,field:'unexpected-spline'});
 }
 compare(before,joined,target?[target.uuid]:[],'join-collateral-drift');
 compare(before,undo,[],'undo-drift');
 compare(joined,redo,[],'redo-drift');
 let instance=null;
 if(prefab){
  const prior=map(redo),extra=prefab.splines.filter(s=>!prior.has(s.uuid));
  if(extra.length!==1)issues.push({kind:'expected-one-prefab-instance',actual:extra.length});
  else{
   instance=extra[0];
   if(!target||instance.contentHash!==target.contentHash||instance.knots!==target.knots||!instance.independentBroken||instance.closed!==target.closed||instance.reversed!==target.reversed)issues.push({kind:'prefab-content-drift',uuid:instance.uuid});
  }
  compare(redo,prefab,instance?[instance.uuid]:[],'prefab-collateral-drift');
 }
 return {schema:'cocos-splines-join-qa-review-v1',status:issues.length?'review-required':'matched-reported-sequence',sceneUuid:before.sceneUuid,pluginVersion:before.pluginVersion,joinedUuid:target?.uuid??null,prefabInstanceUuid:instance?.uuid??null,captures:rows.map((r,i)=>({step:['before','joined','undo','redo','prefab-instance'][i],capturedAt:r.capturedAt,splines:r.splines.length})),issues,nativeAcceptance:'NOT_CERTIFIED',scope:'reported spline content, placement, identity and Junction lease only; no native history, prefab asset or arbitrary Scene serialization proof'};
}
function main(files){
 check([4,5].includes(files.length),'Usage: validate-join-qa.cjs before.json joined.json undo.json redo.json [prefab-instance.json]');
 const inputs=[],seen=new Set();
 const snapshots=files.map(file=>{
  const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=MAX,'Expected bounded regular evidence file.');
  const bytes=fs.readFileSync(file);check(bytes.length===st.size,'Evidence changed during read.');
  const sha256=crypto.createHash('sha256').update(bytes).digest('hex');
  check(!seen.has(sha256),'Duplicate evidence bytes.');seen.add(sha256);inputs.push({file,sha256});
  return parseSnapshot(bytes.toString('utf8'));
 });
 const result={...reviewSequence(snapshots),inputs};console.log(JSON.stringify(result,null,2));return result.status==='matched-reported-sequence'?0:1;
}
if(require.main===module)try{process.exitCode=main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=2;}
module.exports={parseSnapshot,validateSnapshot,reviewSequence};
