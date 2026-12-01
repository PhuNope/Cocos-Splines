'use strict';
const fs=require('node:fs'),path=require('node:path');
const SCHEMA='cocos-splines-lod-health-v1',MAX_BYTES=2*1024*1024;
const STATUS=['healthy','warning','failed'],BASELINES=['matched','changed','unrecorded','invalid','unknown'];
const count=n=>Number.isSafeInteger(n)&&n>=0;
const string=(s,max=160)=>typeof s==='string'&&s.length>0&&s.length<=max;
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const keys=['triangles','renderers','submeshes'];
function validateHealth(r){
 check(r?.version===1&&r.mode==='scene-lod-health'&&r.scope==='current-structure-and-baseline'&&string(r.sceneUuid)&&typeof r.complete==='boolean','Invalid LOD health report.');
 check(count(r.visitedNodes)&&r.visitedNodes<=20000&&count(r.otherNativeGroups)&&Array.isArray(r.groups)&&r.groups.length<=128&&Array.isArray(r.limitations)&&r.limitations.length<=8&&r.limitations.every(v=>string(v,512)),'Invalid scan statistics.');
 check(count(r.limits?.maxNodes)&&r.limits.maxNodes>0&&r.limits.maxNodes<=20000&&r.visitedNodes<=r.limits.maxNodes&&count(r.limits?.maxGroups)&&r.limits.maxGroups>0&&r.limits.maxGroups<=128&&r.groups.length<=r.limits.maxGroups,'Invalid scan limits.');
 const totals={healthy:0,warning:0,failed:0},baselines=Object.fromEntries(BASELINES.map(k=>[k,0]));
 const levels=[0,1,2].map(lodLevel=>({lodLevel,groups:0,triangles:0,renderers:0,submeshes:0})),seen=new Set();
 for(const g of r.groups){
  check(string(g?.uuid)&&!seen.has(g.uuid)&&typeof g.name==='string'&&g.name.length<=160&&STATUS.includes(g.status)&&BASELINES.includes(g.baseline)&&['baseline-marker','generated-layout-candidate'].includes(g.discovery),'Invalid or duplicate health group.');
  seen.add(g.uuid);totals[g.status]++;baselines[g.baseline]++;
  check(Array.isArray(g.changed)&&g.changed.length<=5&&g.changed.every(k=>['placement','bounds','LOD0','LOD1','LOD2'].includes(k))&&new Set(g.changed).size===g.changed.length&&Array.isArray(g.warnings)&&g.warnings.length<=16&&g.warnings.every(w=>string(w,512)),'Invalid group warnings.');
  check(Array.isArray(g.levels)&&g.levels.length<=3&&(g.status==='failed'||g.levels.length===3),'Invalid group levels.');
  check(g.status==='failed'?string(g.failure?.stage)&&string(g.failure?.message,512):!g.failure,'Invalid failure context.');
  if(g.status!=='failed')check(g.status===((g.warnings.length||g.baseline!=='matched')?'warning':'healthy'),'Inconsistent group health status.');
  for(const [i,l] of g.levels.entries()){
   check(l?.lodLevel===i&&l.ratio===[.6,.25,0][i]&&['nodes','renderers','submeshes','triangles','meshAssets','nonIdentityNodes'].every(k=>count(l[k]))&&l.nodes<=512&&l.renderers<=128&&l.nonIdentityNodes<=l.nodes&&['materialSlots','materialAssets','missingMaterialSlots'].every(k=>l[k]===null||count(l[k])),'Invalid LOD statistics.');
   if(g.status!=='failed'){levels[i].groups++;for(const k of keys)levels[i][k]+=l[k];}
  }
 }
 check(Object.keys(totals).every(k=>r.totals?.[k]===totals[k])&&Object.keys(baselines).every(k=>r.baselines?.[k]===baselines[k]),'Health totals do not match groups.');
 check(Array.isArray(r.levels)&&r.levels.length===3&&levels.every((l,i)=>Object.keys(l).every(k=>count(l[k])&&r.levels[i]?.[k]===l[k])),'LOD aggregate totals do not match groups.');
 const status=!r.complete?'incomplete':totals.failed?'failed':totals.warning||r.limitations.length?'warning':r.groups.length?'healthy':'empty';
 check(r.status===status,'Inconsistent overall status.');
 return r;
}
function makeReport(health,pluginVersion,capturedAt=new Date().toISOString()){
 validateHealth(health);check(string(pluginVersion,64)&&string(capturedAt,40)&&Number.isFinite(Date.parse(capturedAt)),'Invalid report metadata.');
 return {schema:SCHEMA,pluginVersion,capturedAt,health};
}
function validateReport(r){check(r?.schema===SCHEMA,'Unsupported report schema.');return makeReport(r.health,r.pluginVersion,r.capturedAt);}
function writeNewHealthReport(file,report,filesystem=fs){
 check(typeof file==='string'&&path.isAbsolute(file)&&path.extname(file).toLowerCase()==='.json','Choose an absolute .json destination.');
 const bytes=Buffer.from(JSON.stringify(validateReport(report),null,2)+'\n');
 check(bytes.length<=MAX_BYTES,'Health report exceeds 2 MiB.');
 let fd;try{fd=filesystem.openSync(file,'wx');filesystem.writeFileSync(fd,bytes);filesystem.closeSync(fd);fd=undefined;}
 catch(e){if(fd!==undefined){try{filesystem.closeSync(fd);}catch(_){}try{filesystem.unlinkSync(file);}catch(_){} }throw e;}
 return {file,bytes:bytes.length};
}
function readHealthReport(file){
 const st=fs.lstatSync(file);check(st.isFile()&&st.size<=MAX_BYTES,'Expected regular report file <= 2 MiB.');
 const bytes=fs.readFileSync(file);check(bytes.length<=MAX_BYTES,'Report too large.');return validateReport(JSON.parse(bytes.toString('utf8')));
}
function compareHealthReports(before,after){
 const a=validateReport(before).health,b=validateReport(after).health;
 check(a.sceneUuid===b.sceneUuid,'Scene UUID differs; reports are not comparable.');
 check(a.complete&&b.complete&&!a.limitations.length&&!b.limitations.length,'Incomplete or limited reports cannot establish comparison.');
 check(a.limits.maxNodes===b.limits.maxNodes&&a.limits.maxGroups===b.limits.maxGroups,'Scan limits differ.');
 const left=new Map(a.groups.map(g=>[g.uuid,g])),right=new Map(b.groups.map(g=>[g.uuid,g]));
 const added=[],removed=[],changed=[];
 for(const [id,g] of right){
  if(!left.has(id)){added.push({uuid:id,name:g.name,status:g.status});continue;}
  const old=left.get(id),fields=['name','discovery','status','baseline','changed','warnings','levels','failure'].filter(k=>JSON.stringify(old[k])!==JSON.stringify(g[k]));
  if(fields.length)changed.push({uuid:id,name:g.name,fields,beforeStatus:old.status,afterStatus:g.status});
 }
 for(const [id,g] of left)if(!right.has(id))removed.push({uuid:id,name:g.name,status:g.status});
 const delta=b.levels.map((l,i)=>({lodLevel:i,...Object.fromEntries(['groups',...keys].map(k=>[k,l[k]-a.levels[i][k]]))}));
 const same=added.length===0&&removed.length===0&&changed.length===0&&a.otherNativeGroups===b.otherNativeGroups;
 return {schema:'cocos-splines-lod-health-comparison-v1',sceneUuid:a.sceneUuid,status:same?'unchanged':'changed',beforeStatus:a.status,afterStatus:b.status,added,removed,changed,delta,otherNativeGroupsDelta:b.otherNativeGroups-a.otherNativeGroups,nativeAcceptance:'NOT_CERTIFIED'};
}
module.exports={makeReport,validateReport,writeNewHealthReport,readHealthReport,compareHealthReports};
