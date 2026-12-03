'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),
      cp=require('node:child_process'),Module=require('node:module');
const root=path.resolve(__dirname,'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'splines-population-v2-'));
const approx=(a,b)=>assert(Math.abs(a-b)<1e-9,a+' != '+b);
try{
  cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),
    '--noEmit','false','--outDir',tmp],{stdio:'pipe'});
  const {planPopulation,populationGate,validatePopulationPolicy}=
    require(path.join(tmp,'Core','SplinePopulationMath.js'));
  const policy=(override={})=>({
    density:1,densityKeys:[],exclusions:[],minWorldSpacing:0,seed:1234,closed:false,...override
  });
  const candidates=(positions)=>positions.map((x,index)=>({
    index,progress:positions.length===1?0:index/(positions.length-1),
    position:{x,y:0,z:0}
  }));
  const all=candidates([0,1,2,3,4]);
  assert.deepEqual(planPopulation(all,policy()),[0,1,2,3,4],
    'Density 1 without rules retains all original indexes');
  assert.deepEqual(planPopulation(all,policy({density:0})),[]);
  const gradient=planPopulation(all,policy({densityKeys:[
    {progress:0,density:0},{progress:1,density:1}
  ]}));
  assert(!gradient.includes(0)&&gradient.includes(4),
    'Linear density mask has zero start and fully retained end');
  for(const item of all)
    assert.equal(gradient.includes(item.index),
      populationGate(1234,item.index)<item.progress || item.progress===1);
  const masked=planPopulation(all,policy({density:.5}));
  assert.deepEqual(masked,planPopulation(all,policy({density:.5})),
    'Fixed seed yields a fixed population');
  for(const item of all){
    const included=masked.includes(item.index);
    assert.equal(included,populationGate(1234,item.index)<.5);
  }
  assert.deepEqual(planPopulation(all,policy({exclusions:[
    {startProgress:.25,endProgress:.75}
  ]})),[0,3,4], 'Half-open forbidden span removes only interval interior');
  const closed={...policy({closed:true}),exclusions:[{startProgress:.75,endProgress:.25}]};
  assert.deepEqual(planPopulation(all,closed),[1,2],
    'Wrapped exclusion removes ends on closed path');
  assert.throws(()=>validatePopulationPolicy(policy({exclusions:[
    {startProgress:.75,endProgress:.25}]})),'Open splines cannot wrap exclusion');
  const center=(t)=>[{index:0,progress:t,position:{x:10,y:0,z:0}}];
  const seamKeys=[{progress:.2,density:.1},{progress:.8,density:.9}];
  assert.deepEqual(planPopulation(center(0),policy({closed:true,densityKeys:seamKeys})),
    planPopulation(center(1),policy({closed:true,densityKeys:seamKeys})),
    'Density masks must match at 0/1 on closed splines');
  assert.deepEqual(planPopulation([
    {index:0,progress:0,position:{x:0,y:0,z:0}},
    {index:1,progress:.25,position:{x:.4,y:0,z:0}},
    {index:2,progress:.5,position:{x:1.2,y:0,z:0}},
    {index:3,progress:.75,position:{x:2.3,y:0,z:0}},
    {index:4,progress:1,position:{x:0,y:0,z:0}},
  ],policy({closed:true,minWorldSpacing:1})),[0,2,3],
  'Final WORLD centers and seam-neighbor collisions are filtered');
  for(const opts of [
    {density:NaN},{density:-.1},{density:2},{seed:1.5},
    {minWorldSpacing:-1},{minWorldSpacing:Infinity},
    {densityKeys:[{progress:.2,density:1},{progress:.2,density:0}]},
    {closed:true,densityKeys:[{progress:0,density:1},{progress:1,density:1}]},
    {exclusions:[{startProgress:NaN,endProgress:.5}]},
    {densityKeys:Array(65).fill({progress:.2,density:.5})},
    {exclusions:Array(65).fill({startProgress:.2,endProgress:.3})},
  ])assert.throws(()=>planPopulation(all,policy(opts)));
  assert.throws(()=>planPopulation([{index:0,progress:.5,position:{x:NaN,y:0,z:0}}],policy()));
  assert.throws(()=>planPopulation([{index:0,progress:0,position:{x:0,y:0,z:0}},
    {index:0,progress:1,position:{x:1,y:0,z:0}}],policy()));
  assert.throws(()=>planPopulation(Array.from({length:2049},(_,index)=>({
    index,progress:index/2048,position:{x:index,y:0,z:0}
  })),policy()));

  // Compare the optimized grid against the frozen original and a greedy
  // exhaustive distance oracle. Preserve callback ordering and attribution.
  const {referenceMinimumSpacing}=require('./fixtures/minimum-spacing-reference.cjs');
  function parity(cs,p,checkBrute=true){
    const input=JSON.stringify([cs,p]),early=new Map(),late=new Map(),actualReasons=[];
    const pre=new Set(planPopulation(cs,{...p,minWorldSpacing:0},(i,r)=>early.set(i,r)));
    const eligible=cs.filter(c=>pre.has(c.index));
    const expected=referenceMinimumSpacing(eligible,p.minWorldSpacing,(i,r)=>late.set(i,r));
    const expectedReasons=cs.filter(c=>early.has(c.index)||late.has(c.index)).map(c=>[c.index,early.get(c.index)??late.get(c.index)]);
    const actual=planPopulation(cs,p,(i,r)=>actualReasons.push([i,r]));
    assert.deepEqual(actual,expected);assert.deepEqual(actualReasons,expectedReasons);
    if(checkBrute){
      const accepted=[],s2=p.minWorldSpacing*p.minWorldSpacing;
      for(const c of eligible){
        if(p.minWorldSpacing>0&&accepted.some(q=>{
          const a=c.position.x-q.position.x,b=c.position.y-q.position.y,d=c.position.z-q.position.z;
          return a*a+b*b+d*d<s2;
        }))continue;
        accepted.push(c);
      }
      assert.deepEqual(actual,accepted.map(c=>c.index));
    }
    assert.equal(JSON.stringify([cs,p]),input);
  }
  let rng=0xdce1a55;
  const rand=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
  for(let pass=0;pass<180;pass++){
    const extent=[.001,1,100,10000,1e6][pass%5],spacing=[0,.0003,.4,3,10000,1e-12][pass%6];
    const cs=Array.from({length:80},(_,i)=>({index:i*2,progress:rand(),position:{x:(rand()*2-1)*extent,y:(rand()*2-1)*extent,z:(rand()*2-1)*extent}}));
    cs[1].position={...cs[0].position};
    const p=policy({minWorldSpacing:spacing,density:[1,.7,0][pass%3],closed:pass%2===0,seed:pass,
      densityKeys:pass%4===0?[{progress:.2,density:.2},{progress:.7,density:1}]:[],
      exclusions:pass%5===0?[{startProgress:.1,endProgress:.3}]:[]});
    parity(cs,p);
  }
  // Strict inequality: touching minimum spacing is allowed (unlike peer spheres).
  const touching=candidates([-2,-1,0,1,2]);
  assert.deepEqual(planPopulation(touching,policy({minWorldSpacing:1})),[0,1,2,3,4]);
  parity(candidates([-1e7,-1,-.001,0,.001,1,1e7,1e7]),policy({minWorldSpacing:Number.MIN_VALUE}));
  parity(candidates([-1e7,-1,0,1,1e7,1e7]),policy({minWorldSpacing:1e-150}));
  parity(candidates([-2,-1,-.999999999999,0,.999999999999,1,2]),policy({minWorldSpacing:1}));
  parity(candidates(Array.from({length:2048},(_,i)=>i*2)),policy({minWorldSpacing:3}));
  parity(candidates(Array(2048).fill(0)),policy({minWorldSpacing:1}));
  let rejectCalls=0;
  assert.throws(()=>planPopulation([...all,{index:6,progress:1,position:{x:NaN,y:0,z:0}}],policy({density:0}),()=>rejectCalls++));
  assert.equal(rejectCalls,0,'Validate full candidate list before any rejection callbacks');

  class Vec3{
    constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}
    clone(){return new Vec3(this.x,this.y,this.z);}
    set(x,y,z){if(x&&typeof x==='object')return this.set(x.x,x.y,x.z);
      Object.assign(this,{x,y,z});return this;}
    static add(out,a,b){return out.set(a.x+b.x,a.y+b.y,a.z+b.z);}
    static transformQuat(out,p){return out.set(p);}
  }
  class Quat{static multiply(out){return out;}static fromEuler(out){return out;}static fromAxes(out,x,y,z){out.axes=[x,y,z];return out;}}
  class Node{
    constructor(name='node'){this.name=name;this.uuid=name;this.children=[];this.parent=null;
      this.isValid=true;this.active=true;this.scale=new Vec3(1,1,1);this.worldPosition=new Vec3();
      this.worldRotation=new Quat();}
    setParent(p){this.removeFromParent();this.parent=p;if(p)p.children.push(this);}
    removeFromParent(){if(!this.parent)return;const i=this.parent.children.indexOf(this);
      if(i>=0)this.parent.children.splice(i,1);this.parent=null;}
    setWorldPosition(pos){this.worldPosition=pos.clone();}
    setWorldRotation(rot){this.worldRotation=rot;}
    setScale(scale){this.scale=scale.clone();}
    destroy(){this.isValid=false;}
    getComponent(){return null;}
  }
  class Component{constructor(){this.node=new Node();this.enabled=true;}}
  let failPrefab=false,failAfter=0;
  const created=[],cc={_decorator:{ccclass:()=>cl=>cl,property:()=>{},
    menu:()=>cl=>cl},Component,Vec3,Quat,Node,Prefab:class{},Enum:x=>x,
    instantiate:(prefab)=>{if(failPrefab&&prefab.id==='B'&&failAfter--<=0)throw Error('Injected instantiate failure');const obj=new Node('clone-'+prefab.id);obj.templateId=prefab.id;created.push(obj);return obj;}};
  const original=Module._load;
  Module._load=function(name,parent,isMain){
    if(name==='cc')return cc;
    if(name==='cc/env')return {EDITOR_NOT_IN_PREVIEW:false};
    if(name==='./SplineWorldFrames')return {createWorldFrameField:(source,a,b,steps)=>({frames:Array.from({length:steps+1},(_,i)=>({position:source.evaluateWorldPosition(i/steps),tangent:new Vec3(1,0,0),up:new Vec3(0,1,0)}))})};
    if(name==='../Core/SplineContainer'||name==='./SplineContainer')return {SplineContainer:class SplineContainer{}};
    if(name==='./SplineModifiers')return {SplineModifiers:class SplineModifiers{}};
    if(name==='./SplineNoise')return {SplineNoise:class SplineNoise{}};
    if(name==='./SplineInstantiate')return {InstantiateMethod:{Count:0,Distance:1}};
    return original.call(this,name,parent,isMain);
  };
  try{
    const {SplineObjectController,SplinePopulationDensityKey,SplinePopulationExclusion}=
      require(path.join(tmp,'Components','SplineObjectController.js'));
    assert.equal(new SplinePopulationDensityKey().density,1);
    assert.equal(new SplinePopulationExclusion().startProgress,0);
    const controller=new SplineObjectController();
    const spline={count:3,closed:false,length:10,node:new Node('spline'),
      segmentCount:1,getRevision:()=>1,evaluateWorldPosition:t=>new Vec3(10*t,0,0),
      evaluateRotation:()=>new Quat()};
    controller.spline=spline;controller.prefabs=[{id:'A'},{id:'B'}];
    controller.count=6;controller.alignToSpline=false;
    assert.equal(controller.enablePopulationRules,false);
    const inactiveSignature=controller.signature();
    controller.density=.25;
    assert.equal(controller.signature(),inactiveSignature,
      'Editing inactive policy should not trigger a legacy population respawn');
    controller.density=1;
    assert.equal(controller.respawn(),6);
    const {SplinePopulationProfile}=require(path.join(tmp,'Core','SplinePopulationProfile.js'));
    let tick=0;const clock=new SplinePopulationProfile(()=>++tick);
    const begin=clock.begin();clock.end('physics',begin);
    const timing=clock.finish();assert.equal(timing.clock,'injected');assert.equal(timing.valid,true);
    assert.deepEqual(timing.phases.physics,{calls:1,elapsedMs:1});
    timing.phases.physics.calls=99;assert.equal(clock.finish().phases.physics.calls,1);
    assert.equal(new SplinePopulationProfile(()=>NaN).finish().valid,false);
    const beforePreview=controller.spawnedRoot.children.slice(),createdBefore=created.length;
    const ordinaryProfile=controller.profilePopulation('preview');
    assert.equal(ordinaryProfile.accepted,6);assert.equal(ordinaryProfile.totalCandidates,6);
    assert.equal(ordinaryProfile.mode,'ordinary');assert.equal(ordinaryProfile.nativeAcceptance,'NOT_CERTIFIED');
    assert.equal(ordinaryProfile.phases.ordinaryPrepare.calls,1);assert.equal(ordinaryProfile.phases.ordinaryDiagnostics.calls,1);
    assert.equal(ordinaryProfile.phases.report.calls,1);assert.equal(ordinaryProfile.phases.commit.calls,0);
    assert.deepEqual(controller.spawnedRoot.children,beforePreview);assert.equal(created.length,createdBefore);
    assert.throws(()=>controller.profilePopulation('invalid'),/operation/);
    const legacy=created.slice(-6).map(node=>({
      name:node.name,worldPosition:node.worldPosition,template:node.templateId
    }));
    assert.deepEqual(legacy.map(x=>x.name),[
      'Spline Object 000','Spline Object 001','Spline Object 002',
      'Spline Object 003','Spline Object 004','Spline Object 005'
    ]);
    controller.enablePopulationRules=true;controller.density=1;
    assert.equal(controller.respawn(),6,'Enabled neutral rules have no effect');
    assert.deepEqual(created.slice(-6).map(node=>node.worldPosition),
      legacy.map(x=>x.worldPosition));
    assert.deepEqual(created.slice(-6).map(node=>node.templateId),
      legacy.map(x=>x.template));
    controller.minWorldSpacing=2.1;controller.respawn();
    assert.deepEqual(created.slice(-3).map(node=>node.name),
      ['Spline Object 000','Spline Object 002','Spline Object 004'],
      'World spacing preserves original candidate index and RNG channel');
    assert.deepEqual(created.slice(-3).map(node=>node.templateId),
      [legacy[0].template,legacy[2].template,legacy[4].template],
      'Thinning must not reshuffle deterministic prefab variant selection');
    controller.minWorldSpacing=0;controller.exclusions=[{startProgress:.2,endProgress:.8}];
    assert.equal(controller.respawn(),3,'Exclude progress 0.2–0.8');
    assert.deepEqual(created.slice(-3).map(n=>n.name),
      ['Spline Object 000','Spline Object 004','Spline Object 005']);
    const before=controller.spawnedRoot.children.slice();
    controller.density=-1;assert.throws(()=>controller.respawn());
    assert.throws(()=>controller.profilePopulation('preview'));
    assert.equal(controller.populationProfile,null,'Profiling failure clears transient session');
    assert.deepEqual(controller.spawnedRoot.children,before,
      'Malformed policy cannot delete previous population');
    assert(before.every(n=>n.isValid));
    controller.density=1;controller.exclusions=[];
    spline.evaluateWorldPosition=()=>new Vec3(NaN,0,0);
    assert.throws(()=>controller.respawn(),'Invalid final World centers rejected');
    assert(before.every(n=>n.isValid));
    spline.evaluateWorldPosition=t=>new Vec3(10*t,0,0);
    controller.enablePopulationRules=false;controller.respawn();
    assert.deepEqual(created.slice(-6).map(n=>n.name),legacy.map(x=>x.name),
      'Turning rules off restores legacy population output');
    // Same controller/root, graph mode uses graph parameters only.
    const graph={version:1,output:'out',nodes:[{id:'source',type:'spline'},{id:'dist',type:'spacing',input:'source',spacing:2,includeEnd:true},
      {id:'shift',type:'offset',input:'dist',offset:{x:0,y:2,z:0},space:'world'},
      {id:'scale',type:'scale',input:'shift',minScale:2,maxScale:2},
      {id:'variant',type:'prefab',input:'scale',weights:[0,1],seed:0},{id:'out',type:'output',input:'variant'}]};
    controller.usePopulationGraph=true;controller.populationGraphJson=JSON.stringify(graph);
    controller.offset=new Vec3(100,100,100);controller.count=99;controller.scaleMultiplier=9;
    const oldRoot=controller.spawnedRoot,oldNodes=oldRoot.children.slice();
    const preview=controller.previewPopulationGraph();assert.equal(preview.length,6);
    assert.deepEqual(oldRoot.children,oldNodes);assert.equal(controller.previewPlacement().length,6);
    const graphStats=controller.summarizePlacement();assert.equal(graphStats.total,6);assert.equal(graphStats.accepted,6);assert.equal(graphStats.graphStages.length,5);assert.deepEqual(oldRoot.children,oldNodes);
    const graphProfile=controller.profilePopulation('preview');
    assert.equal(graphProfile.accepted,6);assert.equal(graphProfile.mode,'graph');
    assert.equal(graphProfile.phases.graphHost.calls,1);assert.equal(graphProfile.phases.graphEvaluate.calls,1);
    assert.equal(graphProfile.phases.report.calls,1);assert.equal(graphProfile.phases.commit.calls,0);
    assert.deepEqual(oldRoot.children,oldNodes);
    const respawnProfile=controller.profilePopulation('respawn');
    assert.equal(respawnProfile.accepted,6);assert.equal(respawnProfile.totalCandidates,null);
    assert.equal(respawnProfile.phases.commit.calls,1);assert.equal(respawnProfile.phases.report.calls,0);
    assert.equal(controller.spawnedRoot,oldRoot);
    assert(oldNodes.every(n=>!n.isValid));
    assert.deepEqual(oldRoot.children.map(n=>n.worldPosition.x),[0,2,4,6,8,10]);
    assert(oldRoot.children.every(n=>n.worldPosition.y===2&&n.templateId==='B'&&n.scale.x===2&&n.worldRotation.axes.length===3));
    assert.equal(controller.getPopulationGraphMetrics().nodes,6);
    const committed=oldRoot.children.slice();
    const allocationStart=created.length;failAfter=2;failPrefab=true;assert.throws(()=>controller.respawn(),/instantiate failure/i);failPrefab=false;
    assert.equal(created.length,allocationStart+2);assert(created.slice(allocationStart).every(n=>!n.isValid));
    assert.deepEqual(oldRoot.children,committed);assert(committed.every(n=>n.isValid));
    controller.populationGraphJson='bad';assert.throws(()=>controller.respawn());assert.deepEqual(oldRoot.children,committed);
    controller.populationGraphAsset={json:graph};assert.equal(controller.respawn(),6);
    controller.populationGraphAsset=null;controller.populationGraphJson=JSON.stringify(graph);
    controller.spawnOnStart=true;assert.equal(controller.spawn(),0);
    controller.rebuildOnChange=true;const same=oldRoot.children.slice();controller.update();assert.deepEqual(oldRoot.children,same);
    controller.populationGraphJson='invalid';controller.update();assert(controller.getPopulationGraphError());assert.deepEqual(oldRoot.children,same);
    graph.nodes[1].spacing=5;controller.populationGraphJson=JSON.stringify(graph);controller.update();assert.equal(oldRoot.children.length,3);assert.equal(controller.getPopulationGraphError(),'');
    graph.nodes[0].slot=1;controller.populationGraphJson=JSON.stringify(graph);assert.throws(()=>controller.respawn(),/slot 1/i);
    controller.graphSplineB=spline;assert.equal(controller.respawn(),3);
    const emptyController=new SplineObjectController();emptyController.usePopulationGraph=true;emptyController.graphSplineB=spline;emptyController.prefabs=controller.prefabs;emptyController.populationGraphJson=JSON.stringify(graph);
    failAfter=1;failPrefab=true;assert.throws(()=>emptyController.respawn(),/instantiate failure/i);failPrefab=false;
    assert.equal(emptyController.spawnedRoot,null);assert.equal(emptyController.node.children.length,0);
    assert.equal(emptyController.respawn(),3);emptyController.onDestroy();assert.equal(emptyController.spawnedRoot.children.length,0);
    controller.onDisable();assert.equal(oldRoot.children.length,0);
    controller.onEnable();assert.equal(oldRoot.children.length,3);
    controller.onDestroy();assert.equal(oldRoot.children.length,0);
  }finally{Module._load=original;}
  const pkg=require(root+'/package.json');
  assert(pkg.scripts.test.includes('tests/spline-population-v2.test.cjs'));
  const ui=require(root+'/dist/contributions/inspector/ObjectController.js');
  for(const key of ['enablePopulationRules','density','densityKeys','exclusions','minWorldSpacing'])
    assert(ui.template.includes('spl-field-'+key),'Missing Advanced Population Inspector '+key);
  console.log('SPLINE POPULATION V2 PASS: density keys, seeded thinning, wrapped exclusion, World center gap, safe preflight, legacy opt-out.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
