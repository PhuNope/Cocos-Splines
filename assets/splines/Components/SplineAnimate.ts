import { _decorator, Component, Enum, EventHandler, Node, Vec3, Quat, Collider, BoxCollider, CapsuleCollider, MeshCollider, Mesh, gfx } from 'cc';
import { EDITOR_NOT_IN_PREVIEW } from 'cc/env';
import { SplineContainer, SplineDimension } from '../Core/SplineContainer';
import { SplinePositionMode, toNormalizedDistance } from '../Core/SplinePosition';
import { SplineTrigger } from './SplineTrigger';
import {SplineEventTrack,type TrackCrossing,type TrackEntryReason} from './SplineEventTrack';
import { SplineJunction, JunctionExitDirection, JunctionTrafficSignal, type SplineJunctionLink } from './SplineJunction';
import {nextShortestJunctionExit,planSplineRoute,inspectSplineRoute,findUnavailableTrafficExits,
    type SplineRoute,type SplineRouteDiagnosis,type SplineRouteOptions} from '../Core/SplineNetwork';
import {splineTrafficGate} from '../Core/SplineTrafficGate';
import {advanceSplinePoolEpoch} from '../Core/SplinePoolLifecycle';
import {followerControllerRate,revokePooledFollowerControllers} from '../Core/SplineFollowerControlRegistry';
import {splineHeadwayRegistry} from '../Core/SplineHeadway';
import {headwayWorldArc} from '../Core/SplineHeadwayWorldArc';
import {compileTrafficWorldArc,trafficArcSpan,forecastTrafficProximity,type TrafficArcSpan,type TrafficWorldArc} from '../Core/SplineTrafficLookahead';
import {planTrafficMotion,reconcileTrafficMotion,sampleTrafficMotionPrefix} from '../Core/SplineTrafficMotion';
import type {WorldArcSample} from '../Core/SplineWorldArcLength';
import {laneLateralOffset,laneChangeOffset,buildLaneSweepSampler,planActiveLaneTransfer,type ActiveJunctionLanePlan,type LaneSweepLeg,type JunctionLaneLayout,type JunctionLaneTransfer} from '../Core/SplineLaneLayout';
import {splineProximityRegistry,MAX_PRIMITIVE_PAIR_TESTS} from '../Core/SplineProximity';
import {compileMovingRuntimeProposal,sameMovingPrimitiveSnapshot} from '../Core/SplineMovingRuntimeProposal';
import {inspectMovingRuntimeGroup,inspectMovingRuntimeWriteOrder} from '../Core/SplineMovingRuntimeAdmission';
import {commitMovingRuntimeWriteOrder,type MovingRuntimeWriter,type MovingRuntimeCommitOptions} from '../Core/SplineMovingRuntimeCommit';
import type {FrameQueryBudgetLimits} from '../Core/SplineProximity';
import {measuredPredictionAngularSpeed,measuredPredictionAngularVelocity,validPredictionAcceleration} from '../Core/SplineProximityPrediction';
import {colliderProximityRadius,colliderWorldObb,colliderWorldCapsule,uniformColliderParentMatrix,rigidBoxProximityRadius,rigidCapsuleProximityRadius,type ColliderWorldBounds} from '../Core/SplineColliderBounds';
import {meshColliderWorldBvh} from '../Core/SplineMeshColliderAdapter';
import type {ProximityTriangleMesh} from '../Core/SplineProximityMesh';
import {aabbFromCenterHalfExtents,primitiveEnclosure,rebasePrimitivePose,compilePrimitivePoseMotion,compilePositionThenRotation,snapshotTargetLocalPrimitive,sameFrozenGeometryValues,type ProximityAabb,type ProximityObb,type ProximityCapsule,type ProximityPrimitive} from '../Core/SplineProximityShapes';
import { SplineModifiers } from './SplineModifiers';
import {createModifierValues,type ModifierValues} from '../Core/SplineModifierMath';
import {offsetFrameKey,buildSharedOffsetArc} from '../Core/SplineOffsetArcFrames';
import {inspectFixedUpWorldBasis,idealWorldUpAxes,measureFrozenFrameSampleError} from '../Core/SplineCubicDeviation';
import type {FrozenFrameCompileOptions} from '../Core/SplineCubicDeviation';
import {SplineSpeedProfile} from './SplineSpeedProfile';
import {rampPlaybackRate,playbackRampTime} from '../Core/SplineSpeedProfileMath';
import { SplineEventCallbacks, type SplineEventCallback } from '../Core/SplineEventCallbacks';
import { clamp01, crosses, easing, inverseEasing, orderCrossings, buildOffsetArcLUT, offsetProgressToDistanceFraction, offsetDistanceFractionToProgress, type OffsetArcLUT, type Direction, type Crossing } from '../Core/SplineTraversal';
const {ccclass,property,menu,executeInEditMode}= _decorator;
export interface SplineBoundaryEvent {
    follower:SplineAnimate;target:Node;spline:SplineContainer;progress:number;direction:Direction;
}
/** Emitted exactly once per programmed destination until followRouteTo/restart/seek
 * re-arms it. Only gameplay playback dispatches this event, never Editor preview.
 */
export interface SplineRouteArrivalEvent extends SplineBoundaryEvent {
    stopped:boolean;
}
export type MappedJunctionBlockReason=
    'unsupported-settings'|'invalid-destination'|'invalid-mapping'|'missing-mapping'|
    'layout-mismatch'|'primary-headway'|'secondary-headway'|'invalid-active-pair'|
    'missing-secondary-mapping'|'invalid-geometry'|'blend-required'|'proximity'|
    'invalid-traffic-settings'|'signal'|'capacity'|'queue'|'stale-wait'|'route-unavailable';
export interface MappedJunctionWaitDiagnostic {
    reason:MappedJunctionBlockReason;entryIndex:number;exitIndex:number;progress:number;
    primaryLane:number;secondaryLane:number|null;queuePosition:number;
}
type MappedJunctionAdmission=JunctionLaneTransfer&{transition?:ActiveJunctionLanePlan};
interface PhysicalJunctionStop {
    junction:SplineJunction;entryIndex:number;exitIndex:number;link:SplineJunctionLink;progress:number;
}
interface RotatingColliderWitness {collider:Collider;chain:Node[];values:number[];meshAsset?:Mesh;meshHash?:number}
export enum AnimateMethod { Time=0, Speed=1 }
export enum LoopMode { Once=0, Loop=1, PingPong=2 }
export enum Easing { Linear=0, EaseInOut=1, EaseIn=2, EaseOut=3, SmootherStep=4 }
export enum SplineUpMode { Spline=0, World=1, TargetLocal=2 }
export enum ForwardAxis { PositiveZ=0, NegativeZ=1, PositiveX=2, NegativeX=3, PositiveY=4, NegativeY=5 }
export enum JunctionMode { Off=0, FirstOther=1, RoundRobin=2, Manual=3, ShortestRoute=4 }
export enum RouteCostSpace { Local=0, World=1 }
Enum(AnimateMethod);Enum(LoopMode);Enum(Easing);Enum(SplineUpMode);Enum(ForwardAxis);Enum(JunctionMode);Enum(RouteCostSpace);Enum(SplinePositionMode);
/**
 * Unity-style spline follower.  All editable settings are native Cocos @property
 * fields, so Inspector changes serialize and respect scene/prefab overrides.
 * Editor preview is opt-in and never runs the gameplay clock.
 */
@ccclass('Splines.SplineAnimate')
@menu('Splines/Spline Animate')
@executeInEditMode(true)
export class SplineAnimate extends Component {
    @property({type:SplineContainer,tooltip:'Drag a node containing SplineContainer here; same-node/parent fallback is also supported.'})
    spline:SplineContainer|null=null;
    @property({type:Node,tooltip:'If unset, this component node is moved.'}) target:Node|null=null;
    @property({type:SplineModifiers,tooltip:'Optional path-local Offset, Speed, Roll keyframe modifiers.'}) modifiers:SplineModifiers|null=null;
    @property({type:SplineSpeedProfile,tooltip:'Optional spatial playback-rate curve and rate ramp.'}) speedProfile:SplineSpeedProfile|null=null;
    private profileRate=0;
    private profileError='';
    public get currentProfileRate():number{return this.profileRate;}
    public get speedProfileError():string{return this.profileError;}
    private resetProfileRate():void{this.profileRate=0;this.profileError='';}
    @property({tooltip:'Opt-in world-unit motion. Requires Speed, Once, Linear and an open centerline spline.'})
    enablePhysicalMotion=false;
    @property({min:.001,max:1000,tooltip:'Maximum world acceleration in units per second squared.'})
    physicalAcceleration=2;
    @property({min:.001,max:1000,tooltip:'Maximum world braking in units per second squared.'})
    physicalDeceleration=4;
    @property({tooltip:'Opt-in: preserve speed at compatible admitted FirstOther junctions.'})
    physicalRollingJunctions=false;
    private physicalSpeed=0;
    private physicalEmergency=false;
    private physicalError='';
    private physicalEpoch=0;
    private physicalUpdating=false;
    private physicalContext:{spline:SplineContainer;target:Node;parent:Node|null;sourceArc:readonly WorldArcSample[];
        arc:TrafficWorldArc;progress:number;direction:Direction}|null=null;
    public get currentPhysicalSpeed():number{return this.enablePhysicalMotion?this.physicalSpeed:0;}
    public get physicalMotionError():string{return this.physicalError;}
    public get physicalEmergencyStop():boolean{return this.enablePhysicalMotion&&this.physicalEmergency;}
    private resetPhysicalMotion():void{
        this.physicalSpeed=0;this.physicalEmergency=false;this.physicalError='';this.physicalContext=null;this.physicalEpoch++;
    }
    @property({type:Enum(AnimateMethod)}) method:AnimateMethod=AnimateMethod.Time;
    @property({min:0.001,tooltip:'Seconds to complete one traversal when Method = Time.'}) duration=4;
    @property({min:0,tooltip:'Units per second. With Constant Speed with Offset enabled.'}) speed=2;
    @property({type:Enum(LoopMode)}) loopMode:LoopMode=LoopMode.Loop;
    @property({type:Enum(Easing)}) easing:Easing=Easing.Linear;
    @property({tooltip:'Orient target local +Z along the spline tangent.'}) alignToSpline=true;
    @property({type:Enum(SplineUpMode),tooltip:'Spline: knot Up; World: world +Y; TargetLocal: initial local +Y of Target or current +Y of Up.'})
    upMode:SplineUpMode=SplineUpMode.Spline;
    @property({type:Node,tooltip:'Optional independent Up reference used in TargetLocal mode.'})
    upReference:Node|null=null;
    @property({type:Enum(ForwardAxis),tooltip:'Which local axis of the target should point in the spline travel direction.'})
    forwardAxis:ForwardAxis=ForwardAxis.PositiveZ;
    @property({tooltip:'Additional Euler rotation (degrees) when alignment is enabled.'})
    rotationOffset:Vec3=new Vec3();
    @property({tooltip:'On XY2D splines, rotate sprite around world Z so local +X follows the path. Replaces 3D alignment.'})
    orient2D=true;
    @property({tooltip:'For XY2D, angular offset to local +X forward, in degrees.'})
    orient2DAngleOffset=0;
    @property({tooltip:'Start gameplay playback automatically.'}) playOnStart=true;
    @property({type:Enum(SplinePositionMode),tooltip:'Choose spawn coordinate. Normalized Distance preserves old startProgress behavior.'})
    startPositionMode:SplinePositionMode=SplinePositionMode.NormalizedDistance;
    @property({range:[0,1,0.01],slide:true,tooltip:'Normalized Distance legacy raw progress, or geometric t when selected.'}) startProgress=0;
    @property({min:0,tooltip:'Start at this absolute spline-local distance when Start Position Mode = Distance.'}) startDistance=0;
    @property worldOffset=new Vec3();
    @property({tooltip:'Dreamteck-style spline-frame offset: X=right, Y=up, Z=forward (world units).'}) splineOffset=new Vec3();
    @property({tooltip:'Compensate for the longer/shorter offset trajectory at bends.'}) constantSpeedWithOffset=true;
    @property({min:0,tooltip:'World units traveled on the destination spline to smoothly settle into its local Spline Offset.'})
    junctionOffsetBlendDistance=1;
    @property({tooltip:'Temporary preview in the Scene Editor; turn off to restore original transform.'}) previewInEditor=false;
    @property({type:Enum(SplinePositionMode),tooltip:'Choose editor preview coordinate: normalized distance, absolute distance or geometric t.'})
    previewPositionMode:SplinePositionMode=SplinePositionMode.NormalizedDistance;
    @property({range:[0,1,0.001],slide:true,tooltip:'Normalized Distance (legacy raw) or geometric t.'}) previewProgress=0;
    @property({min:0,tooltip:'Preview this absolute spline-local distance; no gameplay events.'}) previewDistance=0;

    @property({type:Enum(JunctionMode),tooltip:'Off: no switch; First Other / Round Robin: basic routing; Manual: requestJunctionExit; Shortest.'})
    junctionMode:JunctionMode=JunctionMode.Off;
    @property({type:SplineContainer,tooltip:'Destination for Shortest Route. Leave unset to keep switching disabled in this mode.'})
    routeDestination:SplineContainer|null=null;
    @property({range:[0,1,0.001],slide:true,tooltip:'Destination normalized ARC distance (not geometric Bezier t).'})
    routeDestinationProgress=1;
    @property({min:0,tooltip:'Optional cost per Junction switch in spline-local units.'})
    routeTransferPenalty=0.01;
    @property({min:0,tooltip:'Maximum world gap allowed between link positions when >0.'})
    routeMaxWorldGap=0;
    @property({type:Enum(RouteCostSpace),tooltip:'Local (default): use spline-local arc units.'})
    routeCostSpace:RouteCostSpace=RouteCostSpace.Local;
    @property({tooltip:'Opt-in: stop precisely at Route Destination Progress when reached.'})
    stopOnRouteArrival=false;
    @property({type:[EventHandler],tooltip:'Fires once when Shortest Route reaches the configured SplineContainer + normalized distance.'})
    onRouteArrived:EventHandler[]=[];
    @property({tooltip:'Opt-in: enforce destination-link Max Followers on Junction switches.'})
    enableTrafficCapacity=false;
    @property({tooltip:'Opt-in with Enable Traffic Capacity: Shortest Route tries a different reachable Junction exit.'})
    rerouteAroundTraffic=false;
    @property({range:[0,10,1],slide:true,tooltip:'0..10. Traffic admission priority for opt-in followers: higher priority is served first.'})
    trafficPriority=0;
    @property({tooltip:'Opt-in centerline headway: prevent moving within Headway World Gap of another registered.'})
    enableHeadway=false;
    @property({min:0,max:31,step:1,tooltip:'Logical lane ID (0..31) for opt-in headway.'})
    headwayLaneId=0;
    @property({tooltip:'Opt-in physical lane placement: move the follower on spline-frame Right by the center of its.'})
    enableLanePlacement=false;
    @property({min:1,max:32,step:1,tooltip:'Total parallel lane centers, 1..32.'})
    laneCount=2;
    @property({min:.05,tooltip:'World spacing between neighboring lane centers.'})
    laneWidth=3.5;
    @property({tooltip:'Allow scripted adjacent lane changes with Headway and Proximity.'})
    enableLaneChange=false;
    private laneOverride:number|null=null;
    private mappedLaneLayout:JunctionLaneLayout|null=null;
    private laneTransition:{spline:SplineContainer;from:number;to:number;start:number;end:number;
        elapsed:number;duration:number;count:number;width:number;authoredLane:number;returning:boolean;offsetSpeed:boolean}|null=null;
    // Retain the last admitted command's endpoints through completion so
    // orchestration may observe a remap even after multiple update ticks.
    private laneCommandPair:{from:number;to:number}|null=null;
    private laneRevision=0;
    private laneTransferSerial=0;
    private laneChangeHeld=false;
    @property({tooltip:'Opt-in swept-sphere proximity avoidance against other opted-in followers.'})
    enableProximityAvoidance=false;
    @property({min:.01,tooltip:'Approximate follower sphere radius in WORLD units. Actual Collider bounds are not read.'})
    proximityRadius=.5;
    @property({tooltip:'Opt-in: use the world AABB of a 3D Cocos Collider to calculate a conservative bounding sphere.'})
    proximityUseColliderBounds=false;
    @property({tooltip:'Preview opt-in: use a stationary World OBB for a valid 3D BoxCollider obstacle.'})
    proximityUseBoxObb=false;
    @property({tooltip:'Preview opt-in: use a stationary World Capsule for a 3D CapsuleCollider with uniform scale.'})
    proximityUseCapsule=false;
    @property({tooltip:'Preview opt-in: use a static World triangle BVH from a readable non-convex 3D MeshCollider.'})
    proximityUseMeshCollider=false;
    @property({type:typeof Collider==='function'?Collider:Component,tooltip:'Optional Cocos Physics 3D Collider on Target or a child.'})
    proximityCollider:Collider|null=null;
    @property({min:0,tooltip:'Additional world clearance between follower proximity spheres.'})
    proximitySafetyGap=.2;
    @property({min:2,max:64,step:1,tooltip:'Samples per proximity movement sweep (2..64).'})
    proximitySweepSamples=16;
    @property({tooltip:'Preview opt-in: predict other opted-in followers from their measured WORLD linear velocity.'})
    proximityPredictAgents=false;
    @property({min:.01,max:1,tooltip:'Maximum future prediction horizon (seconds, 0.01–1).'})
    proximityPredictionHorizon=.25;
    @property({tooltip:'Advanced preview, off by default.'})
    proximityPredictAcceleration=false;
    @property({tooltip:'Advanced preview, off by default.'})
    proximityPredictRotationEnvelope=false;
    @property({tooltip:'Opt-in rotating OBB/capsule/mesh prediction; requires stable Target-relative collider geometry.'})
    proximityPredictRotatingNarrowphase=false;
    private _rotationMotionTarget:Node|null=null;
    private _rotationMotionPose:number[]|null=null;
    private _rotationMotionParent:Node|null=null;
    private _rotationMotionWitness:RotatingColliderWitness|null=null;
    @property({min:0,tooltip:'Minimum separation along the shared spline CENTERLINE in WORLD units.'})
    headwayWorldGap=2;
    @property({min:0,tooltip:'Optional soft slowdown range in WORLD units above the minimum headway gap. 0 = hard clamp only.'})
    headwayBrakeDistance=4;
    @property({type:[EventHandler],tooltip:'Fires when this follower reaches progress 1 in the forward direction.'})
    onEndReached:EventHandler[]=[];
    @property({type:[EventHandler],tooltip:'Fires when this follower reaches progress 0 in the backward direction.'})
    onBeginningReached:EventHandler[]=[];

    private readonly _endReachedCallbacks=new SplineEventCallbacks<SplineBoundaryEvent>();
    private readonly _beginningReachedCallbacks=new SplineEventCallbacks<SplineBoundaryEvent>();
    private readonly _routeArrivedCallbacks=new SplineEventCallbacks<SplineRouteArrivalEvent>();
    public AddOnEndReachedEvent(cb:SplineEventCallback<SplineBoundaryEvent>,target?:object|null):void{this._endReachedCallbacks.add(cb,target);}
    public RemoveOnEndReachedEvent(cb:SplineEventCallback<SplineBoundaryEvent>,target?:object|null):void{this._endReachedCallbacks.remove(cb,target);}
    public AddOnBeginningReachedEvent(cb:SplineEventCallback<SplineBoundaryEvent>,target?:object|null):void{this._beginningReachedCallbacks.add(cb,target);}
    public RemoveOnBeginningReachedEvent(cb:SplineEventCallback<SplineBoundaryEvent>,target?:object|null){this._beginningReachedCallbacks.remove(cb,target);}
    public AddOnRouteArrivedEvent(cb:SplineEventCallback<SplineRouteArrivalEvent>,target?:object|null):void{this._routeArrivedCallbacks.add(cb,target);}
    public RemoveOnRouteArrivedEvent(cb:SplineEventCallback<SplineRouteArrivalEvent>,target?:object|null):void{this._routeArrivedCallbacks.remove(cb,target);}
    /** Captured before the first playback/editor-preview rotation to prevent the
     * animated Target from feeding its own output rotation back into Up. */
    private _initialTargetWorldUp:Vec3|null=null;
    private _initialUpTarget:Node|null=null;
    private _raw=0;
    private _travelDirection:Direction=1;
    private _activeSpline:SplineContainer|null=null;
    private _requestedExit=-1;
    private _arrivalDelivered:{spline:SplineContainer;progress:number;direction:Direction}|null=null;
    private _routeArrivalDirection:Direction|null=null;
    private _routeNavigationError='';
    /** Runtime-only constraint, set by followRouteTo and cleared by cancellation. */
    public get routeArrivalDirection():Direction|null{return this._routeArrivalDirection;}
    public get routeNavigationError():string{return this._routeNavigationError;}
    private _headwayBlocked=false;
    private _proximityBlocked=false;
    private mappedBlockReason:MappedJunctionBlockReason|null=null;
    private _trafficWait:{junction:SplineJunction;entryIndex:number;exitIndex:number;
        link:SplineJunctionLink;source:SplineContainer;progress:number;direction:Direction;laneTransfer?:boolean;
        mappedWitness?:{entry:SplineJunctionLink;exitSpline:SplineContainer;exitProgress:number};physicalRoute?:boolean;physicalManual?:boolean;physicalRoundRobin?:boolean}|null=null;
    private elapsed=0;
    private playing=false;
    private trackStartPending=false;
    private poolRouteBaseline:{mode:JunctionMode;destination:SplineContainer|null;progress:number;stop:boolean}|null=null;
    private _previewNode:Node|null=null;
    private _previewPosition:Vec3|null=null;
    private _previewRotation:Quat|null=null;
    private _previewKey='';
    private _offsetArcCache:{spline:SplineContainer;key:string;modifier:SplineModifiers|null;lut:OffsetArcLUT}|null=null;
    /** Positional correction is held at the entry then fades over the destination curve.
     * It prevents an instantaneous world-space jump when right/up/forward frames differ. */
    private _junctionOffsetBlend:{spline:SplineContainer;entryProgress:number;direction:Direction;distance:number;correction:Vec3}|null=null;
    private _junctionArcCache:{blend:NonNullable<SplineAnimate['_junctionOffsetBlend']>;base:OffsetArcLUT|null;geometryKey:string;lut:OffsetArcLUT}|null=null;

