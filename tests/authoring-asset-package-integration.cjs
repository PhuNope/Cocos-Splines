'use strict';
// Cross-layer fixture: real authoring parser, real filesystem package workflow,
// simulated AssetDB only. Never claim these are imported native asset binaries.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const interop=require('../src/SplineJsonInterop'),pkg=require('../src/SplineAuthoringAssetPackage');
module.exports=async function verifyAuthoringPackageMatrix(fixtures){
    assert.equal(fixtures.length,29);
    const models=fixtures.map((json,i)=>{
        const model=interop.parseSplineAuthoringGroupJSON(json);assert.equal(model.version,i+1);
        assert.equal(interop.serializeSplineAuthoringGroupJSON(model),json);
        assert(interop.assertAuthoringGroupParity(model,JSON.parse(json)));
        return model;
    });
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'spl-authoring-matrix-'));
    const source=path.join(root,'source'),src=path.join(source,'assets');fs.mkdirSync(src,{recursive:true});
    const refsByVersion=models.map(model=>interop.collectPortableAssetReferences(model));
    const assets=new Map(),files=new Map();
    const typeExt={'cc.Prefab':'.prefab','cc.Material':'.mtl','cc.Mesh':'.fbx','cc.JsonAsset':'.json','cc.TerrainAsset':'.terrain'};
    const texture='d1111111-1111-4111-8111-111111111111',detail='d2222222-2222-4222-8222-222222222222',normal='d3333333-3333-4333-8333-333333333333';
    const terrainFixture=require('./fixtures/terrain-binary-fixture.cjs');
    try{
        for(const ref of refsByVersion.flat()){
            if(assets.has(ref.uuid)){assert.equal(assets.get(ref.uuid).type,ref.type);continue;}
            const sourceUuid=ref.uuid.split('@')[0],ext=typeExt[ref.type];assert(ext,'Unexpected direct type '+ref.type);
            if(!files.has(sourceUuid)){
                const name=sourceUuid+ext;
                // Opaque sentinel bytes exercise file preservation, not native parsing.
                const bytes=ext==='.terrain'?terrainFixture(8,[{detail,normal},{detail,normal}],64):ext==='.fbx'?Buffer.from([0x54,0x45,0x52,0x52,0,255]):Buffer.from(JSON.stringify({fixture:ref.type}));
                const metadata={uuid:sourceUuid};
                if(ext==='.terrain')metadata.userData={texture:{__uuid__:texture}};
                fs.writeFileSync(path.join(src,name),bytes);fs.writeFileSync(path.join(src,name+'.meta'),JSON.stringify(metadata));
                files.set(sourceUuid,{name,uuid:sourceUuid,type:sourceUuid===ref.uuid?ref.type:'cc.Asset'});
            }
            assets.set(ref.uuid,{uuid:ref.uuid,type:ref.type,sourceUuid});
        }
        const detailName=detail+'.png';fs.writeFileSync(path.join(src,detailName),Buffer.from([137,80,78,71]));fs.writeFileSync(path.join(src,detailName+'.meta'),JSON.stringify({uuid:detail}));
        files.set(detail,{name:detailName,uuid:detail,type:'cc.Texture2D'});
        const sourceRequest=async(_ch,method,id)=>{
            const asset=assets.get(id)||files.get(id);
            if(!asset)return null;
            if(method==='query-asset-info')return {uuid:id,type:asset.type};
            const file=files.get(asset.sourceUuid||id);
            if(method==='query-url')return 'db://assets/'+file.name;
            if(method==='query-path')return path.join(src,file.name);
            return null;
        };
        for(let i=0;i<models.length;i++){
            const version=i+1,json=fixtures[i],refs=refsByVersion[i];
            if(!refs.length){await assert.rejects(()=>pkg.collectAssetPackage(json,{project:source,request:sourceRequest}),/no portable asset references/);continue;}
            const benderOnly=version===28?refs.filter(r=>!refsByVersion[26].some(old=>old.uuid===r.uuid)):[];
            if(version===28){
                assert.deepEqual(benderOnly.map(r=>r.type).sort(),['cc.Material','cc.Mesh']);
                for(const ref of benderOnly)for(const failure of [null,{uuid:ref.uuid,type:'cc.Prefab'}]){
                    const request=(ch,method,id)=>method==='query-asset-info'&&id===ref.uuid?Promise.resolve(failure):sourceRequest(ch,method,id);
                    await assert.rejects(()=>pkg.collectAssetPackage(json,{project:source,request}),/Required asset missing or wrong type/);
                }
            }
            const plan=await pkg.collectAssetPackage(json,{project:source,request:sourceRequest});
            if(version===28)assert(plan.manifest.warnings.some(w=>w.includes('V28 packages source assets only')));
            assert.equal(plan.manifest.groupVersion,version);assert.equal(plan.manifest.required,refs.length);assert.equal(plan.manifest.complete,false);
            assert.deepEqual(plan.manifest.entries.filter(e=>e.required).map(e=>[e.uuid,e.type]).sort(),refs.map(e=>[e.uuid,e.type]).sort());
            const folder=path.join(root,'v'+version+'.spline-package'),manifest=path.join(folder,'manifest.json');
            pkg.writeAssetPackage(folder,plan,{project:source});
            const checked=pkg.readVerifiedAssetPackage(manifest);
            if(version===28){
                const original=fs.readFileSync(manifest);
                for(const ref of benderOnly){
                    const omitted=JSON.parse(original);omitted.entries=omitted.entries.filter(e=>e.uuid!==ref.uuid);
                    fs.writeFileSync(manifest,JSON.stringify(omitted));assert.throws(()=>pkg.readVerifiedAssetPackage(manifest),/Required asset absent/);
                    const wrong=JSON.parse(original);wrong.entries.find(e=>e.uuid===ref.uuid).type='cc.Prefab';
                    fs.writeFileSync(manifest,JSON.stringify(wrong));assert.throws(()=>pkg.readVerifiedAssetPackage(manifest),/Invalid package asset entry/);
                }
                fs.writeFileSync(manifest,original);
            }
            assert(interop.assertAuthoringGroupParity(models[i],checked.model));
            const expected=interop.createPortableAssetMapping(models[i]);
            assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder,'asset-mapping.json'),'utf8')),expected);
            assert.equal(checked.files.size,new Set(refs.map(r=>r.uuid.split('@')[0])).size+(refs.some(r=>r.type==='cc.TerrainAsset')?1:0));
            const dest=path.join(root,'dest'+version),destAssets=path.join(dest,'assets');fs.mkdirSync(destAssets,{recursive:true});
            let refreshed=false,hasTexture=false,normalizeMeta=false;
            const destRequest=async(_ch,method,id)=>{
                if(method==='refresh-asset'){
                    refreshed=true;
                    if(normalizeMeta){
                        normalizeMeta=false;
                        const t=[...checked.files.values()].find(f=>f.path.endsWith('.terrain'));
                        const file=path.join(dest,t.path+'.meta');
                        const meta=JSON.parse(fs.readFileSync(file,'utf8'));meta.importerVersion='native-simulated';
                        fs.writeFileSync(file,JSON.stringify(meta)); 
                    }
                    return true;
                }
                if([texture,normal].includes(id)&&method==='query-asset-info')return hasTexture?{uuid:id,type:'cc.Texture2D'}:null;
                if(!refreshed)return null;
                if(method==='query-uuid'){
                    const f=[...files.values()].find(x=>'db://assets/'+x.name===id);
                    return f&&fs.existsSync(path.join(destAssets,f.name))?f.uuid:null;
                }
                const asset=assets.get(id)||files.get(id),file=asset&&files.get(asset.sourceUuid||id);
                if(!file||!fs.existsSync(path.join(destAssets,file.name)))return null;
                if(method==='query-asset-info')return {uuid:id,type:asset.type};
                if(method==='query-url')return 'db://assets/'+file.name;
                return null;
            };
            const opts={project:dest,request:destRequest};
            let approval=await pkg.planAssetPackageImport(checked,opts);
            if(refs.some(r=>r.type==='cc.TerrainAsset')){
                assert(plan.manifest.warnings.some(w=>w.includes('Terrain binary dependency coverage')));
                assert.deepEqual(plan.manifest.unresolved.map(x=>x.uuid).sort(),[texture,normal].sort());
                assert(plan.manifest.entries.some(e=>e.uuid===detail&&!e.required&&e.type==='cc.Texture2D'));
                const original=fs.readFileSync(manifest),omitted=JSON.parse(original);
                omitted.unresolved=omitted.unresolved.filter(e=>e.uuid!==normal);
                fs.writeFileSync(manifest,JSON.stringify(omitted));assert.throws(()=>pkg.readVerifiedAssetPackage(manifest),/Undeclared Terrain texture dependency/);
                fs.writeFileSync(manifest,original);
                assert.equal(approval.canPrepareInstall,false);hasTexture=true;
                approval=await pkg.planAssetPackageImport(checked,opts);
                assert.equal(approval.dependencies[0].status,'present-unverified');
            }
            assert.equal(approval.canPrepareInstall,true);
            const installed=await pkg.installVerifiedAssetPackage(manifest,approval,opts);
            assert.equal(installed.installed,checked.files.size);assert.equal(installed.complete,false);
            assert(interop.assertAuthoringGroupParity(models[i],interop.parseSplineAuthoringGroupJSON(installed.authoring)));
            for(const file of checked.files.values()){
                assert.deepEqual(fs.readFileSync(path.join(dest,file.path)),file.bytesData);
                assert.deepEqual(fs.readFileSync(path.join(dest,file.path+'.meta')),file.metaData);
            }
            const reused=await pkg.installVerifiedAssetPackage(manifest,installed.plan,opts);
            assert.equal(reused.installed,0);assert.equal(reused.reused,checked.files.size);
            if(version===28){
                for(const ref of benderOnly){
                    const wrongRequest=(ch,method,id)=>method==='query-asset-info'&&id===ref.uuid?Promise.resolve({uuid:id,type:'cc.Prefab'}):destRequest(ch,method,id);
                    const blocked=await pkg.planAssetPackageImport(checked,{project:dest,request:wrongRequest});
                    assert.equal(blocked.canPrepareInstall,false);
                    assert(blocked.items.some(item=>item.reasons.some(reason=>reason.includes('wrong UUID or type')&&reason.includes(ref.uuid))));
                }
            }
            if(version===25){
                // Source bytes match; importer-mutated metadata remains a conflict.
                const t=[...checked.files.values()].find(f=>f.path.endsWith('.terrain'));
                const metaPath=path.join(dest,t.path+'.meta'),meta=JSON.parse(fs.readFileSync(metaPath,'utf8'));
                meta.importerVersion='native-simulated';fs.writeFileSync(metaPath,JSON.stringify(meta));
                const blocked=await pkg.planAssetPackageImport(checked,opts);
                assert.equal(blocked.canPrepareInstall,false);
                assert(blocked.items.find(x=>x.path===t.path).reasons.some(r=>r.includes('metadata')));
                assert.deepEqual(blocked.items.find(x=>x.path===t.path).metadataDiagnostic.categories,['importer']);
                const evidence=blocked.items.find(x=>x.path===t.path).metadataReview;
                assert.equal(evidence.decision,'structural-review-required');assert(evidence.sourceMatches&&evidence.identityMatches);
                assert.equal(evidence.automaticAcceptance,false);
                // Start clean and simulate a metadata change during refresh.
                for(const file of checked.files.values()){fs.unlinkSync(path.join(dest,file.path));fs.unlinkSync(path.join(dest,file.path+'.meta'));}
                refreshed=false;normalizeMeta=true;
                const fresh=await pkg.planAssetPackageImport(checked,opts);
                await assert.rejects(()=>pkg.installVerifiedAssetPackage(manifest,fresh,opts),error=>{
                    assert.match(error.message,/rollback incomplete/);
                    assert.equal(error.packageDiagnostic.stage,'post-refresh-before-rollback');
                    assert.equal(error.packageDiagnostic.plan.items.find(x=>x.path===t.path).metadataDiagnostic.classification,'metadata-fields-changed');
                    assert(error.packageDiagnostic.retainedPaths.includes(t.path));return true;
                });
                assert(fs.existsSync(path.join(dest,t.path)));assert(JSON.parse(fs.readFileSync(metaPath,'utf8')).importerVersion);
                assert.deepEqual(fs.readdirSync(destAssets).sort(),[path.basename(t.path),path.basename(t.path)+'.meta'].sort());
            }
        }
        console.log('AUTHORING PACKAGE MATRIX PASS: V1–V29 parser parity, typed direct assets, package export/verify/install/reuse and Terrain metadata conflict; AssetDB mock only.');
    }finally{fs.rmSync(root,{recursive:true,force:true});}
};
