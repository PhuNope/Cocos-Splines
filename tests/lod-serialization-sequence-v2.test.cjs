'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const {validateSequence}=require('../docs/native-qa/validate-lod-serialization-sequence.cjs');
const h=c=>c.repeat(64);
const snapshot={version:1,mode:'lod-serialization-snapshot',scope:'current-structure-and-baseline-fingerprints',
 sceneUuid:'scene',rootUuid:'root',groupUuid:'group',status:'captured',limitations:[],nativeAcceptance:'NOT_CERTIFIED',
 placement:h('a'),bounds:h('b'),baselineUuid:'baseline',baselineRecord:h('c'),baselineStatus:'matched',pluginVersion:'0.9.12',
 levels:[.6,.25,0].map((ratio,lodLevel)=>({lodLevel,ratio,nodes:2,renderers:1,layout:h('d'),assets:h('e'),identities:h('f'),membership:h('0')}))};
const clone=x=>JSON.parse(JSON.stringify(x));
const sequence=(a,b)=>[a,b,a,b].map((r,i)=>({...clone(r),capturedAt:new Date(Date.UTC(2026,0,1,0,0,i)).toISOString()}));
const edited={...snapshot,placement:h('1'),baselineStatus:'changed'};
let rows=sequence(snapshot,edited);
assert.equal(validateSequence('placement',rows).status,'matched-reported-sequence');
rows[2].levels[1].assets=h('2');assert(validateSequence('placement',rows).issues.some(i=>i.kind==='undo-drift'&&i.changed.includes('LOD1.assets')));
rows=sequence(snapshot,edited);rows[3].levels[0].membership=h('2');assert(validateSequence('placement',rows).issues.some(i=>i.kind==='redo-drift'));
rows=sequence(snapshot,{...edited,bounds:h('2')});assert(validateSequence('placement',rows).issues.some(i=>i.kind==='unexpected-edit'&&i.fields.includes('bounds')));
assert(validateSequence('placement',sequence(snapshot,snapshot)).issues.some(i=>i.kind==='expected-edit-missing'));
assert.equal(validateSequence('bounds',sequence(snapshot,{...snapshot,bounds:h('2'),baselineStatus:'changed'})).status,'matched-reported-sequence');
const stale={...snapshot,baselineStatus:'changed'};
assert.equal(validateSequence('baseline-refresh',sequence(stale,{...snapshot,baselineRecord:h('2')})).status,'matched-reported-sequence');
assert(validateSequence('baseline-refresh',sequence(snapshot,{...snapshot,baselineRecord:h('2')})).issues.some(i=>i.kind==='unexpected-baseline-transition'));
const unrecorded={...snapshot,baselineUuid:null,baselineRecord:null,baselineStatus:'unrecorded'};
assert.equal(validateSequence('baseline-initialization',sequence(unrecorded,snapshot)).status,'matched-reported-sequence');
rows=sequence(snapshot,edited);rows[2].status='limited';rows[2].limitations=['Missing material references'];
assert(validateSequence('placement',rows).issues.some(i=>i.kind==='limited-capture'));
rows=sequence(snapshot,edited);rows[1].rootUuid='different';assert.throws(()=>validateSequence('placement',rows),/UUID differs/);
rows=sequence(snapshot,edited);rows[1].capturedAt=rows[0].capturedAt;assert.throws(()=>validateSequence('placement',rows),/strictly increasing/);
rows=sequence(snapshot,edited);rows[3].pluginVersion='other';assert.throws(()=>validateSequence('placement',rows),/plugin versions/);
assert.equal(validateSequence('save-reopen',sequence(snapshot,snapshot).slice(0,2)).status,'matched-reported-sequence');
assert(validateSequence('save-reopen',sequence(snapshot,edited).slice(0,2)).issues.some(i=>i.kind==='reopen-drift'));
assert.throws(()=>validateSequence('unknown',[]),/Unknown/);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lod-sequence-'));
try{
 const cli=path.join(__dirname,'../docs/native-qa/validate-lod-serialization-sequence.cjs');
 const files=sequence(snapshot,edited).map((r,i)=>{const file=path.join(dir,i+'.json');fs.writeFileSync(file,JSON.stringify(r));return file;});
 const run=cp.spawnSync(process.execPath,[cli,'placement',...files],{encoding:'utf8'});
 assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout).nativeAcceptance,'NOT_CERTIFIED');
 fs.writeFileSync(files[2],JSON.stringify({...snapshot,capturedAt:'2026-01-01T00:00:02.000Z',bounds:h('2')}));
 assert.equal(cp.spawnSync(process.execPath,[cli,'placement',...files]).status,1);
 assert.equal(cp.spawnSync(process.execPath,[cli,'placement',...files.slice(1)]).status,2);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('LOD SERIALIZATION SEQUENCE PASS: profile scope, undo/redo recovery, ordering, limited evidence and CLI exits.');
