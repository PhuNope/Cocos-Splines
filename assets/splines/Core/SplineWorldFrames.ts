import { Vec3 } from 'cc';
import { SplineContainer } from './SplineContainer';
import { buildStableFrames, FrameInput, StableFrame, FrameVec3, interpolateStableFrame } from './SplineStableFrames';
import {NoiseField,compileNoiseField,hasNoiseDisplacement,sampleNoiseLayers} from './SplineNoiseMath';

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

/** Displace stable World frames in the original frame basis, then rebuild
 * their orientation from the displaced sampled centerline. The original
 * normalized spline progress survives cropping; closed noise is periodic
 * even when only a portion of a closed spline is rendered.
 * This is sampled geometry, not an exact deformed spline evaluator. */
export function displaceNoiseWorldFrames(frames:StableFrame[],field:NoiseField,sourceClosed:boolean,fullClosed:boolean):StableFrame[]{
    const effective=compileNoiseField(field);
    if(!hasNoiseDisplacement(effective))return frames;
    const last=frames.length-1;
    if(last<1||last>MAX_WORLD_FRAME_STEPS||(fullClosed&&(!sourceClosed||last<3)))
        throw Error('Spline Noise requires a valid sampled path.');
    const sub=(a:FrameVec3,b:FrameVec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
    const add=(a:FrameVec3,b:FrameVec3)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
    const mag=(a:FrameVec3)=>Math.hypot(a.x,a.y,a.z);
    const unit=(a:FrameVec3):FrameVec3=>{
        const length=mag(a);
        if(!Number.isFinite(length)||length<=1e-9)throw Error('Spline Noise produced a degenerate sampled segment.');
        return {x:a.x/length,y:a.y/length,z:a.z/length};
    };
    if(fullClosed&&mag(sub(frames[last].position,frames[0].position))>1e-4)
        throw Error('Spline Noise requires coincident closed endpoints.');
    let changed=false;
    const positions=frames.map((f,i)=>{
        if(!Number.isFinite(f.t)||f.t<0||f.t>1||(i>0&&f.t<=frames[i-1].t))
            throw Error('Invalid Spline Noise sample progress.');
        const n=sampleNoiseLayers(effective.layers,f.t,effective.seed,sourceClosed);
        const pos={x:f.position.x+f.right.x*n.x+f.up.x*n.y+f.tangent.x*n.z,
            y:f.position.y+f.right.y*n.x+f.up.y*n.y+f.tangent.y*n.z,
            z:f.position.z+f.right.z*n.x+f.up.z*n.y+f.tangent.z*n.z};
        if(![pos.x,pos.y,pos.z].every(Number.isFinite))throw Error('Nonfinite Spline Noise position.');
        changed=changed||pos.x!==f.position.x||pos.y!==f.position.y||pos.z!==f.position.z;
        return pos;
    });
    if(!changed)return frames;
    if(fullClosed)positions[last]={...positions[0]};
    const directions=positions.slice(1).map((p,i)=>unit(sub(p,positions[i])));
    const inputs=frames.map((f,i)=>{
        const index=fullClosed&&i===last?0:i;
        const before=index>0?directions[index-1]:fullClosed?directions[last-1]:directions[0];
        const after=index<last?directions[index]:directions[last-1];
        const blend=add(before,after);
        return {t:f.t,position:positions[i],tangent:mag(blend)>1e-9?unit(blend):after,up:frames[index].up};
    });
    const result=buildStableFrames(inputs,fullClosed);
    if(fullClosed){
        const first=result[0];
        result[last]={...result[last],position:{...first.position},tangent:{...first.tangent},right:{...first.right},up:{...first.up}};
    }
    return result;
}

/** Arc-distance lookup on already displaced sampled frames. Position follows
 * the sampled polyline, orientation interpolates its stable frame field.
 * No source-spline evaluation or resampling per deformed vertex. */
export function createSampledWorldArc(frames:StableFrame[]):{length:number;atFraction:(u:number)=>StableFrame}{
    if(frames.length<2||frames.length>MAX_WORLD_FRAME_STEPS+1)
        throw Error('Sampled World arc requires a bounded frame array.');
    const distances=[0];
    for(let i=1;i<frames.length;i++){
        const a=frames[i-1],b=frames[i];
        const delta=Math.hypot(b.position.x-a.position.x,b.position.y-a.position.y,b.position.z-a.position.z);
        const distance=distances[i-1]+delta;
        if(!Number.isFinite(distance)||delta<=1e-9||distance<=distances[i-1]||
           !Number.isFinite(a.t)||!Number.isFinite(b.t)||b.t<=a.t)
            throw Error('Invalid sampled World arc segment.');
        distances.push(distance);
    }
    const length=distances[distances.length-1];
    const atFraction=(u:number):StableFrame=>{
        if(!Number.isFinite(u))throw Error('Invalid sampled World arc fraction.');
        if(u<=0)return interpolateStableFrame(frames,frames[0].t);
        if(u>=1)return interpolateStableFrame(frames,frames[frames.length-1].t);
        const distance=u*length;
        let lo=0,hi=distances.length-1;
        while(lo+1<hi){const mid=(lo+hi)>>1;if(distances[mid]<=distance)lo=mid;else hi=mid;}
        const f=(distance-distances[lo])/(distances[hi]-distances[lo]);
        const t=frames[lo].t+(frames[hi].t-frames[lo].t)*f;
        return interpolateStableFrame(frames,t);
    };
    return {length,atFraction};
}

/** Shared opt-in selected-range noise arc for mesh deformation consumers.
 * Null means use the legacy exact source evaluator and distance contract. */
export function createNoiseSampledWorldArc(source:SplineContainer,begin:number,end:number,
    field:NoiseField|null):ReturnType<typeof createSampledWorldArc>|null{
    if(!field||!hasNoiseDisplacement(field))return null;
    if(!Number.isFinite(begin)||!Number.isFinite(end)||begin<0||end>1||end<=begin)
        throw Error('Invalid Spline Noise range.');
    const segmentCount=Number.isFinite(source.segmentCount)?source.segmentCount:4;
    const steps=Math.min(MAX_WORLD_FRAME_STEPS,Math.max(192,segmentCount*48));
    const frames=createWorldFrameField(source,begin,end,Math.max(3,Math.ceil(steps*(end-begin)))).frames;
    const displaced=displaceNoiseWorldFrames(frames,field,source.closed,source.closed&&begin===0&&end===1);
    return displaced===frames?null:createSampledWorldArc(displaced);
}
