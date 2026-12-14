// Frozen test-only Q1d baseline: afc714a11854d3f0a64491f23a2ce0dc6bdfe9e3.
// Only import paths changed; never use this solver in runtime or distribution.
/** Bounded rotating rigid-shape narrowphase, independent of Creator.
 * Sphere center follows one linear world segment. Obstacle follows a known
 * constant world angular velocity about a translating pivot, with optional
 * constant translational acceleration. No scale/shear changes.
 * The result brackets the earliest not-excluded contact, NOT an exact TOI
 * solver. Unresolved intervals must not be interpreted as clearance.
 */
import {ProximityVec3,ProximityObb,ProximityCapsule,validProximityObb,validProximityCapsule} from '../../assets/splines/Core/SplineProximityShapes';
import {validPredictionVelocity,validPredictionAcceleration,validPredictionSeconds,MAX_PREDICTION_ANGULAR_SPEED} from '../../assets/splines/Core/SplineProximityPrediction';

import {boundedSphereMeshContact,type ProximityTriangleMesh,type ProximityMeshSweepMetrics} from '../../assets/splines/Core/SplineProximityMesh';
export type RotatingProximityShape={kind:'obb';box:ProximityObb}|{kind:'capsule';capsule:ProximityCapsule}|
    {kind:'mesh';mesh:ProximityTriangleMesh};
export interface RotatingProximityMotion {
    pivot:ProximityVec3;
    velocity:ProximityVec3;
    angularVelocity:ProximityVec3; // WORLD radians/sec, axis times rate
    acceleration?:ProximityVec3;
    seconds:number;
}
export interface RotatingProximityOptions {
    fractionTolerance?:number;
    maxIntervals?:number;
    /** Shared node + triangle consideration budget for rotating mesh. */
    maxMeshWork?:number;
    meshMetrics?:ProximityMeshSweepMetrics;
    /** Actual node + triangle considerations (including culled triangles). */
    meshWorkMetrics?:{work:number};
    /** Absolute time window in the full motion horizon; returned fractions are local. */
    fromFraction?:number;
    toFraction?:number;
}
export type RotatingProximityResult =
    {status:'clear';intervals:number} |
    {status:'contact'|'uncertain';lower:number;upper:number;witness:number|null;intervals:number;reason:'sample'|'tolerance'|'budget'};

const LIMIT=1e5, ZERO={x:0,y:0,z:0};
const bounded=(p:ProximityVec3|null|undefined):p is ProximityVec3=>!!p&&
    [p.x,p.y,p.z].every(v=>Number.isFinite(v)&&Math.abs(v)<=LIMIT);
const sub=(a:ProximityVec3,b:ProximityVec3):ProximityVec3=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const add=(a:ProximityVec3,b:ProximityVec3):ProximityVec3=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const mul=(a:ProximityVec3,k:number):ProximityVec3=>({x:a.x*k,y:a.y*k,z:a.z*k});
const dot=(a:ProximityVec3,b:ProximityVec3)=>a.x*b.x+a.y*b.y+a.z*b.z;
const norm=(a:ProximityVec3)=>Math.hypot(a.x,a.y,a.z);
const cross=(a:ProximityVec3,b:ProximityVec3):ProximityVec3=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));

/** Search left-first using a midpoint distance and a Lipschitz bound:
 * relative linear speed + max acceleration speed + angular speed times
 * maximum distance of the obstacle from its pivot. This bounds the change
 * of distance to the entire solid, not only the sampled surface.
 * Small positive numerical padding protects ordinary bounded inputs; this
 * is not a formally outward-rounded floating-point certificate.
 */
