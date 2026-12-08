import {_decorator,Component} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineProximityRegistry} from 'db://cocos-splines/splines/Core/SplineProximity';
import {SplineFrameQueryScheduler} from 'db://cocos-splines/splines/Core/SplineFrameQueryScheduler';
import {summarizeTimings} from './NativeFrameWindow';
import {validateBroadphaseConfig,makeBroadphaseFixture,inspectBroadphaseFrame,type BroadphaseConfig} from './NativeBroadphaseProbeMath';
const {ccclass,property}=_decorator;
type Fixture=ReturnType<typeof makeBroadphaseFixture>;
type Row=Omit<ReturnType<typeof inspectBroadphaseFrame>,'completedIds'>&{schedulerMs:number;engineDeltaMs:number};
interface Run{
    config:BroadphaseConfig;buildSha:string;runLabel:string;fixture:Fixture;registry:SplineProximityRegistry;
    scheduler:SplineFrameQueryScheduler;clock:()=>number;clockName:string;warm:number;rows:Row[];
    served:number[];firstRecovery:(number|null)[];
}
@ccclass('CocosSplinesNativeBroadphaseProbe')
export class CocosSplinesNativeBroadphaseProbe extends Component{
    @property autoStart=false;
    @property({min:0,max:2,step:1,tooltip:'0 sparse; 1 dense; 2 mixed recovery.'}) mode=2;
    @property({min:0,max:2,step:1,tooltip:'0 round robin; 1 age priority; 2 cohort + recovery hints.'}) policy=2;
    @property({min:64,max:1024,step:1,tooltip:'64, 256 or 1024 request owners.'}) ownerCount=64;
    @property({min:0,max:120,step:1}) warmupFrames=16;
    @property({min:16,max:600,step:2}) sampleFrames=128;
    @property buildSha='';
    @property runLabel='local';
    private run:Run|null=null;
    private reportJson='';
    public get lastReportJson():string{return this.reportJson;}
    start():void{if(this.autoStart)this.startProbe();}
    public startProbe():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.run)return false;
        this.reportJson='';
        try{
            const config=validateBroadphaseConfig(this.mode,this.policy,this.ownerCount,this.warmupFrames,this.sampleFrames);
            const buildSha=this.buildSha.trim().toLowerCase();
            if(!/^[a-f0-9]{40}$/.test(buildSha))throw Error('Enter full preview Build SHA.');
            const high=typeof performance!=='undefined'&&typeof performance.now==='function';
            const registry=new SplineProximityRegistry(),fixture=makeBroadphaseFixture(config);
            for(const o of fixture.obstacles)registry.set(o.owner,o.position,.2);
            this.run={config,buildSha,runLabel:this.runLabel.slice(0,256),fixture,registry,
                scheduler:new SplineFrameQueryScheduler(registry),clock:high?()=>performance.now():()=>Date.now(),
                clockName:high?'performance.now':'Date.now',warm:0,rows:[],
                served:Array(config.owners).fill(0),firstRecovery:Array(4).fill(null)};
            return true;
        }catch(e){this.publish({status:'blocked',reason:String(e).slice(0,512)});return false;}
    }
    lateUpdate(dt:number):void{
        const r=this.run;if(!r)return;
        try{
            const warming=r.warm<r.config.warmup;
            const tick=warming?r.warm%r.config.samples:r.rows.length,requests=r.fixture.requests(tick);
            if(tick%2)requests.reverse();
            const before=r.registry.getTelemetry().queries,t=r.clock();
            const frame=r.scheduler.runFrame(requests,r.fixture.limits,r.fixture.adaptive);
            const schedulerMs=r.clock()-t;
            if(!Number.isFinite(schedulerMs)||schedulerMs<0||!Number.isFinite(dt)||dt<0)throw Error('Invalid probe timing.');
            const {completedIds,...row}=inspectBroadphaseFrame(r.fixture,tick,frame,r.registry.getTelemetry().queries-before);
            if(warming){
                r.warm++;
                if(r.warm===r.config.warmup){r.scheduler.reset();r.registry.clear();
                    for(const o of r.fixture.obstacles)r.registry.set(o.owner,o.position,.2);}
                return;
            }
            for(const id of completedIds){
                r.served[id]++;
                if(r.config.mode==='mixed-recovery'&&id<4&&tick>=r.fixture.recoveryFrame&&r.firstRecovery[id]===null)
                    r.firstRecovery[id]=tick-r.fixture.recoveryFrame+1;
            }
            r.rows.push({...row,schedulerMs,engineDeltaMs:dt*1000});
            if(r.rows.length===r.config.samples)this.finish('matched','');
        }catch(e){this.finish('blocked',String(e).slice(0,512));}
    }
    private publish(data:object):void{
        this.reportJson=JSON.stringify({schema:'cocos-splines-native-broadphase-v1',nativeAcceptance:'NOT_CERTIFIED',...data});
        console.log('[CocosSplinesNativeBroadphase] '+this.reportJson);
    }
    private finish(status:string,reason:string):void{
        const r=this.run;if(!r)return;this.run=null;
        r.scheduler.reset();r.registry.clear();
        this.publish({status,reason,config:r.config,buildSha:r.buildSha,runLabel:r.runLabel,clock:r.clockName,
            limits:r.fixture.limits,recoveryFrame:r.config.mode==='mixed-recovery'?r.fixture.recoveryFrame:null,
            firstRecovery:r.config.mode==='mixed-recovery'?r.firstRecovery:null,samples:r.rows,
            service:{min:Math.min(...r.served),max:Math.max(...r.served),neverServed:r.served.filter(v=>v===0).length},
            schedulerTiming:r.rows.length?summarizeTimings(r.rows.map(s=>s.schedulerMs)):null,
            engineDelta:r.rows.length?summarizeTimings(r.rows.map(s=>s.engineDeltaMs)):null,
            cleanup:{remainingOccupants:r.registry.getTelemetry().occupants},
            scope:'Isolated pure scheduler inside Creator lateUpdate; excludes request generation, report inspection, rendering, physics and GC attribution.'});
    }
    public cancelProbe():void{this.finish('canceled','Probe canceled.');}
    onDisable():void{this.cancelProbe();}
    onDestroy():void{this.cancelProbe();}
}
