'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {parseProbe,validateProbe}=require('../docs/native-qa/validate-lod-camera-probe.cjs');
const {createManifest,review}=require('../docs/native-qa/lod-qa-acceptance.cjs');
const buildSha='a'.repeat(40);
const good={schema:'cocos-splines-native-lod-camera-probe-v2',runLabel:'fixture',buildSha,config:{samplesPerStep:3,settleFrames:4},status:'matched',reason:'',restored:true,nativeAcceptance:'NOT_CERTIFIED',rows:[.8,.4,.1,.4,.8].map((u,i)=>{
 const l=[0,1,2,1,0][i];return {step:{targetUsage:u,distance:4/u,expectedLevel:l},samples:Array.from({length:3},()=>({usage:u,selected:l,rendererCounts:[2,1,1],visibleCounts:[2,1,1].map((n,j)=>j===l?n:0),matched:true}))};
})};
const clone=()=>JSON.parse(JSON.stringify(good));
assert.equal(validateProbe(good,{expectedBuildSha:buildSha}).samples,15);
assert.equal(validateProbe(parseProbe('log\n[CocosSplinesNativeLodProbe] '+JSON.stringify(good))).status,'matched-reported-evidence');
let r=clone();r.rows[0].samples.pop();assert.throws(()=>validateProbe(r),/samples/);
r=clone();r.rows[0].samples[0].visibleCounts[2]=1;assert.throws(()=>validateProbe(r),/flag/);
r.rows[0].samples[0].matched=false;r.status='mismatch';assert.equal(validateProbe(r).mismatches,1);
r=clone();r.restored=false;assert.equal(validateProbe(r).status,'review-required');
r=clone();r.schema='cocos-splines-native-lod-camera-probe-v1';delete r.config;delete r.buildSha;assert.equal(validateProbe(r).status,'review-required');
r=clone();r.rows[2].step.distance*=2;assert.throws(()=>validateProbe(r),/distance/);
r=clone();r.status='blocked';r.reason='unsupported';r.rows=r.rows.slice(0,2);r.rows[1].samples=[];assert.equal(validateProbe(r).status,'review-required');
assert.equal(validateProbe(good,{expectedBuildSha:'b'.repeat(40)}).status,'review-required');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'camera-evidence-'));
try{
 const m=createManifest({buildSha,pluginVersion:'0.9.12',creator:'3.8.8',gizmos:'3.0.3',target:'editor',device:'fixture'});
 fs.writeFileSync(path.join(dir,'probe.json'),JSON.stringify(good));
 const c=m.cases.find(c=>c.id==='advanced-fixture/AP04');
 Object.assign(c,{status:'PASS',observations:'synthetic fixture',evidence:['probe.json'],cameraProbeEvidence:['probe.json']});
 assert.equal(review(m,dir).evidenceBlockers.length,0);
 r=clone();r.restored=false;fs.writeFileSync(path.join(dir,'probe.json'),JSON.stringify(r));
 assert.equal(review(m,dir).evidenceBlockers.length,1);
 c.cameraProbeEvidence=['unlisted.json'];assert.throws(()=>review(m,dir),/listed evidence/);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('LOD CAMERA PROBE REPORT PASS: recomputed samples, completeness, build binding and evidence blockers.');
