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
