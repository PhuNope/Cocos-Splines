'use strict';
// Frozen pre-optimization trace from 581572e; test-only, no runtime fallback.
const copyVec=p=>({x:p.x,y:p.y,z:p.z});
function referenceTrace(plan,entries,instances){
        const diagnostics=new Map(),stages=[];
        const queriedRadii=new Map();
        for(const n of plan.nodes){
            const entry=entries.get(n.id),before=n.input===undefined?undefined:entries.get(n.input)?.value,after=entry.value;
            if(after.kind==='path')continue;
            const incoming=before&&before.kind!=='path'?before.points:[],outgoing=after.points;
            if(entry.radii)for(const [index,radius] of entry.radii)queriedRadii.set(index,Math.max(queriedRadii.get(index)??0,radius));
            const kept=new Set(outgoing.map(p=>p.index));
            const rejected=incoming.filter(p=>!kept.has(p.index));
            for(const p of rejected){
                const reason=n.type==='range'?'exclusion':n.type==='surface'?(entry.reasons?.get(p.index)??'surface'):n.type==='obstacle'?'collider':n.type==='sharedOccupancy'?'peer':entry.reasons?.get(p.index);
                if(!reason||diagnostics.has(p.index))throw Error('Population Graph incomplete rejection attribution.');
                diagnostics.set(p.index,{index:p.index,progress:p.progress,position:copyVec(p.position),radius:queriedRadii.get(p.index)??0,reason});
            }
            stages.push({id:n.id,type:n.type,input:incoming.length,output:outgoing.length,rejected:rejected.length,
                examples:rejected.slice(0,3).map(p=>p.index)});
        }
        for(const p of instances)diagnostics.set(p.index,{index:p.index,progress:p.progress,position:copyVec(p.position),radius:queriedRadii.get(p.index)??0,reason:'accepted'});
        return {diagnostics:[...diagnostics.values()].sort((a,b)=>a.index-b.index),stages};
}
module.exports={referenceTrace};
