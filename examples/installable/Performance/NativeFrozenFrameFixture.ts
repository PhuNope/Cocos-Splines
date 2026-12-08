import {_decorator,Component,Node,Vec3,BoxCollider,CapsuleCollider} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineAnimate,AnimateMethod,LoopMode,Easing,SplineUpMode,ForwardAxis} from 'db://cocos-splines/splines/Components/SplineAnimate';
import {splineProximityRegistry} from 'db://cocos-splines/splines/Core/SplineProximity';
import {CocosSplinesNativeFrozenFrameProbe} from './NativeFrozenFrameProbe';
import {frozenFrameFixture} from './NativeFrozenFrameFixtureMath';
const {ccclass,property}=_decorator;
interface FixtureRun{
    root:Node;follower:SplineAnimate;probe:CocosSplinesNativeFrozenFrameProbe;
    source:SplineContainer;obstacle:Node|null;config:ReturnType<typeof frozenFrameFixture>;
    frames:number;warmup:number;timeout:number;buildSha:string;runLabel:string;
}
/** One case per Play session. No global registry clear, no user node
 * changes, no automatic motion admission. Wait for native bounds. */
@ccclass('CocosSplinesNativeFrozenFrameFixture')
export class CocosSplinesNativeFrozenFrameFixture extends Component{
    @property autoStart=true;
    @property caseId='FF01';
    @property reverse=false;
    @property capsule=false;
    @property buildSha='';
    @property runLabel='local';
    @property({min:2,max:120,step:1}) warmupFrames=8;
    @property({min:8,max:600,step:1}) timeoutFrames=120;
    private run:FixtureRun|null=null;
    private reportJson='';
    private completionJson='';
    private cleanupRoot:Node|null=null;
    public get isFixtureRunning():boolean{return this.run!==null;}
    public get lastCompletionJson():string{return this.completionJson;}
    public get isFixtureCleanupSettled():boolean{return !this.run&&(!this.cleanupRoot||!this.cleanupRoot.isValid);}
    public get lastReportJson():string{return this.reportJson;}
    start():void{if(this.autoStart)this.startFixture();}
    public startFixture():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.run||!this.isFixtureCleanupSettled)return false;
        this.reportJson='';this.completionJson='';this.cleanupRoot=null;
        let root:Node|null=null,follower:SplineAnimate|null=null,obstacle:Node|null=null;
        try{
            const config=frozenFrameFixture(this.caseId,this.reverse,this.capsule);
            const sha=this.buildSha.trim().toLowerCase();
            if(!/^[a-f0-9]{40}$/.test(sha)||!this.runLabel.trim()||this.runLabel.length>100||
                !Number.isInteger(this.warmupFrames)||this.warmupFrames<2||this.warmupFrames>120||
                !Number.isInteger(this.timeoutFrames)||this.timeoutFrames<this.warmupFrames+2||this.timeoutFrames>600)
                throw Error('Invalid fixture settings or full build SHA.');
            if(splineProximityRegistry.size!==0)throw Error('Use an isolated scene with no other proximity occupants.');
            // Root is a sibling of the operator node under an identity
            // scene transform; do not inherit its arbitrary local scale.
            root=new Node('Frozen Frame QA runtime');root.active=false;
            let scene=this.node;
            while(scene.parent)scene=scene.parent;
            root.setParent(scene);
            const sourceNode=new Node('Straight Z spline');sourceNode.setParent(root);
            const source=sourceNode.addComponent(SplineContainer);
            source.showGizmosAlways=false;
            for(const z of [0,config.length]){
                const knot=new Node('Knot '+z);knot.setParent(sourceNode);
                knot.setPosition(new Vec3(0,0,z));knot.addComponent(SplineKnot).mode=TangentMode.Linear;
            }
            const target=new Node('Paused QA follower');target.setParent(root);
            const body=config.capsule?target.addComponent(CapsuleCollider):target.addComponent(BoxCollider);
            if(body instanceof CapsuleCollider){
                body.radius=config.capsuleRadius;body.cylinderHeight=config.capsuleCylinderHeight;body.direction=2;
            }else body.size=new Vec3(config.boxHalf.x*2,config.boxHalf.y*2,config.boxHalf.z*2);
            follower=target.addComponent(SplineAnimate);follower.spline=source;
            follower.target=target;follower.playOnStart=false;follower.startProgress=config.from;
            follower.method=AnimateMethod.Speed;follower.loopMode=LoopMode.Once;follower.easing=Easing.Linear;
            follower.alignToSpline=true;follower.upMode=config.unsupportedUp?SplineUpMode.TargetLocal:SplineUpMode.World;
            follower.forwardAxis=ForwardAxis.PositiveZ;follower.enablePhysicalMotion=true;
            follower.enableProximityAvoidance=true;follower.proximityUseColliderBounds=true;
            follower.proximityUseBoxObb=!config.capsule;follower.proximityUseCapsule=config.capsule;
            follower.proximityCollider=body;follower.proximitySafetyGap=config.gap;
            if(config.obstacle){
                obstacle=new Node('Registered stationary sphere');obstacle.setParent(root);
                const p=config.obstacle;obstacle.setPosition(new Vec3(p.x,p.y,p.z));
            }
            const probe=root.addComponent(CocosSplinesNativeFrozenFrameProbe);
            probe.follower=follower;probe.caseId=config.caseId;probe.buildSha=sha;
            probe.runLabel=this.runLabel+'-'+(config.capsule?'capsule':'box')+'-'+(config.direction===1?'forward':'reverse');
            probe.toProgress=config.to;probe.tolerance=config.tolerance;probe.modelAllowance=config.modelAllowance;
            probe.maxPairTests=config.maxPairTests;probe.maxIntervals=config.maxIntervals;
            root.active=true;source.refresh();
            follower.setCurrentSpline(source,config.from,config.direction);follower.pause();
            if(obstacle&&config.obstacle)splineProximityRegistry.set(obstacle,obstacle.worldPosition,config.obstacle.radius);
            this.run={root,follower,probe,source,obstacle,config,frames:0,
                warmup:this.warmupFrames,timeout:this.timeoutFrames,buildSha:sha,runLabel:probe.runLabel};
            return true;
        }catch(e){
            if(obstacle)splineProximityRegistry.remove(obstacle);
            if(root){root.active=false;if(follower)splineProximityRegistry.remove(follower);
                root.removeFromParent();this.cleanupRoot=root;root.destroy();}
            console.warn('[CocosSplinesFrozenFrameFixture] blocked: '+String(e));return false;
        }
    }
    lateUpdate():void{
        const r=this.run;if(!r)return;
        try{
            if(!r.root.isValid||!r.root.activeInHierarchy||!r.follower.enabled||r.follower.isPlaying||
                r.follower.travelDirection!==r.config.direction||
                Math.abs(r.follower.currentProgress-r.config.from)>1e-8)
                throw Error('Fixture state changed.');
            const expected=r.obstacle?2:1;
            if(splineProximityRegistry.size>expected)
                throw Error('Foreign proximity occupant detected.');
            r.frames++;
            if(r.frames>=r.warmup&&r.follower.proximityBoundsValid&&
                splineProximityRegistry.size===expected&&!!splineProximityRegistry.get(r.follower)&&
                (!r.obstacle||!!splineProximityRegistry.get(r.obstacle))){
                if(!r.probe.captureProbe())throw Error('Probe capture failed.');
                this.reportJson=r.probe.lastReportJson;
                this.finish('captured','');return;
            }
            if(r.frames>=r.timeout)throw Error('Native bounds/registry did not become ready.');
        }catch(e){this.finish('blocked',String(e));}
    }
    private finish(status:string,reason:string):void{
        const r=this.run;if(!r)return;this.run=null;
        if(r.obstacle)splineProximityRegistry.remove(r.obstacle);
        r.root.active=false;splineProximityRegistry.remove(r.follower);
        r.root.removeFromParent();this.cleanupRoot=r.root;r.root.destroy();
        this.completionJson=JSON.stringify({
            schema:'cocos-splines/frozen-frame-fixture-run/v1',buildSha:r.buildSha,runLabel:r.runLabel,
            caseId:r.config.caseId,status,reason,frames:r.frames,warmupFrames:r.warmup,timeoutFrames:r.timeout,
            capsule:r.config.capsule,direction:r.config.direction,config:r.config,
            probeJson:status==='captured'?this.reportJson:null,
            ownedOccupantsRemoved:!splineProximityRegistry.get(r.follower)&&
                (!r.obstacle||!splineProximityRegistry.get(r.obstacle)),nativeAcceptance:'NOT_CERTIFIED'});
        console.log('[CocosSplinesFrozenFrameFixture] '+this.completionJson);
    }
    public cancelFixture():void{this.finish('canceled','Operator canceled.');}
    onDisable():void{this.cancelFixture();}
    onDestroy():void{this.cancelFixture();}
}
