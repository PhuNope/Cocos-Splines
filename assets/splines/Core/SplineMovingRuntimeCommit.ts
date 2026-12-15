/** Explicit owner-major pose writer. The scheduler owns the native I/O,
 * lifecycle guard and post-write reconciliation. No ordinary update uses it. */
import {inspectMovingRuntimeWriteOrder,type MovingRuntimeAdmissionReport,type MovingRuntimeAdmissionRequest} from './SplineMovingRuntimeAdmission';
import {sameMovingPrimitiveSnapshot,type MovingRuntimePhase} from './SplineMovingRuntimeProposal';
import {sampleMovingPrimitivePose} from './SplineMovingPrimitivePair';
import {measureLocalPrimitiveDiscrepancy,primitiveEnclosure,translateProximityPrimitive,type PrimitivePoseQuaternion,type PrimitiveWorldPose,
    type ProximityPrimitive,type ProximityVec3} from './SplineProximityShapes';
import type {FrameQueryBudgetLimits,SplineProximityRegistry} from './SplineProximity';

export interface MovingRuntimeReadback extends PrimitiveWorldPose{
    readonly shape:ProximityPrimitive;
}
export interface MovingRuntimeWriter{
    /** Pure synchronous guard for the caller's exclusive scheduling scope,
     * participant lifecycle, dependencies and unpublished obstacle poses.
     * Must remain meaningful after participant writes, unlike isCurrent(). */
    isContextCurrent():boolean;
    /** Actual native world pose and primitive, never just the command echo. */
    read(owner:object):MovingRuntimeReadback|null;
    writePosition(owner:object,value:ProximityVec3):boolean|void;
    writeRotation(owner:object,value:PrimitivePoseQuaternion):boolean|void;
}
export interface MovingRuntimeCommitOptions{
    readonly maxOccupants?:number;
    readonly maxReadbacks?:number;
}
type CommitPhase='translation'|'rotation';
type PostReadback='expected'|'previous'|'diverged'|'unavailable';
export interface MovingRuntimeCommitReport{
    readonly status:'committed'|'held'|'interrupted';
    readonly reason:string;
    readonly preflight:MovingRuntimeAdmissionReport|null;
    readonly attempted:number;
    readonly verified:number;
    readonly readbacks:number;
    readonly lastStep:Readonly<{owner:object;phase:CommitPhase}>|null;
    readonly postReadback:PostReadback|null;
    /** Every attempted native write requires the caller to reconcile live
     * state before handing control back to the normal runtime. */
    readonly needsReconciliation:boolean;
    readonly nativeCertified:false;
}

const active=new WeakSet<SplineProximityRegistry>();
const zero={x:0,y:0,z:0};
const samePoint=(a:ProximityVec3,b:ProximityVec3)=>a.x===b.x&&a.y===b.y&&a.z===b.z;
function sameRotation(a:PrimitivePoseQuaternion,b:PrimitivePoseQuaternion):boolean{
    return a.x===b.x&&a.y===b.y&&a.z===b.z&&a.w===b.w||
        a.x===-b.x&&a.y===-b.y&&a.z===-b.z&&a.w===-b.w;
}
function snapshotReadback(value:MovingRuntimeReadback|null):MovingRuntimeReadback|null{
    if(!value)return null;
    const {position,rotation,shape}=value;
    const norm=Math.hypot(rotation.x,rotation.y,rotation.z,rotation.w);
    if(![position.x,position.y,position.z,norm].every(Number.isFinite)||Math.abs(norm-1)>1e-3)return null;
    return {position:{...position},rotation:{...rotation},shape:translateProximityPrimitive(shape,zero)};
}
function sameState(expected:MovingRuntimeReadback,actual:MovingRuntimeReadback):boolean{
    return samePoint(expected.position,actual.position)&&sameRotation(expected.rotation,actual.rotation)&&
        sameMovingPrimitiveSnapshot(expected.shape,actual.shape);
}
const distance=(a:ProximityVec3,b:ProximityVec3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
function reached(expected:MovingRuntimeReadback,actual:MovingRuntimeReadback,modelAllowance:number):boolean{
    const tolerance=Math.min(1e-5,modelAllowance/4);
    if(distance(expected.position,actual.position)>tolerance)return false;
    const a=expected.rotation,b=actual.rotation;
    const chord=Math.min(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z,a.w-b.w),
        Math.hypot(a.x+b.x,a.y+b.y,a.z+b.z,a.w+b.w));
    const {center,radius}=primitiveEnclosure(expected.shape);
    if(chord>tolerance/(2*Math.max(1,radius+distance(center,expected.position))))return false;
    const difference=measureLocalPrimitiveDiscrepancy(expected.shape,actual.shape);
    return difference!==null&&difference<=tolerance;
}
function rotated(q:PrimitivePoseQuaternion,phase:MovingRuntimePhase):PrimitivePoseQuaternion{
    const {axis,angle}=phase.motion;
    if(angle===0)return q;
    const sine=Math.sin(angle/2)/Math.hypot(axis.x,axis.y,axis.z),w=Math.cos(angle/2);
    const x=axis.x*sine,y=axis.y*sine,z=axis.z*sine;
    // Apply the fixed WORLD-axis delta before the original orientation.
    const a=w*q.x+x*q.w+y*q.z-z*q.y,b=w*q.y-x*q.z+y*q.w+z*q.x,
        c=w*q.z+x*q.y-y*q.x+z*q.w,d=w*q.w-x*q.x-y*q.y-z*q.z;
    const n=Math.hypot(a,b,c,d);
    return {x:a/n,y:b/n,z:c/n,w:d/n};
}
function captureRequest(request:MovingRuntimeAdmissionRequest):MovingRuntimeAdmissionRequest{
    const {owner,proposal,staticRevision,isCurrent}=request;
    if(!Array.isArray(proposal.phases)||proposal.phases.length!==2)throw Error('Invalid moving phases.');
    const phases=proposal.phases.map(p=>({...p,shape:translateProximityPrimitive(p.shape,zero),
        motion:{pivot:{...p.motion.pivot},displacement:{...p.motion.displacement},axis:{...p.motion.axis},angle:p.motion.angle}}));
    return {owner,proposal:{...proposal,phases},staticRevision,isCurrent};
}

