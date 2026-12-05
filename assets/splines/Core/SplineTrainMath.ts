/** Pure bounded train consist route math. Distances are sampled WORLD arc
 * units. A single head coordinate determines every car; no per-car clock.
 */
import type {WorldArcSample} from './SplineWorldArcLength';
export interface TrainRouteLegInput {arc:readonly WorldArcSample[];backwards:boolean}
export interface TrainRouteLegMetric extends TrainRouteLegInput {start:number;end:number;length:number}
export interface TrainRouteMetric {legs:ReadonlyArray<TrainRouteLegMetric>;length:number;loop:boolean}
export interface TrainCarLocation {legIndex:number;progress:number;routeDistance:number}
export const MAX_TRAIN_CARS=128,MAX_TRAIN_LEGS=64;
export function compileTrainRoute(legs:ReadonlyArray<TrainRouteLegInput>,loop:boolean):TrainRouteMetric{
    if(!Array.isArray(legs)||legs.length<1||legs.length>MAX_TRAIN_LEGS||typeof loop!=='boolean')
        throw Error('Train route requires 1–64 legs.');
    let length=0;
    const prepared:TrainRouteLegMetric[]=[];
    for(const leg of legs as ReadonlyArray<TrainRouteLegInput>){
        if(!leg||typeof leg.backwards!=='boolean'||!Array.isArray(leg.arc)||leg.arc.length<2||leg.arc.length>4097)
            throw Error('Invalid train route arc.');
        let previous=-1,progress=-1;
        for(const s of leg.arc){
            if(!s||!Number.isFinite(s.distance)||s.distance<0||s.distance<previous||
               !Number.isFinite(s.progress)||s.progress<0||s.progress>1||s.progress<=progress)
                throw Error('Invalid train route arc samples.');
            previous=s.distance;progress=s.progress;
        }
        if(leg.arc[0].distance!==0||leg.arc[0].progress!==0||progress!==1||previous<=1e-8||length+previous>1e9)
            throw Error('Invalid train route length/endpoints.');
        // Input arc is immutable under the shared world arc cache contract.
        prepared.push({...leg,start:length,end:length+previous,length:previous});
        length+=previous;
    }
    return {legs:prepared,length,loop};
}
export function trainProgressAtDistance(arc:readonly WorldArcSample[],d:number):number{
    if(!Number.isFinite(d)||!arc.length)throw Error('Invalid train distance.');
    if(d<=0)return 0;
    if(d>=arc[arc.length-1].distance)return 1;
    let lo=0,hi=arc.length-1;
    while(lo+1<hi){const mid=(lo+hi)>>>1;if(arc[mid].distance<d)lo=mid;else hi=mid;}
    const a=arc[lo],b=arc[hi],span=b.distance-a.distance;
    return span>0?a.progress+(b.progress-a.progress)*(d-a.distance)/span:a.progress;
}
export function trainTailOffset(carCount:number,spacing:number):number{
    if(!Number.isInteger(carCount)||carCount<1||carCount>MAX_TRAIN_CARS||!Number.isFinite(spacing)||spacing<.01||spacing>10000)
        throw Error('Train requires 1–128 cars and spacing .01–10000.');
    return (carCount-1)*spacing;
}
function wrapDistance(distance:number,length:number):number{
    const r=distance%length;
    // Avoid adding length to positive fractions (can round to the seam).
    const wrapped=r<0?r+length:r;
    return wrapped>=length||wrapped===0?0:wrapped;
}
export function normalizeTrainHead(route:TrainRouteMetric,head:number,carCount:number,spacing:number):number{
    const tail=trainTailOffset(carCount,spacing);
    if(!Number.isFinite(head)||Math.abs(head)>1e12)throw Error('Invalid train head distance.');
    // A loop must have room for one more center spacing across its seam.
    if(route.loop?carCount*spacing>route.length:tail>route.length)
        throw Error('Train does not fit on route.');
    return route.loop?wrapDistance(head,route.length):Math.max(tail,Math.min(route.length,head));
}
export function locateTrainCars(route:TrainRouteMetric,head:number,carCount:number,spacing:number):TrainCarLocation[]{
    const h=normalizeTrainHead(route,head,carCount,spacing);
    return Array.from({length:carCount},(_,i)=>{
        return locateTrainDistance(route,h-i*spacing);
    });
}
/** Sample any route coordinate, not a train head. Clamp open endpoints;
 * wrap closed seams. Exact internal boundaries belong to the next leg. */
export function locateTrainDistance(route:TrainRouteMetric,distance:number):TrainCarLocation{
    if(!Number.isFinite(distance)||Math.abs(distance)>1e12)throw Error('Invalid train sample distance.');
    const d=route.loop?wrapDistance(distance,route.length):Math.max(0,Math.min(route.length,distance));
    let lo=0,hi=route.legs.length-1;
    while(lo<hi){const mid=(lo+hi)>>>1;if(d>=route.legs[mid].end)lo=mid+1;else hi=mid;}
    const leg=route.legs[lo],local=Math.max(0,Math.min(leg.length,d-leg.start));
    return {legIndex:lo,progress:trainProgressAtDistance(leg.arc,leg.backwards?leg.length-local:local),routeDistance:d};
}
/** Distances ahead of each car. Entry zero is the minimum tail-to-head
 * gap for a loop, ignored for open routes. Other entries are cumulative
 * offsets from the locomotive, not rigid-body or coupler distances. */
export interface TrainSpacingLayout {
    readonly offsets:readonly number[];
    readonly tail:number;
    readonly loopMinimum:number;
    /** Optional nominal body extents for length-derived spacing. */
    readonly openFront?:number;
    readonly openRear?:number;
}
export function compileTrainSpacing(gaps:readonly number[]):TrainSpacingLayout{
    if(!Array.isArray(gaps)||gaps.length<1||gaps.length>MAX_TRAIN_CARS)
        throw Error('Invalid train spacing count.');
    const offsets=[0];
    let tail=0;
    for(let i=0;i<gaps.length;i++){
        const gap=gaps[i];
        if(!Number.isFinite(gap)||gap<.01||gap>10000)throw Error('Invalid train car spacing.');
        if(i>0){tail+=gap;offsets.push(tail);}
    }
    return Object.freeze({offsets:Object.freeze(offsets),tail,loopMinimum:tail+gaps[0]});
}
/** Nominal symmetric car lengths in world-arc units. Center gaps are
 * half of each adjacent length plus the coupling gap. No mesh bounds,
 * rigid wheelbase or Euclidean collision inference. */
