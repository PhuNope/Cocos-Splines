import {_decorator,Component,Node,Vec3,Quat,CCBoolean,CCInteger} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from '../Core/SplineContainer';
import {headwayWorldArc} from '../Core/SplineHeadwayWorldArc';
import {createWorldFrameField} from '../Core/SplineWorldFrames';
import {compileTrainRoute,locateTrainCars,locateTrainDistance,trainChordAxes,solveTrainWheelbase,solveTrainCoupler,trainCouplerGapRange,advanceTrainSlackMotion,advanceTrainSlackPropagation,reconcileTrainTrafficSlack,advanceTrainEndpointSlack,planTrainTrafficBrake,compileTrainCouplerBudget,compileTrainCouplerLayout,trainTrafficEnvelope,compileTrainAuthoredTrafficFootprint,compileTrainDynamicAuthoredTrafficFootprint,compileTrainCoupledTrafficFootprint,compileTrainDynamicCoupledTrafficFootprint,normalizeTrainHead,advanceTrainHead,MAX_TRAIN_CARS,MAX_TRAIN_LEGS} from '../Core/SplineTrainMath';
import type {TrainRouteMetric,TrainCarLocation,TrainSpacingLayout,TrainCouplerOffsets,TrainSlackMotion,TrainTrafficFootprintExtent,TrainAuthoredTrafficFootprint,TrainTrafficEnvelope} from '../Core/SplineTrainMath';
import {compileTrainSpacing,compileTrainLengthSpacing,normalizeSpacedTrainHead,locateSpacedTrainCars,advanceSpacedTrainHead} from '../Core/SplineTrainMath';
import {trainTailOffset,trainHistoryDiscardCount,compileTrainDynamicBounds} from '../Core/SplineTrainMath';
import {SplineJunction,JunctionExitDirection,JunctionTrafficSignal} from './SplineJunction';
import {SplineTrainTrafficBinding} from '../Core/SplineTrainTrafficBinding';
import type {TrainTrafficTransition} from '../Core/SplineTrainTrafficBinding';
const {ccclass,property,menu}=_decorator;
@ccclass('Splines.SplineTrainLeg')
export class SplineTrainLeg {
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    @property({type:CCBoolean}) backwards=false;
    @property({type:SplineJunction,tooltip:'Traffic: junction into this leg. First leg is seam junction for fixed loops; empty for open routes.'}) entryJunction:SplineJunction|null=null;
    @property({type:CCInteger,min:0,tooltip:'Link index on the previous leg at its travel endpoint.'}) junctionEntryIndex=0;
    @property({type:CCInteger,min:0,tooltip:'Destination link index at this leg start.'}) junctionExitIndex=1;
}
/** Optional visual bogie pair, keyed by car identity (not array index). */
@ccclass('Splines.SplineTrainBogieBinding')
export class SplineTrainBogieBinding {
    @property({type:Node,tooltip:'Car body from the Cars array.'}) car:Node|null=null;
    @property({type:Node,tooltip:'Front bogie pivot, a direct child of Car.'}) front:Node|null=null;
    @property({type:Node,tooltip:'Rear bogie pivot, a direct child of Car.'}) rear:Node|null=null;
    @property({tooltip:'Local Euler correction for both bogie pivots.'}) rotationOffset=new Vec3();
}
/** Optional per-car world-arc orientation span, keyed by Node identity. */
@ccclass('Splines.SplineTrainOrientationOverride')
export class SplineTrainOrientationOverride {
    @property({type:Node,tooltip:'Car body from the Cars array.'}) car:Node|null=null;
    @property({min:0,max:10000,tooltip:'Per-car arc span, or chord length in Rigid Wheelbase mode. 0 uses tangent.'}) span=0;
}
/** Per-car gap to preceding car, keyed by identity. Head gap is loop-only. */
@ccclass('Splines.SplineTrainSpacingOverride')
export class SplineTrainSpacingOverride {
    @property({type:Node,tooltip:'Car body from Cars. Head row sets the minimum loop gap.'}) car:Node|null=null;
    @property({min:.01,max:10000,tooltip:'World-arc gap ahead of this car. Head gap is ignored on open routes.'}) spacing=3;
}
/** Nominal symmetric car length in world-arc units, keyed by body Node. */
@ccclass('Splines.SplineTrainLengthOverride')
export class SplineTrainLengthOverride {
    @property({type:Node,tooltip:'Car body from the Cars array.'}) car:Node|null=null;
    @property({min:.01,max:5000,tooltip:'Nominal total car length in world-arc units.'}) length=2;
}
/** Optional asymmetric nominal longitudinal anchors, keyed by body Node. */
@ccclass('Splines.SplineTrainCouplerOffset')
export class SplineTrainCouplerOffset {
    @property({type:Node,tooltip:'Car body from the Cars array.'}) car:Node|null=null;
    @property({min:0,max:5000,tooltip:'World distance from body midpoint toward its front.'}) front=1;
    @property({min:0,max:5000,tooltip:'World distance from body midpoint toward its rear.'}) rear=1;
}
/** Explicit per-car arc extensions, keyed by body Node. */
@ccclass('Splines.SplineTrainTrafficFootprint')
export class SplineTrainTrafficFootprint {
    @property({type:Node,tooltip:'Car body from the Cars array.'}) car:Node|null=null;
    @property({min:0,max:10000,tooltip:'Additional arc reach ahead of the center, or beyond the rigid wheelbase sample window.'}) front=0;
    @property({min:0,max:10000,tooltip:'Additional arc reach behind the center, or beyond the rigid wheelbase sample window.'}) rear=0;
}
/** Detached effective pivot configuration in Cars order, with no mutable Vec3 aliases. */
interface TrainTrafficBogieSnapshot {
    readonly front:Node;
    readonly rear:Node;
    readonly x:number;
    readonly y:number;
    readonly z:number;
}
interface TrainTrafficCouplerSnapshot {
    readonly lengths:readonly number[];
    readonly anchors:readonly TrainCouplerOffsets[];
    readonly gap:number;
    readonly slack:number;
    readonly dynamic:boolean;
    readonly propagate:boolean;
    readonly autoBrakeForTraffic:boolean;
}
interface PreparedTrafficFootprint {
    readonly plan:TrainAuthoredTrafficFootprint;
    readonly rows:readonly TrainTrafficFootprintExtent[];
    readonly spans:readonly number[];
    readonly bogies:readonly (TrainTrafficBogieSnapshot|null)[];
    readonly couplers:TrainTrafficCouplerSnapshot|null;
}
type FrameField=ReturnType<typeof createWorldFrameField>;
interface PreparedLeg {spline:SplineContainer;backwards:boolean;arc:ReturnType<typeof headwayWorldArc>;field:FrameField}
interface PreparedRoute {legs:PreparedLeg[];metric:TrainRouteMetric;gap:number;angle:number}
interface Pose {node:Node;position:Vec3;rotation:Quat;rotate:boolean}
export interface TrainHistoryLeg {spline:SplineContainer;backwards:boolean;start:number;end:number;entryJunction:SplineJunction|null;junctionEntryIndex:number;junctionExitIndex:number}
const v=(p:{x:number;y:number;z:number},sign=1)=>new Vec3(p.x*sign,p.y*sign,p.z*sign);
const finite=(p:{x:number;y:number;z:number})=>[p.x,p.y,p.z].every(Number.isFinite);
const ancestor=(a:Node,b:Node):boolean=>{
    let depth=0;
    for(let n:Node|null=b;n;n=n.parent){if(n===a)return true;if(++depth>256)throw Error('Train node hierarchy too deep.');}
    return false;
};
/** Runtime fixed-route consist. All car Nodes must be independent transforms,
 * without a competing Animate/Positioner/physics writer. No Editor mutation.
 */
