/** Opt-in synchronous round-robin diagnostic scheduler. A caller
 * supplies fresh requests each frame; no motion, queue of old geometry,
 * engine tick hook or runtime clearance authority is introduced. */
import {SplineProximityRegistry,MAX_PRIMITIVE_PAIR_TESTS,MAX_RIGID_QUERY_INTERVALS,type FrameQueryBudgetLimits,type FrameQueryBudgetSnapshot,
    type FrameRigidQueryOptions,type FrozenFrameSweepPiece,type FrozenFrameSweepReport,type ProximityPlan} from './SplineProximity';
import type {PrimitiveRigidMotion,ProximityPrimitive} from './SplineProximityShapes';

export const MAX_FRAME_QUERY_OWNERS=4096;
export type FrameQueryRequest=
    Readonly<{owner:object;kind:'frozen';pieces:readonly FrozenFrameSweepPiece[];
        safetyGap:number;modelAllowance:number;maxPairTests?:number}>|
    Readonly<{owner:object;kind:'rigid';shape:ProximityPrimitive;motion:PrimitiveRigidMotion;
        safetyGap:number;options?:FrameRigidQueryOptions}>;
export type ScheduledQueryStatus='clear'|'uncertain'|'budget'|'failed'|'stale';
/** Optional cost learning; never raises caller or frame caps. */
export interface AdaptiveFrameQueryOptions{
    readonly initialPairTests?:number;
    readonly initialRigidIntervals?:number;
    readonly headroom?:number;
    /** Preserve a learned high-water cap through transient cheap queries. */
    readonly costLearning?:'immediate'|'hysteresis';
    readonly shrinkAfter?:number;
}
export interface ScheduledQueryAllocation{
    readonly deferredFrames:number;
    readonly requestedWorkCap:number;
    readonly effectiveWorkCap:number;
    readonly nextWorkCap:number;
    readonly learning?:'immediate'|'hysteresis';
    readonly frameClipped?:boolean;
    readonly lowCostStreak?:number;
}
interface AdaptiveOwnerState{
    kind:FrameQueryRequest['kind'];
    deferredFrames:number;
    nextCap:number;
    lowCostStreak:number;
    learning:'immediate'|'hysteresis';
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
    readonly nativeCertified:false;
    readonly runtimeAuthority:'orbit-sphere';
}
export class SplineFrameQueryScheduler{
    private order:object[]=[];
    private busy=false;
    private history=new Map<object,AdaptiveOwnerState>();
    constructor(private readonly registry:SplineProximityRegistry,
        private readonly stopAtStart=true){}
    /** Remove all retained owner identities between scenes. */
    public reset():void{
        if(this.busy)throw Error('Frame scheduler is busy.');
        this.order=[];this.history.clear();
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
            byOwner.set(request.owner,request);
        }
        const initialPair=adaptive?.initialPairTests??16,initialRigid=adaptive?.initialRigidIntervals??16,
            headroom=adaptive?.headroom??1.5,learning=adaptive?.costLearning??'immediate',
            shrinkAfter=adaptive?.shrinkAfter??3;
        if(adaptive!==undefined&&(!adaptive||typeof adaptive!=='object'||
            !Number.isInteger(initialPair)||initialPair<1||initialPair>MAX_PRIMITIVE_PAIR_TESTS||
            !Number.isInteger(initialRigid)||initialRigid<1||initialRigid>MAX_RIGID_QUERY_INTERVALS||
            !Number.isFinite(headroom)||headroom<1||headroom>4||
            (learning!=='immediate'&&learning!=='hysteresis')||
            !Number.isInteger(shrinkAfter)||shrinkAfter<2||shrinkAfter>32))
            throw Error('Invalid adaptive frame query policy.');
        const budget=this.registry.createFrameQueryBudget(limits,{stopAtStart:this.stopAtStart});
        const ordered=this.order.filter(owner=>byOwner.has(owner)),retained=new Set(ordered);
        for(const owner of byOwner.keys())if(!retained.has(owner))ordered.push(owner);
        // The base round-robin ring rotates independently of adaptive
        // priority, giving equal ages a deterministic rotating tie-break.
        const states=new Map<object,AdaptiveOwnerState>();
        if(adaptive)for(const owner of ordered){
            const kind=byOwner.get(owner)!.kind,prior=this.history.get(owner);
            states.set(owner,prior?.kind===kind&&prior.learning===learning?{...prior}:{kind,deferredFrames:0,
                nextCap:kind==='frozen'?initialPair:initialRigid,lowCostStreak:0,learning});
        }
        const scheduled=adaptive?[...ordered].sort((a,b)=>
            states.get(b)!.deferredFrames-states.get(a)!.deferredFrames):ordered;
        const allocations=new Map<object,{requested:number;effective:number;used:number;frameClipped:boolean;cap:number}>();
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
                    if(state)allocations.set(owner,{requested,effective,used,frameClipped:effective<cap,cap});
                    results.push(Object.freeze({owner,kind:request.kind,status,report,reason:''}));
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
                const hard=state.kind==='frozen'?MAX_PRIMITIVE_PAIR_TESTS:MAX_RIGID_QUERY_INTERVALS;
                const floor=state.kind==='frozen'?initialPair:initialRigid;
                if(r.status==='budget'){
                    state.deferredFrames=Math.min(1000000,age+1);
                    // A denied dispatch has no measured work. Hysteresis
                    // also refuses to interpret a clipped frame remainder
                    // or a caller's smaller cap as an estimate failure.
                    if(stable&&a&&a.used>0&&a.used>=a.effective){
                        if(learning==='immediate')state.nextCap=Math.min(hard,Math.max(state.nextCap,a.used*2));
                        else if(!a.frameClipped&&a.cap===state.nextCap){
                            state.nextCap=Math.min(hard,Math.max(floor,state.nextCap*2));
                            state.lowCostStreak=0;
                        }
                    }
                }else if(r.status==='clear'||r.status==='uncertain'){
                    state.deferredFrames=0;
                    if(a){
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
                    learning,frameClipped:a?.frameClipped??false,lowCostStreak:state.lowCostStreak})});
            }):validated;
            this.history=states;
            return Object.freeze({results:Object.freeze(final),budget:budget.close(),revisionBefore,revisionAfter,
                stable,policy:adaptive?'adaptive':'round-robin',nativeCertified:false,runtimeAuthority:'orbit-sphere'});
        }finally{budget.close();this.busy=false;}
    }
}
