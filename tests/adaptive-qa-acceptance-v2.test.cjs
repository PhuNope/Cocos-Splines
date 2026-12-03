'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createManifest,compareGeometry,review}=require('../docs/native-qa/adaptive-qa-acceptance.cjs');
const {parseSplineJSON}=require('../dist/SplineJsonInterop');
const env={buildSha:'a'.repeat(40),creator:'3.8.8',gizmos:'3.0.3',pluginVersion:'0.9.12',os:'fixture',scene:'fixture.scene'};
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'adaptive-qa-'));
try{
 const m=createManifest(env);assert.equal(review(m,dir).totals['NOT RUN'],10);
 assert.equal(review(m,dir).nativeAcceptance,'NOT_CERTIFIED');
 const source=parseSplineJSON(fs.readFileSync(path.join(__dirname,'../examples/installable/Topology/AdaptiveResample/Straight17.json'),'utf8'));
 const target={...source,knots:[source.knots[0],source.knots.at(-1)]};
 const write=(name,value)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(value));
 write('before.json',source);write('after.json',source);write('copy.json',target);
 fs.writeFileSync(path.join(dir,'log.txt'),'synthetic observation');
 const r=m.cases[0];Object.assign(r,{status:'PASS',observations:'synthetic case',evidence:['before.json','after.json','copy.json','log.txt'],geometry:{sourceBefore:'before.json',sourceAfter:'after.json',copyAfter:'copy.json'},checks:{protectedCorners:0,continuous:'within'}});
 let result=review(m,dir);assert.equal(result.cases[0].status,'reported-pass-consistent');assert.equal(result.issues,0);assert.equal(result.nativeAcceptance,'NOT_CERTIFIED');
 assert.equal(result.cases[0].evidence[0].sha256.length,64);
 const shifted=JSON.parse(JSON.stringify(source));shifted.knots[1].position[0]+=.01;write('after.json',shifted);
 assert(review(m,dir).cases[0].issues.some(i=>i.includes('Source changed')));
 write('after.json',source);
 const q=JSON.parse(JSON.stringify(source));q.localTransform.rotation=[0,0,0,-1];assert.deepEqual(compareGeometry(source,q),[]);
 q.localTransform.scale[0]=2;assert(compareGeometry(source,q).includes('localTransform.scale'));
 r.geometry.copyAfter='before.json';assert(review(m,dir).issues>0);r.geometry.copyAfter='copy.json';
 r.evidence.push('../outside');assert.throws(()=>review(m,dir),/traversal/);r.evidence.pop();
 if(process.platform!=='win32'){fs.symlinkSync(path.join(dir,'log.txt'),path.join(dir,'linked'));r.evidence.push('linked');assert.throws(()=>review(m,dir),/symlink/);r.evidence.pop();}
 const rejected=m.cases[6];Object.assign(rejected,{status:'PASS',observations:'synthetic rejection',evidence:['before.json','after.json','log.txt'],geometry:{sourceBefore:'before.json',sourceAfter:'after.json'},checks:{outcome:'rejected',error:'cap',siblingsBefore:2,siblingsAfter:3,undoBefore:1,undoAfter:1}});
 assert(review(m,dir).cases[6].issues.some(i=>i.includes('siblings')));
 const undo=m.cases[8];write('redo.json',target);write('reopen.json',{...target,closed:true});
 Object.assign(undo,{status:'PASS',observations:'synthetic undo',evidence:['before.json','after.json','copy.json','redo.json','reopen.json','log.txt'],geometry:{sourceBefore:'before.json',sourceAfter:'after.json',copyAfter:'copy.json',copyRedo:'redo.json',copyReopened:'reopen.json'},checks:{continuous:'within',undoRemoved:true,redoRestored:true,saveReopened:true,undoBefore:1,undoAfter:2}});
 assert(review(m,dir).cases[8].issues.some(i=>i.includes('copyReopened')));
 m.cases[9].id='AR01';assert.throws(()=>review(m,dir),/duplicate/);
 assert.throws(()=>createManifest({...env,buildSha:'abc'}),/metadata/);
 console.log('ADAPTIVE QA REVIEW PASS: manifest, geometry drift, rejection, undo/reopen, evidence integrity; no native certification.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