@ccclass('Splines.SplineTrainController')
@menu('Splines/Spline Train Controller')
export class SplineTrainController extends Component {
    @property({type:[SplineTrainLeg],tooltip:'Ordered continuous full spline legs. Backwards reverses travel orientation.'})
    legs:SplineTrainLeg[]=[];
    @property({type:[Node],tooltip:'Locomotive followed by wagons. Assign independent Nodes; no competing transform writer.'})
    cars:Node[]=[];
    @property({min:.01,max:10000,tooltip:'Distance between car centers along world arc length.'}) centerSpacing=3;
    @property({type:[SplineTrainSpacingOverride],tooltip:'Per-car center gaps. Unlisted cars use Center Spacing. Fixed or dynamic routes.'})
    spacingOverrides:SplineTrainSpacingOverride[]=[];
    @property({type:CCBoolean,tooltip:'Derive center spacing from nominal car lengths and gap. Fixed or dynamic routes.'})
    useCarLengths=false;
    @property({min:.01,max:5000,tooltip:'Nominal length of cars without a length override.'}) defaultCarLength=2;
    @property({min:0,max:5000,tooltip:'Extra world-arc gap between nominal car ends.'}) couplingGap=.5;
    @property({type:[SplineTrainLengthOverride],tooltip:'Optional per-car nominal lengths when Use Car Lengths is enabled.'})
    lengthOverrides:SplineTrainLengthOverride[]=[];
    @property({min:0,max:10000,tooltip:'World arc units per second.'}) speed=4;
    @property({min:0,tooltip:'Initial head route distance. Open route clamps to fit the complete train.'}) startDistance=12;
    @property({type:CCBoolean,tooltip:'Only continuous closed routes can loop.'}) loopRoute=false;
    @property({type:CCBoolean}) playOnStart=true;
    @property({type:CCBoolean}) alignToRoute=true;
    @property({min:0,max:10000,tooltip:'Sample arc span, or world chord length in Rigid Wheelbase mode. 0 uses tangent.'}) orientationSpan=0;
    @property({type:[SplineTrainOrientationOverride],tooltip:'Optional per-car span overrides. Unlisted cars use Orientation Span.'})
    orientationOverrides:SplineTrainOrientationOverride[]=[];
    @property({type:[SplineTrainBogieBinding],tooltip:'Optional front/rear visual pivots. Requires positive effective span.'})
    bogieBindings:SplineTrainBogieBinding[]=[];
    @property({type:CCBoolean,tooltip:'Chord midpoint. Fixed non-traffic or authored rigid traffic; all spans positive.'})
    centerOnBogieChord=false;
    @property({type:CCBoolean,tooltip:'Solve fixed world bogie separation. Requires Center On Bogie Chord and positive spans.'})
    rigidWheelbase=false;
    @property({type:CCBoolean,tooltip:'Solve coupler gaps. Lengths, rigid wheelbase, max 16 cars; traffic needs authored footprint.'})
    constrainCouplers=false;
    @property({min:0,max:5000,tooltip:'Allowed gap deviation either way. 0 uses exact coupling. Active with Constrain Couplers.'})
    couplerSlack=0;
    @property({type:CCBoolean,tooltip:'Ramp speed and bias slack. Authored traffic uses a hard stop at denied gates.'})
    dynamicCouplerSlack=false;
    @property({type:CCBoolean,tooltip:'Pass slack response through each pair in order. Seek or restart after enabling or reordering.'})
    propagateCouplerSlack=false;
    @property({type:CCBoolean,tooltip:'Brake at the nominal open end. Dynamic Coupler Slack, non-traffic only.'})
    autoBrakeAtEnd=false;
    @property({type:CCBoolean,tooltip:'Brake for denied gates and undecided/final endpoints. Requires authored dynamic slack traffic.'})
    autoBrakeForTraffic=false;
    @property({min:.01,max:10000,tooltip:'Acceleration toward Speed in world units per second squared.'})
    driveAcceleration=4;
    @property({min:.01,max:10000,tooltip:'Deceleration toward Speed in world units per second squared.'})
    driveDeceleration=6;
    @property({min:.01,max:60,tooltip:'Slack response time in seconds. Smaller values react more quickly.'})
    slackResponseTime=.3;
    @property({type:[SplineTrainCouplerOffset],tooltip:'Optional asymmetric anchors. Unlisted cars use half length. Active with Constrain Couplers.'})
    couplerOffsets:SplineTrainCouplerOffset[]=[];
    @property({tooltip:'Additional local Euler rotation applied to every car.'}) rotationOffset=new Vec3();
    @property({min:0,max:1,tooltip:'Maximum world gap between consecutive route leg endpoints.'}) maxJoinGap=.01;
    @property({min:0,max:180,tooltip:'Maximum travel tangent angle between route legs.'}) maxJoinAngle=30;
    @property({type:CCBoolean,tooltip:'Every join requires explicit junction links, including the first leg on fixed loops.'}) enableTraffic=false;
    @property({type:CCBoolean,tooltip:'Reserve arc extents for traffic. Length mode requires Constrain Couplers.'})
    useAuthoredTrafficFootprint=false;
    @property({type:[SplineTrainTrafficFootprint],tooltip:'One row per car when enabled. Front/Rear are arc distances, not mesh bounds.'})
    trafficFootprints:SplineTrainTrafficFootprint[]=[];
    @property({min:.001,max:1,tooltip:'Junction stop margin, plus front extent in Length or Authored Footprint mode.'}) trafficStopGap=.05;
    @property({min:0,max:10000,tooltip:'Extra arc beyond the reserved rear extent before releasing a junction.'}) trafficTailClearance=.5;
    @property({type:CCBoolean,tooltip:'Manual endpoint junction branching; exactly one initial leg, open route and traffic required.'}) dynamicRouting=false;
    private dynamicLegs:SplineTrainLeg[]=[];
    private dynamicInitial:SplineTrainLeg|null=null;
    private historyOffset=0;
    private discardedLegs=0;
    private pendingLeg:SplineTrainLeg|null=null;
    private dynamicFinished=false;
    private readonly traffic=new SplineTrainTrafficBinding();
    private trafficRoute:PreparedRoute|null=null;
    private trafficLayout:TrainTrafficTransition[]=[];
    private trafficCars:Node[]=[];
    private trafficSpacing=0;
    private trafficSpacingLayout:TrainSpacingLayout|null=null;
    private committedTrafficEnvelope:TrainTrafficEnvelope|null=null;
    private committedFootprintRows:readonly TrainTrafficFootprintExtent[]|null=null;
    private committedFootprintSpans:readonly number[]|null=null;
    private committedTrafficBogies:readonly (TrainTrafficBogieSnapshot|null)[]|null=null;
    private committedTrafficCouplers:TrainTrafficCouplerSnapshot|null=null;
    private trafficClearance=0;
    private trafficStopMargin=0;
    private completedLaps=0;
    private route:PreparedRoute|null=null;
    private head=0;
    private playing=false;
    private initialized=false;
    private error='';
    private locations:TrainCarLocation[]=[];
    private slackMotion:TrainSlackMotion={speed:0,bias:0};
    private slackPropagation:{cars:Node[];downstream:readonly number[]}|null=null;
    /** Last committed modeled speed and bias; pause freezes both. */
    public get dynamicSpeed():number{return this.dynamicCouplerSlack?this.slackMotion.speed:0;}
    public get dynamicSlackBias():number{return this.dynamicCouplerSlack?this.slackMotion.bias:0;}
    /** Detached committed pair biases, in the last successful Cars order. */
    public getCouplerSlackBiases():number[]{
        if(!this.dynamicCouplerSlack)return [];
        if(!this.propagateCouplerSlack)return Array.from({length:Math.max(0,this.cars.length-1)},()=>this.slackMotion.bias);
        const state=this.slackPropagation;
        return state&&state.cars.length>1?[this.slackMotion.bias,...state.downstream]:[];
    }
    public get currentDistance():number{return this.head+this.historyOffset;}
    /** Origin of retained history in cumulative route coordinates. */
    public get historyStartDistance():number{return this.historyOffset;}
    public get historyDiscardedLegs():number{return this.discardedLegs;}
    public get routeLength():number{return this.route?this.route.metric.length+this.historyOffset:0;}
    public get isPlaying():boolean{return this.playing;}
    public get lastError():string{return this.error;}
    public get trafficCompletedLaps():number{return this.completedLaps;}
    public get trafficWaiting():boolean{return this.traffic.waitingIndex>=0;}
    public get trafficReservations():number{return this.traffic.reservedCount;}
    public getCarLocations():TrainCarLocation[]{return this.locations.map(p=>({...p,routeDistance:p.routeDistance+this.historyOffset}));}
    public get awaitingRouteChoice():boolean{return this.dynamicLegs.length>0&&!this.dynamicFinished&&!this.pendingLeg&&!!this.route&&!!this.committedTrafficEnvelope&&this.head>=this.route.metric.length-this.committedTrafficEnvelope.stopGap;}
    public getRouteHistory():TrainHistoryLeg[]{
        const config=this.dynamicLegs.length?this.dynamicLegs:this.legs;
        return (this.route?.legs??[]).map((l,i)=>({spline:l.spline,backwards:l.backwards,start:this.route!.metric.legs[i].start+this.historyOffset,end:this.route!.metric.legs[i].end+this.historyOffset,
            entryJunction:config[i]?.entryJunction??null,junctionEntryIndex:config[i]?.junctionEntryIndex??0,junctionExitIndex:config[i]?.junctionExitIndex??1}));
    }
    private get authoredRigidTraffic():boolean{
        return this.enableTraffic&&this.useAuthoredTrafficFootprint&&this.rigidWheelbase;
    }
    private prepare(config:ReadonlyArray<SplineTrainLeg>=this.legs):PreparedRoute{
        if(this.autoBrakeForTraffic&&(!this.authoredRigidTraffic||!this.dynamicCouplerSlack||!this.constrainCouplers))
            throw Error('Auto Brake For Traffic requires authored dynamic coupler traffic.');
        if(!Array.isArray(config)||config.length<1||config.length>MAX_TRAIN_LEGS||
           !Array.isArray(this.cars)||this.cars.length<1||this.cars.length>MAX_TRAIN_CARS||
           !Number.isFinite(this.maxJoinGap)||this.maxJoinGap<0||this.maxJoinGap>1||
           !Number.isFinite(this.maxJoinAngle)||this.maxJoinAngle<0||this.maxJoinAngle>180)
            throw Error('Invalid train route/car/continuity settings.');
        if(this.useAuthoredTrafficFootprint&&(!this.enableTraffic||(this.useCarLengths&&!this.constrainCouplers)))
            throw Error('Authored train footprint requires traffic; length mode requires Constrain Couplers.');
        if(!Number.isFinite(this.orientationSpan)||this.orientationSpan<0||this.orientationSpan>10000)
            throw Error('Invalid train orientation span.');
        if(this.orientationSpan>0&&(this.enableTraffic||this.dynamicRouting)&&!this.authoredRigidTraffic)
            throw Error('Train orientation span currently requires a fixed non-traffic route or authored rigid traffic.');
        if(this.authoredRigidTraffic&&(!finite(this.rotationOffset)||this.rotationOffset.x!==0||this.rotationOffset.y!==0||this.rotationOffset.z!==0))
            throw Error('Authored rigid train traffic requires zero body rotation offset.');
        if(this.constrainCouplers&&(!this.useCarLengths||!this.rigidWheelbase||(this.enableTraffic&&!this.authoredRigidTraffic)||(this.dynamicRouting&&!this.authoredRigidTraffic)||
            this.cars.length>16||!Number.isFinite(this.couplingGap)||this.couplingGap<.01||this.couplingGap>5000||
            !finite(this.rotationOffset)||this.rotationOffset.x!==0||this.rotationOffset.y!==0||this.rotationOffset.z!==0))
            throw Error('Train coupler constraint requires lengths, rigid wheelbase, positive gap, zero body offset and at most 16 cars; traffic and dynamic routing require authored footprint.');
        if(this.dynamicCouplerSlack){
            if(this.enableTraffic&&this.autoBrakeAtEnd)throw Error('Automatic endpoint braking is unsupported in dynamic coupler traffic.');
            if(!this.constrainCouplers||this.couplerSlack<=0)throw Error('Train dynamic slack requires Constrain Couplers and positive Coupler Slack.');
            advanceTrainSlackMotion(this.slackMotion,this.speed,this.driveAcceleration,this.driveDeceleration,this.slackResponseTime,0);
        }
        if(this.autoBrakeAtEnd&&(!this.dynamicCouplerSlack||this.loopRoute))
            throw Error('Train automatic endpoint braking requires dynamic slack on an open route.');
        if(this.rigidWheelbase&&!this.centerOnBogieChord)
            throw Error('Train rigid wheelbase requires Center On Bogie Chord.');
        if(this.centerOnBogieChord&&(!this.alignToRoute||((this.enableTraffic||this.dynamicRouting)&&!this.authoredRigidTraffic)))
            throw Error('Train chord midpoint requires Align To Route, positive span and fixed non-traffic route or authored rigid traffic.');
        const carSet=new Set<Node>();
        for(const car of this.cars){
            if(!car||car.isValid===false||carSet.has(car))throw Error('Train requires unique valid car Nodes.');
            for(const other of carSet)if(ancestor(car,other)||ancestor(other,car))throw Error('Train cars must not be ancestors of each other.');
            carSet.add(car);
        }
        this.resolveSpacingLayout();
        this.resolveOrientationSpans(carSet);
        this.validateBogieBindings(carSet,config);
        const cached=this.route,old=new Map<SplineContainer,PreparedLeg>();
        for(const l of cached?.legs??[])old.set(l.spline,l);
        const prepared:PreparedLeg[]=[];
        for(const leg of config){
            const spline=leg?.spline;
            if(!spline||spline.count<2||spline.node.isValid===false||spline.enabled===false||spline.node.activeInHierarchy===false||typeof leg.backwards!=='boolean')
                throw Error('Train requires active spline legs, no missing slots.');
            for(const car of carSet){
                if(ancestor(car,spline.node))throw Error('Train car cannot contain a route source.');
                // A proposed or committed gate must not move with any car,
                // including descendants of its visual bogie pivots.
                const junctionNode=leg.entryJunction?.node;
                if(this.enableTraffic&&junctionNode&&ancestor(car,junctionNode))
                    throw Error('Train car cannot contain a traffic junction source.');
            }
            const arc=headwayWorldArc(spline),prior=old.get(spline);
            const field=prior?.arc===arc?prior.field:createWorldFrameField(spline,0,1,Math.min(1024,arc.length-1));
            const entry={spline,backwards:leg.backwards,arc,field};prepared.push(entry);old.set(spline,entry);
        }
        if(cached&&cached.metric.loop===this.loopRoute&&cached.gap===this.maxJoinGap&&cached.angle===this.maxJoinAngle&&
           cached.legs.length===prepared.length&&prepared.every((l,i)=>l.spline===cached.legs[i].spline&&l.arc===cached.legs[i].arc&&l.backwards===cached.legs[i].backwards))
            return cached;
        const endpoint=(leg:PreparedLeg,end:boolean)=>{
            const p=(end!==leg.backwards)?1:0;
            const f=leg.field.at(p),sign=leg.backwards?-1:1;
            return {p:f.position,t:v(f.tangent,sign)};
        };
        const joins=this.loopRoute?prepared.length:prepared.length-1;
        for(let i=0;i<joins;i++){
            const a=endpoint(prepared[i],true),b=endpoint(prepared[(i+1)%prepared.length],false);
            const gap=Math.hypot(a.p.x-b.p.x,a.p.y-b.p.y,a.p.z-b.p.z);
            const dot=Vec3.dot(a.t,b.t);
            const angle=Math.acos(Math.max(-1,Math.min(1,dot)))*180/Math.PI;
            if(!Number.isFinite(gap)||!Number.isFinite(angle)||gap>this.maxJoinGap||angle>this.maxJoinAngle+1e-6)
                throw Error('Train route discontinuity at leg '+(i+1)+': gap or tangent angle exceeds limit.');
        }
        return {legs:prepared,metric:compileTrainRoute(prepared,this.loopRoute),gap:this.maxJoinGap,angle:this.maxJoinAngle};
    }
    private resolveCarLengths():number[]{
        if(!Array.isArray(this.lengthOverrides)||this.lengthOverrides.length>this.cars.length||
           !Number.isFinite(this.defaultCarLength)||this.defaultCarLength<.01||this.defaultCarLength>5000)
            throw Error('Invalid train length settings.');
        const cars=new Set(this.cars),lengths=new Map<Node,number>();
        for(const row of this.lengthOverrides){
            if(!row?.car||!cars.has(row.car)||lengths.has(row.car)||!Number.isFinite(row.length)||row.length<.01||row.length>5000)
                throw Error('Invalid or duplicate train length override.');
            lengths.set(row.car,row.length);
        }
        return this.cars.map(car=>lengths.get(car)??this.defaultCarLength);
    }
    private resolveCouplerOffsets(lengths:readonly number[]):TrainCouplerOffsets[]|undefined{
        if(!Array.isArray(this.couplerOffsets)||this.couplerOffsets.length>this.cars.length)
            throw Error('Invalid train coupler offset count.');
        if(!this.couplerOffsets.length)return undefined;
        const cars=new Set(this.cars),offsets=new Map<Node,TrainCouplerOffsets>();
        for(const row of this.couplerOffsets){
            if(!row?.car||!cars.has(row.car)||offsets.has(row.car)||
                ![row.front,row.rear].every(v=>Number.isFinite(v)&&v>=0&&v<=5000))
                throw Error('Invalid or duplicate train coupler offset.');
            offsets.set(row.car,{front:row.front,rear:row.rear});
        }
        return this.cars.map((car,i)=>offsets.get(car)??{front:lengths[i]*.5,rear:lengths[i]*.5});
    }
    private resolveSpacingLayout():TrainSpacingLayout|null{
        if(!Array.isArray(this.spacingOverrides)||this.spacingOverrides.length>this.cars.length)
            throw Error('Invalid train spacing override count.');
        if(this.useCarLengths){
            if(this.spacingOverrides.length)throw Error('Train length mode cannot combine with Spacing Overrides.');
            const lengths=this.resolveCarLengths();
            if(this.constrainCouplers){
                trainCouplerGapRange(this.couplingGap,this.couplerSlack);
                return compileTrainCouplerLayout(lengths,this.couplingGap,this.resolveCouplerOffsets(lengths)).spacing;
            }
            return compileTrainLengthSpacing(lengths,this.couplingGap);
        }
        if(!this.spacingOverrides.length)return null;
        // Validate the legacy default even if every car has an override.
        trainTailOffset(this.cars.length,this.centerSpacing);
        const cars=new Set(this.cars),gaps=new Map<Node,number>();
        for(const row of this.spacingOverrides){
            if(!row?.car||!cars.has(row.car)||gaps.has(row.car)||!Number.isFinite(row.spacing)||row.spacing<.01||row.spacing>10000)
                throw Error('Invalid or duplicate train spacing override.');
            gaps.set(row.car,row.spacing);
        }
        return compileTrainSpacing(this.cars.map(car=>gaps.get(car)??this.centerSpacing));
    }
    private resolveOrientationSpans(cars:ReadonlySet<Node>):Map<Node,number>{
        if(!Array.isArray(this.orientationOverrides)||this.orientationOverrides.length>cars.size)
            throw Error('Invalid train orientation override count.');
        if(this.orientationOverrides.length&&(this.enableTraffic||this.dynamicRouting)&&!this.authoredRigidTraffic)
            throw Error('Train orientation overrides require a fixed non-traffic route or authored rigid traffic.');
        const spans=new Map<Node,number>();
        for(const row of this.orientationOverrides){
            if(!row?.car||!cars.has(row.car)||spans.has(row.car)||!Number.isFinite(row.span)||row.span<0||row.span>10000)
                throw Error('Invalid or duplicate train orientation override.');
            spans.set(row.car,row.span);
        }
        if(this.centerOnBogieChord&&[...cars].some(car=>(spans.get(car)??this.orientationSpan)<=0))
            throw Error('Train chord midpoint requires a positive effective span for every car.');
        return spans;
    }
    private validateBogieBindings(cars:ReadonlySet<Node>,config:ReadonlyArray<SplineTrainLeg>):void{
        if(!Array.isArray(this.bogieBindings)||this.bogieBindings.length>cars.size)
            throw Error('Invalid train bogie binding count.');
        if(!this.bogieBindings.length)return;
        if((this.enableTraffic||this.dynamicRouting)&&!this.authoredRigidTraffic)
            throw Error('Train bogie bindings require fixed non-traffic or authored rigid traffic.');
        const bound=new Set<Node>(),pivots=new Set<Node>();
        for(const binding of this.bogieBindings){
            const car=binding?.car,front=binding?.front,rear=binding?.rear;
            if(!car||!cars.has(car)||bound.has(car)||!front||!rear||front===rear||
                !finite(binding.rotationOffset))
                throw Error('Invalid or duplicate train bogie binding.');
            bound.add(car);
            for(const pivot of [front,rear]){
                if(pivot.isValid===false||pivot.parent!==car||cars.has(pivot)||pivots.has(pivot)||
                    ancestor(pivot,this.node)||config.some(l=>l?.spline&&ancestor(pivot,l.spline.node)))
                    throw Error('Train bogie pivots must be unique direct children, outside route/controller sources.');
                pivots.add(pivot);
            }
        }
    }
    private resolveTrafficFootprint(route:PreparedRoute,spacing:TrainSpacingLayout|null):PreparedTrafficFootprint|null{
        if(!this.useAuthoredTrafficFootprint)return null;
        if(!Array.isArray(this.trafficFootprints)||this.trafficFootprints.length!==this.cars.length)
            throw Error('Authored train footprint requires one row per car.');
        const cars=new Set(this.cars),byCar=new Map<Node,TrainTrafficFootprintExtent>();
        for(const row of this.trafficFootprints){
            if(!row?.car||!cars.has(row.car)||byCar.has(row.car)||
               ![row.front,row.rear].every(v=>Number.isFinite(v)&&v>=0&&v<=10000))
                throw Error('Invalid or duplicate train traffic footprint row.');
            byCar.set(row.car,Object.freeze({front:row.front,rear:row.rear}));
        }
        const rows=Object.freeze(this.cars.map(car=>byCar.get(car)!));
        const layout=spacing??compileTrainSpacing(this.cars.map(()=>this.centerSpacing));
        // Preserve nominal loop seam fit separately from the authored bounds.
        normalizeSpacedTrainHead(route.metric,0,layout);
        // Retained dynamic history is not a fresh first-gate admission interval.
        const firstGate=!this.dynamicRouting&&(route.metric.loop||route.legs.length>1)?route.metric.legs[0].end:null;
        const overrides=this.resolveOrientationSpans(cars);
        const spans=Object.freeze(this.cars.map(car=>this.authoredRigidTraffic?(overrides.get(car)??this.orientationSpan):0));
        if(this.authoredRigidTraffic&&spans.some(span=>span<.01||span>=route.metric.length))
            throw Error('Invalid authored rigid train traffic wheelbase span.');
        let couplers:TrainTrafficCouplerSnapshot|null=null;
        if(this.constrainCouplers){
            const lengths=Object.freeze(this.resolveCarLengths());
            const anchors=Object.freeze((this.resolveCouplerOffsets(lengths)??lengths.map(length=>({front:length*.5,rear:length*.5})))
                .map(a=>Object.freeze({front:a.front,rear:a.rear})));
            trainCouplerGapRange(this.couplingGap,this.couplerSlack);
            couplers=Object.freeze({lengths,anchors,gap:this.couplingGap,slack:this.couplerSlack,
                dynamic:this.dynamicCouplerSlack,propagate:this.dynamicCouplerSlack&&this.propagateCouplerSlack,
                autoBrakeForTraffic:this.autoBrakeForTraffic});
        }
        const plan=couplers?(this.dynamicRouting?
            compileTrainDynamicCoupledTrafficFootprint(route.metric,couplers.lengths,couplers.gap,
                spans,rows,this.trafficStopGap,this.trafficTailClearance,couplers.anchors):
            compileTrainCoupledTrafficFootprint(route.metric,couplers.lengths,couplers.gap,
                spans,rows,this.trafficStopGap,this.trafficTailClearance,firstGate,couplers.anchors)):
            this.dynamicRouting?compileTrainDynamicAuthoredTrafficFootprint(route.metric,layout.offsets,spans,rows,this.trafficStopGap,this.trafficTailClearance):
            compileTrainAuthoredTrafficFootprint(route.metric,layout.offsets,spans,rows,this.trafficStopGap,this.trafficTailClearance,firstGate);
        const bindings=new Map(this.bogieBindings.map(b=>[b.car!,b]));
        const bogies=Object.freeze(this.cars.map(car=>{
            const binding=bindings.get(car);
            if(!binding)return null;
            const {x,y,z}=binding.rotationOffset;
            return Object.freeze({front:binding.front!,rear:binding.rear!,x,y,z});
        }));
        return {plan,rows,spans,bogies,couplers};
    }
    private trafficTransitions(route:PreparedRoute,configs:ReadonlyArray<SplineTrainLeg>=this.legs,committedCount=0,
        footprint:PreparedTrafficFootprint|null=null):TrainTrafficTransition[]{
        if(route.metric.loop&&this.dynamicRouting)throw Error('Dynamic train traffic currently requires an open route.');
        if(!Number.isFinite(this.trafficStopGap)||this.trafficStopGap<.001||this.trafficStopGap>1||
           !Number.isFinite(this.trafficTailClearance)||this.trafficTailClearance<0||this.trafficTailClearance>10000)
            throw Error('Invalid train traffic clearances.');
        const envelope=footprint?.plan??trainTrafficEnvelope(this.cars.length,this.centerSpacing,this.trafficStopGap,this.resolveSpacingLayout());
        const transitions:TrainTrafficTransition[]=[];
        const count=route.legs.length,loop=route.metric.loop;
        if(loop&&route.metric.length<=envelope.tailOffset+this.trafficTailClearance+envelope.stopGap)
            throw Error('Train loop needs room for tail clearance and stop margin.');
        // Internal joins in ascending distance, then the last-to-first seam.
        for(let step=1;step<(loop?count+1:count);step++){
            const i=step%count,config=configs[i],junction=config.entryJunction,a=config.junctionEntryIndex,b=config.junctionExitIndex;
            if(!junction||junction.enabled===false||junction.node?.isValid===false||
               !SplineJunction.active.has(junction)||!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||a===b)
                throw Error('Train traffic requires an active junction and distinct link indexes at leg '+(i+1)+'.');
            const entry=junction.connections[a],exit=junction.connections[b],previous=route.legs[(i+count-1)%count],next=route.legs[i];
            const from=previous.backwards?0:1,to=next.backwards?1:0;
            if(!entry||!exit||entry.spline!==previous.spline||exit.spline!==next.spline||
               Math.abs(entry.getProgress()-from)>1e-6||Math.abs(exit.getProgress()-to)>1e-6)
                throw Error('Train traffic junction links must match the route leg endpoints.');
            const dir=exit.exitDirection===JunctionExitDirection.Forward?false:exit.exitDirection===JunctionExitDirection.Backward?true:previous.backwards;
            if(i>=committedCount&&dir!==next.backwards)throw Error('Train traffic junction exit direction conflicts with route.');
            if(!Number.isInteger(exit.maxFollowers)||exit.maxFollowers<0||exit.maxFollowers>4096||
               ![JunctionTrafficSignal.Green,JunctionTrafficSignal.Red,JunctionTrafficSignal.Yellow].includes(exit.trafficSignal))
                throw Error('Invalid train traffic exit capacity or signal.');
            if(transitions.some(t=>t.junction===junction&&t.exitIndex===b))throw Error('Train traffic route cannot repeat a reserved exit.');
            const distance=i===0?route.metric.length:route.metric.legs[i].start;
            if(route.metric.legs[i].length<=envelope.stopGap)throw Error('Train traffic leg is shorter than the stop margin.');
            // A blocked train must fit before its first junction. Leave a
            // strictly positive route distance between head and the gate.
            if(step===1&&(!this.dynamicRouting||this.historyOffset===0)&&distance-envelope.stopGap<envelope.tailOffset)
                throw Error('Train does not fit before first traffic junction.');
            transitions.push({distance,junction,exitIndex:b,capacity:exit.maxFollowers,green:exit.trafficSignal===JunctionTrafficSignal.Green});
        }
        return transitions;
    }
    private verifyTrafficLayout(route:PreparedRoute,transitions:TrainTrafficTransition[],footprint:PreparedTrafficFootprint|null=null):void{
        const spacing=this.resolveSpacingLayout(),committed=this.trafficSpacingLayout;
        const sameSpacing=(!spacing&&!committed)||!!(spacing&&committed&&spacing.tail===committed.tail&&
            spacing.loopMinimum===committed.loopMinimum&&spacing.openFront===committed.openFront&&spacing.openRear===committed.openRear&&
            spacing.offsets.length===committed.offsets.length&&spacing.offsets.every((d,i)=>d===committed.offsets[i]));
        const rows=footprint?.rows??null,oldRows=this.committedFootprintRows;
        const sameFootprint=(!rows&&!oldRows)||!!(rows&&oldRows&&rows.length===oldRows.length&&
            rows.every((row,i)=>row.front===oldRows[i].front&&row.rear===oldRows[i].rear));
        const spans=footprint?.spans??null,oldSpans=this.committedFootprintSpans;
        const sameSpans=(!spans&&!oldSpans)||!!(spans&&oldSpans&&spans.length===oldSpans.length&&
            spans.every((span,i)=>span===oldSpans[i]));
        const bogies=footprint?.bogies??null,oldBogies=this.committedTrafficBogies;
        const sameBogies=(!bogies&&!oldBogies)||!!(bogies&&oldBogies&&bogies.length===oldBogies.length&&
            bogies.every((b,i)=>{
                const old=oldBogies[i];
                return (!b&&!old)||!!(b&&old&&b.front===old.front&&b.rear===old.rear&&
                    b.x===old.x&&b.y===old.y&&b.z===old.z);
            }));
        const couplers=footprint?.couplers??null,oldCouplers=this.committedTrafficCouplers;
        const sameCouplers=(!couplers&&!oldCouplers)||!!(couplers&&oldCouplers&&couplers.gap===oldCouplers.gap&&
            couplers.slack===oldCouplers.slack&&couplers.dynamic===oldCouplers.dynamic&&couplers.propagate===oldCouplers.propagate&&
            couplers.autoBrakeForTraffic===oldCouplers.autoBrakeForTraffic&&
            couplers.lengths.length===oldCouplers.lengths.length&&
            couplers.lengths.every((length,i)=>length===oldCouplers.lengths[i]&&
                couplers.anchors[i].front===oldCouplers.anchors[i].front&&couplers.anchors[i].rear===oldCouplers.anchors[i].rear));
        const envelope=footprint?.plan??trainTrafficEnvelope(this.cars.length,this.centerSpacing,this.trafficStopGap,spacing);
        const sameEnvelope=!!this.committedTrafficEnvelope&&envelope.tailOffset===this.committedTrafficEnvelope.tailOffset&&
            envelope.stopGap===this.committedTrafficEnvelope.stopGap;
        if(route!==this.trafficRoute||!sameEnvelope||!sameSpacing||!sameFootprint||!sameSpans||!sameBogies||!sameCouplers||(!spacing&&this.centerSpacing!==this.trafficSpacing)||
           this.trafficTailClearance!==this.trafficClearance||this.trafficStopGap!==this.trafficStopMargin||this.cars.length!==this.trafficCars.length||
           this.cars.some((c,i)=>c!==this.trafficCars[i])||transitions.length!==this.trafficLayout.length||
           transitions.some((t,i)=>{const old=this.trafficLayout[i];return t.distance!==old.distance||t.junction!==old.junction||t.exitIndex!==old.exitIndex;}))
            throw Error('Train traffic route or consist changed; disable and reinitialize safely.');
    }
    private validateDynamicConfig():void{
        if(!this.enableTraffic||this.loopRoute||this.legs.length!==1||!this.legs[0]?.spline||
           this.legs[0].spline.closed||this.legs[0].entryJunction)
            throw Error('Dynamic train requires traffic, one open initial leg without junction, and no loop.');
        const first=this.dynamicInitial;
        if(first&&(first.spline!==this.legs[0].spline||first.backwards!==this.legs[0].backwards))
            throw Error('Dynamic train initial leg changed; reinitialize safely.');
    }
    private candidateLeg(junction:SplineJunction,entryIndex:number,exitIndex:number):SplineTrainLeg{
        const from=this.dynamicLegs[this.dynamicLegs.length-1];
        if(!from||!junction||!SplineJunction.active.has(junction)||junction.enabled===false||
           !Number.isInteger(entryIndex)||!Number.isInteger(exitIndex)||entryIndex<0||exitIndex<0||entryIndex===exitIndex)
            throw Error('Invalid dynamic train junction selection.');
        const entry=junction.connections[entryIndex],exit=junction.connections[exitIndex];
        if(!entry||entry.spline!==from.spline||Math.abs(entry.getProgress()-(from.backwards?0:1))>1e-6||!exit?.spline)
            throw Error('Dynamic train selection must join the current route endpoint.');
        if(![JunctionExitDirection.Preserve,JunctionExitDirection.Forward,JunctionExitDirection.Backward].includes(exit.exitDirection))
            throw Error('Invalid dynamic train exit direction.');
        const backwards=exit.exitDirection===JunctionExitDirection.Backward||
            (exit.exitDirection===JunctionExitDirection.Preserve&&from.backwards);
        if(exit.spline.closed||this.dynamicLegs.some(l=>l.spline===exit.spline))
            throw Error('Dynamic train cannot enter a closed spline or revisit a spline still in retained history.');
        if(Math.abs(exit.getProgress()-(backwards?1:0))>1e-6)
            throw Error('Dynamic train exit must be a full spline endpoint.');
        const leg=new SplineTrainLeg();leg.spline=exit.spline;leg.backwards=backwards;
        leg.entryJunction=junction;leg.junctionEntryIndex=entryIndex;leg.junctionExitIndex=exitIndex;
        return leg;
    }
    /** Explicit branch selection. Only the next uncommitted endpoint can
     * change. Replacing a blocked choice cancels its FIFO token. */
    public requestJunctionExit(junction:SplineJunction,entryIndex:number,exitIndex:number):boolean{
        if(EDITOR_NOT_IN_PREVIEW||!this.dynamicRouting||!this.initialized||this.dynamicFinished||!this.dynamicLegs.length)return false;
        try{
            this.validateDynamicConfig();
            const leg=this.candidateLeg(junction,entryIndex,exitIndex);
            const current=this.prepare(this.dynamicLegs),spacing=this.resolveSpacingLayout();
            const footprint=this.resolveTrafficFootprint(current,spacing);
            this.verifyTrafficLayout(current,this.trafficTransitions(current,this.dynamicLegs,this.dynamicLegs.length,footprint),footprint);
            const configs=[...this.dynamicLegs,leg],route=this.prepare(configs);
            const proposed=this.resolveTrafficFootprint(route,spacing);
            this.trafficTransitions(route,configs,this.dynamicLegs.length,proposed);
            this.dynamicBounds(route,spacing,false,proposed);
            const prior=this.pendingLeg;
            if(!prior||prior.entryJunction!==junction||prior.junctionEntryIndex!==entryIndex||prior.junctionExitIndex!==exitIndex||
               prior.spline!==leg.spline||prior.backwards!==leg.backwards)this.traffic.cancelWait();
            this.pendingLeg=leg;this.error='';return true;
        }catch(error){this.error=String(error);return false;}
    }
    /** Declare the current endpoint the destination. No further branch
     * requests until the next safe initialization. Existing slots remain. */
    public finishDynamicRoute():boolean{
        if(EDITOR_NOT_IN_PREVIEW||!this.dynamicRouting||!this.initialized||!this.dynamicLegs.length)return false;
        this.pendingLeg=null;this.traffic.cancelWait();this.dynamicFinished=true;return true;
    }
    /** Both the candidate and current history must retain the exact
     * committed reach; appending must not enlarge a held reservation. */
    private dynamicBounds(route:PreparedRoute,spacing:TrainSpacingLayout|null,finished:boolean,footprint:PreparedTrafficFootprint|null){
        const bounds=compileTrainDynamicBounds(route.metric,this.cars.length,this.centerSpacing,this.trafficStopGap,spacing,finished,footprint?.plan??null);
        const committed=this.committedTrafficEnvelope;
        if(!committed||bounds.tailOffset!==committed.tailOffset||bounds.stopGap!==committed.stopGap)
            throw Error('Dynamic train traffic envelope changed; disable and reinitialize safely.');
        return bounds;
    }
    private advanceDynamic(dt:number):void{
        this.validateDynamicConfig();
        const history=this.dynamicLegs,current=this.prepare(history),spacing=this.resolveSpacingLayout();
        const footprint=this.resolveTrafficFootprint(current,spacing),transitions=this.trafficTransitions(current,history,history.length,footprint);
        this.verifyTrafficLayout(current,transitions,footprint);
        const bounds=this.dynamicBounds(current,spacing,this.dynamicFinished,footprint);
        const dynamic=this.dynamicCouplerSlack;
        const propagation=dynamic&&this.propagateCouplerSlack?this.slackPropagation:null;
        if(dynamic&&(!spacing||(this.propagateCouplerSlack&&(!propagation||
           propagation.cars.length!==this.cars.length||propagation.cars.some((car,i)=>car!==this.cars[i])))))
            throw Error('Train slack propagation requires seek or restart after enabling or changing Cars.');
        const downstream=propagation?.downstream??[];
        const free=dynamic?advanceTrainSlackPropagation(this.slackMotion,downstream,this.speed,
            this.driveAcceleration,this.driveDeceleration,this.slackResponseTime,dt):null;
        const advance=(metric:TrainRouteMetric)=>free?this.head+free.distance:
            (spacing?advanceSpacedTrainHead(metric,this.head,this.speed,dt,spacing):
                advanceTrainHead(metric,this.head,this.speed,dt,this.cars.length,this.centerSpacing)).distance;
        const next=advance(current.metric);
        const limit=bounds.pendingHeadMax;
        let configs=history,route=current,layout=transitions;
        let endpoint=this.dynamicFinished?bounds.finalHeadMax:limit;
        let target=Math.min(next,endpoint);
        // Braking may need the pending branch before free travel reaches
        // its admission margin. Preview is read-only, not a committed leg.
        if(this.pendingLeg&&(this.autoBrakeForTraffic||next>=limit)){
            const pending=this.pendingLeg;
            // Validate the requested exit again, but never silently choose a
            // different branch if its direction or link changed while waiting.
            const checked=this.candidateLeg(pending.entryJunction!,pending.junctionEntryIndex,pending.junctionExitIndex);
            if(checked.spline!==pending.spline||checked.backwards!==pending.backwards)
                throw Error('Pending dynamic train exit changed; choose again.');
            configs=[...history,pending];route=this.prepare(configs);
            const proposed=this.resolveTrafficFootprint(route,spacing);
            layout=this.trafficTransitions(route,configs,history.length,proposed);
            const extended=advance(route.metric);
            const extendedBounds=this.dynamicBounds(route,spacing,false,proposed);
            // One new decision per tick. Never overshoot an undecided endpoint.
            endpoint=extendedBounds.pendingHeadMax;
            target=Math.min(extended,endpoint);
        }
        const blocked=this.autoBrakeForTraffic?this.traffic.firstBlockedStop(layout,this.head,bounds.stopGap):null;
        const stop=Math.min(endpoint,blocked?.stopDistance??endpoint);
        const remaining=Math.max(0,stop-this.head),cap=Math.max(0,endpoint-this.head);
        const propose=(travelCap:number)=>planTrainTrafficBrake(this.slackMotion,downstream,this.speed,
            this.driveAcceleration,this.driveDeceleration,this.slackResponseTime,dt,remaining,travelCap);
        const braking=this.autoBrakeForTraffic?propose(cap):null;
        if(braking)target=braking.stopped?stop:Math.min(stop,this.head+braking.distance);
        const move=this.traffic.prepare(layout,this.head,target,bounds.tailOffset,this.trafficTailClearance,bounds.stopGap);
        try{
            // A preview alone must never publish a branch. The candidate
            // becomes committed only after its gate margin is admitted.
            const appended=configs!==history&&!move.blocked&&move.distance>=limit;
            const hardStop=move.blocked||move.distance>=endpoint;
            let step;
            if(braking){
                const travel=move.distance-this.head;
                const prefix=move.distance<target?propose(Math.min(cap,travel)):braking;
                // A stale forecast that is denied without any travel must
                // not consume stationary filter time or change pair bias.
                step=hardStop&&travel===0?{speed:0,bias:this.slackMotion.bias,downstream:downstream.slice(),distance:0}:
                    {...prefix,speed:hardStop?0:prefix.speed};
            }else step=free?reconcileTrainTrafficSlack(this.slackMotion,downstream,this.speed,
                this.driveAcceleration,this.driveDeceleration,this.slackResponseTime,dt,
                move.distance-this.head,hardStop):null;
            this.place(appended?route:current,move.distance,step?.bias,step?.downstream);move.commit();
            if(step){
                this.slackMotion={speed:step.speed,bias:step.bias};
                this.slackPropagation=propagation?{cars:propagation.cars,downstream:step.downstream}:null;
            }
            if(appended){
                this.dynamicLegs=configs;this.trafficRoute=route;this.trafficLayout=layout;this.pendingLeg=null;
            }
            this.compactDynamicHistory();
            if(this.dynamicFinished&&move.distance>=bounds.finalHeadMax&&!move.blocked)this.pause();
        }catch(error){move.rollback();throw error;}
    }
    /** Called only after placement and reservation release have committed.
     * Reuse prepared frames; this is a coordinate rebase, not a second pose
     * write. Keep absolute public distances while bounding the working set. */
    private compactDynamicHistory():void{
        const route=this.route!;
        const count=trainHistoryDiscardCount(route.metric,this.head,this.committedTrafficEnvelope!.tailOffset,this.trafficClearance);
        if(!count)return;
        const offset=route.metric.legs[count].start;
        const legs=route.legs.slice(count),metric=compileTrainRoute(legs,false);
        const configs=this.dynamicLegs.slice(count);
        // The incoming gate of the retained first leg is already cleared.
        // Drop its junction reference; all subsequent links remain immutable.
        const first=new SplineTrainLeg();
        first.spline=configs[0].spline;first.backwards=configs[0].backwards;configs[0]=first;
        const next:PreparedRoute={...route,legs,metric};
        const layout=this.trafficLayout.slice(count).map((t,i)=>({...t,distance:metric.legs[i+1].start}));
        const head=this.head-offset;
        const locations=this.locations.map(p=>({...p,legIndex:p.legIndex-count,routeDistance:p.routeDistance-offset}));
        if(locations.some(p=>p.legIndex<0)||!Number.isFinite(this.historyOffset+offset))
            throw Error('Invalid dynamic train history rebase.');
        this.traffic.discardOpenPrefix(count,offset);
        this.dynamicLegs=configs;this.trafficRoute=next;this.route=next;this.trafficLayout=layout;
        this.head=head;this.locations=locations;this.historyOffset+=offset;this.discardedLegs+=count;
    }
    private place(route:PreparedRoute,distance:number,slackBias=0,downstream:readonly number[]=[]):void{
        const spacing=this.resolveSpacingLayout();
        const head=spacing?normalizeSpacedTrainHead(route.metric,distance,spacing):normalizeTrainHead(route.metric,distance,this.cars.length,this.centerSpacing);
        const locations=spacing?locateSpacedTrainCars(route.metric,head,spacing):locateTrainCars(route.metric,head,this.cars.length,this.centerSpacing);
        if(!finite(this.rotationOffset))throw Error('Invalid train rotation offset.');
        if(this.orientationSpan>0&&this.orientationSpan>=route.metric.length)
            throw Error('Train orientation span must be shorter than the route.');
        const spans=this.resolveOrientationSpans(new Set(this.cars));
        for(const span of spans.values())if(span>=route.metric.length)
            throw Error('Train orientation override span must be shorter than the route.');
        for(const binding of this.bogieBindings)if((spans.get(binding.car!)??this.orientationSpan)<=0)
            throw Error('Train bogie bindings require a positive effective orientation span.');
        const frameAt=(distance:number)=>{
            const sample=locateTrainDistance(route.metric,distance),leg=route.legs[sample.legIndex];
            return {frame:leg.field.at(sample.progress),sign:leg.backwards?-1:1};
        };
        // The search needs positions only. Evaluate the same uniform world
        // position used by the frame field, but skip derivative/up/frame work.
        const positionAt=(distance:number)=>{
            const sample=locateTrainDistance(route.metric,distance);
            return route.legs[sample.legIndex].spline.evaluateWorldPosition(sample.progress);
        };
        const byCar=new Map(this.bogieBindings.map(b=>[b.car!,b]));
        const bogies:Pose[]=[];
        const delta=Quat.fromEuler(new Quat(),this.rotationOffset.x,this.rotationOffset.y,this.rotationOffset.z);
        const geometryAt=(p:TrainCarLocation,i:number)=>{
            const leg=route.legs[p.legIndex],f=leg.field.at(p.progress),sign=leg.backwards?-1:1;
            if(!finite(f.position)||!finite(f.right)||!finite(f.up)||!finite(f.tangent))throw Error('Invalid train pose.');
            const binding=byCar.get(this.cars[i]);
            const span=spans.get(this.cars[i])??this.orientationSpan,half=span/2;
            const solved=this.rigidWheelbase?solveTrainWheelbase(route.metric,p.routeDistance,span,positionAt):null;
            if(this.rigidWheelbase&&!solved)throw Error('Train rigid wheelbase cannot fit car '+(i+1)+' in local search range.');
            // Coupler candidates need the center frame to validate the chord,
            // but never need full bogie frames until a bound pose is accepted.
            const deferBogieFrames=this.constrainCouplers&&!!solved;
            const samplePair=!deferBogieFrames&&half>0&&(this.alignToRoute||binding)?{
                rear:frameAt(solved?solved.rearDistance:p.routeDistance-half),front:frameAt(solved?solved.frontDistance:p.routeDistance+half)
            }:null;
            const pair=deferBogieFrames&&solved?{
                rear:positionAt(solved.rearDistance),front:positionAt(solved.frontDistance)
            }:samplePair?{rear:samplePair.rear.frame.position,front:samplePair.front.frame.position}:null;
            const axes=this.alignToRoute&&pair?trainChordAxes(pair.rear,pair.front,v(f.tangent,sign),f.up):null;
            if(this.rigidWheelbase&&!axes)throw Error('Invalid train rigid wheelbase chord orientation for car '+(i+1)+'.');
            const position=v(f.position);
            if(this.centerOnBogieChord&&axes&&pair){
                const a=pair.rear,b=pair.front;
                position.x=a.x*.5+b.x*.5;position.y=a.y*.5+b.y*.5;position.z=a.z*.5+b.z*.5;
            }
            if(!finite(position))throw Error('Invalid train body position.');
            return {f,sign,binding,samplePair,solved,axes,position};
        };
        type Geometry=ReturnType<typeof geometryAt>;
        const resolved:Geometry[]=[];
        if(this.constrainCouplers){
            const lengths=this.resolveCarLengths(),offsets=this.resolveCouplerOffsets(lengths);
            const budget=compileTrainCouplerBudget(route.metric,head,lengths,this.couplingGap,offsets);
            const anchors=offsets??lengths.map(length=>({front:length*.5,rear:length*.5}));
            const anchor=(g:Geometry,offset:number)=>{
                const axis=g.axes!.forward;
                return {x:g.position.x+axis.x*offset,y:g.position.y+axis.y*offset,z:g.position.z+axis.z*offset};
            };
            resolved.push(geometryAt(locations[0],0));
            // Accumulate unwrapped distance behind the head. Wrapped locations
            // cannot be subtracted across the loop seam to obtain spacing.
            let travelled=0;
            for(let i=1;i<locations.length;i++){
                const previous=resolved[i-1],previousDistance=head-travelled;
                const nominalGap=anchors[i-1].rear+anchors[i].front+this.couplingGap;
                const available=budget.travelLimit-travelled-budget.remainingMinimum[i];
                if(available<nominalGap*.5)throw Error('Train coupler insufficient remaining arc for car '+(i+1)+'.');
                const solution=solveTrainCoupler(anchor(previous,-anchors[i-1].rear),previous.axes!.forward,
                    nominalGap,available,this.couplingGap,gap=>{
                        const location=locateTrainDistance(route.metric,previousDistance-gap),geometry=geometryAt(location,i);
                        return {front:anchor(geometry,anchors[i].front),forward:geometry.axes!.forward,location,geometry};
                    },this.couplerSlack,this.dynamicCouplerSlack?(this.propagateCouplerSlack&&i>1?downstream[i-2]??0:slackBias):undefined);
                if(!solution)throw Error('Train coupler cannot fit car '+(i+1)+' in local search range.');
                travelled+=solution.gap;
                if(travelled>budget.travelLimit+1e-8)throw Error('Train coupler exceeded route arc budget.');
                locations[i]=solution.sample.location;resolved.push(solution.sample.geometry);
            }
        }
        const poses:Pose[]=locations.map((p,i)=>{
            const {f,sign,binding,samplePair:readyPair,solved,axes,position}=resolved[i]??geometryAt(p,i);
            const samplePair=readyPair??(binding&&solved?{rear:frameAt(solved.rearDistance),front:frameAt(solved.frontDistance)}:null);
            if(binding&&samplePair){
                const offset=binding.rotationOffset,correction=Quat.fromEuler(new Quat(),offset.x,offset.y,offset.z);
                for(const side of ['front','rear'] as const){
                    const {frame,sign:direction}=samplePair[side];
                    if(!finite(frame.position)||!finite(frame.right)||!finite(frame.up)||!finite(frame.tangent))
                        throw Error('Invalid train bogie pose.');
                    const q=Quat.fromAxes(new Quat(),v(frame.right,direction),v(frame.up),v(frame.tangent,direction));
                    const rotation=Quat.multiply(new Quat(),q,correction);
                    if(![rotation.x,rotation.y,rotation.z,rotation.w].every(Number.isFinite))
                        throw Error('Invalid train bogie rotation.');
                    bogies.push({node:binding[side]!,position:v(frame.position),rotation,rotate:true});
                }
            }
            const q=axes?Quat.fromAxes(new Quat(),v(axes.right),v(axes.up),v(axes.forward)):
                Quat.fromAxes(new Quat(),v(f.right,sign),v(f.up),v(f.tangent,sign));
            const rotation=this.alignToRoute?Quat.multiply(new Quat(),q,delta):this.cars[i].worldRotation.clone();
            if(![rotation.x,rotation.y,rotation.z,rotation.w].every(Number.isFinite))throw Error('Invalid train rotation.');
            return {node:this.cars[i],position,rotation,rotate:this.alignToRoute};
        });
        const bodyCount=poses.length;
        poses.push(...bogies);
        // Capture children before moving any body. Apply bodies first and
        // restore bodies before children so inherited transforms do not
        // invalidate a restored bogie world pose.
        const before=poses.map(p=>({node:p.node,position:p.node.worldPosition.clone(),rotation:p.node.worldRotation.clone()}));
        let touched=0;
        try{
            for(const pose of poses){touched++;pose.node.setWorldPosition(pose.position);if(pose.rotate)pose.node.setWorldRotation(pose.rotation);}
        }catch(error){
            const restore=(i:number)=>{const p=before[i];try{p.node.setWorldPosition(p.position);p.node.setWorldRotation(p.rotation);}catch{}};
            for(let i=Math.min(touched,bodyCount)-1;i>=0;i--)restore(i);
            // Even an unwritten child may have moved with its parent.
            for(let i=bodyCount;i<before.length;i++)restore(i);
            throw error;
        }
        this.route=route;this.head=head;this.locations=locations;this.error='';
    }
    /** Explicit runtime seek; no writes in Edit Mode. */
    public seekRouteDistance(distance:number):boolean{
        if(EDITOR_NOT_IN_PREVIEW)return false;
        try{
            if(this.trafficRoute)throw Error('Train traffic forbids seeking after initialization; use pause/play, or safely disable and reinitialize.');
            if(this.dynamicRouting)this.validateDynamicConfig();
            const route=this.prepare();
            if(this.enableTraffic){
                const spacing=this.resolveSpacingLayout(),footprint=this.resolveTrafficFootprint(route,spacing);
                const envelope=footprint?.plan??trainTrafficEnvelope(this.cars.length,this.centerSpacing,this.trafficStopGap,spacing);
                const transitions=this.trafficTransitions(route,this.legs,0,footprint);
                let head=spacing?normalizeSpacedTrainHead(route.metric,distance,spacing):
                    normalizeTrainHead(route.metric,distance,this.cars.length,this.centerSpacing);
                if(footprint&&!route.metric.loop)
                    head=Math.max(footprint.plan.initialHeadMin,Math.min(footprint.plan.openHeadMax!,head));
                if(this.dynamicRouting&&head>compileTrainDynamicBounds(route.metric,this.cars.length,this.centerSpacing,this.trafficStopGap,spacing,false,footprint?.plan??null).pendingHeadMax)
                    throw Error('Dynamic train must fit before initial endpoint stop margin.');
                if(route.metric.loop&&(distance<envelope.tailOffset||distance>=route.metric.length))
                    throw Error('Train loop traffic must initialize with all cars after the seam.');
                if(transitions.length&&head>transitions[0].distance-envelope.stopGap)
                    throw Error('Train traffic must initialize before the first junction.');
                if(footprint&&head>footprint.plan.initialHeadMax)
                    throw Error('Train traffic must initialize before the first junction.');
                this.place(route,head);
                this.committedTrafficEnvelope=Object.freeze({tailOffset:envelope.tailOffset,stopGap:envelope.stopGap});
                this.committedFootprintRows=footprint?.rows??null;
                this.committedFootprintSpans=footprint?.spans??null;
                this.committedTrafficBogies=footprint?.bogies??null;
                this.committedTrafficCouplers=footprint?.couplers??null;
                this.trafficRoute=route;this.trafficLayout=transitions;this.trafficCars=this.cars.slice();this.trafficSpacing=this.centerSpacing;this.trafficSpacingLayout=spacing;this.trafficClearance=this.trafficTailClearance;this.trafficStopMargin=this.trafficStopGap;
                if(this.dynamicRouting){
                    const first=new SplineTrainLeg();first.spline=this.legs[0].spline;first.backwards=this.legs[0].backwards;this.dynamicLegs=[first];this.dynamicInitial=first;
                }
            }else this.place(route,distance);
            this.slackMotion={speed:0,bias:0};
            this.slackPropagation=this.dynamicCouplerSlack&&this.propagateCouplerSlack?{cars:this.cars.slice(),downstream:new Array<number>(Math.max(0,this.cars.length-2)).fill(0)}:null;
            this.initialized=true;return true;
        }
        catch(error){this.error=String(error);this.playing=false;return false;}
    }
    public restart():boolean{
        if(!this.seekRouteDistance(this.startDistance))return false;
        this.playing=this.playOnStart;return true;
    }
    public play():boolean{
        if(EDITOR_NOT_IN_PREVIEW)return false;
        if(!this.initialized&&!this.seekRouteDistance(this.startDistance))return false;
        this.playing=true;return true;
    }
    public pause():void{this.playing=false;this.traffic.cancelWait();}
    onEnable():void{if(!EDITOR_NOT_IN_PREVIEW)this.restart();}
    lateUpdate(dt:number):void{
        if(EDITOR_NOT_IN_PREVIEW||!this.playing||!Number.isFinite(dt)||dt<=0)return;
        try{
            if((this.dynamicLegs.length>0)!==this.dynamicRouting)throw Error('Dynamic train mode changed; disable and reinitialize safely.');
            if(this.dynamicRouting){this.advanceDynamic(dt);return;}
            const route=this.prepare(),spacing=this.resolveSpacingLayout();
            if(!!this.trafficRoute!==this.enableTraffic)throw Error('Train traffic mode changed; disable and reinitialize safely.');
            if(this.dynamicCouplerSlack){
                if(!spacing)throw Error('Invalid train dynamic slack mode.');
                const propagation=this.propagateCouplerSlack?this.slackPropagation:null;
                if(this.propagateCouplerSlack&&(!propagation||propagation.cars.length!==this.cars.length||
                    propagation.cars.some((car,i)=>car!==this.cars[i])))
                    throw Error('Train slack propagation requires seek or restart after enabling or changing Cars.');
                if(this.enableTraffic){
                    const footprint=this.resolveTrafficFootprint(route,spacing);
                    if(!footprint)throw Error('Dynamic train traffic requires an authored footprint.');
                    const transitions=this.trafficTransitions(route,this.legs,0,footprint);
                    this.verifyTrafficLayout(route,transitions,footprint);
                    const plan=footprint.plan,period=route.metric.loop?route.metric.length:0;
                    const downstream=propagation?.downstream??[];
                    const blocked=this.autoBrakeForTraffic?this.traffic.firstBlockedStop(transitions,this.head,plan.stopGap,period):null;
                    const stop=this.autoBrakeForTraffic?(period>0?(blocked?.stopDistance??null):
                        Math.min(plan.openHeadMax!,blocked?.stopDistance??plan.openHeadMax!)):null;
                    const remaining=stop===null?null:Math.max(0,stop-this.head);
                    const cap=period>0?period-plan.stopGap:Math.max(0,plan.openHeadMax!-this.head);
                    const propose=(travelCap:number)=>planTrainTrafficBrake(this.slackMotion,downstream,this.speed,
                        this.driveAcceleration,this.driveDeceleration,this.slackResponseTime,dt,remaining,travelCap);
                    const braking=this.autoBrakeForTraffic?propose(cap):null;
                    const free=braking??advanceTrainSlackPropagation(this.slackMotion,downstream,this.speed,
                        this.driveAcceleration,this.driveDeceleration,this.slackResponseTime,dt);
                    // Use the exact stop coordinate when the profile arrives,
                    // so roundoff cannot skip the gate's authoritative attempt.
                    const target=braking?.stopped&&stop!==null?stop:period>0?this.head+Math.min(free.distance,cap):
                        Math.min(this.head+free.distance,plan.openHeadMax!);
                    const move=this.traffic.prepare(transitions,this.head,target,plan.tailOffset,this.trafficTailClearance,plan.stopGap,period);
                    const arrived=period===0&&!move.blocked&&move.distance>=plan.openHeadMax!;
                    try{
                        let step;
                        if(braking){
                            // Admission may shorten a predicted profile. Reuse
                            // its moving prefix, never the free-drive inverse.
                            const travel=move.distance-this.head;
                            const prefix=move.distance<target?propose(Math.min(cap,travel)):braking;
                            step={...prefix,speed:move.blocked||arrived?0:prefix.speed};
                        }else step=reconcileTrainTrafficSlack(this.slackMotion,downstream,this.speed,
                            this.driveAcceleration,this.driveDeceleration,this.slackResponseTime,dt,move.distance-this.head,move.blocked||arrived);
                        this.place(route,move.distance,step.bias,step.downstream);
                        move.commit();
                        this.slackMotion={speed:step.speed,bias:step.bias};
                        this.slackPropagation=propagation?{cars:propagation.cars,downstream:step.downstream}:null;
                        if(period>0&&move.distance>=period)this.completedLaps++;
                    }catch(error){move.rollback();throw error;}
                    if(arrived)this.pause();
                    return;
                }
                const start=normalizeSpacedTrainHead(route.metric,this.head,spacing);
                const end=route.metric.length-(spacing.openFront??0);
                const endpoint=this.autoBrakeAtEnd?advanceTrainEndpointSlack(this.slackMotion,propagation?.downstream??[],
                    this.speed,this.driveAcceleration,this.driveDeceleration,this.slackResponseTime,dt,end-start):null;
                const propagated=endpoint??(propagation?advanceTrainSlackPropagation(this.slackMotion,propagation.downstream,
                    this.speed,this.driveAcceleration,this.driveDeceleration,this.slackResponseTime,dt):null);
                const step=propagated??advanceTrainSlackMotion(this.slackMotion,this.speed,this.driveAcceleration,this.driveDeceleration,this.slackResponseTime,dt);
                const distance=endpoint?.arrived?end:normalizeSpacedTrainHead(route.metric,start+step.distance,spacing);
                const arrived=endpoint?endpoint.arrived:!route.metric.loop&&distance>=end;
                this.place(route,distance,step.bias,propagated?.downstream);
                // Commit motion only after the entire pose transaction succeeds.
                this.slackMotion=arrived?{speed:0,bias:step.bias}:{speed:step.speed,bias:step.bias};
                this.slackPropagation=propagation&&propagated?{cars:propagation.cars,downstream:propagated.downstream}:null;
                if(arrived)this.pause();
                return;
            }
            const next=spacing?advanceSpacedTrainHead(route.metric,this.head,this.speed,dt,spacing):advanceTrainHead(route.metric,this.head,this.speed,dt,this.cars.length,this.centerSpacing);
            if(this.enableTraffic){
                const footprint=this.resolveTrafficFootprint(route,spacing);
                const transitions=this.trafficTransitions(route,this.legs,0,footprint);this.verifyTrafficLayout(route,transitions,footprint);
                const period=route.metric.loop?route.metric.length:0;
                const envelope=footprint?.plan??trainTrafficEnvelope(this.cars.length,this.centerSpacing,this.trafficStopGap,spacing);
                // Bounded work: at most one occurrence of each exit per tick.
                // Very large timesteps discard excess motion rather than skip gates.
                const target=period>0?this.head+Math.min(this.speed*dt,period-envelope.stopGap):
                    Math.min(next.distance,footprint?.plan.openHeadMax??route.metric.length);
                const move=this.traffic.prepare(transitions,this.head,target,envelope.tailOffset,this.trafficTailClearance,envelope.stopGap,period);
                try{
                    this.place(route,move.distance);move.commit();
                    if(period>0&&move.distance>=period)this.completedLaps++;
                }catch(error){move.rollback();throw error;}
                if(!move.blocked&&(next.arrived||(footprint?.plan.openHeadMax!=null&&move.distance>=footprint.plan.openHeadMax)))this.pause();
            }else{this.place(route,next.distance);this.slackMotion={speed:0,bias:0};this.slackPropagation=null;if(next.arrived)this.pause();}
        }catch(error){this.error=String(error);this.pause();}
    }
    private resetTraffic():void{this.slackMotion={speed:0,bias:0};this.slackPropagation=null;if(this.dynamicLegs.length){this.route=null;this.locations=[];this.head=0;}this.traffic.clear();this.trafficRoute=null;this.trafficLayout=[];this.trafficCars=[];this.trafficSpacingLayout=null;this.committedTrafficEnvelope=null;this.committedFootprintRows=null;this.committedFootprintSpans=null;this.committedTrafficBogies=null;this.committedTrafficCouplers=null;this.dynamicLegs=[];this.dynamicInitial=null;this.historyOffset=0;this.discardedLegs=0;this.pendingLeg=null;this.dynamicFinished=false;this.completedLaps=0;this.initialized=false;}
    onDisable():void{this.pause();this.resetTraffic();}
    onDestroy():void{this.pause();this.resetTraffic();this.route=null;this.locations=[];}
}
