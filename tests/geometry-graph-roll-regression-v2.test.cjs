'use strict';
// Bounded headless acceptance. Timing is observational, not a CI speed gate.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),
 path=require('node:path'),cp=require('node:child_process'),{performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'splines-roll-regression-'));
const v=(x=0,y=0,z=0)=>({x,y,z});
const xyz=(a,i)=>a.slice(i*3,i*3+3);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
function closeArray(a,b,tol=1e-7){
 assert.equal(a.length,b.length);
 for(let i=0;i<a.length;i++)assert(Math.abs(a[i]-b[i])<=tol,'stream mismatch at '+i+': '+a[i]+' != '+b[i]);
}
const line=(count,right=v(1),up=v(0,1))=>Array.from({length:count},(_,i)=>{
 const t=i/(count-1),z=40*t*t;
 return {position:v(0,0,z),forward:v(0,0,1),right:{...right},up:{...up},distance:z};
});
const loop=count=>Array.from({length:count},(_,i)=>{
 const a=i===count-1?0:2*Math.PI*i/(count-1);
 return {position:v(10*Math.cos(a),0,10*Math.sin(a)),right:v(Math.cos(a),0,Math.sin(a)),
  up:v(0,1),forward:v(-Math.sin(a),0,Math.cos(a)),distance:20*Math.PI*i/(count-1)};
});
const context=(frames,closed=false,revision='roll')=>({frames,closed,revision});
const keys=[{progress:0,degrees:15},{progress:.21,degrees:95},{progress:.63,degrees:-45},{progress:1,degrees:375}];
// Independent segment lookup and Rodrigues-equivalent 2D coordinate mapping.
// Do not call the Transform implementation to generate the reference frames.
function oracle(frames,keys,mode,closed){
 const first=frames[0].distance,span=frames[frames.length-1].distance-first;
 return frames.map((f,i)=>{
  const t=(f.distance-first)/span;
  const j=keys.findIndex((k,j)=>j>0&&k.progress>=t);
  assert(j>=1);
  const a=keys[j-1],b=keys[j],u=(t-a.progress)/(b.progress-a.progress);
  const w=mode===1?3*u*u-2*u*u*u:u;
  const angle=(closed&&i===frames.length-1?keys[0].degrees:a.degrees*(1-w)+b.degrees*w)*Math.PI/180;
  const c=Math.cos(angle),s=Math.sin(angle);
  const mix=(x,y)=>v(...['x','y','z'].map(k=>x*f.right[k]+y*f.up[k]));
  return {...f,right:mix(c,s),up:mix(-s,c)};
 });
}
const generators=[
 {id:'geometry',type:'ribbon',width:2,thickness:.12,capEnds:true,uvMetersPerRepeat:2},
 {id:'geometry',type:'tube',radius:.6,radialSegments:12,capEnds:true,uvMetersPerRepeat:2},
 {id:'geometry',type:'extrude',width:1.8,height:.75,profileShape:0,capEnds:true,uvMetersPerRepeat:2},
];
const graph=(generator,rollKeys,mode=0)=>({version:1,output:'output',nodes:[
 {id:'source',type:'spline'},
 {id:'transform',type:'transform',input:'source',frameRollMode:mode,...(rollKeys?{frameRollKeys:rollKeys}:{})},
 {...generator,input:'transform'},{id:'output',type:'output',input:generator.id}
]});
function meshAudit(m){
 const count=m.positions.length/3;
 assert(Number.isInteger(count)&&count>0&&count<=65536);
 assert.equal(m.normals.length,m.positions.length);assert.equal(m.uvs.length,count*2);
 assert(m.indices.length>0&&m.indices.length<=393216&&m.indices.length%3===0);
 for(const stream of [m.positions,m.normals,m.uvs])assert(stream.every(Number.isFinite));
 for(let i=0;i<count;i++)assert(Math.abs(Math.hypot(...xyz(m.normals,i))-1)<1e-6,'non-unit normal');
 for(const i of m.indices)assert(Number.isInteger(i)&&i>=0&&i<count);
 // Positive dot is orientation consistency, not a claim that the
 // frame-derived shading normal is the exact differential surface normal.
 for(let i=0;i<m.indices.length;i+=3){
  const [a,b,c]=m.indices.slice(i,i+3);
  const normal=cross(sub(xyz(m.positions,b),xyz(m.positions,a)),sub(xyz(m.positions,c),xyz(m.positions,a)));
  assert(Math.hypot(...normal)>1e-10,'degenerate triangle at '+i/3);
  const avg=xyz(m.normals,a).map((x,k)=>x+xyz(m.normals,b)[k]+xyz(m.normals,c)[k]);
  assert(dot(normal,avg)>0,'winding disagrees with normals at '+i/3);
 }
}
function seamAudit(m,type){
 const n=m.ringCount;
 if(type==='tube'){
  const stride=m.bands+1;
  for(let j=0;j<stride;j++){
   closeArray(xyz(m.positions,j),xyz(m.positions,(n-1)*stride+j),1e-10);
   closeArray(xyz(m.normals,j),xyz(m.normals,(n-1)*stride+j),1e-10);
  }
  assert.equal(m.positions.length/3,n*stride);
 }else{
  for(let band=0;band<m.bands;band++){
   const base=band*n*2;
   for(let j=0;j<2;j++){
    closeArray(xyz(m.positions,base+j),xyz(m.positions,base+(n-1)*2+j),1e-10);
    closeArray(xyz(m.normals,base+j),xyz(m.normals,base+(n-1)*2+j),1e-10);
   }
  }
  assert.equal(m.positions.length/3,n*m.bands*2);
 }
}
try{
 cp.execFileSync('tsc',['-p',root+'/tsconfig.runtime.json','--noEmit','false','--outDir',tmp],{stdio:'pipe'});
 const {compileGeometryGraph,parseGeometryGraph,GeometryGraphRunner}=require(tmp+'/Core/SplineGeometryGraph.js');
 const run=(raw,ctx)=>new GeometryGraphRunner().evaluate(compileGeometryGraph(raw),ctx);
 const cases=[
  {name:'open',frames:line(257),closed:false},
  {name:'affine',frames:line(257,v(1.8),v(.2,.7)),closed:false},
  {name:'mirrored',frames:line(257,v(-1.8),v(.2,.7)),closed:false},
  {name:'closed',frames:loop(257),closed:true},
  {name:'mirrored-closed',frames:loop(257).map(f=>({...f,position:{...f.position,x:-f.position.x},right:{...f.right,x:-f.right.x},up:{...f.up,x:-f.up.x},forward:{...f.forward,x:-f.forward.x}})),closed:true}
 ];
 let comparisons=0;
 for(const c of cases)for(const generator of generators){
  for(const mode of [0,1]){
   const ctx=context(c.frames,c.closed,c.name),snapshot=JSON.stringify(c.frames);
   const actual=run(graph(generator,keys,mode),ctx);
   const expected=run(graph(generator,null),context(oracle(c.frames,keys,mode,c.closed),c.closed,'oracle'));
   const baseline=run(graph(generator,null),ctx);
   closeArray(actual.positions,expected.positions);closeArray(actual.normals,expected.normals);
   closeArray(actual.uvs,expected.uvs);
   assert.deepEqual(actual.indices,expected.indices);
   assert.deepEqual(actual.uvs,baseline.uvs,'default UVs are unchanged by roll');
   assert.deepEqual(actual.indices,baseline.indices);
   assert.equal(JSON.stringify(c.frames),snapshot);
   meshAudit(actual);
   if(c.closed)seamAudit(actual,generator.type);
   comparisons++;
  }
 }
 // Reflect the entire sampled frame in X. Mesh positions/normals must
 // transform as polar vectors; triangle order reverses exactly once.
 const reflectStream=a=>a.map((x,i)=>i%3===0?-x:x);
 const reflectFrame=f=>({...f,...Object.fromEntries(['position','right','up','forward'].map(k=>[k,{...f[k],x:-f[k].x}]))});
 for(const closed of [false,true])for(const thickness of [0,.12]){
  const g={...generators[0],thickness},frames=closed?loop(129):line(129);
  const raw=graph(g,keys,1);
  const positive=run(raw,context(frames,closed,'positive'));
  const negative=run(raw,context(frames.map(reflectFrame),closed,'negative'));
  closeArray(negative.positions,reflectStream(positive.positions));
  closeArray(negative.normals,reflectStream(positive.normals));
  assert.deepEqual(negative.uvs,positive.uvs);
  for(let i=0;i<positive.indices.length;i+=3)
   assert.deepEqual(negative.indices.slice(i,i+3),[positive.indices[i],positive.indices[i+2],positive.indices[i+1]]);
  meshAudit(negative);if(closed)seamAudit(negative,'ribbon');
 }
 // Reject inconsistent or singular bases atomically rather than producing
 // a half-inside-out mesh. A valid reflected build remains cached.
 {
  const runner=new GeometryGraphRunner(),frames=line(33,v(-1));
  const ctx=context(frames,false,'reflected-good'),p=compileGeometryGraph(graph(generators[0],keys));
  const good=runner.evaluate(p,ctx),metrics=runner.metrics;
  const mixed=frames.map((f,i)=>i===16?{...f,right:v(1)}:f);
  const singular=frames.map((f,i)=>i===16?{...f,right:v()}:f);
  assert.throws(()=>runner.evaluate(p,context(mixed,false,'mixed')),/handedness changed/);
  assert.throws(()=>runner.evaluate(p,context(singular,false,'singular')),/degenerate/);
  assert.deepEqual(runner.metrics,metrics);
  assert.deepEqual(runner.evaluate(p,ctx),good);
  assert.deepEqual(runner.metrics,{computed:0,reused:4,nodes:4});
 }
 // Standalone Road keeps the legacy default; positive frames are identical.
 {
  const {buildRoadGeometry}=require(tmp+'/Core/SplineRoadMath.js');
  const settings={width:2,endWidth:0,shoulderWidth:0,shoulderDrop:0,curbWidth:0,curbHeight:0,
   thickness:.12,capEnds:true,uvLength:2,startProgress:0,endProgress:1};
  const ordinary=line(33),reflected=line(33,v(-1));
  assert.deepEqual(buildRoadGeometry(ordinary,settings),buildRoadGeometry(ordinary,{...settings,correctReflectedBasis:true}));
  const legacy=buildRoadGeometry(reflected,settings);
  assert.deepEqual(legacy,buildRoadGeometry(reflected,{...settings,correctReflectedBasis:false}));
  const fixed=buildRoadGeometry(reflected,{...settings,correctReflectedBasis:true});
  assert.deepEqual(fixed.positions,legacy.positions);assert.deepEqual(fixed.uvs,legacy.uvs);
  assert.notDeepEqual(fixed.indices,legacy.indices);meshAudit(fixed);
 }
 // Differential shading: two full turns over a straight, short centerline.
 // Analytic swept surface tangent is dP/dz=(-k*y,k*x,1).
 {
  const editor=require(root+'/dist/SplineGeometryGraphVisualModel.js');
  const frames=Array.from({length:257},(_,i)=>{
   const z=8*i/256;return {position:v(0,0,z),right:v(1),up:v(0,1),forward:v(0,0,1),distance:z};
  });
  const twist=[{progress:0,degrees:0},{progress:1,degrees:720}],ctx=context(frames,false,'differential');
  for(const generator of [generators[0],generators[2]]){
   const raw=graph(generator,twist),opt=graph({...generator,surfaceNormalMode:1},twist);
   const legacy=run(raw,ctx),fixed=run(opt,ctx);
   assert.deepEqual(run(graph({...generator,surfaceNormalMode:0},twist),ctx),legacy);
   for(const stream of ['positions','indices','uvs'])assert.deepEqual(fixed[stream],legacy[stream]);
   const sideCount=fixed.bands*frames.length*2;
   assert.deepEqual(fixed.normals.slice(sideCount*3),legacy.normals.slice(sideCount*3),'caps untouched');
   const k=Math.PI/2;
   for(let band=0;band<fixed.bands;band++){
    const base=band*frames.length*2+128*2;
    const edge=sub(xyz(fixed.positions,base+1),xyz(fixed.positions,base));
    for(const idx of [base,base+1]){
     const [x,y]=xyz(fixed.positions,idx),tangent=[-k*y,k*x,1];
     const n=xyz(fixed.normals,idx);
     assert(Math.abs(dot(n,tangent))<.001,'analytic longitudinal tangent orthogonality');
     assert(Math.abs(dot(n,edge))<1e-7,'cross-section tangent orthogonality');
     assert(Math.abs(Math.hypot(...n)-1)<1e-7);
    }
   }
   assert.notDeepEqual(fixed.normals,legacy.normals);
   const reflected=frames.map(f=>({...f,right:v(-1)}));
   const mirrored=run(opt,context(reflected,false,'mirrored-differential'));
   closeArray(mirrored.normals,fixed.normals.map((x,i)=>i%3===0?-x:x));
   meshAudit(fixed);meshAudit(mirrored);
   const closed=run(graph({...generator,surfaceNormalMode:1},keys,1),context(loop(257),true,'closed-differential'));
   seamAudit(closed,generator.type);meshAudit(closed);
   const r=new GeometryGraphRunner();
   r.evaluate(compileGeometryGraph(raw),ctx);r.evaluate(compileGeometryGraph(opt),ctx);
   assert.deepEqual(r.metrics,{computed:2,reused:2,nodes:4});
   const json=editor.applyGraphEdit(JSON.stringify(raw),'param',{id:'geometry',key:'surfaceNormalMode',value:1});
   assert.equal(editor.parseGraph(json).map.get('geometry').surfaceNormalMode,1);
   assert.match(editor.renderNodeParameters(json,'geometry'),/Differential/);
   for(const bad of [null,true,'1',.5,2,3]){
    const invalid=graph({...generator,surfaceNormalMode:bad},twist);
    assert.throws(()=>compileGeometryGraph(invalid));assert.throws(()=>editor.parseGraph(JSON.stringify(invalid)));
   }
  }
  const invalid=graph({...generators[1],surfaceNormalMode:1},twist);
  assert.throws(()=>compileGeometryGraph(invalid));assert.throws(()=>editor.parseGraph(JSON.stringify(invalid)));
  // Quad UV island duplication must retain the per-endpoint normals.
  const {buildProfileExtrudeGeometry}=require(tmp+'/Core/SplineProfileExtrudeMath.js');
  const rolled=oracle(frames,twist,0,false).map(f=>({...f,widthFactor:1}));
  const profile=[{x:-.5,y:-.5},{x:.5,y:-.5},{x:.5,y:.5},{x:-.5,y:.5}];
  const settings={width:1.8,height:.75,profileShape:0,capEnds:true,uvMetersPerRepeat:2,profile,surfaceNormalMode:1};
  const strip=buildProfileExtrudeGeometry(rolled,settings,false);
  const quads=buildProfileExtrudeGeometry(rolled,{...settings,profileUV:{sideIslandMode:2}},false);
  for(let band=0;band<strip.bands;band++)for(let i=0;i<frames.length-1;i++){
   const start=band*frames.length*2+i*2,quad=(band*(frames.length-1)+i)*4;
   closeArray(quads.normals.slice(quad*3,quad*3+12),strip.normals.slice(start*3,start*3+12));
  }
 }
 // Run actual installed presets through Core, not just the Visual parser.
 for(const [file,closed] of [['BankingRoadGraph.json',false],['TwistedExtrudeGraph.json',false],['ClosedLoopTwistGraph.json',true]]){
  const plan=parseGeometryGraph(fs.readFileSync(path.join(root,'examples/installable/GeometryGraph',file),'utf8'));
  const m=new GeometryGraphRunner().evaluate(plan,context(closed?loop(257):line(257),closed,file));
  meshAudit(m);
  if(closed)seamAudit(m,'extrude');
 }
 // Branch-local invalidation and atomic rejection after a successful closed build.
 const branch=(rollKeys)=>({version:2,output:'rolled',nodes:[
  {id:'source',type:'spline'},
  {id:'transform',type:'transform',input:'source',frameRollKeys:rollKeys},
  {id:'road',type:'ribbon',input:'transform',width:2},
  {id:'pipe',type:'tube',input:'source',radius:.5,radialSegments:8},
  {id:'rolled',type:'output',input:'road'},{id:'plain',type:'output',input:'pipe'}
 ]});
 const runner=new GeometryGraphRunner(),ctx=context(loop(129),true,'branch');
 runner.setProfilingEnabled(true);
 const initial=runner.evaluateOutputs(compileGeometryGraph(branch(keys)),ctx);
 assert.deepEqual(runner.metrics,{computed:6,reused:0,nodes:6});
 const edited=keys.map((k,i)=>i===1?{...k,degrees:k.degrees+15}:k);
 const plan=compileGeometryGraph(branch(edited));
 const next=runner.evaluateOutputs(plan,ctx);
 assert.deepEqual(runner.metrics,{computed:3,reused:3,nodes:6});
 assert.deepEqual(runner.profile.nodes.filter(n=>!n.cached).map(n=>n.id),['transform','road','rolled']);
 assert.deepEqual(initial.plain,next.plain);assert.notDeepEqual(initial.rolled.positions,next.rolled.positions);
 const last=runner.profile,metrics=runner.metrics;
 const bad=edited.map((k,i)=>i===edited.length-1?{...k,degrees:k.degrees+1}:k);
 assert.throws(()=>runner.evaluateOutputs(compileGeometryGraph(branch(bad)),ctx),/whole number of turns/);
 assert.deepEqual(runner.profile,last);assert.deepEqual(runner.metrics,metrics);
 const stable=runner.evaluateOutputs(plan,ctx);assert.deepEqual(stable,next);
 assert.deepEqual(runner.metrics,{computed:0,reused:6,nodes:6});
 stable.rolled.positions[0]=12345;
 assert.deepEqual(runner.evaluateOutputs(plan,ctx),next);
 // Equal-distance frames with varying roll must fail, even when endpoints match.
 const zero=context([{...line(2)[0]},{...line(2)[0]}],false,'zero');
 assert.throws(()=>run(graph(generators[0],[{progress:0,degrees:0},{progress:.5,degrees:90},{progress:1,degrees:0}]),zero),/nonzero sampled path distance/);
 // Unwrapped variation includes hidden full turns and reversals.
 {
  const r=new GeometryGraphRunner(),g=generators[0],coarse=context(line(2),false,'coarse');
  const evalKeys=(keys,mode=0,ctx=coarse)=>r.evaluate(compileGeometryGraph(graph(g,keys,mode)),ctx);
  const spike=[{progress:0,degrees:0},{progress:.5,degrees:720},{progress:1,degrees:0}];
  const coarseMesh=evalKeys(spike);
  const expected={id:'transform',sampledSegments:1,thresholdDegrees:45,maxTravelDegrees:1440,
   totalTravelDegrees:1440,overBudgetSegments:1,worstSegment:0,recommendedUniformSegments:32,exceedsFrameBudget:false};
  assert.deepEqual(r.rollSamplingDiagnostics,[expected]);
  r.rollSamplingDiagnostics[0].maxTravelDegrees=0;
  assert.deepEqual(evalKeys(spike),coarseMesh);assert.equal(r.metrics.reused,4);
  assert.deepEqual(r.rollSamplingDiagnostics,[expected]);
  evalKeys(spike,1);assert.equal(r.rollSamplingDiagnostics[0].recommendedUniformSegments,48);
  assert.equal(r.rollSamplingDiagnostics[0].maxTravelDegrees,1440);
  const uniform=Array.from({length:33},(_,i)=>({position:v(0,0,i),right:v(1),up:v(0,1),forward:v(0,0,1),distance:i}));
  evalKeys(spike,0,context(uniform,false,'uniform'));
  assert.equal(r.rollSamplingDiagnostics[0].overBudgetSegments,0);
  assert.equal(r.rollSamplingDiagnostics[0].maxTravelDegrees,45);
  const sharp=[{progress:0,degrees:0},{progress:.001,degrees:720},{progress:1,degrees:0}];
  evalKeys(sharp);assert.equal(r.rollSamplingDiagnostics[0].recommendedUniformSegments,16000);
  assert.equal(r.rollSamplingDiagnostics[0].exceedsFrameBudget,true);
  const saved=r.rollSamplingDiagnostics;
  assert.throws(()=>evalKeys([{progress:0,degrees:0},{progress:1,degrees:1}],0,context(loop(9),true,'invalid')),/whole number of turns/);
  assert.deepEqual(r.rollSamplingDiagnostics,saved);
  const scalar=graph(g,null);scalar.nodes[1].frameTwist=360;
  r.evaluate(compileGeometryGraph(scalar),coarse);
  assert.equal(r.rollSamplingDiagnostics[0].maxTravelDegrees,360);
  evalKeys([{progress:0,degrees:30},{progress:1,degrees:30}]);
  assert.equal(r.rollSamplingDiagnostics[0].worstSegment,-1);
  r.evaluate(compileGeometryGraph(graph(g,null)),coarse);assert.deepEqual(r.rollSamplingDiagnostics,[]);
  evalKeys(spike);r.clear();assert.deepEqual(r.rollSamplingDiagnostics,[]);
 }
 // Adaptive refinement: preserve source rings, split hidden reversals,
 // apply the angular budget before evaluating the actual roll.
 {
  const editor=require(root+'/dist/SplineGeometryGraphVisualModel.js');
  const g={...generators[0],thickness:0,capEnds:false};
  const raw=(keys,mode=0,sampling=1)=>{
   const data=graph(g,keys,mode);data.nodes[1].frameRollSampling=sampling;return data;
  };
  const r=new GeometryGraphRunner(),coarse=context(line(2),false,'adaptive-coarse');
  const spike=[{progress:0,degrees:0},{progress:.5,degrees:720},{progress:1,degrees:0}];
  const p=compileGeometryGraph(raw(spike));
  const m=r.evaluate(p,coarse);
  assert.equal(m.ringCount,33);
  assert.equal(r.rollSamplingDiagnostics[0].originalSampledSegments,1);
  assert.equal(r.rollSamplingDiagnostics[0].sampledSegments,32);
  assert.equal(r.rollSamplingDiagnostics[0].overBudgetSegments,0);
  assert.equal(r.rollSamplingDiagnostics[0].maxTravelDegrees,45);
  const old=run(raw(spike,0,0),coarse);
  assert.deepEqual(m.positions.slice(0,6),old.positions.slice(0,6));
  assert.deepEqual(m.positions.slice(-6),old.positions.slice(-6));
  assert.deepEqual(m.uvs.slice(0,4),old.uvs.slice(0,4));
  assert.deepEqual(m.uvs.slice(-4),old.uvs.slice(-4));
  assert.deepEqual(r.evaluate(p,coarse),m);assert.equal(r.metrics.reused,4);
  const smooth=r.evaluate(compileGeometryGraph(raw(spike,1)),coarse);
  assert.equal(smooth.ringCount,49);assert.equal(r.rollSamplingDiagnostics[0].overBudgetSegments,0);
  const sharp=[{progress:0,degrees:0},{progress:.001,degrees:720},{progress:1,degrees:0}];
  const narrow=r.evaluate(compileGeometryGraph(raw(sharp)),coarse);
  assert.equal(narrow.ringCount,33);assert.equal(r.rollSamplingDiagnostics[0].exceedsFrameBudget,true);
  assert.equal(r.rollSamplingDiagnostics[0].overBudgetSegments,0);
  assert(narrow.positions.some((x,i)=>i%3===2&&Math.abs(x-.04)<1e-9),'exact key ring');
  const source=line(11),snapshot=JSON.stringify(source);
  const denseCtx=context(source,false,'adaptive-uneven');
  const varying=[{progress:0,degrees:0},{progress:1,degrees:990}];
  const refined=r.evaluate(compileGeometryGraph(raw(varying)),denseCtx);
  const original=run(raw(varying,0,0),denseCtx);
  assert(refined.ringCount>source.length);assert.equal(r.rollSamplingDiagnostics[0].overBudgetSegments,0);
  for(let i=0;i<source.length;i++){
   const z=source[i].position.z;
   const j=Array.from({length:refined.ringCount},(_,j)=>j).find(j=>refined.positions[j*6+2]===z);
   assert(j!==undefined);assert.deepEqual(refined.positions.slice(j*6,j*6+6),original.positions.slice(i*6,i*6+6));
  }
  assert.equal(JSON.stringify(source),snapshot);
  const closedCtx=context(loop(17),true,'adaptive-closed');
  const closed=r.evaluate(compileGeometryGraph(raw(keys,1)),closedCtx);
  seamAudit(closed,'ribbon');assert.equal(r.rollSamplingDiagnostics[0].overBudgetSegments,0);
  const constant=[{progress:0,degrees:30},{progress:1,degrees:30}];
  assert.deepEqual(run(raw(constant),denseCtx),run(raw(constant,0,0),denseCtx));
  const good=r.evaluate(p,coarse),saved=r.rollSamplingDiagnostics;
  const extreme=Array.from({length:16},(_,i)=>({progress:i/15,degrees:i%2?3960:-3960}));
  assert.throws(()=>r.evaluate(compileGeometryGraph(raw(extreme)),coarse),/exceeds 1025 frames/);
  assert.deepEqual(r.rollSamplingDiagnostics,saved);assert.deepEqual(r.evaluate(p,coarse),good);assert.equal(r.metrics.reused,4);
  const saturated=context(line(1025),false,'adaptive-saturated');
  assert.throws(()=>r.evaluate(compileGeometryGraph(raw(sharp)),saturated),/exceeds 1025 frames/);
  assert.throws(()=>run(raw([{progress:0,degrees:0},{progress:1,degrees:1}]),closedCtx),/whole number of turns/);
  const json=editor.applyGraphEdit(JSON.stringify(raw(spike,0,0)),'param',{id:'transform',key:'frameRollSampling',value:1});
  assert.equal(editor.parseGraph(json).map.get('transform').frameRollSampling,1);
  assert.match(editor.renderNodeParameters(json,'transform'),/Adaptive \(45° per interval\)/);
  for(const bad of [null,true,'1',.5,2]){
   assert.throws(()=>compileGeometryGraph(raw(spike,0,bad)));
   assert.throws(()=>editor.parseGraph(JSON.stringify(raw(spike,0,bad))));
  }
 }
 // Downstream guard: preserve protected rings through safe path nodes.
 // Reject frame-rebuilding operations before they can erase a hidden turn.
 {
  const editor=require(root+'/dist/SplineGeometryGraphVisualModel.js');
  const {supportsGraphLod}=require(tmp+'/Core/SplineGraphLodMath.js');
  const spike=[{progress:0,degrees:0},{progress:.5,degrees:360},{progress:1,degrees:0}];
  const g={...generators[0],thickness:0,capEnds:false};
  const raw=(sampling=1,extras=[])=>{
   const data=graph(g,spike);data.nodes[1].frameRollSampling=sampling;
   let input='transform';
   for(const e of extras){data.nodes.splice(data.nodes.length-2,0,{...e,input});input=e.id;}
   data.nodes.find(n=>n.id==='geometry').input=input;return data;
  };
  const ctx=context(line(9),false,'guard');
  const r=new GeometryGraphRunner(),base=compileGeometryGraph(raw());
  const good=r.evaluate(base,ctx),saved=r.rollSamplingDiagnostics;
  assert.equal(supportsGraphLod(base.nodes),false);
  assert.equal(supportsGraphLod(raw(0).nodes),false);
  assert.equal(supportsGraphLod([{type:'spline'},{type:'ribbon'},{type:'output'}]),true);
  const safe=[{id:'width',type:'width',multiplier:1},{id:'offset',type:'offset',right:0,up:0},
   {id:'constant',type:'transform',frameRoll:0},{id:'reverse',type:'reverse'},{id:'back',type:'reverse'}];
  const kept=r.evaluate(compileGeometryGraph(raw(1,safe)),ctx);
  closeArray(kept.positions,good.positions);closeArray(kept.normals,good.normals);
  assert.deepEqual(kept.indices,good.indices);closeArray(kept.uvs,good.uvs);
  assert.equal(kept.ringCount,good.ringCount);
  const clip=r.evaluate(compileGeometryGraph(raw(1,[{id:'clip',type:'clip',clipStart:.25,clipEnd:.75}])),ctx);
  assert(clip.ringCount>=3&&clip.ringCount<good.ringCount);
  // Retain the exact original rings that fall inside the clipped interval.
  for(let i=0;i<good.ringCount;i++){
   const z=good.positions[i*6+2];
   if(z>10&&z<30){
    const j=Array.from({length:clip.ringCount},(_,j)=>j).find(j=>clip.positions[j*6+2]===z);
    assert(j!==undefined);closeArray(clip.positions.slice(j*6,j*6+6),good.positions.slice(i*6,i*6+6));
   }
  }
  r.evaluate(base,ctx);
  const blocked=[
   {id:'resample',type:'resample',resampleSegments:3},
   {id:'noise',type:'noise',noiseRight:0},
   {id:'conform',type:'conform'},
   {id:'again',type:'transform',frameTwist:360},
   {id:'again',type:'transform',frameTwist:-360,frameRollSampling:1}
  ];
  for(const node of blocked){
   const data=raw(1,[...safe,node]);
   assert.throws(()=>r.evaluate(compileGeometryGraph(data),ctx),/adaptive Roll/);
   assert.deepEqual(r.rollSamplingDiagnostics,saved);
   assert.deepEqual(r.evaluate(base,ctx),good);assert.equal(r.metrics.reused,4);
  }
  const deform=raw();deform.nodes[2]={id:'geometry',type:'meshDeform',input:'transform'};
  assert.throws(()=>r.evaluate(compileGeometryGraph(deform),ctx),/meshDeform cannot preserve/);
  const merge=raw(1,[{id:'join',type:'mergePath',pathInputB:'other'}]);
  merge.nodes.splice(1,0,{id:'other',type:'spline',slot:1});
  const mergeCtx={...ctx,splineSources:[ctx,context(line(9),false,'other')]};
  assert.throws(()=>r.evaluate(compileGeometryGraph(merge),mergeCtx),/mergePath cannot preserve/);
  // Guard either Merge Path port, not only its primary input.
  const join=merge.nodes.find(n=>n.id==='join');join.input='other';join.pathInputB='transform';
  assert.throws(()=>r.evaluate(compileGeometryGraph(merge),mergeCtx),/mergePath cannot preserve/);
  // Legacy graphs can still deliberately discard or reconstruct roll samples.
  const legacy=raw(0,[{id:'resample',type:'resample',resampleSegments:3}]);
  assert.equal(run(legacy,ctx).ringCount,4);
  const legacyThenAdaptive=raw(0,[{id:'again',type:'transform',frameTwist:360,frameRollSampling:1}]);
  assert.throws(()=>run(legacyThenAdaptive,ctx),/multiple varying Roll/);
  const constant=raw(1,[{id:'resample',type:'resample',resampleSegments:3}]);
  constant.nodes[1].frameRollKeys=[{progress:0,degrees:30},{progress:1,degrees:30}];
  assert.equal(run(constant,ctx).ringCount,4);
  // Independent branches remain independent, even when another branch has
  // opted into adaptive roll. Cache hits must not lose the provenance.
  const multi=raw();multi.version=2;
  multi.nodes.push({id:'plainResample',type:'resample',input:'source',resampleSegments:3},
   {id:'plainRoad',type:'ribbon',input:'plainResample',width:2},{id:'plain',type:'output',input:'plainRoad'});
  const multiPlan=compileGeometryGraph(multi);
  const outputs=r.evaluateOutputs(multiPlan,ctx);
  assert.deepEqual(outputs.output,good);assert.equal(outputs.plain.ringCount,4);
  assert.deepEqual(r.evaluateOutputs(multiPlan,ctx),outputs);
  assert.match(editor.renderNodeParameters(JSON.stringify(raw()),'transform'),/protects downstream rings/);
 }
 // Preserve Rings Resample retains original rings and distance coordinates.
 {
  const editor=require(root+'/dist/SplineGeometryGraphVisualModel.js');
  const spike=[{progress:0,degrees:0},{progress:.5,degrees:360},{progress:1,degrees:0}];
  const raw=(g,rollKeys=spike,mode=1,count=3,smooth=0)=>{
   const data=graph(g,rollKeys,smooth);data.nodes[1].frameRollSampling=1;
   if(mode!==null){data.nodes.splice(2,0,{id:'resample',type:'resample',input:'transform',resampleMode:mode,resampleSegments:count});
    data.nodes[3].input='resample';}
   return data;
  };
  const g={...generators[0],thickness:0,capEnds:false},ctx=context(line(2),false,'preserve');
  const r=new GeometryGraphRunner(),base=compileGeometryGraph(raw(g,spike,null));
  const original=r.evaluate(base,ctx);
  assert.equal(original.ringCount,17);
  const data=raw(g),plan=compileGeometryGraph(data);
  const refined=r.evaluate(plan,ctx);
  assert.equal(refined.ringCount,19);
  assert.equal(r.rollSamplingDiagnostics[0].overBudgetSegments,0);
  for(let i=0;i<original.ringCount;i++){
   const z=original.positions[i*6+2];
   const j=Array.from({length:refined.ringCount},(_,k)=>k).find(k=>refined.positions[k*6+2]===z);
   assert(j!==undefined);
   closeArray(refined.positions.slice(j*6,j*6+6),original.positions.slice(i*6,i*6+6),0);
   closeArray(refined.uvs.slice(j*4,j*4+4),original.uvs.slice(i*4,i*4+4),0);
  }
  assert.deepEqual(run(raw(g,spike,1,16),ctx),original,'aligned grid is exact no-op');
  assert.deepEqual(r.evaluate(plan,ctx),refined);assert.equal(r.metrics.reused,5);
  const saved=r.rollSamplingDiagnostics;
  assert.throws(()=>r.evaluate(compileGeometryGraph(raw(g,spike,0)),ctx),/adaptive Roll/);
  const narrow=[{progress:0,degrees:0},{progress:.001,degrees:720},{progress:1,degrees:0}];
  assert.throws(()=>r.evaluate(compileGeometryGraph(raw(g,narrow,1,1024)),ctx),/exceeds 1025 frames/);
  assert.deepEqual(r.rollSamplingDiagnostics,saved);
  assert.deepEqual(r.evaluate(plan,ctx),refined);assert.equal(r.metrics.reused,5);
  const narrowBase=run(raw(g,narrow,null),ctx),narrowRefined=run(raw(g,narrow,1,7),ctx);
  for(let i=0;i<narrowBase.ringCount;i++){
   const z=narrowBase.positions[i*6+2];
   assert(Array.from({length:narrowRefined.ringCount},(_,j)=>narrowRefined.positions[j*6+2]).includes(z));
  }
  for(const mirror of [false,true])for(const generator of generators){
   const frames=loop(33).map(f=>mirror?reflectFrame(f):f);
   const c=context(frames,true,'preserve-loop-'+mirror);
   const before=JSON.stringify(frames);
   const m=run(raw(generator,keys,1,11,1),c);
   const old=run(raw(generator,keys,null,11,1),c);
   assert(m.ringCount>=old.ringCount);seamAudit(m,generator.type);
   assert(m.positions.every(Number.isFinite)&&m.normals.every(Number.isFinite));
   assert.equal(JSON.stringify(frames),before);
  }
  const chain=raw(g);chain.nodes.splice(3,0,{id:'again',type:'resample',input:'resample',resampleMode:1,resampleSegments:5});
  chain.nodes[4].input='again';
  assert(run(chain,ctx).ringCount>=refined.ringCount);
  chain.nodes[3].resampleMode=0;assert.throws(()=>run(chain,ctx),/adaptive Roll/);
  const plain=raw(g,null,0,3),absent=JSON.parse(JSON.stringify(plain));delete absent.nodes[2].resampleMode;
  assert.deepEqual(run(plain,ctx),run(absent,ctx));assert.equal(run(plain,ctx).ringCount,4);
  const edited=editor.applyGraphEdit(JSON.stringify(data),'param',{id:'resample',key:'resampleMode',value:1});
  assert.equal(editor.parseGraph(edited).map.get('resample').resampleMode,1);
  assert.match(editor.renderNodeParameters(edited,'resample'),/Preserve Rings \(add only\)/);
  for(const bad of [null,true,'1',.5,3]){
   const invalid=raw(g,spike,bad===null?1:bad);invalid.nodes[2].resampleMode=bad;
   assert.throws(()=>compileGeometryGraph(invalid),/Resample mode/);
   assert.throws(()=>editor.parseGraph(JSON.stringify(invalid)));
  }
 }
 // Unwrapped authored provenance: key anchors, reversal, closed seam,
 // clipping/refinement and cache isolation. No inferred atan2 or wrapping.
 {
  const spike=[{progress:0,degrees:15},{progress:.23,degrees:735},{progress:.61,degrees:-345},{progress:1,degrees:375}];
  const g={...generators[0],thickness:0,capEnds:false};
  const raw=(rollKeys=spike,smooth=0,extras=[])=>{
   const data=graph(g,rollKeys,smooth);data.nodes[1].frameRollSampling=1;
   let input='transform';
   for(const e of extras){data.nodes.splice(data.nodes.length-2,0,{...e,input});input=e.id;}
   data.nodes.find(n=>n.id==='geometry').input=input;return data;
  };
  const ctx=context(line(9),false,'provenance'),r=new GeometryGraphRunner();
  const plan=compileGeometryGraph(raw());
  const original=r.evaluate(plan,ctx),p=r.getRollPathProvenance('transform');
  assert.equal(p.originId,'transform');assert.equal(p.closed,false);
  assert.equal(p.frames.length,original.ringCount);
  assert.equal(p.frames[0].degrees,15);assert.equal(p.frames.at(-1).degrees,375);
  assert.equal(p.frames.at(-1).travelDegrees,2520);
  const anchors=p.frames.filter(f=>f.keyIndex>=0);
  assert.deepEqual(anchors.map(f=>[f.progress,f.degrees,f.keyIndex]),spike.map((k,i)=>[k.progress,k.degrees,i]));
  assert(p.frames.every((f,i)=>!i||f.travelDegrees>=p.frames[i-1].travelDegrees));
  assert(p.frames.every((f,i)=>!i||f.travelDegrees-p.frames[i-1].travelDegrees<=45+1e-8));
  assert.equal(r.getRollPathProvenance('source'),null);assert.equal(r.getRollPathProvenance('geometry'),null);
  const snapshot=r.getRollPathProvenance('transform');p.frames[0].degrees=999;p.frames.pop();
  assert.deepEqual(r.getRollPathProvenance('transform'),snapshot);
  const nodes=[{id:'width',type:'width',multiplier:1.2},{id:'offset',type:'offset',right:.1},
   {id:'constant',type:'transform',frameRoll:30,pathScale:2,translateX:3},
   {id:'reverse',type:'reverse'},{id:'clip',type:'clip',clipStart:.13,clipEnd:.83},
   {id:'refine',type:'resample',resampleMode:1,resampleSegments:19}];
  const chained=compileGeometryGraph(raw(spike,1,nodes));
  r.evaluate(chained,ctx);
  const authored=r.getRollPathProvenance('transform'),rev=r.getRollPathProvenance('reverse');
  assert.deepEqual(rev.frames.map(f=>f.degrees),authored.frames.map(f=>f.degrees).reverse());
  assert.deepEqual(rev.frames.map(f=>f.travelDegrees),authored.frames.map(f=>f.travelDegrees).reverse());
  const clip=r.getRollPathProvenance('clip'),refine=r.getRollPathProvenance('refine');
  assert.equal(clip.frames[0].distance,0);assert(clip.frames[0].interpolated);
  assert(refine.frames.some(f=>f.interpolated));
  for(const f of refine.frames){
   const i=spike.findIndex((k,i)=>i>0&&k.progress>=f.progress);
   const a=spike[i-1],b=spike[i],t=(f.progress-a.progress)/(b.progress-a.progress),u=t*t*(3-2*t);
   assert(Math.abs(f.degrees-(a.degrees+(b.degrees-a.degrees)*u))<1e-8);
  }
  for(const f of clip.frames)assert(refine.frames.some(x=>JSON.stringify(x)===JSON.stringify(f)));
  r.evaluate(chained,ctx);assert.deepEqual(r.getRollPathProvenance('refine'),refine);
  const invalid=raw(spike,1,[...nodes,{id:'bad',type:'resample',resampleSegments:3}]);
  assert.throws(()=>r.evaluate(compileGeometryGraph(invalid),ctx),/adaptive Roll/);
  assert.deepEqual(r.getRollPathProvenance('refine'),refine);
  // Closed geometric seam is identical, authored final angle is not wrapped.
  for(const turns of [-2,1,2]){
   const k=[{progress:0,degrees:15},{progress:1,degrees:15+turns*360}];
   const mesh=r.evaluate(compileGeometryGraph(raw(k)),context(loop(33),true,'provenance-loop-'+turns));
   seamAudit(mesh,'ribbon');
   const p=r.getRollPathProvenance('transform');
   assert.equal(p.closed,true);assert.equal(p.frames.at(-1).degrees-p.frames[0].degrees,turns*360);
   assert.equal(p.frames.at(-1).travelDegrees,Math.abs(turns*360));
  }
  r.clear();assert.equal(r.getRollPathProvenance('transform'),null);
  // Legacy sampled varying roll carries no certified provenance.
  const legacy=raw();legacy.nodes[1].frameRollSampling=0;
  r.evaluate(compileGeometryGraph(legacy),ctx);assert.equal(r.getRollPathProvenance('transform'),null);
 }
 // Reduction is a subset of protected source rings, with exact
 // distance and key anchors. Independent sampled deviation audit.
 {
  const g={...generators[0],thickness:0,capEnds:false};
  const raw=(k,mode=2,count=8,extras=[],smooth=0,generator=g)=>{
   const data=graph(generator,k,smooth);data.nodes[1].frameRollSampling=1;
   let input='transform';
   for(const e of extras){data.nodes.splice(data.nodes.length-2,0,{...e,input});input=e.id;}
   if(mode!==null){data.nodes.splice(data.nodes.length-2,0,{id:'reduce',type:'resample',resampleMode:mode,resampleSegments:count,input});input='reduce';}
   data.nodes.find(n=>n.id==='geometry').input=input;return data;
  };
  const key=[{progress:0,degrees:0},{progress:.3,degrees:360},{progress:1,degrees:720}];
  const r=new GeometryGraphRunner(),ctx=context(line(257),false,'reduce');
  const base=r.evaluate(compileGeometryGraph(raw(key,null)),ctx),original=r.getRollPathProvenance('transform');
  const plan=compileGeometryGraph(raw(key));
  const reduced=r.evaluate(plan,ctx),p=r.getRollPathProvenance('reduce');
  assert(reduced.ringCount<base.ringCount&&reduced.ringCount>=9);
  const reports=r.rollReductionDiagnostics,d=reports[0];
  assert.equal(reports.length,1);assert.equal(d.id,'reduce');
  assert.equal(d.requestedSegments,8);assert.equal(d.inputRings,base.ringCount);
  assert.equal(d.outputRings,reduced.ringCount);assert.equal(d.removedRings,base.ringCount-reduced.ringCount);
  assert.equal(Object.values(d.stops).reduce((a,b)=>a+b,0),d.outputRings-1);
  assert(d.maxAccepted.travelDegrees<=45+1e-8&&d.maxAccepted.position<=.01&&d.maxAccepted.directionDegrees<=2+1e-9);
  assert(d.maxAccepted.magnitudeRelative<=.01+1e-12&&d.maxAccepted.widthFactor<=.005);
  assert(d.maxAccepted.travelDegrees>0);
  assert.deepEqual(d.limits,{travelDegrees:45,position:.01,directionDegrees:2,magnitudeRelative:.01,widthFactor:.005});
  assert.deepEqual(d.configuredLimits,d.limits);assert.equal(d.referenceRings,d.inputRings);assert.equal(d.referenceRemovedRings,d.removedRings);
  const detached=r.rollReductionDiagnostics;detached[0].stops.travel=999;detached[0].maxAccepted.position=999;detached[0].limits.position=999;detached[0].configuredLimits.position=999;
  assert.deepEqual(r.rollReductionDiagnostics,reports);
  assert.deepEqual(p.frames.filter(f=>f.keyIndex>=0),original.frames.filter(f=>f.keyIndex>=0));
  assert.equal(p.frames.at(-1).travelDegrees,720);
  assert(p.frames.every((f,i)=>!i||Math.abs(f.travelDegrees-p.frames[i-1].travelDegrees)<=45+1e-8));
  // Independent mesh-ring oracle: source positions and UVs of retained
  // rings are exact. Centerline and right-axis errors at omitted samples
  // agree with the published sampled thresholds, without calling Core
  // interpolation. Flat ribbon has two vertices per ring.
  const index=p.frames.map(f=>original.frames.findIndex(x=>x.distance===f.distance));
  const center=(mesh,i)=>xyz(mesh.positions,i*2).map((x,j)=>(x+xyz(mesh.positions,i*2+1)[j])*.5);
  const right=(mesh,i)=>sub(xyz(mesh.positions,i*2+1),xyz(mesh.positions,i*2));
  const normalize=a=>a.map(x=>x/Math.hypot(...a));
  for(let j=0;j<index.length;j++){
   const i=index[j];assert(i>=0);
   closeArray(reduced.positions.slice(j*6,j*6+6),base.positions.slice(i*6,i*6+6),0);
   closeArray(reduced.uvs.slice(j*4,j*4+4),base.uvs.slice(i*4,i*4+4),0);
   if(!j)continue;
   const lo=index[j-1],hi=i;
   for(let k=lo+1;k<hi;k++){
    const t=(original.frames[k].distance-original.frames[lo].distance)/(original.frames[hi].distance-original.frames[lo].distance);
    const lerp=(a,b)=>a.map((x,l)=>x+(b[l]-x)*t);
    assert(Math.hypot(...sub(center(base,k),lerp(center(base,lo),center(base,hi))))<=.01+1e-8);
    const a=normalize(right(base,k)),b=normalize(lerp(right(base,lo),right(base,hi)));
    assert(Math.atan2(Math.hypot(...cross(a,b)),dot(a,b))<=2*Math.PI/180+1e-8);
   }
  }
  assert.deepEqual(r.evaluate(plan,ctx),reduced);assert.equal(r.metrics.reused,5);
  assert.deepEqual(r.getRollPathProvenance('reduce'),p);
  assert.deepEqual(r.rollReductionDiagnostics,reports);
  const plain=raw(key);plain.nodes[1].frameRollSampling=0;
  assert.throws(()=>r.evaluate(compileGeometryGraph(plain),ctx),/requires a varying Adaptive Roll/);
  assert.deepEqual(r.getRollPathProvenance('reduce'),p);
  assert.deepEqual(r.rollReductionDiagnostics,reports);
  // Nonuniform source, negative turns and reversals. Key anchors survive
  // even when the net signed angle hides a large cumulative travel.
  const spike=[{progress:0,degrees:0},{progress:.01,degrees:360},{progress:.55,degrees:-360},{progress:1,degrees:0}];
  for(const mirror of [false,true])for(const generator of generators){
   const frames=loop(257).map(f=>mirror?reflectFrame(f):f);
   const c=context(frames,true,'reduce-loop-'+mirror);
   const data=raw(spike,2,12,[{id:'reverse',type:'reverse'}],1,generator);
   const m=r.evaluate(compileGeometryGraph(data),c);
   seamAudit(m,generator.type);
   const before=r.getRollPathProvenance('reverse'),after=r.getRollPathProvenance('reduce');
   assert(after.frames.length<=before.frames.length);
   assert.deepEqual(after.frames.filter(f=>f.keyIndex>=0),before.frames.filter(f=>f.keyIndex>=0));
   assert(after.frames.every((f,i)=>!i||Math.abs(f.travelDegrees-after.frames[i-1].travelDegrees)<=45+1e-8));
   assert(m.positions.every(Number.isFinite)&&m.normals.every(Number.isFinite));
  }
  // A high-frequency displacement cannot be removed just because the
  // authored roll varies slowly. Tight position threshold retains rings.
  const zig=line(65).map((f,i)=>({...f,position:{...f.position,x:i%2?.2:0}}));
  const slow=[{progress:0,degrees:0},{progress:1,degrees:10}];
  const zigCtx=context(zig,false,'reduce-zig');
  assert.equal(r.evaluate(compileGeometryGraph(raw(slow,2,3)),zigCtx).ringCount,65);
  const zigReport=r.rollReductionDiagnostics[0];assert.equal(zigReport.removedRings,0);
  assert(zigReport.stops.position>0);assert(Object.values(zigReport.maxAccepted).every(x=>x===0));
  const width=[{id:'width',type:'width',widthKeys:[{progress:0,multiplier:1},{progress:.5,multiplier:3},{progress:1,multiplier:1}]}];
  const withWidth=run(raw(slow,2,8,width,1),ctx);
  assert(withWidth.ringCount>=9&&withWidth.ringCount<=257);
  // More requested segments than source is an exact no-op; no insertion.
  assert.deepEqual(r.evaluate(compileGeometryGraph(raw(key,2,1024)),ctx),base);
  assert.equal(r.rollReductionDiagnostics[0].stops.target,base.ringCount-1);
  assert.equal(r.rollReductionDiagnostics[0].removedRings,0);
  r.clear();assert.deepEqual(r.rollReductionDiagnostics,[]);
  const chain=raw(key);chain.nodes.splice(3,0,{id:'second',type:'resample',resampleMode:2,resampleSegments:3,input:'reduce'});
  chain.nodes[4].input='second';assert(run(chain,ctx).ringCount<=reduced.ringCount);
  chain.nodes[3].resampleMode=0;assert.throws(()=>run(chain,ctx),/adaptive Roll/);
  const editor=require(root+'/dist/SplineGeometryGraphVisualModel.js');
  assert.match(editor.renderNodeParameters(JSON.stringify(raw(key)),'reduce'),/Reduce Roll Rings/);
  assert.equal(editor.parseGraph(JSON.stringify(raw(key))).map.get('reduce').resampleMode,2);
  // Explicit defaults are exact mesh/diagnostic parity with omitted fields.
  const configured=raw(key),defaults={"resamplePositionTolerance":0.01,"resampleDirectionTolerance":2,"resampleMagnitudeTolerance":0.01,"resampleWidthTolerance":0.005};
  Object.assign(configured.nodes.find(n=>n.id==='reduce'),defaults);
  assert.deepEqual(r.evaluate(compileGeometryGraph(configured),ctx),reduced);
  assert.deepEqual(r.rollReductionDiagnostics,reports);
  // Controlled alternating displacement: default retains all rings, while
  // relaxed position tolerance can skip some. All other guards stay active.
  const smallZig=context(line(65).map((f,i)=>({...f,position:{...f.position,x:i%2?.03:0}})),false,'small-zig');
  const strict=raw(slow,2,3);
  const strictMesh=r.evaluate(compileGeometryGraph(strict),smallZig);
  assert.equal(strictMesh.ringCount,65);
  const relaxed=raw(slow,2,3);Object.assign(relaxed.nodes.find(n=>n.id==='reduce'),{resamplePositionTolerance:.1});
  const relaxedMesh=r.evaluate(compileGeometryGraph(relaxed),smallZig),relaxedReport=r.rollReductionDiagnostics[0];
  assert(relaxedMesh.ringCount<strictMesh.ringCount);
  assert.equal(relaxedReport.limits.position,.1);
  assert(relaxedReport.maxAccepted.position>.01&&relaxedReport.maxAccepted.position<=.1);
  assert(relaxedReport.maxAccepted.travelDegrees<=45+1e-8);
  const ui=editor.renderNodeParameters(JSON.stringify(relaxed),'reduce');
  const fields=[["resamplePositionTolerance",0.1],["resampleDirectionTolerance",10],["resampleMagnitudeTolerance",0.05],["resampleWidthTolerance",0.05]];
  for(const [name,max] of fields){
   assert(ui.includes('data-graph-param="'+name+'"'));
   for(const invalid of [null,true,'0',-1,max+1,NaN,Infinity]){
    const bad=raw(key);bad.nodes.find(n=>n.id==='reduce')[name]=invalid;
    assert.throws(()=>compileGeometryGraph(bad),/Resample/);
    assert.throws(()=>editor.parseGraph(JSON.stringify(bad)));
   }
   for(const value of [0,max]){
    const edited=editor.applyGraphEdit(JSON.stringify(raw(key)),'param',{id:'reduce',key:name,value});
    assert.equal(editor.parseGraph(edited).map.get('reduce')[name],value);
    compileGeometryGraph(JSON.parse(edited));
   }
  }
  // Switching modes keeps validated dormant settings; no effect until mode 2.
  const dormant=editor.applyGraphEdit(JSON.stringify(relaxed),'param',{id:'reduce',key:'resampleMode',value:1});
  assert.equal(editor.parseGraph(dormant).map.get('reduce').resamplePositionTolerance,.1);
  assert(!editor.renderNodeParameters(dormant,'reduce').includes('data-graph-param="resamplePositionTolerance"'));
  assert.deepEqual(run(JSON.parse(dormant),smallZig),run(raw(slow,1,3),smallZig));
  assert.throws(()=>editor.applyGraphEdit(dormant,'param',{id:'reduce',key:'resamplePositionTolerance',value:.01}),/does not support/);
  const reactivated=editor.applyGraphEdit(dormant,'param',{id:'reduce',key:'resampleMode',value:2});
  assert.deepEqual(run(JSON.parse(reactivated),smallZig),relaxedMesh);
  // A failed limit edit must not replace the last valid cached result.
  const invalid=raw(slow,2,3);invalid.nodes.find(n=>n.id==='reduce').resamplePositionTolerance=.101;
  assert.throws(()=>r.evaluate(invalid,smallZig),/Resample/);
  assert.deepEqual(r.rollReductionDiagnostics[0],relaxedReport);
  // Direct chains share the original reference and cannot relax an
  // earlier effective budget. Independently reconstruct original centers.
  const chained=(first,second,between)=>{
   const data=JSON.parse(JSON.stringify(first));
   const i=data.nodes.findIndex(n=>n.id==='geometry');
   if(between)data.nodes.splice(i,0,{...between,input:'reduce'});
   const j=data.nodes.findIndex(n=>n.id==='geometry');
   data.nodes.splice(j,0,{id:'second',type:'resample',resampleMode:2,input:between?between.id:'reduce',...second});
   data.nodes.find(n=>n.id==='geometry').input='second';return data;
  };
  const waveCtx=context(line(257).map(f=>({...f,position:{...f.position,x:.02*Math.sin(f.distance*1.2)}})),false,'cumulative-wave');
  const first=raw(slow,2,32);
  const waveBase=r.evaluate(compileGeometryGraph(raw(slow,null)),waveCtx),waveRef=r.getRollPathProvenance('transform');
  const firstMesh=r.evaluate(compileGeometryGraph(first),waveCtx);
  assert(firstMesh.ringCount<waveBase.ringCount);
  const two=chained(first,{resampleSegments:3,resamplePositionTolerance:.1,resampleDirectionTolerance:10});
  const twoPlan=compileGeometryGraph(two),twoMesh=r.evaluate(twoPlan,waveCtx),twoReports=r.rollReductionDiagnostics;
  const second=twoReports.find(d=>d.id==='second'),after=r.getRollPathProvenance('second');
  assert(twoMesh.ringCount<=firstMesh.ringCount);
  assert.equal(second.referenceRings,waveBase.ringCount);
  assert.equal(second.inputRings,firstMesh.ringCount);
  assert.equal(second.referenceRemovedRings,waveBase.ringCount-twoMesh.ringCount);
  assert.equal(second.configuredLimits.position,.1);assert.equal(second.limits.position,.01);
  assert.equal(second.configuredLimits.directionDegrees,10);assert.equal(second.limits.directionDegrees,2);
  let maxError=0;
  const mapping=after.frames.map(f=>waveRef.frames.findIndex(q=>q.distance===f.distance));
  for(let j=1;j<mapping.length;j++){
   const lo=mapping[j-1],hi=mapping[j];
   assert(lo>=0&&hi>lo);
   for(let k=lo+1;k<hi;k++){
    const t=(waveRef.frames[k].distance-waveRef.frames[lo].distance)/(waveRef.frames[hi].distance-waveRef.frames[lo].distance);
    const a=center(waveBase,lo),b=center(waveBase,hi),expected=a.map((x,l)=>x+(b[l]-x)*t);
    maxError=Math.max(maxError,Math.hypot(...sub(center(waveBase,k),expected)));
   }
  }
  assert(maxError<=.01+1e-8);
  assert(Math.abs(second.maxAccepted.position-maxError)<1e-8);
  assert.deepEqual(r.evaluate(twoPlan,waveCtx),twoMesh);assert.deepEqual(r.rollReductionDiagnostics,twoReports);
  // A chained no-op still reports prior omissions and rechecks them.
  const noOp=chained(first,{resampleSegments:1024});
  assert.deepEqual(r.evaluate(compileGeometryGraph(noOp),waveCtx),firstMesh);
  const noOpReport=r.rollReductionDiagnostics.find(d=>d.id==='second');
  assert.equal(noOpReport.removedRings,0);assert(noOpReport.referenceRemovedRings>0);
  assert.deepEqual(noOpReport.maxAccepted,r.rollReductionDiagnostics.find(d=>d.id==='reduce').maxAccepted);
  // Zero tolerance after nonzero earlier error must fail even with no
  // additional removals; keep last successful cache and report.
  const tighter=chained(relaxed,{resampleSegments:1024,resamplePositionTolerance:0});
  r.evaluate(compileGeometryGraph(relaxed),smallZig);const saved=r.rollReductionDiagnostics;
  assert.throws(()=>r.evaluate(compileGeometryGraph(tighter),smallZig),/cumulative sampled limits/);
  assert.deepEqual(r.rollReductionDiagnostics,saved);
  // Changed intermediate paths block re-reduction; identity Clip and
  // a first no-op do not erase or manufacture cumulative history.
  for(const between of [{id:'mid',type:'width',multiplier:2},
   {id:'mid',type:'reverse'},{id:'mid',type:'clip',clipStart:.1,clipEnd:.9}]){
   assert.throws(()=>r.evaluate(compileGeometryGraph(chained(first,{resampleSegments:3},between)),waveCtx),/intervening path change/);
   assert.deepEqual(r.rollReductionDiagnostics,saved);
  }
  const identity=chained(first,{resampleSegments:3,resamplePositionTolerance:.1,resampleDirectionTolerance:10},{id:'mid',type:'clip',clipStart:0,clipEnd:1});
  assert.deepEqual(run(identity,waveCtx),twoMesh);
  const initialNoop=raw(slow,2,1024);initialNoop.nodes.find(n=>n.id==='reduce').resamplePositionTolerance=0;
  const afterNoop=chained(initialNoop,{resampleSegments:3,resamplePositionTolerance:.1},{id:'mid',type:'width',multiplier:2});
  r.evaluate(compileGeometryGraph(afterNoop),smallZig);
  assert.equal(r.rollReductionDiagnostics.find(d=>d.id==='second').limits.position,.1);
 }
 // Roll-aware LOD must preserve full upstream evaluation, nested rings,
 // UVs, closed seams and independent branches. Compare with explicit
 // equivalent consecutive reduction nodes, not source decimation.
 {
  const {supportsGraphLod,supportsRollAwareGraphLod}=require(tmp+'/Core/SplineGraphLodMath.js');
  const keys=[{progress:0,degrees:0},{progress:.3,degrees:360},{progress:1,degrees:720}];
  const raw=(g,k=keys)=>{const d=graph(g,k);d.nodes[1].frameRollSampling=1;return d;};
  const g={...generators[0],thickness:0,capEnds:false};
  const data=raw(g),plan=compileGeometryGraph(data),ctx=context(line(257),false,'roll-lod');
  assert.equal(supportsGraphLod(plan.nodes),false);assert.equal(supportsRollAwareGraphLod(plan.nodes),true);
  const r=new GeometryGraphRunner(),full=r.evaluate(plan,ctx),reference=r.getRollPathProvenance('transform');
  assert.deepEqual(r.rollLodDiagnostics,[]);
  const medium=r.evaluate(plan,{...ctx,rollLodLevel:1}),mediumReports=r.rollLodDiagnostics;
  const far=r.evaluate(plan,{...ctx,rollLodLevel:2}),farReports=r.rollLodDiagnostics;
  assert(medium.ringCount<full.ringCount&&far.ringCount<=medium.ringCount);
  assert.equal(mediumReports.length,1);assert.equal(farReports.length,1);
  const md=mediumReports[0],fd=farReports[0];
  assert.equal(md.id,'geometry');assert.equal(md.level,1);assert.equal(fd.level,2);
  assert.equal(md.inputRings,full.ringCount);assert.equal(fd.inputRings,full.ringCount);
  assert.equal(md.outputRings,medium.ringCount);assert.equal(fd.outputRings,far.ringCount);
  assert.equal(md.stages.length,1);assert.equal(fd.stages.length,2);
  assert.deepEqual(fd.stages[0],md.stages[0]);
  assert.equal(fd.stages[1].inputRings,medium.ringCount);
  assert.equal(fd.stages[1].referenceRings,full.ringCount);
  assert.equal(fd.stages[1].referenceRemovedRings,full.ringCount-far.ringCount);
  assert.deepEqual(r.rollReductionDiagnostics,[]); // implicit LOD != authored reducer
  const mutated=r.rollLodDiagnostics;mutated[0].stages[0].stops.end=-99;
  mutated[0].stages[1].limits.position=-99;mutated[0].stages.pop();
  assert.deepEqual(r.rollLodDiagnostics,farReports);
  assert.deepEqual(r.getRollPathProvenance('transform'),reference);
  const ringIndices=(m,base)=>Array.from({length:m.ringCount},(_,i)=>{
   const j=Array.from({length:base.ringCount},(_,k)=>k).find(k=>base.positions[k*6+2]===m.positions[i*6+2]);
   assert(j!==undefined);closeArray(m.positions.slice(i*6,i*6+6),base.positions.slice(j*6,j*6+6),0);
   closeArray(m.uvs.slice(i*4,i*4+4),base.uvs.slice(j*4,j*4+4),0);return j;
  });
  const mi=ringIndices(medium,full),fi=ringIndices(far,full);
  assert(fi.every(i=>mi.includes(i)));
  for(const f of reference.frames.filter(f=>f.keyIndex>=0))
   assert(fi.includes(reference.frames.indexOf(f)));
  for(let i=1;i<fi.length;i++)assert(Math.abs(reference.frames[fi[i]].travelDegrees-reference.frames[fi[i-1]].travelDegrees)<=45+1e-8);
  const explicit=raw(g),segments=reference.frames.length-1;
  explicit.nodes.splice(2,0,{id:'medium',type:'resample',input:'transform',resampleMode:2,resampleSegments:Math.max(3,Math.ceil(segments/2))},
   {id:'far',type:'resample',input:'medium',resampleMode:2,resampleSegments:Math.max(3,Math.ceil(segments/4))});
  explicit.nodes.find(n=>n.id==='geometry').input='far';
  const explicitRunner=new GeometryGraphRunner();
  assert.deepEqual(explicitRunner.evaluate(compileGeometryGraph(explicit),ctx),far);
  assert.deepEqual(fd.stages,explicitRunner.rollReductionDiagnostics.map(d=>({...d,id:'geometry'})));
  assert.deepEqual(r.evaluate(plan,{...ctx,rollLodLevel:2}),far);assert.equal(r.metrics.reused,4);
  assert.deepEqual(r.rollLodDiagnostics,farReports);
  for(const level of [null,0,3,true,'1'])assert.throws(()=>r.evaluate(plan,{...ctx,rollLodLevel:level}),/Roll LOD/);
  assert.deepEqual(r.rollLodDiagnostics,farReports);
  const stats={id:'geometry',vertices:far.positions.length/3,indices:far.indices.length,triangles:far.indices.length/3};
  assert.deepEqual(r.getMeshStatistics('geometry'),stats);
  assert.deepEqual(r.getMeshStatistics('output'),{...stats,id:'output'});
  assert.equal(r.getMeshStatistics('transform'),null);
  assert.equal(r.getMeshStatistics('missing'),null);
  r.getMeshStatistics('geometry').vertices=-1;
  assert.deepEqual(r.getMeshStatistics('geometry'),stats);
  assert.deepEqual(r.evaluate(plan,ctx),full);assert.deepEqual(r.rollLodDiagnostics,[]);
  const legacy=raw(g);legacy.nodes[1].frameRollSampling=0;
  assert.equal(supportsRollAwareGraphLod(legacy.nodes),false);
  assert.throws(()=>r.evaluate(compileGeometryGraph(legacy),{...ctx,rollLodLevel:1}),/Roll LOD/);
  assert.equal(supportsRollAwareGraphLod(explicit.nodes),true);
   // Authored LOD0 reductions keep the first effective reference through
   // both implicit stages. Compare against an explicit extended chain.
   {
    const data=raw(g,[{progress:0,degrees:0},{progress:1,degrees:90}]);
    data.nodes.splice(2,0,{id:'authored',type:'resample',input:'transform',resampleMode:2,resampleSegments:128,
      resamplePositionTolerance:.005,resampleDirectionTolerance:1});
    data.nodes.find(n=>n.id==='geometry').input='authored';
    const p=compileGeometryGraph(data),rr=new GeometryGraphRunner();
    assert(supportsRollAwareGraphLod(p.nodes));
    const a=rr.evaluate(p,ctx),auth=rr.rollReductionDiagnostics[0];
    assert(auth.referenceRings>a.ringCount);
    const mid=rr.evaluate(p,{...ctx,rollLodLevel:1}),md=rr.rollLodDiagnostics[0];
    const far=rr.evaluate(p,{...ctx,rollLodLevel:2}),fd=rr.rollLodDiagnostics[0];
    assert(far.ringCount<=mid.ringCount&&mid.ringCount<=a.ringCount);
    assert.deepEqual(rr.rollReductionDiagnostics,[auth]);
    assert.deepEqual(fd.stages[0],md.stages[0]);
    for(const s of fd.stages){
     assert.equal(s.referenceRings,auth.referenceRings);
     assert.equal(s.referenceRemovedRings,auth.referenceRings-s.outputRings);
     assert.equal(s.limits.position,.005);assert.equal(s.limits.directionDegrees,1);
     assert.equal(s.configuredLimits.position,.01);assert.equal(s.configuredLimits.directionDegrees,2);
    }
    const chain=JSON.parse(JSON.stringify(data)),at=chain.nodes.findIndex(n=>n.id==='geometry'),n=a.ringCount-1;
    chain.nodes.splice(at,0,{id:'medLod',type:'resample',input:'authored',resampleMode:2,resampleSegments:Math.max(3,Math.ceil(n/2))},
     {id:'farLod',type:'resample',input:'medLod',resampleMode:2,resampleSegments:Math.max(3,Math.ceil(n/4))});
    chain.nodes.find(n=>n.id==='geometry').input='farLod';
    const explicitRunner=new GeometryGraphRunner();
    assert.deepEqual(explicitRunner.evaluate(compileGeometryGraph(chain),ctx),far);
    assert.deepEqual(fd.stages,explicitRunner.rollReductionDiagnostics.slice(1).map(s=>({...s,id:'geometry'})));
    assert.deepEqual(rr.evaluate(p,{...ctx,rollLodLevel:2}),far);
    assert.deepEqual(rr.rollLodDiagnostics,[fd]);
    const loose=JSON.parse(JSON.stringify(data));loose.nodes.find(n=>n.id==='authored').resamplePositionTolerance=.02;
    assert(!supportsRollAwareGraphLod(loose.nodes));
    assert.throws(()=>rr.evaluate(compileGeometryGraph(loose),{...ctx,rollLodLevel:2}),/Roll LOD/);
    assert.deepEqual(rr.rollLodDiagnostics,[fd]);
    const barrier=JSON.parse(JSON.stringify(data));barrier.nodes.splice(at,0,{id:'change',type:'width',input:'authored',multiplier:2});
    barrier.nodes.find(n=>n.id==='geometry').input='change';assert(!supportsRollAwareGraphLod(barrier.nodes));
    const noop=JSON.parse(JSON.stringify(data));noop.nodes.find(n=>n.id==='authored').resampleSegments=1024;
    const np=compileGeometryGraph(noop);assert(supportsRollAwareGraphLod(np.nodes));
    rr.evaluate(np,{...ctx,rollLodLevel:2});
    assert.equal(rr.rollLodDiagnostics[0].stages[0].limits.position,.01);
    assert.deepEqual(rr.evaluate(p,ctx),a);assert.deepEqual(rr.rollLodDiagnostics,[]);
   }
   // All newly admitted operations run at full resolution before reduction.
   {
   const chained=(before,after,generator=g)=>{
    const d=raw(generator),link=(nodes,input)=>nodes.map(n=>{const result={...n,input};input=n.id;return result;});
    const upstream=link(before,'source'),roll={...d.nodes[1],input:upstream.length?upstream[upstream.length-1].id:'source'};
    const downstream=link(after,'transform');
    d.nodes=[d.nodes[0],...upstream,roll,...downstream,{...d.nodes[2],input:downstream.length?downstream[downstream.length-1].id:'transform'},d.nodes[3]];
    return d;
   };
   const cases=[
    [[{id:'pre',type:'clip',clipStart:.1,clipEnd:.9}],[]],
    [[],[{id:'post',type:'clip',clipStart:.13,clipEnd:.83}]],
    [[{id:'pre',type:'resample',resampleMode:1,resampleSegments:31}],[]],
    [[],[{id:'post',type:'resample',resampleMode:1,resampleSegments:31}]],
    [[{id:'pre',type:'transform',pathScale:1.2,translateX:2}],[]],
    [[],[{id:'post',type:'transform',frameRoll:35,pathScale:1.3,rotateZ:15}]],
    [[],[{id:'constant',type:'transform',frameRollKeys:[{progress:0,degrees:20},{progress:1,degrees:20}]},
      {id:'reverse',type:'reverse'},{id:'clip',type:'clip',clipStart:.15,clipEnd:.85},
      {id:'refine',type:'resample',resampleMode:1,resampleSegments:37}]],
   ];
   for(const [before,after] of cases){
    const d=chained(before,after),p=compileGeometryGraph(d),rr=new GeometryGraphRunner();
    assert(supportsRollAwareGraphLod(p.nodes));assert(!supportsGraphLod(p.nodes));
    const a=rr.evaluate(p,ctx),input=d.nodes.find(n=>n.id==='geometry').input;
    const prov=rr.getRollPathProvenance(input),n=prov.frames.length-1;
    const b=rr.evaluate(p,{...ctx,rollLodLevel:1}),md=rr.rollLodDiagnostics[0];
    const f=rr.evaluate(p,{...ctx,rollLodLevel:2}),fd=rr.rollLodDiagnostics[0];
    assert.equal(a.ringCount,n+1);assert(b.ringCount<=a.ringCount&&f.ringCount<=b.ringCount);
    assert.equal(fd.stages[1].referenceRings,a.ringCount);assert.deepEqual(fd.stages[0],md.stages[0]);
    assert.deepEqual(rr.getRollPathProvenance(input),prov);
    const explicit=JSON.parse(JSON.stringify(d)),at=explicit.nodes.findIndex(n=>n.id==='geometry');
    explicit.nodes.splice(at,0,{id:'medLod',type:'resample',input,resampleMode:2,resampleSegments:Math.max(3,Math.ceil(n/2))},
     {id:'farLod',type:'resample',input:'medLod',resampleMode:2,resampleSegments:Math.max(3,Math.ceil(n/4))});
    explicit.nodes.find(n=>n.id==='geometry').input='farLod';
    assert.deepEqual(rr.evaluate(compileGeometryGraph(explicit),ctx),f);
    const tuples=m=>Array.from({length:m.positions.length/3},(_,i)=>JSON.stringify([...m.positions.slice(i*3,i*3+3),...m.uvs.slice(i*2,i*2+2)]));
    const all=new Set(tuples(a)),mid=new Set(tuples(b));
    assert(tuples(b).every(x=>all.has(x)));assert(tuples(f).every(x=>mid.has(x)));
    assert.deepEqual(rr.evaluate(p,ctx),a);
   }
   for(const generator of generators){
    const d=chained([],[{id:'constant',type:'transform',frameRoll:30},
     {id:'refine',type:'resample',resampleMode:1,resampleSegments:29},
     {id:'clip',type:'clip',clipStart:0,clipEnd:1}],generator);
    const p=compileGeometryGraph(d),rr=new GeometryGraphRunner(),c=context(loop(257).map(reflectFrame),true,'expanded-closed');
    assert(supportsRollAwareGraphLod(p.nodes));
    const a=rr.evaluate(p,c),b=rr.evaluate(p,{...c,rollLodLevel:1}),f=rr.evaluate(p,{...c,rollLodLevel:2});
    assert(f.ringCount<=b.ringCount&&b.ringCount<=a.ringCount);seamAudit(f,generator.type);
   }
   for(const op of [{id:'bad',type:'resample',resampleMode:0},{id:'bad',type:'resample',resampleMode:2,resamplePositionTolerance:.02},
     {id:'bad',type:'transform',frameTwist:90,frameRollSampling:1},{id:'bad',type:'transform',frameTwist:90},
     {id:'bad',type:'noise'},{id:'bad',type:'conform'}]){
    for(const [before,after] of [[[op],[]],[[],[op]]]){
     const d=chained(before,after);assert(!supportsRollAwareGraphLod(d.nodes));
    }
   }
   }

  for(const generator of generators)for(const mirror of [false,true]){
   const c=context(loop(257).map(f=>mirror?reflectFrame(f):f),true,'roll-lod-'+mirror);
   const p=compileGeometryGraph(raw(generator)),a=r.evaluate(p,c),b=r.evaluate(p,{...c,rollLodLevel:1}),d=r.evaluate(p,{...c,rollLodLevel:2});
   assert(d.ringCount<=b.ringCount&&b.ringCount<=a.ringCount);seamAudit(d,generator.type);
   assert(d.positions.every(Number.isFinite)&&d.normals.every(Number.isFinite));
  }
  const multi=raw(g);multi.version=2;multi.nodes.push({id:'tube',type:'tube',input:'transform',radius:.5},{id:'outB',type:'output',input:'tube'});
  const mp=compileGeometryGraph(multi),a=r.evaluateOutputs(mp,ctx),b=r.evaluateOutputs(mp,{...ctx,rollLodLevel:2});
  assert.deepEqual(Object.keys(a),Object.keys(b));
  for(const id of Object.keys(a))assert(b[id].ringCount<=a[id].ringCount);
  assert.deepEqual(r.rollLodDiagnostics.map(d=>d.id).sort(),['geometry','tube']);
  for(const d of r.rollLodDiagnostics)assert.equal(d.stages.length,2);
  r.clear();assert.deepEqual(r.rollLodDiagnostics,[]);assert.equal(r.getMeshStatistics('geometry'),null);
  multi.nodes.find(n=>n.id==='tube').input='source';
   const mixed=compileGeometryGraph(multi);assert(supportsRollAwareGraphLod(mixed.nodes));
   const mr=new GeometryGraphRunner(),mf=mr.evaluateOutputs(mixed,ctx);
   const mm=mr.evaluateOutputs(mixed,{...ctx,rollLodLevel:1}),mdx=mr.ordinaryLodDiagnostics;
   const ml=mr.evaluateOutputs(mixed,{...ctx,rollLodLevel:2}),fdx=mr.ordinaryLodDiagnostics;
   assert.deepEqual(mr.rollLodDiagnostics.map(d=>d.id),['geometry']);
   assert.deepEqual(mdx,[{id:'tube',level:1,inputRings:257,outputRings:129,closed:false}]);
   assert.deepEqual(fdx,[{id:'tube',level:2,inputRings:257,outputRings:65,closed:false}]);
   assert.deepEqual(ml.output,far);assert.deepEqual(mm.output,medium);
   assert.equal(mf.outB.ringCount,257);assert.equal(mm.outB.ringCount,129);assert.equal(ml.outB.ringCount,65);
   const tuples=m=>new Set(Array.from({length:m.positions.length/3},(_,i)=>JSON.stringify([...m.positions.slice(3*i,3*i+3),...m.uvs.slice(2*i,2*i+2)])));
   const ft=tuples(mf.outB),mt=tuples(mm.outB);assert([...mt].every(x=>ft.has(x)));assert([...tuples(ml.outB)].every(x=>mt.has(x)));
   mr.ordinaryLodDiagnostics[0].outputRings=0;assert.deepEqual(mr.ordinaryLodDiagnostics,fdx);
   assert.deepEqual(mr.evaluateOutputs(mixed,{...ctx,rollLodLevel:2}),ml);assert.deepEqual(mr.ordinaryLodDiagnostics,fdx);
   assert.deepEqual(mr.evaluateOutputs(mixed,ctx),mf);assert.deepEqual(mr.ordinaryLodDiagnostics,[]);
   mr.clear();assert.deepEqual(mr.ordinaryLodDiagnostics,[]);
   const unsafe=JSON.parse(JSON.stringify(multi));unsafe.nodes.splice(2,0,{id:'ordinaryClip',type:'clip',input:'source',clipStart:.1,clipEnd:.9});
   unsafe.nodes.find(n=>n.id==='tube').input='ordinaryClip';assert(!supportsRollAwareGraphLod(unsafe.nodes));
   const plain=JSON.parse(JSON.stringify(multi));plain.nodes=plain.nodes.filter(n=>n.id!=='transform');plain.nodes.find(n=>n.id==='geometry').input='source';
   assert(!supportsRollAwareGraphLod(plain.nodes));assert(supportsGraphLod(plain.nodes));
  const prof=raw({...generators[2],profileKeys:[{progress:0,slot:0},{progress:1,slot:1}]});
  assert.equal(supportsRollAwareGraphLod(prof.nodes),true);
  // Keep exact sampled profile sections, including narrow transitions and
  // inserted key/midpoint frames. Continuous convex morphs may also reduce
  // where actual sampled world vertex chords stay within the fixed limit.
  {
   const square=[{x:-.5,y:-.5},{x:.5,y:-.5},{x:.5,y:.5},{x:-.5,y:.5}];
   const wide=square.map(p=>({x:p.x*1.5,y:p.y*.7}));
   const profileKeys=[{progress:0,slot:0},{progress:.35,slot:0},{progress:.4,slot:1},{progress:.75,slot:1},{progress:1,slot:0}];
   const tuples=m=>new Set(Array.from({length:m.positions.length/3},(_,i)=>JSON.stringify([...m.positions.slice(i*3,i*3+3),...m.uvs.slice(i*2,i*2+2)])));
   for(const closed of [false,true])for(const mode of [0,1,2]){
    const data=raw({...generators[2],capEnds:false,profileKeys,profileInterpolation:mode},
      [{progress:0,degrees:0},{progress:1,degrees:closed?360:90}]);
    const p=compileGeometryGraph(data),rr=new GeometryGraphRunner();
    const c={...context(closed?loop(257):line(257),closed,'keyed-'+closed+'-'+mode),
      profileSources:[square,wide],profileRevisions:['square','wide']};
    assert(supportsRollAwareGraphLod(p.nodes));
    const a=rr.evaluate(p,c),b=rr.evaluate(p,{...c,rollLodLevel:1}),md=rr.rollLodDiagnostics[0];
    const f=rr.evaluate(p,{...c,rollLodLevel:2}),fd=rr.rollLodDiagnostics[0];
    assert.equal(md.inputRings,a.ringCount);assert.equal(fd.outputRings,f.ringCount);
    assert(md.profileProtectedRings>=2&&md.profileProtectedRings<=f.ringCount);
    assert.equal(fd.profileProtectedRings,md.profileProtectedRings);
    assert(f.ringCount<=b.ringCount&&b.ringCount<=a.ringCount);
    if(!closed)assert(f.ringCount<a.ringCount);
    assert.deepEqual(fd.stages[0],md.stages[0]);
    const at=tuples(a),bt=tuples(b);assert([...bt].every(x=>at.has(x)));assert([...tuples(f)].every(x=>bt.has(x)));
    // Independently map retained rings by V and check every omitted
    // original vertex against the chord of the corresponding endpoints.
    const vs=m=>Array.from({length:m.ringCount},(_,i)=>m.uvs[i*4+1]);
    const av=vs(a),fv=new Set(vs(f)),span=av[av.length-1]-av[0];
    const auditRegions=(report,mesh)=>{
     const p=report.profile;assert.equal(p.policy,mode===0?'step':'vertex-error');
     assert.equal(p.keyBrackets+p.transitionSamples+p.uvLayoutRings,report.profileProtectedRings);
     assert.equal(p.uvLayoutRings,0);assert.equal(p.regions.length,profileKeys.length-1);
     const counts=values=>{const n=Array(profileKeys.length-1).fill(0);for(const v of values){
      let i=0;while(i+1<n.length&&profileKeys[i+1].progress<=(v-av[0])/span+1e-10)i++;n[i]++;
     }return n;};
     assert.deepEqual(p.regions.map(x=>x.inputRings),counts(av));
     assert.deepEqual(p.regions.map(x=>x.outputRings),counts(vs(mesh)));
     assert.equal(p.regions.reduce((n,x)=>n+x.protectedRings,0),report.profileProtectedRings);
     p.regions.forEach((x,i)=>{assert.equal(x.start,profileKeys[i].progress);assert.equal(x.end,profileKeys[i+1].progress);
      assert.equal(x.fromSlot,profileKeys[i].slot);assert.equal(x.toSlot,profileKeys[i+1].slot);
      assert(x.protectedRings<=x.outputRings&&x.outputRings<=x.inputRings);});
     for(const s of report.stages)if(mode!==0)assert(Number.isInteger(s.profileVertexStops)&&s.profileVertexStops>=0&&s.profileVertexStops<=s.stops.position);
     else assert.equal(s.profileVertexStops,undefined);
    };
    auditRegions(md,b);auditRegions(fd,f);
    const detached=rr.rollLodDiagnostics;detached[0].profile.regions[0].inputRings=-99;detached[0].profile.keyBrackets=-1;
    assert.deepEqual(rr.rollLodDiagnostics,[fd]);
    for(let i=1;i<profileKeys.length;i++){
     const lo=profileKeys[i-1],hi=profileKeys[i];
     if(lo.slot===hi.slot)continue;
     if(mode!==0)assert([...fv].some(v=>(v-av[0])/span>lo.progress+1e-9&&(v-av[0])/span<hi.progress-1e-9));
     const j=av.findIndex(v=>(v-av[0])/span>=hi.progress-1e-10);
     if(j>0){assert(fv.has(av[j]));if(mode===0)assert(fv.has(av[j-1]));}
    }
    if(mode!==0){
     const audit=(m,stage,linear)=>{
      const map=vs(m).map(v=>av.indexOf(v));let max=0;
      assert(map.every((v,i)=>v>=0&&(i===0||v>map[i-1])));
      for(let i=1;i<map.length;i++){
       const lo=map[i-1],hi=map[i];
       for(let k=lo+1;k<hi;k++){
        const t=(av[k]-av[lo])/(av[hi]-av[lo]);
        for(let band=0;band<a.bands;band++)for(let side=0;side<2;side++){
         const point=(j)=>xyz(a.positions,2*(band*a.ringCount+j)+side);
         const x=point(lo),y=point(hi),z=point(k);
         const d=z.map((v,j)=>v-(x[j]+(y[j]-x[j])*t));
         const w=linear?[0,1,2].map(j=>linear[j]*d[0]+linear[j+3]*d[1]+linear[j+6]*d[2]):d;
         max=Math.max(max,Math.hypot(...w));
        }
       }
      }
      assert(max<=.01+1e-9);assert(Math.abs(max-stage.maxProfileVertexError)<1e-9);
     };
     audit(b,md.stages[0]);audit(f,fd.stages[1]);
     if(!closed)assert(av.some(v=>(v-av[0])/span>.75&&(v-av[0])/span<1&&!fv.has(v)),'smooth morph region should reduce');
    }else assert(fd.stages.every(s=>s.maxProfileVertexError===undefined));
    if(closed)seamAudit(f,'extrude');
    assert.deepEqual(rr.evaluate(p,{...c,rollLodLevel:2}),f);assert.deepEqual(rr.rollLodDiagnostics,[fd]);
    const uv={sideIslandMode:2};
    const islands={...c,profileUVs:[uv,uv],profileRevisions:['square-islands','wide-islands']};
    const fullIslands=rr.evaluate(p,islands),farIslands=rr.evaluate(p,{...islands,rollLodLevel:2});
    assert.deepEqual(farIslands,fullIslands);
    assert.equal(rr.rollLodDiagnostics[0].profileProtectedRings,fullIslands.ringCount);
    const protectedUV=rr.rollLodDiagnostics[0].profile;
    assert.equal(protectedUV.policy,'uv-layout');assert.equal(protectedUV.uvLayoutRings,fullIslands.ringCount);
    assert.equal(protectedUV.keyBrackets,0);assert.equal(protectedUV.transitionSamples,0);
    assert(protectedUV.regions.every(r=>r.inputRings===r.outputRings&&r.outputRings===r.protectedRings));
    assert.deepEqual(rr.evaluate(p,c),a);
    if(mode!==0&&!closed){
     const concave=[{x:-.5,y:-.5},{x:.5,y:-.5},{x:0,y:0},{x:.5,y:.5},{x:-.5,y:.5}];
     const complex={...c,profileSources:[concave,concave.map(p=>({x:p.x*1.2,y:p.y*.8}))],profileRevisions:['concave-a','concave-b']};
     const base=rr.evaluate(p,complex),reduced=rr.evaluate(p,{...complex,rollLodLevel:2});
     const allV=vs(base),kept=new Set(vs(reduced)),length=allV[allV.length-1]-allV[0];
     for(const v of allV)if((v-allV[0])/length>=.75-1e-9)assert(kept.has(v));
     assert(rr.rollLodDiagnostics[0].stages.every(s=>s.maxProfileVertexError===undefined));
     assert.equal(rr.rollLodDiagnostics[0].profile.policy,'nonconvex');
    }
    const authored=JSON.parse(JSON.stringify(data));
    authored.nodes.splice(2,0,{id:'reducer',type:'resample',input:'transform',resampleMode:2,resampleSegments:64});
    authored.nodes.find(n=>n.id==='geometry').input='reducer';assert(!supportsRollAwareGraphLod(authored.nodes));
   }
   const ordinaryKeyed=JSON.parse(JSON.stringify(multi));
   ordinaryKeyed.nodes.find(n=>n.id==='tube').type='extrude';
   const ordinary=ordinaryKeyed.nodes.find(n=>n.id==='tube');delete ordinary.radius;ordinary.profileKeys=profileKeys;
   assert(!supportsRollAwareGraphLod(ordinaryKeyed.nodes));
  }
 }
 // Installed Roll LOD presets exercise real Core reduction, not Gallery mocks.
 {
  const {supportsRollAwareGraphLod}=require(tmp+'/Core/SplineGraphLodMath.js');
  for(const [file,closed] of [["RollLodBankingRoad.json",false],["RollLodTwistedExtrude.json",false],["RollLodClosedLoop.json",true]]){
   const plan=parseGeometryGraph(fs.readFileSync(path.join(root,'examples/installable/GeometryGraph/RollLOD',file),'utf8'));
   assert(supportsRollAwareGraphLod(plan.nodes));
   const r=new GeometryGraphRunner(),ctx=context(closed?loop(257):line(257),closed,file);
   const full=r.evaluate(plan,ctx),medium=r.evaluate(plan,{...ctx,rollLodLevel:1}),far=r.evaluate(plan,{...ctx,rollLodLevel:2});
   assert(far.ringCount<=medium.ringCount&&medium.ringCount<=full.ringCount);
   for(const mesh of [full,medium,far]){
    assert(mesh.positions.every(Number.isFinite)&&mesh.normals.every(Number.isFinite));
    assert.equal(mesh.indices.length%3,0);
    if(closed)seamAudit(mesh,'extrude');
   }
   assert.equal(r.rollLodDiagnostics[0].stages.length,2);
  }
 }
 // Compatibility Gallery presets exercise real Core, separate from mocks.
 {
  const {supportsRollAwareGraphLod}=require(tmp+'/Core/SplineGraphLodMath.js');
  const read=f=>JSON.parse(fs.readFileSync(path.join(root,'examples/installable/GeometryGraph/RollLOD/Compatibility/',f+'.json'),'utf8'));
  for(const row of [{"kind":"GeometryGraphLodMixed","file":"MixedBranch","id":27,"profile":null,"expected":"mixed"},{"kind":"GeometryGraphLodAuthored","file":"AuthoredReduction","id":28,"profile":null,"expected":"authored"},{"kind":"GeometryGraphLodLinear","file":"LinearProfile","id":29,"profile":"Convex","expected":"vertex-error"},{"kind":"GeometryGraphLodSmoothstep","file":"SmoothstepProfile","id":30,"profile":"Convex","expected":"vertex-error"},{"kind":"GeometryGraphLodStep","file":"StepProfile","id":31,"profile":"Convex","expected":"step"},{"kind":"GeometryGraphLodConcave","file":"ConcaveProfile","id":32,"profile":"Concave","expected":"nonconvex"},{"kind":"GeometryGraphLodQuadUv","file":"QuadUvProfile","id":33,"profile":"Quad","expected":"uv-layout"}]){
   const p=compileGeometryGraph(read(row.file)),r=new GeometryGraphRunner();
   const ctx=context(line(257),false,row.file);
   if(row.profile){
    const a=read(row.profile+'A'),b=read(row.profile+'B');
    Object.assign(ctx,{profileSources:[a.points,b.points],profileUVs:[a.uv,b.uv],profileRevisions:[row.profile+'A',row.profile+'B']});
   }
   assert(supportsRollAwareGraphLod(p.nodes),row.file);
   const full=r.evaluate(p,ctx),mid=r.evaluate(p,{...ctx,rollLodLevel:1}),md=r.rollLodDiagnostics;
   const far=r.evaluate(p,{...ctx,rollLodLevel:2}),fd=r.rollLodDiagnostics;
   for(const m of [full,mid,far]){
    assert(m.positions.every(Number.isFinite)&&m.normals.every(Number.isFinite)&&m.uvs.every(Number.isFinite));
    assert.equal(m.indices.length%3,0);assert(m.indices.every(i=>i>=0&&i<m.positions.length/3));
   }
   assert(far.indices.length<=mid.indices.length&&mid.indices.length<=full.indices.length,row.file);
   assert.deepEqual(fd[0].stages[0],md[0].stages[0]);
   if(row.expected==='mixed'){assert.equal(fd.length,1);assert.equal(r.ordinaryLodDiagnostics[0].id,'tube');}
   else if(row.expected==='authored'){
    const auth=r.rollReductionDiagnostics[0];
    assert(auth);assert(fd[0].stages.every(s=>s.referenceRings===auth.referenceRings));
    if(auth.removedRings>0)assert(fd[0].stages.every(s=>s.limits.position===.005&&s.limits.directionDegrees===1));
   }else{
    assert.equal(fd[0].profile.policy,row.expected);
    assert(fd[0].profile.regions.every(r=>r.protectedRings<=r.outputRings&&r.outputRings<=r.inputRings));
    if(row.expected==='uv-layout')assert.deepEqual(far,full);
   }
   assert.deepEqual(r.evaluate(p,ctx),full);assert.deepEqual(r.rollLodDiagnostics,[]);
  }
 }
 // Cross-feature QA matrix: exact exported streams, per-slot counts,
 // nested retention, real Core cache and invalid-context rollback.
 // This is not native Creator import, GPU or collision-contact acceptance.
 {
  const {supportsRollAwareGraphLod}=require(tmp+'/Core/SplineGraphLodMath.js');
  const {encodeBakedGltf}=require(root+'/dist/SplineGeometryMeshBake');
  const read=f=>JSON.parse(fs.readFileSync(path.join(root,'examples/installable/GeometryGraph/RollLOD/Compatibility',f+'.json'),'utf8'));
  const cases=[['MixedBranch',null,'mixed'],['AuthoredReduction',null,'authored'],
   ['LinearProfile','Convex','vertex-error'],['SmoothstepProfile','Convex','vertex-error'],
   ['StepProfile','Convex','step'],['ConcaveProfile','Concave','nonconvex'],['QuadUvProfile','Quad','uv-layout']];
  const metrics=[
   ['identity',[1,0,0,0,1,0,0,0,1],false],
   ['scaled-sheared',[2,0,0,.3,.6,0,.1,.2,1.4],false],
   ['reflected',[-1.5,0,0,.2,.75,0,0,0,1.25],true]
  ];
  const clone=x=>JSON.parse(JSON.stringify(x));
  const auditExport=(geometry,id)=>{
   const snapshot={outputs:[{outputId:'output',geometry}]},before=JSON.stringify(snapshot);
   const encoded=encodeBakedGltf(snapshot),g=JSON.parse(encoded),buffer=Buffer.from(g.buffers[0].uri.split(',')[1],'base64');
   assert.equal(buffer.length,g.buffers[0].byteLength,id);
   assert.equal(g.asset.version,'2.0');assert.equal(g.meshes.length,1);
   const readAccessor=i=>{
    const a=g.accessors[i],view=g.bufferViews[a.bufferView],offset=(view.byteOffset??0)+(a.byteOffset??0);
    const n=a.count*({VEC3:3,VEC2:2,SCALAR:1}[a.type]);
    assert([5123,5126].includes(a.componentType));
    return Array.from({length:n},(_,j)=>a.componentType===5123?buffer.readUInt16LE(offset+2*j):buffer.readFloatLE(offset+4*j));
   };
   const groups=new Map();
   for(let t=0;t<geometry.indices.length/3;t++){
    const slot=geometry.triangleMaterialSlots?.[t]??0;
    if(!groups.has(slot))groups.set(slot,[]);
    groups.get(slot).push(...geometry.indices.slice(t*3,t*3+3));
   }
   assert.deepEqual(g.materials.map(m=>m.name),[...groups.keys()].sort((a,b)=>a-b).map(slot=>'output_group_'+slot),id);
   const primitives=g.meshes[0].primitives,attr=primitives[0].attributes;
   assert.equal(primitives.length,groups.size,id);
   closeArray(readAccessor(attr.POSITION),geometry.positions.map(Math.fround),1e-7);
   closeArray(readAccessor(attr.TEXCOORD_0),geometry.uvs.map((v,i)=>Math.fround(i%2?1-v:v)),1e-7);
   closeArray(readAccessor(attr.NORMAL),geometry.normals.map((v,i)=>{
    const j=i-i%3;return Math.fround(v/Math.hypot(...geometry.normals.slice(j,j+3)));
   }),1e-7);
   for(const p of primitives){
    const slot=Number(g.materials[p.material].name.split('_').pop());
    assert.deepEqual(p.attributes,attr);assert.deepEqual(readAccessor(p.indices),groups.get(slot),id);
   }
   assert.equal(JSON.stringify(snapshot),before,id);
   assert.equal(encodeBakedGltf(snapshot),encoded,id);
  };
  const tuples=m=>new Set(Array.from({length:m.positions.length/3},(_,i)=>JSON.stringify([
    ...m.positions.slice(i*3,i*3+3),...m.uvs.slice(i*2,i*2+2)])));
  const results=[];
  for(const [file,profile,policy] of cases)for(const density of [65,257])for(const [metric,linear,mirror] of metrics){
   const id=[file,density,metric].join('/'),raw=read(file),ctx={...context(line(density).map(f=>mirror?reflectFrame(f):f),false,id),worldUvLinear:linear};
   if(profile){
    const a=read(profile+'A'),b=read(profile+'B');
    const uv=profile==='Quad'?a.uv:{uMetersPerRepeat:.5,uWorldSpace:true,sideIslandMode:1};
    Object.assign(ctx,{profileSources:[a.points,b.points],profileUVs:[uv,uv],profileRevisions:[profile+'A',profile+'B']});
    const extrude=raw.nodes.find(n=>n.type==='extrude');
    // Side-band material mapping is deterministic at every LOD.
    extrude.profileMaterials={outer:0,edgeSlots:a.points.map((_,i)=>i%2)};
   }
   const plan=compileGeometryGraph(raw),runner=new GeometryGraphRunner(),sourceBefore=JSON.stringify(ctx),graphBefore=JSON.stringify(raw);
   assert(supportsRollAwareGraphLod(plan.nodes),id);
   const meshes=[],reports=[];
   for(const level of [0,1,2]){
    const input=level?{...ctx,rollLodLevel:level}:ctx;
    const m=runner.evaluate(plan,input);
    const evidence={roll:runner.rollLodDiagnostics,ordinary:runner.ordinaryLodDiagnostics,authored:runner.rollReductionDiagnostics};
    assert.deepEqual(m,new GeometryGraphRunner().evaluate(plan,input),id);
    assert.deepEqual(runner.evaluate(plan,input),m,id);
    assert.equal(runner.metrics.computed,0,id);assert.equal(runner.metrics.reused,plan.nodes.length,id);
    assert.deepEqual(runner.rollLodDiagnostics,evidence.roll,id);
    const detached=runner.evaluate(plan,input);detached.positions[0]=999999;
    assert.deepEqual(runner.evaluate(plan,input),m,id);
    const stats=runner.getMeshStatistics('output');
    assert.deepEqual(stats,{id:'output',vertices:m.positions.length/3,indices:m.indices.length,triangles:m.indices.length/3},id);
    assert(m.positions.every(Number.isFinite)&&m.normals.every(Number.isFinite)&&m.uvs.every(Number.isFinite),id);
    assert.equal(m.normals.length,m.positions.length);assert.equal(m.uvs.length,m.positions.length/3*2);
    assert(m.indices.every(i=>Number.isInteger(i)&&i>=0&&i<m.positions.length/3),id);
    auditExport(m,id+'/LOD'+level);
    if(profile){
     assert.equal(m.triangleMaterialSlots.length,m.indices.length/3);
     assert.deepEqual([...new Set(m.triangleMaterialSlots)].sort(),[0,1],id);
    }
    if(level){
     const g=evidence.roll[0];assert(g,id);
     if(profile)assert.equal(g.profile.policy,policy,id);
     if(policy==='mixed')assert.deepEqual(evidence.ordinary.map(d=>d.id),['tube'],id);
     if(policy==='authored'){
      const a=evidence.authored[0];assert(a,id);
      for(const s of g.stages){
       assert.equal(s.referenceRings,a.referenceRings,id);
       if(a.removedRings)assert.equal(s.limits.position,.005,id);
      }
     }
    }
    meshes.push(m);reports.push(evidence);
   }
   const [full,mid,far]=meshes;
   assert(far.indices.length<=mid.indices.length&&mid.indices.length<=full.indices.length,id);
   assert.deepEqual(reports[1].roll[0].stages[0],reports[2].roll[0].stages[0],id);
   const a=tuples(full),b=tuples(mid),d=tuples(far);
   assert([...b].every(x=>a.has(x))&&[...d].every(x=>b.has(x)),id+' retained position/UV tuples');
   if(policy==='uv-layout'){assert.deepEqual(mid,full,id);assert.deepEqual(far,full,id);}
   // The matrix changes without a revision change. A warm cached far
   // result must never survive invalid metric or stale valid metric.
   assert.throws(()=>runner.evaluate(plan,{...ctx,rollLodLevel:2,worldUvLinear:[0,0,0,0,1,0,0,0,1]}),/world linear matrix/i);
   assert.deepEqual(runner.rollLodDiagnostics,reports[2].roll,id);
   assert.deepEqual(runner.evaluate(plan,{...ctx,rollLodLevel:2}),far,id);
   const changed={...ctx,rollLodLevel:2,worldUvLinear:[1.3,0,0,.1,.8,0,0,.1,1]};
   assert.deepEqual(runner.evaluate(plan,changed),new GeometryGraphRunner().evaluate(plan,changed),id);
   assert(runner.metrics.computed>0,id);
   assert.deepEqual(runner.evaluate(plan,ctx),full,id);
   assert.deepEqual(runner.rollLodDiagnostics,[]);assert.deepEqual(runner.ordinaryLodDiagnostics,[]);
   assert.equal(JSON.stringify(ctx),sourceBefore,id);assert.equal(JSON.stringify(raw),graphBefore,id);
   results.push({id,policy,triangles:meshes.map(m=>m.indices.length/3),native:false});
  }
  // Atlas and per-triangle unwrap must not change streams with LOD.
  for(const [name,uv] of [['atlas',{sideIslandMode:1,atlasPacking:true}],['triangle',{triangleUnwrap:true}]]){
   const raw=read('SmoothstepProfile'),plan=compileGeometryGraph(raw),a=read('ConvexA'),b=read('ConvexB');
   const ctx={...context(line(65),false,name),profileSources:[a.points,b.points],profileUVs:[uv,uv],profileRevisions:[name+'A',name+'B']};
   const r=new GeometryGraphRunner(),full=r.evaluate(plan,ctx);
   for(const level of [1,2]){
    const m=r.evaluate(plan,{...ctx,rollLodLevel:level});assert.deepEqual(m,full,name);
    assert.equal(r.rollLodDiagnostics[0].profile.policy,'uv-layout',name);auditExport(m,name);
   }
   results.push({id:name,policy:'uv-layout',triangles:Array(3).fill(full.indices.length/3),native:false});
  }
  assert.equal(results.length,44);
  console.log('ROLL LOD COMPATIBILITY MATRIX '+JSON.stringify({schema:'cocos-splines-roll-lod-headless-v1',cases:results,nativeAcceptance:'NOT_RUN'}));
 }
 // Native QA presets: real Core stream checks on straight and closed
 // synthetic frames; the Gallery test separately covers scene wiring.
 {
  const fixtures=[{"id":"RR01","file":"RollQaCoarseRibbon.json","closed":false,"mirror":false,"samples":2},{"id":"RR02","file":"RollQaAdaptiveRibbon.json","closed":false,"mirror":false,"samples":2},{"id":"RR03","file":"RollQaFrameExtrude.json","closed":false,"mirror":false,"samples":2},{"id":"RR04","file":"RollQaDifferentialExtrude.json","closed":false,"mirror":false,"samples":2},{"id":"RR05","file":"RollQaClosedExtrude.json","closed":true,"mirror":false,"samples":8},{"id":"RR06","file":"RollQaMirroredRibbon.json","closed":false,"mirror":true,"samples":2}];
  const meshes=[];
  for(const c of fixtures){
   const p=parseGeometryGraph(fs.readFileSync(path.join(root,'examples/installable/GeometryGraph/RollQA',c.file),'utf8'));
   const frames=c.closed?loop(33):[{position:v(0,0,0),right:v(1),up:v(0,1),forward:v(0,0,1),distance:0},
    {position:v(0,0,4),right:v(1),up:v(0,1),forward:v(0,0,1),distance:4},
    {position:v(0,0,8),right:v(1),up:v(0,1),forward:v(0,0,1),distance:8}];
   if(c.mirror)for(const f of frames)f.right={...f.right,x:-f.right.x};
   const r=new GeometryGraphRunner(),m=r.evaluate(p,context(frames,c.closed,c.id));
   const d=r.rollSamplingDiagnostics[0];assert.equal(d.overBudgetSegments>0,c.id==='RR01');
   assert(m.positions.every(Number.isFinite));assert(m.normals.every(Number.isFinite));
   if(c.closed)seamAudit(m,'extrude');
   meshes.push(m);
  }
  assert(meshes[1].ringCount>meshes[0].ringCount);
  assert.deepEqual(meshes[2].positions,meshes[3].positions);
  assert.deepEqual(meshes[2].indices,meshes[3].indices);
  assert.notDeepEqual(meshes[2].normals,meshes[3].normals);
  closeArray(meshes[5].positions,meshes[1].positions.map((x,i)=>i%3===0?-x:x));
 }
 // At maximum frame count, compare two vs sixteen keys describing exactly
 // the same linear unwrapped 720-degree function. The vertex streams and
 // cache counts are deterministic; wall-clock timings are not.
 const maxCtx=context(line(1025),false,'maximum');
 const denseKeys=Array.from({length:16},(_,i)=>({progress:i/15,degrees:720*i/15}));
 const two=[denseKeys[0],denseKeys[15]];
 const twoPlan=compileGeometryGraph(graph(generators[2],two));
 const densePlan=compileGeometryGraph(graph(generators[2],denseKeys));
 const benchmark=new GeometryGraphRunner();
 const reference=benchmark.evaluate(twoPlan,maxCtx);
 const dense=benchmark.evaluate(densePlan,maxCtx);
 closeArray(dense.positions,reference.positions);closeArray(dense.normals,reference.normals);
 assert.deepEqual(dense.uvs,reference.uvs);assert.deepEqual(dense.indices,reference.indices);
 const timings={twoKeyCold:[],sixteenKeyCold:[],sixteenKeyDirty:[],sixteenKeyWarm:[]};
 const alternate=compileGeometryGraph(graph(generators[2],denseKeys.map((k,i)=>i===7?{...k,degrees:k.degrees+1}:k)));
 const timed=(name,r,p,expected)=>{
  const t=performance.now();r.evaluate(p,maxCtx);timings[name].push(performance.now()-t);
  assert.deepEqual(r.metrics,expected);
 };
 const cold={computed:4,reused:0,nodes:4},dirty={computed:3,reused:1,nodes:4},warm={computed:0,reused:4,nodes:4};
 for(let i=0;i<9;i++){
  const a=new GeometryGraphRunner(),b=new GeometryGraphRunner();
  if(i%2===0){timed('twoKeyCold',a,twoPlan,cold);timed('sixteenKeyCold',b,densePlan,cold);}
  else{timed('sixteenKeyCold',b,densePlan,cold);timed('twoKeyCold',a,twoPlan,cold);}
  b.evaluate(alternate,maxCtx);timed('sixteenKeyDirty',b,densePlan,dirty);timed('sixteenKeyWarm',b,densePlan,warm);
 }
 const median=xs=>Number(xs.slice().sort((a,b)=>a-b)[Math.floor(xs.length/2)].toFixed(3));
 console.log('ROLL CURVE HEADLESS PROFILE '+JSON.stringify({frames:1025,keys:[2,16],samplesPerCase:9,
  vertices:dense.positions.length/3,indices:dense.indices.length,medianMs:Object.fromEntries(Object.entries(timings).map(([k,v])=>[k,median(v)])),native:false}));
 console.log('ROLL CURVE REGRESSION V2 PASS: '+comparisons+' generator/frame/mode comparisons, 3 presets, normals/winding/seam/UV, branch-local cache and atomic rollback.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