export function compileTrainLengthSpacing(lengths:readonly number[],gap:number):TrainSpacingLayout{
    if(!Array.isArray(lengths)||lengths.length<1||lengths.length>MAX_TRAIN_CARS||
       !Number.isFinite(gap)||gap<0||gap>5000)
        throw Error('Invalid train length layout or coupling gap.');
    for(const length of lengths)
        if(!Number.isFinite(length)||length<.01||length>5000)throw Error('Invalid train car length.');
    const last=lengths.length-1;
    const gaps=lengths.map((length,i)=>length*.5+lengths[(i+last)%lengths.length]*.5+gap);
    const layout=compileTrainSpacing(gaps);
    return Object.freeze({...layout,openFront:lengths[0]*.5,openRear:lengths[last]*.5});
}
/** Longitudinal world distances from the body midpoint, not local node units. */
export interface TrainCouplerOffsets {readonly front:number;readonly rear:number}
export interface TrainCouplerLayout {
    readonly spacing:TrainSpacingLayout;
    /** Entry zero is reserved seam spacing; remaining entries are nominal pair gaps. */
    readonly gaps:readonly number[];
}
/** Anchor distances determine pair spacing, while nominal body extents
 * and any longer anchor are both reserved at open ends and the free seam. */
export function compileTrainCouplerLayout(lengths:readonly number[],gap:number,anchors?:readonly TrainCouplerOffsets[]):TrainCouplerLayout{
    const legacy=compileTrainLengthSpacing(lengths,gap);
    if(gap<.01||lengths.length>16)throw Error('Invalid train coupler layout.');
    const last=lengths.length-1;
    if(anchors===undefined){
        const gaps=lengths.map((length,i)=>length*.5+lengths[(i+last)%lengths.length]*.5+gap);
        return Object.freeze({spacing:legacy,gaps:Object.freeze(gaps)});
    }
    if(!Array.isArray(anchors)||anchors.length!==lengths.length)throw Error('Invalid train coupler offset count.');
    for(let i=0;i<lengths.length;i++){
        const a=anchors[i];
        if(!a||![a.front,a.rear].every(v=>Number.isFinite(v)&&v>=0&&v<=5000))
            throw Error('Invalid train coupler offset.');
    }
    const front=Math.max(lengths[0]*.5,anchors[0].front),rear=Math.max(lengths[last]*.5,anchors[last].rear);
    const gaps=lengths.map((_,i)=>i===0?front+rear+gap:anchors[i-1].rear+anchors[i].front+gap);
    const spacing=Object.freeze({...compileTrainSpacing(gaps),openFront:front,openRear:rear});
    return Object.freeze({spacing,gaps:Object.freeze(gaps)});
}
/** Nominal world-arc occupancy only. A length layout reserves its outer
 * body extents in addition to the configured junction margins. Uniform
 * center-only traffic retains the previous semantics. */
export interface TrainTrafficEnvelope {readonly tailOffset:number;readonly stopGap:number}
export function trainTrafficEnvelope(carCount:number,centerSpacing:number,stopGap:number,layout:TrainSpacingLayout|null=null):TrainTrafficEnvelope{
    if(!Number.isFinite(stopGap)||stopGap<.001||stopGap>1)throw Error('Invalid train traffic stop gap.');
    if(!layout)return Object.freeze({tailOffset:trainTailOffset(carCount,centerSpacing),stopGap});
    const rear=layout.openRear??0,front=layout.openFront??0;
    if(!Number.isInteger(carCount)||carCount<1||carCount>MAX_TRAIN_CARS||layout.offsets.length!==carCount||
       ![layout.tail,rear,front].every(v=>Number.isFinite(v)&&v>=0)||rear>2500||front>2500)
        throw Error('Invalid train traffic envelope.');
    return Object.freeze({tailOffset:layout.tail+rear,stopGap:stopGap+front});
}
/** Open dynamic history uses the same nominal arc envelope at every
 * undecided endpoint and after append/rebase. No rigid geometry inference.
 * A finished route may fit the body but not the extra pending stop margin. */