    public get currentSpline():SplineContainer|null { return this.source(); }
    public get currentProgress():number {return this.progressAtRaw(this._raw,this.source());}
    /** Arc distance of the current follower position, in spline-local units. */
    public get currentDistance():number{return this.currentProgress*(this.source()?.length||0);}
    /** Uniform Bezier parameter of the current visible position (not raw easing time). */
    public get currentT():number{return this.source()?.tAtProgress(this.currentProgress)||0;}
    public get isPlaying():boolean{return this.playing;}
    /** True when the current frame cannot advance because the nearest registered
     * same-spline follower occupies the configured world-arc clearance.
     */
    public get isHeadwayBlocked():boolean{return this._headwayBlocked;}
    public get isProximityBlocked():boolean{return this._proximityBlocked;}
    /** Whether a usable 3D Collider.worldBounds was read (opt-in only). */
    public get proximityBoundsValid():boolean{
        return this.enableProximityAvoidance&&this.proximityUseColliderBounds&&
            this.proximityBounds().valid;
    }
    public get proximityEffectiveRadius():number{return this.proximityBounds().radius;}
    private _meshColliderCache:{asset:Mesh;key:string;geometry:ProximityTriangleMesh}|null=null;
    /** Cache immutable world triangle BVH while asset, data hash, pose and
     * engine bounds remain unchanged. Dynamic geometry must update its hash
     * or callers must toggle the opt-in setting to force a new read. */
    private proximityMeshColliderShape(collider:MeshCollider,
        bounds:ColliderWorldBounds):ProximityTriangleMesh|null{
        const mesh=collider.mesh,node=collider.node;
        if(!mesh||!mesh.allowDataAccess||collider.convex||!node?.worldMatrix){
            this._meshColliderCache=null;return null;
        }
        const m=node.worldMatrix,c=collider.center;
        if(!c){this._meshColliderCache=null;return null;}
        const key=JSON.stringify([mesh.hash,
            m.m00,m.m01,m.m02,m.m04,m.m05,m.m06,
            m.m08,m.m09,m.m10,m.m12,m.m13,m.m14,
            c.x,c.y,c.z,
            bounds.center.x,bounds.center.y,bounds.center.z,
            bounds.halfExtents.x,bounds.halfExtents.y,bounds.halfExtents.z]);
        if(this._meshColliderCache?.asset===mesh&&this._meshColliderCache.key===key)
            return this._meshColliderCache.geometry;
        const geometry=meshColliderWorldBvh(mesh,m,c,bounds,{
            positionAttribute:gfx.AttributeName.ATTR_POSITION,
            formatTable:gfx.Format as unknown as Readonly<Record<string,number|string>>,
            triangleListMode:gfx.PrimitiveMode.TRIANGLE_LIST,
        });
        this._meshColliderCache=geometry?{asset:mesh,key,geometry}:null;
        return geometry;
    }
    private proximityBounds():{radius:number;valid:boolean;bounds?:ProximityAabb;obb?:ProximityObb;capsule?:ProximityCapsule;mesh?:ProximityTriangleMesh}{
        const fallback=Number.isFinite(this.proximityRadius)&&this.proximityRadius>0&&
            this.proximityRadius<=100?this.proximityRadius:.5;
        if(!this.proximityUseColliderBounds)return {radius:fallback,valid:false};
        const target=this.target||this.node;
        try{
            const collider=this.proximityCollider||(target&&typeof Collider==='function'?
                target.getComponent(Collider):null);
            if(!collider||!collider.enabled||collider.node?.isValid===false)
                return {radius:fallback,valid:false};
            if(this.enablePhysicalMotion){
                // A foreign collider cannot describe a target-relative
                // swept sphere. Bound hierarchy walking even on malformed data.
                let owner:Node|null=collider.node,depth=0;
                while(owner&&owner!==target&&depth++<256)owner=owner.parent;
                if(owner!==target)return {radius:fallback,valid:false};
            }
            const bounds=collider.worldBounds;
            if(this.enablePhysicalMotion&&this.alignToSpline){
                // A changing AABB diagonal cannot be used as an invariant
                // radius. Require verified primitive geometry under a
                // rigid parent; reject unsupported shapes instead of guessing.
                if(target.parent&&!uniformColliderParentMatrix(target.parent.worldMatrix))
                    return {radius:fallback,valid:false};
                let radius:number|null=null,obb:ProximityObb|null=null,capsule:ProximityCapsule|null=null;
                if(typeof BoxCollider==='function'&&collider instanceof BoxCollider){
                    radius=rigidBoxProximityRadius(collider.center,collider.size,
                        collider.node.worldMatrix,bounds,target.worldPosition);
                    if(radius!==null&&this.proximityUseBoxObb)
                        obb=colliderWorldObb(collider.center,collider.size,collider.node.worldMatrix,bounds);
                }else if(typeof CapsuleCollider==='function'&&collider instanceof CapsuleCollider){
                    radius=rigidCapsuleProximityRadius(collider.center,collider.radius,
                        collider.cylinderHeight,collider.direction,collider.node.worldMatrix,
                        bounds,target.worldPosition);
                    if(radius!==null&&this.proximityUseCapsule)
                        capsule=colliderWorldCapsule(collider.center,collider.radius,collider.cylinderHeight,
                            collider.direction,collider.node.worldMatrix,bounds);
                }
                return radius===null?{radius:fallback,valid:false}:{radius,valid:true,
                    ...(obb?{obb}:{}),...(capsule?{capsule}:{})};
            }
            const report=colliderProximityRadius(bounds,target?.worldPosition,fallback);
            const aabb=report.valid?aabbFromCenterHalfExtents(
                bounds.center,bounds.halfExtents):null;
            let obb:ProximityObb|null=null;
            if(aabb&&this.proximityUseBoxObb&&typeof BoxCollider==='function'&&
               collider instanceof BoxCollider){
                try{obb=colliderWorldObb(collider.center,collider.size,
                    collider.node.worldMatrix,bounds);}
                catch{/* Unsupported backend/transform: keep valid AABB. */}
            }
            let capsule:ProximityCapsule|null=null;
            if(aabb&&this.proximityUseCapsule&&typeof CapsuleCollider==='function'&&
               collider instanceof CapsuleCollider){
                try{capsule=colliderWorldCapsule(collider.center,collider.radius,
                    collider.cylinderHeight,collider.direction,collider.node.worldMatrix,bounds);}
                catch{/* Unsupported native shape: retain AABB. */}
            }
            let mesh:ProximityTriangleMesh|null=null;
            if(aabb&&this.proximityUseMeshCollider&&typeof MeshCollider==='function'&&
               collider instanceof MeshCollider){
                try{mesh=this.proximityMeshColliderShape(collider,bounds);}
                catch{this._meshColliderCache=null;}
            }else if(!this.proximityUseMeshCollider){
                this._meshColliderCache=null;
            }
            return {radius:report.radius,valid:report.valid,
                ...(aabb?{bounds:aabb}:{}),...(obb?{obb}:{}),
                ...(capsule?{capsule}:{}),...(mesh?{mesh}:{})};
        }catch{
            // A disabled physics world / stale shape never breaks playback.
            return {radius:fallback,valid:false};
        }
    }
    /** Invalid runtime lane settings intentionally fall back to zero shift. */
    public get laneLayoutValid():boolean {
        if(!this.enableLanePlacement)return true;
        try{this.physicalLaneOffset();return true;}catch{return false;}
    }
    /** Effective runtime layout. Authored defaults remain unchanged. */
    public get currentLaneCount():number{return this.mappedLaneLayout?.laneCount??this.laneCount;}
    public get currentLaneWidth():number{return this.mappedLaneLayout?.laneWidth??this.laneWidth;}
    public get currentLaneId():number{return this.laneTransition?.from??this.laneOverride??this.headwayLaneId;}
    public get targetLaneId():number|null{const c=this.laneTransition;return c?(c.returning?c.from:c.to):null;}
    public get laneChangeRevision():number{return this.laneRevision;}
    /** Detached endpoints of the current/last completed lane command.
     * Consumers must also match laneChangeRevision. Reset/settled remap clears it. */
    public get laneCommandEndpoints():{from:number;to:number}|null{
        return this.laneCommandPair?{...this.laneCommandPair}:null;
    }
    public get isReturningLane():boolean{return this.laneTransition?.returning??false;}
    public get isChangingLane():boolean{return this.laneTransition!==null;}
    /** Runtime diagnostic values; no reservations or authored settings are changed. */
    public get reservedSecondaryLaneId():number|null{return this.laneTransition?.to??null;}
    public get currentLateralOffset():number{return this.physicalLaneOffset();}
    /** Unblended World position for an explicit lateral offset (diagnostics). */
    public sampleLaneWorldPosition(progress:number,lateralOffset:number):Vec3{
        const s=this.source();
        if(!s||s.count<2||!Number.isFinite(progress)||progress<0||progress>1||!Number.isFinite(lateralOffset))
            throw Error('Invalid lane diagnostic coordinate.');
        return this.pathWorldPosition(s,progress,lateralOffset);
    }
    public get isLaneChangeBlocked():boolean{return this.laneChangeHeld;}
    public get laneChangeProgress():number{return this.laneTransition?
        this.laneTransition.elapsed/this.laneTransition.duration:0;}
    private resetLaneChange():void{
        this.mappedLaneLayout=null;this.laneOverride=null;this.laneTransition=null;this.laneCommandPair=null;this.laneChangeHeld=false;this.laneRevision++;
    }
    private laneChangeContextValid(s:SplineContainer):boolean{
        return this.enableLaneChange&&this.enabled!==false&&this.enableLanePlacement&&this.enableHeadway&&
            this.enableProximityAvoidance&&
            !this.proximityUseColliderBounds&&
            (this.loopMode!==LoopMode.Loop||!!s.closed)&&
            (this.target||this.node)!==s.node&&s.node?.isValid!==false&&s.count>=2&&
            Number.isFinite(this.headwayWorldGap)&&this.headwayWorldGap>=0&&
            Number.isFinite(this.headwayBrakeDistance)&&this.headwayBrakeDistance>=0&&
            Number.isFinite(this.proximityRadius)&&this.proximityRadius>0&&this.proximityRadius<=100&&
            Number.isFinite(this.proximitySafetyGap)&&this.proximitySafetyGap>=0&&this.proximitySafetyGap<=100&&
            Number.isInteger(this.proximitySweepSamples)&&this.proximitySweepSamples>=2&&this.proximitySweepSamples<=64;
    }
    /** Validate settings only, without querying traffic or changing state. */
    public canRequestLaneChange(laneId:number,duration=1):boolean{
        const s=this.source(),from=this.currentLaneId;
        if(EDITOR_NOT_IN_PREVIEW||!s||this.laneTransition||this._junctionOffsetBlend||this.isWaitingForTraffic||
           !this.laneChangeContextValid(s)||!Number.isInteger(laneId)||Math.abs(laneId-from)!==1||
           !Number.isFinite(duration)||duration<.1||duration>60)return false;
        try{
            this.physicalLaneOffset();
            laneLateralOffset({enabled:true,laneId,laneCount:this.currentLaneCount,laneWidth:this.currentLaneWidth});
            return true;
        }catch{return false;}
    }
    /** Adjacent lanes on the same spline only. No authored property is changed. */
    public requestLaneChange(laneId:number,duration=1):boolean{
        if(!this.playing||!this.canRequestLaneChange(laneId,duration))return false;
        const s=this.source()!,from=this.currentLaneId;
        try{
            const start=this.physicalLaneOffset();
            const end=laneLateralOffset({enabled:true,laneId,laneCount:this.currentLaneCount,laneWidth:this.currentLaneWidth});
            const p=this.currentProgress;
            if(!splineHeadwayRegistry.laneClear(this,s,p,headwayWorldArc(s),!!s.closed,laneId,this.headwayWorldGap)||
               !this.laneSweepClear(s,p,start,end,duration)){
                this.laneChangeHeld=true;return false;
            }
            this.laneTransition={spline:s,from,to:laneId,start,end,elapsed:0,duration,
                count:this.currentLaneCount,width:this.currentLaneWidth,authoredLane:this.headwayLaneId,returning:false,offsetSpeed:this.constantSpeedWithOffset};
            this.laneChangeHeld=false;
            try{this.syncSpatialTraffic();}catch{
                this.laneTransition=null;this.laneChangeHeld=true;
                try{this.syncSpatialTraffic();}catch{this.clearSpatialTraffic();}
                return false;
            }
            this.laneCommandPair={from,to:laneId};
            this.laneRevision++;return true;
        }catch{return false;}
    }
    /** Return from the current interpolated position; keep both lane reservations
     * until the source center is reached. Never seek or snap the transform. */
    public returnFromLaneChange(duration=1):boolean{
        const c=this.laneTransition,s=this.source();
        if(EDITOR_NOT_IN_PREVIEW||!c||c.returning||!s||c.spline!==s||
           !this.laneChangeContextValid(s)||c.count!==this.currentLaneCount||c.width!==this.currentLaneWidth||
           c.authoredLane!==this.headwayLaneId||c.offsetSpeed!==this.constantSpeedWithOffset||!Number.isFinite(duration)||duration<.1||duration>60)return false;
        try{
            const current=this.physicalLaneOffset(),original=c.start;
            this.laneTransition={...c,start:current,end:original,elapsed:0,duration,returning:true};
            // Cancel changes the lateral command, not Junction admission.
            // Keep the hold observable while the wait or correction remains.
            this.laneChangeHeld=this.isWaitingForTraffic||!!this._junctionOffsetBlend;
            this.laneRevision++;return true;
        }catch{return false;}
    }
    /** Predict other registered agents during the lateral sweep, using the
     * same opt-in horizon and shape envelope as longitudinal avoidance. */
    private laneSweepClear(s:SplineContainer,p:number,from:number,to:number,seconds:number):boolean{
        const horizon=this.proximityPredictAgents&&Number.isFinite(this.proximityPredictionHorizon)&&
            this.proximityPredictionHorizon>=.01&&this.proximityPredictionHorizon<=1?
            Math.min(seconds,this.proximityPredictionHorizon):0;
        const report=splineProximityRegistry.limit(this,t=>this.pathWorldPosition(s,p,from+(to-from)*t),
            this.proximityRadius,this.proximitySafetyGap,this.proximitySweepSamples,horizon,{
                acceleration:this.proximityPredictAcceleration,
                rotationEnvelope:this.proximityPredictRotationEnvelope,
                rotatingNarrowphase:this.proximityPredictRotatingNarrowphase,
            });
        return !report.limited;
    }
    private updateLaneChange(s:SplineContainer,dt:number,legs:readonly LaneSweepLeg[]):void{
        const change=this.laneTransition;if(!change)return;
        try{
            const p=this.currentProgress,next=Math.min(change.duration,change.elapsed+dt);
            const offset=laneChangeOffset(change.start,change.end,next,change.duration);
            // Test the simultaneous-motion envelope in addition to the two
            // authoritative sequential sweeps. Reject only the lateral step;
            // longitudinal progress/events have already been committed.
            const longitudinal=buildLaneSweepSampler(legs,p,dt);
            const horizon=this.proximityPredictAgents&&Number.isFinite(this.proximityPredictionHorizon)&&
                this.proximityPredictionHorizon>=.01&&this.proximityPredictionHorizon<=1?
                Math.min(dt,this.proximityPredictionHorizon):0;
            const diagonal=splineProximityRegistry.limit(this,t=>this.pathWorldPosition(s,longitudinal(t),
                laneChangeOffset(change.start,change.end,change.elapsed+t*dt,change.duration)),
                this.proximityRadius,this.proximitySafetyGap,this.proximitySweepSamples,horizon,{
                    acceleration:this.proximityPredictAcceleration,
                    rotationEnvelope:this.proximityPredictRotationEnvelope,
                rotatingNarrowphase:this.proximityPredictRotatingNarrowphase,
                });
            if(diagonal.limited){this.laneChangeHeld=true;return;}
            if(!splineHeadwayRegistry.laneClear(this,s,p,headwayWorldArc(s),!!s.closed,change.returning?change.from:change.to,this.headwayWorldGap)||
               !this.laneSweepClear(s,p,this.physicalLaneOffset(),offset,next-change.elapsed)){
                this.laneChangeHeld=true;return;
            }
            // Longitudinal traversal has already advanced with the old offset
            // arc. Preserve its centerline progress when changing that arc;
            // retaining raw time would introduce an untested longitudinal jump.
            const oldElapsed=change.elapsed,oldRaw=this._raw,oldOverride=this.laneOverride;
            change.elapsed=next;
            if(next>=change.duration){this.laneOverride=change.returning?change.from:change.to;this.laneTransition=null;}
            try{
                if(change.offsetSpeed){
                    this._raw=this.rawAtProgress(p,s);
                    this.elapsed=this._raw*this.getDuration();
                }
            }catch(error){
                change.elapsed=oldElapsed;this._raw=oldRaw;this.laneOverride=oldOverride;
                this.laneTransition=change;throw error;
            }
            this.laneChangeHeld=false;
            this.apply(this._raw);this.syncSpatialTraffic();
        }catch{this.laneChangeHeld=true;this.pause();}
    }
    private physicalLaneOffset():number {
        const change=this.laneTransition;
        if(change)return laneChangeOffset(change.start,change.end,change.elapsed,change.duration);
        return laneLateralOffset({enabled:this.enableLanePlacement,
            laneId:this.currentLaneId,laneCount:this.currentLaneCount,laneWidth:this.currentLaneWidth});
    }
    private safeLaneOffset():number {
        try{return this.physicalLaneOffset();}catch{return 0;}
    }
    public get isWaitingForTraffic():boolean{return this._trafficWait!==null;}
    /** 1-based position in this follower's destination-link FIFO; 0 otherwise. */
    public get trafficQueuePosition():number{
        const wait=this._trafficWait;
        return wait?Math.max(0,splineTrafficGate.queuePosition(
            this,wait.junction,wait.exitIndex)+1):0;
    }
    /** Last observed mapped admission rejection, not a live clearance query.
     * Returns a detached snapshot only while a mapped marker remains held. */
    public get mappedJunctionWaitDiagnostic():MappedJunctionWaitDiagnostic|null{
        const wait=this._trafficWait,reason=this.mappedBlockReason;
        if(!wait?.mappedWitness||!reason)return null;
        return {reason,entryIndex:wait.entryIndex,exitIndex:wait.exitIndex,progress:wait.progress,
            primaryLane:this.currentLaneId,secondaryLane:this.reservedSecondaryLaneId,
            queuePosition:this.trafficQueuePosition};
    }
    /** Managed slot held on the last admitted Junction exit, if any. */
    public get trafficReservation():{junction:SplineJunction;exitIndex:number}|null{
        const slot=splineTrafficGate.reservation(this);
        return slot?{junction:slot.junction as SplineJunction,exitIndex:slot.exitIndex}:null;
    }
    /** Whether the current Shortest Route destination has already fired On Arrived. */
    public get routeArrived():boolean{
        const goal=this.routeDestinationProgress;
        return this.junctionMode===JunctionMode.ShortestRoute&&
            this.routeDestination!==null&&this.source()===this.routeDestination&&
            Number.isFinite(goal)&&this._arrivalDelivered?.spline===this.routeDestination&&
            Math.abs(this._arrivalDelivered.progress-clamp01(goal))<=1e-8&&
            (this._routeArrivalDirection===null||this._arrivalDelivered.direction===this._routeArrivalDirection);
    }

    private coordinateRaw(spline:SplineContainer|null,mode:SplinePositionMode,progress:number,distance:number):number {
        if(!spline)return clamp01(progress);
        // With the compensation disabled, retain the original normalized start
        // progress semantics of existing scenes (legacy raw playback input).
        if(mode===SplinePositionMode.NormalizedDistance&&!this.offsetArc(spline))return clamp01(progress);
        return this.rawAtProgress(toNormalizedDistance(spline,mode,progress,distance),spline);
    }

