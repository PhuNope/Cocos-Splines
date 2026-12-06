import { _decorator, CCBoolean, Component, MeshRenderer, Mesh, Material, Vec3, Mat4, Color, gfx, utils, Enum } from 'cc';
import { EDITOR_NOT_IN_PREVIEW } from 'cc/env';
import { SplineContainer } from '../Core/SplineContainer';
import { createWorldFrameField, displaceNoiseWorldFrames, createSampledWorldArc } from '../Core/SplineWorldFrames';
import { SplineNoise } from './SplineNoise';
import { captureNoiseField, hasNoiseDisplacement, NoiseField } from '../Core/SplineNoiseMath';
import { SplinePositionMode, toNormalizedRange } from '../Core/SplinePosition';
Enum(SplinePositionMode);
import { deformMesh, MeshGeometry, Frame, MeshAxis, UVMode } from '../Core/SplineMeshDeformMath';
import { readPositionTriples, readUVPairs, resolveAttributeFormatName, findStoredAttributeFormat, readNormalTriples, VertexFormat } from '../Core/SplineMeshRead';
import { buildMeshGizmoLines, MeshGizmoLines } from '../Core/SplineMeshGizmos';
import { registerGizmos } from 'db://cocos-gizmos/RegisterGizmos';
import { SplineMeshDeformGizmos } from '../Editor/SplineMeshDrawers';
const {ccclass,property,menu,executeInEditMode,requireComponent}=_decorator;
/** Cocos readAttribute() returns raw Uint16 bits for half-float formats. */
export { decodeHalfFloat } from '../Core/SplineMeshRead';
export enum DeformAxis { X=0,Y=1,Z=2 }
export enum DeformMode { Stretch=0,Repeat=1 }
export enum DeformUV { KeepOriginal=0,ContinuousRepeat=1,Distance=2 }
export enum DeformRepeatLayout { Count=0, SourceLength=1 }
Enum(DeformAxis);Enum(DeformMode);Enum(DeformUV);Enum(DeformRepeatLayout);
/** Deforms a READABLE imported mesh along a spline. Does not edit source mesh.
 * Designed for ropes, pipes, chains, vines and strips (non-skinned single submesh).
 * Mesh must have sufficient longitudinal subdivisions for curved bends.
 */
