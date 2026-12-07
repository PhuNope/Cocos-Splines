/** Opt-in WORLD-motion prediction for traffic proximity.
 * Baseline linear velocity remains unchanged; advanced constant acceleration
 * and a conservative angular envelope are separately opt-in.
 * Not a physics solver or a guarantee for unknown future motion.
 */
export interface PredictionPoint {x:number;y:number;z:number}
const finite=(n:number)=>Number.isFinite(n);
export const MAX_PREDICTION_SPEED=100; // world units/sec
export const MAX_PREDICTION_SECONDS=1;
export function validPredictionVelocity(v:PredictionPoint|null|undefined):
    v is PredictionPoint{
    return !!v&&[v.x,v.y,v.z].every(finite)&&
        Math.hypot(v.x,v.y,v.z)<=MAX_PREDICTION_SPEED;
}
export function validPredictionSeconds(seconds:number):boolean{
    return finite(seconds)&&seconds>=0&&seconds<=MAX_PREDICTION_SECONDS;
}
export function predictionMagnitude(v:PredictionPoint|null|undefined):number{
    return v?Math.hypot(v.x,v.y,v.z):0;
}
/** Evaluate a moving query segment relative to a linearly translating
 * obstacle. From/to are normalized time fractions in [0,1].
 * This reduction works for spheres, AABBs, OBBs, capsules and static BVH
 * geometry without copying or rebuilding the obstacle each query.
 */
export function relativePredictionSegment(
    start:PredictionPoint,end:PredictionPoint,velocity:PredictionPoint,
    seconds:number,from:number,to:number,
):{start:PredictionPoint;end:PredictionPoint}{
    if(!validPredictionVelocity(velocity)||!validPredictionSeconds(seconds)||
       !finite(from)||!finite(to)||from<0||from>to||to>1)
        throw Error('Invalid moving proximity prediction.');
    const translate=(p:PredictionPoint,t:number):PredictionPoint=>({
        x:p.x-velocity.x*seconds*t,y:p.y-velocity.y*seconds*t,
        z:p.z-velocity.z*seconds*t,
    });
    return {start:translate(start,from),end:translate(end,to)};
}

/** Max measured constant acceleration used for bounded relative prediction. */
export const MAX_PREDICTION_ACCELERATION=80; // WORLD units / sec²
export const MAX_PREDICTION_ANGULAR_SPEED=30; // radians / sec
/** Hard per-query rotating narrowphase maxima; callers may lower these
 * for a constrained device but may not increase them. Legacy sweeps are
 * not covered by this budget. */
export const MAX_ROTATING_QUERY_DISPATCHES=1024;
export const MAX_ROTATING_QUERY_INTERVALS=4096;
export const MAX_ROTATING_QUERY_MESH_WORK=65536;
export interface RotatingQueryBudget {
    readonly dispatches?:number;
    readonly intervals?:number;
    readonly meshWork?:number;
}
export interface PredictionOptions {
    /** Swept spatial union of a linearly translating enclosing sphere over
     * the entire horizon. Independent of query traversal timing; no rotation
     * or acceleration. Opt-in for physical braking lookahead only. */
    readonly translationEnvelope?:boolean;
    /** Optional constant-acceleration spatial union, only with translationEnvelope.
     * Four quadratic chords, inflated by their maximum center deviation. */
    readonly accelerationEnvelope?:boolean;
    /** Conservative rotation union with translationEnvelope. A rotating
     * shape uses its enclosing sphere; a known pivot adds its full orbit
     * diameter to the spatial clearance. No exact angular TOI. */
    readonly spatialRotationEnvelope?:boolean;
    readonly acceleration?:boolean;
    /** Replace rotating non-spherical narrowphase with its circumscribed sphere.
     * Conservative over the assumed translated center, NOT exact rotation. */
    readonly rotationEnvelope?:boolean;
    /** Opt-in bounded rotating OBB/capsule/mesh query; unsupported shapes use an envelope. */
    readonly rotatingNarrowphase?:boolean;
    readonly rotatingBudget?:RotatingQueryBudget;
}
export interface PredictionQuaternion {x:number;y:number;z:number;w:number}
export function validPredictionAcceleration(a:PredictionPoint|null|undefined):
    a is PredictionPoint {
    return !!a&&[a.x,a.y,a.z].every(finite)&&
        Math.hypot(a.x,a.y,a.z)<=MAX_PREDICTION_ACCELERATION;
}
export function validPredictionAngularSpeed(rate:number|null|undefined):rate is number {
    return typeof rate==='number'&&finite(rate)&&rate>=0&&
        rate<=MAX_PREDICTION_ANGULAR_SPEED;
}
/** Bounded WORLD angular velocity (radians/sec). */
export function validPredictionAngularVelocity(v:PredictionPoint|null|undefined):v is PredictionPoint{
    return !!v&&[v.x,v.y,v.z].every(finite)&&validPredictionAngularSpeed(Math.hypot(v.x,v.y,v.z));
}
/** Shortest observed world-space quaternion delta: after * inverse(before).
 * q and -q represent identical poses. At a half-turn the direction is
 * ambiguous, so leave the vector unavailable (scalar envelope may still
 * be used). Rotations greater than pi between observations are aliased:
 * this is a measured estimate, not a guarantee of actual angular motion.
 */
