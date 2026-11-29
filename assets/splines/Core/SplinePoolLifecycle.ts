import {Component,type Node,type Prefab} from 'cc';
export interface SplinePoolContext {readonly node:Node;readonly prefab:Prefab;readonly reused:boolean}
export interface SplinePoolLifecycle {
    onSplinePoolAcquire?(context:SplinePoolContext):void;
    onSplinePoolRelease?(context:SplinePoolContext):void;
}
/** Lifetime epoch is independent of normal disable/enable and restart.
 * Weak keys ensure external tracks do not retain pooled/destroyed followers. */
const epochs=new WeakMap<object,number>();
export const splinePoolEpoch=(follower:object):number=>epochs.get(follower)??0;
export function advanceSplinePoolEpoch(follower:object):void{epochs.set(follower,splinePoolEpoch(follower)+1);}
/** Snapshot the prefab subtree, including inactive children/components.
 * Release visits children first, acquire visits parent first. Hooks must
 * not mutate hierarchy, activate the root or re-enter the pool. */
export function dispatchSplinePoolLifecycle(context:SplinePoolContext,phase:'acquire'|'release'):void{
    const nodes:Node[]=[context.node],components:(Component&SplinePoolLifecycle)[]=[];
    for(let i=0;i<nodes.length;i++){
        const n=nodes[i];
        if(nodes.length>4096||n.isValid===false)throw Error('Invalid or oversized pool hierarchy.');
        for(const c of n.getComponents?.(Component)??[]){
            components.push(c);
            if(components.length>8192)throw Error('Oversized pool component hierarchy.');
        }
        for(const child of n.children)nodes.push(child);
    }
    if(phase==='release')components.reverse();
    for(const c of components){
        const fn=phase==='acquire'?c.onSplinePoolAcquire:c.onSplinePoolRelease;
        fn?.call(c,context);
        if(context.node.active!==false||context.node.isValid===false)throw Error('Pool hook changed root activation or validity.');
    }
}
