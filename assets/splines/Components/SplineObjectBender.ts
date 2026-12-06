import { _decorator, CCBoolean, Component, MeshRenderer, Mesh, Vec3, Mat4, Quat, Color, gfx, utils, Enum } from 'cc';
import { EDITOR_NOT_IN_PREVIEW } from 'cc/env';
import { SplineContainer } from '../Core/SplineContainer';
import { createWorldFrameField, createNoiseSampledWorldArc } from '../Core/SplineWorldFrames';
import { SplineNoise } from './SplineNoise';
import { NoiseField, captureNoiseField } from '../Core/SplineNoiseMath';
import { SplinePositionMode, toNormalizedRange } from '../Core/SplinePosition';
import { DeformAxis } from './SplineMeshDeform';
import { findStoredAttributeFormat, resolveAttributeFormatName, readPositionTriples, readUVPairs, VertexFormat } from '../Core/SplineMeshRead';
import { recomputeNormals, computeTangents } from '../Core/SplineMeshDeformMath';
import { bendHierarchyPositions, layoutSequentialMeshParts, BendFrame } from '../Core/SplineHierarchyBendMath';
import { buildMeshGizmoLines, MeshGizmoLines } from '../Core/SplineMeshGizmos';
import { registerGizmos } from 'db://cocos-gizmos/RegisterGizmos';
import { SplineObjectBenderGizmos } from '../Editor/SplineMeshDrawers';
const {ccclass,property,menu,executeInEditMode}=_decorator;
Enum(SplinePositionMode);
export enum BenderLayout { KeepHierarchy=0, SequentialMeshes=1 }
Enum(BenderLayout);
interface Original {renderer:MeshRenderer; mesh:Mesh;positions:number[];indices:number[];uvs:number[];rootPositions:number[];generated:Mesh|null}

/** Bend all readable mesh renderers in a hierarchy, preserving individual materials.
 * Imported mesh assets are NEVER edited; each child receives a transient deformed mesh.
 * Keep this node OUTSIDE the source spline hierarchy (do not bend knot handles).
 */
@ccclass('Splines.SplineObjectBender')
@registerGizmos(SplineObjectBenderGizmos)
@menu('Splines/Spline Object Bender')
@executeInEditMode(true)
export class SplineObjectBender extends Component {
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    @property({type:CCBoolean,tooltip:'Use Spline Noise Layers on this Bender Node. Visual geometry only.'}) useNoiseLayers=false;
    @property({type:Enum(BenderLayout),tooltip:'Keep Hierarchy uses each child transform.'}) layout:BenderLayout=BenderLayout.KeepHierarchy;
    @property({min:0,tooltip:'Distance between consecutive mesh parts when Sequential Meshes layout is selected.'}) partGap=0;
    @property({type:Enum(DeformAxis),tooltip:'Longitudinal axis of the original object hierarchy.'}) axis:DeformAxis=DeformAxis.Z;
    @property({type:Enum(SplinePositionMode)}) rangeMode:SplinePositionMode=SplinePositionMode.NormalizedDistance;
    @property({range:[0,1,0.001],slide:true}) startProgress=0;
    @property({range:[0,1,0.001],slide:true}) endProgress=1;
    @property({min:0}) startDistance=0;
    @property({min:0}) endDistance=10;
    @property({min:0.001}) widthScale=1;
    @property({min:0.001}) heightScale=1;
    @property({min:1,max:256,step:1,tooltip:'Limits work on large hierarchies.'}) maxMeshes=64;
    @property({tooltip:'Editor preview is opt-in and restored when disabled.'}) previewInEditor=false;
    @property({tooltip:'Automatically rebuild when spline/parameters change.'}) rebuildOnChange=false;
    @property({tooltip:'Show sampled wireframes for all generated child meshes when selected (requires Cocos-Gizmos).'}) showMeshGizmos=true;
    @property({min:24,max:1200,step:1,tooltip:'Total edge budget shared between bent meshes.'}) gizmoEdgeLimit=360;
    private _meshGizmos:Array<{node:import('cc').Node;geometry:MeshGizmoLines}>=[];
    /** Read-only preview cache for the Editor drawer. */
    public getMeshGizmoSamples():ReadonlyArray<{node:import('cc').Node;geometry:MeshGizmoLines}>{return this._meshGizmos;}
    
