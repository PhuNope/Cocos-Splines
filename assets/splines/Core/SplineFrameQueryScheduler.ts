/** Opt-in synchronous round-robin diagnostic scheduler. A caller
 * supplies fresh requests each frame; no motion, queue of old geometry,
 * engine tick hook or runtime clearance authority is introduced. */
import {SplineProximityRegistry,type FrameQueryBudgetLimits,type FrameQueryBudgetSnapshot,
    type FrameRigidQueryOptions,type FrozenFrameSweepPiece,type FrozenFrameSweepReport,type ProximityPlan} from './SplineProximity';
import type {PrimitiveRigidMotion,ProximityPrimitive} from './SplineProximityShapes';

export const MAX_FRAME_QUERY_OWNERS=4096;
export type FrameQueryRequest=
    Readonly<{owner:object;kind:'frozen';pieces:readonly FrozenFrameSweepPiece[];
        safetyGap:number;modelAllowance:number;maxPairTests?:number}>|
    Readonly<{owner:object;kind:'rigid';shape:ProximityPrimitive;motion:PrimitiveRigidMotion;
        safetyGap:number;options?:FrameRigidQueryOptions}>;
export type ScheduledQueryStatus='clear'|'uncertain'|'budget'|'failed'|'stale';
export interface ScheduledQueryResult{
    readonly owner:object;
    readonly kind:FrameQueryRequest['kind'];
    readonly status:ScheduledQueryStatus;
    /** Diagnostic only, including any result invalidated by a publication. */
    readonly report:FrozenFrameSweepReport|ProximityPlan|null;
    readonly reason:string;
}
export interface ScheduledFrameResult{
    readonly results:readonly ScheduledQueryResult[];
    readonly budget:FrameQueryBudgetSnapshot;
    readonly revisionBefore:number;
    readonly revisionAfter:number;
    readonly stable:boolean;
    readonly nativeCertified:false;
    readonly runtimeAuthority:'orbit-sphere';
}
export class SplineFrameQueryScheduler{
    private order:object[]=[];
    private busy=false;
    constructor(private readonly registry:SplineProximityRegistry){}
    /** Remove all retained owner identities between scenes. */
    public reset():void{
        if(this.busy)throw Error('Frame scheduler is busy.');
        this.order=[];
    }
    /** With stable membership, each owner is first once per N frames.
     * Preserve relative order despite input reordering; append new owners
     * and forget absent ones. This guarantees opportunity, not completion
     * of requests larger than the caps, nor safety of subsequent writes. */
    public runFrame(requests:readonly FrameQueryRequest[],limits:FrameQueryBudgetLimits):ScheduledFrameResult{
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
        const budget=this.registry.createFrameQueryBudget(limits);
        const ordered=this.order.filter(owner=>byOwner.has(owner)),retained=new Set(ordered);
        for(const owner of byOwner.keys())if(!retained.has(owner))ordered.push(owner);
        const revisionBefore=this.registry.staticRevision,results:ScheduledQueryResult[]=[];
        this.busy=true;
        try{
            for(const owner of ordered){
                const request=byOwner.get(owner)!;
                try{
                    let report:FrozenFrameSweepReport|ProximityPlan,status:ScheduledQueryStatus;
                    if(request.kind==='frozen'){
                        const r=budget.limitFrozenFramePieces(owner,request.pieces,request.safetyGap,
                            request.modelAllowance,request.maxPairTests);
                        report=r;status=r.status;
                    }else{
                        const r=budget.limitRigidPrimitive(owner,request.shape,request.motion,request.safetyGap,request.options);
                        if(!r.rigidShapeSweep)throw Error('Missing rigid work report.');
                        report=r;status=r.rigidShapeSweep.status;
                    }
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
            const final=stable?results:results.map(r=>r.status==='clear'||r.status==='uncertain'?
                Object.freeze({...r,status:'stale' as const,reason:'Registry publication changed during frame.'}):r);
            return Object.freeze({results:Object.freeze(final),budget:budget.close(),revisionBefore,revisionAfter,
                stable,nativeCertified:false,runtimeAuthority:'orbit-sphere'});
        }finally{budget.close();this.busy=false;}
    }
}
