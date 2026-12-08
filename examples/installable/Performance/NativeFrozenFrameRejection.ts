import {_decorator,Component,Node,Vec3,BoxCollider,CapsuleCollider} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineAnimate,AnimateMethod,LoopMode,Easing,SplineUpMode,ForwardAxis} from 'db://cocos-splines/splines/Components/SplineAnimate';
import {splineProximityRegistry} from 'db://cocos-splines/splines/Core/SplineProximity';
const {ccclass,property}=_decorator;
const CASES=['source-nonuniform','source-negative','source-uniform','source-shear','target-nonuniform','target-negative','parent-nonuniform'] as const;
type Case=typeof CASES[number];
interface Run{
    root:Node;source:SplineContainer;sourceParent:Node;target:Node;parent:Node;follower:SplineAnimate;
    caseId:Case;sha:string;label:string;capsule:boolean;dir:1|-1;p:number;
    frames:number;settle:number;timeout:number;mutated:boolean;baseline:unknown;
}
const matrix=(n:Node)=>{const m=n.worldMatrix;return [m.m00,m.m01,m.m02,m.m04,m.m05,m.m06,m.m08,m.m09,m.m10,m.m12,m.m13,m.m14];};
const pose=(f:SplineAnimate,n:Node)=>{const p=n.worldPosition,q=n.worldRotation;return [f.currentProgress,p.x,p.y,p.z,q.x,q.y,q.z,q.w];};
/** Negative tests only. A valid rigid baseline must exist before editing
 * the owned fixture. A setup failure or unrelated rejection is BLOCKED,
 * never a matched rejection. No other scene object is modified. */
