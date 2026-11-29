'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spline-instantiate-'));
try{
  cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
  class Vec3 {
    constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}
    clone(){return new Vec3(this.x,this.y,this.z);}
    static add(o,a,b){o.x=a.x+b.x;o.y=a.y+b.y;o.z=a.z+b.z;return o;}
    static transformQuat(o,a){return o===a?o:Object.assign(o,a);}
    static multiplyScalar(o,a,s){o.x=a.x*s;o.y=a.y*s;o.z=a.z*s;return o;}
  }
  class Quat {
    constructor(x=0,y=0,z=0,w=1){this.x=x;this.y=y;this.z=z;this.w=w;}
    clone(){return new Quat(this.x,this.y,this.z,this.w);}
    static fromEuler(o){return o;}
    static multiply(o,a,b){return o;}
  }
  class Node {
    constructor(name='node'){
      this.uuid=name;this.name=name;this.isValid=true;this.parent=null;this.children=[];this.scale=new Vec3(1,1,1);
      this.position=new Vec3();this.rotation=new Quat();this.active=true;
      this.worldPosition=new Vec3();this.worldRotation=new Quat();
      this.worldMatrix={m00:1,m01:0,m02:0,m04:0,m05:1,m06:0,m08:0,m09:0,m10:1,m12:0,m13:0,m14:0};
    }
    setParent(parent){this.removeFromParent();this.parent=parent;if(parent)parent.children.push(this);}
    removeFromParent(){if(this.parent){const i=this.parent.children.indexOf(this);if(i>=0)this.parent.children.splice(i,1);this.parent=null;}}
    setWorldPosition(position){this.worldPosition=position.clone();}
    setWorldRotation(rotation){this.worldRotation=rotation;this.rotation=rotation.clone();}
    setPosition(position){this.position=position.clone();}
    setRotation(rotation){this.rotation=rotation.clone();}
    setScale(scale){this.scale=scale.clone();}
    destroy(){this.isValid=false;}
    getComponent(){return null;}
    getComponents(){return this.components??[];}
  }
  const noOp=()=>{};
  const decorator=(...args)=>args.length>1?undefined:noOp;
  const cc={_decorator:{ccclass:()=>cls=>cls,property:decorator,menu:()=>cls=>cls,executeInEditMode:()=>cls=>cls},
    Enum:o=>o,Vec3,Quat,Node,Component:class Component{getComponent(){return null;}},Prefab:class Prefab{},
    instantiate:()=>new Node('instance')};
  const original=Module._load;
  Module._load=function(req,parent,isMain){if(req==='cc')return cc;if(req==='cc/env')return {EDITOR_NOT_IN_PREVIEW:false};return original.call(this,req,parent,isMain);};
  try{
    const {SplineInstantiate,InstantiateMethod}=require(path.join(out,'Components','SplineInstantiate.js'));
    const pathNode=new Node('spline');
    const spline={node:pathNode,count:2,closed:false,length:10,getRevision:()=>"constant",
      distanceAtT:t=>10*t*t,evaluateWorldPosition:t=>new Vec3(t*10,0,0),evaluateRotation:()=>new Quat()};
    const inst=new SplineInstantiate();inst.node=new Node('parent');inst.prefab={uuid:'prefab'};inst.spline=spline;
    inst.count=4;inst.respawn();
    assert.equal(inst._generated.length,4);
    assert(Math.abs(inst._generated.at(-1).worldPosition.x-10)<1e-6);
    inst.method=InstantiateMethod.Distance;inst.spacing=3;
    inst.respawn();assert.deepEqual(inst._generated.map(n=>n.worldPosition.x),[0,3,6,9]);
    inst.startProgress=.2;inst.endProgress=.8;inst.respawn();
    assert.deepEqual(inst._generated.map(n=>n.worldPosition.x),[2,5,8]);
    inst.startProgress=0;inst.endProgress=1;
    spline.closed=true;inst.spacing=5;inst.respawn();
    assert.deepEqual(inst._generated.map(n=>n.worldPosition.x),[0,5],'No duplicate full closed loop endpoint');
    spline.closed=false;inst.method=InstantiateMethod.Count;inst.count=5;
    inst.randomOffset=new Vec3(1,2,3);inst.seed=111;inst.scaleMultiplier=2;
    inst.respawn();const offsetA=inst._generated.map(n=>n.worldPosition.x);
    inst.respawn();assert.deepEqual(inst._generated.map(n=>n.worldPosition.x),offsetA,'Seeded jitter must be stable');
    assert.equal(inst._generated[0].scale.x,2);
    const {SplinePositionMode}=require(path.join(out,'Core','SplinePosition.js'));
    inst.randomOffset=new Vec3();inst.method=InstantiateMethod.Count;inst.count=3;
    inst.rangeMode=SplinePositionMode.Distance;inst.startDistance=1;inst.endDistance=6;
    inst.respawn();assert.deepEqual(inst._generated.map(n=>n.worldPosition.x),[1,3.5,6]);
    inst.rangeMode=SplinePositionMode.SplineT;inst.startProgress=.5;inst.endProgress=1;
    inst.respawn();assert.deepEqual(inst._generated.map(n=>n.worldPosition.x),[2.5,6.25,10]);
    assert.equal(inst.spawn(),0,'Existing generated scene nodes prevent duplicates');
    const existing=inst.spawnedRoot.children.slice();
    inst._runtimeSpawned=false;inst.onEnable();
    assert.deepEqual(inst.spawnedRoot.children,existing,'Play must not duplicate manual scene instances');
    assert.equal(inst._generated.length,3);
    inst.clear();assert.equal(inst._generated.length,0);assert.equal(inst.spawnedRoot.children.length,0);
    assert.equal(inst.spawn(),3,'Spawn should work after clearing');
    const clones=inst.spawnedRoot.children.slice();inst.onDisable();
    assert(clones.every(n=>!n.isValid),'Runtime owned clones are cleared on disable');
    // Opt-in reuse, bounded idle budget, prefab identity and baseline transforms.
    inst.useObjectPool=true;inst.poolCapacity=3;inst.count=3;inst.rangeMode=SplinePositionMode.NormalizedDistance;
    inst.startProgress=0;inst.endProgress=1;inst.scaleMultiplier=2;inst.respawn();
    const pooled=inst._generated.slice(),firstStats=inst.poolStats;
    assert.equal(firstStats.created,3);assert.equal(firstStats.active,3);
    pooled[0].setScale(new Vec3(99,99,99));pooled[0].rotation=new Quat(0,1,0,0);
    inst.alignToSpline=false;inst.respawn();
    assert(inst._generated.every(n=>pooled.includes(n)));assert(inst._generated.every(n=>n.scale.x===2&&n.rotation.w===1));
    assert.equal(inst.poolStats.created,3);assert.equal(inst.poolStats.reused,3);
    inst.count=1;inst.respawn();assert.equal(inst.poolStats.idle,2);
    inst.clearIdlePool();assert.equal(inst.poolStats.idle,0);assert.equal(inst.poolStats.active,1);
    const oldPrefab=inst._generated[0];inst.prefab={uuid:'replacement'};inst.respawn();
    assert(!oldPrefab.isValid);assert(!pooled.includes(inst._generated[0]));
    const foreign=new Node('foreign');foreign.setParent(inst.spawnedRoot);
    inst.clear();assert(!foreign.isValid);assert.equal(inst.poolStats.active,0);assert.equal(inst.poolStats.idle,1);
    inst.spawn();const finalNode=inst._generated[0];inst.onDisable();assert(!finalNode.isValid);
    assert.equal(inst.poolStats.idle,0);
    const {SplinePrefabPool}=require(path.join(out,'Core','SplinePrefabPool.js'));
    const pool=new SplinePrefabPool(),parent=new Node('lease-parent'),prefab={};
    pool.setCapacity(1);
    const n=pool.acquire(prefab,parent,node=>assert.equal(node.active,false));
    assert.equal(n.active,true);assert(!pool.release(new Node('not-owned')));
    assert(pool.release(n));assert(!pool.release(n));assert.equal(n.parent,null);assert.equal(n.active,false);
    assert.throws(()=>pool.acquire(prefab,parent,()=>{throw Error('configuration failed');}),/configuration failed/);
    assert(!n.isValid);assert.equal(pool.stats.active,0);assert.equal(pool.stats.idle,0);
    assert.throws(()=>pool.setCapacity(-1),/capacity/);
    const n2=pool.acquire(prefab,parent,()=>{}),n3=pool.acquire(prefab,parent,()=>{});
    pool.release(n2);pool.release(n3);assert(!n3.isValid);assert.equal(pool.stats.idle,1);
    pool.dispose();assert(!n2.isValid);assert.equal(pool.stats.idle,0);
    // Lifecycle callbacks on root and inactive children; failed release
    // discards the unsafe instance instead of caching it.
    pool.setCapacity(2);const lifecycle=[];
    const hookNode=pool.acquire(prefab,parent,node=>{
        const child=new Node('child');child.active=false;child.setParent(node);
        node.components=[{onSplinePoolAcquire(ctx){assert.equal(ctx.node.active,false);lifecycle.push('root+'+ctx.reused);},
            onSplinePoolRelease(ctx){assert.equal(ctx.node.active,false);lifecycle.push('root-');}}];
        child.components=[{onSplinePoolAcquire(){lifecycle.push('child+');},onSplinePoolRelease(){lifecycle.push('child-');}}];
    });
    assert.deepEqual(lifecycle,['root+false','child+']);pool.release(hookNode);
    assert.deepEqual(lifecycle.slice(-2),['child-','root-']);
    assert.equal(pool.acquire(prefab,parent,()=>{}),hookNode);
    assert.deepEqual(lifecycle.slice(-2),['root+true','child+']);
    hookNode.components.push({onSplinePoolRelease(){throw Error('unsafe reset');}});
    assert(pool.release(hookNode));assert(!hookNode.isValid);assert.equal(pool.stats.idle,0);
    assert.match(pool.lastLifecycleError,/unsafe reset/);
    // Large multi-variant idle population: acquire touches only its bucket.
    // Count isValid reads on unrelated nodes instead of gating on machine timing.
    pool.setCapacity(2048);
    const variants=Array.from({length:128},(_,i)=>({uuid:'variant-'+i}));
    const entries=variants.map(prefab=>pool.acquire(prefab,parent,()=>{}));
    for(const node of entries)pool.release(node);
    let unrelatedReads=0;
    for(const node of entries.slice(0,-1)){
        let valid=true;Object.defineProperty(node,'isValid',{get(){unrelatedReads++;return valid;},set(v){valid=v;}});
    }
    const matching=entries.at(-1);
    for(let i=0;i<1024;i++){assert.equal(pool.acquire(variants.at(-1),parent,()=>{}),matching);pool.release(matching);}
    assert.equal(unrelatedReads,0,'No validity scan of unrelated idle variants');
    assert.equal(pool.stats.idle,128);pool.setCapacity(2);assert.equal(pool.stats.idle,2);
    assert(!entries[0].isValid);assert(matching.isValid);
    pool.retainPrefabs([variants.at(-1)]);assert.equal(pool.stats.idle,1);
    const replacement=pool.acquire(variants.at(-1),parent,()=>{});
    assert.equal(replacement,matching);pool.release(replacement);
    pool.dispose();assert(!matching.isValid);assert.equal(pool.stats.idle,0);
    console.log('PREFAB POOL COMPLEXITY PASS: 1024 matching acquisitions across 128 variants; zero unrelated validity reads.');
    console.log('INSTANTIATE MOCK PASS: Count/Distance, ranges, closed endpoint, deterministic offsets, scale and lifecycle.');
  }finally{Module._load=original;}
}finally{fs.rmSync(out,{recursive:true,force:true});}
