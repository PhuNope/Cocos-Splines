import {_decorator,Component,Node} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {splineProximityRegistry} from 'db://cocos-splines/splines/Core/SplineProximity';
import {CocosSplinesNativeFrozenFrameFixture} from './NativeFrozenFrameFixture';
import {frozenFrameMatrixSchedule} from './NativeFrozenFrameMatrixMath';
const {ccclass,property}=_decorator;
type Step=ReturnType<typeof frozenFrameMatrixSchedule>[number];
interface Run{
    schedule:ReturnType<typeof frozenFrameMatrixSchedule>;index:number;rows:string[];
    buildSha:string;runLabel:string;repeats:number;warmup:number;timeout:number;settle:number;
    fixture:CocosSplinesNativeFrozenFrameFixture|null;host:Node|null;
    phase:'launch'|'capture'|'cleanup';frames:number;
    pending:string|null;
}
/** Sequential same-session QA screening. No gameplay writes outside
 * owned fixtures, no registry clear, no native acceptance authority. */
@ccclass('CocosSplinesNativeFrozenFrameMatrixRunner')
export class CocosSplinesNativeFrozenFrameMatrixRunner extends Component{
    @property autoStart=true;
    @property buildSha='';
    @property runLabel='matrix';
    @property({min:2,max:5,step:1}) repeats=3;
    @property({min:2,max:120,step:1}) warmupFrames=8;
    @property({min:8,max:600,step:1}) timeoutFrames=120;
    @property({min:2,max:120,step:1}) cleanupFrames=4;
    private run:Run|null=null;
    private reportJson='';
    public get lastReportJson():string{return this.reportJson;}
    public get completedRuns():number{return this.run?.rows.length??0;}
    start():void{if(this.autoStart)this.startMatrix();}
    public startMatrix():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.run)return false;
        this.reportJson='';
        try{
            const schedule=frozenFrameMatrixSchedule(this.repeats),sha=this.buildSha.trim().toLowerCase();
            if(!/^[a-f0-9]{40}$/.test(sha)||!this.runLabel.trim()||this.runLabel.length>64||
                !Number.isInteger(this.warmupFrames)||this.warmupFrames<2||this.warmupFrames>120||
                !Number.isInteger(this.timeoutFrames)||this.timeoutFrames<this.warmupFrames+2||this.timeoutFrames>600||
                !Number.isInteger(this.cleanupFrames)||this.cleanupFrames<2||this.cleanupFrames>120||
                splineProximityRegistry.size!==0)throw Error('Invalid settings or nonempty proximity registry.');
            this.run={schedule,index:0,rows:[],buildSha:sha,runLabel:this.runLabel,repeats:this.repeats,
                warmup:this.warmupFrames,timeout:this.timeoutFrames,settle:this.cleanupFrames,
                fixture:null,host:null,phase:'launch',frames:0,pending:null};
            return true;
        }catch(e){console.warn('[CocosSplinesFrozenFrameMatrix] setup blocked: '+String(e));return false;}
    }
    private launch(r:Run,step:Step):void{
        if(splineProximityRegistry.size!==0)throw Error('Registry not empty before launch.');
        const host=new Node('Frozen Frame matrix case host');host.active=false;
        r.host=host;host.setParent(this.node);
        const f=host.addComponent(CocosSplinesNativeFrozenFrameFixture);r.fixture=f;
        f.autoStart=false;f.caseId=step.caseId;f.capsule=step.capsule;f.reverse=step.reverse;
        f.buildSha=r.buildSha;f.runLabel=r.runLabel+'-r'+step.repeat;
        f.warmupFrames=r.warmup;f.timeoutFrames=r.timeout;
        host.active=true;
        if(!f.startFixture())throw Error('Fixture setup failed at index '+step.index);
        r.phase='capture';r.frames=0;
    }
    lateUpdate():void{
        const r=this.run;if(!r)return;
        try{
            if(r.phase==='launch'){this.launch(r,r.schedule[r.index]);return;}
            const f=r.fixture;
            if(!f||!f.enabled||!r.host?.isValid||!r.host.activeInHierarchy)
                throw Error('Fixture host changed.');
            r.frames++;
            if(r.phase==='capture'){
                if(f.isFixtureRunning){
                    if(r.frames>r.timeout+4)throw Error('Runner capture timeout.');
                    return;
                }
                if(!f.lastCompletionJson)throw Error('Missing completion record.');
                r.pending=f.lastCompletionJson;r.phase='cleanup';r.frames=0;return;
            }
            if(splineProximityRegistry.size!==0)throw Error('Registry not empty after fixture completion.');
            if(r.frames>r.settle+120)throw Error('Deferred fixture cleanup timeout.');
            if(r.frames<r.settle||!f.isFixtureCleanupSettled)return;
            const row=JSON.parse(r.pending!);
            if(!row.ownedOccupantsRemoved)throw Error('Owned cleanup not reported.');
            r.rows.push(r.pending!);r.pending=null;
            r.host.active=false;r.host.destroy();r.host=null;r.fixture=null;
            r.index++;
            if(r.index===r.schedule.length){this.finish('completed','');return;}
            r.phase='launch';r.frames=0;
        }catch(e){this.finish('blocked',String(e));}
    }
    private finish(status:string,reason:string):void{
        const r=this.run;if(!r)return;this.run=null;
        // Preserve a failed/canceled active case as well as settled rows.
        if(r.fixture){
            r.fixture.cancelFixture();
            const pending=r.pending||r.fixture.lastCompletionJson;
            if(pending)r.rows.push(pending);
        }
        if(r.host){r.host.active=false;r.host.destroy();}
        this.reportJson=JSON.stringify({schema:'cocos-splines/frozen-frame-matrix-session/v1',
            buildSha:r.buildSha,runLabel:r.runLabel,repeats:r.repeats,status,reason,
            expectedRuns:r.schedule.length,settledRuns:r.index,records:r.rows,
            cleanupFrames:r.settle,sessionScope:'single-play',nativeAcceptance:'NOT_CERTIFIED'});
        console.log('[CocosSplinesFrozenFrameMatrix] '+this.reportJson);
    }
    public cancelMatrix():void{this.finish('canceled','Operator canceled.');}
    onDisable():void{this.cancelMatrix();}
    onDestroy():void{this.cancelMatrix();}
}
