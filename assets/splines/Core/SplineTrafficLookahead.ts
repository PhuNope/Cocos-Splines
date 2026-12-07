/** Read-only longitudinal stop forecast, not an admission or physics solver.
 * The caller resolves candidate exits without callbacks or advancing a
 * RoundRobin cursor. The sampled world arc is a centerline approximation. */
import {worldArcDistanceAt,type WorldArcSample} from './SplineWorldArcLength';
import type {SplineHeadwayRegistry,TravelDirection} from './SplineHeadway';
import type {SplineTrafficGate} from './SplineTrafficGate';
import type {SplineProximityRegistry,ProximityPoint} from './SplineProximity';

const unit=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1;
const ownerValid=(o:object)=>!!o&&typeof o==='object';
const MAX_WORLD_LENGTH=1e7;
export interface TrafficWorldArc {
    readonly samples:ReadonlyArray<Readonly<WorldArcSample>>;
    readonly length:number;
}
/** Validate once per geometry revision. Own an immutable table so author
 * edits to a caller-supplied table cannot invalidate its inverse. */
export function compileTrafficWorldArc(samples:readonly WorldArcSample[]):TrafficWorldArc{
    if(!Array.isArray(samples)||samples.length<2||samples.length>4097)
        throw Error('Invalid traffic world arc sample count.');
    let previous=-1,distance=-1;
    const copy=samples.map((s,i)=>{
        if(!s||!unit(s.progress)||s.progress<=previous||
            !Number.isFinite(s.distance)||s.distance<0||s.distance>MAX_WORLD_LENGTH||s.distance<distance||
            (i===0&&(s.progress!==0||s.distance!==0))||
            (i===samples.length-1&&(s.progress!==1||s.distance<=1e-9)))
            throw Error('Invalid traffic world arc sample.');
        previous=s.progress;distance=s.distance;
        return Object.freeze({progress:s.progress,distance:s.distance});
    });
    return Object.freeze({samples:Object.freeze(copy),length:distance});
}
export interface TrafficArcSpan {
    readonly from:number;
    readonly direction:TravelDirection;
    readonly boundary:number;
    readonly availableDistance:number;
    distanceTo(progress:number):number;
    progressAtTravel(distance:number):number;
}
/** A span never wraps implicitly, even on a closed spline. The caller must
 * commit seam traversal separately. Distance zero preserves the current
 * progress, including a zero-length plateau. Interior inverse ties select
 * the first point reached in the travel direction; full span reaches the
 * explicit boundary. No extrapolation beyond that boundary. */
