import {_decorator,Component,Node,Vec3,MeshRenderer} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineGeometryGraphRenderer} from 'db://cocos-splines/splines/Components/SplineGeometryGraphRenderer';
import {summarizeTimings} from './NativeFrameWindow';
import {geometryProbeStep,checkGeometryProbeSample,GEOMETRY_PROBE_MODES,type GeometryProbeMode} from './NativeGeometryProbeMath';
const {ccclass,property}=_decorator;
const GRAPH=JSON.stringify({version:1,nodes:[{id:'source',type:'spline'},{id:'offset',type:'offset',input:'source',right:0,up:.1},
 {id:'width',type:'width',input:'offset',multiplier:1},{id:'extrude',type:'extrude',input:'width',width:1.5,height:1,profileShape:2,uvMetersPerRepeat:4,capEnds:true},
 {id:'output',type:'output',input:'extrude'}],output:'output'});
interface Sample{durationMs:number;mutationMs:number;vertices:number;triangles:number;meshChanged:boolean;computed:number;reused:number;frameBuilds:number;frameReuses:number;planParses:number;matched:boolean}
interface Config{samplesPerCurve:number;warmupCycles:number;sampleCycles:number;runLabel:string;buildSha:string}
interface Run{root:Node;source:SplineContainer;knot:Node;graph:SplineGeometryGraphRenderer;renderer:MeshRenderer;config:Config;clock:()=>number;clockName:string;index:number;alternate:boolean;rows:Record<GeometryProbeMode,Sample[]>}
@ccclass('CocosSplinesNativeGeometryRebuildProbe')
export class CocosSplinesNativeGeometryRebuildProbe extends Component{
    @property autoStart=true;
    @property({min:2,max:64,step:1}) samplesPerCurve=32;
    @property({min:1,max:30,step:1}) warmupCycles=5;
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
            geometryProbeStep(0,this.warmupCycles,this.sampleCycles);
            if(!Number.isInteger(this.samplesPerCurve)||this.samplesPerCurve<2||this.samplesPerCurve>64)throw Error('Samples Per Curve must be 2–64.');
            const config={samplesPerCurve:this.samplesPerCurve,warmupCycles:this.warmupCycles,sampleCycles:this.sampleCycles,
                runLabel:this.runLabel.slice(0,256),buildSha:this.buildSha.trim().toLowerCase().slice(0,64)};
            root=new Node('Geometry Rebuild QA (runtime only)');root.active=false;root.setParent(this.node);
            const sourceNode=new Node('QA source');sourceNode.setParent(root);
            const source=sourceNode.addComponent(SplineContainer);
            source.showGizmosAlways=false;
            let knot:Node|null=null;
            const positions=[[0,0,0],[4,1,1],[8,0,0],[12,-1,1],[16,0,0]];
            for(const [i,p] of positions.entries()){
                const node=new Node('Knot '+i);node.setParent(sourceNode);node.setPosition(new Vec3(p[0],p[1],p[2]));
                node.addComponent(SplineKnot).mode=TangentMode.AutoSmooth;
                if(i===2)knot=node;
            }
            const renderNode=new Node('QA mesh');renderNode.setParent(root);
            const renderer=renderNode.addComponent(MeshRenderer),graph=renderNode.addComponent(SplineGeometryGraphRenderer);
            graph.spline=source;graph.graphJson=GRAPH;graph.samplesPerCurve=config.samplesPerCurve;
            graph.rebuildOnChange=false;graph.runtimeChunking=false;graph.runtimeLod=false;graph.generateCollider=false;graph.showMeshGizmos=false;
            root.active=true;source.refresh();graph.rebuild();
            if(!renderer.mesh||!knot)throw Error('Fixture did not create a mesh.');
            // Exclude actual rendering workload. The renderer remains available to the graph.
            renderer.enabled=false;
            const high=typeof performance!=='undefined'&&typeof performance.now==='function';
            this.run={root,source,knot,graph,renderer,config,clock:high?()=>performance.now():()=>Date.now(),clockName:high?'performance.now':'Date.now',
                index:0,alternate:false,rows:{'stable-update':[],'warm-rebuild':[],'dirty-rebuild':[]}};
            return true;
        }catch(e){if(root){root.active=false;root.removeFromParent();root.destroy();}
            this.reportJson=JSON.stringify({schema:'cocos-splines-native-geometry-rebuild-v1',status:'blocked',reason:String(e).slice(0,512),nativeAcceptance:'NOT_CERTIFIED'});
            console.log('[CocosSplinesNativeGeometry] '+this.reportJson);return false;}
    }
    lateUpdate():void{
        const r=this.run;if(!r)return;
        try{
            if(!r.root.isValid||!r.root.activeInHierarchy||!r.graph.enabled||r.renderer.enabled||r.graph.rebuildOnChange)throw Error('Fixture state changed externally.');
            const step=geometryProbeStep(r.index,r.config.warmupCycles,r.config.sampleCycles);
            const before=r.graph.getPreparationTelemetry(),mesh=r.renderer.mesh;
            let mutationMs=0;
            if(step.mode==='dirty-rebuild'){
                const start=r.clock();r.alternate=!r.alternate;
                r.knot.setPosition(new Vec3(8,r.alternate?1.25:0,0));r.source.refresh();mutationMs=r.clock()-start;
            }
            const start=r.clock();
            if(step.mode==='stable-update'){
                r.graph.rebuildOnChange=true;
                try{r.graph.update();}finally{r.graph.rebuildOnChange=false;}
            }else r.graph.rebuild();
            const durationMs=r.clock()-start;
            const current=r.renderer.mesh,after=r.graph.getPreparationTelemetry(),metrics=r.graph.getGraphMetrics();
            if(!current||!Number.isFinite(durationMs)||durationMs<0||!Number.isFinite(mutationMs)||mutationMs<0)throw Error('Invalid mesh or clock sample.');
            const bundles=current.struct.vertexBundles,primitives=current.struct.primitives;
            if(!Array.isArray(bundles)||!bundles.length||!Array.isArray(primitives)||!primitives.length)throw Error('Mesh count metadata unavailable.');
            const vertices=bundles.reduce((sum,b)=>sum+b.view.count,0),triangles=primitives.reduce((sum,p)=>sum+p.indexView?.count/3,0);
            if(!Number.isSafeInteger(vertices)||vertices<1||!Number.isSafeInteger(triangles)||triangles<1)throw Error('Invalid generated mesh counts.');
            const row={durationMs,mutationMs,vertices,triangles,meshChanged:current!==mesh,computed:metrics.computed,reused:metrics.reused,
                frameBuilds:after.frameBuilds-before.frameBuilds,frameReuses:after.frameReuses-before.frameReuses,planParses:after.planParses-before.planParses};
            const matched=checkGeometryProbeSample(step.mode,row.meshChanged,row.computed,row.reused,row.frameBuilds,row.frameReuses,row.planParses);
            if(step.record)r.rows[step.mode].push({...row,matched});
            else if(!matched)throw Error('Warmup cache/mesh expectation failed: '+step.mode);
            r.index++;
            if(step.done)this.finish(GEOMETRY_PROBE_MODES.every(m=>r.rows[m].every(s=>s.matched))?'matched':'mismatch','');
        }catch(e){this.finish('blocked',String(e).slice(0,512));}
    }
    private finish(status:string,reason:string):void{
        const r=this.run;if(!r)return;this.run=null;
        let cleanupRequested=false;
        try{r.root.active=false;r.root.removeFromParent();r.root.destroy();cleanupRequested=true;}catch(_){/* deferred engine cleanup not attested */}
        const modes=GEOMETRY_PROBE_MODES.map(mode=>({mode,samples:r.rows[mode],timing:r.rows[mode].length?summarizeTimings(r.rows[mode].map(s=>s.durationMs)):null}));
        this.reportJson=JSON.stringify({schema:'cocos-splines-native-geometry-rebuild-v1',status,reason,config:r.config,clock:r.clockName,
            modes,cleanupRequested,nativeAcceptance:'NOT_CERTIFIED',scope:'synchronous graph call; excludes rendering and deferred cleanup'});
        console.log('[CocosSplinesNativeGeometry] '+this.reportJson);
    }
    public cancelProbe():void{this.finish('canceled','Probe canceled.');}
    onDisable():void{this.cancelProbe();}
    onDestroy():void{this.cancelProbe();}
}
