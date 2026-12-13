import {_decorator,Component,Enum} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {registerGizmos} from 'db://cocos-gizmos/RegisterGizmos';
import {SplineRouteControllerGizmos} from '../Editor/SplineRouteControllerGizmos';
import {SplineContainer} from '../Core/SplineContainer';
import {SplinePositionMode,toNormalizedDistance} from '../Core/SplinePosition';
import {SplineAnimate,JunctionMode,RouteCostSpace} from './SplineAnimate';
import type {SplineRouteDiagnosis} from '../Core/SplineNetwork';
import {previewSplineItinerary,previewOptimizedSplineItinerary,copyItineraryRoute} from '../Core/SplineRouteItineraryMath';
import type {ItineraryPreview,OptimizedItineraryPreview,ItineraryAnchor} from '../Core/SplineRouteItineraryMath';
import {SplineRouteTraceRecorder} from '../Core/SplineRouteTraceRecorder';
import type {RouteTraceSnapshot} from '../Core/SplineRouteTraceRecorder';
const {ccclass,property,menu}=_decorator;
Enum(SplinePositionMode);
@ccclass('Splines.SplineRouteWaypoint')
export class SplineRouteWaypoint {
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    @property({type:Enum(SplinePositionMode)}) positionMode=SplinePositionMode.NormalizedDistance;
    @property({range:[0,1,.001],slide:true}) progress=1;
    @property({min:0}) distance=0;
    @property({min:0,max:3600,tooltip:'Seconds to wait after arrival.'}) dwellSeconds=0;
}
export type RouteControllerState='idle'|'traveling'|'dwelling'|'retrying'|'paused'|'completed'|'failed';
interface Waypoint {spline:SplineContainer;progress:number;dwellSeconds:number;arrivalDirection?:1|-1}
export type DirectionalItineraryStartResult={status:'started'|'rejected';message:string;order:number[]};
type OrderPreview=OptimizedItineraryPreview<SplineContainer>;
/** Observational snapshot of the committed suffix, not a new recommendation. */
export interface RemainingItineraryPreview{
    state:'traveling'|'dwelling'|'retrying'|'paused';
    phase:'traveling'|'dwelling'|'retrying';
    currentWaypointIndex:number;
    repeat:boolean;
    waitingForTraffic:boolean;
    currentDwellSeconds:number;
    retryRemainingSeconds:number;
    waypointIndices:number[];
    requiredArrivalDirections:(1|-1|null)[];
    preview:ItineraryPreview<SplineContainer>;
}
/** Scalar-only observation of runtime execution. Counts describe arrivals,
 * not elapsed time, distance traveled or completion of the final dwell. */
export interface RouteItineraryTelemetry{
    state:RouteControllerState;
    phase:'traveling'|'dwelling'|'retrying'|null;
    pendingStart:boolean;
    ownsActiveCommand:boolean;
    directional:boolean;
    repeat:boolean;
    committedWaypointCount:number;
    firstPassWaypointCount:number;
    executionIndex:number|null;
    authoredWaypointIndex:number|null;
    targetProgress:number|null;
    requiredArrivalDirection:1|-1|null;
    completedArrivals:number;
    arrivalCompletedPasses:number;
    completedDirectionalCycles:number;
    remainingArrivalsThisPass:number|null;
    dwellRemainingSeconds:number;
    retryCount:number;
    retryBudget:number;
    retryRemainingSeconds:number;
    waitingForTraffic:boolean;
    followerPlaying:boolean|null;
    travelDirection:1|-1|null;
    lastError:string;
}
/** Plain diagnostic evidence, not a replayable route or topology proof. */
export interface RouteItineraryEvidence{
    schema:'cocos-splines/route-itinerary-evidence/v1';
    label:string;
    sampleTimeSeconds:number|null;
    controllerNodeUuid:string|null;
    telemetry:RouteItineraryTelemetry;
    committedRetryDelaySeconds:number|null;
    committedWaypoints:{executionIndex:number;authoredWaypointIndex:number;splineNodeUuid:string|null;
        targetProgress:number;dwellSeconds:number;requiredArrivalDirection:1|-1|null}[];
}
export type WaypointOrderApplyResult={status:'applied'|'unchanged'|'rejected';message:string;order:number[]};
interface OrderSnapshot{
    follower:SplineAnimate;source:SplineContainer;progress:number;direction:1|-1;
    repeat:boolean;policy:readonly unknown[];rows:readonly (readonly unknown[])[];
    lane?:ReturnType<SplineAnimate['routeLaneState']>;
}
let authoredOrderSerial=0;
const FIXED_GUIDE_PAGE_SIZE=8,MAX_FIXED_GUIDE_STEPS=4096;
export interface FixedItineraryGuideWindow{
    token:number;page:number;pageCount:number;firstLeg:number;lastLeg:number;legCount:number;
}
interface FixedGuideCache{
    token:number;page:number;snapshot:OrderSnapshot;report:OrderPreview;signature:string;
}
interface AuthoredOrderRecommendation{token:number;report:OrderPreview;snapshot:OrderSnapshot;signature:string}
interface OrderRecommendation{
    report:OrderPreview;signature:string;snapshot:OrderSnapshot;startIndex:number;order:number[];
}
/** Only plain route data participates in the comparison; never stringify
 * Component/Node graphs or maps attached by the runtime route adapter. */
function orderSignature(report:OrderPreview):string{
    const p=report.preview;
    return JSON.stringify([report.status,report.alternativeArrivalDirections,report.fixedFirst,report.requiresCycleClosure,report.preservesAuthoredOrder??false,report.order,
        p&&[p.status,p.costSpace,p.cost,p.distance,p.switchCount,p.dwellSeconds,p.legs.map(l=>[
            l.waypointIndex,l.repeatReturn,l.startDirection,l.arrivalDirection,l.status,
            l.from?.progress,l.from?.lane,l.to.progress,l.route&&[l.route.cost,l.route.distance,l.route.switchCount,l.route.arrivalLane,l.route.steps]
        ])]]);
}
function equalOrderSnapshot(a:OrderSnapshot,b:OrderSnapshot):boolean{
    const same=(x:readonly unknown[],y:readonly unknown[])=>x.length===y.length&&x.every((v,i)=>Object.is(v,y[i]));
    return a.follower===b.follower&&a.source===b.source&&a.progress===b.progress&&a.direction===b.direction&&
        a.repeat===b.repeat&&JSON.stringify(a.lane)===JSON.stringify(b.lane)&&same(a.policy,b.policy)&&a.rows.length===b.rows.length&&a.rows.every((r,i)=>same(r,b.rows[i]));
}
import {followerControllerOwner,claimFollowerController,releaseFollowerController} from '../Core/SplineFollowerControlRegistry';
const active=(s:SplineContainer|null|undefined):s is SplineContainer=>!!s&&s.enabled!==false&&s.node?.isValid!==false&&s.node?.activeInHierarchy!==false&&s.count>=2&&Number.isFinite(s.length)&&s.length>1e-8;
/** Itinerary orchestration only: SplineAnimate owns movement, junction
 * selection, traffic, spatial avoidance and exact arrival placement.
 * Advance at most one itinerary stage per lateUpdate, outside follower callbacks.
 */
