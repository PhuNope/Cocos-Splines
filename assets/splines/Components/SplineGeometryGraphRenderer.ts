import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {_decorator,CCBoolean,Component,MeshRenderer,Mesh,Material,JsonAsset,Vec3,Vec4,Mat4,Node,Texture2D,gfx,utils,Collider,MeshCollider,RigidBody,PhysicsSystem,geometry} from 'cc';
import {SplineContainer} from '../Core/SplineContainer';
import {SplineNoise} from './SplineNoise';
import {RoadFrame,RoadGeometry} from '../Core/SplineRoadMath';
import {generateGraphTangents,captureGraphNormalFrames} from '../Core/SplineGeometryTangents';
import {SplineGraphColliderBinding} from '../Core/SplineGraphColliderBinding';
import {SplineGraphChunkBinding} from '../Core/SplineGraphChunkBinding';
import {selectGraphLod,reduceGraphLodSource,graphLodPathDistance,supportsGraphLod,supportsRollAwareGraphLod} from '../Core/SplineGraphLodMath';
import type {GraphLodLevel} from '../Core/SplineGraphLodMath';
import type {GraphChunkTransaction} from '../Core/SplineGraphChunkBinding';
import type {GraphMultiMeshChunk} from '../Core/SplineGeometryGraphMultiMesh';
import type {CollisionGeometry} from '../Core/SplineGraphCollisionMath';
import {createWorldFrameField} from '../Core/SplineWorldFrames';
import {buildMeshGizmoLines,MeshGizmoLines} from '../Core/SplineMeshGizmos';
import {DEFAULT_GEOMETRY_GRAPH,GeometryGraphRunner,parseGeometryGraph,GeometryGraphProfile,GeometryGraphPlan,GeometryGraphContext,GeometryGraphSplineSource,GeometryRollSamplingDiagnostic,GeometryRollReductionDiagnostic,GeometryRollLodDiagnostic,GeometryOrdinaryLodDiagnostic,GeometryGraphMeshStatistics,graphProfileSlots,compileGraphNoiseField}
    from '../Core/SplineGeometryGraph';
import {parseGraphProfileAsset} from '../Core/SplineProfileExtrudeMath';
import {readGraphSourceMeshAsset,graphMeshDataFingerprint}
    from '../Core/SplineGraphMeshAssetReader';
import {GraphMaterialGroup,createGraphMultiOutputMesh,graphMultiMeshGizmoGeometry,resolveGraphOutputOrder,graphOutputMeshSourceSlots}
    from '../Core/SplineGeometryGraphMultiMesh';
import {registerGizmos} from 'db://cocos-gizmos/RegisterGizmos';
import {SplineGeometryGraphGizmos} from '../Editor/SplineMeshDrawers';

const {ccclass,property,menu,executeInEditMode,requireComponent}=_decorator;
/** First procedural graph consumer (Phase 4.1). One explicit Spline source,
 * typed path operations and a Ribbon mesh output. No source asset mutation,
 * no unsandboxed graph scripts and no manual MeshRenderer mesh overwrite
 * except for instances owned by this component.
 */
@ccclass('Splines.SplineGeometryGraphRenderer')
@registerGizmos(SplineGeometryGraphGizmos)
@menu('Splines/Procedural Geometry Graph')
@executeInEditMode(true)
@requireComponent(MeshRenderer)
export class SplineGeometryGraphRenderer extends Component {
    @property({type:SplineContainer,tooltip:'Source spline. Never modified by graph execution.'})
    spline:SplineContainer|null=null;
    @property({type:SplineContainer,tooltip:'Optional independent Spline source slot B (1).'})
    splineB:SplineContainer|null=null;
    @property({type:SplineContainer,tooltip:'Optional independent Spline source slot C (2).'})
    splineC:SplineContainer|null=null;
    @property({multiline:true,tooltip:'Versioned typed graph JSON v1/v2 (multi-output).'})
    graphJson=DEFAULT_GEOMETRY_GRAPH;
    /** Editor canvas coordinates only. Kept separate from graphJson so dragging
     * cards never invalidates the geometry/frame cache. Serialized with Scene.
     */
    @property({tooltip:'Visual Graph layout only (positions JSON); does not change generated geometry.'})
    graphLayoutJson='{}';
    @property({tooltip:'Opt-in: use a shared Cocos JsonAsset graph instead of local graphJson.'})
    useGraphAsset=false;
    @property({type:JsonAsset,tooltip:'Drag a .json graph from Assets. Shared and read-only for all referencing renderers.'})
    graphAsset:JsonAsset|null=null;
    /** V2: select an Output Node by ID. Empty means the graph's default
     * `output`. A renderer owns one MeshRenderer; use multiple renderers
     * referencing the same JsonAsset to display multiple branches.
     */
    @property({tooltip:'V2 graph: optional Output Node ID (e.g. outputBranch). Empty uses graph default.'})
    outputId='';
    /** Opt-in: each V2 Output Node becomes one material primitive in this
     * same MeshRenderer. No children/components are created.
     * Material order defaults to lexicographically sorted Output IDs.
     * A renderer-local Output Order override can change the mapping.
     */
    @property({tooltip:'V2 only: render all 2–4 graph outputs as material submeshes in one MeshRenderer.'})
    renderAllOutputs=false;
    /** Optional per-renderer permutation; never writes shared JsonAsset. */
    @property({tooltip:'Render All Outputs: comma-separated Output Node IDs in Material A/B/C/D slot order.'})
    outputOrder='';
    /** Input slot for optional typed graph meshAsset nodes. This is a native
     * project Mesh reference, never raw vertex data in graph JSON.
     */
    @property({type:Mesh,tooltip:'Readable Mesh Asset for slot A.'})
    sourceMesh:Mesh|null=null;
    @property({type:Mesh,tooltip:'Mesh Asset slot 1, for meshAsset node with Slot B (1).'})
    sourceMeshB:Mesh|null=null;
    @property({type:Mesh,tooltip:'Mesh Asset slot 2, for meshAsset node with Slot C (2).'})
    sourceMeshC:Mesh|null=null;
    /** Opt-in submesh selectors for readable imported models with 1–4 submeshes.
     * Each source slot still creates one mesh output per renderer; no changes to
     * Cocos Material slots or child Nodes are made automatically.
     */
    @property({min:0,max:3,step:1,tooltip:'Source Mesh A: imported submesh index 0–3. Requires Allow Data Access. 0 keeps legacy behavior.'})
    sourceSubMesh=0;
    @property({min:0,max:3,step:1,tooltip:'Source Mesh B: imported submesh index 0–3. Must exist in the assigned Mesh.'})
    sourceSubMeshB=0;
    @property({min:0,max:3,step:1,tooltip:'Source Mesh C: imported submesh index 0–3. Must exist in the assigned Mesh.'})
    sourceSubMeshC=0;
    /** Optional data-only JsonAsset profiles; Extrude nodes opt in with
     * profileSlot 0/1/2. Existing preset graphs do not read these assets.
     */
    @property({type:JsonAsset,tooltip:'Extrude Profile Slot A: cocos-splines/profile v1 polygon JsonAsset.'})
    profileAssetA:JsonAsset|null=null;
    @property({type:JsonAsset,tooltip:'Extrude Profile Slot B: independent authored polygon JsonAsset.'})
    profileAssetB:JsonAsset|null=null;
    @property({type:JsonAsset,tooltip:'Extrude Profile Slot C: independent authored polygon JsonAsset.'})
    profileAssetC:JsonAsset|null=null;
    /** Imported FBX/glTF Materials are on the model MeshRenderer, not the
     * Mesh geometry asset. These are read-only source renderer references.
     */
    @property({tooltip:'Render All Outputs only: read matching submesh Materials from imported model MeshRenderer(s).'})
    autoBindImportedMaterials=false;
    @property({type:MeshRenderer,tooltip:'Mesh slot A: imported model MeshRenderer using the SAME Source Mesh A.'})
    materialSourceRenderer:MeshRenderer|null=null;
    @property({type:MeshRenderer,tooltip:'Mesh slot B: imported model MeshRenderer using the SAME Source Mesh B.'})
    materialSourceRendererB:MeshRenderer|null=null;
    @property({type:MeshRenderer,tooltip:'Mesh slot C: imported model MeshRenderer using the SAME Source Mesh C.'})
    materialSourceRendererC:MeshRenderer|null=null;
    /** Active V1/V2 graph text for read-only export and rebuilding.
     * Serializing the asset is a content-based revision: updating its JSON
     * changes dependent renderers even when the asset UUID stays the same.
     */
    public activeGraphJson():string{
        if(!this.useGraphAsset)return this.graphJson;
        if(!this.graphAsset||!this.graphAsset.json)
            throw Error('Geometry Graph asset mode needs an assigned JsonAsset.');
        const payload=JSON.stringify(this.graphAsset.json);
        if(typeof payload!=='string'||payload.length<2||payload.length>16384)
            throw Error('Geometry Graph JsonAsset exceeds the supported 16 KiB JSON limit.');
        return payload;
    }
    @property({min:2,max:64,step:1,tooltip:'Sample resolution per Bezier segment. Full graph is evaluated on Rebuild.'})
    samplesPerCurve=12;
    @property({type:Material,tooltip:'Optional shared material; otherwise respects a manually assigned MeshRenderer material.'})
    material:Material|null=null;
    @property({type:Material,tooltip:'Physical material primitive 1 (output/group order). Empty respects MeshRenderer material.'})
    materialB:Material|null=null;
    @property({type:Material,tooltip:'Physical material primitive 2 (output/group order). Empty respects MeshRenderer material.'})
    materialC:Material|null=null;
    @property({type:Material,tooltip:'Physical material primitive 3 (output/group order). Empty respects MeshRenderer material.'})
    materialD:Material|null=null;
    /** Editor-authored material restore records; serialized with the Scene. */
    @property({visible:false})
    pbrMaterialHistory='';
    @property({tooltip:'Rebuild when graph, spline geometry, or output transform changes.'})
    rebuildOnChange=true;
    @property({tooltip:'Selected-only wireframe of generated mesh through Cocos-Gizmos v3.'})
    showMeshGizmos=false;
    @property({min:24,max:1200,step:1})
    gizmoEdgeLimit=300;

