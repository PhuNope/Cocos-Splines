'use strict';
const assert=require('node:assert/strict');
const {parseSnapshot,reviewSequence}=require('../docs/native-qa/validate-join-qa.cjs');
const row=(uuid,hash='a')=>({uuid,parentUuid:'scene',knots:4,closed:false,reversed:false,independentBroken:true,contentHash:hash.repeat(64),placementHash:'b'.repeat(64),identityHash:'c'.repeat(64)});
const source=row('source'),joined=row('joined'),instance=row('instance');
const capture=(i,splines)=>({schema:'cocos-splines-join-qa-snapshot-v1',sceneUuid:'scene',pluginVersion:'0.9.12',capturedAt:new Date(1000*i).toISOString(),junctionHash:'d'.repeat(64),splines,nativeAcceptance:'NOT_CERTIFIED'});
const sequence=()=>[capture(1,[source]),capture(2,[source,joined]),capture(3,[source]),capture(4,[source,joined]),capture(5,[source,joined,instance])];
assert.equal(reviewSequence(sequence()).status,'matched-reported-sequence');
assert.equal(reviewSequence(sequence().slice(0,4)).prefabInstanceUuid,null);
let rows=sequence();rows[2].splines.push(joined);assert(reviewSequence(rows).issues.some(x=>x.kind==='undo-drift'));
rows=sequence();rows[4].splines[2]=row('instance','e');assert(reviewSequence(rows).issues.some(x=>x.kind==='prefab-content-drift'));
rows=sequence();rows[1].junctionHash='f'.repeat(64);assert(reviewSequence(rows).issues.some(x=>x.kind==='join-collateral-drift'));
rows=sequence();rows[1].splines[0]=row('source','e');assert(reviewSequence(rows).issues.some(x=>x.kind==='join-collateral-drift'));
rows=sequence();rows[1].splines.push(joined);assert.throws(()=>reviewSequence(rows),/duplicate/);
rows=sequence();rows[2].capturedAt=rows[1].capturedAt;assert.throws(()=>reviewSequence(rows),/timestamps/);
assert.deepEqual(parseSnapshot('Console [CocosSplinesJoinQa] '+JSON.stringify(rows[0])),rows[0]);
assert.throws(()=>parseSnapshot('x'.repeat(262145)),/exceeds/);
console.log('JOIN QA EVIDENCE PASS: synthetic reported lifecycle and instance parity only.');

const {joinGeometryExpectation,reviewJoinGeometry}=require('../dist/SplineJunctionRouteEditor');
const {parseReport}=require('../docs/native-qa/validate-join-geometry.cjs');
const v=(x=0)=>({x,y:0,z:0});
const expected=joinGeometryExpectation({parentUuid:'scene',dimension:0,samplesPerCurve:32,rootTransform:{position:v(),rotation:{...v(),w:1},scale:{x:1,y:1,z:1}},knots:[0,1,2,3].map(x=>({mode:4,position:v(x),tangentIn:v(-1),tangentOut:v(1)}))});
const report=()=>({schema:'cocos-splines-join-geometry-parity-v1',nativeAcceptance:'NOT_CERTIFIED',rootUuid:'joined',expected:structuredClone(expected),actual:{...structuredClone(expected),independent:true,resolved:structuredClone(expected.knots)}});
let parity=report();assert.equal(reviewJoinGeometry(parity).status,'matched-reported-geometry');
parity.actual.rootTransform.rotation=[0,0,0,-1];assert.equal(reviewJoinGeometry(parity).status,'matched-reported-geometry');
parity.actual.knots[1].tangentIn[0]+=.01;assert(reviewJoinGeometry(parity).issues.includes('authored[1].tangentIn[0]'));
parity=report();parity.actual.resolved[2].position[0]+=.01;assert(reviewJoinGeometry(parity).issues.includes('resolved[2].position[0]'));
parity=report();parity.actual.knots.reverse();assert.equal(reviewJoinGeometry(parity).status,'review-required');
parity=report();parity.actual.independent=false;assert(reviewJoinGeometry(parity).issues.includes('independent'));
parity=report();parity.actual.knots[0].position[0]=NaN;assert.throws(()=>reviewJoinGeometry(parity),/vector/);
assert.deepEqual(parseReport('[CocosSplinesJoinGeometryParity] '+JSON.stringify(report())),report());

