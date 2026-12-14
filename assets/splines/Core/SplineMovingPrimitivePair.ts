/** Two explicitly moving WORLD primitives (Q2c).
 * Shared normalized fraction, linear pivot paths, fixed WORLD axes and
 * signed angles. No inferred spline pose, acceleration or physics response.
 * Only a conservative cleared prefix; not exact time of impact. */
import {primitiveEnclosure,sweepTranslatedPrimitive,type ProximityPrimitive,
    type ProximityVec3,type PrimitiveRigidMotion,type PrimitiveSweepResult} from './SplineProximityShapes';
import {movingObbIntervalSeparated} from './SplineMovingObbSat';
import {movingCapsuleIntervalSeparated} from './SplineMovingCapsule';
import {movingBoxCapsuleIntervalSeparated} from './SplineMovingBoxCapsule';

const DOMAIN=1e5;
export const MAX_MOVING_PAIR_INTERVALS=256;
const finite=Number.isFinite;
const bounded=(v:ProximityVec3|null|undefined):v is ProximityVec3=>!!v&&
    [v.x,v.y,v.z].every(n=>finite(n)&&Math.abs(n)<=DOMAIN);
const add=(a:ProximityVec3,b:ProximityVec3):ProximityVec3=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const sub=(a:ProximityVec3,b:ProximityVec3):ProximityVec3=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const mul=(a:ProximityVec3,k:number):ProximityVec3=>({x:a.x*k,y:a.y*k,z:a.z*k});
const dot=(a:ProximityVec3,b:ProximityVec3)=>a.x*b.x+a.y*b.y+a.z*b.z;
const cross=(a:ProximityVec3,b:ProximityVec3):ProximityVec3=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const norm=(a:ProximityVec3)=>Math.hypot(a.x,a.y,a.z);
export interface MovingPrimitivePairOptions {
    readonly fractionTolerance?:number;
    readonly maxIntervals?:number;
}
export type MovingPrimitivePairResult =
    {readonly status:'clear';readonly intervals:number;readonly fallbackIntervals:number;readonly translationMethod?:PrimitiveSweepResult['method']} |
    {readonly status:'uncertain';readonly lower:number;readonly upper:number;
        readonly reason:'translation'|'tolerance'|'budget';readonly intervals:number;readonly fallbackIntervals:number;
        readonly translationMethod?:PrimitiveSweepResult['method']};
