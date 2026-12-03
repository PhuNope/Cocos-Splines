import {_decorator,Component,Node,Vec3,Prefab,BoxCollider} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineObjectController} from 'db://cocos-splines/splines/Components/SplineObjectController';
import {POPULATION_PROBE_MODES,POPULATION_PHASES,populationProbeStep,checkPopulationSample,summarizePopulationSamples,populationPhysicsFixture,type PopulationProbeMode} from './NativePopulationProbeMath';
const {ccclass,property}=_decorator;
type Reading=ReturnType<SplineObjectController['profilePopulation']>;
type Sample=Reading&{matched:boolean};
interface Config{count:number;graph:boolean;workload:'neutral'|'physics';warmupCycles:number;sampleCycles:number;runLabel:string;buildSha:string;prefabUuid:string}
type PhysicsFixture=ReturnType<typeof populationPhysicsFixture>;
interface PhysicsSetup{expected:PhysicsFixture;ground:BoxCollider;obstacle:BoxCollider;peer:SplineObjectController;peerSource:SplineContainer}
interface Run{readyFrames:number;physics:PhysicsSetup|null;root:Node;source:SplineContainer;off:SplineObjectController;on:SplineObjectController;prefab:Prefab;graphJson:string;config:Config;index:number;rows:Record<PopulationProbeMode,Sample[]>}
@ccclass('CocosSplinesNativePopulationProbe')
export class CocosSplinesNativePopulationProbe extends Component{
    @property autoStart=false;
    @property({type:Prefab,tooltip:'Dedicated test-only active prefab asset without gameplay scripts or colliders.'}) testPrefab:Prefab|null=null;
    @property({min:1,max:2048,step:1}) candidateCount=128;
    @property useGraph=true;
    @property({tooltip:'Opt-in static Physics surface + obstacle + lower-priority peer fixture. Requires an actual 3D physics backend.'}) withPhysics=false;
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
            const config:Config={count:this.candidateCount,graph:this.useGraph,workload:this.withPhysics?'physics':'neutral',warmupCycles:this.warmupCycles,sampleCycles:this.sampleCycles,
                runLabel:this.runLabel.slice(0,256),buildSha,prefabUuid:prefab.uuid};
            const expected=this.withPhysics?populationPhysicsFixture(config.count):null;
            if(expected){const m=this.node.worldMatrix;const entries=[m.m00,m.m01,m.m02,m.m03,m.m04,m.m05,m.m06,m.m07,m.m08,m.m09,m.m10,m.m11,m.m12,m.m13,m.m14,m.m15];
                if(entries.some((v,i)=>!Number.isFinite(v)||Math.abs(v-(i%5===0?1:0))>1e-6))throw Error('Physics fixture requires an identity world-transform host.');}
            root=new Node('Population QA (runtime only)');root.active=false;root.setParent(this.node);
            const sourceNode=new Node('QA source');sourceNode.setParent(root);
            const source=sourceNode.addComponent(SplineContainer);source.showGizmosAlways=false;
            for(let i=0;i<5;i++){
                const knot=new Node('Knot '+i);knot.setParent(sourceNode);knot.setPosition(new Vec3(i*4,expected?2:0,0));
                const k=knot.addComponent(SplineKnot);k.mode=expected?TangentMode.Broken:TangentMode.AutoSmooth;
                if(expected){k.tangentIn=new Vec3(-4/3,0,0);k.tangentOut=new Vec3(4/3,0,0);}
            }
            let physics:PhysicsSetup|null=null;
            if(expected){
                const box=(name:string,position:Vec3,size:Vec3)=>{
                    const node=new Node(name);node.setParent(root!);node.setPosition(position);
                    const collider=node.addComponent(BoxCollider);collider.size=size;return collider;
                };
                const ground=box('QA surface',new Vec3(8,-.5,0),new Vec3(20,1,4));
                const obstacle=box('QA obstacle',new Vec3(expected.obstacle.center,.1,0),new Vec3(expected.obstacle.half*2,1,1));
                const peerNode=new Node('QA priority 0 peer');peerNode.setParent(root);
                const peerSource=peerNode.addComponent(SplineContainer);peerSource.showGizmosAlways=false;
                for(let i=0;i<2;i++){
                    const knot=new Node('Peer knot '+i);knot.setParent(peerNode);knot.setPosition(new Vec3(expected.peer.center+i*4,.1,0));
                    const k=knot.addComponent(SplineKnot);k.mode=TangentMode.Broken;k.tangentIn=new Vec3(-4/3,0,0);k.tangentOut=new Vec3(4/3,0,0);
                }
                const peer=peerNode.addComponent(SplineObjectController);peer.spline=peerSource;peer.prefabs=[prefab];
                peer.count=1;peer.spawnOnStart=false;peer.rebuildOnChange=false;peer.alignToSpline=false;
                peer.occupancyPriority=0;peer.sharedOccupancyRadius=expected.peer.half;
                physics={expected,ground,obstacle,peer,peerSource};
            }
            const graphJson=JSON.stringify({version:1,output:'out',nodes:[
                {id:'source',type:'spline'},{id:'dist',type:'count',input:'source',count:config.count,includeEnd:true},
                ...(expected?[{id:'surface',type:'surface',input:'dist',rayHeight:5,rayDepth:10,surfaceOffset:.1,minNormalY:.9,skipMissing:true},
                    {id:'obstacle',type:'obstacle',input:'surface',clearance:0,footprintRadius:0},
                    {id:'peer',type:'sharedOccupancy',input:'obstacle',clearance:0,footprintRadius:0}]:[]),
                {id:'prefab',type:'prefab',input:expected?'peer':'dist',weights:[1],seed:0},{id:'out',type:'output',input:'prefab'}]});
            const create=(pool:boolean)=>{
                const node=new Node(pool?'Pool ON':'Pool OFF');node.setParent(root!);
                const c=node.addComponent(SplineObjectController);
                c.spline=source;c.prefabs=[prefab];c.count=config.count;c.usePopulationGraph=config.graph;
                c.populationGraphJson=graphJson;c.graphSamplesPerCurve=16;c.alignToSpline=false;
                c.spawnOnStart=false;c.rebuildOnChange=false;c.showPlacementGizmos=false;
                c.useObjectPool=pool;c.poolCapacity=config.count;
                if(physics){c.conformToSurface=true;c.surfaceColliders=[physics.ground];c.surfaceRayHeight=5;c.surfaceRayDepth=10;c.surfaceOffset=.1;c.minSurfaceNormalY=.9;c.skipMissingSurface=true;
                    c.avoidObstacleColliders=true;c.usePreciseObstacleShapes=true;c.obstacleColliders=[physics.obstacle];
                    c.avoidPeerPopulation=true;c.occupancyPriority=1;c.occupancyPeerNodes=[physics.peer.node];}
                return c;
            };
            const off=create(false),on=create(true);
            root.active=true;source.refresh();
            if(!physics&&(off.previewPlacementReport().summary.accepted!==config.count||on.previewPlacementReport().summary.accepted!==config.count))
                throw Error('Fixture did not produce expected candidates.');
            if(physics)physics.peerSource.refresh();
            this.run={root,source,off,on,prefab,graphJson,config,index:0,readyFrames:physics?3:0,physics,rows:{preview:[],'respawn-off':[],'respawn-on':[]}};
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
            if(r.physics&&r.readyFrames>0){
                if(--r.readyFrames===0){
                    if(r.physics.peer.respawn()!==1)throw Error('Physics peer did not spawn.');
                    this.checkPhysicsReport(r);
                }
                return;
            }
            const step=populationProbeStep(r.index,r.config.warmupCycles,r.config.sampleCycles);
            const controller=step.mode==='respawn-on'?r.on:r.off;
            const oldRoot=controller.spawnedRoot,old=oldRoot?.children.slice()??[];
            const reading=controller.profilePopulation(step.mode==='preview'?'preview':'respawn');
            const children=controller.spawnedRoot?.children??[];
            const ownership=step.mode==='preview'?controller.spawnedRoot===oldRoot&&children.length===old.length&&children.every((n,i)=>n===old[i]):
                children.length===(r.physics?.expected.accepted??r.config.count)&&children.every(n=>n.isValid&&n.parent===controller.spawnedRoot);
            const positions=!r.physics||step.mode==='preview'||children.every((n,i)=>{
                const index=r.physics!.expected.acceptedIndices[i],p=n.worldPosition;
                return n.name==='Spline Object '+String(index).padStart(3,'0')&&this.physicsPosition(p,index,r.physics!.expected.step);
            });
            const matched=ownership&&positions&&checkPopulationSample(step.mode,reading,r.config.count,r.config.graph,step.record,r.physics?.expected.accepted??r.config.count,r.physics?r.config.count:0)&&!controller.poolLifecycleError;
            if(step.record)r.rows[step.mode].push({...reading,matched});
            else if(!matched)throw Error('Warmup population expectation failed: '+step.mode);
            r.index++;
            if(step.done){
                if(r.physics)this.checkPhysicsReport(r);
                this.finish(POPULATION_PROBE_MODES.every(m=>r.rows[m].every(s=>s.matched))?'matched':'mismatch','');
            }
        }catch(e){this.finish('blocked',String(e).slice(0,512));}
    }
    private physicsPosition(p:{x:number;y:number;z:number},index:number,step:number):boolean{
        return Math.abs(p.x-index*step)<=.001&&Math.abs(p.y-.1)<=.001&&Math.abs(p.z)<=.001;
    }
    private checkPhysicsReport(r:Run):void{
        const f=r.physics!;
        const peer=f.peer.spawnedRoot?.children;
        if(!peer||peer.length!==1||Math.abs(peer[0].worldPosition.x-f.expected.peer.center)>.001||
            Math.abs(peer[0].worldPosition.y-.1)>.001||Math.abs(peer[0].worldPosition.z)>.001)
            throw Error('Physics peer fixture position mismatch.');
        for(const c of [r.off,r.on]){
            const report=c.previewPlacementReport();
            if(report.summary.total!==r.config.count||report.summary.accepted!==f.expected.accepted||
                report.rows.length!==r.config.count||report.rows.some((row,i)=>row.index!==i||row.reason!==f.expected.reasons[i]||!this.physicsPosition(row.position,i,f.expected.step)||
                    row.prefabSlot!==(row.reason==='accepted'?0:null)))
                throw Error('Physics fixture parity failed; check backend, static collider synchronization and host transform.');
        }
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
        this.publish({status,reason,config:r.config,modes,cleanupRequested,expected:{accepted:r.physics?.expected.accepted??r.config.count,collider:r.physics?.expected.collider??0,peer:r.physics?.expected.peerRejected??0,raycasts:r.physics?r.config.count:0},scope:'Synchronous operation time; inclusive phases, no frame FPS, rendering or deferred destruction measurement.'});
    }
    public cancelProbe():void{this.finish('canceled','Probe canceled.');}
    onDisable():void{this.cancelProbe();}
    onDestroy():void{this.cancelProbe();}
}
