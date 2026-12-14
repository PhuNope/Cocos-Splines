'use strict';
const NAME='cocos-splines';
const {parseSvg,parseSvgPaths,exportSvg}=require('./SplineSvgConverter');
const {parseSplineJSON,serializeSplineJSON,parseSplineAuthoringJSON,serializeSplineAuthoringJSON,assertAuthoringParity,AUTHORING_GROUP_FORMAT,GROUP_WRAPPER,identityTransform,parseSplineAuthoringGroupJSON,serializeSplineAuthoringGroupJSON,groupAuthoringStats,assertAuthoringGroupParity,portableComponentFields}=require('./SplineJsonInterop');
const {installSplineExamples}=require('./SplineExampleInstaller');
const {validateJsonSettings,readJsonSettings,saveJsonSettings}=require('./SplineJsonSettings');
const {listJsonProperties,editJsonProperty}=require('./SplineJsonSettingsProperties');
const {stagePortableBenderHierarchy}=require('./SplineBenderAuthoringStaging');
const path=require('node:path');
function placementCapture(nodeUuid){
    let buildSha=null;
    try{
        const fs=require('node:fs'),file=path.join(__dirname,'../PREVIEW_BUILD.txt'),stat=fs.lstatSync(file);
        if(stat.isFile()&&stat.size<=8192){
            const matches=[...fs.readFileSync(file,'utf8').matchAll(/^Commit: ([a-f0-9]{40})\r?$/gim)];
            if(matches.length===1)buildSha=matches[0][1].toLowerCase();
        }
    }catch(_){/* non-preview package: no known build SHA */}
    return {nodeUuid,pluginVersion:require('../package.json').version,buildSha,capturedAt:new Date().toISOString()};
}
const {formatTextureInspection}=require('./SplineLodTextureInspection');
const {makeReport,writeNewHealthReport}=require('./SplineLodHealthReport');
const {writeLodQaFixture}=require('./SplineLodQaFixture');
const {canonicalGraphJSON,readGraphFile,writeGraphFile,readSharedGraphSnapshot,
    saveSharedGraphIfUnchanged}=require('./SplineGeometryGraphAssetWorkflow');
const {createExampleGalleryWorkflow}=require('./SplineExampleSceneWorkflow');
const {formatProfile}=require('./SplineGeometryProfileEditor');
const {readProfileSnapshot,saveProfileIfUnchanged}=require('./SplineGeometryProfileAssetWorkflow');
const {createProfilePreset}=require('./SplineGeometryProfileLibrary');
const {writeNewProfileAsset}=require('./SplineGeometryProfileExport');
const {buildBakedModel,buildPbrGlb,buildAllPbrGlb,buildPbrLodPackage,preflightPbrLodPackage,writeNewPbrLodPackage,writeNewBakedMesh}=require('./SplineGeometryMeshBake');
const {readLodPackage,resolveLodPrefabs,assertLodPrefabsCurrent,createLodGroupWorkflow,formatLodDiagnostics,formatLodAudit,refreshLodBaselineWorkflow,formatSceneLodHealth}=require('./SplinePbrLodGroup');
let lodGroupBusy=false;
let authoringAssetInstallBusy=false;
const {validateTextureOptions,buildBakedTexture,writeNewBakedTexture,buildPbrTextureSet,writeNewPbrTextureSet}=require('./SplineGeometryTexturePng');
const {validatePbrExport}=require('./SplinePbrExportValidation');
const {createLodSourceProof,compareLodSourceProof}=require('./SplinePbrLodProvenance');
const {loadSourceTextureSlots,loadOrmTextureSlots,loadNormalTextureSlots,loadPbrTextureSlots,loadPbrOutputSlots,fingerprintPbrSource}=require('./SplineGeometryTextureAssetSource');
const {preflightPbrMaterial,createPbrMaterial}=require('./SplinePbrMaterialAsset');
const {prepareRecordedAssignment,commitRecordedAssignment,prepareMaterialSwitch,commitMaterialSwitch,inspectMaterialHistory,resolveMaterialHistoryAssets,compareSourceFingerprint,digest}=require('./SplinePbrMaterialAssignment');
const {planKnotPositions,planSurfaceKnotPositions,transformFrame,validatedKnots}=require('./SplineKnotEditMath');
const {commitKnotEdits}=require('./SplineBatchEditTransaction');
const {commitJunctionTangent}=require('./SplineJunctionTangentTransaction');
const {commitJunctionBrokenConversion}=require('./SplineJunctionConversionTransaction');
const {parseFanoutTargets,validateFanoutPlan,commitJunctionFanout}=require('./SplineJunctionFanoutEditor');
const {validateMultiJunctionPlan,commitMultiJunctionRoute,joinGeometryExpectation,reviewJoinGeometry}=require('./SplineJunctionRouteEditor');
const {validateRouteCost,validateRoutePolicy}=require('./SplineJunctionRouteCost');
const {validateRouteAdmission}=require('./SplineRouteAdmission');
const {validateSeamMode}=require('./SplineJunctionSeamMath');
const {finiteQuat:validCopyQuat,planCopiedKnot}=require('./SplineTopologyCopyMath');
const {appearanceWrites,validateContainerAppearance,validateContinuousCopyProof,validateAdaptiveCopyBoundaries,validateAdaptiveCopyWork,validateAdaptiveCornerAngle}=require('./SplineTopologyCopyPolicy');
let sharedGraphSaveBusy=false;
let profileAssetSaveBusy=false;
let profileAssetExportBusy=false;
let meshBakeBusy=false;
function singleGraphSelection(){
    const ids=selected();
    if(ids.length!==1||!ids[0])throw Error('Select exactly one Geometry Graph Renderer Node.');
    return ids[0];
}
function requiredGraphAssetUuid(info){
    if(!info?.ok||!info.assetMode||typeof info.assetUuid!=='string'||!info.assetUuid)
        throw Error(info?.error||'Select an active renderer using a native shared JsonAsset.');
    return info.assetUuid;
}
async function resolveSharedGraphSource(assetUuid){
    const project=Editor.Project?.path;
    if(typeof project!=='string'||!path.isAbsolute(project))
        throw Error('Project root unavailable.');
    const url=await Editor.Message.request('asset-db','query-url',assetUuid);
    if(typeof url!=='string'||!url.startsWith('db://assets/')||
       url.includes('\\')||url.includes('?')||url.includes('#'))
        throw Error('Shared graph source is not a project Assets JsonAsset.');
    const file=await Editor.Message.request('asset-db','query-path',assetUuid);
    if(typeof file!=='string')throw Error('Cannot resolve the shared Graph asset on disk.');
    return {url,file,root:path.join(project,'assets')};
}
let authoredItineraryEditBusy=false;
function selected(){return Editor.Selection.getSelected('node')||[];}
// Editor.Selection.select() ADDS a selection in Creator 3.8.
// Use a single-selection helper for all Inspector navigation actions.
function selectOnly(uuid){
    if(!uuid) return;
    const current=selected();
    if(current.length===1&&current[0]===uuid)return;
    Editor.Selection.clear('node');
    Editor.Selection.select('node',uuid);
}
async function invokeScene(method,...args){return Editor.Message.request('scene','execute-scene-script',{name:NAME,method,args});}
async function verifySelectedLodSource(uuid,expected,assets,assertCurrent){
    if(!expected)return {status:'unrecorded'};
    if(uuid!==expected.nodeUuid)return {status:'identity-mismatch'};
    await assertCurrent();
    const r=await invokeScene('snapshotGeometryGraphPbrLodPackage',uuid,expected.outputIds[0],expected.all);
    await assertCurrent();
    if(!r?.ok)throw Error(r?.error||'Unable to capture source renderer.');
    const identity=r.snapshot?.sourceIdentity;
    if(identity?.sceneUuid!==expected.sceneUuid||identity?.nodeUuid!==expected.nodeUuid||identity?.componentUuid!==expected.componentUuid)
        return {status:'identity-mismatch'};
    const outputs=await loadPbrOutputSlots(r.snapshot.levels[0].outputs,{assetsRoot:assets,request:(...args)=>Editor.Message.request(...args),
        assertCurrent:()=>{if(singleGraphSelection()!==uuid||Editor.Project?.path!==path.dirname(assets))throw Error('Selection or project changed during source verification.');}});
    await assertCurrent();
    const now=await invokeScene('snapshotGeometryGraphPbrLodPackage',uuid,expected.outputIds[0],expected.all);
    await assertCurrent();
    if(!now?.ok||digest(now.snapshot)!==digest(r.snapshot))throw Error('Renderer changed during source verification.');
    return compareLodSourceProof(expected,createLodSourceProof(r.snapshot,outputs,{mode:expected.all?'pbrGlbAll':'pbrGlb'}));
}
async function checkRecordedPbrSource(uuid,outputId,check,root,assertCurrent){
    if(!check?.fingerprint)return {status:'unrecorded'};
    const r=await invokeScene('queryPbrRecordedSources',uuid,outputId,check.original);assertCurrent();
    if(!r?.ok)throw Error(r?.error||'Original material capture unavailable.');
    const loaded=await loadPbrTextureSlots(r.output,{assetsRoot:path.join(root,'assets'),request:(...args)=>Editor.Message.request(...args),assertCurrent});
    assertCurrent();
    const now=await invokeScene('queryPbrRecordedSources',uuid,outputId,check.original);assertCurrent();
    if(!now?.ok||digest(now.output)!==digest(r.output))throw Error('Original material settings changed during content verification.');
    return compareSourceFingerprint(check.fingerprint,fingerprintPbrSource(r.output,loaded));
}
function uuidResult(value){return Array.isArray(value)?value[0]:value;}
async function makeNode(parent,name){
    const result=await Editor.Message.request('scene','create-node',{parent,name,snapshot:false});
    const id=uuidResult(result);
    if(typeof id!=='string'||!id)throw new Error(`create-node failed: ${JSON.stringify(result)}`);
    return id;
}
async function component(node,type){await Editor.Message.request('scene','create-component',{uuid:node,component:type});}
async function position(node,xyz){
    const ok=await Editor.Message.request('scene','set-property',{
        uuid:node,path:'position',dump:{type:'cc.Vec3',value:{x:xyz[0],y:xyz[1],z:xyz[2]}},record:false});
    if(ok===false)throw new Error(`Cannot set position of ${node}`);
}
async function property(root,index,key,value,type,record=true){
    const result=await Editor.Message.request('scene','set-property',{
        uuid:root,path:`__comps__.${index}.${key}`,dump:{type,value},record});
    if(result===false||(result&&result.ok===false))throw new Error(`set-property failed for ${key}`);
}
async function snapshot(){
    const result=await Editor.Message.request('scene','snapshot');
    if(result===false||(result&&typeof result==='object'&&result.ok===false))
        throw Error('Scene snapshot was rejected.');
    return result;
}
/** Author a genuine Node serialized field; never use computed Gizmo ports. */
async function setNodeSerialized(uuid,path,type,value){
    const response=await Editor.Message.request('scene','set-property',{
        uuid,path,dump:{type,value},record:false,
    });
    if(response===false||(response&&response.ok===false))
        throw Error('Cannot serialize '+path+' for '+uuid);
}
async function setKnotValue(uuid,key,value,fallbackType,record=false){
    const dump=await Editor.Message.request('scene','query-node',uuid);
    const comps=dump?.__comps__||[];
    const idx=comps.findIndex(c=>c.type==='Splines.SplineKnot'||String(c.type||'').endsWith('SplineKnot')||(c.value?.mode&&c.value?.tangentIn&&c.value?.tangentOut));
    if(idx<0)throw new Error(`Missing SplineKnot on ${uuid}`);
    const prop=comps[idx].value?.[key];
    const result=await Editor.Message.request('scene','set-property',{
        uuid,path:`__comps__.${idx}.${key}`,dump:{type:prop?.type||fallbackType,value},record,
    });
    if(result===false||(result&&result.ok===false))throw new Error(`Cannot set ${key}`);
}
function vec(x){
    if(!Array.isArray(x)||x.length!==3||!x.every(v=>typeof v==='number'&&Number.isFinite(v)))throw new Error('Vec3 phải là [x,y,z] hữu hạn.');
    return {x:x[0],y:x[1],z:x[2]};
}
function decodeJSON(input){
    if(typeof input!=='string'||input.length>200000)throw new Error('JSON phải nhỏ hơn 200 KB.');
    const obj=JSON.parse(input);
    if(!obj||!Array.isArray(obj.knots)||obj.knots.length<2||obj.knots.length>512)throw new Error('Cần từ 2 đến 512 knots.');
    return {closed:obj.closed===true,knots:obj.knots.map((k,i)=>{
        if(!k||!Number.isInteger(k.mode)||k.mode<0||k.mode>4)throw new Error(`Knot ${i}: mode phải từ 0 đến 4.`);
        const r={position:vec(k.position),tangentIn:vec(k.tangentIn),tangentOut:vec(k.tangentOut),mode:k.mode,tension:Number.isFinite(k.tension)?Math.max(0,k.tension):1/3};
        if(k.eulerDegrees)r.eulerDegrees=vec(k.eulerDegrees);
        return r;
    })};
}

async function writeAuthoringTransform(id,value){
    const xyz=arr=>({x:arr[0],y:arr[1],z:arr[2]});
    await setNodeSerialized(id,'position','cc.Vec3',xyz(value.position));
    await setNodeSerialized(id,'rotation','cc.Quat',{...xyz(value.rotation),w:value.rotation[3]});
    await setNodeSerialized(id,'scale','cc.Vec3',xyz(value.scale));
}
async function writeAuthoringSpline(root,data,guard){
    const xyz=arr=>({x:arr[0],y:arr[1],z:arr[2]});
    const quat=arr=>({...xyz(arr),w:arr[3]});
    const writeTransform=async(id,value)=>{
        await setNodeSerialized(id,'position','cc.Vec3',xyz(value.position));
        await setNodeSerialized(id,'rotation','cc.Quat',quat(value.rotation));
        await setNodeSerialized(id,'scale','cc.Vec3',xyz(value.scale));
    };
    const addChecked=async(id,type)=>{
        const r=await Editor.Message.request('scene','create-component',{uuid:id,component:type});
        if(r===false||r?.ok===false)throw Error('Cannot create '+type);
    };
    await addChecked(root,'Splines.SplineContainer');
    await writeTransform(root,data.localTransform);
    await property(root,0,'dimension',data.dimension,'Enum',false);
    await property(root,0,'samplesPerCurve',data.samplesPerCurve,'Integer',false);
    for(let i=0;i<data.knots.length;i++){
        guard();
        const k=data.knots[i],id=await makeNode(root,'Knot '+String(i).padStart(3,'0'));
        await addChecked(id,'Splines.SplineKnot');
        await writeTransform(id,k.localTransform);
        await setKnotValue(id,'mode',k.mode,'Enum');
        await setKnotValue(id,'tension',k.tension,'Float');
        await setKnotValue(id,'tangentsInKnotSpace',k.tangentsInKnotSpace,'Boolean');
        await setKnotValue(id,'tangentIn',xyz(k.tangentIn),'cc.Vec3');
        await setKnotValue(id,'tangentOut',xyz(k.tangentOut),'cc.Vec3');
        for(const [key,field,name] of [['handleIn','tangentInHandle','Tangent In'],['handleOut','tangentOutHandle','Tangent Out']]){
            if(!k[key])continue;
            const handle=await makeNode(id,name);
            await writeTransform(handle,k[key]);
            await setKnotValue(id,field,handle,'cc.Node');
        }
        await setKnotValue(id,'editTangentHandles',k.editTangentHandles,'Boolean');
    }
    await property(root,0,'closed',data.closed,'Boolean',false);
    await property(root,0,'reversed',data.reversed,'Boolean',false);
}
async function inspectPortableAssets(model,guard){
    const refs=require('./SplineJsonInterop').collectPortableAssetReferences(model),results=[];
    for(const {uuid,type,label} of refs){
        guard();
        const asset=await Editor.Message.request('asset-db','query-asset-info',uuid);
        guard();
        results.push({uuid,type,label,status:asset?.uuid!==uuid?'missing':asset.type!==type?'wrong-type':'ok'});
    }
    return results;
}
async function preflightPortablePrefabAssets(model,guard){
    const refs=await inspectPortableAssets(model,guard);
    const invalid=refs.find(ref=>ref.status!=='ok');
    if(invalid)throw Error('Required '+invalid.label+' asset missing or wrong type: '+invalid.uuid);
}
async function writePortableComponents(id,components,guard,wrapper,version){
    for(const c of components){
        guard();
        const r=await Editor.Message.request('scene','create-component',{uuid:id,component:c.type});
        if(r===false||r?.ok===false)throw Error('Cannot create '+c.type);
        const dump=await Editor.Message.request('scene','query-node',id);
        const matches=(dump?.__comps__||[]).map((component,index)=>({component,index})).filter(x=>x.component.type===c.type);
        if(matches.length!==1)throw Error('Cannot locate unique '+c.type+' component.');
        const {component,index}=matches[0],values=component.value||{};
        for(const {key,dumpType} of portableComponentFields(c.type,version)){
            if(!Object.hasOwn(values,key))throw Error('Missing portable property '+c.type+'.'+key);
            await property(id,index,key,c.settings[key],values[key]?.type||dumpType,false);
        }
        if(c.type!=='Splines.SplineJunction'&&c.arrays&&Object.values(c.arrays).some(list=>list.length)){
            const result=await invokeScene('restoreAuthoringComponentArrays',wrapper,id,c.type,c.arrays);
            if(!result?.ok)throw Error(result?.error||'Cannot restore typed component arrays.');
        }
        // Prefer actual native dump key. Default enabled=true needs no write.
        if(!c.enabled){
            const key=Object.hasOwn(values,'enabled')?'enabled':Object.hasOwn(values,'_enabled')?'_enabled':null;
            if(!key)throw Error('Cannot serialize disabled '+c.type);
            await property(id,index,key,false,values[key]?.type||'Boolean',false);
        }
    }
}
async function ensureClasses(){
    // Guard against calling create-component before the asset-db scripts have compiled.
    const valid=await Editor.Message.request('scene','query-component-has-script','Splines.SplineKnot');
    if(!valid)throw new Error('Spline runtime chưa sẵn sàng. Kiểm tra asset-db mount và script compilation trong Console.');
}
async function selectedSpline(){
    const ids=selected();
    if(!ids.length)throw new Error('Chọn Spline Container hoặc một Knot trong Hierarchy trước.');
    return invokeScene('querySpline',ids[0]);
}
async function runPbrLodSetup(validateOnly){
        if(lodGroupBusy||meshBakeBusy)return {ok:false,error:'Another LOD setup or Bake is pending.'};
        lodGroupBusy=true;
        try{
            const root=Editor.Project?.path;
            if(typeof root!=='string'||!path.isAbsolute(root))throw Error('Project root unavailable.');
            const selection=selected().slice(),sourceUuid=selection.length===1?selection[0]:null;
            const initial=await invokeScene('queryPbrLodGroupScene');
            if(!initial?.ok)throw Error(initial?.error||'Open an editable Scene.');
            const choice=await Editor.Dialog.select({title:'Choose exported PBR _LOD0.glb',path:path.join(root,'assets'),
                filters:[{name:'Binary glTF',extensions:['glb']}]});
            if(choice?.canceled||!choice?.filePaths?.[0])return {ok:false,canceled:true};
            const assertCurrent=async()=>{
                if(Editor.Project?.path!==root)throw Error('Project changed during LOD setup.');
                const current=await invokeScene('queryPbrLodGroupScene');
                if(!current?.ok||current.sceneUuid!==initial.sceneUuid)throw Error('Scene changed during LOD setup.');
            };
            await assertCurrent();
            const file=choice.filePaths[0],assets=path.join(root,'assets'),pack=readLodPackage(file,assets);
            if(pack.provenance.status==='legacy'){
                const legacy=await Editor.Dialog.info('Unverified legacy LOD package',{
                    title:'LOD Package Provenance',detail:'These three GLBs have no shared content fingerprint. Matching counts and material layout do not establish that they belong together. Re-export All LODs for verification, or explicitly continue with this older package.',
                    buttons:['Continue Unverified','Cancel'],default:1,cancel:1});
                if(legacy?.response!==0)return {ok:false,canceled:true};
                await assertCurrent();
            }
            const source=!validateOnly&&sourceUuid?await invokeScene('queryPbrLodAlignment',sourceUuid):null;
            await assertCurrent();
            let sourceStatus={status:'unrecorded'};
            if(source?.ok&&pack.provenance.source){
                try{sourceStatus=await verifySelectedLodSource(sourceUuid,pack.provenance.source,assets,assertCurrent);}
                catch(error){await assertCurrent();sourceStatus={status:'unknown',error:String(error?.message||error)};}
            }
            const canAlign=source?.ok===true&&sourceStatus.status==='matched';
            let alignment;
            if(!validateOnly){
            const answer=await Editor.Dialog.info('Create a NEW PBR LOD Group in Scene?',{
                title:'Create PBR LOD Group',detail:pack.name+'\n'+(pack.provenance.status==='verified'?'Verified content package: '+pack.provenance.packageId:'UNVERIFIED legacy package')+'\n'+pack.files.map(f=>'LOD'+f.lodLevel+': '+f.triangles+' triangles').join('\n')+
                    '\nScreen ratios: 60%, 25%, 0% (no distance cull). A passive provenance baseline is saved on the new root. Existing source nodes and assets remain unchanged.'+
                    (canAlign?'\nSource renderer identity, geometry and PBR content verified. Match Selected Renderer copies its current world transform to a new Scene root.':'\nScene origin only. Source verification: '+sourceStatus.status+'. '+(sourceStatus.error||source?.error||'Select the unchanged source renderer and use a newly exported package.')),
                buttons:canAlign?['Match Selected Renderer','Scene Origin','Cancel']:['Scene Origin','Cancel'],default:canAlign?2:1,cancel:canAlign?2:1});
            if(!(canAlign?[0,1]:[0]).includes(answer?.response))return {ok:false,canceled:true};
            alignment=canAlign&&answer.response===0?source.alignment:undefined;
            }
            const verification=await Editor.Dialog.info('Verify imported mesh content?',{
                title:'LOD Mesh Verification (Experimental)',detail:'Exact Float32 local triangle positions, UV0 and normals. Tangent Frame also checks XYZW, winding and V/W reflection consistency (65536 triangles per level). UV/normal mode: 131072 triangles per level. Requires Allow Data Access and uncompressed streams. No material or transform verification.',
                buttons:['Tangent Frame + Winding','Positions + UV / Normals','Verify Positions','Counts Only','Cancel'],default:4,cancel:4});
            if(![0,1,2,3].includes(verification?.response))return {ok:false,canceled:true};
            const strictPositions=verification.response!==3,strictAttributes=verification.response<=1,strictTangentFrame=verification.response===0;
            let strictMaterials=false,strictTextures=false;
            if(strictTangentFrame){
                const materialChoice=await Editor.Dialog.info('Verify imported PBR material bindings too?',{
                    title:'LOD PBR Verification (Experimental)',detail:'References checks material/texture names, GLB ownership and per-triangle binding. Pixels + Sampler additionally requires exact CPU RGBA8 bytes, dimensions, linear/clamp/no-mip sampler. DOM-backed or compressed images are unsupported. No GPU/shader equivalence claim.',
                    buttons:['Pixels + Sampler','Verify Material References','Tangent Frame Only','Cancel'],default:3,cancel:3});
                if(![0,1,2].includes(materialChoice?.response))return {ok:false,canceled:true};
                strictMaterials=materialChoice.response!==2;strictTextures=materialChoice.response===0;
            }
            await assertCurrent();
            const assertPlacement=async()=>{
                await assertCurrent();
                if(alignment){
                    const ids=selected();if(ids.length!==1||ids[0]!==sourceUuid)throw Error('Source selection changed during LOD setup.');
                    const live=await invokeScene('queryPbrLodAlignment',sourceUuid);
                    if(!live?.ok||JSON.stringify(live.alignment)!==JSON.stringify(alignment))throw Error('Source renderer transform changed during LOD setup.');
                    await assertCurrent();
                }
            };
            await assertCurrent();
            const prefabAdapter={request:(...args)=>Editor.Message.request(...args),assertCurrent:assertPlacement};
            let prefabs=await resolveLodPrefabs(pack,prefabAdapter);
            if(strictPositions){
                const proofPack=readLodPackage(file,assets,{verifyPositions:true,verifyAttributes:strictAttributes,verifyTangentFrame:strictTangentFrame,verifyMaterials:strictMaterials,verifyTextures:strictTextures});
                if(proofPack.files.some((f,i)=>f.digest!==pack.files[i].digest))throw Error('LOD package files changed before position verification.');
                prefabs=prefabs.map((p,i)=>({...p,positionProof:proofPack.files[i].positionProof,...(strictAttributes?{attributeProof:proofPack.files[i].attributeProof}:{}),...(strictTangentFrame?{tangentFrameProof:proofPack.files[i].tangentFrameProof}:{}),...(strictMaterials?{materialProof:proofPack.files[i].materialProof}:{}),...(strictTextures?{textureProof:proofPack.files[i].textureProof}:{})}));
            }
            await assertPlacement();
            const current=readLodPackage(file,assets);
            if(current.files.some((f,i)=>f.digest!==pack.files[i].digest))throw Error('LOD package files changed during import resolution.');
            const assertSource=async()=>{
                await assertPlacement();
                if(alignment){const check=await verifySelectedLodSource(sourceUuid,pack.provenance.source,assets,assertPlacement);
                    if(check.status!=='matched')throw Error('LOD source renderer no longer matches package: '+check.status);}
                await assertLodPrefabsCurrent(pack,prefabs,prefabAdapter);
                const live=readLodPackage(file,assets);
                if(live.files.some((f,i)=>f.digest!==pack.files[i].digest))throw Error('LOD package files changed during setup.');
            };
            if(validateOnly){
                await assertSource();
                const result=await invokeScene('validatePbrLodPackageHierarchy',{sceneUuid:initial.sceneUuid,name:pack.name,prefabs});
                await assertSource();
                if(!result?.ok||result.validatedOnly!==true||result.sceneUuid!==initial.sceneUuid||result.diagnostics?.status!=='matched'){
                    const error=Error(result?.error||'Read-only LOD validation failed.');if(result?.diagnostics)error.lodDiagnostics=result.diagnostics;throw error;
                }
                const detail=formatLodDiagnostics(result.diagnostics);
                console.log('[Cocos Splines] '+detail);
                await Editor.Dialog.info('Imported LOD checks completed',{title:'Validate PBR LOD Package',detail:detail+'\nNo LODGroup was added; native bounds, placement and history were not checked.',buttons:['OK'],default:0,cancel:0});
                return {...result,provenance:pack.provenance};
            }
            const result=await createLodGroupWorkflow({sceneUuid:initial.sceneUuid,name:pack.name,prefabs,packageRecord:{status:pack.provenance.status,packageId:pack.provenance.packageId??null,fileDigests:pack.files.map(f=>f.digest)},...(alignment?{alignment}:{})},{
                assertCurrent,create:async spec=>{await assertSource();return invokeScene('createPbrLodGroupHierarchy',spec);},
                verifyHierarchy:async r=>{
                    await assertSource();
                    const check=await invokeScene('verifyPbrLodGroupIntegrity',initial.sceneUuid,r.uuid,r.hierarchyIntegrity);
                    if(!check?.ok)throw Error(check?.error||'Created LOD hierarchy integrity check failed.');return true;
                },
                snapshot,
                remove:uuid=>Editor.Message.request('scene','remove-node',{uuid,snapshot:false}),select:selectOnly
            });
            console.log('[Cocos Splines] '+result.message+'\n'+formatLodDiagnostics(result.diagnostics));return {...result,provenance:pack.provenance};
        }catch(error){
            const result=alertError(validateOnly?'validate-pbr-lod-package':'create-pbr-lod-group',error);
            if(validateOnly){try{await Editor.Dialog.info('LOD validation failed',{title:'Validate PBR LOD Package',detail:formatLodDiagnostics(error?.lodDiagnostics)||result.error,buttons:['OK'],default:0,cancel:0});}catch(_){/* Console and return value remain available. */}}
            if(error?.lodDiagnostics){console.error('[Cocos Splines] '+formatLodDiagnostics(error.lodDiagnostics));return {...result,diagnostics:error.lodDiagnostics};}
            return result;
        }
        finally{lodGroupBusy=false;}
}

