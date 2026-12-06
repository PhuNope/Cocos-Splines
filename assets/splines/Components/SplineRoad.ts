import { _decorator, CCBoolean, Component, MeshRenderer, Mesh, Material, Vec3, Mat4, Color, utils, Enum } from 'cc';
import { EDITOR_NOT_IN_PREVIEW } from 'cc/env';
import { SplineContainer } from '../Core/SplineContainer';
import { SplinePositionMode, toNormalizedRange } from '../Core/SplinePosition';
import { buildRoadGeometry, RoadFrame, RoadUvDirection, RoadCornerMode } from '../Core/SplineRoadMath';
import { SplineModifiers } from './SplineModifiers';
import {SplineNoise} from './SplineNoise';
import {NoiseField,captureNoiseField} from '../Core/SplineNoiseMath';
import {createModifierValues} from '../Core/SplineModifierMath';
import { createWorldFrameField, displaceNoiseWorldFrames, MAX_WORLD_FRAME_STEPS } from '../Core/SplineWorldFrames';
import { estimateMinimumBendRadius } from '../Core/SplineStableFrames';
Enum(SplinePositionMode);
Enum(RoadUvDirection);
Enum(RoadCornerMode);
import { buildMeshGizmoLines, MeshGizmoLines } from '../Core/SplineMeshGizmos';
import { registerGizmos } from 'db://cocos-gizmos/RegisterGizmos';
import { SplineRoadGizmos } from '../Editor/SplineMeshDrawers';
const {ccclass,property,menu,executeInEditMode,requireComponent}=_decorator;
/** Live editable roadway, inspired by a road surface generator. Generates transient Mesh,
 * not a serialized Mesh asset. Geometry is created in this node's local space,
 * supports knot roll/bank and source/renderer transforms. No standalone Editor panel.
 *
 * Recommended: child node "Road" under the SplineContainer, with MeshRenderer.
 * This prevents conflicting with SplineExtrude's MeshRenderer on legacy nodes.
 */
