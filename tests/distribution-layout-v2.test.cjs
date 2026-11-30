'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {stageDistribution,auditPackage,ENTRIES}=require('../scripts/distribution-layout.cjs');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'splines-distribution-test-'));
try{
 const stage=path.join(tmp,'stage');
 stageDistribution(root,stage);
 const audit=auditPackage(stage,{installExamples:true});
 assert(audit.exampleInstallTested&&audit.examples>0&&audit.scripts>0);
 assert(ENTRIES.includes('examples'));
 assert.deepEqual(fs.readdirSync(stage).sort(),[...ENTRIES].sort());
 const installer=require(path.join(stage,'dist/SplineExampleInstaller.js'));
 const source=path.join(stage,installer.EXAMPLE_FILES.find(([relative])=>relative==='Performance/NativeProfilingSetup.ts')[1]);
 const bytes=fs.readFileSync(source);
 fs.unlinkSync(source);assert.throws(()=>auditPackage(stage),/ENOENT|Missing/);fs.writeFileSync(source,bytes);
 const archive=path.join(stage,'docs','nested.zip');fs.writeFileSync(archive,'test');
 assert.throws(()=>auditPackage(stage),/Nested archive/);fs.unlinkSync(archive);
 const stray=path.join(stage,'src');fs.mkdirSync(stray);assert.throws(()=>auditPackage(stage),/Unexpected package root/);fs.rmdirSync(stray);
 const one=path.join(stage,'assets/splines/Core/SplineKnot.ts.meta'),two=path.join(stage,'assets/splines/Core/SplineContainer.ts.meta');
 const original=fs.readFileSync(two),copy=JSON.parse(original);copy.uuid=JSON.parse(fs.readFileSync(one)).uuid;
 fs.writeFileSync(two,JSON.stringify(copy));assert.throws(()=>auditPackage(stage),/Duplicate script UUID/);fs.writeFileSync(two,original);
 assert(auditPackage(stage).examples===audit.examples);
 const local=cp.execFileSync(process.execPath,[path.join(root,'scripts/release.cjs'),'--dry-run'],{encoding:'utf8'});
 assert(local.includes('DRY RUN: no ZIP, tag or release created.'));
 console.log('DISTRIBUTION AUDIT PASS: '+JSON.stringify(audit)+'; missing example, nested archive, stray root and duplicate UUID rejected.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
