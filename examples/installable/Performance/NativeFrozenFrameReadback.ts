import {_decorator,Component,Node,Vec3,BoxCollider,CapsuleCollider} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineAnimate,AnimateMethod,LoopMode,Easing,SplineUpMode,ForwardAxis} from 'db://cocos-splines/splines/Components/SplineAnimate';
import {splineProximityRegistry} from 'db://cocos-splines/splines/Core/SplineProximity';
import {measureFrozenFrameSampleError} from 'db://cocos-splines/splines/Core/SplineCubicDeviation';
import {primitiveEnclosure,measureLocalPrimitiveDiscrepancy,type ProximityPrimitive} from 'db://cocos-splines/splines/Core/SplineProximityShapes';
import {frozenFrameReadbackSchedule} from './NativeFrozenFrameReadbackMath';
const {ccclass,property}=_decorator;
interface Run{
    root:Node;source:SplineContainer;follower:SplineAnimate;target:Node;body:BoxCollider|CapsuleCollider;
    schedule:readonly number[];direction:1|-1;index:number;frames:number;settle:number;timeout:number;
    buildSha:string;runLabel:string;allowance:number;curved:boolean;capsule:boolean;
    profile:'identity'|'hierarchy';parent:Node;bodyNode:Node;
    reference:ProximityPrimitive|null;radius:number;rows:unknown[];sourceRevision:ReturnType<SplineContainer['getRevision']>;
}
/** Separate owned fixture. Explicit seeks bypass motion admission for QA;
 * never seek a user follower. Native readback is sampled, not continuous. */
