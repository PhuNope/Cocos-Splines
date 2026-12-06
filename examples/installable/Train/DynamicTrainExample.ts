import {_decorator,CCBoolean,Camera,Color,Component,Material,Mesh,MeshRenderer,Node,Vec3,primitives,utils} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineJunction,SplineJunctionLink,JunctionExitDirection,JunctionTrafficSignal} from 'db://cocos-splines/splines/Components/SplineJunction';
import {SplineTrainController,SplineTrainLeg,SplineTrainBogieBinding,SplineTrainTrafficFootprint} from 'db://cocos-splines/splines/Components/SplineTrainController';
const {ccclass,property}=_decorator;

type Stage='idle'|'approach'|'choose'|'denied'|'wait'|'branch'|'finish'|'complete'|'error';

/** Standalone runtime-only fixture. Add to an empty identity-transform Node.
 * All generated nodes and rendering assets are owned by this component. */
@ccclass('CocosSplinesDynamicTrainExampleV2')
export class CocosSplinesDynamicTrainExampleV2 extends Component {
    @property({type:CCBoolean,tooltip:'Switch the queued red exit to the green alternative; otherwise open the red exit.'})
    switchExitAfterWait=true;
    @property({min:.1,max:10,tooltip:'Seconds to hold at each demonstrated stop.'})
    waitSeconds=1.5;
    @property({type:CCBoolean,tooltip:'Create an overhead camera. Disable other cameras for this demo.'})
    createCamera=true;

    private root:Node|null=null;
    private mesh:Mesh|null=null;
    private materials:Material[]=[];
    private train:SplineTrainController|null=null;
    private junction:SplineJunction|null=null;
    private signalMarker:MeshRenderer|null=null;
    private green:Material|null=null;
    private stage:Stage='idle';
    private elapsed=0;
    private error='';
    public get controller():SplineTrainController|null{return this.train;}
    public get demoStage():Stage{return this.stage;}
    public get lastError():string{return this.error;}

