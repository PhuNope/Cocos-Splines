/** Opt-in, approximate swept-sphere world-proximity admission.
 * Registered obstacles use stationary spheres, AABBs, OBBs or capsules at their
 * latest known world poses. Segment-shape intersections prevent large dt from
 * tunneling across the sampled polyline of a follower's candidate path.
 * NOT a rigid-body collision solver or a multiplayer authoritative system.
 */
import {SplineSpatialHash3D,type SpatialWorkMeter} from './SplineSpatialHash3D';
import {sweepRotatingProximity,type RotatingProximityShape} from './SplineRotatingProximity';
import {SplineOwnerMaximum} from './SplineOwnerMaximum';
import {sweepMovingPrimitivePair,MAX_MOVING_PAIR_INTERVALS} from './SplineMovingPrimitivePair';
import {SplineProximityProfileSession,type ProximityProfileSummary} from './SplineProximityProfile';
import {MAX_ROTATING_QUERY_DISPATCHES,MAX_ROTATING_QUERY_INTERVALS,MAX_ROTATING_QUERY_MESH_WORK,relativePredictionSegment,relativeAcceleratedPredictionSegment,accelerationEnvelopeChords,validPredictionVelocity,validPredictionAcceleration,validPredictionAngularSpeed,validPredictionAngularVelocity,validPredictionSeconds,predictionMagnitude,type PredictionPoint,type PredictionOptions} from './SplineProximityPrediction';
import {buildProximityTriangleMesh,sweptSphereMeshEntry,type ProximityTriangleMesh} from './SplineProximityMesh';
import {sweptSphereAabbEntry,validProximityAabb,sweptSphereObbEntry,validProximityObb,copyProximityObb,type ProximityAabb,type ProximityObb,sweptSphereCapsuleEntry,validProximityCapsule,copyProximityCapsule,type ProximityCapsule,primitiveEnclosure,translateProximityPrimitive,sweepTranslatedPrimitive,sweepRigidPrimitive,MAX_RIGID_PRIMITIVE_INTERVALS,type PrimitiveRigidMotion,type ProximityPrimitive} from './SplineProximityShapes';
export interface ProximityPoint {x:number;y:number;z:number}
/** Per-query or cumulative actual rotating work; candidates are owners,
 * all other counters describe segment dispatches or interval visits. */
export interface RotatingProximityCounters {
    candidates:number;segments:number;clear:number;contact:number;
    uncertain:number;budgetExhausted:number;fallback:number;intervals:number;
    /** Subset of fallback due to shared query limits; meshWork includes culled items. */
    queryBudgetFallback:number;meshWork:number;
}
const emptyRotating=():RotatingProximityCounters=>({candidates:0,segments:0,clear:0,contact:0,
    uncertain:0,budgetExhausted:0,fallback:0,intervals:0,queryBudgetFallback:0,meshWork:0});
export interface MovingProximityCounters {
    queries:number;clear:number;uncertain:number;budget:number;
    candidates:number;movingCandidates:number;pairTests:number;
    intervals:number;fallbackIntervals:number;fallbackCandidates:number;
}
const emptyMoving=():MovingProximityCounters=>({queries:0,clear:0,uncertain:0,budget:0,
    candidates:0,movingCandidates:0,pairTests:0,intervals:0,fallbackIntervals:0,fallbackCandidates:0});
export interface ProximityTelemetry {
    occupants:number;spatialCells:number;queries:number;fallbackQueries:number;
    lastCandidates:number;lastSegmentTests:number;lastSamplePoints:number;
    lastVisitedCells:number;lastFallback:boolean;totalCandidates:number;
    totalSegmentTests:number;lastTriangleTests:number;totalTriangleTests:number;
    /** Per-mesh BVH nodes traversed, including nodes rejected by AABB culling. */
    lastBvhNodes:number;totalBvhNodes:number;
    lastPredictedCandidates:number;lastPredictionSeconds:number;
    lastAcceleratedCandidates:number;lastRotationEnvelopeCandidates:number;
    lastRotating?:RotatingProximityCounters;totalRotating?:RotatingProximityCounters;
    lastMoving?:MovingProximityCounters;totalMoving?:MovingProximityCounters;
}
export interface ProximityOccupant {
    position:ProximityPoint;radius:number;
    /** Opt-in actual world AABB of a Cocos 3D Collider; absent = sphere. */
    bounds?:ProximityAabb;
    /** Explicit stationary world OBB; mutually exclusive with bounds. */
    obb?:ProximityObb;
    /** Explicit stationary world capsule; mutually exclusive with box shapes. */
    capsule?:ProximityCapsule;
    /** Frozen WORLD mesh and BVH; independent of Cocos MeshCollider. */
    mesh?:ProximityTriangleMesh;
    /** Optional measured WORLD linear velocity in units/second. */
    velocity?:PredictionPoint;
    /** Optional bounded acceleration, WORLD units per second squared. */
    acceleration?:PredictionPoint;
    /** Last observed angular rate, radians/second, for optional conservative envelope. */
    angularSpeed?:number;
    /** Directional WORLD rotation estimate; scalar-only publishers omit it. */
    angularVelocity?:PredictionPoint;
    /** Explicit current WORLD pivot; velocity/acceleration describe this pivot. */
    rotationPivot?:PredictionPoint;
}
export interface ProximityPlan {
    fraction:number;
    limited:boolean;
    stopped:boolean;
    obstacle:object|null;
    nearestWorldDistance:number|null;
    /** Explicit diagnostic hold: candidate collection was incomplete. */
    broadphaseBudgetExhausted?:true;
    /** Present only for fixed-orientation shape queries. Budget exhaustion
     * holds the entire requested prefix, including previously tested segments. */
    shapeSweep?:Readonly<{pairTests:number;fallbackTests:number;budgetExhausted:boolean}>;
    /** Only for explicit rigid-motion queries. 'uncertain' is a conservative
     * possible contact, not a proven overlap. Budget holds the entire move. */
    rigidShapeSweep?:Readonly<{status:'clear'|'uncertain'|'budget';intervals:number;
        pairTests:number;fallbackIntervals:number;fallbackCandidates:number}>;
    /** Explicit synchronized motion query only. Uncertain is not a contact witness. */
    movingShapeSweep?:Readonly<{status:'clear'|'uncertain'|'budget';intervals:number;
        pairTests:number;fallbackIntervals:number;fallbackCandidates:number;movingCandidates:number}>;
}
const finite=(x:number)=>Number.isFinite(x);
const ownValid=(o:object)=>!!o&&typeof o==='object';
const validPoint=(p:ProximityPoint)=>!!p&&finite(p.x)&&finite(p.y)&&finite(p.z);
const d2=(a:ProximityPoint,b:ProximityPoint)=>{
    const x=a.x-b.x,y=a.y-b.y,z=a.z-b.z;return x*x+y*y+z*z;
};
const validPivot=(p:PredictionPoint|null|undefined):p is PredictionPoint=>
    !!p&&[p.x,p.y,p.z].every(v=>finite(v)&&Math.abs(v)<=1e5);
function pivotOffset(state:ProximityOccupant):number{
    return validPivot(state.rotationPivot)?Math.hypot(state.position.x-state.rotationPivot.x,
        state.position.y-state.rotationPivot.y,state.position.z-state.rotationPivot.z):0;
}
function segmentEntry(a:ProximityPoint,b:ProximityPoint,center:ProximityPoint,radius:number):number|null{
    const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z;
    const dx=a.x-center.x,dy=a.y-center.y,dz=a.z-center.z;
    const c=dx*dx+dy*dy+dz*dz-radius*radius;
    if(c<=0)return 0; // Pre-existing overlap stops until reconfigured/moved
    const aa=ux*ux+uy*uy+uz*uz;
    if(aa<=1e-14)return null;
    const halfB=dx*ux+dy*uy+dz*uz;
    if(halfB>=0)return null; // Moving away
    const disc=halfB*halfB-aa*c;
    if(disc<0)return null;
    const hit=(-halfB-Math.sqrt(Math.max(0,disc)))/aa;
    return hit>=0&&hit<=1?hit:null;
}
/** Bounded static-obstacle polyline sweep. fraction is the maximum safe
 * fraction of the requested movement, conservatively before first entry.
 */
