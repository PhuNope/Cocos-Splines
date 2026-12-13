import {_decorator,Component,Node,Vec3} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineProjector} from 'db://cocos-splines/splines/Components/SplineProjector';
import {SplinePositioner} from 'db://cocos-splines/splines/Components/SplinePositioner';
const {ccclass,property}=_decorator;
// Open self-crossing polyline. T=.1667 and .8333 meet at the origin.
const POINTS:readonly (readonly [number,number])[]=[[-4,-4],[4,4],[-4,4],[4,-4]];
// Teleport, loss with anchor held, opt-in reacquisition, follow backwards.
const STEPS:readonly {t:number;reacquire:boolean;outcome:'tracked'|'lost'|'reacquired'}[]=[
    {t:.12,reacquire:false,outcome:'tracked'},
    {t:1/6,reacquire:false,outcome:'tracked'},
    {t:.2,reacquire:false,outcome:'tracked'},
    {t:.95,reacquire:false,outcome:'lost'},
    {t:.95,reacquire:true,outcome:'reacquired'},
    {t:.9,reacquire:true,outcome:'tracked'},
    {t:.85,reacquire:true,outcome:'tracked'},
];
@ccclass('CocosSplinesProjectionTrackingExampleV2')
export class CocosSplinesProjectionTrackingExampleV2 extends Component{
    @property({min:.25,max:10,tooltip:'Seconds between deterministic Play-mode steps.'}) stepSeconds=1;
    @property({tooltip:'Advance the demo automatically. Disable to inspect each step and call stepOnce() manually.'}) autoAdvance=true;
    private started=false;
    private destroyed=false;
    private root:Node|null=null;
    private spline:SplineContainer|null=null;
    private source:Node|null=null;
    private projector:SplineProjector|null=null;
    private positioner:SplinePositioner|null=null;
    private index=0;private elapsed=0;private error='';
    public get lastError():string{return this.error;}
    /** -1 when the example does not own a live runtime tree. */
    public get currentStep():number{return this.root?.isValid?this.index:-1;}
    public get stepCount():number{return STEPS.length;}
    public get completed():boolean{return this.currentStep===STEPS.length-1;}
    private child(parent:Node,name:string,p=new Vec3()):Node{
        const n=new Node(name);n.setParent(parent);n.setPosition(p);return n;
    }
    start():void{
        if(EDITOR_NOT_IN_PREVIEW||this.destroyed||this.enabled===false||!this.node?.isValid||this.node.activeInHierarchy===false||this.root)return;
        this.started=true;
        this.error='';this.index=0;this.elapsed=0;
        try{
            const root=new Node('Projection Tracking Example (runtime)');root.active=false;this.root=root;root.setParent(this.node);
            const s=this.child(root,'Crossing Spline').addComponent(SplineContainer);this.spline=s;
            for(const [i,[x,y]] of POINTS.entries()){
                const k=this.child(s.node,'Knot '+i,new Vec3(x,y,0)).addComponent(SplineKnot);
                // Match the portable fixture exactly: broken handles at 1/3
                // of each edge yield linear geometric T, not eased linear mode.
                const prev=POINTS[Math.max(0,i-1)],next=POINTS[Math.min(POINTS.length-1,i+1)];
                k.mode=TangentMode.Broken;k.tangentIn=new Vec3((prev[0]-x)/3,(prev[1]-y)/3,0);
                k.tangentOut=new Vec3((next[0]-x)/3,(next[1]-y)/3,0);
            }
            s.refresh();
            const source=this.child(root,'Source');this.source=source;
            source.setWorldPosition(s.evaluateWorldPositionAtT(STEPS[0].t));
            const p=this.child(root,'Projector').addComponent(SplineProjector);this.projector=p;
            p.spline=s;p.sourceNode=source;p.projectedNode=this.child(root,'Projection Marker');p.snapToSpline=true;p.autoProject=false;p.alignToSpline=false;
            const f=this.child(root,'Positioner').addComponent(SplinePositioner);this.positioner=f;
            f.spline=s;f.followTarget=source;f.target=this.child(root,'Follow Marker');f.followDistance=1;f.followOnUpdate=false;f.alignToSpline=false;
            for(const c of [p,f]){
                c.continuousTracking=true;c.trackingSeedT=.12;c.trackingHalfWidthT=.08;c.trackingMaxSeparation=.5;
                c.trackingAutoReacquire=false;c.showProjectionRangeGizmos=true;
            }
            root.active=true;p.resetProjectionTracking();f.resetProjectionTracking();this.applyStep();
        }catch(e){this.fail(e);}
    }
    private applyStep():void{
        const s=this.spline,source=this.source,p=this.projector,f=this.positioner;
        if(!s||!source||!p||!f)throw Error('Projection setup unavailable.');
        const step=STEPS[this.index];source.setWorldPosition(s.evaluateWorldPositionAtT(step.t));
        p.trackingAutoReacquire=f.trackingAutoReacquire=step.reacquire;
        const hit=p.projectNow(),ok=f.applyPosition();
        if(p.lastTrackingOutcome!==step.outcome||f.lastTrackingOutcome!==step.outcome||
           (hit!==null)!==(step.outcome!=='lost')||ok!==(step.outcome!=='lost')||
           (hit&&Math.abs(hit.t-step.t)>.002))throw Error('Unexpected projection result at step '+this.index);
        console.log('[ProjectionExample] step',this.index,'sourceT',step.t.toFixed(3),
            'projector',p.lastTrackingOutcome,'positioner',f.lastTrackingOutcome,'hitT',hit?hit.t.toFixed(3):'none');
    }
    /** Advance exactly one authored step, even when autoAdvance is off. */
    public stepOnce():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.destroyed||this.enabled===false||this.node.activeInHierarchy===false||
           !this.root?.isValid||this.completed)return false;
        this.elapsed=0;
        try{this.index++;this.applyStep();return true;}catch(e){this.fail(e);return false;}
    }
    /** Restart only the demo-owned runtime tree; user-authored siblings stay untouched. */
    public restartDemo():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.destroyed||this.enabled===false||!this.node?.isValid||this.node.activeInHierarchy===false)return false;
        this.cleanup();this.start();return this.currentStep===0;
    }
    update(dt:number):void{
        if(EDITOR_NOT_IN_PREVIEW||!this.autoAdvance||!this.root?.isValid||this.completed||!Number.isFinite(dt)||dt<=0)return;
        const interval=Math.max(.25,Math.min(10,Number.isFinite(this.stepSeconds)?this.stepSeconds:1));
        this.elapsed+=dt;if(this.elapsed<interval)return;
        this.stepOnce();
    }
    private fail(e:unknown):void{this.error=String(e);this.cleanup();console.error('[ProjectionExample]',this.error);}
    private cleanup():void{
        const root=this.root;this.root=null;this.spline=null;this.source=null;this.projector=null;this.positioner=null;
        if(root?.isValid){root.active=false;root.removeFromParent();root.destroy();}
    }
    onEnable():void{
        // Cocos calls start once per component lifetime. On subsequent
        // activations recreate the owned fixture instead of leaving it empty.
        if(this.started&&!this.destroyed&&!EDITOR_NOT_IN_PREVIEW)this.start();
    }
    onDisable():void{this.cleanup();}
    onDestroy():void{this.destroyed=true;this.cleanup();}
}