export function measuredPredictionAngularVelocity(
    before:PredictionQuaternion|null|undefined,
    after:PredictionQuaternion|null|undefined,dt:number,
):PredictionPoint|null{
    if(!before||!after||!finite(dt)||dt<=0)return null;
    const a=[before.x,before.y,before.z,before.w],b=[after.x,after.y,after.z,after.w];
    if(!a.every(finite)||!b.every(finite))return null;
    const an=Math.hypot(...a),bn=Math.hypot(...b);
    if(!finite(an)||!finite(bn)||an<=1e-12||bn<=1e-12)return null;
    const [ax,ay,az,aw]=a.map(v=>v/an),[bx,by,bz,bw]=b.map(v=>v/bn);
    const w=bw*aw+bx*ax+by*ay+bz*az;
    if(Math.abs(w)<=1e-10)return null;
    const sign=w<0?-1:1;
    const x=sign*(aw*bx-bw*ax-by*az+bz*ay),
        y=sign*(aw*by-bw*ay-bz*ax+bx*az),
        z=sign*(aw*bz-bw*az-bx*ay+by*ax);
    const length=Math.hypot(x,y,z);
    if(length===0)return {x:0,y:0,z:0};
    const rate=2*Math.atan2(length,Math.abs(w))/dt;
    if(!validPredictionAngularSpeed(rate))return null;
    const result={x:x/length*rate,y:y/length*rate,z:z/length*rate};
    // Rounding of a unit axis at the exact cap must not reject a valid rate.
    const magnitude=Math.hypot(result.x,result.y,result.z);
    if(magnitude>MAX_PREDICTION_ANGULAR_SPEED&&magnitude<=MAX_PREDICTION_ANGULAR_SPEED+1e-12){
        const k=(MAX_PREDICTION_ANGULAR_SPEED-1e-12)/magnitude;
        result.x*=k;result.y*=k;result.z*=k;
    }
    return validPredictionAngularVelocity(result)?result:null;
}
/** Measured shortest-path quaternion angle / frame seconds.
 * Negated quaternions represent the same orientation. Reject invalid
 * measurements; no Cocos Engine quaternion API is needed here. */
export function measuredPredictionAngularSpeed(
    before:PredictionQuaternion|null|undefined,
    after:PredictionQuaternion|null|undefined,dt:number,
):number|null{
    if(!before||!after||!finite(dt)||dt<=0)return null;
    const a=[before.x,before.y,before.z,before.w],
        b=[after.x,after.y,after.z,after.w];
    if(!a.every(finite)||!b.every(finite))return null;
    const an=Math.hypot(...a),bn=Math.hypot(...b);
    if(an<=1e-12||bn<=1e-12)return null;
    const cosine=Math.min(1,Math.max(0,Math.abs(
        (a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3])/(an*bn))));
    const rate=2*Math.acos(cosine)/dt;
    return validPredictionAngularSpeed(rate)?rate:null;
}
/** Constant-acceleration relative endpoint transform; callers must inflate
 * narrowphase radius by the quadratic chord-deviation bound to avoid
 * missing collisions BETWEEN these linearized endpoints. */
export function relativeAcceleratedPredictionSegment(
    start:PredictionPoint,end:PredictionPoint,
    velocity:PredictionPoint,acceleration:PredictionPoint,
    seconds:number,from:number,to:number,
):{start:PredictionPoint;end:PredictionPoint;maxChordError:number}{
    if(!validPredictionVelocity(velocity)||!validPredictionAcceleration(acceleration)||
       !validPredictionSeconds(seconds)||!finite(from)||!finite(to)||
       from<0||from>to||to>1)
        throw Error('Invalid accelerated proximity prediction.');
    const translate=(p:PredictionPoint,t:number):PredictionPoint=>{
        const time=seconds*t;
        return {x:p.x-velocity.x*time-.5*acceleration.x*time*time,
            y:p.y-velocity.y*time-.5*acceleration.y*time*time,
            z:p.z-velocity.z*time-.5*acceleration.z*time*time};
    };
    const segmentSeconds=seconds*(to-from);
    return {start:translate(start,from),end:translate(end,to),
        maxChordError:Math.hypot(acceleration.x,acceleration.y,acceleration.z)*
            segmentSeconds*segmentSeconds/8};
}

/** A quadratic center trajectory enclosed by four inflated chords. The
 * maximum deviation from a chord over time h is |a| h² / 8.
 * No time synchronization with the follower is implied. */
export function accelerationEnvelopeChords(position:PredictionPoint,velocity:PredictionPoint,
    acceleration:PredictionPoint,seconds:number):{a:PredictionPoint;b:PredictionPoint;error:number}[]{
    if(!position||![position.x,position.y,position.z].every(finite)||
        !validPredictionVelocity(velocity)||!validPredictionAcceleration(acceleration)||
        !validPredictionSeconds(seconds))throw Error('Invalid acceleration envelope.');
    const at=(t:number):PredictionPoint=>({
        x:position.x+velocity.x*t+.5*acceleration.x*t*t,
        y:position.y+velocity.y*t+.5*acceleration.y*t*t,
        z:position.z+velocity.z*t+.5*acceleration.z*t*t,
    });
    const step=seconds/4,error=predictionMagnitude(acceleration)*step*step/8;
    const chords:{a:PredictionPoint;b:PredictionPoint;error:number}[]=[];
    let a=at(0);
    for(let i=1;i<=4;i++){
        const b=at(i*step);
        if(![b.x,b.y,b.z].every(finite))throw Error('Invalid acceleration envelope position.');
        chords.push({a,b,error});a=b;
    }
    return chords;
}
