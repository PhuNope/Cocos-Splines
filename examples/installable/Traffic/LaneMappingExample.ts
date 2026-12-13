import {_decorator,Component,Node,Vec3,Color,MeshRenderer,Material,Mesh,primitives,utils} from 'cc';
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
    @property({tooltip:'In settled mode, add a second follower competing for exit capacity.'}) mergePeer=true;
    @property({tooltip:'Create colored vehicle boxes. Use your scene camera to view them.'}) showMarkers=true;
    private root:Node|null=null;
    private peer:SplineAnimate|null=null;
    private peerRoute:SplineRouteController|null=null;
    private markerMesh:Mesh|null=null;
    private materials:Material[]=[];
    private capacityObserved=false;
    private peakQueue=0;
    private first:SplineJunction|null=null;
    private second:SplineJunction|null=null;
    private follower:SplineAnimate|null=null;
    private route:SplineRouteController|null=null;
    private changer:SplineLaneChanger|null=null;
    private started=false;private destroyed=false;private waited=0;private released=false;private error='';
    private lastObservation='';
    public get lastError():string{return this.error;}
    public get completed():boolean{return this.route?.state==='completed'&&(!this.peerRoute||this.peerRoute.state==='completed');}
    private child(parent:Node,name:string,p=new Vec3()):Node{
        const n=new Node(name);n.setParent(parent);n.setPosition(p);return n;
    }
    private marker(root:Node,name:string,color:Color):Node{
        const node=this.child(root,name);
        if(this.showMarkers){
            if(!this.markerMesh)this.markerMesh=utils.createMesh(primitives.box({width:.5,height:.45,length:.8}));
            const material=new Material();this.materials.push(material);
            material.initialize({effectName:'builtin-unlit'});material.setProperty('mainColor',color);
            const renderer=node.addComponent(MeshRenderer);renderer.mesh=this.markerMesh;
            renderer.setSharedMaterial(material,0);
        }
        return node;
    }
    private makeFollower(root:Node,a:SplineContainer,name:string,start:number,lane:number,color:Color):SplineAnimate{
        const f=this.child(root,name).addComponent(SplineAnimate);
        f.spline=a;f.target=this.marker(root,name+' Marker',color);f.playOnStart=false;
        f.startProgress=start;f.method=AnimateMethod.Time;f.duration=4;f.loopMode=LoopMode.Once;
        f.enableLanePlacement=true;f.enableLaneChange=true;f.enableHeadway=true;
        f.enableProximityAvoidance=true;f.proximityUseColliderBounds=false;
        f.proximityRadius=.25;f.proximitySafetyGap=0;f.headwayWorldGap=.5;f.headwayBrakeDistance=0;
        f.enableTrafficCapacity=true;f.laneCount=3;f.laneWidth=3.5;f.headwayLaneId=lane;
        f.constantSpeedWithOffset=false;f.junctionOffsetBlendDistance=1;
        return f;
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
        this.started=true;this.error='';this.waited=0;this.released=false;this.lastObservation='';this.capacityObserved=false;this.peakQueue=0;
        try{
            const root=new Node('Lane Mapping Example (runtime)');root.active=false;root.setParent(this.node);this.root=root;
            const a=this.line(root,'A - 3 lanes',0),b=this.line(root,'B - 4 lanes',5),c=this.line(root,'C - 2 lanes',10);
            this.first=this.junction(root,'J1 - shift and merge',a,b,0,FIRST);
            this.second=this.junction(root,'J2 - reverse pair',b,c,1,SECOND);
            this.first.setTrafficSignal(1,JunctionTrafficSignal.Red);
            const f=this.makeFollower(root,a,'Follower',.4,this.activePair?0:2,new Color(65,175,255,255));this.follower=f;
            const changer=this.child(root,'Lane Changer').addComponent(SplineLaneChanger);this.changer=changer;
            changer.follower=f;changer.changeDuration=2;
            const route=this.child(root,'Route Controller').addComponent(SplineRouteController);this.route=route;
            route.follower=f;route.playOnStart=false;route.repeat=false;route.requireReachableItinerary=true;
            const withPeer=!this.activePair&&this.mergePeer;
            route.waypoints=[Object.assign(new SplineRouteWaypoint(),{spline:b,progress:.25,dwellSeconds:withPeer?2:0}),
                Object.assign(new SplineRouteWaypoint(),{spline:c,progress:.8})];
            if(withPeer){
                this.peer=this.makeFollower(root,a,'Merge Peer',.30,1,new Color(255,175,65,255));
                const peerRoute=this.child(root,'Peer Route Controller').addComponent(SplineRouteController);
                this.peerRoute=peerRoute;peerRoute.follower=this.peer;peerRoute.playOnStart=false;
                peerRoute.requireReachableItinerary=true;peerRoute.repeat=false;
                // Stop before J2. The leading follower transfers its J1 slot
                // to J2, then the peer owns J1 until cleanup.
                peerRoute.waypoints=[Object.assign(new SplineRouteWaypoint(),{spline:b,progress:.4})];
            }
            root.active=true;
            if(this.activePair&&!changer.request(1))throw Error('Could not start demo lane change.');
            const preview=route.previewItinerary();
            if(preview.status!=='reachable')throw Error(preview.message);
            console.log('[LaneMappingExample] planned arrival lanes',preview.legs.map(l=>l.route?.arrivalLane));
            if(!route.startRoute())throw Error(route.lastError||'Could not start itinerary.');
            if(this.peerRoute&&!this.peerRoute.startRoute())throw Error(this.peerRoute.lastError||'Could not start peer itinerary.');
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
            queue:f.trafficQueuePosition,route:r.state,arrivals:r.completedWaypoints,
            peer:this.peer?{spline:this.peer.currentSpline?.node.name??null,lane:this.peer.currentLaneId,
                reason:this.peer.mappedJunctionWaitDiagnostic?.reason??null,queue:this.peer.trafficQueuePosition,
                route:this.peerRoute?.state??null,arrivals:this.peerRoute?.completedWaypoints??0}:null,
            firstSlotOwners:[f,this.peer].filter(p=>p?.trafficReservation?.junction===this.first).length,
            capacityObserved:this.capacityObserved,peakQueue:this.peakQueue};
    }
    lateUpdate(dt:number):void{
        if(EDITOR_NOT_IN_PREVIEW||!this.root?.isValid||!this.follower||!this.route||!Number.isFinite(dt)||dt<=0)return;
        const f=this.follower,r=this.route;
        if(r.state==='failed'||this.peerRoute?.state==='failed'){this.fail(r.state==='failed'?r.lastError:this.peerRoute?.lastError);return;}
        this.peakQueue=Math.max(this.peakQueue,f.trafficQueuePosition,this.peer?.trafficQueuePosition??0);
        this.capacityObserved=this.capacityObserved||this.peer?.mappedJunctionWaitDiagnostic?.reason==='capacity';
        const observation=this.observe();if(!observation)return;
        if(observation.firstSlotOwners>1){this.fail('Capacity exceeded at first exit.');return;}
        const key=JSON.stringify([observation.spline,observation.lane,observation.secondary,observation.reason,observation.route,observation.arrivals,observation.peer,observation.firstSlotOwners,observation.capacityObserved,observation.peakQueue]);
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
        this.peer=null;this.peerRoute=null;
        if(root?.isValid){root.active=false;root.removeFromParent();root.destroy();}
        for(const material of this.materials)if(material.isValid)material.destroy();
        this.materials=[];
        if(this.markerMesh?.isValid)this.markerMesh.destroy();this.markerMesh=null;
    }
    onEnable():void{if(this.started&&!this.destroyed&&!EDITOR_NOT_IN_PREVIEW)this.start();}
    onDisable():void{this.cleanup();}
    onDestroy():void{this.destroyed=true;this.cleanup();}
}
