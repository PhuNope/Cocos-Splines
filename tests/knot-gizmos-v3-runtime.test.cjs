'use strict';
const assert=require('node:assert/strict');
const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'spline-knot-v3-'));
async function test() {
    cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',dir]);
    class Vec3 {
        constructor(x=0,y=0,z=0){this.set(x,y,z);}
        set(x,y,z){
            if(typeof x==='object')Object.assign(this,x);
            else Object.assign(this,{x,y,z});
            return this;
        }
        clone(){return new Vec3(this.x,this.y,this.z);}
        static transformQuat(out,v){return out.set(v);}
        static transformMat4(out,v,m){
            const {x,y,z}=v;
            return out.set(x*m.m00+y*m.m04+z*m.m08+m.m12,
                x*m.m01+y*m.m05+z*m.m09+m.m13, x*m.m02+y*m.m06+z*m.m10+m.m14);
        }
        static add(out,a,b){return out.set(a.x+b.x,a.y+b.y,a.z+b.z);}
        static subtract(out,a,b){return out.set(a.x-b.x,a.y-b.y,a.z-b.z);}
        static multiplyScalar(out,a,s){return out.set(a.x*s,a.y*s,a.z*s);}
        static dot(a,b){return a.x*b.x+a.y*b.y+a.z*b.z;}
        static cross(out,a,b){return out.set(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
    }
    class Mat4 {
        static invert(out,input){return Object.assign(out,input.inverse);}
    }
    function matrix(values,inverse){
        const matrixFields=['m00','m01','m02','m04','m05','m06','m08','m09','m10'];
        const basis=entries=>Object.fromEntries(matrixFields.map((key,i)=>[key,entries[i]]));
        return {...basis(values),m12:12,m13:32,m14:7,inverse:{...basis(inverse),m15:1}};
    }
    class Quat {
        constructor(){this.x=0;this.y=0;this.z=0;this.w=1;}
        clone(){return Object.assign(new Quat(),this);}
        static invert(out){return out;}
        static fromEuler(out,x,y,z){out.x=x;out.y=y;out.z=z;return out;}
        static toEuler(out,q){return out.set(q.x,q.y,q.z);}
    }
    class Node {
        constructor(name){this.name=name;this.uuid=name;this.parent=null;this.children=[];this.position=new Vec3();
            this.activeInHierarchy=true;
            this.rotation=new Quat();this.worldRotation=new Quat();this.isValid=true;this.enabled=true;this.components=[];}
        getComponent(type){
            if(typeof type==='string'&&type==='Splines.SplineContainer')return this.spline||null;
            return this.components.find(c=>c instanceof type)||null;
        }
        setWorldRotation(q){this.worldRotation=q.clone();}
        setPosition(v){this.position=v.clone();}
    }
    class Component {constructor(){this.enabled=true;this.isValid=true;}}
    const noop=()=>{};
    const dec={ccclass:()=>cls=>cls,property:()=>noop,menu:()=>cls=>cls,executeInEditMode:()=>cls=>cls};
    const cc={_decorator:dec,Component,Node,Vec3,Quat,Mat4,Enum:v=>v};
    const original=Module._load;
    Module._load=function(request,parent,isMain){
        if(request==='cc')return cc;
        return original.apply(this,arguments);
    };
    try {
        const {SplineKnot,TangentMode}=require(path.join(dir,'Core/SplineKnot.js'));
        const {SplineKnotGizmos}=require(path.join(dir,'Editor/SplineKnotGizmos.js'));
        const rootNode=new Node('root');
        const nodeA=new Node('A'),nodeB=new Node('B');
        nodeA.parent=rootNode;nodeB.parent=rootNode;rootNode.children=[nodeA,nodeB];
        const knot=new SplineKnot();knot.node=nodeA;nodeA.components.push(knot);
        const knotB=new SplineKnot();knotB.node=nodeB;nodeB.components.push(knotB);
        let refreshCount=0;
        const spline={count:2,dimension:0,refresh(){refreshCount++;},
            getNaturalResolvedKnots(){return [
                {tangentIn:{x:-2,y:0,z:0},tangentOut:{x:2,y:0,z:0}},
                {tangentIn:{x:-1,y:0,z:0},tangentOut:{x:1,y:0,z:0}},
            ];}};
        rootNode.spline=spline;
        spline.node=rootNode;
        spline.knots=[knot,knotB];
        rootNode.worldMatrix=matrix([0,2,0,-3,1,0,0,0,4],[1/6,-1/3,0,1/2,0,0,0,0,1/4]);
        knot.mode=TangentMode.AutoSmooth;
        assert.equal(knot.editorTangentOut.x,2,'AutoSmooth getter uses resolved tangent');
        const gizmo=new SplineKnotGizmos(knot);
        globalThis.Gizmos3D={
            move:name=>[{property:name,visual:'axis'}],
            rotate:name=>[{property:name,visual:'rotation'}],
        };
        const handles=gizmo.onGizmoHandles();
        assert.deepEqual(handles.map(x=>x.property),['editorTangentIn','editorTangentOut','editorWorldEuler']);
        gizmo.onGizmoChanged('editorTangentOut','begin');
        knot.editorTangentOut=new Vec3(4,2,0);
        assert.equal(knot.mode,TangentMode.Broken,'Editing AutoSmooth must materialize into Broken');
        assert.equal(knot.tangentIn.x,-2,'Opposite tangent kept');
        assert.equal(knot.tangentOut.x,4);
        assert(refreshCount>0,'Updating tangent invalidates spline');
        gizmo.onGizmoChanged('editorTangentOut','cancel');
        assert.equal(knot.mode,TangentMode.AutoSmooth,'Cancel restores tangent mode');
        assert.equal(knot.tangentOut.x,1,'Cancel restores serialized tangent');
        assert.equal(knot.tangentIn.x,-1,'Cancel restores opposite serialized tangent');
        gizmo.onGizmoChanged('editorWorldEuler','begin');
        knot.editorWorldEuler=new Vec3(10,20,30);
        assert.equal(nodeA.worldRotation.z,30,'Rotate Gizmo writes node world rotation');
        gizmo.onGizmoChanged('editorWorldEuler','cancel');
        assert.equal(nodeA.worldRotation.z,0,'Cancel restores node world rotation');
        const groupProperty='editorGroupPosition';
        const otherGizmo=new SplineKnotGizmos(knotB);
        let selected=['B','foreign','A'];
        const commits=[];
        global.Editor={
            Selection:{getSelected:()=>selected},
            Message:{request:async (...args)=>{commits.push(args);return {ok:true};}},
        };
        const settle=()=>new Promise(resolve=>setImmediate(resolve));
        assert(!gizmo.onGizmoHandles().some(handle=>handle.property===groupProperty));
        selected=['B','A'];
        spline.knots=[knotB,knot];
        spline.reversed=true;
        assert.deepEqual(gizmo.onGizmoHandles().map(handle=>handle.property),[groupProperty]);
        assert.deepEqual(otherGizmo.onGizmoHandles(),[],'Only the earliest selected sibling owns the handle');
        nodeA.setPosition(new Vec3(1,2,4));
        nodeB.setPosition(new Vec3(3,6,5));
        const beforeA=nodeA.position.clone(),beforeB=nodeB.position.clone();
        const dragTo=(x,y,z)=>{knot.editorGroupPosition=Vec3.add(new Vec3(),origin,new Vec3(x,y,z));};
        let origin=knot.editorGroupPosition;
        gizmo.onGizmoChanged(groupProperty,'begin');
        selected=['A']; // The Scene can briefly change selection while the pointer is captured.
        dragTo(-3,2,4);
        dragTo(-6,4,8);
        assert.deepEqual(nodeA.position,new Vec3(2,4,6));
        assert.deepEqual(nodeB.position,new Vec3(4,8,7),'Previews use the original spacing, without accumulated deltas');
        gizmo.onGizmoChanged(groupProperty,'cancel');
        assert.deepEqual(nodeA.position,beforeA);
        assert.deepEqual(nodeB.position,beforeB);
        await settle();
        assert.equal(commits.length,0,'Cancellation never persists positions');

        selected=['B','A'];
        gizmo.onGizmoChanged(groupProperty,'begin');
        dragTo(-6,4,8);
        gizmo.onGizmoChanged(groupProperty,'end');
        assert.deepEqual(nodeA.position,beforeA,'Restore the serialized baseline before IPC');
        assert.deepEqual(nodeB.position,beforeB);
        await settle();
        assert.deepEqual(commits,[['cocos-splines','commit-knot-move','root',0,[
            {uuid:'A',position:{x:1,y:2,z:4}},{uuid:'B',position:{x:3,y:6,z:5}},
        ],{x:1,y:2,z:2}]]);
        gizmo.onGizmoChanged(groupProperty,'begin');
        gizmo.onGizmoChanged(groupProperty,'end');
        await settle();
        assert.equal(commits.length,1,'Clicking the handle without moving produces no edit');

        rootNode.worldMatrix=matrix([2,0,2,1,3,0,0,0,1],[1/2,0,-1,-1/6,1/3,1/3,0,0,1]);
        spline.dimension=1;
        assert.equal(gizmo.onGizmoHandles()[0].plane,'view');
        origin=knot.editorGroupPosition;
        gizmo.onGizmoChanged(groupProperty,'begin');
        dragTo(0,0,2);
        assert.equal(nodeA.position.z,4);
        assert.equal(nodeB.position.z,5);
        assert(Math.abs(nodeA.position.x-(1+10/19))<1e-10);
        assert(Math.abs(nodeA.position.y-(2-2/19))<1e-10);
        knotB.onDisable();
        assert.deepEqual(nodeA.position,beforeA,'Disabling a member cancels the preview');
        assert.deepEqual(nodeB.position,beforeB);

        spline.dimension=2;
        origin=knot.editorGroupPosition;
        gizmo.onGizmoChanged(groupProperty,'begin');
        dragTo(0,10,3);
        assert.deepEqual(nodeA.position,new Vec3(1,2,7));
        assert.deepEqual(nodeB.position,new Vec3(3,6,8));
        nodeB.setPosition(new Vec3(9,6,8));
        gizmo.onGizmoChanged(groupProperty,'end');
        await settle();
        assert.equal(commits.length,1,'An external edit invalidates the gesture');
        assert.deepEqual(nodeA.position,beforeA);
        assert.deepEqual(nodeB.position,new Vec3(9,6,8),'Preserve external edits when cancelling');
        delete globalThis.Gizmos3D;
        delete global.Editor;
        console.log('KNOT GIZMOS V3 PASS: tangents, rotation, 3D and planar group moves, cancellation and commit.');
    } finally {Module._load=original;}
}
test().catch(error=>{console.error(error);process.exitCode=1;})
    .finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
