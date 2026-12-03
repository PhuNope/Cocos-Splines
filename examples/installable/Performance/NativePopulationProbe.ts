import {_decorator,Component,Node,Vec3,Prefab} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineObjectController} from 'db://cocos-splines/splines/Components/SplineObjectController';
import {POPULATION_PROBE_MODES,POPULATION_PHASES,populationProbeStep,checkPopulationSample,summarizePopulationSamples,type PopulationProbeMode} from './NativePopulationProbeMath';
const {ccclass,property}=_decorator;
type Reading=ReturnType<SplineObjectController['profilePopulation']>;
type Sample=Reading&{matched:boolean};
interface Config{count:number;graph:boolean;warmupCycles:number;sampleCycles:number;runLabel:string;buildSha:string;prefabUuid:string}
interface Run{root:Node;source:SplineContainer;off:SplineObjectController;on:SplineObjectController;prefab:Prefab;graphJson:string;config:Config;index:number;rows:Record<PopulationProbeMode,Sample[]>}
@ccclass('CocosSplinesNativePopulationProbe')
export class CocosSplinesNativePopulationProbe extends Component{
    @property autoStart=false;
    @property({type:Prefab,tooltip:'Dedicated test-only active prefab asset without gameplay scripts or colliders.'}) testPrefab:Prefab|null=null;
    @property({min:1,max:2048,step:1}) candidateCount=128;
    @property useGraph=true;
    @property({min:2,max:30,step:1}) warmupCycles=3;
    @property({min:3,max:120,step:1}) sampleCycles=30;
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
            populationProbeStep(0,this.warmupCycles,this.sampleCycles);
            if(!Number.isInteger(this.candidateCount)||this.candidateCount<1||this.candidateCount>2048)throw Error('Candidate Count must be 1–2048.');
            const prefab=this.testPrefab;
            if(!prefab||!prefab.uuid)throw Error('Assign a saved dedicated test Prefab asset.');
            const buildSha=this.buildSha.trim().toLowerCase();
            if(!/^[a-f0-9]{40}$/.test(buildSha))throw Error('Enter the full preview Build SHA.');
            const config:Config={count:this.candidateCount,graph:this.useGraph,warmupCycles:this.warmupCycles,sampleCycles:this.sampleCycles,
                runLabel:this.runLabel.slice(0,256),buildSha,prefabUuid:prefab.uuid};
            root=new Node('Population QA (runtime only)');root.active=false;root.setParent(this.node);
            const sourceNode=new Node('QA source');sourceNode.setParent(root);
            const source=sourceNode.addComponent(SplineContainer);source.showGizmosAlways=false;
            for(let i=0;i<5;i++){
                const knot=new Node('Knot '+i);knot.setParent(sourceNode);knot.setPosition(new Vec3(i*4,0,0));
                knot.addComponent(SplineKnot).mode=TangentMode.AutoSmooth;
            }
            const graphJson=JSON.stringify({version:1,output:'out',nodes:[
                {id:'source',type:'spline'},{id:'dist',type:'count',input:'source',count:config.count,includeEnd:true},
                {id:'prefab',type:'prefab',input:'dist',weights:[1],seed:0},{id:'out',type:'output',input:'prefab'}]});
            const create=(pool:boolean)=>{
                const node=new Node(pool?'Pool ON':'Pool OFF');node.setParent(root!);
                const c=node.addComponent(SplineObjectController);
                c.spline=source;c.prefabs=[prefab];c.count=config.count;c.usePopulationGraph=config.graph;
                c.populationGraphJson=graphJson;c.graphSamplesPerCurve=16;c.alignToSpline=false;
                c.spawnOnStart=false;c.rebuildOnChange=false;c.showPlacementGizmos=false;
                c.useObjectPool=pool;c.poolCapacity=config.count;
                return c;
            };
            const off=create(false),on=create(true);
            root.active=true;source.refresh();
            if(off.previewPlacementReport().summary.accepted!==config.count||on.previewPlacementReport().summary.accepted!==config.count)
                throw Error('Fixture did not produce expected candidates.');
            this.run={root,source,off,on,prefab,graphJson,config,index:0,rows:{preview:[],'respawn-off':[],'respawn-on':[]}};
            return true;
        }catch(e){
            let cleanupRequested=false;
            if(root)try{root.active=false;root.removeFromParent();root.destroy();cleanupRequested=true;}catch(_){}
            this.publish({status:'blocked',reason:String(e).slice(0,512),cleanupRequested});
            return false;
        }
    }
    lateUpdate():void{
        const r=this.run;if(!r)return;
        try{
            if(!r.root.isValid||!r.root.activeInHierarchy||!r.source.enabled)throw Error('Fixture changed externally.');
            for(const [i,c] of [r.off,r.on].entries()){
                if(!c.enabled||c.spline!==r.source||c.prefabs.length!==1||c.prefabs[0]!==r.prefab||
                    c.count!==r.config.count||c.usePopulationGraph!==r.config.graph||c.populationGraphJson!==r.graphJson||
                    c.useObjectPool!==(i===1)||c.poolCapacity!==r.config.count||c.spawnOnStart||c.rebuildOnChange)
                    throw Error('Controller fixture changed externally.');
            }
            const step=populationProbeStep(r.index,r.config.warmupCycles,r.config.sampleCycles);
            const controller=step.mode==='respawn-on'?r.on:r.off;
            const oldRoot=controller.spawnedRoot,old=oldRoot?.children.slice()??[];
            const reading=controller.profilePopulation(step.mode==='preview'?'preview':'respawn');
            const children=controller.spawnedRoot?.children??[];
            const ownership=step.mode==='preview'?controller.spawnedRoot===oldRoot&&children.length===old.length&&children.every((n,i)=>n===old[i]):
                children.length===r.config.count&&children.every(n=>n.isValid&&n.parent===controller.spawnedRoot);
            const matched=ownership&&checkPopulationSample(step.mode,reading,r.config.count,r.config.graph,step.record)&&!controller.poolLifecycleError;
            if(step.record)r.rows[step.mode].push({...reading,matched});
            else if(!matched)throw Error('Warmup population expectation failed: '+step.mode);
            r.index++;
            if(step.done)this.finish(POPULATION_PROBE_MODES.every(m=>r.rows[m].every(s=>s.matched))?'matched':'mismatch','');
        }catch(e){this.finish('blocked',String(e).slice(0,512));}
    }
    private publish(data:object):void{
        this.reportJson=JSON.stringify({schema:'cocos-splines-native-population-probe-v1',nativeAcceptance:'NOT_CERTIFIED',...data});
        console.log('[CocosSplinesNativePopulation] '+this.reportJson);
    }
    private finish(status:string,reason:string):void{
        const r=this.run;if(!r)return;this.run=null;
        let cleanupRequested=false;
        try{r.root.active=false;r.root.removeFromParent();r.root.destroy();cleanupRequested=true;}catch(_){}
        const modes=POPULATION_PROBE_MODES.map(mode=>{
            const samples=r.rows[mode],valid=samples.length&&samples.every(s=>s.valid);
            return {mode,samples,timing:valid?summarizePopulationSamples(samples.map(s=>s.totalMs)):null,
                phases:valid?Object.fromEntries(POPULATION_PHASES.map(p=>[p,summarizePopulationSamples(samples.map(s=>s.phases[p].elapsedMs))])):null};
        });
        this.publish({status,reason,config:r.config,modes,cleanupRequested,scope:'Synchronous operation time; inclusive phases, no frame FPS, rendering or deferred destruction measurement.'});
    }
    public cancelProbe():void{this.finish('canceled','Probe canceled.');}
    onDisable():void{this.cancelProbe();}
    onDestroy():void{this.cancelProbe();}
}
