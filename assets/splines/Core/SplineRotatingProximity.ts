/** Bounded rotating rigid-shape narrowphase, independent of Creator.
 * Sphere center follows one linear world segment. Obstacle follows a known
 * constant world angular velocity about a translating pivot, with optional
 * constant translational acceleration. No scale/shear changes.
 * The result brackets the earliest not-excluded contact, NOT an exact TOI
 * solver. Unresolved intervals must not be interpreted as clearance.
 */
import {ProximityVec3,ProximityObb,ProximityCapsule,validProximityObb,validProximityCapsule} from './SplineProximityShapes';
import {validPredictionVelocity,validPredictionAcceleration,validPredictionSeconds,MAX_PREDICTION_ANGULAR_SPEED} from './SplineProximityPrediction';

import {boundedSphereMeshContact,type ProximityTriangleMesh,type ProximityMeshSweepMetrics} from './SplineProximityMesh';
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
 * interval-local relative translation + maximum rotational chord displacement
 * about the known axis. This bounds the change of distance to the entire
 * solid, not only the sampled surface.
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
    const omega=norm(motion.angularVelocity);
    // Scale before normalizing: 1/omega may overflow and a subnormal
    // rounded magnitude can distort the direction.
    const w=motion.angularVelocity,scale=Math.max(Math.abs(w.x),Math.abs(w.y),Math.abs(w.z));
    const scaled=scale>0?{x:w.x/scale,y:w.y/scale,z:w.z/scale}:ZERO;
    const scaledNorm=norm(scaled),axis=scaledNorm>0?mul(scaled,1/scaledNorm):ZERO;
    const radial=(p:ProximityVec3)=>norm(cross(axis,p));
    let orbit:number,axisOrbit:number,distance:((p:ProximityVec3)=>number)|null=null,mesh:ProximityTriangleMesh|null=null;
    // Work in initial pivot-relative coordinates to reduce cancellation.
    if(shape?.kind==='obb'&&validProximityObb(shape.box)&&bounded(shape.box.center)&&bounded(shape.box.half)){
        const b=shape.box,center=sub(b.center,motion.pivot),h=b.half;
        orbit=norm(center)+norm(h)*(1+1e-7);
        // The perpendicular distance is convex, so its maximum over
        // the box occurs at a corner. Retain full orbit for numeric padding.
        axisOrbit=0;
        for(const x of [-h.x,h.x])for(const y of [-h.y,h.y])for(const z of [-h.z,h.z]){
            const corner=add(add(add(center,mul(b.axes[0],x)),mul(b.axes[1],y)),mul(b.axes[2],z));
            axisOrbit=Math.max(axisOrbit,radial(corner));
        }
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
        axisOrbit=Math.max(radial(a),radial(b));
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
        // AABB corners bound every triangle in the original immutable BVH.
        axisOrbit=0;
        for(const x of [lo.x,hi.x])for(const y of [lo.y,hi.y])for(const z of [lo.z,hi.z])
            axisOrbit=Math.max(axisOrbit,radial({x,y,z}));
    }else throw Error('Invalid rotating proximity shape.');
    const startTime=motion.seconds*from,dt=motion.seconds*(to-from),
        acc=motion.acceleration??ZERO;
    const relativeStart=sub(sub(sub(start,motion.pivot),mul(motion.velocity,startTime)),mul(acc,.5*startTime*startTime)),
        linear=sub(sub(end,start),mul(add(motion.velocity,mul(acc,startTime)),dt)),
        quadratic=mul(acc,-.5*dt*dt);
    // For t=mid+s, relative translation differs by
    // (linear+2*quadratic*mid)*s + quadratic*s*s.
    // Rotation displacement is 2*r*sin(angle/2), maximized at pi
    // even if the interval spans multiple turns (never just endpoint angle).
    // The small radial allowance covers axis/basis and corner rounding;
    // full orbit remains in the existing numerical padding below.
    const radialBound=axisOrbit+1e-7*(1+orbit),quadraticNorm=norm(quadratic);
    const displacement=(mid:number,half:number)=>{
        const translation=norm(add(linear,mul(quadratic,2*mid)))*half+quadraticNorm*half*half;
        const rotation=2*radialBound*Math.sin(Math.min(Math.PI/2,omega*dt*half/2));
        return translation+rotation;
    };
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
        // distance-to-surface displacement bound is identical to the solid case.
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
            const possible=query(mid,radius+displacement(mid,(hi-lo)/2)+padding);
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
        if(middle>displacement(mid,(hi-lo)/2)+padding)continue;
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
