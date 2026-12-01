'use strict';
const fs=require('node:fs');
const {parseSnapshot,validateSnapshot,compareSnapshots}=require('./compare-lod-serialization.cjs');
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const profiles=Object.freeze({
 'save-reopen':{steps:['before','reopened']},
 'placement':{steps:['before','edited','undo','redo'],required:['placement'],allowed:['placement','baselineStatus']},
 'bounds':{steps:['before','edited','undo','redo'],required:['bounds'],allowed:['bounds','baselineStatus']},
 'baseline-refresh':{steps:['before','edited','undo','redo'],required:['baselineRecord','baselineStatus'],allowed:['baselineRecord','baselineStatus']},
 'baseline-initialization':{steps:['before','edited','undo','redo'],required:['baselineUuid','baselineRecord','baselineStatus'],allowed:['baselineUuid','baselineRecord','baselineStatus']}
});
function sequenceSteps(profile){
 check(typeof profile==='string'&&Object.hasOwn(profiles,profile),'Unknown serialization sequence profile.');
 return profiles[profile].steps.slice();
}
function validateSequence(profile,snapshots){
 check(typeof profile==='string'&&Object.hasOwn(profiles,profile),'Unknown serialization sequence profile.');
 const spec=profiles[profile];
 check(Array.isArray(snapshots)&&snapshots.length===spec.steps.length,'Wrong number of snapshots for '+profile+'.');
 const rows=snapshots.map(validateSnapshot),first=rows[0];
 // Failed snapshots do not have enough state to compare. Limited snapshots
 // retain useful differences but never qualify as a matched sequence.
 check(rows.every(r=>r.status!=='failed'),'Failed capture cannot establish a sequence.');
 check(rows.every(r=>r.sceneUuid===first.sceneUuid&&r.rootUuid===first.rootUuid),'Scene/root UUID differs within sequence.');
 check(typeof first.pluginVersion==='string'&&first.pluginVersion.length>0&&first.pluginVersion.length<=64&&rows.every(r=>r.pluginVersion===first.pluginVersion),'Missing or differing plugin versions.');
 let previous=-Infinity;
 const captures=rows.map((r,i)=>{
  check(typeof r.capturedAt==='string'&&r.capturedAt.length<=40,'Missing capture timestamp at '+spec.steps[i]+'.');
  const time=Date.parse(r.capturedAt);check(Number.isFinite(time)&&new Date(time).toISOString()===r.capturedAt&&time>previous,'Capture timestamps must be strictly increasing ISO UTC values.');
  previous=time;
  return {step:spec.steps[i],capturedAt:r.capturedAt,status:r.status};
 });
 const issues=[],checks=[];
 for(const [i,r] of rows.entries())if(r.status==='limited')issues.push({kind:'limited-capture',step:spec.steps[i],limitations:r.limitations});
 const compare=(from,to,expect)=>{
  const result=compareSnapshots(rows[from],rows[to]);
  const entry={from:spec.steps[from],to:spec.steps[to],expected:expect,changed:result.changed,status:result.status};
  checks.push(entry);return entry;
 };
 if(profile==='save-reopen'){
  const c=compare(0,1,'unchanged');
  if(c.changed.length)issues.push({kind:'reopen-drift',changed:c.changed});
 }else{
  const edit=compare(0,1,'profile-edit'),missing=spec.required.filter(k=>!edit.changed.includes(k)),unexpected=edit.changed.filter(k=>!spec.allowed.includes(k));
  if(missing.length)issues.push({kind:'expected-edit-missing',fields:missing});
  if(unexpected.length)issues.push({kind:'unexpected-edit',fields:unexpected});
  const undo=compare(0,2,'unchanged');
  if(undo.changed.length)issues.push({kind:'undo-drift',changed:undo.changed});
  const redo=compare(1,3,'unchanged');
  if(redo.changed.length)issues.push({kind:'redo-drift',changed:redo.changed});
  if(profile==='baseline-refresh'&&!(first.baselineStatus==='changed'&&rows[1].baselineStatus==='matched'&&first.baselineUuid!==null&&first.baselineUuid===rows[1].baselineUuid))
   issues.push({kind:'unexpected-baseline-transition',expected:'changed to matched with same baseline UUID'});
  if(profile==='baseline-initialization'&&!(first.baselineStatus==='unrecorded'&&first.baselineUuid===null&&rows[1].baselineStatus==='matched'&&rows[1].baselineUuid!==null))
   issues.push({kind:'unexpected-baseline-transition',expected:'unrecorded to matched with new baseline UUID'});
 }
 return {schema:'cocos-splines-lod-serialization-sequence-v1',profile,sceneUuid:first.sceneUuid,rootUuid:first.rootUuid,
  pluginVersion:first.pluginVersion,status:issues.length?'review-required':'matched-reported-sequence',
  captures,checks,issues,nativeAcceptance:'NOT_CERTIFIED',
  scope:'same-root reported fingerprints only; timestamps and operation labels are operator evidence, not attested native history'};
}
function read(file){
 const stat=fs.lstatSync(file);check(stat.isFile()&&stat.size<=65536,'Expected bounded regular snapshot file.');
 return parseSnapshot(fs.readFileSync(file,'utf8'));
}
if(require.main===module)try{
 const [profile,...files]=process.argv.slice(2);
 check(Object.hasOwn(profiles,profile),'Usage: validate-lod-serialization-sequence.cjs save-reopen before reopened | placement/bounds/baseline-refresh/baseline-initialization before edited undo redo');
 check(files.length===profiles[profile].steps.length,'Wrong number of snapshot files.');
 const result=validateSequence(profile,files.map(read));
 console.log(JSON.stringify(result,null,2));process.exitCode=result.status==='matched-reported-sequence'?0:1;
}catch(e){console.error(String(e?.message||e));process.exitCode=2;}
module.exports={validateSequence,sequenceSteps};