@ccclass('Splines.SplineMeshDeform')
@registerGizmos(SplineMeshDeformGizmos)
@menu('Splines/Spline Mesh Deform')
@executeInEditMode(true)
@requireComponent(MeshRenderer)
export class SplineMeshDeform extends Component {
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    @property({type:CCBoolean,tooltip:'Use Spline Noise Layers on this Mesh Deform Node. Visual geometry only.'}) useNoiseLayers=false;
    @property({type:Mesh,tooltip:'Readable mesh asset, e.g. subdivided rope segment. Enable Allow Data Access in its import settings.'}) sourceMesh:Mesh|null=null;
    @property({type:Material,tooltip:'Optional material; use tiled rope texture material here.'}) material:Material|null=null;
    @property({type:Enum(DeformAxis),tooltip:'Longitudinal axis of the source mesh; Z is default.'}) axis:DeformAxis=DeformAxis.Z;
    @property({type:Enum(DeformMode),tooltip:'Stretch deforms one source mesh; Repeat duplicates the source mesh along the curve.'}) mode:DeformMode=DeformMode.Stretch;
    @property({type:Enum(DeformRepeatLayout),tooltip:'Count: legacy stretched sections.'})
    repeatLayout:DeformRepeatLayout=DeformRepeatLayout.Count;
    @property({min:1,max:256,step:1,tooltip:'Legacy Count mode: number of sections, each stretched to its route portion.'}) repeatCount=8;
    @property({min:0,tooltip:'Source Length mode: world length per tile.'})
    tileLength=0;
    @property({tooltip:'Reverse triangle front faces AND normals for meshes with opposite winding.'}) flipFaces=false;
    @property({min:0.001,tooltip:'Cross-sectional width multiplier.'}) widthScale=1;
    @property({min:0.001,tooltip:'Cross-sectional height multiplier.'}) heightScale=1;
    @property({range:[0,1,0.001],slide:true}) startProgress=0;
    @property({range:[0,1,0.001],slide:true}) endProgress=1;
    @property({type:Enum(SplinePositionMode),tooltip:'Normalized Distance (legacy), Distance in local units, or geometric Spline t.'})
    rangeMode:SplinePositionMode=SplinePositionMode.NormalizedDistance;
    @property({min:0,tooltip:'Start distance when Range Mode = Distance.'}) startDistance=0;
    @property({min:0,tooltip:'End distance when Range Mode = Distance. The interval is clamped to current spline length.'}) endDistance=10;
    @property({type:Enum(DeformUV),tooltip:'Keep original mesh UV, continuous source UV across repeat segments, or path distance in V.'}) uvMode:DeformUV=DeformUV.Distance;
    @property({min:0.001,tooltip:'UV V cycles per world unit (Distance mode only). Shader/material is external to this library.'}) uvTilesPerUnit=1;
    @property({tooltip:'Auto regenerate when curve or inspector properties change.'}) rebuildOnChange=true;
    @property({tooltip:'Draw a bounded preview wireframe when this mesh component is selected.'}) showMeshGizmos=true;
    @property({min:24,max:1200,step:1,tooltip:'Maximum preview edges. High values can slow down Scene Editor.'}) gizmoEdgeLimit=240;
    private _generated:Mesh|null=null;
    private _meshGizmo:MeshGizmoLines|null=null;
    /** Read-only preview cache for the Editor drawer. */
    public getMeshGizmoGeometry():MeshGizmoLines|null{return this._meshGizmo;}
    private _revision='';
    private _failedSignature='';
    private _fallback:Material|null=null;
    // Assigned asset is shared. Never use getMaterialInstance() or renderer.material.
    // Track only explicit component bindings so users can also assign a Material
    // directly to MeshRenderer when this component's Material slot is empty.
    private _boundMaterial:Material|null=null;
    private syncMaterial(renderer:MeshRenderer|null):void{
        if(!renderer)return;
        const selected=this.material;
        const current=renderer.getSharedMaterial(0);
        if(selected){
            if(current!==selected)renderer.setSharedMaterial(selected,0);
            this._boundMaterial=selected;
        }else{
            // Respect manual MeshRenderer materials, but release a previous
            // component Material when its Inspector field is cleared.
            if(!current || (this._boundMaterial!==null && current===this._boundMaterial)){
                if(!this._fallback){
                    this._fallback=new Material();
                    this._fallback.initialize({effectName:'builtin-unlit'});
                }
                
                if(current!==this._fallback)renderer.setSharedMaterial(this._fallback,0);
            }
            this._boundMaterial=null;
        }
    }
    private source():SplineContainer|null{return this.spline||this.getComponent(SplineContainer)||this.node.parent?.getComponent(SplineContainer)||null;}
    private noiseField():NoiseField|null{
        if(!this.useNoiseLayers)return null;
        const noise=this.getComponent(SplineNoise);
        if(!noise||noise.node!==this.node||noise.node.isValid===false)
            throw Error('Spline Mesh Deform requires Spline Noise Layers on the Mesh Deform Node.');
        return captureNoiseField(noise);
    }
    // Invalid settings are also observable. The normal rebuild catch handles
    // these without throwing from update or destroying the previous mesh.
    private noiseSignature():unknown{
        try{return this.noiseField();}
        catch{
            const n=this.getComponent(SplineNoise);
            return ['invalid noise',n?.enabled,n?.seed,n?.layers,n?.node===this.node,n?.node?.isValid];
        }
    }
    private signature():string{
        const s=this.source();
        const m=(a:any)=>a?[a.m00,a.m01,a.m02,a.m04,a.m05,a.m06,a.m08,a.m09,a.m10,a.m12,a.m13,a.m14]:[];
        return JSON.stringify([s?.getRevision(),m(s?.node.worldMatrix),m(this.node.worldMatrix),this.sourceMesh?.uuid,this.sourceMesh?.data?.byteLength,this.useNoiseLayers,this.noiseSignature(),this.axis,this.mode,this.repeatLayout,this.repeatCount,this.tileLength,this.flipFaces,this.widthScale,this.heightScale,this.startProgress,this.endProgress,this.rangeMode,this.startDistance,this.endDistance,this.uvMode,this.uvTilesPerUnit,this.gizmoEdgeLimit]);
    }
    onEnable():void{this.rebuild();}
    update():void{
        this.syncMaterial(this.getComponent(MeshRenderer));
        if(this.rebuildOnChange){const signature=this.signature();if(signature!==this._revision&&signature!==this._failedSignature)this.rebuild();}
    }
    