async function runOriginalLodCheck(refresh){
        if(lodGroupBusy||meshBakeBusy)return {ok:false,error:'Another LOD setup or Bake is pending.'};
        lodGroupBusy=true;
        try{
            const ids=selected(),project=Editor.Project?.path;
            if(ids.length!==1||!ids[0]||typeof project!=='string'||!path.isAbsolute(project))throw Error('Select exactly one PBR LOD Group root in a project.');
            const initial=await invokeScene('queryPbrLodGroupScene');
            if(!initial?.ok)throw Error(initial?.error||'Open an editable Scene.');
            const assertCurrent=async()=>{
                const current=await invokeScene('queryPbrLodGroupScene'),live=selected();
                if(Editor.Project?.path!==project||!current?.ok||current.sceneUuid!==initial.sceneUuid||live.length!==1||live[0]!==ids[0])
                    throw Error('Scene, project or selection changed during LOD revalidation.');
            };
            const choice=await Editor.Dialog.select({title:'Choose original PBR _LOD0.glb',path:path.join(project,'assets'),filters:[{name:'Binary glTF',extensions:['glb']}]});
            if(choice?.canceled||!choice?.filePaths?.[0])return {ok:false,canceled:true};
            await assertCurrent();
            const answer=await Editor.Dialog.info('Compare selected live LODGroup against its original package?',{
                title:refresh?'Refresh PBR LOD Baseline':'Revalidate Original PBR LOD Package',detail:refresh?'Verify live content before replacing the recorded structural baseline. Existing package identity and verification tier cannot be downgraded. First baseline requires a sealed package. A second confirmation is required.':'Requires a recorded baseline and exact original GLB file hashes. Checks existing renderers, not fresh prefab instances. Strict CPU-readable data is required; no scene edits or baseline refresh.',
                buttons:['Positions','UV / Normals','Tangent / Winding','Material References','Pixels + Sampler','Cancel'],default:5,cancel:5});
            if(![0,1,2,3,4].includes(answer?.response))return {ok:false,canceled:true};
            await assertCurrent();
            const file=choice.filePaths[0],assets=path.join(project,'assets'),mode=answer.response;
            const pack=readLodPackage(file,assets,{verifyPositions:true,verifyAttributes:mode>=1,verifyTangentFrame:mode>=2,verifyMaterials:mode>=3,verifyTextures:mode>=4});
            const adapter={request:(...args)=>Editor.Message.request(...args),assertCurrent};
            const mapped=await resolveLodPrefabs(pack,adapter);
            const prefabs=mapped.map((p,i)=>{const f=pack.files[i];return {...p,positionProof:f.positionProof,
                ...(f.attributeProof?{attributeProof:f.attributeProof}:{}),...(f.tangentFrameProof?{tangentFrameProof:f.tangentFrameProof}:{}),
                ...(f.materialProof?{materialProof:f.materialProof}:{}),...(f.textureProof?{textureProof:f.textureProof}:{})};});
            const packageRecord={status:pack.provenance.status,packageId:pack.provenance.packageId??null,fileDigests:pack.files.map(f=>f.digest)};
            const check=async()=>{await assertLodPrefabsCurrent(pack,prefabs,adapter);const live=readLodPackage(file,assets);
                if(live.files.some((f,i)=>f.digest!==pack.files[i].digest))throw Error('Original package files changed during revalidation.');await assertCurrent();};
            const spec={sceneUuid:initial.sceneUuid,name:pack.name,prefabs,packageRecord};
            if(refresh){
                const result=await refreshLodBaselineWorkflow({check,
                    prepare:()=>invokeScene('planPbrLodBaselineRefresh',ids[0],spec),
                    confirm:async p=>{const answer=await Editor.Dialog.info('Accept verified current state as the new baseline?',{
                        title:'Refresh PBR LOD Baseline',detail:formatLodDiagnostics(p.diagnostics)+'\nExisting baseline: '+(p.diagnostics.structuralAudit?.baseline?.status||'unrecorded')+
                        '\nThis changes only serialized baseline metadata, not geometry or materials. Previous baseline will be replaced. Save Scene after success.',
                        buttons:['Refresh Baseline','Cancel'],default:1,cancel:1});return answer?.response===0;},
                    commit:plan=>invokeScene('commitPbrLodBaselineRefresh',ids[0],spec,plan),
                    snapshot,
                    rollback:async receipt=>{const r=await invokeScene('rollbackPbrLodBaselineRefresh',ids[0],receipt);return r?.ok===true;}
                });
                if(result.ok)console.log('[Cocos Splines] '+(result.changed?'LOD baseline refreshed. Save Scene.':'LOD baseline already matches; no snapshot.'));
                return result;
            }
            await check();
            const result=await invokeScene('revalidatePbrLodOriginalHierarchy',ids[0],spec);
            await check();
            if(!result?.diagnostics)throw Error(result?.error||'LOD revalidation report unavailable.');
            const d=result.diagnostics,detail=formatLodDiagnostics(d)+'\nOriginal package: '+(d.packageMatch||'not verified')+
                '\nStructural baseline: '+(d.structuralAudit?.baseline?.status||'not verified')+
                (d.structuralAudit?.baseline?.changed?.length?' — '+d.structuralAudit.baseline.changed.join(', '):'')+
                '\nOnly selected checks were performed. No scene edits, baseline refresh or GPU parity proof.';
            if(result.ok)console.log('[Cocos Splines] '+detail);else console.error('[Cocos Splines] '+detail);
            await Editor.Dialog.info(result.ok?'Selected content checks matched':'LOD revalidation failed',{title:'Revalidate Original PBR LOD Package',detail,buttons:['OK'],default:0,cancel:0});
            return result;
        }catch(error){return alertError(refresh?'refresh-pbr-lod-baseline':'revalidate-pbr-lod-original-package',error);}
        finally{lodGroupBusy=false;}
}

function alertError(action,e){console.error(`[Cocos Splines] ${action}:`,e);return {ok:false,error:String(e?.message||e)};}

let knotEditBusy=false;
let populationBatchEditBusy=false;
/** Selection is ordered by sibling index, not by click order, for deterministic align. */
function selectedKnotIds(info,explicit){
    const ids=explicit===undefined
        ?selected().filter(id=>id!==info.rootUuid)
        :explicit;
    return validatedKnots(info.knots,ids).map(k=>k.uuid);
}
async function writeKnotPosition(uuid,value){
    const result=await Editor.Message.request('scene','set-property',{
        uuid,path:'position',dump:{type:'cc.Vec3',value:{x:value.x,y:value.y,z:value.z}},record:false,
    });
    if(result===false)throw new Error('Failed to set knot position: '+uuid);
}
async function writeKnotRotation(uuid,rotation){
    const result=await Editor.Message.request('scene','set-property',{
        uuid,path:'rotation',dump:{type:'cc.Quat',
            value:{x:rotation.x,y:rotation.y,z:rotation.z,w:rotation.w}},record:false,
    });
    if(result===false)throw new Error('Failed to set knot rotation: '+uuid);
}
async function applyKnotPlacement(operation,ids,options){
    if(knotEditBusy)throw new Error('Another knot edit is in progress.');
    knotEditBusy=true;
    try {
        const info=await selectedSpline();
        if(!info?.found)throw new Error(info?.message||'Select a SplineContainer or Knot.');
        const selectedIds=selectedKnotIds(info,ids);
        let edits,arcRevision;
        if(operation==='distribute-arc'){
            const result=await invokeScene('queryArcDistribution',info.rootUuid,selectedIds,options.space);
            if(!result?.ok||!Array.isArray(result.edits)||typeof result.revision!=='string')
                throw Error(result?.error||'Cannot plan arc distribution.');
            if(result.edits.some(edit=>!selectedIds.includes(edit.uuid)))
                throw Error('Arc distribution returned a foreign Knot.');
            edits=result.edits;
            arcRevision=result.revision;
        }else if(operation==='surface'){
            if(info.dimension!==0)throw new Error('Mesh surface snapping supports 3D splines only.');
            if(selectedIds.length>64)throw new Error('Surface snap supports at most 64 Knots per batch.');
            if(typeof options.targetUuid!=='string'||!options.targetUuid)
                throw new Error('Choose a MeshRenderer target before snapping.');
            const matrixResult=await invokeScene('queryKnotEditFrame',info.rootUuid);
            if(!matrixResult?.ok)throw new Error(matrixResult?.error||'Cannot read spline world transform.');
            const frame=transformFrame(matrixResult.matrix);
            const world=selectedIds.map(uuid=>{
                const knot=info.knots.find(k=>k.uuid===uuid);
                return {uuid,position:frame.toWorld(knot.position)};
            });
            const result=await invokeScene('snapToSurfaceTarget',info.rootUuid,
                options.targetUuid,world,{kind:options.targetKind,height:options.height,maxDrop:options.maxDrop,
                    alignNormal:options.alignNormal===true,
                    smoothNormal:options.alignNormal===true && options.smoothNormal===true,
                    creaseAngle:options.creaseAngle,weldSeams:options.weldSeams===true});
            if(!result?.ok)throw new Error(result?.error||'Surface raycast failed.');
            if(options.alignNormal===true){
                const rotations=await invokeScene('queryKnotOrientations',info.rootUuid,selectedIds);
                if(!rotations?.ok)throw new Error(rotations?.error||'Cannot read Knot rotations.');
                const rotationMap=new Map(rotations.rotations.map(entry=>[entry.uuid,entry.rotation]));
                const withRotation=info.knots.map(knot=>({
                    ...knot,rotation:rotationMap.get(knot.uuid),
                }));
                edits=planSurfaceKnotPositions(withRotation,selectedIds,result.hits,
                    matrixResult.matrix,true,rotations.parentRotation);
            }else edits=planSurfaceKnotPositions(info.knots,selectedIds,result.hits,matrixResult.matrix);
        }else{
            let frame=null;
            if(options.space==='world'){
                const result=await invokeScene('queryKnotEditFrame',info.rootUuid);
                if(!result?.ok)throw new Error(result?.error||'Cannot read spline world transform.');
                frame=result.matrix;
            }
            edits=planKnotPositions(info.knots,selectedIds,operation,options,info.dimension,frame);
        }
        if(!edits.length)return {ok:true,changed:false,count:0,message:'Knots are already in place.'};
        let initialRead=true;
        await commitKnotEdits(edits,{
            read:uuids=>{
                const revision=initialRead?arcRevision:undefined;
                initialRead=false;
                return revision===undefined?invokeScene('queryKnotBatchState',info.rootUuid,uuids):
                    invokeScene('queryKnotBatchState',info.rootUuid,uuids,revision,options.space);
            },
            writePosition:writeKnotPosition,
            writeRotation:writeKnotRotation,
            snapshot,
        });
        let warning;
        try{await invokeScene('refreshPreview',info.rootUuid);}
        catch(error){warning='Positions saved, but preview refresh failed: '+String(error);}
        return {ok:true,changed:true,count:edits.length,warning,
            message:operation==='surface'?'Snapped '+edits.length+' knot(s) to mesh surface.':
                operation==='snap'?'Snapped '+edits.length+' knot(s) to grid.':
                operation==='align'?'Aligned '+edits.length+' knot(s) along '+options.axis.toUpperCase()+'.':
                operation==='distribute'?'Distributed '+edits.length+' knot(s) along '+options.axis.toUpperCase()+'.':
                operation==='distribute-arc'?'Distributed '+edits.length+' knot(s) on the original '+options.space+' spline arc.':
                'Moved '+edits.length+' knot(s) together.'};
    }finally{knotEditBusy=false;}
}
/** Transactional JSON property commit: one native Scene snapshot after all
 * serializable properties were written. Rollback on rejection, preserving the
 * original shared JsonAsset reference and previous graph contents.
 */
