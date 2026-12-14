/** Q2g4a: detached runtime proposal for the two explicit pose writes.
 * A proposed duration and equal phase split are coordination inputs,
 * NOT measured native interpolation, spline travel or physical timing.
 * No registry mutation, admission, or commit. */
import {compilePositionThenRotation,primitiveEnclosure,sameFrozenGeometryValues,translateProximityPrimitive,
    type PrimitiveWorldPose,type ProximityPrimitive,type PrimitivePoseMotionSegment} from './SplineProximityShapes';
import {sweepMovingPrimitivePair} from './SplineMovingPrimitivePair';
export interface MovingRuntimePhase extends PrimitivePoseMotionSegment{
    readonly kind:'translation'|'rotation';
    readonly seconds:number;
}
export interface MovingRuntimeProposal{
    readonly model:'position-then-rotation';
    readonly seconds:number;
    readonly modelAllowance:number;
    readonly gap:number;
    readonly phases:readonly MovingRuntimePhase[];
}
function values(shape:ProximityPrimitive):number[]{
    const p=(v:{x:number;y:number;z:number})=>[v.x,v.y,v.z];
    if(shape.kind==='sphere')return [0,...p(shape.center),shape.radius];
    if(shape.kind==='capsule')return [1,...p(shape.capsule.a),...p(shape.capsule.b),shape.capsule.radius];
    const b=shape.box;
    return [2,...p(b.center),...p(b.half),...b.axes.flatMap(p)];
}
/** Strict same-snapshot test. Do not spend unaccounted tolerance or
 * silently substitute a bounding sphere for an explicit native shape. */
export function sameMovingPrimitiveSnapshot(a:ProximityPrimitive,b:ProximityPrimitive):boolean{
    try{primitiveEnclosure(a);primitiveEnclosure(b);return sameFrozenGeometryValues(values(a),values(b));}
    catch{return false;}
}
function frozenShape(shape:ProximityPrimitive):ProximityPrimitive{
    if(shape.kind==='sphere')Object.freeze(shape.center);
    else if(shape.kind==='capsule'){
        Object.freeze(shape.capsule.a);Object.freeze(shape.capsule.b);Object.freeze(shape.capsule);
    }else{
        Object.freeze(shape.box.center);Object.freeze(shape.box.half);
        shape.box.axes.forEach(v=>Object.freeze(v));Object.freeze(shape.box.axes);Object.freeze(shape.box);
    }
    return Object.freeze(shape);
}
export function compileMovingRuntimeProposal(shape:ProximityPrimitive,source:PrimitiveWorldPose,
    destination:PrimitiveWorldPose,seconds:number,safetyGap:number,modelAllowance:number):MovingRuntimeProposal{
    if(!Number.isFinite(seconds)||seconds<=0||seconds>1||seconds/2===0||
        !Number.isFinite(safetyGap)||safetyGap<0||safetyGap>100||
        !Number.isFinite(modelAllowance)||modelAllowance<=0||modelAllowance>100)
        throw Error('Invalid moving runtime proposal settings.');
    const gap=(safetyGap+modelAllowance)*(1+1e-12)+1e-8;
    if(!Number.isFinite(gap)||gap>100)throw Error('Invalid moving runtime proposal gap.');
    const plan=compilePositionThenRotation(shape,source,destination);
    // Keep the original exact start snapshot, and derive the phase seam
    // from the actual first translation (not a second quaternion rebase).
    const first=plan.segments[0],d=first.motion.displacement,p=first.motion.pivot;
    const seam=Object.freeze({x:p.x+d.x,y:p.y+d.y,z:p.z+d.z});
    const shapes=[frozenShape(translateProximityPrimitive(shape,{x:0,y:0,z:0})),
        frozenShape(translateProximityPrimitive(shape,d))];
    const phases=plan.segments.map((s,i)=>{
        const motion=i===0?s.motion:Object.freeze({...s.motion,pivot:seam});
        const snapshot=shapes[i];
        sweepMovingPrimitivePair(snapshot,motion,snapshot,motion,gap,{maxIntervals:0});
        return Object.freeze({...s,shape:snapshot,motion,kind:i===0?'translation' as const:'rotation' as const,seconds:seconds/2});
    });
    return Object.freeze({model:'position-then-rotation',seconds,modelAllowance,gap,
        phases:Object.freeze(phases)});
}