export function sweepRotatingProximity(
    start:ProximityVec3,end:ProximityVec3,radius:number,shape:RotatingProximityShape,
    motion:RotatingProximityMotion,options:RotatingProximityOptions={},
):RotatingProximityResult {
    const tolerance=options.fractionTolerance??1e-4,maxIntervals=options.maxIntervals??4096;
    const from=options.fromFraction??0,to=options.toFraction??1,maxMeshWork=options.maxMeshWork??32768;
    if(!bounded(start)||!bounded(end)||!Number.isFinite(radius)||radius<=0||radius>200||
        !motion||!bounded(motion.pivot)||!validPredictionVelocity(motion.velocity)||
        !bounded(motion.angularVelocity)||norm(motion.angularVelocity)>MAX_PREDICTION_ANGULAR_SPEED||
        !validPredictionSeconds(motion.seconds)||motion.acceleration!==undefined&&!validPredictionAcceleration(motion.acceleration)||
        !Number.isFinite(from)||!Number.isFinite(to)||from<0||to>1||from>to||
        !Number.isFinite(tolerance)||tolerance<1e-6||tolerance>0.1||
        !Number.isInteger(maxIntervals)||maxIntervals<1||maxIntervals>65536||
        !Number.isInteger(maxMeshWork)||maxMeshWork<1||maxMeshWork>1048576)
        throw Error('Invalid rotating proximity motion or search budget.');
    let orbit:number,distance:((p:ProximityVec3)=>number)|null=null,mesh:ProximityTriangleMesh|null=null;
    // Work in initial pivot-relative coordinates to reduce cancellation.
    if(shape?.kind==='obb'&&validProximityObb(shape.box)&&bounded(shape.box.center)&&bounded(shape.box.half)){
        const b=shape.box,center=sub(b.center,motion.pivot),h=b.half;
        orbit=norm(center)+norm(h)*(1+1e-7);
        distance=p=>{
            const d=sub(p,center);
            return Math.hypot(
                Math.max(0,Math.abs(dot(d,b.axes[0]))-h.x),
                Math.max(0,Math.abs(dot(d,b.axes[1]))-h.y),
                Math.max(0,Math.abs(dot(d,b.axes[2]))-h.z));
        };
    }else if(shape?.kind==='capsule'&&validProximityCapsule(shape.capsule)&&bounded(shape.capsule.a)&&bounded(shape.capsule.b)){
        const c=shape.capsule,a=sub(c.a,motion.pivot),b=sub(c.b,motion.pivot),ab=sub(b,a),length2=dot(ab,ab);
        orbit=Math.max(norm(a),norm(b)); // spherical caps are rotationally invariant
        distance=p=>{
            const ap=sub(p,a),u=length2>0?clamp(dot(ap,ab)/length2,0,1):0;
            return Math.max(0,norm(sub(ap,mul(ab,u)))-c.radius);
        };
    }else if(shape?.kind==='mesh'&&shape.mesh?.root&&Object.isFrozen(shape.mesh)&&
        Object.isFrozen(shape.mesh.root)&&Number.isInteger(shape.mesh.triangleCount)&&
        shape.mesh.triangleCount>=1&&shape.mesh.triangleCount<=16384&&
        bounded(shape.mesh.bounds?.min)&&bounded(shape.mesh.bounds?.max)){
        mesh=shape.mesh;
        const lo=sub(mesh.bounds.min,motion.pivot),hi=sub(mesh.bounds.max,motion.pivot);
        orbit=Math.hypot(Math.max(Math.abs(lo.x),Math.abs(hi.x)),
            Math.max(Math.abs(lo.y),Math.abs(hi.y)),Math.max(Math.abs(lo.z),Math.abs(hi.z)));
    }else throw Error('Invalid rotating proximity shape.');
    const startTime=motion.seconds*from,dt=motion.seconds*(to-from),
        acc=motion.acceleration??ZERO,omega=norm(motion.angularVelocity),
        axis=omega>0?mul(motion.angularVelocity,1/omega):ZERO;
    const relativeStart=sub(sub(sub(start,motion.pivot),mul(motion.velocity,startTime)),mul(acc,.5*startTime*startTime)),
        linear=sub(sub(end,start),mul(add(motion.velocity,mul(acc,startTime)),dt)),
        quadratic=mul(acc,-.5*dt*dt);
    // Lipschitz constant per normalized fraction, including remote-pivot orbit.
    const speed=norm(linear)+2*norm(quadratic)+omega*dt*orbit;
    // Orthonormal validation admits small basis error. Inflate clearance
    // tests accordingly, rather than treating numerically near contact as clear.
    const padding=1e-7*(1+norm(relativeStart)+norm(linear)+norm(quadratic)+orbit+radius);
    const localAt=(t:number)=>{
        const p=add(add(relativeStart,mul(linear,t)),mul(quadratic,t*t));
        if(omega===0||motion.seconds===0)return p;
        const angle=-omega*(startTime+dt*t),c=Math.cos(angle),s=Math.sin(angle);
        return add(add(mul(p,c),mul(cross(axis,p),s)),mul(axis,dot(axis,p)*(1-c)));
    };
    let intervals=0;
    if(mesh){
        // Inverse rigid transform into the original WORLD BVH. The
        // distance-to-surface Lipschitz bound is identical to the solid case.
        // Prune only if the inflated midpoint sphere misses ALL triangles.
        const budget={remaining:maxMeshWork,triangleTests:0,visitedNodes:0};
        const query=(t:number,r:number)=>boundedSphereMeshContact(add(localAt(t),motion.pivot),mesh!,r,budget);
        const finish=(result:RotatingProximityResult)=>{
            if(options.meshWorkMetrics)options.meshWorkMetrics.work+=maxMeshWork-budget.remaining;
            if(options.meshMetrics){
                options.meshMetrics.triangleTests+=budget.triangleTests;
                options.meshMetrics.visitedNodes+=budget.visitedNodes;
            }
            return result;
        };
        const unresolved=(lo:number,hi:number,reason:'budget'|'tolerance')=>
            finish({status:'uncertain',lower:lo,upper:hi,witness:null,intervals,reason});
        const witnessRadius=radius-padding;
        if(witnessRadius>0){
            const first=query(0,witnessRadius);
            if(first==='contact')return finish({status:'contact',lower:0,upper:0,witness:0,intervals,reason:'sample'});
            if(first==='uncertain')return unresolved(0,1,'budget');
        }
        const stack=[{lo:0,hi:1}];
        while(stack.length){
            const {lo,hi}=stack.pop()!;
            if(intervals>=maxIntervals)return unresolved(lo,hi,'budget');
            intervals++;
            const mid=(lo+hi)/2;
            const possible=query(mid,radius+speed*(hi-lo)/2+padding);
            if(possible==='clear')continue;
            if(possible==='uncertain')return unresolved(lo,hi,'budget');
            if(hi-lo<=tolerance){
                if(witnessRadius>0){
                    for(const t of [lo,mid,hi]){
                        const hit=query(t,witnessRadius);
                        if(hit==='contact')return finish({status:'contact',lower:lo,upper:hi,witness:t,intervals,reason:'sample'});
                        if(hit==='uncertain')return unresolved(lo,hi,'budget');
                    }
                }
                return unresolved(lo,hi,'tolerance');
            }
            stack.push({lo:mid,hi},{lo,hi:mid});
        }
        return finish({status:'clear',intervals});
    }
    const gap=(t:number)=>distance!(localAt(t))-radius;
    const first=gap(0);
    if(first<=-padding)return {status:'contact',lower:0,upper:0,witness:0,intervals,reason:'sample'};
    type Interval={lo:number;hi:number;left:number;right:number};
    const stack:Interval[]=[{lo:0,hi:1,left:first,right:gap(1)}];
    while(stack.length){
        const {lo,hi,left,right}=stack.pop()!;
        if(intervals>=maxIntervals)return {status:'uncertain',lower:lo,upper:hi,witness:null,intervals,reason:'budget'};
        intervals++;
        const mid=(lo+hi)/2,middle=gap(mid);
        if(middle>speed*(hi-lo)/2+padding)continue;
        // An interior sample with margin is evidence of overlap. A near-zero
        // grazing sample is deliberately uncertain rather than a proven hit.
        if(left<=-padding)return {status:'contact',lower:lo,upper:lo,witness:lo,intervals,reason:'sample'};
        if(hi-lo<=tolerance){
            const witness=middle<=-padding?mid:right<=-padding?hi:null;
            return {status:witness===null?'uncertain':'contact',lower:lo,upper:hi,witness,intervals,reason:witness===null?'tolerance':'sample'};
        }
        stack.push({lo:mid,hi,left:middle,right},{lo,hi:mid,left,right:middle});
    }
    return {status:'clear',intervals};
}