export function planSplineProximity(
    own:object,points:(fraction:number)=>ProximityPoint,
    occupants:ReadonlyMap<object,ProximityOccupant>,
    radius:number,safetyGap:number,samples=16,
    metrics?:{segmentTests:number;triangleTests?:number;bvhNodes?:number;rotating?:RotatingProximityCounters},
    predictionSeconds=0,
    options:PredictionOptions={},
):ProximityPlan{
    if(!own||typeof points!=='function'||!finite(radius)||radius<=0||radius>100||
       !finite(safetyGap)||safetyGap<0||safetyGap>100||
       !Number.isInteger(samples)||samples<2||samples>64||
       !validPredictionSeconds(predictionSeconds)||!options||typeof options!=='object')
        throw Error('Invalid spline proximity sweep.');
    const boundedBudget=(n:number|undefined,max:number)=>{
        if(n===undefined)return max;
        if(!Number.isInteger(n)||n<0||n>max)throw Error('Invalid rotating query budget.');
        return n;
    };
    if(options.accelerationEnvelope===true&&options.translationEnvelope!==true)
        throw Error('Acceleration envelope requires translation envelope.');
    if(options.spatialRotationEnvelope===true&&options.translationEnvelope!==true)
        throw Error('Spatial rotation envelope requires translation envelope.');
    if(options.translationEnvelope===true&&(options.acceleration===true||
        options.rotationEnvelope===true||options.rotatingNarrowphase===true))
        throw Error('Translation envelope cannot combine with other prediction modes.');
    const settings=options.rotatingBudget;
    if(settings!==undefined&&(!settings||typeof settings!=='object'||Array.isArray(settings)))
        throw Error('Invalid rotating query budget.');
    let dispatchRemaining=boundedBudget(settings?.dispatches,MAX_ROTATING_QUERY_DISPATCHES),
        intervalRemaining=boundedBudget(settings?.intervals,MAX_ROTATING_QUERY_INTERVALS),
        meshRemaining=boundedBudget(settings?.meshWork,MAX_ROTATING_QUERY_MESH_WORK);
    const sampled:ProximityPoint[]=[];
    for(let i=0;i<=samples;i++){
        const value=points(i/samples);
        if(!validPoint(value))throw Error('Invalid proximity path world position.');
        sampled.push(value);
    }
    const start=sampled[0];
    let first=1,obstacle:object|null=null,nearest=Infinity;
    for(const [id,other] of occupants){
        if(id===own)continue;
        if(!other||!validPoint(other.position)||!finite(other.radius)||
           other.radius<=0||other.radius>100)continue;
        nearest=Math.min(nearest,Math.sqrt(d2(start,other.position)));
        const hasVelocity=predictionSeconds>0&&validPredictionVelocity(other.velocity);
        // A moving enclosing sphere sweeps a capsule. All points on the
        // candidate path are compared against this same spatial union;
        // neither path fraction nor window number is a time parameter.
        const translationEnvelope=options.translationEnvelope===true&&hasVelocity&&
            predictionMagnitude(other.velocity)>0?{
                a:other.position,b:{x:other.position.x+other.velocity!.x*predictionSeconds,
                    y:other.position.y+other.velocity!.y*predictionSeconds,
                    z:other.position.z+other.velocity!.z*predictionSeconds},
                radius:other.radius,
            }:null;
        const accelerationChords=options.accelerationEnvelope===true&&hasVelocity&&
            validPredictionAcceleration(other.acceleration)&&predictionMagnitude(other.acceleration)>0?
            accelerationEnvelopeChords(other.position,other.velocity!,other.acceleration!,predictionSeconds):null;
        const spatialRotation=options.spatialRotationEnvelope===true&&hasVelocity&&
            validPredictionAngularSpeed(other.angularSpeed)&&other.angularSpeed>0&&
            !!(other.bounds||other.obb||other.capsule||other.mesh||validPivot(other.rotationPivot));
        // Without a pivot, the enclosing sphere is centered at the
        // registered center. With a pivot, cover the entire orbit diameter
        // from that center, independently of the assumed angular phase.
        const rotationPadding=spatialRotation?2*pivotOffset(other):0;
        const useAcceleration=hasVelocity&&options.acceleration===true&&
            validPredictionAcceleration(other.acceleration);
        const rotating=hasVelocity&&options.rotatingNarrowphase===true&&
            validPredictionAngularVelocity(other.angularVelocity)&&predictionMagnitude(other.angularVelocity)>0&&validPivot(other.rotationPivot);
        const pivot=rotating?other.rotationPivot!:null;
        const offset=pivot?pivotOffset(other):0;
        const shape:RotatingProximityShape|null=rotating?(other.obb?{kind:'obb',box:other.obb}:
            other.capsule?{kind:'capsule',capsule:other.capsule}:other.mesh?{kind:'mesh',mesh:other.mesh}:null):null;
        const useEnvelope=predictionSeconds>0&&(options.rotationEnvelope===true||options.rotatingNarrowphase===true)&&
            validPredictionAngularSpeed(other.angularSpeed)&&other.angularSpeed>1e-4&&
            !!(other.bounds||other.obb||other.capsule||other.mesh);
        const rotationMetrics=metrics?.rotating;
        if(shape&&pivot&&rotationMetrics)rotationMetrics.candidates++;
        let previous=start;
        for(let j=1;j<=samples;j++){
            const point=sampled[j],t0=(j-1)/samples,t1=j/samples;
            const accelerated=useAcceleration?
                relativeAcceleratedPredictionSegment(previous,point,
                    other.velocity!,other.acceleration!,predictionSeconds,t0,t1):null;
            const relative=!accelerationChords&&!translationEnvelope&&!accelerated&&hasVelocity&&
                predictionMagnitude(other.velocity)>0?
                relativePredictionSegment(previous,point,other.velocity!,
                    predictionSeconds,t0,t1):null;
            const from=accelerated?.start??relative?.start??previous;
            const to=accelerated?.end??relative?.end??point;
            // A quadratic curve deviates from its linear chord by at most
            // |acceleration| * segmentSeconds² / 8. Inflate every shape sweep.
            const sweepRadius=radius+safetyGap+(accelerated?.maxChordError??0);
            const threshold=sweepRadius+other.radius;
            if(metrics)metrics.segmentTests++;
            const useSphere=rotating||useEnvelope||sweepRadius>200;
            const meshMetrics=!spatialRotation&&!accelerationChords&&!translationEnvelope&&other.mesh&&(!useSphere||shape?.kind==='mesh')?{triangleTests:0,visitedNodes:0}:undefined;
            let entry:number|null;
            if(accelerationChords){
                entry=null;
                const inflated=radius+safetyGap+rotationPadding+accelerationChords[0].error;
                if(inflated>200){
                    // Capsule API caps query radius at 200. Fall back to
                    // a sphere around the starting center enclosing the
                    // entire modeled displacement, never drop a candidate.
                    const reach=predictionMagnitude(other.velocity)*predictionSeconds+
                        .5*predictionMagnitude(other.acceleration)*predictionSeconds*predictionSeconds;
                    entry=segmentEntry(previous,point,other.position,radius+safetyGap+other.radius+rotationPadding+reach);
                }else{
                    if(metrics)metrics.segmentTests+=accelerationChords.length-1;
                    for(const chord of accelerationChords){
                        const hit=sweptSphereCapsuleEntry(previous,point,
                            {a:chord.a,b:chord.b,radius:other.radius},inflated);
                        if(hit!==null)entry=entry===null?hit:Math.min(entry,hit);
                    }
                }
            }else if(translationEnvelope){
                const inflated=radius+safetyGap+rotationPadding;
                entry=inflated<=200?sweptSphereCapsuleEntry(previous,point,translationEnvelope,inflated):
                    segmentEntry(previous,point,other.position,inflated+other.radius+
                        predictionMagnitude(other.velocity)*predictionSeconds);
            }else if(spatialRotation){
                // Pure rotation with no translation is still predictive.
                entry=segmentEntry(previous,point,other.position,radius+safetyGap+other.radius+rotationPadding);
            }else if(shape&&pivot){
                // After the shared budget is exhausted, use the entire
                // pivot-centred envelope for this segment. Do not skip
                // later owners, even if earlier owners consumed the budget.
                if(dispatchRemaining===0||intervalRemaining===0||
                   (shape.kind==='mesh'&&meshRemaining===0)){
                    if(rotationMetrics){rotationMetrics.fallback++;rotationMetrics.queryBudgetFallback++;}
                    entry=segmentEntry(from,to,pivot,threshold+offset);
                }else{
                const intervalCap=Math.min(256,intervalRemaining),
                    meshCap=shape.kind==='mesh'?Math.min(8192,meshRemaining):1;
                dispatchRemaining--;
                const work={work:0};
                if(rotationMetrics)rotationMetrics.segments++;
                try{
                    const result=sweepRotatingProximity(previous,point,radius+safetyGap,shape,{
                        pivot,velocity:other.velocity!,angularVelocity:other.angularVelocity!,
                        acceleration:useAcceleration?other.acceleration:undefined,seconds:predictionSeconds,
                    },{fromFraction:t0,toFraction:t1,maxIntervals:intervalCap,maxMeshWork:meshCap,meshMetrics,meshWorkMetrics:work});
                    intervalRemaining-=result.intervals;
                    if(shape.kind==='mesh')meshRemaining-=work.work;
                    if(rotationMetrics){
                        rotationMetrics[result.status]++;rotationMetrics.intervals+=result.intervals;
                        rotationMetrics.meshWork+=work.work;
                        if(result.status==='uncertain'&&result.reason==='budget')rotationMetrics.budgetExhausted++;
                    }
                    entry=result.status==='clear'?null:result.lower;
                }catch{
                    // Unsupported numeric domain: use the pivot-centred
                    // enclosing sphere, never silently omit this obstacle.
                    // An exceptional query may have performed work before
                    // throwing. Charge the entire reserved cap, not zero.
                    intervalRemaining-=intervalCap;
                    if(shape.kind==='mesh')meshRemaining-=meshCap;
                    if(rotationMetrics){
                        rotationMetrics.fallback++;
                        rotationMetrics.intervals+=intervalCap;
                        if(shape.kind==='mesh')rotationMetrics.meshWork+=meshCap;
                    }
                    entry=segmentEntry(from,to,pivot,threshold+offset);
                }
                }
            }else{
                if(rotationMetrics&&options.rotatingNarrowphase===true&&(rotating||useEnvelope))rotationMetrics.fallback++;
                entry=useSphere?
                segmentEntry(from,to,pivot??other.position,threshold+offset):other.mesh?
                sweptSphereMeshEntry(from,to,other.mesh,sweepRadius,meshMetrics):other.capsule?
                sweptSphereCapsuleEntry(from,to,other.capsule,sweepRadius):other.obb?
                sweptSphereObbEntry(from,to,other.obb,sweepRadius):other.bounds?
                sweptSphereAabbEntry(from,to,other.bounds,sweepRadius):
                segmentEntry(from,to,other.position,threshold);
            }
            if(meshMetrics&&metrics){
                if(metrics.triangleTests!==undefined)metrics.triangleTests+=meshMetrics.triangleTests;
                if(metrics.bvhNodes!==undefined)metrics.bvhNodes+=meshMetrics.visitedNodes;
            }
            if(entry!==null){
                const hit=(j-1+entry)/samples;
                if(hit<=first){
                    first=Math.max(0,hit-1e-5);
                    obstacle=id;
                }
                break;
            }
            previous=point;
        }
    }
    // Conservative tolerance for imminent contact: without this, repeated
    // sweeps can asymptotically creep toward a sphere by microscopic steps,
    // never entering an actual stopped state or firing the blocked event.
    const safeFraction=first<=1e-3?0:first;
    return {fraction:safeFraction,limited:safeFraction<1-1e-8,
        stopped:safeFraction===0,obstacle,
        nearestWorldDistance:nearest===Infinity?null:nearest};
}
export const MAX_PRIMITIVE_PAIR_TESTS=4096;
interface PrimitiveQuery{
    shape:ProximityPrimitive;anchor:ProximityPoint;maxPairTests:number;stopAtStart?:boolean;
}
const difference=(a:ProximityPoint,b:ProximityPoint):ProximityPoint=>
    ({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
/** Static indexed shape admission. The moving primitive is a snapshot
 * anchored to an explicit world point, not implicitly to the first sample.
 * Thus subsequent lookahead windows preserve the same collider offset.
 * Meshes use their enclosing AABB instead of an unbounded triangle sweep.
 * Out-of-domain registered primitive pairs fall back to the registered
 * enclosing sphere/AABB; malformed moving inputs are rejected upfront. */
function planPrimitiveProximity(query:PrimitiveQuery,points:readonly ProximityPoint[],
    occupants:ReadonlyMap<object,ProximityOccupant>,radius:number,gap:number,
    metrics:{segmentTests:number}):ProximityPlan{
    let first=1,nearest=Infinity,obstacle:object|null=null,pairTests=0,fallbackTests=0;
    const result=(exhausted:boolean):ProximityPlan=>{
        const fraction=exhausted||first<=1e-3?0:first;
        return {fraction,limited:fraction<1-1e-8,stopped:fraction===0,
            obstacle:exhausted?null:obstacle,nearestWorldDistance:nearest===Infinity?null:nearest,
            shapeSweep:Object.freeze({pairTests,fallbackTests,budgetExhausted:exhausted})};
    };
    const samples=points.length-1;
    const moved=points.slice(0,-1).map(pt=>translateProximityPrimitive(query.shape,difference(pt,query.anchor)));
    const aabbBox=(b:ProximityAabb):ProximityPrimitive=>({kind:'obb',box:{
        center:{x:b.min.x/2+b.max.x/2,y:b.min.y/2+b.max.y/2,z:b.min.z/2+b.max.z/2},
        half:{x:b.max.x/2-b.min.x/2,y:b.max.y/2-b.min.y/2,z:b.max.z/2-b.min.z/2},
        axes:[{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}],
    }});
    for(const [id,state] of occupants){
        nearest=Math.min(nearest,Math.sqrt(d2(points[0],state.position)));
        const bounds=state.mesh?.bounds??state.bounds;
        const shape:ProximityPrimitive=state.obb?{kind:'obb',box:state.obb}:
            state.capsule?{kind:'capsule',capsule:state.capsule}:bounds?aabbBox(bounds):
            {kind:'sphere',center:state.position,radius:state.radius};
        for(let j=0;j<samples;j++){
            if(j/samples>first)break;
            if(pairTests>=query.maxPairTests)return result(true);
            pairTests++;metrics.segmentTests++;
            let hit:number|null;
            try{
                const q=sweepTranslatedPrimitive(moved[j],difference(points[j+1],points[j]),shape,gap);
                hit=q.fraction;
                if(state.mesh||q.method==='sphere-fallback')fallbackTests++;
            }catch{
                // Domain restrictions of the precise kernel must not omit a
                // registered candidate. Use target-centered sphere and
                // actual obstacle bounds where available.
                fallbackTests++;
                const a=points[j],b=points[j+1],r=radius+gap;
                hit=bounds?sweptSphereAabbEntry(a,b,bounds,r):state.obb?
                    sweptSphereObbEntry(a,b,state.obb,r):state.capsule?
                    sweptSphereCapsuleEntry(a,b,state.capsule,r):
                    segmentEntry(a,b,state.position,r+state.radius);
            }
            if(hit!==null){
                const fraction=(j+hit)/samples;
                if(fraction<=first){first=Math.max(0,fraction-1e-5);obstacle=id;}
                // Once the diagnostic would hold the entire move, further
                // candidates cannot increase the admissible prefix.
                // Nearest distance is intentionally unavailable on exit.
                if(query.stopAtStart&&first===0){nearest=Infinity;return result(false);}
                break;
            }
        }
    }
    return result(false);
}
/** One WORLD frozen-frame chord. The caller must establish that every
 * point of the actual primitive stays within padding of its corresponding
 * translated frozen shape, including frame/transform/model error. This
 * is a supplied envelope contract, not an engine-pose certificate. */
export interface FrozenFrameSweepPiece{
    readonly start:ProximityPoint;
    readonly end:ProximityPoint;
    readonly shape:ProximityPrimitive; // frozen orientation anchored at start
    readonly padding:number;
}
export const MAX_FROZEN_FRAME_PIECES=256;
export interface FrozenFrameSweepReport{
    readonly status:'clear'|'uncertain'|'budget';
    /** Only whole, consecutively cleared input pieces. No inferred arc fraction. */
    readonly clearedPieces:number;
    readonly pairTests:number;
    readonly fallbackTests:number;
    readonly possibleObstacle:object|null;
    readonly broadphaseBudgetExhausted?:true;
}
export const MAX_RIGID_QUERY_INTERVALS=4096;
interface RigidPrimitiveQuery{
    shape:ProximityPrimitive;motion:PrimitiveRigidMotion;
    maxIntervals:number;fractionTolerance:number;stopAtStart?:boolean;
}
/** The broadphase already encloses the full moving pivot segment with its
 * rotation-invariant radius. Static obstacle snapshots are intentionally
 * not advanced using inferred velocities here. */
function planRigidPrimitiveProximity(query:RigidPrimitiveQuery,
    occupants:ReadonlyMap<object,ProximityOccupant>,radius:number,gap:number,
    metrics:{segmentTests:number}):ProximityPlan{
    let first=1,nearest=Infinity,obstacle:object|null=null,intervals=0,
        pairTests=0,fallbackIntervals=0,fallbackCandidates=0;
    const start=query.motion.pivot,end={x:start.x+query.motion.displacement.x,
        y:start.y+query.motion.displacement.y,z:start.z+query.motion.displacement.z};
    const finish=(budget:boolean):ProximityPlan=>{
        const fraction=budget||first<=1e-3?0:first;
        return {fraction,limited:fraction<1-1e-8,stopped:fraction===0,
            obstacle:budget?null:obstacle,nearestWorldDistance:nearest===Infinity?null:nearest,
            rigidShapeSweep:Object.freeze({status:budget?'budget':obstacle?'uncertain':'clear',
                intervals,pairTests,fallbackIntervals,fallbackCandidates})};
    };
    for(const [id,state] of occupants){
        nearest=Math.min(nearest,Math.sqrt(d2(start,state.position)));
        const remaining=query.maxIntervals-intervals;
        if(remaining<=0)return finish(true);
        const bounds=state.mesh?.bounds??state.bounds;
        const shape:ProximityPrimitive=state.obb?{kind:'obb',box:state.obb}:
            state.capsule?{kind:'capsule',capsule:state.capsule}:bounds?{kind:'obb',box:{
                center:{x:bounds.min.x/2+bounds.max.x/2,y:bounds.min.y/2+bounds.max.y/2,z:bounds.min.z/2+bounds.max.z/2},
                half:{x:bounds.max.x/2-bounds.min.x/2,y:bounds.max.y/2-bounds.min.y/2,z:bounds.max.z/2-bounds.min.z/2},
                axes:[{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}],
            }}:{kind:'sphere',center:state.position,radius:state.radius};
        pairTests++;
        const cap=Math.min(remaining,MAX_RIGID_PRIMITIVE_INTERVALS);
        let hit:number|null=null;
        try{
            const report=sweepRigidPrimitive(query.shape,query.motion,shape,gap,
                {maxIntervals:cap,fractionTolerance:query.fractionTolerance,stopAtStart:query.stopAtStart});
            intervals+=report.intervals;metrics.segmentTests+=report.intervals;
            fallbackIntervals+=report.fallbackIntervals;
            if(state.mesh)fallbackCandidates++;
            if(report.status==='uncertain'){
                if(report.reason==='budget')return finish(true);
                hit=report.lower;
            }
        }catch{
            // Domain failure can occur after some interval work. Charge
            // the entire reserved interval cap, then use one conservative
            // enclosing pivot-sphere test against the actual obstacle.
            intervals+=cap;metrics.segmentTests+=cap+1;fallbackCandidates++;
            const r=radius+gap;
            hit=bounds?sweptSphereAabbEntry(start,end,bounds,r):state.obb?
                sweptSphereObbEntry(start,end,state.obb,r):state.capsule?
                sweptSphereCapsuleEntry(start,end,state.capsule,r):
                segmentEntry(start,end,state.position,r+state.radius);
        }
        if(hit!==null&&hit<=first){
            first=Math.max(0,hit-1e-5);obstacle=id;
            if(query.stopAtStart&&first===0){nearest=Infinity;return finish(false);}
        }
    }
    return finish(false);
}
/** Explicit common-fraction query. No inference from velocity telemetry. */
export const MAX_MOVING_QUERY_INTERVALS=4096;
interface ExplicitMovingQuery{
    readonly shape:ProximityPrimitive;
    readonly motion:PrimitiveRigidMotion;
    readonly models:ReadonlyMap<object,PrimitiveRigidMotion>;
    readonly maxIntervals:number;
    readonly fractionTolerance:number;
}
const zeroPoint=()=>({x:0,y:0,z:0});
const copyMotion=(m:PrimitiveRigidMotion):PrimitiveRigidMotion=>({pivot:{...m.pivot},
    displacement:{...m.displacement},axis:{...m.axis},angle:m.angle});
const staticMotion=(pivot:ProximityPoint):PrimitiveRigidMotion=>({pivot:{...pivot},
    displacement:zeroPoint(),axis:{x:0,y:0,z:1},angle:0});
function occupantPrimitive(state:ProximityOccupant):ProximityPrimitive{
    if(state.obb)return {kind:'obb',box:state.obb};
    if(state.capsule)return {kind:'capsule',capsule:state.capsule};
    const b=state.mesh?.bounds??state.bounds;
    if(b)return {kind:'obb',box:{center:{x:b.min.x/2+b.max.x/2,y:b.min.y/2+b.max.y/2,z:b.min.z/2+b.max.z/2},
        half:{x:b.max.x/2-b.min.x/2,y:b.max.y/2-b.min.y/2,z:b.max.z/2-b.min.z/2},
        axes:[{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}]}};
    return {kind:'sphere',center:state.position,radius:state.radius};
}
function orbitRadius(shape:ProximityPrimitive,motion:PrimitiveRigidMotion):number{
    const e=primitiveEnclosure(shape);
    return (e.radius+Math.sqrt(d2(e.center,motion.pivot)))*(1+1e-7);
}
function movingBudgetReport():NonNullable<ProximityPlan['movingShapeSweep']>{
    return Object.freeze({status:'budget',intervals:0,pairTests:0,fallbackIntervals:0,
        fallbackCandidates:0,movingCandidates:0});
}
/** Query-local budget; unmodeled occupants are STATIC by contract.
 * Meshes use enclosing AABB; unsupported static geometry uses conservative
 * pivot-sphere vs original geometry. Explicit motion is validated on publish.
 * A failed moving-pair dispatch cannot silently omit an obstacle. */
function planExplicitMoving(query:ExplicitMovingQuery,occupants:ReadonlyMap<object,ProximityOccupant>,
    radius:number,gap:number,metrics:{segmentTests:number}):ProximityPlan{
    let first=1,obstacle:object|null=null,intervals=0,pairTests=0,fallbackIntervals=0,
        fallbackCandidates=0,movingCandidates=0;
    const start=query.motion.pivot,end={x:start.x+query.motion.displacement.x,
        y:start.y+query.motion.displacement.y,z:start.z+query.motion.displacement.z};
    const finish=(budget:boolean):ProximityPlan=>{
        const fraction=budget||first<=1e-3?0:first;
        return {fraction,limited:fraction<1-1e-8,stopped:fraction===0,
            obstacle:budget?null:obstacle,nearestWorldDistance:null,
            movingShapeSweep:Object.freeze({status:budget?'budget':obstacle?'uncertain':'clear',
                intervals,pairTests,fallbackIntervals,fallbackCandidates,movingCandidates})};
    };
    for(const [id,state] of occupants){
        const remaining=query.maxIntervals-intervals;
        if(remaining<=0)return finish(true);
        const model=query.models.get(id),shape=occupantPrimitive(state);
        if(model)movingCandidates++;
        const cap=Math.min(remaining,MAX_MOVING_PAIR_INTERVALS);
        pairTests++;
        let hit:number|null=null;
        try{
            // Static pivot is geometric center, not necessarily the indexed anchor.
            const other=model??staticMotion(primitiveEnclosure(shape).center);
            const r=sweepMovingPrimitivePair(query.shape,query.motion,shape,other,gap,
                {maxIntervals:cap,fractionTolerance:query.fractionTolerance});
            intervals+=r.intervals;metrics.segmentTests+=r.intervals;
            fallbackIntervals+=r.fallbackIntervals;
            if(state.mesh)fallbackCandidates++;
            if(r.status==='uncertain'){
                if(r.reason==='budget')return finish(true);
                hit=r.lower;
            }
        }catch{
            // Charge reserved work. Explicit model failure holds at zero:
            // a static fallback would be invalid for a moving obstacle.
            intervals+=cap;metrics.segmentTests+=cap;fallbackCandidates++;
            if(model)return finish(true);
            const bounds=state.mesh?.bounds??state.bounds,r=radius+gap;
            try{
                metrics.segmentTests++;
                hit=bounds?sweptSphereAabbEntry(start,end,bounds,r):state.obb?
                    sweptSphereObbEntry(start,end,state.obb,r):state.capsule?
                    sweptSphereCapsuleEntry(start,end,state.capsule,r):
                    segmentEntry(start,end,state.position,r+state.radius);
            }catch{return finish(true);}
        }
        if(hit!==null&&hit<=first){first=Math.max(0,hit-1e-5);obstacle=id;}
    }
    return finish(false);
}
export const MAX_MOVING_HORIZON_PARTICIPANTS=4096;
export type MovingHorizonStatus='collecting'|'sealed'|'stale'|'closed';
export interface MovingHorizonSnapshot{
    readonly status:MovingHorizonStatus;
    readonly seconds:number;
    readonly participants:number;
    readonly published:number;
    readonly staticRevision:number;
    readonly motionRevision:number;
    readonly budget:FrameQueryBudgetSnapshot|null;
}
export type MovingHorizonQueryResult=
    {readonly status:'queried';readonly fraction:number;readonly plan:ProximityPlan}|
    {readonly status:'collecting'|'stale'|'closed'|'busy'|'not-participant';
        readonly fraction:0;readonly plan:null};
/** Caller owns the physical horizon, complete participant roster and pose
 * commits. Queries use only the registered start geometry and published
 * motion for that owner. Not an atomic simultaneous movement solver. */
export interface MovingMotionHorizon{
    publish(owner:object,motion:PrimitiveRigidMotion):boolean;
    seal():boolean;
    limit(owner:object,safetyGap:number,options?:FrameRigidQueryOptions):MovingHorizonQueryResult;
    snapshot():MovingHorizonSnapshot;
    close():MovingHorizonSnapshot;
}
export class SplineProximityRegistry {
    private readonly occupants=new Map<object,ProximityOccupant>();
    private readonly explicitMotions=new Map<object,PrimitiveRigidMotion>();
    private readonly explicitMotionMargins=new SplineOwnerMaximum();
    private _explicitMotionRevision=0;
    private activeMovingHorizon:object|null=null;
    private touchExplicitMotionRevision():void{
        this._explicitMotionRevision=(this._explicitMotionRevision+1)%Number.MAX_SAFE_INTEGER;
    }
    /** Changes to explicit models only. Inferred velocity remains independent. */
    public get explicitMotionRevision():number{return this._explicitMotionRevision;}
    public get hasActiveMovingHorizon():boolean{return this.activeMovingHorizon!==null;}
    /** Explicit caller-owned frame scope. All participants must share
     * the same session; ordinary registry calls are not charged. */
    public createFrameQueryBudget(limits:FrameQueryBudgetLimits,options:FrameQueryBudgetOptions={}):SplineFrameQueryBudget{
        return new SplineFrameQueryBudget(this,limits,options);
    }
    private _staticRevision=0;
    /** O(1) publication witness for synchronous static queries. Every
     * successful geometry publication invalidates it, even a no-op set.
     * Not a native physics-world revision or prediction witness. */
    public get staticRevision():number{return this._staticRevision;}
    private touchStaticRevision():void{
        this._staticRevision=(this._staticRevision+1)%Number.MAX_SAFE_INTEGER;
    }
    private readonly index=new SplineSpatialHash3D();
    private readonly radii=new SplineOwnerMaximum();
    private readonly speeds=new SplineOwnerMaximum();
    private readonly accelerations=new SplineOwnerMaximum();
    private readonly pivotOffsets=new SplineOwnerMaximum();
    /** Exact broadphase margins and bounded index complexity telemetry. */
    public getMaximumTelemetry(){
        return {radius:this.radii.maximum,speed:this.speeds.maximum,acceleration:this.accelerations.maximum,
            radiusIndex:this.radii.getTelemetry(),speedIndex:this.speeds.getTelemetry(),
            accelerationIndex:this.accelerations.getTelemetry(),pivotOffset:this.pivotOffsets.maximum,
            pivotOffsetIndex:this.pivotOffsets.getTelemetry()};
    }
    private _lastAcceleratedCandidates=0;
    private _lastRotationEnvelopeCandidates=0;
    private _lastRotating=emptyRotating();
    private _totalRotating=emptyRotating();
    private _lastMoving=emptyMoving();
    private _totalMoving=emptyMoving();
    private _profileClock:(()=>number)|null=null;
    private _profileSession:SplineProximityProfileSession|null=null;
    private _lastPredictedCandidates=0;
    private _lastPredictionSeconds=0;
    private _queries=0;
    private _fallbackQueries=0;
    private _totalCandidates=0;
    private _totalSegmentTests=0;
    private _lastCandidates=0;
    private _lastSegmentTests=0;
    private _lastTriangleTests=0;
    private _totalTriangleTests=0;
    private _lastBvhNodes=0;
    private _totalBvhNodes=0;
    private _lastSamplePoints=0;
    private _lastVisitedCells=0;
    private _lastFallback=false;
    /** Opt-in timer injection for actual limit() calls (not whole frame time).
     * Zero timer calls and no extra objects are created until enabled. */
    public startProfiling(now:()=>number,capacity=2048):void{
        if(typeof now!=='function')throw Error('Invalid proximity profile clock.');
        const session=new SplineProximityProfileSession(capacity);
        this._profileSession=session;
        this._profileClock=now;
    }
    public getProfilingSummary():ProximityProfileSummary|null{
        return this._profileSession?.summary()??null;
    }
    public stopProfiling():ProximityProfileSummary|null{
        const summary=this._profileSession?.summary()??null;
        this._profileSession=null;this._profileClock=null;
        return summary;
    }
    /** Read-only telemetry. No global Scene scan or instrumentation objects
     * created for every follower when the feature is disabled.
     */
    public getTelemetry():ProximityTelemetry{
        return {occupants:this.occupants.size,spatialCells:this.index.cellCount,
            queries:this._queries,fallbackQueries:this._fallbackQueries,
            lastCandidates:this._lastCandidates,lastSegmentTests:this._lastSegmentTests,
            lastSamplePoints:this._lastSamplePoints,lastVisitedCells:this._lastVisitedCells,
            lastFallback:this._lastFallback,totalCandidates:this._totalCandidates,
            lastTriangleTests:this._lastTriangleTests,totalTriangleTests:this._totalTriangleTests,
            lastBvhNodes:this._lastBvhNodes,totalBvhNodes:this._totalBvhNodes,
            lastPredictedCandidates:this._lastPredictedCandidates,
            lastPredictionSeconds:this._lastPredictionSeconds,
            lastAcceleratedCandidates:this._lastAcceleratedCandidates,
            lastRotationEnvelopeCandidates:this._lastRotationEnvelopeCandidates,
            lastRotating:{...this._lastRotating},totalRotating:{...this._totalRotating},
            lastMoving:{...this._lastMoving},totalMoving:{...this._totalMoving},
            totalSegmentTests:this._totalSegmentTests};
    }
    public set(owner:object,position:ProximityPoint,radius:number,bounds?:ProximityAabb):void{
        if(!ownValid(owner)||!validPoint(position)||!finite(radius)||radius<=0||radius>100||
           (bounds!==undefined&&!validProximityAabb(bounds)))
            throw Error('Invalid spline proximity occupant.');
        // Keep the center-based broadphase conservative even if a caller
        // supplies a small radius for an off-center or oversized world AABB.
        // Preserve the public registered radius (legacy prediction contract).
        const indexedRadius=bounds?Math.max(radius,Math.hypot(
            Math.max(Math.abs(bounds.min.x-position.x),Math.abs(bounds.max.x-position.x)),
            Math.max(Math.abs(bounds.min.y-position.y),Math.abs(bounds.max.y-position.y)),
            Math.max(Math.abs(bounds.min.z-position.z),Math.abs(bounds.max.z-position.z)))):radius;
        if(!finite(indexedRadius))throw Error('Invalid proximity indexed bounds.');
        const previous=this.occupants.get(owner);
        this.touchStaticRevision();
        this.clearExplicitMotion(owner);
        this.occupants.set(owner,{position:{x:position.x,y:position.y,z:position.z},radius,
            ...(bounds?{bounds:{min:{...bounds.min},max:{...bounds.max}}}:{}),
            ...(previous?.velocity?{velocity:{...previous.velocity}}:{}),
            ...(previous?.acceleration?{acceleration:{...previous.acceleration}}:{}),
            ...(previous?.angularSpeed!==undefined?{angularSpeed:previous.angularSpeed}:{}),
            ...(previous?.angularVelocity?{angularVelocity:{...previous.angularVelocity}}:{})});
        this.index.set(owner,position);
        this.radii.set(owner,indexedRadius);
        // A shape refresh may have moved its pivot independently. Require
        // explicit republication against the current pose before exact mode.
        this.pivotOffsets.remove(owner);
    }
    /** Publish a verified world primitive without moving the indexed center
     * away from the Target anchor. The public radius encloses the entire
     * offset shape for prediction as well as broadphase. Existing velocity
     * continues to describe the anchor, not the geometric shape center.
     * All validation/copying precedes mutation of the owner record. */
    public setAnchoredPrimitive(owner:object,anchor:ProximityPoint,shape:ProximityPrimitive,
        minimumRadius=0,checkExternalPose=false):void{
        if(!ownValid(owner)||!validPoint(anchor)||!finite(minimumRadius)||
            minimumRadius<0||minimumRadius>100)
            throw Error('Invalid anchored proximity occupant.');
        const enclosure=primitiveEnclosure(shape);
        const radius=Math.max(minimumRadius,
            (enclosure.radius+Math.sqrt(d2(anchor,enclosure.center)))*(1+1e-7));
        if(!finite(radius)||radius<=0||radius>100)
            throw Error('Invalid anchored proximity radius.');
        const copy=translateProximityPrimitive(shape,{x:0,y:0,z:0});
        const previous=this.occupants.get(owner);
        // Motion history describes the old rigid shape. Retain it for
        // normal translation only; changing shape/offset/orientation or
        // externally moving the anchor invalidates the old estimate.
        const relative=(point:ProximityPoint,origin:ProximityPoint)=>
            [point.x-origin.x,point.y-origin.y,point.z-origin.z];
        const signature=(value:ProximityPrimitive,origin:ProximityPoint):number[]=>{
            if(value.kind==='obb')return [1,...relative(value.box.center,origin),
                value.box.half.x,value.box.half.y,value.box.half.z,
                ...value.box.axes.flatMap(a=>[a.x,a.y,a.z])];
            if(value.kind==='capsule')return [2,...relative(value.capsule.a,origin),
                ...relative(value.capsule.b,origin),value.capsule.radius];
            return [2,...relative(value.center,origin),...relative(value.center,origin),value.radius];
        };
        let stale=false;
        if(previous){
            const prior:ProximityPrimitive|null=previous.obb?{kind:'obb',box:previous.obb}:
                previous.capsule?{kind:'capsule',capsule:previous.capsule}:null;
            const before=prior?signature(prior,previous.position):[],after=signature(copy,anchor);
            stale=before.length!==after.length||after.some((x,i)=>
                Math.abs(x-before[i])>1e-7*Math.max(1,Math.abs(x),Math.abs(before[i])))||
                Math.abs(radius-previous.radius)>1e-7*Math.max(1,radius)||
                (checkExternalPose&&d2(anchor,previous.position)>1e-10);
        }
        this.set(owner,anchor,radius);
        if(stale)this.clearVelocity(owner);
        const state=this.occupants.get(owner)!;
        if(copy.kind==='obb')state.obb=copy.box;
        else if(copy.kind==='capsule')state.capsule=copy.capsule;
        else{
            // Preserve an offset sphere as a degenerate capsule so static
            // queries use its actual center, rather than the anchor.
            state.capsule={a:{...copy.center},b:{...copy.center},radius:copy.radius};
        }
    }
    /** Register an explicit world OBB. Its circumscribed sphere is computed
     * internally to keep the center-based broadphase conservative.
     * Call setObb again after any transform/size change; set() resets shape. */
    public setObb(owner:object,box:ProximityObb):void{
        if(!validProximityObb(box))throw Error('Invalid spline proximity OBB.');
        const copy=copyProximityObb(box);
        // Tiny inflation covers the accepted orthonormality tolerance.
        const radius=Math.max(1e-6,Math.hypot(copy.half.x,copy.half.y,copy.half.z)*(1+1e-7));
        this.set(owner,copy.center,radius);
        this.occupants.get(owner)!.obb=copy;
    }
    /** Register a stationary capsule and derive its enclosing broadphase sphere.
     * Re-register after motion/resize; set() and setObb() replace the shape. */
    public setCapsule(owner:object,capsule:ProximityCapsule):void{
        if(!validProximityCapsule(capsule))throw Error('Invalid spline proximity capsule.');
        const copy=copyProximityCapsule(capsule);
        const a=copy.a,b=copy.b;
        const center={x:a.x/2+b.x/2,y:a.y/2+b.y/2,z:a.z/2+b.z/2};
        const radius=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/2+copy.radius;
        this.set(owner,center,radius);
        this.occupants.get(owner)!.capsule=copy;
    }
    /** Explicit stationary WORLD triangles. Geometry is copied and frozen at
     * registration; update manually if mesh transforms/vertices change.
     * Large meshes must be spatially divided into chunks. */
    public setMesh(owner:object,vertices:readonly ProximityPoint[],
        indices:readonly number[]):void{
        if(!ownValid(owner))throw Error('Invalid proximity mesh owner.');
        this.setBuiltMesh(owner,buildProximityTriangleMesh(vertices,indices));
    }
    /** Register a previously built immutable BVH without rebuilding per frame.
     * Intended for validated native mesh adapters and static mesh caches. */
    public setBuiltMesh(owner:object,mesh:ProximityTriangleMesh):void{
        if(!ownValid(owner)||!mesh||!Object.isFrozen(mesh)||
           !mesh.root||!Object.isFrozen(mesh.root)||!validProximityAabb(mesh.bounds)||
           !Number.isInteger(mesh.triangleCount)||mesh.triangleCount<1||
           mesh.triangleCount>16384)
            throw Error('Invalid built proximity mesh.');
        const lo=mesh.bounds.min,hi=mesh.bounds.max;
        const center={x:lo.x/2+hi.x/2,y:lo.y/2+hi.y/2,z:lo.z/2+hi.z/2};
        const radius=Math.max(1e-6,Math.hypot(hi.x-lo.x,hi.y-lo.y,hi.z-lo.z)/2);
        if(!finite(radius)||radius>100)
            throw Error('Proximity mesh exceeds 100 world unit broadphase radius.');
        this.set(owner,center,radius);
        this.occupants.get(owner)!.mesh=mesh;
    }
    /** Only already-registered occupants can publish velocity.
     * Invalid/outlier velocities are rejected before modifying the registry. */
    public setVelocity(owner:object,velocity:PredictionPoint):boolean{
        if(!ownValid(owner)||!validPredictionVelocity(velocity))
            throw Error('Invalid proximity prediction velocity.');
        const occupant=this.occupants.get(owner);
        if(!occupant)return false;
        occupant.velocity={...velocity};
        delete occupant.acceleration;
        delete occupant.angularSpeed;
        delete occupant.angularVelocity;
        delete occupant.rotationPivot;
        this.pivotOffsets.remove(owner);
        this.speeds.set(owner,predictionMagnitude(velocity));
        this.accelerations.remove(owner);
        return true;
    }
    /** Set bounded acceleration after the current frame's setVelocity(). */
    public setAcceleration(owner:object,acceleration:PredictionPoint):boolean{
        if(!ownValid(owner)||!validPredictionAcceleration(acceleration))
            throw Error('Invalid proximity prediction acceleration.');
        const state=this.occupants.get(owner);
        if(!state?.velocity)return false;
        state.acceleration={...acceleration};
        this.accelerations.set(owner,predictionMagnitude(acceleration));
        return true;
    }
    /** Angle is used only as the opt-in conservative shape-envelope trigger. */
    public setAngularSpeed(owner:object,angularSpeed:number):boolean{
        if(!ownValid(owner)||!validPredictionAngularSpeed(angularSpeed))
            throw Error('Invalid proximity angular speed.');
        const state=this.occupants.get(owner);
        if(!state?.velocity)return false;
        state.angularSpeed=angularSpeed;
        delete state.angularVelocity;
        delete state.rotationPivot;
        this.pivotOffsets.remove(owner);
        return true;
    }
    /** Publish direction and matching scalar speed for the current velocity frame. */
    public setAngularVelocity(owner:object,angularVelocity:PredictionPoint,pivot?:PredictionPoint):boolean{
        if(!ownValid(owner)||!validPredictionAngularVelocity(angularVelocity)||pivot!==undefined&&!validPivot(pivot))
            throw Error('Invalid proximity angular velocity or pivot.');
        const state=this.occupants.get(owner);
        if(!state?.velocity)return false;
        const offset=pivot?Math.hypot(state.position.x-pivot.x,state.position.y-pivot.y,state.position.z-pivot.z):0;
        if(!finite(offset)||offset>1e5)throw Error('Invalid proximity pivot offset.');
        state.angularVelocity={...angularVelocity};
        state.angularSpeed=predictionMagnitude(angularVelocity);
        if(pivot)state.rotationPivot={...pivot};else delete state.rotationPivot;
        this.pivotOffsets.set(owner,state.angularSpeed>0?offset:0);
        return true;
    }
    /** Clear all inferred motion when prediction is disabled, paused or teleported. */
    public clearVelocity(owner:object):void{
        const occupant=this.occupants.get(owner);
        if(!occupant)return;
        delete occupant.velocity;
        delete occupant.acceleration;
        delete occupant.angularSpeed;
        delete occupant.angularVelocity;
        delete occupant.rotationPivot;
        this.pivotOffsets.remove(owner);
        this.speeds.remove(owner);this.accelerations.remove(owner);
    }
    /** Publish one explicit common-fraction motion against the current
     * registered primitive. All participants must describe the same time
     * window; no inferred velocity, mesh deformation or native authority.
     * Any subsequent geometry publication invalidates this contract. */
    public setExplicitMotion(owner:object,motion:PrimitiveRigidMotion):boolean{
        if(this.activeMovingHorizon)throw Error('Explicit motion horizon owns publication.');
        return this.publishExplicitMotion(owner,motion);
    }
    private publishExplicitMotion(owner:object,motion:PrimitiveRigidMotion):boolean{
        if(!ownValid(owner))throw Error('Invalid explicit motion owner.');
        const state=this.occupants.get(owner);
        if(!state)return false;
        if(state.mesh||state.bounds)throw Error('Explicit motion requires a registered primitive.');
        const shape=occupantPrimitive(state);
        sweepMovingPrimitivePair(shape,motion,shape,motion,0,{maxIntervals:0});
        const copy=copyMotion(motion);
        // From the indexed center, cover the entire moving pivot sphere
        // over the horizon, not merely the current geometric center.
        const margin=Math.sqrt(d2(state.position,copy.pivot))+orbitRadius(shape,copy)+
            Math.hypot(copy.displacement.x,copy.displacement.y,copy.displacement.z);
        if(!finite(margin))throw Error('Invalid explicit motion margin.');
        this.explicitMotions.set(owner,copy);
        this.explicitMotionMargins.set(owner,margin);
        this.touchExplicitMotionRevision();
        return true;
    }
    public getExplicitMotion(owner:object):PrimitiveRigidMotion|null{
        const model=this.explicitMotions.get(owner);
        return model?copyMotion(model):null;
    }
    public clearExplicitMotion(owner:object):void{
        if(this.explicitMotions.delete(owner))this.touchExplicitMotionRevision();
        this.explicitMotionMargins.remove(owner);
    }
    /** Exclusive caller-owned horizon. No old unscoped models are imported.
     * Geometry publication is forbidden by contract between open and close:
     * an observed mutation invalidates the whole horizon, even a no-op set.
     * Unlisted occupants are assumed stationary. Seal requires the entire
     * roster, including explicitly stationary participants. */
    public openMovingHorizon(seconds:number,participants:readonly object[],
        limits?:FrameQueryBudgetLimits):MovingMotionHorizon{
        if(this.activeMovingHorizon||this.explicitMotions.size)
            throw Error('Existing explicit motions must be closed or cleared before opening a horizon.');
        if(!finite(seconds)||seconds<=0||seconds>1||!Array.isArray(participants)||
            participants.length<1||participants.length>MAX_MOVING_HORIZON_PARTICIPANTS)
            throw Error('Invalid moving horizon duration or roster.');
        const roster=new Set<object>();
        for(const id of participants){
            const state=this.occupants.get(id);
            if(!ownValid(id)||roster.has(id)||!state||state.bounds||state.mesh)
                throw Error('Invalid moving horizon participant.');
            roster.add(id);
        }
        const budget=limits===undefined?null:this.createFrameQueryBudget(limits);
        const token={},startRevision=this.staticRevision;
        let expectedMotionRevision=this.explicitMotionRevision,closed=false,sealed=false,busy=false;
        const published=new Set<object>();
        this.activeMovingHorizon=token;
        const status=():MovingHorizonStatus=>closed?'closed':
            this.activeMovingHorizon!==token||this.staticRevision!==startRevision||
            this.explicitMotionRevision!==expectedMotionRevision?'stale':sealed?'sealed':'collecting';
        const snapshot=():MovingHorizonSnapshot=>Object.freeze({status:status(),seconds,
            participants:roster.size,published:published.size,staticRevision:startRevision,
            motionRevision:expectedMotionRevision,budget:budget?.snapshot()??null});
        const hold=(s:'collecting'|'stale'|'closed'|'busy'|'not-participant'):MovingHorizonQueryResult=>
            Object.freeze({status:s,fraction:0,plan:null});
        const handle:MovingMotionHorizon={
            publish:(owner,motion)=>{
                if(busy||status()!=='collecting'||!roster.has(owner))return false;
                if(!this.publishExplicitMotion(owner,motion))return false;
                published.add(owner);expectedMotionRevision=this.explicitMotionRevision;
                return true;
            },
            seal:()=>{
                const s=status();
                if(busy||s==='stale'||s==='closed'||published.size!==roster.size)return false;
                sealed=true;return true;
            },
            limit:(owner,safetyGap,options={})=>{
                if(busy)return hold('busy');
                const s=status();
                if(s!=='sealed')return hold(s);
                if(!roster.has(owner))return hold('not-participant');
                const state=this.occupants.get(owner),motion=this.explicitMotions.get(owner);
                if(!state||!motion)return hold('stale');
                busy=true;
                try{
                    const shape=occupantPrimitive(state);
                    const plan=budget?budget.limitMovingPrimitive(owner,shape,motion,safetyGap,options,token):
                        this.limitMovingPrimitive(owner,shape,motion,safetyGap,options,undefined,token);
                    // Injected profiling clocks may run user code. Never
                    // expose a clearance computed across a changed snapshot.
                    if(status()!=='sealed')return hold('stale');
                    return Object.freeze({status:'queried' as const,fraction:plan.fraction,plan});
                }finally{busy=false;}
            },
            snapshot,
            close:()=>{
                if(busy)throw Error('Cannot close a busy moving horizon.');
                if(!closed){
                    closed=true;
                    if(this.activeMovingHorizon===token){
                        for(const id of published)this.clearExplicitMotion(id);
                        this.activeMovingHorizon=null;
                    }
                    budget?.close();
                }
                return snapshot();
            }
        };
        return Object.freeze(handle);
    }
    /** Indexed admission for one explicit common-fraction moving pair
     * model per occupant. Unmodeled occupants are static. No mutation or
     * reservation: caller must coordinate a shared horizon and commits. */
    public limitMovingPrimitive(owner:object,shape:ProximityPrimitive,motion:PrimitiveRigidMotion,
        safetyGap:number,options:{maxIntervals?:number;fractionTolerance?:number}={},meter?:SpatialWorkMeter,
        horizonToken?:object):ProximityPlan{
        if(this.activeMovingHorizon!== (horizonToken??null))
            throw Error('Moving query requires the active horizon handle.');
        const maxIntervals=options.maxIntervals??MAX_MOVING_QUERY_INTERVALS,
            fractionTolerance=options.fractionTolerance??1e-3;
        if(!Number.isInteger(maxIntervals)||maxIntervals<0||maxIntervals>MAX_MOVING_QUERY_INTERVALS)
            throw Error('Invalid moving primitive query budget.');
        sweepMovingPrimitivePair(shape,motion,shape,motion,safetyGap,{maxIntervals:0,fractionTolerance});
        const snapshot=translateProximityPrimitive(shape,zeroPoint()),copy=copyMotion(motion);
        const radius=orbitRadius(snapshot,copy);
        return this.limitIndexed(owner,f=>({x:copy.pivot.x+f*copy.displacement.x,
            y:copy.pivot.y+f*copy.displacement.y,z:copy.pivot.z+f*copy.displacement.z}),
            radius,safetyGap,2,0,{},undefined,undefined,meter,
            {shape:snapshot,motion:copy,models:this.explicitMotions,maxIntervals,fractionTolerance});
    }
    public remove(owner:object):void{
        const previous=this.occupants.get(owner);
        if(!previous)return;
        this.touchStaticRevision();
        this.occupants.delete(owner);
        this.clearExplicitMotion(owner);
        this.index.remove(owner);
        this.radii.remove(owner);this.speeds.remove(owner);this.accelerations.remove(owner);this.pivotOffsets.remove(owner);
    }
    public get(owner:object):ProximityOccupant|null{
        const value=this.occupants.get(owner);
        return value?{radius:value.radius,position:{...value.position},
            ...(value.bounds?{bounds:{min:{...value.bounds.min},max:{...value.bounds.max}}}:{}),
            ...(value.obb?{obb:copyProximityObb(value.obb)}:{}),
            ...(value.capsule?{capsule:copyProximityCapsule(value.capsule)}:{}),
            ...(value.mesh?{mesh:value.mesh}:{}),
            ...(value.velocity?{velocity:{...value.velocity}}:{}),
            ...(value.acceleration?{acceleration:{...value.acceleration}}:{}),
            ...(value.angularSpeed!==undefined?{angularSpeed:value.angularSpeed}:{}),
            ...(value.angularVelocity?{angularVelocity:{...value.angularVelocity}}:{}),
            ...(value.rotationPivot?{rotationPivot:{...value.rotationPivot}}:{})}:null;
    }
    /** Bounded detached geometry-only copy for two-phase shadow admission.
     * No prediction, profiles, explicit models or native writes are copied.
     * Reject active/unscoped motion rather than quietly treating it as static.
     * Immutable mesh BVHs are shared; every other geometry value is copied. */
    public snapshotMovingAdmission(maxOccupants=4096):SplineProximityRegistry|null{
        if(!Number.isInteger(maxOccupants)||maxOccupants<1||maxOccupants>16384)
            throw Error('Invalid moving admission snapshot cap.');
        if(this.activeMovingHorizon||this.explicitMotions.size||this.occupants.size>maxOccupants)return null;
        const snapshot=new SplineProximityRegistry();
        for(const id of this.occupants.keys()){
            const state=this.get(id)!;
            snapshot.set(id,state.position,state.radius,state.bounds);
            const copy=snapshot.occupants.get(id)!;
            if(state.obb)copy.obb=state.obb;
            if(state.capsule)copy.capsule=state.capsule;
            if(state.mesh)copy.mesh=state.mesh;
        }
        return snapshot;
    }
    public get size():number{return this.occupants.size;}
    public limit(owner:object,points:(fraction:number)=>ProximityPoint,
        radius:number,safetyGap:number,samples=16,predictionSeconds=0,
        options:PredictionOptions={}):ProximityPlan{
        return this.limitIndexed(owner,points,radius,safetyGap,samples,predictionSeconds,options);
    }
    /** Fixed-orientation static shape sweep, reusing the same spatial index
     * and query telemetry as limit(). The anchor is the current target
     * position corresponding to the supplied WORLD primitive snapshot.
     * No prediction is implied; callers must separately check moving
     * obstacle envelopes before materializing any pose. */
    public limitPrimitive(owner:object,points:(fraction:number)=>ProximityPoint,
        shape:ProximityPrimitive,anchor:ProximityPoint,safetyGap:number,samples=16,
        maxPairTests=MAX_PRIMITIVE_PAIR_TESTS,stopAtStart=false,meter?:SpatialWorkMeter):ProximityPlan{
        if(!validPoint(anchor)||[anchor.x,anchor.y,anchor.z].some(v=>Math.abs(v)>1e7)||
            !Number.isInteger(maxPairTests)||maxPairTests<0||maxPairTests>MAX_PRIMITIVE_PAIR_TESTS)
            throw Error('Invalid primitive query anchor or budget.');
        const enclosure=primitiveEnclosure(shape);
        const radius=(enclosure.radius+Math.sqrt(d2(enclosure.center,anchor)))*(1+1e-7);
        if(!finite(radius)||radius<=0||radius>100)throw Error('Invalid anchored primitive radius.');
        const snapshot=translateProximityPrimitive(shape,{x:0,y:0,z:0});
        return this.limitIndexed(owner,points,radius,safetyGap,samples,0,{},
            {shape:snapshot,anchor:{...anchor},maxPairTests,stopAtStart},undefined,meter);
    }
    /** Static indexed admission of explicit WORLD frozen-frame envelopes.
     * Checks only the supplied pieces, not an omitted/unresolved suffix.
     * Caller owns frame reconstruction, knot transitions, native error
     * allowance and moving-obstacle checks. No runtime activation here.
     * A possible contact never certifies a partial piece. Pair budget is
     * shared across pieces; each piece reuses the existing spatial index.
     */
    public limitFrozenFramePieces(owner:object,pieces:readonly FrozenFrameSweepPiece[],
        safetyGap:number,modelAllowance:number,maxPairTests=MAX_PRIMITIVE_PAIR_TESTS,stopAtStart=false,meter?:SpatialWorkMeter):FrozenFrameSweepReport{
        if(!ownValid(owner)||!Array.isArray(pieces)||pieces.length<1||
            pieces.length>MAX_FROZEN_FRAME_PIECES||!finite(safetyGap)||safetyGap<0||
            !finite(modelAllowance)||modelAllowance<0||
            !Number.isInteger(maxPairTests)||maxPairTests<0||maxPairTests>MAX_PRIMITIVE_PAIR_TESTS)
            throw Error('Invalid frozen-frame sweep settings.');
        const bounded=(p:ProximityPoint)=>validPoint(p)&&
            [p.x,p.y,p.z].every(v=>Math.abs(v)<=1e5);
        // Validate and copy all pieces before the first indexed query.
        const snapshots=pieces.map((piece,i)=>{
            if(!piece||!bounded(piece.start)||!bounded(piece.end)||
                !finite(piece.padding)||piece.padding<0||
                (i>0&&d2(pieces[i-1].end,piece.start)!==0))
                throw Error('Invalid or disconnected frozen-frame piece.');
            const enclosure=primitiveEnclosure(piece.shape);
            const radius=(enclosure.radius+Math.sqrt(d2(enclosure.center,piece.start)))*(1+1e-7);
            // Round up the composed gap with a small numeric allowance for
            // chord interpolation; native/model error must be supplied separately.
            const gap=(safetyGap+modelAllowance+piece.padding)*(1+1e-12)+1e-8;
            if(!finite(radius)||radius<=0||radius>100||!finite(gap)||gap>100)
                throw Error('Frozen-frame piece exceeds sweep domain.');
            return {start:{...piece.start},end:{...piece.end},
                shape:translateProximityPrimitive(piece.shape,{x:0,y:0,z:0}),gap};
        });
        let clearedPieces=0,pairTests=0,fallbackTests=0;
        const finish=(status:FrozenFrameSweepReport['status'],possibleObstacle:object|null=null,broadphase=false):FrozenFrameSweepReport=>
            Object.freeze({status,clearedPieces,pairTests,fallbackTests,possibleObstacle,
                ...(broadphase?{broadphaseBudgetExhausted:true as const}:{})});
        for(const piece of snapshots){
            const report=this.limitPrimitive(owner,f=>f===0?piece.start:f===1?piece.end:
                {x:(piece.start.x+piece.end.x)/2,y:(piece.start.y+piece.end.y)/2,
                    z:(piece.start.z+piece.end.z)/2},
                piece.shape,piece.start,piece.gap,2,maxPairTests-pairTests,stopAtStart,meter);
            const work=report.shapeSweep!;
            pairTests+=work.pairTests;fallbackTests+=work.fallbackTests;
            if(work.budgetExhausted)return finish('budget',null,report.broadphaseBudgetExhausted===true);
            if(report.obstacle!==null||report.fraction<1)return finish('uncertain',report.obstacle);
            clearedPieces++;
        }
        return finish('clear');
    }
    /** One explicitly modeled rigid motion (constant axis/rate, straight
     * pivot). Shared interval budget across all indexed candidates; no
     * moving-obstacle prediction or arbitrary spline interpolation. */
    public limitRigidPrimitive(owner:object,shape:ProximityPrimitive,motion:PrimitiveRigidMotion,
        safetyGap:number,options:{maxIntervals?:number;fractionTolerance?:number;stopAtStart?:boolean}={},meter?:SpatialWorkMeter):ProximityPlan{
        const maxIntervals=options.maxIntervals??MAX_RIGID_QUERY_INTERVALS,
            fractionTolerance=options.fractionTolerance??1e-3;
        if(!Number.isInteger(maxIntervals)||maxIntervals<0||maxIntervals>MAX_RIGID_QUERY_INTERVALS)
            throw Error('Invalid rigid primitive query budget.');
        // Validate the full model even when the index contains no candidates.
        // A zero-cap core call performs no interval tests or pose writes.
        sweepRigidPrimitive(shape,motion,shape,safetyGap,{maxIntervals:0,fractionTolerance});
        const enclosure=primitiveEnclosure(shape),radius=(enclosure.radius+
            Math.sqrt(d2(enclosure.center,motion.pivot)))*(1+1e-7);
        const snapshot=translateProximityPrimitive(shape,{x:0,y:0,z:0});
        const copied:PrimitiveRigidMotion={pivot:{...motion.pivot},displacement:{...motion.displacement},
            axis:{...motion.axis},angle:motion.angle};
        return this.limitIndexed(owner,f=>({x:copied.pivot.x+f*copied.displacement.x,
            y:copied.pivot.y+f*copied.displacement.y,z:copied.pivot.z+f*copied.displacement.z}),
            radius,safetyGap,2,0,{},undefined,
            {shape:snapshot,motion:copied,maxIntervals,fractionTolerance,stopAtStart:options.stopAtStart},meter);
    }
    private limitIndexed(owner:object,points:(fraction:number)=>ProximityPoint,
        radius:number,safetyGap:number,samples:number,predictionSeconds:number,
        options:PredictionOptions,primitive?:PrimitiveQuery,rigid?:RigidPrimitiveQuery,meter?:SpatialWorkMeter,
        moving?:ExplicitMovingQuery):ProximityPlan{
        if(!ownValid(owner)||typeof points!=='function'||!finite(radius)||
           radius<=0||radius>100||!finite(safetyGap)||safetyGap<0||
           safetyGap>100||!Number.isInteger(samples)||samples<2||samples>64||
           !validPredictionSeconds(predictionSeconds)||!options||typeof options!=='object')
            throw Error('Invalid spline proximity sweep.');
        const measuredAt=this._profileClock?.();
        // Sample the candidate path ONCE, regardless of the number of nearby
        // followers. A swept AABB encloses the whole sampled polyline, not
        // just its endpoints (which would miss U-shaped/hairpin paths).
        const sampled:ProximityPoint[]=[];
        const min:ProximityPoint={x:Infinity,y:Infinity,z:Infinity};
        const max:ProximityPoint={x:-Infinity,y:-Infinity,z:-Infinity};
        for(let i=0;i<=samples;i++){
            const pt=points(i/samples);
            if(!validPoint(pt))throw Error('Invalid proximity path world position.');
            if(primitive&&[pt.x,pt.y,pt.z].some(v=>Math.abs(v)>1e7))
                throw Error('Invalid primitive path world position.');
            sampled.push(primitive?{x:pt.x,y:pt.y,z:pt.z}:pt);
            min.x=Math.min(min.x,pt.x);min.y=Math.min(min.y,pt.y);min.z=Math.min(min.z,pt.z);
            max.x=Math.max(max.x,pt.x);max.y=Math.max(max.y,pt.y);max.z=Math.max(max.z,pt.z);
        }
        const margin=radius+safetyGap+(moving?Math.max(this.radii.maximum,this.explicitMotionMargins.maximum):this.radii.maximum)+
            this.speeds.maximum*predictionSeconds+
            (options.acceleration===true||options.accelerationEnvelope===true?
                .5*this.accelerations.maximum*predictionSeconds*predictionSeconds:0)+
            // Four inflated quadratic chords have error |a| h² / 128.
            (options.accelerationEnvelope===true?
                this.accelerations.maximum*predictionSeconds*predictionSeconds/128:0)+
            // The current shape center may travel a full orbit diameter.
            ((options.rotatingNarrowphase===true||options.spatialRotationEnvelope===true)&&predictionSeconds>0?2*this.pivotOffsets.maximum:0);
        const lower={x:min.x-margin,y:min.y-margin,z:min.z-margin};
        const upper={x:max.x+margin,y:max.y+margin,z:max.z+margin};
        const safe=[...Object.values(lower),...Object.values(upper)].every(Number.isFinite);
        // Index is center-based. Expanding by the largest known radius
        // guarantees an overlapping sphere center is a candidate. Populate
        // the planner map directly, preserving cell/bucket order and avoiding
        // a redundant Set (including a full owner copy on grid fallback).
        const selected=new Map<object,ProximityOccupant>();
        const query=safe?this.index.visitCandidates(lower,upper,id=>{
            if(id===owner)return;
            const state=this.occupants.get(id);
            if(state)selected.set(id,state);
        },meter):null;
        const fallback=query===null||query.fallback;
        let broadphaseExhausted=query?.exhausted===true;
        if(fallback){
            for(const [id,state] of this.occupants){
                if(meter&&!meter.takeCandidate()){broadphaseExhausted=true;break;}
                if(id!==owner)selected.set(id,state);
            }
        }
        // Partial collection is never a valid narrowphase input.
        // Discard it and retain work already charged to the frame.
        if(broadphaseExhausted)selected.clear();
        const metrics={segmentTests:0,triangleTests:0,bvhNodes:0,rotating:emptyRotating()};
        let predictedCandidates=0,acceleratedCandidates=0,rotationCandidates=0;
        if(predictionSeconds>0)for(const state of selected.values()){
            if(predictionMagnitude(state.velocity)>0||
                (options.accelerationEnvelope===true&&validPredictionVelocity(state.velocity)&&
                    validPredictionAcceleration(state.acceleration)&&predictionMagnitude(state.acceleration)>0))predictedCandidates++;
            if((options.acceleration===true||options.accelerationEnvelope===true)&&validPredictionVelocity(state.velocity)&&
               validPredictionAcceleration(state.acceleration))
                acceleratedCandidates++;
            if((options.rotationEnvelope===true&&validPredictionAngularSpeed(state.angularSpeed)&&
               state.angularSpeed>1e-4&&!!(state.bounds||state.obb||state.capsule||state.mesh))||
               (options.spatialRotationEnvelope===true&&validPredictionVelocity(state.velocity)&&
                validPredictionAngularSpeed(state.angularSpeed)&&state.angularSpeed>0&&
                !!(state.bounds||state.obb||state.capsule||state.mesh||validPivot(state.rotationPivot))))
                rotationCandidates++;
        }
        const report:ProximityPlan=broadphaseExhausted?{
            fraction:0,limited:true,stopped:true,obstacle:null,nearestWorldDistance:null,
            broadphaseBudgetExhausted:true,
            ...(rigid?{rigidShapeSweep:Object.freeze({status:'budget' as const,intervals:0,pairTests:0,
                fallbackIntervals:0,fallbackCandidates:0})}:{}),
            ...(primitive?{shapeSweep:Object.freeze({pairTests:0,fallbackTests:0,budgetExhausted:true})}:{}),
            ...(moving?{movingShapeSweep:movingBudgetReport()}:{})
        }:moving?planExplicitMoving(moving,selected,radius,safetyGap,metrics):
            rigid?planRigidPrimitiveProximity(rigid,selected,radius,safetyGap,metrics):
            primitive?planPrimitiveProximity(primitive,sampled,selected,radius,safetyGap,metrics):
            planSplineProximity(owner,
                fraction=>sampled[Math.min(samples,Math.max(0,Math.round(fraction*samples)))],
                selected,radius,safetyGap,samples,metrics,predictionSeconds,options);
        this._queries++;
        if(fallback)this._fallbackQueries++;
        this._lastCandidates=selected.size;
        this._lastPredictedCandidates=predictedCandidates;
        this._lastPredictionSeconds=predictionSeconds;
        this._lastAcceleratedCandidates=acceleratedCandidates;
        this._lastRotationEnvelopeCandidates=rotationCandidates;
        this._lastMoving=emptyMoving();
        const movingWork=report.movingShapeSweep;
        if(movingWork){
            const m=this._lastMoving;
            m.queries=1;m[movingWork.status]=1;m.candidates=selected.size;
            m.movingCandidates=movingWork.movingCandidates;m.pairTests=movingWork.pairTests;
            m.intervals=movingWork.intervals;m.fallbackIntervals=movingWork.fallbackIntervals;
            m.fallbackCandidates=movingWork.fallbackCandidates;
            for(const key of Object.keys(m) as (keyof MovingProximityCounters)[])
                this._totalMoving[key]+=m[key];
        }
        this._lastRotating=metrics.rotating;
        for(const key of Object.keys(this._totalRotating) as (keyof RotatingProximityCounters)[])
            this._totalRotating[key]+=metrics.rotating[key];
        this._lastSegmentTests=metrics.segmentTests;
        this._lastTriangleTests=metrics.triangleTests;
        this._totalTriangleTests+=metrics.triangleTests;
        this._lastBvhNodes=metrics.bvhNodes;
        this._totalBvhNodes+=metrics.bvhNodes;
        this._lastSamplePoints=sampled.length;
        this._lastVisitedCells=query?.visitedCells??0;
        this._lastFallback=fallback;
        this._totalCandidates+=selected.size;
        this._totalSegmentTests+=metrics.segmentTests;
        // Profiling is explicitly opt-in; sampled duration excludes external
        // Cocos Component, renderer and physics-backend work.
        if(measuredAt!==undefined&&this._profileClock&&this._profileSession){
            const elapsed=this._profileClock()-measuredAt;
            if(Number.isFinite(elapsed)&&elapsed>=0&&elapsed<=60000)
                this._profileSession.record(elapsed,this.getTelemetry());
        }
        return report;
    }
    public clear():void{
        this.touchStaticRevision();
        this.occupants.clear();this.index.clear();
        if(this.explicitMotions.size)this.touchExplicitMotionRevision();
        this.explicitMotions.clear();this.explicitMotionMargins.clear();
        this.radii.clear();this.speeds.clear();this.accelerations.clear();this.pivotOffsets.clear();
        this._lastPredictedCandidates=0;this._lastPredictionSeconds=0;
        this._lastAcceleratedCandidates=0;this._lastRotationEnvelopeCandidates=0;
        this._lastRotating=emptyRotating();this._totalRotating=emptyRotating();
        this._lastMoving=emptyMoving();this._totalMoving=emptyMoving();
        this._queries=0;this._fallbackQueries=0;this._totalCandidates=0;
        this._totalSegmentTests=0;this._totalTriangleTests=0;this._lastTriangleTests=0;
        this._lastBvhNodes=0;this._totalBvhNodes=0;this._lastCandidates=0;
        this._lastSegmentTests=0;this._lastSamplePoints=0;
        this._lastVisitedCells=0;this._lastFallback=false;
        this._profileSession?.reset();
    }
}
/** Counts indexed dispatches, translated primitive pair tests and
 * rigid subdivision intervals separately. Optional broadphase caps count
 * cell lookups and owner entries (including self and fallback scans).
 * Not a wall-clock or total CPU bound. */
export interface FrameQueryBudgetLimits{
    readonly maxDispatches:number;
    readonly maxPairTests:number;
    /** Shared rigid + explicit moving interval pool. */
    readonly maxRigidIntervals:number;
    readonly maxBroadphaseCells?:number;
    readonly maxBroadphaseCandidates?:number;
}
/** Opt-in diagnostic early stop; direct registry calls default to exhaustive candidate handling. */
export interface FrameQueryBudgetOptions{readonly stopAtStart?:boolean}
export interface FrameQueryBudgetSnapshot{
    readonly closed:boolean;
    readonly busy:boolean;
    readonly dispatches:number;
    readonly pairTests:number;
    readonly rigidIntervals:number;
    /** Moving work is a subset of rigidIntervals, not an additional pool. */
    readonly movingIntervals?:number;
    readonly remainingDispatches:number;
    readonly remainingPairTests:number;
    readonly remainingRigidIntervals:number;
    readonly denied:number;
    readonly failed:number;
    readonly broadphase?:Readonly<{cells:number;candidates:number;remainingCells:number|null;
        remainingCandidates:number|null;exhaustedQueries:number}>;
}
export interface FrameRigidQueryOptions{
    readonly maxIntervals?:number;
    readonly fractionTolerance?:number;
}
/** Synchronous opt-in frame-scoped budget. No timers, implicit reset or
 * global mutation. A scheduler owns a single instance per frame and
 * passes it to all participating followers. Reservations are charged
 * before dispatch; unused work is refunded only after a valid report.
 * Exceptions retain the reservation. Reentry cannot overspend it. */
export class SplineFrameQueryBudget{
    private readonly caps:Readonly<FrameQueryBudgetLimits>;
    private dispatches=0;
    private pairTests=0;
    private rigidIntervals=0;
    private movingIntervals=0;
    private movingUsed=false;
    private denied=0;
    private failed=0;
    private closed=false;
    private busy=false;
    private readonly stopAtStart:boolean;
    private readonly meter?:SpatialWorkMeter;
    private broadphaseCells=0;
    private broadphaseCandidates=0;
    private broadphaseExhaustedQueries=0;
    constructor(private readonly registry:SplineProximityRegistry,limits:FrameQueryBudgetLimits,options:FrameQueryBudgetOptions={}){
        if(!registry||!limits||![limits.maxDispatches,limits.maxPairTests,limits.maxRigidIntervals]
            .every(v=>Number.isInteger(v)&&v>=0&&v<=1000000))
            throw Error('Invalid shared frame query budget.');
        if(!options||options.stopAtStart!==undefined&&typeof options.stopAtStart!=='boolean')throw Error('Invalid frame query options.');
        for(const cap of [limits.maxBroadphaseCells,limits.maxBroadphaseCandidates])
            if(cap!==undefined&&(!Number.isInteger(cap)||cap<0||cap>1000000))
                throw Error('Invalid shared broadphase work budget.');
        this.caps=Object.freeze({...limits});this.stopAtStart=options.stopAtStart??false;
        if(this.caps.maxBroadphaseCells!==undefined||this.caps.maxBroadphaseCandidates!==undefined)
            this.meter={
                takeCell:()=>{
                    if(this.caps.maxBroadphaseCells!==undefined&&this.broadphaseCells>=this.caps.maxBroadphaseCells)return false;
                    this.broadphaseCells++;return true;
                },
                takeCandidate:()=>{
                    if(this.caps.maxBroadphaseCandidates!==undefined&&this.broadphaseCandidates>=this.caps.maxBroadphaseCandidates)return false;
                    this.broadphaseCandidates++;return true;
                }
            };
    }
    public snapshot():FrameQueryBudgetSnapshot{
        return Object.freeze({closed:this.closed,busy:this.busy,dispatches:this.dispatches,
            pairTests:this.pairTests,rigidIntervals:this.rigidIntervals,
            ...(this.movingUsed?{movingIntervals:this.movingIntervals}:{}),
            remainingDispatches:this.caps.maxDispatches-this.dispatches,
            remainingPairTests:this.caps.maxPairTests-this.pairTests,
            remainingRigidIntervals:this.caps.maxRigidIntervals-this.rigidIntervals,
            denied:this.denied,failed:this.failed,
            ...(this.meter?{broadphase:Object.freeze({cells:this.broadphaseCells,candidates:this.broadphaseCandidates,
                remainingCells:this.caps.maxBroadphaseCells===undefined?null:this.caps.maxBroadphaseCells-this.broadphaseCells,
                remainingCandidates:this.caps.maxBroadphaseCandidates===undefined?null:this.caps.maxBroadphaseCandidates-this.broadphaseCandidates,
                exhaustedQueries:this.broadphaseExhaustedQueries})}:{})});
    }
    /** Idempotent; closed sessions never reopen. */
    public close():FrameQueryBudgetSnapshot{this.closed=true;return this.snapshot();}
    public limitFrozenFramePieces(owner:object,pieces:readonly FrozenFrameSweepPiece[],
        safetyGap:number,modelAllowance:number,maxPairTests=MAX_PRIMITIVE_PAIR_TESTS):FrozenFrameSweepReport{
        if(!ownValid(owner)||!Array.isArray(pieces)||pieces.length<1||
            pieces.length>MAX_FROZEN_FRAME_PIECES||!Number.isInteger(maxPairTests)||maxPairTests<0||
            maxPairTests>MAX_PRIMITIVE_PAIR_TESTS||!finite(safetyGap)||safetyGap<0||
            !finite(modelAllowance)||modelAllowance<0)throw Error('Invalid shared frozen-frame query.');
        const count=pieces.length,cap=Math.min(maxPairTests,this.caps.maxPairTests-this.pairTests);
        if(this.closed||this.busy||count>this.caps.maxDispatches-this.dispatches||cap===0){
            this.denied++;
            return Object.freeze({status:'budget',clearedPieces:0,pairTests:0,fallbackTests:0,possibleObstacle:null});
        }
        this.busy=true;this.dispatches+=count;this.pairTests+=cap;
        try{
            const r=this.registry.limitFrozenFramePieces(owner,pieces,safetyGap,modelAllowance,cap,this.stopAtStart,this.meter);
            const used=r.status==='clear'?count:r.clearedPieces+1;
            if(!Number.isInteger(r.pairTests)||r.pairTests<0||r.pairTests>cap||
                !Number.isInteger(used)||used<1||used>count)
                throw Error('Invalid shared frozen-frame work report.');
            this.dispatches-=count-used;this.pairTests-=cap-r.pairTests;
            if(r.broadphaseBudgetExhausted)this.broadphaseExhaustedQueries++;
            return r;
        }catch(e){this.failed++;throw e;}finally{this.busy=false;}
    }
    public limitRigidPrimitive(owner:object,shape:ProximityPrimitive,motion:PrimitiveRigidMotion,
        safetyGap:number,options:FrameRigidQueryOptions={}):ProximityPlan{
        const requested=options.maxIntervals??MAX_RIGID_QUERY_INTERVALS;
        if(!ownValid(owner)||!Number.isInteger(requested)||requested<0||requested>MAX_RIGID_QUERY_INTERVALS||
            !finite(safetyGap)||safetyGap<0)throw Error('Invalid shared rigid query.');
        const cap=Math.min(requested,this.caps.maxRigidIntervals-this.rigidIntervals);
        if(this.closed||this.busy||this.dispatches>=this.caps.maxDispatches||cap===0){
            this.denied++;
            return Object.freeze({fraction:0,limited:true,stopped:true,obstacle:null,nearestWorldDistance:null,
                rigidShapeSweep:Object.freeze({status:'budget' as const,intervals:0,pairTests:0,
                    fallbackIntervals:0,fallbackCandidates:0})});
        }
        this.busy=true;this.dispatches++;this.rigidIntervals+=cap;
        try{
            const r=this.registry.limitRigidPrimitive(owner,shape,motion,safetyGap,{...options,maxIntervals:cap,stopAtStart:this.stopAtStart},this.meter);
            const work=r.rigidShapeSweep;
            if(!work||!Number.isInteger(work.intervals)||work.intervals<0||work.intervals>cap)
                throw Error('Invalid shared rigid work report.');
            this.rigidIntervals-=cap-work.intervals;
            if(r.broadphaseBudgetExhausted)this.broadphaseExhaustedQueries++;
            return r;
        }catch(e){this.failed++;throw e;}finally{this.busy=false;}
    }
    /** Explicit moving pairs share the existing rigid interval pool.
     * Reservation before dispatch, refund only verified unused intervals.
     * A denied session never queries the registry or invents an obstacle. */
    public limitMovingPrimitive(owner:object,shape:ProximityPrimitive,motion:PrimitiveRigidMotion,
        safetyGap:number,options:FrameRigidQueryOptions={},horizonToken?:object):ProximityPlan{
        const requested=options.maxIntervals??MAX_MOVING_QUERY_INTERVALS;
        if(!ownValid(owner)||!Number.isInteger(requested)||requested<0||requested>MAX_MOVING_QUERY_INTERVALS||
            !finite(safetyGap)||safetyGap<0||safetyGap>100)throw Error('Invalid shared moving query.');
        // Validate the complete model even for denied requests.
        sweepMovingPrimitivePair(shape,motion,shape,motion,safetyGap,
            {maxIntervals:0,fractionTolerance:options.fractionTolerance});
        this.movingUsed=true;
        const cap=Math.min(requested,this.caps.maxRigidIntervals-this.rigidIntervals);
        if(this.closed||this.busy||this.dispatches>=this.caps.maxDispatches||cap===0){
            this.denied++;
            return Object.freeze({fraction:0,limited:true,stopped:true,obstacle:null,nearestWorldDistance:null,
                movingShapeSweep:movingBudgetReport()});
        }
        this.busy=true;this.dispatches++;this.rigidIntervals+=cap;this.movingIntervals+=cap;
        try{
            const r=this.registry.limitMovingPrimitive(owner,shape,motion,safetyGap,
                {...options,maxIntervals:cap},this.meter,horizonToken);
            const w=r.movingShapeSweep;
            if(!w||!['clear','uncertain','budget'].includes(w.status)||
                ![w.intervals,w.pairTests,w.fallbackIntervals,w.fallbackCandidates,w.movingCandidates]
                    .every(n=>Number.isSafeInteger(n)&&n>=0)||
                w.intervals>cap||w.pairTests>w.intervals||w.fallbackIntervals>w.intervals||
                w.fallbackCandidates>w.pairTests||w.movingCandidates>w.pairTests||
                (w.status==='budget'&&(r.fraction!==0||r.obstacle!==null)))
                throw Error('Invalid shared moving work report.');
            this.rigidIntervals-=cap-w.intervals;this.movingIntervals-=cap-w.intervals;
            if(r.broadphaseBudgetExhausted)this.broadphaseExhaustedQueries++;
            return r;
        }catch(e){this.failed++;throw e;}finally{this.busy=false;}
    }
}

export const splineProximityRegistry=new SplineProximityRegistry();
