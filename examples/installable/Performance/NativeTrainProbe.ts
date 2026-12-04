import {_decorator,Component,Node,Vec3} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineTrainController,SplineTrainBogieBinding,SplineTrainLeg} from 'db://cocos-splines/splines/Components/SplineTrainController';
import {summarizeTimings} from './NativeFrameWindow';
import {validateTrainProbeConfig,trainProbeCommand,checkTrainProbeRow,TRAIN_PROBE_DT,TRAIN_PROBE_TICKS,type TrainProbeMode,type TrainProbeRow} from './NativeTrainProbeMath';
const {ccclass,property}=_decorator;
interface Config{mode:TrainProbeMode;cars:number;warmup:number;runLabel:string;buildSha:string}
interface Run{root:Node;train:SplineTrainController;sources:SplineContainer[];config:Config;clock:()=>number;clockName:string;start:number;length:number;coldSeekMs:number;warmup:number;rows:TrainProbeRow[];reset:boolean}
const finiteTime=(v:number)=>{if(!Number.isFinite(v)||v<0)throw Error('Invalid train probe clock.');return v;};
const distance=(a:Vec3,b:Vec3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const anchor=(node:Node,offset:number)=>{
    const p=node.worldPosition,axis=Vec3.transformQuat(new Vec3(),new Vec3(0,0,1),node.worldRotation);
    return new Vec3(p.x+axis.x*offset,p.y+axis.y*offset,p.z+axis.z*offset);
};
@ccclass('CocosSplinesNativeTrainProbe')
export class CocosSplinesNativeTrainProbe extends Component{
    @property autoStart=false;
    @property({min:0,max:3,step:1,tooltip:'0 geometric loop; 1 shared dynamic; 2 propagated dynamic; 3 endpoint braking.'}) mode=2;
    @property({min:1,max:16,step:1,tooltip:'Supported consist counts: 1, 4, 8 or 16.'}) carCount=4;
    @property({min:1,max:30,step:1}) warmupTicks=5;
    @property runLabel='local';
    @property buildSha='';
    private run:Run|null=null;
    private reportJson='';
    public get lastReportJson():string{return this.reportJson;}
    start():void{if(this.autoStart)this.startProbe();}
    public startProbe():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.run)return false;
        this.reportJson='';let root:Node|null=null;
        try{
            const mode=validateTrainProbeConfig(this.mode,this.carCount,this.warmupTicks),buildSha=this.buildSha.trim().toLowerCase();
            if(!/^[a-f0-9]{40}$/.test(buildSha))throw Error('Enter the full preview Build SHA.');
            const m=this.node.worldMatrix,entries=[m.m00,m.m01,m.m02,m.m03,m.m04,m.m05,m.m06,m.m07,m.m08,m.m09,m.m10,m.m11,m.m12,m.m13,m.m14,m.m15];
            if(entries.some((v,i)=>!Number.isFinite(v)||Math.abs(v-(i%5===0?1:0))>1e-6))throw Error('Train fixture requires an identity world-transform host.');
            const config:Config={mode,cars:this.carCount,warmup:this.warmupTicks,runLabel:this.runLabel.slice(0,256),buildSha};
            const high=typeof performance!=='undefined'&&typeof performance.now==='function',clock=high?()=>performance.now():()=>Date.now();
            const endpoint=mode==='dynamic-endpoint';
            root=new Node('Train QA (runtime only)');root.active=false;root.setParent(this.node);
            const makeLeg=(start:number,end:number)=>{
                const node=new Node('QA spline');node.setParent(root!);
                const source=node.addComponent(SplineContainer);source.showGizmosAlways=false;
                const sign=Math.sign(end-start),n=endpoint?1:2,step=(end-start)/n;
                const handle=endpoint?Math.abs(step)/3:25*4/3*Math.tan(Math.PI/8);
                for(let i=0;i<=n;i++){
                    const d=start+step*i,angle=d/25;
                    const point=endpoint?new Vec3(d,0,0):new Vec3(25*Math.cos(angle),0,25*Math.sin(angle));
                    const tangent=endpoint?new Vec3(sign,0,0):new Vec3(-sign*Math.sin(angle),0,sign*Math.cos(angle));
                    const knot=new Node('Knot '+i);knot.setParent(node);knot.setPosition(point);
                    const k=knot.addComponent(SplineKnot);k.mode=TangentMode.Broken;
                    k.tangentIn=new Vec3(-handle*tangent.x,0,-handle*tangent.z);
                    k.tangentOut=new Vec3(handle*tangent.x,0,handle*tangent.z);
                }
                return source;
            };
            const sources=endpoint?[makeLeg(0,60),makeLeg(120,60)]:[makeLeg(0,25*Math.PI),makeLeg(50*Math.PI,25*Math.PI)];
            const trainNode=new Node('QA train');trainNode.setParent(root);
            const train=trainNode.addComponent(SplineTrainController);
            // Disabled before activation: only this probe may drive lateUpdate.
            train.enabled=false;train.playOnStart=false;
            train.legs=sources.map((s,i)=>Object.assign(new SplineTrainLeg(),{spline:s,backwards:i===1}));
            train.loopRoute=!endpoint;train.useCarLengths=true;train.defaultCarLength=4;train.couplingGap=1;train.couplerSlack=.4;
            train.orientationSpan=2;train.centerOnBogieChord=true;train.rigidWheelbase=true;train.constrainCouplers=true;
            train.dynamicCouplerSlack=mode!=='geometric-loop';train.propagateCouplerSlack=mode==='dynamic-propagated-loop'||endpoint;
            train.autoBrakeAtEnd=endpoint;train.speed=4;
            for(let i=0;i<config.cars;i++){
                const car=new Node('QA car '+i);car.setParent(root);train.cars.push(car);
                if(i%4===0){
                    const b=new SplineTrainBogieBinding();b.car=car;b.front=new Node('Front bogie');b.rear=new Node('Rear bogie');
                    b.front.setParent(car);b.rear.setParent(car);train.bogieBindings.push(b);
                }
            }
            root.active=true;for(const source of sources)source.refresh();
            const start=endpoint?112:-.25,t=clock();
            if(!train.seekRouteDistance(start))throw Error(train.lastError);
            const coldSeekMs=finiteTime(clock()-t),length=train.routeLength;
            if(!train.play())throw Error(train.lastError);
            this.run={root,train,sources,config,clock,clockName:high?'performance.now':'Date.now',start,length,coldSeekMs,warmup:0,rows:[],reset:false};
            return true;
        }catch(e){
            let cleanupRequested=false;
            if(root)try{root.active=false;root.removeFromParent();root.destroy();cleanupRequested=true;}catch(_){}
            this.publish({status:'blocked',reason:String(e).slice(0,512),cleanupRequested});return false;
        }
    }
    lateUpdate():void{
        const r=this.run;if(!r)return;
        try{
            const train=r.train;
            if(!r.root.isValid||!r.root.activeInHierarchy||train.enabled||r.sources.some(s=>!s.node.isValid||!s.enabled)||
                train.cars.length!==r.config.cars||!train.isPlaying)throw Error('Train fixture changed externally or stopped unexpectedly.');
            if(!r.reset&&r.warmup===r.config.warmup){
                if(!train.seekRouteDistance(r.start)||!train.play())throw Error(train.lastError);
                r.reset=true;
            }
            const tick=r.reset?r.rows.length:r.warmup;
            train.speed=trainProbeCommand(r.config.mode,tick);
            const t=r.clock();train.lateUpdate(TRAIN_PROBE_DT);const durationMs=finiteTime(r.clock()-t);
            if(train.lastError)throw Error(train.lastError);
            const row:TrainProbeRow={tick,durationMs,head:train.currentDistance,speed:train.dynamicSpeed,biases:train.getCouplerSlackBiases(),
                locations:train.getCarLocations().map(p=>p.routeDistance),gaps:train.cars.slice(1).map((car,i)=>distance(anchor(train.cars[i],-2),anchor(car,2))),
                wheelbases:train.bogieBindings.map(b=>distance(b.front!.worldPosition,b.rear!.worldPosition)),playing:train.isPlaying};
            if(!checkTrainProbeRow(r.config.mode,r.config.cars,r.length,row))throw Error('Train geometry or motion predicate failed at tick '+tick+'.');
            if(!r.reset){r.warmup++;return;}
            r.rows.push(row);
            if(!train.isPlaying||r.rows.length===TRAIN_PROBE_TICKS){
                const endpoint=r.config.mode==='dynamic-endpoint';
                const matched=endpoint?!train.isPlaying&&r.rows.some((s,i)=>i>0&&s.speed>0&&s.speed<r.rows[i-1].speed):
                    train.isPlaying&&train.currentDistance<r.length/2&&r.rows.length===TRAIN_PROBE_TICKS;
                this.finish(matched?'matched':'mismatch',matched?'':'Expected arrival or seam traversal not observed.');
            }
        }catch(e){this.finish('blocked',String(e).slice(0,512));}
    }
    private publish(data:object):void{
        this.reportJson=JSON.stringify({schema:'cocos-splines-native-train-v1',nativeAcceptance:'NOT_CERTIFIED',...data});
        console.log('[CocosSplinesNativeTrain] '+this.reportJson);
    }
    private finish(status:string,reason:string):void{
        const r=this.run;if(!r)return;this.run=null;
        let cleanupRequested=false;
        try{r.train.pause();r.root.active=false;r.root.removeFromParent();r.root.destroy();cleanupRequested=true;}catch(_){}
        this.publish({status,reason,config:r.config,clock:r.clockName,dt:TRAIN_PROBE_DT,routeLength:r.length,coldSeekMs:r.coldSeekMs,
            samples:r.rows,timing:r.rows.length?summarizeTimings(r.rows.map(s=>s.durationMs)):null,cleanupRequested,
            scope:'synchronous controller call on native spline and Node transforms; no rendering or physics; deferred cleanup not attested'});
    }
    public cancelProbe():void{this.finish('canceled','Probe canceled.');}
    onDisable():void{this.cancelProbe();}
    onDestroy():void{this.cancelProbe();}
}
