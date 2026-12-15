'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-moving-commit-'));
const point=(x=0,y=0,z=0)=>({x,y,z});
const rotation=(angle=0)=>({x:0,y:0,z:Math.sin(angle/2),w:Math.cos(angle/2)});
const pose=(x,angle=0)=>({position:point(x),rotation:rotation(angle)});
const sphere=x=>({kind:'sphere',center:point(x),radius:.2});
const caps={maxDispatches:32,maxPairTests:32,maxRigidIntervals:4096,maxBroadphaseCells:50000,maxBroadphaseCandidates:5000};
try{
    cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
    const {SplineProximityRegistry}=require(path.join(out,'Core/SplineProximity.js'));
    const {compileMovingRuntimeProposal:compile}=require(path.join(out,'Core/SplineMovingRuntimeProposal.js'));
    const {rebasePrimitivePose}=require(path.join(out,'Core/SplineProximityShapes.js'));
    const {commitMovingRuntimeWriteOrder:commit}=require(path.join(out,'Core/SplineMovingRuntimeCommit.js'));
    function fixture(useBox=false){
        const registry=new SplineProximityRegistry(),rear={},front={},calls=[];
        const frontShape=useBox?{kind:'obb',box:{center:point(2.25),half:point(.3,.15,.1),
            axes:[point(1),point(0,1),point(0,0,1)]}}:sphere(2);
        registry.set(rear,point(0),.2);
        if(useBox)registry.setAnchoredPrimitive(front,point(2),frontShape);
        else registry.set(front,point(2),.2);
        const states=new Map([[rear,{...pose(0),shape:sphere(0)}],[front,{...pose(2),shape:frontShape}]]);
        const requests=[front,rear].map(owner=>{
            const from=states.get(owner),to=owner===front?pose(4,Math.PI/4):pose(2);
            return {owner,proposal:compile(from.shape,from,to,.1,0,.001),
                staticRevision:registry.staticRevision,isCurrent:()=>true};
        });
        function apply(owner,kind,value){
            calls.push([owner,kind]);
            const prior=states.get(owner),next={...prior,[kind]:{...value}};
            states.set(owner,{...next,shape:rebasePrimitivePose(prior.shape,prior,next)});
        }
        const writer={isContextCurrent:()=>true,read:owner=>states.get(owner),
            writePosition:(owner,value)=>apply(owner,'position',value),writeRotation:(owner,value)=>apply(owner,'rotation',value)};
        return {registry,rear,front,calls,states,requests,writer};
    }
    const run=(f,opts)=>commit(f.registry,f.requests,caps,f.writer,opts);

    let f=fixture();
    f.requests.reverse();
    let r=run(f);
    assert.equal(r.status,'held');assert.equal(r.reason,'preflight-sequential-possible-contact');
    assert.equal(r.attempted,0);assert.equal(f.calls.length,0);

    f=fixture(true);
    const revision=f.registry.staticRevision;
    r=run(f);
    assert.equal(r.status,'committed',r.reason);
    assert(r.needsReconciliation);assert.equal(r.nativeCertified,false);
    assert.equal(r.attempted,4);assert.equal(r.verified,4);assert.equal(r.readbacks,18);
    assert.equal(r.postReadback,'expected');
    assert.deepEqual(f.calls,[[f.front,'position'],[f.front,'rotation'],[f.rear,'position'],[f.rear,'rotation']]);
    assert.equal(f.states.get(f.front).position.x,4);
    assert(Math.abs(f.states.get(f.front).rotation.z-Math.sin(Math.PI/8))<1e-12);
    assert.equal(f.states.get(f.rear).position.x,2);
    assert.equal(f.registry.get(f.front).position.x,2);assert.equal(f.registry.staticRevision,revision);

    f=fixture();
    r=run(f,{maxReadbacks:17});
    assert.equal(r.reason,'readback-budget');assert.equal(r.readbacks,0);assert.equal(f.calls.length,0);
    f.states.get(f.front).position.x=2.01;
    r=run(f);
    assert.equal(r.reason,'start-readback');assert.equal(f.calls.length,0);

    f=fixture();
    let write=f.writer.writePosition;
    f.writer.writePosition=(owner,value)=>{write(owner,value);throw Error('Setter threw after writing');};
    r=run(f);
    assert.equal(r.status,'interrupted');assert.equal(r.reason,'writer-failed');
    assert.equal(r.attempted,1);assert.equal(r.verified,0);assert.equal(r.postReadback,'expected');
    assert(r.needsReconciliation);assert.equal(f.calls.length,1);assert.equal(f.states.get(f.front).position.x,4);
    assert.equal(f.states.get(f.rear).position.x,0,'No reverse write or second owner after error');

    f=fixture();
    f.writer.writeRotation=()=>true;
    r=run(f);
    assert.equal(r.status,'interrupted');assert.equal(r.reason,'post-write-readback');
    assert.equal(r.attempted,2);assert.equal(r.verified,1);assert.equal(r.postReadback,'previous');

    f=fixture();
    write=f.writer.writePosition;
    f.writer.writePosition=(owner,value)=>{
        write(owner,value);
        f.states.get(f.rear).position.y=1e-10;
    };
    r=run(f);
    assert.equal(r.reason,'post-write-readback');assert.equal(r.postReadback,'diverged');
    assert.equal(f.calls.length,1,'An untouched peer may not silently drift');

    f=fixture();
    write=f.writer.writePosition;
    let nested;
    f.writer.writePosition=(owner,value)=>{
        nested=run(f);
        write(owner,{...value,x:value.x+1e-7});
        value.x=-200;
    };
    r=run(f);
    assert.equal(nested.status,'held');assert.equal(nested.reason,'busy');
    assert.equal(r.status,'committed',r.reason);
    assert(Math.abs(f.states.get(f.front).position.x-4)<1e-6);

    f=fixture();
    write=f.writer.writePosition;
    f.writer.writePosition=(owner,value)=>write(owner,{...value,x:value.x+1e-3});
    r=run(f);
    assert.equal(r.reason,'post-write-readback');assert.equal(f.calls.length,1);

    f=fixture();
    write=f.writer.writePosition;
    let horizon;
    f.writer.writePosition=(owner,value)=>{
        write(owner,value);
        horizon=f.registry.openMovingHorizon(.1,[f.front,f.rear]);
    };
    r=run(f);
    assert.equal(r.reason,'stale-context');assert.equal(r.attempted,1);assert.equal(r.verified,0);
    horizon.close();

    f=fixture();
    const read=f.writer.read;
    f.writer.read=owner=>f.calls.length?null:read(owner);
    r=run(f);
    assert.equal(r.reason,'post-write-readback');assert.equal(r.postReadback,'unavailable');
    assert.equal(r.attempted,1);assert.equal(r.verified,0);
    console.log('MOVING COMMIT Q2G4C2 PASS: fresh preflight, ordered writes, native readback guards, bounded drift and partial failures.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