export interface TrainDynamicBounds extends TrainTrafficEnvelope {
    readonly pendingHeadMax:number;
    readonly finalHeadMax:number;
}
export function compileTrainDynamicBounds(route:TrainRouteMetric,carCount:number,centerSpacing:number,
    stopGap:number,layout:TrainSpacingLayout|null=null,finished=false,
    sample:TrainWheelbaseSampleEnvelope|null=null):TrainDynamicBounds{
    if(!route||route.loop!==false||!Number.isFinite(route.length)||route.length<=0||route.length>1e9||
       typeof finished!=='boolean')throw Error('Invalid dynamic train route bounds.');
    const nominal=trainTrafficEnvelope(carCount,centerSpacing,stopGap,layout);
    if(sample&&![sample.frontOffset,sample.rearOffset].every(v=>Number.isFinite(v)&&v>=0&&v<=1e9))
        throw Error('Invalid dynamic train footprint bounds.');
    const front=Math.max(layout?.openFront??0,sample?.frontOffset??0);
    const envelope={tailOffset:Math.max(nominal.tailOffset,sample?.rearOffset??0),stopGap:front+stopGap};
    const pendingHeadMax=route.length-envelope.stopGap,finalHeadMax=route.length-front;
    if(finalHeadMax<envelope.tailOffset||(!finished&&pendingHeadMax<envelope.tailOffset))
        throw Error('Dynamic train must fit before initial endpoint stop margin.');
    return Object.freeze({...envelope,pendingHeadMax,finalHeadMax});
}
export function normalizeSpacedTrainHead(route:TrainRouteMetric,head:number,layout:TrainSpacingLayout):number{
    if(!Number.isFinite(head)||Math.abs(head)>1e12)throw Error('Invalid train head distance.');
    const lower=layout.tail+(layout.openRear??0),upper=route.length-(layout.openFront??0);
    if(route.loop?layout.loopMinimum>route.length:lower>upper)throw Error('Train does not fit on route.');
    return route.loop?wrapDistance(head,route.length):Math.max(lower,Math.min(upper,head));
}
export function locateSpacedTrainCars(route:TrainRouteMetric,head:number,layout:TrainSpacingLayout):TrainCarLocation[]{
    const h=normalizeSpacedTrainHead(route,head,layout);
    return layout.offsets.map(offset=>locateTrainDistance(route,h-offset));
}
export function advanceSpacedTrainHead(route:TrainRouteMetric,head:number,speed:number,dt:number,layout:TrainSpacingLayout):{distance:number;arrived:boolean}{
    if(!Number.isFinite(speed)||speed<0||speed>10000||!Number.isFinite(dt)||dt<0||dt>1e6)
        throw Error('Invalid train speed or timestep.');
    const start=normalizeSpacedTrainHead(route,head,layout);
    const distance=normalizeSpacedTrainHead(route,start+speed*dt,layout);
    return {distance,arrived:!route.loop&&distance>=route.length-(layout.openFront??0)};
}
export interface TrainDirection{x:number;y:number;z:number}
export interface TrainWheelbaseSolution {
    readonly rearDistance:number;
    readonly frontDistance:number;
    readonly measured:number;
}
/** Shared maximum search span; do not change independently of the solver. */
function trainWheelbaseFullSearchSpan(target:number):number{return target*4;}
function trainWheelbaseSearchSpan(route:TrainRouteMetric,target:number):number{
    return Math.min(trainWheelbaseFullSearchSpan(target),route.loop?route.length*.5:route.length);
}
/** Head-relative envelope of possible wheelbase SAMPLE coordinates over
 * all legal fixed-spacing head positions. Rear offset is nonnegative.
 * A zero target means center-only sampling. Open endpoint window shifts
 * may consume a full search span on one side; loop windows stay symmetric.
 * This is a deliberately loose arc-domain bound, NOT a mesh/physics
 * footprint, a world-space error certificate, or a traffic admission rule. */
export interface TrainWheelbaseSampleEnvelope {
    readonly frontOffset:number;
    readonly rearOffset:number;
}
export function trainWheelbaseSampleEnvelope(route:TrainRouteMetric,offsets:readonly number[],
    targets:readonly number[]):TrainWheelbaseSampleEnvelope{
    return compileTrainSampleEnvelope(route,offsets,targets);
}
/** Authored additional ARC reach beyond each car's possible sample window.
 * Not a local mesh length, Collider radius, or Euclidean projection. */
export interface TrainTrafficFootprintExtent {
    readonly front:number;
    readonly rear:number;
}
function compileTrainSampleEnvelope(route:TrainRouteMetric,offsets:readonly number[],
    targets:readonly number[],extents?:readonly TrainTrafficFootprintExtent[],maximumOffsets:readonly number[]=offsets):TrainWheelbaseSampleEnvelope{
    if(!route||typeof route.loop!=='boolean'||!Number.isFinite(route.length)||route.length<=0||route.length>1e9||
       !Array.isArray(offsets)||!Array.isArray(targets)||offsets.length<1||offsets.length>MAX_TRAIN_CARS||
       targets.length!==offsets.length||offsets[0]!==0||maximumOffsets.length!==offsets.length||maximumOffsets[0]!==0)
        throw Error('Invalid train wheelbase sample envelope.');
    if(extents!==undefined&&(!Array.isArray(extents)||extents.length!==offsets.length))
        throw Error('Invalid train traffic footprint count.');
    let frontOffset=0,rearOffset=0,previous=-1,previousMaximum=-1;
    for(let i=0;i<offsets.length;i++){
        const offset=offsets[i],maximum=maximumOffsets[i],target=targets[i];
        if(!Number.isFinite(offset)||offset<0||offset<=previous||offset>route.length||
           (route.loop&&offset===route.length)||!Number.isFinite(maximum)||maximum<offset||maximum<=previousMaximum||
           !Number.isFinite(target)||target<0||target>10000||
           (target!==0&&target<.01))
            throw Error('Invalid train wheelbase sample envelope row.');
        const reach=trainWheelbaseSearchSpan(route,target)*(route.loop ? .5 : 1);
        const extent=extents===undefined?{front:0,rear:0}:extents[i];
        if(!extent||![extent.front,extent.rear].every(v=>Number.isFinite(v)&&v>=0&&v<=10000))
            throw Error('Invalid train traffic footprint extent.');
        frontOffset=Math.max(frontOffset,reach+extent.front-offset);
        rearOffset=Math.max(rearOffset,maximum+reach+extent.rear);
        previous=offset;previousMaximum=maximum;
    }
    return Object.freeze({frontOffset,rearOffset});
}
/** Fixed route admission contract for conservative arc-domain occupancy.
 * Offsets/targets/extents are in ordered Cars identity order. The caller must
 * separately validate nominal layout fit and all intermediate gate spacings.
 * On open routes the movement interval keeps the declared footprint inside
 * the route. On loops only the initial interval is restricted; running heads
 * may wrap. A loop must have an explicit first gate (possibly the seam).
 * All quantities use represented arc distance, not actual mesh clearance. */
