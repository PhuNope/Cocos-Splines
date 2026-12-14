/** Q2g4b — all-or-nothing two-phase SHADOW admission.
 * The original registry is never changed. Both phases operate on one
 * detached geometry snapshot, with a single logical frame work budget.
 * No independent clipping, pose commit, native certificate or authority. */
import {SplineProximityRegistry,MAX_MOVING_HORIZON_PARTICIPANTS,
    type FrameQueryBudgetLimits,type FrameQueryBudgetSnapshot,type ProximityOccupant} from './SplineProximity';
import {sameMovingPrimitiveSnapshot,type MovingRuntimeProposal} from './SplineMovingRuntimeProposal';
import {translateProximityPrimitive,type ProximityPrimitive,type ProximityVec3} from './SplineProximityShapes';
import {sweepMovingPrimitivePair,sampleMovingPrimitivePose} from './SplineMovingPrimitivePair';
export interface MovingRuntimeAdmissionRequest{
    readonly owner:object;
    readonly proposal:MovingRuntimeProposal;
    readonly staticRevision:number;
    /** Trusted synchronous live witness check, no mutation/reentry. */
    readonly isCurrent:()=>boolean;
}
export interface MovingAdmissionPhaseReport{
    readonly phase:'translation'|'rotation';
    readonly status:'clear'|'uncertain'|'budget'|'stale'|'failed';
    readonly tested:number;
    readonly possibleObstacle:object|null;
    readonly blockedOwner:object|null;
    readonly budget:FrameQueryBudgetSnapshot;
}
export interface MovingSequentialWriteStep{
    readonly owner:object;
    readonly phase:'translation'|'rotation';
    readonly status:'clear'|'uncertain'|'budget'|'stale'|'failed';
    readonly possibleObstacle:object|null;
}
export interface MovingSequentialWriteReport{
    readonly order:'owner-major';
    readonly status:'clear'|'uncertain'|'budget'|'stale'|'failed';
    readonly steps:readonly MovingSequentialWriteStep[];
    readonly budget:FrameQueryBudgetSnapshot;
}
export interface MovingRuntimeAdmissionReport{
    readonly status:'candidate-clear'|'candidate-limited'|'inconclusive'|'unavailable'|'stale';
    readonly reason:string;
    readonly phases:readonly MovingAdmissionPhaseReport[];
    readonly sequential?:MovingSequentialWriteReport;
    readonly participants:number;
    readonly staticRevision:number;
    readonly nativeCertified:false;
    readonly runtimeAuthority:'existing-admission';
}
const finite=Number.isFinite;
const eq=(a:ProximityVec3,b:ProximityVec3)=>a.x===b.x&&a.y===b.y&&a.z===b.z;
const zero={x:0,y:0,z:0};
const plus=(a:ProximityVec3,b:ProximityVec3)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
function registeredShape(s:ProximityOccupant):ProximityPrimitive|null{
    if(s.bounds||s.mesh)return null;
    return s.obb?{kind:'obb',box:s.obb}:s.capsule?{kind:'capsule',capsule:s.capsule}:
        {kind:'sphere',center:s.position,radius:s.radius};
}
function validProposal(p:MovingRuntimeProposal):boolean{
    if(!p||p.model!=='position-then-rotation'||!finite(p.seconds)||p.seconds<=0||p.seconds>1||
        p.seconds/2===0||!finite(p.modelAllowance)||p.modelAllowance<=0||
        !finite(p.gap)||p.gap<p.modelAllowance||p.gap>100||p.phases.length!==2)return false;
    const [a,b]=p.phases;
    if(a.kind!=='translation'||b.kind!=='rotation'||a.seconds!==p.seconds/2||b.seconds!==p.seconds/2||
        a.fromFraction!==0||a.toFraction!==.5||b.fromFraction!==.5||b.toFraction!==1||
        a.motion.angle!==0||!eq(b.motion.displacement,zero)||Math.abs(b.motion.angle)>Math.PI/2+1e-12||
        !eq(plus(a.motion.pivot,a.motion.displacement),b.motion.pivot)||
        !sameMovingPrimitiveSnapshot(translateProximityPrimitive(a.shape,a.motion.displacement),b.shape))return false;
    for(const s of p.phases)sweepMovingPrimitivePair(s.shape,s.motion,s.shape,s.motion,p.gap,{maxIntervals:0});
    return true;
}
function remaining(l:FrameQueryBudgetLimits,b:FrameQueryBudgetSnapshot):FrameQueryBudgetLimits{
    return {maxDispatches:b.remainingDispatches,maxPairTests:b.remainingPairTests,
        maxRigidIntervals:b.remainingRigidIntervals,
        ...(l.maxBroadphaseCells===undefined?{}:{maxBroadphaseCells:b.broadphase!.remainingCells!}),
        ...(l.maxBroadphaseCandidates===undefined?{}:{maxBroadphaseCandidates:b.broadphase!.remainingCandidates!})};
}
/** Caller must include every moving participant; others are assumed static.
 * Every ordered participant query must be clear in BOTH phases. The gap
 * includes the largest peer model allowance in addition to each own gap.
 * Snapshot creation is separately capped, not charged as interval work. */
