import {_decorator,Component,Node,Vec3,MeshRenderer,Mesh,MeshCollider} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineGeometryGraphRenderer} from 'db://cocos-splines/splines/Components/SplineGeometryGraphRenderer';
import {summarizeTimings} from './NativeFrameWindow';
import {LOD_CHUNK_STEPS,lodChunkProbeStep,checkLodChunkObservation,type LodChunkObservation} from './NativeLodChunkProbeMath';
const {ccclass,property}=_decorator;
const GRAPH=JSON.stringify({version:1,nodes:[{id:'source',type:'spline'},{id:'ribbon',type:'ribbon',input:'source',width:2,uvMetersPerRepeat:4},{id:'output',type:'output',input:'ribbon'}],output:'output'});
interface Config{chunked:boolean;collider:boolean;warmupCycles:number;sampleCycles:number;buildSha:string;runLabel:string;samplesPerCurve:number;chunkTriangles:number}
interface Row extends LodChunkObservation{durationMs:number;matched:boolean}
interface Run{root:Node;graph:SplineGeometryGraphRenderer;renderer:MeshRenderer;target:Node;collider:MeshCollider|null;config:Config;clock:()=>number;clockName:string;index:number;fullTriangles:number;rows:Row[][]}
function counts(mesh:Mesh){
    const bundles=mesh.struct.vertexBundles,primitives=mesh.struct.primitives;
    if(!Array.isArray(bundles)||!bundles.length||!Array.isArray(primitives)||!primitives.length)throw Error('Mesh metadata unavailable.');
    const vertices=bundles.reduce((sum,b)=>sum+b.view.count,0),triangles=primitives.reduce((sum,p)=>sum+p.indexView?.count/3,0);
    if(!Number.isSafeInteger(vertices)||vertices<1||!Number.isSafeInteger(triangles)||triangles<1)throw Error('Invalid mesh counts.');
    return {vertices,triangles};
}
function meshes(graph:SplineGeometryGraphRenderer,renderer:MeshRenderer,chunked:boolean):Mesh[]{
    const chunks=graph.getRenderedChunkMeshes();
    if(chunked){if(renderer.mesh||!chunks.length)throw Error('Unexpected chunk binding.');return chunks;}
    if(!renderer.mesh||chunks.length)throw Error('Unexpected single mesh binding.');
    return [renderer.mesh];
}
function assertIdentity(node:Node){
    const m=node.worldMatrix,values=[m.m00,m.m01,m.m02,m.m03,m.m04,m.m05,m.m06,m.m07,m.m08,m.m09,m.m10,m.m11,m.m12,m.m13,m.m14,m.m15];
    if(values.some((v,i)=>!Number.isFinite(v)||Math.abs(v-(i%5===0?1:0))>1e-6))throw Error('Use an identity world-transform host.');
}
@ccclass('CocosSplinesNativeLodChunkProbe')
export class CocosSplinesNativeLodChunkProbe extends Component{
    @property autoStart=true;
    @property chunked=true;
    @property withCollider=false;
    @property({min:1,max:10,step:1}) warmupCycles=3;
    @property({min:3,max:60,step:1}) sampleCycles=15;
    @property buildSha='';
    @property runLabel='local';
    private run:Run|null=null;
    private reportJson='';
    get lastReportJson():string{return this.reportJson;}
    start():void{if(this.autoStart)this.startProbe();}
    public startProbe():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.run)return false;
        this.reportJson='';let root:Node|null=null;
        try{
            assertIdentity(this.node);lodChunkProbeStep(0,this.warmupCycles,this.sampleCycles);
            const config:Config={chunked:this.chunked,collider:this.withCollider,warmupCycles:this.warmupCycles,sampleCycles:this.sampleCycles,
                buildSha:this.buildSha.trim().toLowerCase().slice(0,64),runLabel:this.runLabel.slice(0,256),samplesPerCurve:64,chunkTriangles:256};
            root=new Node('LOD Chunk QA (runtime only)');root.active=false;root.setParent(this.node);
            const sourceNode=new Node('Source');sourceNode.setParent(root);const source=sourceNode.addComponent(SplineContainer);source.showGizmosAlways=false;
            for(let i=0;i<5;i++){const knot=new Node('Knot '+i);knot.setParent(sourceNode);knot.setPosition(new Vec3(i*4,0,0));knot.addComponent(SplineKnot).mode=TangentMode.AutoSmooth;}
            const target=new Node('Observer');target.setParent(root);target.setPosition(new Vec3(8,5,0));
            const node=new Node('Renderer');node.setParent(root);const renderer=node.addComponent(MeshRenderer);renderer.enabled=false;
            const collider=config.collider?node.addComponent(MeshCollider):null;
            if(collider){collider.convex=false;collider.center=new Vec3(0,0,0);}
            const graph=node.addComponent(SplineGeometryGraphRenderer);
            graph.spline=source;graph.graphJson=GRAPH;graph.samplesPerCurve=config.samplesPerCurve;graph.rebuildOnChange=false;
            graph.runtimeChunking=config.chunked;graph.chunkTriangles=config.chunkTriangles;graph.runtimeLod=true;graph.lodTarget=target;
            graph.lodNearDistance=20;graph.lodFarDistance=60;graph.generateCollider=config.collider;graph.colliderTarget=collider;graph.showMeshGizmos=false;
            root.active=true;source.refresh();graph.rebuild();
            const full=meshes(graph,renderer,config.chunked),fullTriangles=full.reduce((sum,m)=>sum+counts(m).triangles,0);
            if(graph.getRenderedLodLevel()!==0||fullTriangles!==512||config.chunked&&full.length<2||config.collider&&(!collider?.mesh||collider.mesh!==graph.getGeneratedColliderMesh()||counts(collider.mesh).triangles!==fullTriangles))throw Error('Initial LOD0 fixture geometry/collider mismatch.');
            const high=typeof performance!=='undefined'&&typeof performance.now==='function';
            this.run={root,graph,renderer,target,collider,config,clock:high?()=>performance.now():()=>Date.now(),clockName:high?'performance.now':'Date.now',index:0,fullTriangles,rows:LOD_CHUNK_STEPS.map(()=>[])};
            return true;
        }catch(e){if(root){root.active=false;root.removeFromParent();root.destroy();}
            this.reportJson=JSON.stringify({schema:'cocos-splines-native-lod-chunk-v1',status:'blocked',reason:String(e).slice(0,512),nativeAcceptance:'NOT_CERTIFIED'});
            console.log('[CocosSplinesNativeLodChunk] '+this.reportJson);return false;}
    }
    lateUpdate():void{
        const r=this.run;if(!r)return;
        try{
            assertIdentity(this.node);
            if(!r.root.isValid||!r.root.activeInHierarchy||!r.graph.enabled||r.renderer.enabled||r.graph.rebuildOnChange||
                r.graph.runtimeChunking!==r.config.chunked||r.graph.generateCollider!==r.config.collider||!r.graph.runtimeLod||r.graph.lodTarget!==r.target)throw Error('Fixture changed externally.');
            const step=lodChunkProbeStep(r.index,r.config.warmupCycles,r.config.sampleCycles),from=r.graph.getRenderedLodLevel();
            const before=meshes(r.graph,r.renderer,r.config.chunked),priorCollider=r.graph.getGeneratedColliderMesh(),prep=r.graph.getPreparationTelemetry();
            r.target.setPosition(new Vec3(8,step.distance,0));
            const start=r.clock();
            if(step.from!==step.to){r.graph.rebuildOnChange=true;try{r.graph.update();}finally{r.graph.rebuildOnChange=false;}}
            else r.graph.rebuild();
            const durationMs=r.clock()-start;
            if(!Number.isFinite(durationMs)||durationMs<0)throw Error('Invalid clock sample.');
            const after=meshes(r.graph,r.renderer,r.config.chunked),data=after.map(counts),nextCollider=r.graph.getGeneratedColliderMesh(),telemetry=r.graph.getPreparationTelemetry();
            if(r.collider&&r.collider.mesh!==nextCollider)throw Error('Collider binding changed externally.');
            const row:LodChunkObservation={from,to:r.graph.getRenderedLodLevel(),expectedFrom:step.from,expectedTo:step.to,meshCount:after.length,
                triangles:data.reduce((s,v)=>s+v.triangles,0),vertices:data.reduce((s,v)=>s+v.vertices,0),priorMeshCount:before.length,
                reusedMeshes:after.filter(m=>before.includes(m)).length,maxMeshTriangles:Math.max(...data.map(v=>v.triangles)),
                colliderTriangles:nextCollider?counts(nextCollider).triangles:0,colliderReused:!!priorCollider&&priorCollider===nextCollider,
                frameBuilds:telemetry.frameBuilds-prep.frameBuilds,frameReuses:telemetry.frameReuses-prep.frameReuses,planParses:telemetry.planParses-prep.planParses};
            const matched=checkLodChunkObservation(row,r.config.chunked,r.config.collider,r.fullTriangles,r.config.chunkTriangles);
            if(step.record)r.rows[step.step].push({...row,durationMs,matched});
            else if(!matched)throw Error('Warmup LOD/chunk expectation failed at step '+step.step);
            r.index++;
            if(step.done)this.finish(r.rows.every(rows=>rows.every(s=>s.matched))?'matched':'mismatch','');
        }catch(e){this.finish('blocked',String(e).slice(0,512));}
    }
    private finish(status:string,reason:string):void{
        const r=this.run;if(!r)return;this.run=null;
        let cleanupRequested=false,bindingsReleased=false;
        try{r.root.active=false;bindingsReleased=r.graph.getRenderedChunkMeshes().length===0&&r.graph.getGeneratedColliderMesh()===null&&(!r.collider||r.collider.mesh===null);
            r.root.removeFromParent();r.root.destroy();cleanupRequested=true;}catch(_){}
        const steps=LOD_CHUNK_STEPS.map((step,i)=>({...step,samples:r.rows[i],timing:r.rows[i].length?summarizeTimings(r.rows[i].map(s=>s.durationMs)):null}));
        this.reportJson=JSON.stringify({schema:'cocos-splines-native-lod-chunk-v1',status,reason,config:r.config,clock:r.clockName,fullTriangles:r.fullTriangles,steps,cleanupRequested,bindingsReleased,nativeAcceptance:'NOT_CERTIFIED',scope:'synchronous runtime graph update/rebuild; rendering disabled; deferred cleanup not measured'});
        console.log('[CocosSplinesNativeLodChunk] '+this.reportJson);
    }
    public cancelProbe():void{this.finish('canceled','Probe canceled.');}
    onDisable():void{this.cancelProbe();}
    onDestroy():void{this.cancelProbe();}
}
