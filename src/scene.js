'use strict';
// Runs inside Cocos Creator scene process. Persistent knot/Container property
// changes use native scene messages; preview methods temporarily set transforms
// and SplineAnimate restores them when its edit preview ends.
function resolve(id) {
    const {director}=require('cc');
    const root=director.getScene();
    if(!root||!id)return null;
    const find=(n)=>{
        if(n.uuid===id)return n;
        for(const c of n.children){const found=find(c);if(found)return found;}
        return null;
    };
    return find(root);
}
function classOf(c){return require('cc').js.getClassName(c);}
const {queryExampleGalleryScene}=require('./SplineExampleScene');
function queryExampleGallery(){return queryExampleGalleryScene(require('cc').director.getScene(),classOf);}
const {createLodHierarchy,validateLodHierarchy,captureLodAlignment,assertCreatedLodIntegrity,auditExistingLodGroup,revalidateExistingLodGroup,planLodBaselineRefresh,commitLodBaselineRefresh,rollbackLodBaselineRefresh,auditSceneLodHealth}=require('./SplinePbrLodGroup');
function queryPbrLodAlignment(uuid){
    try{return {ok:true,alignment:captureLodAlignment(resolve(uuid),require('cc'))};}
    catch(error){return {ok:false,error:String(error?.message||error)};}
}
function queryPbrLodGroupScene(){
    const cc=require('cc'),scene=cc.director.getScene();
    if(!scene||scene.isValid===false||typeof scene.uuid!=='string'||!scene.uuid||!cc.LODGroup||!cc.LOD)
        return {ok:false,error:'Open a Scene with native LODGroup support.'};
    return {ok:true,sceneUuid:scene.uuid};
}
async function createPbrLodGroupHierarchy(spec){
    try{return await createLodHierarchy(spec,require('cc'));}
    catch(error){return {ok:false,error:String(error?.message||error),...(error?.lodDiagnostics?{diagnostics:error.lodDiagnostics}:{})};}
}
function verifyPbrLodGroupIntegrity(sceneUuid,uuid,expected){
    try{const cc=require('cc'),scene=cc.director.getScene();if(scene?.uuid!==sceneUuid)throw Error('Scene changed before LOD snapshot.');
        assertCreatedLodIntegrity(scene,uuid,expected,cc);return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function queryScenePbrLodHealth(sceneUuid){
    try{const cc=require('cc'),scene=cc.director.getScene();
        if(scene?.uuid!==sceneUuid)throw Error('Scene changed before LOD health check.');
        const report=auditSceneLodHealth(scene,cc);
        return {ok:true,report};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function capturePbrLodCreationLifecycleScene(sceneUuid){
    try{const cc=require('cc'),scene=cc.director.getScene();
        if(scene?.uuid!==sceneUuid)throw Error('Scene changed before lifecycle capture.');
        const report=require('./SplinePbrLodGroup').captureLodCreationLifecycle(scene,cc);
        return {ok:report.status!=='incomplete',report};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function capturePbrLodSerializationHierarchy(sceneUuid,uuid){
    try{const cc=require('cc'),scene=cc.director.getScene();
        if(scene?.uuid!==sceneUuid)throw Error('Scene changed before serialization capture.');
        const report=require('./SplinePbrLodGroup').captureLodSerialization(resolve(uuid),scene,cc);
        return {ok:report.status!=='failed',report};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function inspectPbrLodTextureHierarchy(sceneUuid,uuid){
    try{const cc=require('cc'),scene=cc.director.getScene();
        if(scene?.uuid!==sceneUuid)throw Error('Scene changed before texture inspection.');
        const report=require('./SplineLodTextureInspection').inspectLodTextures(resolve(uuid),scene,cc);
        return {ok:report.status!=='failed',report};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function auditPbrLodGroupHierarchy(sceneUuid,uuid){
    try{
        const cc=require('cc'),scene=cc.director.getScene();
        if(scene?.uuid!==sceneUuid||typeof uuid!=='string'||!uuid)throw Error('Scene changed or invalid selection.');
        const report=auditExistingLodGroup(resolve(uuid),scene,cc);
        return {ok:report.status==='structurally-valid',report,...(report.failure?{error:report.failure.message}:{})};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function revalidatePbrLodOriginalHierarchy(uuid,spec){
    try{const cc=require('cc'),scene=cc.director.getScene();return revalidateExistingLodGroup(resolve(uuid),scene,spec,cc);}
    catch(error){return {ok:false,error:String(error?.message||error)};}
}
function planPbrLodBaselineRefresh(uuid,spec){
    try{const cc=require('cc');return planLodBaselineRefresh(resolve(uuid),cc.director.getScene(),spec,cc);}
    catch(error){return {ok:false,error:String(error?.message||error)};}
}
function commitPbrLodBaselineRefresh(uuid,spec,plan){
    try{const cc=require('cc');return commitLodBaselineRefresh(resolve(uuid),cc.director.getScene(),spec,plan,cc);}
    catch(error){return {ok:false,error:String(error?.message||error)};}
}
function rollbackPbrLodBaselineRefresh(uuid,receipt){
    try{const cc=require('cc');return {ok:rollbackLodBaselineRefresh(resolve(uuid),cc.director.getScene(),receipt,cc)};}
    catch(error){return {ok:false,error:String(error?.message||error)};}
}
async function validatePbrLodPackageHierarchy(spec){
    try{return await validateLodHierarchy(spec,require('cc'));}
    catch(error){return {ok:false,error:String(error?.message||error),...(error?.lodDiagnostics?{diagnostics:error.lodDiagnostics}:{})};}
}
function containerOf(node) {
    let n=node;
    while(n){if(n.components.some(c=>classOf(c)==='Splines.SplineContainer'))return n;n=n.parent;}
    return null;
}
function query(uuid){
    const node=resolve(uuid),root=node?containerOf(node):null;
    if(!root)return {found:false,message:'Hãy chọn Spline Container hoặc Knot thuộc spline.'};
    const {js}=require('cc');
    const containerIndex=root.components.findIndex(c=>js.getClassName(c)==='Splines.SplineContainer');
    const component=root.components[containerIndex];
    const knots=[];
    for(const child of root.children){
        const i=child.components.findIndex(c=>js.getClassName(c)==='Splines.SplineKnot');
        if(i<0)continue;
        const k=child.components[i];
        knots.push({uuid:child.uuid,name:child.name,index:knots.length,componentIndex:i,
            position:{x:child.position.x,y:child.position.y,z:child.position.z},mode:k.mode,tension:k.tension,tangentsInKnotSpace:!!k.tangentsInKnotSpace,
            hasHandles:!!(k.tangentInHandle||k.tangentOutHandle),editTangentHandles:!!k.editTangentHandles,
            tangentIn:{x:k.tangentIn.x,y:k.tangentIn.y,z:k.tangentIn.z},
            tangentOut:{x:k.tangentOut.x,y:k.tangentOut.y,z:k.tangentOut.z}});
    }
    let length=0,segments=0;
    if(component && typeof component.evaluateByDistance==='function') {
        try{length=component.length;segments=component.segmentCount;}
        catch(err){return {found:true,rootUuid:root.uuid,rootName:root.name,parentUuid:root.parent?.uuid,containerIndex,knots,warning:String(err)};}
    }
    return {found:true,rootUuid:root.uuid,rootName:root.name,parentUuid:root.parent?.uuid,containerIndex,closed:component.closed,dimension:component.dimension,
      reversed:component.reversed,length,segments,knots};
}
/** Exact natural-order resolved cubic control vectors, not raw Inspector handles.
 * Pure read: SVG export cannot mutate the Scene or an existing Prefab. */
function querySvgGroupGeometry(ids){
    try{return {ok:true,...require('./SplineSvgConverter').collectSvgGroupGeometry(ids,resolve,classOf,querySvgGeometry)};}
    catch(error){return {ok:false,error:String(error?.message||error)};}
}
function querySvgGeometry(rootUuid){
    const root=resolve(rootUuid);
    const spline=root?.components.find(c=>classOf(c)==='Splines.SplineContainer');
    if(!root||containerOf(root)!==root||!spline||spline.enabled===false||
       typeof spline.getNaturalResolvedKnots!=='function')
        return {ok:false,error:'Select an active SplineContainer with resolved Knots.'};
    try{
        if(spline.dimension!==1&&spline.dimension!==2)
            throw Error('SVG export requires XY2D or XZ2D. 3D projection is not supported.');
        const revision=typeof spline.getRevision==='function'?spline.getRevision():null;
        const resolved=spline.getNaturalResolvedKnots();
        if(!Array.isArray(resolved)||resolved.length<2||resolved.length>256)
            throw Error('SVG export supports 2–256 Knots.');
        const pack=p=>({x:p.x,y:p.y,z:p.z});
        const knots=resolved.map(k=>({position:pack(k.position),
            tangentIn:pack(k.tangentIn),tangentOut:pack(k.tangentOut)}));
        if(revision!==null&&revision!==spline.getRevision())
            throw Error('Spline changed during SVG export.');
        return {ok:true,dimension:spline.dimension,closed:!!spline.closed,knots};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
/** Read-only, versioned JSON export of the exact natural cubic geometry.
 * Transforms are local to the root's parent, never absolute World coordinates. */
function restoreAuthoringComponentArrays(wrapperUuid,nodeUuid,type,arrays,splineUuids,laneSchema){
    try{
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid);
        if(!wrapper||!node||wrapper===node||wrapper.isValid===false||wrapper.name!=='Imported Authoring Group')
            throw Error('Invalid authoring transaction wrapper.');
        const inside=n=>{
            if(!n||n===wrapper||n.isValid===false)return false;
            let parent=n.parent,depth=0;
            while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            return parent===wrapper;
        };
        if(!inside(node))throw Error('Component is outside authoring transaction wrapper.');
        let targets;
        if(type==='Splines.SplineJunction'){
            if(!Array.isArray(splineUuids)||!splineUuids.length||splineUuids.length>32||
                new Set(splineUuids).size!==splineUuids.length||splineUuids.some(id=>typeof id!=='string'||!id))
                throw Error('Invalid Junction spline target table.');
            targets=splineUuids.map(resolve);
            if(!targets.every(inside))throw Error('Junction target is outside authoring transaction wrapper.');
        }else if(splineUuids!==undefined)throw Error('Unexpected spline target table.');
        if(laneSchema!==undefined&&(type!=='Splines.SplineJunction'||laneSchema!==32))
            throw Error('Unsupported typed array schema.');
        require('./SplineJsonInterop').restorePortableArrays(node,type,arrays,require('cc'),classOf,targets,laneSchema??(type==='Splines.SplineLengthMonitor'?30:29));
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function restoreAuthoringSplineReference(wrapperUuid,nodeUuid,type,targetUuid,binding){
    try{
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid);
        if(!wrapper||wrapper.isValid===false||wrapper.name!=='Imported Authoring Group')
            throw Error('Invalid authoring transaction wrapper.');
        const inside=n=>{
            if(!n||n===wrapper||n.isValid===false)return false;
            let parent=n.parent,depth=0;
            while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            return parent===wrapper;
        };
        if(binding==='occupancyPeerNodes'){
            if(type!=='Splines.SplineObjectController'||!Array.isArray(targetUuid)||!targetUuid.length||targetUuid.length>16||targetUuid.some(id=>typeof id!=='string'||!id))throw Error('Invalid Occupancy peer table.');
            const targets=targetUuid.map(resolve);
            if(!inside(node)||!targets.every(inside))throw Error('Occupancy binding is outside authoring transaction wrapper.');
            require('./SplineJsonInterop').restorePortableOccupancyPeers(node,targets,classOf);return {ok:true};
        }
        if(binding==='graphMaterialNodes'){
            if(type!=='Splines.SplineObjectController'||!Array.isArray(targetUuid)||!targetUuid.length||targetUuid.length>8||targetUuid.some(id=>typeof id!=='string'||!id))throw Error('Invalid Material target table.');
            const targets=targetUuid.map(resolve);
            if(!inside(node)||!targets.every(inside))throw Error('Material binding is outside authoring transaction wrapper.');
            require('./SplineJsonInterop').restorePortableMaterialSourceSlots(node,targets,classOf);return {ok:true};
        }
        if(binding==='graphTerrainNodes'){
            if(type!=='Splines.SplineObjectController'||!Array.isArray(targetUuid)||!targetUuid.length||targetUuid.length>8||targetUuid.some(id=>typeof id!=='string'||!id))throw Error('Invalid Terrain target table.');
            const targets=targetUuid.map(resolve);
            if(!inside(node)||!targets.every(inside))throw Error('Terrain binding is outside authoring transaction wrapper.');
            require('./SplineJsonInterop').restorePortableTerrainSlots(node,targets,classOf);return {ok:true};
        }
        if(['obstacleColliders','surfaceColliders'].includes(binding)){
            if(type!=='Splines.SplineObjectController'||!Array.isArray(targetUuid)||!targetUuid.length||targetUuid.length>64||targetUuid.some(id=>typeof id!=='string'||!id))throw Error('Invalid Collider target table.');
            const targets=targetUuid.map(resolve);
            if(!inside(node)||!targets.every(inside))throw Error('Collider binding is outside authoring transaction wrapper.');
            require('./SplineJsonInterop').restorePortableColliderSlots(node,targets,classOf,binding);
            return {ok:true};
        }
        if(binding==='conflictRoadSources'){
            if(type!=='Splines.SplineTrafficController'||!Array.isArray(targetUuid)||!targetUuid.length||targetUuid.length>64||targetUuid.some(id=>typeof id!=='string'||!id))throw Error('Invalid Road source target table.');
            const targets=targetUuid.map(resolve);
            if(!inside(node)||!targets.every(inside))throw Error('Road source binding is outside authoring transaction wrapper.');
            const owner=(node.components||[]).find(c=>classOf(c)===type);
            if(owner?.junction&&!inside(owner.junction.node))throw Error('Traffic Junction is outside authoring transaction wrapper.');
            require('./SplineJsonInterop').restorePortableRoadSources(node,targets,classOf);
            return {ok:true};
        }
        const target=resolve(targetUuid);
        if(!inside(node)||!inside(target))throw Error('Spline binding is outside authoring transaction wrapper.');
        require('./SplineJsonInterop').restorePortableSplineReference(node,target,type,classOf,binding);
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
async function restoreAuthoringPrefabAssets(wrapperUuid,nodeUuid,uuids){
    try{
        const {EDITOR_NOT_IN_PREVIEW}=require('cc/env');
        if(!EDITOR_NOT_IN_PREVIEW)throw Error('Prefab authoring restore requires Edit Mode.');
        const cc=require('cc'),interop=require('./SplineJsonInterop');
        const expected=interop.parsePortablePrefabUuids(uuids);
        if(!expected.length)throw Error('Empty Prefab restore request.');
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid);
        const inside=()=>{
            if(!wrapper||wrapper.isValid===false||wrapper.name!==interop.GROUP_WRAPPER||!node||node===wrapper||node.isValid===false||
               resolve(wrapperUuid)!==wrapper||resolve(nodeUuid)!==node)return false;
            let parent=node.parent,depth=0;
            while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            return parent===wrapper;
        };
        const owners=(node?.components||[]).filter(c=>classOf(c)==='Splines.SplineObjectController');
        const owner=owners[0];
        const guard=()=>{
            if(!inside()||owners.length!==1||!owner||owner.isValid===false||
               (node.components||[]).filter(c=>classOf(c)==='Splines.SplineObjectController').length!==1||
               !node.components.includes(owner)||!Array.isArray(owner.prefabs)||owner.prefabs.length)
                throw Error('Prefab owner changed during asset load.');
        };
        guard();
        const cache=new Map(),assets=[];
        for(const uuid of expected){
            if(!cache.has(uuid)){
                const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(uuid,(error,value)=>error?reject(error):resolve(value)));
                guard();
                if(!(asset instanceof cc.Prefab)||asset.isValid===false||asset.uuid!==uuid||!asset.data||asset.data.isValid===false)
                    throw Error('Required Prefab asset unavailable: '+uuid);
                cache.set(uuid,asset);
            }
            assets.push(cache.get(uuid));
        }
        guard();
        interop.restorePortablePrefabs(node,expected,assets,classOf);
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
async function restoreAuthoringMaterialAssets(wrapperUuid,nodeUuid,type,uuids){
    try{
        const {EDITOR_NOT_IN_PREVIEW}=require('cc/env');
        if(!EDITOR_NOT_IN_PREVIEW)throw Error('Material authoring restore requires Edit Mode.');
        const cc=require('cc'),interop=require('./SplineJsonInterop');
        const fields=interop.materialFields(type),expected=interop.parsePortableMaterialUuids(type,uuids);
        if(!expected.some(uuid=>uuid!==null))throw Error('Empty Material restore request.');
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid);
        const owners=(node?.components||[]).filter(c=>classOf(c)===type),owner=owners[0];
        const guard=()=>{
            if(!wrapper||wrapper.isValid===false||wrapper.name!==interop.GROUP_WRAPPER||!node||node===wrapper||node.isValid===false||
                resolve(wrapperUuid)!==wrapper||resolve(nodeUuid)!==node||owners.length!==1||!owner||owner.isValid===false||
                !node.components.includes(owner)||node.components.filter(c=>classOf(c)===type).length!==1||
                fields.some(field=>!(field in owner)||owner[field]!=null))throw Error('Material owner changed during asset load.');
            let parent=node.parent,depth=0;
            while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            if(parent!==wrapper)throw Error('Material owner is outside authoring transaction wrapper.');
        };
        guard();
        const cache=new Map(),assets=[];
        for(const uuid of expected){
            if(uuid===null){assets.push(null);continue;}
            if(!cache.has(uuid)){
                const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(uuid,(error,value)=>error?reject(error):resolve(value)));
                guard();
                if(!(asset instanceof cc.Material)||asset.isValid===false||asset.uuid!==uuid)throw Error('Required Material asset unavailable: '+uuid);
                cache.set(uuid,asset);
            }
            assets.push(cache.get(uuid));
        }
        guard();
        interop.restorePortableMaterials(node,type,expected,assets,classOf);
        // Graph rebuild is deferred by main until all asset bindings are complete.
        if(owner.enabled!==false&&type!=='Splines.SplineGeometryGraphRenderer'){
            if(typeof owner.rebuild!=='function')throw Error('Missing procedural renderer rebuild.');
            owner.rebuild();
        }
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
async function restoreAuthoringMaterialSourceAssets(wrapperUuid,nodeUuid,meshUuid,materialUuids){
    try{
        const {EDITOR_NOT_IN_PREVIEW}=require('cc/env');
        if(!EDITOR_NOT_IN_PREVIEW)throw Error('Material source restore requires Edit Mode.');
        const cc=require('cc'),interop=require('./SplineJsonInterop'),expected=interop.parsePortableColliderMeshUuid(meshUuid),slots=interop.parseMaterialSourceUuids(materialUuids);
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid),owner=node?.components?.[0];
        const guard=()=>{
            if(!wrapper||wrapper.isValid===false||wrapper.name!==interop.GROUP_WRAPPER||!node||node===wrapper||node.isValid===false||
                resolve(wrapperUuid)!==wrapper||resolve(nodeUuid)!==node||node.components.length!==1||node.components[0]!==owner||
                !owner||owner.isValid===false||classOf(owner)!=='cc.MeshRenderer'||owner.mesh!=null||owner.sharedMaterials.some(a=>a!=null))throw Error('Material source owner changed during asset load.');
            let parent=node.parent,depth=0;while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            if(parent!==wrapper)throw Error('Material source owner is outside authoring transaction wrapper.');
        };
        const load=async(uuid,Type)=>{guard();const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(uuid,(error,value)=>error?reject(error):resolve(value)));guard();if(!(asset instanceof Type)||asset.isValid===false||asset.uuid!==uuid)throw Error('Required Material source asset unavailable: '+uuid);return asset;};
        const mesh=await load(expected,cc.Mesh),cache=new Map(),assets=[];
        interop.validateMaterialSourceMesh(mesh,slots.length);
        let vertices=0,triangles=0;
        for(let i=0;i<slots.length;i++){
            if(mesh.struct.primitives[i]?.primitiveMode!==cc.gfx.PrimitiveMode.TRIANGLE_LIST)throw Error('Material source requires triangle lists.');
            const positions=mesh.readAttribute(i,cc.gfx.AttributeName.ATTR_POSITION),indices=mesh.readIndices(i);
            if(!positions||!indices||positions.length<9||indices.length<3||positions.length%3||indices.length%3||(vertices+=positions.length/3)>65536||(triangles+=indices.length/3)>16384)throw Error('Invalid or oversized Material source geometry.');
        }
        for(const uuid of slots){if(!cache.has(uuid))cache.set(uuid,await load(uuid,cc.Material));assets.push(cache.get(uuid));}
        guard();interop.restorePortableMaterialSource(node,expected,slots,mesh,assets,classOf);return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
async function restoreAuthoringTerrainAsset(wrapperUuid,nodeUuid,uuid){
    try{
        const {EDITOR_NOT_IN_PREVIEW}=require('cc/env');
        if(!EDITOR_NOT_IN_PREVIEW)throw Error('Terrain authoring restore requires Edit Mode.');
        const cc=require('cc'),interop=require('./SplineJsonInterop'),expected=interop.parsePortableTerrainUuid(uuid);
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid),owner=interop.terrainAssetOwner(node,'cc.Terrain',classOf);
        const guard=()=>{
            if(!wrapper||wrapper.isValid===false||wrapper.name!==interop.GROUP_WRAPPER||!node||node===wrapper||node.isValid===false||
                resolve(wrapperUuid)!==wrapper||resolve(nodeUuid)!==node||interop.terrainAssetOwner(node,'cc.Terrain',classOf)!==owner||
                owner._asset!=null)throw Error('Terrain owner changed during asset load.');
            let parent=node.parent,depth=0;while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            if(parent!==wrapper)throw Error('Terrain owner is outside authoring transaction wrapper.');
        };
        guard();const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(expected,(error,value)=>error?reject(error):resolve(value)));
        guard();if(!(asset instanceof cc.TerrainAsset)||asset.isValid===false||asset.uuid!==expected)throw Error('Required Terrain asset unavailable: '+expected);
        interop.restorePortableTerrainAsset(node,expected,asset,classOf);return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
async function restoreAuthoringTerrainColliderAsset(wrapperUuid,nodeUuid,uuid){
    try{
        const {EDITOR_NOT_IN_PREVIEW}=require('cc/env');
        if(!EDITOR_NOT_IN_PREVIEW)throw Error('TerrainCollider authoring restore requires Edit Mode.');
        const cc=require('cc'),interop=require('./SplineJsonInterop'),expected=interop.parsePortableTerrainUuid(uuid);
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid),owner=interop.terrainAssetOwner(node,'cc.TerrainCollider',classOf);
        const guard=()=>{
            if(!wrapper||wrapper.isValid===false||wrapper.name!==interop.GROUP_WRAPPER||node===wrapper||resolve(wrapperUuid)!==wrapper||resolve(nodeUuid)!==node||
                interop.terrainAssetOwner(node,'cc.TerrainCollider',classOf)!==owner||owner.terrain!=null)throw Error('TerrainCollider owner changed during asset load.');
            let parent=node.parent,depth=0;while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            if(parent!==wrapper)throw Error('TerrainCollider owner is outside authoring transaction wrapper.');
        };
        guard();const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(expected,(error,value)=>error?reject(error):resolve(value)));
        guard();if(!(asset instanceof cc.TerrainAsset)||asset.isValid===false||asset.uuid!==expected)throw Error('Required TerrainCollider asset unavailable: '+expected);
        interop.restorePortableTerrainColliderAsset(node,expected,asset,classOf);return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
async function restoreAuthoringColliderMeshAsset(wrapperUuid,nodeUuid,uuid){
    try{
        const {EDITOR_NOT_IN_PREVIEW}=require('cc/env');
        if(!EDITOR_NOT_IN_PREVIEW)throw Error('Collider Mesh authoring restore requires Edit Mode.');
        const cc=require('cc'),interop=require('./SplineJsonInterop'),expected=interop.parsePortableColliderMeshUuid(uuid);
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid),owner=node?.components?.[0];
        const guard=()=>{
            if(!wrapper||wrapper.isValid===false||wrapper.name!==interop.GROUP_WRAPPER||!node||node===wrapper||node.isValid===false||
                resolve(wrapperUuid)!==wrapper||resolve(nodeUuid)!==node||node.components.length!==1||node.components[0]!==owner||
                !owner||owner.isValid===false||classOf(owner)!=='cc.MeshCollider'||owner.mesh!=null)throw Error('Collider Mesh owner changed during asset load.');
            let parent=node.parent,depth=0;
            while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            if(parent!==wrapper)throw Error('Collider Mesh owner is outside authoring transaction wrapper.');
        };
        guard();
        const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(expected,(error,value)=>error?reject(error):resolve(value)));
        guard();
        if(!(asset instanceof cc.Mesh)||asset.isValid===false||asset.uuid!==expected)throw Error('Required Collider Mesh asset unavailable: '+expected);
        interop.restorePortableColliderMesh(node,expected,asset,classOf);
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function portableDeformOwner(wrapperUuid,nodeUuid,expectedWrapper,expectedNode){
    const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid),interop=require('./SplineJsonInterop');
    if(!wrapper||wrapper.isValid===false||wrapper.name!==interop.GROUP_WRAPPER||!node||node===wrapper||node.isValid===false||
        (expectedWrapper&&wrapper!==expectedWrapper)||(expectedNode&&node!==expectedNode))
        throw Error('Invalid Mesh Deform authoring transaction.');
    let parent=node.parent,depth=0;
    while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
    if(parent!==wrapper)throw Error('Mesh Deform owner is outside authoring transaction wrapper.');
    const owners=(node.components||[]).filter(c=>classOf(c)==='Splines.SplineMeshDeform');
    if(owners.length!==1||owners[0].isValid===false)throw Error('Requires one valid Mesh Deform owner.');
    return {wrapper,node,owner:owners[0]};
}
async function restoreAuthoringDeformMeshAsset(wrapperUuid,nodeUuid,uuid){
    try{
        if(!require('cc/env').EDITOR_NOT_IN_PREVIEW)throw Error('Mesh Deform authoring restore requires Edit Mode.');
        const cc=require('cc'),interop=require('./SplineJsonInterop'),expected=interop.parsePortableColliderMeshUuid(uuid);
        const {wrapper,node,owner}=portableDeformOwner(wrapperUuid,nodeUuid);
        if(owner.sourceMesh!=null)throw Error('Mesh Deform Source Mesh slot must be empty.');
        const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(expected,(error,value)=>error?reject(error):resolve(value)));
        const current=portableDeformOwner(wrapperUuid,nodeUuid,wrapper,node);
        if(current.owner!==owner||owner.sourceMesh!=null)throw Error('Mesh Deform owner changed during asset load.');
        if(!(asset instanceof cc.Mesh))throw Error('Required Source Mesh asset unavailable.');
        interop.restorePortableDeformMesh(node,expected,asset,classOf);
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
/** Internal staged rest-asset restore; caller owns the inactive hierarchy
 * and its cleanup. No activation or Object Bender component creation here.
 */
async function restoreAuthoringBenderRestAssets(wrapperUuid,nodeUuid,hierarchy){
    try{
        if(!require('cc/env').EDITOR_NOT_IN_PREVIEW)throw Error('Bender rest restore requires Edit Mode.');
        const cc=require('cc'),interop=require('./SplineJsonInterop'),model=interop.parsePortableBenderHierarchy(hierarchy);
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid);
        const guard=()=>{
            if(!wrapper||wrapper.isValid===false||wrapper.name!==interop.GROUP_WRAPPER||!node||node===wrapper||
                resolve(wrapperUuid)!==wrapper||resolve(nodeUuid)!==node)throw Error('Bender authoring transaction changed.');
            let parent=node.parent,depth=0;
            while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            if(parent!==wrapper)throw Error('Bender root is outside authoring transaction wrapper.');
            return interop.preparePortableBenderRestTargets(node,model,classOf);
        };
        const initial=guard(),cache=new Map();
        const verifyTargets=()=>{
            const current=guard();
            if(current.length!==initial.length||current.some((r,i)=>r.renderer!==initial[i].renderer))
                throw Error('Bender staged renderer identity changed during asset load.');
        };
        const load=async(uuid,Type)=>{
            if(cache.has(uuid)){
                if(!(cache.get(uuid) instanceof Type))throw Error('Bender asset UUID has conflicting types.');
                return;
            }
            verifyTargets();
            const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(uuid,(error,value)=>error?reject(error):resolve(value)));
            verifyTargets();
            if(!(asset instanceof Type)||asset.isValid===false||asset.uuid!==uuid)throw Error('Required Bender rest asset unavailable: '+uuid);
            cache.set(uuid,asset);
        };
        for(const row of model.nodes)if(row.renderer){
            await load(row.renderer.meshUuid,cc.Mesh);
            await load(row.renderer.materialUuid,cc.Material);
        }
        verifyTargets();
        return {ok:true,...interop.restorePortableBenderRestAssets(node,model,cache,classOf)};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}

/** Validate the final imported Bender after native activation. The main
 * transaction owns the wrapper cleanup and only snapshots after parity.
 */
function verifyPortableAuthoringBender(wrapperUuid,nodeUuid,splineUuid,record){
    try{
        if(!require('cc/env').EDITOR_NOT_IN_PREVIEW)throw Error('Bender authoring verification requires Edit Mode.');
        const interop=require('./SplineJsonInterop'),type='Splines.SplineObjectBender';
        const checked=interop.parsePortableComponents([record],28)[0];
        if(checked.type!==type)throw Error('Invalid Bender authoring record.');
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid),target=resolve(splineUuid);
        const inside=n=>{
            if(!wrapper||wrapper.isValid===false||wrapper.name!==interop.GROUP_WRAPPER||!n||n===wrapper||n.isValid===false)return false;
            let p=n.parent,depth=0;while(p&&p!==wrapper&&++depth<=16)p=p.parent;
            return p===wrapper;
        };
        if(!inside(node)||!inside(target)||node===target)throw Error('Bender or source spline outside authoring transaction.');
        for(let p=target,depth=0;p&&depth++<=16;p=p.parent)if(p===node)throw Error('Bender source spline inside model hierarchy.');
        const owners=node.components.filter(c=>classOf(c)===type),sources=target.components.filter(c=>classOf(c)==='Splines.SplineContainer');
        const owner=owners[0],source=sources[0];
        if(owners.length!==1||sources.length!==1||owner.isValid===false||source.isValid===false||source.enabled===false||
            owner.spline!==source||owner.enabled!==checked.enabled||owner.previewInEditor!==checked.settings.previewInEditor||
            node.active!==checked.benderHierarchy.nodes[0].active||typeof node.activeInHierarchy!=='boolean'||
            typeof owner.validateRestPreviewState!=='function'||typeof owner.getRestMeshBindings!=='function')
            throw Error('Bender owner, activation or source binding readback mismatch.');
        const preview=owner.enabled&&owner.previewInEditor&&node.activeInHierarchy;
        // onEnable normally rebuilt already. If it did not (e.g. editor
        // activation ordering), explicitly rebuild once from untouched rest.
        if(preview){
            const bindings=owner.getRestMeshBindings();
            if(bindings.every(b=>b.renderer.mesh===b.sourceMesh)){
                if(typeof owner.rebuild!=='function')throw Error('Bender rebuild unavailable.');
                owner.rebuild();
            }
        }
        const count=owner.validateRestPreviewState(preview);
        if(count!==checked.benderHierarchy.nodes.filter(row=>row.renderer).length)
            throw Error('Bender preview renderer count mismatch.');
        // The final group parity check verifies full hierarchy, settings,
        // Noise arrays and source/material UUIDs with existing tolerances.
        return {ok:true,renderers:count,preview};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}

function rebuildPortableAuthoringDeform(wrapperUuid,nodeUuid){
    try{
        if(!require('cc/env').EDITOR_NOT_IN_PREVIEW)throw Error('Mesh Deform authoring rebuild requires Edit Mode.');
        const {wrapper,node,owner}=portableDeformOwner(wrapperUuid,nodeUuid);
        if(owner.enabled===false||typeof owner.rebuild!=='function')throw Error('Requires enabled Mesh Deform.');
        const source=owner.spline||(node.components||[]).find(c=>classOf(c)==='Splines.SplineContainer')||
            (node.parent?.components||[]).find(c=>classOf(c)==='Splines.SplineContainer');
        let parent=source?.node,depth=0;
        while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
        if(!source||source.isValid===false||source.enabled===false||parent!==wrapper)throw Error('Mesh Deform source is outside authoring group.');
        const renderers=(node.components||[]).filter(c=>classOf(c)==='cc.MeshRenderer');
        if(renderers.length!==1)throw Error('Requires one MeshRenderer.');
        owner.rebuild();
        // rebuild catches failures internally: do not accept a stale mesh.
        if(!owner._generated||renderers[0].mesh!==owner._generated||owner._failedSignature||!owner._revision)
            throw Error('Mesh Deform did not generate valid geometry.');
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
async function restoreAuthoringGraphInputAssets(wrapperUuid,nodeUuid,uuids){
    try{
        const {EDITOR_NOT_IN_PREVIEW}=require('cc/env');
        if(!EDITOR_NOT_IN_PREVIEW)throw Error('Graph input authoring restore requires Edit Mode.');
        const cc=require('cc'),interop=require('./SplineJsonInterop'),type='Splines.SplineGeometryGraphRenderer';
        const expected=interop.parsePortableGraphInputUuids(uuids),fields=interop.GRAPH_INPUT_FIELDS;
        if(!expected.some(uuid=>uuid!==null))throw Error('Empty Graph input restore request.');
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid);
        const owners=(node?.components||[]).filter(c=>classOf(c)===type),owner=owners[0];
        const guard=()=>{
            if(!wrapper||wrapper.isValid===false||wrapper.name!==interop.GROUP_WRAPPER||!node||node===wrapper||node.isValid===false||
                resolve(wrapperUuid)!==wrapper||resolve(nodeUuid)!==node||owners.length!==1||!owner||owner.isValid===false||
                !node.components.includes(owner)||node.components.filter(c=>classOf(c)===type).length!==1||
                fields.some(field=>!(field in owner)||owner[field]!=null))throw Error('Graph input owner changed during asset load.');
            let parent=node.parent,depth=0;
            while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            if(parent!==wrapper)throw Error('Graph input owner is outside authoring transaction wrapper.');
        };
        guard();
        const cache=new Map(),assets=[];
        for(let k=0;k<expected.length;k++){
            const uuid=expected[k],AssetClass=k<3?cc.Mesh:cc.JsonAsset;
            if(uuid===null){assets.push(null);continue;}
            if(!cache.has(uuid)){
                const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(uuid,(error,value)=>error?reject(error):resolve(value)));
                guard();
                cache.set(uuid,asset);
            }
            const asset=cache.get(uuid);
            if(!(asset instanceof AssetClass)||asset.isValid===false||asset.uuid!==uuid)throw Error('Required Graph input asset unavailable: '+uuid);
            assets.push(asset);
        }
        guard();
        interop.restorePortableGraphInputs(node,expected,assets,classOf);
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
async function restoreAuthoringSharedGraphAsset(wrapperUuid,nodeUuid,type,record){
    try{
        const {EDITOR_NOT_IN_PREVIEW}=require('cc/env');
        if(!EDITOR_NOT_IN_PREVIEW)throw Error('Shared Graph authoring restore requires Edit Mode.');
        const cc=require('cc'),interop=require('./SplineJsonInterop');
        const expected=interop.parsePortableSharedGraph(type,record),field=interop.sharedGraphField(type);
        if(!expected)throw Error('Empty shared Graph restore request.');
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid);
        const owners=(node?.components||[]).filter(c=>classOf(c)===type),owner=owners[0];
        const guard=()=>{
            if(!wrapper||wrapper.isValid===false||wrapper.name!==interop.GROUP_WRAPPER||!node||node===wrapper||node.isValid===false||
                resolve(wrapperUuid)!==wrapper||resolve(nodeUuid)!==node||owners.length!==1||!owner||owner.isValid===false||
                !node.components.includes(owner)||node.components.filter(c=>classOf(c)===type).length!==1||
                !(field in owner)||owner[field]!=null||(type==='Splines.SplineGeometryGraphRenderer'&&owner.useGraphAsset!==false))
                throw Error('Shared Graph owner changed during asset load.');
            let parent=node.parent,depth=0;
            while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            if(parent!==wrapper)throw Error('Shared Graph owner is outside authoring transaction wrapper.');
        };
        guard();
        const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(expected.uuid,(error,value)=>error?reject(error):resolve(value)));
        guard();
        if(!(asset instanceof cc.JsonAsset))throw Error('Required shared Graph JsonAsset unavailable.');
        interop.restorePortableSharedGraph(node,type,expected,asset,classOf);
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function rebuildPortableAuthoringGraph(wrapperUuid,nodeUuid){
    try{
        const wrapper=resolve(wrapperUuid),node=resolve(nodeUuid);
        if(!wrapper||wrapper.isValid===false||wrapper.name!=='Imported Authoring Group'||!node||node===wrapper||node.isValid===false)
            throw Error('Invalid authoring graph transaction.');
        const inside=n=>{
            if(!n||n===wrapper||n.isValid===false)return false;
            let parent=n.parent,depth=0;
            while(parent&&parent!==wrapper&&++depth<=16)parent=parent.parent;
            return parent===wrapper;
        };
        if(!inside(node))throw Error('Graph is outside authoring transaction wrapper.');
        const graphs=(node.components||[]).filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
        if(graphs.length!==1||graphs[0].isValid===false||graphs[0].enabled===false||typeof graphs[0].rebuild!=='function')
            throw Error('Requires one enabled Geometry Graph Renderer.');
        const graph=graphs[0];
        for(const source of [graph.spline,graph.splineB,graph.splineC])if(source&&!inside(source.node))throw Error('Graph source is outside authoring transaction wrapper.');
        graph.rebuild();
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function queryAuthoringGroupWrapper(uuid,roots){
    try{
        const n=resolve(uuid);
        if(!n||n.isValid===false||!Array.isArray(roots)||!roots.length||
            n.children.length!==roots.length||n.children.some((c,i)=>c.uuid!==roots[i]))
            throw Error('Imported group root order or hierarchy differs.');
        const {position:p,rotation:q,scale:s}=n;
        const near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<=2e-6;
        if(![p.x,p.y,p.z,q.x,q.y,q.z].every(v=>near(v,0))||!near(Math.abs(q.w),1)||
            ![s.x,s.y,s.z].every(v=>near(v,1)))
            throw Error('Imported group wrapper is not identity.');
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function querySplineAuthoringGroup(ids,includeComponents=false){
    try{return {ok:true,model:require('./SplineJsonInterop').captureSplineAuthoringGroup(ids,resolve,classOf,includeComponents)};}
    catch(error){return {ok:false,error:String(error?.message||error)};}
}
function querySplineAuthoring(rootUuid){
    try{
        const root=resolve(rootUuid);
        return {ok:true,model:require('./SplineJsonInterop').captureSplineAuthoring(root,classOf)};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function queryJsonGeometry(rootUuid){
    const root=resolve(rootUuid);
    const spline=root?.components.find(c=>classOf(c)==='Splines.SplineContainer');
    if(!root||containerOf(root)!==root||!spline||spline.enabled===false||
       root.isValid===false||typeof spline.getNaturalResolvedKnots!=='function')
        return {ok:false,error:'Select a valid SplineContainer with resolved knots.'};
    try{
        const before=typeof spline.getRevision==='function'?spline.getRevision():null;
        const knots=spline.getNaturalResolvedKnots();
        if(!Array.isArray(knots)||knots.length<2||knots.length>256)
            throw Error('JSON export supports 2–256 resolved Knots.');
        const vec=p=>({x:p.x,y:p.y,z:p.z});
        const rot=root.rotation;
        const localTransform={position:vec(root.position),
            rotation:{x:rot.x,y:rot.y,z:rot.z,w:rot.w},
            scale:vec(root.scale)};
        const data=knots.map(k=>({position:vec(k.position),
            tangentIn:vec(k.tangentIn),tangentOut:vec(k.tangentOut)}));
        if(before!==null&&before!==spline.getRevision())
            throw Error('Spline changed during JSON geometry export.');
        return {ok:true,dimension:spline.dimension,closed:!!spline.closed,
            reversed:!!spline.reversed,samplesPerCurve:spline.samplesPerCurve,
            localTransform,knots:data};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function queryKnotEditFrame(rootUuid){
    const root=resolve(rootUuid);
    if(!root||containerOf(root)!==root||
       !root.components.some(c=>classOf(c)==='Splines.SplineContainer'))
        return {ok:false,error:'Not an active SplineContainer.'};
    const m=root.worldMatrix;
    // The Cocos Mat4 field order matches Vec3.transformMat4 and keeps parent
    // rotation, translation and non-uniform scale. Only return JSON numbers.
    const matrix=[
        m.m00,m.m01,m.m02,m.m03,m.m04,m.m05,m.m06,m.m07,
        m.m08,m.m09,m.m10,m.m11,m.m12,m.m13,m.m14,m.m15,
    ];
    if(matrix.some(x=>typeof x!=='number'||!Number.isFinite(x)))
        return {ok:false,error:'Spline world matrix has invalid values.'};
    return {ok:true,matrix};
}
const COLLIDER_CLASSES=new Set([
    'BoxCollider','SphereCollider','CapsuleCollider','CylinderCollider',
    'ConeCollider','MeshCollider','TerrainCollider','PlaneCollider','SimplexCollider',
]);
function activePhysicsColliders(node){
    return node.components.filter(component=>{
        const name=classOf(component).replace(/^cc\./,'');
        return COLLIDER_CLASSES.has(name)&&component.enabled!==false&&component.isValid!==false;
    });
}
/**
 * Returns explicit targets rather than snapping against every Scene mesh.
 * Prevents accidental snaps onto the spline's own generated road/extrusion.
 */
function listSurfaceTargets(rootUuid){
    const root=resolve(rootUuid);
    if(!root||containerOf(root)!==root)return {ok:false,error:'Select a SplineContainer.'};
    const {director}=require('cc');
    const scene=director.getScene();
    const targets=[];
    const isInsideSpline=n=>{
        for(let p=n;p;p=p.parent)if(p===root)return true;
        return false;
    };
    const walk=node=>{
        if(targets.length>=128)return;
        if(!isInsideSpline(node)){
            const renderer=node.components.find(c=>classOf(c)==='cc.MeshRenderer'||classOf(c)==='MeshRenderer');
            const mesh=renderer?.mesh;
            if(mesh&&mesh.isValid!==false&&mesh.allowDataAccess&&mesh.struct?.primitives?.length===1&&targets.length<128)
                targets.push({uuid:node.uuid,name:node.name,kind:'mesh'});
            const colliders=activePhysicsColliders(node);
            if(colliders.length&&targets.length<128)
                targets.push({uuid:node.uuid,name:node.name,kind:'collider',
                    colliderTypes:colliders.map(c=>classOf(c).replace(/^cc./,''))});
        }
        for(const child of node.children)walk(child);
    };
    if(scene)walk(scene);
    return {ok:true,targets};
}
function snapToSurfaceTarget(rootUuid,targetUuid,origins,options={}){
    const spline=resolve(rootUuid),node=resolve(targetUuid);
    if(!spline||containerOf(spline)!==spline||!node||
       !spline.components.some(c=>classOf(c)==='Splines.SplineContainer'))
        return {ok:false,error:'Invalid spline or surface target.'};
    for(let p=node;p;p=p.parent)if(p===spline)
        return {ok:false,error:'Cannot snap against mesh inside the edited spline.'};
    const kind=options.kind===undefined?'mesh':options.kind;
    if(kind!=='mesh'&&kind!=='collider')
        return {ok:false,error:'Surface target kind must be mesh or collider.'};
    if(kind==='collider'){
        try{
            const colliders=activePhysicsColliders(node);
            const {PhysicsSystem,geometry}=require('cc');
            const physics=PhysicsSystem?.instance;
            if(!physics||typeof physics.raycast!=='function'||typeof geometry?.Ray!=='function')
                return {ok:false,error:'3D Physics raycasting is unavailable in this Scene; enable Physics or use MeshRenderer.'};
            const {snapColliderOrigins}=require('./SplineColliderSnapMath');
            const hits=snapColliderOrigins(origins,colliders,options,(origin,depth)=>{
                const ray=new geometry.Ray(origin.x,origin.y,origin.z,0,-1,0);
                if(!physics.raycast(ray,0xffffffff,depth,false))return [];
                // PhysicsRayResult objects are engine-owned/reused; consume
                // them immediately, before the next raycast call.
                return physics.raycastResults;
            });
            return {ok:true,hits,source:'collider'};
        }catch(error){return {ok:false,error:String(error?.message||error)};}
    }
    const {gfx}=require('cc');
    const renderer=node.components.find(c=>classOf(c)==='cc.MeshRenderer'||classOf(c)==='MeshRenderer');
    const mesh=renderer?.mesh;
    if(!mesh)return {ok:false,error:'Target node must contain a MeshRenderer with a mesh.'};
    if(!mesh.allowDataAccess)
        return {ok:false,error:'Enable Allow Data Access on the target mesh import.'};
    if(mesh.struct?.primitives?.length!==1)
        return {ok:false,error:'Surface target must have one submesh (20,000 triangles max).'};
    try{
        const positions=mesh.readAttribute(0,gfx.AttributeName.ATTR_POSITION);
        const indices=mesh.readIndices(0);
        const format=mesh.readAttributeFormat(0,gfx.AttributeName.ATTR_POSITION);
        const formatName=typeof format==='string'?format:format?.name;
        if(!positions||!indices||!(positions instanceof Float32Array)||
            (formatName&&formatName!=='RGB32F'))
            return {ok:false,error:'Surface requires readable RGB32F position attributes. Reimport mesh without compressed positions.'};
        const m=node.worldMatrix;
        const matrix=[m.m00,m.m01,m.m02,m.m03,m.m04,m.m05,m.m06,m.m07,
            m.m08,m.m09,m.m10,m.m11,m.m12,m.m13,m.m14,m.m15];
        const {prepareSurface,snapOrigins}=require('./SplineSurfaceSnapMath');
        const geometry=prepareSurface(Array.from(positions),Array.from(indices),matrix);
        const hits=snapOrigins(geometry,origins,options);
        return {ok:true,hits,triangles:geometry.triangleCount};
    }catch(error){
        return {ok:false,error:String(error?.message||error)};
    }
}
/** Read-only scene orientation query, used only when Align Normal is enabled. */
function queryKnotOrientations(rootUuid,uuids){
    const root=resolve(rootUuid);
    if(!root||containerOf(root)!==root||!Array.isArray(uuids)||
       uuids.length<1||uuids.length>64||new Set(uuids).size!==uuids.length)
        return {ok:false,error:'Invalid spline or orientation selection.'};
    const pack=q=>q&&{x:q.x,y:q.y,z:q.z,w:q.w};
    const parentRotation=pack(root.worldRotation);
    const rotations=[];
    for(const uuid of uuids){
        const knot=resolve(uuid);
        if(!knot||knot.parent!==root||
           !knot.components.some(c=>classOf(c)==='Splines.SplineKnot'))
            return {ok:false,error:'Selected Knot is no longer a child of this SplineContainer.'};
        rotations.push({uuid,rotation:pack(knot.rotation)});
    }
    return {ok:true,parentRotation,rotations};
}
/**
 * Read-back contract for Editor batch transactions. Only immediate Knot
 * children of the selected spline may participate, and no Node is modified.
 */
function queryKnotBatchState(rootUuid,uuids,expectedRevision,arcSpace='local'){
    const root=resolve(rootUuid);
    if(!root||containerOf(root)!==root||
       !root.components.some(c=>classOf(c)==='Splines.SplineContainer')||
       !Array.isArray(uuids)||uuids.length<1||uuids.length>512||
       uuids.some(id=>typeof id!=='string'||!id)||
       new Set(uuids).size!==uuids.length)
        return {ok:false,error:'Invalid spline or batch Knot selection.'};
    if(expectedRevision!==undefined){
        const spline=root.components.find(c=>classOf(c)==='Splines.SplineContainer');
        try{
            if(typeof expectedRevision!=='string'||typeof spline.getRevision!=='function'||
               arcRevision(root,spline,arcSpace)!==expectedRevision)
                return {ok:false,error:'Spline geometry changed after arc distribution planning.'};
        }catch(error){return {ok:false,error:String(error?.message||error)};}
    }
    const states=[];
    for(const uuid of uuids){
        const node=resolve(uuid);
        if(!node||node.parent!==root||
           !node.components.some(c=>classOf(c)==='Splines.SplineKnot'))
            return {ok:false,error:'Knot no longer belongs to selected SplineContainer.'};
        const p=node.position,q=node.rotation;
        const position={x:p.x,y:p.y,z:p.z};
        const rotation={x:q.x,y:q.y,z:q.z,w:q.w};
        if(!Object.values(position).every(Number.isFinite)||
           !Object.values(rotation).every(Number.isFinite))
            return {ok:false,error:'Invalid Knot Node transform in Scene.'};
        states.push({uuid,position,rotation});
    }
    return {ok:true,states};
}
/** The token includes identity order and the world metric transform. */
function arcRevision(root,spline,space){
    if(space!=='local'&&space!=='world')throw Error('Arc metric must be local or world.');
    const frame=space==='world'?queryKnotEditFrame(root.uuid):null;
    if(frame&&!frame.ok)throw Error(frame.error);
    return JSON.stringify([spline.getRevision(),spline.knots.map(k=>[k.node.uuid,k.node.name]),frame?.matrix||null]);
}
function queryArcDistribution(rootUuid,ids,space='local'){
    const root=resolve(rootUuid);
    const spline=root?.components.find(c=>classOf(c)==='Splines.SplineContainer');
    if(!root||!spline||spline.enabled===false||root.isValid===false)
        return {ok:false,error:'Not an active SplineContainer.'};
    try{
        if(typeof spline.getRevision!=='function'||!Array.isArray(spline.knots))
            throw Error('Spline arc evaluator is unavailable.');
        const knots=spline.knots.map(k=>{
            const n=k.node;
            if(!n||n.parent!==root||n.isValid===false)
                throw Error('Invalid Knot hierarchy.');
            return {uuid:n.uuid,position:{x:n.position.x,y:n.position.y,z:n.position.z}};
        });

        if(typeof spline.createArcDistributionEvaluator!=='function')
            throw Error('Update the runtime SplineContainer scripts before arc distribution.');
        const steps=Math.max(4,Math.min(256,Math.floor(spline.samplesPerCurve)||24));
        if(knots.length*steps>65536)throw Error('Arc distribution exceeds 65536 samples; reduce Samples Per Curve.');
        const revision=arcRevision(root,spline,space);
        const {planArcDistribution,transformFrame}=require('./SplineKnotEditMath');
        let metric;
        if(space==='world'){
            const frame=queryKnotEditFrame(rootUuid);
            if(!frame.ok)throw Error(frame.error);
            // Translation cancels from length; avoid precision loss at large origins.
            const matrix=frame.matrix.slice();matrix[12]=matrix[13]=matrix[14]=0;
            metric=transformFrame(matrix).toWorld;
        }
        const evaluator=spline.createArcDistributionEvaluator(metric);
        const edits=planArcDistribution(knots,ids,spline.dimension,spline.closed,evaluator);
        if(arcRevision(root,spline,space)!==revision)throw Error('Spline changed while planning arc distribution.');
        return {ok:true,edits,revision};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
/** Structural resampling fingerprint includes Node transforms, parent,
 * Knot order and geometry; a stale plan must not create more Scene Nodes. */
const {captureContainerAppearance,omittedDataSummary,validateContinuousCopyProof,captureCopyWorldLinear,validateAdaptiveCopyBoundaries,validateAdaptiveCopyWork,validateAdaptiveCornerAngle}=require('./SplineTopologyCopyPolicy');
function resampleFingerprint(root,spline) {
    if(!root||root.isValid===false||!spline||spline.enabled===false)
        throw Error('Resample source is no longer active.');
    const frame=queryKnotEditFrame(root.uuid);
    if(!frame.ok)throw Error(frame.error);
    const point=node=>({
        x:node.x,y:node.y,z:node.z,
        ...(typeof node.w==='number'?{w:node.w}:{})
    });
    return JSON.stringify([
        root.uuid,root.name,root.parent?.uuid||null,
        captureContainerAppearance(spline),
        [spline.closed,spline.reversed,spline.dimension,spline.samplesPerCurve],
        point(root.position),point(root.rotation),point(root.scale),
        frame.matrix,
        spline.getRevision(),spline.knots.map(k=>[
            k.node.uuid,k.node.name,point(k.node.rotation||{x:0,y:0,z:0,w:1}),
            k.tension,k.tangentsInKnotSpace,k.editTangentHandles,
            ...[k.tangentInHandle,k.tangentOutHandle].map(h=>h?[
                h.uuid,h.isValid!==false,h.parent?.uuid||null,
                h.position?point(h.position):null,
            ]:null),
        ]),
    ]);
}
/** A read-only plan, independent of any editor scene mutations. */
function queryResamplePlan(rootUuid,options){
    const root=resolve(rootUuid);
    const spline=root?.components.find(c=>classOf(c)==='Splines.SplineContainer');
    if(!root||containerOf(root)!==root||!spline||root.isValid===false||
       !options||typeof options!=='object')
        return {ok:false,error:'Invalid SplineContainer or resample options.'};
    try{
        const simplifying=options.mode==='simplify',adaptive=options.mode==='adaptive';
        if(!['count','spacing','simplify','adaptive'].includes(options.mode))throw Error('Invalid topology mode.');
        if(adaptive&&(!Number.isInteger(options.target)||options.target<(spline.closed?3:2)||options.target>128))
            throw Error('Adaptive Max Knots must be 2–128 (3–128 for closed).');
        if(typeof (adaptive?spline.createAdaptiveResamplePlan:simplifying?spline.createSimplifyPlan:spline.createResamplePlan)!=='function')
            throw Error('Spline topology planner unavailable; import scripts and retry.');
        const space=options.space||'local';
        if(space!=='local'&&space!=='world')throw Error('Invalid resample space.');
        const revision=resampleFingerprint(root,spline);
        const containerAppearance=captureContainerAppearance(spline);
        const errorMode=options.errorMode===undefined?'sampled':options.errorMode;
        if(!['sampled','continuous'].includes(errorMode))throw Error('Invalid resample error mode.');
        if(adaptive&&errorMode!=='continuous')throw Error('Adaptive requires Continuous error check.');
        // Scene owns the matrix and budget; never trust caller coefficients.
        const planOptions={mode:options.mode,target:options.target,tolerance:options.tolerance,space,
            ...(errorMode==='continuous'?{errorMode}:{})};
        let metric;
        if(space==='world'){
            const frame=queryKnotEditFrame(rootUuid);
            if(!frame.ok)throw Error(frame.error);
            const matrix=frame.matrix.slice();
            if(errorMode==='continuous')planOptions.worldLinear=captureCopyWorldLinear(matrix);
            else{
                matrix[12]=matrix[13]=matrix[14]=0;
                metric=require('./SplineKnotEditMath').transformFrame(matrix).toWorld;
            }
        }
        const cornerAngleDegrees=adaptive?validateAdaptiveCornerAngle(options.cornerAngleDegrees):undefined;
        const sourceCount=spline.knots.length;
        const result=adaptive?spline.createAdaptiveResamplePlan({tolerance:options.tolerance,space,
            maxKnots:options.target,cornerAngleDegrees,...(planOptions.worldLinear?{worldLinear:planOptions.worldLinear}:{})}):
            simplifying?spline.createSimplifyPlan(planOptions,metric):spline.createResamplePlan(planOptions,metric);
        let adaptiveEvidence;
        if(adaptive){
            if(result.count>options.target)throw Error('Adaptive result exceeds Max Knots.');
            adaptiveEvidence={cornerAngleDegrees,adaptiveBoundaries:validateAdaptiveCopyBoundaries(result.adaptiveBoundaries,result.count,spline.closed,result.sourceLength),
                adaptiveWork:validateAdaptiveCopyWork(result.adaptiveWork)};
        }
        const continuousBound=errorMode==='continuous'?validateContinuousCopyProof(result?.continuousBound,options.tolerance):undefined;
        let retainedKnots,omittedData;
        if(simplifying){
            const ordered=spline.knots;
            if(!Array.isArray(result.sourceIndices)||result.sourceIndices.length!==result.count||
               new Set(result.sourceIndices).size!==result.count||
               result.sourceIndices.some(i=>!Number.isInteger(i)||i<0||i>=ordered.length))
                throw Error('Invalid Simplify source index mapping.');
            // Copy known Knot fields and handle PRESENCE only; no original
            // Scene Node identifiers are included in the returned plan.
            retainedKnots=result.sourceIndices.map(i=>{
                const sourceKnot=ordered[i],node=sourceKnot.node,q=node.rotation;
                const handleIn=sourceKnot.tangentInHandle;
                const handleOut=sourceKnot.tangentOutHandle;
                for(const handle of [handleIn,handleOut]){
                    if(handle&&(handle.isValid===false||handle.parent!==node))
                        throw Error('Simplify requires valid direct-child tangent handles.');
                }
                const tension=sourceKnot.tension;
                if(!Number.isFinite(tension)||tension<0||tension>1000)
                    throw Error('Invalid source Knot tension.');
                // A source Reversed spline swaps in/out in evaluator space;
                // remap handle presence into the new natural-order hierarchy.
                return {name:String(node.name||'Knot').slice(0,72),
                    rotation:{x:q.x,y:q.y,z:q.z,w:q.w},
                    tension,tangentsInKnotSpace:!!sourceKnot.tangentsInKnotSpace,
                    editTangentHandles:!!sourceKnot.editTangentHandles,
                    handleIn:!!(spline.reversed?handleOut:handleIn),
                    handleOut:!!(spline.reversed?handleIn:handleOut)};
            });
            if(retainedKnots.some(k=>Object.values(k.rotation).some(v=>!Number.isFinite(v))))
                throw Error('Invalid retained Knot rotation.');
            omittedData=omittedDataSummary(root,result.sourceIndices.map(i=>ordered[i]));
        }
        if(resampleFingerprint(root,spline)!==revision)
            throw Error('Source spline changed while planning resample.');
        const tr={
            position:{x:root.position.x,y:root.position.y,z:root.position.z},
            rotation:{x:root.rotation.x,y:root.rotation.y,z:root.rotation.z,w:root.rotation.w},
            scale:{x:root.scale.x,y:root.scale.y,z:root.scale.z},
        };
        // Geometry planning result must never override source identity
        // or the revision token used by the Editor's stale-Scene guard.
        return {...result,ok:true,revision,parentUuid:root.parent?.uuid||null,
            rootUuid:root.uuid,sourceName:root.name,
            dimension:spline.dimension,
            closed:spline.closed,samplesPerCurve:spline.samplesPerCurve,
            rootTransform:tr,containerAppearance,sourceCount,errorMode,space,
            ...(continuousBound?{continuousBound,proofStage:'planned-controls'}:{}),
            ...adaptiveEvidence,
            ...(simplifying?{retainedKnots,omittedData}:{})};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function queryResampleValid(rootUuid,revision){
    const root=resolve(rootUuid);
    const spline=root?.components.find(c=>classOf(c)==='Splines.SplineContainer');
    try {
        if(typeof revision!=='string'||!revision||resampleFingerprint(root,spline)!==revision)
            throw Error('Source spline or parent transform changed during resample.');
        return {ok:true};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
/** Read back only the newly allocated sibling and its exact Knot identities.
 * Re-prove the original-to-actual geometry, never just compare plan hashes. */
function queryTopologyCopyReadback(sourceUuid,targetUuid,revision,options){
    try{
        if(!options||!['local','world'].includes(options.space)||!['count','spacing','simplify','adaptive'].includes(options.mode)||
            !Number.isFinite(options.tolerance)||options.tolerance<.0001||options.tolerance>10000||
            !Array.isArray(options.knotUuids)||options.knotUuids.length<2||options.knotUuids.length>128||
            new Set(options.knotUuids).size!==options.knotUuids.length||options.knotUuids.some(x=>typeof x!=='string'||!x))
            throw Error('Invalid topology readback request.');
        const source=resolve(sourceUuid),target=resolve(targetUuid);
        const spline=source?.components.find(c=>classOf(c)==='Splines.SplineContainer');
        const copy=target?.components.find(c=>classOf(c)==='Splines.SplineContainer');
        if(!source||!target||source===target||!spline||!copy||copy.enabled===false||target.isValid===false||
            containerOf(target)!==target||target.parent!==source.parent||copy.closed!==spline.closed||
            copy.dimension!==spline.dimension||copy.reversed!==false||copy.samplesPerCurve!==spline.samplesPerCurve||
            typeof spline.verifyTopologyCopyReadback!=='function')
            throw Error('Incompatible or missing topology copy readback.');
        if(resampleFingerprint(source,spline)!==revision)throw Error('Source changed before topology readback.');
        const targetRevision=resampleFingerprint(target,copy);
        if(copy.knots.length!==options.knotUuids.length||copy.knots.some((k,i)=>k.node.uuid!==options.knotUuids[i]||k.node.parent!==target))
            throw Error('Topology copy Knot identity or order changed.');
        for(const k of copy.knots)for(const h of [k.tangentInHandle,k.tangentOutHandle])
            if(h&&(h.isValid===false||h.parent!==k.node))throw Error('Invalid topology copy tangent handle.');
        const a=queryKnotEditFrame(sourceUuid),b=queryKnotEditFrame(targetUuid);
        if(!a.ok||!b.ok||a.matrix.some((x,i)=>x!==b.matrix[i]))
            throw Error('Topology copy world transform differs from source.');
        const matrix=options.space==='world'?captureCopyWorldLinear(a.matrix):undefined;
        const indices=options.mode==='simplify'?options.sourceIndices:undefined;
        if(options.mode==='simplify'&&!Array.isArray(indices))throw Error('Missing Simplify readback source indices.');
        const boundaries=options.mode==='adaptive'?validateAdaptiveCopyBoundaries(options.adaptiveBoundaries,copy.knots.length,copy.closed):undefined;
        if(options.mode!=='adaptive'&&options.adaptiveBoundaries!==undefined||options.mode!=='simplify'&&options.sourceIndices!==undefined)
            throw Error('Unexpected topology readback mapping.');
        const continuousBound=validateContinuousCopyProof(spline.verifyTopologyCopyReadback(copy,options.tolerance,matrix,indices,boundaries,
            options.mode==='adaptive'?validateAdaptiveCornerAngle(options.cornerAngleDegrees):undefined),options.tolerance);
        if(resampleFingerprint(source,spline)!==revision||resampleFingerprint(target,copy)!==targetRevision)
            throw Error('Topology copy changed during readback.');
        return {ok:true,sourceUuid,targetUuid,revision,targetRevision,proofStage:'scene-readback',continuousBound};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function refreshPreview(uuid){
    const root=resolve(uuid);if(!root)return {ok:false,error:'Spline not found'};
    const {js}=require('cc');let count=0;
    const walk=(node)=>{
        for(const c of node.components){
            const name=js.getClassName(c);
            if(['Splines.SplineExtrude','Splines.SplineRoad','Splines.Spline2DPath','Splines.SplineMeshDeform'].includes(name)&&typeof c.rebuild==='function'){
                c.rebuild();count++;
            }
        }
        for(const child of node.children)walk(child);
    };
    walk(root);
    return {ok:true,rebuilds:count};
}
/** Rebuild only the selected Geometry Graph Renderer, without touching source
 * Spline/Knots or recording a Scene snapshot. A failed validation leaves its
 * previous generated Mesh intact; the component owns its own transient mesh.
 */
/** Read-only graph exchange preflight. Never modifies either JsonAsset or Node.
 * Scene supplies the serialized Component index for Editor native property writes.
 */
function queryGeometryGraphAsset(uuid){
    const node=resolve(uuid);
    if(!node||node.isValid===false)return {ok:false,error:'Select a Geometry Graph Node.'};
    const componentIndex=node.components.findIndex(c=>
        classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(componentIndex<0)return {ok:false,error:'Selected Node has no Geometry Graph Renderer.'};
    const comp=node.components[componentIndex];
    if(comp.enabled===false||typeof comp.activeGraphJson!=='function')
        return {ok:false,error:'Geometry Graph component is disabled or unavailable.'};
    try{
        const graphJson=comp.activeGraphJson();
        // Do not rely on `JSON.stringify(undefined)` when JsonAsset is missing.
        if(typeof graphJson!=='string'||graphJson.length>16384)
            throw Error('Invalid or oversized Geometry Graph content.');
        return {ok:true,componentIndex,graphJson,localGraphJson:comp.graphJson,assetMode:!!comp.useGraphAsset,
            assetName:comp.graphAsset?.name||null,
            assetUuid:typeof comp.graphAsset?.uuid==='string'?comp.graphAsset.uuid:null};
    }catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
/** Read native Profile Asset binding on the selected Graph renderer.
 * Never modifies any Scene fields or source JsonAssets.
 */
function queryGeometryProfileAsset(uuid,slot){
    if(!Number.isInteger(slot)||slot<0||slot>2)
        return {ok:false,error:'Profile Slot must be A/B/C (0–2).'};
    const node=resolve(uuid);
    if(!node||node.isValid===false)
        return {ok:false,error:'Select one Geometry Graph Renderer Node.'};
    const comp=node.components.find(c=>
        classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(!comp||comp.enabled===false)
        return {ok:false,error:'Selected Node has no active Geometry Graph Renderer.'};
    const asset=[comp.profileAssetA,comp.profileAssetB,comp.profileAssetC][slot];
    if(!asset||typeof asset.uuid!=='string'||!asset.uuid)
        return {ok:false,error:'Assign a native Profile JsonAsset to Slot '+['A','B','C'][slot]+'.'};
    return {ok:true,slot,assetUuid:asset.uuid,assetName:asset.name||null};
}
/** Read-only diagnostic: no Scene snapshot and no local/asset graph write.
 * If source frames are stale the component may perform its ordinary atomic
 * rebuild first; cold/warm profiling itself uses a separate CPU runner.
 */
function profileGeometryGraph(uuid){
    const node=resolve(uuid);
    if(!node||node.isValid===false)
        return {ok:false,error:'Select a Geometry Graph Renderer Node.'};
    const comp=node.components.find(c=>
        classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(!comp||comp.enabled===false||typeof comp.profileGraph!=='function')
        return {ok:false,error:'Selected Node has no active Geometry Graph profiler.'};
    try{return {ok:true,profile:comp.profileGraph()};}
    catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
/** Read-only paired Roll LOD diagnostic on the selected component. */
function profileGeometryGraphRollLod(uuid){
    const node=resolve(uuid);
    if(!node||node.isValid===false)return {ok:false,error:'Select an active Geometry Graph Renderer Node.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].profileRollLod!=='function')
        return {ok:false,error:'Select a Node with exactly one active Geometry Graph Renderer.'};
    try{return {ok:true,profile:comps[0].profileRollLod()};}
    catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
/** Read only: bake the current active graph, not a possibly stale live Mesh. */
function snapshotGeometryGraphForBake(uuid,includeRenderTangents=false){
    const node=resolve(uuid);
    if(!node||node.isValid===false)return {ok:false,error:'Select an active Geometry Graph Renderer Node.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].snapshotGeometryForBake!=='function')
        return {ok:false,error:'Select a Node with exactly one active Geometry Graph Renderer.'};
    try{return {ok:true,snapshot:comps[0].snapshotGeometryForBake(includeRenderTangents===true)};}
    catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
function snapshotGeometryGraphAlbedoForBake(uuid,outputId){
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false||
       typeof outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(outputId))
        return {ok:false,error:'Select an active renderer and output.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].snapshotGeometryAlbedoForBake!=='function')
        return {ok:false,error:'Select exactly one active Geometry Graph Renderer.'};
    try{return {ok:true,snapshot:comps[0].snapshotGeometryAlbedoForBake(outputId)};}
    catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
function snapshotGeometryGraphTexturedAlbedoForBake(uuid,outputId){
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false||typeof outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(outputId))
        return {ok:false,error:'Select an active renderer and output.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].snapshotGeometryTexturedAlbedoForBake!=='function')
        return {ok:false,error:'Select exactly one active Geometry Graph Renderer.'};
    try{return {ok:true,snapshot:comps[0].snapshotGeometryTexturedAlbedoForBake(outputId)};}
    catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
function snapshotGeometryGraphConstantOrmForBake(uuid,outputId){
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false||typeof outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(outputId))
        return {ok:false,error:'Select an active renderer and output.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].snapshotGeometryConstantOrmForBake!=='function')
        return {ok:false,error:'Select exactly one active Geometry Graph Renderer.'};
    try{return {ok:true,snapshot:comps[0].snapshotGeometryConstantOrmForBake(outputId)};}
    catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
function snapshotGeometryGraphSampledOrmForBake(uuid,outputId){
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false||typeof outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(outputId))
        return {ok:false,error:'Select an active renderer and output.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].snapshotGeometrySampledOrmForBake!=='function')
        return {ok:false,error:'Select exactly one active Geometry Graph Renderer.'};
    try{return {ok:true,snapshot:comps[0].snapshotGeometrySampledOrmForBake(outputId)};}
    catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
function snapshotGeometryGraphEmissiveForBake(uuid,outputId){
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false||typeof outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(outputId))
        return {ok:false,error:'Select an active renderer and output.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].snapshotGeometryEmissiveForBake!=='function')
        return {ok:false,error:'Select exactly one active Geometry Graph Renderer.'};
    try{return {ok:true,snapshot:comps[0].snapshotGeometryEmissiveForBake(outputId)};}
    catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
function snapshotGeometryGraphNormalForBake(uuid,outputId){
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false||typeof outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(outputId))
        return {ok:false,error:'Select an active renderer and output.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].snapshotGeometryNormalForBake!=='function')
        return {ok:false,error:'Select exactly one active Geometry Graph Renderer.'};
    try{return {ok:true,snapshot:comps[0].snapshotGeometryNormalForBake(outputId)};}
    catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
function snapshotGeometryGraphPbrForBake(uuid,outputId,level=0){
    if(![0,1,2].includes(level))return {ok:false,error:'Invalid export LOD level.'};
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false||typeof outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(outputId))
        return {ok:false,error:'Select an active renderer and output.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].snapshotGeometryPbrForBake!=='function')
        return {ok:false,error:'Select exactly one active Geometry Graph Renderer.'};
    try{return {ok:true,snapshot:comps[0].snapshotGeometryPbrForBake(outputId,level)};}
    catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
function snapshotGeometryGraphAllPbrForBake(uuid,level=0){
    if(![0,1,2].includes(level))return {ok:false,error:'Invalid export LOD level.'};
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false)return {ok:false,error:'Select an active renderer.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].snapshotGeometryAllPbrForBake!=='function')
        return {ok:false,error:'Select exactly one active Geometry Graph Renderer.'};
    try{return {ok:true,snapshot:comps[0].snapshotGeometryAllPbrForBake(level)};}
    catch(error){return {ok:false,error:String(error?.message||error)};}
}
function snapshotGeometryGraphPbrLodPackage(uuid,outputId,all){
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false||typeof all!=='boolean'||
       typeof outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(outputId))
        return {ok:false,error:'Select an active renderer and valid output.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].snapshotGeometryPbrLodPackage!=='function')
        return {ok:false,error:'Select exactly one active Geometry Graph Renderer.'};
    try{
        const scene=require('cc').director.getScene(),comp=comps[0];
        return {ok:true,snapshot:{...comp.snapshotGeometryPbrLodPackage(outputId,all),
            sourceIdentity:{sceneUuid:scene.uuid,nodeUuid:node.uuid,componentUuid:comp.uuid}}};
    }
    catch(error){return {ok:false,error:String(error?.message||error)};}
}
function queryPbrAssignment(uuid,outputId){
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false||typeof outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(outputId))
        return {ok:false,error:'Select an active renderer and output.'};
    const comps=node.components.filter(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(comps.length!==1||comps[0].enabled===false||typeof comps[0].snapshotPbrAssignment!=='function')
        return {ok:false,error:'Select exactly one active Geometry Graph Renderer.'};
    try{
        const comp=comps[0],scene=require('cc').director.getScene();
        return {ok:true,sceneUuid:scene.uuid,componentUuid:comp.uuid,componentIndex:node.components.indexOf(comp),
            ...comp.snapshotPbrAssignment(outputId)};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
/** Read saved original assets directly, never change a renderer property. */
async function queryPbrRecordedSources(uuid,outputId,refs){
    try{
        const before=queryPbrAssignment(uuid,outputId);
        if(!before.ok)throw Error(before.error);
        const indices=before.groups.flatMap((g,i)=>g.outputId===outputId?[i]:[]);
        const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:@[0-9a-f]{5,32})?$/i;
        if(!Array.isArray(refs)||refs.length!==indices.length||Array.from(refs).some((r,i)=>r?.index!==indices[i]||typeof r.uuid!=='string'||!UUID.test(r.uuid)))
            throw Error('Invalid recorded source material refs.');
        // Only allow refs actually stored on this renderer, not arbitrary loads.
        const record=JSON.parse(before.history||'{"records":[]}').records?.find(r=>r.outputId===outputId);
        if(JSON.stringify(record?.original)!==JSON.stringify(refs)||JSON.stringify(record?.groups)!==JSON.stringify(before.groups))
            throw Error('Recorded original references or material layout changed.');
        const cc=require('cc'),node=resolve(uuid),comp=node.components[before.componentIndex];
        const check=()=>{
            const now=queryPbrAssignment(uuid,outputId);
            if(!now.ok||JSON.stringify(now)!==JSON.stringify(before)||resolve(uuid)!==node||node.components[before.componentIndex]!==comp)
                throw Error('Renderer changed during source content capture.');
        };
        const cache=new Map(),materials=[];
        for(const r of refs){
            if(!cache.has(r.uuid)){
                const m=await new Promise((resolve,reject)=>cc.assetManager.loadAny(r.uuid,(error,value)=>error?reject(error):resolve(value)));
                check();
                if(!(m instanceof cc.Material)||!m.isValid||m.uuid!==r.uuid)throw Error('Recorded source Material unavailable: '+r.uuid);
                cache.set(r.uuid,m);
            }
            materials.push(cache.get(r.uuid));
        }
        check();
        return {ok:true,output:comp.snapshotPbrRecordedSources(outputId,materials)};
    }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function rebuildGeometryGraph(uuid){
    const node=resolve(uuid);
    if(!node||node.isValid===false)return {ok:false,error:'Select an active Geometry Graph Renderer Node.'};
    const comp=node.components.find(c=>classOf(c)==='Splines.SplineGeometryGraphRenderer');
    if(!comp||comp.enabled===false||typeof comp.rebuild!=='function')
        return {ok:false,error:'Selected Node has no active SplineGeometryGraphRenderer.'};
    try{
        comp.rebuild();
        const info=typeof comp.getGraphMetrics==='function'?comp.getGraphMetrics():null;
        return {ok:true,metrics:info,
            message:'Graph mesh regenerated'+(info?' ('+info.computed+' nodes computed, '+info.reused+' cached)':'')+'.'};
    }catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
function rebuildComponent(uuid,expectedClass){
    const node=resolve(uuid);if(!node)return {ok:false,error:'Node not found'};
    const root=containerOf(node)||node;let count=0;
    const walk=(n)=>{
        for(const c of n.components)if(classOf(c)===expectedClass&&typeof c.rebuild==='function'){
            c.rebuild();count++;
        }
        for(const child of n.children)walk(child);
    };
    walk(root);
    return {ok:true,rebuilds:count,message:count+' component(s) rebuilt'};
}
function describeHandles(uuid){
    const knot=resolve(uuid),root=knot?containerOf(knot):null;
    if(!knot||!root||knot.parent!==root)return {ok:false,error:'Select a direct SplineKnot child.'};
    const k=knot.components.find(c=>classOf(c)==='Splines.SplineKnot');
    const spline=root.components.find(c=>classOf(c)==='Splines.SplineContainer');
    if(!k||!spline)return {ok:false,error:'Knot or SplineContainer not found'};
    if(k.tangentInHandle||k.tangentOutHandle)return {ok:true,hasHandles:true,rootUuid:root.uuid,inUuid:k.tangentInHandle?.isValid?k.tangentInHandle.uuid:null,outUuid:k.tangentOutHandle?.isValid?k.tangentOutHandle.uuid:null};
    const nodes=root.children.filter(n=>n.components.some(c=>classOf(c)==='Splines.SplineKnot'));
    const index=nodes.indexOf(knot);
    const resolved=spline.getNaturalResolvedKnots()[index];
    if(!resolved)return {ok:false,error:'Cannot evaluate knot'};
    const {Vec3,Quat}=require('cc');
    const inverse=Quat.invert(new Quat(),knot.rotation);
    const local=(value)=>{
        const v=Vec3.transformQuat(new Vec3(),new Vec3(value.x,value.y,value.z),inverse);
        return {x:v.x,y:v.y,z:v.z};
    };
    return {ok:true,hasHandles:false,rootUuid:root.uuid,inLocal:local(resolved.tangentIn),outLocal:local(resolved.tangentOut)};
}
function rebuildRoad(uuid){
    const node=resolve(uuid);if(!node)return {ok:false,error:'Không tìm thấy Node'};
    const container=containerOf(node);
    if(!container)return {ok:false,error:'Road cần SplineContainer ở ancestor hoặc trường Spline reference.'};
    // All roads below container are refreshed: allows a one-click road refresh
    // from both Road Inspector and Container Inspector, without an Editor panel.
    let count=0;
    const walk=(n)=>{
        for(const c of n.components)if(classOf(c)==='Splines.SplineRoad'&&typeof c.rebuild==='function'){
            c.rebuild();count++;
        }
        for(const child of n.children)walk(child);
    };
    walk(container);
    return {ok:true,message:count+' Road mesh đã cập nhật.',rebuilds:count};
}
function animate(uuid){
    const n=resolve(uuid);
    if(!n)return {found:false};
    const i=n.components.findIndex(c=>classOf(c)==='Splines.SplineAnimate');
    if(i<0)return {found:false};
    return {found:true,uuid:n.uuid,componentIndex:i,previewInEditor:!!n.components[i].previewInEditor};
}
function previewAnimate(uuid){
    const info=animate(uuid);if(!info.found)return {ok:false,error:'SplineAnimate not found'};
    const comp=resolve(uuid).components[info.componentIndex];
    if(typeof comp.previewAt!=='function')return {ok:false,error:'Reimport SplineAnimate.ts để dùng Editor Preview.'};
    const result=comp.previewPositionMode===1&&typeof comp.previewAtDistance==='function'
        ? comp.previewAtDistance(comp.previewDistance)
        : comp.previewPositionMode===2&&typeof comp.previewAtT==='function'
        ? comp.previewAtT(comp.previewProgress)
        : comp.previewAt(comp.previewProgress);
    return result?{ok:true,message:'Preview position applied.'}:{ok:false,error:'Chưa gán SplineContainer hoặc spline thiếu knot.'};
}
function restoreAnimate(uuid){
    const info=animate(uuid);if(!info.found)return {ok:false,error:'SplineAnimate not found'};
    const comp=resolve(uuid).components[info.componentIndex];
    if(typeof comp.restorePreview==='function')comp.restorePreview();
    return {ok:true,message:'Restored original transform.'};
}
function describeSplit(uuid){
    const knot=resolve(uuid),root=knot?containerOf(knot):null;
    if(!knot||!root)return {ok:false,error:'Không tìm thấy Knot / Container.'};
    const {js}=require('cc');
    const comp=root.components.find(c=>js.getClassName(c)==='Splines.SplineContainer');
    const nodes=root.children.filter(n=>n.components.some(c=>js.getClassName(c)==='Splines.SplineKnot'));
    const index=nodes.indexOf(knot);
    if(index<0||(!comp.closed&&index===nodes.length-1))return {ok:false,error:'Knot cuối trên spline mở không có segment sau nó.'};
    const next=nodes[(index+1)%nodes.length];
    const before=knot.components.find(c=>js.getClassName(c)==='Splines.SplineKnot');
    const after=next.components.find(c=>js.getClassName(c)==='Splines.SplineKnot');
    if(before.tangentInHandle||before.tangentOutHandle||after.tangentInHandle||after.tangentOutHandle)
        return {ok:false,error:'Split segment hiện chưa hỗ trợ knot dùng Tangent Handle Node. Hãy bỏ reference handle trước khi Split.'};
    try {
        const split=comp.describeSplitAfter(index,0.5);
        const {Vec3,Quat}=require('cc');
        const local=(vec,node)=>{
            const input=new Vec3(vec.x,vec.y,vec.z),inverse=Quat.invert(new Quat(),node.rotation);
            Vec3.transformQuat(input,input,inverse);
            return {x:input.x,y:input.y,z:input.z};
        };
        if(before.tangentsInKnotSpace){
            split.before.tangentIn=local(split.before.tangentIn,knot);
            split.before.tangentOut=local(split.before.tangentOut,knot);
        }
        if(after.tangentsInKnotSpace){
            split.after.tangentIn=local(split.after.tangentIn,next);
            split.after.tangentOut=local(split.after.tangentOut,next);
        }
        return {ok:true,rootUuid:root.uuid,firstUuid:knot.uuid,lastUuid:next.uuid,split};
    }
    catch(e){return {ok:false,error:String(e)};}
}
function moveKnot(uuid,position){
    const knot=resolve(uuid),root=knot?containerOf(knot):null;
    if(!knot||!root||knot.parent!==root)return {ok:false,error:'Knot không hợp lệ.'};
    const {js}=require('cc');
    const knots=root.children.filter(n=>n.components.some(c=>js.getClassName(c)==='Splines.SplineKnot'));
    const index=knots.indexOf(knot);
    if(index<0)return {ok:false,error:'Knot không có trong spline.'};
    const to=position==='up'?index-1:position==='down'?index+1:position==='after'?-1:NaN;
    if(position==='up'||position==='down'){
        if(to<0||to>=knots.length)return {ok:false,error:'Knot nằm ở đầu hoặc cuối.'};
        knot.setSiblingIndex(knots[to].getSiblingIndex());
        return {ok:true};
    }
    return {ok:false,error:'Invalid move.'};
}
function placeAfter(newUuid,previousUuid){
    const knot=resolve(newUuid),previous=resolve(previousUuid);
    if(!knot||!previous||!knot.parent||knot.parent!==previous.parent)return {ok:false,error:'Knot nodes must have same parent.'};
    knot.setSiblingIndex(previous.getSiblingIndex()+1);
    return {ok:true};
}

/** Inspector-only tool actions; never serialize temporary editor preview transforms. */
function executeTool(uuid,kind,action){
    const n=resolve(uuid);if(!n)return {ok:false,error:'Node not found'};
    const c=n.components.find(x=>classOf(x)===kind);
    if(!c)return {ok:false,error:'Component not found: '+kind};
    if(action==='preview'){if(!c.previewInEditor)return {ok:false,error:'Bật Preview in Editor trong Positioner trước khi preview.'};return {ok:!!c.preview(),message:'Spline Positioner preview applied; turn off Preview in Editor to restore.'};}
    if(action==='restore'){c.restore();return {ok:true,message:'Restored target transform.'};}
    if(action==='rebuild'){if(kind==='Splines.SplineObjectBender'&&!c.previewInEditor)return {ok:false,error:'Bật Preview in Editor trước khi uốn mesh trong Scene Editor.'};if(typeof c.rebuild!=='function')return {ok:false,error:'No rebuild method'};c.rebuild();return {ok:true,message:'Mesh regenerated.'};}
    if(action==='apply'){if(kind==='Splines.SplineMorph'&&!c.previewInEditor)return {ok:false,error:'Bật Preview in Editor trước khi Morph trong Scene Editor.'};if(typeof c.apply!=='function')return {ok:false,error:'No apply method'};return {ok:!!c.apply(),message:'Spline Morph applied.'};}
    if(action==='project'){
        const p=c.projectNow();
        return p?{ok:true,t:p.t,progress:p.progress,distance:p.distance,separation:p.separation,
            message:'Nearest: t='+p.t.toFixed(4)+', distance='+p.distance.toFixed(3)+', gap='+p.separation.toFixed(3)}:
            {ok:false,error:'Assign Spline and Source Node; spline needs at least 2 knots.'};
    }
    if(action==='length'){
        const length=c.getSpline()?.length;
        return Number.isFinite(length)?{ok:true,length,message:'Spline length (local units): '+length.toFixed(3)}:
            {ok:false,error:'Assign a valid SplineContainer.'};
    }
    return {ok:false,error:'Unknown tool action'};
}
/** Read-only, exact placement reason histogram for the selected Object
 * Controller. Never Respawns, instantiates, snapshots or edits source Nodes.
 * All physics/peer/geometry validation is delegated to previewPlacement().
 */
function queryPlacementSummary(uuid,includeRows=false,focusIndex=null){
    const node=resolve(uuid);
    if(!node||node.isValid===false)
        return {ok:false,error:'Select an active SplineObjectController Node.'};
    const comp=node.components.find(c=>classOf(c)==='Splines.SplineObjectController');
    if(!comp||comp.enabled===false||typeof comp.summarizePlacement!=='function')
        return {ok:false,error:'Selected Node has no active SplineObjectController.'};
    try{
        if(typeof includeRows!=='boolean')throw Error('Invalid placement report request.');
        if(focusIndex!==null&&(!includeRows||!Number.isInteger(focusIndex)||focusIndex<-1||focusIndex>2047))
            throw Error('Invalid placement inspection index.');
        const report=includeRows?comp.previewPlacementReport():null;
        const summary=report?report.summary:comp.summarizePlacement();
        if(!summary||!Number.isInteger(summary.total)||summary.total<0||
           summary.total>2048||!Number.isInteger(summary.accepted)||
           summary.accepted<0||summary.accepted>summary.total)
            throw Error('Placement summary returned an invalid result.');
        if(report){
            if(!Array.isArray(report.rows)||report.rows.length!==summary.total)
                throw Error('Invalid placement report row count.');
            if(focusIndex!==null){
                if(typeof comp.setPlacementInspection!=='function')throw Error('Placement inspection unavailable.');
                comp.setPlacementInspection(focusIndex,report);
            }
            return {ok:true,summary,rows:report.rows};
        }
        return {ok:true,summary};
    }catch(error){
        return {ok:false,error:String(error instanceof Error?error.message:error)};
    }
}
/** Plain, bounded IPC snapshot; never return native component references. */
function queryFollowerLaneDiagnostics(uuid){
    try{
        if(require('cc/env').EDITOR_NOT_IN_PREVIEW!==false)
            throw Error('Runtime Scene unavailable in Edit Mode or separate Preview process.');
        if(typeof uuid!=='string'||!uuid||uuid.length>128)throw Error('Invalid Spline Animate Node.');
        const node=resolve(uuid);
        if(!node||node.isValid===false||node.activeInHierarchy===false)throw Error('Select an active Spline Animate Node.');
        const matches=node.components.filter(c=>classOf(c)==='Splines.SplineAnimate');
        if(matches.length!==1||matches[0].enabled===false||matches[0].isValid===false||
            !('mappedJunctionWaitDiagnostic' in matches[0]))throw Error('Expected exactly one active Spline Animate.');
        return {ok:true,diagnostics:require('./SplineFollowerLaneDiagnostics').captureFollowerLaneDiagnostics(matches[0])};
    }catch(e){return {ok:false,error:String(e?.message||e).slice(0,512)};}
}
function queryJunctionLaneDiagnostics(uuid){
    try{
        if(require('cc/env').EDITOR_NOT_IN_PREVIEW!==true)throw Error('Lane Mapping authoring diagnostics require Edit Mode.');
        if(typeof uuid!=='string'||!uuid||uuid.length>128)throw Error('Invalid Junction Node.');
        const node=resolve(uuid);
        if(!node||node.isValid===false)throw Error('Select a valid Junction Node.');
        const matches=node.components.filter(c=>classOf(c)==='Splines.SplineJunction');
        if(matches.length!==1||matches[0].isValid===false||
            typeof matches[0].inspectLaneMapping!=='function')throw Error('Expected exactly one Junction.');
        return {ok:true,diagnostics:require('./SplineJunctionLaneDiagnostics').validateJunctionLaneDiagnostics(matches[0].inspectLaneMapping())};
    }catch(e){return {ok:false,error:String(e?.message||e).slice(0,512)};}
}
function queryLengthRuntimeDiagnostics(uuid){
    try{
        if(require('cc/env').EDITOR_NOT_IN_PREVIEW!==false)
            throw Error('Runtime Scene unavailable in Edit Mode or separate Preview process.');
        if(typeof uuid!=='string'||!uuid||uuid.length>128)throw Error('Invalid Length Monitor Node.');
        const node=resolve(uuid);
        if(!node||node.isValid===false||node.activeInHierarchy===false)throw Error('Select an active Length Monitor Node.');
        const matches=node.components.filter(c=>classOf(c)==='Splines.SplineLengthMonitor');
        if(matches.length!==1||matches[0].enabled===false||matches[0].isValid===false||
           typeof matches[0].getLengthDiagnostics!=='function')throw Error('Expected exactly one active Length Monitor.');
        return {ok:true,diagnostics:require('./SplineLengthDiagnostics').validateLengthDiagnostics(matches[0].getLengthDiagnostics())};
    }catch(e){return {ok:false,error:String(e?.message||e).slice(0,512)};}
}
function queryRouteRuntimeTelemetry(uuid){
    try{
        // The Editor Scene process is not necessarily the running game.
        // Never present the edit-scene clone as live telemetry.
        if(require('cc/env').EDITOR_NOT_IN_PREVIEW!==false)
            throw Error('Runtime Scene unavailable in Edit Mode or separate Preview process.');
        if(typeof uuid!=='string'||!uuid||uuid.length>128)throw Error('Invalid Route Controller Node.');
        const node=resolve(uuid);
        if(!node||node.isValid===false||node.activeInHierarchy===false)throw Error('Select an active Route Controller Node.');
        const matches=node.components.filter(c=>classOf(c)==='Splines.SplineRouteController');
        if(matches.length!==1||matches[0].enabled===false||matches[0].isValid===false||
           typeof matches[0].getItineraryTelemetry!=='function')throw Error('Expected exactly one active Route Controller.');
        return {ok:true,telemetry:require('./SplineRouteTelemetry').validateRouteTelemetry(matches[0].getItineraryTelemetry())};
    }catch(e){return {ok:false,error:String(e?.message||e).slice(0,512)};}
}
function authoredItineraryController(uuid){
    if(!require('cc/env').EDITOR_NOT_IN_PREVIEW)throw Error('Authored itinerary operations require Edit Mode.');
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false)throw Error('Select an active Route Controller Node.');
    const matches=node.components.filter(c=>classOf(c)==='Splines.SplineRouteController');
    if(matches.length!==1||matches[0].enabled===false||matches[0].isValid===false)throw Error('Expected exactly one active Route Controller.');
    return matches[0];
}
function queryAuthoredItineraryOrder(uuid,directional=false,fixedOrder=false){
    try{
        if(typeof directional!=='boolean'||typeof fixedOrder!=='boolean'||fixedOrder&&!directional)throw Error('Invalid itinerary optimization mode.');
        const controller=authoredItineraryController(uuid);
        if(fixedOrder){
            const {greedy,optimized,waypointCount,repeat,startDirection,guide}=controller.compareAuthoredFixedOrderItinerary();
            const message=s=>String(s??'').slice(0,500);
            const summarize=p=>({status:p.status,message:message(p.message),cost:p.cost,distance:p.distance,
                switchCount:p.switchCount,dwellSeconds:p.dwellSeconds,costSpace:p.costSpace,
                legs:p.legs.map(l=>({waypointIndex:l.waypointIndex,repeatReturn:l.repeatReturn,status:l.status,message:message(l.message),
                    startDirection:l.startDirection,arrivalDirection:l.arrivalDirection,cost:l.route?.cost??null,
                    distance:l.route?.distance??null,switchCount:l.route?.switchCount??null}))});
            return {ok:true,fixedOrder:true,waypointCount,repeat,startDirection,guide,greedy:summarize(greedy),
                optimized:{status:optimized.status,message:message(optimized.message),order:[...optimized.order],
                    plannerQueries:optimized.plannerQueries,visitedStates:optimized.visitedStates,
                    requiresCycleClosure:optimized.requiresCycleClosure,preservesAuthoredOrder:optimized.preservesAuthoredOrder,
                    preview:optimized.preview?summarize(optimized.preview):null}};
        }
        const {token,report,ordinary}=controller.prepareAuthoredWaypointOrder(directional);
        const summarize=r=>{
            const p=r.preview;
            return {token,status:r.status,message:r.message,order:[...r.order],repeat:r.fixedFirst,
                directional:r.alternativeArrivalDirections,requiresCycleClosure:r.requiresCycleClosure,
                ...(p?{cost:p.cost,distance:p.distance,switchCount:p.switchCount,dwellSeconds:p.dwellSeconds,costSpace:p.costSpace,
                    arrivals:p.legs.map(l=>l.arrivalDirection)}:{})};
        };
        return {ok:true,...summarize(report),...(ordinary?{ordinary:summarize(ordinary)}:{})};
    }catch(e){return {ok:false,error:String(e?.message||e)};}
}
function selectAuthoredFixedOrderGuide(uuid,token,page){
    try{
        if(!Number.isSafeInteger(token)||token<1||!Number.isInteger(page)||page<0||page>16)
            throw Error('Invalid fixed-order guide page request.');
        return {ok:true,guide:authoredItineraryController(uuid).selectAuthoredFixedOrderGuide(token,page)};
    }catch(e){return {ok:false,error:String(e?.message||e)};}
}
function clearAuthoredItineraryOrder(uuid){
    try{authoredItineraryController(uuid).clearAuthoredWaypointOrder();return {ok:true,message:'Optimized preview cleared.'};}
    catch(e){return {ok:false,error:String(e?.message||e)};}
}
function applyAuthoredItineraryOrder(uuid,token){
    try{
        const r=authoredItineraryController(uuid).applyAuthoredWaypointOrder(token);
        if(r.status==='rejected')return {ok:false,committed:false,error:r.message};
        return {ok:true,committed:r.status==='applied',message:r.message,order:r.order};
    }catch(e){return {ok:false,committed:false,error:String(e?.message||e)};}
}
function queryPopulationBatchSummary(uuid){
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false)
        return {ok:false,error:'Select an active Population Batch Controller Node.'};
    const matches=node.components.filter(c=>classOf(c)==='Splines.SplinePopulationBatchController');
    if(matches.length!==1||matches[0].enabled===false||matches[0].isValid===false||
       typeof matches[0].previewBatchPlacement!=='function')
        return {ok:false,error:'Expected exactly one active Population Batch Controller.'};
    try{
        const report=matches[0].previewBatchPlacement();
        const identity=c=>{
            if(!c?.node||typeof c.node.uuid!=='string'||!c.node.uuid||c.node.uuid.length>128)
                throw Error('Invalid batch member identity.');
            return {uuid:c.node.uuid,name:String(c.node.name||c.node.uuid).slice(0,120)};
        };
        if(!report||!Array.isArray(report.completed)||!Array.isArray(report.skipped)||
           report.completed.length+report.skipped.length+(report.failed?1:0)>64)
            throw Error('Invalid batch preview size.');
        const count=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
        const rows=report.completed.map(row=>{
            if(!row||!count(row.priority,32767)||!count(row.inputIndex,63)||
               !['ordinary','graph'].includes(row.mode)||!Array.isArray(row.internalPeers)||
               !Array.isArray(row.externalPeers)||row.internalPeers.length+row.externalPeers.length>16||
               !count(row.internalOccupantCount,32768)||!count(row.externalOccupantCount,32768)||
               typeof row.publishesRoot!=='boolean'||!row.summary||
               !count(row.summary.total,2048)||!count(row.summary.accepted,row.summary.total)||
               row.summary.rejected!==row.summary.total-row.summary.accepted||
               !Array.isArray(row.acceptedIndices)||row.acceptedIndices.length!==row.summary.accepted||
               row.acceptedIndices.some((n,i)=>!count(n,2047)||(i>0&&n<=row.acceptedIndices[i-1])))
                throw Error('Invalid batch placement row.');
            // Explicitly copy bounded primitive diagnostics. Slots are local
            // to this member; never aggregate numeric slots across owners.
            const byReason={},examples={};
            for(const reason of ['accepted','surface','collider','peer','exclusion','density','spacing']){
                const n=row.summary.byReason?.[reason];
                if(!count(n,row.summary.total))throw Error('Invalid batch rejection count.');
                byReason[reason]=n;
                if(reason!=='accepted'){
                    const sample=row.summary.examples?.[reason];
                    if(!Array.isArray(sample)||sample.length>3||sample.some(n=>!count(n,2047)))
                        throw Error('Invalid batch rejection examples.');
                    examples[reason]=sample.slice();
                }
            }
            if(Object.values(byReason).reduce((a,b)=>a+b,0)!==row.summary.total||byReason.accepted!==row.summary.accepted)
                throw Error('Invalid batch reason totals.');
            const variants=row.summary.prefabVariants;
            if(!Array.isArray(variants)||variants.length>2048)throw Error('Invalid batch Prefab variant summary.');
            let lastSlot=-1,variantTotal=0;
            const prefabVariants=Array.from(variants,v=>{
                if(!v||!Number.isSafeInteger(v.slot)||v.slot<=lastSlot||
                   !count(v.accepted,row.summary.accepted)||v.accepted===0)throw Error('Invalid batch Prefab variant count or order.');
                lastSlot=v.slot;variantTotal+=v.accepted;
                return {slot:v.slot,accepted:v.accepted};
            });
            if(variantTotal!==row.summary.accepted)throw Error('Invalid batch Prefab variant totals.');
            let graphStages;
            if(row.mode==='graph'){
                const stages=row.summary.graphStages;
                if(!Array.isArray(stages)||stages.length<3||stages.length>31)throw Error('Invalid batch Graph stage count.');
                const ids=new Set();let previous=0,rejected=0;
                const distributions=['count','spacing','random','jitter'];
                const filters=['range','density','spatialDensity','textureDensity','terrainDensity','materialDensity','offset','rotation','scale','align','surface','obstacle','sharedOccupancy'];
                graphStages=Array.from(stages,(s,i)=>{
                    if(!s||typeof s.id!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(s.id)||ids.has(s.id)||
                       !(i===0?distributions:i===stages.length-2?['prefab']:i===stages.length-1?['output']:filters).includes(s.type)||
                       ![s.input,s.output,s.rejected].every(n=>count(n,2048))||s.input!==previous||
                       (i===0?(s.output!==row.summary.total||s.rejected!==0):s.output+s.rejected!==s.input)||
                       !Array.isArray(s.examples)||s.examples.length!==Math.min(s.rejected,3)||
                       Array.from(s.examples).some((n,j)=>!count(n,2047)||(j>0&&n<=s.examples[j-1])))
                        throw Error('Invalid batch Graph stage statistics.');
                    ids.add(s.id);previous=s.output;rejected+=s.rejected;
                    return {id:s.id,type:s.type,input:s.input,output:s.output,rejected:s.rejected,examples:s.examples.slice()};
                });
                if(previous!==row.summary.accepted||rejected!==row.summary.rejected)
                    throw Error('Invalid batch Graph stage totals.');
            }else if(row.summary.graphStages!==undefined)throw Error('Unexpected batch Graph stages for ordinary member.');
            return {...identity(row.controller),priority:row.priority,inputIndex:row.inputIndex,mode:row.mode,
                internalPeers:row.internalPeers.map(identity),externalPeers:row.externalPeers.map(identity),
                internalOccupantCount:row.internalOccupantCount,externalOccupantCount:row.externalOccupantCount,
                publishesRoot:row.publishesRoot,spawnOnStart:row.spawnOnStart===true,rebuildOnChange:row.rebuildOnChange===true,
                acceptedExamples:row.acceptedIndices.slice(0,3),acceptedIndices:row.acceptedIndices.slice(),
                summary:{total:row.summary.total,accepted:row.summary.accepted,rejected:row.summary.rejected,byReason,examples,prefabVariants,
                    ...(graphStages?{graphStages}:{})}};
        });
        const total=rows.reduce((n,r)=>n+r.summary.total,0),accepted=rows.reduce((n,r)=>n+r.summary.accepted,0);
        if(report.total!==total||report.accepted!==accepted||report.rejected!==total-accepted||
           (!report.failed&&(report.skipped.length||report.error))|| (report.failed&&!report.error))
            throw Error('Invalid batch preview totals.');
        return {ok:true,summary:{rows,total,accepted,rejected:total-accepted,
            failed:report.failed?identity(report.failed):null,error:report.failed?String(report.error).slice(0,500):null,
            skipped:report.skipped.map(identity)}};
    }catch(error){return {ok:false,error:String(error?.message||error).slice(0,500)};}
}
/** Explicit Edit-mode mutation; the component validates environment and
 * owns synchronous staging/rollback. Main records history after publication. */
function respawnPopulationBatch(uuid){
    const node=resolve(uuid);
    if(!node||node.isValid===false||node.activeInHierarchy===false)
        return {ok:false,committed:false,error:'Select an active Population Batch Controller Node.'};
    const matches=node.components.filter(c=>classOf(c)==='Splines.SplinePopulationBatchController');
    if(matches.length!==1||matches[0].enabled===false||matches[0].isValid===false||
       typeof matches[0].respawnEditorBatch!=='function')
        return {ok:false,committed:false,error:'Expected exactly one active Population Batch Controller.'};
    let committed=false;
    try{
        const result=matches[0].respawnEditorBatch();
        committed=true;
        if(!result||!Array.isArray(result.completed)||result.completed.length<1||result.completed.length>64||
           !Array.isArray(result.cleanupErrors))throw Error('Invalid committed batch report.');
        const ids=new Set();
        const completed=result.completed.map(row=>{
            const n=row?.controller?.node;
            if(!n||typeof n.uuid!=='string'||!n.uuid||n.uuid.length>128||ids.has(n.uuid)||
               !Number.isInteger(row.count)||row.count<0||row.count>2048)throw Error('Invalid committed batch member.');
            ids.add(n.uuid);
            return {uuid:n.uuid,name:String(n.name||n.uuid).slice(0,120),count:row.count};
        });
        const total=completed.reduce((n,r)=>n+r.count,0);
        const cleanupErrors=result.cleanupErrors.slice(0,8).map(x=>String(x).slice(0,500));
        return {ok:true,committed:true,completed,total,cleanupErrors,
            message:'Respawned '+total+' instances across '+completed.length+' controllers.'};
    }catch(error){
        const message=String(error?.message||error).slice(0,1000);
        // A rollback failure must not masquerade as a clean preflight failure.
        return {ok:false,committed:committed?true:/rollback failed/i.test(message)?null:false,error:message};
    }
}
function spawnPrefabs(uuid,kind,action){
    const node=resolve(uuid);
    if(!node)return {ok:false,error:'Node not found.'};
    const className=kind==='instantiate'?'Splines.SplineInstantiate':kind==='objectController'?'Splines.SplineObjectController':null;
    if(!className||!['spawn','respawn','clear'].includes(action))return {ok:false,error:'Unsupported spawn action.'};
    const comp=node.components.find(c=>classOf(c)===className);
    if(!comp)return {ok:false,error:'Missing '+className};
    try{
        const before=comp.spawnedRoot?.isValid?comp.spawnedRoot.children.length:0;
        const count=action==='clear'?(comp.clear(),0):comp[action]();
        const after=comp.spawnedRoot?.isValid?comp.spawnedRoot.children.length:0;
        return {ok:true,count:after,changed:action==='respawn'||before!==after,message:action==='clear'?'Cleared spawned nodes.':
            action==='spawn'&&before>0?'Scene instances already exist; no duplicates created.':
            'Spawned '+after+' prefab instances in Scene Hierarchy.'};
    }catch(error){return {ok:false,error:String(error)};}
}
const junctionScene=require('./SplineJunctionScene').createJunctionScene({
    resolve,classOf,queryKnotEditFrame,
    sceneId:()=>require('cc').director.getScene()?.uuid,
    sceneRoot:()=>require('cc').director.getScene(),
});
/** Read-only editor diagnostic. Never writes Junction, Phases or Scene state. */
function queryTrafficConflicts(uuid){
    const node=resolve(uuid);
    if(!node)return {ok:false,error:'Select the Node containing a SplineTrafficController.'};
    const comp=node.components.find(c=>classOf(c)==='Splines.SplineTrafficController');
    if(!comp||typeof comp.diagnoseConflicts!=='function')
        return {ok:false,error:'Node does not have SplineTrafficController.'};
    try{return {ok:true,...comp.diagnoseConflicts()};}
    catch(error){return {ok:false,error:String(error instanceof Error?error.message:error)};}
}
exports.methods={...junctionScene,queryFollowerLaneDiagnostics,queryJunctionLaneDiagnostics,queryLengthRuntimeDiagnostics,queryRouteRuntimeTelemetry,selectAuthoredFixedOrderGuide,queryAuthoredItineraryOrder,clearAuthoredItineraryOrder,applyAuthoredItineraryOrder,snapshotGeometryGraphForBake,snapshotGeometryGraphAlbedoForBake,snapshotGeometryGraphTexturedAlbedoForBake,snapshotGeometryGraphConstantOrmForBake,snapshotGeometryGraphSampledOrmForBake,snapshotGeometryGraphEmissiveForBake,snapshotGeometryGraphNormalForBake,snapshotGeometryGraphPbrForBake,snapshotGeometryGraphAllPbrForBake,snapshotGeometryGraphPbrLodPackage,queryPbrAssignment,queryPbrRecordedSources,queryGeometryGraphAsset,queryGeometryProfileAsset,rebuildGeometryGraph,profileGeometryGraph,profileGeometryGraphRollLod,queryExampleGallery,queryPbrLodGroupScene,queryPbrLodAlignment,createPbrLodGroupHierarchy,validatePbrLodPackageHierarchy,verifyPbrLodGroupIntegrity,auditPbrLodGroupHierarchy,capturePbrLodCreationLifecycleScene,capturePbrLodSerializationHierarchy,inspectPbrLodTextureHierarchy,queryScenePbrLodHealth,revalidatePbrLodOriginalHierarchy,planPbrLodBaselineRefresh,commitPbrLodBaselineRefresh,rollbackPbrLodBaselineRefresh,queryTrafficConflicts,queryPlacementSummary,queryPopulationBatchSummary,respawnPopulationBatch,spawnPrefabs,executeTool,querySpline:query,querySvgGeometry,querySvgGroupGeometry,queryJsonGeometry,querySplineAuthoring,querySplineAuthoringGroup,queryAuthoringGroupWrapper,restoreAuthoringComponentArrays,restoreAuthoringSplineReference,restoreAuthoringPrefabAssets,restoreAuthoringMaterialAssets,restoreAuthoringMaterialSourceAssets,restoreAuthoringTerrainAsset,restoreAuthoringTerrainColliderAsset,restoreAuthoringColliderMeshAsset,restoreAuthoringDeformMeshAsset,restoreAuthoringBenderRestAssets,verifyPortableAuthoringBender,rebuildPortableAuthoringDeform,restoreAuthoringGraphInputAssets,restoreAuthoringSharedGraphAsset,rebuildPortableAuthoringGraph,queryKnotEditFrame,listSurfaceTargets,snapToSurfaceTarget,queryKnotOrientations,queryKnotBatchState,queryArcDistribution,queryResamplePlan,queryResampleValid,queryTopologyCopyReadback,refreshPreview,rebuildRoad,rebuildComponent,describeHandles,queryAnimate:animate,previewAnimate,restoreAnimate,describeSplit,moveKnot,placeAfter};
exports.load=function(){};exports.unload=function(){};