const {reviewPrefabOverride}=require('../docs/native-qa/validate-join-prefab-override.cjs');
const crypto=require('node:crypto'),digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const extended=(uuid,x=0)=>{
 const placement=[[x,0,0],[0,0,0,1],[1,1,1]];
 const topologyHash=digest([uuid,'topology']);
 return {...row(uuid),placement,placementHash:digest(placement),topologyHash,identityHash:digest([uuid,placement])};
};
const manifest={schema:'cocos-splines-join-prefab-position-override-v1',buildSha:'a'.repeat(40),creatorVersion:'3.8.8',prefabAssetUuid:'asset',originalUuid:'original',instanceUuid:'target',controlUuid:'control',overridePosition:[5,0,0]};
const overrideSequence=()=>[0,5,5,0,0].map((x,i)=>capture(i+1,[extended('original'),extended('target',x),extended('control')]));
assert.equal(reviewPrefabOverride(manifest,overrideSequence()).status,'matched-reported-override-sequence');
let o=overrideSequence();o[2].splines[1]=extended('target',0);assert(reviewPrefabOverride(manifest,o).issues.some(x=>x.kind==='target-position-mismatch'));
o=overrideSequence();o[1].splines[2]=extended('control',5);assert(reviewPrefabOverride(manifest,o).issues.some(x=>x.kind==='collateral-drift'));
o=overrideSequence();o[3].splines[1].contentHash='e'.repeat(64);assert(reviewPrefabOverride(manifest,o).issues.some(x=>x.kind==='content-or-topology-drift'));
o=overrideSequence();o[4].splines[1].topologyHash='f'.repeat(64);assert(reviewPrefabOverride(manifest,o).issues.some(x=>x.kind==='content-or-topology-drift'));
o=overrideSequence();o[1].splines[1].placement[0][0]=6;assert.throws(()=>reviewPrefabOverride(manifest,o),/placement evidence/);
assert.throws(()=>reviewPrefabOverride({...manifest,overridePosition:[0,0,0]},overrideSequence()),/differ from baseline/);
assert.throws(()=>reviewPrefabOverride(manifest,sequence()),/extended placement/);
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'join-prefab-override-'));
try{
 const names=['baseline','overridden','reopened','reverted','reopened-reverted'];
 const snapshots=Object.fromEntries(names.map(n=>[n,n+'.json']));
 const m={...manifest,snapshots},file=path.join(dir,'manifest.json');
 for(const [i,r] of overrideSequence().entries())fs.writeFileSync(path.join(dir,snapshots[names[i]]),JSON.stringify(r));
 fs.writeFileSync(file,JSON.stringify(m));
 const cli=path.resolve(__dirname,'../docs/native-qa/validate-join-prefab-override.cjs');
 const run=()=>cp.spawnSync(process.execPath,[cli,file],{encoding:'utf8'});
 let result=run();assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).inputs.length,5);
 fs.writeFileSync(path.join(dir,snapshots.reopened),JSON.stringify(overrideSequence()[2])); 
 const bad=overrideSequence()[2];bad.splines[1]=extended('target',0);fs.writeFileSync(path.join(dir,snapshots.reopened),JSON.stringify(bad));
 assert.equal(run().status,1);
 m.snapshots.reopened='../outside.json';fs.writeFileSync(file,JSON.stringify(m));assert.equal(run().status,2);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('JOIN PREFAB OVERRIDE PASS: scoped synthetic position persistence evidence.');

