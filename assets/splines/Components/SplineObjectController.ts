import { _decorator, CCFloat, Component, Prefab, JsonAsset, Node, instantiate, Vec3, Quat, Enum, Collider, BoxCollider, SphereCollider, CapsuleCollider, MeshCollider, Mesh, MeshRenderer, Terrain, gfx, PhysicsSystem, geometry } from 'cc';
import { EDITOR_NOT_IN_PREVIEW } from 'cc/env';
import { SplineContainer } from '../Core/SplineContainer';
import { SplineModifiers } from './SplineModifiers';
import { SplineNoise } from './SplineNoise';
import { InstantiateMethod } from './SplineInstantiate';
import {PopulationCandidate,PopulationDensityKey,PopulationExclusion,PopulationPolicy,PopulationRejectReason,planPopulation} from '../Core/SplinePopulationMath';
import {PlacementDiagnostic,PlacementSummary,attributePlacementDiagnostics,summarizePlacementDiagnostics,summarizePrefabVariants,createPlacementReport,PlacementReport} from '../Core/SplinePlacementDiagnostics';
import {registerGizmos} from 'db://cocos-gizmos/RegisterGizmos';
import {SplinePlacementGizmos} from '../Editor/SplinePlacementGizmos';
import {PopulationWorldAabb,filterObstacleCandidates,validatePrefabWeights,selectWeightedPrefab} from '../Core/SplinePopulationPlacementMath';
import {colliderWorldObb,colliderWorldCapsule} from '../Core/SplineColliderBounds';
import {meshColliderWorldBvh} from '../Core/SplineMeshColliderAdapter';
import type {ProximityTriangleMesh} from '../Core/SplineProximityMesh';
import {filterPopulationShapeCandidates,filterPopulationShapeCandidatesForRadii,
    type PopulationObstacleShape} from '../Core/SplinePopulationPreciseMath';
import {prefabHierarchyRadius,prefabMeshAabbRadius,prefabBoxRadius,
    prefabSphereRadius,prefabCapsuleRadius,parentLinearStretch,scaledPrefabFootprint,
    type FootprintNode} from '../Core/SplinePrefabFootprintMath';
import {PopulationSurfacePlacement,PopulationSurfaceSettings,projectSurfaceCandidates,surfaceBasis} from '../Core/SplinePopulationSurfaceMath';
import {filterSharedOccupancy,type SharedOccupancyCandidate,type SharedOccupant} from '../Core/SplineSharedOccupancyMath';
import {materialDensitySource} from '../Core/SplineMaterialDensityAdapter';
import {terrainDensitySource} from '../Core/SplineTerrainDensityAdapter';
import {DEFAULT_POPULATION_GRAPH,parsePopulationGraph,PopulationGraphRunner} from '../Core/SplinePopulationGraph';
import type {PopulationGraphPlan,PopulationGraphContext,PopulationGraphInstance,PopulationGraphMetrics,PopulationGraphResult} from '../Core/SplinePopulationGraph';
import type {PopulationSurfaceRaycast} from '../Core/SplinePopulationSurfaceMath';
import {samplePopulationGraphSource,stagePopulationGraphInstances,graphPopulationPlacements} from '../Core/SplinePopulationGraphHost';
import {SplinePrefabPool,type SplinePoolStats} from '../Core/SplinePrefabPool';
import {SplinePopulationProfile,type PopulationProfileOperation,type PopulationProfileReading} from '../Core/SplinePopulationProfile';
import {stagePopulationPlacements,stagePopulationBatch,type PopulationPlacement,type PopulationBatchStagePlan} from '../Core/SplinePopulationStaging';
const {ccclass,property,menu}=_decorator;
// Offline legacy 'cc' mocks do not all implement this Cocos Editor decorator.
// The real Creator decorator is always used when available.
const executeInEditMode=_decorator.executeInEditMode??
    ((_enabled:boolean):ClassDecorator=>(ctor)=>ctor);

/** Serializable density control point along normalized arc progress. */
@ccclass('Splines.SplinePopulationDensityKey')
export class SplinePopulationDensityKey implements PopulationDensityKey {
    @property({range:[0,1,0.001],slide:true}) progress=0;
    @property({range:[0,1,0.01],slide:true}) density=1;
}

/** Forbidden spawn interval. On closed loops start > end wraps over the seam. */
@ccclass('Splines.SplinePopulationExclusion')
export class SplinePopulationExclusion implements PopulationExclusion {
    @property({range:[0,1,0.001],slide:true}) startProgress=0;
    @property({range:[0,1,0.001],slide:true}) endProgress=0;
}

/** Result of an explicit synchronous batch. Completed controllers are not rolled back. */
export interface PopulationBatchResult {
    completed:ReadonlyArray<{controller:SplineObjectController;count:number}>;
    failed:SplineObjectController|null;
    error:string|null;
    skipped:ReadonlyArray<SplineObjectController>;
}
/** Read-only dependency plan, not a prediction of prefab placement counts. */
export interface PopulationBatchPlanEntry {
    controller:SplineObjectController;
    inputIndex:number;
    priority:number;
    mode:'ordinary'|'graph';
    internalPeers:ReadonlyArray<SplineObjectController>;
    externalPeers:ReadonlyArray<SplineObjectController>;
    externalOccupantCount:number;
    spawnOnStart:boolean;
    rebuildOnChange:boolean;
}
/** Placement estimates under the current static Scene/physics snapshot. */
export interface PopulationBatchPlacementEntry extends PopulationBatchPlanEntry {
    summary:PlacementSummary;
    acceptedIndices:ReadonlyArray<number>;
    internalOccupantCount:number;
    publishesRoot:boolean;
}
export interface PopulationBatchPlacementPreview {
    completed:ReadonlyArray<PopulationBatchPlacementEntry>;
    failed:SplineObjectController|null;
    error:string|null;
    skipped:ReadonlyArray<SplineObjectController>;
    total:number;
    accepted:number;
    rejected:number;
}
interface PopulationBatchEntry {
    controller:SplineObjectController;
    index:number;
    priority:number;
    node:Node;
    graph:boolean;
    peers:SplineObjectController[];
    externalOccupants:SharedOccupant[];
}
/** Internal shared Scene ancestry validation for population orchestration. */
export function populationSceneRoot(node:Node):Node{
    let cursor=node,depth=0;
    const seen=new Set<Node>();
    while(cursor?.parent){
        if(seen.has(cursor)||++depth>128)throw Error('Cyclic/invalid Scene hierarchy.');
        seen.add(cursor);cursor=cursor.parent;
    }
    if(!cursor||cursor.isValid===false)throw Error('Unloaded peer Scene.');
    return cursor;
}

/** Distribute multiple prefab variants over arc distance with deterministic jitter,
 * lane offsets and keyframed modifiers. Only runtime-owned instances are cleared
 * on disable; manually saved instances remain intact.
 */