export interface TrainAuthoredTrafficFootprint extends TrainWheelbaseSampleEnvelope,TrainTrafficEnvelope {
    readonly initialHeadMin:number;
    readonly initialHeadMax:number;
    /** Null on loops, otherwise the inclusive upper bound for running head. */
    readonly openHeadMax:number|null;
}
export function compileTrainAuthoredTrafficFootprint(route:TrainRouteMetric,
    offsets:readonly number[],targets:readonly number[],extents:readonly TrainTrafficFootprintExtent[],
    stopGap:number,tailClearance:number,firstGateDistance:number|null):TrainAuthoredTrafficFootprint{
    if(!Array.isArray(extents))throw Error('Train traffic footprint requires one explicit extent per car.');
    return compileTrainTrafficAdmission(route,compileTrainSampleEnvelope(route,offsets,targets,extents),stopGap,tailClearance,firstGateDistance);
}
/** Open append-only history must reserve the FULL search span, even if a
 * short initial or rebased route could otherwise clamp the solver's cap.
 * A fitting envelope keeps every center at least that far inside both
 * endpoints, so neither append nor prefix discard changes its search window.
 * No first-gate check here: retained history is not fresh admission. */
export function compileTrainDynamicAuthoredTrafficFootprint(route:TrainRouteMetric,
    offsets:readonly number[],targets:readonly number[],extents:readonly TrainTrafficFootprintExtent[],
    stopGap:number,tailClearance:number):TrainAuthoredTrafficFootprint{
    if(!route||route.loop!==false||!Array.isArray(targets)||
       targets.some(target=>!Number.isFinite(target)||target<0||target>10000||
           trainWheelbaseFullSearchSpan(target)>route.length))
        throw Error('Dynamic train footprint requires an open route with the full wheelbase search span.');
    return compileTrainAuthoredTrafficFootprint(route,offsets,targets,extents,stopGap,tailClearance,null);
}
function compileTrainTrafficAdmission(route:TrainRouteMetric,sample:TrainWheelbaseSampleEnvelope,
    stopGap:number,tailClearance:number,firstGateDistance:number|null):TrainAuthoredTrafficFootprint{
    if(!Number.isFinite(stopGap)||stopGap<.001||stopGap>1||
       !Number.isFinite(tailClearance)||tailClearance<0||tailClearance>10000)
        throw Error('Invalid train traffic footprint clearance.');
    if(firstGateDistance===null?route.loop:
       !Number.isFinite(firstGateDistance)||firstGateDistance<=0||firstGateDistance>route.length)
        throw Error('Invalid train traffic footprint first gate.');
    const effectiveStop=sample.frontOffset+stopGap;
    const tailOffset=sample.rearOffset;
    if(route.loop&&route.length<=tailOffset+tailClearance+effectiveStop)
        throw Error('Train traffic footprint does not fit loop with clearance.');
    const openHeadMax=route.loop?null:route.length-sample.frontOffset;
    const initialHeadMax=Math.min(openHeadMax??route.length,
        firstGateDistance===null?route.length:firstGateDistance-effectiveStop);
    if(initialHeadMax<tailOffset)
        throw Error('Train traffic footprint does not fit before first gate or endpoint.');
    return Object.freeze({...sample,tailOffset,stopGap:effectiveStop,
        initialHeadMin:tailOffset,initialHeadMax,openHeadMax});
}
/** Bounded local chord solve. For open routes slide the whole sampling
 * window inward at endpoints; for loops use unwrapped coordinates.
 * Search the first sampled crossing, never assume a global monotone curve.
 * A narrow unsampled crossing or discontinuity may fail to converge.
 * Sample must be deterministic for the duration of this synchronous solve;
 * repeated clamped endpoints reuse copied scalar coordinates. */
export function solveTrainWheelbase(route:TrainRouteMetric,center:number,target:number,
    sample:(distance:number)=>TrainDirection):TrainWheelbaseSolution|null{
    if(!Number.isFinite(center)||center<0||center>route.length||
       !Number.isFinite(target)||target<.01||target>10000||
       !Number.isFinite(route.length)||route.length<=0)
        throw Error('Invalid train wheelbase settings.');
    const maximum=trainWheelbaseSearchSpan(route,target);
    const tolerance=Math.max(1e-6,target*1e-6);
    let rearKey=NaN,frontKey=NaN,ax=0,ay=0,az=0,bx=0,by=0,bz=0;
    const evaluate=(span:number):TrainWheelbaseSolution=>{
        const rearDistance=route.loop?center-span*.5:Math.max(0,Math.min(route.length-span,center-span*.5));
        const frontDistance=rearDistance+span;
        if(rearDistance!==rearKey){const a=sample(rearDistance);ax=a.x;ay=a.y;az=a.z;rearKey=rearDistance;}
        if(frontDistance!==frontKey){const b=sample(frontDistance);bx=b.x;by=b.y;bz=b.z;frontKey=frontDistance;}
        const measured=Math.hypot(bx-ax,by-ay,bz-az);
        if(!Number.isFinite(measured))throw Error('Invalid train wheelbase sample.');
        return {rearDistance,frontDistance,measured};
    };
    let lo=0;
    for(let step=1;step<=32;step++){
        let hi=maximum*step/32;
        const candidate=evaluate(hi);
        if(Math.abs(candidate.measured-target)<=tolerance)return candidate;
        if(candidate.measured>target){
            for(let i=0;i<32;i++){
                const mid=lo+(hi-lo)*.5,result=evaluate(mid);
                if(Math.abs(result.measured-target)<=tolerance)return result;
                if(result.measured<target)lo=mid;else hi=mid;
            }
            // Never report success on interval width alone.
            return null;
        }
        lo=hi;
    }
    return null;
}
const dot=(a:TrainDirection,b:TrainDirection)=>a.x*b.x+a.y*b.y+a.z*b.z;
/** A nominal front anchor and travel direction for a candidate trailing car. */
/** Arc budget for a sequential, NOT circularly connected, consist.
 * A loop reserves the nominal tail-to-head gap; an open route reserves
 * the nominal rear extent. Each remaining pair needs at least half of
 * its nominal center gap under the bounded local coupler search. */
/** Common pair search bounds for both the solver and traffic analysis.
 * A finite available arc budget can only reduce the upper bound. */
