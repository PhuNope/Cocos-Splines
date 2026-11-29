import {_decorator,Component,Node,Vec3} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineAnimate,AnimateMethod,LoopMode,JunctionMode} from 'db://cocos-splines/splines/Components/SplineAnimate';
import {splineHeadwayRegistry} from 'db://cocos-splines/splines/Core/SplineHeadway';
import {splineProximityRegistry} from 'db://cocos-splines/splines/Core/SplineProximity';
import {NativeFrameWindow,counterDelta} from './NativeFrameWindow';
const {ccclass,property}=_decorator;
function registrySnapshot(){
    return {headway:splineHeadwayRegistry.getTelemetry(),proximity:splineProximityRegistry.getTelemetry(),
        maximum:splineProximityRegistry.getMaximumTelemetry()};
}
type RegistrySnapshot=ReturnType<typeof registrySnapshot>;
/** Opt-in Play-only fixture, or passive observer for an authored scene.
 * No registry clear(), editor mutation, generated assets or remote transfer. */
@ccclass('CocosSplinesNativeProfilingV2')
export class CocosSplinesNativeProfilingV2 extends Component{
    @property({tooltip:'Run once on Play. Otherwise call startRun() from gameplay.'}) autoStart=true;
    @property({tooltip:'Create isolated transform-only traffic fixture. Off = observe your current scene.'}) generateFixture=true;
    @property({min:1,max:1000,step:1}) followerCount=100;
    @property({min:0,max:1800,step:1}) warmupFrames=120;
    @property({min:1,max:3600,step:1}) sampleFrames=600;
    @property({tooltip:'Commit SHA from PREVIEW_BUILD.txt and optional device/target label.'}) runLabel='local';
    @property({tooltip:'Enable Headway in the generated workload.'}) useHeadway=true;
    @property({tooltip:'Enable Proximity in the generated workload.'}) useProximity=true;
    @property({tooltip:'Enable agent prediction when Proximity is enabled.'}) predictAgents=true;
    private root:Node|null=null;
    private followers:SplineAnimate[]=[];
    private sources:SplineContainer[]=[];
    private window:NativeFrameWindow|null=null;
    private baseline:RegistrySnapshot|null=null;
    private initial:RegistrySnapshot|null=null;
    private clock:()=>number=()=>0;
    private clockName='';
    private config:{label:string;fixture:boolean;followers:number;warmup:number;samples:number;headway:boolean;proximity:boolean;prediction:boolean}|null=null;
    private reportJson='';
    public get lastReportJson():string{return this.reportJson;}
    public start():void{if(this.autoStart)this.startRun();}
    public startRun():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.window)return false;
        this.reportJson='';
        try{
            const window=new NativeFrameWindow(this.warmupFrames,this.sampleFrames);
            if(this.generateFixture&&(!Number.isInteger(this.followerCount)||this.followerCount<1||this.followerCount>1000))
                throw Error('Fixture follower count must be 1–1000.');
            this.config={label:this.runLabel.slice(0,256),fixture:this.generateFixture,followers:this.generateFixture?this.followerCount:0,
                warmup:this.warmupFrames,samples:this.sampleFrames,headway:this.useHeadway,proximity:this.useProximity,prediction:this.useProximity&&this.predictAgents};
            this.initial=registrySnapshot();
            if(typeof performance!=='undefined'&&typeof performance.now==='function'){
                this.clock=()=>performance.now();this.clockName='performance.now';
            }else{this.clock=()=>Date.now();this.clockName='Date.now';}
            if(this.generateFixture)this.createFixture(this.followerCount);
            this.window=window;return true;
        }catch(error){this.cancelRun();console.warn('[CocosSplinesNativeQA] '+String(error));return false;}
    }
    private createFixture(count:number):void{
        const root=new Node('Spline Native QA (runtime only)');root.active=false;
        this.root=root;root.setParent(this.node);
        const tracks=Math.ceil(count/100);
        for(let k=0;k<tracks;k++){
            const path=new Node('QA Spline '+k);path.setParent(root);path.setPosition(new Vec3(k*100,0,0));
            const source=path.addComponent(SplineContainer);source.showGizmos=false;source.showGizmosAlways=false;source.samplesPerCurve=16;
            for(const z of [0,1000]){
                const knot=new Node('Knot '+z);knot.setParent(path);knot.setPosition(new Vec3(0,0,z));
                knot.addComponent(SplineKnot).mode=TangentMode.Linear;
            }
            this.sources.push(source);
            for(let i=0;i<Math.min(100,count-k*100);i++){
                const node=new Node('QA Follower '+(k*100+i));node.setParent(root);
                const f=node.addComponent(SplineAnimate);f.spline=source;f.target=node;
                f.method=AnimateMethod.Speed;f.speed=2;f.loopMode=LoopMode.Once;
                f.junctionMode=JunctionMode.Off;f.alignToSpline=false;f.playOnStart=true;
                f.startProgress=.02+i*.008;f.enableHeadway=this.useHeadway;f.headwayWorldGap=2;f.headwayBrakeDistance=0;
                f.enableProximityAvoidance=this.useProximity;f.proximityRadius=.25;f.proximitySafetyGap=0;
                f.proximitySweepSamples=4;f.proximityPredictAgents=this.predictAgents;f.proximityPredictionHorizon=.1;
                f.proximityUseColliderBounds=false;f.constantSpeedWithOffset=false;
                this.followers.push(f);
            }
        }
        root.active=true;
    }
    public lateUpdate(dt:number):void{
        if(!this.window)return;
        try{
            const step=this.window.push(this.clock(),dt);
            if(step==='begin')this.baseline=registrySnapshot();
            else if(step==='complete')this.finish();
        }catch(error){this.cancelRun();console.warn('[CocosSplinesNativeQA] '+String(error));}
    }
    private finish():void{
        const window=this.window!,start=this.baseline!,initial=this.initial!,end=registrySnapshot(),config=this.config!;
        const timing=window.report();
        const fixture={playing:0,headwayBlocked:0,proximityBlocked:0,invalidProgress:0,headwayRegistered:0,proximityRegistered:0};
        for(const f of this.followers){
            if(f.isPlaying)fixture.playing++;
            if(f.isHeadwayBlocked)fixture.headwayBlocked++;
            if(f.isProximityBlocked)fixture.proximityBlocked++;
            if(!Number.isFinite(f.currentProgress))fixture.invalidProgress++;
            if(splineHeadwayRegistry.get(f))fixture.headwayRegistered++;
            if(splineProximityRegistry.get(f))fixture.proximityRegistered++;
        }
        const geometry=this.sources.map(s=>s.getSamplingTelemetry());
        const cleanup=this.releaseFixture();
        const after=registrySnapshot();
        const work={
            headwayQueries:counterDelta(start.headway.queries,end.headway.queries),
            headwayCandidates:counterDelta(start.headway.totalCandidates,end.headway.totalCandidates),
            indexedHeadwayQueries:counterDelta(start.headway.indexedQueries,end.headway.indexedQueries),
            proximityQueries:counterDelta(start.proximity.queries,end.proximity.queries),
            proximityCandidates:counterDelta(start.proximity.totalCandidates,end.proximity.totalCandidates),
            proximityFallbacks:counterDelta(start.proximity.fallbackQueries,end.proximity.fallbackQueries),
            proximitySegmentTests:counterDelta(start.proximity.totalSegmentTests,end.proximity.totalSegmentTests),
        };
        const report={schema:'cocos-splines-native-profile-v1',config,clock:this.clockName,timing,
            registryScope:'global (use isolated scene for fixture-only counters)',initial,start,end,after,work,
            fixture,geometry,cleanup,completed:true};
        this.window=null;this.baseline=null;this.initial=null;this.config=null;
        this.reportJson=JSON.stringify(report);
        console.log('[CocosSplinesNativeQA] '+this.reportJson);
    }
    private releaseFixture(){
        if(this.root&&this.root.isValid)this.root.active=false;
        // onDisable must unregister our followers; do not clear global state.
        const remainingHeadway=this.followers.filter(f=>!!splineHeadwayRegistry.get(f)).length;
        const remainingProximity=this.followers.filter(f=>!!splineProximityRegistry.get(f)).length;
        if(this.root&&this.root.isValid){this.root.removeFromParent();this.root.destroy();}
        this.root=null;this.followers=[];this.sources=[];
        return {remainingHeadway,remainingProximity};
    }
    public cancelRun():void{
        this.window=null;this.baseline=null;this.initial=null;this.config=null;this.releaseFixture();
    }
    onDisable():void{this.cancelRun();}
    onDestroy():void{this.cancelRun();}
}
