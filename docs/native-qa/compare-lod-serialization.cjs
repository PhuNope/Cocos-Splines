'use strict';
const fs=require('node:fs');
const PREFIX='[CocosSplinesLodSerialization] ',MAX_BYTES=65536;
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const id=v=>typeof v==='string'&&v.length>0&&v.length<=160;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const count=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
function parseSnapshot(text){
 check(typeof text==='string'&&Buffer.byteLength(text)<=MAX_BYTES,'Serialization snapshot exceeds 64 KiB.');
 const raw=text.trim();if(raw.startsWith('{'))return JSON.parse(raw);
 const lines=raw.split(/\r?\n/).filter(l=>l.includes(PREFIX));
 check(lines.length===1,'Expected one serialization Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(PREFIX)+PREFIX.length));
}
function validateSnapshot(r){
 check(r?.version===1&&r.mode==='lod-serialization-snapshot'&&r.scope==='current-structure-and-baseline-fingerprints'&&r.nativeAcceptance==='NOT_CERTIFIED'&&['captured','limited','failed'].includes(r.status)&&Array.isArray(r.limitations)&&r.limitations.length<=8&&r.limitations.every(v=>typeof v==='string'&&v.length<=512),'Invalid serialization snapshot.');
 if(r.status==='failed'){check(typeof r.failure?.message==='string'&&r.failure.message.length<=512,'Invalid failed capture.');return r;}
 check(id(r.sceneUuid)&&id(r.rootUuid)&&id(r.groupUuid)&&hex(r.placement)&&hex(r.bounds)&&['matched','changed','unrecorded','invalid'].includes(r.baselineStatus),'Invalid serialization fingerprints.');
 check(r.baselineUuid===null?r.baselineRecord===null&&r.baselineStatus==='unrecorded':id(r.baselineUuid)&&hex(r.baselineRecord)&&r.baselineStatus!=='unrecorded','Invalid baseline record fields.');
 check(r.status==='captured'?r.limitations.length===0:r.limitations.length>0,'Inconsistent capture limitations.');
 check(Array.isArray(r.levels)&&r.levels.length===3&&r.levels.every((l,i)=>l?.lodLevel===i&&l.ratio===[.6,.25,0][i]&&count(l.nodes,2,513)&&count(l.renderers,1,128)&&['layout','assets','identities','membership'].every(k=>hex(l[k]))),'Invalid LOD serialization levels.');
 return r;
}
function compareSnapshots(before,after){
 const a=validateSnapshot(before),b=validateSnapshot(after);
 check(a.status!=='failed'&&b.status!=='failed','Failed captures are not comparable.');
 check(a.sceneUuid===b.sceneUuid&&a.rootUuid===b.rootUuid,'Scene/root UUID differs; snapshots are not comparable.');
 const changed=[];
 for(const k of ['placement','bounds','groupUuid','baselineUuid','baselineRecord','baselineStatus'])if(a[k]!==b[k])changed.push(k);
 for(let i=0;i<3;i++)for(const k of ['ratio','nodes','renderers','layout','assets','identities','membership'])if(a.levels[i][k]!==b.levels[i][k])changed.push('LOD'+i+'.'+k);
 const limitations=[...new Set([...a.limitations,...b.limitations])];
 return {schema:'cocos-splines-lod-serialization-comparison-v1',sceneUuid:a.sceneUuid,rootUuid:a.rootUuid,status:changed.length?'changed':limitations.length?'review-required':'unchanged-reported-fields',changed,limitations,nativeAcceptance:'NOT_CERTIFIED'};
}
function read(file){const stat=fs.lstatSync(file);check(stat.isFile()&&stat.size<=MAX_BYTES,'Expected bounded regular snapshot file.');return parseSnapshot(fs.readFileSync(file,'utf8'));}
if(require.main===module)try{
 check(process.argv.length===4,'Usage: compare-lod-serialization.cjs before.json after.json');
 const result=compareSnapshots(read(process.argv[2]),read(process.argv[3]));console.log(JSON.stringify(result,null,2));process.exitCode=result.status==='unchanged-reported-fields'?0:1;
}catch(e){console.error(String(e?.message||e));process.exitCode=2;}
module.exports={parseSnapshot,validateSnapshot,compareSnapshots};