function trainCouplerSearchBounds(nominalGap:number,available:number):{minimum:number;maximum:number}{
    return {minimum:nominalGap*.5,maximum:Math.min(nominalGap*2,available)};
}
/** Conservative fixed-route sequential coupler plan. Each resolved trailing
 * center lies within the cumulative pair search bounds, regardless of slack
 * preference or the route-specific available budget. This is a feasibility
 * bound, not a guarantee that a geometric root exists. */
export interface TrainCoupledTrafficFootprint extends TrainAuthoredTrafficFootprint {
    readonly minimumOffsets:readonly number[];
    readonly maximumOffsets:readonly number[];
}
export function compileTrainCoupledTrafficFootprint(route:TrainRouteMetric,lengths:readonly number[],
    gap:number,targets:readonly number[],extents:readonly TrainTrafficFootprintExtent[],
    stopGap:number,tailClearance:number,firstGateDistance:number|null,
    anchors?:readonly TrainCouplerOffsets[]):TrainCoupledTrafficFootprint{
    const {spacing,gaps}=compileTrainCouplerLayout(lengths,gap,anchors);
    if(!route||typeof route.loop!=='boolean'||!Number.isFinite(route.length)||route.length<=0||route.length>1e9||
       !Array.isArray(targets)||targets.length!==lengths.length||!Array.isArray(extents)||
       targets.some(target=>!Number.isFinite(target)||target<.01||target>=route.length||target>10000))
        throw Error('Invalid coupled train traffic footprint.');
    // Keep nominal center/anchor layout feasibility, even when a shorter
    // geometric consist might happen to fit. Never treat the seam gap as
    // another solved pair: the consist is sequential, not circularly coupled.
    normalizeSpacedTrainHead(route,0,spacing);
    const minimumOffsets=[0],maximumOffsets=[0];
    for(let i=1;i<gaps.length;i++){
        const {minimum,maximum}=trainCouplerSearchBounds(gaps[i],Infinity);
        minimumOffsets.push(minimumOffsets[i-1]+minimum);
        maximumOffsets.push(maximumOffsets[i-1]+maximum);
    }
    const sample=compileTrainSampleEnvelope(route,minimumOffsets,targets,extents,maximumOffsets);
    // Preserve the existing nominal open head interval as well as the
    // additional authored sample-window reach, even on a one-car consist.
    const conservative={
        frontOffset:Math.max(sample.frontOffset,spacing.openFront??0),
        rearOffset:Math.max(sample.rearOffset,spacing.tail+(spacing.openRear??0))
    };
    const plan=compileTrainTrafficAdmission(route,conservative,stopGap,tailClearance,firstGateDistance);
    return Object.freeze({...plan,minimumOffsets:Object.freeze(minimumOffsets),maximumOffsets:Object.freeze(maximumOffsets)});
}
/** Dynamic open history must preserve not only the entire wheelbase
 * search window, but also the full sequential pair search interval.
 * The ordinary fixed-route plan can permit an open-route budget to
 * shorten pair search intervals. That is unsuitable for prefix rebasing:
 * a changed search interval may change the sampled root on the same curve.
 * Reserve maximum cumulative center travel PLUS nominal rear anchor/body
 * extent, in addition to the authored wheelbase sample envelope. This
 * ensures every pair's available budget is >= its full upper search bound
 * even after a cleared prefix is removed. No initial gate assumption. */
export function compileTrainDynamicCoupledTrafficFootprint(route:TrainRouteMetric,lengths:readonly number[],
    gap:number,targets:readonly number[],extents:readonly TrainTrafficFootprintExtent[],
    stopGap:number,tailClearance:number,anchors?:readonly TrainCouplerOffsets[]):TrainCoupledTrafficFootprint{
    if(!route||route.loop!==false||!Array.isArray(targets)||
       targets.some(target=>!Number.isFinite(target)||target<.01||target>10000||
           trainWheelbaseFullSearchSpan(target)>route.length))
        throw Error('Dynamic coupled footprint requires an open route with the full wheelbase search span.');
    const fixed=compileTrainCoupledTrafficFootprint(route,lengths,gap,targets,extents,stopGap,tailClearance,null,anchors);
    const {spacing}=compileTrainCouplerLayout(lengths,gap,anchors);
    const fullBudgetRear=fixed.maximumOffsets[fixed.maximumOffsets.length-1]+(spacing.openRear??0);
    const sample={frontOffset:fixed.frontOffset,rearOffset:Math.max(fixed.rearOffset,fullBudgetRear)};
    const plan=compileTrainTrafficAdmission(route,sample,stopGap,tailClearance,null);
    return Object.freeze({...plan,minimumOffsets:fixed.minimumOffsets,maximumOffsets:fixed.maximumOffsets});
}
export interface TrainCouplerBudget {
    readonly travelLimit:number;
    readonly remainingMinimum:readonly number[];
}
export function compileTrainCouplerBudget(route:TrainRouteMetric,head:number,lengths:readonly number[],gap:number,anchors?:readonly TrainCouplerOffsets[]):TrainCouplerBudget{
    const {spacing:layout,gaps}=compileTrainCouplerLayout(lengths,gap,anchors);
    if(gap<.01||lengths.length>16||!Number.isFinite(head)||head<0||head>route.length)
        throw Error('Invalid train coupler budget.');
    if(normalizeSpacedTrainHead(route,head,layout)!==head)
        throw Error('Train coupler head must fit nominal route bounds.');
    const last=lengths.length-1;
    const travelLimit=route.loop?route.length-gaps[0]:head-layout.openRear!;
    const remainingMinimum=new Array<number>(lengths.length).fill(0);
    for(let i=last-1;i>=0;i--)
        remainingMinimum[i]=remainingMinimum[i+1]+gaps[i+1]*.5;
    return Object.freeze({travelLimit,remainingMinimum:Object.freeze(remainingMinimum)});
}
/** Positive symmetric world gap range. Zero slack preserves the exact solver. */
export interface TrainCouplerGapRange {readonly minimum:number;readonly maximum:number}
export function trainCouplerGapRange(target:number,slack=0):TrainCouplerGapRange{
    if(!Number.isFinite(target)||target<.01||target>5000||!Number.isFinite(slack)||slack<0||
        slack>target-.01||slack>5000-target)
        throw Error('Invalid train coupler slack: gap range must stay within .01–5000.');
    return {minimum:Math.max(.01,target-slack),maximum:Math.min(5000,target+slack)};
}
/** Kinematic drive and shared normalized slack bias. No forces or masses. */
export interface TrainSlackMotion {readonly speed:number;readonly bias:number}
export interface TrainSlackStep extends TrainSlackMotion {readonly distance:number}
export function advanceTrainSlackMotion(state:TrainSlackMotion,targetSpeed:number,acceleration:number,deceleration:number,response:number,dt:number):TrainSlackStep{
    if(![state.speed,state.bias,targetSpeed,acceleration,deceleration,response,dt].every(Number.isFinite)||
        state.speed<0||state.speed>10000||Math.abs(state.bias)>1||targetSpeed<0||targetSpeed>10000||
        acceleration<.01||acceleration>10000||deceleration<.01||deceleration>10000||
        response<.01||response>60||dt<0||dt>1e6)
        throw Error('Invalid train dynamic slack motion.');
    const difference=targetSpeed-state.speed,direction=Math.sign(difference);
    const rate=direction>=0?acceleration:deceleration;
    const ramp=Math.min(dt,Math.abs(difference)/rate);
    const speed=ramp>=Math.abs(difference)/rate?targetSpeed:state.speed+direction*rate*ramp;
    // Exact integral of a linear speed ramp followed by constant speed.
    const distance=(state.speed+speed)*.5*ramp+speed*(dt-ramp);
    // Exponential response during ramp, then relax to neutral at cruise.
    const during=direction+(state.bias-direction)*Math.exp(-ramp/response);
    const bias=Math.max(-1,Math.min(1,during*Math.exp(-(dt-ramp)/response)));
    return {speed,bias,distance};
}
/** Exact cascade of equal-time-constant first-order filters. Stage zero
 * is the existing shared drive bias. Downstream stages are detached values
 * for ordered coupler pairs, not physical forces or car velocities. */