@ccclass('Splines.SplineObjectController')
@registerGizmos(SplinePlacementGizmos)
@menu('Splines/Spline Object Controller')
@executeInEditMode(true)
export class SplineObjectController extends Component {
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    @property({type:[Prefab],tooltip:'Prefab variations. Selection is deterministic for the seed.'}) prefabs:Prefab[]=[];
    @property({tooltip:'Opt-in weighted selection of Prefabs. Disabled uses the legacy uniform seeded variant RNG.'})
    usePrefabWeights=false;
    @property({type:[CCFloat],tooltip:'Weights aligned by index to Prefabs. Exactly one value per slot, zero disables a variant; max 128.'})
    prefabWeights:number[]=[];
    @property({type:Node,tooltip:'Generated children parent; defaults to this Node.'}) parentNode:Node|null=null;
    @property({tooltip:'Use the Population Graph instead of ordinary placement and filtering settings.'}) usePopulationGraph=false;
    @property({type:JsonAsset,tooltip:'Optional Population Graph JSON asset; takes precedence over local graph JSON.'}) populationGraphAsset:JsonAsset|null=null;
    @property({multiline:true,tooltip:'Local typed Population Graph v1 JSON, used when no graph asset is assigned.'}) populationGraphJson=DEFAULT_POPULATION_GRAPH;
    @property({type:SplineContainer}) graphSplineB:SplineContainer|null=null;
    @property({type:SplineContainer}) graphSplineC:SplineContainer|null=null;
    @property({type:[Node],tooltip:'Explicit Terrain Nodes for terrainDensity slots 0–7.'}) graphTerrainNodes:Node[]=[];
    @property({tooltip:'Increment after Terrain paint edits; Respawn reads live weights.'}) graphTerrainRevision=0;
    @property({type:[Node],tooltip:'Static MeshRenderer Nodes for materialDensity slots 0–7.'}) graphMaterialNodes:Node[]=[];
    @property({tooltip:'Increment after in-place mesh edits; Respawn reads current geometry.'}) graphMaterialRevision=0;
    @property({min:2,max:64,step:1,tooltip:'World path sampling per curve for graph distribution.'}) graphSamplesPerCurve=16;
    @property({type:SplineModifiers}) modifiers:SplineModifiers|null=null;
    @property({type:SplineNoise,tooltip:'Optional seeded layered offset in spline-frame Right/Up/Forward coordinates. No Knot changes.'})
    noise:SplineNoise|null=null;
    @property({type:Enum(InstantiateMethod)}) method:InstantiateMethod=InstantiateMethod.Count;
    @property({min:1,max:2048,step:1}) count=12;
    @property({min:0.001}) spacing=2;
    @property({range:[0,1,0.001],slide:true}) startProgress=0;
    @property({range:[0,1,0.001],slide:true}) endProgress=1;
    @property({tooltip:'Right/Up/Forward offset in spline frame.'}) offset=new Vec3();
    @property randomPosition=new Vec3();
    @property({tooltip:'Euler jitter in degrees.'}) randomRotation=new Vec3();
    @property({min:0,max:1,tooltip:'Uniform scale variation (+/- fraction).'}) randomScale=0;
    @property({min:0.01}) scaleMultiplier=1;
    @property({tooltip:'Seed for prefab choice and all jitter axes.'}) seed=12345;
    @property({tooltip:'Opt-in deterministic candidate filter. Disabled keeps legacy output identical.'})
    enablePopulationRules=false;
    @property({range:[0,1,0.01],slide:true,tooltip:'Uniform retention probability before density mask.'})
    density=1;
    @property({type:[SplinePopulationDensityKey],tooltip:'Optional linear density mask over normalized arc progress (max 64 distinct keys).'})
    densityKeys:SplinePopulationDensityKey[]=[];
    @property({type:[SplinePopulationExclusion],tooltip:'Blocked normalized arc intervals; start > end wraps on CLOSED splines (max 64).'})
    exclusions:SplinePopulationExclusion[]=[];
    @property({min:0,max:10000,tooltip:'Optional minimum WORLD distance between final placed prefab centers.'})
    minWorldSpacing=0;
    @property({tooltip:'Reject candidates overlapping spawned lower-priority peer controllers.'})
    avoidPeerPopulation=false;
    @property({type:[Node],tooltip:'Explicit peer Nodes with SplineObjectController.'})
    occupancyPeerNodes:Node[]=[];
    @property({min:0,max:32767,step:1,tooltip:'Explicit numeric order.'})
    occupancyPriority=0;
    @property({min:0,max:100,tooltip:'Published conservative World-space sphere radius of EVERY spawned instance.'})
    sharedOccupancyRadius=0;
    @property({tooltip:'Publish planned per-instance prefab footprint radii. Respawn after geometry or scale edits.'})
    publishPrefabFootprints=false;
    @property({type:[Node],visible:false}) private occupancySnapshotNodes:Node[]=[];
    @property({type:[CCFloat],visible:false}) private occupancySnapshotRadii:number[]=[];
    @property({min:0,max:10000,tooltip:'Extra World-unit clearance from selected peer prefab footprints.'})
    peerOccupancyClearance=0;
    @property({tooltip:'Opt-in explicit Collider avoidance using conservative World AABB bounds.'})
    avoidObstacleColliders=false;
    @property({type:[typeof Collider==='function'?Collider:Component],tooltip:'Only these assigned active Colliders are considered (max 64). Not a Physics overlap query.'})
    obstacleColliders:Collider[]=[];
    @property({min:0,max:10000,tooltip:'World-unit radius around each candidate center kept clear of assigned Collider World AABBs.'})
    obstacleClearance=0;
    @property({tooltip:'Opt-in: use validated BoxCollider OBB / CapsuleCollider geometry for population clearance.'})
    usePreciseObstacleShapes=false;
    @property({min:0,max:100,tooltip:'Manual conservative prefab footprint SPHERE radius in World units.'})
    placementFootprintRadius=0;
    @property({tooltip:'Opt-in conservative sphere footprint per selected prefab.'})
    autoPrefabFootprint=false;
    @property({tooltip:'Optional when Precise Obstacle Shapes is enabled: read a non-convex MeshCollider.'})
    useMeshColliderBVH=false;
    @property({tooltip:'Opt-in: drop prefab centers onto explicitly assigned Physics 3D Collider/TerrainCollider surfaces.'})
    conformToSurface=false;
    @property({type:[typeof Collider==='function'?Collider:Component],tooltip:'1–64 explicit target 3D Colliders including TerrainCollider. Other raycast hits are ignored.'})
    surfaceColliders:Collider[]=[];
    @property({min:0,max:10000,tooltip:'Start vertical DOWN ray this many World units above the original candidate center.'})
    surfaceRayHeight=10;
    @property({min:0,max:10000,tooltip:'Continue downward this many World units below the original candidate center.'})
    surfaceRayDepth=50;
    @property({min:-1000,max:1000,tooltip:'Offset final point along the hit surface normal, in World units.'})
    surfaceOffset=0;
    @property({range:[0,1,0.01],slide:true,tooltip:'Minimum hit normal World Y. 0 accepts vertical faces, 1 only accepts horizontal upward faces.'})
    minSurfaceNormalY=.3;
    @property({tooltip:'If no valid target hit, discard candidate. Off = keep unprojected candidate.'})
    skipMissingSurface=true;
    @property({tooltip:'If Align To Spline is on, align prefab local Y to hit normal while keeping projected spline forward.'})
    alignToSurfaceNormal=false;
    @property alignToSpline=true;
    @property includeEndPoint=true;
    @property rebuildOnChange=false;
    @property({tooltip:'Spawn at Play only when the scene has no manually spawned instances.'}) spawnOnStart=true;
    @property({tooltip:'Draw non-destructive accepted/rejected placement markers only when selected in Scene.'})
    showPlacementGizmos=false;
    @property({min:8,max:256,step:1,tooltip:'Maximum markers drawn; complete planning is evaluated before sampling.'})
    placementGizmoLimit=96;
    @property({min:0.02,max:2,tooltip:'World-space visualization marker radius.'})
    placementGizmoSize=.12;
    @property({tooltip:'Draw estimated prefab sphere footprints in Scene view, when available.'})
    showPlacementFootprints=false;
    @property({tooltip:'Show candidate indexes using World XY line glyphs.'})
    showPlacementIndices=false;
    @property({min:1,max:64,step:1,tooltip:'Maximum candidate index labels on drawn markers.'})
    placementLabelLimit=32;
    @property({tooltip:'Runtime-only bounded prefab reuse for ordinary and graph placement.'}) useObjectPool=false;
    @property({min:0,max:2048,step:1,tooltip:'Total idle instances across prefab variants.'}) poolCapacity=64;
    @property({type:Node,visible:false}) spawnedRoot:Node|null=null;
    private pool:SplinePrefabPool|null=null;
    private populationProfile:SplinePopulationProfile|null=null;
    /** Explicit QA operation; respawn deliberately mutates generated Nodes. */
    public profilePopulation(operation:PopulationProfileOperation):PopulationProfileReading&{
        schema:'cocos-splines/population-operation-profile/v1';nativeAcceptance:'NOT_CERTIFIED';
        operation:PopulationProfileOperation;mode:'graph'|'ordinary';accepted:number;totalCandidates:number|null;
        poolBefore:SplinePoolStats;poolAfter:SplinePoolStats;
    }{
        if(operation!=='preview'&&operation!=='respawn')throw Error('Invalid population profile operation.');
        if(this.populationProfile)throw Error('Population profiling is already active.');
        const poolBefore=this.poolStats,mode=this.usePopulationGraph?'graph':'ordinary';
        const profile=new SplinePopulationProfile();this.populationProfile=profile;
        try{
            let accepted:number,totalCandidates:number|null=null;
            if(operation==='preview'){
                const report=this.previewPlacementReport();
                accepted=report.summary.accepted;totalCandidates=report.summary.total;
            }else accepted=this.respawn();
            return {...profile.finish(),schema:'cocos-splines/population-operation-profile/v1',nativeAcceptance:'NOT_CERTIFIED',
                operation,mode,accepted,totalCandidates,poolBefore,poolAfter:this.poolStats};
        }finally{this.populationProfile=null;}
    }
    public get poolStats():SplinePoolStats{return this.pool?.stats??{active:0,idle:0,created:0,reused:0,destroyed:0};}
    public get poolLifecycleError():string{return this.pool?.lastLifecycleError??'';}
    public clearIdlePool():void{this.pool?.clearIdle();}
    private preparePool():SplinePrefabPool|undefined{
        if(EDITOR_NOT_IN_PREVIEW||!this.useObjectPool)return undefined;
        if(!Number.isInteger(this.poolCapacity)||this.poolCapacity<0||this.poolCapacity>2048)throw Error('Invalid spline pool capacity.');
        if(!this.pool)this.pool=new SplinePrefabPool();
        this.pool.setCapacity(this.poolCapacity);this.pool.retainPrefabs(this.prefabs.filter(p=>!!p));return this.pool;
    }
    private settlePool(pool:SplinePrefabPool|undefined):void{
        if(pool)pool.retainPrefabs(this.prefabs.filter(p=>!!p));
        else{this.pool?.dispose();this.pool=null;}
    }
    private _runtimeSpawned=false;
    private _generated:Node[]=[];
    private _signature='';
    private _graphMetrics:PopulationGraphMetrics={computed:0,reused:0,nodes:0};
    private _graphWarning='';
    /** Last automatic graph rebuild error; runtime does not spam the console. */
    public getPopulationGraphError():string{return this._graphWarning;}
    public getPopulationGraphMetrics():PopulationGraphMetrics{return {...this._graphMetrics};}
    private pickPrefabIndex(count:number,weights:number[]|null,index:number):number {
        return weights?selectWeightedPrefab(weights,this.rand(index,0)):
            Math.min(count-1,Math.floor(this.rand(index,0)*count));
    }
    private rand(index:number,channel:number):number{
        let v=(this.seed|0)^Math.imul(index+13,0x9e3779b9)^Math.imul(channel+7,0x85ebca6b);
        v=Math.imul(v^(v>>>16),0x7feb352d);v=Math.imul(v^(v>>>15),0x846ca68b);
        return ((v^(v>>>16))>>>0)/4294967296;
    }
    /** Read ONLY serialized prefab asset geometry; does not instantiate a Node
     * or touch Physics. Unknown Collider geometry fails closed. */
    private inferPrefabRadius(prefab:Prefab):number {
        const root=prefab?.data;
        if(!root)throw Error('Automatic footprint needs Prefab.data with readable static geometry.');
        const seen=new Set<Node>();
        let visited=0;
        const extract=(node:Node,depth:number):FootprintNode=>{
            // Validate the engine-owned Node graph before recursively copying
            // so malformed/cyclic serialized prefabs cannot bypass math limits.
            if(!node||seen.has(node)||depth>32||++visited>1024||
                !Array.isArray(node.children)||!node.position||!node.scale)
                throw Error('Prefab hierarchy is invalid, cyclic or too large for automatic bounds.');
            seen.add(node);
            const radii:number[]=[];
            for(const collider of (typeof Collider==='function'?node.getComponents(Collider):[])){
                if(typeof BoxCollider==='function'&&collider instanceof BoxCollider)
                    radii.push(prefabBoxRadius(collider.center,collider.size));
                else if(typeof SphereCollider==='function'&&collider instanceof SphereCollider)
                    radii.push(prefabSphereRadius(collider.center,collider.radius));
                else if(typeof CapsuleCollider==='function'&&collider instanceof CapsuleCollider)
                    radii.push(prefabCapsuleRadius(collider.center,collider.radius,
                        collider.cylinderHeight));
                else if(typeof MeshCollider==='function'&&collider instanceof MeshCollider){
                    const mesh=collider.mesh;
                    if(!mesh)throw Error('Prefab MeshCollider is missing its Mesh bounds.');
                    radii.push(prefabMeshAabbRadius(mesh.minPosition,mesh.maxPosition)+
                        Math.hypot(collider.center.x,collider.center.y,collider.center.z));
                }else throw Error('Automatic footprint cannot bound an unsupported prefab Collider.');
            }
            for(const renderer of node.getComponents(MeshRenderer)){
                const mesh=renderer.mesh;
                if(!mesh)throw Error('Prefab MeshRenderer has no readable Mesh bounds.');
                radii.push(prefabMeshAabbRadius(mesh.minPosition,mesh.maxPosition));
            }
            return {position:{x:node.position.x,y:node.position.y,z:node.position.z},
                scale:{x:node.scale.x,y:node.scale.y,z:node.scale.z},
                radii,children:node.children.map(child=>extract(child,depth+1))};
        };
        return prefabHierarchyRadius(extract(root,0));
    }
    /** Snapshot explicit Collider.worldBounds without touching the physics scene or generated Nodes. */
    private obstacleBounds():PopulationWorldAabb[]{
        if(!Array.isArray(this.obstacleColliders)||this.obstacleColliders.length>64)
            throw Error('Population obstacle list must have no more than 64 Collider references.');
        const boxes:PopulationWorldAabb[]=[];
        for(const collider of this.obstacleColliders){
            if(!collider)throw Error('Population obstacle list contains a missing Collider reference.');
            if(collider.enabled===false||collider.node?.activeInHierarchy===false)continue;
            const bounds=collider.worldBounds;
            if(!bounds||!bounds.center||!bounds.halfExtents)
                throw Error('Assigned Collider has no readable World AABB bounds.');
            boxes.push({center:{x:bounds.center.x,y:bounds.center.y,z:bounds.center.z},
                halfExtents:{x:bounds.halfExtents.x,y:bounds.halfExtents.y,z:bounds.halfExtents.z}});
        }
        return boxes;
    }
    /** Read only explicit, active surface targets; no Scene-wide auto-discovery. */
    private surfaceTargets():Collider[]{
        if(!Array.isArray(this.surfaceColliders)||this.surfaceColliders.length<1||
           this.surfaceColliders.length>64)
            throw Error('Surface Conform needs 1–64 explicitly assigned 3D Colliders.');
        for(const collider of this.surfaceColliders)
            if(!collider)throw Error('Surface Conform contains a missing Collider reference.');
        const active=this.surfaceColliders.filter(c=>c.enabled!==false&&
            c.node?.isValid!==false&&c.node?.activeInHierarchy!==false);
        if(active.length===0)throw Error('Surface Conform has no active target Collider.');
        return active;
    }
    /** PhysicsSystem raycastResults are transient engine-owned results; copy values
     * inside each call, and permit only hits on the explicit target components. */
    private conformCandidates(candidates:PopulationCandidate[]):PopulationSurfacePlacement[]{
        const targets=this.surfaceTargets();
        const settings:PopulationSurfaceSettings={
            rayHeight:this.surfaceRayHeight,rayDepth:this.surfaceRayDepth,
            surfaceOffset:this.surfaceOffset,minNormalY:this.minSurfaceNormalY,
            skipMissing:this.skipMissingSurface,targetCount:targets.length,
        };
        return projectSurfaceCandidates(candidates,settings,this.surfaceRaycast(targets));
    }
    private surfaceRaycast(targets:ReadonlyArray<Collider>):PopulationSurfaceRaycast{
        if(!PhysicsSystem?.instance||typeof PhysicsSystem.instance.raycast!=='function'||
           typeof geometry?.Ray!=='function')
            throw Error('Surface Conform requires a working Physics 3D raycast in the active Scene.');
        const physics=PhysicsSystem.instance;
        return (origin,length)=>{
            const ray=new geometry.Ray(origin.x,origin.y,origin.z,0,-1,0);
            const profiler=this.populationProfile,started=profiler?.begin();
            let hit:boolean;
            try{hit=physics.raycast(ray,0xffffffff,length,false);}
            finally{profiler?.end('physics',started);}
            if(!hit)return [];
            const results=physics.raycastResults;
            if(!Array.isArray(results))throw Error('Physics raycastResults must be an array.');
            return results.map(hit=>{
                const index=targets.indexOf(hit.collider);
                const p=hit.hitPoint,n=hit.hitNormal;
                return {targetIndex:index,distance:hit.distance,
                    point:{x:p?.x??NaN,y:p?.y??NaN,z:p?.z??NaN},
                    normal:{x:n?.x??NaN,y:n?.y??NaN,z:n?.z??NaN}};
            });
        };
    }
    /** Cache immutable World BVHs by mesh identity + hash + collider pose/bounds.
     * Weak keys prevent detached obstacle references from being retained.
     * Mesh changes without updated hash require explicit invalidation/reload. */
    private _populationMeshCache=new WeakMap<MeshCollider,{
        asset:Mesh;key:string;geometry:ProximityTriangleMesh|null
    }>();
    private obstacleMeshShape(collider:MeshCollider,
        bounds:PopulationWorldAabb):ProximityTriangleMesh|null{
        const mesh=collider.mesh,node=collider.node;
        if(!mesh||!mesh.allowDataAccess||collider.convex||!node?.worldMatrix||
            !collider.center)return null;
        const m=node.worldMatrix,v=collider.center,b=bounds;
        const key=JSON.stringify([mesh.hash,
            m.m00,m.m01,m.m02,m.m04,m.m05,m.m06,
            m.m08,m.m09,m.m10,m.m12,m.m13,m.m14,
            v.x,v.y,v.z,
            b.center.x,b.center.y,b.center.z,
            b.halfExtents.x,b.halfExtents.y,b.halfExtents.z]);
        const cached=this._populationMeshCache.get(collider);
        if(cached?.asset===mesh&&cached.key===key)return cached.geometry;
        const result=meshColliderWorldBvh(mesh,m,v,b,{
            positionAttribute:gfx.AttributeName.ATTR_POSITION,
            formatTable:gfx.Format as unknown as Readonly<Record<string,number|string>>,
            triangleListMode:gfx.PrimitiveMode.TRIANGLE_LIST,
        });
        this._populationMeshCache.set(collider,{asset:mesh,key,geometry:result});
        return result;
    }
    /** Snapshot all active obstacle shapes once, prior to population clear().
     * Reuses the same strict adapters as SplineAnimate; a rejected OBB/Capsule
     * does NOT fall through to an optimistic approximation: use World AABB. */
    private obstacleShapes():PopulationObstacleShape[]{
        if(!Array.isArray(this.obstacleColliders)||this.obstacleColliders.length>64)
            throw Error('Population obstacle list must have no more than 64 Collider references.');
        const shapes:PopulationObstacleShape[]=[];
        for(const collider of this.obstacleColliders){
            if(!collider)throw Error('Population obstacle list contains a missing Collider reference.');
            if(collider.enabled===false||collider.node?.activeInHierarchy===false)continue;
            const bounds=collider.worldBounds;
            if(!bounds?.center||!bounds?.halfExtents)
                throw Error('Assigned Collider has no readable World AABB bounds.');
            const fallback:PopulationObstacleShape={kind:'aabb',bounds:{
                center:{x:bounds.center.x,y:bounds.center.y,z:bounds.center.z},
                halfExtents:{x:bounds.halfExtents.x,y:bounds.halfExtents.y,z:bounds.halfExtents.z},
            }};
            const matrix=collider.node?.worldMatrix;
            if(matrix&&typeof BoxCollider==='function'&&collider instanceof BoxCollider){
                const obb=colliderWorldObb(collider.center,collider.size,matrix,bounds);
                shapes.push(obb?{kind:'obb',box:obb}:fallback);
            }else if(matrix&&typeof CapsuleCollider==='function'&&collider instanceof CapsuleCollider){
                const capsule=colliderWorldCapsule(collider.center,collider.radius,
                    collider.cylinderHeight,collider.direction,matrix,bounds);
                shapes.push(capsule?{kind:'capsule',capsule}:fallback);
            }else if(matrix&&this.useMeshColliderBVH&&
                typeof MeshCollider==='function'&&collider instanceof MeshCollider){
                // Invalid/unreadable/convex/stale MeshCollider never drops a collision.
                let mesh:ProximityTriangleMesh|null=null;
                try{mesh=this.obstacleMeshShape(collider,fallback.bounds);}
                catch{mesh=null;}
                shapes.push(mesh?{kind:'mesh',mesh}:fallback);
            }else shapes.push(fallback);
        }
        return shapes;
    }
    /** Snapshot only explicitly selected, already spawned and lower-priority peers.
     * Strict monotonic priority gives a DAG (never mutual auto-respawn).
     * Read generated children from Scene so saved/reopened peer populations work.
     * Does not modify, clear or generate peers.
     */
    private peerControllers():SplineObjectController[]{
        const refs=this.occupancyPeerNodes;
        if(!Array.isArray(refs)||refs.length<1||refs.length>16||
           !Number.isInteger(this.occupancyPriority)||
           this.occupancyPriority<0||this.occupancyPriority>32767||
           !Number.isFinite(this.sharedOccupancyRadius)||
           this.sharedOccupancyRadius<0||this.sharedOccupancyRadius>100||
           !Number.isFinite(this.peerOccupancyClearance)||
           this.peerOccupancyClearance<0||this.peerOccupancyClearance>10000)
            throw Error('Shared Occupancy needs 1–16 peers and valid priority/radius/clearance.');
        const sceneRoot=populationSceneRoot(this.node),seen=new Set<Node>();
        const peers:SplineObjectController[]=[];
        for(const peerNode of refs){
            if(!peerNode||seen.has(peerNode)||peerNode===this.node||
               peerNode.isValid===false||peerNode.activeInHierarchy===false||
               populationSceneRoot(peerNode)!==sceneRoot)
                throw Error('Shared Occupancy peer must be a distinct, active Node in the same Scene.');
            seen.add(peerNode);
            const peer=peerNode.getComponent(SplineObjectController);
            if(!peer||peer===this||peer.isValid===false||peer.enabled===false||
               !Number.isInteger(peer.occupancyPriority)||
               peer.occupancyPriority<0||peer.occupancyPriority>=this.occupancyPriority||
               !Number.isFinite(peer.sharedOccupancyRadius)||
               peer.sharedOccupancyRadius<0||peer.sharedOccupancyRadius>100)
                throw Error('Shared Occupancy peer must have valid, strictly LOWER priority and footprint radius.');
            peers.push(peer);
        }
        return peers;
    }
    /** Serialized snapshots are keyed by Node identity, never child order.
     * Unknown/legacy children use the current manual radius. */
    private publishedRadiusMap():Map<Node,number>{
        const result=new Map<Node,number>();
        if(!this.publishPrefabFootprints)return result;
        const nodes=this.occupancySnapshotNodes,radii=this.occupancySnapshotRadii;
        if(!Array.isArray(nodes)||!Array.isArray(radii)||nodes.length!==radii.length||nodes.length>2048)
            throw Error('Invalid published footprint snapshot; respawn publisher.');
        const root=this.spawnedRoot;
        for(let i=0;i<nodes.length;i++){
            const n=nodes[i],r=radii[i];
            if(!n||n.isValid===false||n.parent!==root)continue;
            if(result.has(n)||!Number.isFinite(r)||r<0||r>100)
                throw Error('Invalid published footprint radius; respawn publisher.');
            result.set(n,r);
        }
        return result;
    }
    private storePublishedRadii(nodes:readonly Node[],radii:readonly number[]):void{
        this.occupancySnapshotNodes=this.publishPrefabFootprints?Array.from(nodes):[];
        this.occupancySnapshotRadii=this.publishPrefabFootprints?Array.from(radii):[];
    }
    private graphPublishedRadii(instances:readonly PopulationGraphInstance[]):Map<number,number>{
        const result=new Map<number,number>();
        if(!this.publishPrefabFootprints)return result;
        const parent=this.spawnedRoot?.isValid?this.spawnedRoot:(this.parentNode||this.node);
        const stretch=parentLinearStretch(parent.worldMatrix),bases=new Map<number,number>();
        for(const p of instances){
            let base=bases.get(p.prefabSlot);
            if(base===undefined){base=this.inferPrefabRadius(this.prefabs[p.prefabSlot]);bases.set(p.prefabSlot,base);}
            result.set(p.index,scaledPrefabFootprint(base,{x:stretch,y:stretch,z:stretch},p.scale??1,{x:1,y:1,z:1}));
        }
        return result;
    }
    private virtualOccupants(diagnostics:readonly PlacementDiagnostic[],radii:ReadonlyMap<number,number>):SharedOccupant[]{
        return diagnostics.filter(d=>d.reason==='accepted').map(d=>({
            position:{...d.position},radius:Math.max(this.sharedOccupancyRadius,
                this.publishPrefabFootprints?radii.get(d.index)??0:0),
        }));
    }
    private peerOccupants(skip?:ReadonlySet<SplineObjectController>):SharedOccupant[]{
        const sceneRoot=populationSceneRoot(this.node),entries:SharedOccupant[]=[];
        for(const peer of this.peerControllers()){
            if(skip?.has(peer))continue;
            const generated=peer.spawnedRoot;
            if(!generated?.isValid||populationSceneRoot(generated)!==sceneRoot||
               !Array.isArray(generated.children)||generated.children.length>2048)
                throw Error('Peer population must already exist in the same Scene; spawn lower priority first.');
            const published=peer.publishedRadiusMap();
            for(const instance of generated.children){
                if(!instance||instance.isValid===false)
                    throw Error('Peer population contains an invalid generated Node.');
                const p=instance.worldPosition;
                entries.push({position:{x:p?.x,y:p?.y,z:p?.z},
                    radius:Math.max(peer.sharedOccupancyRadius,published.get(instance)??0)});
            }
        }
        return entries;
    }
    private graphText():string{
        if(!this.populationGraphAsset)return this.populationGraphJson;
        return JSON.stringify(this.populationGraphAsset.json);
    }
    private graphSource(slot:number):SplineContainer|null{
        return slot===0?(this.spline||this.node.parent?.getComponent(SplineContainer)||null):slot===1?this.graphSplineB:this.graphSplineC;
    }
    private graphSignature(plan:PopulationGraphPlan,text:string,peerSnapshot?:readonly SharedOccupant[]):string{
        const matrix=(node:Node|undefined|null)=>{
            const m=node?.worldMatrix;return m?[m.m00,m.m01,m.m02,m.m04,m.m05,m.m06,m.m08,m.m09,m.m10,m.m12,m.m13,m.m14]:null;
        };
        const colliderKey=(c:Collider)=>{
            if(!c)return null;
            const bounds=c.worldBounds;
            return [c.node?.uuid,c.enabled,c.node?.isValid,c.node?.activeInHierarchy,matrix(c.node),bounds?.center,bounds?.halfExtents,
                typeof BoxCollider==='function'&&c instanceof BoxCollider?[c.center,c.size]:null,
                typeof CapsuleCollider==='function'&&c instanceof CapsuleCollider?[c.center,c.radius,c.cylinderHeight,c.direction]:null,
                typeof MeshCollider==='function'&&c instanceof MeshCollider?[c.mesh?.uuid,c.mesh?.hash,c.mesh?.allowDataAccess,c.convex,c.center]:null];
        };
        return JSON.stringify(['populationGraph',text,this.graphSamplesPerCurve,this.prefabs.map(p=>p?.uuid),this.useObjectPool,this.poolCapacity,this.publishPrefabFootprints,
            this.parentNode?.uuid,matrix(this.parentNode||this.node),this.spawnedRoot?.isValid?matrix(this.spawnedRoot):matrix(this.parentNode||this.node),
            plan.nodes.filter(n=>n.type==='spline').map(n=>{
                const s=this.graphSource(n.slot??0);return [s?.node?.uuid,s?.getRevision(),s?.closed,s?.enabled,s?.node?.isValid,s?.node?.activeInHierarchy,matrix(s?.node)];
            }),plan.nodes.some(n=>n.type==='surface')?this.surfaceColliders.map(colliderKey):null,
            plan.nodes.some(n=>n.type==='obstacle')?[this.useMeshColliderBVH,this.obstacleColliders.map(colliderKey)]:null,
            plan.nodes.some(n=>n.type==='sharedOccupancy')?[this.occupancyPriority,this.occupancyPeerNodes.map(n=>n?.uuid),peerSnapshot??this.peerOccupants()]:null,
            plan.nodes.some(n=>n.type==='terrainDensity')?[this.graphTerrainRevision,
                plan.nodes.filter(n=>n.type==='terrainDensity').map(n=>{
                    const node=this.graphTerrainNodes[n.slot??0],t=typeof Terrain==='function'?node?.getComponent(Terrain):null;
                    return [node?.uuid,node?.isValid,node?.activeInHierarchy,matrix(node),t?.enabled,t?.valid,t?.blockCount,t?.tileSize,t?.weightMapSize];
                })]:null,
            plan.nodes.some(n=>n.type==='materialDensity')?[this.graphMaterialRevision,
                plan.nodes.filter(n=>n.type==='materialDensity').map(n=>{
                    const node=this.graphMaterialNodes[n.slot??0],r=typeof MeshRenderer==='function'?node?.getComponent(MeshRenderer):null;
                    return [node?.uuid,node?.isValid,node?.activeInHierarchy,matrix(node),r?.enabled,r?.mesh?.uuid,r?.mesh?.hash,r?.mesh?.allowDataAccess];
                })]:null]);
    }
    /** Read-only evaluation of current graph inputs. Explicit respawn always
     * uses a fresh runner so moving physics results never reuse stale queries. */
    private prepareGraphPlacement(trace=false,peerSnapshot?:readonly SharedOccupant[]):PopulationGraphResult&{signature:string}{
        const profile=this.populationProfile,hostStart=profile?.begin();
        const text=this.graphText(),plan=parsePopulationGraph(text);
        if(!Array.isArray(this.prefabs)||this.prefabs.length<1||this.prefabs.length>128||this.prefabs.some(p=>!p))
            throw Error('Population Graph requires 1–128 nonempty Prefab slots; slot order is preserved.');
        const sources:PopulationGraphContext['sources'][number][]=[];
        for(const n of plan.nodes)if(n.type==='spline'){
            const slot=n.slot??0,s=this.graphSource(slot);
            if(!s||s.enabled===false||s.node?.isValid===false||s.node?.activeInHierarchy===false||s.count<2)
                throw Error('Population Graph requires an active SplineContainer in slot '+slot+'.');
            sources[slot]=samplePopulationGraphSource(s,this.graphSamplesPerCurve);
        }
        const context:PopulationGraphContext={sources,prefabSlotCount:this.prefabs.length};
        if(plan.nodes.some(n=>n.type==='surface')){
            const targets=this.surfaceTargets(),raycast=this.surfaceRaycast(targets);
            const masked=plan.nodes.some(n=>n.type==='surface'&&!!n.targetDensities?.length);
            if(masked){
                // Slots refer to the authored array, not the compacted active
                // list. Disabling an earlier collider must not shift weights.
                const authored=this.surfaceColliders.slice();
                if(new Set(authored).size!==authored.length)throw Error('Surface density masks require distinct Collider references.');
                const slots=targets.map(target=>authored.indexOf(target));
                context.surface={revision:'fresh-surface',targetCount:authored.length,raycast:(origin,length)=>
                    raycast(origin,length).map(hit=>({...hit,targetIndex:slots[hit.targetIndex]??-1}))};
            }else context.surface={revision:'fresh-surface',targetCount:targets.length,raycast};
        }
        if(plan.nodes.some(n=>n.type==='terrainDensity')){
            if(!Array.isArray(this.graphTerrainNodes)||this.graphTerrainNodes.length>8)throw Error('Population Graph supports up to 8 Terrain Nodes.');
            const terrains:NonNullable<PopulationGraphContext['terrains']>[number][]=[];
            for(const n of plan.nodes)if(n.type==='terrainDensity'){
                const slot=n.slot??0;if(!terrains[slot])terrains[slot]={revision:'fresh-terrain',sample:terrainDensitySource(this.graphTerrainNodes[slot])};
            }
            context.terrains=terrains;
        }
        if(plan.nodes.some(n=>n.type==='materialDensity')){
            if(!Array.isArray(this.graphMaterialNodes)||this.graphMaterialNodes.length>8)throw Error('Population Graph supports up to 8 material mesh Nodes.');
            const materials:NonNullable<PopulationGraphContext['materials']>[number][]=[];
            for(const n of plan.nodes)if(n.type==='materialDensity'){
                const slot=n.slot??0;if(!materials[slot])materials[slot]={revision:'fresh-material',source:materialDensitySource(this.graphMaterialNodes[slot])};
            }
            context.materials=materials;
        }
        if(plan.nodes.some(n=>n.type==='obstacle'))context.obstacles={revision:'fresh-obstacles',shapes:this.obstacleShapes()};
        if(plan.nodes.some(n=>n.type==='sharedOccupancy'))context.occupancy={revision:'fresh-occupancy',occupants:peerSnapshot??this.peerOccupants()};
        if(plan.nodes.some(n=>n.type==='sharedOccupancy'&&n.autoFootprint)){
            const selector=plan.nodes.find(n=>n.type==='prefab')!;
            validatePrefabWeights(selector.weights!,this.prefabs.length);
            const parent=this.spawnedRoot?.isValid?this.spawnedRoot:(this.parentNode||this.node);
            context.prefabFootprints={parentStretch:parentLinearStretch(parent.worldMatrix),
                radii:this.prefabs.map((p,i)=>selector.weights![i]===0?0:this.inferPrefabRadius(p))};
        }
        profile?.end('graphHost',hostStart);
        const evaluateStart=profile?.begin();
        const result=new PopulationGraphRunner().evaluate(plan,context,trace);
        profile?.end('graphEvaluate',evaluateStart);
        return {...result,signature:this.graphSignature(plan,text,context.occupancy?.occupants)};
    }
    public previewPopulationGraph():PopulationGraphInstance[]{return this.prepareGraphPlacement().instances;}
    private respawnPopulationGraph():number{
        const prepared=this.prepareGraphPlacement();
        const profile=this.populationProfile,commitStart=profile?.begin();
        const previous=this.spawnedRoot?.isValid?this.spawnedRoot:null;
        const parent=this.parentNode||this.node;
        // Same generated-root ownership contract as ordinary Object Controller.
        // A new root is staged inactive; existing root transforms are preserved.
        const radii=this.graphPublishedRadii(prepared.instances);
        const pool=this.preparePool();
        const staged=stagePopulationGraphInstances(previous,parent,this.prefabs,prepared.instances,pool,this.pool??undefined);
        this.settlePool(pool);
        this.spawnedRoot=staged.root;this._generated=staged.nodes;
        this.storePublishedRadii(staged.nodes,prepared.instances.map(p=>radii.get(p.index)??0));
        this._signature=prepared.signature;this._runtimeSpawned=!EDITOR_NOT_IN_PREVIEW;
        this._graphMetrics=prepared.metrics;this._graphWarning='';
        profile?.end('commit',commitStart);
        return staged.nodes.length;
    }
    private signature():string{
        if(this.usePopulationGraph){const text=this.graphText();return this.graphSignature(parsePopulationGraph(text),text);}
        const spline=this.spline||this.node.parent?.getComponent(SplineContainer)||null;
        return JSON.stringify([spline?.getRevision(),spline?.node.worldMatrix,this.prefabs.map(p=>p?.uuid),this.useObjectPool,this.poolCapacity,
            this.usePrefabWeights,this.usePrefabWeights?this.prefabWeights:null,this.parentNode?.uuid,
            this.publishPrefabFootprints,this.publishPrefabFootprints?(this.spawnedRoot?.worldMatrix??(this.parentNode||this.node).worldMatrix):null,
            this.modifiers?.getRevision(),this.noise?.node.uuid,this.noise?.getRevision(),this.method,this.count,this.spacing,this.startProgress,this.endProgress,this.offset,
            this.randomPosition,this.randomRotation,this.randomScale,this.scaleMultiplier,this.seed,
            this.enablePopulationRules,this.enablePopulationRules?[
                this.density,this.densityKeys.map(k=>[k.progress,k.density]),
                this.exclusions.map(x=>[x.startProgress,x.endProgress]),this.minWorldSpacing,
            ]:null,this.avoidObstacleColliders,this.avoidObstacleColliders?[
                this.obstacleClearance,
                this.obstacleColliders.map(c=>{
                    if(!c)return null;
                    if(c.enabled===false||c.node?.activeInHierarchy===false)return [c.node?.uuid,false];
                    const bounds=c.worldBounds;
                    return [c.node?.uuid,true,bounds?.center,bounds?.halfExtents];
                }),
            ]:null,this.avoidObstacleColliders?[
                this.usePreciseObstacleShapes,
                this.usePreciseObstacleShapes?[
                    this.autoPrefabFootprint?null:this.placementFootprintRadius,
                    this.autoPrefabFootprint,this.useMeshColliderBVH,
                    this.obstacleColliders.map(c=>{
                        if(!c)return null;
                        return [c.node?.worldMatrix,
                            typeof BoxCollider==='function'&&c instanceof BoxCollider?
                                [c.center,c.size]:null,
                            typeof CapsuleCollider==='function'&&c instanceof CapsuleCollider?
                                [c.center,c.radius,c.cylinderHeight,c.direction]:null,
                            this.useMeshColliderBVH&&typeof MeshCollider==='function'&&
                                c instanceof MeshCollider?
                                [c.mesh?.uuid,c.mesh?.hash,c.mesh?.allowDataAccess,
                                    c.convex,c.center]:null];
                    }),
                ]:null,
            ]:null,this.avoidPeerPopulation,this.avoidPeerPopulation?[
                this.occupancyPriority,this.sharedOccupancyRadius,
                this.peerOccupancyClearance,
                this.occupancyPeerNodes.map(node=>{
                    const peer=node?.getComponent(SplineObjectController);
                    const published=peer?.publishedRadiusMap();
                    return [node?.uuid,peer?.occupancyPriority,
                        peer?.sharedOccupancyRadius,peer?.publishPrefabFootprints,peer?.spawnedRoot?.uuid,
                        peer?.spawnedRoot?.children.map(child=>[
                            child.uuid,child.worldPosition,published?.get(child)??0])];
                }),
            ]:null,this.conformToSurface,this.conformToSurface?[
                this.surfaceRayHeight,this.surfaceRayDepth,this.surfaceOffset,
                this.minSurfaceNormalY,this.skipMissingSurface,this.alignToSurfaceNormal,
                this.surfaceColliders.map(c=>{
                    if(!c)return null;
                    const bounds=c.worldBounds;
                    return [c.node?.uuid,c.enabled,c.node?.activeInHierarchy,
                        c.node?.worldMatrix,bounds?.center,bounds?.halfExtents];
                }),
            ]:null,this.alignToSpline,this.includeEndPoint]);
    }
    onEnable():void{if(!EDITOR_NOT_IN_PREVIEW&&this.spawnOnStart)this.spawn();}
    update():void{
        if(EDITOR_NOT_IN_PREVIEW||!this._runtimeSpawned||!this.rebuildOnChange)return;
        if(!this.usePopulationGraph){if(this.signature()!==this._signature)this.respawn();return;}
        try{if(this.signature()!==this._signature)this.respawn();else this._graphWarning='';}
        catch(error){this._graphWarning=String(error);}
    }
    /** Spawn only if the serialized/generated root has no children. */
    public spawn():number{
        if(this.spawnedRoot?.isValid&&this.spawnedRoot.children.length){this._signature=this.signature();return 0;}
        return this.respawn();
    }
    /** Authoritative preflight for both read-only preview and Respawn. */
    public previewPlacement():PlacementDiagnostic[]{
        if(this.usePopulationGraph)return this.prepareGraphPlacement(true).diagnostics!;
        return this.preparePlacement(true)?.diagnostics??[];
    }
    /** Read-only exact candidate counts (not the limited drawn Gizmo markers). */
    public summarizePlacement():PlacementSummary{
        return this.previewPlacementReport().summary;
    }
    /** Full read-only trace, including the actual accepted prefab slot. */
    public previewPlacementReport():PlacementReport{
        if(this.usePopulationGraph){
            const graph=this.prepareGraphPlacement(true);
            return this.profiledReport(graph.diagnostics!,graph.instances,graph.stages);
        }
        const prepared=this.preparePlacement(true);
        const diagnostics=prepared?.diagnostics??[];
        return this.profiledReport(diagnostics,this.ordinaryPrefabAssignments(prepared,diagnostics));
    }
    /** Identical deterministic picker for individual and simulated batch
     * reports. Slot indexes are local to the controller's authored array. */
    private ordinaryPrefabAssignments(prepared:ReturnType<SplineObjectController['preparePlacement']>,
        diagnostics:ReadonlyArray<PlacementDiagnostic>):Array<{index:number;prefabSlot:number}>{
        if(!prepared)return [];
        const slots=this.prefabs.map((p,i)=>p?i:-1).filter(i=>i>=0);
        return diagnostics.filter(d=>d.reason==='accepted').map(d=>({
            index:d.index,prefabSlot:slots[this.pickPrefabIndex(prepared.variants.length,prepared.weights,d.index)]
        }));
    }
    private profiledReport(...args:Parameters<typeof createPlacementReport>):PlacementReport{
        const profile=this.populationProfile,start=profile?.begin();
        const report=createPlacementReport(...args);
        profile?.end('report',start);
        return report;
    }
    // Transient editor-only focus. Not a Cocos property, never copied/spawned.
    private placementInspection:{index:number;revision:string}|null=null;
    public setPlacementInspection(index:number,report:PlacementReport):void{
        this.placementInspection=null;
        if(index===-1)return;
        if(!Number.isInteger(index)||index<0||index>2047||!report.rows.some(r=>r.index===index))
            throw Error('Candidate index is absent from placement report.');
        this.placementInspection={index,revision:this.placementPreviewRevision()};
    }
    public getPlacementInspection(revision:string):number|null{
        return this.placementInspection?.revision===revision?this.placementInspection.index:null;
    }
    public placementPreviewRevision():string{
        return JSON.stringify([this.signature(),this.showPlacementGizmos,
            this.placementGizmoLimit,this.placementGizmoSize,this.showPlacementFootprints]);
    }
    private preparePlacement(trace:boolean,peerSnapshot?:readonly SharedOccupant[]){
        const profile=this.populationProfile,start=profile?.begin();
        try{return this.prepareOrdinaryPlacement(trace,peerSnapshot);}
        finally{profile?.end('ordinaryPrepare',start);}
    }
    private prepareOrdinaryPlacement(trace:boolean,peerSnapshot?:readonly SharedOccupant[]){
        // Reject malformed noise configs BEFORE destroying previously spawned objects.
        if(this.noise)this.noise.sample(0);
        const spline=this.spline||this.node.parent?.getComponent(SplineContainer)||null;
        const variants=this.prefabs.filter((p):p is Prefab=>!!p);
        if(!spline||spline.count<2||!variants.length){
            return null;
        }
        // The opt-in weighted picker uses the SAME deterministic prefab RNG channel 0.
        // Validate before clear(); source null slots never consume a positive weight.
        let weights:number[]|null=null;
        if(this.usePrefabWeights){
            validatePrefabWeights(this.prefabWeights,this.prefabs.length);
            weights=this.prefabs.map((p,i)=>p?this.prefabWeights[i]:null)
                .filter((v):v is number=>v!==null);
            validatePrefabWeights(weights,variants.length);
        }
        const start=Math.max(0,Math.min(1,this.startProgress)),end=Math.max(0,Math.min(1,this.endProgress));
        if(end<start){return null;}
        const range=end-start;
        const closedLoop=spline.closed&&range>=1-1e-6;
        const span=spline.length*range;
        const steps=Math.max(0.001,this.spacing);
        const total=this.method===InstantiateMethod.Distance
            ? Math.min(2048,Math.max(1,Math.floor(span/steps)+1))
            : Math.min(2048,Math.max(1,Math.floor(this.count)));
        // Auto footprint is opt-in: calculate all selectable prefab asset radii
        // without instantiating, before any generated Node can be cleared.
        const obstacleAuto=this.avoidObstacleColliders&&this.usePreciseObstacleShapes&&this.autoPrefabFootprint;
        const autoFootprints=(obstacleAuto||this.publishPrefabFootprints)?
            variants.map((prefab,index)=>{
                if(weights&&weights[index]===0)return 0; // slot cannot be selected
                return this.inferPrefabRadius(prefab);
            }):null;
        const placementParent=this.spawnedRoot?.isValid?this.spawnedRoot:
            (this.parentNode||this.node);
        const parentStretch=autoFootprints?
            parentLinearStretch(placementParent.worldMatrix):1;
        // Plan ALL final World-space positions before destroying previously spawned
        // Nodes. Strict policy errors cannot destroy a valid existing population.
        // The legacy (opt-out) path below is otherwise unchanged.
        let accepted:Set<number>|null=null;
        let diagnostics:PlacementDiagnostic[]=[];
        const surfacePlan=new Map<number,PopulationSurfacePlacement>();
        const candidateRadii=new Map<number,number>();
        if(this.enablePopulationRules||this.avoidObstacleColliders||this.conformToSurface||this.avoidPeerPopulation||this.publishPrefabFootprints||trace){
            const policy:PopulationPolicy=this.enablePopulationRules?{
                seed:this.seed,closed:spline.closed===true,density:this.density,
                densityKeys:this.densityKeys,exclusions:this.exclusions,
                minWorldSpacing:this.minWorldSpacing,
            }:{
                seed:this.seed,closed:spline.closed===true,density:1,
                densityKeys:[],exclusions:[],minWorldSpacing:0,
            };
            const candidates:PopulationCandidate[]=[];
            for(let i=0;i<total;i++){
                const d=this.method===InstantiateMethod.Distance?Math.min(span,i*steps):
                    (total>1?span*i/((closedLoop||!this.includeEndPoint)?total:total-1):0);
                if(closedLoop&&d>=span-1e-6&&i>0)break;
                const progress=start+(spline.length>1e-8?d/spline.length:0);
                const modifier=this.modifiers?.sample(progress),noise=this.noise?.sample(progress);
                const frame=new Quat();Quat.multiply(frame,spline.node.worldRotation,spline.evaluateRotation(progress));
                const jitter=(axis:number,range:number)=>(this.rand(i,axis)*2-1)*range;
                const delta=new Vec3(
                    this.offset.x+(modifier?.offset.x||0)+(noise?.x||0)+jitter(1,this.randomPosition.x),
                    this.offset.y+(modifier?.offset.y||0)+(noise?.y||0)+jitter(2,this.randomPosition.y),
                    this.offset.z+(modifier?.offset.z||0)+(noise?.z||0)+jitter(3,this.randomPosition.z));
                Vec3.transformQuat(delta,delta,frame);
                const pos=spline.evaluateWorldPosition(progress);Vec3.add(pos,pos,delta);
                candidates.push({index:i,progress,position:{x:pos.x,y:pos.y,z:pos.z}});
                if(autoFootprints){
                    const selectedVariant=this.pickPrefabIndex(variants.length,weights,i);
                    const scaleFactor=this.scaleMultiplier*(1+jitter(7,this.randomScale));
                    const modifierScale={
                        x:modifier?.scale.x||1,y:modifier?.scale.y||1,z:modifier?.scale.z||1,
                    };
                    candidateRadii.set(i,scaledPrefabFootprint(
                        autoFootprints[selectedVariant],{x:parentStretch,y:parentStretch,z:parentStretch},
                        scaleFactor,modifierScale));
                }
            }
            // Surface projection happens before AABB and World-spacing filters.
            // The projected position is also reused at commit, never recomputed.
            const projected=this.conformToSurface?this.conformCandidates(candidates):candidates;
            if(this.conformToSurface)for(const hit of projected as PopulationSurfacePlacement[])
                surfacePlan.set(hit.index,hit);
            // Exclude occupied obstacle centers BEFORE pairwise spacing.
            const viable=this.avoidObstacleColliders?
                (this.usePreciseObstacleShapes?
                    (obstacleAuto?
                        filterPopulationShapeCandidatesForRadii(projected,this.obstacleShapes(),
                            this.obstacleClearance,projected.map(c=>{
                                const radius=candidateRadii.get(c.index);
                                if(radius===undefined)throw Error('Missing planned prefab radius.');
                                return radius;
                            })):
                        filterPopulationShapeCandidates(projected,this.obstacleShapes(),
                            this.obstacleClearance,this.placementFootprintRadius)):
                    filterObstacleCandidates(projected,this.obstacleBounds(),this.obstacleClearance)):
                projected;
            const shared=this.avoidPeerPopulation?
                filterSharedOccupancy(viable.map((candidate):SharedOccupancyCandidate=>{
                    const automatic=candidateRadii.get(candidate.index);
                    return {...candidate,radius:Math.max(this.sharedOccupancyRadius,automatic??0)};
                }),peerSnapshot??this.peerOccupants(),this.peerOccupancyClearance):viable;
            // Peer-rejected candidates never reserve a Min World Spacing cell.
            const finalRejections:{index:number;reason:PopulationRejectReason}[]=[];
            const indices=planPopulation(shared,policy,trace?
                (index,reason)=>finalRejections.push({index,reason}):undefined);
            accepted=new Set(indices);
            if(trace){
                const previewRadii=(this.avoidPeerPopulation||this.publishPrefabFootprints)?
                    new Map([...candidateRadii].map(([index,radius])=>
                        [index,Math.max(radius,this.sharedOccupancyRadius)])):candidateRadii;
                const manual=this.avoidObstacleColliders&&this.usePreciseObstacleShapes&&
                    !this.autoPrefabFootprint?this.placementFootprintRadius:0;
                const diagnosticStart=this.populationProfile?.begin();
                diagnostics=attributePlacementDiagnostics({
                    planned:candidates,projected,obstacle:viable,peers:shared,
                    accepted:indices,finalRejections,radii:previewRadii,
                    defaultRadius:Math.max(manual,
                        (this.avoidPeerPopulation||this.publishPrefabFootprints)?this.sharedOccupancyRadius:0),
                });
                this.populationProfile?.end('ordinaryDiagnostics',diagnosticStart);
            }
        }
        return {spline,variants,weights,start,closedLoop,span,steps,total,accepted,
            surfacePlan,diagnostics,candidateRadii};
    }
    private static batchRunning=false;
    private static validateBatchMember(c:SplineObjectController):void{
        if(!(c instanceof SplineObjectController)||c.isValid===false||c.enabled===false||
           !c.node||c.node.isValid===false||c.node.activeInHierarchy===false||
           !Number.isInteger(c.occupancyPriority)||c.occupancyPriority<0||c.occupancyPriority>32767)
            throw Error('Population batch requires active controllers and valid priorities.');
    }
    private static batchDependencies(c:SplineObjectController):SplineObjectController[]{
        const consumes=c.usePopulationGraph?parsePopulationGraph(c.graphText()).nodes.some(n=>n.type==='sharedOccupancy'):c.avoidPeerPopulation;
        return consumes?c.peerControllers():[];
    }
    /** Single preflight for read-only inspection and actual execution. */
    private static prepareBatch(controllers:readonly SplineObjectController[]){
        if(!Array.isArray(controllers)||controllers.length<1||controllers.length>64)
            throw Error('Population batch requires 1–64 controllers.');
        const owners=new Set<SplineObjectController>(),nodes=new Set<Node>();
        let scene:Node|null=null;
        const ordered=Array.from(controllers,(c,index):PopulationBatchEntry=>{
            this.validateBatchMember(c);
            const root=populationSceneRoot(c.node);
            if(scene&&scene!==root)throw Error('Population batch controllers must share one Scene.');
            scene=root;
            if(owners.has(c)||nodes.has(c.node))throw Error('Duplicate population batch controller or Node.');
            owners.add(c);nodes.add(c.node);
            return {controller:c,index,priority:c.occupancyPriority,node:c.node,graph:c.usePopulationGraph,
                peers:[],externalOccupants:[]};
        }).sort((a,b)=>a.priority-b.priority||a.index-b.index);
        for(const item of ordered){
            const c=item.controller;
            item.peers=this.batchDependencies(c);
            if(item.peers.length){
                // Only external snapshots are required now. Internal peers
                // will publish fresh occupants after their own respawn.
                const external=c.peerOccupants(owners);
                filterSharedOccupancy([],external,c.peerOccupancyClearance);
                item.externalOccupants=external;
            }
        }
        return {ordered,owners,scene};
    }
    /** May be called in Edit or Play mode. Never evaluates placement, spawns,
     * reserves occupancy, changes flags or updates the last execution report. */
    public static previewBatch(controllers:readonly SplineObjectController[]):PopulationBatchPlanEntry[]{
        const {ordered,owners}=this.prepareBatch(controllers);
        return ordered.map(item=>this.batchPlanRow(item,owners));
    }
    private static batchPlanRow(item:PopulationBatchEntry,owners:ReadonlySet<SplineObjectController>):PopulationBatchPlanEntry{
        return {
            controller:item.controller,inputIndex:item.index,priority:item.priority,
            mode:item.graph?'graph':'ordinary',
            internalPeers:item.peers.filter(peer=>owners.has(peer)),
            externalPeers:item.peers.filter(peer=>!owners.has(peer)),
            externalOccupantCount:item.externalOccupants.length,
            spawnOnStart:item.controller.spawnOnStart,rebuildOnChange:item.controller.rebuildOnChange,
        };
    }
    /** Simulate the runtime placement pipeline in priority order without
     * instantiating or clearing anything. Internal peers publish virtual
     * accepted positions with the same manual radius as runtime peers.
     * Topology errors throw; placement errors return a partial preview.
     * Assumes scene transforms, physics targets and prefab callbacks do not
     * change between simulated stages. This is not an execution guarantee. */
    public static previewBatchPlacement(controllers:readonly SplineObjectController[]):PopulationBatchPlacementPreview{
        const {ordered,owners,scene}=this.prepareBatch(controllers);
        const virtual=new Map<SplineObjectController,{occupants:SharedOccupant[];rootReady:boolean}>();
        const completed:PopulationBatchPlacementEntry[]=[];
        let total=0,accepted=0,rejected=0;
        for(let i=0;i<ordered.length;i++){
            const item=ordered[i],c=item.controller;
            try{
                const row=this.batchPlanRow(item,owners);
                const occupied=item.externalOccupants.slice();
                let internalOccupantCount=0;
                for(const peer of row.internalPeers){
                    const snapshot=virtual.get(peer);
                    if(!snapshot?.rootReady)throw Error('Simulated peer population has no valid generated root; spawn lower priority first.');
                    internalOccupantCount+=snapshot.occupants.length;
                    for(const occupant of snapshot.occupants)occupied.push(occupant);
                }
                if(item.peers.length)filterSharedOccupancy([],occupied,c.peerOccupancyClearance);
                if(c.useObjectPool&&(!Number.isInteger(c.poolCapacity)||c.poolCapacity<0||c.poolCapacity>2048))
                    throw Error('Invalid spline pool capacity.');
                let diagnostics:PlacementDiagnostic[],summary:PlacementSummary,createsRoot:boolean;
                let radii:ReadonlyMap<number,number>=new Map();
                if(item.graph){
                    const graph=c.prepareGraphPlacement(true,occupied);
                    diagnostics=graph.diagnostics!;
                    if(c.publishPrefabFootprints)radii=c.graphPublishedRadii(graph.instances);
                    summary={...summarizePlacementDiagnostics(diagnostics),
                        prefabVariants:summarizePrefabVariants(diagnostics,graph.instances),
                        graphStages:graph.stages!.map(s=>({...s,examples:s.examples.slice()}))};
                    createsRoot=true;
                }else{
                    const prepared=c.preparePlacement(true,occupied);
                    diagnostics=prepared?.diagnostics??[];
                    radii=prepared?.candidateRadii??new Map();
                    summary={...summarizePlacementDiagnostics(diagnostics),
                        prefabVariants:summarizePrefabVariants(diagnostics,c.ordinaryPrefabAssignments(prepared,diagnostics))};
                    // Legacy non-pooled empty placement never creates a root.
                    createsRoot=!!prepared&&(c.useObjectPool||summary.accepted>0);
                }
                const root=c.spawnedRoot?.isValid?c.spawnedRoot:null;
                const parent=root??c.parentNode??c.node;
                const rootReady=(!!root||createsRoot)&&parent.isValid!==false&&populationSceneRoot(parent)===scene;
                const kept=diagnostics.filter(d=>d.reason==='accepted');
                const occupants=c.virtualOccupants(diagnostics,radii);
                virtual.set(c,{occupants,rootReady});
                completed.push({...row,summary,acceptedIndices:kept.map(d=>d.index),internalOccupantCount,publishesRoot:rootReady});
                total+=summary.total;accepted+=summary.accepted;rejected+=summary.rejected;
            }catch(error){
                return {completed,failed:c,error:String(error),skipped:ordered.slice(i+1).map(x=>x.controller),total,accepted,rejected};
            }
        }
        return {completed,failed:null,error:null,skipped:[],total,accepted,rejected};
    }
    /**
     * Explicit runtime-only scheduling. Sort by priority, then input order.
     * Validate complete dependency topology before any spawn. External peers
     * must already exist; included peers are sampled only after their new spawn.
     * A failure stops the batch; earlier commits are not rolled back.
     */
    public static respawnBatch(controllers:readonly SplineObjectController[]):PopulationBatchResult{
        if(EDITOR_NOT_IN_PREVIEW)throw Error('Population batch is runtime-only; no Editor Undo transaction.');
        if(this.batchRunning)throw Error('Population batch is already running.');
        this.batchRunning=true;
        try{
            const {ordered,scene}=this.prepareBatch(controllers);
            const completed:{controller:SplineObjectController;count:number}[]=[];
            for(let i=0;i<ordered.length;i++){
                const item=ordered[i],c=item.controller;
                try{
                    this.validateBatchMember(c);
                    const peers=this.batchDependencies(c);
                    if(c.node!==item.node||populationSceneRoot(c.node)!==scene||
                       c.occupancyPriority!==item.priority||c.usePopulationGraph!==item.graph||peers.length!==item.peers.length||
                       peers.some((peer,index)=>peer!==item.peers[index]))
                        throw Error('Population batch topology changed during execution.');
                    completed.push({controller:c,count:c.respawn()});
                }catch(error){
                    return {completed,failed:c,error:String(error),skipped:ordered.slice(i+1).map(x=>x.controller)};
                }
            }
            return {completed,failed:null,error:null,skipped:[]};
        }finally{this.batchRunning=false;}
    }
    /** Editor-only synchronous ownership transaction. No native Undo snapshot
     * here: the Editor bridge must explicitly own that workflow. All placement
     * plans are prepared before any scene node is instantiated. */
    public static respawnEditorBatch(controllers:readonly SplineObjectController[]):{
        completed:ReadonlyArray<{controller:SplineObjectController;count:number}>;cleanupErrors:string[];
    }{
        if(!EDITOR_NOT_IN_PREVIEW)throw Error('Editor population batch requires Edit mode.');
        if(this.batchRunning)throw Error('Population batch is already running.');
        this.batchRunning=true;
        try{
            const {ordered,owners,scene}=this.prepareBatch(controllers);
            const roots=new Set<Node>();
            const under=(node:Node,ancestor:Node)=>{
                let depth=0;
                for(let p:Node|null=node;p;p=p.parent){
                    if(p===ancestor)return true;
                    if(++depth>128)throw Error('Invalid population hierarchy.');
                }
                return false;
            };
            for(const {controller:c} of ordered){
                const root=c.spawnedRoot;
                if(root){
                    if(root.isValid===false||roots.has(root)||root.parent!==(c.parentNode||c.node)||
                       populationSceneRoot(root)!==scene)throw Error('Invalid or duplicate generated population root.');
                    roots.add(root);
                }
            }
            // A batch must not delete another member, its explicit inputs, or
            // an external publisher along with its generated children.
            for(const item of ordered){
                const c=item.controller,parent=c.parentNode||c.node;
                if(parent.isValid===false||populationSceneRoot(parent)!==scene)
                    throw Error('Invalid population batch parent Scene.');
                const refs=[c.node,parent,c.spline?.node,c.graphSplineB?.node,c.graphSplineC?.node,
                    c.modifiers?.node,c.noise?.node,...c.graphTerrainNodes,...c.graphMaterialNodes,
                    ...c.surfaceColliders.map(x=>x?.node),...c.obstacleColliders.map(x=>x?.node),
                    ...item.peers.filter(p=>!owners.has(p)).flatMap(p=>[p.node,p.spawnedRoot])];
                for(const ref of refs)if(ref)for(const root of roots)if(under(ref,root))
                    throw Error('Population batch input overlaps a generated root.');
            }
            const virtual=new Map<SplineObjectController,SharedOccupant[]>();
            const plans:PopulationBatchStagePlan[]=[];
            const publishedRadii:number[][]=[];
            for(const item of ordered){
                const c=item.controller,occupied=item.externalOccupants.slice();
                for(const peer of item.peers)if(owners.has(peer)){
                    const values=virtual.get(peer);
                    if(!values)throw Error('Missing internal population plan.');
                    for(const value of values)occupied.push(value);
                }
                if(item.peers.length)filterSharedOccupancy([],occupied,c.peerOccupancyClearance);
                let diagnostics:PlacementDiagnostic[],placements:PopulationPlacement[];
                let radii:ReadonlyMap<number,number>=new Map();
                let placementIndices:number[];
                if(item.graph){
                    const graph=c.prepareGraphPlacement(true,occupied);
                    diagnostics=graph.diagnostics!;
                    placements=graphPopulationPlacements(c.prefabs,graph.instances);
                    radii=c.graphPublishedRadii(graph.instances);
                    placementIndices=graph.instances.map(p=>p.index);
                }else{
                    const ordinary=c.preparePlacement(true,occupied);
                    diagnostics=ordinary?.diagnostics??[];
                    const planned=ordinary?Array.from(c.ordinaryPlacements(ordinary)):[];
                    placements=planned;placementIndices=planned.map(p=>p.index);
                    radii=ordinary?.candidateRadii??new Map();
                }
                const summary=summarizePlacementDiagnostics(diagnostics);
                if(summary.accepted!==placements.length)throw Error('Population batch placement count mismatch.');
                virtual.set(c,c.virtualOccupants(diagnostics,radii));
                publishedRadii.push(placementIndices.map(index=>radii.get(index)??0));
                plans.push({previous:c.spawnedRoot,parent:c.parentNode||c.node,placements});
            }
            // Edit-mode batches intentionally publish empty roots too, unlike
            // legacy individual non-pooled respawn; no runtime pool is touched.
            const staged=stagePopulationBatch(plans);
            const completed=ordered.map(({controller:c},i)=>{
                const result=staged.results[i];
                c.spawnedRoot=result.root;c._generated=result.nodes;
                c.storePublishedRadii(result.nodes,publishedRadii[i]);
                c._runtimeSpawned=false;c._signature='';c._graphWarning='';
                c._graphMetrics={computed:0,reused:0,nodes:0};
                return {controller:c,count:result.nodes.length};
            });
            return {completed,cleanupErrors:staged.cleanupErrors};
        }finally{this.batchRunning=false;}
    }
    /** Only clear old generated instances AFTER all placement validation. */
    public respawn():number{
        if(this.usePopulationGraph)return this.respawnPopulationGraph();
        const prepared=this.preparePlacement(false);
        const profile=this.populationProfile,commitStart=profile?.begin();
        const pool=this.preparePool();
        if(!prepared){this.clear();this.settlePool(pool);this._signature=this.signature();profile?.end('commit',commitStart);return 0;}
        if(!pool){this.clear();this.settlePool(undefined);}
        const placements=this.ordinaryPlacements(prepared);
        if(!pool)for(const placement of placements){
            const node=instantiate(placement.prefab);
            node.name=placement.name;
            node.setParent(this.ensureSpawnRoot('Spline Objects'));
            placement.configure(node);this._generated.push(node);
            if(this.publishPrefabFootprints){this.occupancySnapshotNodes.push(node);this.occupancySnapshotRadii.push(prepared.candidateRadii.get(placement.index)??0);}
        }
        if(pool){
            const planned=Array.from(placements);
            const staged=stagePopulationPlacements(this.spawnedRoot?.isValid?this.spawnedRoot:null,
                this.parentNode||this.node,planned,pool);
            this.spawnedRoot=staged.root;this._generated=staged.nodes;
            this.storePublishedRadii(staged.nodes,planned.map(p=>prepared.candidateRadii.get(p.index)??0));this.settlePool(pool);
        }
        this._graphMetrics={computed:0,reused:0,nodes:0};this._graphWarning='';
        this._signature=this.signature();
        this._runtimeSpawned=!EDITOR_NOT_IN_PREVIEW;
        profile?.end('commit',commitStart);
        return this._generated.length;
    }
    private *ordinaryPlacements(prepared:NonNullable<ReturnType<SplineObjectController['preparePlacement']>>):IterableIterator<PopulationPlacement&{name:string;index:number}>{
        const {spline,variants,weights,start,closedLoop,span,steps,total,accepted,surfacePlan}=prepared;
        for(let i=0;i<total;i++){
            const d=this.method===InstantiateMethod.Distance?Math.min(span,i*steps):
                (total>1?span*i/((closedLoop||!this.includeEndPoint)?total:total-1):0);
            if(closedLoop&&d>=span-1e-6&&i>0)break;
            if(accepted&&!accepted.has(i))continue;
            const progress=start+(spline.length>1e-8?d/spline.length:0);
            const modifier=this.modifiers?.sample(progress);
            const noise=this.noise?.sample(progress);
            const variantIndex=this.pickPrefabIndex(variants.length,weights,i);
            const template=variants[variantIndex];
            const name=`Spline Object ${String(i).padStart(3,'0')}`;
            const configure=(node:Node)=>{
            node.name=name;
            const frame=new Quat();Quat.multiply(frame,spline.node.worldRotation,spline.evaluateRotation(progress));
            const jitter=(axis:number,range:number)=>(this.rand(i,axis)*2-1)*range;
            const delta=new Vec3(this.offset.x+(modifier?.offset.x||0)+(noise?.x||0)+jitter(1,this.randomPosition.x),
                this.offset.y+(modifier?.offset.y||0)+(noise?.y||0)+jitter(2,this.randomPosition.y),
                this.offset.z+(modifier?.offset.z||0)+(noise?.z||0)+jitter(3,this.randomPosition.z));
            Vec3.transformQuat(delta,delta,frame);
            const planned=surfacePlan.get(i);
            const pos=spline.evaluateWorldPosition(progress);Vec3.add(pos,pos,delta);
            if(planned)pos.set(planned.position.x,planned.position.y,planned.position.z);
            node.setWorldPosition(pos);
            if(this.alignToSpline){
                if(this.conformToSurface&&this.alignToSurfaceNormal&&planned?.surfaceNormal){
                    const forward=new Vec3();
                    Vec3.transformQuat(forward,new Vec3(0,0,1),frame);
                    const axes=surfaceBasis(planned.surfaceNormal,forward);
                    Quat.fromAxes(frame,
                        new Vec3(axes.right.x,axes.right.y,axes.right.z),
                        new Vec3(axes.up.x,axes.up.y,axes.up.z),
                        new Vec3(axes.forward.x,axes.forward.y,axes.forward.z));
                }
                const r=Quat.fromEuler(new Quat(),jitter(4,this.randomRotation.x),jitter(5,this.randomRotation.y),
                    jitter(6,this.randomRotation.z)+(modifier?.roll||0));
                Quat.multiply(frame,frame,r);node.setWorldRotation(frame);
            }
            const s=node.scale.clone();const f=this.scaleMultiplier*(1+jitter(7,this.randomScale));
            s.x*=f*(modifier?.scale.x||1);s.y*=f*(modifier?.scale.y||1);s.z*=f*(modifier?.scale.z||1);
            node.setScale(s);
            };
            yield {prefab:template,configure,name,index:i};
        }
    }
    private ensureSpawnRoot(name:string):Node{
        if(this.spawnedRoot?.isValid)return this.spawnedRoot;
        const root=new Node(name+' (Generated)');root.setParent(this.parentNode||this.node);
        this.spawnedRoot=root;return root;
    }
    public clear():void{
        if(this.spawnedRoot?.isValid){
            for(const n of [...this.spawnedRoot.children]){if(this.pool?.release(n))continue;n.removeFromParent();n.destroy();}
        }
        this.pool?.releaseAll();
        if(EDITOR_NOT_IN_PREVIEW||!this.useObjectPool){this.pool?.dispose();this.pool=null;}
        this.storePublishedRadii([],[]);
        this._generated=[];this._runtimeSpawned=false;this._graphMetrics={computed:0,reused:0,nodes:0};this._graphWarning='';
    }
    onDisable():void{if(!EDITOR_NOT_IN_PREVIEW&&this._runtimeSpawned)this.clear();this.pool?.dispose();this.pool=null;}
    onDestroy():void{this.onDisable();}
}
