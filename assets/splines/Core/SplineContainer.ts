import { _decorator, Component, Vec3, Quat, Enum, Color } from 'cc';
import { SplineKnot, TangentMode } from './SplineKnot';
import * as M from './SplineMath';
import {resampleSpline, adaptiveResampleSpline, ResampleOptions, ResampleResult, AdaptiveResampleOptions, AdaptiveResampleResult} from './SplineResampleMath';
import {simplifySpline, SimplifyOptions} from './SplineSimplifyMath';
import {verifyTopologyReadback,DEFAULT_ADAPTIVE_CORNER_ANGLE,boundCubicChordEnvelope,planProgressChordEnvelope,boundCubicTangentEnvelope,boundCubicFixedUpEnvelope,planProgressPoseEnvelope,compileFrozenFramePieces,sampleIdealFrozenFrame} from './SplineCubicDeviation';
import type {AffineLinearMetric,PiecewiseDeviationBound,PiecewiseChordOptions,PiecewisePoseOptions,FrozenFrameCompileOptions} from './SplineCubicDeviation';
import type {ProximityPrimitive} from './SplineProximityShapes';
import { registerGizmos } from 'db://cocos-gizmos/RegisterGizmos';
import { SplineContainerGizmos } from '../Editor/SplineContainerGizmos';
import { closestParameter, closestParameterInRange } from './SplineProjectionMath';
const {ccclass,property,menu,executeInEditMode}= _decorator;
export enum SplineDimension { Space3D=0, XY2D=1, XZ2D=2 }
Enum(SplineDimension);

/** One spline per container; direct children bearing SplineKnot are evaluated in sibling order. */
@ccclass('Splines.SplineContainer')
@registerGizmos(SplineContainerGizmos)
@menu('Splines/Spline Container')
@executeInEditMode(true)
export class SplineContainer extends Component {
    @property({tooltip:'Connect final knot to first knot'}) closed=false;
    @property({tooltip:'Evaluate spline from last knot to first knot'}) reversed=false;
    @property({min:4,max:256,step:1,tooltip:'Arc-length accuracy per cubic segment'}) samplesPerCurve=32;
    @property({type:Enum(SplineDimension),tooltip:'3D: full curve; XY: 2D/UI plane; XZ: ground plane.'})
    dimension:SplineDimension=SplineDimension.Space3D;
    @property({tooltip:'Draw spline curve and knots when selected (requires Cocos-Gizmos extension).'}) showGizmos=true;
    @property({tooltip:'Show curve even when container is not selected. Requires Cocos-Gizmos.'}) showGizmosAlways=false;
    @property({tooltip:'Draw tangent handles on selected knots.'}) showTangentGizmos=true;
    @property({min:2,max:64,step:1,tooltip:'Visualization density per cubic segment.'}) gizmoSteps=12;
    @property({tooltip:'Editor-only curve color.'}) gizmoColor:Color=new Color(45,208,255,255);
    private _lut:M.ArcLUT|null=null;
    private _signature='';
    // Compare raw scalar inputs before allocating resolved control vectors or
    // serializing the legacy revision. Two reusable arrays avoid retaining
    // live Vec3/Quat references whose contents can change in place.
    private _inputs:unknown[]=[];
    private _inputScratch:unknown[]=[];
    private _orderedKnots:SplineKnot[]=[];
    private _inputChecks=0;
    private _inputChanges=0;
    private _lutBuilds=0;
    public getSamplingTelemetry(){return {inputChecks:this._inputChecks,inputChanges:this._inputChanges,lutBuilds:this._lutBuilds};}
    private inputsChanged():boolean{
        this._inputChecks++;
        const values=this._inputScratch;
        values.length=0;
        values.push(this.closed,this.reversed,this.dimension,this.samplesPerCurve);
        for(const node of this.node.children){
            const k=node.getComponent(SplineKnot);
            if(!k||!k.enabled)continue;
            const p=k.node.position,q=k.node.rotation;
            const ih=k.tangentInHandle,oh=k.tangentOutHandle;
            const i=ih&&ih.isValid?ih.position:k.tangentIn;
            const o=oh&&oh.isValid?oh.position:k.tangentOut;
            values.push(k,p.x,p.y,p.z,q.x,q.y,q.z,q.w,
                i.x,i.y,i.z,o.x,o.y,o.z,!!ih,!!oh,k.tangentsInKnotSpace,k.mode,k.tension);
        }
        let same=values.length===this._inputs.length;
        if(same)for(let i=0;i<values.length;i++)if(!Object.is(values[i],this._inputs[i])){same=false;break;}
        if(same&&this._lut){values.length=0;return false;}
        return true;
    }

