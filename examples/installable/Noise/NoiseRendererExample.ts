import {_decorator,CCBoolean,Camera,Color,Component,Material,Mesh,MeshRenderer,Node,Vec3,utils} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
import {SplineKnot,TangentMode} from 'db://cocos-splines/splines/Core/SplineKnot';
import {SplineNoise,SplineNoiseLayer} from 'db://cocos-splines/splines/Components/SplineNoise';
import {SplineRoad} from 'db://cocos-splines/splines/Components/SplineRoad';
import {SplineExtrude} from 'db://cocos-splines/splines/Components/SplineExtrude';
import {SplineMeshDeform,DeformAxis,DeformMode,DeformRepeatLayout,DeformUV} from 'db://cocos-splines/splines/Components/SplineMeshDeform';
import {SplineObjectBender,BenderLayout} from 'db://cocos-splines/splines/Components/SplineObjectBender';
import {SplineGeometryGraphRenderer} from 'db://cocos-splines/splines/Components/SplineGeometryGraphRenderer';
const {ccclass,property}=_decorator;
type Kind='Road'|'Extrude'|'Mesh Deform'|'Object Bender'|'Geometry Graph';
type Consumer=SplineRoad|SplineExtrude|SplineMeshDeform|SplineObjectBender|SplineGeometryGraphRenderer;
interface Preview {consumer:Consumer;outputs:MeshRenderer[]}

/** Ten independent renderers: left baseline, right same authored noise stack.
 * Runtime-only, no project asset writes, imported model or shared scene mutation. */
@ccclass('CocosSplinesNoiseRendererExampleV2')
export class CocosSplinesNoiseRendererExampleV2 extends Component {
    @property({type:CCBoolean,tooltip:'Use a closed loop instead of the open path. Set before Play.'})
    closedLoop=false;
    @property({type:CCBoolean,tooltip:'Show only the middle half of each route. Set before Play.'})
    cropRange=false;
    @property({type:CCBoolean,tooltip:'Use fixed-length tiles with a clipped last tile in Mesh Deform.'})
    physicalRepeat=true;
    @property({type:CCBoolean,tooltip:'Create an overhead camera. Disable competing scene cameras.'})
    createCamera=true;
    private root:Node|null=null;
    private sourceMesh:Mesh|null=null;
    private materials:Material[]=[];
    private previews:Preview[]=[];
    private error='';
    public get lastError():string{return this.error;}
    public get rendererCount():number{return this.previews.length;}

