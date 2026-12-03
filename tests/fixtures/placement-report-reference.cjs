'use strict';
// Frozen report construction before fffb54c's successor. The unchanged
// diagnostic summary validator is injected from the actual production module.
function referencePrefabVariants(items,assignments){
 if(!Array.isArray(items)||items.length>2048||!Array.isArray(assignments)||assignments.length>2048)
  throw Error('Invalid Prefab variant summary bounds.');
 const accepted=new Set(items.filter(d=>d.reason==='accepted').map(d=>d.index));
 const bySlot=new Map();
 for(const item of assignments){
  if(!item||!accepted.delete(item.index)||!Number.isSafeInteger(item.prefabSlot)||item.prefabSlot<0)
   throw Error('Invalid accepted Prefab variant assignment.');
  bySlot.set(item.prefabSlot,(bySlot.get(item.prefabSlot)??0)+1);
 }
 if(accepted.size)throw Error('Incomplete accepted Prefab variant assignments.');
 return Array.from(bySlot,([slot,accepted])=>({slot,accepted})).sort((a,b)=>a.slot-b.slot);
}
function referencePlacementReport(items,assignments,graphStages,summarizePlacementDiagnostics){
 const summary=summarizePlacementDiagnostics(items);
 summary.prefabVariants=referencePrefabVariants(items,assignments);
 if(graphStages!==undefined)summary.graphStages=graphStages.map(s=>({...s,examples:s.examples.slice()}));
 const slots=new Map(assignments.map(a=>[a.index,a.prefabSlot]));
 return {summary,rows:items.map(d=>({index:d.index,progress:d.progress,
  position:{x:d.position.x,y:d.position.y,z:d.position.z},radius:d.radius,reason:d.reason,
  prefabSlot:slots.get(d.index)??null}))};
}
module.exports={referencePrefabVariants,referencePlacementReport};