    @property({tooltip:'Generate a separate static triangle collider in Preview/runtime only.'})
    generateCollider=false;
    @property({type:typeof MeshCollider==='function'?MeshCollider:Component,tooltip:'Empty non-convex MeshCollider on this Node, with zero center and no RigidBody.'})
    colliderTarget:MeshCollider|null=null;

    @property({type:CCBoolean,tooltip:'Emit tangent XYZW for normal maps. Requires valid indexed UVs.'})
    generateTangents=false;
    @property({tooltip:'Preview/runtime only: split visual geometry into independently rendered child meshes.'})
    runtimeChunking=false;
    @property({min:256,max:8192,step:256,tooltip:'Maximum triangles per chunk (256–8192, step 256).'})
    chunkTriangles=4096;
    @property({tooltip:'Preview/runtime: reduce visual path samples by camera distance; collider stays full resolution.'})
    runtimeLod=false;
    @property({type:Node,tooltip:'Explicit camera or observer Node. Missing target uses full resolution.'})
    lodTarget:Node|null=null;
    @property({min:1,max:80000,step:1,tooltip:'LOD1 distance in world units from the sampled source paths.'})
    lodNearDistance=20;
    @property({min:2,max:100000,step:1,tooltip:'LOD2 distance; at least 1.25 times LOD1 distance.'})
    lodFarDistance=60;
    private _lodLevel:GraphLodLevel=0;
    private _lodRunners=[new GeometryGraphRunner(),new GeometryGraphRunner()];
    private _collisionBase='';
    public getRenderedLodLevel():number{return this._lodLevel;}
    private desiredLod(plan:GeometryGraphPlan,frames:Map<number,GeometryGraphSplineSource>):GraphLodLevel{
        if(EDITOR_NOT_IN_PREVIEW||!this.runtimeLod||!this.lodTarget||
           this.lodTarget.isValid===false||this.lodTarget.activeInHierarchy===false||!(supportsGraphLod(plan.nodes)||supportsRollAwareGraphLod(plan.nodes)))
            return 0;
        const m=this.node.worldMatrix,p=this.lodTarget.worldPosition;
        if(!p)return 0;
        const distance=graphLodPathDistance(p,[...frames.values()],v=>({
            x:m.m00*v.x+m.m04*v.y+m.m08*v.z+m.m12,
            y:m.m01*v.x+m.m05*v.y+m.m09*v.z+m.m13,
            z:m.m02*v.x+m.m06*v.y+m.m10*v.z+m.m14,
        }));
        if(!Number.isFinite(distance))return 0;
        return selectGraphLod(distance,this.lodNearDistance,this.lodFarDistance,this._lodLevel);
    }
    private checkLodMaterialGroups(a:import('../Core/SplineRoadMath').RoadGeometry,b:import('../Core/SplineRoadMath').RoadGeometry):void{
        const slots=(g:typeof a)=>[...new Set(g.triangleMaterialSlots??[0])].sort((x,y)=>x-y).join(',');
        if(slots(a)!==slots(b))throw Error('Graph LOD changes material groups. Use full resolution.');
    }
    private _chunks=new SplineGraphChunkBinding();
    public getRenderedChunkMeshes():Mesh[]{return this._chunks.meshes;}
    private chunkMaterials(renderer:MeshRenderer,slots:ReadonlyArray<number|null>,count:number):Material[]{
        const overrides=[this.material,this.materialB,this.materialC,this.materialD];
        const imported=this.importedMaterials(slots,overrides,renderer);
        return Array.from({length:count},(_,i)=>{
            const selected=overrides[i]||imported[i]||renderer.getSharedMaterial(i);
            if(selected)return selected;
            if(!this._fallback){this._fallback=new Material();this._fallback.initialize({effectName:'builtin-unlit'});}
            return this._fallback;
        });
    }
    private _collision=new SplineGraphColliderBinding();
    private _colliderIds=new WeakMap<MeshCollider,number>();
    private _nextColliderId=0;
    public getGeneratedColliderMesh():Mesh|null{return this._collision.ownedMesh;}
    private colliderSignature():unknown{
        if(EDITOR_NOT_IN_PREVIEW||!this.generateCollider)return null;
        const c=this.colliderTarget;
        if(!c)return ['missing'];
        let id=this._colliderIds.get(c);
        if(id===undefined){id=++this._nextColliderId;this._colliderIds.set(c,id);}
        let body=false,depth=0;
        for(let n:typeof this.node|null=this.node;n;n=n.parent){
            if(++depth>128||(typeof RigidBody==='function'&&n.getComponent(RigidBody))){body=true;break;}
        }
        return [id,c.node===this.node,c.node?.isValid,c.convex,c.center?.x,c.center?.y,c.center?.z,
            !!c.mesh&&!this._collision.isBoundTo(c),body];
    }
    private _mesh:Mesh|null=null;
    private _gizmo:MeshGizmoLines|null=null;
    private _fallback:Material|null=null;
    private _boundMaterials:(Material|null)[]=[];
    private _lastMaterialWarning='';
    private _subMeshCount=1;
    private _autoSourceSlots:(number|null)[]=[];
    private _renderedOutputIds:string[]=[];
    private _renderedMaterialGroups:GraphMaterialGroup[]=[];
    private _revision='';
    private _lastAttempt='';
    @property({type:[typeof Collider==='function'?Collider:Component],tooltip:'Explicit Conform Path targets (1–64 active 3D Colliders).'})
    conformColliders:Collider[]=[];
    private _conformRevision=0;
    private _conformTargetIds=new WeakMap<Collider,number>();
    private _nextConformTargetId=0;
    private conformTargetId(c:Collider):number|null{
        if(!c)return null;
        let id=this._conformTargetIds.get(c);
        if(id===undefined){id=++this._nextConformTargetId;this._conformTargetIds.set(c,id);}
        return id;
    }
    private _runner=new GeometryGraphRunner();
    private _splineFrameCache=new Map<number,GeometryGraphSplineSource>();
    private _parsedGraph:{json:string;plan:GeometryGraphPlan}|null=null;
    private _planParses=0;
    private _frameBuilds=0;
    private _frameReuses=0;
    public getPreparationTelemetry(){return {planParses:this._planParses,frameBuilds:this._frameBuilds,
        frameReuses:this._frameReuses,cachedSlots:this._splineFrameCache.size,
        cachedFields:new Set(this._splineFrameCache.values()).size};}
    /** Exact content key, not asset identity: nested JsonAsset edits are live.
     * Keep only one successfully parsed plan; invalid text cannot replace it. */
    private planFor(json:string):GeometryGraphPlan{
        if(this._parsedGraph?.json===json)return this._parsedGraph.plan;
        const plan=parseGeometryGraph(json);
        this._parsedGraph={json,plan};this._planParses++;return plan;
    }
    private _splineIds=new WeakMap<SplineContainer,number>();
    private _nextSplineId=0;
    public getMeshGizmoGeometry():MeshGizmoLines|null{return this._gizmo;}
    /** Output order for the currently committed generated Mesh only. */
    public getRenderedOutputIds():string[]{return this._renderedOutputIds.slice();}
    /** Physical submesh/material slot order, with local group IDs. */
    public getRenderedMaterialGroups():GraphMaterialGroup[]{return this._renderedMaterialGroups.map(g=>({...g}));}
    public getGraphMetrics():{computed:number;reused:number;nodes:number}{
        return this._runner.metrics;
    }
    /** Explicit cold/warm diagnostic without adding serialized Scene properties.
     * The isolated profiling runner never changes the live graph cache or
     * owned MeshRenderer; a stale spline frame cache is refreshed through the
     * regular atomic rebuild first.
     */
    public profileGraph():{
        cold:GeometryGraphProfile;warm:GeometryGraphProfile;
        graphVersion:number;outputId:string;sampledFrames:number;
        rollSampling:GeometryRollSamplingDiagnostic[];
        rollReduction:GeometryRollReductionDiagnostic[];
    }{
        const plan=this.planFor(this.activeGraphJson());
        const slots=this.splineSlots(plan);
        if(slots.some(slot=>this._splineFrameCache.get(slot)?.revision!==this.frameSignature(slot)))
            this.rebuild();
        const frameContext=this.splineFrameContext(plan,this._splineFrameCache);
        const selected=this.renderAllOutputs?'':
            (typeof this.outputId==='string'?this.outputId.trim():'');
        const runner=new GeometryGraphRunner();
        runner.setProfilingEnabled(true);
        const context={...frameContext,
            worldUvLinear:this.worldUvLinear(),
            ...this.graphMeshContext(plan),...this.graphProfileContext(plan),...this.graphConformContext(plan),...this.graphNoiseContext(plan)};
        runner.evaluate(plan,context,selected||undefined);
        const cold=runner.profile!;
        runner.evaluate(plan,context,selected||undefined);
        const warm=runner.profile!;
        return {
            cold,warm,graphVersion:plan.version??1,
            outputId:selected||plan.output,
            sampledFrames:context.frames.length,
            rollSampling:runner.rollSamplingDiagnostics,
            rollReduction:runner.rollReductionDiagnostics,
        };
    }
    /** Explicit paired LOD diagnostics on current inputs, isolated from
     * generated meshes and live LOD state. Uses the same Core generator
     * boundary policy as rendering/export. Not a GPU or continuous error test. */
    public profileRollLod():{
        levels:Array<{level:1|2;generators:GeometryRollLodDiagnostic[];ordinaryGenerators:GeometryOrdinaryLodDiagnostic[]}>;
        geometry:Array<{level:GraphLodLevel;generators:GeometryGraphMeshStatistics[];outputs:GeometryGraphMeshStatistics[]}>;
    }{
        const plan=this.planFor(this.activeGraphJson());
        if(!supportsRollAwareGraphLod(plan.nodes))throw Error('Graph is not eligible for Roll-aware LOD.');
        const frames=this.prepareSplineFrames(plan);
        const context={...this.splineFrameContext(plan,frames),worldUvLinear:this.worldUvLinear(),
            ...this.graphMeshContext(plan),...this.graphProfileContext(plan),...this.graphConformContext(plan),...this.graphNoiseContext(plan)};
        const selected=this.renderAllOutputs?'':this.outputId.trim();
        if(this.renderAllOutputs&&(plan.version!==2||!plan.outputs))
            throw Error('Roll LOD All Outputs requires a V2 graph.');
        const outputIds=this.renderAllOutputs?resolveGraphOutputOrder(plan.outputs!,this.outputOrder):[selected||plan.output];
        const generatorIds=plan.nodes.filter(n=>['ribbon','tube','extrude'].includes(n.type)).map(n=>n.id);
        const runner=new GeometryGraphRunner();
        const geometry:Array<{level:GraphLodLevel;generators:GeometryGraphMeshStatistics[];outputs:GeometryGraphMeshStatistics[]}>=[];
        const capture=(level:GraphLodLevel)=>{
            const read=(id:string)=>{
                const stats=runner.getMeshStatistics(id);
                if(!stats)throw Error('Roll LOD missing generated mesh: '+id);
                return stats;
            };
            geometry.push({level,generators:generatorIds.map(read),outputs:outputIds.map(read)});
        };
        runner.evaluate(plan,context,selected||undefined);capture(0);
        const levels=([1,2] as const).map(level=>{
            runner.evaluate(plan,{...context,rollLodLevel:level},selected||undefined);capture(level);
            return {level,generators:runner.rollLodDiagnostics,ordinaryGenerators:runner.ordinaryLodDiagnostics};
        });
        return {levels,geometry};
    }
    /** Explicit bake evaluates current inputs using an isolated runner.
     * No live cache, generated Mesh, scene property or source asset is changed. */
    public snapshotGeometryForBake(includeRenderTangents=false):{outputs:Array<{outputId:string;geometry:RoadGeometry}>}{
        return this.snapshotGeometryAtLod(0,includeRenderTangents);
    }
    /** Detached explicit LOD evaluation; never changes runtime LOD state or
     * the graph-owned mesh. Reduced samples use the same policy as runtime. */
    private snapshotGeometryAtLod(level:GraphLodLevel,includeRenderTangents=false):{outputs:Array<{outputId:string;geometry:RoadGeometry}>}{
        return this.snapshotGeometryLevels([level],includeRenderTangents)[0];
    }
    private snapshotGeometryLevels(levels:GraphLodLevel[],includeRenderTangents=false){
        if(levels.some(level=>level!==0&&level!==1&&level!==2))throw Error('Invalid export LOD level.');
        const plan=this.planFor(this.activeGraphJson());
        const rollAware=supportsRollAwareGraphLod(plan.nodes);
        if(levels.some(level=>level!==0)&&!supportsGraphLod(plan.nodes)&&!rollAware)throw Error('Graph contains nodes unsupported by LOD export.');
        const nextFrames=this.prepareSplineFrames(plan);
        const context={...this.splineFrameContext(plan,nextFrames),worldUvLinear:this.worldUvLinear(),
            ...this.graphMeshContext(plan),...this.graphProfileContext(plan),...this.graphConformContext(plan),...this.graphNoiseContext(plan)};
        const evaluate=(ctx:GeometryGraphContext)=>{
            const runner=new GeometryGraphRunner();
            if(this.renderAllOutputs){
                if(plan.version!==2||!plan.outputs)throw Error('Bake All Outputs requires a V2 graph.');
                const order=resolveGraphOutputOrder(plan.outputs,this.outputOrder),meshes=runner.evaluateOutputs(plan,ctx);
                return order.map(outputId=>({outputId,geometry:meshes[outputId]}));
            }
            const outputId=this.outputId.trim()||plan.output;
            return [{outputId,geometry:runner.evaluate(plan,ctx,outputId)}];
        };
        const full=evaluate(context);
        return levels.map(level=>{
        let outputs=full;
        if(level!==0){
            if(rollAware)outputs=evaluate({...context,rollLodLevel:level});
            else{
            const reduced=new Map<number,GeometryGraphSplineSource>(),bySource=new Map<GeometryGraphSplineSource,GeometryGraphSplineSource>();
            for(const [slot,source] of nextFrames){
                let field=bySource.get(source);
                if(!field){field=reduceGraphLodSource(source,level);bySource.set(source,field);}
                reduced.set(slot,field);
            }
            outputs=evaluate({...context,...this.splineFrameContext(plan,reduced)});
            }
            for(let i=0;i<outputs.length;i++){
                if(outputs[i].outputId!==full[i].outputId)throw Error('LOD output order changed.');
                this.checkLodMaterialGroups(full[i].geometry,outputs[i].geometry);
            }
        }
        return {outputs:outputs.map(o=>({...o,geometry:includeRenderTangents&&this.generateTangents?
            {...o.geometry,tangents:generateGraphTangents(o.geometry,'destination')}:o.geometry}))};
        });
    }
    /** Constant opaque base color, evaluated from actual builtin pass uniforms.
     * No GPU readback or inference of unsupported shader/texture behavior. */
    private albedoPass(material:Material,textured:boolean){
        const standard=material.effectName==='builtin-standard';
        if((!standard&&material.effectName!=='builtin-unlit')||material.technique!==0)
            throw Error('Constant Albedo requires opaque builtin-standard or builtin-unlit.');
        const pass=material.passes[0];
        if(!pass||pass.passIndex!==0||!pass.defines||!pass.blendState||
           pass.blendState.targets.some(t=>t.blend)||pass.blendState.isA2C)
            throw Error('Constant Albedo requires an initialized opaque base pass.');
        const enabled=(k:string)=>{const value=pass.defines[k];return value!==undefined&&value!==false&&value!==0;};
        if(enabled('USE_VERTEX_COLOR')||enabled('USE_ALPHA_TEST')||enabled('SAMPLE_FROM_RT')||
           (!textured&&(enabled('USE_ALBEDO_MAP')||enabled('USE_TEXTURE'))))
            throw Error('Constant/Textured Albedo does not support texture in constant mode, vertex color, alpha test or render textures.');
        if(textured&&(!enabled(standard?'USE_ALBEDO_MAP':'USE_TEXTURE')||
           (standard&&pass.defines.ALBEDO_UV!==undefined&&pass.defines.ALBEDO_UV!=='v_uv')))
            throw Error('Textured Albedo requires an active UV0 base texture.');
        const read=(name:string):Vec4=>{
            const handle=pass.getHandle(name);
            if(!handle)throw Error('Constant Albedo uniform missing: '+name);
            const v=pass.getUniform(handle,new Vec4());
            if(!v||![v.x,v.y,v.z,v.w].every(Number.isFinite))throw Error('Invalid constant albedo uniform.');
            return v;
        };
        const color=read(standard?'albedo':'mainColor');
        const scale=read(standard?'albedoScaleAndCutoff':'colorScaleAndCutoff');
        if(color.w!==1||[color.x,color.y,color.z,scale.x,scale.y,scale.z].some(n=>n<0))
            throw Error('Constant Albedo requires nonnegative opaque color.');
        const tint=[color.x*scale.x,color.y*scale.y,color.z*scale.z].map(n=>{
            if(!Number.isFinite(n)||n>1+1e-6)throw Error('Constant Albedo exceeds RGBA8 range.');return Math.min(1,n);
        });
        return {standard,read,tint};
    }
    private constantAlbedo(material:Material):number[]{
        return [...this.albedoPass(material,false).tint.map(n=>Math.round(255*(n<=.0031308?12.92*n:1.055*Math.pow(n,1/2.4)-.055))),255];
    }
    private texturedAlbedo(material:Material,slot:number){
        const {read,tint}=this.albedoPass(material,true);
        return {...this.textureBakeDescriptor(material,slot,'mainTexture',read('tilingOffset'),'srgb'),linearTint:tint,filterEncoded:true};
    }
    private textureBakeDescriptor(material:Material,slot:number,property:string,uv:Vec4,colorSpace:'srgb'|'linear'){
        const texture=material.getProperty(property,0);
        if(!(texture instanceof Texture2D)||!texture.image||texture.isCompressed||texture.isAlphaAtlas||
           texture.width!==texture.image.width||texture.height!==texture.image.height||!texture.image.uuid)
            throw Error('Textured Albedo requires an explicit uncompressed PNG ImageAsset on Texture2D.');
        const info=texture.getSamplerInfo();
        const wrap=(v:number)=>{if(v===gfx.Address.WRAP)return 'repeat';if(v===gfx.Address.CLAMP)return 'clamp';throw Error('Unsupported Textured Albedo wrap mode.');};
        if(!info||info.minFilter!==info.magFilter||![gfx.Filter.POINT,gfx.Filter.LINEAR].includes(info.minFilter)||
           info.mipFilter!==gfx.Filter.NONE||info.maxAnisotropy>1)
            throw Error('Textured Albedo requires matching nearest or linear filters, no mip filter or anisotropy.');
        // Cocos texture coordinates are treated as top-origin. Convert the
        // native transform to the CPU sampler's bottom-origin convention.
        return {slot,imageUuid:texture.image.uuid,width:texture.width,height:texture.height,
            wrapU:wrap(info.addressU),wrapV:wrap(info.addressV),filter:info.minFilter===gfx.Filter.POINT?'nearest':'bilinear',
            colorSpace,uvTransform:[uv.x,-uv.y,uv.z,1-uv.w]};
    }
    private resolveAlbedoMaterials(outputId:string,snapshot=this.snapshotGeometryForBake()){
        const target=snapshot.outputs.find(o=>o.outputId===outputId);
        if(!target)throw Error('Selected output is not rendered.');
        const renderer=this.getComponent(MeshRenderer);
        if(!renderer)throw Error('Constant Albedo requires a MeshRenderer.');
        const groups=snapshot.outputs.flatMap(o=>[...new Set(o.geometry.triangleMaterialSlots??[0])]
            .sort((a,b)=>a-b).map(slot=>({outputId:o.outputId,slot})));
        if(groups.length<1||groups.length>4)throw Error('Constant Albedo requires 1–4 material primitives.');
        const overrides=[this.material,this.materialB,this.materialC,this.materialD];
        const plan=this.planFor(this.activeGraphJson());
        const sources=this.renderAllOutputs&&this.autoBindImportedMaterials?
            graphOutputMeshSourceSlots(plan,snapshot.outputs.map(o=>o.outputId)):snapshot.outputs.map(()=>null);
        const sourceSlots=groups.map(g=>sources[snapshot.outputs.findIndex(o=>o.outputId===g.outputId)]);
        const imported=this.importedMaterials(sourceSlots,overrides,renderer);
        const sameLayout=groups.length===this._renderedMaterialGroups.length&&groups.every((g,i)=>
            g.outputId===this._renderedMaterialGroups[i].outputId&&g.slot===this._renderedMaterialGroups[i].slot);
        const materials:Array<{slot:number;material:Material}>=[];
        for(let i=0;i<groups.length;i++){
            const g=groups[i];
            if(g.outputId!==outputId)continue;
            let material=overrides[i]||imported[i];
            if(!material){
                const current=renderer.getSharedMaterial(i);
                if(!sameLayout||!current||current===this._fallback||current===this._boundMaterials[i])
                    throw Error('Assign an explicit material for physical slot '+i+' or rebuild with a matching manual material.');
                material=current;
            }
            materials.push({slot:g.slot,material});
        }
        return {target,materials};
    }
    public snapshotGeometryAlbedoForBake(outputId:string){
        const {target,materials}=this.resolveAlbedoMaterials(outputId);
        return {outputs:[{...target,albedoSlots:materials.map(({slot,material})=>({slot,rgba:this.constantAlbedo(material)}))}]};
    }
    public snapshotGeometryTexturedAlbedoForBake(outputId:string){
        return this.captureTexturedAlbedo(this.resolveAlbedoMaterials(outputId));
    }
    private captureTexturedAlbedo({target,materials}:ReturnType<SplineGeometryGraphRenderer['resolveAlbedoMaterials']>){

        const sourceDescriptors:Array<ReturnType<SplineGeometryGraphRenderer['texturedAlbedo']>>=[];
        const albedoSlots:Array<{slot:number;rgba:number[]}>=[];
        for(const {slot,material} of materials){
            const key=material.effectName==='builtin-standard'?'USE_ALBEDO_MAP':'USE_TEXTURE';
            const value=material.passes[0]?.defines?.[key];
            if(value!==undefined&&value!==false&&value!==0)sourceDescriptors.push(this.texturedAlbedo(material,slot));
            else albedoSlots.push({slot,rgba:this.constantAlbedo(material)});
        }
        return {outputs:[{...target,sourceDescriptors,albedoSlots}]};
    }
    /** Capture authored scalar channels only, not lighting or geometric AO.
     * builtin-standard v3.8.8 uses AO=1 when neither PBR nor AO map is active.
     */
    private captureOrmMaterial(material:Material,slot:number,sampled:boolean){
            if(material.effectName!=='builtin-standard'||material.technique!==0)
                throw Error('Constant ORM requires opaque builtin-standard material.');
            const pass=material.passes[0];
            if(!pass||pass.passIndex!==0||!pass.defines||!pass.blendState||
               pass.blendState.targets.some(t=>t.blend)||pass.blendState.isA2C)
                throw Error('Constant ORM requires an initialized opaque base pass.');
            const enabled=(k:string)=>{const v=pass.defines[k];return v!==undefined&&v!==false&&v!==0;};
            if(['USE_ALPHA_TEST','USE_VERTEX_COLOR','IS_ANISOTROPY'].some(enabled)||
               (!sampled&&['USE_PBR_MAP','USE_OCCLUSION_MAP'].some(enabled)))
                throw Error('Constant ORM does not support PBR/AO maps, alpha test, vertex color or anisotropy.');
            const handle=pass.getHandle('pbrParams');
            if(!handle)throw Error('Constant ORM uniform pbrParams missing.');
            const p=pass.getUniform(handle,new Vec4());
            if(!p||![p.x,p.y,p.z,p.w].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1))
                throw Error('Constant ORM requires finite PBR parameters in [0,1].');
            const base={slot,occlusionStrength:p.x,roughness:p.y,metallic:p.z};
            const hasPbr=enabled('USE_PBR_MAP'),hasAo=enabled('USE_OCCLUSION_MAP');
            if(!sampled||(!hasPbr&&!hasAo))return base;
            if(pass.defines.DEFAULT_UV!==undefined&&pass.defines.DEFAULT_UV!=='v_uv')
                throw Error('Sampled ORM requires UV0 source maps.');
            for(const [key,value] of [['OCCLUSION_CHANNEL','r'],['ROUGHNESS_CHANNEL','g'],['METALLIC_CHANNEL','b']]){
                if(pass.defines[key]!==undefined&&pass.defines[key]!==value)
                    throw Error('Sampled ORM requires default RGB channel mapping.');
            }
            const uvHandle=pass.getHandle('tilingOffset');
            if(!uvHandle)throw Error('Sampled ORM tilingOffset missing.');
            const uv=pass.getUniform(uvHandle,new Vec4());
            if(!uv||![uv.x,uv.y,uv.z,uv.w].every(Number.isFinite))throw Error('Invalid Sampled ORM UV transform.');
            return {...base,...(hasPbr?{pbrMap:this.textureBakeDescriptor(material,slot,'pbrMap',uv,'linear')}:{}),
                ...(hasAo?{occlusionMap:this.textureBakeDescriptor(material,slot,'occlusionMap',uv,'linear')}:{})};
    }
    public snapshotGeometryConstantOrmForBake(outputId:string){
        const {target,materials}=this.resolveAlbedoMaterials(outputId);
        const ormSlots=materials.map(({slot,material})=>{
            const p=this.captureOrmMaterial(material,slot,false);
            return {slot,occlusion:1,roughness:p.roughness,metallic:p.metallic};
        });
        return {outputs:[{...target,ormSlots}]};
    }
    public snapshotGeometrySampledOrmForBake(outputId:string){
        const {target,materials}=this.resolveAlbedoMaterials(outputId);
        return {outputs:[{...target,ormSlots:materials.map(({slot,material})=>this.captureOrmMaterial(material,slot,true))}]};
    }
    /** builtin-standard uses emissiveMap instead of emissive.rgb when active.
     * No HDR normalization: reject potentially out-of-range map scales.
     */
    public snapshotGeometryEmissiveForBake(outputId:string){
        return this.captureEmissive(this.resolveAlbedoMaterials(outputId));
    }
    private captureEmissive({target,materials}:ReturnType<SplineGeometryGraphRenderer['resolveAlbedoMaterials']>){

        const sourceDescriptors:Array<ReturnType<SplineGeometryGraphRenderer['texturedAlbedo']>>=[];
        const albedoSlots:Array<{slot:number;rgba:number[]}>=[];
        for(const {slot,material} of materials){
            if(material.effectName!=='builtin-standard'||material.technique!==0)
                throw Error('Emissive Bake requires opaque builtin-standard material.');
            const pass=material.passes[0];
            if(!pass||pass.passIndex!==0||!pass.defines||!pass.blendState||
               pass.blendState.targets.some(t=>t.blend)||pass.blendState.isA2C)
                throw Error('Emissive Bake requires an initialized opaque base pass.');
            const enabled=(k:string)=>{const v=pass.defines[k];return v!==undefined&&v!==false&&v!==0;};
            if(enabled('USE_ALPHA_TEST')||enabled('USE_VERTEX_COLOR')||enabled('SAMPLE_FROM_RT'))
                throw Error('Emissive Bake does not support alpha test, vertex color or render textures.');
            const read=(name:string):Vec4=>{
                const handle=pass.getHandle(name);
                if(!handle)throw Error('Emissive uniform missing: '+name);
                const v=pass.getUniform(handle,new Vec4());
                if(!v||![v.x,v.y,v.z,v.w].every(Number.isFinite))
                    throw Error('Invalid Emissive uniform: '+name);
                return v;
            };
            const scale=read('emissiveScaleParam'),factors=[scale.x,scale.y,scale.z];
            if(factors.some(n=>n<0))throw Error('Emissive Scale must be nonnegative.');
            if(enabled('USE_EMISSIVE_MAP')){
                if(pass.defines.EMISSIVE_UV!==undefined&&pass.defines.EMISSIVE_UV!=='v_uv')
                    throw Error('Emissive Bake requires UV0 source map.');
                if(factors.some(n=>n>1))throw Error('Emissive map scale may exceed LDR RGBA8 range; HDR is unsupported.');
                sourceDescriptors.push({...this.textureBakeDescriptor(material,slot,'emissiveMap',read('tilingOffset'),'srgb'),
                    linearTint:factors,filterEncoded:true});
            }else{
                const color=read('emissive'),rgb=[color.x,color.y,color.z];
                if(rgb.some(n=>n<0))throw Error('Emissive Color must be nonnegative.');
                const values=rgb.map((n,i)=>n*factors[i]);
                if(values.some(n=>!Number.isFinite(n)||n>1))throw Error('Emissive exceeds LDR RGBA8 range; HDR is unsupported.');
                albedoSlots.push({slot,rgba:[...values.map(n=>Math.round(255*(n<=.0031308?12.92*n:1.055*Math.pow(n,1/2.4)-.055))),255]});
            }
        }
        return {outputs:[{...target,sourceDescriptors,albedoSlots}]};
    }
    /** Detached normal bake snapshot. Keep the renderer's original UV convention
     * for tangent frames; the editor raster reflects only destination UV V. */
    public snapshotGeometryNormalForBake(outputId:string){
        return this.captureNormal(this.resolveAlbedoMaterials(outputId));
    }
    private captureNormal({target,materials}:ReturnType<SplineGeometryGraphRenderer['resolveAlbedoMaterials']>){
        if(!this.generateTangents)throw Error('Normal Map Bake requires Generate Tangents.');
        const normalSlots=materials.map(({slot,material})=>{
            if(material.effectName!=='builtin-standard'||material.technique!==0)
                throw Error('Normal Map Bake requires opaque builtin-standard material.');
            const pass=material.passes[0];
            if(!pass||pass.passIndex!==0||!pass.defines||!pass.blendState||
               pass.blendState.targets.some(t=>t.blend)||pass.blendState.isA2C)
                throw Error('Normal Map Bake requires an initialized opaque base pass.');
            const enabled=(k:string)=>{const v=pass.defines[k];return v!==undefined&&v!==false&&v!==0;};
            if(['USE_ALPHA_TEST','USE_VERTEX_COLOR','SAMPLE_FROM_RT','IS_ANISOTROPY'].some(enabled))
                throw Error('Normal Map Bake does not support alpha test, vertex color, render textures or anisotropy.');
            if(!enabled('USE_NORMAL_MAP'))return {slot};
            if(pass.defines.NORMAL_UV!==undefined&&pass.defines.NORMAL_UV!=='v_uv')
                throw Error('Normal Map Bake requires UV0 source maps.');
            const read=(name:string):Vec4=>{
                const handle=pass.getHandle(name);
                if(!handle)throw Error('Normal Map Bake uniform missing: '+name);
                const v=pass.getUniform(handle,new Vec4());
                if(!v||![v.x,v.y,v.z,v.w].every(Number.isFinite))
                    throw Error('Invalid Normal Map Bake uniform: '+name);
                return v;
            };
            // Creator 3.8.8 normalStrength aliases emissiveScaleParam.w.
            // Match the exposed shader range, including zero and overdrive.
            const normalStrength=read('emissiveScaleParam').w;
            if(normalStrength<0||normalStrength>5)
                throw Error('Normal Map Bake requires Normal Strength in [0,5].');
            return {slot,normalStrength,normalMap:this.textureBakeDescriptor(material,slot,'normalMap',read('tilingOffset'),'linear')};
        });
        const frames=captureGraphNormalFrames(target.geometry);
        return {outputs:[{...target,normalSlots,sourceTangents:frames.sourceTangents,destinationTangents:frames.tangents}]};
    }
    /** Resolve graph geometry and actual physical material mapping once.
     * All channels use the same detached target and synchronous material state. */
    public snapshotGeometryPbrForBake(outputId:string,level:GraphLodLevel=0){
        if(!this.generateTangents)throw Error('PBR Atlas requires Generate Tangents.');
        const snapshot=this.snapshotGeometryAtLod(level);
        return {outputs:[this.capturePbrOutput(this.resolveAlbedoMaterials(outputId,snapshot))],...(level?{lodLevel:level}:{})};
    }
    /** Evaluate all rendered geometries once; capture materials synchronously. */
    public snapshotGeometryAllPbrForBake(level:GraphLodLevel=0){
        if(!this.renderAllOutputs||!this.generateTangents)throw Error('All-output PBR requires Render All Outputs and Generate Tangents.');
        const snapshot=this.snapshotGeometryAtLod(level);
        return {outputs:snapshot.outputs.map(o=>this.capturePbrOutput(this.resolveAlbedoMaterials(o.outputId,snapshot))),...(level?{lodLevel:level}:{})};
    }
    /** One source context and full-resolution evaluation for all levels.
     * Material descriptors captured once; reduced levels have fresh frames. */
    public snapshotGeometryPbrLodPackage(outputId:string,all:boolean){
        if(!this.generateTangents||(all&&!this.renderAllOutputs))throw Error('PBR LOD package requires Generate Tangents and Render All Outputs for all-output mode.');
        const levels=this.snapshotGeometryLevels([0,1,2]);
        const ids=all?levels[0].outputs.map(o=>o.outputId):[outputId];
        const base=ids.map(id=>this.capturePbrOutput(this.resolveAlbedoMaterials(id,levels[0])));
        return {levels:[{lodLevel:0,outputs:base},...levels.slice(1).map((s,i)=>({
            lodLevel:i+1,outputs:ids.map(id=>{
                const target=s.outputs.find(o=>o.outputId===id);
                if(!target)throw Error('LOD output missing.');
                const frames=captureGraphNormalFrames(target.geometry);
                return {...target,sourceTangents:frames.sourceTangents,destinationTangents:frames.tangents};
            })
        }))]};
    }
    /** Inspect original Material assets without assigning them to the renderer.
     * Slots are resolved against the current full-resolution physical layout. */
    public snapshotPbrRecordedSources(outputId:string,originals:Material[]){
        const state=this.snapshotPbrAssignment(outputId);
        const groups=state.groups.filter(g=>g.outputId===outputId);
        if(originals.length!==groups.length||originals.some(m=>!m||!m.isValid))
            throw Error('Recorded source material layout unavailable.');
        const target={outputId,geometry:state.geometry};
        const captured=this.capturePbrOutput({target,materials:groups.map((g,i)=>({slot:g.slot,material:originals[i]}))});
        return {outputId,albedo:captured.albedo,emissive:captured.emissive,ormSlots:captured.ormSlots,normalSlots:captured.normalSlots};
    }
    private capturePbrOutput(resolved:ReturnType<SplineGeometryGraphRenderer['resolveAlbedoMaterials']>){
        const albedo=this.captureTexturedAlbedo(resolved).outputs[0];
        const emissive=this.captureEmissive(resolved).outputs[0];
        const normal=this.captureNormal(resolved).outputs[0];
        return {...resolved.target,
            albedo:{sourceDescriptors:albedo.sourceDescriptors,albedoSlots:albedo.albedoSlots},
            emissive:{sourceDescriptors:emissive.sourceDescriptors,albedoSlots:emissive.albedoSlots},
            ormSlots:resolved.materials.map(({slot,material})=>this.captureOrmMaterial(material,slot,true)),
            normalSlots:normal.normalSlots,sourceTangents:normal.sourceTangents,destinationTangents:normal.destinationTangents};
    }
    /** Read-only assignment preflight. Physical slots must match the current
     * full-resolution mesh, not the logical group number within an output. */
    public snapshotPbrAssignment(outputId:string){
        if(!EDITOR_NOT_IN_PREVIEW||!this.generateTangents||this._lodLevel!==0)
            throw Error('PBR material assignment requires Edit Mode and full-resolution tangents.');
        const snapshot=this.snapshotGeometryForBake();
        const groups=snapshot.outputs.flatMap(o=>[...new Set(o.geometry.triangleMaterialSlots??[0])]
            .sort((a,b)=>a-b).map(slot=>({outputId:o.outputId,slot})));
        if(groups.length<1||groups.length>4||!groups.some(g=>g.outputId===outputId)||
           JSON.stringify(groups)!==JSON.stringify(this.getRenderedMaterialGroups()))
            throw Error('Rendered material layout changed; rebuild before assigning.');
        const overrides=[this.material,this.materialB,this.materialC,this.materialD];
        return {groups,geometry:snapshot.outputs.find(o=>o.outputId===outputId)!.geometry,
            slots:overrides.map(m=>m===null?null:m.uuid||''),history:this.pbrMaterialHistory};
    }
    private source():SplineContainer|null{
        return this.spline||this.getComponent(SplineContainer);
    }
    private splineSlot(slot:number):SplineContainer|null{
        return slot===0?this.source():slot===1?this.splineB:this.splineC;
    }
    private splineSlots(plan:GeometryGraphPlan):number[]{
        return [...new Set(plan.nodes.filter(n=>n.type==='spline').map(n=>n.slot??0))].sort((a,b)=>a-b);
    }
    private splineIdentity(source:SplineContainer|null):number|null{
        if(!source)return null;
        let id=this._splineIds.get(source);
        if(id===undefined){id=++this._nextSplineId;this._splineIds.set(source,id);}
        return id;
    }
    private frameSignature(slot:number):string {
        const source=this.splineSlot(slot);
        const matrix=(m:Mat4|undefined)=>m?[
            m.m00,m.m01,m.m02,m.m04,m.m05,m.m06,
            m.m08,m.m09,m.m10,m.m12,m.m13,m.m14,
        ]:null;
        return JSON.stringify([
            this.splineIdentity(source),source?.node?.uuid,source?.getRevision(),source?.closed,
            source?.enabled,source?.node?.isValid,source?.node?.activeInHierarchy,matrix(source?.node.worldMatrix),
            matrix(this.node?.worldMatrix),this.samplesPerCurve,
        ]);
    }
    /** Prepare only referenced sources. Cache entries are committed with the mesh. */
    private prepareSplineFrames(plan:GeometryGraphPlan):Map<number,GeometryGraphSplineSource>{
        const next=new Map<number,GeometryGraphSplineSource>();
        // Frame revision includes actual source identity, both transforms and
        // resolution. Share only within this renderer/transaction, not globally.
        const byRevision=new Map<string,GeometryGraphSplineSource>();
        for(const cached of this._splineFrameCache.values())byRevision.set(cached.revision,cached);
        for(const slot of this.splineSlots(plan)){
            const source=this.splineSlot(slot);
            if(!source||source.count<2||source.segmentCount<1||source.enabled===false||
               source.node?.isValid===false||source.node?.activeInHierarchy===false)
                throw Error('Geometry Graph requires an active SplineContainer (2+ knots) in slot '+slot+'.');
            const revision=this.frameSignature(slot),cached=byRevision.get(revision);
            if(cached){next.set(slot,cached);this._frameReuses++;continue;}
            const samples=Math.max(2,Math.min(64,Math.floor(this.samplesPerCurve)));
            const count=Math.min(1024,Math.max(2,source.segmentCount*samples));
            const inverse=Mat4.invert(new Mat4(),this.node.worldMatrix);
            // Use Road's stable World frames and convert POSITION + BASIS to this
            // renderer's local space before passing any data to the pure graph.
            const worldFrames=createWorldFrameField(source,0,1,count);
            const world=new Vec3(),local=new Vec3(),previous=new Vec3();
            const tip=new Vec3(),basis=new Vec3(),delta=new Vec3();
            const basisToLocal=(v:{x:number;y:number;z:number})=>{
                basis.set(v.x,v.y,v.z);Vec3.add(tip,world,basis);
                Vec3.transformMat4(tip,tip,inverse);
                Vec3.subtract(tip,tip,local);
                return {x:tip.x,y:tip.y,z:tip.z};
            };
            const frames:RoadFrame[]=[];
            let distance=0;
            for(const f of worldFrames.frames){
                world.set(f.position.x,f.position.y,f.position.z);
                Vec3.transformMat4(local,world,inverse);
                if(frames.length)distance+=Vec3.subtract(delta,world,previous).length();
                previous.set(world.x,world.y,world.z);
                frames.push({
                    position:{x:local.x,y:local.y,z:local.z},
                    forward:basisToLocal(f.tangent),
                    right:basisToLocal(f.right),
                    up:basisToLocal(f.up),
                    distance,
                });
            }
            const prepared={frames,closed:source.closed,revision};
            byRevision.set(revision,prepared);next.set(slot,prepared);this._frameBuilds++;
        }
        return next;
    }
    private splineFrameContext(plan:GeometryGraphPlan,cache:Map<number,GeometryGraphSplineSource>):
        Pick<GeometryGraphContext,'frames'|'closed'|'revision'|'splineSources'>{
        const slots=this.splineSlots(plan);
        const splineSources:Array<GeometryGraphSplineSource|undefined>=[];
        for(const slot of slots){
            const frame=cache.get(slot);
            if(!frame)throw Error('Missing sampled Spline source slot '+slot+'.');
            splineSources[slot]=frame;
        }
        // Preserve legacy required fields and existing profile sampledFrames
        // report (first active slot), while Core consumes the explicit slots.
        const primary=splineSources[slots[0]]!;
        return {...primary,splineSources};
    }
    /** Renderer local->world linear basis (column-major), no translation.
     * Used only by Profile UV opted into uWorldSpace; frame distances are
     * already physical world arc lengths and MUST NOT be scaled again.
     */
    private worldUvLinear():number[]{
        const m=this.node.worldMatrix;
        return [m.m00,m.m01,m.m02,m.m04,m.m05,m.m06,m.m08,m.m09,m.m10];
    }
    private slotMesh(slot:number):Mesh|null{
        return slot===0?this.sourceMesh:slot===1?this.sourceMeshB:this.sourceMeshC;
    }
    private slotSubMesh(slot:number):number{
        return slot===0?this.sourceSubMesh:
            slot===1?this.sourceSubMeshB:this.sourceSubMeshC;
    }
    private profileAsset(slot:number):JsonAsset|null{
        return slot===0?this.profileAssetA:
            slot===1?this.profileAssetB:this.profileAssetC;
    }
    /** Validate a fresh copy; modified asset content changes per-slot
     * revisions without changing shared Graph JSON or Spline samples.
     */
    private graphProfileContext(plan:GeometryGraphPlan):
        Pick<GeometryGraphContext,'profileSources'|'profileUVs'|'profileHoles'|'profileOuterContours'|'profileOuterHoles'|'profileRevisions'>{
        const slots=[...new Set(plan.nodes.flatMap(graphProfileSlots))];
        if(slots.length===0)return {};
        const sources:NonNullable<GeometryGraphContext['profileSources']>[number][]=[];
        const uvs:NonNullable<GeometryGraphContext['profileUVs']>[number][]=[];
        const holes:NonNullable<GeometryGraphContext['profileHoles']>[number][]=[];
        const outerContours:NonNullable<GeometryGraphContext['profileOuterContours']>[number][]=[];
        const outerHoles:NonNullable<GeometryGraphContext['profileOuterHoles']>[number][]=[];
        const revisions:(string|undefined)[]=[];
        for(const slot of slots){
            const asset=this.profileAsset(slot);
            if(!asset||!asset.json)
                throw Error('Graph Profile Asset slot '+slot+' requires an assigned JsonAsset.');
            const profile=parseGraphProfileAsset(asset.json);
            sources[slot]=profile.points;
            uvs[slot]=profile.uv;
            holes[slot]=profile.holes;
            outerContours[slot]=profile.outerContours;
            outerHoles[slot]=profile.outerHoles;
            revisions[slot]=JSON.stringify(profile);
        }
        return {profileSources:sources,profileUVs:uvs,profileHoles:holes,profileOuterContours:outerContours,profileOuterHoles:outerHoles,profileRevisions:revisions};
    }
    private sourceMaterialRenderer(slot:number):MeshRenderer|null{
        return slot===0?this.materialSourceRenderer:
            slot===1?this.materialSourceRendererB:this.materialSourceRendererC;
    }
    /** Resolve ALL imported materials before writing any output slot. Missing
     * or mismatched FBX model references never partially change the renderer.
     */
    private importedMaterials(
        slots:ReadonlyArray<number|null>,overrides:ReadonlyArray<Material|null>,
        outputRenderer:MeshRenderer,
    ):(Material|null)[]{
        if(!this.renderAllOutputs||!this.autoBindImportedMaterials)
            return slots.map(()=>null);
        return slots.map((slot,index)=>{
            if(slot===null||overrides[index])return null;
            const source=this.sourceMaterialRenderer(slot);
            if(!source||source===outputRenderer)
                throw Error('Imported Material Source Renderer '+String(slot)+
                    ' must reference a separate FBX/glTF model MeshRenderer.');
            if(!this.slotMesh(slot)||source.mesh!==this.slotMesh(slot))
                throw Error('Imported Material Source Renderer '+String(slot)+
                    ' Mesh does not match Source Mesh slot.');
            const submesh=this.slotSubMesh(slot);
            const material=source.getSharedMaterial(submesh);
            if(!material)
                throw Error('Imported Material Source Renderer '+String(slot)+
                    ' is missing Material for Source Submesh '+String(submesh)+'.');
            return material;
        });
    }
    /** No scene scans; capture only explicit active targets. */
    private graphConformTargets():Collider[]{
        const refs=this.conformColliders;
        if(!Array.isArray(refs)||refs.length<1||refs.length>64||new Set(refs).size!==refs.length)
            throw Error('Conform Path requires 1–64 unique explicit 3D Colliders.');
        const root=(n:typeof this.node)=>{
            let depth=0;
            while(n.parent){if(++depth>128)throw Error('Invalid Conform Scene hierarchy.');n=n.parent;}
            return n;
        };
        const scene=root(this.node);
        for(const c of refs)
            if(!c?.node||c.node.isValid===false||c.node.activeInHierarchy===false||
               c.enabled===false||root(c.node)!==scene||c.node===this.node)
                throw Error('Conform targets must be active in the same Scene and not on the output Node.');
        return refs.slice();
    }
    private graphConformSignature(plan:GeometryGraphPlan):unknown{
        if(!plan.nodes.some(n=>n.type==='conform'))return null;
        // Keep invalid reference states observable so fixing assignments retries.
        return (Array.isArray(this.conformColliders)?this.conformColliders:[]).map(c=>{
            const m=c?.node?.worldMatrix,b=c?.worldBounds;
            return [this.conformTargetId(c),c?.node?.uuid,c?.enabled,c?.node?.activeInHierarchy,c?.node?.isValid,
                m?[m.m00,m.m01,m.m02,m.m04,m.m05,m.m06,m.m08,m.m09,m.m10,m.m12,m.m13,m.m14]:null,
                b?[b.center.x,b.center.y,b.center.z,b.halfExtents.x,b.halfExtents.y,b.halfExtents.z]:null];
        });
    }
    /** Explicit mode 1 reads the Noise Layers component on THIS node only. */
    private graphNoiseContext(plan:GeometryGraphPlan):Pick<GeometryGraphContext,'noiseField'>{
        if(!plan.nodes.some(n=>n.type==='noise'&&n.noiseMode===1))return {};
        const noise=this.getComponent(SplineNoise);
        if(!noise||noise.node!==this.node||!noise.node.isValid)
            throw Error('Noise Path Component Layers mode requires Spline Noise Layers on the renderer Node.');
        return {noiseField:compileGraphNoiseField(noise.enabled?{seed:noise.seed,layers:noise.layers}:{seed:0,layers:[]})};
    }
    private graphConformContext(plan:GeometryGraphPlan):Pick<GeometryGraphContext,'conformSurface'>{
        if(!plan.nodes.some(n=>n.type==='conform'))return {};
        const targets=this.graphConformTargets(),physics=PhysicsSystem?.instance;
        if(!physics||typeof physics.raycast!=='function'||typeof geometry?.Ray!=='function')
            throw Error('Conform Path requires working 3D Physics raycasts.');
        const m=this.node.worldMatrix;
        return {conformSurface:{
            revision:String(++this._conformRevision),targetCount:targets.length,
            origin:{x:m.m12,y:m.m13,z:m.m14},
            raycast:(origin,length)=>{
                const ray=new geometry.Ray(origin.x,origin.y,origin.z,0,-1,0);
                if(!physics.raycast(ray,0xffffffff,length,false))return [];
                const hits=physics.raycastResults;
                if(!Array.isArray(hits)||hits.length>2048)throw Error('Invalid Conform Physics hits.');
                return hits.map(hit=>({
                    targetIndex:targets.indexOf(hit.collider),distance:hit.distance,
                    point:{x:hit.hitPoint?.x??NaN,y:hit.hitPoint?.y??NaN,z:hit.hitPoint?.z??NaN},
                    normal:{x:hit.hitNormal?.x??NaN,y:hit.hitNormal?.y??NaN,z:hit.hitNormal?.z??NaN},
                }));
            },
        }};
    }
    private signature(json=this.activeGraphJson(),plan=this.planFor(json),
        prepared?:Map<number,GeometryGraphSplineSource>,profiles=this.graphProfileContext(plan)):string {
        const slots=[...new Set(plan.nodes.filter(n=>n.type==='meshAsset')
                .map(n=>n.slot??0))].sort((a,b)=>a-b);
        const assets=slots.map(slot=>[slot,this.slotSubMesh(slot),graphMeshDataFingerprint(this.slotMesh(slot))]);
        const activeProfileRevisions=Object.entries(profiles.profileRevisions||{});
        return JSON.stringify([this.splineSlots(plan).map(slot=>[slot,prepared?.get(slot)?.revision??this.frameSignature(slot)]),json,this.renderAllOutputs?null:this.outputId,this.renderAllOutputs,
            this.renderAllOutputs?this.outputOrder:null,
            this.renderAllOutputs?this.autoBindImportedMaterials:null,
            assets,activeProfileRevisions,this.gizmoEdgeLimit,this.graphConformSignature(plan),this.colliderSignature(),
            this.graphNoiseContext(plan).noiseField??null,
            !EDITOR_NOT_IN_PREVIEW&&this.runtimeChunking?this.chunkTriangles:null,this.generateTangents]);
    }
    /** Read-only validation for authoring import, even when this renderer is disabled. */
    public validatePortableGraphInputs():void{
        const plan=parseGeometryGraph(this.activeGraphJson());
        this.graphMeshContext(plan);
        this.graphProfileContext(plan);
        this.graphNoiseContext(plan);
    }
    private graphMeshContext(plan:GeometryGraphPlan):
        Pick<GeometryGraphContext,'meshSource'|'meshRevision'|'meshSources'|'meshRevisions'>{
        const slots=[...new Set(plan.nodes.filter(n=>n.type==='meshAsset')
            .map(n=>n.slot??0))];
        if(slots.length===0)return {};
        const meshSources:NonNullable<GeometryGraphContext['meshSources']>[number][]=[];
        const meshRevisions:(string|undefined)[]=[];
        for(const slot of slots){
            const data=readGraphSourceMeshAsset(this.slotMesh(slot),this.slotSubMesh(slot));
            meshSources[slot]=data.geometry;
            meshRevisions[slot]=data.revision;
        }
        return {meshSources,meshRevisions,
            meshSource:meshSources[0],meshRevision:meshRevisions[0]};
    }
    private syncMaterial(renderer:MeshRenderer|null):void {
        if(!renderer)return;
        const overrides=[this.material,this.materialB,this.materialC,this.materialD];
        const imported=this.importedMaterials(this._autoSourceSlots,overrides,renderer);
        for(let i=0;i<this._subMeshCount;i++){
            const current=renderer.getSharedMaterial(i);
            const selected=overrides[i]||imported[i]||null;
            if(selected){
                if(current!==selected)renderer.setSharedMaterial(selected,i);
                this._boundMaterials[i]=selected;
            }else{
                const bound=this._boundMaterials[i];
                if(!current||(bound&&current===bound)){
                    if(!this._fallback){
                        this._fallback=new Material();
                        this._fallback.initialize({effectName:'builtin-unlit'});
                    }
                    if(current!==this._fallback)renderer.setSharedMaterial(this._fallback,i);
                }
                this._boundMaterials[i]=null;
            }
        }
    }
    onEnable():void {
        if([this.source(),this.splineB,this.splineC].some(s=>s&&s.count>=2)){
            try{this.rebuild();}
            catch(error){if(EDITOR_NOT_IN_PREVIEW)console.warn('[SplineGeometryGraph] Rebuild failed:',error);}
        }
    }
    onDisable():void{this._collision.release();this._chunks.release();this._collisionBase='';}
    update():void {
        if((EDITOR_NOT_IN_PREVIEW||!this.generateCollider)&&this._collision.ownedMesh)this._collision.release();
        try{
            const root=this.getComponent(MeshRenderer);
            if(root&&this._chunks.count){this._chunks.syncVisibility(root);this._chunks.syncMaterials(this.chunkMaterials(root,this._autoSourceSlots,this._subMeshCount));}
            else this.syncMaterial(root);
        }
        catch(error){
            // Invalid imported references cannot partially change output slots.
            if(EDITOR_NOT_IN_PREVIEW&&String(error)!==this._lastMaterialWarning){
                console.warn('[SplineGeometryGraph] Material binding failed:',error);
                this._lastMaterialWarning=String(error);
            }
        }
        if(!this.rebuildOnChange)return;
        let signature:string;
        try{
            const json=this.activeGraphJson(),plan=this.planFor(json);
            signature=JSON.stringify([this.signature(json,plan),this.desiredLod(plan,this._splineFrameCache)]);
        }catch(error){return;}
        if(signature===this._revision||signature===this._lastAttempt)return;
        this._lastAttempt=signature;
        try{this.rebuild();}
        catch(error){if(EDITOR_NOT_IN_PREVIEW)console.warn('[SplineGeometryGraph] Rebuild failed:',error);}
    }
    /** Two-phase mesh commit: a parse, evaluator or createMesh failure keeps
     * the previously rendered mesh and its wireframe intact.
     */
    public rebuild():void{
        const renderer=this.getComponent(MeshRenderer);
        if(!renderer)throw Error('Geometry Graph requires a MeshRenderer.');
        const json=this.activeGraphJson(),plan=this.planFor(json);
        const nextFrames=this.prepareSplineFrames(plan),profiles=this.graphProfileContext(plan);
        const baseSignature=this.signature(json,plan,nextFrames,profiles),lod=this.desiredLod(plan,nextFrames);
        const signature=JSON.stringify([baseSignature,lod]);
        const selection=typeof this.outputId==='string'?this.outputId.trim():'';
        const context={...this.splineFrameContext(plan,nextFrames),
            worldUvLinear:this.worldUvLinear(),
            ...this.graphMeshContext(plan),...profiles,...this.graphConformContext(plan),...this.graphNoiseContext(plan)};
        const visualRunner=lod===0?this._runner:this._lodRunners[lod-1];
        let visualContext:GeometryGraphContext=context;
        if(lod!==0&&supportsRollAwareGraphLod(plan.nodes))visualContext={...context,rollLodLevel:lod};
        else if(lod!==0){
            const reduced=new Map<number,GeometryGraphSplineSource>(),bySource=new Map<GeometryGraphSplineSource,GeometryGraphSplineSource>();
            for(const [slot,source] of nextFrames){
                let field=bySource.get(source);
                if(!field){field=reduceGraphLodSource(source,lod);bySource.set(source,field);}
                reduced.set(slot,field);
            }
            visualContext={...context,...this.splineFrameContext(plan,reduced)};
        }
        const collider=EDITOR_NOT_IN_PREVIEW||!this.generateCollider?null:this.colliderTarget;
        if(!EDITOR_NOT_IN_PREVIEW&&this.generateCollider&&!collider)throw Error('Assign an empty MeshCollider before enabling Graph Collider.');
        if(collider)this._collision.validate(this.node,collider);
        // Only a camera-driven LOD transition may skip recooking a committed
        // full-resolution collider. Explicit rebuild at same LOD keeps legacy behavior.
        const reuseCollision=!!collider&&lod!==this._lodLevel&&this._collisionBase===baseSignature&&this._collision.isBoundTo(collider);
        const useChunks=!EDITOR_NOT_IN_PREVIEW&&this.runtimeChunking;
        if(useChunks&&(!Number.isInteger(this.chunkTriangles)||this.chunkTriangles<256||this.chunkTriangles>8192||this.chunkTriangles%256!==0))throw Error('Invalid runtime chunk triangle budget.');
        if(useChunks&&renderer.mesh&&renderer.mesh!==this._mesh)throw Error('Runtime chunking requires an empty or graph-owned root MeshRenderer.');
        const collisionGeometry:CollisionGeometry[]=[],chunkOutputs:GraphMultiMeshChunk[]=[];
        let mesh:Mesh|null=null,wire:MeshGizmoLines,outputIds:string[];
        let nextMaterialSlots:(number|null)[]=[];
        let materialGroups:GraphMaterialGroup[]=[];
        if(this.renderAllOutputs){
            if(plan.version!==2||!plan.outputs||
                plan.outputs.length<2||plan.outputs.length>4)
                throw Error('Render All Outputs requires a V2 graph with 2–4 Output Nodes.');
            // Each output is evaluated atomically by the typed runner and
            // converted to a distinct vertex bundle / index buffer / material
            // primitive. The resolved per-renderer order defines material slots.
            const fullOutputs=this._runner.evaluateOutputs(plan,context);
            const outputs=lod===0?fullOutputs:visualRunner.evaluateOutputs(plan,visualContext);
            const orderedIds=resolveGraphOutputOrder(plan.outputs,this.outputOrder);
            const sourceSlots=graphOutputMeshSourceSlots(plan,orderedIds);
            if(lod!==0)for(const outputId of orderedIds)this.checkLodMaterialGroups(fullOutputs[outputId],outputs[outputId]);
            const chunks=orderedIds.map(outputId=>({
                outputId,geometry:outputs[outputId],
            }));
            if(collider&&!reuseCollision)for(const outputId of orderedIds)collisionGeometry.push(fullOutputs[outputId]);
            nextMaterialSlots=chunks.flatMap((chunk,i)=>Array.from({length:chunk.geometry.triangleMaterialSlots===undefined?1:new Set(chunk.geometry.triangleMaterialSlots).size},()=>sourceSlots[i]));
            this.importedMaterials(nextMaterialSlots,[this.material,this.materialB,this.materialC,this.materialD],renderer);
            const wireGeometry=graphMultiMeshGizmoGeometry(chunks);
            wire=buildMeshGizmoLines(
                wireGeometry.positions,wireGeometry.indices,this.gizmoEdgeLimit);
            if(useChunks){
                chunkOutputs.push(...chunks);
                materialGroups=chunks.flatMap(c=>[...new Set(c.geometry.triangleMaterialSlots??[0])].sort((a,b)=>a-b).map(slot=>({outputId:c.outputId,slot})));
                if(materialGroups.length>4)throw Error('Runtime chunks exceed four material groups.');
            }else{
                const packed=createGraphMultiOutputMesh(chunks,Mesh,this.generateTangents);
                mesh=packed.mesh;materialGroups=packed.materialGroups;
            }
            outputIds=orderedIds;
        }else{
            const fullGeometry=this._runner.evaluate(plan,context,selection||undefined);
            const geometry=lod===0?fullGeometry:visualRunner.evaluate(plan,visualContext,selection||undefined);
            if(lod!==0)this.checkLodMaterialGroups(fullGeometry,geometry);
            if(collider&&!reuseCollision)collisionGeometry.push(fullGeometry);
            wire=buildMeshGizmoLines(
                geometry.positions,geometry.indices,this.gizmoEdgeLimit);
            outputIds=[selection||plan.output];
            if(useChunks){
                chunkOutputs.push({outputId:outputIds[0],geometry});
                materialGroups=[...new Set(geometry.triangleMaterialSlots??[0])].sort((a,b)=>a-b).map(slot=>({outputId:outputIds[0],slot}));
            }else if(geometry.triangleMaterialSlots!==undefined||this.generateTangents){
                const packed=createGraphMultiOutputMesh([{outputId:outputIds[0],geometry}],Mesh,this.generateTangents);
                mesh=packed.mesh;materialGroups=packed.materialGroups;
            }else{
                mesh=utils.createMesh({positions:geometry.positions,normals:geometry.normals,
                    uvs:geometry.uvs,indices:geometry.indices});
                materialGroups=[{outputId:outputIds[0],slot:0}];
            }
        }
        // A failing renderer assignment must not destroy the previously bound
        // generated Mesh or a manually assigned external Mesh asset.
        let nextCollision:Mesh|null=null,chunkTransaction:GraphChunkTransaction|null=null;
        try{
            if(useChunks)chunkTransaction=this._chunks.prepare(renderer,chunkOutputs,materialGroups,
                this.chunkMaterials(renderer,nextMaterialSlots,materialGroups.length),this.chunkTriangles,this.generateTangents);
            if(collider&&!reuseCollision)nextCollision=this._collision.prepare(this.node,collider,collisionGeometry);
        }catch(error){chunkTransaction?.rollback();mesh?.destroy();throw error;}
        const previousMesh=this._mesh,previousBoundMesh=renderer.mesh;
        const oldSlots=this._autoSourceSlots,oldCount=this._subMeshCount;
        const oldBoundMaterials=this._boundMaterials.slice();
        const oldRendererMaterials=[0,1,2,3].map(i=>renderer.getSharedMaterial(i));
        try{
            renderer.mesh=mesh;
            this._autoSourceSlots=nextMaterialSlots;
            this._subMeshCount=materialGroups.length;
            if(chunkTransaction)chunkTransaction.activate();else this.syncMaterial(renderer);
            if(collider&&nextCollision)this._collision.commit(this.node,collider,nextCollision);
            else if(!reuseCollision)this._collision.release();
        }catch(error){
            // Best-effort native rollback; never destroy a previously owned
            // successful Mesh on a failed Mesh/material commit.
            try{if(renderer.mesh===mesh)renderer.mesh=previousBoundMesh;}catch{}
            for(let i=0;i<4;i++){
                try{
                    if(renderer.getSharedMaterial(i)!==oldRendererMaterials[i])
                        renderer.setSharedMaterial(oldRendererMaterials[i],i);
                }catch{}
            }
            this._autoSourceSlots=oldSlots;
            this._subMeshCount=oldCount;
            this._boundMaterials=oldBoundMaterials;
            chunkTransaction?.rollback();
            if(nextCollision&&collider?.mesh!==nextCollision)nextCollision.destroy();
            mesh?.destroy();
            throw error;
        }
        if(chunkTransaction)chunkTransaction.commit();else this._chunks.release();
        this._mesh=mesh;this._gizmo=wire;
        this._renderedOutputIds=outputIds;this._renderedMaterialGroups=materialGroups;
        this._splineFrameCache=nextFrames;
        this._lodLevel=lod;this._collisionBase=collider?baseSignature:'';
        this._revision=signature;this._lastAttempt='';this._lastMaterialWarning='';
        if(previousMesh&&previousMesh!==mesh)previousMesh.destroy();
    }
    onDestroy():void{
        this._collision.release();this._chunks.release();
        const renderer=this.getComponent(MeshRenderer);
        if(this._mesh&&renderer?.mesh===this._mesh)renderer.mesh=null;
        this._mesh?.destroy();this._mesh=null;this._gizmo=null;
        if(renderer&&this._fallback){
            for(let i=0;i<4;i++){
                if(renderer.getSharedMaterial(i)===this._fallback)
                    renderer.setSharedMaterial(null,i);
            }
        }
        this._fallback?.destroy();this._fallback=null;
        this._boundMaterials=[];this._subMeshCount=1;
        this._autoSourceSlots=[];this._renderedOutputIds=[];this._renderedMaterialGroups=[];this._lastMaterialWarning='';
        this._runner.clear();for(const runner of this._lodRunners)runner.clear();
        this._lodLevel=0;this._collisionBase='';this._splineFrameCache.clear();this._parsedGraph=null;
    }
}