/** Fresh geometric preflight, then full roster readback for each write.
 * Only the written actor can move within the computed endpoint tolerance.
 * No unplanned reverse writes. Scheduler I/O must be synchronous. */
export function commitMovingRuntimeWriteOrder(registry:SplineProximityRegistry,
    requests:readonly MovingRuntimeAdmissionRequest[],limits:FrameQueryBudgetLimits,
    writer:MovingRuntimeWriter,options:MovingRuntimeCommitOptions={}):MovingRuntimeCommitReport{
    let preflight:MovingRuntimeAdmissionReport|null=null,lastStep:MovingRuntimeCommitReport['lastStep']=null;
    let attempted=0,verified=0,readbacks=0,postReadback:PostReadback|null=null;
    const result=(reason:string,done=false):MovingRuntimeCommitReport=>Object.freeze({
        status:done?'committed':attempted?'interrupted':'held',reason,preflight,attempted,verified,readbacks,
        lastStep,postReadback,needsReconciliation:attempted!==0,nativeCertified:false,
    });
    if(active.has(registry))return result('busy');
    if(!Array.isArray(requests)||!requests.length||!writer||
        ![writer.read,writer.writePosition,writer.writeRotation,writer.isContextCurrent].every(f=>typeof f==='function'))
        return result('invalid-scheduler');
    const n=requests.length,maxReadbacks=options.maxReadbacks??16384;
    if(!Number.isInteger(maxReadbacks)||maxReadbacks<1||maxReadbacks>65536||n*(1+4*n)>maxReadbacks)
        return result('readback-budget');

    active.add(registry);
    try{
        const revision=registry.staticRevision,motionRevision=registry.explicitMotionRevision;
        const stable=()=>registry.staticRevision===revision&&registry.explicitMotionRevision===motionRevision&&
            !registry.hasActiveMovingHorizon;
        const current=()=>stable()&&writer.isContextCurrent()===true&&stable();
        if(!current())return result('stale-context');
        const entries=requests.map(captureRequest);
        preflight=inspectMovingRuntimeWriteOrder(registry,entries,limits,options.maxOccupants);
        if(preflight.status!=='candidate-clear')return result('preflight-'+preflight.reason);
        if(!current())return result('stale-context');

        const read=(owner:object)=>{
            readbacks++;
            try{return snapshotReadback(writer.read(owner));}catch{return null;}
        };
        const states=new Map<object,MovingRuntimeReadback>();
        for(const {owner,proposal,isCurrent} of entries){
            const baseline=read(owner),start=proposal.phases[0];
            if(!baseline||!isCurrent()||!samePoint(baseline.position,start.motion.pivot)||
                !sameMovingPrimitiveSnapshot(baseline.shape,start.shape))return result('start-readback');
            states.set(owner,baseline);
        }
        if(!current())return result('stale-context');

        const observe=(owner?:object,next?:MovingRuntimeReadback,allowance=0)=>{
            let oldMatches=true,newMatches=true;
            let landed:MovingRuntimeReadback|null=null;
            for(const [id,previous] of states){
                const actual=read(id);
                if(!actual)return {status:'unavailable' as const,landed:null};
                const isOld=sameState(previous,actual);
                oldMatches=oldMatches&&isOld;
                if(id===owner&&next){
                    landed=actual;
                    newMatches=reached(next,actual,allowance)&&newMatches;
                }else newMatches=newMatches&&isOld;
            }
            const status:PostReadback=newMatches?'expected':oldMatches?'previous':'diverged';
            return {status,landed};
        };
        for(const {owner,proposal} of entries){
            const [translation,rotation]=proposal.phases;
            for(const phase of [translation,rotation]){
                const previous=states.get(owner)!;
                const next:MovingRuntimeReadback=phase.kind==='translation'?
                    {position:rotation.motion.pivot,rotation:previous.rotation,shape:rotation.shape}:
                    {position:phase.motion.pivot,rotation:rotated(previous.rotation,phase),
                        shape:phase.motion.angle===0?phase.shape:sampleMovingPrimitivePose(phase.shape,phase.motion,1)};
                if(!current())return result('stale-context');
                if(observe().status!=='expected')return result('pre-write-readback');
                if(!current())return result('stale-context');
                lastStep=Object.freeze({owner,phase:phase.kind});
                postReadback=null;
                attempted++;
                let writeAccepted=false;
                try{
                    const response=phase.kind==='translation'?
                        writer.writePosition(owner,{...next.position}):writer.writeRotation(owner,{...next.rotation});
                    writeAccepted=response===undefined||response===true;
                }catch{/* A thrown native setter may already have written. */}
                const after=observe(owner,next,proposal.modelAllowance);
                postReadback=after.status;
                if(!writeAccepted)return result('writer-failed');
                if(!current())return result('stale-context');
                if(postReadback!=='expected'||!after.landed)return result('post-write-readback');
                states.set(owner,after.landed);
                verified++;
            }
        }
        return result('all-writes-verified',true);
    }catch{return result('scheduler-unavailable');}
    finally{active.delete(registry);}
}