export interface TrainSlackPropagationStep extends TrainSlackStep {readonly downstream:readonly number[]}
export function advanceTrainSlackPropagation(state:TrainSlackMotion,downstream:readonly number[],
    targetSpeed:number,acceleration:number,deceleration:number,response:number,dt:number):TrainSlackPropagationStep{
    const step=advanceTrainSlackMotion(state,targetSpeed,acceleration,deceleration,response,dt);
    if(!Array.isArray(downstream)||downstream.length>14)throw Error('Invalid train slack propagation count.');
    for(const bias of downstream)if(!Number.isFinite(bias)||Math.abs(bias)>1)
        throw Error('Invalid train slack propagation bias.');
    const difference=targetSpeed-state.speed,direction=Math.sign(difference);
    const ramp=Math.min(dt,Math.abs(difference)/(direction>=0?acceleration:deceleration));
    const evolve=(values:readonly number[],input:number,duration:number):number[]=>{
        if(duration===0)return values.slice();
        const x=duration/response,weights=[Math.exp(-x)];
        for(let k=1;k<values.length;k++)weights.push(weights[k-1]*x/k);
        // Matrix exponential of a lower bidiagonal cascade. Nonnegative
        // weights keep each stage in range, even at very large timesteps.
        return values.map((_,i)=>{
            let sum=0,mass=0;
            for(let k=0;k<=i;k++){sum+=weights[k]*values[i-k];mass+=weights[k];}
            return Math.max(-1,Math.min(1,sum+input*Math.max(0,1-mass)));
        });
    };
    const values=evolve(evolve([state.bias,...downstream],direction,ramp),0,dt-ramp);
    return {...step,downstream:values.slice(1)};
}
/** Reconcile a free drive proposal with the distance actually admitted by
 * traffic. Integrate only the elapsed moving prefix; discard unused time
 * at a bounded tick cap. A denied gate or endpoint is a kinematic hard
 * stop (not a braking model); freeze bias at contact, including at rest.
 * Pure: callers commit state only after pose and reservation commit. */
export function reconcileTrainTrafficSlack(state:TrainSlackMotion,downstream:readonly number[],
    targetSpeed:number,acceleration:number,deceleration:number,response:number,dt:number,
    admittedDistance:number,hardStop:boolean):TrainSlackPropagationStep{
    const full=advanceTrainSlackPropagation(state,downstream,targetSpeed,acceleration,deceleration,response,dt);
    const tolerance=1e-8+32*Number.EPSILON*Math.max(1,full.distance,admittedDistance);
    if(!Number.isFinite(admittedDistance)||admittedDistance<0||admittedDistance>full.distance+tolerance||typeof hardStop!=='boolean')
        throw Error('Invalid admitted train traffic motion.');
    const admitted=Math.min(admittedDistance,full.distance);
    let used=dt;
    if(hardStop&&admitted===0)used=0;
    else if(admitted<full.distance){
        const difference=targetSpeed-state.speed;
        const rate=difference>=0?acceleration:-deceleration;
        const ramp=Math.min(dt,Math.abs(difference/rate));
        const rampSpeed=state.speed+rate*ramp;
        const rampDistance=(state.speed+rampSpeed)*.5*ramp;
        // Stable inverse of d = v*t + a*t²/2, then constant-speed cruise.
        if(admitted===0)used=0;
        else if(admitted<=rampDistance){
            const endSpeed=Math.sqrt(Math.max(0,state.speed*state.speed+2*rate*admitted));
            used=2*admitted/(state.speed+endSpeed);
        }else used=ramp+(admitted-rampDistance)/targetSpeed;
        used=Math.max(0,Math.min(dt,used));
    }
    const step=used===dt?full:advanceTrainSlackPropagation(state,downstream,targetSpeed,acceleration,deceleration,response,used);
    return {...step,distance:admitted,speed:hardStop?0:step.speed};
}
/** Endpoint-aware trapezoidal/triangular drive profile. Split a tick at
 * phase boundaries, preserving the exact slack cascade for each segment. */
