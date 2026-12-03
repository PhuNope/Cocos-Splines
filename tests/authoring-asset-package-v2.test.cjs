'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {normalizeReference,scanSerializedReferences,collectAssetPackage,writeAssetPackage}=require('../src/SplineAuthoringAssetPackage');
const uuid='12345678-1234-4123-8123-123456789abc',dep='22222222-2222-4222-8222-222222222222',missing='33333333-3333-4333-8333-333333333333';
assert.equal(normalizeReference(uuid),uuid);
assert.equal(normalizeReference('00AAAAAAAAAAAAAAAAAAAA'),'00000000-0000-0000-0000-000000000000');
assert.equal(normalizeReference('00000AAAAAAAAAAAAAAAAAA'),'00000000-0000-0000-0000-000000000000');
assert.equal(normalizeReference('bad'),null);
const {scanTerrainReferences}=require('../src/SplineAuthoringAssetPackage'),terrainFixture=require('./fixtures/terrain-binary-fixture.cjs');
const compact='00AAAAAAAAAAAAAAAAAAAA';
for(let version=1;version<=8;version++){
 const bytes=terrainFixture(version,[{detail:uuid,normal:dep},{detail:compact,normal:dep}],32);
 const terrain=scanTerrainReferences(bytes);assert.equal(terrain.version,version);assert(terrain.supported);
 assert.deepEqual(terrain.refs,version<3?[]:version===3?[uuid,normalizeReference(compact)]:[uuid,dep,normalizeReference(compact)]);
}
assert.deepEqual(scanTerrainReferences(terrainFixture(0)).refs,[]);
assert.equal(scanTerrainReferences(terrainFixture(9)).supported,false);
assert.equal(scanTerrainReferences(Buffer.from([1,2])).supported,false);
assert.deepEqual(scanTerrainReferences(terrainFixture(8,[{detail:'bad'}])).unknown,['"bad"']);
const validTerrain=terrainFixture(8,[{detail:uuid,normal:dep}]);
assert.throws(()=>scanTerrainReferences(validTerrain.subarray(0,-1)),/Malformed Terrain/);
const negativeTerrain=Buffer.from(validTerrain);negativeTerrain.writeInt32LE(-1,24);assert.throws(()=>scanTerrainReferences(negativeTerrain),/height count/);
const hugeTerrain=Buffer.from(validTerrain);hugeTerrain.writeInt32LE(0x7fffffff,24);assert.throws(()=>scanTerrainReferences(hugeTerrain),/height count/);
assert.throws(()=>scanTerrainReferences(Buffer.concat([validTerrain,Buffer.from([1])])),/trailing data/);
const scan=scanSerializedReferences(JSON.stringify([{__uuid__:uuid},{nested:{__uuid__:dep}},{__uuid__:uuid},{__uuid__:'bad'},{text:missing}]));
assert.deepEqual(scan.refs.sort(),[uuid,dep].sort());assert.deepEqual(scan.unknown,['bad']);