@ccclass('Splines.SplineRoad')
@registerGizmos(SplineRoadGizmos)
@menu('Splines/Spline Road')
@executeInEditMode(true)
@requireComponent(MeshRenderer)
export class SplineRoad extends Component {
    @property({type:SplineContainer,tooltip:'Optional if the Road node is a child of a SplineContainer.'}) spline:SplineContainer|null=null;
    @property({type:SplineModifiers,tooltip:'Optional keyframed width multiplier along the road.'}) modifiers:SplineModifiers|null=null;
    @property({type:CCBoolean,tooltip:'Use Spline Noise Layers on this Road Node. Visual geometry only.'}) useNoiseLayers=false;
    @property({min:0.05,tooltip:'Total asphalt width, in world units.'}) width=6;
    @property({tooltip:'Road width at the end; <= 0 keeps Width constant.'}) endWidth=-1;
    @property({min:0,tooltip:'Shoulder width on EACH side of the asphalt.'}) shoulderWidth=0.6;
    @property({min:0,tooltip:'Lower outer edge of the shoulder by this amount.'}) shoulderDrop=0.035;
    @property({min:0,tooltip:'Curb top width on each side, 0 disables curb geometry.'}) curbWidth=0.2;
    @property({min:0,tooltip:'Curb height above the road surface; 0 disables curbs.'}) curbHeight=0.15;
    @property({min:0,tooltip:'Road volume depth; 0 makes an open road surface.'}) thickness=0.25;
    @property({min:2,max:128,step:1,tooltip:'How many longitudinal mesh samples per Bezier segment.'}) samplesPerCurve=16;
    @property({type:Enum(RoadCornerMode),tooltip:'Legacy: original ribbon mesh.'})
    cornerMode:RoadCornerMode=RoadCornerMode.Legacy;
    @property({range:[.5,.99,.01],slide:true,tooltip:'How close inner road edges may approach the center of a tight turn (0.5–0.99).'})
    cornerTrimSafety=.93;
    @property({range:[0,1,.001],slide:true}) startProgress=0;
    @property({range:[0,1,.001],slide:true}) endProgress=1;
    @property({type:Enum(SplinePositionMode),tooltip:'Normalized Distance (legacy), Distance in local units, or geometric Spline t.'})
    rangeMode:SplinePositionMode=SplinePositionMode.NormalizedDistance;
    @property({min:0,tooltip:'Start distance when Range Mode = Distance.'}) startDistance=0;
    @property({min:0,tooltip:'End distance when Range Mode = Distance. The interval is clamped to current spline length.'}) endDistance=10;
    @property({min:.001,tooltip:'World-space road distance per texture repetition along the selected Length UV axis (U or V).'}) uvMetersPerRepeat=5;
    @property({type:Enum(RoadUvDirection),tooltip:'Length Along V: texture is vertical (legacy); Length Along U: texture is horizontal.'})
    uvDirection:RoadUvDirection=RoadUvDirection.LengthAlongV;
    @property({min:.001,tooltip:'Number of texture repeats across the complete road width (default 1).'})
    uvWidthTiles=1;
    @property({tooltip:'Reverse texture direction across the width of the road.'}) uvReverseAcross=false;
    @property({tooltip:'Reverse texture direction along the spline. Requires Repeat wrapping for negative UV values.'}) uvReverseLength=false;
    @property({tooltip:'Offset the final texture U coordinate.'}) uvOffsetU=0;
    @property({tooltip:'Offset the final texture V coordinate.'}) uvOffsetV=0;
    @property({type:Material,tooltip:'Assign asphalt / road material with tiled texture. Uses default dark asphalt color when empty.'}) roadMaterial:Material|null=null;
    @property({tooltip:'Fallback unlit asphalt color when no custom material is supplied.'}) asphaltColor:Color=new Color(48,53,60,255);
    @property({tooltip:'Close the start/end edges for open road slabs.'}) capEnds=true;
    @property({tooltip:'Recreate visual mesh on knot edits or changes to the properties, even in Scene Editor.'}) rebuildOnChange=true;
    @property({tooltip:'Draw a bounded preview wireframe when this mesh component is selected.'}) showMeshGizmos=true;
    @property({min:24,max:1200,step:1,tooltip:'Maximum preview edges. High values can slow down Scene Editor.'}) gizmoEdgeLimit=240;
    private _mesh:Mesh|null=null;
    private _meshGizmo:MeshGizmoLines|null=null;
    /** Read-only preview cache for the Editor drawer. */
    public getMeshGizmoGeometry():MeshGizmoLines|null{return this._meshGizmo;}
    private _fallback:Material|null=null;
    // Assigned asset is shared. Never use getMaterialInstance() or renderer.material.
    // Track only explicit component bindings so users can also assign a Material
    // directly to MeshRenderer when this component's Material slot is empty.
    private _boundMaterial:Material|null=null;
    private _fallbackColorSignature='';
    private syncMaterial(renderer:MeshRenderer|null):void{
        if(!renderer)return;
        const selected=this.roadMaterial;
        const current=renderer.getSharedMaterial(0);
        if(selected){
            if(current!==selected)renderer.setSharedMaterial(selected,0);
            this._boundMaterial=selected;
        }else{
            // Respect manual MeshRenderer materials, but release a previous
            // component Material when its Inspector field is cleared.
            if(!current || current===this._fallback || (this._boundMaterial!==null && current===this._boundMaterial)){
                if(!this._fallback){
                    this._fallback=new Material();
                    this._fallback.initialize({effectName:'builtin-unlit'});
                }
                const color=this.asphaltColor;
                const colorSignature=`${color.r}:${color.g}:${color.b}:${color.a}`;
                if(this._fallbackColorSignature!==colorSignature){
                    this._fallback.setProperty('mainColor',color);
                    this._fallbackColorSignature=colorSignature;
                }
                if(current!==this._fallback)renderer.setSharedMaterial(this._fallback,0);
            }
            this._boundMaterial=null;
        }
    }
    /** Top-asphalt ring vertices from the ACTUAL generated Road mesh. Junction
     * UV matching reads these instead of approximating a new projection. */
    private _junctionRings: Array<{
        distance:number;
        left:Vec3;right:Vec3;
        leftUV:[number,number];rightUV:[number,number];
    }> = [];
    private _revision='';
    /** Detect UV, width, transform and spline changes from JunctionMesh without
     * exposing the private Road mesh or mutating its Material. */
    public getJunctionUVRevision():string{return this.signature();}
    /** Returns two actual Road cross-sections: one at the patch edge, and one
     * nearer its center. UV and positions match the rendered asphalt strip,
     * including width modifiers, corner trim, nonuniform scale and UV flips.
     * When the Road range excludes the requested endpoint, no match exists. */
    public sampleJunctionUV(atStart:boolean,setback:number,blendStart:number):{
        outer:{left:{position:Vec3;uv:[number,number]};right:{position:Vec3;uv:[number,number]}};
        inner:{left:{position:Vec3;uv:[number,number]};right:{position:Vec3;uv:[number,number]}};
    }|null {
        const source=this.getSpline();
        if(!source||source.count<2)return null;
        const [begin,end]=toNormalizedRange(source,this.rangeMode,this.startProgress,this.endProgress,this.startDistance,this.endDistance);
        if(atStart?begin>1e-5:end<1-1e-5)return null;
        if(this._revision!==this.signature())this.rebuild();
        const rings=this._junctionRings,n=rings.length;
        if(n<3)return null;
        const total=rings[n-1].distance;
        if(total<1e-6)return null;
        const dist=(i:number)=>atStart?rings[i].distance:total-rings[i].distance;
        // Leave at least one sampled Road ring beyond the outer boundary.
        const target=Math.min(Math.max(0.01,setback),total*.85);
        let outerIndex=1,best=Infinity;
        for(let i=1;i<n-1;i++){
            const error=Math.abs(dist(i)-target);
            if(error<best){best=error;outerIndex=i;}
        }
        const innerTarget=dist(outerIndex)*Math.max(.05,Math.min(.9,blendStart));
        let innerIndex=atStart?0:n-1;best=Infinity;
        for(let i=0;i<n;i++){
            if(dist(i)>=dist(outerIndex)-1e-6)continue;
            const error=Math.abs(dist(i)-innerTarget);
            if(error<best){best=error;innerIndex=i;}
        }
        const toEdge=(i:number)=>{
            const ring=rings[i],world=(v:Vec3)=>Vec3.transformMat4(new Vec3(),v,this.node.worldMatrix);
            return {left:{position:world(ring.left),uv:[...ring.leftUV] as [number,number]},
                right:{position:world(ring.right),uv:[...ring.rightUV] as [number,number]}};
        };
        return {outer:toEdge(outerIndex),inner:toEdge(innerIndex)};
    }