export interface TrainEndpointSlackStep extends TrainSlackPropagationStep {readonly arrived:boolean}
export function advanceTrainEndpointSlack(state:TrainSlackMotion,downstream:readonly number[],
    targetSpeed:number,acceleration:number,deceleration:number,response:number,dt:number,remaining:number):TrainEndpointSlackStep{
    // Validate the entire input, including a tick that stops immediately.
    let current=advanceTrainSlackPropagation(state,downstream,targetSpeed,acceleration,deceleration,response,0);
    if(!Number.isFinite(dt)||dt<0||dt>1e6||!Number.isFinite(remaining)||remaining<0||remaining>1e9)
        throw Error('Invalid train endpoint braking bounds.');
    const stopping=state.speed*state.speed/(2*deceleration);
    const tolerance=1e-8+64*Number.EPSILON*Math.max(1,remaining,stopping);
    if(stopping>remaining+tolerance)
        throw Error('Train endpoint braking infeasible at current speed; seek or restart.');
    let time=dt,travel=0;
    const finish=(arrived=false):TrainEndpointSlackStep=>({...current,distance:arrived?remaining:Math.min(remaining,travel),arrived});
    const segment=(target:number,duration:number):boolean=>{
        if(duration<=0)return true;
        const used=Math.min(time,duration);
        if(used>0){
            current=advanceTrainSlackPropagation(current,current.downstream,target,acceleration,deceleration,response,used);
            travel+=current.distance;time=Math.max(0,time-used);
        }
        return used===duration;
    };
    if(remaining===0&&state.speed===0)return finish(true);
    if(dt===0)return finish();
    // A lowered speed command may stop short. Never accelerate to the
    // endpoint when the command is zero.
    if(current.speed>targetSpeed){
        if(!segment(targetSpeed,(current.speed-targetSpeed)/deceleration))return finish();
    }
    if(targetSpeed===0){
        if(current.speed===0&&remaining-travel<=tolerance)return finish(true);
        segment(0,time);return finish();
    }
    const left=Math.max(0,remaining-travel);
    const speed=current.speed;
    // Solve acceleration distance + braking distance = remaining distance.
    const peak=Math.max(speed,Math.min(targetSpeed,
        Math.sqrt((2*acceleration*deceleration*left+deceleration*speed*speed)/(acceleration+deceleration))));
    if(!segment(peak,(peak-speed)/acceleration))return finish();
    const brakeDistance=current.speed*current.speed/(2*deceleration);
    const cruise=Math.max(0,remaining-travel-brakeDistance);
    if(current.speed>0&&!segment(current.speed,cruise/current.speed))return finish();
    if(!segment(0,current.speed/deceleration))return finish();
    if(Math.abs(remaining-travel)>tolerance||current.speed!==0)
        throw Error('Train endpoint braking did not converge.');
    // Ignore unused time after arrival; playback pauses at the endpoint.
    return finish(true);
}
/** Pure traffic braking proposal, before actual gate admission. */
export interface TrainTrafficBrakeStep extends TrainSlackPropagationStep {
    readonly stopped:boolean;
    readonly emergency:boolean;
    readonly capped:boolean;
}
/** A finite stop distance is a current lookahead bound, not a reservation.
 * Plan an analytic stop using the existing endpoint profile. If stopping
 * distance is already too long, command maximum deceleration and clamp
 * with a kinematic hard stop only at contact. A work cap truncates elapsed
 * time rather than forcing a stop. No state mutation or gate side effects. */
export function planTrainTrafficBrake(state:TrainSlackMotion,downstream:readonly number[],
    targetSpeed:number,acceleration:number,deceleration:number,response:number,dt:number,
    remaining:number|null,travelCap:number):TrainTrafficBrakeStep{
    const free=advanceTrainSlackPropagation(state,downstream,targetSpeed,acceleration,deceleration,response,dt);
    if((remaining!==null&&(!Number.isFinite(remaining)||remaining<0||remaining>1e9))||
       !Number.isFinite(travelCap)||travelCap<0||travelCap>1e9)
        throw Error('Invalid train traffic braking bounds.');
    const stopping=state.speed*state.speed/(2*deceleration);
    const tolerance=remaining===null?0:1e-8+64*Number.EPSILON*Math.max(1,remaining,stopping);
    const emergency=remaining!==null&&stopping>remaining+tolerance;
    const evaluate=(time:number):TrainSlackPropagationStep=>{
        if(remaining===null)return time===dt?free:advanceTrainSlackPropagation(state,downstream,targetSpeed,acceleration,deceleration,response,time);
        if(emergency){
            const braking=advanceTrainSlackPropagation(state,downstream,0,acceleration,deceleration,response,time);
            return braking.distance>=remaining?reconcileTrainTrafficSlack(state,downstream,0,acceleration,deceleration,response,time,remaining,true):braking;
        }
        return advanceTrainEndpointSlack(state,downstream,targetSpeed,acceleration,deceleration,response,time,remaining);
    };
    // A stationary denied train must not evolve bias while waiting.
    if(remaining===0)return {speed:0,bias:state.bias,downstream:downstream.slice(),distance:0,stopped:true,emergency,capped:false};
    let step=evaluate(dt),capped=false;
    if(step.distance>travelCap){
        // Invert the monotone integrated distance of the actual multi-phase
        // profile, not the free acceleration ramp. Keep the lower bracket
        // so rounding never pushes the proposal beyond the work cap.
        let lo=0,hi=dt;
        step=evaluate(0);
        for(let i=0;i<56;i++){
            const mid=lo+(hi-lo)*.5,trial=evaluate(mid);
            if(trial.distance<=travelCap){lo=mid;step=trial;}else hi=mid;
        }
        capped=true;
    }
    return {...step,stopped:remaining!==null&&step.distance>=remaining&&step.speed===0,emergency,capped};
}
export interface TrainCouplerSample {front:TrainDirection;forward:TrainDirection}
export interface TrainCouplerSolution<T extends TrainCouplerSample>{gap:number;measured:number;sample:T}
/** Search locally behind the preceding car. Positive separation must point
 * forward along both bodies; a backwards/overlapping anchor is not a root.
 * Callback returns detached deterministic samples for this synchronous solve. */