    get knots():SplineKnot[]{const result=this.node.children.map(c=>c.getComponent(SplineKnot)).filter((x):x is SplineKnot=>!!x&&x.enabled);return this.reversed?result.reverse():result;}
    private collect(reverse=this.reversed):M.KnotData[]{
        const knots=this.node.children.map(n=>n.getComponent(SplineKnot))
            .filter((k):k is SplineKnot=>!!k&&k.enabled);
        if(reverse)knots.reverse();
        return knots.map(k=>{
            const input=k.tangentInHandle && k.tangentInHandle.isValid?k.tangentInHandle.position:k.tangentIn;
            const output=k.tangentOutHandle && k.tangentOutHandle.isValid?k.tangentOutHandle.position:k.tangentOut;
            // Handles are knot-local, while math operates in container-local space.
            const inVec=input.clone(),outVec=output.clone();
            if(k.tangentInHandle||k.tangentsInKnotSpace)Vec3.transformQuat(inVec,inVec,k.node.rotation);
            if(k.tangentOutHandle||k.tangentsInKnotSpace)Vec3.transformQuat(outVec,outVec,k.node.rotation);
            if(reverse){const tmp=inVec.clone();inVec.set(outVec);outVec.set(tmp);}
            if(k.mode===TangentMode.Mirrored){
                // A single outgoing tangent defines both handles, by convention.
                Vec3.multiplyScalar(inVec,outVec,-1);
            } else if(k.mode===TangentMode.Continuous){
                const len=inVec.length();Vec3.multiplyScalar(inVec,Vec3.normalize(new Vec3(),outVec),-len);
            }
            const pos=k.node.position.clone();
            if(this.dimension===SplineDimension.XY2D){pos.z=0;inVec.z=0;outVec.z=0;}
            else if(this.dimension===SplineDimension.XZ2D){pos.y=0;inVec.y=0;outVec.y=0;}
            return {position:pos,tangentIn:inVec,tangentOut:outVec,mode:k.mode,tension:k.tension};
        });
    }
    /** Returns control vectors in natural Hierarchy order, for non-destructive editing tools. */
    public getNaturalResolvedKnots():M.KnotData[]{return M.resolvedKnots(this.collect(false),this.closed);}
    /** Split geometry (not node creation) for the Inspector's Insert Knot action. */
    public describeSplitAfter(index:number,t=0.5){return M.splitSegment(this.collect(false),this.closed,index,t);}
    private ensure():M.ArcLUT{
        if(this._lut&&!this.inputsChanged())return this._lut;
        // First evaluation/refresh also records the raw snapshot.
        if(!this._lut)this.inputsChanged();
        const data=this.collect(),ordered=this.knots;
        const rotations=ordered.map(k=>k.node.rotation);
        const signature=JSON.stringify([data,rotations,this.closed,this.reversed,this.dimension,this.samplesPerCurve]);
        if(!this._lut||this._signature!==signature){
            this._lut=M.buildArcLUT(data,this.closed,this.samplesPerCurve);
            this._signature=signature;this._lutBuilds++;
        }
        this._orderedKnots=ordered;
        const previous=this._inputs;this._inputs=this._inputScratch;
        this._inputScratch=previous;this._inputScratch.length=0;
        this._inputChanges++;
        return this._lut;
    }
    public refresh():void{
        this._lut=null;this._signature='';this._inputs.length=0;
        this._inputScratch.length=0;this._orderedKnots.length=0;
    }
    /** A single immutable planning LUT; metric affects distance, not geometry. */
    public createArcDistributionEvaluator(metric?:(point:M.V3)=>M.V3){
        const steps=Math.max(4,Math.min(256,Math.floor(this.samplesPerCurve)||24));
        const segments=Math.max(0,this.knots.length-(this.closed?0:1));
        if(segments*steps>65536)throw Error('Arc distribution exceeds 65536 samples; reduce Samples Per Curve.');
        const lut=metric?M.buildArcLUT(this.collect(),this.closed,steps,metric):this.ensure();
        return {segmentCount:lut.segments,
            distanceAtT:(t:number)=>M.distanceAtParameter(lut,t),
            evaluateAtDistance:(distance:number)=>this.detachedPoint(lut,M.sampleDistance(lut,distance))};
    }
    /** Non-destructive topology plan. Editor creates a NEW spline sibling.
     * Source Knot nodes / Prefab instance data are never modified. */
    public createResamplePlan(options:ResampleOptions,metric?:(point:M.V3)=>M.V3):ResampleResult {
        return resampleSpline(this.collect(),this.closed,
            {...options,samplesPerCurve:this.samplesPerCurve},metric);
    }
    /** Preserve source and generate a simplified sibling using the Editor's existing copy transaction. */
    public createSimplifyPlan(options:SimplifyOptions,metric?:(point:M.V3)=>M.V3):ResampleResult {
        return simplifySpline(this.collect(),this.closed,
            {...options,samplesPerCurve:this.samplesPerCurve},metric);
    }
    /** Mandatory continuous proof; maxKnots is a limit, not a target count. */
    public createAdaptiveResamplePlan(options:AdaptiveResampleOptions):AdaptiveResampleResult {
        return adaptiveResampleSpline(this.collect(),this.closed,
            {...options,samplesPerCurve:this.samplesPerCurve});
    }
    /** Read current evaluator controls, including actual handle rotation and
     * plane projection; called by the Editor before its undo snapshot. */
    public verifyTopologyCopyReadback(target:SplineContainer,tolerance:number,worldLinear?:AffineLinearMetric,
        sourceIndices?:readonly number[],adaptiveBoundaries?:readonly number[],cornerAngleDegrees=DEFAULT_ADAPTIVE_CORNER_ANGLE):PiecewiseDeviationBound {
        if(!target||target===this||target.closed!==this.closed||target.dimension!==this.dimension||target.reversed)
            throw Error('Incompatible topology copy readback.');
        return verifyTopologyReadback(this.collect(),target.collect(),this.closed,this.samplesPerCurve,tolerance,worldLinear,sourceIndices,adaptiveBoundaries,
            adaptiveBoundaries===undefined?0:cornerAngleDegrees);
    }
    /** Position-only continuous envelope of one resolved cubic in current
     * evaluation order (including Reversed and plane projection). from/to
     * are local cubic parameters, not normalized arc progress. Optional
     * world metric uses the current node matrix linear part; returned
     * endpoints remain local. No orientation or native pose proof. */
    public boundSegmentChord(index:number,from=0,to=1,worldMetric=true){
        const lut=this.ensure();
        if(!Number.isInteger(index)||index<0||index>=lut.segments)
            throw Error('Invalid spline chord envelope segment.');
        const m=this.node.worldMatrix;
        const metric:AffineLinearMetric|undefined=worldMetric?
            [m.m00,m.m04,m.m08,m.m01,m.m05,m.m09,m.m02,m.m06,m.m10]:undefined;
        return boundCubicChordEnvelope(M.segment(lut.knots,index,lut.closed),from,to,metric);
    }
    /** Continuous positional envelope over a non-wrapping progress range.
     * Uses the evaluator's resolved controls and local arc-length LUT.
     * Output pieces retain segment/u coordinates and LOCAL endpoints;
     * bounds are in world metric by default. Not a rotational proof. */
    public planProgressChordEnvelope(fromProgress:number,toProgress:number,
        options:Omit<PiecewiseChordOptions,'worldLinear'>,worldMetric=true){
        const lut=this.ensure(),m=this.node.worldMatrix;
        const worldLinear:AffineLinearMetric|undefined=worldMetric?
            [m.m00,m.m04,m.m08,m.m01,m.m05,m.m09,m.m02,m.m06,m.m10]:undefined;
        return planProgressChordEnvelope(lut,fromProgress,toProgress,{...options,worldLinear});
    }
    /** Local geometric derivative envelope. Travel direction is explicit,
     * not inferred from the order of local cubic parameters. */
    public boundSegmentTangent(index:number,from=0,to=1,direction:1|-1=1){
        const lut=this.ensure();
        if(!Number.isInteger(index)||index<0||index>=lut.segments)
            throw Error('Invalid spline tangent envelope segment.');
        return boundCubicTangentEnvelope(M.segment(lut.knots,index,lut.closed),from,to,direction);
    }
    /** Ideal LOCAL fixed-up frame envelope. The caller supplies a constant
     * up hint; this does not certify the authored variable-up evaluator. */
    public boundSegmentFixedUpFrame(index:number,upHint:M.V3,from=0,to=1,direction:1|-1=1){
        const lut=this.ensure();
        if(!Number.isInteger(index)||index<0||index>=lut.segments)
            throw Error('Invalid spline fixed-up envelope segment.');
        return boundCubicFixedUpEnvelope(M.segment(lut.knots,index,lut.closed),upHint,from,to,direction);
    }
    /** Combined position/frozen ideal fixed-up frame envelope. World
     * metric affects position only; upHint is local, pivotRadius is in
     * the chosen metric. Caller must verify a matching rigid frame model
     * and any knot-side orientation transition before using for admission. */
    public planProgressPoseEnvelope(fromProgress:number,toProgress:number,
        options:Omit<PiecewisePoseOptions,'worldLinear'>,worldMetric=true){
        const lut=this.ensure(),m=this.node.worldMatrix;
        const worldLinear:AffineLinearMetric|undefined=worldMetric?
            [m.m00,m.m04,m.m08,m.m01,m.m05,m.m09,m.m02,m.m06,m.m10]:undefined;
        return planProgressPoseEnvelope(lut,fromProgress,toProgress,{...options,worldLinear});
    }
    /** Compile using the same resolved LUT and world transform as the
     * evaluator. Progress is normalized LOCAL arc distance, never a
     * linear interpolation of cubic parameter or world travel distance. */
    public compileProgressFrozenFramePieces(fromProgress:number,toProgress:number,
        localShape:ProximityPrimitive,options:Omit<FrozenFrameCompileOptions,'worldLinear'|'worldOrigin'>){
        if(!Number.isFinite(fromProgress)||fromProgress<0||fromProgress>1||
            !Number.isFinite(toProgress)||toProgress<0||toProgress>1)
            throw Error('Invalid frozen-frame compiler progress.');
        const lut=this.ensure(),m=this.node.worldMatrix;
        return compileFrozenFramePieces(lut,M.parameterAtDistance(lut,fromProgress*lut.total),
            M.parameterAtDistance(lut,toProgress*lut.total),localShape,{...options,
                worldLinear:[m.m00,m.m04,m.m08,m.m01,m.m05,m.m09,m.m02,m.m06,m.m10],
                worldOrigin:{x:m.m12,y:m.m13,z:m.m14}});
    }
    /** Read-only ideal point sample for native error diagnostics. */
    public sampleProgressIdealFrozenFrame(progress:number,localUp:M.V3,direction:1|-1){
        const lut=this.ensure(),m=this.node.worldMatrix;
        return sampleIdealFrozenFrame(lut,progress,
            [m.m00,m.m04,m.m08,m.m01,m.m05,m.m09,m.m02,m.m06,m.m10],
            {x:m.m12,y:m.m13,z:m.m14},localUp,direction);
    }
    public get length():number{return this.ensure().total;}
    public get count():number{return this.knots.length;}
    public get segmentCount():number{return this.ensure().segments;}
    /** t in [0,1] advances uniformly per cubic curve, like Unity SplineUtility.Evaluate. */
    public evaluate(t:number):M.SplinePoint{
        const lut=this.ensure();return this.detachedPoint(lut,M.sample(lut.knots,lut.closed,t));
    }
    /** t in [0,1] advances approximately uniformly in physical distance. */
    public evaluateByDistance(t:number):M.SplinePoint{
        const lut=this.ensure();return this.detachedPoint(lut,M.sampleNormalizedDistance(lut,t));
    }
    /** Distance in local-space Cocos units. */
    public evaluateAtDistance(d:number):M.SplinePoint{
        const lut=this.ensure();return this.detachedPoint(lut,M.sampleDistance(lut,d));
    }
    private detachedPoint(lut:M.ArcLUT,point:M.SplinePoint):M.SplinePoint{
        if(!lut.segments)point.position={...point.position};
        return point;
    }
    /** Distance (spline-local units) at geometric Bezier parameter t. */
    public distanceAtT(t:number):number{return M.distanceAtParameter(this.ensure(),t);}
    /** Uniform Bezier t at an absolute arc distance. */
    public tAtDistance(distance:number):number{return M.parameterAtDistance(this.ensure(),distance);}
    /** Uniform Bezier t at normalized arc length, not normalized cubic segment index. */
    public tAtProgress(progress:number):number{const lut=this.ensure();return M.parameterAtDistance(lut,M.clamp01(progress)*lut.total);}
    /** Normalized arc length at uniform Bezier t. */
    public progressAtT(t:number):number{const lut=this.ensure();return lut.total>1e-8?M.distanceAtParameter(lut,t)/lut.total:0;}
    public nearestT(point:M.V3):number{return M.nearestParameter(this.ensure(),point);}
    /** Nearest world-space point, correct even if the spline Node uses non-uniform scale.
     * t is geometric Bezier parameter; distance/progress are spline-LOCAL arc units.
     */
    public projectWorld(worldPoint:Vec3,steps=128):{
        t:number;progress:number;distance:number;worldPosition:Vec3;squaredDistance:number;
    } {
        if(this.count<2){
            const p=this.node.worldPosition.clone();
            const dx=p.x-worldPoint.x,dy=p.y-worldPoint.y,dz=p.z-worldPoint.z;
            return {t:0,progress:0,distance:0,worldPosition:p,squaredDistance:dx*dx+dy*dy+dz*dz};
        }
        const hit=closestParameter(t=>this.evaluateWorldPositionAtT(t),worldPoint,steps);
        const distance=this.distanceAtT(hit.t);
        return {t:hit.t,progress:this.length>1e-8?distance/this.length:0,distance,
            worldPosition:this.evaluateWorldPositionAtT(hit.t),squaredDistance:hit.squaredDistance};
    }
    /** Approximate closest point restricted to geometric t, inclusive.
     * Descending endpoints wrap only on closed splines; equal endpoints
     * select a point. Distance/progress remain spline-local arc coordinates. */
    public projectWorldInRange(worldPoint:Vec3,startT:number,endT:number,steps=128):{
        t:number;progress:number;distance:number;worldPosition:Vec3;squaredDistance:number;
    }{
        if(this.count<2)throw Error('Projection requires at least two knots.');
        const hit=closestParameterInRange(t=>this.evaluateWorldPositionAtT(t),worldPoint,startT,endT,this.closed,steps);
        const distance=this.distanceAtT(hit.t),length=this.length;
        const worldPosition=this.evaluateWorldPositionAtT(hit.t);
        if(![distance,length,worldPosition.x,worldPosition.y,worldPosition.z].every(Number.isFinite)||distance<0||length<0)
            throw Error('Invalid projection result.');
        return {t:hit.t,progress:length>1e-8?distance/length:0,distance,worldPosition,squaredDistance:hit.squaredDistance};
    }
    public nearestWorldT(worldPoint:Vec3,steps=128):number{return this.projectWorld(worldPoint,steps).t;}
    public evaluatePosition(t:number,uniform=true,out=new Vec3()):Vec3{
        const p=uniform?this.evaluateByDistance(t):this.evaluate(t);
        return out.set(p.position.x,p.position.y,p.position.z);
    }
    /** Local position by an absolute distance, clamped to the spline extent. */
    public evaluatePositionAtDistance(distance:number,out=new Vec3()):Vec3{
        const p=this.evaluateAtDistance(distance);return out.set(p.position.x,p.position.y,p.position.z);
    }
    /** World-space position by an absolute distance in spline-local units. */
    public evaluateWorldPositionAtDistance(distance:number,out=new Vec3()):Vec3{
        this.evaluatePositionAtDistance(distance,out);return Vec3.transformMat4(out,out,this.node.worldMatrix);
    }
    /** World-space position by cubic t (NOT normalized arc length). */
    public evaluateWorldPositionAtT(t:number,out=new Vec3()):Vec3{
        return this.evaluateWorldPosition(t,false,out);
    }
    public evaluateWorldPosition(t:number,uniform=true,out=new Vec3()):Vec3{
        this.evaluatePosition(t,uniform,out);Vec3.transformMat4(out,out,this.node.worldMatrix);return out;
    }
    public evaluateTangent(t:number,uniform=true,out=new Vec3()):Vec3{
        const p=uniform?this.evaluateByDistance(t):this.evaluate(t);
        return out.set(p.tangent.x,p.tangent.y,p.tangent.z);
    }
    public evaluateUp(t:number,uniform=true,out=new Vec3()):Vec3{
        if(this.dimension===SplineDimension.XY2D)return out.set(0,0,1);
        if(this.dimension===SplineDimension.XZ2D)return out.set(0,1,0);
        const pt=uniform?this.evaluateByDistance(t):this.evaluate(t);
        return this.upAtPoint(pt,out);
    }
    private upAtPoint(pt:M.SplinePoint,out:Vec3):Vec3{
        if(this.dimension===SplineDimension.XY2D)return out.set(0,0,1);
        if(this.dimension===SplineDimension.XZ2D)return out.set(0,1,0);
        const knots=this._orderedKnots;
        if(!knots.length)return out.set(0,1,0);
        const a=knots[Math.min(pt.segment,knots.length-1)];
        const b=knots[(pt.segment+1)%knots.length]||a;
        const qa=a.node.rotation,qb=b.node.rotation,q=new Quat();
        Quat.slerp(q,qa,qb,pt.u);
        Vec3.transformQuat(out,Vec3.UP,q);
        const tangent=new Vec3(pt.tangent.x,pt.tangent.y,pt.tangent.z);
        Vec3.multiplyScalar(tangent,tangent,Vec3.dot(tangent,out));
        Vec3.subtract(out,out,tangent);
        if(out.lengthSqr()<1e-7){out.set(0,1,0);if(Math.abs(Vec3.dot(out,new Vec3(pt.tangent.x,pt.tangent.y,pt.tangent.z)))>.98)out.set(1,0,0);}
        return Vec3.normalize(out,out);
    }
    /** Evaluate one local curve sample and its authored up hint into three
     * distinct caller-owned vectors. No shared output storage or stale snapshot. */
    public evaluateLocalFrame(t:number,uniform:boolean,position:Vec3,tangent:Vec3,up:Vec3):void{
        const pt=uniform?this.evaluateByDistance(t):this.evaluate(t);
        position.set(pt.position.x,pt.position.y,pt.position.z);
        tangent.set(pt.tangent.x,pt.tangent.y,pt.tangent.z);
        this.upAtPoint(pt,up);
    }
    /** Output quaternion points local +Z along spline, with +Y equal to spline up. */
    public evaluateRotation(t:number,uniform=true,out=new Quat()):Quat{
        const pt=uniform?this.evaluateByDistance(t):this.evaluate(t);
        const dir=new Vec3(pt.tangent.x,pt.tangent.y,pt.tangent.z),up=this.upAtPoint(pt,new Vec3());
        const right=Vec3.cross(new Vec3(),up,dir);
        if(right.lengthSqr()<1e-8)right.set(1,0,0);Vec3.normalize(right,right);
        Vec3.cross(up,dir,right);Vec3.normalize(up,up);
        return Quat.fromAxes(out,right,up,dir);
    }
    public getRevision():string{this.ensure();return this._signature;}
}
