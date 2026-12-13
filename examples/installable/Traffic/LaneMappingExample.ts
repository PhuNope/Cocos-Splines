import {_decorator,Component,Node,Vec3} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineAnimate,AnimateMethod,LoopMode} from 'db://cocos-splines/splines/Components/SplineAnimate';
import {SplineJunction,SplineJunctionLink,SplineJunctionLaneMapping,JunctionTrafficSignal} from 'db://cocos-splines/splines/Components/SplineJunction';
import {SplineLaneChanger} from 'db://cocos-splines/splines/Components/SplineLaneChanger';
import {SplineRouteController,SplineRouteWaypoint} from 'db://cocos-splines/splines/Components/SplineRouteController';
const {ccclass,property}=_decorator;
const WIDTHS=[3.5,4,3],COUNTS=[3,4,2];
const FIRST=[[0,2],[1,3],[2,3]],SECOND=[[2,1],[3,0]];
@ccclass('CocosSplinesLaneMappingExampleV2')
export class CocosSplinesLaneMappingExampleV2 extends Component{
    @property({tooltip:'Start an adjacent lane change instead of a settled merge.'}) activePair=true;
    @property({tooltip:'Automatically open the first exit after observing a red wait.'}) autoGreen=true;
    @property({min:.25,max:10,tooltip:'Seconds held at the first red signal.'}) redSeconds=1;
    private root:Node|null=null;
    private first:SplineJunction|null=null;
    private second:SplineJunction|null=null;
    private follower:SplineAnimate|null=null;
    private route:SplineRouteController|null=null;
    private changer:SplineLaneChanger|null=null;
    private started=false;private destroyed=false;private waited=0;private released=false;private error='';
    private lastObservation='';
    public get lastError():string{return this.error;}
    public get completed():boolean{return this.route?.state==='completed';}
    private child(parent:Node,name:string,p=new Vec3()):Node{
        const n=new Node(name);n.setParent(parent);n.setPosition(p);return n;
    }
    private line(root:Node,name:string,z:number):SplineContainer{
        const s=this.child(root,name).addComponent(SplineContainer);
        for(let i=0;i<2;i++){
            const k=this.child(s.node,'Knot '+i,new Vec3(0,0,z+i*10)).addComponent(SplineKnot);
            k.mode=TangentMode.Broken;k.tangentIn=new Vec3(0,0,i?-10/3:0);
            k.tangentOut=new Vec3(0,0,i?0:10/3);
        }
        s.refresh();return s;
    }
    private junction(root:Node,name:string,from:SplineContainer,to:SplineContainer,at:number,rows:number[][]):SplineJunction{
        const j=this.child(root,name).addComponent(SplineJunction);
        const a=new SplineJunctionLink(),b=new SplineJunctionLink();
        a.spline=from;a.progress=.5;a.laneCount=COUNTS[at];a.laneWidth=WIDTHS[at];
        b.spline=to;b.progress=0;b.laneCount=COUNTS[at+1];b.laneWidth=WIDTHS[at+1];b.maxFollowers=1;
        j.connections=[a,b];j.enableLaneMapping=true;
        j.laneMappings=rows.map(([fromLane,toLane])=>Object.assign(new SplineJunctionLaneMapping(),{entryIndex:0,exitIndex:1,fromLane,toLane}));
        const report=j.inspectLaneMapping();if(report.status!=='valid')throw Error('Invalid demo lane table.');
        return j;
    }
    start():void{
        if(EDITOR_NOT_IN_PREVIEW||this.destroyed||this.enabled===false||!this.node?.isValid||this.node.activeInHierarchy===false||this.root)return;
        this.started=true;this.error='';this.waited=0;this.released=false;this.lastObservation='';
        try{
            const root=new Node('Lane Mapping Example (runtime)');root.active=false;root.setParent(this.node);this.root=root;
            const a=this.line(root,'A - 3 lanes',0),b=this.line(root,'B - 4 lanes',5),c=this.line(root,'C - 2 lanes',10);
            this.first=this.junction(root,'J1 - shift and merge',a,b,0,FIRST);
            this.second=this.junction(root,'J2 - reverse pair',b,c,1,SECOND);
            this.first.setTrafficSignal(1,JunctionTrafficSignal.Red);
            const f=this.child(root,'Follower').addComponent(SplineAnimate);this.follower=f;
            f.spline=a;f.target=this.child(root,'Vehicle Marker');f.playOnStart=false;
            f.startProgress=.4;f.method=AnimateMethod.Time;f.duration=4;f.loopMode=LoopMode.Once;
            f.enableLanePlacement=true;f.enableLaneChange=true;f.enableHeadway=true;
            f.enableProximityAvoidance=true;f.proximityUseColliderBounds=false;
            f.proximityRadius=.25;f.proximitySafetyGap=0;f.headwayWorldGap=.5;f.headwayBrakeDistance=0;
            f.enableTrafficCapacity=true;f.laneCount=3;f.laneWidth=3.5;f.headwayLaneId=this.activePair?0:2;
            f.constantSpeedWithOffset=false;f.junctionOffsetBlendDistance=1;
            const changer=this.child(root,'Lane Changer').addComponent(SplineLaneChanger);this.changer=changer;
            changer.follower=f;changer.changeDuration=2;
            const route=this.child(root,'Route Controller').addComponent(SplineRouteController);this.route=route;
            route.follower=f;route.playOnStart=false;route.repeat=false;route.requireReachableItinerary=true;
            route.waypoints=[Object.assign(new SplineRouteWaypoint(),{spline:b,progress:.25}),
                Object.assign(new SplineRouteWaypoint(),{spline:c,progress:.8})];
            root.active=true;
            if(this.activePair&&!changer.request(1))throw Error('Could not start demo lane change.');
            const preview=route.previewItinerary();
            if(preview.status!=='reachable')throw Error(preview.message);
            console.log('[LaneMappingExample] planned arrival lanes',preview.legs.map(l=>l.route?.arrivalLane));
            if(!route.startRoute())throw Error(route.lastError||'Could not start itinerary.');
        }catch(e){this.fail(e);}
    }
    /** Open the first exit explicitly; no change to any other signal. */
    public releaseFirstSignal():boolean{
        if(EDITOR_NOT_IN_PREVIEW||!this.root?.isValid||!this.first)return false;
        this.first.setTrafficSignal(1,JunctionTrafficSignal.Green);this.released=true;return true;
    }
    /** Return a detached runtime observation, not a predictive collision result. */
    public observe(){
        const f=this.follower,r=this.route;
        if(!this.root?.isValid||!f||!r)return null;
        return {spline:f.currentSpline?.node.name??null,progress:f.currentProgress,lane:f.currentLaneId,
            laneCount:f.currentLaneCount,laneWidth:f.currentLaneWidth,secondary:f.reservedSecondaryLaneId,
            waiting:f.isWaitingForTraffic,reason:f.mappedJunctionWaitDiagnostic?.reason??null,
            queue:f.trafficQueuePosition,route:r.state,arrivals:r.completedWaypoints};
    }
    lateUpdate(dt:number):void{
        if(EDITOR_NOT_IN_PREVIEW||!this.root?.isValid||!this.follower||!this.route||!Number.isFinite(dt)||dt<=0)return;
        const f=this.follower,r=this.route;
        if(r.state==='failed'){this.fail(r.lastError);return;}
        const observation=this.observe();if(!observation)return;
        const key=JSON.stringify([observation.spline,observation.lane,observation.secondary,observation.reason,observation.route,observation.arrivals]);
        if(key!==this.lastObservation){this.lastObservation=key;console.log('[LaneMappingExample]',observation);}
        if(!this.released&&this.autoGreen&&f.mappedJunctionWaitDiagnostic?.reason==='signal'){
            this.waited+=dt;
            if(this.waited>=Math.max(.25,Math.min(10,Number.isFinite(this.redSeconds)?this.redSeconds:1)))this.releaseFirstSignal();
        }
    }
    public restartDemo():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.destroyed||this.enabled===false||!this.node?.isValid||this.node.activeInHierarchy===false)return false;
        this.cleanup();this.start();return !!this.root?.isValid;
    }
    private fail(e:unknown):void{this.error=String(e);this.cleanup();console.error('[LaneMappingExample]',this.error);}
    private cleanup():void{
        const root=this.root;this.root=null;this.first=null;this.second=null;this.follower=null;this.route=null;this.changer=null;
        if(root?.isValid){root.active=false;root.removeFromParent();root.destroy();}
    }
    onEnable():void{if(this.started&&!this.destroyed&&!EDITOR_NOT_IN_PREVIEW)this.start();}
    onDisable():void{this.cleanup();}
    onDestroy():void{this.destroyed=true;this.cleanup();}
}