async function commitGraphCopy(uuid,before,content){
    if(!before?.ok||!Number.isInteger(before.componentIndex)||
       before.componentIndex<0||before.componentIndex>1024||
       typeof before.localGraphJson!=='string')
        throw Error('Graph component preflight is incomplete.');
    const normalized=canonicalGraphJSON(content);
    const changed=normalized!==before.localGraphJson||before.assetMode;
    if(!changed)return false;
    try{
        await property(uuid,before.componentIndex,'graphJson',normalized,'String',false);
        if(before.assetMode)await property(uuid,before.componentIndex,
            'useGraphAsset',false,'Boolean',false);
        await snapshot();
    }catch(error){
        try{
            await property(uuid,before.componentIndex,'graphJson',
                before.localGraphJson,'String',false);
            if(before.assetMode)await property(uuid,before.componentIndex,
                'useGraphAsset',true,'Boolean',false);
        }catch(rollback){throw Error('Graph import failed and rollback was rejected: '+String(rollback));}
        throw error;
    }
    return true;
}
const methods={
    openJsonSettingsPanel(){return Editor.Panel.open(NAME+'.json-settings');},
    async openJsonSettings(){
        try{
            const root=Editor.Project?.path;
            if(typeof root!=='string'||!path.isAbsolute(root))throw Error('Open a Cocos project.');
            const fs=require('node:fs'),examples=path.join(root,'assets','CocosSplinesExamples');
            const result=await Editor.Dialog.select({title:'Open Spline JSON Settings',
                path:fs.existsSync(examples)?examples:path.join(root,'assets'),
                filters:[{name:'JSON settings',extensions:['json']}]});
            if(result?.canceled||!result?.filePaths?.[0])return {ok:false,canceled:true};
            return {ok:true,...readJsonSettings(root,result.filePaths[0])};
        }catch(e){return {ok:false,error:String(e?.message||e)};}
    },
    readJsonSettings(file){
        try{return {ok:true,...readJsonSettings(Editor.Project?.path,file)};}
        catch(e){return {ok:false,error:String(e?.message||e)};}
    },
    validateJsonSettings(text,mode){return {ok:true,validation:validateJsonSettings(text,mode)};},
    listJsonProperties(text,mode,filter,page){
        try{return {ok:true,...listJsonProperties(text,mode,filter,page)};}
        catch(e){return {ok:false,error:String(e?.message||e)};}
    },
    editJsonProperty(text,mode,fieldPath,value){
        try{return {ok:true,...editJsonProperty(text,mode,fieldPath,value)};}
        catch(e){return {ok:false,error:String(e?.message||e)};}
    },
    saveJsonSettings(file,revision,text,mode){
        try{
            const result=saveJsonSettings(Editor.Project?.path,file,revision,text,mode);
            let refreshWarning='';
            if(result.changed)try{
                if(typeof Editor.Message?.send==='function')
                    Editor.Message.send('asset-db','refresh-asset','db://assets/'+result.file);
                else refreshWarning='Refresh Assets manually.';
            }catch(e){refreshWarning='Refresh Assets manually: '+String(e?.message||e);}
            return {ok:true,...result,refreshWarning};
        }catch(e){return {ok:false,error:String(e?.message||e)};}
    },
    /** Installs bundled project-owned examples only after explicit menu action. */
    async installExamples(){
        try{
            const result=installSplineExamples({projectPath:Editor.Project?.path});
            let refreshWarning='';
            try{
                // Creator 3.x asset DB rescans the project assets mount.
                // Deliberately not awaited: Editor versions may delay folder refresh.
                if(typeof Editor.Message?.send==='function')
                    Editor.Message.send('asset-db','refresh-asset','db://assets');
                else refreshWarning='Asset DB refresh message unavailable; refresh Assets manually.';
            }catch(e){refreshWarning='Refresh Assets manually: '+String(e?.message||e);}
            const message='Install Examples: '+result.installed+' new, '+
                result.updated+' pristine examples upgraded, '+
                result.skipped+' existing preserved in '+result.assetUrl+'.'+
                (refreshWarning?' '+refreshWarning:'');
            console.log('[Cocos Splines] '+message);
            return {ok:true,...result,message,refreshWarning};
        }catch(e){return alertError('install-examples',e);}
    },
    /** Create the gallery in the CURRENT open Scene through native Scene
     * messages; the user saves the .scene using Creator. */
    /** Create a new hierarchy from an existing imported package, not the source spline. */
    async createPbrLodQaFixture(){
        if(lodGroupBusy||meshBakeBusy)return {ok:false,error:'Another LOD setup or Bake is pending.'};
        lodGroupBusy=true;
        try{
            const project=Editor.Project?.path;
            if(typeof project!=='string'||!path.isAbsolute(project))throw Error('Open a Cocos project.');
            const assets=path.join(project,'assets');
            const answer=await Editor.Dialog.info('Generate a synthetic native PBR LOD QA package?',{
                title:'Create PBR LOD QA Fixture',detail:'Three new sealed GLBs, 8/4/2 triangles, one material group and four embedded 64px maps per level. Alternate shifts vertices. Texture Reference uses four asymmetric quadrant maps; Texture Alternate changes only one albedo quadrant red value. No Scene nodes, source renderer proof or existing asset overwrite.',
                buttons:['Reference','Alternate','Texture Reference','Texture Alternate','Cancel'],default:4,cancel:4});
            if(![0,1,2,3].includes(answer?.response))return {ok:false,canceled:true};
            const variant=['reference','alternate','texture-reference','texture-alternate'][answer.response];
            const choice=await Editor.Dialog.save({title:'Save NEW QA fixture _LOD0.glb',path:path.join(assets,'QA_'+variant+'_LOD0.glb'),filters:[{name:'Binary glTF',extensions:['glb']}]});
            if(choice?.canceled||!choice?.filePath)return {ok:false,canceled:true};
            if(Editor.Project?.path!==project)throw Error('Project changed before QA fixture export.');
            const result=writeLodQaFixture(choice.filePath,assets,variant);
            const refreshPendingAssets=[];
            for(const file of result.files){
                if(Editor.Project?.path!==project){refreshPendingAssets.push(file.assetUrl);continue;}
                try{if(await Editor.Message.request('asset-db','refresh-asset',file.assetUrl)===false)throw Error('AssetDB refresh rejected.');}
                catch{refreshPendingAssets.push(file.assetUrl);}
            }
            console.log('[Cocos Splines] QA fixture '+variant+': '+result.report.packageId+'; 3 GLBs saved.'+(refreshPendingAssets.length?' Refresh Assets manually.':''));
            return {ok:true,...result,refreshPendingAssets};
        }catch(error){return alertError('create-pbr-lod-qa-fixture',error);}
        finally{lodGroupBusy=false;}
    },
    async checkScenePbrLodHealth(){
        if(lodGroupBusy||meshBakeBusy)return {ok:false,error:'Another LOD setup or Bake is pending.'};
        lodGroupBusy=true;
        try{
            const project=Editor.Project?.path,initial=await invokeScene('queryPbrLodGroupScene');
            if(!initial?.ok)throw Error(initial?.error||'Open an editable Scene.');
            const result=await invokeScene('queryScenePbrLodHealth',initial.sceneUuid);
            const current=await invokeScene('queryPbrLodGroupScene');
            if(Editor.Project?.path!==project||!current?.ok||current.sceneUuid!==initial.sceneUuid)
                throw Error('Scene or project changed during LOD health check.');
            if(!result?.report)throw Error(result?.error||'LOD health report unavailable.');
            const report=result.report;
            if(report.status==='failed'||report.status==='incomplete')console.warn('[Cocos Splines] '+formatSceneLodHealth(report));
            else console.log('[Cocos Splines] '+formatSceneLodHealth(report));
            const action=await Editor.Dialog.info('Scene PBR LOD Health: '+report.status,{
                title:'Check Scene PBR LOD Health',detail:formatSceneLodHealth(report,{maxDetails:8}),buttons:['Export NEW JSON Report','Close'],default:1,cancel:1});
            if(action?.response!==0)return result;
            const choice=await Editor.Dialog.save({title:'Export NEW LOD Health QA JSON',path:path.join(project,'lod-health.json'),filters:[{name:'LOD Health JSON',extensions:['json']}]});
            if(choice?.canceled||!choice?.filePath)return {...result,exportCanceled:true};
            const fresh=await invokeScene('queryScenePbrLodHealth',initial.sceneUuid);
            if(Editor.Project?.path!==project||!fresh?.ok||JSON.stringify(fresh.report)!==JSON.stringify(report))
                throw Error('Scene health changed while choosing destination; run Health Check again.');
            const saved=writeNewHealthReport(choice.filePath,makeReport(report,require('../package.json').version));
            console.log('[Cocos Splines] LOD Health report exported: '+saved.file);
            return {...result,exported:saved};
        }catch(error){return alertError('check-scene-pbr-lod-health',error);}
        finally{lodGroupBusy=false;}
    },
    async captureJoinQa(){
        if(knotEditBusy)return alertError('capture-join-qa',Error('Another spline edit is in progress.'));
        knotEditBusy=true;
        try{
            const project=Editor.Project?.path;
            const ids=selected();
            const result=await invokeScene('captureJoinQaScene',ids.length===1?ids[0]:null);
            const current=await invokeScene('queryPbrLodGroupScene');
            if(!result?.ok||!result.report)throw Error(result?.error||'Join QA capture unavailable.');
            if(Editor.Project?.path!==project||!current?.ok||current.sceneUuid!==result.report.sceneUuid)
                throw Error('Scene or project changed during Join QA capture.');
            const report={...result.report,pluginVersion:require('../package.json').version,capturedAt:new Date().toISOString()};
            const json=JSON.stringify(report);
            if(Buffer.byteLength(json)>262144)throw Error('Join QA snapshot exceeds 256 KiB. Use a smaller QA Scene.');
            console.log('[CocosSplinesJoinQa] '+json);
            return {ok:true,report};
        }catch(error){return alertError('capture-join-qa',error);}
        finally{knotEditBusy=false;}
    },
    async capturePbrLodCreationLifecycle(){
        if(lodGroupBusy||meshBakeBusy)return {ok:false,error:'Another LOD setup or Bake is pending.'};
        lodGroupBusy=true;
        try{
            const project=Editor.Project?.path,initial=await invokeScene('queryPbrLodGroupScene');
            if(!initial?.ok)throw Error(initial?.error||'Open an editable Scene.');
            const result=await invokeScene('capturePbrLodCreationLifecycleScene',initial.sceneUuid);
            const current=await invokeScene('queryPbrLodGroupScene');
            if(Editor.Project?.path!==project||!current?.ok||current.sceneUuid!==initial.sceneUuid)
                throw Error('Scene or project changed during lifecycle capture.');
            if(!result?.report)throw Error(result?.error||'Creation lifecycle report unavailable.');
            const report={...result.report,pluginVersion:require('../package.json').version,capturedAt:new Date().toISOString()};
            console.log('[CocosSplinesLodCreationLifecycle] '+JSON.stringify(report));
            await Editor.Dialog.info('LOD Creation Lifecycle: '+report.status,{
                title:'Capture PBR LOD Creation Lifecycle',detail:'Read-only Scene inventory; '+report.roots.length+' top-level roots. Copy [CocosSplinesLodCreationLifecycle] JSON from Console.\n'+report.limitations.join('\n'),
                buttons:['OK'],default:0,cancel:0});
            return {...result,report};
        }catch(error){return alertError('capture-pbr-lod-creation-lifecycle',error);}
        finally{lodGroupBusy=false;}
    },
    async capturePbrLodSerialization(){
        if(lodGroupBusy||meshBakeBusy)return {ok:false,error:'Another LOD setup or Bake is pending.'};
        lodGroupBusy=true;
        try{
            const ids=selected(),project=Editor.Project?.path;
            if(ids.length!==1||!ids[0])throw Error('Select exactly one PBR LOD Group root.');
            const initial=await invokeScene('queryPbrLodGroupScene');
            if(!initial?.ok)throw Error(initial?.error||'Open an editable Scene.');
            const result=await invokeScene('capturePbrLodSerializationHierarchy',initial.sceneUuid,ids[0]);
            const current=await invokeScene('queryPbrLodGroupScene'),live=selected();
            if(Editor.Project?.path!==project||!current?.ok||current.sceneUuid!==initial.sceneUuid||live.length!==1||live[0]!==ids[0])
                throw Error('Scene, project or selection changed during serialization capture.');
            if(!result?.report)throw Error(result?.error||'Serialization report unavailable.');
            const report={...result.report,pluginVersion:require('../package.json').version,capturedAt:new Date().toISOString()};
            console.log('[CocosSplinesLodSerialization] '+JSON.stringify(report));
            await Editor.Dialog.info('LOD Serialization Snapshot: '+report.status,{
                title:'Capture PBR LOD Serialization',detail:'Read-only capture. Copy [CocosSplinesLodSerialization] JSON from Console.\n'+(report.failure?.message||report.limitations.join('\n')||'Placement, bounds, hierarchy, asset refs, identities, membership and baseline record captured.'),
                buttons:['OK'],default:0,cancel:0});
            return {...result,report};
        }catch(error){return alertError('capture-pbr-lod-serialization',error);}
        finally{lodGroupBusy=false;}
    },
    async inspectPbrLodTextures(){
        if(lodGroupBusy||meshBakeBusy)return {ok:false,error:'Another LOD setup or Bake is pending.'};
        lodGroupBusy=true;
        try{
            const ids=selected(),project=Editor.Project?.path;
            if(ids.length!==1||!ids[0])throw Error('Select exactly one PBR LOD Group root.');
            const initial=await invokeScene('queryPbrLodGroupScene');
            if(!initial?.ok)throw Error(initial?.error||'Open an editable Scene.');
            const result=await invokeScene('inspectPbrLodTextureHierarchy',initial.sceneUuid,ids[0]);
            const current=await invokeScene('queryPbrLodGroupScene'),live=selected();
            if(Editor.Project?.path!==project||!current?.ok||current.sceneUuid!==initial.sceneUuid||live.length!==1||live[0]!==ids[0])
                throw Error('Scene, project or selection changed during texture inspection.');
            if(!result?.report)throw Error(result?.error||'Texture inspection report unavailable.');
            console.log('[CocosSplinesNativeLodTextures] '+JSON.stringify(result.report));
            await Editor.Dialog.info('Native PBR LOD Texture Inspection',{
                title:'Inspect PBR LOD Textures',detail:formatTextureInspection(result.report),buttons:['OK'],default:0,cancel:0});
            return result;
        }catch(error){return alertError('inspect-pbr-lod-textures',error);}
        finally{lodGroupBusy=false;}
    },
    async auditPbrLodGroup(){
        if(lodGroupBusy||meshBakeBusy)return {ok:false,error:'Another LOD setup or Bake is pending.'};
        lodGroupBusy=true;
        try{
            const ids=selected(),project=Editor.Project?.path;
            if(ids.length!==1||!ids[0])throw Error('Select exactly one PBR LOD Group root.');
            const initial=await invokeScene('queryPbrLodGroupScene');
            if(!initial?.ok)throw Error(initial?.error||'Open an editable Scene.');
            const result=await invokeScene('auditPbrLodGroupHierarchy',initial.sceneUuid,ids[0]);
            const current=await invokeScene('queryPbrLodGroupScene'),live=selected();
            if(Editor.Project?.path!==project||!current?.ok||current.sceneUuid!==initial.sceneUuid||live.length!==1||live[0]!==ids[0])
                throw Error('Scene, project or selection changed during LOD audit.');
            if(!result?.report)throw Error(result?.error||'LOD audit report unavailable.');
            const detail=formatLodAudit(result.report);
            if(result.ok)console.log('[Cocos Splines] '+detail);else console.error('[Cocos Splines] '+detail);
            await Editor.Dialog.info(result.ok?'LOD structural audit completed':'LOD structural audit failed',{
                title:'Audit Existing PBR LOD Group',detail,buttons:['OK'],default:0,cancel:0});
            return result;
        }catch(error){return alertError('audit-pbr-lod-group',error);}
        finally{lodGroupBusy=false;}
    },
    async refreshPbrLodBaseline(){return runOriginalLodCheck(true);},
    async revalidatePbrLodOriginalPackage(){return runOriginalLodCheck(false);},
    async validatePbrLodPackage(){return runPbrLodSetup(true);},
    async createPbrLodGroup(){return runPbrLodSetup(false);},
    async createExampleGallery(){
        try {
            const result=await createExampleGalleryWorkflow({
                query:()=>invokeScene('queryExampleGallery'),
                scriptReady:kind=>Editor.Message.request('scene','query-component-has-script',kind),
                createNode:name=>makeNode(undefined,name),
                addComponent:(uuid,kind)=>Editor.Message.request('scene','create-component',{
                    uuid,component:kind,
                }),
                snapshot,
                removeNode:uuid=>Editor.Message.request('scene','remove-node',{
                    uuid,snapshot:false,
                }),
                select:uuid=>selectOnly(uuid),
            });
            console.log('[Cocos Splines] '+result.message);
            return result;
        }catch(e){return alertError('create-example-gallery',e);}
    },
    async create2DSpline(){
        try{
            await ensureClasses();
            const active=selected()[0],current=active?await invokeScene('querySpline',active):null;
            const parent=current?.found?current.parentUuid:active;
            const root=await makeNode(parent,'Spline 2D');
            await component(root,'Splines.SplineContainer');
            await property(root,0,'dimension',1,'Enum');
            for(const [i,p] of [[-240,0,0],[-80,95,0],[80,-95,0],[240,0,0]].entries()){
                const knot=await makeNode(root,`Knot ${String(i).padStart(2,'0')}`);
                await component(knot,'Splines.SplineKnot');
                await position(knot,p);
            }
            const path=await makeNode(root,'2D Path');
            await component(path,'Splines.Spline2DPath');
            await snapshot();selectOnly(root);
            await invokeScene('refreshPreview',root);
            return {ok:true,uuid:root,path,message:'2D Spline đã tạo. Đảm bảo đặt dưới Canvas / RenderRoot2D và bật Cocos-Gizmos để hiện đường trong Scene.'};
        }catch(e){return alertError('create-2d-spline',e);}
    },
    async create2DPath(){
        try{
            await ensureClasses();
            const info=await selectedSpline();
            if(!info?.found)throw Error('Chọn SplineContainer trước khi thêm 2D Path.');
            const path=await makeNode(info.rootUuid,'2D Path');
            await component(path,'Splines.Spline2DPath');
            await snapshot();selectOnly(path);
            await invokeScene('refreshPreview',info.rootUuid);
            return {ok:true,uuid:path,message:'2D Path đã tạo; cần Canvas / RenderRoot2D để Graphics hiển thị.'};
        }catch(e){return alertError('create-2d-path',e);}
    },
    async createMeshDeform(){
        try{
            await ensureClasses();
            const info=await selectedSpline();
            if(!info?.found)throw Error('Chọn SplineContainer trước khi thêm Mesh Deform.');
            const id=await makeNode(info.rootUuid,'Spline Mesh Deform');
            await component(id,'Splines.SplineMeshDeform');
            await snapshot();selectOnly(id);
            return {ok:true,uuid:id,message:'Mesh Deform đã tạo. Gán Source Mesh + Material trong Inspector.'};
        }catch(e){return alertError('create-mesh-deform',e);}
    },
    async rebuildMeshDeform(){
        try{
            const id=selected()[0];if(!id)throw Error('Chọn Mesh Deform hoặc Container.');
            return await invokeScene('rebuildComponent',id,'Splines.SplineMeshDeform');
        }catch(e){return alertError('rebuild-mesh-deform',e);}
    },
    async rebuild2DPath(){
        try{
            const id=selected()[0];if(!id)throw Error('Chọn 2D Path hoặc Container.');
            return await invokeScene('rebuildComponent',id,'Splines.Spline2DPath');
        }catch(e){return alertError('rebuild-2d-path',e);}
    },
    async selectTangentHandle(which){
        try{
            if(which!=='in'&&which!=='out')throw Error('Direction must be in or out.');
            const knot=selected()[0];if(!knot)throw Error('Chọn Knot trước.');
            const info=await invokeScene('describeHandles',knot);
            if(!info?.ok||!info.hasHandles)throw Error('Knot chưa có Tangent Handle Nodes.');
            const uuid=which==='in'?info.inUuid:info.outUuid;
            if(!uuid)throw Error('Tangent '+which+' chưa có Node.');
            // Selecting a handle would otherwise hide selected-knot gizmos.
            // Keep tangents on by enabling the knot-local editing mode first.
            await setKnotValue(knot,'editTangentHandles',true,'Boolean');
            await snapshot();selectOnly(uuid);
            return {ok:true,uuid,message:'Đã chọn Tangent '+which+'. Edit Handles được bật; kéo bằng W.'};
        }catch(e){return alertError('select-tangent-handle',e);}
    },
    async createTangentHandles(){
        try{
            const uuid=selected()[0];if(!uuid)throw Error('Chọn Knot trước.');
            const info=await invokeScene('describeHandles',uuid);
            if(!info?.ok)throw Error(info?.error||'Chọn một SplineKnot.');
            if(info.hasHandles)throw Error('Knot này đã có tangent handle. Chọn handle Node trong Hierarchy để kéo.');
            const a=await makeNode(uuid,'Tangent In');
            const b=await makeNode(uuid,'Tangent Out');
            await position(a,[info.inLocal.x,info.inLocal.y,info.inLocal.z]);
            await position(b,[info.outLocal.x,info.outLocal.y,info.outLocal.z]);
            // Switch to Broken to preserve the currently evaluated curve exactly.
            await setKnotValue(uuid,'mode',4,'Enum');
            await setKnotValue(uuid,'tangentsInKnotSpace',true,'Boolean');
            await setKnotValue(uuid,'tangentInHandle',a,'cc.Node');
            await setKnotValue(uuid,'tangentOutHandle',b,'cc.Node');
            // Per-knot editing override; do NOT mutate the container's global
            // gizmo settings (they may be intentionally disabled by the user).
            await setKnotValue(uuid,'editTangentHandles',true,'Boolean');
            await snapshot();selectOnly(b);
            if(info.rootUuid)await invokeScene('refreshPreview',info.rootUuid);
            return {ok:true,uuid:b,message:'Đã tạo tangent handles và bật Edit Handles cho Knot. Kéo bằng W; tắt trong Knot Inspector khi chỉnh xong.'};
        }catch(e){return alertError('create-tangent-handles',e);}
    },

    async createNoiseLayers(){try{
        await ensureClasses();
        const compiled=await Editor.Message.request('scene','query-component-has-script','Splines.SplineNoise');
        if(!compiled)throw Error('SplineNoise script is not compiled. Refresh Asset DB before adding Noise Layers.');
        const info=await selectedSpline();
        if(!info?.found)throw Error('Select a SplineContainer.');
        const dump=await Editor.Message.request('scene','query-node',info.rootUuid);
        if(!Array.isArray(dump?.__comps__))throw Error('Cannot verify existing Spline Noise components.');
        if(dump.__comps__.some(c=>c.type==='Splines.SplineNoise'))
            return {ok:true,changed:false,message:'Spline Noise Layers already exists on this Container.'};
        await component(info.rootUuid,'Splines.SplineNoise');
        await snapshot();selectOnly(info.rootUuid);
        return {ok:true,changed:true,message:'Noise Layers attached to Container. Add Layers in Inspector, then assign Noise to an Object Controller.'};
    }catch(e){return alertError('create-noise-layers',e);}},
    async createModifiers(){try{
        await ensureClasses();const info=await selectedSpline();if(!info?.found)throw Error('Chọn SplineContainer trước.');
        await component(info.rootUuid,'Splines.SplineModifiers');await snapshot();selectOnly(info.rootUuid);
        return {ok:true,message:'Spline Modifiers added to Container. Configure Keys in Inspector.'};
    }catch(e){return alertError('create-modifiers',e);}},
    async createObjectController(){try{
        await ensureClasses();const info=await selectedSpline();if(!info?.found)throw Error('Chọn SplineContainer trước.');
        const id=await makeNode(info.rootUuid,'Spline Object Controller');
        await component(id,'Splines.SplineObjectController');await snapshot();selectOnly(id);
        return {ok:true,message:'Object Controller created. Assign spline, Prefabs, optional Modifiers and Noise Layers.'};
    }catch(e){return alertError('create-object-controller',e);}},
    async createMorph(){try{
        await ensureClasses();const info=await selectedSpline();if(!info?.found)throw Error('Chọn SplineContainer trước.');
        const id=await makeNode(info.parentUuid,'Spline Morph');
        await component(id,'Splines.SplineMorph');await snapshot();selectOnly(id);
        return {ok:true,message:'Morph created. Assign sourceA, sourceB, and separate outputSpline.'};
    }catch(e){return alertError('create-morph',e);}},
    async createObjectBender(){try{
        await ensureClasses();const id=selected()[0];if(!id)throw Error('Chọn model hierarchy root cần bẻ (không phải spline).');
        await component(id,'Splines.SplineObjectBender');await snapshot();selectOnly(id);
        return {ok:true,message:'Object Bender attached to selected root. Assign external spline and enable Preview in Editor.'};
    }catch(e){return alertError('create-object-bender',e);}},
    async createJunctionMesh(){try{
        await ensureClasses();const id=selected()[0];if(!id)throw Error('Chọn SplineJunction node (không phải SplineContainer).');
        // Keep patch as sibling Renderer, with fallback to Junction on parent.
        const name=await makeNode(id,'Junction Mesh Patch');
        await component(name,'Splines.SplineJunctionMesh');await snapshot();selectOnly(name);
        return {ok:true,message:'Junction Patch created. Assign Junction if needed; coplanar XZ junctions only.'};
    }catch(e){return alertError('create-junction-mesh',e);}},
    async rebuildJunctionPatch(){return invokeScene('executeTool',selected()[0],'Splines.SplineJunctionMesh','rebuild');},
    async applyBender(){return invokeScene('executeTool',selected()[0],'Splines.SplineObjectBender','rebuild');},
    async restoreBender(){return invokeScene('executeTool',selected()[0],'Splines.SplineObjectBender','restore');},
    async applyMorph(){return invokeScene('executeTool',selected()[0],'Splines.SplineMorph','apply');},
    async restoreMorph(){return invokeScene('executeTool',selected()[0],'Splines.SplineMorph','restore');},
    async createPositioner(){
        try{await ensureClasses();const info=await selectedSpline();if(!info?.found)throw Error('Chọn SplineContainer trước.');
            const id=await makeNode(info.rootUuid,'Spline Positioner');
            await component(id,'Splines.SplinePositioner');await snapshot();selectOnly(id);
            return {ok:true,uuid:id,message:'Positioner tạo xong. Chỉnh t/distance trong Inspector, bật Preview in Editor khi muốn xem vị trí.'};
        }catch(e){return alertError('create-positioner',e);}
    },
    async createProjector(){
        try{await ensureClasses();const info=await selectedSpline();if(!info?.found)throw Error('Chọn SplineContainer trước.');
            const id=await makeNode(info.rootUuid,'Spline Projector');
            await component(id,'Splines.SplineProjector');await snapshot();selectOnly(id);
            return {ok:true,uuid:id,message:'Projector tạo xong. Gán Source Node và tùy chọn marker, bật Auto Project hoặc Project Now.'};
        }catch(e){return alertError('create-projector',e);}
    },
    async createLengthMonitor(){
        try{await ensureClasses();const info=await selectedSpline();if(!info?.found)throw Error('Chọn SplineContainer trước.');
            const id=await makeNode(info.rootUuid,'Spline Length Monitor');
            await component(id,'Splines.SplineLengthMonitor');await snapshot();selectOnly(id);
            return {ok:true,uuid:id,message:'Length Monitor tạo xong. Chỉnh Threshold, EventHandlers trong Inspector.'};
        }catch(e){return alertError('create-length-monitor',e);}
    },
    async applyPositioner(){try{return await invokeScene('executeTool',selected()[0],'Splines.SplinePositioner','preview');}catch(e){return alertError('apply-positioner',e);}},
    async restorePositioner(){try{return await invokeScene('executeTool',selected()[0],'Splines.SplinePositioner','restore');}catch(e){return alertError('restore-positioner',e);}},
    async projectNow(){try{return await invokeScene('executeTool',selected()[0],'Splines.SplineProjector','project');}catch(e){return alertError('project-now',e);}},
    async measureLength(){try{return await invokeScene('executeTool',selected()[0],'Splines.SplineLengthMonitor','length');}catch(e){return alertError('measure-length',e);}},
    async createRoad(){
        try{
            await ensureClasses();
            const info=await selectedSpline();
            if(!info?.found)throw Error('Chọn SplineContainer hoặc Knot trước khi thêm Road.');
            // Separate MeshRenderer avoids competing with existing SplineExtrude mesh.
            const road=await makeNode(info.rootUuid,'Road');
            await component(road,'Splines.SplineRoad');
            await snapshot();selectOnly(road);
            const updated=await invokeScene('rebuildRoad',road);
            return {ok:true,uuid:road,message:'Đã thêm Road. Chỉnh Width, Shoulder, Curbs, UV và Material trong Inspector.',preview:updated};
        }catch(e){return alertError('create-road',e);}
    },
    async createTrigger(){
        try{
            await ensureClasses();
            const info=await selectedSpline();
            if(!info?.found)throw Error('Chọn SplineContainer trước khi thêm Trigger.');
            const id=await makeNode(info.rootUuid,'Spline Trigger');
            await component(id,'Splines.SplineTrigger');
            await snapshot();selectOnly(id);
            return {ok:true,uuid:id,message:'Trigger đã tạo. Chỉnh Progress / Direction / On Cross trong Inspector.'};
        }catch(e){return alertError('create-trigger',e);}
    },
    /** Read-only geometric conflict warnings from the selected Traffic Controller.
     * Preserves serialized Conflict Pairs/Phases, no snapshot or Scene edit.
     */
    async checkTrafficConflicts(){
        try{
            const uuid=selected()[0];
            if(!uuid)throw Error('Select SplineTrafficController Node in Hierarchy.');
            const result=await invokeScene('queryTrafficConflicts',uuid);
            if(!result?.ok)throw Error(result?.error||'Cannot inspect traffic exits.');
            const pairs=Array.isArray(result.candidates)?result.candidates:[];
            const missing=Array.isArray(result.missingPairs)?result.missingPairs:[];
            const skipped=Array.isArray(result.skipped)?result.skipped:[];
            const unsafe=Array.isArray(result.unsafePhases)?result.unsafePhases:[];
            const preview=missing.slice(0,4).map(x=>
                x.firstExit+'↔'+x.secondExit+' ('+x.distance.toFixed(3)+' world units)').join(', ');
            return {ok:true,...result,message:'Traffic conflict probe: '+
                pairs.length+' possible pairs, '+missing.length+' missing declared conflicts; '+
                unsafe.length+' phases contain possible simultaneous-Green pairs. '+
                skipped.length+' exits skipped. '+
                (preview?'Candidates: '+preview+'. ':'')+
                'Warnings only; check in Scene before editing Conflict Pairs.'};
        }catch(error){return alertError('check-traffic-conflicts',error);}
    },
    /** Read-only continuity diagnostics. Link indices are serialized indices,
     * not the ordinal of nonempty links. No Scene mutation or snapshot.
     */
    async checkJunctionConnections(positionTolerance=.1,angleTolerance=15){
        try{
            const uuid=selected()[0];
            if(!uuid)throw Error('Select a SplineJunction in Hierarchy.');
            const result=await invokeScene('queryJunctionConnections',uuid,positionTolerance,angleTolerance);
            if(!result?.ok)throw Error(result?.error||'Cannot inspect Junction.');
            const worst=result.pairs.slice().sort((a,b)=>b.gap-a.gap)[0];
            const details=worst?' Worst link pair '+worst.from+'→'+worst.to+
                ': gap '+worst.gap.toFixed(4)+
                ', axis angle '+(worst.axisAngleDeg===null?'undefined':worst.axisAngleDeg.toFixed(1)+'°')+'.':'';
            return {ok:true,...result,message:'Junction: '+result.validLinks+' valid links, '+
                result.pairCount+' pairs. '+result.positionFailures+' position gaps > '+
                positionTolerance+', '+result.tangentFailures+' tangent-axis mismatches > '+
                angleTolerance+'°. '+details+' No changes made.'};
        }catch(e){return alertError('check-junction-connections',e);}
    },
    /** Moves only a selected open spline endpoint to another Junction link.
     * No tangent or arbitrary child component is touched. Guards are checked
     * both before and after the silent Node.position write.
     */
    async snapJunctionEndpoint(anchorIndex,targetIndex){
        if(knotEditBusy)return alertError('snap-junction-endpoint',
            Error('Another spline edit is already in progress.'));
        knotEditBusy=true;
        try{
            const uuid=selected()[0];
            if(!uuid)throw Error('Select a SplineJunction.');
            const plan=await invokeScene('queryJunctionSnapPlan',uuid,anchorIndex,targetIndex);
            if(!plan?.ok)throw Error(plan?.error||'Cannot plan endpoint snap.');
            const validPoint=p=>p&&['x','y','z'].every(k=>Number.isFinite(p[k]));
            if(plan.junctionUuid!==uuid||!plan.guard||!plan.targetKnotUuid||
                !plan.targetSplineUuid||!validPoint(plan.before)||!validPoint(plan.after)||
                plan.anchorIndex!==anchorIndex||plan.targetIndex!==targetIndex)
                throw Error('Invalid connector snap plan returned from Scene.');
            if(!plan.changed)return {ok:true,changed:false,message:'Target endpoint already aligned. No snapshot.'};
            const check=async()=>{
                const valid=await invokeScene('queryJunctionSnapValid',
                    plan.junctionUuid,plan.guard,plan.targetKnotUuid);
                if(!valid?.ok)throw Error(valid?.error||'Connector Scene changed while editing.');
            };
            await check();
            await commitKnotEdits([{uuid:plan.targetKnotUuid,
                before:plan.before,after:plan.after,positionChanged:true}],{
                read:async ids=>{
                    await check();
                    return invokeScene('queryKnotBatchState',plan.targetSplineUuid,ids);
                },
                writePosition:async (id,p)=>{
                    await check();
                    await writeKnotPosition(id,p);
                },
                writeRotation:writeKnotRotation,snapshot,
            });
            try{await invokeScene('refreshPreview',plan.targetSplineUuid);}
            catch(error){console.warn('[Cocos Splines] Connector snap preview refresh failed:',error);}
            return {ok:true,changed:true,targetKnotUuid:plan.targetKnotUuid,
                message:'Snapped Junction link '+targetIndex+' endpoint to link '+anchorIndex+
                    ' (previous world gap '+plan.gapBefore.toFixed(4)+').'+
                    ' One Scene snapshot; tangent angles unchanged.'};
        }catch(e){return alertError('snap-junction-endpoint',e);}
        finally{knotEditBusy=false;}
    },
    /** Join a shortest endpoint-only chain across two or more Junctions.
     * The destination is an existing SplineContainer Node UUID. Each source
     * spline is traversed end-to-end, once, preserving the authored cubics.
     */
    async joinMultiJunctionRoute(anchorIndex,goalSplineUuid,
        seamMode='preserve',routeMode='full',startSide=0,goalSide=1,
        routeCostMode='switches',junctionPenalty=10,
        routePolicy='ignore',admissionMode='ignore',requiredFollowers=1){
        if(knotEditBusy)return alertError('join-multi-junction-route',
            Error('Another spline edit is in progress.'));
        knotEditBusy=true;
        try{
            validateSeamMode(seamMode);
            validateRouteCost(routeCostMode,junctionPenalty);
            validateRoutePolicy(routePolicy);
            validateRouteAdmission(admissionMode,requiredFollowers);
            if(!['full','partial'].includes(routeMode)||![0,1].includes(startSide)||
               ![0,1].includes(goalSide))
                throw Error('Invalid partial route mode or entry/exit side.');
            if(!Number.isInteger(anchorIndex)||anchorIndex<0||anchorIndex>63||
               typeof goalSplineUuid!=='string'||!goalSplineUuid.trim()||
               goalSplineUuid.length>128)
                throw Error('Enter a valid anchor link and destination Spline UUID.');
            const junctionUuid=selected()[0];
            if(!junctionUuid)throw Error('Select an active SplineJunction.');
            await ensureClasses();
            const goal=goalSplineUuid.trim();
            const args=[junctionUuid,anchorIndex,goal,seamMode,routeMode,
                startSide,goalSide];
            // Legacy IPC shape retained for the default minimum-switch mode.
            if(admissionMode!=='ignore'||requiredFollowers!==1)
                args.push(routeCostMode,junctionPenalty,routePolicy,
                    admissionMode,requiredFollowers);
            else if(routePolicy!=='ignore')
                args.push(routeCostMode,junctionPenalty,routePolicy);
            else if(routeCostMode!=='switches'||junctionPenalty!==10)
                args.push(routeCostMode,junctionPenalty);
            const plan=await invokeScene('queryMultiJunctionJoinPlan',...args);
            if(!plan?.ok)throw Error(plan?.error||'No valid multi-Junction route.');
            validateMultiJunctionPlan(plan,anchorIndex,goal,seamMode,
                routeMode,startSide,goalSide,routeCostMode,junctionPenalty,
                routePolicy,admissionMode,requiredFollowers);
            if(plan.junctionUuid!==junctionUuid)
                throw Error('Multi-Junction planner returned foreign Junction.');
            const check=async()=>{
                const live=await invokeScene('queryMultiJunctionJoinValid',
                    plan.junctionUuid,plan.guard);
                if(!live?.ok)throw Error(live?.error||
                    'Multi-Junction route or Scene changed during Join.');
            };
            const expected=joinGeometryExpectation(plan);
            const result=await commitMultiJunctionRoute(plan,{
                check,createNode:makeNode,component,
                nodeProperty:setNodeSerialized,containerProperty:property,
                appearanceWrites,position,setKnot:setKnotValue,snapshot,
                removeNode:uuid=>Editor.Message.request('scene','remove-node',
                    {uuid,snapshot:false}),
                select:selectOnly,
                refresh:uuid=>invokeScene('refreshPreview',uuid),
            });
            // Post-commit evidence must never turn a successful edit into a
            // failed transaction or trigger rollback of committed geometry.
            try{
                await check();
                const live=await invokeScene('captureJoinedGeometry',result.root);
                if(!live?.ok||live.rootUuid!==result.root)throw Error(live?.error||'Joined geometry readback unavailable.');
                await check();
                const report={schema:'cocos-splines-join-geometry-parity-v1',nativeAcceptance:'NOT_CERTIFIED',
                    rootUuid:result.root,sceneUuid:live.sceneUuid,pluginVersion:require('../package.json').version,
                    capturedAt:new Date().toISOString(),expected,actual:live.actual};
                const review=reviewJoinGeometry(report);
                console.log('[CocosSplinesJoinGeometryParity] '+JSON.stringify(report));
                return {...result,geometryParity:review};
            }catch(error){
                const reason=String(error?.message||error);
                console.warn('[Cocos Splines] Join geometry evidence unavailable: '+reason);
                return {...result,geometryParity:{status:'unavailable',reason,nativeAcceptance:'NOT_CERTIFIED'}};
            }
        }catch(e){return alertError('join-multi-junction-route',e);}
        finally{knotEditBusy=false;}
    },
    /** Preserve Junction fan-out branches as separate independent splines
     * under ONE new scene group, rather than flattening them into a path
     * that would traverse a middle spoke twice.
     */
    async joinJunctionFanout(anchorIndex,targetsText,seamMode='preserve'){
        if(knotEditBusy)return alertError('join-junction-fanout',
            Error('Another spline edit is in progress.'));
        knotEditBusy=true;
        try{
            validateSeamMode(seamMode);
            const targets=parseFanoutTargets(targetsText);
            if(!Number.isInteger(anchorIndex)||anchorIndex<0||
               anchorIndex>63||targets.includes(anchorIndex))
                throw Error('Choose an anchor link distinct from all targets.');
            const junctionUuid=selected()[0];
            if(!junctionUuid)throw Error('Select a SplineJunction first.');
            await ensureClasses();
            const plan=await invokeScene('queryJunctionFanoutPlan',
                junctionUuid,anchorIndex,targets,seamMode);
            if(!plan?.ok)throw Error(plan?.error||'Cannot plan Junction fan-out.');
            validateFanoutPlan(plan,anchorIndex,targets,seamMode);
            if(plan.junctionUuid!==junctionUuid)
                throw Error('Junction fan-out planner returned a foreign Scene Junction.');
            const check=async()=>{
                const live=await invokeScene('queryJunctionJoinValid',
                    plan.junctionUuid,plan.guard);
                if(!live?.ok)throw Error(live?.error||
                    'Junction source or Scene changed during fan-out.');
            };
            return await commitJunctionFanout(plan,{
                check,createNode:makeNode,component,
                nodeProperty:setNodeSerialized,containerProperty:property,
                appearanceWrites,position,setKnot:setKnotValue,snapshot,
                removeNode:uuid=>Editor.Message.request('scene','remove-node',
                    {uuid,snapshot:false}),
                select:selectOnly,
                refresh:uuid=>invokeScene('refreshPreview',uuid),
            });
        }catch(e){return alertError('join-junction-fanout',e);}
        finally{knotEditBusy=false;}
    },
    /** Make a NEW independent spline from two open Junction endpoint links.
     * Unlike a destructive Unity spline merge, this operation never reparents
     * or edits source knots, Junction connections or Prefab instances.
     */
    async joinJunctionLinks(anchorIndex,targetIndex,seamMode='preserve'){
        if(knotEditBusy)return alertError('join-junction-links',
            Error('Another spline edit is in progress.'));
        knotEditBusy=true;
        let created=null,committed=false,plan=null;
        try{
            validateSeamMode(seamMode);
            if(!Number.isInteger(anchorIndex)||!Number.isInteger(targetIndex)||
               anchorIndex<0||targetIndex<0||anchorIndex===targetIndex)
                throw Error('Select two different Junction link indices.');
            const junctionUuid=selected()[0];
            if(!junctionUuid)throw Error('Select a SplineJunction first.');
            await ensureClasses();
            plan=await invokeScene('queryJunctionJoinPlan',junctionUuid,
                anchorIndex,targetIndex,seamMode);
            if(!plan?.ok)throw Error(plan?.error||'Junction Join planner failed.');
            const finiteVec=p=>p&&['x','y','z'].every(k=>Number.isFinite(p[k]));
            const finiteQuat=q=>finiteVec(q)&&Number.isFinite(q.w);
            if(plan.junctionUuid!==junctionUuid||plan.seamMode!==seamMode||
               plan.anchorIndex!==anchorIndex||
               plan.targetIndex!==targetIndex||!plan.anchorSplineUuid||
               !plan.targetSplineUuid||plan.anchorSplineUuid===plan.targetSplineUuid||
               typeof plan.guard!=='string'||!plan.guard||
               typeof plan.parentUuid!=='string'||!plan.parentUuid||
               !Number.isInteger(plan.count)||plan.count<3||plan.count>128||
               !Array.isArray(plan.knots)||plan.knots.length!==plan.count||
               plan.closed!==false||plan.reversed!==false||
               ![0,1,2].includes(plan.dimension)||
               !Number.isInteger(plan.samplesPerCurve)||
               plan.samplesPerCurve<4||plan.samplesPerCurve>256||
               !Number.isFinite(plan.gap)||plan.gap<0||plan.gap>1e-5||
               !finiteVec(plan.rootTransform?.position)||
               !finiteVec(plan.rootTransform?.scale)||
               !finiteQuat(plan.rootTransform?.rotation)||
               plan.knots.some(k=>!finiteVec(k?.position)||
                   !finiteVec(k?.tangentIn)||!finiteVec(k?.tangentOut)||
                   k.mode!==4))
                throw Error('Invalid Junction Join plan returned from Scene.');
            const appearance=appearanceWrites(plan.containerAppearance||{});
            const assertSource=async()=>{
                const check=await invokeScene('queryJunctionJoinValid',
                    plan.junctionUuid,plan.guard);
                if(!check?.ok)throw Error(check?.error||
                    'Junction source geometry changed during Join.');
            };
            await assertSource();
            created=await makeNode(plan.parentUuid,
                String(plan.sourceName||'Spline').slice(0,60)+' (Joined)');
            await component(created,'Splines.SplineContainer');
            await setNodeSerialized(created,'position','cc.Vec3',plan.rootTransform.position);
            await setNodeSerialized(created,'rotation','cc.Quat',plan.rootTransform.rotation);
            await setNodeSerialized(created,'scale','cc.Vec3',plan.rootTransform.scale);
            await property(created,0,'closed',false,'Boolean',false);
            await property(created,0,'reversed',false,'Boolean',false);
            await property(created,0,'dimension',plan.dimension,'Enum',false);
            await property(created,0,'samplesPerCurve',plan.samplesPerCurve,'Integer',false);
            for(const setting of appearance)
                await property(created,0,setting.key,setting.value,setting.type,false);
            for(let i=0;i<plan.count;i++){
                if(i%8===0)await assertSource();
                const k=plan.knots[i];
                const node=await makeNode(created,'Knot '+String(i).padStart(3,'0'));
                await component(node,'Splines.SplineKnot');
                await position(node,[k.position.x,k.position.y,k.position.z]);
                await setKnotValue(node,'mode',4,'Enum');
                await setKnotValue(node,'tangentIn',k.tangentIn,'cc.Vec3');
                await setKnotValue(node,'tangentOut',k.tangentOut,'cc.Vec3');
            }
            await assertSource();
            await snapshot();
            committed=true;
            try{selectOnly(created);}catch(e){console.warn('[Cocos Splines] Join selection failed:',e);}
            try{await invokeScene('refreshPreview',created);}
            catch(e){console.warn('[Cocos Splines] Join preview refresh failed:',e);}
            return {ok:true,root:created,count:plan.count,
                gap:plan.gap,angleDeg:plan.angleDeg,continuousC1:plan.continuousC1,
                message:'Created new independent Joined spline ('+plan.count+
                    ' Knots) with one welded seam. Source splines and Junction unchanged. '+
                    'Seam '+plan.seamMode+' angle: '+(plan.angleDeg===null?'undefined':plan.angleDeg.toFixed(2)+'°')+
                    '. One Scene snapshot; new Knot tangents are Broken.'};
        }catch(error){
            let warning='';
            if(created&&!committed&&plan?.junctionUuid&&plan?.guard){
                try{
                    const check=await invokeScene('queryJunctionJoinValid',
                        plan.junctionUuid,plan.guard);
                    if(check?.ok){
                        const removed=await Editor.Message.request('scene','remove-node',
                            {uuid:created,snapshot:false});
                        if(removed===false||(removed&&removed.ok===false))
                            throw Error('Editor rejected Join cleanup.');
                    }else warning='; source/Scene changed — cleanup skipped';
                }catch(e){warning='; cleanup failed: '+String(e?.message||e);}
            }
            return alertError('join-junction-links',
                Error(String(error?.message||error)+warning));
        }finally{knotEditBusy=false;}
    },
    /** Explicit conversion of a Junction target endpoint to Broken mode,
     * preserving the currently resolved curve with one undo snapshot.
     */
    async convertJunctionTargetToBroken(targetIndex){
        if(knotEditBusy)return alertError('convert-junction-tangent-mode',
            Error('Another spline edit is already in progress.'));
        knotEditBusy=true;
        try{
            const junctionUuid=selected()[0];
            if(!junctionUuid)throw Error('Select an enabled SplineJunction.');
            const plan=await invokeScene('queryJunctionConversionPlan',
                junctionUuid,targetIndex);
            if(!plan?.ok)throw Error(plan?.error||'Cannot plan tangent mode conversion.');
            if(!plan.changed)return {ok:true,changed:false,
                message:'Target Knot is already Broken. No snapshot.'};
            if(plan.junctionUuid!==junctionUuid||plan.targetIndex!==targetIndex||
               !plan.targetKnotUuid||!plan.targetSplineUuid||!plan.guard||
               plan.afterMode!==4||!Array.isArray(plan.writes))
                throw Error('Invalid Junction tangent conversion plan from Scene.');
            const read=()=>invokeScene('queryJunctionConversionState',
                plan.junctionUuid,plan.guard,plan.targetKnotUuid);
            const write=async(w,value)=>{
                const check=await read();
                if(!check?.ok)throw Error(check?.error||'Conversion Scene changed.');
                const response=await Editor.Message.request('scene','set-property',{
                    uuid:w.uuid,path:w.path,dump:{type:w.type,value},record:false,
                });
                if(response===false||(response&&response.ok===false))
                    throw Error('Scene rejected Knot tangent conversion write.');
            };
            const result=await commitJunctionBrokenConversion(plan,{read,write,snapshot});
            if(result.changed){
                try{await invokeScene('refreshPreview',plan.targetSplineUuid);}
                catch(error){console.warn('[Cocos Splines] Knot mode conversion refresh failed:',error);}
            }
            return {ok:true,changed:result.changed,targetKnotUuid:plan.targetKnotUuid,
                message:'Converted target link '+targetIndex+' from mode '+
                    plan.sourceMode+' to Broken, preserving resolved curve tangents. '+
                    'One Scene snapshot. You may now Align G1/C1.'};
        }catch(error){return alertError('convert-junction-tangent-mode',error);}
        finally{knotEditBusy=false;}
    },
    /** Adjust exactly one Broken-mode endpoint tangent to connect two
     * existing world-coincident Junction links. G1 keeps target handle length,
     * C1 matches anchor handle magnitude under their world transforms.
     */
    async alignJunctionTangent(anchorIndex,targetIndex,mode='g1',orientation='same'){
        if(knotEditBusy)return alertError('align-junction-tangent',
            Error('Another spline edit is already in progress.'));
        knotEditBusy=true;
        try{
            const uuid=selected()[0];
            if(!uuid)throw Error('Select an enabled SplineJunction.');
            const plan=await invokeScene('queryJunctionTangentPlan',
                uuid,anchorIndex,targetIndex,mode,orientation);
            if(!plan?.ok)throw Error(plan?.error||'Cannot plan endpoint tangent alignment.');
            const finite=v=>v&&['x','y','z'].every(k=>Number.isFinite(v[k]));
            if(plan.junctionUuid!==uuid||!plan.guard||!plan.targetKnotUuid||
                !plan.targetSplineUuid||!plan.writeUuid||!plan.writePath||
                plan.anchorIndex!==anchorIndex||plan.targetIndex!==targetIndex||
                plan.mode!==mode||plan.orientation!==orientation||
                !finite(plan.before)||!finite(plan.after))
                throw Error('Invalid G1/C1 plan returned by Scene.');
            const read=()=>invokeScene('queryJunctionTangentState',
                plan.junctionUuid,plan.guard,plan.targetKnotUuid,plan.side);
            const write=async value=>{
                const check=await read();
                if(!check?.ok)throw Error(check?.error||'Scene changed during tangent write.');
                const result=await Editor.Message.request('scene','set-property',{
                    uuid:plan.writeUuid,path:plan.writePath,
                    dump:{type:'cc.Vec3',value},record:false,
                });
                if(result===false||(result&&result.ok===false))
                    throw Error('Scene rejected G1/C1 tangent write.');
            };
            const result=await commitJunctionTangent(plan,{read,write,snapshot});
            if(!result.changed)return {ok:true,changed:false,
                message:'Junction tangent is already aligned. No snapshot.'};
            try{await invokeScene('refreshPreview',plan.targetSplineUuid);}
            catch(error){console.warn('[Cocos Splines] Junction tangent refresh failed:',error);}
            return {ok:true,changed:true,targetKnotUuid:plan.targetKnotUuid,
                message:'Aligned link '+targetIndex+' to '+anchorIndex+
                    ' ('+mode.toUpperCase()+', '+orientation+
                    ', world derivative control length '+plan.targetWorldLength.toFixed(4)+
                    '). One Scene snapshot; positions and source spline unchanged.'};
        }catch(e){return alertError('align-junction-tangent',e);}
        finally{knotEditBusy=false;}
    },
    async createJunction(){
        try{
            await ensureClasses();
            const info=await selectedSpline();
            if(!info?.found)throw Error('Chọn một SplineContainer trước khi thêm Junction.');
            // A junction connects independent splines, so it is a sibling, not a Knot.
            const id=await makeNode(info.parentUuid,'Spline Junction');
            await component(id,'Splines.SplineJunction');
            await snapshot();selectOnly(id);
            return {ok:true,uuid:id,message:'Junction được tạo. Gán Connections trong Inspector để nối nhiều spline.'};
        }catch(e){return alertError('create-junction',e);}
    },
    /** Open an existing native Profile JsonAsset as a temporary Inspector draft.
     * A Profile is scoped to a selected renderer + exact slot + asset UUID.
     */
    async beginGeometryProfileEdit(slot){
        try{
            const nodeUuid=singleGraphSelection();
            if(!Number.isInteger(slot)||slot<0||slot>2)
                throw Error('Profile editor requires slot A/B/C (0–2).');
            const info=await invokeScene('queryGeometryProfileAsset',nodeUuid,slot);
            if(!info?.ok||!info.assetUuid)
                throw Error(info?.error||'Assign a Profile Asset JsonAsset to the selected slot first.');
            const source=await resolveSharedGraphSource(info.assetUuid);
            const snapshot=readProfileSnapshot(source.file,source.root);
            return {ok:true,nodeUuid,slot,assetUuid:info.assetUuid,
                assetName:info.assetName,assetUrl:source.url,
                profileJson:snapshot.profileJson,sha256:snapshot.sha256};
        }catch(error){return alertError('begin-geometry-profile-edit',error);}
    },
    /** Explicit confirmation + optimistic checksum; never writes scene props.
     * Do not delete the user's draft on conflict/Cancel/failed AssetDB refresh.
     */
    async saveGeometryProfileEdit(draft){
        if(profileAssetSaveBusy)return {ok:false,error:'Another Profile Asset save is pending.'};
        profileAssetSaveBusy=true;
        try{
            if(!draft||typeof draft!=='object')throw Error('Missing Profile Asset draft.');
            const {nodeUuid,slot,assetUuid,sha256,profileJson}=draft;
            if(typeof nodeUuid!=='string'||!nodeUuid||
               !Number.isInteger(slot)||slot<0||slot>2||
               typeof assetUuid!=='string'||!assetUuid)
                throw Error('Profile selection, slot or native asset UUID is invalid.');
            if(singleGraphSelection()!==nodeUuid)
                throw Error('Selected renderer changed; reopen the Profile draft.');
            const info=await invokeScene('queryGeometryProfileAsset',nodeUuid,slot);
            if(!info?.ok||info.assetUuid!==assetUuid)
                throw Error('Profile Asset reference changed; reopen the draft.');
            const canonical=formatProfile(profileJson);
            let source=await resolveSharedGraphSource(assetUuid);
            const snapshot=readProfileSnapshot(source.file,source.root);
            if(snapshot.sha256!==sha256)
                return {ok:false,conflict:true,
                    error:'Profile Asset changed on disk. Discard/reopen draft to avoid overwriting new content.'};
            if(snapshot.profileJson===canonical)
                return {ok:true,changed:false,profileJson:canonical,sha256,
                    message:'Profile unchanged; no asset or Scene changes.'};
            if(typeof Editor.Dialog?.info!=='function')
                throw Error('Native confirmation unavailable; Profile Asset will not be written.');
            const answer=await Editor.Dialog.info('Save authored Profile JsonAsset?',{
                title:'Save Profile Asset',
                detail:source.url+'\nThis changes every renderer referencing the same Profile JsonAsset. Scene Undo cannot restore external file writes.',
                buttons:['Save Profile JSON','Cancel'],default:1,cancel:1});
            if(answer?.response!==0)return {ok:false,canceled:true};
            if(singleGraphSelection()!==nodeUuid)
                throw Error('Renderer selection changed during confirmation.');
            const latest=await invokeScene('queryGeometryProfileAsset',nodeUuid,slot);
            if(!latest?.ok||latest.assetUuid!==assetUuid)
                throw Error('Profile Asset changed during confirmation.');
            const fresh=await resolveSharedGraphSource(assetUuid);
            if(fresh.url!==source.url||fresh.file!==source.file)
                throw Error('Profile file was moved during confirmation.');
            source=fresh;
            const saved=saveProfileIfUnchanged(
                source.file,source.root,canonical,sha256);
            if(!saved.changed)
                return {ok:true,changed:false,profileJson:canonical,sha256:saved.sha256};
            try{
                const result=await Editor.Message.request('asset-db','refresh-asset',source.url);
                if(result===false)throw Error('AssetDB refresh returned false.');
                return {ok:true,changed:true,sha256:saved.sha256,
                    profileJson:canonical,assetUrl:source.url,
                    message:'Profile saved; AssetDB refreshed. Scene Undo does not restore the old Profile file.'};
            }catch(error){
                return {ok:true,changed:true,refreshPending:true,
                    sha256:saved.sha256,profileJson:canonical,assetUrl:source.url,
                    message:'Profile saved but AssetDB refresh failed: '+
                        String(error?.message||error)+'. Refresh manually before preview.'};
            }
        }catch(error){return alertError('save-geometry-profile-edit',error);}
        finally{profileAssetSaveBusy=false;}
    },
    /** Export a Profile Library preset or current validated authored draft to
     * a BRAND NEW project JsonAsset. Never replace files or silently bind
     * the result to the renderer (which would modify serialized Scene data).
     * A native Save dialog + confirmation are both mandatory.
     */
    async exportGeometryProfileAsset(request){
        if(profileAssetExportBusy)return {ok:false,error:'Another Profile export is pending.'};
        profileAssetExportBusy=true;
        try{
            const nodeUuid=singleGraphSelection();
            if(!request||typeof request!=='object'||Array.isArray(request))
                throw Error('Profile export requires an explicit preset or draft.');
            const hasPreset=typeof request.presetId==='string';
            const hasDraft=typeof request.profileJson==='string';
            if(hasPreset===hasDraft)
                throw Error('Choose exactly one Profile Library preset or authored draft.');
            let sourceText,sourceName;
            if(hasPreset){
                sourceText=createProfilePreset(request.presetId);
                sourceName=request.presetId;
            }else{
                if(request.nodeUuid!==nodeUuid||
                   !Number.isInteger(request.slot)||request.slot<0||request.slot>2||
                   typeof request.assetUuid!=='string'||!request.assetUuid)
                    throw Error('Profile draft selection and asset slot are invalid.');
                const info=await invokeScene('queryGeometryProfileAsset',nodeUuid,request.slot);
                if(!info?.ok||info.assetUuid!==request.assetUuid)
                    throw Error('Profile draft Asset reference has changed; reopen the draft.');
                sourceText=formatProfile(request.profileJson);
                sourceName='AuthoredProfile';
            }
            if(typeof Editor.Dialog?.save!=='function'||typeof Editor.Dialog?.info!=='function')
                throw Error('Native save/confirmation dialog unavailable; no Profile exported.');
            const root=Editor.Project?.path;
            if(typeof root!=='string'||!path.isAbsolute(root))
                throw Error('Project root unavailable.');
            const assets=path.join(root,'assets');
            const choice=await Editor.Dialog.save({
                title:'Create NEW authored Profile JsonAsset in Project/assets',
                path:path.join(assets,sourceName+'.json'),
                filters:[{name:'Authored Profile JSON',extensions:['json']}],
            });
            if(choice?.canceled||!choice?.filePath)return {ok:false,canceled:true};
            if(singleGraphSelection()!==nodeUuid)
                throw Error('Selected renderer changed during Profile export.');
            const confirm=await Editor.Dialog.info('Create a NEW Profile JsonAsset?',{
                title:'Export Authored Profile',
                detail:'Destination: '+choice.filePath+
                    '\nExisting files will NEVER be overwritten. This will NOT auto-assign a Profile Asset slot or create a Scene Undo entry.',
                buttons:['Create New Profile','Cancel'],default:1,cancel:1,
            });
            if(confirm?.response!==0)return {ok:false,canceled:true};
            if(singleGraphSelection()!==nodeUuid)
                throw Error('Selected renderer changed before Profile export.');
            if(hasDraft){
                const active=await invokeScene('queryGeometryProfileAsset',nodeUuid,request.slot);
                if(!active?.ok||active.assetUuid!==request.assetUuid)
                    throw Error('Profile draft reference changed before export.');
            }
            const saved=writeNewProfileAsset(choice.filePath,assets,sourceText);
            try{
                const refreshed=await Editor.Message.request('asset-db','refresh-asset',saved.assetUrl);
                if(refreshed===false)throw Error('AssetDB returned false.');
                return {ok:true,created:true,...saved,
                    message:'New Profile JsonAsset created at '+saved.assetUrl+
                        '. Assign it manually to Profile Asset A/B/C. Existing draft and Scene unchanged.'};
            }catch(error){
                return {ok:true,created:true,refreshPending:true,...saved,
                    message:'New Profile JSON saved, but AssetDB refresh failed: '+
                      String(error?.message||error)+
                      '. Refresh Assets manually, then assign the JsonAsset to a slot.'};
            }
        }catch(error){return alertError('export-geometry-profile-asset',error);}
        finally{profileAssetExportBusy=false;}
    },
    /** Start an explicit, non-serialized shared JsonAsset edit. The Inspector
     * owns the draft; no change reaches Scene properties or disk until Save.
     */
    async beginSharedGeometryGraphEdit(){
        try{
            const nodeUuid=singleGraphSelection();
            const info=await invokeScene('queryGeometryGraphAsset',nodeUuid);
            const assetUuid=requiredGraphAssetUuid(info);
            const source=await resolveSharedGraphSource(assetUuid);
            const snapshot=readSharedGraphSnapshot(source.file,source.root);
            return {ok:true,nodeUuid,assetUuid,assetName:info.assetName,
                assetUrl:source.url,graphJson:snapshot.graphJson,sha256:snapshot.sha256};
        }catch(error){return alertError('begin-shared-geometry-graph-edit',error);}
    },
    /** Only an explicit confirmed Save may overwrite a native shared JSON.
     * A user warning is separate from the optimistic disk hash conflict guard.
     * No Scene snapshot is created for an external file edit.
     */
    async saveSharedGeometryGraphEdit(draft){
        if(sharedGraphSaveBusy)return {ok:false,error:'Another shared graph save is pending.'};
        sharedGraphSaveBusy=true;
        try{
            if(!draft||typeof draft!=='object')throw Error('Missing shared graph draft.');
            const {nodeUuid,assetUuid,sha256,graphJson}=draft;
            if(typeof nodeUuid!=='string'||typeof assetUuid!=='string')
                throw Error('Missing shared graph selection or asset identity.');
            if(singleGraphSelection()!==nodeUuid)
                throw Error('Graph selection changed; discard or reopen the shared draft.');
            const info=await invokeScene('queryGeometryGraphAsset',nodeUuid);
            if(requiredGraphAssetUuid(info)!==assetUuid)
                throw Error('Graph Asset reference changed; discard or reopen the draft.');
            const canonical=canonicalGraphJSON(graphJson);
            let source=await resolveSharedGraphSource(assetUuid);
            let snapshot=readSharedGraphSnapshot(source.file,source.root);
            if(snapshot.sha256!==sha256)return {ok:false,conflict:true,error:'Shared graph changed on disk; compare source changes before retrying.'};
            if(snapshot.graphJson===canonical)
                return {ok:true,changed:false,graphJson:canonical,
                    message:'Shared graph unchanged; no file write or Scene history created.'};
            if(typeof Editor.Dialog?.info!=='function')
                throw Error('Native confirmation dialog is unavailable; shared asset will not be written.');
            const answer=await Editor.Dialog.info(
                'Overwrite the shared Geometry Graph JSON asset?',
                {title:'Save Shared Geometry Graph',
                    detail:source.url+'\\nThis updates every renderer referencing the same JsonAsset. This file edit is not part of Scene Undo/Redo.',
                    buttons:['Save shared JSON','Cancel'],default:1,cancel:1});
            if(answer?.response!==0)return {ok:false,canceled:true};
            // The dialog may have changed selection, scene or asset mapping.
            if(singleGraphSelection()!==nodeUuid)
                throw Error('Graph selection changed while confirming save.');
            const latest=await invokeScene('queryGeometryGraphAsset',nodeUuid);
            if(requiredGraphAssetUuid(latest)!==assetUuid)
                throw Error('Graph Asset changed while confirming save.');
            const fresh=await resolveSharedGraphSource(assetUuid);
            if(fresh.url!==source.url||fresh.file!==source.file)
                throw Error('Graph asset was moved while confirming save.');
            source=fresh;
            const saved=saveSharedGraphIfUnchanged(source.file,source.root,canonical,sha256);
            if(!saved.changed)return {ok:true,changed:false,graphJson:canonical};
            try{
                const imported=await Editor.Message.request('asset-db','refresh-asset',source.url);
                if(imported===false)throw Error('AssetDB refresh returned false.');
                return {ok:true,changed:true,assetUrl:source.url,
                    graphJson:canonical,sha256:saved.sha256,
                    message:'Shared graph saved; Cocos AssetDB refresh requested. Scene Undo does not revert JSON file writes.'};
            }catch(refreshError){
                return {ok:true,changed:true,refreshPending:true,
                    assetUrl:source.url,graphJson:canonical,sha256:saved.sha256,
                    message:'Shared JSON saved, but AssetDB refresh failed: '+String(refreshError?.message||refreshError)+
                        '. Refresh the asset manually in Creator; do not assume Scene Undo will restore it.'};
            }
        }catch(error){return alertError('save-shared-geometry-graph-edit',error);}
        finally{sharedGraphSaveBusy=false;}
    },
    async queryGeometryGraphAsset(){
        try{
            const uuid=selected()[0];
            if(!uuid)throw Error('Chọn SplineGeometryGraphRenderer.');
            return await invokeScene('queryGeometryGraphAsset',uuid);
        }catch(error){return alertError('query-geometry-graph-asset',error);}
    },
    /** Export the active graph (shared JsonAsset or local override) to a new
     * JSON file. Saving under project Assets lets Creator import a native
     * JsonAsset automatically. Exclusive writes protect existing user files.
     */
    async exportGeometryGraphAsset(){
        try{
            const uuid=selected()[0];
            if(!uuid)throw Error('Chọn SplineGeometryGraphRenderer để export.');
            const info=await invokeScene('queryGeometryGraphAsset',uuid);
            if(!info?.ok)throw Error(info?.error||'Graph is unavailable.');
            const text=canonicalGraphJSON(info.graphJson);
            const result=await Editor.Dialog.save({
                title:'Export Geometry Graph to a NEW JSON file',
                path:Editor.Project?.path,
                filters:[{name:'Geometry Graph JSON',extensions:['json']}],
            });
            if(result?.canceled||!result?.filePath)return {ok:false,canceled:true};
            const saved=writeGraphFile(result.filePath,text);
            return {ok:true,...saved,message:'Graph exported to '+saved.file};
        }catch(error){return alertError('export-geometry-graph-asset',error);}
    },
    /** Copy an external JSON file into the current component's local graph.
     * Source assets are NEVER mutated. Restore old properties on any failure.
     */
    async importGeometryGraphAsset(){
        try{
            const uuid=selected()[0];
            if(!uuid)throw Error('Chọn SplineGeometryGraphRenderer để import.');
            const before=await invokeScene('queryGeometryGraphAsset',uuid);
            if(!before?.ok)throw Error(before?.error||'Graph is unavailable.');
            const result=await Editor.Dialog.select({
                title:'Import Geometry Graph JSON (local copy)',
                path:Editor.Project?.path,
                filters:[{name:'Geometry Graph JSON',extensions:['json']}],
            });
            if(result?.canceled||!result?.filePaths?.[0])return {ok:false,canceled:true};
            const content=readGraphFile(result.filePaths[0]);
            await commitGraphCopy(uuid,before,content);
            return {ok:true,graphJson:content,message:'Valid graph imported as local copy.'};
        }catch(error){return alertError('import-geometry-graph-asset',error);}
    },
    /** Explicitly detach a graph instance from its shared JsonAsset: make a
     * local copy through native serialized property writes and one Undo snapshot.
     */
    async copyGeometryGraphAssetToLocal(){
        try{
            const uuid=selected()[0];
            if(!uuid)throw Error('Chọn SplineGeometryGraphRenderer.');
            const before=await invokeScene('queryGeometryGraphAsset',uuid);
            if(!before?.ok)throw Error(before?.error||'Graph is unavailable.');
            if(!before.assetMode)return {ok:true,changed:false,message:'Already using local graph.'};
            const content=canonicalGraphJSON(before.graphJson);
            await commitGraphCopy(uuid,before,content);
            return {ok:true,changed:true,graphJson:content,
                message:'Shared graph copied to local override; original JsonAsset unchanged.'};
        }catch(error){return alertError('copy-geometry-graph-to-local',error);}
    },
    async rebuildGeometryGraph(){
        try{
            const id=selected()[0];
            if(!id)throw Error('Chọn Node chứa SplineGeometryGraphRenderer.');
            return await invokeScene('rebuildGeometryGraph',id);
        }catch(error){return alertError('rebuild-geometry-graph',error);}
    },
    /** Explicit read-only refresh; no Scene mutation, no Undo entry. */
    async queryPbrMaterialHistory(outputId,expectedUuid){
        try{
            if(meshBakeBusy||lodGroupBusy)throw Error('Another Bake or LOD setup is pending.');
            const uuid=singleGraphSelection(),root=Editor.Project?.path;
            if(uuid!==expectedUuid)throw Error('Selection changed before history refresh.');
            const assertCurrent=()=>{if(meshBakeBusy||lodGroupBusy||singleGraphSelection()!==uuid||Editor.Project?.path!==root)
                throw Error('Selection, project or operation changed during history refresh.');};
            const raw=await invokeScene('queryPbrAssignment',uuid,outputId);assertCurrent();
            const report=await resolveMaterialHistoryAssets(inspectMaterialHistory(raw,outputId),{
                request:(...args)=>Editor.Message.request(...args),assertCurrent});
            let sourceContent={status:report.sourceCheck?'unrecorded':'unavailable'};
            if(report.sourceCheck?.fingerprint){
                try{sourceContent=await checkRecordedPbrSource(uuid,outputId,report.sourceCheck,root,assertCurrent);}
                catch(error){assertCurrent();sourceContent={status:'unknown',error:String(error?.message||error)};}
            }
            report.sourceContent=sourceContent;
            if(sourceContent.status==='stale'||sourceContent.status==='unknown')report.allowed.baked=false;
            delete report.sourceCheck;
            // AssetDB lookups can yield. Recheck the exact read state before
            // presenting names/status, not just the selected Node UUID.
            const now=await invokeScene('queryPbrAssignment',uuid,outputId);assertCurrent();
            if(!now?.ok||digest(now)!==digest(raw))throw Error('Renderer changed during history refresh; refresh again.');
            return {ok:true,report};
        }catch(error){return {ok:false,error:String(error?.message||error)};}
    },
    async switchPbrMaterials(outputId,action,expectedUuid){
        if(meshBakeBusy||lodGroupBusy)return {ok:false,error:'Another Bake or LOD setup is pending.'};
        meshBakeBusy=true;
        try{
            const nodeUuid=singleGraphSelection(),root=Editor.Project?.path;
            if(nodeUuid!==expectedUuid)throw Error('Selection changed before material switch.');
            const assertCurrent=()=>{if(singleGraphSelection()!==nodeUuid||Editor.Project?.path!==root)throw Error('Selection or project changed.');};
            const read=()=>invokeScene('queryPbrAssignment',nodeUuid,outputId);
            const change=prepareMaterialSwitch(await read(),outputId,action);assertCurrent();
            const label=action==='original'?'Restore Original Materials':action==='baked'?'Use Baked Materials':'Forget Material Record';
            const confirm=await Editor.Dialog.info(label+'?',{title:label,
                detail:action==='forget'?'Remove saved references for '+outputId+' only. Current material references and all files remain unchanged.':
                    'Output '+outputId+'; physical slots '+change.plan.indices.map(i=>'ABCD'[i]).join(', ')+'. No asset files are modified.'+
                    (action==='baked'&&!change.sourceCheck?.fingerprint?' Legacy record: source content is not verified. Re-bake from originals for a fingerprint.':''),
                buttons:[label,'Cancel'],default:1,cancel:1});
            if(confirm?.response!==0)return {ok:false,canceled:true};
            assertCurrent();
            for(const uuid of change.required){
                const asset=await Editor.Message.request('asset-db','query-asset-info',uuid);assertCurrent();
                if(asset?.uuid!==uuid||asset.type!=='cc.Material')throw Error('Recorded Material asset missing: '+uuid);
            }
            const result=await commitMaterialSwitch(change,{read,assertCurrent,snapshot,
                checkSource:check=>checkRecordedPbrSource(nodeUuid,outputId,check,root,assertCurrent),
                write:(index,value)=>property(nodeUuid,change.plan.componentIndex,['material','materialB','materialC','materialD'][index],{uuid:value},'cc.Material',false),
                writeHistory:value=>property(nodeUuid,change.plan.componentIndex,'pbrMaterialHistory',value,'String',false)});
            return {ok:true,...result,message:result.changed?label+' completed. Save Scene to persist.':'Already using requested materials.'};
        }catch(error){return alertError('switch-pbr-materials',error);}
        finally{meshBakeBusy=false;}
    },
    async validateGeometryGraphPbr(options,expectedUuid){
        if(meshBakeBusy||lodGroupBusy)return {ok:false,stage:'selection',error:'Another Bake or LOD setup is pending.'};
        meshBakeBusy=true;
        try{
            const uuid=singleGraphSelection(),root=Editor.Project?.path;
            if(uuid!==expectedUuid||typeof root!=='string'||!path.isAbsolute(root))throw Error('Renderer selection or project unavailable.');
            const assertCurrent=()=>{if(singleGraphSelection()!==uuid||Editor.Project?.path!==root)throw Error('Selection or project changed during validation.');};
            return await validatePbrExport(options,{
                assertCurrent,geometryDigest:digest,
                prepareAssignment:async outputId=>prepareRecordedAssignment(await invokeScene('queryPbrAssignment',uuid,outputId),outputId),
                capture:async s=>{
                    const all=s.mode==='pbrGlbAll';
                    const r=s.lodPack?await invokeScene('snapshotGeometryGraphPbrLodPackage',uuid,s.outputId,all):
                        all?await invokeScene('snapshotGeometryGraphAllPbrForBake',uuid,s.lodLevel??0):
                        await invokeScene('snapshotGeometryGraphPbrForBake',uuid,s.outputId,s.lodLevel??0);
                    if(!r?.ok)throw Error(r?.error||'PBR capture failed.');
                    return r.snapshot;
                },
                loader:{assetsRoot:path.join(root,'assets'),request:(...args)=>Editor.Message.request(...args),assertCurrent}
            });
        }catch(error){return {ok:false,stage:'selection',error:String(error?.message||error)};}
        finally{meshBakeBusy=false;}
    },
    async bakeGeometryGraphTexture(options,expectedUuid){
        if(meshBakeBusy)return {ok:false,error:'Another Geometry Graph Bake is pending.'};
        meshBakeBusy=true;
        try{
            const nodeUuid=singleGraphSelection(),settings=validateTextureOptions(options);
            const allPbr=settings.mode==='pbrGlbAll',embedded=settings.mode==='pbrGlb'||allPbr,assignMaterial=settings.mode==='pbrAtlasAssign',
                pbrSet=['pbrAtlas','pbrGltfAtlas','pbrAtlasMaterial','pbrAtlasAssign','pbrGlb','pbrGlbAll'].includes(settings.mode),createMaterial=settings.mode==='pbrAtlasMaterial'||assignMaterial;
            if(typeof expectedUuid!=='string'||expectedUuid!==nodeUuid)throw Error('Selected renderer changed before Texture Bake.');
            if(typeof Editor.Dialog?.save!=='function'||typeof Editor.Dialog?.info!=='function')
                throw Error('Native save/confirmation unavailable; no texture baked.');
            const root=Editor.Project?.path;
            if(typeof root!=='string'||!path.isAbsolute(root))throw Error('Project root unavailable.');
            const assets=path.join(root,'assets'),matches=()=>singleGraphSelection()===nodeUuid&&Editor.Project?.path===root;
            const choice=await Editor.Dialog.save({title:settings.lodPack?'Bake NEW PBR LOD Package':embedded?'Bake NEW PBR GLB':'Bake NEW Geometry Graph Texture',
                path:path.join(assets,'BakedSpline_'+(allPbr?'all':settings.outputId)+(settings.lodPack?'_pbr_LOD0.glb':(embedded&&settings.lodLevel?'_LOD'+settings.lodLevel:'')+'_'+(embedded?'pbr.glb':(pbrSet?(settings.mode==='pbrGltfAtlas'?'gltf_albedo':'albedo'):settings.mode)+'.png'))),
                filters:embedded?[{name:'Binary glTF',extensions:['glb']}]:[{name:'PNG RGBA8',extensions:['png']}]});
            if(choice?.canceled||!choice?.filePath)return {ok:false,canceled:true};
            if(!matches())throw Error('Selection or project changed during Texture Bake.');
            if(path.extname(choice.filePath).toLowerCase()!==(embedded?'.glb':'.png'))throw Error(embedded?'PBR GLB requires a .glb destination.':'Texture Bake requires a .png destination.');
            const answer=await Editor.Dialog.info(settings.lodPack?'Bake three NEW PBR LOD GLBs?':embedded?'Bake a NEW GLB with embedded PBR textures?':pbrSet?(createMaterial?(assignMaterial?'Bake PBR material for confirmed assignment?':'Bake four PNGs and create a NEW Creator material?'):'Bake four new PBR atlas PNGs?'):'Bake current Geometry Graph as a new PNG?',{
                title:'Bake Texture',detail:choice.filePath+'\nOutput: '+(allPbr?'ALL rendered outputs':settings.outputId)+' · '+settings.resolution+' px · '+settings.mode+
                    ' · gutter '+settings.gutterPixels+' px.\n'+(embedded?((settings.lodPack?'LOD0/1/2, three sibling GLBs; choose _LOD0.glb; 48 MiB combined limit. ':'LOD '+(settings.lodLevel??0)+' (independent atlas); ')+'Mesh: '+(settings.chunkTriangles?'max '+settings.chunkTriangles+' triangles per chunk':'unchunked')+'; lossless optimization '+(settings.optimize?'on':'off')+'.\n'):'')+(allPbr?'All rendered outputs (Render All Outputs required), independent four-map atlas per output, Generate Tangents, opaque builtin-standard, up to four material groups, shared source budget and 24 MiB GLB. No external files.':embedded?'Selected output at requested LOD, four embedded PNGs, glTF UV/tangent convention; no external texture files. Generate Tangents, opaque builtin-standard, max 1024 and 24 MiB. Specular intensity and lighting not baked.':pbrSet?(settings.mode==='pbrGltfAtlas'?'glTF/GLB':'Creator')+' PBR set: _albedo, _normal, _orm, _emissive PNGs; Generate Tangents, opaque builtin-standard, max 1024. '+(createMaterial?'Configure new texture sampler settings and create sibling .mtl after import. Specular defaults to 0.5; PNGs remain if material creation fails.':'Match the exported mesh UV convention; no embedded material.'):settings.mode==='constantAlbedo'?'Opaque constant base color only; no source texture sampling.':settings.mode==='texturedAlbedo'?'Experimental opaque base colors and PNG textures with tint; no PBR lighting.':settings.mode==='constantOrm'?'Constant linear ORM: R=AO (1), G=roughness, B=metallic. No map sampling or specular bake.':settings.mode==='sampledOrm'?'Experimental linear ORM from PBR/AO maps; no specular bake.':settings.mode==='emissive'?'Experimental LDR emissive color/map and scale; no HDR or lighting bake.':settings.mode==='gltfNormal'?'Experimental GLB/glTF normal map for reflected export UV V and tangent W; use strength 1.':settings.mode==='vertexNormal'?'Experimental linear tangent normal map; Generate Tangents and Normal Strength 0–5 required; apply baked map at strength 1.':'Diagnostic texture only.')+(assignMaterial?' Assignment requires a SECOND confirmation and explicit source material overrides; only the Scene assignment is undoable.':' No material assignment, overwrite or Scene Undo entry.'),
                buttons:['Bake New Texture','Cancel'],default:1,cancel:1});
            if(answer?.response!==0)return {ok:false,canceled:true};
            if(!matches())throw Error('Selection or project changed before Texture Bake.');
            if(pbrSet){
                if(!embedded&&!choice.filePath.endsWith('_albedo.png'))throw Error('PBR Atlas filename must end in _albedo.png.');
                if(createMaterial)preflightPbrMaterial(choice.filePath,assets);
                const assignmentBefore=assignMaterial?prepareRecordedAssignment(await invokeScene('queryPbrAssignment',nodeUuid,settings.outputId),settings.outputId):null;
                if(!matches())throw Error('Selection or project changed during assignment preflight.');
                if(settings.lodPack){
                    preflightPbrLodPackage(choice.filePath,assets);
                    const info=await invokeScene('snapshotGeometryGraphPbrLodPackage',nodeUuid,settings.outputId,allPbr);
                    if(!info?.ok)throw Error(info?.error||'Unable to capture PBR LOD package.');
                    if(!matches())throw Error('Selection or project changed during LOD capture.');
                    const levels=info.snapshot?.levels;
                    if(!Array.isArray(levels)||levels.length!==3||levels.some((s,i)=>s?.lodLevel!==i))
                        throw Error('Invalid PBR LOD package snapshot.');
                    const outputs=await loadPbrOutputSlots(levels[0].outputs,{assetsRoot:assets,
                        request:(...args)=>Editor.Message.request(...args),assertCurrent:()=>{if(!matches())throw Error('Selection or project changed during LOD source loading.');}});
                    const sourceProof=createLodSourceProof(info.snapshot,outputs,settings);
                    const {files,report}=buildPbrLodPackage({levels:[{lodLevel:0,outputs},...levels.slice(1)],sourceProof},settings);
                    if(!matches())throw Error('Selection or project changed before LOD package export.');
                    const saved=writeNewPbrLodPackage(choice.filePath,assets,files),refreshPendingAssets=[];
                    for(const file of saved){
                        try{if(await Editor.Message.request('asset-db','refresh-asset',file.assetUrl)===false)throw Error('AssetDB returned false.');}
                        catch{refreshPendingAssets.push(file.assetUrl);}
                    }
                    return {ok:true,created:true,files:saved,report,refreshPending:refreshPendingAssets.length>0,refreshPendingAssets,
                        message:'PBR LOD package: 3 GLBs saved; '+report.levels.map(l=>'LOD'+l.lodLevel+': '+l.triangles+' triangles').join(', ')+
                        '; '+report.fileBytes+' bytes. Package '+report.packageId+'.'+(refreshPendingAssets.length?' Refresh Assets manually: '+refreshPendingAssets.join(', '):'')};
                }
                if(allPbr){
                    const info=await invokeScene('snapshotGeometryGraphAllPbrForBake',nodeUuid,settings.lodLevel??0);
                    if(!info?.ok)throw Error(info?.error||'Unable to capture all PBR outputs.');
                    if(!matches())throw Error('Selection or project changed during all-output capture.');
                    const outputs=await loadPbrOutputSlots(info.snapshot?.outputs,{assetsRoot:assets,
                        request:(...args)=>Editor.Message.request(...args),assertCurrent:()=>{if(!matches())throw Error('Selection or project changed during PBR image loading.');}});
                    const {content,report}=buildAllPbrGlb({outputs,lodLevel:info.snapshot.lodLevel},settings);
                    if(!matches())throw Error('Selection or project changed before PBR GLB export.');
                    const saved=writeNewBakedMesh(choice.filePath,assets,content);
                    let refreshPending=false;
                    try{if(await Editor.Message.request('asset-db','refresh-asset',saved.assetUrl)===false)throw Error('AssetDB returned false.');}catch{refreshPending=true;}
                    return {ok:true,created:true,...saved,report,refreshPending,
                        message:'All-output PBR GLB (LOD '+(report.lodLevel??0)+') saved: '+outputs.length+' output(s), '+report.meshCount+' mesh(es), '+report.textureCount+' embedded PNGs, '+report.fileBytes+' bytes.'+(refreshPending?' Refresh Assets manually.':'')};
                }
                const info=await invokeScene('snapshotGeometryGraphPbrForBake',nodeUuid,settings.outputId,settings.lodLevel??0);
                if(!info?.ok)throw Error(info?.error||'Unable to capture PBR material snapshot.');
                if(!matches())throw Error('Selection or project changed during PBR capture.');
                const output=info.snapshot?.outputs?.[0];
                if(info.snapshot?.outputs?.length!==1||output?.outputId!==settings.outputId)throw Error('Invalid PBR Atlas snapshot.');
                const sourceDigest=assignMaterial?digest(info.snapshot):null;
                if(assignmentBefore&&digest(output.geometry)!==assignmentBefore.geometryDigest)throw Error('Geometry changed during assignment preflight.');
                const loaded=await loadPbrTextureSlots(output,{assetsRoot:assets,
                    request:(...args)=>Editor.Message.request(...args),assertCurrent:()=>{if(!matches())throw Error('Selection or project changed during PBR image loading.');}});
                const sourceFingerprint=assignMaterial?fingerprintPbrSource(output,loaded):null;
                if(embedded){
                    const {content,report}=buildPbrGlb({outputs:[loaded],lodLevel:info.snapshot.lodLevel},settings);
                    if(!matches())throw Error('Selection or project changed before PBR GLB export.');
                    const saved=writeNewBakedMesh(choice.filePath,assets,content);
                    let refreshPending=false;
                    try{if(await Editor.Message.request('asset-db','refresh-asset',saved.assetUrl)===false)throw Error('AssetDB returned false.');}
                    catch{refreshPending=true;}
                    return {ok:true,created:true,...saved,report,refreshPending,
                        message:'PBR GLB (LOD '+(report.lodLevel??0)+') saved: '+saved.assetUrl+'; '+report.meshCount+' mesh(es), 4 embedded PNGs, '+report.fileBytes+' bytes.'+
                        (refreshPending?' Refresh Assets manually.':'')};
                }
                const {files,report}=buildPbrTextureSet({outputs:[loaded]},settings);
                if(!matches())throw Error('Selection or project changed before PBR export.');
                const saved=writeNewPbrTextureSet(choice.filePath,assets,files),refreshPending=[];
                for(const file of saved){
                    try{if(await Editor.Message.request('asset-db','refresh-asset',file.assetUrl)===false)throw Error('AssetDB returned false.');}
                    catch{refreshPending.push(file.assetUrl);}
                }
                let material=null,materialError='';
                if(createMaterial){
                    if(refreshPending.length)materialError='Texture import incomplete; material not created.';
                    else try{
                        material=await createPbrMaterial(choice.filePath,assets,files,{
                            request:(...args)=>Editor.Message.request(...args),
                            assertCurrent:()=>{if(!matches())throw Error('Selection or project changed before material publication.');}
                        });
                    }catch(error){materialError=String(error?.message||error);}
                    if(material?.refreshPending)refreshPending.push(material.assetUrl);
                }
                let assignment=null,assignmentError='';
                if(assignMaterial&&material&&!material.refreshPending){
                    try{
                        if(!matches())throw Error('Selection or project changed; material saved without assignment.');
                        const confirm=await Editor.Dialog.info('Assign newly baked material to selected output?',{
                            title:'Assign PBR Material',detail:material.assetUrl+'\\nPhysical slots: '+assignmentBefore.indices.map(i=>'ABCD'[i]).join(', ')+'\\nSource material assets remain unchanged. Scene Undo restores previous references, not baked files.',
                            buttons:['Assign Material','Keep Assets Only'],default:1,cancel:1});
                        if(confirm?.response===0){
                            const assertCurrent=()=>{if(!matches())throw Error('Selection or project changed during assignment.');};
                            assertCurrent();
                            const uuid=await Editor.Message.request('asset-db','query-uuid',material.assetUrl);assertCurrent();
                            const asset=await Editor.Message.request('asset-db','query-asset-info',uuid);assertCurrent();
                            if(!asset||asset.uuid!==uuid||asset.type!=='cc.Material')throw Error('New Material asset is not imported yet.');
                            const now=await invokeScene('snapshotGeometryGraphPbrForBake',nodeUuid,settings.outputId);assertCurrent();
                            if(!now?.ok||digest(now.snapshot)!==sourceDigest)throw Error('Source geometry or material settings changed; bake again before assigning.');
                            const latest=await loadPbrTextureSlots(now.snapshot.outputs[0],{assetsRoot:assets,
                                request:(...args)=>Editor.Message.request(...args),assertCurrent});assertCurrent();
                            if(compareSourceFingerprint(sourceFingerprint,fingerprintPbrSource(now.snapshot.outputs[0],latest)).status!=='matched')
                                throw Error('Source texture content changed; bake again before assigning.');
                            const final=await invokeScene('snapshotGeometryGraphPbrForBake',nodeUuid,settings.outputId);assertCurrent();
                            if(!final?.ok||digest(final.snapshot)!==sourceDigest)throw Error('Source material settings changed during texture verification.');
                            assignment=await commitRecordedAssignment(assignmentBefore,uuid,{
                                read:()=>invokeScene('queryPbrAssignment',nodeUuid,settings.outputId),assertCurrent,
                                write:(index,value)=>property(nodeUuid,assignmentBefore.componentIndex,['material','materialB','materialC','materialD'][index],{uuid:value},'cc.Material',false),writeHistory:value=>property(nodeUuid,assignmentBefore.componentIndex,'pbrMaterialHistory',value,'String',false),snapshot
                            },sourceFingerprint);
                        }else assignment={canceled:true};
                    }catch(error){assignmentError=String(error?.message||error);}
                }else if(assignMaterial)assignmentError='Material not ready; no Scene assignment attempted.';
                return {ok:true,created:true,files:saved,report,refreshPending:refreshPending.length>0,
                    refreshPendingAssets:refreshPending,...(assignMaterial?{assignment,assignmentError}:{}),...(createMaterial?{material,materialPending:!material,materialError}:{}),
                    message:'PBR Atlas ('+report.textureTarget+'): 4 PNGs saved; '+report.fileBytes+' bytes.'+
                    (material?' Material saved: '+material.assetUrl:materialError?' Material not created: '+materialError:'')+
                    (assignment?.changed?' Assigned '+assignment.count+' slot(s); Scene snapshot requested.':assignment?.canceled?' Assets kept; assignment canceled.':assignmentError?' Assignment not completed: '+assignmentError:'')+
                    (refreshPending.length?' Refresh Assets manually: '+refreshPending.join(', '):'')};
            }
            const info=(settings.mode==='vertexNormal'||settings.mode==='gltfNormal')?
                await invokeScene('snapshotGeometryGraphNormalForBake',nodeUuid,settings.outputId):settings.mode==='emissive'?
                await invokeScene('snapshotGeometryGraphEmissiveForBake',nodeUuid,settings.outputId):settings.mode==='sampledOrm'?
                await invokeScene('snapshotGeometryGraphSampledOrmForBake',nodeUuid,settings.outputId):settings.mode==='constantOrm'?
                await invokeScene('snapshotGeometryGraphConstantOrmForBake',nodeUuid,settings.outputId):settings.mode==='texturedAlbedo'?
                await invokeScene('snapshotGeometryGraphTexturedAlbedoForBake',nodeUuid,settings.outputId):settings.mode==='constantAlbedo'?
                await invokeScene('snapshotGeometryGraphAlbedoForBake',nodeUuid,settings.outputId):
                await invokeScene('snapshotGeometryGraphForBake',nodeUuid);
            if(!info?.ok)throw Error(info?.error||'Unable to evaluate Geometry Graph.');
            if(!matches())throw Error('Selection or project changed during evaluation.');
            let snapshot=info.snapshot;
            if(settings.mode==='texturedAlbedo'||settings.mode==='emissive'){
                const output=snapshot?.outputs?.find(o=>o.outputId===settings.outputId);
                if(!output||snapshot.outputs.length!==1)throw Error('Invalid textured albedo snapshot.');
                if(!Array.isArray(output.sourceDescriptors)||!Array.isArray(output.albedoSlots??[]))throw Error('Invalid albedo slot descriptors.');
                const sourceTextureSlots=output.sourceDescriptors.length?await loadSourceTextureSlots(output.sourceDescriptors,{assetsRoot:assets,
                    request:(...args)=>Editor.Message.request(...args),assertCurrent:()=>{if(!matches())throw Error('Selection or project changed during source image loading.');}}):[];
                snapshot={outputs:[{outputId:output.outputId,geometry:output.geometry,sourceTextureSlots,albedoSlots:output.albedoSlots??[]}]};
            }
            if(settings.mode==='sampledOrm'){
                const output=snapshot?.outputs?.find(o=>o.outputId===settings.outputId);
                if(!output||snapshot.outputs.length!==1)throw Error('Invalid sampled ORM snapshot.');
                const ormSlots=await loadOrmTextureSlots(output.ormSlots,{assetsRoot:assets,
                    request:(...args)=>Editor.Message.request(...args),assertCurrent:()=>{if(!matches())throw Error('Selection or project changed during ORM image loading.');}});
                snapshot={outputs:[{outputId:output.outputId,geometry:output.geometry,ormSlots}]};
            }
            if(settings.mode==='vertexNormal'||settings.mode==='gltfNormal'){
                const output=snapshot?.outputs?.find(o=>o.outputId===settings.outputId);
                if(!output||snapshot.outputs.length!==1)throw Error('Invalid normal map snapshot.');
                const normalSlots=await loadNormalTextureSlots(output.normalSlots,{assetsRoot:assets,
                    request:(...args)=>Editor.Message.request(...args),assertCurrent:()=>{if(!matches())throw Error('Selection or project changed during normal image loading.');}});
                snapshot={outputs:[{outputId:output.outputId,geometry:output.geometry,normalSlots,
                    sourceTangents:output.sourceTangents,destinationTangents:output.destinationTangents}]};
            }
            if(!matches())throw Error('Selection or project changed before texture export.');
            const {content,report}=buildBakedTexture(snapshot,settings);
            const saved=writeNewBakedTexture(choice.filePath,assets,content);
            const summary=' | '+report.coveredPixels+' covered, '+report.paddedPixels+' padded, '+report.transparentPixels+
                ' transparent texels; '+report.emptyTriangles+' unsampled triangles; '+report.fileBytes+' bytes.';
            try{
                const result=await Editor.Message.request('asset-db','refresh-asset',saved.assetUrl);
                if(result===false)throw Error('AssetDB returned false.');
                return {ok:true,created:true,...saved,report,message:'Baked texture saved: '+saved.assetUrl+summary};
            }catch(error){
                return {ok:true,created:true,refreshPending:true,...saved,report,message:'Baked texture saved; refresh Assets manually: '+String(error?.message||error)+summary};
            }
        }catch(error){return alertError('bake-geometry-graph-texture',error);}
        finally{meshBakeBusy=false;}
    },
    async bakeGeometryGraphMesh(options){
        if(meshBakeBusy)return {ok:false,error:'Another Mesh Bake is pending.'};
        meshBakeBusy=true;
        try{
            const nodeUuid=singleGraphSelection();
            const chunkTriangles=options?.chunkTriangles,format=options?.format??'gltf',optimize=options?.optimize??false;
            if(!['gltf','glb'].includes(format)||typeof optimize!=='boolean')throw Error('Invalid Bake export options.');
            if(chunkTriangles!==undefined&&![256,1024,4096,8192].includes(chunkTriangles))
                throw Error('Invalid chunk triangle budget.');
            if(typeof Editor.Dialog?.save!=='function'||typeof Editor.Dialog?.info!=='function')
                throw Error('Native save/confirmation unavailable; no mesh baked.');
            const root=Editor.Project?.path;
            if(typeof root!=='string'||!path.isAbsolute(root))throw Error('Project root unavailable.');
            const assets=path.join(root,'assets');
            const choice=await Editor.Dialog.save({title:'Bake NEW Geometry Graph Mesh',
                path:path.join(assets,(chunkTriangles===undefined?'BakedSpline':'BakedSplineChunks')+'.'+format),filters:[{name:format==='glb'?'Binary glTF 2.0':'glTF 2.0',extensions:[format]}]});
            if(choice?.canceled||!choice?.filePath)return {ok:false,canceled:true};
            if(path.extname(choice.filePath).toLowerCase()!=='.'+format)throw Error('Bake filename extension must match selected format.');
            if(singleGraphSelection()!==nodeUuid)throw Error('Selected renderer changed during Bake.');
            const answer=await Editor.Dialog.info('Bake current Geometry Graph as a new model?',{
                title:'Bake Mesh',detail:choice.filePath+'\n'+(chunkTriangles===undefined?'Single mesh.':'Spatial chunks: max '+chunkTriangles+' triangles per mesh, up to 128 meshes.')+'\nUses current graph inputs, renderer-local geometry, Generate Tangents setting and placeholder material groups. Never overwrites or auto-assigns assets; no Scene Undo entry.',
                buttons:['Bake New Mesh','Cancel'],default:1,cancel:1});
            if(answer?.response!==0)return {ok:false,canceled:true};
            if(singleGraphSelection()!==nodeUuid)throw Error('Selected renderer changed before Bake.');
            const info=await invokeScene('snapshotGeometryGraphForBake',nodeUuid,true);
            if(!info?.ok)throw Error(info?.error||'Unable to evaluate Geometry Graph.');
            if(singleGraphSelection()!==nodeUuid)throw Error('Selected renderer changed during evaluation.');
            const {content,report}=buildBakedModel(info.snapshot,{chunkTriangles,optimize,format});
            const saved=writeNewBakedMesh(choice.filePath,assets,content);
            const summary=' | '+report.beforeVertices+' → '+report.vertices+' vertices, '+report.triangles+' triangles, '+report.meshCount+' mesh(es), '+report.fileBytes+' bytes; '+report.input.degenerateTriangles+' degenerate triangles (retained).';
            try{
                const result=await Editor.Message.request('asset-db','refresh-asset',saved.assetUrl);
                if(result===false)throw Error('AssetDB returned false.');
                return {ok:true,created:true,...saved,report,message:'Baked model saved: '+saved.assetUrl+(chunkTriangles===undefined?'. Use the imported Mesh subasset or Prefab;':'. Use the imported chunked Prefab;')+' assign original materials manually.'+summary};
            }catch(error){
                return {ok:true,created:true,refreshPending:true,...saved,report,message:'Baked model saved; refresh Assets manually: '+String(error?.message||error)+summary};
            }
        }catch(error){return alertError('bake-geometry-graph-mesh',error);}
        finally{meshBakeBusy=false;}
    },
    async profileGeometryGraphRollLod(uuid){
        try{
            const ids=selected();
            if(typeof uuid!=='string'||ids.length!==1||ids[0]!==uuid)
                throw Error('Select exactly one Geometry Graph Renderer Node to analyze Roll LOD.');
            return await invokeScene('profileGeometryGraphRollLod',uuid);
        }catch(error){return alertError('profile-geometry-graph-roll-lod',error);}
    },
    async profileGeometryGraph(){
        try{
            const ids=selected();
            if(ids.length!==1||!ids[0])
                throw Error('Select exactly one Geometry Graph Renderer Node to profile.');
            return await invokeScene('profileGeometryGraph',ids[0]);
        }catch(error){return alertError('profile-geometry-graph',error);}
    },
    async rebuildRoad(){
        try{
            const id=selected()[0];if(!id)throw Error('Chọn Road hoặc SplineContainer.');
            return await invokeScene('rebuildRoad',id);
        }catch(e){return alertError('rebuild-road',e);}
    },
    async createRoadSpline(){
        try{
            await ensureClasses();
            const active=selected()[0],current=active?await invokeScene('querySpline',active):null;
            const parent=current?.found?current.parentUuid:active;
            const root=await makeNode(parent,'Road Spline');
            await component(root,'Splines.SplineContainer');
            const coords=[[-4,0,0],[-2,0,3],[2,0,3],[4,0,0]];
            for(let i=0;i<coords.length;i++){
                const id=await makeNode(root,`Knot ${String(i).padStart(2,'0')}`);
                await component(id,'Splines.SplineKnot');await position(id,coords[i]);
            }
            const road=await makeNode(root,'Road');
            await component(road,'Splines.SplineRoad');
            await snapshot();selectOnly(root);
            await invokeScene('refreshPreview',root);
            return {ok:true,root,road,message:'Đã tạo Road Spline. Chọn node Road để chỉnh profile trong Inspector.'};
        }catch(e){return alertError('create-road-spline',e);}
    },
    async getSpline(){
        try{const ids=selected();return ids.length?await invokeScene('querySpline',ids[0]):{found:false,message:'Chọn spline trong Hierarchy.'};}
        catch(e){return alertError('query',e);}
    },
    async refreshPreview(){
        try{const s=await selectedSpline();if(!s?.found)throw new Error(s?.message||'Không tìm thấy spline.');
            return await invokeScene('refreshPreview',s.rootUuid);}
        catch(e){return alertError('preview',e);}
    },
    async importJSON(input){
        try{
            const data=decodeJSON(input);await ensureClasses();
            const current=selected()[0];
            const active=current?await invokeScene('querySpline',current):null;
            // Import from Container Inspector creates a sibling, not a nested spline knot.
            const parent=active?.found?active.parentUuid:current;
            const root=await makeNode(parent,'Imported Unity Spline');
            await component(root,'Splines.SplineContainer');
            await component(root,'Splines.SplineExtrude');
            if(data.closed)await property(root,0,'closed',true,'Boolean');
            for(let i=0;i<data.knots.length;i++){
                const k=data.knots[i],id=await makeNode(root,`Knot ${String(i).padStart(3,'0')}`);
                await component(id,'Splines.SplineKnot');
                await position(id,[k.position.x,k.position.y,k.position.z]);
                await setKnotValue(id,'mode',k.mode,'Enum');
                await setKnotValue(id,'tangentIn',k.tangentIn,'cc.Vec3');
                await setKnotValue(id,'tangentOut',k.tangentOut,'cc.Vec3');
                await setKnotValue(id,'tension',k.tension,'Float');
                await setKnotValue(id,'tangentsInKnotSpace',true,'Boolean');
                if(k.eulerDegrees){
                    await Editor.Message.request('scene','set-property',{uuid:id,path:'eulerAngles',dump:{type:'cc.Vec3',value:k.eulerDegrees},record:false});
                }
            }
            await snapshot();selectOnly(root);
            await invokeScene('refreshPreview',root);
            return {ok:true,root,knots:data.knots.length};
        }catch(e){return alertError('import',e);}
    },
    /** SVG import always creates a NEW sibling XY2D Spline. On partial failure,
     * remove only the nodes created by this operation (never touch source). */
    async importSVG(input,unitsPerPixel=1,mapViewport=false){
        let created=null,committed=false;
        try{
            const data=parseSvg(input,unitsPerPixel,mapViewport);
            await ensureClasses();
            const current=selected()[0];
            const active=current?await invokeScene('querySpline',current):null;
            const parent=active?.found?active.parentUuid:current;
            created=await makeNode(parent,'Imported SVG Spline');
            await component(created,'Splines.SplineContainer');
            await property(created,0,'dimension',1,'Enum',false);
            for(let i=0;i<data.knots.length;i++){
                const knot=data.knots[i],id=await makeNode(created,'Knot '+String(i).padStart(3,'0'));
                await component(id,'Splines.SplineKnot');
                await position(id,[knot.position.x,knot.position.y,0]);
                await setKnotValue(id,'mode',4,'Enum');
                await setKnotValue(id,'tangentIn',knot.tangentIn,'cc.Vec3');
                await setKnotValue(id,'tangentOut',knot.tangentOut,'cc.Vec3');
                await setKnotValue(id,'tangentsInKnotSpace',false,'Boolean');
            }
            if(data.closed)await property(created,0,'closed',true,'Boolean',false);
            await snapshot();committed=true;
            selectOnly(created);
            try{await invokeScene('refreshPreview',created);}
            catch(refreshError){console.warn('[Cocos Splines] SVG preview refresh skipped:',refreshError);}
            return {ok:true,root:created,knots:data.knots.length,closed:data.closed};
        }catch(error){
            if(created&&!committed){
                try{await Editor.Message.request('scene','remove-node',{uuid:created,snapshot:false});}
                catch(cleanupError){console.error('[Cocos Splines] SVG import cleanup failed:',cleanupError);}
            }
            return alertError('import-svg',error);
        }
    },
    /** Explicit group import: preflight every path before Scene writes. */
    async importSVGGroup(input,unitsPerPixel=1,mapViewport=false){
        let group=null,committed=false;
        const roots=[];
        try{
            const data=parseSvgPaths(input,unitsPerPixel,mapViewport);
            await ensureClasses();
            const selection=selected();
            if(selection.length!==1)throw Error('Select one spline or parent Node before SVG group import.');
            const current=selection[0],active=await invokeScene('querySpline',current);
            const parent=active?.found?active.parentUuid:current;
            if(selected().length!==1||selected()[0]!==current)throw Error('Selection changed during SVG preflight.');
            group=await makeNode(parent,'Imported SVG Paths');
            const addChecked=async(uuid,type)=>{
                const r=await Editor.Message.request('scene','create-component',{uuid,component:type});
                if(r===false||r?.ok===false)throw Error('Cannot create '+type+' on '+uuid);
            };
            for(let i=0;i<data.splines.length;i++){
                const spline=data.splines[i],origin=data.origins[i];
                const label='SVG Path '+String(origin.pathIndex+1).padStart(2,'0');
                const hasMultiple=data.origins.some(o=>o.pathIndex===origin.pathIndex&&o.subpathIndex>0);
                const root=await makeNode(group,label+(hasMultiple?' · Subpath '+String(origin.subpathIndex+1).padStart(2,'0'):''));
                roots.push(root);
                await addChecked(root,'Splines.SplineContainer');
                await property(root,0,'dimension',1,'Enum',false);
                for(let j=0;j<spline.knots.length;j++){
                    const knot=spline.knots[j],id=await makeNode(root,'Knot '+String(j).padStart(3,'0'));
                    await addChecked(id,'Splines.SplineKnot');
                    await setNodeSerialized(id,'position','cc.Vec3',knot.position);
                    await setKnotValue(id,'mode',4,'Enum');
                    await setKnotValue(id,'tangentIn',knot.tangentIn,'cc.Vec3');
                    await setKnotValue(id,'tangentOut',knot.tangentOut,'cc.Vec3');
                    await setKnotValue(id,'tangentsInKnotSpace',false,'Boolean');
                }
                await property(root,0,'closed',spline.closed,'Boolean',false);
            }
            if(selected().length!==1||selected()[0]!==current)throw Error('Selection changed during SVG import.');
            await snapshot();committed=true;
            // Post-commit presentation must not report a successful import as a rollback.
            try{selectOnly(group);}catch(error){console.warn('[Cocos Splines] SVG group selection skipped:',error);}
            for(const root of roots)try{await invokeScene('refreshPreview',root);}
            catch(error){console.warn('[Cocos Splines] SVG group preview refresh skipped:',error);}
            return {ok:true,root:group,roots,paths:roots.length,sourcePaths:data.sourcePaths,origins:data.origins,knots:data.knots,segments:data.segments};
        }catch(error){
            if(group&&!committed){
                try{
                    const result=await Editor.Message.request('scene','remove-node',{uuid:group,snapshot:false});
                    if(result===false||result?.ok===false)throw Error('Scene rejected group cleanup.');
                }catch(cleanupError){
                    return alertError('import-svg-group',Error(String(error?.message||error)+'; cleanup failed for '+group+': '+String(cleanupError?.message||cleanupError)));
                }
            }
            return alertError('import-svg-group',error);
        }
    },
    async exportSVGGroup(){
        try{
            const ids=selected().slice();
            const data=await invokeScene('querySvgGroupGeometry',ids);
            if(!data?.ok)throw Error(data?.error||'Cannot export selected spline group.');
            if(JSON.stringify(ids)!==JSON.stringify(selected()))throw Error('Selection changed during SVG export.');
            if(typeof data.svg!=='string'||data.svg.length>200000)throw Error('Invalid SVG group response.');
            return data;
        }catch(error){return alertError('export-svg-group',error);}
    },
    async saveSVGGroup(){
        try{
            const ids=selected().slice(),project=Editor.Project?.path;
            if(!project||typeof Editor.Dialog?.save!=='function')throw Error('Open a Project with a native Save dialog.');
            const data=await invokeScene('querySvgGroupGeometry',ids);
            if(!data?.ok)throw Error(data?.error||'Cannot export selected spline group.');
            if(typeof data.svg!=='string'||data.svg.length>200000)throw Error('Invalid SVG group response.');
            const choice=await Editor.Dialog.save({title:'Export NEW SVG group (World plane)',path:path.join(project,'splines.svg'),
                filters:[{name:'SVG',extensions:['svg']}]});
            if(choice?.canceled||!choice?.filePath)return {ok:false,canceled:true};
            const file=choice.filePath;
            if(!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.svg')throw Error('Choose a new .svg file.');
            if(Editor.Project?.path!==project||JSON.stringify(ids)!==JSON.stringify(selected()))
                throw Error('Project or selection changed; export again.');
            const fresh=await invokeScene('querySvgGroupGeometry',ids);
            if(!fresh?.ok||JSON.stringify(fresh)!==JSON.stringify(data))throw Error('Spline geometry changed; export again.');
            await require('node:fs/promises').writeFile(file,data.svg,{encoding:'utf8',flag:'wx'});
            return {ok:true,file,paths:data.paths,knots:data.knots,dimension:data.dimension,planeOffset:data.planeOffset};
        }catch(error){return alertError('save-svg-group',error);}
    },
    async exportSVG(){
        try{
            const spline=await selectedSpline();
            if(!spline?.found)throw Error(spline?.message||'Select a spline to export.');
            const data=await invokeScene('querySvgGeometry',spline.rootUuid);
            if(!data?.ok)throw Error(data?.error||'Cannot resolve exact spline cubic controls.');
            return {ok:true,svg:exportSvg(data),knots:data.knots.length};
        }catch(error){return alertError('export-svg',error);}
    },
    /** Versioned geometry JSON import. Legacy Unity JSON importer is untouched.
     * The original spline and its Prefab overrides are never modified. */
    async importSplineJSON(input){
        let created=null,committed=false;
        try{
            const data=parseSplineJSON(input);
            await ensureClasses();
            const current=selected()[0];
            const active=current?await invokeScene('querySpline',current):null;
            const parent=active?.found?active.parentUuid:current;
            created=await makeNode(parent,'Imported JSON Spline');
            await component(created,'Splines.SplineContainer');
            const transform=data.localTransform;
            const xyz=arr=>({x:arr[0],y:arr[1],z:arr[2]});
            await setNodeSerialized(created,'position','cc.Vec3',xyz(transform.position));
            await setNodeSerialized(created,'rotation','cc.Quat',{
                x:transform.rotation[0],y:transform.rotation[1],
                z:transform.rotation[2],w:transform.rotation[3],
            });
            await setNodeSerialized(created,'scale','cc.Vec3',xyz(transform.scale));
            await property(created,0,'dimension',data.dimension,'Enum',false);
            await property(created,0,'samplesPerCurve',data.samplesPerCurve,'Integer',false);
            for(let i=0;i<data.knots.length;i++){
                const k=data.knots[i];
                const id=await makeNode(created,'Knot '+String(i).padStart(3,'0'));
                await component(id,'Splines.SplineKnot');
                await position(id,k.position);
                await setKnotValue(id,'mode',4,'Enum');
                await setKnotValue(id,'tangentIn',xyz(k.tangentIn),'cc.Vec3');
                await setKnotValue(id,'tangentOut',xyz(k.tangentOut),'cc.Vec3');
                await setKnotValue(id,'tangentsInKnotSpace',false,'Boolean');
            }
            await property(created,0,'closed',data.closed,'Boolean',false);
            await property(created,0,'reversed',data.reversed,'Boolean',false);
            await snapshot();
            committed=true;
            selectOnly(created);
            try{await invokeScene('refreshPreview',created);}
            catch(error){console.warn('[Cocos Splines] JSON preview refresh skipped:',error);}
            return {ok:true,root:created,knots:data.knots.length,dimension:data.dimension,
                closed:data.closed,reversed:data.reversed};
        }catch(error){
            if(created&&!committed){
                try{await Editor.Message.request('scene','remove-node',{uuid:created,snapshot:false});}
                catch(cleanupError){console.error('[Cocos Splines] JSON import cleanup failed:',cleanupError);}
            }
            return alertError('import-spline-json',error);
        }
    },
    async importSplineAuthoringJSON(input){
        if(knotEditBusy)return alertError('import-spline-authoring-json',Error('Another spline edit is in progress.'));
        knotEditBusy=true;
        let created=null,committed=false;
        try{
            const data=parseSplineAuthoringJSON(input);
            await ensureClasses();
            const ids=selected().slice();
            if(ids.length!==1)throw Error('Select one spline or parent Node.');
            const current=ids[0],active=await invokeScene('querySpline',current);
            const parent=active?.found?active.parentUuid:current;
            const guard=()=>{if(JSON.stringify(ids)!==JSON.stringify(selected()))throw Error('Selection changed during authoring import.');};
            guard();
            created=await makeNode(parent,'Imported Authoring Spline');
            await writeAuthoringSpline(created,data,guard);
            const readback=await invokeScene('querySplineAuthoring',created);
            if(!readback?.ok)throw Error(readback?.error||'Authoring readback failed.');
            assertAuthoringParity(data,readback.model);
            guard();
            await snapshot();committed=true;
            try{selectOnly(created);}catch(error){console.warn('[Cocos Splines] Authoring selection skipped:',error);}
            try{await invokeScene('refreshPreview',created);}catch(error){console.warn('[Cocos Splines] Authoring preview skipped:',error);}
            return {ok:true,root:created,knots:data.knots.length,verified:true};
        }catch(error){
            if(created&&!committed){
                try{
                    const r=await Editor.Message.request('scene','remove-node',{uuid:created,snapshot:false});
                    if(r===false||r?.ok===false)throw Error('Scene rejected authoring cleanup.');
                }catch(cleanupError){
                    return alertError('import-spline-authoring-json',Error(String(error?.message||error)+'; cleanup failed for '+created+': '+String(cleanupError?.message||cleanupError)));
                }
            }
            return alertError('import-spline-authoring-json',error);
        }finally{knotEditBusy=false;}
    },
    async exportSplineAuthoringGroupJSON(includeComponents=false){
        try{
            if(typeof includeComponents!=='boolean'&&![3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32].includes(includeComponents))throw Error('Portable component option must be Boolean or 3–32.');
            const ids=selected().slice();
            const r=await invokeScene('querySplineAuthoringGroup',ids,includeComponents);
            if(!r?.ok)throw Error(r?.error||'Cannot capture authoring group.');
            const guard=()=>{if(JSON.stringify(ids)!==JSON.stringify(selected()))throw Error('Selection changed during group export.');};
            guard();
            const json=serializeSplineAuthoringGroupJSON(r.model);
            await preflightPortablePrefabAssets(parseSplineAuthoringGroupJSON(json),guard);
            return {ok:true,json,...groupAuthoringStats(r.model)};
        }catch(error){return alertError('export-spline-authoring-group-json',error);}
    },
    async exportSplineAuthoringAssetPackage(input){
        try{
            const project=Editor.Project?.path;
            if(!project||typeof Editor.Dialog?.save!=='function')throw Error('Native Save dialog unavailable.');
            const guard=()=>{if(Editor.Project?.path!==project)throw Error('Project changed during package export.');};
            const workflow=require('./SplineAuthoringAssetPackage');
            const plan=await workflow.collectAssetPackage(input,{project,request:(...args)=>Editor.Message.request(...args),guard});
            const choice=await Editor.Dialog.save({title:'Choose NEW .spline-package folder (partial dependency coverage)',path:path.join(project,'spline-assets.spline-package'),filters:[{name:'Spline package folder',extensions:['spline-package']}]});
            if(choice?.canceled||!choice?.filePath)return {ok:false,canceled:true};
            guard();
            return {ok:true,...workflow.writeAssetPackage(choice.filePath,plan,{project,guard}),complete:false};
        }catch(error){return alertError('export-spline-authoring-asset-package',error);}
    },
    async inspectSplineAuthoringAssetPackage(){
        try{
            const project=Editor.Project?.path;
            if(!project||typeof Editor.Dialog?.select!=='function')throw Error('Native Open dialog unavailable.');
            const choice=await Editor.Dialog.select({title:'Select exported package manifest.json (read-only)',path:project,filters:[{name:'Package manifest',extensions:['json']}]});
            if(choice?.canceled||!choice?.filePaths?.[0])return {ok:false,canceled:true};
            const guard=()=>{if(Editor.Project?.path!==project)throw Error('Project changed during package review.');};
            guard();
            const workflow=require('./SplineAuthoringAssetPackage');
            const verified=workflow.readVerifiedAssetPackage(choice.filePaths[0]);
            const plan=await workflow.planAssetPackageImport(verified,{project,request:(...args)=>Editor.Message.request(...args),guard});
            return {ok:true,plan,message:'Read-only package verification complete. No project files changed.'};
        }catch(error){return alertError('inspect-spline-authoring-asset-package',error);}
    },
    async installSplineAuthoringAssetPackage(){
        if(authoringAssetInstallBusy)return alertError('install-spline-authoring-asset-package',Error('Another package installation is in progress.'));
        authoringAssetInstallBusy=true;
        try{
            const project=Editor.Project?.path;
            if(!project||typeof Editor.Dialog?.select!=='function'||typeof Editor.Dialog?.info!=='function')throw Error('Native Open/Confirm dialog unavailable.');
            const guard=()=>{if(Editor.Project?.path!==project)throw Error('Project changed during package installation.');};
            const choice=await Editor.Dialog.select({title:'Select trusted package manifest.json to install assets',path:project,filters:[{name:'Package manifest',extensions:['json']}]});
            if(choice?.canceled||!choice?.filePaths?.[0])return {ok:false,canceled:true};
            guard();
            const file=choice.filePaths[0],workflow=require('./SplineAuthoringAssetPackage'),options={project,request:(...args)=>Editor.Message.request(...args),guard};
            const approved=await workflow.planAssetPackageImport(workflow.readVerifiedAssetPackage(file),options);
            if(!approved.canPrepareInstall)return {...alertError('install-spline-authoring-asset-package',Error('Package has conflicts or missing dependencies. Use Verify Package / Plan Import first.')),packageDiagnostic:{stage:'preflight',plan:approved}};
            const answer=await Editor.Dialog.info('Install verified source assets into this project?',{
                title:'Install Asset Package',detail:approved.counts.new+' new source assets / sidecars; '+approved.counts.reuse+' reused.\nDestination: '+path.join(project,'assets')+
                    '\nDependency coverage is partial. Install only trusted packages. Existing assets will not be overwritten. No Scene is imported. Review the manifest and back up the project first.',
                buttons:['Install verified assets','Cancel'],default:1,cancel:1});
            if(answer?.response!==0)return {ok:false,canceled:true};
            guard();
            const result=await workflow.installVerifiedAssetPackage(file,approved,options);
            return {ok:true,...result,message:'Asset installation verified. Import the authoring group separately.'};
        }catch(error){return {...alertError('install-spline-authoring-asset-package',error),...(error?.packageDiagnostic?{packageDiagnostic:error.packageDiagnostic}:{})};}
        finally{authoringAssetInstallBusy=false;}
    },
    async inspectSplineAuthoringGroupAssets(input,mappingText=''){
        try{
            const interop=require('./SplineJsonInterop'),source=parseSplineAuthoringGroupJSON(input);
            const mapping=mappingText===''?interop.createPortableAssetMapping(source):interop.parsePortableAssetMapping(mappingText,source);
            const json=JSON.stringify(mapping,null,2);
            const result=interop.remapPortableAuthoringAssets(source,json);
            const assets=await inspectPortableAssets(result.model,()=>{});
            return {ok:true,mapping:json,assets,changed:result.changed,ready:assets.every(a=>a.status==='ok')};
        }catch(error){return alertError('inspect-spline-authoring-group-assets',error);}
    },
    async importSplineAuthoringGroupJSON(input,mappingText=''){
        if(knotEditBusy)return alertError('import-spline-authoring-group-json',Error('Another spline edit is in progress.'));
        knotEditBusy=true;
        let created=null,committed=false;
        const splineRoots=[],pendingReferences=[],pendingJunctions=[],pendingTraffic=[],modifierRoots=[],pendingModifiers=[],noiseRoots=[],nodeRoots=[],pendingPopulationDependencies=[],pendingPopulationColliderSlots=[],pendingColliderMeshes=[],pendingDeformMeshes=[],pendingDeformRebuilds=[],pendingTerrainAssets=[],pendingTerrainColliderAssets=[],pendingTerrainSlots=[],pendingMaterialSources=[],pendingMaterialSourceSlots=[],pendingOccupancyPeers=[],roadRoots=[],pendingRoadSources=[],pendingGraphs=[],pendingPrefabs=[],pendingMaterials=[],pendingGraphInputs=[],pendingSharedGraphs=[],pendingBenders=[];
        try{
            const remapped=require('./SplineJsonInterop').remapPortableAuthoringAssets(parseSplineAuthoringGroupJSON(input),mappingText);
            const data=remapped.model,stats=groupAuthoringStats(data);
            await ensureClasses();
            const types=new Set();
            const collect=n=>{for(const c of n.components||[])types.add(c.type);n.children.forEach(collect);};
            data.roots.forEach(collect);
            for(const type of types)if(!['cc.BoxCollider','cc.SphereCollider','cc.CapsuleCollider','cc.MeshCollider','cc.Terrain','cc.MeshRenderer','cc.TerrainCollider'].includes(type)&&!await Editor.Message.request('scene','query-component-has-script',type))throw Error(type+' script is not compiled.');
            const ids=selected().slice();
            if(ids.length!==1)throw Error('Select one spline or parent Node as destination.');
            const current=ids[0],active=await invokeScene('querySpline',current);
            const parent=active?.found?active.parentUuid:current;
            const guard=()=>{if(JSON.stringify(ids)!==JSON.stringify(selected()))throw Error('Selection changed during group import.');};
            guard();
            await preflightPortablePrefabAssets(data,guard);
            guard();
            created=await makeNode(parent,GROUP_WRAPPER);
            await writeAuthoringTransform(created,identityTransform());
            const write=async(p,n)=>{
                guard();
                const id=await makeNode(p,n.name);
                nodeRoots.push(id);
                const bender=n.components?.find(c=>c.type==='Splines.SplineObjectBender');
                if(bender){
                    await stagePortableBenderHierarchy(id,created,bender.benderHierarchy,{
                        request:(...args)=>Editor.Message.request(...args),invokeScene,guard});
                    pendingBenders.push({id,record:bender});
                }else if(n.kind==='spline'){
                    await writeAuthoringSpline(id,n.authoring,guard);splineRoots.push(id);
                }else await writeAuthoringTransform(id,n.localTransform);
                await writePortableComponents(id,n.components||[],guard,created,data.version);
                if(data.version>=4)for(const c of n.components){
                    if(c.splineIndex!==null)pendingReferences.push({id,type:c.type,index:c.splineIndex});
                    if(c.nodeBindings)for(const [field,index] of Object.entries(c.nodeBindings))if(index!==null)pendingReferences.push({id,type:c.type,index,field,nodeBinding:true});
                    if(c.type==='cc.TerrainCollider')pendingTerrainColliderAssets.push({id,uuid:c.terrainUuid});
                    else if(c.terrainUuid)pendingTerrainAssets.push({id,uuid:c.terrainUuid});
                    if(c.type==='cc.MeshRenderer')pendingMaterialSources.push({id,meshUuid:c.meshUuid,materialUuids:c.materialUuids});
                    else if(c.type==='Splines.SplineMeshDeform'){
                        pendingDeformMeshes.push({id,uuid:c.meshUuid});
                        if(c.enabled)pendingDeformRebuilds.push(id);
                    }else if(c.meshUuid)pendingColliderMeshes.push({id,uuid:c.meshUuid});
                    if(c.sharedGraph)pendingSharedGraphs.push({id,type:c.type,record:c.sharedGraph});
                    if(c.type!=='cc.MeshRenderer'&&c.materialUuids?.some(uuid=>uuid!==null))pendingMaterials.push({id,type:c.type,uuids:c.materialUuids});
                    if(c.type==='Splines.SplineGeometryGraphRenderer'){
                        for(const [key,field] of [['splineBIndex','splineB'],['splineCIndex','splineC']])if(c[key]!==null)pendingReferences.push({id,type:c.type,index:c[key],field});
                        if(c.graphInputUuids?.some(uuid=>uuid!==null))pendingGraphInputs.push({id,uuids:c.graphInputUuids});
                        if(c.enabled)pendingGraphs.push(id);
                    }
                    if(c.type==='Splines.SplineObjectController'){
                        for(const [key,field] of [['splineBIndex','graphSplineB'],['splineCIndex','graphSplineC']])if(c[key]!==null)pendingReferences.push({id,type:c.type,index:c[key],field});
                        if(c.prefabUuids?.length)pendingPrefabs.push({id,uuids:c.prefabUuids});
                        if(c.obstacleIndices?.length)pendingPopulationColliderSlots.push({id,indices:c.obstacleIndices,field:'obstacleColliders'});
                        if(c.occupancyPeerIndices?.length)pendingOccupancyPeers.push({id,indices:c.occupancyPeerIndices});
                        if(c.materialIndices?.length)pendingMaterialSourceSlots.push({id,indices:c.materialIndices});
                        if(c.terrainIndices?.length)pendingTerrainSlots.push({id,indices:c.terrainIndices});
                        if(c.surfaceIndices?.length)pendingPopulationColliderSlots.push({id,indices:c.surfaceIndices,field:'surfaceColliders'});
                        if(data.version>=16){
                            if(c.modifierIndex!==null)pendingPopulationDependencies.push({id,field:'modifiers',index:c.modifierIndex,targets:modifierRoots});
                            if(c.noiseIndex!==null)pendingPopulationDependencies.push({id,field:'noise',index:c.noiseIndex,targets:noiseRoots});
                            if(c.parentNodeIndex!==null)pendingPopulationDependencies.push({id,field:'parentNode',index:c.parentNodeIndex,targets:nodeRoots});
                        }
                    }
                    if(c.type==='Splines.SplineJunction')pendingJunctions.push({id,arrays:c.arrays});
                    if(c.type==='Splines.SplineTrafficController'&&c.junctionIndex!==null)pendingTraffic.push({id,index:c.junctionIndex});
                    if(c.type==='Splines.SplineModifiers')modifierRoots.push(id);
                    if(c.type==='Splines.SplineNoise')noiseRoots.push(id);
                    if(c.type==='Splines.SplineRoad'){
                        roadRoots.push(id);
                        if(c.modifierIndex!==null)pendingModifiers.push({id,index:c.modifierIndex});
                    }
                    if(c.type==='Splines.SplineTrafficController'&&c.roadIndices?.length)pendingRoadSources.push({id,indices:c.roadIndices});
                }
                for(const child of n.children)await write(id,child);
                return id;
            };
            const roots=[];
            for(const n of data.roots)roots.push(await write(created,n));
            // Resolve after every target exists, including forward and self references.
            for(const binding of pendingReferences){
                guard();
                const result=await invokeScene('restoreAuthoringSplineReference',created,binding.id,binding.type,(binding.nodeBinding?nodeRoots:splineRoots)[binding.index],...(binding.field?[binding.field]:[]));
                if(!result?.ok)throw Error(result?.error||'Cannot restore internal spline reference.');
            }
            for(const binding of pendingJunctions){
                guard();
                const result=await invokeScene('restoreAuthoringComponentArrays',created,binding.id,'Splines.SplineJunction',binding.arrays,splineRoots,...(data.version>=32?[32]:[]));
                if(!result?.ok)throw Error(result?.error||'Cannot restore Junction connections.');
            }
            for(const binding of pendingTraffic){
                guard();
                const result=await invokeScene('restoreAuthoringSplineReference',created,binding.id,'Splines.SplineTrafficController',pendingJunctions[binding.index].id);
                if(!result?.ok)throw Error(result?.error||'Cannot restore internal Junction reference.');
            }
            for(const binding of pendingModifiers){
                guard();
                const result=await invokeScene('restoreAuthoringSplineReference',created,binding.id,'Splines.SplineRoad',modifierRoots[binding.index],'modifiers');
                if(!result?.ok)throw Error(result?.error||'Cannot restore internal Modifier reference.');
            }
            for(const binding of pendingPopulationDependencies){
                guard();
                const result=await invokeScene('restoreAuthoringSplineReference',created,binding.id,'Splines.SplineObjectController',binding.targets[binding.index],binding.field);
                if(!result?.ok)throw Error(result?.error||'Cannot restore internal Population dependency.');
            }
            for(const binding of pendingMaterialSources){
                guard();const result=await invokeScene('restoreAuthoringMaterialSourceAssets',created,binding.id,binding.meshUuid,binding.materialUuids);
                if(!result?.ok)throw Error(result?.error||'Cannot restore Material source assets.');
            }
            for(const binding of pendingMaterialSourceSlots){
                guard();const result=await invokeScene('restoreAuthoringSplineReference',created,binding.id,'Splines.SplineObjectController',binding.indices.map(index=>nodeRoots[index]),'graphMaterialNodes');
                if(!result?.ok)throw Error(result?.error||'Cannot restore Material source slots.');
            }
            for(const binding of pendingTerrainAssets){
                guard();const result=await invokeScene('restoreAuthoringTerrainAsset',created,binding.id,binding.uuid);
                if(!result?.ok)throw Error(result?.error||'Cannot restore Terrain asset.');
            }
            for(const binding of pendingTerrainColliderAssets){
                guard();const result=await invokeScene('restoreAuthoringTerrainColliderAsset',created,binding.id,binding.uuid);
                if(!result?.ok)throw Error(result?.error||'Cannot restore TerrainCollider asset.');
            }
            for(const binding of pendingTerrainSlots){
                guard();const result=await invokeScene('restoreAuthoringSplineReference',created,binding.id,'Splines.SplineObjectController',binding.indices.map(index=>nodeRoots[index]),'graphTerrainNodes');
                if(!result?.ok)throw Error(result?.error||'Cannot restore Terrain slots.');
            }
            for(const binding of pendingColliderMeshes){
                guard();
                const result=await invokeScene('restoreAuthoringColliderMeshAsset',created,binding.id,binding.uuid);
                if(!result?.ok)throw Error(result?.error||'Cannot restore Collider Mesh asset.');
            }
            for(const binding of pendingDeformMeshes){
                guard();const result=await invokeScene('restoreAuthoringDeformMeshAsset',created,binding.id,binding.uuid);
                if(!result?.ok)throw Error(result?.error||'Cannot restore Mesh Deform Source Mesh.');
            }
            for(const binding of pendingPopulationColliderSlots){
                guard();
                const result=await invokeScene('restoreAuthoringSplineReference',created,binding.id,'Splines.SplineObjectController',binding.indices.map(index=>nodeRoots[index]),binding.field);
                if(!result?.ok)throw Error(result?.error||'Cannot restore portable primitive Collider slots.');
            }
            for(const binding of pendingRoadSources){
                guard();
                const result=await invokeScene('restoreAuthoringSplineReference',created,binding.id,'Splines.SplineTrafficController',binding.indices.map(index=>roadRoots[index]),'conflictRoadSources');
                if(!result?.ok)throw Error(result?.error||'Cannot restore internal Road sources.');
            }
            for(const binding of pendingSharedGraphs){
                guard();
                const result=await invokeScene('restoreAuthoringSharedGraphAsset',created,binding.id,binding.type,binding.record);
                if(!result?.ok)throw Error(result?.error||'Cannot restore shared Graph asset.');
            }
            for(const binding of pendingOccupancyPeers){
                guard();const result=await invokeScene('restoreAuthoringSplineReference',created,binding.id,'Splines.SplineObjectController',binding.indices.map(index=>nodeRoots[index]),'occupancyPeerNodes');
                if(!result?.ok)throw Error(result?.error||'Cannot restore Occupancy peers.');
            }
            for(const binding of pendingPrefabs){
                guard();
                const result=await invokeScene('restoreAuthoringPrefabAssets',created,binding.id,binding.uuids);
                if(!result?.ok)throw Error(result?.error||'Cannot restore Prefab assets.');
            }
            for(const binding of pendingMaterials){
                guard();
                const result=await invokeScene('restoreAuthoringMaterialAssets',created,binding.id,binding.type,binding.uuids);
                if(!result?.ok)throw Error(result?.error||'Cannot restore Material assets.');
            }
            for(const binding of pendingGraphInputs){
                guard();
                const result=await invokeScene('restoreAuthoringGraphInputAssets',created,binding.id,binding.uuids);
                if(!result?.ok)throw Error(result?.error||'Cannot restore Graph input assets.');
            }
            for(const id of pendingDeformRebuilds){
                guard();const result=await invokeScene('rebuildPortableAuthoringDeform',created,id);
                if(!result?.ok)throw Error(result?.error||'Cannot rebuild imported Mesh Deform.');
            }
            for(const id of pendingGraphs){
                guard();
                const result=await invokeScene('rebuildPortableAuthoringGraph',created,id);
                if(!result?.ok)throw Error(result?.error||'Cannot rebuild imported Geometry Graph.');
            }
            // Bender roots remain inactive until every asset, typed array and
            // explicit spline reference has been restored. Activate through
            // native serialized writes; verify owner-managed preview state.
            for(const {id,record} of pendingBenders){
                guard();
                await setNodeSerialized(id,'active','Boolean',record.benderHierarchy.nodes[0].active);
                guard();
                const result=await invokeScene('verifyPortableAuthoringBender',created,id,splineRoots[record.splineIndex],record);
                if(!result?.ok)throw Error(result?.error||'Cannot verify imported Object Bender.');
                guard();
            }
            // Compare source tree and every resolved spline after creation.
            // Verify wrapper independently via its Scene transform query.
            const readback=await invokeScene('querySplineAuthoringGroup',roots,data.version>=3?data.version:data.version===2);
            if(!readback?.ok)throw Error(readback?.error||'Authoring group readback failed.');
            assertAuthoringGroupParity(data,readback.model);
            const wrapper=await invokeScene('queryAuthoringGroupWrapper',created,roots);
            if(!wrapper?.ok)throw Error(wrapper?.error||'Authoring wrapper readback failed.');
            guard();await snapshot();committed=true;
            try{selectOnly(created);}catch(error){console.warn('[Cocos Splines] Group selection skipped:',error);}
            for(const id of splineRoots)try{await invokeScene('refreshPreview',id);}catch(error){console.warn('[Cocos Splines] Group preview skipped:',error);}
            return {ok:true,root:created,...stats,verified:true,mappedAssets:remapped.changed};
        }catch(error){
            if(created&&!committed){
                try{const r=await Editor.Message.request('scene','remove-node',{uuid:created,snapshot:false});
                    if(r===false||r?.ok===false)throw Error('Scene rejected group cleanup.');
                }catch(cleanupError){return alertError('import-spline-authoring-group-json',Error(String(error?.message||error)+'; cleanup failed for '+created+': '+String(cleanupError?.message||cleanupError)));}
            }
            return alertError('import-spline-authoring-group-json',error);
        }finally{knotEditBusy=false;}
    },
    async saveSplineAuthoringGroupJSON(){
        try{
            const project=Editor.Project?.path,ids=selected().slice();
            if(!project||typeof Editor.Dialog?.save!=='function')throw Error('Native Save dialog unavailable.');
            const r=await invokeScene('querySplineAuthoringGroup',ids);
            if(!r?.ok)throw Error(r?.error||'Cannot capture authoring group.');
            const json=serializeSplineAuthoringGroupJSON(r.model);
            const choice=await Editor.Dialog.save({title:'Save NEW Spline Authoring Group JSON',path:path.join(project,'spline-group.json'),filters:[{name:'JSON',extensions:['json']}]});
            if(choice?.canceled||!choice?.filePath)return {ok:false,canceled:true};
            const file=choice.filePath;
            if(!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.json')throw Error('Choose a new .json file.');
            if(Editor.Project?.path!==project||JSON.stringify(ids)!==JSON.stringify(selected()))throw Error('Project or selection changed.');
            const fresh=await invokeScene('querySplineAuthoringGroup',ids);
            if(!fresh?.ok||serializeSplineAuthoringGroupJSON(fresh.model)!==json)throw Error('Authoring group changed; export again.');
            await require('node:fs/promises').writeFile(file,json,{encoding:'utf8',flag:'wx'});
            return {ok:true,file,...groupAuthoringStats(r.model)};
        }catch(error){return alertError('save-spline-authoring-group-json',error);}
    },
    async exportSplineAuthoringJSON(){
        try{
            const ids=selected().slice();
            if(ids.length!==1)throw Error('Select one spline or Knot.');
            const info=await selectedSpline();
            if(!info?.found)throw Error(info?.message||'Select a SplineContainer.');
            const r=await invokeScene('querySplineAuthoring',info.rootUuid);
            if(!r?.ok)throw Error(r?.error||'Cannot capture spline authoring.');
            if(JSON.stringify(ids)!==JSON.stringify(selected()))throw Error('Selection changed during authoring export.');
            return {ok:true,json:serializeSplineAuthoringJSON(r.model),knots:r.model.knots.length};
        }catch(error){return alertError('export-spline-authoring-json',error);}
    },
    async exportSplineJSON(){
        try{
            const selected=await selectedSpline();
            if(!selected?.found)throw Error(selected?.message||'Select a spline to export.');
            const geometry=await invokeScene('queryJsonGeometry',selected.rootUuid);
            if(!geometry?.ok)throw Error(geometry?.error||'Cannot read spline geometry.');
            return {ok:true,json:serializeSplineJSON(geometry),knots:geometry.knots.length};
        }catch(error){return alertError('export-spline-json',error);}
    },
    async createSpline(){
        try{
            await ensureClasses();
            const parent=selected()[0];
            const root=await makeNode(parent,'Spline');
            await component(root,'Splines.SplineContainer');
            await component(root,'Splines.SplineExtrude'); // visible editable path
            const coords=[[-3,0,0],[-1,0,2],[1,0,2],[3,0,0]];
            for(let i=0;i<coords.length;i++){
                const id=await makeNode(root,`Knot ${String(i).padStart(2,'0')}`);
                await component(id,'Splines.SplineKnot');await position(id,coords[i]);
            }
            await snapshot();selectOnly(root);await invokeScene('refreshPreview',root);return {ok:true,root};
        }catch(e){return alertError('create',e);}
    },
    /**
     * Resample as a NEW sibling spline. The original, including Prefab
     * instance children, remains unchanged. No destructive delete/reorder
     * is attempted. The entire generated sibling uses one final snapshot.
     */
    async resampleSelectedSpline(mode,target,tolerance,space='local',errorMode='sampled',cornerAngleDegrees=45){
        if(knotEditBusy)return alertError('resample-spline',Error('Another Knot edit is in progress.'));
        knotEditBusy=true;
        let created=null,sourceUuid=null,revision=null;
        try{
            if(!['count','spacing','simplify','adaptive'].includes(mode))throw Error('Choose Count, Spacing, Simplify or Adaptive.');
            const adaptive=mode==='adaptive';
            if(adaptive)cornerAngleDegrees=validateAdaptiveCornerAngle(cornerAngleDegrees);
            if(adaptive&&(errorMode!=='continuous'||!Number.isInteger(target)||target<2||target>128))
                throw Error('Adaptive requires Continuous error check and Max Knots 2–128.');
            if(space!=='local'&&space!=='world')throw Error('Resample metric must be Local or World.');
            if(!['sampled','continuous'].includes(errorMode))throw Error('Invalid Resample error mode.');
            if(!Number.isFinite(target)||!Number.isFinite(tolerance)||tolerance<.0001||tolerance>10000)
                throw Error('Resample target/tolerance must be finite numbers.');
            await ensureClasses();
            const info=await selectedSpline();
            if(!info?.found)throw Error(info?.message||'Select a SplineContainer.');
            const plan=await invokeScene('queryResamplePlan',info.rootUuid,
                {mode,target,tolerance,space,...(errorMode==='continuous'?{errorMode}:{}),...(adaptive?{cornerAngleDegrees}:{})});
            if(!plan?.ok)throw Error(plan?.error||'Resample planner failed.');
            sourceUuid=info.rootUuid;revision=plan.revision;
            const continuous=errorMode==='continuous';
            if(continuous&&(plan.errorMode!==errorMode||plan.space!==space||plan.proofStage!=='planned-controls'||
                !Number.isInteger(plan.sourceCount)||plan.sourceCount<2||plan.sourceCount>512))
                throw Error('Missing continuous topology plan evidence.');
            const continuousBound=continuous?validateContinuousCopyProof(plan.continuousBound,tolerance):undefined;
            const finiteVec=p=>p&&['x','y','z'].every(k=>Number.isFinite(p[k]));
            const finiteQuat=q=>finiteVec(q)&&Number.isFinite(q.w);
            if(plan.rootUuid!==sourceUuid||typeof revision!=='string'||!revision||
                !Number.isInteger(plan.count)||plan.count<2||plan.count>128||
                !Array.isArray(plan.knots)||plan.knots.length!==plan.count||
                !Number.isFinite(plan.estimatedMaxError)||
                plan.estimatedMaxError<0||(!continuous&&plan.estimatedMaxError>tolerance)||
                !finiteVec(plan.rootTransform?.position)||
                !finiteVec(plan.rootTransform?.scale)||
                !finiteQuat(plan.rootTransform?.rotation)||
                plan.knots.some(k=>!finiteVec(k.position)||!finiteVec(k.tangentIn)||
                    !finiteVec(k.tangentOut)||k.mode!==4)||
                 (mode==='simplify'&&(!Array.isArray(plan.retainedKnots)||
                     plan.retainedKnots.length!==plan.count||
                     plan.retainedKnots.some(k=>typeof k?.name!=='string'||
                         k.name.length>72||!validCopyQuat(k.rotation)||
                         !['handleIn','handleOut','tangentsInKnotSpace','editTangentHandles'].every(field=>typeof k[field]==='boolean')||
                         !Number.isFinite(k.tension)||k.tension<0||k.tension>1000))))
                throw Error('Invalid or stale resample result from Scene.');
            let adaptiveEvidence;
            if(adaptive){
                if(plan.count>target)throw Error('Adaptive result exceeds Max Knots.');
                if(plan.cornerAngleDegrees!==cornerAngleDegrees)throw Error('Adaptive Corner Angle evidence mismatch.');
                adaptiveEvidence={cornerAngleDegrees,adaptiveBoundaries:validateAdaptiveCopyBoundaries(plan.adaptiveBoundaries,plan.count,plan.closed,plan.sourceLength),
                    adaptiveWork:validateAdaptiveCopyWork(plan.adaptiveWork)};
            }
            const assertOriginal=async()=>{
                const check=await invokeScene('queryResampleValid',sourceUuid,revision);
                if(!check?.ok)throw Error(check?.error||'Original spline changed during resample.');
            };
            // Reject malformed metadata BEFORE any Scene Node is allocated.
            const appearance=appearanceWrites(plan.containerAppearance||{});
            const skipped=mode==='simplify'?plan.omittedData:null;
            if(skipped&&(['extraRootComponents','extraKnotComponents','extraKnotChildren'].some(
                key=>!Number.isInteger(skipped[key])||skipped[key]<0||skipped[key]>100000)))
                throw Error('Invalid source omission report.');
            await assertOriginal();
            created=await makeNode(plan.parentUuid,
                String(plan.sourceName||'Spline').slice(0,72)+(adaptive?' (Adaptive)':mode==='simplify'?' (Simplified)':' (Resampled)'));
            await component(created,'Splines.SplineContainer');
            await setNodeSerialized(created,'position','cc.Vec3',plan.rootTransform.position);
            await setNodeSerialized(created,'rotation','cc.Quat',plan.rootTransform.rotation);
            await setNodeSerialized(created,'scale','cc.Vec3',plan.rootTransform.scale);
            // Source collect() is in evaluator order (possibly reversed).
            // New Knot hierarchy follows this order with reversed=false.
            await property(created,0,'closed',plan.closed,'Boolean',false);
            await property(created,0,'reversed',false,'Boolean',false);
            await property(created,0,'dimension',plan.dimension,'Enum',false);
            await property(created,0,'samplesPerCurve',plan.samplesPerCurve,'Integer',false);
            for(const setting of appearance)
                await property(created,0,setting.key,setting.value,setting.type,false);
            const createdKnots=[];
            for(let i=0;i<plan.knots.length;i++){
                if(i%8===0)await assertOriginal();
                const k=plan.knots[i];
                const originalKnot=mode==='simplify'?plan.retainedKnots[i]:null;
                // Build a fresh Knot from immutable geometry. No source
                // component/Node identifiers enter the new sibling.
                const copied=originalKnot?planCopiedKnot(k,originalKnot):null;
                const id=await makeNode(created,originalKnot?.name||'Knot '+String(i).padStart(3,'0'));
                createdKnots.push(id);
                if(originalKnot)await setNodeSerialized(id,'rotation','cc.Quat',originalKnot.rotation);
                await component(id,'Splines.SplineKnot');
                await position(id,[k.position.x,k.position.y,k.position.z]);
                await setKnotValue(id,'mode',4,'Enum');
                await setKnotValue(id,'tangentIn',copied?.tangentIn||k.tangentIn,'cc.Vec3');
                await setKnotValue(id,'tangentOut',copied?.tangentOut||k.tangentOut,'cc.Vec3');
                if(copied){
                    await setKnotValue(id,'tension',copied.tension,'Float');
                    if(copied.tangentsInKnotSpace)
                        await setKnotValue(id,'tangentsInKnotSpace',true,'Boolean');
                    // Recreate only standard tangent handles as independent
                    // child nodes; source Prefab Node references are never used.
                    for(const [which,enabled] of [['In',copied.handleIn],['Out',copied.handleOut]]){
                        if(!enabled)continue;
                        const tangent=which==='In'?copied.tangentIn:copied.tangentOut;
                        const handle=await makeNode(id,'Tangent '+which);
                        await position(handle,[tangent.x,tangent.y,tangent.z]);
                        await setKnotValue(id,'tangent'+which+'Handle',handle,'cc.Node');
                    }
                    if(copied.editTangentHandles)
                        await setKnotValue(id,'editTangentHandles',true,'Boolean');
                }
            }
            await assertOriginal();
            let readbackBound;
            if(continuous){
                const checked=await invokeScene('queryTopologyCopyReadback',sourceUuid,created,revision,
                    {mode,space,tolerance,knotUuids:createdKnots,...(mode==='simplify'?{sourceIndices:plan.sourceIndices}:{}),...(adaptive?{adaptiveBoundaries:adaptiveEvidence.adaptiveBoundaries,cornerAngleDegrees}:{})});
                if(!checked?.ok)throw Error(checked?.error||'Continuous topology Scene readback failed.');
                if(checked.sourceUuid!==sourceUuid||checked.targetUuid!==created||checked.revision!==revision||
                    checked.proofStage!=='scene-readback'||typeof checked.targetRevision!=='string'||!checked.targetRevision)
                    throw Error('Invalid continuous topology Scene readback evidence.');
                readbackBound=validateContinuousCopyProof(checked.continuousBound,tolerance);
            }
            await snapshot();
            selectOnly(created);
            return {ok:true,root:created,count:plan.count,
                estimatedMaxError:plan.estimatedMaxError,...adaptiveEvidence,
                ...(readbackBound?{errorMode,sourceCount:plan.sourceCount,continuousBound:readbackBound,plannedContinuousBound:continuousBound,proofStage:'scene-readback'}:{}),
                message:'Created a separate '+(adaptive?'adaptive resampled':mode==='simplify'?'simplified':'resampled')+' spline with '+plan.count+
                    ' Knots; '+(readbackBound?('from '+plan.sourceCount+' Knots; '+space+' Scene readback continuous squared deviation upper bound '+
                        readbackBound.upperSquared.toExponential(6)+' (tolerance squared '+(tolerance*tolerance).toExponential(6)+
                        '); '+readbackBound.pieces+' pieces. Verified before snapshot; save/reopen not tested'):
                        ('estimated '+space+' deviation '+plan.estimatedMaxError.toFixed(5)))+'. Original preserved.'+(adaptive?(' Adaptive fits '+adaptiveEvidence.adaptiveWork.fits+', attempts '+adaptiveEvidence.adaptiveWork.attempts+', protected corners '+adaptiveEvidence.adaptiveWork.protectedCorners+', witness splits '+adaptiveEvidence.adaptiveWork.witnessPositionSplits+', removed '+adaptiveEvidence.adaptiveWork.removedKnots+' redundant Knots in '+
                        adaptiveEvidence.adaptiveWork.refinementAttempts+' refinement trials'+
                        (adaptiveEvidence.adaptiveWork.refinementLimited?' (refinement stopped early)':'')+', Max Knots '+target+'.'):'')+
                    (mode==='simplify'?(' Fresh tangent handles. Skipped '+
                        (skipped?.extraRootComponents||0)+' other Container components, '+
                        (skipped?.extraKnotComponents||0)+' retained Knot components and '+
                        (skipped?.extraKnotChildren||0)+' non-handle child nodes.'):'')};
        }catch(error){
            let cleanupWarning='';
            if(created&&sourceUuid&&revision){
                try{
                    // Do not send remove-node to a different Scene after unload.
                    const check=await invokeScene('queryResampleValid',sourceUuid,revision);
                    if(check?.ok){
                        const removed=await Editor.Message.request('scene','remove-node',{
                            uuid:created,snapshot:false,
                        });
                        if(removed===false||(removed&&removed.ok===false))
                            throw Error('Editor rejected generated-spline cleanup.');
                    }else cleanupWarning='; old Scene changed — cleanup skipped';
                }catch(cleanupError){cleanupWarning='; cleanup failed: '+String(cleanupError);}
            }
            return alertError('resample-spline',
                Error(String(error?.message||error)+cleanupWarning));
        }finally{knotEditBusy=false;}
    },
    async addKnot(){
        try{
            await ensureClasses();const info=await selectedSpline();
            if(!info?.found)throw new Error(info?.message||'Không tìm thấy spline.');
            const a=info.knots[info.knots.length-1]?.position||{x:0,y:0,z:0};
            const b=info.knots[info.knots.length-2]?.position||{x:a.x-2,y:a.y,z:a.z};
            const id=await makeNode(info.rootUuid,`Knot ${String(info.knots.length).padStart(2,'0')}`);
            await component(id,'Splines.SplineKnot');
            await position(id,[a.x+(a.x-b.x),a.y+(a.y-b.y),a.z+(a.z-b.z)]);
            await snapshot();selectOnly(info.rootUuid);await invokeScene('refreshPreview',info.rootUuid);return {ok:true,uuid:id};
        }catch(e){return alertError('add',e);}
    },
    async selectContainer(){
        try {const s=await selectedSpline();if(!s?.found)throw Error('Không tìm thấy spline.');
            selectOnly(s.rootUuid);return {ok:true};}
        catch(e){return alertError('select-container',e);}
    },
    async selectKnotId(uuid){
        try {const s=await selectedSpline();
            if(!s?.found||!s.knots.some(k=>k.uuid===uuid))throw Error('Knot không thuộc spline đang chọn.');
            selectOnly(uuid);return {ok:true};}
        catch(e){return alertError('select-knot-id',e);}
    },
    async selectKnotIds(ids){
        try{
            const info=await selectedSpline();
            if(!info?.found)throw Error(info?.message||'Select a spline.');
            const knots=selectedKnotIds(info,ids);
            Editor.Selection.clear('node');
            for(const uuid of knots)Editor.Selection.select('node',uuid);
            return {ok:true,count:knots.length,message:'Selected '+knots.length+' Knot(s) in Scene.'};
        }catch(error){return alertError('select-knot-ids',error);}
    },
    async listSurfaceTargets(){
        try{
            const info=await selectedSpline();
            if(!info?.found)throw Error(info?.message||'Select a spline.');
            const response=await invokeScene('listSurfaceTargets',info.rootUuid);
            if(!response?.ok)throw Error(response?.error||'Could not list scene mesh surfaces.');
            return response;
        }catch(error){return alertError('list-surface-targets',error);}
    },
    async snapSelectedToSurface(ids,targetUuid,height=10,maxDrop=100,
        alignNormal=false,smoothNormal=false,creaseAngle=60,targetKind='mesh',weldSeams=false){
        try{return await applyKnotPlacement('surface',ids,{targetUuid,height,maxDrop,
            alignNormal:alignNormal===true,smoothNormal:smoothNormal===true,
            creaseAngle,targetKind,weldSeams:weldSeams===true});}
        catch(error){return alertError('snap-selected-to-surface',error);}
    },
    async snapSelectedKnots(ids,step,space='local'){
        try{return await applyKnotPlacement('snap',ids,{step,space});}
        catch(error){return alertError('snap-selected-knots',error);}
    },
    async alignSelectedKnots(ids,axis,space='local'){
        try{return await applyKnotPlacement('align',ids,{axis,space});}
        catch(error){return alertError('align-selected-knots',error);}
    },
    async distributeSelectedKnots(ids,axis,space='local'){
        try{return await applyKnotPlacement('distribute',ids,{axis,space});}
        catch(error){return alertError('distribute-selected-knots',error);}
    },
    async distributeSelectedKnotsByArc(ids,space='local'){
        try{return await applyKnotPlacement('distribute-arc',ids,{space});}
        catch(error){return alertError('distribute-selected-knots-by-arc',error);}
    },
    async moveSelectedKnots(ids,delta,space='local'){
        try{return await applyKnotPlacement('move',ids,{delta,space});}
        catch(error){return alertError('move-selected-knots',error);}
    },
    async deleteKnotId(uuid){
        try {const s=await selectedSpline();
            if(!s?.found||!s.knots.some(k=>k.uuid===uuid))throw Error('Knot không thuộc spline đang chọn.');
            if(s.knots.length<=2)throw Error('Spline cần ít nhất 2 knot.');
            await Editor.Message.request('scene','remove-node',{uuid});
            await snapshot();selectOnly(s.rootUuid);
            await invokeScene('refreshPreview',s.rootUuid);return {ok:true};}
        catch(e){return alertError('delete-knot-id',e);}
    },
    async splitAfterKnot(uuid){
        try{
            await ensureClasses();
            const info=await selectedSpline();
            if(!info?.found||!info.knots.some(k=>k.uuid===uuid))throw Error('Knot không thuộc spline đang chọn.');
            const geometry=await invokeScene('describeSplit',uuid);
            if(!geometry?.ok)throw Error(geometry?.error||'Không thể chia đoạn.');
            const {split,rootUuid,firstUuid,lastUuid}=geometry;
            const newId=await makeNode(rootUuid,'Knot (split)');
            await component(newId,'Splines.SplineKnot');
            await position(newId,[split.middle.position.x,split.middle.position.y,split.middle.position.z]);
            const vectors=[
                [firstUuid,'tangentIn',split.before.tangentIn],
                [firstUuid,'tangentOut',split.before.tangentOut],
                [lastUuid,'tangentIn',split.after.tangentIn],
                [lastUuid,'tangentOut',split.after.tangentOut],
                [newId,'tangentIn',split.middle.tangentIn],
                [newId,'tangentOut',split.middle.tangentOut],
            ];
            // Convert AutoSmooth/Continuous/Mirrored to Broken so the split
            // preserves the original cubic instead of recomputing handles.
            for(const target of [firstUuid,lastUuid,newId])await setKnotValue(target,'mode',4,'Enum');
            for(const [target,key,v] of vectors)await setKnotValue(target,key,v,'cc.Vec3');
            const placement=await invokeScene('placeAfter',newId,firstUuid);
            if(!placement?.ok)throw Error(placement?.error||'Không đặt được thứ tự Knot mới.');
            await snapshot();selectOnly(rootUuid);await invokeScene('refreshPreview',rootUuid);
            return {ok:true,uuid:newId,message:'Đã Split đoạn Bezier (giữ nguyên hình dáng).'};
        }catch(e){return alertError('split-after',e);}
    },
    async moveKnotId(uuid,position){
        try{
            const info=await selectedSpline();
            if(!info?.found||!info.knots.some(k=>k.uuid===uuid))throw Error('Knot không thuộc spline đang chọn.');
            if(position!=='up'&&position!=='down')throw Error('Invalid move');
            const result=await invokeScene('moveKnot',uuid,position);
            if(!result?.ok)throw Error(result?.error||'Cannot move knot');
            await snapshot();await invokeScene('refreshPreview',info.rootUuid);
            return {ok:true};
        }catch(e){return alertError('move-knot',e);}
    },
    async reverseDirection(){
        try{
            const info=await selectedSpline();if(!info?.found)throw Error('Chọn Spline Container.');
            await property(info.rootUuid,info.containerIndex,'reversed',!info.reversed,'Boolean');
            await invokeScene('refreshPreview',info.rootUuid);
            return {ok:true,message:!info.reversed?'Đã đảo chiều.':'Đã chuyển lại chiều gốc.'};
        }catch(e){return alertError('reverse-direction',e);}
    },
    async setKnotField(uuid,key,value){
        try {
            const s=await selectedSpline();
            if(!s?.found||!s.knots.some(k=>k.uuid===uuid))throw Error('Knot không thuộc spline đang chọn.');
            const vecKey=['position','tangentIn','tangentOut'].includes(key);
            if(vecKey){
                if(!value||['x','y','z'].some(axis=>typeof value[axis]!=='number'||!Number.isFinite(value[axis])))throw Error('Vector không hợp lệ.');
                value={x:value.x,y:value.y,z:value.z};
            }else if(key==='mode'){
                if(!Number.isInteger(value)||value<0||value>4)throw Error('Tangent mode phải từ 0 đến 4.');
            }else if(key==='tangentsInKnotSpace'||key==='editTangentHandles'){
                if(typeof value!=='boolean')throw Error('Knot editing / tangent space flag phải là boolean.');
                if(key==='editTangentHandles'&&value===true&&
                   !s.knots.find(k=>k.uuid===uuid)?.hasHandles)
                    throw Error('Tạo Tangent Handles trước khi bật Edit Handles.');
            }else if(key==='tension'){
                if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1000)throw Error('Tension phải trong [0, 1000].');
            }else throw Error('Không được chỉnh thuộc tính này.');
            if(key==='position'){
                const result=await Editor.Message.request('scene','set-property',{uuid,path:'position',dump:{type:'cc.Vec3',value},record:true});
                if(result===false)throw Error('Không đặt được vị trí knot.');
            }else await setKnotValue(uuid,key,value,vecKey?'cc.Vec3':key==='mode'?'Enum':['tangentsInKnotSpace','editTangentHandles'].includes(key)?'Boolean':'Float',true);
            await invokeScene('refreshPreview',s.rootUuid);
            return {ok:true};
        }catch(e){return alertError('set-knot-field',e);}
    },
    async respawnPopulationBatch(expectedUuid){
        if(populationBatchEditBusy)return {ok:false,error:'A population batch edit is already running.',committed:false};
        populationBatchEditBusy=true;
        let dispatched=false,committed=false,result;
        try{
            const matches=()=>{const ids=selected();return typeof expectedUuid==='string'&&ids.length===1&&ids[0]===expectedUuid;};
            if(!matches())throw Error('Select one Population Batch Controller Node.');
            if(typeof Editor.Dialog?.info!=='function')throw Error('Native confirmation unavailable.');
            const answer=await Editor.Dialog.info('Replace the generated populations of this batch?',{
                title:'Respawn Batch',
                detail:'Edit mode only. Existing generated children are replaced; current controller settings are used. Native Undo/Redo is not yet certified.',
                buttons:['Respawn Batch','Cancel'],default:1,cancel:1});
            if(answer?.response!==0)return {ok:false,canceled:true,committed:false};
            if(!matches())throw Error('Selection changed during confirmation.');
            dispatched=true;
            result=await invokeScene('respawnPopulationBatch',expectedUuid);
            if(result?.committed!==true){
                if(result?.ok===false&&result.committed===false)return result;
                return {ok:false,committed:null,error:result?.error||'Batch outcome unknown. Inspect the Scene before retrying.'};
            }
            committed=true;
            // Do not skip history just because selection changed while the
            // synchronous Scene mutation was in flight.
            await snapshot();
            return {...result,snapshotRecorded:true};
        }catch(error){
            return {ok:false,committed:committed?true:dispatched?null:false,snapshotRecorded:false,
                ...(committed&&result?{completed:result.completed,total:result.total}:{}),
                error:(committed?'Batch committed, but Scene snapshot failed. Inspect Scene history before retrying: ':
                    dispatched?'Batch outcome unknown. Inspect the Scene before retrying: ':'')+String(error?.message||error)};
        }finally{populationBatchEditBusy=false;}
    },
    async queryFollowerLaneDiagnostics(uuid){
        try{
            const matches=()=>typeof uuid==='string'&&uuid.length>0&&uuid.length<=128&&selected().length===1&&selected()[0]===uuid;
            if(!matches())throw Error('Select one Spline Animate.');
            const r=await invokeScene('queryFollowerLaneDiagnostics',uuid);
            if(!matches())throw Error('Selection changed; refresh again.');
            if(r?.ok!==true)return {ok:false,error:String(r?.error||'Runtime Scene unavailable.').slice(0,512)};
            return {ok:true,diagnostics:require('./SplineFollowerLaneDiagnostics').validateFollowerLaneDiagnostics(r.diagnostics)};
        }catch(e){return {ok:false,error:String(e?.message||e).slice(0,512)};}
    },
    async queryJunctionLaneDiagnostics(uuid){
        try{
            const matches=()=>typeof uuid==='string'&&uuid.length>0&&uuid.length<=128&&selected().length===1&&selected()[0]===uuid;
            if(!matches())throw Error('Select one Junction.');
            const r=await invokeScene('queryJunctionLaneDiagnostics',uuid);
            if(!matches())throw Error('Selection changed; refresh again.');
            if(r?.ok!==true)return {ok:false,error:String(r?.error||'Scene unavailable.').slice(0,512)};
            return {ok:true,diagnostics:require('./SplineJunctionLaneDiagnostics').validateJunctionLaneDiagnostics(r.diagnostics)};
        }catch(e){return {ok:false,error:String(e?.message||e).slice(0,512)};}
    },
    async queryLengthRuntimeDiagnostics(uuid){
        try{
            const matches=()=>typeof uuid==='string'&&uuid.length>0&&uuid.length<=128&&selected().length===1&&selected()[0]===uuid;
            if(!matches())throw Error('Select one Length Monitor.');
            const r=await invokeScene('queryLengthRuntimeDiagnostics',uuid);
            if(!matches())throw Error('Selection changed; refresh again.');
            if(r?.ok!==true)return {ok:false,error:String(r?.error||'Runtime Scene unavailable.').slice(0,512)};
            return {ok:true,diagnostics:require('./SplineLengthDiagnostics').validateLengthDiagnostics(r.diagnostics)};
        }catch(e){return {ok:false,error:String(e?.message||e).slice(0,512)};}
    },
    async queryRouteRuntimeTelemetry(uuid){
        try{
            const matches=()=>typeof uuid==='string'&&uuid.length>0&&uuid.length<=128&&selected().length===1&&selected()[0]===uuid;
            if(!matches())throw Error('Select one Route Controller.');
            const r=await invokeScene('queryRouteRuntimeTelemetry',uuid);
            if(!matches())throw Error('Selection changed; refresh again.');
            if(r?.ok!==true)return {ok:false,error:String(r?.error||'Runtime Scene unavailable.').slice(0,512)};
            return {ok:true,telemetry:require('./SplineRouteTelemetry').validateRouteTelemetry(r.telemetry)};
        }catch(e){return {ok:false,error:String(e?.message||e).slice(0,512)};}
    },
    async queryAuthoredItineraryOrder(uuid,directional=false,fixedOrder=false){
        try{if(selected().length!==1||selected()[0]!==uuid)throw Error('Select one Route Controller.');
            if(typeof directional!=='boolean'||typeof fixedOrder!=='boolean'||fixedOrder&&!directional)throw Error('Invalid itinerary optimization mode.');
            const r=await invokeScene('queryAuthoredItineraryOrder',uuid,directional,...(fixedOrder?[true]:[]));
            if(selected().length!==1||selected()[0]!==uuid)throw Error('Selection changed; optimize again.');
            return r;
        }catch(e){return {ok:false,error:String(e?.message||e)};}
    },
    async selectAuthoredFixedOrderGuide(uuid,token,page){
        try{
            if(selected().length!==1||selected()[0]!==uuid)throw Error('Select one Route Controller.');
            if(!Number.isSafeInteger(token)||token<1||!Number.isInteger(page)||page<0||page>16)
                throw Error('Invalid fixed-order guide page request.');
            const r=await invokeScene('selectAuthoredFixedOrderGuide',uuid,token,page);
            if(selected().length!==1||selected()[0]!==uuid)throw Error('Selection changed; compare again.');
            return r;
        }catch(e){return {ok:false,error:String(e?.message||e)};}
    },
    async clearAuthoredItineraryOrder(uuid){
        try{if(selected().length!==1||selected()[0]!==uuid)throw Error('Select one Route Controller.');
            return await invokeScene('clearAuthoredItineraryOrder',uuid);
        }catch(e){return {ok:false,error:String(e?.message||e)};}
    },
    async applyAuthoredItineraryOrder(uuid,token){
        if(authoredItineraryEditBusy)return {ok:false,error:'An itinerary edit is already running.',committed:false};
        authoredItineraryEditBusy=true;let dispatched=false,committed=false;
        try{
            const matches=()=>selected().length===1&&selected()[0]===uuid&&typeof uuid==='string';
            if(!matches()||!Number.isSafeInteger(token)||token<1)throw Error('Select one Route Controller and optimize first.');
            if(typeof Editor.Dialog?.info!=='function')throw Error('Native confirmation unavailable.');
            const answer=await Editor.Dialog.info('Apply the optimized waypoint order?',{title:'Apply Waypoint Order',
                detail:'Reorders existing authored waypoint rows only. No runtime commands. Native Undo/Redo is not certified.',
                buttons:['Apply Order','Cancel'],default:1,cancel:1});
            if(answer?.response!==0)return {ok:false,committed:false,error:'Canceled. Optimize again to apply.'};
            if(!matches())throw Error('Selection changed during confirmation.');
            dispatched=true;const r=await invokeScene('applyAuthoredItineraryOrder',uuid,token);
            if(r?.committed!==true){if(r?.committed===false)return r;throw Error(r?.error||'Unknown Scene result.');}
            committed=true;await snapshot();return {...r,snapshotRecorded:true};
        }catch(e){return {ok:false,committed:committed?true:dispatched?null:false,snapshotRecorded:false,
            error:(committed?'Order committed but snapshot failed. Inspect Scene history: ':dispatched?'Edit outcome unknown. Inspect Scene: ':'')+String(e?.message||e)};}
        finally{authoredItineraryEditBusy=false;}
    },
    async queryPopulationBatchSummary(expectedUuid){
        try{
            const ids=selected();
            if(ids.length!==1||typeof expectedUuid!=='string'||ids[0]!==expectedUuid)
                throw Error('Select one Population Batch Controller Node.');
            const result=await invokeScene('queryPopulationBatchSummary',expectedUuid);
            const current=selected();
            if(current.length!==1||current[0]!==expectedUuid)
                return {ok:false,error:'Selection changed; analyze again.'};
            if(result?.ok!==true)return result;
            return {...result,capture:placementCapture(expectedUuid)};
        }catch(error){return {ok:false,error:String(error?.message||error)};}
    },
    async queryPlacementSummary(includeRows=false,focusIndex=null){
        try{
            const uuid=selected()[0];
            if(!uuid)throw Error('Chọn Node chứa SplineObjectController trước.');
            if(typeof includeRows!=='boolean')throw Error('Invalid placement report request.');
            if(focusIndex!==null&&(!includeRows||!Number.isInteger(focusIndex)||focusIndex<-1||focusIndex>2047))
                throw Error('Invalid placement inspection index.');
            if(!includeRows)return await invokeScene('queryPlacementSummary',uuid);
            if(selected().length!==1)throw Error('Select exactly one Object Controller for placement evidence.');
            const result=focusIndex!==null?await invokeScene('queryPlacementSummary',uuid,true,focusIndex):
                await invokeScene('queryPlacementSummary',uuid,true);
            if(selected().length!==1||selected()[0]!==uuid)throw Error('Selection changed during placement query.');
            if(result?.ok!==true)return result;
            return {...result,capture:placementCapture(uuid)};
        }catch(e){return alertError('query-placement-summary',e);}
    },
    async spawnPrefabs(kind,action){
        try{
            const uuid=selected()[0];if(!uuid)throw Error('Chọn Node chứa component spawn prefab trong Inspector.');
            const result=await invokeScene('spawnPrefabs',uuid,kind,action);
            if(result?.ok&&result.changed)await snapshot();
            return result;
        }catch(e){return alertError('spawn-prefabs',e);}
    },
    async previewAnimate(){
        try {
            const node=selected()[0];if(!node)throw Error('Chọn Node chứa SplineAnimate.');
            const info=await invokeScene('queryAnimate',node);
            if(!info?.found)throw Error('Node không có SplineAnimate.');
            const result=await invokeScene('previewAnimate',node);
            if(result?.ok&&!info.previewInEditor)await property(node,info.componentIndex,'previewInEditor',true,'Boolean');
            return result;
        }catch(e){return alertError('preview-animate',e);}
    },
    async stopPreviewAnimate(){
        try {
            const node=selected()[0];if(!node)throw Error('Chọn Node chứa SplineAnimate.');
            const info=await invokeScene('queryAnimate',node);
            if(!info?.found)throw Error('Node không có SplineAnimate.');
            if(info.previewInEditor)await property(node,info.componentIndex,'previewInEditor',false,'Boolean');
            return await invokeScene('restoreAnimate',node);
        }catch(e){return alertError('stop-preview-animate',e);}
    },
};
exports.methods=methods;exports.load=function(){};exports.unload=function(){};