export function trafficArcSpan(arc:TrafficWorldArc,from:number,direction:TravelDirection,
    boundary=direction===1?1:0):TrafficArcSpan{
    if(!arc||!unit(from)||!unit(boundary)||(direction!==1&&direction!==-1)||
        direction*(boundary-from)<0)throw Error('Invalid traffic arc span.');
    const samples=arc.samples,start=worldArcDistanceAt(samples,from),end=worldArcDistanceAt(samples,boundary);
    const availableDistance=Math.max(0,direction*(end-start));
    const distanceTo=(progress:number)=>{
        if(!unit(progress)||direction*(progress-from)<0||direction*(boundary-progress)<0)
            throw Error('Progress outside traffic arc span.');
        return Math.max(0,direction*(worldArcDistanceAt(samples,progress)-start));
    };
    const progressAtTravel=(distance:number)=>{
        if(!Number.isFinite(distance)||distance<0||distance>availableDistance)
            throw Error('Distance outside traffic arc span.');
        if(distance===0)return from;
        if(distance===availableDistance)return boundary;
        const target=start+direction*distance;
        let lo=0,hi=samples.length-1;
        // Forward lower_bound, reverse upper_bound. This also chooses the
        // correct endpoint of an equal-distance plateau.
        while(lo+1<hi){
            const mid=(lo+hi)>>1;
            if(direction===1?samples[mid].distance<target:samples[mid].distance<=target)lo=mid;
            else hi=mid;
        }
        const a=samples[lo],b=samples[hi],delta=b.distance-a.distance;
        const progress=delta>0?a.progress+(b.progress-a.progress)*(target-a.distance)/delta:
            direction===1?a.progress:b.progress;
        return Math.max(Math.min(from,boundary),Math.min(Math.max(from,boundary),progress));
    };
    return Object.freeze({from,direction,boundary,availableDistance,distanceTo,progressAtTravel});
}
export interface TrafficStopGate {
    readonly junction:object;
    readonly exitIndex:number;
    readonly progress:number;
    readonly capacity:number;
    readonly green:boolean;
    readonly priority?:number;
}
export interface TrafficStopLookaheadInput {
    readonly owner:object;
    readonly track:object;
    readonly arc:TrafficWorldArc;
    readonly progress:number;
    readonly direction:TravelDirection;
    readonly closed:boolean;
    /** Optional explicit boundary, e.g. route arrival or next traversal split. */
    readonly boundary?:number;
    readonly stopAtBoundary:boolean;
    readonly minGap:number;
    readonly laneIds:readonly number[];
    /** Only already-resolved exits. No speculative route selection. */
    readonly gates:readonly TrafficStopGate[];
    readonly headway?:SplineHeadwayRegistry;
    readonly gate?:SplineTrafficGate;
}
export type TrafficStopReason='boundary'|'headway'|'junction';
export interface TrafficStopLookahead {
    readonly span:TrafficArcSpan;
    readonly stopDistance:number|null;
    readonly reason:TrafficStopReason|null;
    readonly leader:object|null;
    readonly blockedGate:Readonly<TrafficStopGate>|null;
}
export function forecastTrafficStop(input:TrafficStopLookaheadInput):TrafficStopLookahead{
    if(!input||!ownerValid(input.owner)||!ownerValid(input.track)||typeof input.closed!=='boolean'||
        typeof input.stopAtBoundary!=='boolean'||!Number.isFinite(input.minGap)||input.minGap<0||
        !Array.isArray(input.laneIds)||input.laneIds.length>2||new Set(input.laneIds).size!==input.laneIds.length||
        input.laneIds.some(lane=>!Number.isInteger(lane)||lane<0||lane>31)||
        !Array.isArray(input.gates)||input.gates.length>1024||
        (input.gates.length>0&&!input.gate)||(input.laneIds.length>0&&!input.headway))
        throw Error('Invalid traffic stop lookahead.');
    const span=trafficArcSpan(input.arc,input.progress,input.direction,input.boundary);
    let stopDistance=input.stopAtBoundary?span.availableDistance:Infinity;
    let reason:TrafficStopReason|null=input.stopAtBoundary?'boundary':null,leader:object|null=null;
    let blockedGate:Readonly<TrafficStopGate>|null=null;
    // Headway can see across a closed seam; distance may exceed this span,
    // which is useful for braking before the seam. Movement itself is capped
    // by the span. No soft-brake scaling is applied here.
    for(const lane of input.laneIds){
        const p=input.headway!.peek(input.owner,input.track,input.progress,input.direction,
            input.arc.samples,input.closed,input.minGap,lane);
        if(p.availableWorldDistance!==null&&p.availableWorldDistance<stopDistance){
            stopDistance=p.availableWorldDistance;reason='headway';leader=p.leader;blockedGate=null;
        }
    }
    for(const row of input.gates){
        if(!row||!ownerValid(row.junction)||!unit(row.progress)||
            !Number.isInteger(row.exitIndex)||row.exitIndex<0||!Number.isInteger(row.capacity)||row.capacity<0||row.capacity>4096||
            typeof row.green!=='boolean'||!Number.isInteger(row.priority??0)||(row.priority??0)<0||(row.priority??0)>10)
            throw Error('Invalid resolved traffic stop gate.');
        if(input.direction*(row.progress-span.from)<0||input.direction*(span.boundary-row.progress)<0)continue;
        const distance=span.distanceTo(row.progress);
        if(distance>stopDistance)continue;
        if(!input.gate!.canEnter(input.owner,row.junction,row.exitIndex,row.capacity,row.green,row.priority??0)){
            // A tie favors an explicit denied gate over an endpoint so the
            // integration can distinguish an arrival from a waiting marker.
            if(distance<stopDistance||reason==='boundary'||reason===null){
                stopDistance=distance;reason='junction';leader=null;blockedGate=Object.freeze({...row});
            }
        }
    }
    return Object.freeze({span,stopDistance:Number.isFinite(stopDistance)?stopDistance:null,reason,leader,blockedGate});
}

/** Static or linear-envelope proximity lookahead along a compiled world-arc span.
 * This is a sampled centerline proposal, not authoritative admission.
 * Query telemetry may change; no occupant, reservation or pose is written.
 * A finite coverage budget must never be mistaken for unbounded clearance. */
