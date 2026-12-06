/** Engine-independent longitudinal world-distance motion for a kinematic
 * follower. A stop boundary is stationary over the proposed tick; callers
 * must replan when the environment changes and still run authoritative
 * admission before committing any pose. No Rigidbody or force response. */
export interface TrafficMotionInput {
    readonly speed:number; // nonnegative WORLD units/sec
    readonly targetSpeed:number;
    readonly acceleration:number; // positive WORLD units/sec²
    readonly deceleration:number;
    readonly seconds:number;
    readonly stopDistance:number|null; // available forward WORLD distance
}
export interface TrafficMotionSegment {
    readonly seconds:number;
    readonly startSpeed:number;
    readonly acceleration:number;
    readonly distance:number;
}
export interface TrafficMotionPlan {
    readonly distance:number;
    readonly endSpeed:number;
    readonly movingSeconds:number;
    readonly stoppedAtBoundary:boolean;
    readonly emergencyStop:boolean;
    readonly segments:ReadonlyArray<Readonly<TrafficMotionSegment>>;
}
const bounded=(n:number,max:number)=>Number.isFinite(n)&&n>=0&&n<=max;
const distanceAt=(v:number,a:number,t:number)=>t*(v+.5*a*t);
/** Analytic time to a distance along a constant-acceleration phase.
 * Rationalized quadratic root avoids cancellation near zero acceleration. */
function timeAt(v:number,a:number,d:number):number{
    if(d<=0)return 0;
    const end=Math.sqrt(Math.max(0,v*v+2*a*d));
    return 2*d/(v+end);
}
/** Accelerate, cruise and brake against one stationary boundary. Use an
 * explicit hard-stop clamp when the boundary is already inside the braking
 * distance. This emergency case does NOT satisfy the deceleration limit. */
export function planTrafficMotion(input:TrafficMotionInput):TrafficMotionPlan{
    if(!input||!bounded(input.speed,1000)||!bounded(input.targetSpeed,1000)||
       !bounded(input.acceleration,1000)||input.acceleration<=0||
       !bounded(input.deceleration,1000)||input.deceleration<=0||
       !bounded(input.seconds,10)||input.seconds<=0||
       (input.stopDistance!==null&&!bounded(input.stopDistance,1e7)))
        throw Error('Invalid traffic motion input.');
    let v=input.speed,remaining=input.seconds,travel=0,used=0,stopped=false,emergency=false;
    let gap=input.stopDistance??Infinity;
    const a=input.acceleration,b=input.deceleration,target=input.targetSpeed;
    const segments:TrafficMotionSegment[]=[];
    const phase=(duration:number,slope:number)=>{
        if(duration<=0||remaining<=0||stopped)return;
        let t=Math.min(duration,remaining);
        let d=Math.max(0,distanceAt(v,slope,t));
        if(d>=gap&&gap!==Infinity){
            t=gap===0?0:Math.min(t,timeAt(v,slope,gap));
            d=gap;stopped=true;
        }
        if(t>0){
            segments.push(Object.freeze({seconds:t,startSpeed:v,acceleration:slope,distance:d}));
            used+=t;remaining=Math.max(0,remaining-t);
            v=Math.max(0,v+slope*t);travel+=d;gap=Math.max(0,gap-d);
        }
        if(stopped){
            emergency=v>1e-7;v=0;
        }
    };
    if(gap===0){stopped=true;emergency=v>0;v=0;}
    else if(gap< v*v/(2*b)){
        phase(v/b,-b);
    }else{
        // First respect a lower commanded speed. The initial braking
        // distance is a subset of the feasible stopping distance.
        if(v>target)phase((v-target)/b,-b);
        if(!stopped&&remaining>0){
            // If target is reached before braking, cruise; otherwise the
            // intersection of acceleration and braking envelopes is the peak.
            const peak=gap===Infinity?target:Math.min(target,
                Math.sqrt(Math.max(0,(2*a*b*gap+b*v*v)/(a+b))));
            if(peak>v)phase((peak-v)/a,a);
            if(!stopped&&remaining>0&&v>0){
                const cruise=gap===Infinity?Infinity:Math.max(0,gap-v*v/(2*b))/v;
                phase(cruise,0);
                if(gap!==Infinity&&!stopped&&remaining>0)phase(v/b,-b);
            }
        }
    }
    // Exact-boundary rounding may leave a sub-nanometre residual. Never
    // round travel upward past the supplied stop boundary.
    if(input.stopDistance!==null&&travel>=input.stopDistance){stopped=true;emergency=emergency||v>1e-7;v=0;}
    return Object.freeze({distance:Math.min(travel,input.stopDistance??Infinity),endSpeed:v,
        movingSeconds:used,stoppedAtBoundary:stopped,emergencyStop:emergency,segments:Object.freeze(segments)});
}
/** Sample a planned prefix WITHOUT an emergency stop. Useful at an
 * admitted continuous junction; this grants no permission to move. */
export function sampleTrafficMotionPrefix(plan:TrafficMotionPlan,distance:number):{
    readonly distance:number;readonly speed:number;readonly seconds:number
}{
    if(!plan||!Number.isFinite(distance)||distance<0||distance>plan.distance)
        throw Error('Invalid traffic motion prefix.');
    if(distance===plan.distance)return Object.freeze({distance,speed:plan.endSpeed,seconds:plan.movingSeconds});
    let left=distance,seconds=0;
    for(const segment of plan.segments){
        if(left<=segment.distance){
            const t=Math.min(segment.seconds,timeAt(segment.startSpeed,segment.acceleration,left));
            return Object.freeze({distance,speed:Math.max(0,segment.startSpeed+segment.acceleration*t),seconds:seconds+t});
        }
        seconds+=segment.seconds;left-=segment.distance;
    }
    throw Error('Invalid traffic motion segment coverage.');
}
/** Reconcile an externally admitted prefix (headway, proximity, signal or
 * endpoint). A denied suffix is not replayed later; stop at the accepted
 * distance, including an explicit emergency discontinuity if still moving.
 * Pure result: caller commits only after successful pose/reservation writes. */
export function reconcileTrafficMotion(plan:TrafficMotionPlan,admittedDistance:number):{
    readonly distance:number;readonly endSpeed:number;readonly movingSeconds:number;
    readonly emergencyStop:boolean;readonly truncated:boolean;
}{
    if(!plan||!Number.isFinite(admittedDistance)||admittedDistance<0||admittedDistance>plan.distance)
        throw Error('Invalid admitted traffic distance.');
    if(admittedDistance===plan.distance)return Object.freeze({distance:plan.distance,endSpeed:plan.endSpeed,
        movingSeconds:plan.movingSeconds,emergencyStop:plan.emergencyStop,truncated:false});
    let left=admittedDistance,used=0,speed=0;
    for(const segment of plan.segments){
        if(left<=segment.distance){
            const t=Math.min(segment.seconds,timeAt(segment.startSpeed,segment.acceleration,left));
            used+=t;speed=Math.max(0,segment.startSpeed+segment.acceleration*t);break;
        }
        used+=segment.seconds;left-=segment.distance;
    }
    return Object.freeze({distance:admittedDistance,endSpeed:0,movingSeconds:used,
        emergencyStop:speed>1e-7,truncated:true});
}
