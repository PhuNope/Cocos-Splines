import {_decorator,Component,Node,Vec3} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineLengthMonitor,SplineLengthSpace,SplineLengthThreshold,type SplineLengthEvent} from 'db://cocos-splines/splines/Components/SplineLengthMonitor';
const {ccclass,property}=_decorator;

// One bounded, non-repeating demonstration. Each pair is X/Y parent scale.
const STEPS:readonly (readonly [number,number])[]=[
    [1,1],[2,.5],[2.2,.5],[2,.5],[1.8,.5],[1.6,.5],[3,.5],[.5,.5],[1,1],
];
@ccclass('CocosSplinesLengthMonitorExampleV2')
export class CocosSplinesLengthMonitorExampleV2 extends Component{
    @property({min:.25,max:10,tooltip:'Seconds between scale steps in Play mode.'}) stepSeconds=1;
    private root:Node|null=null;
    private scaled:Node|null=null;
    private local: SplineLengthMonitor|null=null;
    private world: SplineLengthMonitor|null=null;
    private index=0;
    private elapsed=0;
    private error='';
    public get lastError():string{return this.error;}
    public get completed():boolean{return this.index===STEPS.length-1&&!!this.root;}
    private child(parent:Node,name:string,p=new Vec3()):Node{
        const n=new Node(name);n.setParent(parent);n.setPosition(p);return n;
    }
    private monitor(parent:Node,s:SplineContainer,space:SplineLengthSpace):SplineLengthMonitor{
        const name=space===SplineLengthSpace.Local?'Local':'World';
        const m=this.child(parent,name+' Monitor',new Vec3(0,name==='Local'?-3:3,0)).addComponent(SplineLengthMonitor);
        m.spline=s;m.lengthSpace=space;m.autoCheck=false;m.threshold=12;m.hysteresis=1;m.showGizmos=true;
        const low=new SplineLengthThreshold();low.id='low';low.threshold=8;low.hysteresis=.5;
        const high=new SplineLengthThreshold();high.id='high';high.threshold=16;high.hysteresis=1;
        m.thresholds=[low,high];
        const log=(id:string,direction:string,e:SplineLengthEvent)=>console.log('[LengthExample]',name,id,direction,e.current.toFixed(3));
        m.AddOnCrossAboveEvent(e=>log('primary','above',e),this);
        m.AddOnCrossBelowEvent(e=>log('primary','below',e),this);
        m.AddOnThresholdCrossEvent(e=>log(e.id,e.direction,e),this);
        return m;
    }
    start():void{
        if(EDITOR_NOT_IN_PREVIEW||this.root)return;
        this.error='';this.index=0;this.elapsed=0;
        try{
            const root=new Node('Length Monitor Example (runtime)');root.active=false;this.root=root;root.setParent(this.node);
            this.scaled=this.child(root,'Scale parent');
            const s=this.child(this.scaled,'Diagonal 6-8-10').addComponent(SplineContainer);
            for(const [i,p] of [new Vec3(),new Vec3(6,8,0)].entries()){
                const k=this.child(s.node,'Knot '+i,p).addComponent(SplineKnot);k.mode=TangentMode.Linear;
            }
            s.refresh();this.local=this.monitor(root,s,SplineLengthSpace.Local);this.world=this.monitor(root,s,SplineLengthSpace.World);
            root.active=true;this.local.reset();this.world.reset();this.report();
        }catch(e){this.error=String(e);this.cleanup();console.error('[LengthExample]',this.error);}
    }
    private report():void{
        const pair=STEPS[this.index],local=this.local?.measureLength(),world=this.world?.measureLength();
        if(local==null||world==null)throw Error('Length measurement unavailable.');
        // The host should be identity-transform for the documented expected values.
        console.log('[LengthExample] step',this.index,'scale',pair.join(','),'local',local.toFixed(3),'world',world.toFixed(3));
    }
    update(dt:number):void{
        if(EDITOR_NOT_IN_PREVIEW||!this.root||!this.scaled||!this.local||!this.world||this.completed||!Number.isFinite(dt)||dt<=0)return;
        const interval=Math.max(.25,Math.min(10,Number.isFinite(this.stepSeconds)?this.stepSeconds:1));
        this.elapsed+=dt;if(this.elapsed<interval)return;
        // One step per update: never skip intermediate crossings on a slow frame.
        this.elapsed=0;
        try{
            const [x,y]=STEPS[++this.index];this.scaled.setScale(new Vec3(x,y,1));
            this.local.checkNow();this.world.checkNow();this.report();
        }catch(e){this.error=String(e);this.cleanup();console.error('[LengthExample]',this.error);}
    }
    private cleanup():void{
        const root=this.root;this.root=null;this.scaled=null;this.local=null;this.world=null;
        if(root?.isValid){root.active=false;root.removeFromParent();root.destroy();}
    }
    onDestroy():void{this.cleanup();}
}