interface Prepared {
    readonly shape:ProximityPrimitive;
    readonly pivot:ProximityVec3;
    readonly displacement:ProximityVec3;
    readonly axis:ProximityVec3;
    readonly angle:number;
    readonly orbit:number;
}
function prepare(shape:ProximityPrimitive,motion:PrimitiveRigidMotion):Prepared {
    if(!motion||!bounded(motion.pivot)||!bounded(motion.displacement)||!bounded(motion.axis)||
        !finite(motion.angle)||Math.abs(motion.angle)>8*Math.PI)
        throw Error('Invalid moving primitive motion.');
    const axisLength=norm(motion.axis);
    if(Math.abs(axisLength-1)>1e-8)throw Error('Invalid moving primitive axis.');
    const own=primitiveEnclosure(shape);
    if(!bounded(own.center))throw Error('Invalid moving primitive world domain.');
    // A full orbit enclosure, including eccentric pivots. Keep the same
    // supported orbit domain as the existing one-moving primitive sweep.
    const orbit=(own.radius+norm(sub(own.center,motion.pivot)))*(1+1e-7);
    if(!finite(orbit)||orbit<=0||orbit>100)throw Error('Invalid moving primitive orbit radius.');
    return {shape,pivot:{...motion.pivot},displacement:{...motion.displacement},
        axis:mul(motion.axis,1/axisLength),angle:motion.angle,orbit};
}
function anchorAt(p:Prepared,f:number):ProximityVec3{return add(p.pivot,mul(p.displacement,f));}
function at(p:Prepared,orientation:number,position:number):ProximityPrimitive {
    const a=p.angle*orientation,c=Math.cos(a),s=Math.sin(a);
    const rotate=(v:ProximityVec3)=>a===0?{...v}:
        add(add(mul(v,c),mul(cross(p.axis,v),s)),mul(p.axis,dot(p.axis,v)*(1-c)));
    const anchor=anchorAt(p,position);
    const point=(v:ProximityVec3)=>a===0?add(v,mul(p.displacement,position)):
        add(anchor,rotate(sub(v,p.pivot)));
    const shape=p.shape;
    if(shape.kind==='sphere')return {kind:'sphere',center:point(shape.center),radius:shape.radius};
    if(shape.kind==='capsule')return {kind:'capsule',capsule:{a:point(shape.capsule.a),
        b:point(shape.capsule.b),radius:shape.capsule.radius}};
    const b=shape.box;
    return {kind:'obb',box:{center:point(b.center),half:{...b.half},
        axes:[rotate(b.axes[0]),rotate(b.axes[1]),rotate(b.axes[2])]}};
}
/** Fresh detached WORLD pose at the common normalized fraction. */
export function sampleMovingPrimitivePose(shape:ProximityPrimitive,motion:PrimitiveRigidMotion,
    fraction:number):ProximityPrimitive {
    if(!finite(fraction)||fraction<0||fraction>1)throw Error('Invalid moving primitive fraction.');
    return at(prepare(shape,motion),fraction,fraction);
}
function angularPadding(p:Prepared,width:number):number {
    // Maximum chord, not the endpoint chord of a potentially full turn.
    return 2*p.orbit*Math.sin(Math.min(Math.PI/2,Math.abs(p.angle)*width/4));
}
/** Fallback exclusion using the swept union of both enclosing pivot
 * spheres. Compute relative closest approach directly so large combined
 * gaps cannot exceed the legacy sphere kernel's individual radius limit.
 * Near tangency remains unresolved; ordinary floating point, not an
 * interval-arithmetic certificate. */
function pivotSpheresClear(a:Prepared,b:Prepared,lo:number,hi:number,gap:number):boolean {
    const x=sub(anchorAt(a,lo),anchorAt(b,lo)),d=mul(sub(a.displacement,b.displacement),hi-lo);
    const n=dot(d,d),t=n>0?Math.max(0,Math.min(1,-dot(x,d)/n)):0;
    const padding=1e-7*(1+norm(x)+norm(d)+a.orbit+b.orbit+gap);
    return norm(add(x,mul(d,t)))>a.orbit+b.orbit+gap+padding;
}
/** Freeze both orientations at the interval midpoint. The relative pivot
 * translation is linear and the sum of rotation chord bounds covers both
 * primitives. Exclude only if the inflated static sweep is clear, or an
 * enclosing pivot-sphere fallback is clear. Search left-first. A returned
 * uncertain interval never certifies actual overlap or its upper bound.
 * Zero rotation delegates to the existing translation kernel for parity. */