    private originals:Original[]=[];
    private signature='';
    private failedSignature='';
    private _applied=false;
    private holdRestore=false;
    /**
     * Read-only rest binding inventory for authoring tools. Never calls capture,
     * rebuild or restore, and never exposes generated meshes as source assets.
     * Reject partial/stale captures rather than silently exporting a subset.
     * References are live Cocos objects; only the returned rows are immutable.
     */
    public getRestMeshBindings():ReadonlyArray<Readonly<{renderer:MeshRenderer;sourceMesh:Mesh}>>{
        if(!Number.isInteger(this.maxMeshes)||this.maxMeshes<1||this.maxMeshes>256)
            throw Error('Object Bender rest inventory has an invalid mesh limit.');
        const renderers:MeshRenderer[]=[],visited=new Set<import('cc').Node>();
        const stack=[this.node];
        while(stack.length){
            const node=stack.pop()!;
            if(!node.isValid||visited.has(node)||visited.size>=1024)
                throw Error('Object Bender rest hierarchy is invalid or exceeds 1024 nodes.');
            visited.add(node);
            if(node!==this.node&&node.getComponent(SplineObjectBender))
                throw Error('Object Bender rest hierarchy contains another Bender.');
            const local=node.getComponents(MeshRenderer);
            if(local.length>1)throw Error('Object Bender rest inventory requires at most one MeshRenderer per node.');
            if(local.length){
                if(!local[0].mesh||local[0].isValid===false||renderers.length>=this.maxMeshes)
                    throw Error('Object Bender rest inventory contains a missing mesh or exceeds the mesh limit.');
                renderers.push(local[0]);
            }
            for(let i=node.children.length-1;i>=0;i--){
                if(stack.length+visited.size>=1024)
                    throw Error('Object Bender rest hierarchy exceeds 1024 nodes.');
                stack.push(node.children[i]);
            }
        }
        if(!renderers.length)throw Error('Object Bender rest inventory contains no meshes.');
        if(this.originals.length&&(this.originals.length!==renderers.length||
            this.originals.some((item,i)=>item.renderer!==renderers[i]||item.renderer.mesh!==(item.generated??item.mesh))))
            throw Error('Object Bender rest hierarchy changed or capture is partial; Restore before exporting.');
        return Object.freeze(renderers.map((renderer,i)=>Object.freeze({
            renderer,sourceMesh:this.originals.length?this.originals[i].mesh:renderer.mesh!
        })));
    }
    /** Verify the current rest/preview binding state without modifying meshes.
     * A failed or partial rebuild must never be accepted as a portable import.
     */
    public validateRestPreviewState(expectGenerated:boolean):number{
        const bindings=this.getRestMeshBindings();
        if(!expectGenerated){
            if(this._applied||this.originals.length||bindings.some(b=>b.renderer.mesh!==b.sourceMesh))
                throw Error('Object Bender expected untouched rest meshes.');
            return bindings.length;
        }
        if(!this._applied||this.failedSignature||this.originals.length!==bindings.length||
            this._meshGizmos.length!==bindings.length)
            throw Error('Object Bender did not generate a complete preview.');
        const generated=new Set<Mesh>();
        for(const item of this.originals){
            if(!item.generated||item.generated===item.mesh||item.renderer.mesh!==item.generated||generated.has(item.generated))
                throw Error('Object Bender generated mesh ownership mismatch.');
            generated.add(item.generated);
        }
        return generated.size;
    }
    private descendants():MeshRenderer[]{
        const out:MeshRenderer[]=[];
        const visit=(n:import('cc').Node):void=>{
            const renderer=n.getComponent(MeshRenderer);
            if(renderer&&renderer.mesh)out.push(renderer);
            if(out.length>=this.maxMeshes)return;
            for(const child of n.children)if(out.length<this.maxMeshes)visit(child);
        };visit(this.node);return out;
    }
    private capture():void{
        if(this.originals.length)return;
        const rootInverse=Mat4.invert(new Mat4(),this.node.worldMatrix);
        for(const renderer of this.descendants()){
            const mesh=renderer.mesh;
            if(!mesh||!mesh.allowDataAccess||mesh.struct.primitives.length!==1)continue;
            const attr=gfx.AttributeName.ATTR_POSITION;
            const data=mesh.readAttribute(0,attr),indices=mesh.readIndices(0);
            if(!data||!indices)continue;
            const fmt=resolveAttributeFormatName(mesh.readAttributeFormat(0,attr),gfx.Format as any,findStoredAttributeFormat(mesh,0,attr)) as VertexFormat;
            let positions:number[],uvs:number[]=[];
            try{positions=readPositionTriples(data,fmt);}catch(error){if(EDITOR_NOT_IN_PREVIEW)console.warn('[SplineObjectBender] unsupported mesh',renderer.node.name,error);continue;}
            const texName=gfx.AttributeName.ATTR_TEX_COORD,tex=mesh.readAttribute(0,texName);
            if(tex){const tf=resolveAttributeFormatName(mesh.readAttributeFormat(0,texName),gfx.Format as any,findStoredAttributeFormat(mesh,0,texName)) as VertexFormat;
                try{uvs=readUVPairs(tex,tf);}catch(error){if(EDITOR_NOT_IN_PREVIEW)console.warn('[SplineObjectBender] unsupported UV; using 0',error);}}
            const mat=renderer.node.worldMatrix,rootPositions:number[]=[];
            for(let i=0;i<positions.length;i+=3){
                const world=Vec3.transformMat4(new Vec3(),new Vec3(positions[i],positions[i+1],positions[i+2]),mat);
                const p=Vec3.transformMat4(world,world,rootInverse);rootPositions.push(p.x,p.y,p.z);
            }
            this.originals.push({renderer,mesh,positions,indices:Array.from(indices),uvs,rootPositions,generated:null});
        }
    }
    private noiseField():NoiseField|null{
        if(!this.useNoiseLayers)return null;
        const noise=this.getComponent(SplineNoise);
        if(!noise||noise.node!==this.node||noise.node.isValid===false)
            throw Error('Spline Object Bender requires Spline Noise Layers on the Bender Node.');
        return captureNoiseField(noise);
    }
    private noiseSignature():unknown{
        try{return this.noiseField();}
        catch{
            const n=this.getComponent(SplineNoise);
            return ['invalid noise',n?.enabled,n?.seed,n?.layers,n?.node===this.node,n?.node?.isValid];
        }
    }
    private key():string {return JSON.stringify([this.spline?.getRevision(),this.spline?.node.worldMatrix,this.node.worldMatrix,
        this.useNoiseLayers,this.noiseSignature(),this.axis,this.layout,this.partGap,this.rangeMode,this.startProgress,this.endProgress,
        this.startDistance,this.endDistance,this.widthScale,this.heightScale,this.originals.length,this.gizmoEdgeLimit,
        this.originals.map(item=>item.renderer.node.worldMatrix)]);}
    onEnable():void{if(!EDITOR_NOT_IN_PREVIEW||this.previewInEditor)this.rebuild();}
    update():void{
        if(EDITOR_NOT_IN_PREVIEW&&!this.previewInEditor){if(this._applied)this.restore();this.holdRestore=false;return;}
        if(this.holdRestore)return;
        if(this.rebuildOnChange){
            const key=this.key();
            if(key===this.signature||key===this.failedSignature)return;
            try{this.rebuild();}
            catch(error){
                this.failedSignature=this.key();
                if(EDITOR_NOT_IN_PREVIEW)console.warn('[SplineObjectBender] '+String(error));
            }
        }
    }
    /** Restore all source Mesh references, and destroy only generated transient Meshes. */
    public restore():void{
        for(const item of this.originals){
            if(item.renderer.node.isValid&&item.renderer.mesh===item.generated)item.renderer.mesh=item.mesh;
            item.generated?.destroy();item.generated=null;
        }
        this._meshGizmos=[];this.originals=[];this._applied=false;this.signature='';this.failedSignature='';this.holdRestore=true;
    }
    public rebuild():void{
        this.holdRestore=false;
        const spline=this.spline;
        if(!spline||spline.count<2)return;
        for(let n:import('cc').Node|null=spline.node;n;n=n.parent){
            if(n===this.node){if(EDITOR_NOT_IN_PREVIEW)console.warn('[SplineObjectBender] The source spline must be outside the model hierarchy.');return;}
        }
        const noise=this.noiseField();
        this.capture();if(!this.originals.length)return;
        const axis=this.axis;
        const partPositions=this.layout===BenderLayout.SequentialMeshes
            ?layoutSequentialMeshParts(this.originals.map(item=>item.rootPositions),axis,this.partGap)
            :this.originals.map(item=>item.rootPositions);
        let min=Infinity,max=-Infinity;
        for(const verts of partPositions){
            for(let i=axis;i<verts.length;i+=3){min=Math.min(min,verts[i]);max=Math.max(max,verts[i]);}}
        if(max-min<1e-7){if(EDITOR_NOT_IN_PREVIEW)console.warn('[SplineObjectBender] Hierarchy has zero extent along selected axis.');return;}
        const [start,end]=toNormalizedRange(spline,this.rangeMode,this.startProgress,this.endProgress,this.startDistance,this.endDistance);
        if(end<=start)return;
        const arc=createNoiseSampledWorldArc(spline,start,end,noise);
        const stableFrames=!arc&&(typeof spline.evaluateUp==='function'&&typeof spline.evaluateTangent==='function'&&typeof spline.evaluatePosition==='function')
            ?createWorldFrameField(spline,start,end,Math.min(1024,Math.max(128,spline.segmentCount*24))):null;
        // Prepare all child meshes and previews before touching renderers.
        // Never overwrite a mesh that the user replaced after capture.
        for(const item of this.originals){
            if(item.renderer.node.isValid===false||item.renderer.mesh!==(item.generated??item.mesh))
                throw Error('Object Bender hierarchy changed; Restore before rebuilding.');
        }
        const staged:Array<{item:Original;mesh:Mesh;previous:Mesh;geometry:MeshGizmoLines}>=[];
        try{
        for(let itemIndex=0;itemIndex<this.originals.length;itemIndex++){
            const item=this.originals[itemIndex];
            const childInverse=Mat4.invert(new Mat4(),item.renderer.node.worldMatrix);
            const localFrame2=(t:number):BendFrame=>{
                const displaced=arc?.atFraction(t);
                const world=displaced?new Vec3(displaced.position.x,displaced.position.y,displaced.position.z):spline.evaluateWorldPosition(t);
                let right:Vec3,up:Vec3;
                if(displaced){
                    right=new Vec3(displaced.right.x,displaced.right.y,displaced.right.z);
                    up=new Vec3(displaced.up.x,displaced.up.y,displaced.up.z);
                }else if(stableFrames){
                    const frame=stableFrames.at(t);
                    right=new Vec3(frame.right.x,frame.right.y,frame.right.z);
                    up=new Vec3(frame.up.x,frame.up.y,frame.up.z);
                }else{
                    // Compatibility for minimal custom SplineContainer shims.
                    const quat=spline.evaluateRotation(t);
                    const composed=new Quat();Quat.multiply(composed,spline.node.worldRotation,quat);
                    right=Vec3.transformQuat(new Vec3(),new Vec3(1,0,0),composed);
                    up=Vec3.transformQuat(new Vec3(),new Vec3(0,1,0),composed);
                }
                const p=Vec3.transformMat4(new Vec3(),world,childInverse);
                const x=Vec3.transformMat4(new Vec3(),Vec3.add(new Vec3(),world,right),childInverse);
                const y=Vec3.transformMat4(new Vec3(),Vec3.add(new Vec3(),world,up),childInverse);
                Vec3.subtract(x,x,p);Vec3.subtract(y,y,p);
                return {position:p,right:x,up:y};
            };
            const rootCoordinates=partPositions[itemIndex];
            const bent=bendHierarchyPositions(rootCoordinates,localFrame2,{axis,min,max,start:arc?0:start,end:arc?1:end,widthScale:this.widthScale,heightScale:this.heightScale});
            const indices=item.indices.slice();
            if(axis!==DeformAxis.Z){for(let i=0;i+2<indices.length;i+=3){const tmp=indices[i+1];indices[i+1]=indices[i+2];indices[i+2]=tmp;}}
            const uvs=item.uvs.length===bent.length/3*2?item.uvs:new Array(bent.length/3*2).fill(0);
            const normals=recomputeNormals(bent,indices);
            const tangents=computeTangents(bent,normals,uvs,indices);
            const budget=Math.max(24,Math.floor(this.gizmoEdgeLimit/this.originals.length));
            const geometry=buildMeshGizmoLines(bent,indices,budget);
            const mesh=utils.createMesh({positions:bent,indices,uvs,normals,tangents});
            staged.push({item,mesh,previous:item.generated??item.mesh,geometry});
        }
        // All allocations succeeded. Bind as one transaction; if a later
        // renderer rejects its mesh, restore every previously bound reference.
        for(const entry of staged)entry.item.renderer.mesh=entry.mesh;
        }catch(error){
            let rollbackError:unknown=null;
            for(const entry of staged.slice().reverse()){
                try{
                    if(entry.item.renderer.mesh===entry.mesh)entry.item.renderer.mesh=entry.previous;
                }catch(failure){rollbackError=failure;}
                if(entry.item.renderer.mesh!==entry.mesh)entry.mesh.destroy();
                else{
                    // A failed rollback must not destroy a still-bound mesh.
                    // Keep ownership for a later explicit Restore.
                    entry.item.generated?.destroy();
                    entry.item.generated=entry.mesh;this._applied=true;
                }
            }
            if(rollbackError){this._meshGizmos=[];this.signature='';throw Error('Object Bender mesh rollback failed; Restore required: '+String(rollbackError));}
            throw error;
        }
        for(const entry of staged){
            entry.item.generated?.destroy();entry.item.generated=entry.mesh;
        }
        this._meshGizmos=staged.map(entry=>({node:entry.item.renderer.node,geometry:entry.geometry}));
        this._applied=true;this.signature=this.key();this.failedSignature='';
    }
    onDisable():void{this.restore();}
    onDestroy():void{this.restore();}
}
