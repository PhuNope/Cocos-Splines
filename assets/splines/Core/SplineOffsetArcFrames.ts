import {Vec3,Quat} from 'cc';
import type {SplineContainer} from './SplineContainer';
import {buildOffsetArcLUT,type OffsetArcLUT} from './SplineTraversal';
import type {ModifierValues} from './SplineModifierMath';

interface Frame {position:Vec3;rotation:Quat}
interface FrameCache {key:string;steps:number;frames:Frame[]}
const cache=new WeakMap<SplineContainer,FrameCache>();

/** Identity and all authored geometry/World transform inputs used by
 * the original offset sampler. One bounded frame table per live spline. */
export function offsetFrameKey(s:SplineContainer):string{
    const m=s.node.worldMatrix,q=s.node.worldRotation;
    return JSON.stringify([s.getRevision(),s.length,
        m?.m00,m?.m01,m?.m02,m?.m04,m?.m05,m?.m06,m?.m08,m?.m09,m?.m10,m?.m12,m?.m13,m?.m14,
        q?.x,q?.y,q?.z,q?.w]);
}
function framesFor(s:SplineContainer,key:string,steps:number):readonly Frame[]{
    const cached=cache.get(s);
    if(cached?.key===key&&cached.steps===steps)return cached.frames;
    const frames:Frame[]=[];
    for(let i=0;i<=steps;i++){
        const p=i/steps,position=s.evaluateWorldPosition(p),
            rotation=Quat.multiply(new Quat(),s.node.worldRotation,s.evaluateRotation(p));
        frames.push({position:new Vec3(position.x,position.y,position.z),rotation});
    }
    cache.set(s,{key,steps,frames});return frames;
}
/** Rebuild the exact same sampled polyline for arbitrary current offsets.
 * Shared geometry stays private; each call owns its scratch and result LUT.
 * The modifier callback is sampled at the original normalized progress. */
export function buildSharedOffsetArc(s:SplineContainer,key:string,steps:number,
    local:Readonly<Vec3>,laneX:number,world:Readonly<Vec3>,
    modifier?:(progress:number)=>ModifierValues):OffsetArcLUT{
    if(!Number.isInteger(steps)||steps<2||steps>2048)throw Error('Invalid shared offset arc sample count.');
    const frames=framesFor(s,key,steps);
    const point=new Vec3(),delta=new Vec3();
    let i=0;
    return buildOffsetArcLUT(p=>{
        const f=frames[i++],m=modifier?.(p);
        delta.x=local.x+laneX+(m?.offset.x||0);
        delta.y=local.y+(m?.offset.y||0);
        delta.z=local.z+(m?.offset.z||0);
        Vec3.transformQuat(delta,delta,f.rotation);
        point.x=f.position.x+delta.x+world.x;
        point.y=f.position.y+delta.y+world.y;
        point.z=f.position.z+delta.z+world.z;
        return point;
    },steps);
}