const knotManifest={...manifest,schema:'cocos-splines-join-prefab-knot-override-v1',knotIndex:1,knotField:'tangentOut',overrideValue:[2,3,0]};
delete knotManifest.overridePosition;
function knotRow(uuid,field='tangentOut',value=null,dimension=0){
 const s=extended(uuid),authored=Array.from({length:4},(_,i)=>({position:[i,0,0],rotation:[0,0,0,1],mode:4,tension:1/3,enabled:true,tangentsInKnotSpace:false,tangentIn:[-1,0,0],tangentOut:[1,0,0],inHandle:null,outHandle:null}));
 if(value)authored[1][field]=value.slice();
 const projected=v=>v.map((x,i)=>dimension===1&&i===2||dimension===2&&i===1?0:x);
 const resolved=authored.map(k=>['position','tangentIn','tangentOut'].map(f=>projected(k[f])).concat(4));
 const contentDetail={closed:false,reversed:false,enabled:true,dimension,samplesPerCurve:32,appearance:{},authored,resolved};
 return {...s,contentDetail,contentHash:digest(contentDetail),identityHash:digest([uuid,contentDetail,s.placement])};
}
function knotSequence(field='tangentOut',value=[2,3,0],dimension=0){
 return [false,true,true,false,false].map((over,i)=>capture(i+1,[knotRow('original',field,null,dimension),knotRow('target',field,over?value:null,dimension),knotRow('control',field,null,dimension)]));
}
for(const field of ['position','tangentIn','tangentOut']){
 const m={...knotManifest,knotField:field};
 assert.equal(reviewPrefabOverride(m,knotSequence(field)).status,'matched-reported-override-sequence');
}
assert.equal(reviewPrefabOverride(knotManifest,knotSequence('tangentOut',[2,3,0],2)).status,'matched-reported-override-sequence');
let krows=knotSequence();krows[2].splines[1]=knotRow('target');
assert(reviewPrefabOverride(knotManifest,krows).issues.some(x=>x.kind==='target-knot-value-mismatch'));
krows=knotSequence();krows[1].splines[2]=knotRow('control','tangentOut',[2,3,0]);
assert(reviewPrefabOverride(knotManifest,krows).issues.some(x=>x.kind==='content-or-topology-drift'));
krows=knotSequence();let targetDetail=krows[1].splines[1];targetDetail.contentDetail.authored[2].tangentIn[0]=-2;targetDetail.contentHash=digest(targetDetail.contentDetail);
assert(reviewPrefabOverride(knotManifest,krows).issues.some(x=>x.kind==='unexpected-knot-content-drift'));
krows=knotSequence();targetDetail=krows[2].splines[1];targetDetail.contentDetail.resolved[1][2][0]=99;targetDetail.contentHash=digest(targetDetail.contentDetail);
assert(reviewPrefabOverride(knotManifest,krows).issues.some(x=>x.kind==='unexpected-knot-content-drift'));
krows=knotSequence();delete krows[0].splines[1].contentDetail;assert.throws(()=>reviewPrefabOverride(knotManifest,krows),/knot detail/);
assert.throws(()=>reviewPrefabOverride({...knotManifest,overrideValue:[1,0,7]},knotSequence('tangentOut',[1,0,7],1)),/effective geometry/);
console.log('JOIN PREFAB KNOT OVERRIDE PASS: synthetic isolated authored/resolved field persistence.');

const associationManifest={...manifest,requirePrefabAssociation:true};
const link={status:'linked-root',assetUuid:'asset',rootFileId:'root-file',knotFileIds:['k0','k1','k2','k3']};
function linkedSequence(factory=overrideSequence){
 return factory().map(r=>({...r,splines:r.splines.map(s=>({...s,prefabAssociation:s.uuid==='original'?{status:'unlinked'}:structuredClone(link)}))}));
}
let arows=linkedSequence();
assert.equal(reviewPrefabOverride(associationManifest,arows).prefabAssociation.status,'matched-reported-association');
assert.equal(reviewPrefabOverride({...knotManifest,requirePrefabAssociation:true},linkedSequence(knotSequence)).status,'matched-reported-override-sequence');
assert.equal(reviewPrefabOverride(manifest,overrideSequence()).prefabAssociation.status,'not-requested');
assert.equal(reviewPrefabOverride(associationManifest,overrideSequence()).status,'review-required');
arows=linkedSequence();arows[2].splines[1].prefabAssociation={status:'unlinked'};
assert(reviewPrefabOverride(associationManifest,arows).issues.some(x=>x.kind==='prefab-association-drift'&&x.step==='reopened'));
arows=linkedSequence();arows[0].splines[2].prefabAssociation.assetUuid='foreign';
assert(reviewPrefabOverride(associationManifest,arows).issues.some(x=>x.kind==='control-asset-association-missing-or-mismatch'));
arows=linkedSequence();arows[0].splines[2].prefabAssociation.knotFileIds.reverse();
assert(reviewPrefabOverride(associationManifest,arows).issues.some(x=>x.kind==='instance-file-id-mismatch'));
arows=linkedSequence();arows[1].splines[1].prefabAssociation.knotFileIds[1]='k0';
assert.throws(()=>reviewPrefabOverride(associationManifest,arows),/identifiers/);
console.log('JOIN PREFAB ASSOCIATION PASS: reported root asset and ordered knot file IDs.');