@ccclass('CocosSplinesNativeFrozenFrameRejection')
export class CocosSplinesNativeFrozenFrameRejection extends Component{
    @property autoStart=true;
    @property caseId='source-nonuniform';
    @property buildSha='';
    @property runLabel='rejection';
    @property capsule=false;
    @property reverse=false;
    @property({min:2,max:120,step:1}) settleFrames=8;
    @property({min:8,max:600,step:1}) timeoutFrames=120;
    private run:Run|null=null;
    private cleanupRoot:Node|null=null;
    private reportJson='';
    public get lastReportJson():string{return this.reportJson;}
    start():void{if(this.autoStart)this.startProbe();}
    public startProbe():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.run||this.cleanupRoot?.isValid)return false;
        let root:Node|null=null,follower:SplineAnimate|null=null;this.reportJson='';
        try{
            const id=this.caseId as Case,sha=this.buildSha.trim().toLowerCase();
            if(!CASES.includes(id)||! /^[a-f0-9]{40}$/.test(sha)||!this.runLabel.trim()||this.runLabel.length>100||
                !Number.isInteger(this.settleFrames)||this.settleFrames<2||this.settleFrames>120||
                !Number.isInteger(this.timeoutFrames)||this.timeoutFrames<this.settleFrames+2||this.timeoutFrames>600||
                splineProximityRegistry.size!==0)throw Error('Invalid settings or nonempty registry.');
            root=new Node('Frozen Frame Rejection QA');root.active=false;
            let scene=this.node;while(scene.parent)scene=scene.parent;root.setParent(scene);
            const sourceParent=new Node('Source parent');sourceParent.setParent(root);
            const sourceNode=new Node('Source');sourceNode.setParent(sourceParent);
            const source=sourceNode.addComponent(SplineContainer);source.showGizmosAlways=false;source.samplesPerCurve=32;
            for(const z of [0,10]){
                const k=new Node('Knot '+z);k.setParent(sourceNode);k.setPosition(new Vec3(0,0,z));
                k.addComponent(SplineKnot).mode=TangentMode.Linear;
            }
            const parent=new Node('Target parent');parent.setParent(root);
            const target=new Node('Target');target.setParent(parent);
            const body=this.capsule?target.addComponent(CapsuleCollider):target.addComponent(BoxCollider);
            if(body instanceof CapsuleCollider){body.radius=.2;body.cylinderHeight=3.6;body.direction=2;}
            else body.size=new Vec3(.4,.4,4);
            follower=target.addComponent(SplineAnimate);follower.spline=source;follower.target=target;
            const dir:1|-1=this.reverse?-1:1,p=this.reverse?.8:.2;
            follower.playOnStart=false;follower.startProgress=p;follower.method=AnimateMethod.Speed;
            follower.loopMode=LoopMode.Once;follower.easing=Easing.Linear;follower.alignToSpline=true;
            follower.upMode=SplineUpMode.World;follower.forwardAxis=ForwardAxis.PositiveZ;
            follower.enablePhysicalMotion=true;follower.enableProximityAvoidance=true;
            follower.proximityUseColliderBounds=true;follower.proximityUseBoxObb=!this.capsule;
            follower.proximityUseCapsule=this.capsule;follower.proximityCollider=body;
            root.active=true;source.refresh();follower.setCurrentSpline(source,p,dir);follower.pause();
            this.run={root,source,sourceParent,target,parent,follower,caseId:id,sha,label:this.runLabel,
                capsule:this.capsule,dir,p,frames:0,settle:this.settleFrames,timeout:this.timeoutFrames,mutated:false,baseline:null};
            return true;
        }catch(e){
            if(root){root.active=false;if(follower)splineProximityRegistry.remove(follower);
                root.removeFromParent();this.cleanupRoot=root;root.destroy();}
            console.warn('[CocosSplinesFrozenFrameRejection] setup blocked: '+String(e));return false;
        }
    }
    private mutate(r:Run):void{
        switch(r.caseId){
        case 'source-nonuniform':r.source.node.setScale(new Vec3(2,1,1));break;
        case 'source-negative':r.source.node.setScale(new Vec3(-1,1,1));break;
        case 'source-uniform':r.source.node.setScale(new Vec3(2,2,2));break;
        case 'source-shear':r.sourceParent.setScale(new Vec3(2,1,1));r.source.node.setRotationFromEuler(0,45,0);break;
        case 'target-nonuniform':r.target.setScale(new Vec3(2,1,1));break;
        case 'target-negative':r.target.setScale(new Vec3(-1,1,1));break;
        case 'parent-nonuniform':r.parent.setScale(new Vec3(2,1,1));break;
        }
    }
    lateUpdate():void{
        const r=this.run;if(!r)return;
        try{
            const f=r.follower,p=r.p,to=p+r.dir*.2;
            if(!r.root.isValid||!r.root.activeInHierarchy||!f.enabled||f.isPlaying||
                f.target!==r.target||r.target.parent!==r.parent||r.source.node.parent!==r.sourceParent||
                f.travelDirection!==r.dir||Math.abs(f.currentProgress-p)>1e-8||splineProximityRegistry.size>1)
                throw Error('Fixture state changed.');
            if(++r.frames<r.settle)return;
            if(!r.mutated){
                if(!f.proximityBoundsValid||!splineProximityRegistry.get(f)){
                    if(r.frames>=r.timeout)throw Error('Baseline native readiness timeout.');
                    return;
                }
                const w=f.captureFrozenFrameGeometry(p,to,r.dir);
                if(w.status!=='eligible')throw Error('Rigid baseline unavailable: '+w.reason);
                r.baseline={status:w.status,sourceMatrix:matrix(r.source.node),targetMatrix:matrix(r.target),parentMatrix:matrix(r.parent)};
                this.mutate(r);r.mutated=true;r.frames=0;return;
            }
            const before=pose(f,r.target);
            const alignment=f.inspectFrozenFrameAlignment(p,to,r.dir),w=f.captureFrozenFrameGeometry(p,to,r.dir);
            const shadow=f.compareFrozenFrameLookahead(p,to,{tolerance:.05,modelAllowance:.001},r.dir);
            const write=f.inspectFrozenFramePoseWrite(p,to,.001,256,r.dir);
            const candidate=f.inspectFrozenFrameAdmissionCandidate(p,to,{tolerance:.05,modelAllowance:.001},r.dir);
            const measurement=f.measureFrozenFrameNativeError(p,to,.001,17,r.dir);
            const after=pose(f,r.target);
            const sourceCase=r.caseId.startsWith('source-'),reason=sourceCase?'unsupported-transform':'target-transform';
            const rejected=(x:{status:string;reason?:string})=>x.status==='unavailable'&&x.reason===reason;
            const unchanged=before.every((v,i)=>Number.isFinite(v)&&v===after[i]);
            const matched=(sourceCase?alignment.status==='unsupported'&&alignment.reason===reason:alignment.status==='eligible')&&
                w.status==='unsupported'&&w.reason===reason&&rejected(shadow)&&rejected(write)&&rejected(candidate)&&rejected(measurement)&&unchanged;
            const slim=(x:{status:string;reason?:string})=>({status:x.status,reason:x.reason??null});
            this.finish(matched?'matched-rejection':'blocked',matched?'':'Expected transform rejection not observed.',{
                sourceMatrix:matrix(r.source.node),targetMatrix:matrix(r.target),parentMatrix:matrix(r.parent),
                before,after,poseUnchanged:unchanged,expectedReason:reason,alignment:slim(alignment),geometry:slim(w),
                shadow:slim(shadow),write:slim(write),candidate:slim(candidate),measurement:slim(measurement)});
        }catch(e){this.finish('blocked',String(e));}
    }
    private finish(status:string,reason:string,evidence:unknown=null):void{
        const r=this.run;if(!r)return;this.run=null;
        r.root.active=false;splineProximityRegistry.remove(r.follower);
        r.root.removeFromParent();this.cleanupRoot=r.root;r.root.destroy();
        this.reportJson=JSON.stringify({schema:'cocos-splines/frozen-frame-rejection/v1',status,reason,
            buildSha:r.sha,runLabel:r.label,caseId:r.caseId,capsule:r.capsule,direction:r.dir,
            baseline:r.baseline,evidence,ownedOccupantRemoved:!splineProximityRegistry.get(r.follower),
            nativeCertified:false,runtimeAuthority:'orbit-sphere'});
        console.log('[CocosSplinesFrozenFrameRejection] '+this.reportJson);
    }
    public cancelProbe():void{this.finish('canceled','Operator canceled.');}
    onDisable():void{this.cancelProbe();}
    onDestroy():void{this.cancelProbe();}
}