    /** Nominal top asphalt half-width in WORLD units, sampled from the same
     * taper/range/modifier inputs used in buildRoadGeometry. Pure read:
     * no Mesh rebuild, editor snapshot or new material. Road corner mitering,
     * shoulders and curbs are not part of this nominal asphalt width.
     */
    public sampleAsphaltHalfWidthAt(progress:number):number|null{
        const source=this.getSpline();
        if(!source||this.enabled===false||this.node?.isValid===false||
           source.count<2||!Number.isFinite(progress)||progress<0||progress>1)
            return null;
        const [begin,end]=toNormalizedRange(source,this.rangeMode,this.startProgress,
            this.endProgress,this.startDistance,this.endDistance);
        if(!Number.isFinite(begin)||!Number.isFinite(end)||end-begin<1e-5||
           progress<begin-1e-6||progress>end+1e-6)return null;
        const normalized=Math.max(0,Math.min(1,(progress-begin)/(end-begin)));
        const base=this.width+(this.endWidth>0?this.endWidth-this.width:0)*normalized;
        const multiplier=this.modifiers?.sample(progress)?.width??1;
        if(!Number.isFinite(base)||!Number.isFinite(multiplier))return null;
        return Math.max(.05,base*Math.max(.01,multiplier))*.5;
    }
    public getSpline():SplineContainer|null{
        if(this.spline)return this.spline;
        let n:import('cc').Node|null=this.node;
        while(n){const c=n.getComponent(SplineContainer);if(c)return c;n=n.parent;}
        return null;
    }
    onEnable():void{this.rebuild();}
    update():void{
        this.syncMaterial(this.getComponent(MeshRenderer));
        if(!this.rebuildOnChange)return;
        const s=this.getSpline();
        if(!s)return;
        if(this.signature()!==this._revision)this.rebuild();
    }
    private noiseField():NoiseField|null{
        if(!this.useNoiseLayers)return null;
        const noise=this.getComponent(SplineNoise);
        if(!noise||noise.node!==this.node||noise.node.isValid===false)
            throw Error('Spline Road Noise Layers requires Spline Noise Layers on the Road Node.');
        return captureNoiseField(noise);
    }
    private signature():string{
        const s=this.getSpline(),a=s?.node.worldMatrix,b=this.node.worldMatrix;
        const matrix=(m:Mat4|undefined)=>m?[m.m00,m.m01,m.m02,m.m04,m.m05,m.m06,m.m08,m.m09,m.m10,m.m12,m.m13,m.m14]:[];
        return JSON.stringify([s?.getRevision(),matrix(a),matrix(b),this.width,this.endWidth,this.shoulderWidth,this.shoulderDrop,
            this.curbWidth,this.curbHeight,this.thickness,this.modifiers?.getRevision(),this.useNoiseLayers,this.noiseField(),this.samplesPerCurve,this.cornerMode,this.cornerTrimSafety,this.startProgress,
            this.endProgress,this.rangeMode,this.startDistance,this.endDistance,this.uvMetersPerRepeat,this.uvDirection,
            this.uvWidthTiles,this.uvReverseAcross,this.uvReverseLength,this.uvOffsetU,this.uvOffsetV,this.capEnds,this.gizmoEdgeLimit]);
    }
    