    private child(parent:Node,name:string,at=new Vec3()):Node{
        const node=new Node(name);node.setParent(parent);node.setPosition(at);return node;
    }
    private material(color:Color):Material{
        const result=new Material();this.materials.push(result);
        result.initialize({effectName:'builtin-unlit'});result.setProperty('mainColor',color);return result;
    }
    private box(parent:Node,name:string,position:Vec3,size:Vec3,material:Material):Node{
        const node=this.child(parent,name,position);node.setScale(size);
        const renderer=node.addComponent(MeshRenderer);renderer.mesh=this.mesh;
        renderer.setSharedMaterial(material,0);return node;
    }
    private line(root:Node,name:string,a:Vec3,b:Vec3,track:Material):SplineContainer{
        const node=this.child(root,name),spline=node.addComponent(SplineContainer);
        for(const [i,point] of [a,b].entries()){
            const knot=this.child(node,'Knot '+(i+1),point).addComponent(SplineKnot);
            knot.mode=TangentMode.Linear;
        }
        spline.refresh();
        // Visual track is a simple bar, not a collision or road asset.
        const dx=b.x-a.x,dz=b.z-a.z;
        const rail=this.box(node,'Track',new Vec3((a.x+b.x)/2,-.18,(a.z+b.z)/2),
            new Vec3(1.8,.2,Math.hypot(dx,dz)),track);
        rail.setRotationFromEuler(0,Math.atan2(dx,dz)*180/Math.PI,0);
        return spline;
    }
    start():void{
        if(EDITOR_NOT_IN_PREVIEW||this.root)return;
        try{
            if(!Number.isFinite(this.waitSeconds)||this.waitSeconds<.1||this.waitSeconds>10)
                throw Error('Wait Seconds must be in .1–10.');
            this.error='';this.elapsed=0;
            const root=new Node('Dynamic Train Demo (runtime)');root.active=false;this.root=root;root.setParent(this.node);
            this.mesh=utils.createMesh(primitives.box({width:1,height:1,length:1}));
            const track=this.material(new Color(100,110,125)),body=this.material(new Color(40,150,220)),
                locomotive=this.material(new Color(35,210,140)),bogie=this.material(new Color(35,40,55)),
                red=this.material(new Color(240,60,65)),green=this.material(new Color(60,220,90));
            this.green=green;
            if(this.createCamera){
                const camera=this.child(root,'Dynamic Train Camera',new Vec3(-10,180,0));
                camera.setRotationFromEuler(-90,0,0);const component=camera.addComponent(Camera);
                component.near=.1;component.far=500;
            }
            const join=new Vec3(0,0,0);
            const incoming=this.line(root,'Entry — 100 units',new Vec3(-100,0,0),join,track);
            const left=this.line(root,'Exit 1 — initially red',join,new Vec3(80,0,-16),track);
            const right=this.line(root,'Exit 2 — green',join,new Vec3(80,0,16),track);
            const junction=this.child(root,'Branch Junction').addComponent(SplineJunction);this.junction=junction;
            const link=(spline:SplineContainer,progress:number,signal:JunctionTrafficSignal)=>{
                const row=new SplineJunctionLink();row.spline=spline;row.progress=progress;row.exitDirection=JunctionExitDirection.Forward;
                row.maxFollowers=1;row.trafficSignal=signal;return row;
            };
            junction.connections=[link(incoming,1,JunctionTrafficSignal.Green),link(left,0,JunctionTrafficSignal.Red),link(right,0,JunctionTrafficSignal.Green)];
            this.signalMarker=this.box(root,'Exit 1 signal',new Vec3(4,.4,-3),new Vec3(1.5,1,1.5),red).getComponent(MeshRenderer);
            this.box(root,'Exit 2 signal',new Vec3(4,.4,3),new Vec3(1.5,1,1.5),green);
            const cars:Node[]=[],bindings:SplineTrainBogieBinding[]=[],footprints:SplineTrainTrafficFootprint[]=[];
            for(let i=0;i<3;i++){
                const car=this.child(root,i===0?'Locomotive':'Wagon '+i);cars.push(car);
                this.box(car,'Body',new Vec3(0,.9,0),new Vec3(1.5,1,4),i===0?locomotive:body);
                const binding=new SplineTrainBogieBinding();binding.car=car;
                binding.front=this.child(car,'Front Bogie');binding.rear=this.child(car,'Rear Bogie');
                for(const pivot of [binding.front,binding.rear])
                    this.box(pivot,'Bogie mesh',new Vec3(0,.25,0),new Vec3(1.75,.5,.7),bogie);
                bindings.push(binding);
                const footprint=new SplineTrainTrafficFootprint();footprint.car=car;footprint.front=1;footprint.rear=1;footprints.push(footprint);
            }
            const train=this.child(root,'Spline Train Controller').addComponent(SplineTrainController);this.train=train;
            const leg=new SplineTrainLeg();leg.spline=incoming;train.legs=[leg];train.cars=cars;
            train.enableTraffic=true;train.dynamicRouting=true;train.useAuthoredTrafficFootprint=true;
            train.useCarLengths=true;train.defaultCarLength=4;train.couplingGap=1;train.couplerSlack=.4;
            train.alignToRoute=true;train.centerOnBogieChord=true;train.rigidWheelbase=true;train.orientationSpan=2;train.constrainCouplers=true;
            train.dynamicCouplerSlack=true;train.propagateCouplerSlack=true;train.autoBrakeForTraffic=true;
            train.bogieBindings=bindings;train.trafficFootprints=footprints;train.trafficStopGap=.5;train.trafficTailClearance=.5;
            train.speed=4;train.driveAcceleration=4;train.driveDeceleration=4;train.slackResponseTime=.3;
            train.startDistance=80;train.playOnStart=false;
            // Configure all components before their first onEnable.
            root.active=true;
            if(!train.play())throw Error(train.lastError||'Train initialization failed.');
            this.setStage('approach');
        }catch(error){this.fail(error);this.dispose();}
    }
    private setStage(stage:Stage):void{
        this.stage=stage;this.elapsed=0;
        console.log('[Dynamic Train Demo] '+stage);
    }
    private fail(error:unknown):void{
        this.error=String(error);this.stage='error';this.train?.pause();
        console.warn('[Dynamic Train Demo] '+this.error);
    }
    update(dt:number):void{
        const train=this.train,junction=this.junction;
        if(!train||!junction||!Number.isFinite(dt)||dt<=0||this.stage==='error'||this.stage==='complete')return;
        try{
            if(!train.isPlaying&&this.stage!=='finish')throw Error(train.lastError||'Train stopped unexpectedly.');
            this.elapsed+=dt;
            switch(this.stage){
                case 'approach':if(train.awaitingRouteChoice)this.setStage('choose');break;
                case 'choose':
                    if(this.elapsed>=this.waitSeconds){
                        if(!train.requestJunctionExit(junction,0,1))throw Error(train.lastError);
                        this.setStage('denied');
                    }break;
                case 'denied':if(train.trafficWaiting)this.setStage('wait');break;
                case 'wait':
                    if(this.elapsed>=this.waitSeconds){
                        if(this.switchExitAfterWait){
                            if(!train.requestJunctionExit(junction,0,2))throw Error(train.lastError);
                        }else{
                            if(!junction.setTrafficSignal(1,JunctionTrafficSignal.Green))throw Error('Could not open exit.');
                            this.signalMarker?.setSharedMaterial(this.green,0);
                        }
                        this.setStage('branch');
                    }break;
                case 'branch':
                    if(train.awaitingRouteChoice){
                        if(!train.finishDynamicRoute())throw Error('Could not finish dynamic route.');
                        this.setStage('finish');
                    }break;
                case 'finish':
                    if(!train.isPlaying){
                        if(train.lastError)throw Error(train.lastError);
                        this.setStage('complete');
                    }break;
            }
        }catch(error){this.fail(error);}
    }
    private dispose():void{
        // Release only owned train slots before disabling the owned junction.
        if(this.train)this.train.enabled=false;
        if(this.root){this.root.active=false;this.root.removeFromParent();this.root.destroy();}
        this.root=null;this.train=null;this.junction=null;this.signalMarker=null;this.green=null;
        for(const material of this.materials)material.destroy();this.materials=[];
        this.mesh?.destroy();this.mesh=null;
    }
    onDisable():void{this.dispose();}
    onDestroy():void{this.dispose();}
}
