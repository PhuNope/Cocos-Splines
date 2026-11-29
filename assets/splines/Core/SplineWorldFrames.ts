import { Vec3 } from 'cc';
import { SplineContainer } from './SplineContainer';
import { buildStableFrames, FrameInput, StableFrame, interpolateStableFrame } from './SplineStableFrames';

export const MAX_WORLD_FRAME_STEPS=2048;
/** World-space frame field shared by mesh generating components. Handles
 * non-uniform SplineContainer transforms via transforming vector endpoints,
 * rather than relying only on a rotation quaternion.
 */
export function createWorldFrameField(source:SplineContainer,begin=0,end=1,steps=128):{
    frames:StableFrame[];
    at:(t:number)=>StableFrame;
}{
    const inputs:FrameInput[]=[];
    const count=Math.max(1,Math.min(MAX_WORLD_FRAME_STEPS,Math.floor(steps)));
    const delta=Math.min(0.0005,Math.max(0.00001,(end-begin)/Math.max(32,count*4)));
    const combined=typeof source.evaluateLocalFrame==='function';
    const localPosition=new Vec3(),localTangent=new Vec3(),localUpHint=new Vec3();
    const center=new Vec3(),tip=new Vec3(),tangentScratch=new Vec3(),upScratch=new Vec3();
    const plain=(v:Vec3)=>({x:v.x,y:v.y,z:v.z});
    const sample=(t:number):FrameInput=>{
        if(combined)source.evaluateLocalFrame(t,true,localPosition,localTangent,localUpHint);
        const position=combined?Vec3.transformMat4(center,localPosition,source.node.worldMatrix):source.evaluateWorldPosition(t);
        // Sample the derivative in world space; valid for arbitrary node scale.
        const ta=Math.max(0,t-delta),tb=Math.min(1,t+delta);
        const before=source.evaluateWorldPosition(ta),after=source.evaluateWorldPosition(tb);
        const tangent=Vec3.subtract(tangentScratch,after,before);
        const hasLocalPosition=typeof source.evaluatePosition==='function';
        if(tangent.lengthSqr()<1e-12){
            const dir=combined?localTangent:source.evaluateTangent(t);
            if(combined||hasLocalPosition){
                const p=combined?localPosition:source.evaluatePosition(t);
                Vec3.transformMat4(tip,Vec3.add(tip,p,dir),source.node.worldMatrix);
                Vec3.subtract(tangent,tip,position);
            }else Vec3.transformQuat(tangent,dir,source.node.worldRotation);
        }
        Vec3.normalize(tangent,tangent);
        const localUp=combined?localUpHint:source.evaluateUp(t),up=upScratch;
        if(combined||hasLocalPosition){
            const p=combined?localPosition:source.evaluatePosition(t);
            Vec3.transformMat4(tip,Vec3.add(tip,p,localUp),source.node.worldMatrix);
            Vec3.subtract(up,tip,position);
        }else Vec3.transformQuat(up,localUp,source.node.worldRotation);
        return {t,position:plain(position),tangent:plain(tangent),up:plain(up)};
    };
    for(let i=0;i<=count;i++)inputs.push(sample(begin+(end-begin)*i/count));
    const frames=buildStableFrames(inputs,!!source.closed&&begin<=1e-9&&end>=1-1e-9);
    const at=(t:number):StableFrame=>{
        const exact=sample(t);
        const frame=interpolateStableFrame(frames,t,exact.tangent);
        return {...frame,position:exact.position};
    };
    return {frames,at};
}