    private readonly modifierScratch=createModifierValues();
    private readModifier(progress:number):ModifierValues|undefined{
        const mods=this.modifiers;
        if(!mods)return undefined;
        return typeof mods.sampleInto==='function'?mods.sampleInto(progress,this.modifierScratch):mods.sample(progress);
    }
    /** Local batch scratch is separate from the follower's single-sample
     * output, including nested arc/position evaluation. No events dispatched
     * while building an arc. Keep a fallback for sample-only providers. */
    private withModifierSampler<T>(consume:(sample:((progress:number)=>ModifierValues)|undefined)=>T):T{
        const mods=this.modifiers;
        if(!mods)return consume(undefined);
        if(typeof mods.withSamplingBatch!=='function')return consume(p=>mods.sample(p));
        const scratch=createModifierValues();
        return mods.withSamplingBatch(sample=>consume(p=>sample(p,scratch)));
    }
    /** Samples the SAME world positions used to place the follower. */
    private pathWorldPosition(spline:SplineContainer,progress:number,laneOffset?:number,sample?:ModifierValues|null):Vec3 {
        const position=spline.evaluateWorldPosition(progress);
        const modifier=sample===undefined?this.readModifier(progress):sample;
        const laneX=laneOffset??this.safeLaneOffset();
        if(this.splineOffset.x||this.splineOffset.y||this.splineOffset.z||modifier||laneX){
            const frame=Quat.multiply(new Quat(),spline.node.worldRotation,spline.evaluateRotation(progress));
            const offset=new Vec3(this.splineOffset.x+laneX+(modifier?.offset.x||0),
                this.splineOffset.y+(modifier?.offset.y||0),this.splineOffset.z+(modifier?.offset.z||0));
            Vec3.add(position,position,Vec3.transformQuat(offset,offset,frame));
        }
        Vec3.add(position,position,this.worldOffset);
        return position;
    }
    /** Cached offset arc. World transform and keyframe changes invalidate it. */
    private offsetArc(spline:SplineContainer|null):OffsetArcLUT|null {
        if(!this.constantSpeedWithOffset||!spline||spline.count<2)return null;
        const o=this.splineOffset;
        const laneX=this.safeLaneOffset();
        const hasOffset=!!laneX||!!(o.x||o.y||o.z)||!!this.modifiers?.keys?.some(k=>k.offset.x||k.offset.y||k.offset.z);
        if(!hasOffset)return null;
        const geometryKey=offsetFrameKey(spline),w=this.worldOffset;
        const key=JSON.stringify([geometryKey,o.x,o.y,o.z,laneX,w.x,w.y,w.z,
            this.modifiers?.node?.uuid,this.modifiers?.getRevision()]);
        if(this._offsetArcCache?.spline===spline&&this._offsetArcCache.key===key&&this._offsetArcCache.modifier===this.modifiers)
            return this._offsetArcCache.lut;
        const steps=Math.min(2048,Math.max(256,Math.floor((spline.segmentCount||1)*64)));
        const lut=this.withModifierSampler(sample=>buildSharedOffsetArc(spline,geometryKey,steps,o,laneX,w,sample));
        this._offsetArcCache={spline,key,modifier:this.modifiers,lut};
        return lut;
    }
    /** World-space distance from the start of the destination along its unblended path. */
    private baseDistanceAt(spline:SplineContainer,progress:number,base:OffsetArcLUT|null):number {
        return base ? offsetProgressToDistanceFraction(base,progress)*base.length : clamp01(progress)*spline.length;
    }
    private blendWeight(spline:SplineContainer,progress:number,base:OffsetArcLUT|null):number {
        const blend=this._junctionOffsetBlend;
        if(!blend||blend.spline!==spline||blend.distance<=0)return 0;
        const entry=this.baseDistanceAt(spline,blend.entryProgress,base);
        const here=this.baseDistanceAt(spline,progress,base);
        const traveled=Math.max(0,blend.direction*(here-entry));
        // SmootherStep makes both the displacement and its first derivative
        // continuous at the start/end of the transition.
        return 1-easing(clamp01(traveled/blend.distance),Easing.SmootherStep);
    }
    private blendedWorldPosition(spline:SplineContainer,progress:number,base?:OffsetArcLUT|null,sample?:ModifierValues|null):Vec3 {
        const result=this.pathWorldPosition(spline,progress,undefined,sample);
        const blend=this._junctionOffsetBlend;
        if(!blend||blend.spline!==spline)return result;
        const weight=this.blendWeight(spline,progress,base===undefined?this.offsetArc(spline):base);
        if(weight>0){result.x+=blend.correction.x*weight;result.y+=blend.correction.y*weight;result.z+=blend.correction.z*weight;}
        return result;
    }
    /** Keep constant-speed sampling on the *blended* path too, not just its
     * local-frame offset; otherwise the junction transition can accelerate. */
    private activeArc(spline:SplineContainer|null):OffsetArcLUT|null {
        const base=this.offsetArc(spline);
        const blend=this._junctionOffsetBlend;
        if(!spline||!blend||blend.spline!==spline||!this.constantSpeedWithOffset)return base;
        const cached=this._junctionArcCache;
        // A blend with no local offset has a null base LUT; geometry edits
        // must still invalidate that blended path.
        const geometryKey=base?'':JSON.stringify([offsetFrameKey(spline),this.worldOffset.x,this.worldOffset.y,this.worldOffset.z]);
        if(cached&&cached.blend===blend&&cached.base===base&&cached.geometryKey===geometryKey)return cached.lut;
        const steps=Math.min(4096,Math.max(512,Math.floor((spline.segmentCount||1)*128)));
        const lut=this.withModifierSampler(sample=>buildOffsetArcLUT(p=>this.blendedWorldPosition(spline,p,base,sample?.(p)??null),steps));
        this._junctionArcCache={blend,base,geometryKey,lut};
        return lut;
    }
    private resetJunctionBlend():void {
        this._junctionOffsetBlend=null;
        this._junctionArcCache=null;
    }
    private progressAtRaw(raw:number,spline:SplineContainer|null):number {
        const fraction=easing(raw,this.easing),lut=this.activeArc(spline);
        return lut?offsetDistanceFractionToProgress(lut,fraction):fraction;
    }
    private rawAtProgress(progress:number,spline:SplineContainer|null):number {
        const lut=this.activeArc(spline);
        const fraction=lut?offsetProgressToDistanceFraction(lut,progress):clamp01(progress);
        return inverseEasing(fraction,this.easing);
    }
    public get travelDirection():Direction {return this._travelDirection;}
    private source():SplineContainer|null {
        return this._activeSpline||this.spline||this.getComponent(SplineContainer)||this.node.parent?.getComponent(SplineContainer)||null;
    }
    private getDuration():number {
        const spline=this.source();
        const distance=spline?(this.activeArc(spline)?.length??spline.length):0;
        return this.method===AnimateMethod.Speed
            ? Math.max(0.001,distance/Math.max(0.001,this.speed))
            : Math.max(0.001,this.duration);
    }
    onEnable():void {
        this.trackStartPending=false;
        this.resetLaneChange();this.resetProfileRate();this.resetPhysicalMotion();this.clearTraffic();
        if(this.upMode===SplineUpMode.TargetLocal)this.captureTargetLocalUp();
        if(EDITOR_NOT_IN_PREVIEW){
            if(this.previewInEditor)this.previewAt(this.coordinateRaw(this.source(),this.previewPositionMode,this.previewProgress,this.previewDistance));
            return;
        }
        this._activeSpline=null;this._travelDirection=1;this._requestedExit=-1;this._arrivalDelivered=null;this.resetJunctionBlend();
        this._raw=this.coordinateRaw(this.source(),this.startPositionMode,this.startProgress,this.startDistance);
        this.elapsed=this._raw*this.getDuration();
        this.playing=this.playOnStart;
        this.trackStartPending=true;
        this.apply(this._raw);this.syncSpatialTraffic();
    }
    onDisable():void { this.trackStartPending=false;this.resetLaneChange();this.resetProfileRate();this.resetPhysicalMotion();this.clearSpatialTraffic();this.clearTraffic(); if(EDITOR_NOT_IN_PREVIEW)this.restorePreview(); }
    onDestroy():void { this.trackStartPending=false;this.resetLaneChange();this.resetProfileRate();this.resetPhysicalMotion();this.clearSpatialTraffic();this.clearTraffic(); if(EDITOR_NOT_IN_PREVIEW)this.restorePreview();this._endReachedCallbacks.clear();this._beginningReachedCallbacks.clear();this._routeArrivedCallbacks.clear(); }
    /** Pool hooks run on the inactive prefab. Normal disable/restart keep
     * their existing semantics; only a pool return creates a new lifetime. */
    public onSplinePoolAcquire():void{
        if(!this.poolRouteBaseline)this.poolRouteBaseline={mode:this.junctionMode,destination:this.routeDestination,
            progress:this.routeDestinationProgress,stop:this.stopOnRouteArrival};
    }
    public onSplinePoolRelease():void{
        this.playing=false;this.trackStartPending=false;
        revokePooledFollowerControllers(this);
        this.resetLaneChange();this.resetProfileRate();this.resetPhysicalMotion();this.clearSpatialTraffic();this.clearTraffic();
        this._activeSpline=null;this._travelDirection=1;this._requestedExit=-1;this._arrivalDelivered=null;
        this.resetJunctionBlend();this._offsetArcCache=null;this._initialTargetWorldUp=null;this._initialUpTarget=null;
        this._raw=0;this.elapsed=0;
        const baseline=this.poolRouteBaseline;
        if(baseline){this.junctionMode=baseline.mode;this.routeDestination=baseline.destination;
            this.routeDestinationProgress=baseline.progress;this.stopOnRouteArrival=baseline.stop;}
        this._routeArrivalDirection=null;this._routeNavigationError='';
        advanceSplinePoolEpoch(this);
        this._endReachedCallbacks.clear();this._beginningReachedCallbacks.clear();this._routeArrivedCallbacks.clear();
    }
    public play():void {this.playing=true;}
    public pause():void {this.profileRate=0;this.resetPhysicalMotion();this.playing=false;splineProximityRegistry.clearVelocity(this);}
    public restart():void {
        this.trackStartPending=!EDITOR_NOT_IN_PREVIEW;
        this.resetLaneChange();this.resetProfileRate();this.resetPhysicalMotion();this.clearTraffic();
        this._activeSpline=null;this._travelDirection=1;this._requestedExit=-1;this._arrivalDelivered=null;this.resetJunctionBlend();
        this._raw=0;this.elapsed=0;this.playing=true;this.apply(this._raw);this.syncSpatialTraffic();
        splineProximityRegistry.clearVelocity(this);
    }
    public reverseTravel():void {this.resetProfileRate();this.resetPhysicalMotion();this._travelDirection=this._travelDirection===1?-1:1;this.cancelTrafficWait();this.syncSpatialTraffic();splineProximityRegistry.clearVelocity(this);}
    /** Read-only route preview for tools/gameplay. Does not move the follower. */
    /** Preserve legacy navigation for followers without mapped lane authoring. */
    private usesLaneRoute():boolean{
        return this.enableLanePlacement&&!this.enablePhysicalMotion&&
            (!!this.mappedLaneLayout||[...SplineJunction.active].some(j=>j.enabled&&j.enableLaneMapping));
    }
    /** Detached lane seed for itinerary planning; authored guides ignore live remaps. */
    public routeLaneState(authored=false):SplineRouteOptions['startLane']{
        if(!this.usesLaneRoute())return undefined;
        return authored?{laneId:this.headwayLaneId,laneCount:this.laneCount,laneWidth:this.laneWidth}:
            {laneId:this.currentLaneId,laneCount:this.currentLaneCount,laneWidth:this.currentLaneWidth,
             ...(this.laneTransition?{secondaryLaneId:this.laneTransition.to}:{})};
    }
    private laneRouteOptions():Pick<SplineRouteOptions,'startLane'>{
        const startLane=this.routeLaneState();return startLane?{startLane}:{};
    }
    public planRouteTo(destination:SplineContainer,progress=1,goalDirection?:Direction):SplineRoute|null{
        const current=this.source();
        return current?planSplineRoute(current,this.currentProgress,destination,progress,{
            ...this.laneRouteOptions(),startDirection:this._travelDirection,goalDirection,transferPenalty:this.routeTransferPenalty,
            costSpace:this.routeCostSpace===RouteCostSpace.World?'world':'local',
            ...(this.routeMaxWorldGap>0?{maxWorldGap:this.routeMaxWorldGap}:{})
        }):null;
    }
    /** Safe read-only explanation for reachable, no-route, or invalid topology. */
    public inspectRouteTo(destination:SplineContainer,progress=1,goalDirection?:Direction):SplineRouteDiagnosis{
        return this.inspectRouteFrom(this.source()!,this.currentProgress,this._travelDirection,destination,progress,goalDirection);
    }
    /** Read-only hypothetical leg using the same routing policy as this follower. */
    public inspectRouteFrom(source:SplineContainer,sourceProgress:number,direction:Direction,destination:SplineContainer,progress=1,goalDirection?:Direction,startLane=this.routeLaneState()):SplineRouteDiagnosis{
        return inspectSplineRoute(source,sourceProgress,destination,progress,{
            startLane,startDirection:direction,goalDirection,transferPenalty:this.routeTransferPenalty,
            costSpace:this.routeCostSpace===RouteCostSpace.World?'world':'local',
            ...(this.routeMaxWorldGap>0?{maxWorldGap:this.routeMaxWorldGap}:{})
        });
    }
    /** Activate runtime shortest-route junction choice without changing existing modes by default. */
    public followRouteTo(destination:SplineContainer,progress=1,stopOnArrival=this.stopOnRouteArrival,goalDirection?:Direction):void{
        if(goalDirection!==undefined&&(goalDirection!==1&&goalDirection!==-1||
            stopOnArrival!==true||!Number.isFinite(progress)||progress<0||progress>1))
            throw Error('Direction-constrained route requires direction +1/-1, valid progress and Stop On Route Arrival.');
        const nextProgress=clamp01(progress);
        // Keep the reached physical marker as a replan anchor. Explicit
        // destination changes relinquish the old queue immediately, even
        // when paused; the occupied exit is deliberately not released.
        if(this.enablePhysicalMotion&&this.junctionMode===JunctionMode.ShortestRoute&&this._trafficWait?.physicalRoute){
            if(this.routeDestination!==destination||this.routeDestinationProgress!==nextProgress||
                this.stopOnRouteArrival!==stopOnArrival||this._routeArrivalDirection!==(goalDirection??null)){
                splineTrafficGate.cancelWait(this);
                this.resetPhysicalMotion();
            }
        }else this.cancelTrafficWait();
        this.routeDestination=destination;
        this.routeDestinationProgress=nextProgress;
        this.stopOnRouteArrival=stopOnArrival;
        this._routeArrivalDirection=goalDirection??null;this._routeNavigationError='';
        this.junctionMode=JunctionMode.ShortestRoute;
        this._arrivalDelivered=null;
    }
    /** Stop route navigation without teleporting or releasing the currently
     * occupied exit. Clear only the pending admission and destination. */
    /** Pause and discard only the pending queue request. Keep the active
     * destination and occupied exit, so a controller can safely replan. */
    public suspendRouteNavigation():void{this.pause();this.cancelTrafficWait();}
    public cancelRouteNavigation():void{
        this.pause();this.cancelTrafficWait();this._arrivalDelivered=null;
        this.routeDestination=null;this._routeArrivalDirection=null;this._routeNavigationError='';
        if(this.junctionMode===JunctionMode.ShortestRoute)this.junctionMode=JunctionMode.Off;
    }
    private stopConstrainedRoute(message:string):void{
        // Only remove the pending queue; retain an occupied exit.
        this.cancelTrafficWait();this.pause();this._routeNavigationError=message;
    }
    private validateConstrainedRoute(spline:SplineContainer):boolean{
        if(this.junctionMode!==JunctionMode.ShortestRoute||
            (this._routeArrivalDirection===null&&!this.usesLaneRoute()))return true;
        if(this._trafficWait?.mappedWitness)return true;
        if(!this.routeDestination||(this._routeArrivalDirection!==null&&!this.stopOnRouteArrival)||
           !Number.isFinite(this.routeDestinationProgress)||this.routeDestinationProgress<0||this.routeDestinationProgress>1){
            this.stopConstrainedRoute('Invalid direction-constrained route destination.');return false;
        }
        if(this.routeArrived){
            if(this.stopOnRouteArrival){this.pause();return false;}
            return true;
        }
        const d=this.inspectRouteFrom(spline,this.currentProgress,this._travelDirection,
            this.routeDestination,this.routeDestinationProgress,this._routeArrivalDirection??undefined);
        if(d.status!=='reachable'||!d.route){
            this.stopConstrainedRoute(d.message||'Direction-constrained route is unreachable.');return false;
        }
        this._routeNavigationError='';return true;
    }
    private pendingRouteArrival(spline:SplineContainer):number|null{
        if(this.junctionMode!==JunctionMode.ShortestRoute||
           this.routeDestination!==spline||!Number.isFinite(this.routeDestinationProgress))return null;
        return this.routeArrived?null:clamp01(this.routeDestinationProgress);
    }
    private notifyRouteArrival(spline:SplineContainer,progress:number,direction:Direction):void{
        if(this._routeArrivalDirection!==null&&this.junctionMode===JunctionMode.ShortestRoute&&
           (direction!==this._routeArrivalDirection||this._travelDirection!==direction||
            this.routeDestination!==spline||Math.abs(this.routeDestinationProgress-progress)>1e-8||
            !this.stopOnRouteArrival)){
            this.stopConstrainedRoute('Direction-constrained arrival no longer matches the active destination.');return;
        }
        // Mark delivered before callbacks, to be safe against re-entrant scripts.
        this._arrivalDelivered={spline,progress,direction};
        const stopped=this.stopOnRouteArrival;
        if(stopped)this.playing=false;
        const payload:SplineRouteArrivalEvent={follower:this,target:this.target||this.node,
            spline,progress,direction,stopped};
        EventHandler.emitEvents(this.onRouteArrived,payload);
        this._routeArrivedCallbacks.emit(payload);
        this.node.emit('spline-route-arrived',payload);
    }
    /** Match rigid Target-relative shape and descendant local transforms. */
    private rotatingColliderWitness(target:Node):RotatingColliderWitness|null{
        if(!this.proximityUseColliderBounds)return null;
        const collider=this.proximityCollider||(typeof Collider==='function'?target.getComponent(Collider):null);
        if(!collider||!collider.node||!collider.enabled||collider.isValid===false||target.isValid===false)return null;
        const chain:Node[]=[],localValues:number[]=[];
        let node:Node|null=collider.node;
        while(node&&node!==target){
            if(chain.length>=16||chain.includes(node)||node.isValid===false||node.activeInHierarchy===false)return null;
            const p=node.position,q=node.rotation,s=node.scale;
            if(!p||!q||!s)return null;
            const rotation=this.normalizedMotionQuaternion(q);
            if(!rotation)return null;
            localValues.push(p.x,p.y,p.z,...rotation,s.x,s.y,s.z);
            chain.push(node);node=node.parent;
        }
        if(node!==target||!localValues.every(Number.isFinite))return null;
        const state=splineProximityRegistry.get(this),p=target.worldPosition,q=target.worldRotation;
        const n=Math.hypot(q.x,q.y,q.z,q.w);
        if(!state||!Number.isFinite(n)||n<1e-12||![p.x,p.y,p.z].every(Number.isFinite))return null;
        const x=-q.x/n,y=-q.y/n,z=-q.z/n,w=q.w/n;
        const local=(v:{x:number;y:number;z:number},point:boolean):number[]=>{
            const a=v.x-(point?p.x:0),b=v.y-(point?p.y:0),c=v.z-(point?p.z:0);
            const tx=2*(y*c-z*b),ty=2*(z*a-x*c),tz=2*(x*b-y*a);
            return [a+w*tx+y*tz-z*ty,b+w*ty+z*tx-x*tz,c+w*tz+x*ty-y*tx];
        };
        let values:number[],meshAsset:Mesh|undefined,meshHash:number|undefined;
        if(state.obb&&typeof BoxCollider==='function'&&collider instanceof BoxCollider){
            const b=state.obb;
            values=[1,...local(b.center,true),b.half.x,b.half.y,b.half.z,
                ...b.axes.flatMap(axis=>local(axis,false))];
        }else if(state.capsule&&typeof CapsuleCollider==='function'&&collider instanceof CapsuleCollider){
            const c=state.capsule;
            values=[2,...local(c.a,true),...local(c.b,true),c.radius];
        }else if(state.mesh&&typeof MeshCollider==='function'&&collider instanceof MeshCollider&&this.proximityUseMeshCollider){
            const asset=collider.mesh,m=collider.node.worldMatrix,c=collider.center;
            const cache=this._meshColliderCache;
            if(!asset||!asset.allowDataAccess||asset.isValid===false||collider.convex||!m||!c||
                !Number.isFinite(asset.hash)||!cache||cache.asset!==asset||cache.geometry!==state.mesh)
                return null;
            // A world BVH changes with pose; the source revision and the
            // full collider-to-Target affine transform must not. Comparing
            // AABB extents instead would reject legitimate rigid rotations.
            meshAsset=asset;meshHash=asset.hash;
            values=[3,c.x,c.y,c.z,state.mesh.triangleCount,
                ...local({x:m.m12,y:m.m13,z:m.m14},true),
                ...local({x:m.m00,y:m.m01,z:m.m02},false),
                ...local({x:m.m04,y:m.m05,z:m.m06},false),
                ...local({x:m.m08,y:m.m09,z:m.m10},false)];
        }else return null;
        values.push(...localValues);
        return values.every(Number.isFinite)?{collider,chain,values,meshAsset,meshHash}:null;
    }
    private normalizedMotionQuaternion(q:{x:number;y:number;z:number;w:number}):number[]|null{
        const values=[q.x,q.y,q.z,q.w],n=Math.hypot(...values);
        if(!Number.isFinite(n)||n<1e-12)return null;
        let index=0;
        for(let i=1;i<4;i++)if(Math.abs(values[i])>Math.abs(values[index]))index=i;
        const sign=values[index]<0?-1:1;
        return values.map(v=>v/n*sign);
    }
    private rotatingPose(target:Node):number[]{
        const p=target.worldPosition,q=this.normalizedMotionQuaternion(target.worldRotation);
        return [p.x,p.y,p.z,...(q??[NaN,NaN,NaN,NaN])];
    }
    private sameRotationWitness(a:readonly number[],b:readonly number[]):boolean{
        // Absolute tolerance avoids accepting large teleports at large coordinates.
        return a.length===b.length&&a.every((v,i)=>Number.isFinite(v)&&Number.isFinite(b[i])&&
            Math.abs(v-b[i])<=1e-5);
    }
    private sameColliderWitness(a:RotatingColliderWitness|null,b:RotatingColliderWitness|null):boolean{
        return !!a&&!!b&&a.collider===b.collider&&a.meshAsset===b.meshAsset&&a.meshHash===b.meshHash&&a.chain.length===b.chain.length&&
            a.chain.every((node,i)=>node===b.chain[i])&&this.sameRotationWitness(a.values,b.values);
    }
    private resetRotationMotionContext():void{
        this._rotationMotionTarget=null;this._rotationMotionPose=null;
        this._rotationMotionParent=null;this._rotationMotionWitness=null;
    }
    /** Paused opted-in followers remain physical obstacles. Runtime-only. */
    private syncSpatialTraffic(checkExternalPose=false):void{
        if(EDITOR_NOT_IN_PREVIEW)return;
        const spline=this.source();
        const active=!!this.enabled&&!!spline&&spline.node?.isValid!==false&&spline.count>=2;
        if(!active||!this.enableHeadway){
            splineHeadwayRegistry.remove(this);
            this._headwayBlocked=false;
        }else{
            const id=this.currentLaneId;
            const lane=Number.isInteger(id)&&id>=0&&id<=31?id:0;
            splineHeadwayRegistry.set(this,spline!,clamp01(this.currentProgress),this._travelDirection,lane,
                this.laneTransition?.to);
        }
        if(!active||!this.enableProximityAvoidance||
           !Number.isFinite(this.proximityRadius)||this.proximityRadius<=0||
           this.proximityRadius>100){
            splineProximityRegistry.remove(this);
            this._proximityBlocked=false;
        }else{
            const position=this.blendedWorldPosition(spline!,clamp01(this.currentProgress));
            const collider=this.proximityBounds();
            if(this.enablePhysicalMotion){
                const previous=splineProximityRegistry.get(this);
                const shapeRequested=this.proximityUseBoxObb||this.proximityUseCapsule;
                const anchor=(this.target||this.node).worldPosition;
                let published=false;
                if(shapeRequested){
                    try{
                        const shape=this.physicalPrimitive(collider);
                        if(shape){
                            // Prediction remains centered on the actual
                            // Target, including the collider's offset.
                            splineProximityRegistry.setAnchoredPrimitive(this,shape.anchor,
                                shape.primitive,collider.radius,checkExternalPose);
                            published=true;
                        }
                    }catch{/* Invalid shape: retain the last enclosing sphere. */}
                }
                if(!published){
                    const invalid=this.proximityUseColliderBounds&&(!collider.valid||shapeRequested);
                    const radius=invalid?Math.max(collider.radius,previous?.radius??0):collider.radius;
                    splineProximityRegistry.set(this,this.proximityUseColliderBounds?anchor:position,radius);
                    if(invalid||previous?.obb||previous?.capsule)
                        splineProximityRegistry.clearVelocity(this);
                }
            }else if(collider.mesh){
                splineProximityRegistry.setBuiltMesh(this,collider.mesh);
            }else if(collider.capsule){
                splineProximityRegistry.setCapsule(this,collider.capsule);
            }else if(collider.obb){
                splineProximityRegistry.setObb(this,collider.obb);
            }else{
                // Opt-in shape mode uses the actual target pose for a valid
                // world AABB, including between internal progress and apply().
                const origin=(this.proximityUseBoxObb||this.proximityUseCapsule||this.proximityUseMeshCollider)&&collider.bounds?
                    (this.target||this.node).worldPosition:position;
                splineProximityRegistry.set(this,origin,collider.radius,collider.bounds);
            }
            if(!this.proximityPredictAgents)splineProximityRegistry.clearVelocity(this);
        }
    }
    private clearSpatialTraffic():void{
        this.resetRotationMotionContext();
        this._meshColliderCache=null;
        splineHeadwayRegistry.remove(this);
        splineProximityRegistry.remove(this);
        this._headwayBlocked=false;
        this._proximityBlocked=false;
    }
    private headwayStatus(blocked:boolean,spline:SplineContainer,leader:object|null,
        nearestWorldGap:number|null):void{
        if(blocked===this._headwayBlocked)return;
        this._headwayBlocked=blocked;
        this.node.emit(blocked?'spline-headway-blocked':'spline-headway-cleared',{
            follower:this,spline,leader,nearestWorldGap,
            requiredWorldGap:this.headwayWorldGap,
        });
    }
    private proximityStatus(blocked:boolean,spline:SplineContainer,obstacle:object|null,
        nearestWorldDistance:number|null):void{
        if(blocked===this._proximityBlocked)return;
        this._proximityBlocked=blocked;
        this.node.emit(blocked?'spline-proximity-blocked':'spline-proximity-cleared',{
            follower:this,spline,obstacle,nearestWorldDistance,
            proximityRadius:this.proximityEffectiveRadius,
            source:this.proximityBoundsValid?'collider':'manual',
            safetyGap:this.proximitySafetyGap,
        });
    }
    private cancelTrafficWait():void{
        // A cancelled mapped wait is no longer a lane admission hold.
        // An active lane-change command owns its own blocked state.
        if(this._trafficWait?.mappedWitness&&!this.laneTransition)this.laneChangeHeld=false;
        this._trafficWait=null;
        this.mappedBlockReason=null;
        splineTrafficGate.cancelWait(this);
    }
    private clearTraffic():void{
        this.cancelTrafficWait();
        splineTrafficGate.release(this);
    }
    private admitTraffic(junction:SplineJunction,exit:{index:number;link:SplineJunctionLink}):boolean{
        if(!this.enableTrafficCapacity){
            splineTrafficGate.release(this);
            return true;
        }
        const cap=exit.link.maxFollowers;
        if(!Number.isInteger(cap)||cap<0||cap>4096||
           !Number.isInteger(this.trafficPriority)||this.trafficPriority<0||
           this.trafficPriority>10)return false;
        return splineTrafficGate.move(this,junction,exit.index,cap,
            exit.link.trafficSignal===JunctionTrafficSignal.Green,this.trafficPriority);
    }
    /** A temporary per-query exclusion, not a mutation of Junction graph.
     * Do not queue on the original exit until alternate routing is exhausted.
     */
    private alternateTrafficExit(junction:SplineJunction,entryIndex:number,
        spline:SplineContainer,progress:number,dir:Direction,
        current:{index:number;link:SplineJunctionLink}):
        {index:number;link:SplineJunctionLink}|null{
        if((junction.enableLaneMapping&&this.enableLanePlacement)||!this.enableTrafficCapacity||!this.rerouteAroundTraffic||
           this.junctionMode!==JunctionMode.ShortestRoute||!this.routeDestination||
           !Number.isInteger(this.trafficPriority)||this.trafficPriority<0||
           this.trafficPriority>10)return null;
        const cap=current.link.maxFollowers;
        if(!Number.isInteger(cap)||cap<0||cap>4096||
           splineTrafficGate.canEnter(this,junction,current.index,cap,
               current.link.trafficSignal===JunctionTrafficSignal.Green,
               this.trafficPriority))return null;
        const excluded=findUnavailableTrafficExits(this,this.trafficPriority);
        if(!excluded.some(x=>x.junctionId===junction.node.uuid&&x.exitIndex===current.index))
            excluded.push({junctionId:junction.node.uuid,exitIndex:current.index});
        const other=nextShortestJunctionExit(junction,entryIndex,spline,progress,
            dir,this.routeDestination,this.routeDestinationProgress,{
                ...this.laneRouteOptions(),goalDirection:this._routeArrivalDirection??undefined,transferPenalty:this.routeTransferPenalty,
                costSpace:this.routeCostSpace===RouteCostSpace.World?'world':'local',
                ...(this.routeMaxWorldGap>0?{maxWorldGap:this.routeMaxWorldGap}:{}),
                excludedExits:excluded,
            });
        if(other===null||other===current.index)return null;
        const candidate=junction.pick(entryIndex,other);
        if(!candidate?.link.spline||candidate.link.spline.enabled===false||
           candidate.link.spline.node?.isValid===false)return null;
        const otherCap=candidate.link.maxFollowers;
        if(!Number.isInteger(otherCap)||otherCap<0||otherCap>4096||
           !splineTrafficGate.canEnter(this,junction,candidate.index,otherCap,
               candidate.link.trafficSignal===JunctionTrafficSignal.Green,
               this.trafficPriority))return null;
        return candidate;
    }
    /** Only invoked when the destination exit has an acquired slot (or traffic
     * admission was explicitly disabled). No Reach event is emitted here.
     */
    private laneTransferClear(source:SplineContainer,progress:number,link:SplineJunctionLink):boolean{
        const c=this.laneTransition;if(!c)return true;
        const s=link.spline;
        try{
            if(!s||s.enabled===false||s.node?.activeInHierarchy===false||!this.laneChangeContextValid(s))return false;
            const p=link.getProgress(),arc=headwayWorldArc(s);
            for(const lane of [c.from,c.to])if(!splineHeadwayRegistry.laneClear(this,s,p,arc,!!s.closed,lane,this.headwayWorldGap))return false;
            const entry=this.blendedWorldPosition(source,progress),exit=this.pathWorldPosition(s,p);
            const gap=Math.hypot(entry.x-exit.x,entry.y-exit.y,entry.z-exit.z);
            if(gap>1e-6&&!(this.junctionOffsetBlendDistance>0&&Number.isFinite(this.junctionOffsetBlendDistance)))return false;
            // Conservative transfer envelope. Do not acquire a traffic slot
            // until both lane partitions and the entry correction are clear.
            return !splineProximityRegistry.limit(this,t=>new Vec3(entry.x+(exit.x-entry.x)*t,
                entry.y+(exit.y-entry.y)*t,entry.z+(exit.z-entry.z)*t),
                this.proximityRadius,this.proximitySafetyGap,this.proximitySweepSamples).limited;
        }catch{return false;}
    }
    /** A settled lane or explicitly mapped adjacent lane pair may transfer.
     * Preflight uses destination layout, without changing the source
     * registry or authored settings. Unsupported configurations hold at entry. */
    private mappedJunctionTransfer(junction:SplineJunction,entryIndex:number,
        destination:{index:number;link:SplineJunctionLink},source:SplineContainer,progress:number):MappedJunctionAdmission|null{
        const reject=(reason:MappedJunctionBlockReason):null=>{
            this.mappedBlockReason=reason;return null;
        };
        if(this.enablePhysicalMotion||!this.enableHeadway||!this.enableProximityAvoidance||
           this.proximityUseColliderBounds||!Number.isFinite(this.headwayWorldGap)||this.headwayWorldGap<0||
           !Number.isFinite(this.proximityRadius)||this.proximityRadius<=0||this.proximityRadius>100||
           !Number.isFinite(this.proximitySafetyGap)||this.proximitySafetyGap<0||this.proximitySafetyGap>100||
           !Number.isInteger(this.proximitySweepSamples)||this.proximitySweepSamples<2||this.proximitySweepSamples>64)return reject('unsupported-settings');
        try{
            const s=destination.link.spline;
            if(!s||s.count<2||s.enabled===false||s.node?.isValid===false||s.node?.activeInHierarchy===false||
               (this.target||this.node).isValid===false||(this.target||this.node)===s.node||junction.connections[entryIndex]?.spline!==source||
               junction.connections[destination.index]!==destination.link)return reject('invalid-destination');
            const result=junction.queryLaneMapping(entryIndex,destination.index,this.currentLaneId);
            if(result.status!=='mapped')return reject(result.status==='invalid'?'invalid-mapping':'missing-mapping');
            const t=result.transfer;
            if(t.sourceLayout.laneCount!==this.currentLaneCount||t.sourceLayout.laneWidth!==this.currentLaneWidth)return reject('layout-mismatch');
            const p=destination.link.getProgress();
            if(!Number.isFinite(p)||p<0||p>1)return reject('invalid-geometry');
            const arc=headwayWorldArc(s);
            if(!splineHeadwayRegistry.laneClear(this,s,p,arc,!!s.closed,t.toLane,this.headwayWorldGap))return reject('primary-headway');
            const change=this.laneTransition;
            let transition:ActiveJunctionLanePlan|undefined;
            if(change){
                if(change.spline!==source||!this.laneChangeContextValid(s))return reject('invalid-active-pair');
                const secondary=junction.queryLaneMapping(entryIndex,destination.index,change.to);
                if(secondary.status!=='mapped')return reject(secondary.status==='invalid'?'invalid-mapping':'missing-secondary-mapping');
                const plan=planActiveLaneTransfer(t,secondary.transfer,change);
                if(!plan)return reject('invalid-active-pair');
                if(!splineHeadwayRegistry.laneClear(this,s,p,arc,!!s.closed,
                    secondary.transfer.toLane,this.headwayWorldGap))return reject('secondary-headway');
                transition=plan;
            }
            const entry=this.blendedWorldPosition(source,progress),exit=this.pathWorldPosition(s,p,transition?.offset??t.toOffset);
            const gap=Math.hypot(entry.x-exit.x,entry.y-exit.y,entry.z-exit.z);
            if(!Number.isFinite(gap))return reject('invalid-geometry');
            if(gap>1e-6&&!(this.junctionOffsetBlendDistance>0&&Number.isFinite(this.junctionOffsetBlendDistance)))return reject('blend-required');
            if(splineProximityRegistry.limit(this,u=>new Vec3(entry.x+(exit.x-entry.x)*u,
                entry.y+(exit.y-entry.y)*u,entry.z+(exit.z-entry.z)*u),
                this.proximityRadius,this.proximitySafetyGap,this.proximitySweepSamples).limited)return reject('proximity');
            return transition?{...t,transition}:t;
        }catch{return reject('invalid-geometry');}
    }
    private admitJunctionTransfer(junction:SplineJunction,entryIndex:number,destination:{index:number;link:SplineJunctionLink},
        source:SplineContainer,progress:number):false|{mapping:MappedJunctionAdmission|null}{
        this.mappedBlockReason=null;
        const mapped=junction.enableLaneMapping&&this.enableLanePlacement;
        const mapping=mapped?this.mappedJunctionTransfer(junction,entryIndex,destination,source,progress):null;
        if(mapped?!mapping:!this.laneTransferClear(source,progress,destination.link)){
            splineTrafficGate.cancelWait(this);this.laneChangeHeld=true;return false;
        }
        if(mapped&&this.enableTrafficCapacity){
            const {maxFollowers,trafficSignal}=destination.link;
            if(!Number.isInteger(maxFollowers)||maxFollowers<0||maxFollowers>4096||
               !Number.isInteger(this.trafficPriority)||this.trafficPriority<0||this.trafficPriority>10||
               (trafficSignal!==JunctionTrafficSignal.Green&&trafficSignal!==JunctionTrafficSignal.Red&&
                trafficSignal!==JunctionTrafficSignal.Yellow)){
                // Invalid authoring must not retain a FIFO position or
                // acquire a destination slot. Preserve the previous slot.
                this.mappedBlockReason='invalid-traffic-settings';
                splineTrafficGate.cancelWait(this);this.laneChangeHeld=true;return false;
            }
        }
        if(!this.admitTraffic(junction,destination)){
            if(mapped){
                const {maxFollowers,trafficSignal}=destination.link;
                this.mappedBlockReason=trafficSignal!==JunctionTrafficSignal.Green?'signal':
                    maxFollowers>0&&splineTrafficGate.count(junction,destination.index)>=maxFollowers?'capacity':'queue';
            }
            return false;
        }
        return {mapping};
    }
    private commitJunctionSwitch(junction:SplineJunction,entryIndex:number,
        destination:{index:number;link:SplineJunctionLink},dir:Direction,
        spline:SplineContainer,atProgress:number,physical=false,mapping:MappedJunctionAdmission|null=null):void{
        const entryWorld=this.blendedWorldPosition(spline,atProgress);
        const nextSpline=destination.link.spline!;
        const nextProgress=destination.link.getProgress();
        const nextWorld=this.pathWorldPosition(nextSpline,nextProgress,mapping?.transition?.offset??mapping?.toOffset);
        const difference=new Vec3(entryWorld.x-nextWorld.x,entryWorld.y-nextWorld.y,entryWorld.z-nextWorld.z);
        const newDir=destination.link.exitDirection;
        const exitDir:Direction=newDir===JunctionExitDirection.Forward?1:newDir===JunctionExitDirection.Backward?-1:dir;
        this._activeSpline=nextSpline;
        this.laneTransferSerial++;
        if(mapping){
            this.mappedLaneLayout={...mapping.destinationLayout};this.laneOverride=mapping.toLane;
            if(mapping.transition&&this.laneTransition){
                // Preserve command revision and elapsed time. The blend
                // correction is calculated from the remapped interpolated
                // offset, not either lane center.
                const change=this.laneTransition;
                change.from=mapping.transition.from;change.to=mapping.transition.to;
                change.start=mapping.transition.start;change.end=mapping.transition.end;
                change.count=mapping.destinationLayout.laneCount;change.width=mapping.destinationLayout.laneWidth;
                this.laneCommandPair={from:change.from,to:change.to};
            }else{this.laneCommandPair=null;this.laneChangeHeld=false;this.laneRevision++;}
        }
        if(this.laneTransition){this.laneTransition.spline=nextSpline;this.laneChangeHeld=true;}
        this.resetJunctionBlend();
        const hasSplineOffset=!!mapping||!!this.laneTransition||!!this.safeLaneOffset()||!!(this.splineOffset.x||this.splineOffset.y||this.splineOffset.z)||
            !!this.modifiers?.keys?.some(k=>k.offset.x||k.offset.y||k.offset.z);
        if(hasSplineOffset&&this.junctionOffsetBlendDistance>0&&
            Math.hypot(difference.x,difference.y,difference.z)>1e-6){
            this._junctionOffsetBlend={spline:nextSpline,entryProgress:nextProgress,
                direction:exitDir,distance:this.junctionOffsetBlendDistance,correction:difference};
        }
        this._travelDirection=exitDir;
        this._raw=this.rawAtProgress(nextProgress,nextSpline);
        this.elapsed=this._raw*this.getDuration();
        // A mapped Switch observes the committed destination marker and
        // blended entry pose, rather than the previous frame's transform.
        if(physical||mapping)this.apply(this._raw);
        this.syncSpatialTraffic();
        const revision=this.laneChangeRevision;
        junction.switched(this,entryIndex,destination.index,dir);
        if(this.source()===nextSpline&&this.laneChangeRevision===revision&&this._travelDirection===exitDir)
            this.deliverTrackEntry(nextSpline,nextProgress,exitDir,'junction-entry');
    }
    /** Retry a blocked link only while the original entry is still valid.
     * Shortest Route recalculates at retry time, so a changed destination can
     * select another valid exit without needing another marker crossing.
     */
    private retryTrafficWait():boolean{
        const wait=this._trafficWait;
        if(!wait)return false;
        // A reached mapped marker must not silently degrade to a legacy
        // same-layout transfer when mapping/placement is switched off, or
        // bind an old queue to a replaced/reordered/retargeted connection.
        // Keep the source occupancy; explicit seek/restart can abandon it.
        if(wait.mappedWitness){
            const witness=wait.mappedWitness;
            let valid=false;
            try{
                const entry=wait.junction.connections[wait.entryIndex];
                const exit=wait.junction.connections[wait.exitIndex];
                valid=this.enableLanePlacement&&wait.junction.enableLaneMapping&&
                    !!wait.junction.enabled&&SplineJunction.active.has(wait.junction)&&
                    this.source()===wait.source&&this._travelDirection===wait.direction&&
                    entry===witness.entry&&entry.spline===wait.source&&
                    Number.isFinite(entry.getProgress())&&Math.abs(entry.getProgress()-wait.progress)<=1e-6&&
                    exit===wait.link&&exit.spline===witness.exitSpline&&
                    witness.exitSpline.enabled!==false&&witness.exitSpline.count>=2&&
                    witness.exitSpline.node?.isValid!==false&&witness.exitSpline.node?.activeInHierarchy!==false&&
                    exit.getProgress()===witness.exitProgress;
            }catch{/* Invalid authored geometry remains held. */}
            if(!valid){
                this.mappedBlockReason='stale-wait';
                splineTrafficGate.cancelWait(this);this.laneChangeHeld=true;return true;
            }
        }
        if((!this.enableTrafficCapacity&&!wait.laneTransfer)||this.source()!==wait.source||
           !wait.junction.enabled||!SplineJunction.active.has(wait.junction)||
           this._travelDirection!==wait.direction||
           wait.junction.connections[wait.entryIndex]?.spline!==wait.source||
           Math.abs(wait.junction.connections[wait.entryIndex].getProgress()-wait.progress)>1e-6){
            this.cancelTrafficWait();return false;
        }
        let exitIndex=wait.exitIndex;
        if(this.junctionMode===JunctionMode.ShortestRoute){
            if(!this.routeDestination){this.cancelTrafficWait();return false;}
            const resolved=nextShortestJunctionExit(wait.junction,wait.entryIndex,
                wait.source,wait.progress,wait.direction,
                this.routeDestination,this.routeDestinationProgress,{
                    ...this.laneRouteOptions(),goalDirection:this._routeArrivalDirection??undefined,transferPenalty:this.routeTransferPenalty,
                    costSpace:this.routeCostSpace===RouteCostSpace.World?'world':'local',
                    ...(this.routeMaxWorldGap>0?{maxWorldGap:this.routeMaxWorldGap}:{})
                });
            if(resolved===null){
                if(wait.mappedWitness){
                    this.mappedBlockReason='route-unavailable';splineTrafficGate.cancelWait(this);
                    this.laneChangeHeld=true;return true;
                }
                if(this._routeArrivalDirection!==null){this.stopConstrainedRoute('Direction-constrained traffic replan has no valid exit.');return true;}
                this.cancelTrafficWait();return false;
            }
            exitIndex=resolved;
        }
        const link=wait.junction.connections[exitIndex];
        if(!link?.spline||link.spline.enabled===false||link.spline.node?.isValid===false||
            (this.junctionMode!==JunctionMode.ShortestRoute&&link!==wait.link)){
            if(wait.mappedWitness){
                this.mappedBlockReason='invalid-destination';
                splineTrafficGate.cancelWait(this);this.laneChangeHeld=true;return true;
            }
            this.cancelTrafficWait();return false;
        }
        let destination={index:exitIndex,link};
        const alternate=this.alternateTrafficExit(wait.junction,wait.entryIndex,
            wait.source,wait.progress,wait.direction,destination);
        if(alternate)destination=alternate;
        const admission=this.admitJunctionTransfer(wait.junction,wait.entryIndex,destination,wait.source,wait.progress);
        if(!admission){
            // A newly chosen exit may replace the old FIFO queue.
            wait.exitIndex=destination.index;
            wait.link=destination.link;
            if(wait.mappedWitness){
                wait.mappedWitness={entry:wait.junction.connections[wait.entryIndex],
                    exitSpline:destination.link.spline!,exitProgress:destination.link.getProgress()};
            }
            return true;
        }
        this.cancelTrafficWait();
        if(alternate)this.node.emit('spline-traffic-rerouted',{
            follower:this,junction:wait.junction,entryIndex:wait.entryIndex,
            exitIndex:destination.index,progress:wait.progress,
        });
        this.commitJunctionSwitch(wait.junction,wait.entryIndex,destination,
            wait.direction,wait.source,wait.progress,false,admission.mapping);
        return false;
    }
    /** Select exit link in a Junction.onReach callback. Only honored for that crossing. */
    public requestJunctionExit(index:number):void {
        this._requestedExit=Number.isInteger(index)&&index>=0?index:-1;
    }
    /** Switch to a source manually, without firing triggers or traveling. */
    public setCurrentSpline(spline:SplineContainer,progress=0,direction:Direction=1):void{
        this.trackStartPending=false;
        this.resetLaneChange();this.resetProfileRate();this.resetPhysicalMotion();this.clearTraffic();
        this._arrivalDelivered=null;this.resetJunctionBlend();this._activeSpline=spline;this._travelDirection=direction===-1?-1:1;
        this._raw=this.rawAtProgress(progress,spline);
        this.elapsed=this._raw*this.getDuration();this.apply(this._raw);this.syncSpatialTraffic();
        splineProximityRegistry.clearVelocity(this);
    }
    /** Switch spline at an absolute distance, not at a normalized progress. */
    public setCurrentSplineAtDistance(spline:SplineContainer,distance:number,direction:Direction=1):void {
        this.setCurrentSpline(spline,toNormalizedDistance(spline,SplinePositionMode.Distance,0,distance),direction);
    }
    /** Seek by absolute arc distance, respecting eased movement and optional events. */
    public seekDistance(distance:number,fireEvents=false):void {
        const spline=this.source();if(!spline)return;
        this.seekCoordinate(toNormalizedDistance(spline,SplinePositionMode.Distance,0,distance),fireEvents,true);
    }
    /** Seek by geometric Bezier t, not normalized arc fraction. */
    public seekAtT(t:number,fireEvents=false):void {
        const spline=this.source();if(!spline)return;
        this.seekCoordinate(toNormalizedDistance(spline,SplinePositionMode.SplineT,t,0),fireEvents,true);
    }
    /** Seek does not dispatch triggers unless explicitly requested. */
    public seek(t:number,fireEvents=false):void {
        this.seekCoordinate(t,fireEvents,false);
    }
    private seekCoordinate(t:number,fireEvents:boolean,normalized:boolean):void {
        this.trackStartPending=false;
        const previous=this.currentProgress;
        this.resetLaneChange();this.resetProfileRate();this.resetPhysicalMotion();this.clearTraffic();
        this._arrivalDelivered=null;
        // Reset transient offsets before mapping a geometric seek to raw time.
        this.resetJunctionBlend();
        this._raw=normalized?this.rawAtProgress(t,this.source()):clamp01(t);
        this.elapsed=this._raw*this.getDuration();
        const next=this.currentProgress;
        if(fireEvents&& !EDITOR_NOT_IN_PREVIEW){
            const dir:Direction=next>=previous?1:-1;
            const spline=this.source();
            if(spline)this.deliverEvents(spline,previous,next,dir);
        }
        this.apply(this._raw);this.syncSpatialTraffic();
        splineProximityRegistry.clearVelocity(this);
    }
    private previewKey(spline:SplineContainer|null):string {
        const m=spline?.node.worldMatrix;
        return JSON.stringify([spline?.getRevision(),m?.m00,m?.m01,m?.m02,m?.m04,m?.m05,m?.m06,
            m?.m08,m?.m09,m?.m10,m?.m12,m?.m13,m?.m14,this.target?.uuid,
            this.previewProgress,this.previewPositionMode,this.previewDistance,this.alignToSpline,this.orient2D,this.orient2DAngleOffset,this.upMode,this.upReference?.uuid,
            this.upReference?.worldRotation,this.forwardAxis,this.rotationOffset,this.worldOffset,this.splineOffset,
            this.constantSpeedWithOffset,this.enableLanePlacement,this.headwayLaneId,
            this.laneCount,this.laneWidth,this.modifiers?.node?.uuid,this.modifiers?.getRevision()]);
    }
    update(dt:number):void {
        if(this.physicalUpdating)return; // no recursive traversal from gameplay callbacks
        if(EDITOR_NOT_IN_PREVIEW){
            if(!this.previewInEditor){if(this._previewNode)this.restorePreview();return;}
            const s=this.source();
            const key=this.previewKey(s);
            if(this._previewKey!==key)this.previewAt(this.coordinateRaw(s,this.previewPositionMode,this.previewProgress,this.previewDistance));
            return;
        }
        const spline=this.source(),change=this.laneTransition;
        // Retire a settled correction before changing the lateral arc. Preserve
        // normalized progress when removing its cached blended arc.
        if((this.enableLaneChange||this.mappedLaneLayout)&&spline&&this._junctionOffsetBlend){
            const p=this.currentProgress;
            if(this.blendWeight(spline,p,this.offsetArc(spline))<=0){
                this.resetJunctionBlend();this._raw=this.rawAtProgress(p,spline);
                this.elapsed=this._raw*this.getDuration();
            }
        }
        if(change&&(!spline||change.spline!==spline||!this.laneChangeContextValid(spline)||
           change.count!==this.currentLaneCount||change.width!==this.currentLaneWidth||change.authoredLane!==this.headwayLaneId||
           change.offsetSpeed!==this.constantSpeedWithOffset)){
            this.laneChangeHeld=true;this.pause();return; // explicit seek/restart resets the transition
        }
        this.syncSpatialTraffic(true);
        if(!this.playing||!spline||spline.count<2||!Number.isFinite(dt)||dt<=0){
            if(this.physicalContext||this.physicalSpeed!==0)this.resetPhysicalMotion();
            splineProximityRegistry.clearVelocity(this);
            return;
        }
        if(!this.validateConstrainedRoute(spline))return;
        if(this.enablePhysicalMotion){
            const error=this.physicalConfigurationError(spline);
            if(error){
                if(this._trafficWait)splineTrafficGate.cancelWait(this);
                this.pause();this.physicalError=error;return;
            }
        }else if(this.physicalContext||this.physicalSpeed!==0||this.physicalError)this.resetPhysicalMotion();
        if(this.trackStartPending){
            this.trackStartPending=false;
            const revision=this.laneChangeRevision;
            this.deliverTrackEntry(spline,this.currentProgress,this._travelDirection,'start');
            if(!this.playing||this.source()!==spline||revision!==this.laneChangeRevision)return;
        }
        const target=this.target||this.node,initial=target.worldPosition;
        const start={x:initial.x,y:initial.y,z:initial.z};
        const rotating=this.proximityPredictRotatingNarrowphase&&this.proximityPredictAgents&&this.enableProximityAvoidance;
        const parent=target.parent,revision=this.laneChangeRevision;
        const witness=rotating?this.rotatingColliderWitness(target):null;
        const pose=rotating?this.rotatingPose(target):null;
        if(rotating&&this._rotationMotionPose&&
           (this._rotationMotionTarget!==target||this._rotationMotionParent!==parent||
            !this.sameRotationWitness(this._rotationMotionPose,pose!)||
            !this.sameColliderWitness(this._rotationMotionWitness,witness)))
            splineProximityRegistry.clearVelocity(this);
        this.resetRotationMotionContext();
        const previousVelocity=splineProximityRegistry.get(this)?.velocity;
        const beforeRotation=target.worldRotation;
        const startRotation={x:beforeRotation.x,y:beforeRotation.y,
            z:beforeRotation.z,w:beforeRotation.w};
        const startSpline=spline,transferSerial=this.laneTransferSerial,
            startedPhysical=this.enablePhysicalMotion;
        const laneFrozen=!!this._junctionOffsetBlend||this.isWaitingForTraffic;
        if(change)dt=Math.min(dt,.25); // bound longitudinal/lateral work while changing lanes
        const laneLegs:LaneSweepLeg[]|undefined=change?[]:undefined;
        if(this.enablePhysicalMotion)this.advancePhysicalMotion(spline,dt);
        else if(this.speedProfile&&this.speedProfile.enabled!==false)this.advanceSpeedProfile(dt,laneLegs);
        else{
            this.resetProfileRate();
            const multiplier=this.readModifier(this.currentProgress)?.speed||1;
            const rate=Math.max(0.01,multiplier)*followerControllerRate(this);
            this.advance(dt*rate,rate,false,laneLegs);
        }
        if(this.playing&&change&&this.laneTransition===change){
            if(!laneFrozen&&!this._junctionOffsetBlend&&!this.isWaitingForTraffic&&
               this.source()===spline&&this.laneTransferSerial===transferSerial)
                this.updateLaneChange(spline,dt,laneLegs!);
            else this.laneChangeHeld=true;
        }
        if(!this.playing||!this.enableProximityAvoidance||!this.proximityPredictAgents||
           this.source()!==startSpline||(startedPhysical&&(!this.enablePhysicalMotion||
               !this.physicalContext||this.physicalSpeed<=1e-8||this.isWaitingForTraffic||
               target!==(this.target||this.node)||target.isValid===false||target.parent!==parent||
               this.laneTransferSerial!==transferSerial||this.laneChangeRevision!==revision||!this.enabled))||
           (rotating&&(target!==(this.target||this.node)||target.isValid===false||
               target.parent!==parent||this.laneTransferSerial!==transferSerial||this.laneChangeRevision!==revision||!this.enabled))){
            splineProximityRegistry.clearVelocity(this);
            return;
        }
        // Only actual per-frame displacement supplies the next prediction.
        // Reject invalid/teleport-like estimates; paused agents stay static.
        // Some traversal paths register before applying the final pose.
        // Refresh at the actual final pose before publishing pivot motion.
        if(rotating)this.syncSpatialTraffic();
        const finalWitness=rotating?this.rotatingColliderWitness(target):null;
        const now=target.worldPosition;
        const velocity={x:(now.x-start.x)/dt,y:(now.y-start.y)/dt,
            z:(now.z-start.z)/dt};
        if([velocity.x,velocity.y,velocity.z].every(Number.isFinite)&&
           Math.hypot(velocity.x,velocity.y,velocity.z)<=100){
            if(!splineProximityRegistry.setVelocity(this,velocity))return;
            if(this.proximityPredictAcceleration&&previousVelocity){
                const acceleration={x:(velocity.x-previousVelocity.x)/dt,
                    y:(velocity.y-previousVelocity.y)/dt,
                    z:(velocity.z-previousVelocity.z)/dt};
                if(validPredictionAcceleration(acceleration))
                    splineProximityRegistry.setAcceleration(this,acceleration);
            }
            if((this.proximityPredictRotationEnvelope||this.proximityPredictRotatingNarrowphase)&&target===(this.target||this.node)&&
               target.isValid!==false&&this.laneTransferSerial===transferSerial){
                const angularVelocity=measuredPredictionAngularVelocity(startRotation,target.worldRotation,dt);
                if(angularVelocity!==null){
                    const stable=rotating&&this.proximityPredictRotatingNarrowphase&&witness&&finalWitness&&
                        this.sameColliderWitness(witness,finalWitness)&&
                        [now.x,now.y,now.z].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e5);
                    if(stable){
                        const state=splineProximityRegistry.get(this);
                        const offset=state?Math.hypot(state.position.x-now.x,state.position.y-now.y,state.position.z-now.z):Infinity;
                        if(offset<=1e5)splineProximityRegistry.setAngularVelocity(this,angularVelocity,now);
                        else splineProximityRegistry.setAngularVelocity(this,angularVelocity);
                    }else splineProximityRegistry.setAngularVelocity(this,angularVelocity);
                }
                else{
                    // A half-turn can have valid speed but ambiguous direction.
                    const angularSpeed=measuredPredictionAngularSpeed(startRotation,target.worldRotation,dt);
                    if(angularSpeed!==null)splineProximityRegistry.setAngularSpeed(this,angularSpeed);
                }
            }
            if(rotating&&this.proximityPredictRotatingNarrowphase){
                this._rotationMotionTarget=target;this._rotationMotionPose=this.rotatingPose(target);
                this._rotationMotionParent=target.parent;this._rotationMotionWitness=finalWitness;
            }
        }else splineProximityRegistry.clearVelocity(this);
    }
    /** Initial physical mode is deliberately restricted. Unsupported
     * combinations stop instead of silently losing admission or world units. */
    private physicalConfigurationError(spline:SplineContainer):string{
        const target=this.target||this.node;
        if(this.method!==AnimateMethod.Speed||this.loopMode!==LoopMode.Once||this.easing!==Easing.Linear||spline.closed)
            return 'Physical Motion requires Speed, Once, Linear and an open spline.';
        const shortest=this.junctionMode===JunctionMode.ShortestRoute;
        const routed=(this.junctionMode===JunctionMode.FirstOther||this.junctionMode===JunctionMode.Manual||
            this.junctionMode===JunctionMode.RoundRobin||shortest)&&this.enableTrafficCapacity;
        if(shortest&&(!this.routeDestination||!this.stopOnRouteArrival||
            !Number.isFinite(this.routeDestinationProgress)||this.routeDestinationProgress<0||this.routeDestinationProgress>1||
            this.routeDestination.closed||this.routeDestination.enabled===false||this.routeDestination.node?.isValid===false||
            !Number.isFinite(this.routeTransferPenalty)||this.routeTransferPenalty<0||
            !Number.isFinite(this.routeMaxWorldGap)||this.routeMaxWorldGap<0))
            return 'Physical ShortestRoute requires a valid open destination and Stop On Route Arrival.';
        if((!routed&&(this.junctionMode!==JunctionMode.Off||this.enableTrafficCapacity||
            this.isWaitingForTraffic||this.trafficReservation))||
            this.enableLanePlacement||this.enableLaneChange||
            this.laneTransition||this._junctionOffsetBlend||this.rerouteAroundTraffic)
            return 'Physical Motion traffic, routing and lane integration are not enabled for this configuration.';
        if(this.enableProximityAvoidance){
            // Own collider uses a target-centered sphere. Aligned motion
            // additionally requires a verified rigid box/capsule and uniform parent.
            if(this.proximityUseMeshCollider||
                this.proximityPredictRotatingNarrowphase||
                ((this.proximityPredictAcceleration||this.proximityPredictRotationEnvelope)&&!this.proximityPredictAgents))
                return 'Physical Motion proximity integration requires a sphere and enabled spatial prediction.';
            const bounds=this.proximityBounds();
            if(this.proximityUseBoxObb||this.proximityUseCapsule){
                if(!this.proximityUseColliderBounds||
                    this.proximityUseBoxObb===this.proximityUseCapsule||!bounds.valid||
                    (this.proximityUseBoxObb&&!bounds.obb)||(this.proximityUseCapsule&&!bounds.capsule))
                    return 'Physical Motion shape sweep requires one verified BoxCollider or CapsuleCollider and Use Collider Bounds On.';
                if(this.alignToSpline&&this.upMode===SplineUpMode.TargetLocal)
                    return 'Physical Motion rotating shape sweep requires non-TargetLocal Up.';
                try{this.physicalProximityRadius(bounds);}catch{
                    return 'Invalid Physical Motion shape sweep enclosing radius.';
                }
            }
            if(this.proximityUseColliderBounds&&!bounds.valid)
                return 'Physical Motion collider integration requires valid Target/child bounds; Align To Spline requires a verified BoxCollider or CapsuleCollider and uniform parent.';
            if(this.proximityPredictAgents&&(!Number.isFinite(this.proximityPredictionHorizon)||
                this.proximityPredictionHorizon<.01||this.proximityPredictionHorizon>1))
                return 'Invalid Physical Motion proximity prediction horizon.';
            if(!Number.isFinite(this.proximityRadius)||this.proximityRadius<=0||this.proximityRadius>100||
                !Number.isFinite(this.proximitySafetyGap)||this.proximitySafetyGap<0||this.proximitySafetyGap>100||
                !Number.isInteger(this.proximitySweepSamples)||this.proximitySweepSamples<2||this.proximitySweepSamples>64)
                return 'Invalid Physical Motion proximity settings.';
        }
        if(routed&&(!Number.isInteger(this.trafficPriority)||this.trafficPriority<0||this.trafficPriority>10))
            return 'Invalid Physical Motion traffic priority.';
        if(this.enableHeadway&&(!Number.isFinite(this.headwayWorldGap)||this.headwayWorldGap<0||
            !Number.isInteger(this.currentLaneId)||this.currentLaneId<0||this.currentLaneId>31))
            return 'Invalid Physical Motion headway settings.';
        if(this.modifiers||(this.speedProfile&&this.speedProfile.enabled!==false)||
            [this.splineOffset,this.worldOffset].some(v=>v.x!==0||v.y!==0||v.z!==0))
            return 'Physical Motion requires a centerline without offsets, modifiers or Speed Profile.';
        if(!target||target.isValid===false||spline.enabled===false||spline.node?.isValid===false||
            this.enabled===false||typeof spline.getRevision!=='function'||!spline.node?.worldMatrix)
            return 'Physical Motion requires a valid Target and revisioned world spline.';
        // Moving an ancestor of the source changes the world arc mid-write.
        let node:Node|null=spline.node;
        for(let i=0;node;i++,node=node.parent){
            if(node===target||i>=256)return 'Physical Motion Target cannot contain the source spline.';
        }
        if(!Number.isFinite(this.speed)||this.speed<0||this.speed>1000||
            ![this.physicalAcceleration,this.physicalDeceleration].every(v=>Number.isFinite(v)&&v>=.001&&v<=1000))
            return 'Invalid Physical Motion speed or acceleration.';
        return '';
    }
    /** Read-only ShortestRoute resolves the first actual switch from the
     * current direction and anchor. Never choose a speculative exit via
     * On Reach or mutate admission state while forecasting. */
    private physicalShortestJunction(spline:SplineContainer,from:number,dir:Direction):PhysicalJunctionStop|null{
        const route=planSplineRoute(spline,from,this.routeDestination!,this.routeDestinationProgress,{
            startDirection:dir,goalDirection:this._routeArrivalDirection??undefined,transferPenalty:this.routeTransferPenalty,
            costSpace:this.routeCostSpace===RouteCostSpace.World?'world':'local',
            maxWorldGap:this.routeMaxWorldGap>0?Math.min(1e-5,this.routeMaxWorldGap):1e-5,
        });
        if(!route)throw Error('Physical ShortestRoute destination is unreachable.');
        const id=spline.node.uuid;
        for(const step of route.steps){
            if(step.kind==='travel'){
                if(step.splineId!==id||step.direction!==dir||dir*(step.toProgress-step.fromProgress)<0)
                    throw Error('Unsupported Physical ShortestRoute travel leg.');
                continue;
            }
            const junction=route.junctions.get(step.junctionId);
            const entry=junction?.connections[step.entryIndex],link=junction?.connections[step.exitIndex];
            if(!junction||!entry||!link||entry.spline!==spline||step.fromSplineId!==id||
                !link.spline||dir*(entry.getProgress()-from)<0)
                throw Error('Invalid Physical ShortestRoute first transfer.');
            return {junction,entryIndex:step.entryIndex,exitIndex:step.exitIndex,link,progress:entry.getProgress()};
        }
        if(spline!==this.routeDestination||dir*(this.routeDestinationProgress-from)<0)
            throw Error('Physical ShortestRoute has no reachable forward arrival.');
        return null;
    }
    /** FirstOther is deterministic and does not advance RoundRobin or
     * call On Reach. ShortestRoute resolves the selected route without gate mutation. */
    private physicalNextJunction(spline:SplineContainer,from:number,dir:Direction):PhysicalJunctionStop|null{
        if(this.junctionMode===JunctionMode.ShortestRoute)return this.physicalShortestJunction(spline,from,dir);
        if(this.junctionMode!==JunctionMode.FirstOther&&this.junctionMode!==JunctionMode.Manual&&
            this.junctionMode!==JunctionMode.RoundRobin)return null;
        let best:PhysicalJunctionStop|null=null;
        let scanned=0;
        for(const junction of SplineJunction.active){
            if(!junction.enabled)continue;
            for(const entry of junction.entries()){
                if(++scanned>4096)throw Error('Physical Motion junction scan limit exceeded.');
                if(entry.link.spline!==spline)continue;
                const progress=entry.link.getProgress();
                if(!Number.isFinite(progress)||progress<0||progress>1)throw Error('Invalid physical junction marker.');
                if(dir*(progress-from)<=0)continue;
                const exit=junction.pick(entry.index,'first');
                if(!exit)continue;
                // In Manual/RoundRobin the first exit is only a marker witness, not a choice.
                if(best&&progress===best.progress)throw Error('Ambiguous coincident physical junction markers.');
                if(!best||dir*(progress-best.progress)<0)
                    best={junction,entryIndex:entry.index,exitIndex:exit.index,link:exit.link,progress};
            }
        }
        return best;
    }
    private samePhysicalJunction(a:PhysicalJunctionStop|null,b:PhysicalJunctionStop|null):boolean{
        return a===null||b===null?a===b:a.junction===b.junction&&a.entryIndex===b.entryIndex&&
            a.exitIndex===b.exitIndex&&a.link===b.link&&a.progress===b.progress;
    }
    private physicalExit(stop:PhysicalJunctionStop,spline:SplineContainer,dir:Direction):{
        spline:SplineContainer;progress:number;direction:Direction
    }{
        const {junction,entryIndex,exitIndex,link,progress}=stop;
        const entry=junction.connections[entryIndex];
        const selected=this.junctionMode===JunctionMode.ShortestRoute?
            this.physicalShortestJunction(spline,progress,dir):null;
        const exit=this.junctionMode===JunctionMode.ShortestRoute?
            (this.samePhysicalJunction(stop,selected)?{index:exitIndex,link}:null):
            junction.pick(entryIndex,this.junctionMode===JunctionMode.Manual||this.junctionMode===JunctionMode.RoundRobin?exitIndex:'first');
        if(!junction.enabled||!SplineJunction.active.has(junction)||entry?.spline!==spline||
            entry.getProgress()!==progress||exit?.index!==exitIndex||exit.link!==link||!link.spline)
            throw Error('Physical Motion junction changed; seek or restart to replan.');
        const destination=link.spline,p=link.getProgress();
        const error=this.physicalConfigurationError(destination);
        if(error)throw Error(error);
        if(!Number.isFinite(p)||p<0||p>1||!Number.isInteger(link.maxFollowers)||link.maxFollowers<0||link.maxFollowers>4096||
            ![JunctionExitDirection.Preserve,JunctionExitDirection.Forward,JunctionExitDirection.Backward].includes(link.exitDirection))
            throw Error('Invalid physical junction exit.');
        const from=spline.evaluateWorldPosition(progress),to=destination.evaluateWorldPosition(p);
        const distance=Math.hypot(from.x-to.x,from.y-to.y,from.z-to.z);
        if(!Number.isFinite(distance)||distance>1e-5)
            throw Error('Physical Motion junction requires coincident world positions.');
        // Validate destination arc before acquiring capacity.
        compileTrafficWorldArc(headwayWorldArc(destination));
        return {spline:destination,progress:p,direction:link.exitDirection===JunctionExitDirection.Forward?1:
            link.exitDirection===JunctionExitDirection.Backward?-1:dir};
    }
    /** Even a zero-distance seam needs a fresh overlap query. Use a
     * constant destination centerline position (not the source registration).
     * Excludes this follower; no pose or reservation mutation. */
    private physicalEntryProximity(spline:SplineContainer,progress:number,dir:Direction){
        if(!this.enableProximityAvoidance)return null;
        const p=spline.evaluateWorldPosition(progress),bounds=this.proximityBounds();
        const shape=this.physicalPrimitive(bounds),radius=this.physicalProximityRadius(bounds,shape);
        const query=(seconds:number)=>splineProximityRegistry.limit(this,()=>({x:p.x,y:p.y,z:p.z}),
            radius,this.proximitySafetyGap,2,seconds,
            seconds>0?{translationEnvelope:true,accelerationEnvelope:this.proximityPredictAcceleration,
                spatialRotationEnvelope:this.proximityPredictRotationEnvelope}:{});
        const present=shape?(this.alignToSpline?
            this.physicalAlignedAdmission(spline,progress,dir):
            splineProximityRegistry.limitPrimitive(this,()=>({x:p.x,y:p.y,z:p.z}),
                shape.primitive,shape.anchor,this.proximitySafetyGap,2)):query(0);
        // A forecast never overrides a present overlap. Future occupancy
        // may independently deny even a zero-distance transfer.
        return present.limited||!this.proximityPredictAgents?present:query(this.proximityPredictionHorizon);
    }
    /** Snapshot actual world geometry and its Target anchor. Inflate the
     * validated primitive by the native bounds agreement tolerance. The
     * witness is target-relative, invariant to translation but not rotation,
     * dimension edits, or offset changes, even with the same sphere radius. */
    private physicalPrimitive(bounds?:ReturnType<SplineAnimate['proximityBounds']>):{primitive:ProximityPrimitive;anchor:Vec3;witness:number[]}|null{
        if(!this.enableProximityAvoidance||(!this.proximityUseBoxObb&&!this.proximityUseCapsule))return null;
        const b=bounds??this.proximityBounds(),p=(this.target||this.node).worldPosition;
        const anchor=new Vec3(p.x,p.y,p.z);
        const offset=(v:{x:number;y:number;z:number})=>[v.x-p.x,v.y-p.y,v.z-p.z];
        // A rotating follower's geometry witness is in Target orientation
        // space. Intended rigid rotation must not look like a geometry edit.
        const witnessShape=(primitive:ProximityPrimitive)=>this.alignToSpline?
            rebasePrimitivePose(primitive,{position:anchor,rotation:(this.target||this.node).worldRotation},
                {position:anchor,rotation:{x:0,y:0,z:0,w:1}}):primitive;
        if(b.valid&&b.obb&&this.proximityUseBoxObb&&!this.proximityUseCapsule){
            const box=b.obb,h=box.half,pad=.001+.001*Math.hypot(h.x,h.y,h.z);
            const primitive:ProximityPrimitive={kind:'obb',box:{...box,half:{x:h.x+pad,y:h.y+pad,z:h.z+pad}}};
            const local=witnessShape(primitive);
            if(local.kind!=='obb')throw Error('Invalid physical box witness.');
            return {primitive,anchor,witness:[1,...offset(local.box.center),h.x,h.y,h.z,
                    ...local.box.axes.flatMap(v=>[v.x,v.y,v.z])]};
        }
        if(b.valid&&b.capsule&&this.proximityUseCapsule&&!this.proximityUseBoxObb){
            const cap=b.capsule,pad=.001+.001*(Math.hypot(cap.b.x-cap.a.x,cap.b.y-cap.a.y,cap.b.z-cap.a.z)/2+cap.radius);
            const primitive:ProximityPrimitive={kind:'capsule',capsule:{...cap,radius:cap.radius+pad}};
            const local=witnessShape(primitive);
            if(local.kind!=='capsule')throw Error('Invalid physical capsule witness.');
            return {primitive,anchor,witness:[2,...offset(local.capsule.a),...offset(local.capsule.b),cap.radius]};
        }
        throw Error('Physical Motion shape sweep lost verified geometry.');
    }
    private samePhysicalPrimitive(witness:number[]|null):boolean{
        try{
            const next=this.physicalPrimitive()?.witness??null;
            return next===null?witness===null:!!witness&&next.length===witness.length&&
                next.every((v,i)=>Math.abs(v-witness[i])<=1e-7*Math.max(1,Math.abs(witness[i])));
        }catch{return false;}
    }
    private physicalProximityRadius(report=this.proximityBounds(),
        shape=this.physicalPrimitive(report)):number{
        if(this.proximityUseColliderBounds&&!report.valid)
            throw Error('Physical Motion collider integration lost valid bounds.');
        if(shape){
            const envelope=primitiveEnclosure(shape.primitive),a=shape.anchor,b=envelope.center;
            const radius=Math.max(report.radius,(envelope.radius+
                Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z))*(1+1e-7));
            if(!Number.isFinite(radius)||radius>100)
                throw Error('Invalid Physical Motion shape sweep enclosing radius.');
            return radius;
        }
        return report.radius;
    }
    private physicalProximityForecast(spline:SplineContainer,span:TrafficArcSpan){
        if(!this.enableProximityAvoidance)return null;
        const bounds=this.proximityBounds(),shape=this.physicalPrimitive(bounds),
            radius=this.physicalProximityRadius(bounds,shape);
        // One budget across all static windows, not a fresh cap for
        // every window. Prediction retains its separate legacy budget.
        let remaining=MAX_PRIMITIVE_PAIR_TESTS;
        // Shape narrowphase is static. Prediction retains the original
        // conservative sphere envelope and may therefore stop earlier.
        const query=(seconds:number)=>forecastTrafficProximity({owner:this,span,
            registry:shape&&!this.alignToSpline&&seconds===0?{limit:(owner,points,_radius,gap,samples)=>{
                const report=splineProximityRegistry.limitPrimitive(owner,points,shape.primitive,
                    shape.anchor,gap,samples,remaining);
                remaining=Math.max(0,remaining-(report.shapeSweep?.pairTests??remaining));
                return report;
            }}:splineProximityRegistry,
            evaluateWorldPosition:p=>spline.evaluateWorldPosition(p),requestedDistance:span.availableDistance,
            radius,safetyGap:this.proximitySafetyGap,samples:this.proximitySweepSamples,
            predictionSeconds:seconds,predictionAcceleration:this.proximityPredictAcceleration,
            predictionRotation:this.proximityPredictRotationEnvelope});
        const present=query(0);
        if(!this.proximityPredictAgents||present.availableDistance===0)return present;
        const predicted=query(this.proximityPredictionHorizon);
        // Only tighten static coverage; never treat prediction as permission.
        return predicted.availableDistance<present.availableDistance||
            (predicted.availableDistance===present.availableDistance&&predicted.reason==='obstacle'&&present.reason!=='obstacle')?
            predicted:present;
    }
    /** Aligned runtime keeps the full orbit sphere for spline lookahead:
     * sample endpoints do not bound arbitrary spline curvature/rotation.
     * Before an actual pose write, check the explicit position-then-rotation
     * model used by apply(). A direct pivot-sphere chord is mandatory as
     * a conservative guard, including when pose compilation is unsupported.
     * No claim that this models native rigid-body motion between writes. */
    private physicalAlignedAdmission(spline:SplineContainer,progress:number,dir:Direction){
        const bounds=this.proximityBounds(),shape=this.physicalPrimitive(bounds);
        if(!shape)throw Error('Physical Motion rotating shape sweep lost verified geometry.');
        const radius=this.physicalProximityRadius(bounds,shape),target=this.target||this.node;
        const dest=spline.evaluateWorldPosition(progress),start=shape.anchor;
        const gap=this.proximitySafetyGap;
        const chord=splineProximityRegistry.limit(this,f=>({x:start.x+(dest.x-start.x)*f,
            y:start.y+(dest.y-start.y)*f,z:start.z+(dest.z-start.z)*f}),radius,gap,2);
        if(chord.limited)return chord;
        // The full pivot sphere is already cleared. A large angular step
        // or unavailable model may retain that conservative permission,
        // but may never reduce the required clearance.
        const q=target.worldRotation,rotation={x:q.x,y:q.y,z:q.z,w:q.w};
        const final=this.alignedWorldRotation(spline,progress,0,dir);
        const source={position:start,rotation};
        let plan:ReturnType<typeof compilePrimitivePoseMotion>;
        try{
            plan=compilePositionThenRotation(shape.primitive,source,{position:dest,rotation:final});
        }catch{return chord;}
        let remaining=256;
        for(const leg of plan.segments){
            const report=splineProximityRegistry.limitRigidPrimitive(this,leg.shape,leg.motion,gap,
                {maxIntervals:remaining});
            remaining=Math.max(0,remaining-(report.rigidShapeSweep?.intervals??remaining));
            if(report.limited)return report;
        }
        return chord;
    }
    /** One-leg lookahead: use the next destination stop, never assume
     * further junctions will admit. Tangents are approximated by short
     * directional world-arc chords; sharp or degenerate turns stop. */
    private physicalRollingClearance(stop:PhysicalJunctionStop,source:SplineContainer,dir:Direction,
        destination:{spline:SplineContainer;progress:number;direction:Direction}):number{
        // Aligned primitive transfers may rotate at a stationary seam.
        // No rolling carry across a discontinuous orientation.
        if(this.enableProximityAvoidance&&this.alignToSpline&&
            (this.proximityUseBoxObb||this.proximityUseCapsule))return 0;
        if(!this.physicalRollingJunctions||this.junctionMode===JunctionMode.Manual||
            this.junctionMode===JunctionMode.RoundRobin||!splineTrafficGate.canEnter(this,stop.junction,stop.exitIndex,
            stop.link.maxFollowers,stop.link.trafficSignal===JunctionTrafficSignal.Green,this.trafficPriority))return 0;
        const srcArc=compileTrafficWorldArc(headwayWorldArc(source));
        const dstSamples=headwayWorldArc(destination.spline),dstArc=compileTrafficWorldArc(dstSamples);
        const incoming=trafficArcSpan(srcArc,stop.progress,dir===1?-1:1);
        const goal=this.pendingRouteArrival(destination.spline);
        // A destination at the entry itself has no safe rolling distance.
        if(goal===destination.progress)return 0;
        const upcoming=this.physicalNextJunction(destination.spline,destination.progress,destination.direction);
        const arrival=goal!==null&&destination.direction*(goal-destination.progress)>=0&&
            (!upcoming||destination.direction*(goal-upcoming.progress)<=0)?goal:null;
        const outgoing=trafficArcSpan(dstArc,destination.progress,destination.direction,arrival??upcoming?.progress);
        if(incoming.availableDistance<1e-6||outgoing.availableDistance<1e-6)return 0;
        const a=source.evaluateWorldPosition(stop.progress),
            b=source.evaluateWorldPosition(incoming.progressAtTravel(Math.min(.01,incoming.availableDistance))),
            c=destination.spline.evaluateWorldPosition(destination.progress),
            d=destination.spline.evaluateWorldPosition(outgoing.progressAtTravel(Math.min(.01,outgoing.availableDistance)));
        const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z,u=d.x-c.x,v=d.y-c.y,w=d.z-c.z;
        const n=Math.hypot(x,y,z)*Math.hypot(u,v,w);
        if(!Number.isFinite(n)||n<=1e-14||(x*u+y*v+z*w)/n<.9999)return 0;
        if(this.physicalEntryProximity(destination.spline,destination.progress,destination.direction)?.limited)return 0;
        let clearance=Math.min(outgoing.availableDistance,
            this.physicalProximityForecast(destination.spline,outgoing)?.availableDistance??Infinity);
        if(this.enableHeadway){
            for(const direction of [1,-1] as const){
                const p=splineHeadwayRegistry.peek(this,destination.spline,destination.progress,direction,
                    dstSamples,false,this.headwayWorldGap,this.currentLaneId);
                if(p.nearestWorldGap!==null&&p.nearestWorldGap<=Math.max(1e-8,this.headwayWorldGap))return 0;
                if(direction===destination.direction)clearance=Math.min(clearance,p.availableWorldDistance??Infinity);
            }
        }
        return clearance;
    }
    /** At an actual reached marker only. ShortestRoute may reselect an exit
     * at that same entry; neither forecast nor retries advance a routing cursor. */
    /** Permit only roundoff-sized excess at the braking boundary; clamp
     * that excess to the exact safe speed instead of discarding the carry. */
    private physicalSafeCarry(speed:number,clearance:number):number{
        if(!Number.isFinite(speed)||speed<=0||!Number.isFinite(clearance)||clearance<=0)return 0;
        const limit=Math.sqrt(2*this.physicalDeceleration*clearance);
        return speed<=limit+1e-9*Math.max(1,limit)?Math.min(speed,limit):0;
    }
    private retryPhysicalJunction(spline:SplineContainer,arrivalSpeed=0):boolean|void{
        const wait=this._trafficWait;
        if(!wait)return;
        if(!!wait.physicalManual!==(this.junctionMode===JunctionMode.Manual)||
            !!wait.physicalRoundRobin!==(this.junctionMode===JunctionMode.RoundRobin))
            throw Error('Physical selected-exit wait mode changed; seek or restart.');
        if(wait.source!==spline||wait.direction!==this._travelDirection||this.currentProgress!==wait.progress)
            throw Error('Physical Motion wait context changed; seek or restart.');
        const target=this.target||this.node,actual=target.worldPosition,expected=spline.evaluateWorldPosition(wait.progress);
        const error=Math.hypot(actual.x-expected.x,actual.y-expected.y,actual.z-expected.z);
        if(!Number.isFinite(error)||error>1e-5)throw Error('Physical Motion wait Target is off the centerline.');
        if(this.junctionMode===JunctionMode.ShortestRoute&&wait.physicalRoute){
            const entry=wait.junction.connections[wait.entryIndex];
            if(!wait.junction.enabled||!SplineJunction.active.has(wait.junction)||
                entry?.spline!==spline||entry.getProgress()!==wait.progress)
                throw Error('Physical ShortestRoute wait entry changed; seek or restart.');
            const goal=this.pendingRouteArrival(spline);
            const selected=goal===wait.progress?null:
                this.physicalShortestJunction(spline,wait.progress,wait.direction);
            if(!selected||wait.direction*(selected.progress-wait.progress)>0){
                // Continue from rest on the next tick, or deliver the exact
                // goal there. No new Reach event or reservation at this marker.
                this.cancelTrafficWait();this.resetPhysicalMotion();return;
            }
            if(selected.junction!==wait.junction||selected.entryIndex!==wait.entryIndex||
                selected.progress!==wait.progress)
                throw Error('Physical ShortestRoute replan requires the same reached entry; seek or restart.');
            if(selected.exitIndex!==wait.exitIndex||selected.link!==wait.link){
                splineTrafficGate.cancelWait(this);
                wait.exitIndex=selected.exitIndex;wait.link=selected.link;
                // A changed exit never inherits the previous rolling carry.
                arrivalSpeed=0;this.resetPhysicalMotion();
            }
        }
        const stop:PhysicalJunctionStop={junction:wait.junction,entryIndex:wait.entryIndex,
            exitIndex:wait.exitIndex,link:wait.link,progress:wait.progress};
        const destination=this.physicalExit(stop,spline,wait.direction);
        const clearance=arrivalSpeed>0?this.physicalRollingClearance(stop,spline,wait.direction,destination):0;
        const carry=this.physicalSafeCarry(arrivalSpeed,clearance);
        const emergency=this.physicalEmergency||(arrivalSpeed>1e-7&&carry===0);
        this.physicalSpeed=0;this.physicalEmergency=emergency;
        const rotatingShape=this.enableProximityAvoidance&&this.alignToSpline&&
            (this.proximityUseBoxObb||this.proximityUseCapsule);
        const expectedRotation=rotatingShape?this.normalizedMotionQuaternion(
            this.alignedWorldRotation(destination.spline,destination.progress,0,destination.direction)):null;
        if(rotatingShape&&!expectedRotation)throw Error('Invalid Physical Motion rotating junction pose.');
        const entryProximity=this.physicalEntryProximity(destination.spline,destination.progress,destination.direction);
        if(entryProximity?.limited){
            // No new queue or slot while spatial admission is denied.
            // Existing queue/occupied slot retains legacy lifetime.
            if(!entryProximity.shapeSweep?.budgetExhausted&&entryProximity.rigidShapeSweep?.status!=='budget')
                this.proximityStatus(true,spline,entryProximity.obstacle,entryProximity.nearestWorldDistance);
            return;
        }
        if(this.enableProximityAvoidance&&this.isProximityBlocked){
            // Cleared callbacks may change pose, route or obstacles. Defer
            // admission to a new validated retry rather than trust this query.
            this.proximityStatus(false,spline,null,null);
            return;
        }
        if(this.enableHeadway){
            const arc=headwayWorldArc(destination.spline);
            for(const dir of [1,-1] as const){
                const report=splineHeadwayRegistry.peek(this,destination.spline,destination.progress,dir,
                    arc,false,this.headwayWorldGap,this.currentLaneId);
                if(report.nearestWorldGap!==null&&report.nearestWorldGap<=Math.max(1e-8,this.headwayWorldGap))return;
            }
        }
        const carryShape=this.physicalPrimitive()?.witness??null;
        if(!this.admitTraffic(wait.junction,{index:wait.exitIndex,link:wait.link}))return;
        this.cancelTrafficWait();this.resetPhysicalMotion();
        const epoch=this.physicalEpoch,parent=target.parent,sourceArc=headwayWorldArc(destination.spline);
        // Route changes during Switch callbacks discard the old carry even
        // if the new route is valid and shares this destination spline.
        const carrySettings=()=>[this.speed,this.physicalAcceleration,this.physicalDeceleration,this.physicalRollingJunctions,
            this.enableHeadway,this.headwayWorldGap,this.currentLaneId,this.trafficPriority,followerControllerRate(this),
            this.junctionMode,this.enableTrafficCapacity,this.routeDestination,this.routeDestinationProgress,
            this.stopOnRouteArrival,this._routeArrivalDirection,this.routeTransferPenalty,this.routeCostSpace,this.routeMaxWorldGap,
            this.enableProximityAvoidance,this.proximityRadius,this.proximitySafetyGap,this.proximitySweepSamples,
            this.proximityPredictAgents,this.proximityPredictionHorizon,this.proximityPredictAcceleration,
            this.proximityPredictRotationEnvelope,this.proximityUseColliderBounds,this.proximityCollider,
            this.alignToSpline,this.proximityUseBoxObb,this.proximityUseCapsule,
            this.upMode,this.upReference,this.forwardAxis,this.orient2D,this.orient2DAngleOffset,
            this.rotationOffset.x,this.rotationOffset.y,this.rotationOffset.z];
        const context=carrySettings();
        this.commitJunctionSwitch(wait.junction,wait.entryIndex,{index:wait.exitIndex,link:wait.link},
            wait.direction,spline,wait.progress,true);
        // Callbacks may seek, pause, replace the target or edit the destination.
        // Never publish a carried speed into that new context.
        const actualRotation=rotatingShape?this.normalizedMotionQuaternion(target.worldRotation):null;
        const sameRotation=!rotatingShape||!!actualRotation&&!!expectedRotation&&
            Math.abs(actualRotation.reduce((sum,x,i)=>sum+x*expectedRotation[i],0))>=1-1e-10;
        if(this.playing&&this.enablePhysicalMotion&&this.physicalEpoch===epoch&&sameRotation&&
            this.source()===destination.spline&&this.currentProgress===destination.progress&&
            this._travelDirection===destination.direction&&(this.target||this.node)===target&&
            target.parent===parent&&!this.physicalConfigurationError(destination.spline)&&
            headwayWorldArc(destination.spline)===sourceArc&&
            context.every((v,i)=>v===carrySettings()[i])&&this.samePhysicalPrimitive(carryShape)){
            const pos=destination.spline.evaluateWorldPosition(destination.progress),now=target.worldPosition;
            if(Math.hypot(pos.x-now.x,pos.y-now.y,pos.z-now.z)<=1e-5){
                // Recheck after Switch/entry callbacks. A changed admission
                // context must not receive a stale rolling velocity.
                const after=carry>0?this.physicalRollingClearance(stop,spline,wait.direction,destination):0;
                const safe=this.physicalSafeCarry(carry,after);
                this.physicalSpeed=safe;this.physicalEmergency=emergency||(carry>1e-7&&safe===0);
                this.physicalContext={spline:destination.spline,target,parent,sourceArc,
                    arc:compileTrafficWorldArc(sourceArc),progress:destination.progress,direction:destination.direction};
                return safe>0&&!this.physicalEmergency;
            }
        }
        return false;
    }
    /** A rolling transfer returns only its unused time. Stopped, denied,
     * interrupted and callback-mutated transfers never replay a suffix.
     * Bound work even for dense junction chains; discard remaining time
     * at the cap without queuing a future simulation debt. */
    private advancePhysicalMotion(spline:SplineContainer,dt:number):void{
        if(this.physicalUpdating)return;
        this.physicalUpdating=true;
        try{
            let remaining=Math.min(dt,10),current=spline;
            for(let i=0;i<16&&remaining>1e-8&&this.playing;i++){
                const unused=this.advancePhysicalLeg(current,remaining);
                if(typeof unused!=='number'||!Number.isFinite(unused)||unused<=1e-8||unused>=remaining)return;
                const next=this.source();
                if(!next||!this.playing||!this.enablePhysicalMotion||this._trafficWait)return;
                current=next;remaining=unused;
            }
        }finally{this.physicalUpdating=false;}
    }
    private advancePhysicalLeg(spline:SplineContainer,dt:number):number|void{
        try{
            const error=this.physicalConfigurationError(spline);
            if(error)throw Error(error);
            if(this._trafficWait){this.retryPhysicalJunction(spline);return;}
            const target=this.target||this.node,parent=target.parent,dir=this._travelDirection;
            const sourceArc=headwayWorldArc(spline),from=this.currentProgress,epoch=this.physicalEpoch;
            const old=this.physicalContext;
            const same=old?.spline===spline&&old.target===target&&old.parent===parent&&
                old.sourceArc===sourceArc&&old.progress===from&&old.direction===dir;
            const arc=old?.sourceArc===sourceArc?old.arc:compileTrafficWorldArc(sourceArc);
            const onCenterline=(p:number)=>{
                const expected=spline.evaluateWorldPosition(p),actual=target.worldPosition;
                const error=Math.hypot(expected.x-actual.x,expected.y-actual.y,expected.z-actual.z);
                return Number.isFinite(error)&&error<=1e-5;
            };
            if(!onCenterline(from))throw Error('Physical Motion Target is off the centerline; seek or restart to resynchronize.');
            const junctionMode=this.junctionMode,capacity=this.enableTrafficCapacity,priority=this.trafficPriority,
                rolling=this.physicalRollingJunctions;
            const routeSettings=[this.routeDestination,this.routeDestinationProgress,this.stopOnRouteArrival,
                this._routeArrivalDirection,this.routeTransferPenalty,this.routeCostSpace,this.routeMaxWorldGap];
            const sameRoute=()=>routeSettings.every((v,i)=>v===[this.routeDestination,this.routeDestinationProgress,
                this.stopOnRouteArrival,this._routeArrivalDirection,this.routeTransferPenalty,this.routeCostSpace,this.routeMaxWorldGap][i]);
            if(junctionMode===JunctionMode.ShortestRoute&&this.routeArrived){
                this.playing=false;this.resetPhysicalMotion();return;
            }
            const goal=this.pendingRouteArrival(spline);
            if(goal!==null&&goal===from){
                this.resetPhysicalMotion();this.notifyRouteArrival(spline,goal,dir);return;
            }
            const junction=this.physicalNextJunction(spline,from,dir);
            const deferredChoice=junctionMode===JunctionMode.Manual||junctionMode===JunctionMode.RoundRobin;
            const destination=junction&&!deferredChoice?this.physicalExit(junction,spline,dir):null;
            const arrival=goal!==null&&dir*(goal-from)>=0&&(!junction||dir*(goal-junction.progress)<=0)?goal:null;
            // A goal on the current leg wins over a junction forecast.
            const rollingClearance=arrival===null&&junction&&destination?this.physicalRollingClearance(junction,spline,dir,destination):0;
            const span=trafficArcSpan(arc,from,dir,arrival??junction?.progress),headway=this.enableHeadway,lane=this.currentLaneId,gap=this.headwayWorldGap;
            const peek=(p:number)=>headway?splineHeadwayRegistry.peek(this,spline,p,dir,sourceArc,false,gap,lane):null;
            const proximity=this.enableProximityAvoidance,radius=this.proximityRadius,
                initialBounds=proximity?this.proximityBounds():undefined,
                initialShape=proximity?this.physicalPrimitive(initialBounds):null,
                safetyGap=this.proximitySafetyGap,samples=this.proximitySweepSamples,
                predict=this.proximityPredictAgents,horizon=this.proximityPredictionHorizon,
                predictAcceleration=this.proximityPredictAcceleration,predictRotation=this.proximityPredictRotationEnvelope,
                useBounds=this.proximityUseColliderBounds,collider=this.proximityCollider,
                alignBounds=this.alignToSpline,effectiveRadius=proximity?this.physicalProximityRadius(initialBounds,initialShape):0,
                boxSweep=this.proximityUseBoxObb,capsuleSweep=this.proximityUseCapsule,
                primitiveWitness=initialShape?.witness??null;
            const rotatingShape=proximity&&alignBounds&&(boxSweep||capsuleSweep);
            const rotationSettings=()=>[this.upMode,this.upReference,this.forwardAxis,this.orient2D,
                this.orient2DAngleOffset,this.rotationOffset.x,this.rotationOffset.y,this.rotationOffset.z];
            const alignmentContext=rotationSettings();
            let expectedRotation=rotatingShape?this.normalizedMotionQuaternion(target.worldRotation):null;
            const sameAlignment=()=>{
                if(!rotatingShape)return true;
                const now=this.normalizedMotionQuaternion(target.worldRotation);
                return !!now&&!!expectedRotation&&
                    Math.abs(now.reduce((sum,x,i)=>sum+x*expectedRotation![i],0))>=1-1e-10&&
                    alignmentContext.every((v,i)=>v===rotationSettings()[i]);
            };
            const sameBounds=()=>{
                if(!useBounds)return true;
                try{
                    const report=this.proximityBounds(),shape=this.physicalPrimitive(report);
                    const next=shape?.witness??null;
                    const same=next===null?primitiveWitness===null:!!primitiveWitness&&
                        next.length===primitiveWitness.length&&next.every((x,i)=>
                            Math.abs(x-primitiveWitness[i])<=1e-7*Math.max(1,Math.abs(primitiveWitness[i])));
                    return same&&report.valid&&this.alignToSpline===alignBounds&&
                        Math.abs(this.physicalProximityRadius(report,shape)-effectiveRadius)<=1e-7*Math.max(1,effectiveRadius);
                }catch{return false;}
            };
            const sameProximity=()=>this.enableProximityAvoidance===proximity&&(!proximity||(
                this.proximityUseColliderBounds===useBounds&&this.proximityCollider===collider&&sameBounds()&&
                this.proximityUseBoxObb===boxSweep&&this.proximityUseCapsule===capsuleSweep&&
                this.proximityRadius===radius&&this.proximitySafetyGap===safetyGap&&
                this.proximitySweepSamples===samples&&this.proximityPredictAgents===predict&&
                this.proximityPredictAcceleration===predictAcceleration&&this.proximityPredictRotationEnvelope===predictRotation&&
                (!predict||this.proximityPredictionHorizon===horizon)));
            const scan=(leg:TrafficArcSpan)=>this.physicalProximityForecast(spline,leg);
            const initial=peek(from),forecast=scan(span);
            // A fully surveyed clear source leg may borrow ONLY the
            // separately surveyed rolling destination envelope. A source
            // obstacle or budget boundary never grants that extra distance.
            const sourceClearance=forecast&&forecast.reason!=='clear'?forecast.availableDistance:Infinity;
            const stopDistance=Math.min(1e7,span.availableDistance+rollingClearance,
                initial?.availableWorldDistance??Infinity,sourceClearance);
            const targetSpeed=Math.min(1000,this.speed*followerControllerRate(this)),acceleration=this.physicalAcceleration,
                deceleration=this.physicalDeceleration;
            const plan=planTrafficMotion({speed:same?this.physicalSpeed:0,targetSpeed,acceleration,deceleration,
                seconds:Math.min(10,dt),stopDistance});
            // A headway stop is NOT the spline endpoint. Preserve the exact
            // endpoint only when it was the actual planned stop boundary.
            const next=plan.distance>=span.availableDistance?span.boundary:
                span.progressAtTravel(plan.distance);
            const valid=()=>this.playing&&this.enablePhysicalMotion&&this.physicalEpoch===epoch&&
                this.source()===spline&&(this.target||this.node)===target&&target.parent===parent&&
                this._travelDirection===dir&&this.junctionMode===junctionMode&&this.enableTrafficCapacity===capacity&&this.trafficPriority===priority&&this.physicalRollingJunctions===rolling&&
                sameRoute()&&this.samePhysicalJunction(junction,this.physicalNextJunction(spline,from,dir))&&this.enableHeadway===headway&&(!headway||(this.currentLaneId===lane&&this.headwayWorldGap===gap))&&
                sameProximity()&&sameAlignment()&&
                this.physicalAcceleration===acceleration&&this.physicalDeceleration===deceleration&&
                Math.min(1000,this.speed*followerControllerRate(this))===targetSpeed&&
                !this.physicalConfigurationError(spline)&&headwayWorldArc(spline)===sourceArc;
            const materialize=(p:number)=>{
                // No unsolicited rotation at a held progress. The physical
                // admission applies only to movement, not explicit seeks.
                if(rotatingShape&&p===this.currentProgress)return;
                if(rotatingShape)expectedRotation=this.normalizedMotionQuaternion(
                    this.alignedWorldRotation(spline,p,0,dir));
                this._raw=this.rawAtProgress(p,spline);this.elapsed=this._raw*this.getDuration();
                this.apply(this._raw);this.syncSpatialTraffic();
            };
            // Deliver ordinary markers in travel order. A FirstOther
            // transfer is separately admitted only at the actual stop.
            // Re-entrant seek/pause/restart/config edits discard the suffix.
            // A callback can move a registered leader after the initial
            // forecast. Recheck every prefix against the current registry,
            // without applying the legacy soft-brake multiplier a second time.
            const admit=(desired:number):number=>{
                const current=this.currentProgress,leg=trafficArcSpan(arc,current,dir,desired);
                const available=Math.min(leg.availableDistance,
                    peek(current)?.availableWorldDistance??Infinity,scan(leg)?.availableDistance??Infinity);
                const allowed=available<leg.availableDistance?leg.progressAtTravel(available):desired;
                return rotatingShape&&allowed!==current&&this.physicalAlignedAdmission(spline,allowed,dir).limited?
                    current:allowed;
            };
            let final=next,interrupted=false;
            for(const hit of this.crossings(spline,from,next,dir)){
                // Legacy crossing tolerance may include a marker just beyond
                // our exact admitted prefix. Never materialize that marker.
                if(dir*(hit.progress-next)>0||dir*(hit.progress-this.currentProgress)<0)continue;
                if(!valid()||!onCenterline(this.currentProgress)){this.resetPhysicalMotion();return;}
                const allowed=admit(hit.progress);
                if(allowed!==hit.progress){final=allowed;interrupted=true;break;}
                materialize(hit.progress);
                const raw=this._raw,e=hit.payload;
                if(!valid()){this.resetPhysicalMotion();return;}
                if(e.kind==='trigger')e.trigger!.fire(this,dir);
                else if(e.kind==='track')e.track!.dispatchCrossing(e.marker!,this,spline,dir,'traversal');
                else if(e.junction&&e.entry!==undefined){
                    // The planned junction Reach is delivered after motion
                    // commit, including exact tiny steps below crossing EPS.
                    if(!junction||e.junction!==junction.junction||e.entry!==junction.entryIndex){
                        this._requestedExit=-1;e.junction.reaches(this,e.entry,dir);this._requestedExit=-1;
                    }
                }
                if(!valid()||this._raw!==raw||!onCenterline(this.currentProgress)){this.resetPhysicalMotion();return;}
            }
            if(!valid()||!onCenterline(this.currentProgress)){this.resetPhysicalMotion();return;}
            const allowed=admit(final);
            if(allowed!==final){final=allowed;interrupted=true;}
            materialize(final);
            if(!valid()||this.currentProgress!==final||!onCenterline(final)){this.resetPhysicalMotion();return;}
            const actualDistance=Math.min(plan.distance,span.distanceTo(final));
            const committed=interrupted?reconcileTrafficMotion(plan,actualDistance):null;
            this.physicalError='';
            this.physicalSpeed=committed?0:sampleTrafficMotionPrefix(plan,actualDistance).speed;
            this.physicalEmergency=committed?committed.emergencyStop||committed.endSpeed>1e-7:actualDistance===plan.distance&&plan.emergencyStop;
            this.physicalContext={spline,target,parent,sourceArc,arc,progress:final,direction:dir};
            const remaining=peek(final);
            if(remaining){
                // A leader may already overlap due to its own movement or a
                // teleport. Hold; this is not a penetration-resolution solver.
                const blocked=remaining.availableWorldDistance!==null&&remaining.availableWorldDistance<=1e-8;
                if(blocked&&this.physicalSpeed>1e-7){this.physicalSpeed=0;this.physicalEmergency=true;}
                this.headwayStatus(blocked,spline,remaining.leader,remaining.nearestWorldGap);
            }
            if(!valid()||this.currentProgress!==final||!onCenterline(final)){this.resetPhysicalMotion();return;}
            if(proximity){
                const after=scan(trafficArcSpan(arc,final,dir,span.boundary));
                const blocked=after?.reason==='obstacle'&&after.availableDistance<=1e-8;
                const exhausted=after?.reason==='budget'&&after.availableDistance<=1e-8;
                if((blocked||exhausted)&&this.physicalSpeed>1e-7){this.physicalSpeed=0;this.physicalEmergency=true;}
                // The forecast distance is along the path, not the existing
                // event's Euclidean nearestWorldDistance contract.
                this.proximityStatus(blocked,spline,after?.obstacle??null,null);
            }
            if(!valid()||this.currentProgress!==final||!onCenterline(final)){this.resetPhysicalMotion();return;}
            if(arrival!==null&&final===arrival){
                // Route arrival wins over a coincident junction. Deliver
                // the boundary event as well only for a true spline endpoint.
                this.resetPhysicalMotion();
                if(final===(dir===1?1:0)){
                    this.playing=false;this.reachedBoundary(dir);
                    if(this.physicalEpoch!==epoch+1||!sameRoute()||this.source()!==spline||
                        this.currentProgress!==final)return;
                }
                this.notifyRouteArrival(spline,arrival,dir);
                return;
            }
            if(junction&&final===junction.progress){
                if(deferredChoice){
                    // Stop before selecting an exit. The forecast never
                    // advances RoundRobin, calls Reach or touches the FIFO.
                    this.resetPhysicalMotion();
                    const reachedEpoch=this.physicalEpoch,raw=this._raw;
                    let requested=-1;
                    this._requestedExit=-1;
                    try{
                        junction.junction.reaches(this,junction.entryIndex,dir);
                        requested=this._requestedExit;
                    }finally{this._requestedExit=-1;}
                    // resetPhysicalMotion advances the epoch, so validate
                    // the original plan context with its new expected epoch.
                    if(!this.playing||!this.enablePhysicalMotion||this.physicalEpoch!==reachedEpoch||
                        this.source()!==spline||(this.target||this.node)!==target||target.parent!==parent||
                        this._raw!==raw||this.currentProgress!==final||this._travelDirection!==dir||
                        this.junctionMode!==junctionMode||!this.enableTrafficCapacity||!sameProximity()||
                        this.physicalConfigurationError(spline)||headwayWorldArc(spline)!==sourceArc||
                        !onCenterline(final))return;
                    const entry=junction.junction.connections[junction.entryIndex];
                    if(!junction.junction.enabled||!SplineJunction.active.has(junction.junction)||
                        entry?.spline!==spline||entry.getProgress()!==final)
                        throw Error('Physical deferred-choice reached entry changed; seek or restart.');
                    // RoundRobin advances exactly once at the actual marker,
                    // after callback validation. Retry uses the chosen index,
                    // not the shared cursor; Manual requests are ignored here.
                    const chosen=junctionMode===JunctionMode.RoundRobin?
                        junction.junction.pick(junction.entryIndex,'roundRobin'):
                        requested>=0?junction.junction.pick(junction.entryIndex,requested):null;
                    // No valid choice means pass this marker from rest next
                    // tick. Never reserve the forecast witness by accident.
                    if(!chosen)return;
                    this._trafficWait={junction:junction.junction,entryIndex:junction.entryIndex,
                        exitIndex:chosen.index,link:chosen.link,source:spline,progress:final,
                        direction:dir,physicalManual:junctionMode===JunctionMode.Manual,
                        physicalRoundRobin:junctionMode===JunctionMode.RoundRobin};
                    this.retryPhysicalJunction(spline);
                    if(this._trafficWait)this.node.emit('spline-traffic-blocked',{
                        follower:this,junction:junction.junction,entryIndex:junction.entryIndex,
                        exitIndex:chosen.index,progress:final,capacity:chosen.link.maxFollowers,
                        trafficSignal:chosen.link.trafficSignal,trafficPriority:this.trafficPriority,
                        queuePosition:this.trafficQueuePosition,
                    });
                    return;
                }
                // Revalidate the destination immediately before any gate
                // mutation. Reach callbacks may change signal/capacity.
                const arrivalSpeed=this.physicalSpeed;
                this.physicalSpeed=0;
                this._trafficWait={junction:junction.junction,entryIndex:junction.entryIndex,exitIndex:junction.exitIndex,
                    link:junction.link,source:spline,progress:final,direction:dir,
                    physicalRoute:junctionMode===JunctionMode.ShortestRoute};
                this._requestedExit=-1;
                junction.junction.reaches(this,junction.entryIndex,dir);
                this._requestedExit=-1;
                if(!valid()||!this._trafficWait)return;
                const carried=this.retryPhysicalJunction(spline,arrivalSpeed);
                if(this._trafficWait)this.node.emit('spline-traffic-blocked',{
                    follower:this,junction:junction.junction,entryIndex:junction.entryIndex,exitIndex:junction.exitIndex,
                    progress:final,capacity:junction.link.maxFollowers,trafficSignal:junction.link.trafficSignal,
                    trafficPriority:this.trafficPriority,queuePosition:this.trafficQueuePosition,
                });
                if(carried&&!interrupted){
                    const used=sampleTrafficMotionPrefix(plan,actualDistance).seconds;
                    // Only positive consumed time can continue the bounded
                    // loop; zero-distance seam cycles must stop here.
                    if(used>1e-8&&used<=dt)return Math.max(0,dt-used);
                }
                return;
            }
            if(final===span.boundary){
                // Complete once; a callback may explicitly restart playback.
                this.playing=false;this.resetPhysicalMotion();this.reachedBoundary(dir);
            }
        }catch(error){
            // Keep the wait identity for explicit correction/seek, but
            // remove its FIFO request when an invalid context pauses.
            if(this._trafficWait)splineTrafficGate.cancelWait(this);
            this.pause();this.physicalError=String(error);
        }
    }
    /** Profile playback uses real elapsed time. The traversal loop splits at
     * zone entries/exits, junctions and end/reversal boundaries before resampling. */
    private advanceSpeedProfile(dt:number,laneLegs?:LaneSweepLeg[]):void{
        try{
            this.advance(Math.min(dt,64/30),1,true,laneLegs);
            if(!this.playing||this.isWaitingForTraffic||this.isHeadwayBlocked||this.isProximityBlocked)
                this.profileRate=0;
            this.profileError='';
        }catch(error){this.pause();this.profileError=String(error);}
    }
    /** Preview never dispatches gameplay events and never follows junctions. */
    public previewAt(t:number):boolean {
        const spline=this.source();
        if(!spline||spline.count<2)return false;
        const target=this.target||this.node;
        if(target===spline.node)return false;
        if(EDITOR_NOT_IN_PREVIEW){
            if(this._previewNode&&this._previewNode!==target)this.restorePreview();
            if(!this._previewNode){
                this._previewNode=target;
                this._previewPosition=target.worldPosition.clone();
                this._previewRotation=target.worldRotation.clone();
            }
        }
        this.apply(clamp01(t));
        this._previewKey=this.previewKey(spline);
        return true;
    }
    /** Preview at an absolute distance. Does not fire gameplay events or change saved preview settings. */
    public previewAtDistance(distance:number):boolean {
        const spline=this.source();return !!spline&&this.previewAt(this.rawAtProgress(toNormalizedDistance(spline,SplinePositionMode.Distance,0,distance),spline));
    }
    /** Preview at geometric Bezier t. */
    public previewAtT(t:number):boolean {
        const spline=this.source();return !!spline&&this.previewAt(this.rawAtProgress(toNormalizedDistance(spline,SplinePositionMode.SplineT,t,0),spline));
    }
    public restorePreview():void {
        if(this._previewNode&&this._previewNode.isValid){
            if(this._previewPosition)this._previewNode.setWorldPosition(this._previewPosition);
            if(this._previewRotation)this._previewNode.setWorldRotation(this._previewRotation);
        }
        this._previewNode=null;this._previewPosition=null;this._previewRotation=null;this._previewKey='';
    }
    private ease(t:number):number {return easing(t,this.easing);}

    /** Ordered crossings in the interval [from, to]; trigger first if co-located
     * with junction. The event loop recomputes remaining time after switching.
     */
    private crossings(spline:SplineContainer,from:number,to:number,dir:Direction):Crossing<{
        kind:'trigger'|'track'|'junction';trigger?:SplineTrigger;track?:SplineEventTrack;marker?:TrackCrossing;junction?:SplineJunction;entry?:number
    }>[] {
        const hits:Crossing<{kind:'trigger'|'track'|'junction';trigger?:SplineTrigger;track?:SplineEventTrack;marker?:TrackCrossing;junction?:SplineJunction;entry?:number}>[]=[];
        for(const marker of SplineTrigger.active){
            if(marker.enabled&&marker.getSpline()===spline&&crosses(from,to,marker.getProgress(),dir))
                hits.push({progress:marker.getProgress(),priority:0,payload:{kind:'trigger',trigger:marker}});
        }
        for(const track of SplineEventTrack.active){
            for(const marker of track.collect(spline,from,to,dir))
                hits.push({progress:marker.progress,priority:0,payload:{kind:'track',track,marker}});
        }
        for(const junction of SplineJunction.active){
            if(!junction.enabled)continue;
            for(const e of junction.entries())if(e.link.spline===spline&&crosses(from,to,e.link.getProgress(),dir))
                hits.push({progress:e.link.getProgress(),priority:1,payload:{kind:'junction',junction,entry:e.index}});
        }
        return orderCrossings(hits,dir);
    }
    /** Called by explicit seek(check events), never initiates a route switch. */
    private deliverEvents(spline:SplineContainer,from:number,to:number,dir:Direction):void {
        for(const hit of this.crossings(spline,from,to,dir)){
            const e=hit.payload;
            if(e.kind==='trigger')e.trigger!.fire(this,dir);
            else if(e.kind==='track')e.track!.dispatchCrossing(e.marker!,this,spline,dir,'seek');
            else if(e.junction&&e.entry!==undefined){e.junction.reaches(this,e.entry,dir);this._requestedExit=-1;}
        }
    }
    /** Entry reasons are opt-in, not artificial crossings. Materialize the
     * entry transform only when there are matching markers. */
    private deliverTrackEntry(spline:SplineContainer,progress:number,dir:Direction,reason:TrackEntryReason):void{
        if(EDITOR_NOT_IN_PREVIEW)return;
        const hits:{track:SplineEventTrack;hit:TrackCrossing}[]=[];
        for(const track of SplineEventTrack.active)
            for(const hit of track.collectEntry(spline,progress,dir,reason))hits.push({track,hit});
        if(!hits.length)return;
        this.apply(this._raw);this.syncSpatialTraffic();
        const revision=this.laneChangeRevision;
        for(const item of hits){
            if(this.source()!==spline||this.laneChangeRevision!==revision||this._travelDirection!==dir)break;
            item.track.dispatchCrossing(item.hit,this,spline,dir,reason);
        }
    }
    private wrapLoop(dir:Direction):void{
        this.resetJunctionBlend();this._raw=dir===1?0:1;
        const s=this.source();if(s)this.deliverTrackEntry(s,dir===1?0:1,dir,'loop-entry');
    }
    private reachedBoundary(dir:Direction):void{
        const spline=this.source();if(!spline)return;
        const payload:SplineBoundaryEvent={follower:this,target:this.target||this.node,spline,progress:dir===1?1:0,direction:dir};
        if(dir===1){EventHandler.emitEvents(this.onEndReached,payload);this._endReachedCallbacks.emit(payload);this.node.emit('spline-end',payload);}
        else {EventHandler.emitEvents(this.onBeginningReached,payload);this._beginningReachedCallbacks.emit(payload);this.node.emit('spline-beginning',payload);}
    }
    /** Time-preserving traversal across multiple markers, loop seams and junctions.
     * Safety budget prevents infinite route cycles with coincident junction positions.
     */
    /** Constrained legacy traversal may begin/retry at an exact junction
     * entry after the old wait was canceled. Normal crossing tests exclude
     * their starting point. Admit only the planner's first actual switch;
     * never synthesize a trigger crossing or advance manual/RoundRobin. */
    private tryConstrainedEntrySwitch(spline:SplineContainer):boolean{
        const direction=this._routeArrivalDirection,goal=this.routeDestination,progress=this.routeDestinationProgress;
        if((direction===null&&!this.usesLaneRoute())||!goal||this.junctionMode!==JunctionMode.ShortestRoute||this._trafficWait)return false;
        const from=this.currentProgress,dir=this._travelDirection,raw=this._raw,stop=this.stopOnRouteArrival;
        const route=this.planRouteTo(goal,progress,direction??undefined),step=route?.steps[0];
        if(!step||step.kind!=='switch'||step.fromSplineId!==spline.node.uuid||Math.abs(step.fromProgress-from)>1e-8)return false;
        const junction=route!.junctions.get(step.junctionId);
        const entry=junction?.connections[step.entryIndex];
        if(!junction||!entry||entry.spline!==spline||Math.abs(entry.getProgress()-from)>1e-8||
           !junction.enabled||!SplineJunction.active.has(junction)){
            this.stopConstrainedRoute('Direction-constrained junction entry is no longer valid.');return true;
        }
        // A fresh command at the marker is a new reach attempt. Retries
        // of an existing FIFO wait still go through retryTrafficWait only.
        this.apply(raw);this.syncSpatialTraffic();
        const revision=this.laneChangeRevision;
        this._requestedExit=-1;
        try{junction.reaches(this,step.entryIndex,dir);}finally{this._requestedExit=-1;}
        const same=()=>this.playing&&this.enabled&&this.source()===spline&&this._raw===raw&&
            this._travelDirection===dir&&this.laneChangeRevision===revision&&
            this.junctionMode===JunctionMode.ShortestRoute&&this.routeDestination===goal&&
            this.routeDestinationProgress===progress&&this._routeArrivalDirection===direction&&this.stopOnRouteArrival===stop;
        if(!same())return true;
        // Reach handlers may edit topology or signals. Replan before any
        // reservation. Do not silently substitute a different junction.
        const selected=nextShortestJunctionExit(junction,step.entryIndex,spline,from,dir,goal,progress,{
            ...this.laneRouteOptions(),goalDirection:direction??undefined,transferPenalty:this.routeTransferPenalty,
            costSpace:this.routeCostSpace===RouteCostSpace.World?'world':'local',
            ...(this.routeMaxWorldGap>0?{maxWorldGap:this.routeMaxWorldGap}:{})
        });
        let destination=selected===null?null:junction.pick(step.entryIndex,selected);
        if(!destination?.link.spline||junction.connections[step.entryIndex]!==entry||
           !junction.enabled||!SplineJunction.active.has(junction)||entry.spline!==spline||
           Math.abs(entry.getProgress()-from)>1e-8){
            this.stopConstrainedRoute('Direction-constrained junction entry changed during reach.');return true;
        }
        const alternate=this.alternateTrafficExit(junction,step.entryIndex,spline,from,dir,destination);
        if(alternate){
            destination=alternate;
            this.node.emit('spline-traffic-rerouted',{follower:this,junction,entryIndex:step.entryIndex,
                exitIndex:destination.index,progress:from});
            if(!same())return true;
        }
        const admission=this.admitJunctionTransfer(junction,step.entryIndex,destination,spline,from);
        if(!admission){
            this._trafficWait={junction,entryIndex:step.entryIndex,exitIndex:destination.index,
                link:destination.link,source:spline,progress:from,direction:dir,laneTransfer:!!this.laneTransition||(junction.enableLaneMapping&&this.enableLanePlacement),
                ...(junction.enableLaneMapping&&this.enableLanePlacement?{mappedWitness:{entry:junction.connections[step.entryIndex],
                    exitSpline:destination.link.spline!,exitProgress:destination.link.getProgress()}}:{})};
            this.node.emit('spline-traffic-blocked',{follower:this,junction,entryIndex:step.entryIndex,
                exitIndex:destination.index,progress:from,capacity:destination.link.maxFollowers,
                trafficSignal:destination.link.trafficSignal,trafficPriority:this.trafficPriority,
                queuePosition:this.trafficQueuePosition});
        }else this.commitJunctionSwitch(junction,step.entryIndex,destination,dir,spline,from,false,admission.mapping);
        return true;
    }
    private advance(dt:number,rate=1,profilePlayback=false,laneLegs?:LaneSweepLeg[]):void {
        let remaining=Math.max(0,dt);
        let iterations=0;
        while(remaining>1e-8&&this.playing&&iterations++<512){
            const spline=this.source();if(!spline||spline.count<2)break;
            if(!this.validateConstrainedRoute(spline))break;
            if(!this.enableTrafficCapacity&&this.trafficReservation)
                splineTrafficGate.release(this);
            if(this._trafficWait){
                const waiting=this.retryTrafficWait();
                if(waiting){this.apply(this._raw);break;}
                if(this.source()!==spline)continue; // admitted transfer
            }
            // Arrivals at the spawn/seek/switch position must fire once without
            // requiring a movement that crosses the same normalized marker.
            const immediate=this.pendingRouteArrival(spline);
            if(immediate!==null&&Math.abs(this.currentProgress-immediate)<=1e-8){
                this.apply(this._raw);
                this.notifyRouteArrival(spline,immediate,this._travelDirection);
                if(!this.playing)break;
            }
            if(this.tryConstrainedEntrySwitch(spline)){
                if(this._trafficWait||!this.playing)break;
                continue;
            }
            const duration=this.getDuration();
            const dir=this._travelDirection;
            const boundary=dir===1?1:0;
            const toBoundary=Math.abs(boundary-this._raw);
            if(toBoundary<=(profilePlayback?1e-10:1e-8)){
                this.reachedBoundary(dir);
                if(this.loopMode===LoopMode.Once){this.playing=false;break;}
                if(this.loopMode===LoopMode.PingPong)this._travelDirection=dir===1?-1:1;
                else this.wrapLoop(dir);
                continue;
            }
            // Legacy playback receives scaled time. Profile playback instead
            // budgets real time and inverts the ramp only for distance consumed.
            let budget=remaining,zoneRaw:number|null=null;
            let consume=(scaled:number)=>{remaining=Math.max(0,remaining-scaled);};
            if(profilePlayback){
                const profile=this.speedProfile;
                const base=Math.max(.01,this.readModifier(this.currentProgress)?.speed||1)*followerControllerRate(this);
                if(profile?.appliesTo(spline)){
                    const seconds=Math.min(remaining,1/30);
                    const arc=profile.zoneLookaheadDistance>0&&profile.zones?.length?headwayWorldArc(spline):null;
                    const sample=profile.samplePlayback(this.currentProgress,!!spline.closed,base,dir,
                        this.loopMode===LoopMode.Loop,arc,{raw:this._raw,map:p=>this.rawAtProgress(p,spline)});
                    zoneRaw=sample.nextRaw;
                    const limit=Math.min(sample.limit,sample.approachLimit);
                    const target=Math.min(10000,base*sample.multiplier,limit);
                    const initial=Math.min(this.profileRate,limit);
                    const acceleration=profile.acceleration,deceleration=profile.deceleration;
                    const ramp=rampPlaybackRate(initial,target,seconds,acceleration,deceleration);
                    rate=Math.max(1e-10,ramp.average);
                    budget=seconds*ramp.average;
                    consume=(scaled:number)=>{
                        const used=playbackRampTime(initial,target,seconds,acceleration,deceleration,scaled);
                        remaining=Math.max(0,remaining-used);
                        if(this.playing)this.profileRate=used>0?
                            rampPlaybackRate(initial,target,used,acceleration,deceleration).end:initial;
                    };
                }else{
                    this.profileRate=0;rate=base;budget=remaining*base;
                    consume=(scaled:number)=>{remaining=Math.max(0,remaining-scaled/base);};
                }
            }
            const zoneStep=zoneRaw===null?Infinity:Math.abs(zoneRaw-this._raw);
            let step=Math.min(toBoundary,budget/duration,zoneStep);
            if(step<=1e-10)break;
            let next=zoneRaw!==null&&step===zoneStep?zoneRaw:clamp01(this._raw+dir*step);
            const from=this.progressAtRaw(this._raw,spline);
            let to=this.progressAtRaw(next,spline);
            let headwayLimited=false;
            if(this.enableHeadway&&Number.isFinite(this.headwayWorldGap)&&
               this.headwayWorldGap>=0&&Number.isFinite(this.headwayBrakeDistance)&&
               this.headwayBrakeDistance>=0){
                const id=this.currentLaneId,arc=headwayWorldArc(spline);
                const lane=Number.isInteger(id)&&id>=0&&id<=31?id:0;
                let report=splineHeadwayRegistry.limit(this,spline,from,to,dir,arc,!!spline.closed,
                    this.headwayWorldGap,this.headwayBrakeDistance,lane);
                if(this.laneTransition){
                    const other=splineHeadwayRegistry.limit(this,spline,from,to,dir,arc,!!spline.closed,
                        this.headwayWorldGap,this.headwayBrakeDistance,this.laneTransition.to);
                    if(dir*(other.progress-report.progress)<0)report=other;
                }
                headwayLimited=report.limited;
                this.headwayStatus(report.stopped,spline,report.leader,report.nearestWorldGap);
                if(headwayLimited){
                    next=this.rawAtProgress(report.progress,spline);
                    step=Math.min(step,Math.abs(next-this._raw));
                    to=this.progressAtRaw(next,spline);
                    if(step<=1e-10){this.apply(this._raw);break;}
                }
            }else if(this._headwayBlocked){
                this.headwayStatus(false,spline,null,null);
            }
            let proximityLimited=false;
            if(this.enableProximityAvoidance&&Number.isFinite(this.proximityRadius)&&
               this.proximityRadius>0&&this.proximityRadius<=100&&
               Number.isFinite(this.proximitySafetyGap)&&this.proximitySafetyGap>=0&&
               this.proximitySafetyGap<=100&&
               Number.isInteger(this.proximitySweepSamples)&&
               this.proximitySweepSamples>=2&&this.proximitySweepSamples<=64){
                const movement=to-from;
                const seconds=this.proximityPredictAgents&&
                    Number.isFinite(this.proximityPredictionHorizon)&&
                    this.proximityPredictionHorizon>=.01&&
                    this.proximityPredictionHorizon<=1?
                    Math.min(this.proximityPredictionHorizon,step*duration/rate):0;
                const report=splineProximityRegistry.limit(this,
                    ratio=>this.blendedWorldPosition(spline,from+movement*ratio),
                    this.proximityEffectiveRadius,this.proximitySafetyGap,
                    this.proximitySweepSamples,seconds,{
                        acceleration:this.proximityPredictAcceleration,
                        rotationEnvelope:this.proximityPredictRotationEnvelope,
                rotatingNarrowphase:this.proximityPredictRotatingNarrowphase,
                    });
                proximityLimited=report.limited;
                this.proximityStatus(report.stopped,spline,report.obstacle,
                    report.nearestWorldDistance);
                if(proximityLimited){
                    const safeProgress=from+movement*report.fraction;
                    next=this.rawAtProgress(safeProgress,spline);
                    step=Math.min(step,Math.abs(next-this._raw));
                    to=this.progressAtRaw(next,spline);
                    if(step<=1e-10){this.apply(this._raw);break;}
                }
            }else if(this._proximityBlocked){
                this.proximityStatus(false,spline,null,null);
            }
            const goal=this.pendingRouteArrival(spline);
            let arriving=false;
            if(goal!==null&&crosses(from,to,goal,dir)){
                const atRaw=this.rawAtProgress(goal,spline);
                const arrivalStep=Math.abs(atRaw-this._raw);
                if(arrivalStep<=step+1e-8&&dir*(atRaw-this._raw)>=-1e-8){
                    step=Math.min(step,arrivalStep);
                    next=atRaw;
                    to=goal;
                    arriving=true;
                }
            }
            if(arriving&&step<=1e-10){
                this.apply(this._raw);
                this.notifyRouteArrival(spline,goal!,dir);
                if(!this.playing)break;
                continue;
            }
            let jumped=false;
            for(const hit of this.crossings(spline,from,to,dir)){
                const e=hit.payload;
                if(e.kind==='trigger'){e.trigger!.fire(this,dir);continue;}
                if(e.kind==='track'){e.track!.dispatchCrossing(e.marker!,this,spline,dir,'traversal');continue;}
                if(!e.junction||e.entry===undefined)continue;
                const junction=e.junction;
                this._requestedExit=-1;
                junction.reaches(this,e.entry,dir);
                // At the configured destination, an On Reach event may fire
                // but must not switch onto another spline before On Arrived.
                if(arriving&&goal!==null&&Math.abs(hit.progress-goal)<=1e-8){
                    this._requestedExit=-1;
                    continue;
                }
                const requested=this._requestedExit;
                this._requestedExit=-1;
                let destination:null|{index:number;link:import('./SplineJunction').SplineJunctionLink}=null;
                // JunctionMode is authoritative. Previously an On Reach callback
                // could call requestJunctionExit() and switch even with Off set.
                // Manual requests are intentionally ignored in every other mode.
                switch(this.junctionMode){
                    case JunctionMode.Manual:
                        if(requested>=0)destination=junction.pick(e.entry,requested);
                        break;
                    case JunctionMode.FirstOther:
                        destination=junction.pick(e.entry,'first');
                        break;
                    case JunctionMode.RoundRobin:
                        destination=junction.pick(e.entry,'roundRobin');
                        break;
                    case JunctionMode.ShortestRoute:
                        if(this.routeDestination){
                            const exit=nextShortestJunctionExit(junction,e.entry,spline,
                                hit.progress,dir,this.routeDestination,this.routeDestinationProgress,{
                                    ...this.laneRouteOptions(),goalDirection:this._routeArrivalDirection??undefined,transferPenalty:this.routeTransferPenalty,
                                    costSpace:this.routeCostSpace===RouteCostSpace.World?'world':'local',
                                    ...(this.routeMaxWorldGap>0?{maxWorldGap:this.routeMaxWorldGap}:{})
                                });
                            if(exit!==null)destination=junction.pick(e.entry,exit);
                        }
                        break;
                    case JunctionMode.Off:
                    default:
                        break; // On Reach still fires, routing never occurs.
                }
                if(!destination?.link.spline)continue;
                const alternate=this.alternateTrafficExit(junction,e.entry,
                    spline,hit.progress,dir,destination);
                if(alternate){
                    destination=alternate;
                    this.node.emit('spline-traffic-rerouted',{
                        follower:this,junction,entryIndex:e.entry,
                        exitIndex:destination.index,progress:hit.progress,
                    });
                }
                const rawAtMarker=this.rawAtProgress(hit.progress,spline);
                const elapsed=Math.min(budget,Math.max(0,Math.abs(rawAtMarker-this._raw)*duration));
                consume(elapsed);
                const admission=this.admitJunctionTransfer(junction,e.entry,destination,spline,hit.progress);
                if(!admission){
                    // Hold exactly at the Junction marker; consume this frame's
                    // remaining time, then retry admission in the next frame.
                    this._trafficWait={junction,entryIndex:e.entry,
                        exitIndex:destination.index,link:destination.link,
                        source:spline,progress:hit.progress,direction:dir,laneTransfer:!!this.laneTransition||(junction.enableLaneMapping&&this.enableLanePlacement),
                        ...(junction.enableLaneMapping&&this.enableLanePlacement?{mappedWitness:{entry:junction.connections[e.entry],
                            exitSpline:destination.link.spline!,exitProgress:destination.link.getProgress()}}:{})};
                    this._raw=rawAtMarker;
                    this.elapsed=this._raw*duration;
                    this.syncSpatialTraffic();this.apply(this._raw);
                    this.node.emit('spline-traffic-blocked',{
                        follower:this,junction,entryIndex:e.entry,
                        exitIndex:destination.index,progress:hit.progress,
                        capacity:destination.link.maxFollowers,
                        trafficSignal:destination.link.trafficSignal,
                        trafficPriority:this.trafficPriority,
                        queuePosition:this.trafficQueuePosition,
                    });
                    remaining=0;
                }else{
                    this.commitJunctionSwitch(junction,e.entry,destination,dir,spline,hit.progress,false,admission.mapping);
                }
                jumped=true;
                break;
            }
            if(jumped)continue;
            const beforeConsume=remaining;
            consume(Math.min(budget,step*duration));
            if(laneLegs){
                const seconds=(beforeConsume-remaining)/(profilePlayback?1:rate);
                if(seconds>0)laneLegs.push({from,to,seconds});
            }
            if(headwayLimited||proximityLimited)remaining=0;
            this._raw=next;this.elapsed=this._raw*this.getDuration();
            this.syncSpatialTraffic();
            const reachedEnd=profilePlayback?next===boundary:toBoundary-step<=1e-8;
            if(reachedEnd)this.reachedBoundary(dir);
            if(arriving&&goal!==null){
                // Materialize the exact waypoint before calling gameplay hooks.
                this.apply(this._raw);
                this.notifyRouteArrival(spline,goal,dir);
                if(!this.playing)break;
            }
            if(reachedEnd){
                if(this.loopMode===LoopMode.Once){this.playing=false;break;}
                if(this.loopMode===LoopMode.PingPong)this._travelDirection=dir===1?-1:1;
                else this.wrapLoop(dir);
            }
        }
        this.apply(this._raw);this.syncSpatialTraffic();
    }
    private captureTargetLocalUp():void {
        const target=this.target||this.node;
        this._initialUpTarget=target;
        this._initialTargetWorldUp=Vec3.normalize(new Vec3(),
            Vec3.transformQuat(new Vec3(),new Vec3(0,1,0),target.worldRotation));
    }
    /** A stable target initial local up, or the live +Y of an independent Node.
     * An Up Reference pointing at the driven Target is ignored to prevent feedback. */
    private worldUpForAlignment():Vec3 {
        const target=this.target||this.node;
        const reference=this.upReference;
        if(reference&&reference!==target&&reference.isValid){
            return Vec3.normalize(new Vec3(),Vec3.transformQuat(new Vec3(),new Vec3(0,1,0),reference.worldRotation));
        }
        if(!this._initialTargetWorldUp||this._initialUpTarget!==target)this.captureTargetLocalUp();
        return this._initialTargetWorldUp!.clone();
    }
    /** Local correction aligns the selected object-forward axis with +Z. */
    private correction(out:Quat):Quat {
        switch(this.forwardAxis){
            case ForwardAxis.NegativeZ:return Quat.fromEuler(out,0,180,0);
            case ForwardAxis.PositiveX:return Quat.fromEuler(out,0,-90,0);
            case ForwardAxis.NegativeX:return Quat.fromEuler(out,0,90,0);
            case ForwardAxis.PositiveY:return Quat.fromEuler(out,90,0,0);
            case ForwardAxis.NegativeY:return Quat.fromEuler(out,-90,0,0);
            default:return Quat.fromEuler(out,0,0,0);
        }
    }
    private alignRotation(spline:SplineContainer,t:number):Quat {
        const rotation=spline.evaluateRotation(t);
        let worldRot=new Quat();
        Quat.multiply(worldRot,spline.node.worldRotation,rotation);
        if(this.upMode===SplineUpMode.World||this.upMode===SplineUpMode.TargetLocal){
            const tangent=spline.evaluateTangent(t);
            Vec3.transformQuat(tangent,tangent,spline.node.worldRotation);
            Vec3.normalize(tangent,tangent);
            let up=this.upMode===SplineUpMode.TargetLocal?this.worldUpForAlignment():new Vec3(0,1,0);
            const dot=up.x*tangent.x+up.y*tangent.y+up.z*tangent.z;
            // Avoid near-zero cross products for nearly parallel Up/Forward.
            if(Math.abs(dot)>0.999){
                up=spline.evaluateUp(t);
                Vec3.transformQuat(up,up,spline.node.worldRotation);
                Vec3.normalize(up,up);
            }
            const right=Vec3.cross(new Vec3(),up,tangent);
            Vec3.normalize(right,right);
            Vec3.cross(up,tangent,right);
            Vec3.normalize(up,up);
            worldRot=Quat.fromAxes(new Quat(),right,up,tangent);
        }
        if(this.forwardAxis!==ForwardAxis.PositiveZ){
            Quat.multiply(worldRot,worldRot,this.correction(new Quat()));
        }
        const o=this.rotationOffset;
        if(o.x!==0||o.y!==0||o.z!==0){
            Quat.multiply(worldRot,worldRot,Quat.fromEuler(new Quat(),o.x,o.y,o.z));
        }
        return worldRot;
    }

    /** Read-only eligibility diagnostic for a proposed normalized LOCAL
     * arc-progress span. No collision query, pose write, or authority to
     * narrow existing runtime clearance. Recheck on any context change. */
    public inspectFrozenFrameAlignment(fromProgress:number,toProgress:number,dir:Direction=this._travelDirection){
        const reject=(reason:string)=>Object.freeze({status:'unsupported' as const,reason});
        const spline=this.source(),target=this.target||this.node;
        const zero=(v:Vec3)=>v.x===0&&v.y===0&&v.z===0;
        if(!spline||spline.count<2||spline.closed||target===spline.node||
            spline.dimension!==SplineDimension.Space3D||!this.alignToSpline||
            this.upMode!==SplineUpMode.World||this.forwardAxis!==ForwardAxis.PositiveZ||
            !zero(this.rotationOffset)||!zero(this.splineOffset)||!zero(this.worldOffset)||
            this.modifiers||this.enableLanePlacement||this.enableLaneChange||this.laneTransition||
            this._junctionOffsetBlend||this.junctionMode!==JunctionMode.Off||
            this.enableTrafficCapacity||this.easing!==Easing.Linear)
            return reject('alignment-settings');
        if(!Number.isFinite(fromProgress)||fromProgress<0||fromProgress>1||
            !Number.isFinite(toProgress)||toProgress<0||toProgress>1||dir!==1&&dir!==-1)
            return reject('progress-range');
        const m=spline.node.worldMatrix,q=spline.node.worldRotation;
        const unitAxes=[new Vec3(1,0,0),new Vec3(0,1,0),new Vec3(0,0,1)];
        const nativeAxes=unitAxes.map(v=>Vec3.transformQuat(new Vec3(),v,q));
        const witness=inspectFixedUpWorldBasis(
            [m.m00,m.m04,m.m08,m.m01,m.m05,m.m09,m.m02,m.m06,m.m10],nativeAxes);
        if(witness.status!=='eligible')return reject(witness.status);
        const from=spline.evaluateByDistance(fromProgress),to=spline.evaluateByDistance(toProgress);
        if(from.segment!==to.segment)return reject('knot-transition');
        const bound=spline.boundSegmentFixedUpFrame(from.segment,witness.localUp,from.u,to.u,dir);
        // The continuous bound excludes tiny derivatives and the native
        // |up dot tangent| > .999 fallback (cross threshold .05).
        if(bound.status!=='bounded')return reject(bound.reason);
        let maxAxisError=0;
        const mid=(fromProgress+toProgress)/2;
        for(const p of [fromProgress,mid,toProgress]){
            const tangent=Vec3.transformQuat(new Vec3(),spline.evaluateTangent(p),q);
            const ideal=idealWorldUpAxes(tangent,dir);
            if(!ideal)return reject('native-up-fallback');
            const native=this.alignedWorldRotation(spline,p,0,dir);
            for(let i=0;i<3;i++){
                const v=Vec3.transformQuat(new Vec3(),unitAxes[i],native),expected=ideal[i];
                const error=Math.hypot(v.x-expected.x,v.y-expected.y,v.z-expected.z);
                if(!Number.isFinite(error)||error>1e-5)return reject('native-frame-mismatch');
                maxAxisError=Math.max(maxAxisError,error);
            }
        }
        // Samples are diagnostic witnesses only, not a continuous bound
        // on Cocos quaternion/transform implementation errors.
        return Object.freeze({status:'eligible' as const,model:'world-up-positive-z' as const,
            localUp:witness.localUp,segment:from.segment,fromU:from.u,toU:to.u,direction:dir,
            minUpCross:bound.minUpCross,maxAxisError,revision:spline.getRevision()});
    }

    /** Same-pose diagnostic witness for a proposed frozen-frame range.
     * Uses fresh native bounds, not the registry's last publication.
     * Only unit rigid Target/parent transforms are supported for this
     * preview. Revalidate before using a plan; no clearance authority. */
    public captureFrozenFrameGeometry(fromProgress:number,toProgress:number,dir:Direction=this._travelDirection){
        const reject=(reason:string)=>Object.freeze({status:'unsupported' as const,reason});
        try{
            const alignment=this.inspectFrozenFrameAlignment(fromProgress,toProgress,dir);
            if(alignment.status!=='eligible')return reject(alignment.reason);
            const spline=this.source()!,target=this.target||this.node;
            if(!this.enabled||!this.enablePhysicalMotion||!this.enableProximityAvoidance||
                !this.proximityUseColliderBounds||this.proximityUseBoxObb===this.proximityUseCapsule||
                target.isValid===false||target.activeInHierarchy===false)
                return reject('geometry-settings');
            const collider=this.proximityCollider||(typeof Collider==='function'?target.getComponent(Collider):null);
            if(!collider||!collider.enabled||collider.isValid===false||
                !collider.node||collider.node.activeInHierarchy===false||
                (this.proximityUseBoxObb&&(typeof BoxCollider!=='function'||!(collider instanceof BoxCollider)))||
                (this.proximityUseCapsule&&(typeof CapsuleCollider!=='function'||!(collider instanceof CapsuleCollider))))
                return reject('collider');
            const chain=(node:Node):Node[]|null=>{
                const nodes:Node[]=[];
                let n:Node|null=node;
                while(n){
                    if(nodes.length>=32||nodes.includes(n)||n.isValid===false||n.activeInHierarchy===false)return null;
                    nodes.push(n);n=n.parent;
                }
                return nodes;
            };
            const sourceChain=chain(spline.node),targetChain=chain(target),colliderChain=chain(collider.node);
            if(!sourceChain||!targetChain||!colliderChain||sourceChain.includes(target)||
                !colliderChain.includes(target))return reject('hierarchy');
            const rigid=(n:Node)=>{
                const m=n.worldMatrix,q=n.worldRotation;
                return inspectFixedUpWorldBasis([m.m00,m.m04,m.m08,m.m01,m.m05,m.m09,m.m02,m.m06,m.m10],
                    [new Vec3(1,0,0),new Vec3(0,1,0),new Vec3(0,0,1)].map(v=>Vec3.transformQuat(new Vec3(),v,q))).status==='eligible';
            };
            if(!rigid(target)||target.parent&&!rigid(target.parent))return reject('target-transform');
            const bounds=this.proximityBounds(),shape=this.physicalPrimitive(bounds);
            if(!bounds.valid||!shape)return reject('native-bounds');
            const q=target.worldRotation,p=shape.anchor;
            const expected=spline.evaluateWorldPosition(fromProgress);
            if(Math.hypot(p.x-expected.x,p.y-expected.y,p.z-expected.z)>1e-5)
                return reject('start-position');
            const pose=this.normalizedMotionQuaternion(q),
                expectedPose=this.normalizedMotionQuaternion(this.alignedWorldRotation(spline,fromProgress,0,dir));
            if(!pose||!expectedPose||!this.sameRotationWitness(pose,expectedPose))
                return reject('start-rotation');
            const localShape=snapshotTargetLocalPrimitive(shape.primitive,{position:p,rotation:q});
            const values:number[]=[fromProgress,toProgress,dir,this._travelDirection,
                this.proximitySafetyGap,bounds.radius,...shape.witness,p.x,p.y,p.z,...pose];
            // Include source and target transforms and the complete collider
            // ancestry by identity. Same-pose comparison is intentionally
            // exact: no tolerance is silently spent on changed geometry.
            const nodes=[...sourceChain,...targetChain,...colliderChain];
            for(const n of nodes){
                const m=n.worldMatrix;
                values.push(m.m00,m.m01,m.m02,m.m04,m.m05,m.m06,m.m08,m.m09,m.m10,m.m12,m.m13,m.m14);
            }
            const center=(typeof BoxCollider==='function'&&collider instanceof BoxCollider)||(typeof CapsuleCollider==='function'&&collider instanceof CapsuleCollider)?collider.center:null;
            if(!center)return reject('collider');
            values.push(center.x,center.y,center.z);
            if(typeof BoxCollider==='function'&&collider instanceof BoxCollider)values.push(collider.size.x,collider.size.y,collider.size.z);
            else if(typeof CapsuleCollider==='function'&&collider instanceof CapsuleCollider)values.push(collider.radius,collider.cylinderHeight,collider.direction);
            if(!values.every(Number.isFinite))return reject('numeric-range');
            return Object.freeze({status:'eligible' as const,alignment,localShape,
                owner:this,spline,target,collider,fromProgress,toProgress,direction:dir,
                nodes:Object.freeze(nodes),values:Object.freeze(values)});
        }catch{return reject('geometry-unavailable');}
    }
    /** Re-capture the exact same pose/context; an old snapshot is not
     * reusable after motion, callback edits, reparenting or source changes. */
    public isFrozenFrameGeometryCurrent(witness:ReturnType<SplineAnimate['captureFrozenFrameGeometry']>):boolean{
        if(!witness||witness.status!=='eligible'||witness.owner!==this)return false;
        const next=this.captureFrozenFrameGeometry(witness.fromProgress,witness.toProgress,witness.direction);
        return next.status==='eligible'&&next.spline===witness.spline&&next.target===witness.target&&
            next.collider===witness.collider&&next.alignment.revision===witness.alignment.revision&&
            next.nodes.length===witness.nodes.length&&next.nodes.every((n,i)=>n===witness.nodes[i])&&
            sameFrozenGeometryValues(next.values,witness.values);
    }

    /** Q2g4a read-only preparation for an explicitly proposed progress.
     * Models position-then-rotation writes as TWO synchronized phases.
     * Does not predict progress, publish a horizon, grant clearance or
     * change update(), playback, traffic, or the native pose. */
    public captureMovingMotionProposal(toProgress:number,seconds:number,modelAllowance:number,
        dir:Direction=this._travelDirection){
        const unavailable=(reason:string)=>Object.freeze({status:'unavailable' as const,reason,
            runtimeAuthority:'existing-admission' as const,nativeCertified:false as const});
        try{
            const fromProgress=this.currentProgress,spline=this.source();
            if(!Number.isFinite(seconds)||seconds<=0||seconds>1||
                !Number.isFinite(modelAllowance)||modelAllowance<=0||modelAllowance>100||
                !Number.isFinite(toProgress)||toProgress<0||toProgress>1||
                !Number.isFinite(fromProgress)||fromProgress<0||fromProgress>1||
                dir!==this._travelDirection||(dir!==1&&dir!==-1)||dir*(toProgress-fromProgress)<0)
                return unavailable('settings');
            if(EDITOR_NOT_IN_PREVIEW||!spline||this.physicalUpdating||
                !this.enablePhysicalMotion||this.method!==AnimateMethod.Speed||
                this.loopMode!==LoopMode.Once||this.enableHeadway||
                this.proximityPredictAgents||this.proximityPredictAcceleration||
                this.proximityPredictRotationEnvelope||this.proximityPredictRotatingNarrowphase||
                this.proximityUseMeshCollider||this.speedProfile&&this.speedProfile.enabled!==false)
                return unavailable('runtime-settings');
            const revision=splineProximityRegistry.staticRevision;
            const witness=this.captureFrozenFrameGeometry(fromProgress,toProgress,dir);
            if(witness.status!=='eligible')return unavailable(witness.reason);
            const shape=this.physicalPrimitive(),state=splineProximityRegistry.get(this);
            if(!shape||!state||state.bounds||state.mesh||
                state.position.x!==shape.anchor.x||state.position.y!==shape.anchor.y||
                state.position.z!==shape.anchor.z)return unavailable('registered-start');
            const registered:ProximityPrimitive|null=state.obb?{kind:'obb',box:state.obb}:
                state.capsule?{kind:'capsule',capsule:state.capsule}:null;
            if(!registered||!sameMovingPrimitiveSnapshot(shape.primitive,registered))
                return unavailable('registered-geometry');
            const q=witness.target.worldRotation,end=spline.evaluateWorldPosition(toProgress);
            const final=this.alignedWorldRotation(spline,toProgress,0,dir);
            const proposal=compileMovingRuntimeProposal(registered,
                {position:shape.anchor,rotation:q},{position:end,rotation:final},
                seconds,this.proximitySafetyGap,modelAllowance);
            if(splineProximityRegistry.staticRevision!==revision||
                this.currentProgress!==fromProgress||this._travelDirection!==dir||
                !this.isFrozenFrameGeometryCurrent(witness))return unavailable('stale-context');
            return Object.freeze({status:'prepared' as const,owner:this,witness,proposal,
                staticRevision:revision,fromProgress,toProgress,direction:dir,
                runtimeAuthority:'existing-admission' as const,nativeCertified:false as const});
        }catch{return unavailable('proposal-unavailable');}
    }
    /** Rebuild instead of trusting mutable engine objects or a caller's
     * old geometry. Exact revision, witness and phase model comparison.
     * Still a diagnostic only; does not authorize a pose write. */
    public isMovingMotionProposalCurrent(candidate:ReturnType<SplineAnimate['captureMovingMotionProposal']>):boolean{
        if(!candidate||candidate.status!=='prepared'||candidate.owner!==this||
            candidate.staticRevision!==splineProximityRegistry.staticRevision||
            !this.isFrozenFrameGeometryCurrent(candidate.witness))return false;
        const next=this.captureMovingMotionProposal(candidate.toProgress,candidate.proposal.seconds,
            candidate.proposal.modelAllowance,candidate.direction);
        return next.status==='prepared'&&next.staticRevision===candidate.staticRevision&&
            next.fromProgress===candidate.fromProgress&&next.witness.spline===candidate.witness.spline&&
            next.witness.target===candidate.witness.target&&next.witness.collider===candidate.witness.collider&&
            next.witness.alignment.revision===candidate.witness.alignment.revision&&
            sameFrozenGeometryValues(next.witness.values,candidate.witness.values)&&
            next.proposal.gap===candidate.proposal.gap&&
            next.proposal.phases.every((p,i)=>{
                const old=candidate.proposal.phases[i];
                return !!old&&p.kind===old.kind&&p.seconds===old.seconds&&
                    sameMovingPrimitiveSnapshot(p.shape,old.shape)&&
                    sameFrozenGeometryValues([p.motion.pivot.x,p.motion.pivot.y,p.motion.pivot.z,
                        p.motion.displacement.x,p.motion.displacement.y,p.motion.displacement.z,
                        p.motion.axis.x,p.motion.axis.y,p.motion.axis.z,p.motion.angle],
                    [old.motion.pivot.x,old.motion.pivot.y,old.motion.pivot.z,
                        old.motion.displacement.x,old.motion.displacement.y,old.motion.displacement.z,
                        old.motion.axis.x,old.motion.axis.y,old.motion.axis.z,old.motion.angle]);
            });
    }

    /** Common-phase shadow admission of prepared runtime proposals.
     * All participants must be supplied. No pose/progress writes or
     * authorization to commit; current runtime admission stays authoritative. */
    public static inspectMovingMotionGroup(candidates:readonly ReturnType<SplineAnimate['captureMovingMotionProposal']>[],
        limits:FrameQueryBudgetLimits,maxOccupants=4096){
        if(candidates.some(c=>c.status!=='prepared'))
            return inspectMovingRuntimeGroup(splineProximityRegistry,[],limits,maxOccupants);
        return inspectMovingRuntimeGroup(splineProximityRegistry,candidates.map(c=>{
            if(c.status!=='prepared')throw Error('Unprepared moving candidate.');
            return {owner:c.owner,proposal:c.proposal,staticRevision:c.staticRevision,
                isCurrent:()=>c.owner.isMovingMotionProposalCurrent(c)};
        }),limits,maxOccupants);
    }

    /** Owner-major serial write preflight, in caller-supplied order.
     * Requires the common-phase checks too, and still grants no runtime
     * authority. Never calls apply(), setWorldPosition or setWorldRotation. */
    public static inspectMovingMotionWriteOrder(candidates:readonly ReturnType<SplineAnimate['captureMovingMotionProposal']>[],
        limits:FrameQueryBudgetLimits,maxOccupants=4096){
        if(candidates.some(c=>c.status!=='prepared'))
            return inspectMovingRuntimeWriteOrder(splineProximityRegistry,[],limits,maxOccupants);
        return inspectMovingRuntimeWriteOrder(splineProximityRegistry,candidates.map(c=>{
            if(c.status!=='prepared')throw Error('Unprepared moving candidate.');
            return {owner:c.owner,proposal:c.proposal,staticRevision:c.staticRevision,
                isCurrent:()=>c.owner.isMovingMotionProposalCurrent(c)};
        }),limits,maxOccupants);
    }

    /** Experimental, explicit scheduler only. The writer owns native I/O
     * and must reconcile target pose, progress and registry before playback. */
    public static commitMovingMotionWriteOrder(candidates:readonly ReturnType<SplineAnimate['captureMovingMotionProposal']>[],
        limits:FrameQueryBudgetLimits,writer:MovingRuntimeWriter,options?:MovingRuntimeCommitOptions){
        const entries=candidates.some(c=>c.status!=='prepared')?[]:candidates.map(c=>{
            if(c.status!=='prepared')throw Error('Unprepared moving candidate.');
            return {owner:c.owner,proposal:c.proposal,staticRevision:c.staticRevision,
                isCurrent:()=>c.owner.isMovingMotionProposalCurrent(c)};
        });
        return commitMovingRuntimeWriteOrder(splineProximityRegistry,entries,limits,writer,options);
    }

    /** Explicit shadow diagnostic; not called by update(), does not
     * grant permission to move or mutate reservations, poses or occupants.
     * The sampled static orbit-sphere forecast is the comparison baseline,
     * not a continuous oracle. Both queries contribute registry telemetry.
     * Positive caller-supplied modelAllowance is an experimental value,
     * not a proof of native arithmetic or pose-write interpolation error. */
    public compareFrozenFrameLookahead(fromProgress:number,toProgress:number,
        options:Pick<FrozenFrameCompileOptions,'tolerance'|'maxDepth'|'maxNodes'|'maxPieces'>&{
            modelAllowance:number;maxPairTests?:number},dir:Direction=this._travelDirection){
        const unavailable=(reason:string)=>Object.freeze({status:'unavailable' as const,reason});
        if(!options||!Number.isFinite(options.modelAllowance)||options.modelAllowance<=0||
            options.modelAllowance>100||!Number.isFinite(options.tolerance)||options.tolerance<=0||
            options.maxPairTests!==undefined&&(!Number.isInteger(options.maxPairTests)||
                options.maxPairTests<0||options.maxPairTests>MAX_PRIMITIVE_PAIR_TESTS))
            return unavailable('settings');
        if(!Number.isFinite(fromProgress)||!Number.isFinite(toProgress)||
            fromProgress<0||fromProgress>1||toProgress<0||toProgress>1||
            (dir!==1&&dir!==-1)||dir*(toProgress-fromProgress)<0)
            return unavailable('progress-range');
        try{
            const witness=this.captureFrozenFrameGeometry(fromProgress,toProgress,dir);
            if(witness.status!=='eligible')return unavailable(witness.reason);
            const spline=witness.spline;
            const plan=spline.compileProgressFrozenFramePieces(fromProgress,toProgress,witness.localShape,{
                tolerance:options.tolerance,maxDepth:options.maxDepth,maxNodes:options.maxNodes,
                maxPieces:options.maxPieces,upHint:witness.alignment.localUp,direction:dir});
            if(!this.isFrozenFrameGeometryCurrent(witness))return unavailable('stale-witness');
            // Never compare a certified prefix as if it were the entire
            // request. Keep the unresolved reason and bounded work evidence.
            if(plan.status!=='bounded'||plan.pieces.length===0)
                return Object.freeze({status:'incomplete' as const,reason:plan.reason,
                    pieceCount:plan.pieces.length,visited:plan.visited,covered:plan.covered});
            const span=trafficArcSpan(compileTrafficWorldArc(headwayWorldArc(spline)),fromProgress,dir,toProgress);
            if(span.availableDistance===0&&fromProgress!==toProgress)return unavailable('zero-world-arc');
            const radius=this.physicalProximityRadius(),gap=this.proximitySafetyGap;
            if(!this.isFrozenFrameGeometryCurrent(witness))return unavailable('stale-witness');
            // The existing lookahead skips stationary spans. Explicitly
            // check a stationary orbit sphere here to compare overlap.
            const baseline=span.availableDistance===0?(()=>{
                const report=splineProximityRegistry.limit(this,()=>spline.evaluateWorldPosition(fromProgress),radius,gap,2);
                return Object.freeze({reason:report.limited?'obstacle' as const:'clear' as const,
                    requestedDistance:0,coveredDistance:0,availableDistance:0,obstacle:report.obstacle,windows:1});
            })():forecastTrafficProximity({owner:this,span,registry:splineProximityRegistry,
                evaluateWorldPosition:p=>spline.evaluateWorldPosition(p),requestedDistance:span.availableDistance,
                radius,safetyGap:gap,samples:this.proximitySweepSamples,predictionSeconds:0});
            if(!this.isFrozenFrameGeometryCurrent(witness))return unavailable('stale-witness');
            const frozen=splineProximityRegistry.limitFrozenFramePieces(this,plan.pieces,gap,
                options.modelAllowance,options.maxPairTests);
            if(!this.isFrozenFrameGeometryCurrent(witness))return unavailable('stale-witness');
            const comparison=baseline.reason==='budget'||frozen.status==='budget'?'inconclusive':
                baseline.reason==='clear'?(frozen.status==='clear'?'both-clear':'frozen-uncertain-only'):
                frozen.status==='clear'?'orbit-limited-only':'both-limited';
            return Object.freeze({status:'compared' as const,comparison,baseline,frozen,
                pieceCount:plan.pieces.length,visited:plan.visited,modelAllowance:options.modelAllowance,
                maxPadding:plan.pieces.reduce((max,p)=>Math.max(max,p.padding),0)});
        }catch{return unavailable('comparison-unavailable');}
    }

    /** Compare the mandatory pivot chord guard with the explicit two-write
     * model. Separate from the continuous spline envelope comparison.
     * Diagnostic only: no pose writes or authority to override the guard.
     * A caller allowance is experimental, not a native arithmetic proof.
     * The two legs share one bounded interval budget. */
    public inspectFrozenFramePoseWrite(fromProgress:number,toProgress:number,modelAllowance:number,
        maxIntervals=256,dir:Direction=this._travelDirection){
        const unavailable=(reason:string)=>Object.freeze({status:'unavailable' as const,reason});
        if(!Number.isFinite(modelAllowance)||modelAllowance<=0||modelAllowance>100||
            !Number.isInteger(maxIntervals)||maxIntervals<0||maxIntervals>256||
            !Number.isFinite(fromProgress)||!Number.isFinite(toProgress)||
            fromProgress<0||fromProgress>1||toProgress<0||toProgress>1||
            (dir!==1&&dir!==-1)||dir*(toProgress-fromProgress)<0)
            return unavailable('settings');
        try{
            const witness=this.captureFrozenFrameGeometry(fromProgress,toProgress,dir);
            if(witness.status!=='eligible')return unavailable(witness.reason);
            const spline=witness.spline,target=witness.target;
            const bounds=this.proximityBounds(),shape=this.physicalPrimitive(bounds);
            if(!shape)return unavailable('native-bounds');
            const radius=this.physicalProximityRadius(bounds,shape),gap=this.proximitySafetyGap;
            const paddedGap=(gap+modelAllowance)*(1+1e-12)+1e-8;
            if(!Number.isFinite(paddedGap)||paddedGap>100)return unavailable('sweep-domain');
            const start={x:shape.anchor.x,y:shape.anchor.y,z:shape.anchor.z},q=target.worldRotation,
                rotation={x:q.x,y:q.y,z:q.z,w:q.w};
            const end=spline.evaluateWorldPosition(toProgress),
                dest={x:end.x,y:end.y,z:end.z};
            const final=this.alignedWorldRotation(spline,toProgress,0,dir);
            let plan:ReturnType<typeof compilePositionThenRotation>;
            try{plan=compilePositionThenRotation(shape.primitive,{position:start,rotation},
                {position:dest,rotation:final});}catch{return unavailable('pose-write-model');}
            if(!this.isFrozenFrameGeometryCurrent(witness))return unavailable('stale-witness');
            const guard=splineProximityRegistry.limit(this,f=>({x:start.x+(dest.x-start.x)*f,
                y:start.y+(dest.y-start.y)*f,z:start.z+(dest.z-start.z)*f}),radius,gap,2);
            const legs:{kind:'translation'|'rotation';status:'clear'|'uncertain'|'budget';
                intervals:number;pairTests:number;possibleObstacle:object|null}[]=[];
            let remaining=maxIntervals;
            for(const [i,leg] of plan.segments.entries()){
                if(!this.isFrozenFrameGeometryCurrent(witness))return unavailable('stale-witness');
                const report=splineProximityRegistry.limitRigidPrimitive(this,leg.shape,leg.motion,paddedGap,
                    {maxIntervals:remaining});
                const sweep=report.rigidShapeSweep;
                if(!sweep)return unavailable('missing-sweep-evidence');
                remaining-=sweep.intervals;
                if(remaining<0)return unavailable('invalid-sweep-budget');
                const status=sweep.status==='budget'?'budget':report.limited||report.obstacle!==null||
                    sweep.status==='uncertain'?'uncertain':'clear';
                legs.push(Object.freeze({kind:i===0?'translation':'rotation',status,
                    intervals:sweep.intervals,pairTests:sweep.pairTests,possibleObstacle:report.obstacle}));
                // No second-leg clearance inference when the first leg
                // cannot be excluded. Never convert this into a progress fraction.
                if(status!=='clear')break;
            }
            if(!this.isFrozenFrameGeometryCurrent(witness))return unavailable('stale-witness');
            const writeStatus=legs.some(l=>l.status==='budget')?'budget':
                legs.length===2&&legs.every(l=>l.status==='clear')?'clear':'uncertain';
            return Object.freeze({status:'compared' as const,model:'position-then-rotation' as const,
                guardLimited:guard.limited,guardObstacle:guard.obstacle,writeStatus,
                legs:Object.freeze(legs),intervals:maxIntervals-remaining,modelAllowance,
                comparison:writeStatus==='budget'?'inconclusive':guard.limited?
                    (writeStatus==='clear'?'orbit-limited-only':'both-limited'):
                    (writeStatus==='clear'?'both-clear':'write-uncertain-only')});
        }catch{return unavailable('pose-write-unavailable');}
    }
    /** Synchronous, static-only preparation for a potential admission
     * policy. Deliberately no authority to move, no runtime update hook,
     * no native certification. Both independent geometric paths must
     * clear against the same observed registry publication revision.
     * Existing orbit guard remains authoritative even on disagreement. */
    public inspectFrozenFrameAdmissionCandidate(fromProgress:number,toProgress:number,
        options:Parameters<SplineAnimate['compareFrozenFrameLookahead']>[2]&{maxIntervals?:number},
        dir:Direction=this._travelDirection){
        const unavailable=(reason:string)=>Object.freeze({status:'unavailable' as const,reason,
            runtimeAuthority:'orbit-sphere' as const,nativeCertified:false as const});
        try{
            if(!options||!Number.isFinite(options.modelAllowance)||options.modelAllowance<=0||
                options.modelAllowance>100||!Number.isFinite(options.tolerance)||options.tolerance<=0||
                options.maxIntervals!==undefined&&(!Number.isInteger(options.maxIntervals)||
                    options.maxIntervals<0||options.maxIntervals>256)||
                !Number.isFinite(fromProgress)||!Number.isFinite(toProgress)||
                fromProgress<0||fromProgress>1||toProgress<0||toProgress>1||
                (dir!==1&&dir!==-1)||dir*(toProgress-fromProgress)<0)
                return unavailable('settings');
            if(this.proximityPredictAgents||this.proximityPredictAcceleration||this.proximityPredictRotationEnvelope)
                return unavailable('prediction-not-supported');
            if(dir!==this._travelDirection||Math.abs(this.currentProgress-fromProgress)>1e-8)
                return unavailable('current-pose-required');
            const revision=splineProximityRegistry.staticRevision;
            const witness=this.captureFrozenFrameGeometry(fromProgress,toProgress,dir);
            if(witness.status!=='eligible')return unavailable(witness.reason);
            const current=()=>this.isFrozenFrameGeometryCurrent(witness)&&
                splineProximityRegistry.staticRevision===revision&&
                !this.proximityPredictAgents&&!this.proximityPredictAcceleration&&!this.proximityPredictRotationEnvelope&&
                this._travelDirection===dir&&Math.abs(this.currentProgress-fromProgress)<=1e-8;
            if(!current())return unavailable('stale-context');
            const shadow=this.compareFrozenFrameLookahead(fromProgress,toProgress,options,dir);
            if(!current())return unavailable('stale-context');
            if(shadow.status!=='compared')return unavailable(shadow.reason);
            const write=this.inspectFrozenFramePoseWrite(fromProgress,toProgress,options.modelAllowance,
                options.maxIntervals??256,dir);
            if(!current())return unavailable('stale-context');
            if(write.status!=='compared')return unavailable(write.reason);
            const status=shadow.frozen.status==='budget'||write.writeStatus==='budget'||shadow.baseline.reason==='budget'?
                'inconclusive':shadow.frozen.status==='clear'&&write.writeStatus==='clear'?
                'candidate-clear':'candidate-limited';
            return Object.freeze({status,shadow,write,staticRevision:revision,
                runtimeAuthority:'orbit-sphere' as const,nativeCertified:false as const,
                orbitLimited:shadow.baseline.reason!=='clear'||write.guardLimited});
        }catch{return unavailable('candidate-unavailable');}
    }
    /** Measure intended native evaluator poses at evenly spaced progress
     * samples and actual Target readback at the current start only.
     * Never seek or write poses. Not a continuous or native arithmetic
     * error certificate; cannot grant clearance. */
    public measureFrozenFrameNativeError(fromProgress:number,toProgress:number,
        modelAllowance:number,samples=17,dir:Direction=this._travelDirection){
        const unavailable=(reason:string)=>Object.freeze({status:'unavailable' as const,reason,
            nativeCertified:false as const,continuousBound:false as const});
        try{
            if(!Number.isInteger(samples)||samples<2||samples>257||
                !Number.isFinite(modelAllowance)||modelAllowance<=0||modelAllowance>100||
                !Number.isFinite(fromProgress)||!Number.isFinite(toProgress)||
                fromProgress<0||fromProgress>1||toProgress<0||toProgress>1||
                (dir!==1&&dir!==-1)||dir*(toProgress-fromProgress)<0)
                return unavailable('settings');
            if(dir!==this._travelDirection||Math.abs(this.currentProgress-fromProgress)>1e-8)
                return unavailable('current-pose-required');
            const witness=this.captureFrozenFrameGeometry(fromProgress,toProgress,dir);
            if(witness.status!=='eligible')return unavailable(witness.reason);
            const spline=witness.spline,target=witness.target,local=witness.localShape;
            const enclosure=primitiveEnclosure(local);
            const radius=(enclosure.radius+Math.hypot(enclosure.center.x,enclosure.center.y,enclosure.center.z))*(1+1e-7);
            if(!Number.isFinite(radius)||radius<=0||radius>100)return unavailable('sweep-domain');
            const basis=(q:Quat)=>[new Vec3(1,0,0),new Vec3(0,1,0),new Vec3(0,0,1)]
                .map(v=>Vec3.transformQuat(new Vec3(),v,q));
            const rows:{progress:number;positionError:number;frameError:number;pointErrorEstimate:number;maxAxisError:number}[]=[];
            let actualStart:ReturnType<typeof measureFrozenFrameSampleError>|null=null;
            for(let i=0;i<samples;i++){
                const progress=i===0?fromProgress:i===samples-1?toProgress:
                    fromProgress+(toProgress-fromProgress)*i/(samples-1);
                const ideal=spline.sampleProgressIdealFrozenFrame(progress,witness.alignment.localUp,dir);
                if(!ideal||ideal.segment!==witness.alignment.segment)return unavailable('ideal-sample');
                const native=this.blendedWorldPosition(spline,progress,undefined,null);
                const q=this.alignedWorldRotation(spline,progress,0,dir);
                rows.push(Object.freeze({progress,...measureFrozenFrameSampleError(
                    ideal.position,ideal.axes,native,basis(q),radius)}));
                if(i===0)actualStart=measureFrozenFrameSampleError(ideal.position,ideal.axes,
                    target.worldPosition,basis(target.worldRotation),radius);
            }
            if(!this.isFrozenFrameGeometryCurrent(witness))return unavailable('stale-witness');
            const observedMax=Math.max(actualStart!.pointErrorEstimate,...rows.map(r=>r.pointErrorEstimate));
            return Object.freeze({status:'measured' as const,scope:'evaluator-samples-and-current-start-readback' as const,
                samples:Object.freeze(rows),actualStart:actualStart!,pivotRadius:radius,modelAllowance,
                observedMax,observedWithinAllowance:observedMax<=modelAllowance,
                nativeCertified:false as const,continuousBound:false as const});
        }catch{return unavailable('measurement-unavailable');}
    }
    /** Shared orientation evaluator for pose sampling and final writes.
     * TargetLocal up remains dependent on the current Target rotation;
     * callers must not treat arbitrary samples as a certified rigid path. */
    private alignedWorldRotation(spline:SplineContainer,p:number,roll:number,dir:Direction):Quat {
        if(this.orient2D&&spline.dimension===SplineDimension.XY2D){
            const local=spline.evaluateTangent(p),world=Vec3.transformQuat(new Vec3(),local,spline.node.worldRotation);
            let angle=Math.atan2(world.y,world.x)*180/Math.PI;
            if(this.forwardAxis===ForwardAxis.PositiveY)angle-=90;
            else if(this.forwardAxis===ForwardAxis.NegativeY)angle+=90;
            else if(this.forwardAxis===ForwardAxis.NegativeX)angle+=180;
            if(dir===-1)angle+=180;
            angle+=this.orient2DAngleOffset+this.rotationOffset.z;
            return Quat.fromEuler(new Quat(),0,0,angle);
        }
        const rotation=this.alignRotation(spline,p);
        if(roll)Quat.multiply(rotation,rotation,Quat.fromEuler(new Quat(),0,0,roll));
        if(dir===-1)Quat.multiply(rotation,rotation,Quat.fromEuler(new Quat(),0,180,0));
        return rotation;
    }
    private apply(progress:number):void {
        const spline=this.source();if(!spline||spline.count<2)return;
        const t=clamp01(progress);
        const p=this.progressAtRaw(t,spline);
        const target=this.target||this.node;
        if(target===spline.node)return;
        // Sample once for both position and roll; keep only a scalar roll
        // across transform writes (which may trigger other components).
        const modifier=this.readModifier(p),roll=modifier?.roll||0;
        const position=this.blendedWorldPosition(spline,p,undefined,modifier??null);
        target.setWorldPosition(position);
        if(this.alignToSpline)
            target.setWorldRotation(this.alignedWorldRotation(spline,p,roll,this._travelDirection));
    }
}