@ccclass('Splines.SplineRouteController')
@menu('Splines/Spline Route Controller')
@registerGizmos(SplineRouteControllerGizmos)
export class SplineRouteController extends Component {
    @property({type:SplineAnimate,tooltip:'Existing follower. Disable its Play On Start when the itinerary owns startup.'}) follower:SplineAnimate|null=null;
    @property({type:[SplineRouteWaypoint]}) waypoints:SplineRouteWaypoint[]=[];
    @property({tooltip:'Start after all onEnable callbacks have run.'}) playOnStart=true;
    @property({tooltip:'Repeat itinerary from current arrival, without teleporting.'}) repeat=false;
    @property({tooltip:'Validate the complete greedy itinerary before starting (including repeat return).'} ) requireReachableItinerary=false;
    @property({min:0,max:32,step:1,tooltip:'Automatic retries per waypoint after unreachable route or owned follower stop; 0 disables.'}) maxRouteRetries=0;
    @property({min:.05,max:60,tooltip:'Seconds between retry attempts.'}) retryDelay=1;
    @property({tooltip:'Selected-only authored itinerary guide in Edit Mode. Does not start the follower.'}) showGizmos=false;
    @property({range:[0,1,.001],slide:true,tooltip:'Hypothetical normalized centerline distance on the follower authored source.'}) gizmoPreviewProgress=0;
    @property({tooltip:'Hypothetical backward travel in Edit Mode.'}) gizmoReverse=false;
    @property({min:4,max:32,step:1,tooltip:'Maximum line subdivisions per route travel step.'}) gizmoSamples=12;
    @property({min:.02,max:2,tooltip:'Waypoint and direction marker size in world units.'}) gizmoMarkerSize=.18;
    private retryCount=0;
    private retryBudget=0;
    private retryInterval=1;
    private retryRemaining=0;
    private pendingStart=false;
    private orderRecommendation:OrderRecommendation|null=null;
    private authoredOrder:AuthoredOrderRecommendation|null=null;
    private fixedGuide:FixedGuideCache|null=null;
    private executionOrder:number[]|null=null;
    private driven:SplineAnimate|null=null;
    private itinerary:Waypoint[]=[];
    private index=-1;
    private stateValue:RouteControllerState='idle';
    private pausedFrom:'traveling'|'dwelling'|'retrying'='traveling';
    private remaining=0;
    private error='';
    private repeatSnapshot=false;
    private visited=0;
    private firstPassCount=0;
    private traceRecorder:SplineRouteTraceRecorder|null=null;
    public get state():RouteControllerState{return this.stateValue;}
    public get waypointIndex():number{return this.executionOrder?.[this.index]??this.index;}
    /** Authored row indices in the committed one-pass directional itinerary. */
    public get directionalExecutionOrder():number[]|null{return this.executionOrder?[...this.executionOrder]:null;}
    public get waypointArrivalDirection():1|-1|null{return this.itinerary[this.index]?.arrivalDirection??null;}
    /** Count completed returns to the first waypoint, excluding the initial arrival. */
    public get completedDirectionalCycles():number{return this.executionOrder&&this.repeatSnapshot?Math.max(0,Math.floor((this.visited-1)/this.executionOrder.length)):0;}
    public get completedWaypoints():number{return this.visited;}
    public get dwellRemaining():number{return this.remaining;}
    public get lastError():string{return this.error;}
    public get isWaitingForTraffic():boolean{return this.stateValue==='traveling'&&!!this.driven?.isWaitingForTraffic;}
    /** Cheap scalar-only snapshot: no route queries, geometry reads, authored
     * row scans, admission or commands. A terminal snapshot retains counters
     * until stop or a new committed itinerary. Active fields require ownership. */
    public getItineraryTelemetry():RouteItineraryTelemetry{
        const state=this.stateValue,f=this.driven,w=this.itinerary[this.index];
        const phase=state==='paused'?this.pausedFrom:state==='traveling'||state==='dwelling'||state==='retrying'?state:null;
        const owned=!EDITOR_NOT_IN_PREVIEW&&phase!==null&&this.live(f)&&this.follower===f&&this.ownsCommand();
        const count=this.itinerary.length,first=this.firstPassCount,visited=this.visited;
        const passes=first>0&&count>0&&visited>=first?1+(this.repeatSnapshot?Math.floor((visited-first)/count):0):0;
        return {state,phase,pendingStart:this.pendingStart,ownsActiveCommand:owned,directional:this.executionOrder!==null,
            repeat:this.repeatSnapshot,committedWaypointCount:count,firstPassWaypointCount:first,
            executionIndex:w?this.index:null,authoredWaypointIndex:w?this.waypointIndex:null,
            targetProgress:w?w.progress:null,requiredArrivalDirection:w?.arrivalDirection??null,
            completedArrivals:visited,arrivalCompletedPasses:passes,completedDirectionalCycles:this.completedDirectionalCycles,
            remainingArrivalsThisPass:owned?Math.max(0,count-this.index-(phase==='dwelling'?1:0)):null,
            dwellRemainingSeconds:phase==='dwelling'?this.remaining:0,retryCount:this.retryCount,retryBudget:this.retryBudget,
            retryRemainingSeconds:phase==='retrying'?this.retryRemaining:0,
            waitingForTraffic:owned&&!!f?.isWaitingForTraffic,followerPlaying:owned?!!f?.isPlaying:null,
            travelDirection:owned?(f?.travelDirection??null):null,lastError:this.error.slice(0,512)};
    }
    /** Explicit bounded JSON export; deterministic for the same snapshot and
     * caller metadata. No clock, filesystem, network, planner, pose or authored
     * row reads. UUIDs are observational labels, not stable cross-run IDs.
     * The caller owns storage and must review error text before sharing. */
    public exportItineraryEvidence(label='',sampleTimeSeconds:number|null=null):string{
        if(EDITOR_NOT_IN_PREVIEW)throw Error('Itinerary evidence requires runtime.');
        if(typeof label!=='string'||label.length>128||/[\u0000-\u001f\u007f]/.test(label)||
           !(sampleTimeSeconds===null||Number.isFinite(sampleTimeSeconds)&&sampleTimeSeconds>=0))
            throw Error('Invalid itinerary evidence metadata.');
        const uuid=(node:{uuid?:string}|null|undefined):string|null=>{
            const id=node?.uuid;
            return typeof id==='string'&&id.length>0&&id.length<=128&&!/[\u0000-\u001f\u007f]/.test(id)?id:null;
        };
        const itinerary=this.itinerary,order=this.executionOrder;
        if(itinerary.length>128||order!==null&&order.length!==itinerary.length)
            throw Error('Invalid committed itinerary evidence.');
        const telemetry=this.getItineraryTelemetry();
        const committedWaypoints=itinerary.map((w,i)=>{
            const authoredWaypointIndex=order?.[i]??i;
            if(!Number.isInteger(authoredWaypointIndex)||authoredWaypointIndex<0||authoredWaypointIndex>=128||
               !Number.isFinite(w.progress)||w.progress<0||w.progress>1||
               !Number.isFinite(w.dwellSeconds)||w.dwellSeconds<0||w.dwellSeconds>3600||
               (order!==null?w.arrivalDirection!==1&&w.arrivalDirection!==-1:w.arrivalDirection!==undefined))
                throw Error('Invalid committed itinerary evidence row.');
            return {executionIndex:i,authoredWaypointIndex,splineNodeUuid:uuid(w.spline.node),targetProgress:w.progress,
                dwellSeconds:w.dwellSeconds,requiredArrivalDirection:w.arrivalDirection??null};
        });
        const evidence:RouteItineraryEvidence={schema:'cocos-splines/route-itinerary-evidence/v1',
            label,sampleTimeSeconds,controllerNodeUuid:uuid(this.node),telemetry,
            committedRetryDelaySeconds:itinerary.length?this.retryInterval:null,committedWaypoints};
        const json=JSON.stringify(evidence);
        if(json.length>128*1024)throw Error('Itinerary evidence exceeds size limit.');
        return json;
    }
    /** Begin a new explicit trace, replacing only a stopped trace. The
     * initial observation is at time zero; later samples use lateUpdate dt. */
    public startItineraryTrace(label='',capacity=256):void{
        if(EDITOR_NOT_IN_PREVIEW||this.enabled===false||this.node?.isValid===false||this.node?.activeInHierarchy===false)
            throw Error('Itinerary trace requires an active runtime controller.');
        if(this.traceRecorder?.recording)throw Error('Stop the current itinerary trace first.');
        this.traceRecorder=new SplineRouteTraceRecorder(label,capacity,()=>this.getItineraryTelemetry());
    }
    public stopItineraryTrace():boolean{
        return !EDITOR_NOT_IN_PREVIEW&&!!this.traceRecorder?.stop('manual',()=>this.getItineraryTelemetry());
    }
    public getItineraryTrace():RouteTraceSnapshot|null{return this.traceRecorder?.snapshot()??null;}
    public exportItineraryTrace():string|null{return this.traceRecorder?.exportJson()??null;}
    public clearItineraryTrace():void{
        if(this.traceRecorder?.recording)throw Error('Stop the itinerary trace before clearing.');
        this.traceRecorder=null;
    }
    private live(f:SplineAnimate|null):f is SplineAnimate{
        return !!f&&f.enabled!==false&&f.node?.isValid!==false&&f.node?.activeInHierarchy!==false;
    }
    private readWaypoint(w:SplineRouteWaypoint):Waypoint{
        if(!w||!active(w.spline)||![SplinePositionMode.NormalizedDistance,SplinePositionMode.Distance,SplinePositionMode.SplineT].includes(w.positionMode)||
           !Number.isFinite(w.progress)||w.progress<0||w.progress>1||!Number.isFinite(w.distance)||w.distance<0||
           (w.positionMode===SplinePositionMode.Distance&&w.distance>w.spline.length)||
           !Number.isFinite(w.dwellSeconds)||w.dwellSeconds<0||w.dwellSeconds>3600)
            throw Error('Invalid route waypoint or coordinate.');
        const progress=toNormalizedDistance(w.spline,w.positionMode,w.progress,w.distance);
        if(!Number.isFinite(progress)||progress<0||progress>1)throw Error('Invalid normalized route waypoint.');
        return {spline:w.spline,progress,dwellSeconds:w.dwellSeconds};
    }
    /** Read-only diagnosis from the follower's current position/direction.
     * It does not simulate previous waypoints or traffic admission. */
    public inspectWaypoint(index:number):SplineRouteDiagnosis|null{
        if(!this.live(this.follower)||!Number.isInteger(index)||index<0||index>=this.waypoints.length)return null;
        const w=this.readWaypoint(this.waypoints[index]);
        return this.follower.inspectRouteTo(w.spline,w.progress);
    }
    public get routeRetryCount():number{return this.retryCount;}
    public get routeRetryRemaining():number{return this.retryRemaining;}
    /** Read-only sequential preview, using current serialized waypoint settings. */
    public previewItinerary(startIndex=0):ItineraryPreview<SplineContainer>{
        const f=this.follower;if(!this.live(f)||!active(f.currentSpline))throw Error('Route preview requires an active follower source.');
        return this.preview(f,Array.from(this.waypoints,w=>this.readWaypoint(w)),startIndex,this.repeat);
    }
    /** Read the committed suffix from the current follower pose, even if
     * authored rows changed after start. No new cycle, optimization, traffic
     * admission, lease or command. Dwell already in progress is separate;
     * preview.dwellSeconds is the reachable future-leg dwell total only. */
    public previewRemainingItinerary():RemainingItineraryPreview{
        const f=this.driven,state=this.stateValue,phase=state==='paused'?this.pausedFrom:state;
        if(EDITOR_NOT_IN_PREVIEW||!this.live(f)||this.follower!==f||!this.ownsCommand()||
           !active(f.currentSpline)||!(state==='traveling'||state==='dwelling'||state==='retrying'||state==='paused')||
           !(phase==='traveling'||phase==='dwelling'||phase==='retrying'))
            throw Error('Remaining itinerary preview requires an active owned runtime route.');
        const itinerary=this.itinerary,index=this.index,w=itinerary[index];
        const source=f.currentSpline,progress=f.currentProgress,direction=f.travelDirection;
        const dwell=this.remaining,retry=this.retryRemaining,waiting=!!f.isWaitingForTraffic;
        const arrived=f.routeArrived,playing=f.isPlaying,costSpace=f.routeCostSpace===RouteCostSpace.World?'world':'local';
        const execution=this.executionOrder,repeat=this.repeatSnapshot,policy=[f.routeCostSpace,f.routeTransferPenalty,f.routeMaxWorldGap],lane=f.routeLaneState?.();
        if(!w||!Number.isFinite(progress)||progress<0||progress>1||(direction!==1&&direction!==-1))
            throw Error('Invalid active itinerary pose.');
        if(phase==='dwelling'&&(!arrived||playing||source!==w.spline||Math.abs(progress-w.progress)>1e-8||
           (w.arrivalDirection!==undefined&&direction!==w.arrivalDirection)))
            throw Error('Active itinerary arrival changed during dwell.');
        const first=index+(phase==='dwelling'?1:0),suffix=itinerary.slice(first);
        const waypointIndices=suffix.map((_,i)=>execution?.[first+i]??first+i);
        const requiredArrivalDirections=suffix.map(row=>row.arrivalDirection??null);
        let queryIndex=0;
        const preview:ItineraryPreview<SplineContainer>=suffix.length?
            previewSplineItinerary({spline:source,progress,lane},direction,suffix,0,false,costSpace,(from,dir,to)=>{
                const row=suffix[queryIndex++];
                if(!active(to.spline))return {status:'invalid',message:'Committed waypoint is no longer available.',route:null};
                const d=f.inspectRouteFrom(from.spline,from.progress,dir,to.spline,to.progress,row.arrivalDirection,from.lane);
                if(d.status==='reachable'&&d.route&&row.arrivalDirection!==undefined&&
                    (d.route.steps[d.route.steps.length-1]?.direction??dir)!==row.arrivalDirection)
                    return {status:'invalid',message:'Planner returned wrong committed arrival direction.',route:null};
                return d;
            }):{status:'reachable',message:'No further waypoints in the committed suffix.',costSpace,distance:0,cost:0,switchCount:0,dwellSeconds:0,legs:[]};
        if(this.driven!==f||this.follower!==f||!this.ownsCommand()||this.itinerary!==itinerary||this.executionOrder!==execution||
           this.index!==index||this.stateValue!==state||this.repeatSnapshot!==repeat||(state==='paused'&&this.pausedFrom!==phase)||
           f.currentSpline!==source||f.currentProgress!==progress||f.travelDirection!==direction||
           f.routeArrived!==arrived||f.isPlaying!==playing||!!f.isWaitingForTraffic!==waiting||
           this.remaining!==dwell||this.retryRemaining!==retry||JSON.stringify(lane)!==JSON.stringify(f.routeLaneState?.())||
           !policy.every((v,i)=>Object.is(v,[f.routeCostSpace,f.routeTransferPenalty,f.routeMaxWorldGap][i])))
            throw Error('Active itinerary changed during remaining preview.');
        preview.legs.forEach((leg,i)=>{leg.waypointIndex=waypointIndices[i];});
        return {state,phase,currentWaypointIndex:execution?.[index]??index,repeat,waitingForTraffic:waiting,
            currentDwellSeconds:phase==='dwelling'?dwell:0,retryRemainingSeconds:phase==='retrying'?retry:0,
            waypointIndices,requiredArrivalDirections,preview};
    }
    /** Bounded authoring-only guide; never depends on the live follower pose
     * or an active command. Optimized recommendations use the explicit API. */
    public previewAuthoredItineraryGuide():ItineraryPreview<SplineContainer>{
        const f=this.follower;
        if(!this.live(f)||!active(f.spline)||!Array.isArray(this.waypoints)||this.waypoints.length<1||this.waypoints.length>8)
            throw Error('Itinerary guide requires a valid authored source and 1–8 waypoints.');
        return previewSplineItinerary({spline:f.spline,progress:this.gizmoPreviewProgress,lane:f.routeLaneState?.(true)},this.gizmoReverse?-1:1,
            Array.from(this.waypoints,w=>this.readWaypoint(w)),0,this.repeat,
            f.routeCostSpace===RouteCostSpace.World?'world':'local',
            (from,dir,to)=>f.inspectRouteFrom(from.spline,from.progress,dir,to.spline,to.progress,undefined,from.lane));
    }
    private authoredOrderSnapshot(maxWaypoints=8):OrderSnapshot{
        const f=this.follower;
        if(!EDITOR_NOT_IN_PREVIEW||this.driven||this.pendingStart||this.enabled===false||
           this.node?.isValid===false||this.node?.activeInHierarchy===false||
           !this.live(f)||!active(f.spline)||!Array.isArray(this.waypoints)||this.waypoints.length<1||this.waypoints.length>maxWaypoints||
           !Number.isFinite(this.gizmoPreviewProgress)||this.gizmoPreviewProgress<0||this.gizmoPreviewProgress>1||
           typeof this.gizmoReverse!=='boolean'||typeof this.repeat!=='boolean')
            throw Error('Authored optimization requires Edit Mode, an active source and 1–'+maxWaypoints+' waypoints.');
        return {follower:f,source:f.spline,progress:this.gizmoPreviewProgress,direction:this.gizmoReverse?-1:1,repeat:this.repeat,
            lane:f.routeLaneState?.(true),policy:[f.routeCostSpace,f.routeTransferPenalty,f.routeMaxWorldGap],
            rows:this.waypoints.map(w=>[w,w.spline,w.positionMode,w.progress,w.distance,w.dwellSeconds,this.readWaypoint(w).progress])};
    }
    private optimizeAuthored(before:OrderSnapshot,directional=false):OrderPreview{
        const f=before.follower;
        return previewOptimizedSplineItinerary({spline:before.source,progress:before.progress,lane:before.lane},before.direction,
            this.waypoints.map(w=>this.readWaypoint(w)),0,before.repeat,
            f.routeCostSpace===RouteCostSpace.World?'world':'local',
            (from,dir,to)=>f.inspectRouteFrom(from.spline,from.progress,dir,to.spline,to.progress,undefined,from.lane),
            directional?(from,dir,to,arrival)=>f.inspectRouteFrom(from.spline,from.progress,dir,to.spline,to.progress,arrival,from.lane):undefined,
            directional&&before.repeat);
    }
    /** Only an explicit Inspector action runs subset optimization. The
     * result is retained in memory, never serialized or used to move a follower. */
    public prepareAuthoredWaypointOrder(directional=false):{token:number;report:OrderPreview;ordinary:OrderPreview|null}{
        this.clearAuthoredWaypointOrder();
        if(typeof directional!=='boolean')throw Error('Invalid authored optimization mode.');
        const before=this.authoredOrderSnapshot(),ordinary=directional?this.optimizeAuthored(before):null,
            report=this.optimizeAuthored(before,directional);
        if(!equalOrderSnapshot(before,this.authoredOrderSnapshot()))throw Error('Authored configuration changed during optimization.');
        const token=++authoredOrderSerial;
        if(report.status==='reachable'&&report.preview)this.authoredOrder={token,report,snapshot:before,signature:orderSignature(report)};
        return {token,report,ordinary};
    }
    /** Explicit read-only comparison; cache a bounded reachable fixed
     * plan for paged Gizmos, never an Apply or runtime execution token. */
    public compareAuthoredFixedOrderItinerary():{greedy:ItineraryPreview<SplineContainer>;optimized:OrderPreview;waypointCount:number;repeat:boolean;startDirection:1|-1;guide:FixedItineraryGuideWindow|null}{
        this.clearAuthoredWaypointOrder();
        const before=this.authoredOrderSnapshot(128),f=before.follower;
        const rows=this.waypoints.map(w=>this.readWaypoint(w));
        const start={spline:before.source,progress:before.progress,lane:before.lane};
        const space=f.routeCostSpace===RouteCostSpace.World?'world':'local';
        const inspect=(from:ItineraryAnchor<SplineContainer>,dir:1|-1,to:ItineraryAnchor<SplineContainer>)=>f.inspectRouteFrom(from.spline,from.progress,dir,to.spline,to.progress,undefined,from.lane);
        const greedy=previewSplineItinerary(start,before.direction,rows,0,before.repeat,space,inspect);
        const optimized=previewOptimizedSplineItinerary(start,before.direction,rows,0,before.repeat,space,inspect,
            (from,dir,to,arrival)=>f.inspectRouteFrom(from.spline,from.progress,dir,to.spline,to.progress,arrival,from.lane),before.repeat,true);
        if(!equalOrderSnapshot(before,this.authoredOrderSnapshot(128)))throw Error('Authored configuration changed during optimization.');
        const preview=optimized.preview;
        if(optimized.status==='reachable'&&preview&&preview.legs.reduce((n,l)=>n+(l.route?.steps.length??0),0)<=MAX_FIXED_GUIDE_STEPS){
            // Keep separate plain step/anchor copies. Native spline maps are
            // not used for drawing until the visible legs are revalidated.
            const report:OrderPreview={...optimized,order:[...optimized.order],
                preview:{...preview,legs:preview.legs.map(l=>({...l,from:l.from?{...l.from}:null,to:{...l.to},
                    route:l.route?copyItineraryRoute(l.route):null}))}};
            this.fixedGuide={token:++authoredOrderSerial,page:0,snapshot:before,report,signature:orderSignature(report)};
        }
        return {greedy,optimized,waypointCount:rows.length,repeat:before.repeat,startDirection:before.direction,
            guide:this.fixedGuide?this.fixedGuideWindow(this.fixedGuide):null};
    }
    private fixedGuideWindow(saved:FixedGuideCache):FixedItineraryGuideWindow{
        const legCount=saved.report.preview!.legs.length,firstLeg=saved.page*FIXED_GUIDE_PAGE_SIZE;
        return {token:saved.token,page:saved.page,pageCount:Math.ceil(legCount/FIXED_GUIDE_PAGE_SIZE),
            firstLeg,lastLeg:Math.min(legCount-1,firstLeg+FIXED_GUIDE_PAGE_SIZE-1),legCount};
    }
    private validateFixedGuide(saved:FixedGuideCache):OrderSnapshot{
        const before=this.authoredOrderSnapshot(128);
        if(!equalOrderSnapshot(saved.snapshot,before)||orderSignature(saved.report)!==saved.signature)
            throw Error('Fixed-order guide is stale. Compare Fixed Order again.');
        return before;
    }
    /** Select a page of the latest read-only recommendation. No reoptimization. */
    public selectAuthoredFixedOrderGuide(token:number,page:number):FixedItineraryGuideWindow{
        const saved=this.fixedGuide;
        if(!saved||saved.token!==token)throw Error('Unknown or stale fixed-order guide.');
        this.validateFixedGuide(saved);
        if(!Number.isInteger(page)||page<0||page>=this.fixedGuideWindow(saved).pageCount)
            throw Error('Invalid fixed-order guide page.');
        // Stage and validate before committing the page. A stale page
        // must not replace the previously selected page.
        this.previewFixedGuidePage(saved,page);
        saved.page=page;
        return this.fixedGuideWindow(saved);
    }
    private previewFixedGuidePage(saved:FixedGuideCache,page:number):ItineraryPreview<SplineContainer>{
        const before=this.validateFixedGuide(saved),f=before.follower,p=saved.report.preview!;
        const first=page*FIXED_GUIDE_PAGE_SIZE,expected=p.legs.slice(first,first+FIXED_GUIDE_PAGE_SIZE);
        let cost=0,distance=0,switchCount=0,dwellSeconds=0;
        const legs=expected.map(l=>{
            if(!l.from||!l.route||l.startDirection===null||l.arrivalDirection===null)throw Error('Invalid fixed-order guide leg.');
            const d=f.inspectRouteFrom(l.from.spline,l.from.progress,l.startDirection,l.to.spline,l.to.progress,l.arrivalDirection,l.from.lane);
            const route=d.route,prior=l.route;
            if(d.status!=='reachable'||!route||
                (route.steps[route.steps.length-1]?.direction??l.startDirection)!==l.arrivalDirection||
                route.cost!==prior.cost||route.distance!==prior.distance||route.switchCount!==prior.switchCount||
                JSON.stringify(route.steps)!==JSON.stringify(prior.steps)||JSON.stringify(route.arrivalLane)!==JSON.stringify(prior.arrivalLane))
                throw Error('Fixed-order guide page geometry is stale. Compare Fixed Order again.');
            cost+=route.cost;distance+=route.distance;switchCount+=route.switchCount;
            if(!l.repeatReturn)dwellSeconds+=this.readWaypoint(this.waypoints[l.waypointIndex]).dwellSeconds;
            return {...l,from:{...l.from},to:{...l.to},route:copyItineraryRoute(route)};
        });
        if(!equalOrderSnapshot(before,this.authoredOrderSnapshot(128)))throw Error('Fixed-order guide changed during validation.');
        return {status:'reachable',message:'Validated visible fixed-order page only.',costSpace:p.costSpace,cost,distance,switchCount,dwellSeconds,legs};
    }
    public clearAuthoredWaypointOrder():void{this.authoredOrder=null;this.fixedGuide=null;}
    /** Revalidate the selected order using at most nine leg queries with
     * the originally selected directions, when present.
     * No subset DP on redraw. Invalid/stale optimization emits no guide. */
    public previewSelectedItineraryGuide():ItineraryPreview<SplineContainer>{
        if(this.fixedGuide)return this.previewFixedGuidePage(this.fixedGuide,this.fixedGuide.page);
        const saved=this.authoredOrder;
        if(!saved)return this.previewAuthoredItineraryGuide();
        const before=this.authoredOrderSnapshot();
        if(!equalOrderSnapshot(saved.snapshot,before)||orderSignature(saved.report)!==saved.signature)
            throw Error('Optimized itinerary is stale. Optimize or clear preview.');
        const f=before.follower,order=saved.report.order,expected=saved.report.preview!.legs;
        let legIndex=0;
        const preview=previewSplineItinerary({spline:before.source,progress:before.progress,lane:before.lane},before.direction,
            order.map(i=>this.readWaypoint(this.waypoints[i])),0,before.repeat,
            f.routeCostSpace===RouteCostSpace.World?'world':'local',
            (from,dir,to)=>{
                const arrival=expected[legIndex++]?.arrivalDirection;
                if(saved.report.alternativeArrivalDirections&&(arrival!==1&&arrival!==-1))
                    throw Error('Missing optimized arrival direction.');
                return f.inspectRouteFrom(from.spline,from.progress,dir,to.spline,to.progress,
                    saved.report.alternativeArrivalDirections?arrival!:undefined,from.lane);
            });
        for(const leg of preview.legs)leg.waypointIndex=order[leg.waypointIndex];
        if(orderSignature({...saved.report,preview})!==saved.signature)
            throw Error('Optimized itinerary geometry is stale. Optimize or clear preview.');
        return preview;
    }
    /** Scene IPC calls this synchronously, then records one native snapshot
     * if changed. No runtime command, lease or row value changes. */
    public applyAuthoredWaypointOrder(token:number):WaypointOrderApplyResult{
        const saved=this.authoredOrder;
        const rejected=(message:string):WaypointOrderApplyResult=>({status:'rejected',message,order:[]});
        if(!saved||saved.token!==token)return rejected('Unknown or stale authored recommendation.');
        this.authoredOrder=null;
        if(saved.report.alternativeArrivalDirections)return rejected('Directional preview cannot be applied to authored waypoint rows.');
        try{
            const before=this.authoredOrderSnapshot();
            if(!equalOrderSnapshot(saved.snapshot,before)||orderSignature(saved.report)!==saved.signature)
                return rejected('Authored configuration changed. Optimize again.');
            const fresh=this.optimizeAuthored(before);
            if(fresh.status!=='reachable'||orderSignature(fresh)!==saved.signature||
               !equalOrderSnapshot(before,this.authoredOrderSnapshot()))
                return rejected('Route topology or optimized recommendation changed. Optimize again.');
            const order=fresh.order,rows=this.waypoints;
            if(order.length!==rows.length||new Set(order).size!==order.length||order.some(i=>!Number.isInteger(i)||i<0||i>=rows.length))
                return rejected('Invalid authored waypoint permutation.');
            if(order.every((i,j)=>i===j))return {status:'unchanged',message:'Authored order already optimal.',order:[...order]};
            this.waypoints=order.map(i=>rows[i]);
            return {status:'applied',message:'Authored waypoint order updated.',order:[...order]};
        }catch(error){return rejected(String(error));}
    }
    /** Read-only order recommendation for at most eight remaining waypoints.
     * Does not reorder serialized rows, acquire a lease or start movement.
     * Repeat mode pins first waypoint and evaluates one return leg. */
    public previewOptimizedItinerary(startIndex=0,considerArrivalDirections=false,requireCycleClosure=false,preserveAuthoredOrder=false):OptimizedItineraryPreview<SplineContainer>{
        const f=this.follower;if(!this.live(f)||!active(f.currentSpline))throw Error('Route preview requires an active follower source.');
        const itinerary=Array.from(this.waypoints,w=>this.readWaypoint(w));
        return previewOptimizedSplineItinerary({spline:f.currentSpline!,progress:f.currentProgress,lane:f.routeLaneState?.()},f.travelDirection,
            itinerary,startIndex,this.repeat,f.routeCostSpace===RouteCostSpace.World?'world':'local',
            (from,dir,to)=>f.inspectRouteFrom(from.spline,from.progress,dir,to.spline,to.progress,undefined,from.lane),
            considerArrivalDirections?(from,dir,to,arrival)=>f.inspectRouteFrom(from.spline,from.progress,dir,to.spline,to.progress,arrival,from.lane):undefined,requireCycleClosure,preserveAuthoredOrder);
    }
    /** Optimize arrival directions across the authored suffix, without
     * changing order. Up to 128 waypoints, direction-closed repeat by default. */
    public previewFixedOrderItinerary(startIndex=0):OrderPreview{
        return this.previewOptimizedItinerary(startIndex,true,this.repeat,true);
    }
    private orderSnapshot():OrderSnapshot{
        const f=this.follower;
        if(EDITOR_NOT_IN_PREVIEW||this.pendingStart||this.driven||this.stateValue!=='idle'||
           this.node?.isValid===false||this.node?.activeInHierarchy===false||this.enabled===false||
           !this.live(f)||!active(f.currentSpline)||f.isPlaying||f.isWaitingForTraffic||
           followerControllerOwner(f)!==undefined||(f.junctionMode===JunctionMode.ShortestRoute&&f.routeDestination!==null))
            throw Error('Waypoint order requires an idle runtime controller and a stopped, unowned follower without a route command.');
        if(!Array.isArray(this.waypoints)||this.waypoints.length<1||this.waypoints.length>128)
            throw Error('Invalid waypoint order configuration.');
        return {follower:f,source:f.currentSpline,progress:f.currentProgress,direction:f.travelDirection,repeat:this.repeat,
            lane:f.routeLaneState?.(),policy:[f.routeCostSpace,f.routeTransferPenalty,f.routeMaxWorldGap,this.maxRouteRetries,this.retryDelay],
            rows:Array.from(this.waypoints,w=>{
                const normalized=this.readWaypoint(w);
                return [w,w.spline,w.positionMode,w.progress,w.distance,w.dwellSeconds,normalized.progress];
            })};
    }
    /** Prepare a one-use recommendation for unconstrained runtime routing.
     * Only the latest successful preparation is retained. No editor writes. */
    public prepareOptimizedWaypointOrder(startIndex=0):OrderPreview{
        this.orderRecommendation=null;
        const before=this.orderSnapshot();
        const report=this.previewOptimizedItinerary(startIndex,false);
        const after=this.orderSnapshot();
        if(!equalOrderSnapshot(before,after))throw Error('Waypoint configuration changed during recommendation.');
        if(report.status==='reachable'&&report.preview)
            this.orderRecommendation={report,signature:orderSignature(report),snapshot:before,startIndex,order:[...report.order]};
        return report;
    }
    /** Apply only this controller's latest, unmodified recommendation.
     * Recompute the plan before changing the array. Existing row objects,
     * authored coordinates and dwell settings are preserved. No start/seek,
     * traffic lease, Scene IPC, Prefab edit or native Undo transaction. */
    public applyOptimizedWaypointOrder(report:OrderPreview):WaypointOrderApplyResult{
        const saved=this.orderRecommendation;
        const rejected=(message:string):WaypointOrderApplyResult=>({status:'rejected',message,order:[]});
        if(!saved||saved.report!==report)return rejected('Unknown, stale or foreign waypoint recommendation.');
        this.orderRecommendation=null; // one attempt, including rejected attempts
        try{
            if(report.alternativeArrivalDirections||orderSignature(report)!==saved.signature)return rejected('Expected an unmodified unconstrained recommendation.');
            const before=this.orderSnapshot();
            if(!equalOrderSnapshot(saved.snapshot,before))return rejected('Waypoint or follower configuration changed.');
            const fresh=this.previewOptimizedItinerary(saved.startIndex,false);
            if(fresh.status!=='reachable'||orderSignature(fresh)!==saved.signature)
                return rejected('Route topology or recommendation changed; prepare again.');
            if(!equalOrderSnapshot(before,this.orderSnapshot()))
                return rejected('Waypoint configuration changed during validation.');
            const rows=this.waypoints,order=saved.order,start=saved.startIndex;
            if(order.length!==rows.length-start||new Set(order).size!==order.length||
               order.some(i=>!Number.isInteger(i)||i<start||i>=rows.length))
                return rejected('Invalid waypoint permutation.');
            if(order.every((i,j)=>i===start+j))
                return {status:'unchanged',message:'Waypoint order is already optimal.',order:[...order]};
            this.waypoints=[...rows.slice(0,start),...order.map(i=>rows[i])];
            return {status:'applied',message:'Runtime waypoint order updated; route not started.',order:[...order]};
        }catch(error){return rejected(String(error));}
    }
    /** Prepare an explicit, one-use recommendation with constrained arrivals.
     * Repeat requires a return to the initial waypoint with matching direction. */
    public prepareDirectionalItinerary(startIndex=0,preserveAuthoredOrder=false):OrderPreview{
        this.orderRecommendation=null;
        const before=this.orderSnapshot();
        const report=this.previewOptimizedItinerary(startIndex,true,before.repeat,preserveAuthoredOrder);
        if(!equalOrderSnapshot(before,this.orderSnapshot()))throw Error('Waypoint configuration changed during recommendation.');
        if(report.status==='reachable'&&report.preview)
            this.orderRecommendation={report,signature:orderSignature(report),snapshot:before,startIndex,order:[...report.order]};
        return report;
    }
    /** Prepare a fixed-order directional execution using the same one-use guard. */
    public prepareFixedOrderDirectionalItinerary(startIndex=0):OrderPreview{
        return this.prepareDirectionalItinerary(startIndex,true);
    }
    /** Start the latest prepared directional plan, without changing authored rows.
     * Validate again before taking a lease. No automatic fallback to unconstrained
     * execution; each retry keeps the same goal direction. */
    public startPreparedDirectionalItinerary(report:OrderPreview):DirectionalItineraryStartResult{
        const saved=this.orderRecommendation;
        const rejected=(message:string):DirectionalItineraryStartResult=>({status:'rejected',message,order:[]});
        if(!saved||saved.report!==report)return rejected('Unknown, stale or foreign directional recommendation.');
        this.orderRecommendation=null;
        try{
            if(!report.alternativeArrivalDirections||orderSignature(report)!==saved.signature)
                return rejected('Expected an unmodified directional recommendation.');
            const before=this.orderSnapshot();
            if(!equalOrderSnapshot(saved.snapshot,before))return rejected('Waypoint or follower configuration changed.');
            const fresh=this.previewOptimizedItinerary(saved.startIndex,true,before.repeat,report.preservesAuthoredOrder===true);
            if(fresh.status!=='reachable'||!fresh.preview||orderSignature(fresh)!==saved.signature)
                return rejected('Route topology or recommendation changed; prepare again.');
            const order=fresh.order,legs=fresh.preview.legs,start=saved.startIndex,rows=this.waypoints;
            if(order.length!==rows.length-start||new Set(order).size!==order.length||
               order.some(i=>!Number.isInteger(i)||i<start||i>=rows.length)||
               (fresh.preservesAuthoredOrder&&order.some((i,j)=>i!==start+j))||legs.length!==order.length+(before.repeat?1:0)||
               legs.slice(0,order.length).some((l,i)=>l.waypointIndex!==order[i]||l.repeatReturn||l.status!=='reachable'||
                   (l.arrivalDirection!==1&&l.arrivalDirection!==-1)))
                return rejected('Invalid directional itinerary plan.');
            if(before.repeat){
                const closure=legs[order.length];
                if(!fresh.requiresCycleClosure||start!==0||order[0]!==0||!closure.repeatReturn||closure.waypointIndex!==0||
                   closure.status!=='reachable'||closure.arrivalDirection!==legs[0].arrivalDirection||
                   closure.startDirection!==legs[order.length-1].arrivalDirection||
                   closure.to.spline!==legs[0].to.spline||closure.to.progress!==legs[0].to.progress)
                    return rejected('Directional repeat cycle does not close.');
            }
            const itinerary=order.map((i,j)=>({...this.readWaypoint(rows[i]),arrivalDirection:legs[j].arrivalDirection!}));
            if(!Number.isInteger(this.maxRouteRetries)||this.maxRouteRetries<0||this.maxRouteRetries>32||
               !Number.isFinite(this.retryDelay)||this.retryDelay<.05||this.retryDelay>60)
                return rejected('Invalid route retry policy.');
            if(!equalOrderSnapshot(before,this.orderSnapshot()))return rejected('Waypoint configuration changed during validation.');
            const f=before.follower;
            if(!claimFollowerController(f,this))return rejected('Follower already controlled.');
            this.driven=f;this.itinerary=itinerary;this.executionOrder=[...order];this.index=-1;
            this.visited=0;this.firstPassCount=itinerary.length;this.repeatSnapshot=before.repeat;this.retryBudget=this.maxRouteRetries;
            this.retryInterval=this.retryDelay;this.retryCount=0;this.retryRemaining=0;
            try{this.activate(0);}
            catch(error){this.fail(error);return rejected(String(error));}
            return {status:'started',message:before.repeat?'Direction-closed repeat itinerary started.':'Directional itinerary started.',order:[...order]};
        }catch(error){return rejected(String(error));}
    }
    private preview(f:SplineAnimate,itinerary:Waypoint[],index:number,repeat:boolean):ItineraryPreview<SplineContainer>{
        return previewSplineItinerary({spline:f.currentSpline!,progress:f.currentProgress,lane:f.routeLaneState?.()},f.travelDirection,itinerary,index,repeat,
            f.routeCostSpace===RouteCostSpace.World?'world':'local',
            (from,dir,to)=>f.inspectRouteFrom(from.spline,from.progress,dir,to.spline,to.progress,undefined,from.lane));
    }
    private ownsCommand():boolean{
        const f=this.driven,w=this.itinerary[this.index];
        return !!f&&!!w&&followerControllerOwner(f)===this&&f.junctionMode===JunctionMode.ShortestRoute&&
            f.routeDestination===w.spline&&f.routeDestinationProgress===w.progress&&f.stopOnRouteArrival&&(f.routeArrivalDirection??null)===(w.arrivalDirection??null);
    }
    private release(cancel:boolean):void{
        const f=this.driven;
        if(f&&followerControllerOwner(f)===this){
            if(cancel&&this.live(f)&&this.ownsCommand())f.cancelRouteNavigation();
            releaseFollowerController(f,this);
        }
        this.driven=null;
    }
    private fail(error:unknown,cancel=true):false{
        this.release(cancel);this.error=String(error);this.stateValue='failed';this.remaining=0;this.retryRemaining=0;return false;
    }
    private scheduleRetry(message:string):void{
        if(this.retryCount>=this.retryBudget)throw Error(message);
        this.driven!.suspendRouteNavigation();
        this.stateValue='retrying';this.error=message;this.retryRemaining=this.retryInterval;this.remaining=0;
    }
    private activate(index:number,resetRetries=true):void{
        const f=this.driven,w=this.itinerary[index];
        if(!this.live(f)||followerControllerOwner(f)!==this||!w||!active(w.spline))
            throw Error('Route follower or waypoint no longer available.');
        const diagnosis=f.inspectRouteTo(w.spline,w.progress,w.arrivalDirection);
        if(resetRetries)this.retryCount=0;
        if(diagnosis.status!=='reachable'||!diagnosis.route){
            const message=diagnosis.message||'Waypoint unreachable.';
            if(diagnosis.status!=='unreachable'||this.retryCount>=this.retryBudget)throw Error(message);
            // Own a paused command for the pending waypoint. This cancels the
            // previous pending admission but never releases the occupied exit.
            this.index=index;f.followRouteTo(w.spline,w.progress,true,w.arrivalDirection);this.scheduleRetry(message);return;
        }
        this.index=index;f.followRouteTo(w.spline,w.progress,true,w.arrivalDirection);f.play();
        this.stateValue='traveling';this.error='';this.remaining=0;this.retryRemaining=0;
    }
    public startRoute(startIndex=0):boolean{
        if(EDITOR_NOT_IN_PREVIEW)return false;
        this.orderRecommendation=null;
        this.pendingStart=false;
        if(this.driven)return false; // use stopRoute first; no implicit takeover
        try{
            const f=this.follower;
            if(!this.live(f)||!active(f.currentSpline)||followerControllerOwner(f)!==undefined)
                throw Error('Route requires an active, unowned follower with a valid source.');
            if(!Array.isArray(this.waypoints)||this.waypoints.length<1||this.waypoints.length>128||
               !Number.isInteger(startIndex)||startIndex<0||startIndex>=this.waypoints.length||typeof this.repeat!=='boolean')
                throw Error('Route requires 1–128 waypoints and a valid start index.');
            if(!Number.isInteger(this.maxRouteRetries)||this.maxRouteRetries<0||this.maxRouteRetries>32||
               !Number.isFinite(this.retryDelay)||this.retryDelay<.05||this.retryDelay>60)throw Error('Invalid route retry policy.');
            const itinerary=Array.from(this.waypoints,w=>this.readWaypoint(w));
            if(this.requireReachableItinerary){const report=this.preview(f,itinerary,startIndex,this.repeat);if(report.status!=='reachable')throw Error(report.message);}
            this.retryBudget=this.maxRouteRetries;this.retryInterval=this.retryDelay;this.retryCount=0;this.retryRemaining=0;
            this.itinerary=itinerary;this.executionOrder=null;this.index=-1;this.visited=0;this.firstPassCount=itinerary.length-startIndex;this.repeatSnapshot=this.repeat;
            if(!claimFollowerController(f,this))throw Error('Follower already controlled.');this.driven=f;this.activate(startIndex);return true;
        }catch(error){return this.fail(error);}
    }
    public pauseRoute():boolean{
        if(EDITOR_NOT_IN_PREVIEW||!this.driven||!['traveling','dwelling','retrying'].includes(this.stateValue))return false;
        if(!this.ownsCommand())return this.fail('Follower route changed externally.',false);
        this.pausedFrom=this.stateValue as 'traveling'|'dwelling'|'retrying';this.driven.pause();this.stateValue='paused';return true;
    }
    public resumeRoute():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.stateValue!=='paused'||!this.live(this.driven))return false;
        if(!this.ownsCommand())return this.fail('Follower route changed externally.',false);
        this.stateValue=this.pausedFrom;
        if(this.stateValue==='traveling'&&!this.driven.routeArrived)this.driven.play();
        return true;
    }
    /** Explicit replan while traveling or retrying. Never cancel a live
     * traffic wait; the follower already recalculates on admission retry. */
    public replanCurrentWaypoint():boolean{
        if(EDITOR_NOT_IN_PREVIEW||!this.live(this.driven)||!['traveling','retrying'].includes(this.stateValue))return false;
        if(!this.ownsCommand())return this.fail('Follower route changed externally.',false);
        if(this.driven.routeArrived||this.driven.isWaitingForTraffic)return false;
        try{this.activate(this.index,false);return this.stateValue==='traveling';}
        catch(error){return this.fail(error);}
    }
    public stopRoute():void{
        this.clearAuthoredWaypointOrder();this.orderRecommendation=null;
        this.pendingStart=false;this.release(!EDITOR_NOT_IN_PREVIEW);this.stateValue='idle';this.index=-1;this.remaining=0;this.error='';this.itinerary=[];this.executionOrder=null;this.repeatSnapshot=false;this.visited=0;this.firstPassCount=0;this.retryCount=0;this.retryBudget=0;this.retryRemaining=0;
    }
    onEnable():void{this.clearAuthoredWaypointOrder();this.orderRecommendation=null;if(!EDITOR_NOT_IN_PREVIEW)this.pendingStart=this.playOnStart;}
    onDisable():void{
        this.stopRoute();
        if(!EDITOR_NOT_IN_PREVIEW&&this.traceRecorder?.recording)
            this.traceRecorder.stop('disabled',()=>this.getItineraryTelemetry());
    }
    onDestroy():void{this.stopRoute();this.traceRecorder=null;}
    lateUpdate(dt:number):void{
        if(EDITOR_NOT_IN_PREVIEW)return;
        // Diagnostics must never change the existing early-return/stage logic.
        // The default path allocates no callback and stores no samples.
        if(!this.traceRecorder?.recording){this.advanceItinerary(dt);return;}
        const trace=this.traceRecorder;
        try{this.advanceItinerary(dt);}
        finally{if(this.traceRecorder===trace&&trace.recording)trace.tick(dt,()=>this.getItineraryTelemetry());}
    }
    private advanceItinerary(dt:number):void{
        if(this.pendingStart){this.pendingStart=false;this.startRoute();return;}
        if(!this.driven)return;
        const f=this.driven;
        try{
            if(!this.live(f)||this.follower!==f||!this.ownsCommand()){
                this.fail('Follower disabled, replaced or route changed externally.',this.ownsCommand());return;
            }
            if(this.stateValue==='paused')return;
            if(!active(this.itinerary[this.index]?.spline)){this.fail('Active waypoint became invalid.');return;}
            const w=this.itinerary[this.index];
            const correctArrival=()=>f.currentSpline===w.spline&&Math.abs(f.currentProgress-w.progress)<=1e-8&&f.travelDirection===w.arrivalDirection;
            if(this.stateValue==='traveling'){
                if(f.routeArrived){
                    if(w.arrivalDirection!==undefined&&!correctArrival()){this.fail('Directional waypoint arrival mismatch.');return;}
                    f.pause();this.visited++;this.remaining=this.itinerary[this.index].dwellSeconds;this.stateValue='dwelling';
                }else if(!f.isPlaying)this.scheduleRetry(f.routeNavigationError||'Follower stopped before waypoint arrival.');
                return;
            }
            if(this.stateValue==='retrying'){
                if(f.isPlaying){this.fail('Follower resumed externally during route retry.');return;}
                if(!Number.isFinite(dt)||dt<0)return;
                this.retryRemaining=Math.max(0,this.retryRemaining-dt);
                if(this.retryRemaining>0)return;
                this.retryCount++;this.activate(this.index,false);return;
            }
            if(this.stateValue!=='dwelling')return;
            if(w.arrivalDirection!==undefined&&(!f.routeArrived||!correctArrival())){this.fail('Directional waypoint changed during dwell.');return;}
            if(f.isPlaying){this.fail('Follower resumed externally during waypoint dwell.');return;}
            if(!Number.isFinite(dt)||dt<0)return;
            this.remaining=Math.max(0,this.remaining-dt);
            if(this.remaining>0)return;
            const next=this.index+1;
            if(next<this.itinerary.length)this.activate(next);
            else if(this.repeatSnapshot)this.activate(0);
            else {this.release(true);this.stateValue='completed';}
        }catch(error){this.fail(error);}
    }
}
