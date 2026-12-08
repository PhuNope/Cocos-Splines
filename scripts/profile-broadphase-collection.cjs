'use strict';
// Isolate candidate collection (not narrowphase, publication, native physics,
// wall-clock bounds or heap measurements). Both paths use the current grid.
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const p=(x,y=0,z=0)=>({x,y,z});
function profileBroadphaseCollection(Grid,{quick=false}={}){
 const specs=[
  {name:'sparse_local',owners:1024,rounds:24,queries:64},
  {name:'empty_cells',owners:1024,rounds:24,queries:64},
  {name:'dense_bucket',owners:2048,rounds:24,queries:16},
  {name:'oversized_fallback',owners:2048,rounds:24,queries:16},
  {name:'moving_churn',owners:1024,rounds:24,queries:64}
 ];
 const scenarios={};
 for(const original of specs){
  const spec=quick?{...original,owners:64,rounds:4,queries:8}:original;
  const grid=new Grid(8,4096),states=new Map(),owners=Array.from({length:spec.owners},(_,i)=>({i}));
  const position=i=>spec.name==='dense_bucket'?p((i%7)*.1,0,0):p((i%32)*24-384,0,Math.floor(i/32)*24-384);
  const publish=(owner,pos)=>{grid.set(owner,pos);states.set(owner,pos);};
  owners.forEach(owner=>publish(owner,position(owner.i)));
  const cell=v=>Math.floor(v/8);
  const bounds=(round,index)=>{
   const owner=owners[(round*17+index*13)%owners.length],pos=states.get(owner)??position(owner.i);
   if(spec.name==='oversized_fallback')return {owner,min:p(-1e6),max:p(1e6)};
   if(spec.name==='empty_cells')return {owner,min:p(10000+index*24,16,10000),max:p(10001+index*24,17,10001)};
   if(spec.name==='dense_bucket')return {owner,min:p(0),max:p(7,7,7)};
   return {owner,min:p(pos.x-1,-1,pos.z-1),max:p(pos.x+2,1,pos.z+1)};
  };
  const legacy=q=>{
   const result=grid.query(q.min,q.max),map=new Map();
   // The old registry allocated a complete owner Set even on fallback,
   // then independently scanned the registry in publication order.
   for(const id of result.fallback?states.keys():result.owners)
    if(id!==q.owner&&states.has(id))map.set(id,states.get(id));
   return {map,visitedCells:result.visitedCells,fallback:result.fallback,intermediateEntries:result.owners.size};
  };
  const streamed=q=>{
   const map=new Map(),result=grid.visitCandidates(q.min,q.max,id=>{
    if(id!==q.owner&&states.has(id))map.set(id,states.get(id));
   });
   if(result.fallback)for(const [id,pos] of states)if(id!==q.owner)map.set(id,pos);
   return {map,...result,intermediateEntries:0};
  };
  // Independent center-cell membership oracle, deliberately not precise
  // geometric filtering. Neighbor centers in a queried cell must remain.
  const oracle=q=>{
   const lo=[q.min.x,q.min.y,q.min.z].map(cell),hi=[q.max.x,q.max.y,q.max.z].map(cell);
   const count=(hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)*(hi[2]-lo[2]+1),fallback=count>4096;
   const ids=[];
   for(const [id,pos] of states)if(id!==q.owner&&(fallback||
    [pos.x,pos.y,pos.z].map(cell).every((v,i)=>v>=lo[i]&&v<=hi[i])))ids.push(id.i);
   return {ids:ids.sort((a,b)=>a-b),fallback,visitedCells:fallback?0:count};
  };
  const total={queries:0,visitedCells:0,fallbackQueries:0,selectedCandidates:0,legacyIntermediateEntries:0,
   streamedIntermediateEntries:0,maxCandidates:0,maxVisitedCells:0},times={legacy:[],streamed:[]};
  let checksum=0;
  for(let round=-2;round<spec.rounds;round++){
   // Publish/remove outside timed collection. Both policies read exactly
   // the same snapshot. Moving across cells and remove/reinsert exercise order.
   if(spec.name==='moving_churn')for(let i=0;i<Math.min(16,owners.length);i++){
    const owner=owners[((round+2)*19+i)%owners.length];
    if(i%3===0){grid.remove(owner);states.delete(owner);}
    const pos=position(owner.i);
    publish(owner,p(pos.x+(round%2===0?8:-8),pos.y,pos.z));
   }
   const trace=Array.from({length:spec.queries},(_,i)=>bounds(round+2,i));
   // Correctness checks are not included in observational timing.
   for(const q of trace){
    const a=legacy(q),b=streamed(q),expected=oracle(q);
    assert.deepEqual([...a.map.keys()],[...b.map.keys()],spec.name+' candidate order');
    assert.deepEqual([...b.map.keys()].map(id=>id.i).sort((x,y)=>x-y),expected.ids,spec.name+' independent membership');
    assert.equal(b.fallback,expected.fallback);assert.equal(a.fallback,b.fallback);
    assert.equal(b.visitedCells,expected.visitedCells);assert.equal(a.visitedCells,b.visitedCells);
    assert.equal(a.intermediateEntries,a.map.size+(states.has(q.owner)&&
     (expected.fallback||grid.query(q.min,q.max).owners.has(q.owner))?1:0));
    if(round>=0){
     total.queries++;total.visitedCells+=b.visitedCells;total.fallbackQueries+=Number(b.fallback);
     total.selectedCandidates+=b.map.size;total.legacyIntermediateEntries+=a.intermediateEntries;
     total.streamedIntermediateEntries+=b.intermediateEntries;
     total.maxCandidates=Math.max(total.maxCandidates,b.map.size);
     total.maxVisitedCells=Math.max(total.maxVisitedCells,b.visitedCells);
    }
   }
   // Alternate execution order to reduce a systematic warm-cache bias.
   for(const [name,run] of round%2===0?[['legacy',legacy],['streamed',streamed]]:[['streamed',streamed],['legacy',legacy]]){
    const start=performance.now();let selected=0;
    for(const q of trace)selected+=run(q).map.size;
    const elapsed=performance.now()-start;checksum+=selected;
    if(round>=0)times[name].push(elapsed/trace.length);
   }
  }
  assert.equal(total.queries,spec.rounds*spec.queries);
  assert.equal(total.streamedIntermediateEntries,0);
  assert.equal(total.fallbackQueries,spec.name==='oversized_fallback'?total.queries:0);
  if(spec.name==='empty_cells')assert.equal(total.selectedCandidates,0);
  if(spec.name==='dense_bucket'||spec.name==='oversized_fallback'){
   assert.equal(total.selectedCandidates,total.queries*(spec.owners-1));
   assert.equal(total.legacyIntermediateEntries,total.queries*spec.owners);
  }
  const summarize=values=>{
   const sorted=[...values].sort((a,b)=>a-b),at=q=>sorted[Math.ceil(sorted.length*q)-1];
   return {p50:at(.5),p95:at(.95),max:sorted.at(-1)};
  };
  scenarios[spec.name]={configuration:spec,...total,checksum,
   intermediateOwnerEntriesAvoided:total.legacyIntermediateEntries-total.streamedIntermediateEntries,
   batchMeanMsPerQuery:{legacy:summarize(times.legacy),streamed:summarize(times.streamed)}};
  grid.clear();assert.equal(grid.size,0);
 }
 return {schema:'cocos-splines/broadphase-collection/v1',scope:'headless collection only',
  notes:'Legacy Set-returning API on current grid, not an old binary. Entry counts are deterministic operation proxies, not measured bytes or GC. Timings are observational batch means per query, not native latency or a speed gate.',scenarios};
}
module.exports={profileBroadphaseCollection};