export interface TrafficProximityLookaheadInput {
    readonly owner:object;
    readonly span:TrafficArcSpan;
    readonly registry:Pick<SplineProximityRegistry,'limit'>;
    readonly evaluateWorldPosition:(progress:number)=>ProximityPoint;
    readonly requestedDistance:number;
    readonly radius:number;
    readonly safetyGap:number;
    readonly samples?:number; // per window, 2..64
    readonly maxSampleDistance?:number; // WORLD arc spacing, .001..10
    readonly maxWindows?:number; // 1..8
    /** Optional linear spatial union horizon in seconds (0..1). Each window
     * uses the same snapshot and horizon, never accumulates prediction time. */
    readonly predictionSeconds?:number;
    /** Use measured constant acceleration where available, otherwise linear. */
    readonly predictionAcceleration?:boolean;
    /** Conservative rotating enclosing-sphere union, including known pivot. */
    readonly predictionRotation?:boolean;
}
export interface TrafficProximityLookahead {
    readonly reason:'clear'|'obstacle'|'budget';
    /** Distance requested, clipped to the explicit traversal boundary. */
    readonly requestedDistance:number;
    /** Distance actually scanned, including the final queried window. */
    readonly coveredDistance:number;
    /** Usable sampled prefix. Always bounded by coveredDistance. */
    readonly availableDistance:number;
    readonly obstacle:object|null;
    readonly windows:number;
}
export function forecastTrafficProximity(input:TrafficProximityLookaheadInput):TrafficProximityLookahead{
    if(!input||!ownerValid(input.owner)||!input.span||!input.registry||
        typeof input.registry.limit!=='function'||typeof input.evaluateWorldPosition!=='function'||
        typeof input.span.progressAtTravel!=='function'||
        !Number.isFinite(input.span.availableDistance)||input.span.availableDistance<0||
        input.span.availableDistance>MAX_WORLD_LENGTH||
        !Number.isFinite(input.requestedDistance)||input.requestedDistance<0||input.requestedDistance>MAX_WORLD_LENGTH||
        !Number.isFinite(input.radius)||input.radius<=0||input.radius>100||
        !Number.isFinite(input.safetyGap)||input.safetyGap<0||input.safetyGap>100)
        throw Error('Invalid traffic proximity lookahead.');
    const samples=input.samples??16,spacing=input.maxSampleDistance??.25,cap=input.maxWindows??8;
    const prediction=input.predictionSeconds??0;
    if(!Number.isFinite(prediction)||prediction<0||prediction>1)
        throw Error('Invalid traffic proximity prediction horizon.');
    if(!Number.isInteger(samples)||samples<2||samples>64||
        !Number.isFinite(spacing)||spacing<.001||spacing>10||
        !Number.isInteger(cap)||cap<1||cap>8)
        throw Error('Invalid traffic proximity sampling budget.');
    const requested=Math.min(input.requestedDistance,input.span.availableDistance);
    const windowLength=samples*spacing;
    let covered=0,windows=0;
    const result=(reason:TrafficProximityLookahead['reason'],availableDistance:number,obstacle:object|null)=>
        Object.freeze({reason,requestedDistance:requested,coveredDistance:covered,availableDistance,obstacle,windows});
    // No travel: do not query. A separate admission check must validate
    // stationary overlap before a zero-distance transfer or pose write.
    while(covered<requested&&windows<cap){
        const start=covered,end=Math.min(requested,start+windowLength),length=end-start;
        if(!(length>0))break;
        const count=Math.min(samples,Math.max(2,Math.ceil(length/spacing)));
        const report=input.registry.limit(input.owner,f=>{
            const distance=Math.min(end,Math.max(start,start+length*f));
            const p=input.span.progressAtTravel(distance),v=input.evaluateWorldPosition(p);
            if(!v||![v.x,v.y,v.z].every(Number.isFinite))throw Error('Invalid traffic proximity world position.');
            // Some evaluators reuse a mutable vector; own each sample.
            return {x:v.x,y:v.y,z:v.z};
        },input.radius,input.safetyGap,count,prediction,
            prediction>0?{translationEnvelope:true,accelerationEnvelope:input.predictionAcceleration===true,
                spatialRotationEnvelope:input.predictionRotation===true}:{});
        windows++;covered=end;
        if(!report||!Number.isFinite(report.fraction)||report.fraction<0||report.fraction>1||
            typeof report.limited!=='boolean')
            throw Error('Invalid traffic proximity query result.');
        if(report.shapeSweep?.budgetExhausted){
            // An exhausted window did not prove coverage. Preserve only
            // the previously completed windows, including telemetry.
            covered=start;
            return result('budget',start,null);
        }
        if(report.limited||report.fraction<1)
            return result('obstacle',Math.min(end,start+length*report.fraction),report.obstacle??null);
    }
    return result(covered<requested?'budget':'clear',covered,null);
}
