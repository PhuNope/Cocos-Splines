import {Node,Prefab,instantiate} from 'cc';
import type {SplinePrefabPool} from './SplinePrefabPool';
export interface PopulationPlacement {prefab:Prefab;configure:(node:Node)=>void}
/** Ownership transaction, not a general rollback of gameplay side effects. */
export function stagePopulationPlacements(previous:Node|null,parent:Node,placements:readonly PopulationPlacement[],
    pool?:SplinePrefabPool,retirePool=pool):{root:Node;nodes:Node[]}{
    if(!parent||parent.isValid===false)throw Error('Population requires a valid generated parent.');
    if(previous&&(previous===parent||previous.isValid===false))throw Error('Population invalid generated root.');
    let depth=0;
    for(let p:Node|null=parent;p;p=p.parent)if(p===previous||++depth>128)
        throw Error('Population generated parent overlaps its old root.');
    const root=previous||new Node('Spline Objects (Generated)'),old=previous?[...previous.children]:[];
    const staged:{node:Node;active:boolean}[]=[];
    const retire=(node:Node,owner?:SplinePrefabPool)=>{
        if(owner?.release(node))return;
        if(node.isValid!==false){node.active=false;node.removeFromParent();node.destroy();}
    };
    try{
        if(!previous){root.active=false;root.setParent(parent);}
        for(const p of placements){
            if(!p.prefab)throw Error('Population references a missing Prefab slot.');
            if(pool){
                const node=pool.stage(p.prefab,root,p.configure);
                staged.push({node,active:false});
            }else{
                const node=instantiate(p.prefab);
                staged.push({node,active:node.active!==false});
                node.active=false;node.setParent(root);p.configure(node);
            }
        }
        for(const item of staged){
            if(item.node.isValid===false||item.node.parent!==root||item.node.active!==false)
                throw Error('Invalid staged population node.');
        }
        for(const item of staged){if(pool)pool.activate(item.node);else item.node.active=item.active;}
        if(!previous)root.active=true;
    }catch(error){
        for(const {node} of staged)retire(node,pool);
        if(!previous){root.removeFromParent();root.destroy();}
        throw error;
    }
    for(const node of old)retire(node,retirePool);
    return {root,nodes:staged.map(e=>e.node)};
}

export interface PopulationBatchStagePlan {
    previous:Node|null;
    parent:Node;
    placements:readonly PopulationPlacement[];
}
export interface PopulationBatchStageResult {
    root:Node;
    nodes:Node[];
}
/** Editor-only callers own serialization/Undo. This synchronous transaction
 * keeps all original children until every new instance has been configured.
 * Rollback restores original child identity and order; it cannot undo arbitrary
 * prefab script side effects. Old children are destroyed only after publication.
 */
export function stagePopulationBatch(plans:readonly PopulationBatchStagePlan[]):{
    results:PopulationBatchStageResult[];cleanupErrors:string[];
}{
    if(!Array.isArray(plans)||plans.length<1||plans.length>64)throw Error('Invalid population staging batch.');
    const typedPlans:readonly PopulationBatchStagePlan[]=plans;
    const roots=new Set<Node>();
    const under=(node:Node,ancestor:Node):boolean=>{
        let depth=0;
        for(let p:Node|null=node;p;p=p.parent){
            if(p===ancestor)return true;
            if(++depth>128)throw Error('Invalid population parent hierarchy.');
        }
        return false;
    };
    for(const p of typedPlans){
        if(!p||!p.parent||p.parent.isValid===false||!Array.isArray(p.placements)||p.placements.length>2048||
           Array.from<PopulationPlacement>(p.placements).some(x=>!x?.prefab||typeof x.configure!=='function'))
            throw Error('Invalid population batch placement plan.');
        if(p.previous){
            if(p.previous.isValid===false||p.previous.parent!==p.parent||roots.has(p.previous)||
               p.previous.children.length>2048||p.previous.children.some(n=>!n||n.isValid===false))
                throw Error('Invalid or duplicate generated population root.');
            roots.add(p.previous);
        }
    }
    for(const p of typedPlans)for(const root of roots){
        if(under(p.parent,root)||p.previous&&p.previous!==root&&under(p.previous,root))
            throw Error('Overlapping generated population roots/parents.');
    }
    const entries:{root:Node;parent:Node;created:boolean;old:Node[];fresh:{node:Node;active:boolean}[];detaching:boolean}[]=[];
    const cleanupErrors:string[]=[];
    const attempt=(fn:()=>void,errors:string[])=>{try{fn();}catch(e){errors.push(String(e));}};
    try{
        for(const p of typedPlans){
            const root=p.previous??new Node('Spline Objects (Generated)');
            const entry={root,parent:p.parent,created:!p.previous,old:p.previous?[...p.previous.children]:[],
                fresh:[] as {node:Node;active:boolean}[],detaching:false};
            entries.push(entry);
            if(entry.created){root.active=false;root.setParent(p.parent);}
            for(const placement of p.placements){
                const node=instantiate(placement.prefab);
                entry.fresh.push({node,active:node.active!==false});
                node.active=false;node.setParent(root);placement.configure(node);
                if(node.isValid===false||node.parent!==root||node.active!==false)
                    throw Error('Invalid staged batch instance.');
            }
        }
        // Check complete ownership before detaching a single original child.
        for(const e of entries){
            const expected=[...e.old,...e.fresh.map(x=>x.node)];
            if(e.root.isValid===false||e.root.parent!==e.parent||
               e.root.children.length!==expected.length||e.root.children.some((n,i)=>n!==expected[i])||
               expected.some(n=>n.isValid===false)||e.fresh.some(x=>x.node.active!==false))
                throw Error('Population batch hierarchy changed during staging.');
        }
        for(const e of entries){
            e.detaching=true;
            for(const old of e.old)old.removeFromParent();
        }
        for(const e of entries){
            for(const x of e.fresh)x.node.active=x.active;
            if(e.created)e.root.active=true;
        }
        for(const e of entries){
            if(e.root.isValid===false||e.root.parent!==e.parent||
               e.root.children.length!==e.fresh.length||
               e.root.children.some((n,i)=>n!==e.fresh[i].node||n.isValid===false)||
               e.old.some(n=>n.parent!==null||n.isValid===false))
                throw Error('Population batch hierarchy changed during publication.');
        }
    }catch(error){
        const failures:string[]=[];
        for(const e of entries.slice().reverse()){
            for(const x of e.fresh.slice().reverse())attempt(()=>{
                if(x.node.isValid!==false){x.node.active=false;x.node.removeFromParent();x.node.destroy();}
            },failures);
            if(e.created)attempt(()=>{e.root.removeFromParent();e.root.destroy();},failures);
            else if(e.detaching){
                // Reattach all originals in their original order, even if a
                // detach threw after mutating only some of the children.
                for(const old of e.old)attempt(()=>{
                    if(old.isValid===false)throw Error('Original population child was destroyed.');
                    old.removeFromParent();
                },failures);
                for(const old of e.old)attempt(()=>{if(old.isValid!==false)old.setParent(e.root);},failures);
            }
        }
        throw Error(String(error)+(failures.length?'; rollback failed: '+failures.join('; '):''));
    }
    // Irreversible retirement is outside the rollback region. All originals
    // are already detached; report cleanup failures rather than claiming rollback.
    for(const e of entries)for(const old of e.old)attempt(()=>old.destroy(),cleanupErrors);
    return {results:entries.map(e=>({root:e.root,nodes:e.fresh.map(x=>x.node)})),cleanupErrors};
}