export function solveTrainCoupler<T extends TrainCouplerSample>(rear:TrainDirection,forward:TrainDirection,
    nominalGap:number,available:number,target:number,sample:(gap:number)=>T,slack=0,preferredBias?:number):TrainCouplerSolution<T>|null{
    if(![rear.x,rear.y,rear.z,forward.x,forward.y,forward.z,nominalGap,available,target].every(Number.isFinite)||
       nominalGap<.01||nominalGap>10000||available<0||target<.01||target>5000)
        throw Error('Invalid train coupler settings.');
    const range=trainCouplerGapRange(target,slack);
    if(preferredBias!==undefined){
        if(!Number.isFinite(preferredBias)||Math.abs(preferredBias)>1)throw Error('Invalid train dynamic slack bias.');
        if(slack>0){
            // Prefer an interior gap, preserving the strict configured interval
            // even with the exact solver's numerical tolerance. Fall back to
            // the existing geometric interval if the preferred root is absent.
            const preferred=target+slack*.9*preferredBias;
            const solved=solveTrainCoupler(rear,forward,nominalGap,available,preferred,sample);
            if(solved&&solved.measured>=range.minimum&&solved.measured<=range.maximum)return solved;
        }
    }
    const {minimum,maximum}=trainCouplerSearchBounds(nominalGap,available);
    if(maximum<minimum)return null;
    const tolerance=Math.max(1e-5,target*1e-5);
    const evaluate=(gap:number)=>{
        const s=sample(gap),d={x:rear.x-s.front.x,y:rear.y-s.front.y,z:rear.z-s.front.z};
        const measured=Math.hypot(d.x,d.y,d.z),a=dot(d,forward),b=dot(d,s.forward);
        if(![measured,a,b].every(Number.isFinite))throw Error('Invalid train coupler sample.');
        const valid=a>0&&b>0&&dot(forward,s.forward)>0;
        return {result:{gap,measured,sample:s},valid,error:valid?measured-target:-measured-target};
    };
    const accepted=(v:ReturnType<typeof evaluate>)=>v.valid&&(slack===0?Math.abs(v.result.measured-target)<=tolerance:
        v.result.measured>=range.minimum&&v.result.measured<=range.maximum);
    // Reuse the nominal probe if the deterministic scan visits it again.
    // No cross-pair or cross-frame caching, and no change in root order.
    const nominal=nominalGap<=maximum?evaluate(nominalGap):null;
    if(nominal&&accepted(nominal))return nominal.result;
    const probe=(gap:number)=>nominal&&gap===nominalGap?nominal:evaluate(gap);
    let lo=minimum,prior=probe(lo);
    if(accepted(prior))return prior.result;
    for(let step=1;step<=16;step++){
        let hi=minimum+(maximum-minimum)*step/16;
        const next=probe(hi);
        if(accepted(next))return next.result;
        if(prior.error<0&&next.error>0){
            for(let i=0;i<32;i++){
                const mid=lo+(hi-lo)*.5,v=probe(mid);
                if(accepted(v))return v.result;
                if(v.error<0)lo=mid;else hi=mid;
            }
            return null;
        }
        lo=hi;prior=next;
    }
    return null;
}
const cross=(a:TrainDirection,b:TrainDirection)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
function unit(v:TrainDirection):TrainDirection|null{
    const n=Math.hypot(v.x,v.y,v.z);
    return Number.isFinite(n)&&n>1e-8?{x:v.x/n,y:v.y/n,z:v.z/n}:null;
}
/** Chord orientation only: preserve center and project its transported up
 * onto the new forward plane. Degenerate/back-facing chord or parallel up
 * falls back to the original center frame, avoiding a 180-degree flip.
 * Invalid nonfinite inputs are never silently repaired. */
export function trainChordAxes(rear:TrainDirection,front:TrainDirection,tangent:TrainDirection,up:TrainDirection){
    for(const p of [rear,front,tangent,up])if(![p.x,p.y,p.z].every(Number.isFinite))throw Error('Invalid train orientation sample.');
    const forward=unit({x:front.x-rear.x,y:front.y-rear.y,z:front.z-rear.z}),center=unit(tangent);
    if(!forward||!center||dot(forward,center)<=1e-6)return null;
    const right=unit(cross(up,forward));if(!right)return null;
    const correctedUp=unit(cross(forward,right));if(!correctedUp)return null;
    return {right,up:correctedUp,forward};
}
export function advanceTrainHead(route:TrainRouteMetric,head:number,speed:number,dt:number,carCount:number,spacing:number):{distance:number;arrived:boolean}{
    if(!Number.isFinite(speed)||speed<0||speed>10000||!Number.isFinite(dt)||dt<0||dt>1e6)
        throw Error('Invalid train speed or timestep.');
    const start=normalizeTrainHead(route,head,carCount,spacing);
    const distance=normalizeTrainHead(route,start+speed*dt,carCount,spacing);
    return {distance,arrived:!route.loop&&distance>=route.length};
}

/** Retain the leg occupied by the tail and every join within its rear
 * clearance. Always keep at least the final leg. Strict comparison matches
 * the traffic release rule; a tail exactly on the margin is not clear. */
export function trainHistoryDiscardCount(route:TrainRouteMetric,head:number,tailOffset:number,clearance:number):number{
    if(route.loop||![head,tailOffset,clearance].every(Number.isFinite)||head<tailOffset||head>route.length||tailOffset<0||clearance<0)
        throw Error('Invalid dynamic train history bounds.');
    let count=0;
    while(count<route.legs.length-1&&head-tailOffset>route.legs[count].end+clearance)count++;
    return count;
}