    private child(parent:Node,name:string,position=new Vec3()):Node{
        const node=new Node(name);node.setParent(parent);node.setPosition(position);return node;
    }
    private material(color:Color):Material{
        const material=new Material();this.materials.push(material);
        material.initialize({effectName:'builtin-unlit'});material.setProperty('mainColor',color);return material;
    }
    private stripMesh():Mesh{
        // Readable subdivided strip, 2 longitudinal world units, authored UV0.
        const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[];
        const sections=24;
        for(let i=0;i<=sections;i++){
            const t=i/sections;
            for(const x of [-.35,.35]){
                positions.push(x,0,2*t);normals.push(0,1,0);uvs.push(x>0?1:0,t);
            }
            if(i<sections){const k=i*2;indices.push(k,k+2,k+1,k+1,k+2,k+3);}
        }
        const mesh=utils.createMesh({positions,normals,uvs,indices});
        mesh.allowDataAccess=true;return mesh;
    }
    private path(parent:Node):SplineContainer{
        const spline=this.child(parent,'Source spline').addComponent(SplineContainer);
        const points=this.closedLoop?
            [new Vec3(0,0,-4),new Vec3(4,0,0),new Vec3(0,0,4),new Vec3(-4,0,0)]:
            [new Vec3(-1,0,-5),new Vec3(1,.25,-2),new Vec3(-1,.4,2),new Vec3(1,0,5)];
        spline.closed=this.closedLoop;
        for(const [i,point] of points.entries()){
            const knot=this.child(spline.node,'Knot '+(i+1),point).addComponent(SplineKnot);
            knot.mode=TangentMode.AutoSmooth;
        }
        spline.refresh();return spline;
    }
    private field(node:Node,spline:SplineContainer):void{
        const noise=node.addComponent(SplineNoise);noise.spline=spline;noise.seed=42;
        const broad=new SplineNoiseLayer();broad.frequency=3;broad.octaves=2;broad.persistence=.5;
        broad.amplitude=new Vec3(.65,.18,0);broad.fadeEnds=.15;
        const detail=new SplineNoiseLayer();detail.frequency=7;detail.octaves=1;detail.seed=17;
        detail.amplitude=new Vec3(.18,.08,.05);detail.fadeEnds=.15;
        noise.layers=[broad,detail];noise.gizmoSamples=128;noise.showGizmos=false;
    }
    private buildPairCell(parent:Node,kind:Kind,noisy:boolean,material:Material):void{
        const spline=this.path(parent);
        const node=this.child(parent,kind+(noisy?' — Noise Layers':' — Baseline'));
        if(noisy)this.field(node,spline);
        const begin=this.cropRange?.25:0,end=this.cropRange?.75:1;
        const outputs:MeshRenderer[]=[];
        let consumer:Consumer;
        if(kind==='Object Bender'){
            // Bender root is a sibling of the spline, never an ancestor of knots.
            for(let i=0;i<2;i++){
                const part=this.child(node,'Readable strip '+(i+1),new Vec3(0,0,i*2));
                const renderer=part.addComponent(MeshRenderer);renderer.mesh=this.sourceMesh;
                renderer.setSharedMaterial(material,0);outputs.push(renderer);
            }
            const b=node.addComponent(SplineObjectBender);
            b.spline=spline;b.useNoiseLayers=noisy;b.layout=BenderLayout.KeepHierarchy;
            b.axis=DeformAxis.Z;b.startProgress=begin;b.endProgress=end;b.rebuildOnChange=true;
            consumer=b;
        }else{
            const renderer=node.addComponent(MeshRenderer);renderer.setSharedMaterial(material,0);outputs.push(renderer);
            if(kind==='Road'){
                const road=node.addComponent(SplineRoad);road.spline=spline;road.useNoiseLayers=noisy;
                road.width=.9;road.shoulderWidth=.12;road.curbWidth=0;road.thickness=.06;
                road.samplesPerCurve=64;road.startProgress=begin;road.endProgress=end;road.roadMaterial=material;
                consumer=road;
            }else if(kind==='Extrude'){
                const tube=node.addComponent(SplineExtrude);tube.spline=spline;tube.useNoiseLayers=noisy;
                tube.radius=.28;tube.endRadius=-1;tube.sides=16;tube.segmentsPerCurve=64;
                tube.startProgress=begin;tube.endProgress=end;tube.material=material;
                consumer=tube;
            }else if(kind==='Mesh Deform'){
                const deform=node.addComponent(SplineMeshDeform);deform.spline=spline;deform.useNoiseLayers=noisy;
                deform.sourceMesh=this.sourceMesh;deform.axis=DeformAxis.Z;deform.mode=DeformMode.Repeat;
                deform.repeatLayout=this.physicalRepeat?DeformRepeatLayout.SourceLength:DeformRepeatLayout.Count;
                deform.repeatCount=6;deform.tileLength=2;deform.uvMode=DeformUV.KeepOriginal;
                deform.startProgress=begin;deform.endProgress=end;deform.material=material;
                consumer=deform;
            }else{
                const graph=node.addComponent(SplineGeometryGraphRenderer);graph.spline=spline;graph.material=material;
                graph.samplesPerCurve=64;
                const nodes:Array<Record<string,unknown>>=[{id:'source',type:'spline'},
                    {id:'noise',type:'noise',input:'source',noiseMode:noisy?1:0}];
                // Clip AFTER noise: Graph crop is on the processed arc. In
                // contrast, traditional renderers crop source progress first.
                if(this.cropRange)nodes.push({id:'crop',type:'clip',input:'noise',clipStart:begin,clipEnd:end});
                nodes.push({id:'tube',type:'tube',input:this.cropRange?'crop':'noise',radius:.28,radialSegments:16,uvMetersPerRepeat:2,capEnds:true},
                    {id:'output',type:'output',input:'tube'});
                graph.graphJson=JSON.stringify({version:1,nodes,output:'output'});
                consumer=graph;
            }
        }
        this.previews.push({consumer,outputs});
    }
    start():void{
        if(EDITOR_NOT_IN_PREVIEW||this.root)return;
        this.error='';
        try{
            const root=new Node('Noise Renderer Comparison (runtime)');root.active=false;this.root=root;root.setParent(this.node);
            this.sourceMesh=this.stripMesh();
            const baseline=this.material(new Color(140,150,165)),noisy=this.material(new Color(55,206,250));
            const kinds:Kind[]=['Road','Extrude','Mesh Deform','Object Bender','Geometry Graph'];
            for(const [i,kind] of kinds.entries()){
                this.buildPairCell(this.child(root,kind+' / baseline',new Vec3(-7,0,14*i)),kind,false,baseline);
                this.buildPairCell(this.child(root,kind+' / noise',new Vec3(7,0,14*i)),kind,true,noisy);
            }
            if(this.createCamera){
                const camera=this.child(root,'Noise Comparison Camera',new Vec3(0,110,28));
                camera.setRotationFromEuler(-90,0,0);
                const c=camera.addComponent(Camera);c.near=.1;c.far=500;
            }
            // All configuration is complete before component onEnable.
            root.active=true;
            for(const preview of this.previews){
                // Native onEnable normally generates every mesh. The explicit
                // retry also supports deferred initialization, then verifies
                // Object Bender did not silently keep its source meshes.
                if(preview.outputs.some(out=>!out.mesh||out.mesh===this.sourceMesh))preview.consumer.rebuild();
                if(preview.outputs.some(out=>!out.mesh||out.mesh===this.sourceMesh))
                    throw Error('No generated mesh: '+preview.consumer.node.name);
            }
            console.log('[Noise Renderer Example] '+this.previews.length+' renderers ready.');
        }catch(error){
            this.error=String(error);console.warn('[Noise Renderer Example] '+this.error);this.dispose();
        }
    }
    private dispose():void{
        // Restore Bender's source mesh references before releasing the shared
        // readable fixture asset. Other renderers own their generated meshes.
        for(const preview of this.previews){
            if(preview.consumer instanceof SplineObjectBender)preview.consumer.restore();
        }
        if(this.root){this.root.active=false;this.root.removeFromParent();this.root.destroy();}
        this.root=null;this.previews=[];
        this.sourceMesh?.destroy();this.sourceMesh=null;
        for(const material of this.materials)material.destroy();
        this.materials=[];
    }
    onDisable():void{this.dispose();}
    onDestroy():void{this.dispose();}
}