(async()=>{
 const Module=require('node:module'),original=Module._load;
 const modulePath=require.resolve('../src/SplineAuthoringAssetPackage');
 const interopPath=require.resolve('../src/SplineJsonInterop');
 const fixture={version:12,roots:[]};
 const stub={parseSplineAuthoringGroupJSON:()=>fixture,serializeSplineAuthoringGroupJSON:()=>JSON.stringify(fixture)+'\n',
 collectPortableAssetReferences:()=>[{uuid,type:'cc.Prefab',label:'Prefab'}],createPortableAssetMapping:()=>({format:'cocos-splines/asset-mapping',version:1,entries:[{sourceUuid:uuid,targetUuid:uuid,type:'cc.Prefab'}]}),parsePortableAssetMapping:input=>JSON.parse(input)};
 delete require.cache[modulePath];
 Module._load=function(id,parent,...args){if(parent?.filename===modulePath&&id==='./SplineJsonInterop')return stub;return original.call(this,id,parent,...args);};
 let workflow;try{workflow=require(modulePath);}finally{Module._load=original;}
 const project=fs.mkdtempSync(path.join(os.tmpdir(),'spl-package-')),root=path.join(project,'assets');
 try{
   fs.mkdirSync(root);
   const prefab=path.join(root,'A.prefab'),material=path.join(root,'B.mtl');
   fs.writeFileSync(prefab,JSON.stringify([{__uuid__:dep},{__uuid__:missing}]));
   fs.writeFileSync(prefab+'.meta',JSON.stringify({uuid}));
   fs.writeFileSync(material,JSON.stringify({__uuid__:uuid}));
   fs.writeFileSync(material+'.meta',JSON.stringify({uuid:dep}));
   const entries=new Map([[uuid,{type:'cc.Prefab',file:prefab}],[dep,{type:'cc.Material',file:material}]]);
   const request=async(_channel,method,id)=>{
     const x=entries.get(id);if(!x)return null;
     if(method==='query-asset-info')return {uuid:id,type:x.type};
     if(method==='query-url')return 'db://assets/'+path.basename(x.file);
     if(method==='query-path')return x.file;
     throw Error('Unexpected request '+method);
   };
   const plan=await workflow.collectAssetPackage('{}',{project,request});
   assert.equal(plan.files.size,2);assert.equal(plan.manifest.entries.length,2);
   assert.equal(plan.manifest.complete,false);assert.equal(plan.manifest.unresolved[0].uuid,missing);
   assert.equal(plan.manifest.files[0].sha256.length,64);
   const target=path.join(project,'bundle.spline-package');
   const result=workflow.writeAssetPackage(target,plan,{project});
   assert.equal(result.files,2);assert.equal(fs.readFileSync(path.join(target,'assets/A.prefab'),'utf8'),fs.readFileSync(prefab,'utf8'));
   assert.equal(JSON.parse(fs.readFileSync(path.join(target,'manifest.json'),'utf8')).format,'cocos-splines/asset-package');
   const verified=workflow.readVerifiedAssetPackage(path.join(target,'manifest.json'));
   assert.equal(verified.files.size,2);
   const dest=path.join(project,'destination'),destRoot=path.join(dest,'assets');fs.mkdirSync(destRoot,{recursive:true});
   const noAssets=async()=>null;
   let review=await workflow.planAssetPackageImport(verified,{project:dest,request:noAssets});
   assert.deepEqual(review.counts,{new:2,reuse:0,conflict:0});assert.equal(review.canPrepareInstall,false);
   assert.equal(fs.readdirSync(destRoot).length,0);
   const info=async(_ch,method,id)=>{
     if(id===missing&&method==='query-asset-info')return {uuid:missing,type:'cc.Texture2D'};
     return null;
   };
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:info});
   assert.equal(review.canPrepareInstall,true);
   fs.copyFileSync(prefab,path.join(destRoot,'A.prefab'));fs.copyFileSync(prefab+'.meta',path.join(destRoot,'A.prefab.meta'));
   const indexed=async(_ch,method,id)=>{
     if(method==='query-uuid'&&id==='db://assets/A.prefab')return uuid;
     if(method==='query-asset-info'&&id===uuid)return {uuid,type:'cc.Prefab'};
     if(method==='query-url'&&id===uuid)return 'db://assets/A.prefab';
     return info(_ch,method,id);
   };
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});
   assert.deepEqual(review.counts,{new:1,reuse:1,conflict:0});
   fs.appendFileSync(path.join(destRoot,'A.prefab'),' ');
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});assert.equal(review.counts.conflict,1);
   fs.writeFileSync(path.join(destRoot,'b.MTL'),'case alias');
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});assert.equal(review.counts.conflict,2);
   const manifestFile=path.join(target,'manifest.json'),manifestRaw=fs.readFileSync(manifestFile);
   // Simulate AssetDB indexing only after refresh. Existing files are never rewritten.
   const installDest=path.join(project,'install-destination'),installRoot=path.join(installDest,'assets');
   fs.mkdirSync(installRoot,{recursive:true});
   let indexedAfterRefresh=false,refreshes=0,failRefresh=false,wrongType=false;
   const installRequest=async(_channel,method,id)=>{
     if(method==='refresh-asset'){
       refreshes++;indexedAfterRefresh=true;
       if(failRefresh){failRefresh=false;throw Error('simulated refresh failure');}
       return true;
     }
     if(id===missing&&method==='query-asset-info')return {uuid:missing,type:'cc.Texture2D'};
     const rows=[[uuid,'A.prefab','cc.Prefab'],[dep,'B.mtl','cc.Material']];
     for(const [asset,name,type] of rows){
       if(!indexedAfterRefresh||!fs.existsSync(path.join(installRoot,name)))continue;
       if(method==='query-uuid'&&id==='db://assets/'+name)return asset;
       if(method==='query-url'&&id===asset)return 'db://assets/'+name;
       if(method==='query-asset-info'&&id===asset)return {uuid:asset,type:wrongType?'cc.Wrong':type};
     }
     return null;
   };
   const installOptions={project:installDest,request:installRequest};
   const approval=await workflow.planAssetPackageImport(verified,installOptions);
   assert.equal(approval.canPrepareInstall,true);
   fs.writeFileSync(path.join(installRoot,'A.prefab'),'collision after approval');
   await assert.rejects(()=>workflow.installVerifiedAssetPackage(manifestFile,approval,installOptions),/conflicts|changed/);
   assert.equal(fs.readFileSync(path.join(installRoot,'A.prefab'),'utf8'),'collision after approval');
   fs.unlinkSync(path.join(installRoot,'A.prefab'));
   failRefresh=true;
   await assert.rejects(()=>workflow.installVerifiedAssetPackage(manifestFile,approval,installOptions),/rolled back/);
   assert.deepEqual(fs.readdirSync(installRoot),[]);
   wrongType=true;
   await assert.rejects(()=>workflow.installVerifiedAssetPackage(manifestFile,approval,installOptions),/readback failed/);
   assert.deepEqual(fs.readdirSync(installRoot),[]);wrongType=false;
   const installed=await workflow.installVerifiedAssetPackage(manifestFile,approval,installOptions);
   assert.equal(installed.installed,2);assert.equal(installed.reused,0);
   assert.deepEqual(installed.plan.counts,{new:0,reuse:2,conflict:0});
   assert.equal(fs.readFileSync(path.join(installRoot,'A.prefab'),'utf8'),fs.readFileSync(prefab,'utf8'));
   const oldRefreshes=refreshes,reuseApproval=await workflow.planAssetPackageImport(verified,installOptions);
   const reused=await workflow.installVerifiedAssetPackage(manifestFile,reuseApproval,installOptions);
   assert.equal(reused.installed,0);assert.equal(reused.reused,2);assert.equal(refreshes,oldRefreshes);
   // One pre-existing asset remains untouched when the other asset fails install.
   fs.unlinkSync(path.join(installRoot,'B.mtl'));fs.unlinkSync(path.join(installRoot,'B.mtl.meta'));
   const partialApproval=await workflow.planAssetPackageImport(verified,installOptions);
   assert.deepEqual(partialApproval.counts,{new:1,reuse:1,conflict:0});
   failRefresh=true;
   await assert.rejects(()=>workflow.installVerifiedAssetPackage(manifestFile,partialApproval,installOptions),/rolled back/);
   assert.deepEqual(fs.readdirSync(installRoot).sort(),['A.prefab','A.prefab.meta']);
   // Simulate another writer changing a newly installed file while refreshing.
   const changedRequest=async(...args)=>{
     if(args[1]==='refresh-asset'&&fs.existsSync(path.join(installRoot,'B.mtl'))){
       fs.appendFileSync(path.join(installRoot,'B.mtl'),' external edit');throw Error('refresh interrupted');
     }
     return installRequest(...args);
   };
   await assert.rejects(()=>workflow.installVerifiedAssetPackage(manifestFile,partialApproval,{...installOptions,request:changedRequest}),/rollback incomplete/);
   assert(fs.readFileSync(path.join(installRoot,'B.mtl'),'utf8').endsWith(' external edit'));
   assert(fs.existsSync(path.join(installRoot,'B.mtl.meta')));
   const corrupt=JSON.parse(manifestRaw);corrupt.files[0].path='assets/../outside.prefab';
   fs.writeFileSync(manifestFile,JSON.stringify(corrupt));assert.throws(()=>workflow.readVerifiedAssetPackage(manifestFile),/path/i);
   fs.writeFileSync(manifestFile,manifestRaw);
   fs.writeFileSync(path.join(target,'unexpected.txt'),'extra');assert.throws(()=>workflow.readVerifiedAssetPackage(manifestFile),/Unexpected package/);fs.unlinkSync(path.join(target,'unexpected.txt'));
   fs.appendFileSync(path.join(target,'assets/A.prefab'),' ');assert.throws(()=>workflow.readVerifiedAssetPackage(manifestFile),/budget|checksum/);
   fs.copyFileSync(prefab,path.join(target,'assets/A.prefab'));
   assert.throws(()=>workflow.writeAssetPackage(target,plan,{project}));
   assert.throws(()=>workflow.writeAssetPackage(path.join(root,'bad.spline-package'),plan,{project}));
   fs.appendFileSync(prefab,' ');assert.throws(()=>workflow.writeAssetPackage(path.join(project,'changed.spline-package'),plan,{project}),/changed/);
   fs.writeFileSync(prefab,JSON.stringify([{__uuid__:dep},{__uuid__:missing}]));
   const fresh=await workflow.collectAssetPackage('{}',{project,request});
   let guards=0;
   assert.throws(()=>workflow.writeAssetPackage(path.join(project,'failed.spline-package'),fresh,{project,guard(){if(++guards===4)throw Error('test abort');}}),/test abort/);
   assert.equal(fs.existsSync(path.join(project,'failed.spline-package')),false);
   fs.writeFileSync(prefab+'.meta',JSON.stringify({uuid:dep}));
   await assert.rejects(()=>workflow.collectAssetPackage('{}',{project,request}),/UUID mismatch/);
   entries.delete(uuid);await assert.rejects(()=>workflow.collectAssetPackage('{}',{project,request}),/Required asset/);
 }finally{fs.rmSync(project,{recursive:true,force:true});delete require.cache[modulePath];}
 console.log('AUTHORING ASSET PACKAGE V2 PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
