import {_decorator,Component,Node,Vec3,MeshRenderer,Mesh,MeshCollider,gfx} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineGeometryGraphRenderer} from 'db://cocos-splines/splines/Components/SplineGeometryGraphRenderer';
import {ROLL_LOD_STEPS,probeCounts,sameProbeCounts,sameProbeMesh,retainedUvPositions,closedProbeSeam,matchesRollLodStep,
    type ProbeMesh,type ProbeCounts,type RollLodObservation} from './NativeRollLodProbeMath';
const {ccclass,property}=_decorator;
interface Run{
    root:Node;graph:SplineGeometryGraphRenderer;renderer:MeshRenderer;collider:MeshCollider;target:Node;
    initialCollider:Mesh;initialColliderCounts:ProbeCounts;full:ProbeMesh;fullBake:string;
    expected:ProbeCounts[];rings:number[];bands:number;closed:boolean;buildSha:string;runLabel:string;
    index:number;rows:Array<RollLodObservation&{distance:number;matched:boolean}>;
}
function identity(node:Node):void{
    const m=node.worldMatrix,values=[m.m00,m.m01,m.m02,m.m03,m.m04,m.m05,m.m06,m.m07,m.m08,m.m09,m.m10,m.m11,m.m12,m.m13,m.m14,m.m15];
    if(values.some((v,i)=>!Number.isFinite(v)||Math.abs(v-(i%5===0?1:0))>1e-6))throw Error('Use an identity world-transform host.');
}
function streams(mesh:Mesh|null):ProbeMesh{
    if(!mesh||mesh.struct.primitives.length!==1)throw Error('Expected one generated visual mesh primitive.');
    const p=mesh.readAttribute(0,gfx.AttributeName.ATTR_POSITION),n=mesh.readAttribute(0,gfx.AttributeName.ATTR_NORMAL),
        uv=mesh.readAttribute(0,gfx.AttributeName.ATTR_TEX_COORD),indices=mesh.readIndices(0);
    if(!p||!n||!uv||!indices)throw Error('Native CPU mesh data unavailable on this backend.');
    const result={positions:Array.from(p),normals:Array.from(n),uvs:Array.from(uv),indices:Array.from(indices)};
    probeCounts(result);return result;
}
function colliderCounts(mesh:Mesh|null):ProbeCounts{
    const bundles=mesh?.struct.vertexBundles;
    if(!mesh||mesh.struct.primitives.length!==1||!bundles||bundles.length!==1)throw Error('Missing collider mesh metadata.');
    const vertices=bundles[0].view.count,indices=mesh.struct.primitives[0].indexView?.count;
    if(!Number.isSafeInteger(vertices)||vertices<3||!Number.isSafeInteger(indices)||indices!<3||indices!%3!==0)
        throw Error('Invalid collider metadata.');
    return {vertices,indices:indices!,triangles:indices!/3};
}
@ccclass('CocosSplinesNativeRollLodProbe')
export class CocosSplinesNativeRollLodProbe extends Component{
    @property autoStart=true;
    @property({tooltip:'Off: open thin Ribbon; on: closed rectangular Extrude.'}) closedLoop=false;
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
            identity(this.node);
            root=new Node('Roll LOD QA (runtime only)');root.active=false;root.setParent(this.node);
            const sourceNode=new Node('Source');sourceNode.setParent(root);
            const source=sourceNode.addComponent(SplineContainer);source.showGizmosAlways=false;
            const closed=this.closedLoop;
            const points=closed?[new Vec3(0,0,0),new Vec3(5,0,5),new Vec3(10,0,0),new Vec3(5,0,-5)]:
                [0,4,8,12,16].map(x=>new Vec3(x,0,0));
            for(const [i,p] of points.entries()){
                const knot=new Node('Knot '+i);knot.setParent(sourceNode);knot.setPosition(p);knot.addComponent(SplineKnot).mode=TangentMode.AutoSmooth;
            }
            source.closed=closed;
            const target=new Node('Dedicated Observer');target.setParent(root);target.setPosition(new Vec3(0,0,0));
            const node=new Node('Renderer');node.setParent(root);
            const renderer=node.addComponent(MeshRenderer);
            const collider=node.addComponent(MeshCollider);collider.convex=false;collider.center=new Vec3();
            const graph=node.addComponent(SplineGeometryGraphRenderer);
            graph.spline=source;graph.useGraphAsset=false;
            graph.graphJson=JSON.stringify({version:1,output:'output',nodes:[
                {id:'source',type:'spline'},
                {id:'roll',type:'transform',input:'source',frameTwist:closed?360:720,frameRollSampling:1},
                closed?{id:'surface',type:'extrude',input:'roll',width:1.4,height:.65,profileShape:0,capEnds:false}:
                    {id:'surface',type:'ribbon',input:'roll',width:1.4,thickness:0,capEnds:false},
                {id:'output',type:'output',input:'surface'}]});
            graph.samplesPerCurve=64;graph.rebuildOnChange=false;graph.runtimeChunking=false;
            graph.runtimeLod=true;graph.lodTarget=target;graph.lodNearDistance=10;graph.lodFarDistance=40;
            graph.generateCollider=true;graph.colliderTarget=collider;
            root.active=true;source.refresh();graph.rebuild();
            const full=streams(renderer.mesh),profile=graph.profileRollLod(),bake=graph.snapshotGeometryForBake();
            const expected=profile.geometry.map(l=>l.outputs[0]),rings=[profile.levels[0].generators[0].inputRings,
                ...profile.levels.map(l=>l.generators[0].outputRings)];
            const initialCollider=graph.getGeneratedColliderMesh();
            if(!initialCollider||collider.mesh!==initialCollider||graph.getRenderedLodLevel()!==0||!sameProbeCounts(probeCounts(full),expected[0]))
                throw Error('Initial LOD0 visual/collider mismatch.');
            const initialColliderCounts=colliderCounts(initialCollider);
            if(initialColliderCounts.triangles>expected[0].triangles)throw Error('Collider exceeds full geometry.');
            const bands=bake.outputs[0].geometry.bands;
            if(closed&&closedProbeSeam(full,rings[0],bands)>1e-6)throw Error('Initial closed seam mismatch.');
            this.run={root,graph,renderer,collider,target,initialCollider,initialColliderCounts,full,fullBake:JSON.stringify(bake),
                expected,rings,bands,closed,buildSha:this.buildSha.trim().toLowerCase().slice(0,64),runLabel:this.runLabel.slice(0,256),index:0,rows:[]};
            return true;
        }catch(e){
            if(root){root.active=false;root.removeFromParent();root.destroy();}
            this.emit({status:'blocked',reason:String(e).slice(0,512),closed:this.closedLoop,buildSha:this.buildSha.trim().toLowerCase().slice(0,64)});
            return false;
        }
    }
    lateUpdate():void{
        const r=this.run;if(!r)return;
        try{
            identity(this.node);
            if(!r.root.isValid||!r.root.activeInHierarchy||!r.graph.enabled||r.graph.rebuildOnChange||
               r.graph.runtimeChunking||!r.graph.runtimeLod||r.graph.lodTarget!==r.target||!r.graph.generateCollider||
               r.graph.colliderTarget!==r.collider||r.graph.lodNearDistance!==10||r.graph.lodFarDistance!==40)
                throw Error('Fixture changed externally.');
            const step=ROLL_LOD_STEPS[r.index],from=r.graph.getRenderedLodLevel(),before=r.renderer.mesh,prep=r.graph.getPreparationTelemetry();
            r.target.setPosition(new Vec3(0,step.distance,0));
            r.graph.rebuildOnChange=true;try{r.graph.update();}finally{r.graph.rebuildOnChange=false;}
            const frameBuilds=r.graph.getPreparationTelemetry().frameBuilds-prep.frameBuilds;
            const actual=streams(r.renderer.mesh),to=r.graph.getRenderedLodLevel();
            const row:RollLodObservation={from,to,counts:probeCounts(actual),meshReused:before===r.renderer.mesh,
                colliderReused:r.graph.getGeneratedColliderMesh()===r.initialCollider&&r.collider.mesh===r.initialCollider&&
                    sameProbeCounts(colliderCounts(r.collider.mesh),r.initialColliderCounts),
                fullBakeUnchanged:JSON.stringify(r.graph.snapshotGeometryForBake())===r.fullBake,
                retainedUv:retainedUvPositions(r.full,actual),fullRestored:sameProbeMesh(r.full,actual),
                seamError:r.closed?closedProbeSeam(actual,r.rings[step.to],r.bands):0,frameBuilds};
            const matched=matchesRollLodStep(r.index,row,r.expected[step.to]);
            r.rows.push({...row,distance:step.distance,matched});r.index++;
            if(!matched){this.finish('mismatch','Observation failed at step '+r.index);return;}
            if(r.index===ROLL_LOD_STEPS.length)this.finish('matched','');
        }catch(e){this.finish('blocked',String(e).slice(0,512));}
    }
    private emit(report:object):void{
        this.reportJson=JSON.stringify({schema:'cocos-splines-native-roll-lod-v1',...report,
            nativeAcceptance:'NOT_CERTIFIED',scope:'synchronous runtime update and CPU mesh readback; no GPU or physics contact certification'});
        console.log('[CocosSplinesNativeRollLod] '+this.reportJson);
    }
    private finish(status:string,reason:string):void{
        const r=this.run;if(!r)return;this.run=null;
        let cleanupRequested=false,colliderReleased=false;
        try{r.root.active=false;colliderReleased=r.graph.getGeneratedColliderMesh()===null&&r.collider.mesh===null;
            r.root.removeFromParent();r.root.destroy();cleanupRequested=true;}catch(_){}
        this.emit({status,reason,buildSha:r.buildSha,runLabel:r.runLabel,closed:r.closed,expected:r.expected,rings:r.rings,
            initialColliderCounts:r.initialColliderCounts,rows:r.rows,cleanupRequested,colliderReleased});
    }
    public cancelProbe():void{this.finish('canceled','Probe canceled.');}
    onDisable():void{this.cancelProbe();}
    onDestroy():void{this.cancelProbe();}
}