    private clear():void {
        this._meshGizmo=null;
        const renderer=this.getComponent(MeshRenderer);
        if(renderer&&renderer.mesh===this._generated)renderer.mesh=null;
        this._generated?.destroy();this._generated=null;
    }
    public rebuild():void{
        const source=this.source(),mesh=this.sourceMesh,renderer=this.getComponent(MeshRenderer);
        this.syncMaterial(renderer);
        this._revision='';
        if(!renderer||!source||!mesh||source.count<2){this.clear();this._revision=this.signature();return;}
        const signature=this.signature();
        try {
            if(!mesh.allowDataAccess)throw Error('Enable Allow Data Access on the imported Source Mesh.');
            if(mesh.struct.primitives.length!==1)throw Error('Only a single-submesh mesh is supported. Merge materials/submeshes before import.');
            const position=mesh.readAttribute(0,gfx.AttributeName.ATTR_POSITION);
            const uvs=mesh.readAttribute(0,gfx.AttributeName.ATTR_TEX_COORD);
            const originalNormals=mesh.readAttribute(0,gfx.AttributeName.ATTR_NORMAL);
            const indices=mesh.readIndices(0);
            const uvFormat=mesh.readAttributeFormat(0,gfx.AttributeName.ATTR_TEX_COORD);
            const normalFormat=mesh.readAttributeFormat(0,gfx.AttributeName.ATTR_NORMAL);
            const format=mesh.readAttributeFormat(0,gfx.AttributeName.ATTR_POSITION);
            if(!position||!indices)throw Error('Cannot read source mesh positions/indices. Enable Allow Data Access.');
            // FormatInfo from Cocos 3.8.8 is resolved below; integer formats
            // are already numeric, while RGB16F contains IEEE754 half bits.
            // Cocos Creator v3.8.8 readAttributeFormat() returns FormatInfo
            // ({name:'RGB32F',...}), NOT the numeric gfx.Format enum.
            // Fallback to the primitive's actual vertex bundle for older/custom
            // engine builds; a primitive can reference multiple vertex bundles.
            const formatTable=gfx.Format as unknown as Readonly<Record<string,number|string>>;
            const positionType=resolveAttributeFormatName(
                format, formatTable,
                findStoredAttributeFormat(mesh,0,gfx.AttributeName.ATTR_POSITION)
            ) as VertexFormat;
            const pos=readPositionTriples(position,positionType);
            const uvType=resolveAttributeFormatName(
                uvFormat, formatTable,
                findStoredAttributeFormat(mesh,0,gfx.AttributeName.ATTR_TEX_COORD)
            ) as VertexFormat;
            // UV0 is optional; source meshes without UVs use generated UVs.
            const tex=uvs?readUVPairs(uvs,uvType):undefined;
            const normalType=resolveAttributeFormatName(
                normalFormat,formatTable,
                findStoredAttributeFormat(mesh,0,gfx.AttributeName.ATTR_NORMAL)
            );
            const smoothNormals=readNormalTriples(originalNormals,normalType);
            const data:MeshGeometry={positions:pos,indices:Array.from(indices),uvs:tex,
                normals:smoothNormals&&smoothNormals.length===pos.length?smoothNormals:undefined};
            if(data.uvs&&data.uvs.length!==data.positions.length/3*2)throw Error('Source UV0 must be 2-component FLOAT32; disable compressed UVs.');
            const inverse=Mat4.invert(new Mat4(),this.node.worldMatrix);
            // A continuously transported frame prevents cross-section flips
            // near vertical tangents or on rolling / looping splines.
            const [start,end]=toNormalizedRange(source,this.rangeMode,this.startProgress,this.endProgress,this.startDistance,this.endDistance);
            if(end<=start)throw Error('Range End must be greater than Start.');
            const noise=this.noiseField();
            const segmentCount=Number.isFinite(source.segmentCount)?source.segmentCount:4;
            // Sample the selected source range at bounded resolution. Keep
            // the original normalized source progress in every noise sample.
            const noiseSteps=Math.min(2048,Math.max(192,segmentCount*48));
            const candidate=noise&&hasNoiseDisplacement(noise)?createWorldFrameField(source,start,end,
                Math.max(3,Math.ceil(noiseSteps*(end-start)))).frames:null;
            const displaced=candidate&&noise?displaceNoiseWorldFrames(candidate,noise,source.closed,
                source.closed&&start===0&&end===1):null;
            const arc=displaced&&displaced!==candidate?createSampledWorldArc(displaced):null;
            // Preserve the old full-path field and exact position evaluator
            // when the noise stack has no effective sampled displacement.
            const frameField=arc?null:createWorldFrameField(source,0,1,
                Math.min(1024,Math.max(128,segmentCount*24)));
            const framePosition=new Vec3(),right=new Vec3(),up=new Vec3(),center=new Vec3();
            const side=new Vec3(),height=new Vec3(),forward=new Vec3();
            const to=(v:Vec3)=>({x:v.x,y:v.y,z:v.z});
            const frameAt=(t:number):Frame=>{
                const f=arc?arc.atFraction(t):frameField!.at(t);
                framePosition.set(f.position.x,f.position.y,f.position.z);
                right.set(f.right.x,f.right.y,f.right.z);up.set(f.up.x,f.up.y,f.up.z);
                Vec3.transformMat4(center,framePosition,inverse);
                Vec3.transformMat4(side,Vec3.add(side,framePosition,right),inverse);
                Vec3.transformMat4(height,Vec3.add(height,framePosition,up),inverse);
                Vec3.subtract(side,side,center);Vec3.subtract(height,height,center);
                Vec3.cross(forward,side,height);Vec3.normalize(forward,forward);
                // Cached frame values must be independent of scratch storage.
                return {position:to(center),right:to(side),up:to(height),forward:to(forward)};
            };
            // World-space arc length, sampled densely enough for curved physical tile fitting.
            // We intentionally never use source spline local length here (scene scaling matters).
            let worldLength=arc?.length??0;
            if(!arc){
                let prev=source.evaluateWorldPosition(0);
                const distanceScratch=new Vec3();
                const worldLengthSteps=Math.min(2048,Math.max(192,segmentCount*48));
                for(let i=1;i<=worldLengthSteps;i++){
                    const next=source.evaluateWorldPosition(i/worldLengthSteps);
                    worldLength+=Vec3.subtract(distanceScratch,next,prev).length();
                    prev=next;
                }
            }
            const output=deformMesh(data,frameAt,{
                axis:this.axis as MeshAxis,repeats:this.mode===DeformMode.Repeat?this.repeatCount:1,
                repeatLayout:this.mode===DeformMode.Repeat&&this.repeatLayout===DeformRepeatLayout.SourceLength?1:0,
                tileLength:this.tileLength>0?this.tileLength:undefined,
                start:arc?0:start,end:arc?1:end,crossScale:this.widthScale,depthScale:this.heightScale,
                uvMode:this.uvMode as UVMode,uvTilesPerUnit:this.uvTilesPerUnit,length:worldLength,
                flipFaces:this.flipFaces,
            });
            const meshGizmo=buildMeshGizmoLines(output.positions,output.indices,this.gizmoEdgeLimit);
            const next=utils.createMesh(output);
            const previous=this._generated;
            try{renderer.mesh=next;}catch(error){next.destroy();throw error;}
            this._generated=next;this._meshGizmo=meshGizmo;
            if(previous&&previous!==next)previous.destroy();
            // Reapply the shared asset after swapping the generated mesh. A
            // flipped winding changes geometry, not the Material asset itself;
            // PBR normal-map shading additionally needs generated UV tangents.
            this.syncMaterial(renderer);
            this._revision=signature;this._failedSignature='';
        }catch(error){
            this._failedSignature=signature;
            if(EDITOR_NOT_IN_PREVIEW)console.warn('[SplineMeshDeform] '+this.node.name+': '+String(error));
        }
    }
    onDestroy():void{
        this.clear();
        const renderer=this.getComponent(MeshRenderer);
        if(renderer && this._fallback && renderer.getSharedMaterial(0)===this._fallback)renderer.setSharedMaterial(null,0);
        this._fallback?.destroy();this._fallback=null;this._boundMaterial=null;
    }
}
