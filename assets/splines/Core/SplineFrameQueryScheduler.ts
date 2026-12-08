/** Opt-in synchronous round-robin diagnostic scheduler. A caller
 * supplies fresh requests each frame; no motion, queue of old geometry,
 * engine tick hook or runtime clearance authority is introduced. */
import {SplineProximityRegistry,MAX_PRIMITIVE_PAIR_TESTS,MAX_RIGID_QUERY_INTERVALS,type FrameQueryBudgetLimits,type FrameQueryBudgetSnapshot,
    type FrameRigidQueryOptions,type FrozenFrameSweepPiece,type FrozenFrameSweepReport,type ProximityPlan} from './SplineProximity';
import type {PrimitiveRigidMotion,ProximityPrimitive} from './SplineProximityShapes';

export const MAX_FRAME_QUERY_OWNERS=4096;
/** Caller-owned recovery hint, not a geometry or clearance witness.
 * Change only when query geometry or relevant obstacle cost changes materially. */
export type FrameQueryRequest=Readonly<{recoveryRevision?:number}>&(
    Readonly<{owner:object;kind:'frozen';pieces:readonly FrozenFrameSweepPiece[];
        safetyGap:number;modelAllowance:number;maxPairTests?:number}>|
    Readonly<{owner:object;kind:'rigid';shape:ProximityPrimitive;motion:PrimitiveRigidMotion;
        safetyGap:number;options?:FrameRigidQueryOptions}>);