export function sweepMovingPrimitivePair(aShape:ProximityPrimitive,aMotion:PrimitiveRigidMotion,
    bShape:ProximityPrimitive,bMotion:PrimitiveRigidMotion,safetyGap=0,
    options:MovingPrimitivePairOptions={}):MovingPrimitivePairResult {
    const tolerance=options.fractionTolerance??1e-3,cap=options.maxIntervals??MAX_MOVING_PAIR_INTERVALS;
    if(!finite(safetyGap)||safetyGap<0||safetyGap>100||
        !finite(tolerance)||tolerance<1e-6||tolerance>.1||
        !Number.isInteger(cap)||cap<0||cap>MAX_MOVING_PAIR_INTERVALS)
        throw Error('Invalid moving primitive pair budget or gap.');
    const a=prepare(aShape,aMotion),b=prepare(bShape,bMotion);
    let intervals=0,fallbackIntervals=0;
    const uncertain=(lower:number,upper:number,reason:'translation'|'tolerance'|'budget',
        translationMethod?:PrimitiveSweepResult['method']):MovingPrimitivePairResult=>
        Object.freeze({status:'uncertain',lower,upper,reason,intervals,fallbackIntervals,
            ...(translationMethod?{translationMethod}:{})});
    const clear=(translationMethod?:PrimitiveSweepResult['method']):MovingPrimitivePairResult=>
        Object.freeze({status:'clear',intervals,fallbackIntervals,...(translationMethod?{translationMethod}:{})});
    if(cap===0)return uncertain(0,1,'budget');
    const relative=sub(a.displacement,b.displacement);
    if(a.angle===0&&b.angle===0){
        intervals++;
        const r=sweepTranslatedPrimitive(a.shape,relative,b.shape,safetyGap);
        if(r.method==='sphere-fallback')fallbackIntervals++;
        return r.fraction===null?clear(r.method):uncertain(r.fraction,1,'translation',r.method);
    }
    const stack=[{lo:0,hi:1}];
    while(stack.length){
        const {lo,hi}=stack.pop()!;
        if(intervals>=cap)return uncertain(lo,hi,'budget');
        intervals++;
        const width=hi-lo,mid=(lo+hi)/2;
        const padding=angularPadding(a,width)+angularPadding(b,width)+
            1e-7*(1+a.orbit+b.orbit+norm(relative));
        const delta=mul(relative,width);
        // Specialized directional exclusions precede, but never replace,
        // the generic Q2c exclusion/fallback on an inconclusive result.
        const first=at(a,mid,lo),second=at(b,mid,lo);
        if(first.kind==='obb'&&second.kind==='obb'&&movingObbIntervalSeparated(
            {box:first.box,pivot:anchorAt(a,lo),axis:a.axis,halfAngle:Math.abs(a.angle)*width/2},
            {box:second.box,pivot:anchorAt(b,lo),axis:b.axis,halfAngle:Math.abs(b.angle)*width/2},
            delta,safetyGap))continue;
        if(first.kind==='capsule'&&second.kind==='capsule'&&movingCapsuleIntervalSeparated(
            {capsule:first.capsule,pivot:anchorAt(a,lo),axis:a.axis,halfAngle:Math.abs(a.angle)*width/2},
            {capsule:second.capsule,pivot:anchorAt(b,lo),axis:b.axis,halfAngle:Math.abs(b.angle)*width/2},
            delta,safetyGap))continue;
        if(first.kind==='obb'&&second.kind==='capsule'&&movingBoxCapsuleIntervalSeparated(
            {box:first.box,pivot:anchorAt(a,lo),axis:a.axis,halfAngle:Math.abs(a.angle)*width/2},
            {capsule:second.capsule,pivot:anchorAt(b,lo),axis:b.axis,halfAngle:Math.abs(b.angle)*width/2},
            delta,safetyGap))continue;
        if(first.kind==='capsule'&&second.kind==='obb'&&movingBoxCapsuleIntervalSeparated(
            {box:second.box,pivot:anchorAt(b,lo),axis:b.axis,halfAngle:Math.abs(b.angle)*width/2},
            {capsule:first.capsule,pivot:anchorAt(a,lo),axis:a.axis,halfAngle:Math.abs(a.angle)*width/2},
            mul(delta,-1),safetyGap))continue;
        let excluded=false,usedFallback=false;
        if(safetyGap+padding<=100){
            try{
                const r=sweepTranslatedPrimitive(first,delta,second,safetyGap+padding);
                excluded=r.fraction===null;
                usedFallback=r.method==='sphere-fallback';
            }catch{
                usedFallback=true;
                excluded=pivotSpheresClear(a,b,lo,hi,safetyGap);
            }
        }else{
            usedFallback=true;
            excluded=pivotSpheresClear(a,b,lo,hi,safetyGap);
        }
        if(usedFallback)fallbackIntervals++;
        if(excluded)continue;
        if(width<=tolerance)return uncertain(lo,hi,'tolerance');
        stack.push({lo:mid,hi},{lo,hi:mid});
    }
    return clear();
}