export function inspectMovingRuntimeGroup(registry:SplineProximityRegistry,
    requests:readonly MovingRuntimeAdmissionRequest[],limits:FrameQueryBudgetLimits,
    maxOccupants=4096,checkSequentialWrites=false):MovingRuntimeAdmissionReport{
    const revision=registry.staticRevision,motionRevision=registry.explicitMotionRevision;
    const reports:MovingAdmissionPhaseReport[]=[];
    let sequential:MovingSequentialWriteReport|undefined;
    const count=Array.isArray(requests)?requests.length:0;
    const finish=(status:MovingRuntimeAdmissionReport['status'],reason:string):MovingRuntimeAdmissionReport=>
        Object.freeze({status,reason,phases:Object.freeze(reports.slice()),participants:count,staticRevision:revision,
            nativeCertified:false,runtimeAuthority:'existing-admission',
            ...(sequential?{sequential}:{})});
    const stable=()=>registry.staticRevision===revision&&registry.explicitMotionRevision===motionRevision;
    try{
        if(!count||count>MAX_MOVING_HORIZON_PARTICIPANTS)return finish('unavailable','roster');
        // Validate caps even if no phase runs.
        registry.createFrameQueryBudget(limits).close();
        const entries=requests.slice(),owners=new Set<object>();
        let maxAllowance=0;
        const seconds=entries[0].proposal.seconds;
        for(const r of entries){
            if(!r.owner||typeof r.owner!=='object'||owners.has(r.owner)||typeof r.isCurrent!=='function'||
                !validProposal(r.proposal)||r.proposal.seconds!==seconds)
                return finish('unavailable','proposal');
            if(r.staticRevision!==revision)return finish('stale','revision');
            owners.add(r.owner);maxAllowance=Math.max(maxAllowance,r.proposal.modelAllowance);
            const s=registry.get(r.owner),shape=s?registeredShape(s):null;
            if(!shape||!sameMovingPrimitiveSnapshot(shape,r.proposal.phases[0].shape))
                return finish('unavailable','registered-start');
        }
        if(entries.some(r=>r.proposal.gap+maxAllowance>100))return finish('unavailable','combined-gap');
        const current=()=>stable()&&entries.every(r=>r.isCurrent())&&stable();
        if(!current())return finish('stale','witness');
        const scratch=registry.snapshotMovingAdmission(maxOccupants);
        if(!scratch)return finish('inconclusive','snapshot-unavailable');
        if(!stable())return finish('stale','snapshot-revision');
        let caps:FrameQueryBudgetLimits={...limits};
        for(let i=0;i<2;i++){
            const phase=i===0?'translation':'rotation';
            if(!current())return finish('stale','witness');
            if(i===1){
                // Advance only the shadow geometry after the entire first
                // phase clears. Static obstacles keep their original poses.
                for(const r of entries){
                    const p=r.proposal.phases[i];
                    scratch.setAnchoredPrimitive(r.owner,p.motion.pivot,p.shape);
                }
            }
            const horizon=scratch.openMovingHorizon(seconds/2,[...owners],caps);
            let status:MovingAdmissionPhaseReport['status']='clear',tested=0,
                possibleObstacle:object|null=null,blockedOwner:object|null=null;
            let budget:FrameQueryBudgetSnapshot;
            try{
                for(const r of entries)if(!horizon.publish(r.owner,r.proposal.phases[i].motion))
                    throw Error('Shadow publication failed.');
                if(!horizon.seal())throw Error('Shadow horizon not sealed.');
                for(const r of entries){
                    const q=horizon.limit(r.owner,r.proposal.gap+maxAllowance);
                    tested++;
                    if(q.status!=='queried'){status='stale';blockedOwner=r.owner;break;}
                    const p=q.plan;
                    if(p.movingShapeSweep?.status==='budget'){status='budget';blockedOwner=r.owner;break;}
                    if(p.movingShapeSweep?.status!=='clear'||p.fraction!==1||p.obstacle!==null){
                        status='uncertain';blockedOwner=r.owner;possibleObstacle=p.obstacle;break;
                    }
                }
            }catch{status='failed';}
            finally{budget=horizon.close().budget!;}
            reports.push(Object.freeze({phase,status,tested,possibleObstacle,blockedOwner,budget}));
            caps=remaining(caps,budget);
            if(!current()||status==='stale')return finish('stale','witness');
            if(status==='budget'||status==='failed')return finish('inconclusive',status);
            if(status==='uncertain')return finish('candidate-limited','possible-contact');
        }
        if(checkSequentialWrites){
            // The common-phase test leaves scratch at the translation seam.
            // Restore exact initial geometry on the scratch registry only.
            // For an offset sphere the anchored setter represents it as an
            // equivalent degenerate capsule, preserving the solid.
            for(const r of entries){
                const p=r.proposal.phases[0];
                scratch.setAnchoredPrimitive(r.owner,p.motion.pivot,p.shape);
            }
            const budget=scratch.createFrameQueryBudget(caps);
            const steps:MovingSequentialWriteStep[]=[];
            let status:MovingSequentialWriteReport['status']='clear';
            // A stationary peer may have a higher requested gap. Use the
            // largest group gap plus peer allowance for ALL ordered writes.
            const gap=Math.max(...entries.map(r=>r.proposal.gap))+maxAllowance;
            try{
                outer:for(const r of entries)for(const p of r.proposal.phases){
                    if(!current()){status='stale';break outer;}
                    let obstacle:object|null=null;
                    try{
                        // No explicit motion on scratch: all other owners
                        // occupy their most recently completed shadow pose.
                        const report=budget.limitMovingPrimitive(r.owner,p.shape,p.motion,gap);
                        if(report.movingShapeSweep?.status==='budget')status='budget';
                        else if(report.movingShapeSweep?.status!=='clear'||report.fraction!==1||
                            report.obstacle!==null){
                            status='uncertain';obstacle=report.obstacle;
                        }else{
                            const end=sampleMovingPrimitivePose(p.shape,p.motion,1);
                            const anchor=plus(p.motion.pivot,p.motion.displacement);
                            // At the translation seam use the compiler's
                            // exact continuation snapshot (already validated).
                            scratch.setAnchoredPrimitive(r.owner,anchor,
                                p.kind==='translation'?r.proposal.phases[1].shape:end);
                        }
                    }catch{status='failed';}
                    if(!current())status='stale';
                    steps.push(Object.freeze({owner:r.owner,phase:p.kind,status,possibleObstacle:obstacle}));
                    if(status!=='clear')break outer;
                }
            }finally{
                sequential=Object.freeze({order:'owner-major',status,steps:Object.freeze(steps),
                    budget:budget.close()});
            }
            if(status==='stale'||!current())return finish('stale','sequential-witness');
            if(status==='budget'||status==='failed')return finish('inconclusive','sequential-'+status);
            if(status==='uncertain')return finish('candidate-limited','sequential-possible-contact');
            return finish('candidate-clear','common-and-sequential-clear');
        }
        return finish('candidate-clear','both-phases-clear');
    }catch{return finish(stable()?'unavailable':'stale','admission-unavailable');}
}

/** Explicit order preflight for a future owner-major pose writer.
 * Requires common-phase clearance AND each serial write to clear.
 * The supplied order is never rearranged, and no live commit is allowed.
 * Shares the same total logical budget with the common-phase checks. */
export function inspectMovingRuntimeWriteOrder(registry:SplineProximityRegistry,
    requests:readonly MovingRuntimeAdmissionRequest[],limits:FrameQueryBudgetLimits,
    maxOccupants=4096):MovingRuntimeAdmissionReport{
    return inspectMovingRuntimeGroup(registry,requests,limits,maxOccupants,true);
}