export type ScheduledQueryStatus='clear'|'uncertain'|'budget'|'failed'|'stale';
/** Optional cost learning; never raises caller or frame caps. */
export interface AdaptiveFrameQueryOptions{
    readonly initialPairTests?:number;
    readonly initialRigidIntervals?:number;
    readonly headroom?:number;
    /** Preserve a learned high-water cap through transient cheap queries. */
    readonly costLearning?:'immediate'|'hysteresis';
    readonly shrinkAfter?:number;
    /** Skip predicted non-fitting tail work; protected owners still attempt. */
    readonly workPacking?:boolean;
    /** Learn completed broadphase work and defer predicted non-fitting tails. */
    readonly broadphasePacking?:boolean;
    /** Skip this many subsequent frames after stable full-budget exhaustion.
     * Zero (default) disables retry cooldown; maximum 32. */
    readonly broadphaseRetryFrames?:number;
    /** Opt-in exponential cooldown ceiling (base..32). Omit for fixed retry. */
    readonly broadphaseRetryMaxFrames?:number;
    /** Opt-in one due-cohort probe every N mixed frames (2..32).
     * Zero preserves existing age priority. All-retry frames may probe once. */
    readonly broadphaseRetryProbePeriod?:number;
    readonly protectAfter?:number;
}
export interface ScheduledQueryAllocation{
    readonly deferredFrames:number;
    readonly requestedWorkCap:number;
    readonly effectiveWorkCap:number;
    readonly nextWorkCap:number;
    readonly learning?:'immediate'|'hysteresis';
    readonly frameClipped?:boolean;
    readonly lowCostStreak?:number;
    readonly estimatedWork?:number|null;
    readonly packingSkipped?:boolean;
    readonly estimatedBroadphase?:Readonly<BroadphaseCost>|null;
    readonly usedBroadphase?:Readonly<BroadphaseCost>|null;
    readonly broadphasePackingSkipped?:boolean;
    readonly fullBroadphaseBudgetExhausted?:boolean;
    readonly broadphaseRetrySkipped?:boolean;
    readonly broadphaseRetryRemaining?:number;
    readonly broadphaseRetryStreak?:number;
    readonly broadphaseRetryPending?:boolean;
    readonly broadphaseRetryProbeSelected?:boolean;
    readonly broadphaseRetryCohortDeferred?:boolean;
    readonly broadphaseRetryProbeWait?:number;
    readonly broadphaseRecoveryWoken?:boolean;
}
interface BroadphaseCost{cells:number;candidates:number}
interface AdaptiveOwnerState{
    kind:FrameQueryRequest['kind'];
    deferredFrames:number;
    nextCap:number;
    lowCostStreak:number;
    learning:'immediate'|'hysteresis';
    lastCompletedWork:number|null;
    lastBroadphase:Readonly<BroadphaseCost>|null;
    retryKey:string|null;
    retryRemaining:number;
    retryPending:boolean;
    retryStreak:number;
    retryProbeWait:number;
    recoveryRevision:number|undefined;
}
export interface ScheduledQueryResult{
    readonly owner:object;
    readonly kind:FrameQueryRequest['kind'];
    readonly status:ScheduledQueryStatus;
    /** Diagnostic only, including any result invalidated by a publication. */
    readonly report:FrozenFrameSweepReport|ProximityPlan|null;
    readonly reason:string;
    readonly allocation?:ScheduledQueryAllocation;
}
export interface ScheduledFrameResult{
    readonly results:readonly ScheduledQueryResult[];
    readonly budget:FrameQueryBudgetSnapshot;
    readonly revisionBefore:number;
    readonly revisionAfter:number;
    readonly stable:boolean;
    readonly policy:'round-robin'|'adaptive';
    readonly packingSkipped:number;
    readonly broadphasePackingSkipped:number;
    readonly broadphaseRetrySkipped:number;
    readonly fullBroadphaseBudgetExhaustions:number;
    readonly broadphaseRetryCohortDeferred:number;
    readonly broadphaseRetryProbeSelected:number;
    readonly broadphaseRecoveryWoken:number;
    readonly nativeCertified:false;
    readonly runtimeAuthority:'orbit-sphere';
}
export class SplineFrameQueryScheduler{
    private order:object[]=[];
    private busy=false;
    private retryCohortKey:string|null=null;
    private retryCohortTick=0;
    private history=new Map<object,AdaptiveOwnerState>();
    constructor(private readonly registry:SplineProximityRegistry,
        private readonly stopAtStart=true){}
    /** Remove all retained owner identities between scenes. */
    public reset():void{
        if(this.busy)throw Error('Frame scheduler is busy.');
        this.order=[];this.history.clear();this.retryCohortKey=null;this.retryCohortTick=0;
    }
    /** With stable membership, each owner is first once per N frames.
     * Preserve relative order despite input reordering; append new owners
     * and forget absent ones. This guarantees opportunity, not completion
     * of requests larger than the caps, nor safety of subsequent writes. */
    public runFrame(requests:readonly FrameQueryRequest[],limits:FrameQueryBudgetLimits,
        adaptive?:AdaptiveFrameQueryOptions):ScheduledFrameResult{
        if(this.busy)throw Error('Frame scheduler is busy.');
        if(!Array.isArray(requests)||requests.length>MAX_FRAME_QUERY_OWNERS)
            throw Error('Invalid frame scheduler request count.');
        const byOwner=new Map<object,FrameQueryRequest>();
        for(const request of requests){
            if(!request||!request.owner||typeof request.owner!=='object'||
                (request.kind!=='frozen'&&request.kind!=='rigid')||byOwner.has(request.owner))
                throw Error('Invalid or duplicate frame scheduler owner.');
            if(request.recoveryRevision!==undefined&&(!Number.isSafeInteger(request.recoveryRevision)||request.recoveryRevision<0))
                throw Error('Invalid frame query recovery revision.');
            byOwner.set(request.owner,request);
        }
        const initialPair=adaptive?.initialPairTests??16,initialRigid=adaptive?.initialRigidIntervals??16,
            headroom=adaptive?.headroom??1.5,learning=adaptive?.costLearning??'immediate',
            shrinkAfter=adaptive?.shrinkAfter??3,packing=adaptive?.workPacking??false,
            protectAfter=adaptive?.protectAfter??8,broadphasePacking=adaptive?.broadphasePacking??false,
            retryFrames=adaptive?.broadphaseRetryFrames??0,
            retryMax=adaptive?.broadphaseRetryMaxFrames??retryFrames,
            probePeriod=adaptive?.broadphaseRetryProbePeriod??0;
        if(adaptive!==undefined&&(!adaptive||typeof adaptive!=='object'||
            !Number.isInteger(initialPair)||initialPair<1||initialPair>MAX_PRIMITIVE_PAIR_TESTS||
            !Number.isInteger(initialRigid)||initialRigid<1||initialRigid>MAX_RIGID_QUERY_INTERVALS||
            !Number.isFinite(headroom)||headroom<1||headroom>4||
            (learning!=='immediate'&&learning!=='hysteresis')||
            !Number.isInteger(shrinkAfter)||shrinkAfter<2||shrinkAfter>32||typeof packing!=='boolean'||typeof broadphasePacking!=='boolean'||
            !Number.isInteger(retryFrames)||retryFrames<0||retryFrames>32||
            !Number.isInteger(retryMax)||retryMax<retryFrames||retryMax>32||(retryFrames===0&&retryMax!==0)||
            !Number.isInteger(probePeriod)||(probePeriod!==0&&(probePeriod<2||probePeriod>32||retryFrames===0))||
            !Number.isInteger(protectAfter)||protectAfter<1||protectAfter>1000000))
            throw Error('Invalid adaptive frame query policy.');
        const budget=this.registry.createFrameQueryBudget(limits,{stopAtStart:this.stopAtStart});
        const metered=budget.snapshot().broadphase!==undefined;
        const learnBroadphase=broadphasePacking&&metered;
        const retryKey=retryFrames>0&&metered?JSON.stringify([retryFrames,retryMax,probePeriod,limits.maxBroadphaseCells??null,
            limits.maxBroadphaseCandidates??null]):null;
        const ordered=this.order.filter(owner=>byOwner.has(owner)),retained=new Set(ordered);
        for(const owner of byOwner.keys())if(!retained.has(owner))ordered.push(owner);
        // The base round-robin ring rotates independently of adaptive
        // priority, giving equal ages a deterministic rotating tie-break.
        const states=new Map<object,AdaptiveOwnerState>();
        const recoveryWoken=new Set<object>();
        if(adaptive)for(const owner of ordered){
            const request=byOwner.get(owner)!,kind=request.kind,prior=this.history.get(owner);
            states.set(owner,prior?.kind===kind&&prior.learning===learning?{...prior,
                lastBroadphase:learnBroadphase?prior.lastBroadphase:null,retryKey,
                retryRemaining:retryKey!==null&&prior.retryKey===retryKey?prior.retryRemaining:0,
                retryPending:retryKey!==null&&prior.retryKey===retryKey?prior.retryPending:false,
                retryStreak:retryKey!==null&&prior.retryKey===retryKey?prior.retryStreak:0,
                retryProbeWait:retryKey!==null&&prior.retryKey===retryKey?prior.retryProbeWait:0,
                recoveryRevision:retryKey!==null&&prior.retryKey===retryKey?prior.recoveryRevision:undefined}:{kind,deferredFrames:0,
                nextCap:kind==='frozen'?initialPair:initialRigid,lowCostStreak:0,learning,lastCompletedWork:null,lastBroadphase:null,
                retryKey,retryRemaining:0,retryPending:false,retryStreak:0,retryProbeWait:0,recoveryRevision:undefined});
            const state=states.get(owner)!;
            // A new caller hint removes obsolete cooldown/backoff but keeps
            // the pending cohort and its probe wait. No bypass of frame caps
            // or cohort quota; ordinary publication churn alone never wakes.
            if(retryKey!==null&&request.recoveryRevision!==undefined){
                if(state.retryPending&&state.recoveryRevision!==request.recoveryRevision){
                    state.retryRemaining=0;state.retryStreak=0;recoveryWoken.add(owner);
                    state.lastBroadphase=null;state.lastCompletedWork=null;
                }
                state.recoveryRevision=request.recoveryRevision;
            }
        }
        let scheduled=adaptive?[...ordered].sort((a,b)=>
            states.get(b)!.deferredFrames-states.get(a)!.deferredFrames):ordered;
        // Isolate known full-budget failures from normal service. Never
        // classify a cold owner or a merely clipped owner as a retry cohort.
        // Select by time since last selected probe, then the rotating ring,
        // not age since last completion (an impossible owner never completes).
        const cohortKey=retryKey!==null&&probePeriod>0?retryKey:null;
        const cohortEnabled=cohortKey!==null;
        const due=cohortEnabled?ordered.filter(o=>states.get(o)!.retryPending&&states.get(o)!.retryRemaining===0):[];
        const ordinary=cohortEnabled?scheduled.filter(o=>!states.get(o)!.retryPending):[];
        const dueSet=new Set(due);
        let tick=cohortKey===this.retryCohortKey?this.retryCohortTick:0;
        let probe:object|null=null;
        if(cohortEnabled&&due.length){
            const allowed=ordinary.length===0||tick===0;
            if(ordinary.length>0)tick=(tick+1)%probePeriod;
            if(allowed){
                due.sort((a,b)=>states.get(b)!.retryProbeWait-states.get(a)!.retryProbeWait);
                probe=due[0];
            }
        }
        if(cohortEnabled)scheduled=[...(probe?[probe]:[]),...ordinary,
            ...scheduled.filter(o=>states.get(o)!.retryPending&&o!==probe)];
        const allocations=new Map<object,{requested:number;effective:number;used:number;frameClipped:boolean;cap:number;estimate:number|null;skipped:boolean}>();
        const attemptedKinds=new Set<FrameQueryRequest['kind']>();let packingSkipped=0,broadphasePackingSkipped=0;
        const broadphaseWork=new Map<object,Readonly<BroadphaseCost>>(),broadphaseSkips=new Set<object>();
        const retrySkips=new Set<object>(),fullExhaustions=new Set<object>(),cohortDeferrals=new Set<object>();
        const revisionBefore=this.registry.staticRevision,results:ScheduledQueryResult[]=[];
        this.busy=true;
        try{
            for(const owner of scheduled){
                const request=byOwner.get(owner)!;
                try{
                    let report:FrozenFrameSweepReport|ProximityPlan,status:ScheduledQueryStatus;
                    const state=states.get(owner);
                    const hard=request.kind==='frozen'?MAX_PRIMITIVE_PAIR_TESTS:MAX_RIGID_QUERY_INTERVALS;
                    const requested=request.kind==='frozen'?request.maxPairTests??hard:request.options?.maxIntervals??hard;
                    if(state&&(!Number.isInteger(requested)||requested<0||requested>hard))
                        throw Error('Invalid requested adaptive work cap.');
                    const cap=state?Math.min(requested,state.nextCap):requested;
                    const available=state?budget.snapshot():null;
                    const effective=available?Math.min(cap,request.kind==='frozen'?available.remainingPairTests:
                        available.remainingRigidIntervals):cap;
                    const estimate=state?.lastCompletedWork??null;
                    // A previous completion is only a prediction of the
                    // current cost, not a geometric proof or lower bound.
                    // Do not skip cold owners, own-cap learning attempts,
                    // the first dispatch per family, or sufficiently aged
                    // owners. Only defer when a positive tail remains.
                    const skip=packing&&state&&available&&attemptedKinds.has(request.kind)&&
                        state.deferredFrames<protectAfter&&estimate!==null&&estimate<=cap&&
                        effective>0&&estimate>effective&&available.remainingDispatches>0&&
                        (request.kind==='rigid'||Array.isArray(request.pieces)&&request.pieces.length>0&&
                            request.pieces.length<=available.remainingDispatches);
                    const estimateBroadphase=state?.lastBroadphase,remaining=available?.broadphase;
                    const fitsFrame=estimateBroadphase&&
                        (limits.maxBroadphaseCells===undefined||estimateBroadphase.cells<=limits.maxBroadphaseCells)&&
                        (limits.maxBroadphaseCandidates===undefined||estimateBroadphase.candidates<=limits.maxBroadphaseCandidates);
                    // Only skip a positive, insufficient tail; a cold, aged,
                    // or first-per-family request must still get an attempt.
                    // Estimates are scheduling hints, never clearance proof.
                    const broadphaseSkip=learnBroadphase&&state&&available&&remaining&&estimateBroadphase&&fitsFrame&&
                        attemptedKinds.has(request.kind)&&state.deferredFrames<protectAfter&&effective>0&&
                        (estimate===null||estimate<=cap)&&available.remainingDispatches>0&&
                        (request.kind==='rigid'||Array.isArray(request.pieces)&&request.pieces.length>0&&
                            request.pieces.length<=available.remainingDispatches)&&
                        ((remaining.remainingCells!==null&&remaining.remainingCells>0&&estimateBroadphase.cells>remaining.remainingCells)||
                         (remaining.remainingCandidates!==null&&remaining.remainingCandidates>0&&estimateBroadphase.candidates>remaining.remainingCandidates));
                    const retrySkip=retryKey!==null&&!!state&&state.retryRemaining>0;
                    const retryDue=retryKey!==null&&!!state&&state.retryPending&&!retrySkip;
                    const cohortDeferred=cohortEnabled&&dueSet.has(owner)&&owner!==probe;
                    if(retrySkip||cohortDeferred||(!retryDue&&(skip||broadphaseSkip))){
                        if(request.kind==='frozen')report=Object.freeze({status:'budget',clearedPieces:0,
                            pairTests:0,fallbackTests:0,possibleObstacle:null});
                        else report=Object.freeze({fraction:0,limited:true,stopped:true,obstacle:null,
                            nearestWorldDistance:null,rigidShapeSweep:Object.freeze({status:'budget' as const,
                                intervals:0,pairTests:0,fallbackIntervals:0,fallbackCandidates:0})});
                        allocations.set(owner,{requested,effective:0,used:0,frameClipped:!retrySkip&&!cohortDeferred,cap,estimate,skipped:!retrySkip&&!cohortDeferred});
                        if(retrySkip)retrySkips.add(owner);
                        else if(cohortDeferred)cohortDeferrals.add(owner);
                        else{
                            packingSkipped++;
                            if(broadphaseSkip){broadphasePackingSkipped++;broadphaseSkips.add(owner);}
                        }
                        results.push(Object.freeze({owner,kind:request.kind,status:'budget',report,
                            reason:retrySkip?'broadphase-retry-cooldown':cohortDeferred?'broadphase-retry-cohort':broadphaseSkip?'broadphase-packing-tail':'packing-tail'}));
                        continue;
                    }
                    let used=0;
                    if(request.kind==='frozen'){
                        const r=budget.limitFrozenFramePieces(owner,request.pieces,request.safetyGap,
                            request.modelAllowance,cap);
                        report=r;status=r.status;used=r.pairTests;
                    }else{
                        const r=budget.limitRigidPrimitive(owner,request.shape,request.motion,request.safetyGap,
                            {...request.options,maxIntervals:cap});
                        if(!r.rigidShapeSweep)throw Error('Missing rigid work report.');
                        report=r;status=r.rigidShapeSweep.status;used=r.rigidShapeSweep.intervals;
                    }
                    if(available){
                        const after=budget.snapshot();
                        if(after.dispatches>available.dispatches){
                            attemptedKinds.add(request.kind);
                            // Both configured broadphase dimensions must have
                            // been untouched. A clipped tail is not evidence
                            // that the request exceeded the full frame cap.
                            if(retryKey!==null&&report.broadphaseBudgetExhausted&&available.broadphase&&
                                (limits.maxBroadphaseCells===undefined||available.broadphase.cells===0)&&
                                (limits.maxBroadphaseCandidates===undefined||available.broadphase.candidates===0))
                                fullExhaustions.add(owner);
                            if(learnBroadphase&&available.broadphase&&after.broadphase)
                                broadphaseWork.set(owner,Object.freeze({
                                    cells:after.broadphase.cells-available.broadphase.cells,
                                    candidates:after.broadphase.candidates-available.broadphase.candidates}));
                        }
                    }
                    if(state)allocations.set(owner,{requested,effective,used,frameClipped:effective<cap,cap,estimate,skipped:false});
                    results.push(Object.freeze({owner,kind:request.kind,status,report,
                        reason:report.broadphaseBudgetExhausted?'broadphase-budget':''}));
                }catch(e){
                    results.push(Object.freeze({owner,kind:request.kind,status:'failed',report:null,
                        reason:String(e).slice(0,512)}));
                }
            }
            // Rotate one slot, even when first request exhausted the
            // budget or failed. Never retain stale request payloads.
            this.order=ordered.length>1?[...ordered.slice(1),ordered[0]]:ordered;
            const revisionAfter=this.registry.staticRevision,stable=revisionBefore===revisionAfter;
            const validated=stable?results:results.map(r=>r.status==='clear'||r.status==='uncertain'?
                Object.freeze({...r,status:'stale' as const,reason:'Registry publication changed during frame.'}):r);
            const final=adaptive?validated.map(r=>{
                const state=states.get(r.owner)!,a=allocations.get(r.owner),age=state.deferredFrames;
                const estimatedBroadphase=state.lastBroadphase,usedBroadphase=broadphaseWork.get(r.owner)??null;
                const hard=state.kind==='frozen'?MAX_PRIMITIVE_PAIR_TESTS:MAX_RIGID_QUERY_INTERVALS;
                const floor=state.kind==='frozen'?initialPair:initialRigid;
                const fullExhaustion=stable&&fullExhaustions.has(r.owner),retrySkipped=retrySkips.has(r.owner);
                if(retryKey!==null){
                    if(retrySkipped)state.retryRemaining=Math.max(0,state.retryRemaining-1);
                    else if(cohortDeferrals.has(r.owner)){/* keep due, without learning */}
                    else if(fullExhaustion){
                        state.retryStreak=Math.min(32,state.retryStreak+1);
                        state.retryRemaining=Math.min(retryMax,retryFrames*2**Math.min(5,state.retryStreak-1));
                        state.retryPending=true;
                    }else if(stable){
                        // A clipped or denied retry is not a fresh full-cap
                        // observation. Adaptive backoff keeps it eligible for
                        // retry, without increasing the streak or cooldown.
                        if((!cohortEnabled&&retryMax===retryFrames)||r.status!=='budget'||!state.retryPending){
                            state.retryRemaining=0;state.retryPending=false;state.retryStreak=0;
                        }
                    }
                }
                if(cohortEnabled){
                    if(!state.retryPending||r.owner===probe)state.retryProbeWait=0;
                    else if(cohortDeferrals.has(r.owner))state.retryProbeWait=Math.min(1000000,state.retryProbeWait+1);
                }
                if(r.status==='budget'){
                    state.deferredFrames=Math.min(1000000,age+1);
                    // A denied dispatch has no measured work. Hysteresis
                    // also refuses to interpret a clipped frame remainder
                    // or a caller's smaller cap as an estimate failure.
                    if(stable&&!r.report?.broadphaseBudgetExhausted&&a&&a.used>0&&a.used>=a.effective){
                        if(learning==='immediate')state.nextCap=Math.min(hard,Math.max(state.nextCap,a.used*2));
                        else if(!a.frameClipped&&a.cap===state.nextCap){
                            state.nextCap=Math.min(hard,Math.max(floor,state.nextCap*2));
                            state.lowCostStreak=0;
                        }
                    }
                }else if(r.status==='clear'||r.status==='uncertain'){
                    state.deferredFrames=0;
                    if(stable&&learnBroadphase&&usedBroadphase)state.lastBroadphase=usedBroadphase;
                    if(a){
                        state.lastCompletedWork=a.used;
                        const target=Math.min(hard,Math.max(learning==='hysteresis'?floor:1,Math.ceil(a.used*headroom)));
                        if(learning==='immediate'||target>=state.nextCap){
                            state.nextCap=target;state.lowCostStreak=0;
                        }else{
                            // Consecutive low-cost completions are required
                            // before shrinking; shrink by at most half per
                            // window. Start holds do not immediately erase
                            // the cap learned during a clear-path query.
                            state.lowCostStreak++;
                            if(state.lowCostStreak>=shrinkAfter){
                                state.nextCap=Math.max(target,Math.ceil(state.nextCap/2));
                                state.lowCostStreak=0;
                            }
                        }
                    }
                }else if(r.status==='failed')state.deferredFrames=0;
                // Stale reports preserve old state; they are not service.
                return Object.freeze({...r,allocation:Object.freeze({deferredFrames:age,
                    requestedWorkCap:a?.requested??0,effectiveWorkCap:a?.effective??0,nextWorkCap:state.nextCap,
                    learning,frameClipped:a?.frameClipped??false,lowCostStreak:state.lowCostStreak,
                    estimatedWork:a?.estimate??null,packingSkipped:a?.skipped??false,
                    ...(learnBroadphase?{estimatedBroadphase,usedBroadphase,broadphasePackingSkipped:broadphaseSkips.has(r.owner)}:{}),
                    ...(retryKey!==null?{fullBroadphaseBudgetExhausted:fullExhaustion,broadphaseRetrySkipped:retrySkipped,
                        broadphaseRetryRemaining:state.retryRemaining,broadphaseRetryStreak:state.retryStreak,
                        broadphaseRetryPending:state.retryPending,broadphaseRecoveryWoken:recoveryWoken.has(r.owner)}:{}),
                    ...(cohortEnabled?{broadphaseRetryProbeSelected:r.owner===probe,
                        broadphaseRetryCohortDeferred:cohortDeferrals.has(r.owner),broadphaseRetryProbeWait:state.retryProbeWait}:{})})});
            }):validated;
            this.history=states;this.retryCohortKey=cohortKey;this.retryCohortTick=cohortEnabled?tick:0;
            return Object.freeze({results:Object.freeze(final),budget:budget.close(),revisionBefore,revisionAfter,
                stable,policy:adaptive?'adaptive':'round-robin',packingSkipped,broadphasePackingSkipped,
                broadphaseRetrySkipped:retrySkips.size,fullBroadphaseBudgetExhaustions:stable?fullExhaustions.size:0,
                broadphaseRetryCohortDeferred:cohortDeferrals.size,broadphaseRetryProbeSelected:probe?1:0,
                broadphaseRecoveryWoken:recoveryWoken.size,nativeCertified:false,runtimeAuthority:'orbit-sphere'});
        }finally{budget.close();this.busy=false;}
    }
}