    private clearMesh():void{
        this._meshGizmo=null;
        this._junctionRings=[];
        const renderer=this.getComponent(MeshRenderer);
        if(renderer&&this._mesh&&renderer.mesh===this._mesh)renderer.mesh=null;
        if(this._mesh){this._mesh.destroy();this._mesh=null;}
    }
    /** Rebuild immediately. Can also be called from the Inspector's Refresh button. */
    public rebuild():void{
        const source=this.getSpline(),renderer=this.getComponent(MeshRenderer);
        this.syncMaterial(renderer);
        if(!source||!renderer||source.count<2||source.segmentCount<1){this.clearMesh();this._revision='';return;}
        const [begin,end]=toNormalizedRange(source,this.rangeMode,this.startProgress,this.endProgress,this.startDistance,this.endDistance);
        if(end-begin<1e-5){this.clearMesh();this._revision=this.signature();return;}
        // Keep a complete road below 65k vertices in 16-bit-index-only render backends.
        const count=Math.min(MAX_WORLD_FRAME_STEPS,Math.max(1,Math.ceil((end-begin)*source.segmentCount*Math.max(2,Math.min(128,Math.floor(this.samplesPerCurve))))));
        const inv=Mat4.invert(new Mat4(),this.node.worldMatrix);
        const frames:RoadFrame[]=[];
        const offset=new Vec3(),basis=new Vec3(),delta=new Vec3();
        const transformBasis=(origin:Vec3,vec:{x:number;y:number;z:number},local:Vec3):Vec3=>{
            basis.set(vec.x,vec.y,vec.z);Vec3.add(offset,origin,basis);
            Vec3.transformMat4(offset,offset,inv);return Vec3.subtract(new Vec3(),offset,local);
        };
        const noise=this.noiseField();
        const sourceFrames=createWorldFrameField(source,begin,end,count).frames;
        const worldFrames=noise?displaceNoiseWorldFrames(sourceFrames,noise,source.closed,source.closed&&begin===0&&end===1):sourceFrames;
        const minRadius=estimateMinimumBendRadius(worldFrames);
        // Sample each width once at the exact parameter used by RoadMath.
        // Editor bend diagnostics retain their original frame parameters.
        const mods=this.modifiers,widths=mods?new Array<number>(count+1):null;
        let maxWidthMultiplier=1;
        if(mods&&widths){
            const fill=(sample:(p:number)=>number)=>{
                for(let i=0;i<=count;i++)widths[i]=sample(begin+(end-begin)*(i/count));
                if(EDITOR_NOT_IN_PREVIEW)for(const f of worldFrames)
                    maxWidthMultiplier=Math.max(maxWidthMultiplier,Math.max(.01,sample(f.t)));
            };
            if(typeof mods.withSamplingBatch==='function'){
                const scratch=createModifierValues();
                mods.withSamplingBatch(sample=>fill(p=>sample(p,scratch).width));
            }else fill(p=>mods.sample(p).width);
        }
        const halfExtent=Math.max(.05,this.width,this.endWidth>0?this.endWidth:0)*maxWidthMultiplier*.5
            +Math.max(0,this.shoulderWidth)+Math.max(0,this.curbWidth);
        if(EDITOR_NOT_IN_PREVIEW && minRadius<halfExtent){
            console.warn('[SplineRoad] Very tight bend: road half-width exceeds the bend radius. '
                +(this.cornerMode===RoadCornerMode.JoinAndTrim
                    ? 'Join And Trim compresses the inner edge, but extreme hairpins or 3D self-intersections may still require a custom mesh.'
                    : 'Enable Corner Mode = Join And Trim, widen the bend or reduce road width.'));
        }
        let previousWorld:Vec3|null=null,worldDistance=0;
        for(let i=0;i<=count;i++){
            const f=worldFrames[i],world=new Vec3(f.position.x,f.position.y,f.position.z);
            const local=Vec3.transformMat4(new Vec3(),world,inv);
            if(previousWorld)worldDistance+=Vec3.subtract(delta,world,previousWorld).length();
            previousWorld=world;
            const forwardLocal=transformBasis(world,f.tangent,local);
            const rightLocal=transformBasis(world,f.right,local);
            const upLocal=transformBasis(world,f.up,local);
            frames.push({position:local,forward:forwardLocal,right:rightLocal,up:upLocal,distance:worldDistance});
        }
        const geometry=buildRoadGeometry(frames,{
            width:this.width,endWidth:this.endWidth,shoulderWidth:this.shoulderWidth,shoulderDrop:this.shoulderDrop,
            curbWidth:this.curbWidth,curbHeight:this.curbHeight,thickness:this.thickness,
            widthAt:widths?(i)=>widths[i]:undefined,
            cornerMode:this.cornerMode,cornerTrimSafety:this.cornerTrimSafety,
            capEnds:this.capEnds,uvLength:this.uvMetersPerRepeat,startProgress:begin,endProgress:end,
            uvDirection:this.uvDirection,uvWidthTiles:this.uvWidthTiles,uvReverseAcross:this.uvReverseAcross,
            uvReverseLength:this.uvReverseLength,uvOffsetU:this.uvOffsetU,uvOffsetV:this.uvOffsetV
        },source.closed&&begin===0&&end===1);
        if(!geometry.indices.length){this.clearMesh();this._revision=this.signature();return;}
        // Extract the actual top-asphalt band (two vertices per Road ring).
        // The number of preceding profile bands is deterministic for the road
        // shoulder/curb settings; using generated positions preserves mitering.
        const asphaltBand=(this.shoulderWidth>0?1:0)+(this.curbWidth>1e-6&&this.curbHeight>1e-6?2:0);
        const stride=frames.length*2,asphaltBase=asphaltBand*stride;
        const junctionRings=frames.map((f,i)=>{
            const offset=(asphaltBase+i*2)*3,uvOffset=(asphaltBase+i*2)*2;
            return {distance:f.distance,
                left:new Vec3(geometry.positions[offset],geometry.positions[offset+1],geometry.positions[offset+2]),
                right:new Vec3(geometry.positions[offset+3],geometry.positions[offset+4],geometry.positions[offset+5]),
                leftUV:[geometry.uvs[uvOffset],geometry.uvs[uvOffset+1]] as [number,number],
                rightUV:[geometry.uvs[uvOffset+2],geometry.uvs[uvOffset+3]] as [number,number]};
        });
        const meshGizmo=buildMeshGizmoLines(geometry.positions,geometry.indices,this.gizmoEdgeLimit);
        const mesh=utils.createMesh({positions:geometry.positions,normals:geometry.normals,uvs:geometry.uvs,indices:geometry.indices});
        const old=this._mesh;
        try{renderer.mesh=mesh;}catch(error){mesh.destroy();throw error;}
        this._mesh=mesh;this._junctionRings=junctionRings;this._meshGizmo=meshGizmo;
        if(old&&old!==mesh)old.destroy();
        this.syncMaterial(renderer);
        this._revision=this.signature();
    }
    onDestroy():void {
        this.clearMesh();
        const renderer=this.getComponent(MeshRenderer);
        if(renderer && this._fallback && renderer.getSharedMaterial(0)===this._fallback)renderer.setSharedMaterial(null,0);
        this._fallback?.destroy();this._fallback=null;this._boundMaterial=null;
    }
}