@ccclass('CocosSplinesNativeFrozenFrameReadback')
export class CocosSplinesNativeFrozenFrameReadback extends Component{
    @property autoStart=true;
    @property buildSha='';
    @property runLabel='readback';
    @property capsule=false;
    @property reverse=false;
    @property curved=false;
    @property hierarchy=false;
    @property({min:2,max:65,step:1}) samples=17;
    @property({min:2,max:120,step:1}) settleFrames=8;
    @property({min:8,max:600,step:1}) timeoutFrames=120;
    @property({min:.0001,max:100}) modelAllowance=.001;
    private run:Run|null=null;
    private cleanupRoot:Node|null=null;
    private reportJson='';
    public get lastReportJson():string{return this.reportJson;}
    start():void{if(this.autoStart)this.startProbe();}
    public startProbe():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.run||this.cleanupRoot?.isValid)return false;
        this.reportJson='';let root:Node|null=null,follower:SplineAnimate|null=null;
        try{
            const schedule=frozenFrameReadbackSchedule(this.samples,this.reverse),sha=this.buildSha.trim().toLowerCase();
            if(!/^[a-f0-9]{40}$/.test(sha)||!this.runLabel.trim()||this.runLabel.length>100||
                !Number.isInteger(this.settleFrames)||this.settleFrames<2||this.settleFrames>120||
                !Number.isInteger(this.timeoutFrames)||this.timeoutFrames<this.settleFrames+2||this.timeoutFrames>600||
                !Number.isFinite(this.modelAllowance)||this.modelAllowance<=0||this.modelAllowance>100||
                splineProximityRegistry.size!==0)throw Error('Invalid settings or nonempty registry.');
            root=new Node('Frozen Frame Readback QA');root.active=false;
            let scene=this.node;while(scene.parent)scene=scene.parent;root.setParent(scene);
            const sourceNode=new Node('Readback spline');sourceNode.setParent(root);
            const profile=this.hierarchy?'hierarchy' as const:'identity' as const;
            if(profile==='hierarchy'){sourceNode.setPosition(new Vec3(4,2,-3));sourceNode.setRotationFromEuler(0,90,0);}
            const source=sourceNode.addComponent(SplineContainer);source.showGizmosAlways=false;source.samplesPerCurve=32;
            for(const z of [0,10]){
                const node=new Node('Knot '+z);node.setParent(sourceNode);node.setPosition(new Vec3(0,0,z));
                const k=node.addComponent(SplineKnot);k.mode=this.curved?TangentMode.Broken:TangentMode.Linear;
                if(this.curved){k.tangentIn=new Vec3(2,0,-3);k.tangentOut=new Vec3(2,0,3);}
            }
            const parent=profile==='hierarchy'?new Node('Readback target parent'):root;
            if(profile==='hierarchy'){parent.setParent(root);parent.setPosition(new Vec3(-2,1,3));parent.setRotationFromEuler(0,-90,0);}
            const target=new Node('Readback target');target.setParent(parent);
            const bodyNode=profile==='hierarchy'?new Node('Readback collider child'):target;
            if(profile==='hierarchy'){bodyNode.setParent(target);bodyNode.setPosition(new Vec3(.25,.125,-.5));}
            const body=this.capsule?bodyNode.addComponent(CapsuleCollider):bodyNode.addComponent(BoxCollider);
            body.center=new Vec3(.15,.1,.2);
            if(body instanceof CapsuleCollider){body.radius=.2;body.cylinderHeight=3.6;body.direction=2;}
            else body.size=new Vec3(.4,.4,4);
            follower=target.addComponent(SplineAnimate);follower.spline=source;follower.target=target;
            follower.playOnStart=false;follower.startProgress=schedule[0];follower.method=AnimateMethod.Speed;
            follower.loopMode=LoopMode.Once;follower.easing=Easing.Linear;follower.alignToSpline=true;
            follower.upMode=SplineUpMode.World;follower.forwardAxis=ForwardAxis.PositiveZ;
            follower.enablePhysicalMotion=true;follower.enableProximityAvoidance=true;
            follower.proximityUseColliderBounds=true;follower.proximityUseBoxObb=!this.capsule;
            follower.proximityUseCapsule=this.capsule;follower.proximityCollider=body;
            root.active=true;source.refresh();
            const direction:1|-1=this.reverse?-1:1;
            follower.setCurrentSpline(source,schedule[0],direction);follower.pause();
            this.run={root,source,follower,target,body,parent,bodyNode,profile,schedule,direction,index:0,frames:0,
                settle:this.settleFrames,timeout:this.timeoutFrames,buildSha:sha,runLabel:this.runLabel,
                allowance:this.modelAllowance,curved:this.curved,capsule:this.capsule,reference:null,radius:0,
                rows:[],sourceRevision:source.getRevision()};
            return true;
        }catch(e){
            if(root){root.active=false;if(follower)splineProximityRegistry.remove(follower);
                root.removeFromParent();this.cleanupRoot=root;root.destroy();}
            console.warn('[CocosSplinesFrozenFrameReadback] setup blocked: '+String(e));return false;
        }
    }
    lateUpdate():void{
        const r=this.run;if(!r)return;
        try{
            const p=r.schedule[r.index],f=r.follower;
            if(!r.root.isValid||!r.root.activeInHierarchy||!f.enabled||f.isPlaying||
                f.target!==r.target||f.proximityCollider!==r.body||f.travelDirection!==r.direction||
                r.target.parent!==r.parent||r.body.node!==r.bodyNode||
                (r.profile==='hierarchy'&&r.bodyNode.parent!==r.target)||
                r.source.getRevision()!==r.sourceRevision||Math.abs(f.currentProgress-p)>1e-8||
                splineProximityRegistry.size>1)throw Error('Fixture state changed.');
            r.frames++;
            if(r.frames<r.settle)return;
            if(!f.proximityBoundsValid||splineProximityRegistry.size!==1||!splineProximityRegistry.get(f)){
                if(r.frames>=r.timeout)throw Error('Native bounds/registry readiness timeout.');
                return;
            }
            const w=f.captureFrozenFrameGeometry(p,p,r.direction);
            if(w.status!=='eligible')throw Error('Readback witness: '+w.reason);
            const ideal=r.source.sampleProgressIdealFrozenFrame(p,w.alignment.localUp,r.direction);
            if(!ideal)throw Error('Ideal frame unavailable.');
            if(!r.reference){
                r.reference=w.localShape;
                const e=primitiveEnclosure(r.reference);
                r.radius=(e.radius+Math.hypot(e.center.x,e.center.y,e.center.z))*(1+1e-7);
            }
            const geometryError=measureLocalPrimitiveDiscrepancy(r.reference,w.localShape);
            if(geometryError===null||!Number.isFinite(geometryError))throw Error('Local geometry mismatch.');
            const q=r.target.worldRotation,pos=r.target.worldPosition;
            const basis=[new Vec3(1,0,0),new Vec3(0,1,0),new Vec3(0,0,1)]
                .map(v=>Vec3.transformQuat(new Vec3(),v,q));
            const poseError=measureFrozenFrameSampleError(ideal.position,ideal.axes,pos,basis,r.radius);
            const b=r.body.worldBounds,xyz=(v:{x:number;y:number;z:number})=>[v.x,v.y,v.z];
            const matrix=(n:Node)=>{const m=n.worldMatrix;return [m.m00,m.m01,m.m02,m.m04,m.m05,m.m06,m.m08,m.m09,m.m10,m.m12,m.m13,m.m14];};
            const row={progress:p,frames:r.frames,sourceMatrix:matrix(r.source.node),parentMatrix:matrix(r.parent),colliderMatrix:matrix(r.bodyNode),position:xyz(pos),quaternion:[q.x,q.y,q.z,q.w],
                idealPosition:xyz(ideal.position),idealAxes:ideal.axes.map(xyz),observedAxes:basis.map(xyz),
                boundsCenter:xyz(b.center),boundsHalf:xyz(b.halfExtents),localShape:w.localShape,
                ...poseError,geometryError,totalEstimate:poseError.pointErrorEstimate+geometryError};
            if(![...row.position,...row.quaternion,...row.boundsCenter,...row.boundsHalf,row.totalEstimate].every(Number.isFinite))
                throw Error('Nonfinite readback.');
            if(!f.isFrozenFrameGeometryCurrent(w))throw Error('Stale readback witness.');
            r.rows.push(row);r.index++;
            if(r.index===r.schedule.length){this.finish('captured','');return;}
            // Explicit owned test teleport. Never interpreted as runtime admission.
            f.setCurrentSpline(r.source,r.schedule[r.index],r.direction);f.pause();r.frames=0;
        }catch(e){this.finish('blocked',String(e));}
    }
    private finish(status:string,reason:string):void{
        const r=this.run;if(!r)return;this.run=null;
        r.root.active=false;splineProximityRegistry.remove(r.follower);
        r.root.removeFromParent();this.cleanupRoot=r.root;r.root.destroy();
        this.reportJson=JSON.stringify({schema:'cocos-splines/frozen-frame-readback/v2',profile:r.profile,status,reason,
            buildSha:r.buildSha,runLabel:r.runLabel,curved:r.curved,capsule:r.capsule,direction:r.direction,
            schedule:r.schedule,settleFrames:r.settle,timeoutFrames:r.timeout,modelAllowance:r.allowance,
            reference:r.reference,pivotRadius:r.radius,rows:r.rows,
            ownedOccupantRemoved:!splineProximityRegistry.get(r.follower),
            nativeCertified:false,continuousBound:false});
        console.log('[CocosSplinesFrozenFrameReadback] '+this.reportJson);
    }
    public cancelProbe():void{this.finish('canceled','Operator canceled.');}
    onDisable():void{this.cancelProbe();}
    onDestroy():void{this.cancelProbe();}
}
