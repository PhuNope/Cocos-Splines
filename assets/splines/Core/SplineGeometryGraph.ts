/**
 * Phase 4.1 — bounded, typed and deterministic procedural geometry DAG.
 * Pure graph compilation/evaluation; Cocos objects remain outside this Core.
 * Reuses the canonical Road tessellator, never mutates a source Mesh/Spline.
 */
import {buildRoadGeometry, RoadCornerMode, RoadFrame, RoadGeometry} from './SplineRoadMath';
import {buildTubeGeometry} from './SplineTubeMath';
import {buildProfileExtrudeGeometry,GraphProfileShape,GraphProfilePoint,GraphProfileUV,GraphAuthoredProfile,ProfileMaterialMapping,validateProfileMaterialMapping,graphProfileTopology,graphProfileUVSignature,interpolateGraphProfile,parseGraphProfileAsset} from './SplineProfileExtrudeMath';
import {buildGraphMeshDeformGeometry} from './SplineGraphMeshDeformMath';
import {MeshGeometry} from './SplineMeshDeformMath';
import {sampleNoiseLayers,NoiseLayerConfig,NoiseField,compileNoiseField} from './SplineNoiseMath';
import {buildStableFrames,FrameVec3} from './SplineStableFrames';
import {projectSurfaceCandidates,PopulationSurfaceRaycast} from './SplinePopulationSurfaceMath';
import {supportsRollAwareGraphLod} from './SplineGraphLodMath';

export const GEOMETRY_GRAPH_VERSION=1;
/** Multi-output opt-in; v1 scenes/assets remain unchanged. */
export const GEOMETRY_GRAPH_MULTI_OUTPUT_VERSION=2;
export const DEFAULT_GEOMETRY_GRAPH=JSON.stringify({
    version:1,nodes:[
        {id:'source',type:'spline'},
        {id:'ribbon',type:'ribbon',input:'source',width:4,uvMetersPerRepeat:5},
        {id:'output',type:'output',input:'ribbon'},
    ],output:'output',
},null,2);
export type GeometryNodeType='spline'|'meshAsset'|'offset'|'transform'|'noise'|'reverse'|'clip'|'resample'|'conform'|'mergePath'|'width'|'ribbon'|'tube'|'extrude'|'meshDeform'|'mergeMesh'|'output';
export type GeometryPortType='path'|'mesh'|'meshSource';
export interface GeometryRollKey {progress:number;degrees:number}
export interface GeometryWidthKey {progress:number;multiplier:number}
export interface GeometryProfileKey {progress:number;slot:number}
export interface GeometryGraphNode {
    id:string;type:GeometryNodeType;
    input?:string;
    /** Optional typed meshSource input on meshDeform; absent means preset. */
    meshInput?:string;
    /** Secondary required Path input for Merge Path. */
    pathInputB?:string;
    /** Secondary generated Mesh input for Merge Mesh (not a MeshAsset). */
    meshInputB?:string;
    mergeDirection?:number;mergeMaxGap?:number;mergeMaxAngle?:number;
    /** Slot 0–2 for meshAsset nodes; omitted means original Source Mesh slot 0. */
    slot?:number;
    /** Longitudinal X / Y / Z axis for Mesh Deform; default Z. */
    axis?:number;
    right?:number;up?:number;
    /** Renderer-local translation and XYZ Euler degrees; scale affects path positions, not profile size. */
    translateX?:number;translateY?:number;translateZ?:number;
    rotateX?:number;rotateY?:number;rotateZ?:number;pathScale?:number;
    /** Roll around the sampled forward basis: start angle and total twist in degrees. */
    frameRoll?:number;frameTwist?:number;
    /** 0: linear (default), 1: smoothstep over normalized sampled distance. */
    frameRollMode?:number;
    /** Absolute unwrapped cross-section roll angles at normalized arc distance. */
    frameRollKeys?:GeometryRollKey[];
    /** 0 preserve input samples (default), 1 refine before evaluating roll. */
    frameRollSampling?:number;
    /** Noise amplitudes are offsets along the upstream right/up/forward basis. */
    /** 0: inline single layer (legacy). 1: explicit host noise field. */
    noiseMode?:number;
    noiseRight?:number;noiseUp?:number;noiseForward?:number;
    noiseFrequency?:number;noiseOctaves?:number;noisePersistence?:number;
    noisePhase?:number;noiseSeed?:number;noiseFadeEnds?:number;
    /** Clip interval on the input sampled arc, not geometric Bezier t. */
    clipStart?:number;clipEnd?:number;
    /** Number of equal-input-arc intervals (output has count+1 frames). */
    resampleSegments?:number;
    /** 0 uniform replacement, 1 retain rings + grid, 2 reduce protected Roll rings. */
    resampleMode?:number;
    /** Mode 2 sampled error limits, independent of the fixed authored travel cap. */
    resamplePositionTolerance?:number;
    resampleDirectionTolerance?:number;
    resampleMagnitudeTolerance?:number;
    resampleWidthTolerance?:number;
    conformRayHeight?:number;conformRayDepth?:number;conformOffset?:number;
    conformMinNormalY?:number;conformMissing?:number;conformAlign?:number;
    multiplier?:number;
    /** Optional Width scale across normalized physical distance.
     * Unspecified middle = mean of start/end; unspecified end = start.
     * taperMode 0=linear, 1=smoothstep.
     */
    midMultiplier?:number;endMultiplier?:number;taperMode?:number;
    /** Optional strictly ordered physical-distance keys; legacy Start/Mid/End unchanged if absent. */
    widthKeys?:GeometryWidthKey[];
    width?:number;endWidth?:number;uvMetersPerRepeat?:number;
    thickness?:number;capEnds?:boolean;cornerMode?:number;
    /** Ribbon/Extrude: 0 frame-based, 1 sampled surface differential. */
    surfaceNormalMode?:number;
    radius?:number;radialSegments?:number;
    height?:number;profileShape?:number;profileSlot?:number;
    /** Ordered authored profile selection in normalized sampled arc distance. */
    profileKeys?:GeometryProfileKey[];
    /** 0 Step (legacy), 1 Linear, 2 Smoothstep; only valid with profileKeys. */
    profileInterpolation?:number;
    profileMaterials?:ProfileMaterialMapping;
    deformShape?:number;segments?:number;repeats?:number;
    /** 0 Count (legacy), 1 physical length with clipped final tile. */
    repeatLayout?:number;
    /** 0 = imported/preset source axis length, otherwise physical tile length. */
    tileLength?:number;
    /** 0 authored UV0, 1 continuous tile UV, 2 spline-distance UV (legacy). */
    uvMode?:number;
}
export interface GeometryGraph {
    version:number;
    nodes:GeometryGraphNode[];
    output:string;
}
export interface GeometryGraphSplineSource {
    frames:ReadonlyArray<RoadFrame>;closed:boolean;revision:string;
}
export type GeometryGraphNoiseField=NoiseField;
/** Compatibility alias: shared authored field validation lives in NoiseMath. */
export const compileGraphNoiseField=compileNoiseField;
export interface GeometryGraphContext extends GeometryGraphSplineSource {
    /** Visual-only roll LOD; caller must supply full-resolution source frames. */
    rollLodLevel?:1|2;
    /** Explicit host field for noiseMode 1; no engine objects in the DAG. */
    noiseField?:GeometryGraphNoiseField;
    /** Independent sampled spline slots A/B/C. Legacy context fields represent A
     * when no explicit slot array is supplied. */
    splineSources?:ReadonlyArray<GeometryGraphSplineSource|undefined>;
    /** Frames already expressed in the output MeshRenderer's LOCAL space. */
    frames:ReadonlyArray<RoadFrame>;
    closed:boolean;
    /** Must change when spline/frame geometry or output node World matrix changes. */
    revision:string;
    /** Read-only imported MeshAsset geometry resolved by the renderer. */
    meshSource?:Readonly<MeshGeometry>;
    /** Changes when imported MeshAsset content changes; part of graph cache. */
    meshRevision?:string;
    /** Three native mesh slots. Falls back to legacy slot zero fields. */
    meshSources?:ReadonlyArray<Readonly<MeshGeometry>|undefined>;
    meshRevisions?:ReadonlyArray<string|undefined>;
    /** Explicit authored profile slots A/B/C for Extrude nodes. */
    profileSources?:ReadonlyArray<ReadonlyArray<Readonly<GraphProfilePoint>>|undefined>;
    profileHoles?:ReadonlyArray<ReadonlyArray<ReadonlyArray<Readonly<GraphProfilePoint>>>|undefined>;
    profileOuterContours?:ReadonlyArray<ReadonlyArray<ReadonlyArray<Readonly<GraphProfilePoint>>>|undefined>;
    profileOuterHoles?:ReadonlyArray<ReadonlyArray<ReadonlyArray<ReadonlyArray<Readonly<GraphProfilePoint>>>>|undefined>;
    /** Optional UV0 side-band metadata for the same authored Profile slots. */
    profileUVs?:ReadonlyArray<Readonly<GraphProfileUV>|undefined>;
    profileRevisions?:ReadonlyArray<string|undefined>;
    /** Cocos renderer's local->world 3x3 linear transform, column-major.
     * This is separate from frames, which remain in renderer-local space.
     */
    worldUvLinear?:ReadonlyArray<number>;
    /** Explicit host-provided Physics query snapshot. No engine objects in the DAG. */
    conformSurface?:{revision:string;targetCount:number;origin:FrameVec3;raycast:PopulationSurfaceRaycast};
}
export interface GeometryGraphPlan {
    nodes:GeometryGraphNode[];
    output:string;
    /** V2 only. Omitting version preserves V1 plan signatures. */
    version?:number;
    /** V2 only; IDs are sorted and all are validated, reachable output nodes. */
    outputs?:string[];
}
/** Detached authored-coordinate evidence, NOT a measured current basis angle.
 * Reverse changes traversal order, not the original author's convention.
 * Interpolated frames use the curve at a piecewise mapped source progress. */
export interface GeometryRollFrameProvenance {
    distance:number;progress:number;degrees:number;travelDegrees:number;
    keyIndex:number;interpolated:boolean;
}
export interface GeometryRollPathProvenance {
    originId:string;closed:boolean;frames:GeometryRollFrameProvenance[];
}
interface RollCurveProvenance {
    readonly originId:string;
    readonly keys:ReadonlyArray<Readonly<GeometryRollKey>>;
    readonly travel:ReadonlyArray<number>;
    readonly smooth:boolean;
}
interface RollFrameProvenance extends Omit<GeometryRollFrameProvenance,'distance'> {
    readonly curve:RollCurveProvenance;
}
interface GraphFrame extends RoadFrame {widthFactor:number;rollProvenance?:RollFrameProvenance}
interface GraphPath {kind:'path';frames:GraphFrame[];closed:boolean;
    /** Internal branch provenance, never serialized or exposed as a frame property. */
    varyingRoll?:'sampled'|'adaptive';
    /** Shared immutable reference of the first effective reducer.
     * A changed intermediate path invalidates comparability, not history. */
    reductionHistory?:RollReductionHistory}
interface RollReductionHistory {
    readonly reference:ReadonlyArray<GraphFrame>;
    readonly limits:Readonly<GeometryRollReductionErrors>;
    readonly blocked:boolean;
}
interface GraphMesh {kind:'mesh';geometry:RoadGeometry}
interface GraphMeshSource {kind:'meshSource';geometry:Readonly<MeshGeometry>}
type GraphValue=GraphPath|GraphMesh|GraphMeshSource;
interface CacheEntry {key:string;version:number;value:GraphValue;rollSampling?:GeometryRollSamplingDiagnostic;rollReduction?:GeometryRollReductionDiagnostic;rollLod?:GeometryRollLodDiagnostic;ordinaryLod?:GeometryOrdinaryLodDiagnostic}
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const bound=(x:unknown,min:number,max:number,name:string):number=>{
    if(!finite(x)||x<min||x>max)throw Error('Geometry Graph '+name+' must be between '+min+' and '+max+'.');
    return x;
};
function validateRollKeys(value:unknown):void{
    if(!Array.isArray(value)||value.length<2||value.length>16)
        throw Error('Geometry Graph Roll curve requires 2–16 ordered keys.');
    let previous=-1;
    for(let i=0;i<value.length;i++){
        const key=value[i];
        if(!key||typeof key!=='object'||Array.isArray(key)||
           Object.keys(key).length!==2||Object.keys(key).some(k=>k!=='progress'&&k!=='degrees'))
            throw Error('Geometry Graph Roll key requires progress and degrees.');
        bound(key.progress,0,1,'Roll key progress');
        bound(key.degrees,-3960,3960,'Roll key degrees');
        if((i===0&&key.progress!==0)||(i===value.length-1&&key.progress!==1)||
           (i>0&&key.progress-previous<.001-1e-9))
            throw Error('Geometry Graph Roll keys require endpoints 0/1 and gaps >= 0.001.');
        previous=key.progress;
    }
}
function validateWidthKeys(value:unknown):GeometryWidthKey[]{
    if(!Array.isArray(value)||value.length<2||value.length>16)
        throw Error('Geometry Graph Width curve requires 2–16 ordered keys.');
    let previous=-1;
    value.forEach((raw,index)=>{
        if(!raw||typeof raw!=='object'||Array.isArray(raw)||
           Object.keys(raw).some(k=>k!=='progress'&&k!=='multiplier')||
           Object.keys(raw).length!==2)
            throw Error('Geometry Graph Width key must contain only progress and multiplier.');
        const key=raw as GeometryWidthKey;
        bound(key.progress,0,1,'Width key progress');
        bound(key.multiplier,.01,20,'Width key multiplier');
        if((index===0&&key.progress!==0)||
           (index===value.length-1&&key.progress!==1)||
           (index>0&&key.progress-previous<.001-1e-9))
            throw Error('Geometry Graph Width keys require endpoints 0/1 and gaps >= 0.001.');
        previous=key.progress;
    });
    return value as GeometryWidthKey[];
}
function validateProfileKeys(value:unknown):void{
    if(!Array.isArray(value)||value.length<2||value.length>16)
        throw Error('Geometry Graph Profile keys require 2–16 ordered keys.');
    let previous=-1;
    value.forEach((key,i)=>{
        if(!key||typeof key!=='object'||Array.isArray(key)||Object.keys(key).length!==2||
           Object.keys(key).some(k=>k!=='progress'&&k!=='slot'))
            throw Error('Geometry Graph Profile key requires progress and slot.');
        bound(key.progress,0,1,'Profile key progress');
        bound(key.slot,0,2,'Profile key slot');
        if(!Number.isInteger(key.slot)||(i===0&&key.progress!==0)||
           (i===value.length-1&&key.progress!==1)||(i>0&&key.progress-previous<.001-1e-9))
            throw Error('Geometry Graph Profile keys require endpoints 0/1, integer slots 0–2 and gaps >= 0.001.');
        previous=key.progress;
    });
}
/** Renderer and runner share exactly the same authored profile dependencies. */
export function graphProfileSlots(node:GeometryGraphNode):number[]{
    if(node.type!=='extrude')return [];
    return node.profileKeys?[...new Set(node.profileKeys.map(k=>k.slot))].sort((a,b)=>a-b):
        node.profileSlot===undefined?[]:[node.profileSlot];
}
const onlyKeys=(object:Record<string,unknown>,keys:ReadonlyArray<string>):void=>{
    if(Object.keys(object).some(k=>!keys.includes(k)))throw Error('Unknown Geometry Graph node property.');
};
const vec=(v:RoadFrame['position']):boolean=>!!v&&
    [v.x,v.y,v.z].every(x=>finite(x)&&Math.abs(x)<=1e7);
const copyVec=(v:RoadFrame['position'])=>({x:v.x,y:v.y,z:v.z});
const deepCopyFrames=(frames:ReadonlyArray<RoadFrame>):GraphFrame[]=>frames.map(f=>({
    position:copyVec(f.position),forward:copyVec(f.forward),right:copyVec(f.right),
    up:copyVec(f.up),distance:f.distance,widthFactor:1,
}));
/** Local affine path transform: scale about renderer origin, then X/Y/Z
 * Euler rotations (in that order), then translation. Rotate frame basis
 * without scaling it so downstream cross-section dimensions stay independent.
 * Distance deltas track transformed sampled world chords, preserving the
 * upstream metric for zero-length chords and exact identity transforms.
 */
/** Rotate the cross-section basis, not the path. Linear combinations of
 * the existing right/up vectors preserve their represented affine frame
 * (including inverse-world bases); do not normalize in renderer-local space.
 * Positive angles move right toward up. Distance is the transformed path
 * metric, not the frame index. */
/** Advisory unwrapped angular travel, including reversals inside a sample interval. */
export interface GeometryRollSamplingDiagnostic {
    id:string;sampledSegments:number;thresholdDegrees:number;maxTravelDegrees:number;
    totalTravelDegrees:number;overBudgetSegments:number;worstSegment:number;
    recommendedUniformSegments:number;exceedsFrameBudget:boolean;
    /** Present only for adaptive mode; sampledSegments is the refined count. */
    originalSampledSegments?:number;
}
function diagnoseRollSampling(source:GraphPath,node:GeometryGraphNode):GeometryRollSamplingDiagnostic|undefined{
    if(node.frameRollKeys===undefined&&node.frameRoll===undefined&&node.frameTwist===undefined)return undefined;
    const start=node.frameRoll??0;
    const keys=node.frameRollKeys??[{progress:0,degrees:start},{progress:1,degrees:start+(node.frameTwist??0)}];
    const smooth=node.frameRollMode===1,thresholdDegrees=45;
    const frames=source.frames,first=frames[0].distance,total=frames[frames.length-1].distance-first;
    const sampledSegments=frames.length-1;
    let totalTravelDegrees=0,maxRate=0;
    for(let i=1;i<keys.length;i++){
        const delta=Math.abs(keys[i].degrees-keys[i-1].degrees);
        totalTravelDegrees+=delta;
        maxRate=Math.max(maxRate,delta/(keys[i].progress-keys[i-1].progress)*(smooth?1.5:1));
    }
    let maxTravelDegrees=0,overBudgetSegments=0,worstSegment=-1;
    const ease=(t:number)=>smooth?t*t*(3-2*t):t;
    if(total>1e-10&&totalTravelDegrees>0){
        let keyIndex=1;
        for(let i=0;i<sampledSegments;i++){
            const from=(frames[i].distance-first)/total,to=(frames[i+1].distance-first)/total;
            if(to<=from)continue;
            while(keyIndex<keys.length-1&&keys[keyIndex].progress<=from)keyIndex++;
            let travel=0;
            for(let j=keyIndex;j<keys.length;j++){
                const a=keys[j-1],b=keys[j],span=b.progress-a.progress;
                const lo=Math.max(from,a.progress),hi=Math.min(to,b.progress);
                if(hi>lo)travel+=Math.abs(b.degrees-a.degrees)*
                    Math.max(0,ease((hi-a.progress)/span)-ease((lo-a.progress)/span));
                if(b.progress>=to)break;
            }
            if(travel>maxTravelDegrees){maxTravelDegrees=travel;worstSegment=i;}
            if(travel>thresholdDegrees+1e-8)overBudgetSegments++;
        }
    }
    // Sufficient uniform arc spacing from maximum slope, not a guarantee
    // for nonuniform or downstream-reduced frame fields.
    const recommendedUniformSegments=Math.max(1,Math.ceil(maxRate/thresholdDegrees));
    return {id:node.id,sampledSegments,thresholdDegrees,maxTravelDegrees,totalTravelDegrees,
        overBudgetSegments,worstSegment,recommendedUniformSegments,
        exceedsFrameBudget:recommendedUniformSegments>1024};
}
/** Refine the already sampled path, never the authored spline. Split at
 * roll keys then bound the local angular slope of each monotone piece.
 * Existing frames and their arc distances are retained verbatim. */
function hasVaryingRoll(node:GeometryGraphNode):boolean{
    const keys=node.frameRollKeys;
    return keys?keys.some(k=>k.degrees!==keys[0].degrees):(node.frameTwist??0)!==0;
}
/** Refuse operations that would discard or reconstruct protected rings.
 * Legacy sampled rolls retain their previous behavior. A second variable
 * roll cannot independently guarantee the combined angular travel budget. */
function assertRollDownstreamSafe(node:GeometryGraphNode,source?:GraphValue,secondary?:GraphValue):void{
    const a=source?.kind==='path'?source.varyingRoll:undefined;
    const b=secondary?.kind==='path'?secondary.varyingRoll:undefined;
    const protectedInput=a==='adaptive'||b==='adaptive';
    if(protectedInput&&((node.type==='resample'&&node.resampleMode!==1&&node.resampleMode!==2)||
       ['noise','conform','mergePath','meshDeform'].includes(node.type)))
        throw Error('Geometry Graph adaptive Roll: '+node.type+' cannot preserve protected samples; move the operation before the adaptive Transform or disable Adaptive.');
    if(node.type==='transform'&&hasVaryingRoll(node)&&
       (protectedInput||a!==undefined&&node.frameRollSampling===1))
        throw Error('Geometry Graph adaptive Roll cannot combine multiple varying Roll Transforms on one path; combine the curves into a single Transform or disable Adaptive.');
}
function refineRollSampling(source:GraphPath,node:GeometryGraphNode,linear?:ReadonlyArray<number>):GraphPath{
    if(node.frameRollSampling!==1)return source;
    const start=node.frameRoll??0;
    const keys=node.frameRollKeys??[{progress:0,degrees:start},{progress:1,degrees:start+(node.frameTwist??0)}];
    if(!keys.some(k=>k.degrees!==keys[0].degrees))return source;
    const frames=source.frames,first=frames[0].distance,total=frames[frames.length-1].distance-first;
    if(!finite(total)||total<=1e-10)throw Error('Geometry Graph adaptive Roll requires a nonzero sampled path distance.');
    const smooth=node.frameRollMode===1;
    const output:GraphFrame[]=[frames[0]];
    // Preflight only the requested subdivisions, never allocate a huge array.
    const inserts:Array<{after:number;distance:number}>=[];
    const keyDistances=keys.map((k,i)=>i===0?first:i===keys.length-1?frames[frames.length-1].distance:first+total*k.progress);
    for(let i=1;i<keyDistances.length;i++)
        if(keyDistances[i]<=keyDistances[i-1])
            throw Error('Geometry Graph adaptive Roll key distance precision is insufficient.');
    for(let i=0;i<frames.length-1;i++){
        const from=frames[i].distance,to=frames[i+1].distance;
        if(to<=from)continue;
        let previous=from;
        for(let j=1;j<keys.length;j++){
            if(keyDistances[j]<=from)continue;
            if(keyDistances[j-1]>=to)break;
            const a=keys[j-1],b=keys[j],lo=Math.max(from,keyDistances[j-1]),hi=Math.min(to,keyDistances[j]);
            if(hi<=lo)continue;
            const span=keyDistances[j]-keyDistances[j-1];
            const u0=(lo-keyDistances[j-1])/span,u1=(hi-keyDistances[j-1])/span;
            const peak=Math.min(u1,Math.max(u0,.5));
            const slope=smooth?6*peak*(1-peak):1;
            const boundTravel=Math.abs(b.degrees-a.degrees)*slope*(u1-u0);
            const parts=Math.max(1,Math.ceil(boundTravel/45-1e-12));
            const added=parts-1+(hi<to?1:0);
            if(frames.length+inserts.length+added>1025)
                throw Error('Geometry Graph adaptive Roll exceeds 1025 frames; soften Roll or reduce input samples.');
            for(let k=1;k<=parts;k++){
                const distance=k===parts?hi:lo+(hi-lo)*k/parts;
                if(distance>=to){
                    if(k!==parts||hi!==to)throw Error('Geometry Graph adaptive Roll sample precision is insufficient.');
                    continue;
                }
                if(distance<=previous)throw Error('Geometry Graph adaptive Roll sample precision is insufficient.');
                inserts.push({after:i,distance});previous=distance;
            }
        }
    }
    if(!inserts.length)return source;
    const {sample}=sampledPathMetric(linear);
    let cursor=0;
    for(let i=0;i<frames.length-1;i++){
        while(cursor<inserts.length&&inserts[cursor].after===i)
            output.push(sample(frames,inserts[cursor++].distance));
        output.push(frames[i+1]);
    }
    return {kind:'path',closed:source.closed,frames:output};
}
/** Snapshot the authored curve once per adaptive varying Transform.
 * Absolute cumulative travel retains reversals and whole turns. */
function createRollProvenance(node:GeometryGraphNode):RollCurveProvenance{
    const start=node.frameRoll??0;
    const keys=(node.frameRollKeys??[{progress:0,degrees:start},{progress:1,degrees:start+(node.frameTwist??0)}])
        .map(k=>({progress:k.progress,degrees:k.degrees}));
    const travel=[0];
    for(let i=1;i<keys.length;i++)travel.push(travel[i-1]+Math.abs(keys[i].degrees-keys[i-1].degrees));
    return {originId:node.id,keys,travel,smooth:node.frameRollMode===1};
}
function authoredRollAt(curve:RollCurveProvenance,progress:number,interpolated:boolean):RollFrameProvenance{
    const keys=curve.keys,last=keys.length-1;
    if(!finite(progress)||progress<0||progress>1)
        throw Error('Geometry Graph invalid authored Roll provenance progress.');
    let i=1;
    while(i<last&&progress>keys[i].progress)i++;
    const a=keys[i-1],b=keys[i];
    if(progress===a.progress)return {curve,progress,degrees:a.degrees,travelDegrees:curve.travel[i-1],keyIndex:i-1,interpolated};
    if(progress===b.progress)return {curve,progress,degrees:b.degrees,travelDegrees:curve.travel[i],keyIndex:i,interpolated};
    const t=(progress-a.progress)/(b.progress-a.progress),u=curve.smooth?t*t*(3-2*t):t;
    return {curve,progress,degrees:a.degrees+(b.degrees-a.degrees)*u,
        travelDegrees:curve.travel[i-1]+Math.abs(b.degrees-a.degrees)*u,keyIndex:-1,interpolated};
}
function interpolateRollProvenance(a:GraphFrame,b:GraphFrame,t:number):RollFrameProvenance|undefined{
    const x=a.rollProvenance,y=b.rollProvenance;
    if(!x&&!y)return undefined;
    if(!x||!y||x.curve!==y.curve)throw Error('Geometry Graph incompatible authored Roll provenance.');
    const progress=Math.min(Math.max(x.progress,y.progress),Math.max(Math.min(x.progress,y.progress),
        x.progress+(y.progress-x.progress)*t));
    return authoredRollAt(x.curve,progress,true);
}
function rollPath(source:GraphPath,node:GeometryGraphNode):GraphPath{
    const keys=node.frameRollKeys;
    const start=keys?keys[0].degrees:node.frameRoll??0;
    const twist=keys?keys[keys.length-1].degrees-start:node.frameTwist??0;
    const varying=keys?keys.some(key=>key.degrees!==start):twist!==0;
    if(start%360===0&&!varying)return source;
    if(source.closed&&(keys?Math.abs(twist-360*Math.round(twist/360))>1e-8:twist%360!==0))
        throw Error('Geometry Graph closed Transform frameTwist or Roll keys must end a whole number of turns (360 degrees) from the start.');
    const frames=source.frames,first=frames[0].distance,total=frames[frames.length-1].distance-first;
    if(varying&&(!Number.isFinite(total)||total<=1e-10))
        throw Error('Geometry Graph frameTwist or Roll keys require a nonzero sampled path distance.');
    const ease=(t:number)=>node.frameRollMode===1?t*t*(3-2*t):t;
    const angleAt=(t:number)=>{
        if(!keys)return start+twist*ease(t);
        if(t===0||!varying)return start;
        if(t===1)return keys[keys.length-1].degrees;
        let i=1;
        while(i<keys.length-1&&t>keys[i].progress)i++;
        const a=keys[i-1],b=keys[i];
        if(t===b.progress)return b.degrees;
        return a.degrees+(b.degrees-a.degrees)*ease((t-a.progress)/(b.progress-a.progress));
    };
    const provenance=varying&&node.frameRollSampling===1?createRollProvenance(node):undefined;
    const keyDistances=provenance?.keys.map((k,i)=>i===0?first:i===provenance.keys.length-1?
        frames[frames.length-1].distance:first+total*k.progress);
    const result=frames.map((f,i)=>{
        const t=varying?(f.distance-first)/total:0;
        if(!Number.isFinite(t)||t<0||t>1)throw Error('Invalid Geometry Graph frame roll distance.');
        // Whole-turn closed seams share exactly the same trigonometric
        // coefficients; no rounding discontinuity at the final ring.
        const degrees=source.closed&&i===frames.length-1?start:angleAt(t);
        const angle=(degrees%360)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
        const r=f.right,u=f.up;
        const right={x:c*r.x+s*u.x,y:c*r.y+s*u.y,z:c*r.z+s*u.z};
        const up={x:c*u.x-s*r.x,y:c*u.y-s*r.y,z:c*u.z-s*r.z};
        if(!vec(right)||!vec(up))throw Error('Geometry Graph frame roll produced invalid basis.');
        if(provenance){
            // Use the exact authored progress at inserted key distances;
            // arithmetic round-trip distance/total can differ by one ulp.
            const keyIndex=keyDistances!.indexOf(f.distance);
            const progress=keyIndex>=0?provenance.keys[keyIndex].progress:t;
            return {...f,right,up,rollProvenance:authoredRollAt(provenance,progress,false)};
        }
        return {...f,right,up};
    });
    return {kind:'path',closed:source.closed,frames:result};
}
function transformPath(source:GraphPath,node:GeometryGraphNode,worldLinear?:ReadonlyArray<number>):GraphPath{
    const scale=node.pathScale??1,tx=node.translateX??0,ty=node.translateY??0,tz=node.translateZ??0;
    const rx=node.rotateX??0,ry=node.rotateY??0,rz=node.rotateZ??0;
    const rotated=rx%360!==0||ry%360!==0||rz%360!==0;
    if(!rotated&&scale===1&&tx===0&&ty===0&&tz===0)return source;
    const radians=Math.PI/180;
    const cx=Math.cos(rx*radians),sx=Math.sin(rx*radians);
    const cy=Math.cos(ry*radians),sy=Math.sin(ry*radians);
    const cz=Math.cos(rz*radians),sz=Math.sin(rz*radians);
    const rotate=(v:RoadFrame['position'])=>{
        if(!rotated)return copyVec(v);
        const y=v.y*cx-v.z*sx,z=v.y*sx+v.z*cx;
        const x=v.x*cy+z*sy,z2=-v.x*sy+z*cy;
        return {x:x*cz-y*sz,y:x*sz+y*cz,z:z2};
    };
    const m=worldLinear;
    if(rotated&&m!==undefined&&
       (!Array.isArray(m)||m.length!==9||!m.every(v=>finite(v)&&Math.abs(v)<=1e7)))
        throw Error('Geometry Graph Transform requires a valid world linear matrix.');
    const chord=(a:RoadFrame['position'],b:RoadFrame['position'])=>{
        const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;
        return m?Math.hypot(m[0]*x+m[3]*y+m[6]*z,m[1]*x+m[4]*y+m[7]*z,m[2]*x+m[5]*y+m[8]*z):Math.hypot(x,y,z);
    };
    let distance=source.frames[0].distance*scale;
    const frames:GraphFrame[]=[];
    for(let i=0;i<source.frames.length;i++){
        const f=source.frames[i],p=rotate(f.position);
        const position={x:p.x*scale+tx,y:p.y*scale+ty,z:p.z*scale+tz};
        if(i>0){
            const previous=source.frames[i-1],delta=f.distance-previous.distance;
            let ratio=scale;
            if(rotated){
                const before=chord(previous.position,f.position);
                const after=chord(frames[i-1].position,position);
                if(before>1e-10)ratio=after/before;
                else if(after>1e-10)throw Error('Geometry Graph Transform has a degenerate world metric.');
            }
            distance+=delta*ratio;
        }
        const next={...f,position,forward:rotate(f.forward),right:rotate(f.right),up:rotate(f.up),distance};
        if(![next.position,next.forward,next.right,next.up].every(vec)||!finite(distance)||distance>1e9)
            throw Error('Geometry Graph Transform produced invalid or oversized frames.');
        frames.push(next);
    }
    return {kind:'path',closed:source.closed,frames};
}
/** Rebuild stable physical-world frames after deterministic path displacement.
 * The renderer supplies its local->world basis; converting back preserves
 * profile size under mirrored and nonuniform renderer transforms.
 * Zero amplitude is an exact no-op and leaves the upstream metric intact.
 */
function noisePath(source:GraphPath,node:GeometryGraphNode,linear?:ReadonlyArray<number>,
    field?:GeometryGraphNoiseField):GraphPath{
    const amplitude={x:node.noiseRight??0,y:node.noiseUp??0,z:node.noiseForward??0};
    const layer:NoiseLayerConfig={enabled:true,frequency:node.noiseFrequency??4,
        octaves:node.noiseOctaves??2,persistence:node.noisePersistence??.5,
        phase:node.noisePhase??0,seed:0,amplitude,fadeEnds:node.noiseFadeEnds??.1};
    const layers=field?.layers??[layer],seed=field?.seed??node.noiseSeed??12345;
    if(layers.every(l=>l.amplitude.x===0&&l.amplitude.y===0&&l.amplitude.z===0))return source;
    const basis=displacedPathBasis(linear);
    const {V,add,sub,mul,len,world}=basis;
    const frames=source.frames,last=frames.length-1;
    const start=frames[0].distance,span=frames[last].distance-start;
    if(span<=1e-9||source.closed&&last<3)throw Error('Geometry Graph Noise requires a nonzero sampled path.');
    if(source.closed&&len(world(sub(frames[last].position,frames[0].position)))>1e-4)
        throw Error('Geometry Graph Noise requires coincident closed-loop endpoints.');
    const origin=frames[0].position;
    const positions=frames.map((f,i)=>{
        if(source.closed&&i===last)return V(0,0,0); // replaced with exact first displaced point
        const n=sampleNoiseLayers(layers,(f.distance-start)/span,seed,source.closed);
        const p=add(sub(f.position,origin),add(add(mul(f.right,n.x),mul(f.up,n.y)),mul(f.forward,n.z)));
        return world(p);
    });
    if(source.closed)positions[last]=positions[0];
    return rebuildDisplacedPath(source,positions,origin,basis);
}
function displacedPathBasis(linear?:ReadonlyArray<number>){
    const m=linear??[1,0,0,0,1,0,0,0,1];
    if(!Array.isArray(m)||m.length!==9||!m.every(v=>finite(v)&&Math.abs(v)<=1e7))
        throw Error('Geometry Graph displaced path requires a valid world linear matrix.');
    const V=(x:number,y:number,z:number):FrameVec3=>({x,y,z});
    const add=(a:FrameVec3,b:FrameVec3)=>V(a.x+b.x,a.y+b.y,a.z+b.z);
    const sub=(a:FrameVec3,b:FrameVec3)=>V(a.x-b.x,a.y-b.y,a.z-b.z);
    const mul=(a:FrameVec3,k:number)=>V(a.x*k,a.y*k,a.z*k);
    const dot=(a:FrameVec3,b:FrameVec3)=>a.x*b.x+a.y*b.y+a.z*b.z;
    const cross=(a:FrameVec3,b:FrameVec3)=>V(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
    const len=(a:FrameVec3)=>Math.hypot(a.x,a.y,a.z);
    const unit=(a:FrameVec3)=>{const d=len(a);if(!finite(d)||d<1e-9)throw Error('Geometry Graph displaced path produced a degenerate path segment.');return mul(a,1/d);};
    const a=V(m[0],m[1],m[2]),b=V(m[3],m[4],m[5]),c=V(m[6],m[7],m[8]);
    const bc=cross(b,c),ca=cross(c,a),ab=cross(a,b),det=dot(a,bc);
    if(!finite(det)||Math.abs(det)<1e-12*Math.max(1e-18,len(a)*len(b)*len(c)))
        throw Error('Geometry Graph displaced path requires an invertible world linear matrix.');
    const world=(v:FrameVec3)=>add(add(mul(a,v.x),mul(b,v.y)),mul(c,v.z));
    const local=(v:FrameVec3)=>V(dot(bc,v)/det,dot(ca,v)/det,dot(ab,v)/det);
    return {V,add,sub,mul,len,unit,world,local};
}
function rebuildDisplacedPath(source:GraphPath,positions:FrameVec3[],origin:FrameVec3,
    basis:ReturnType<typeof displacedPathBasis>,upHints?:ReadonlyArray<FrameVec3|undefined>):GraphPath{
    const {add,sub,len,unit,world,local}=basis;
    const frames=source.frames,last=frames.length-1,start=frames[0].distance;
    const segments=positions.slice(1).map((p,i)=>sub(p,positions[i]));
    const directions=segments.map(unit);
    const samples=positions.map((position,i)=>{
        const index=source.closed&&i===last?0:i;
        const before=index>0?directions[index-1]:source.closed?directions[last-1]:directions[0];
        const after=index<last?directions[index]:directions[last-1];
        const blended=add(before,after);
        const tangent=len(blended)>1e-9?unit(blended):after;
        return {t:i/last,position,tangent,up:upHints?.[index]??world(frames[index].up)};
    });
    const stable=buildStableFrames(samples,source.closed);
    let distance=start;
    const output=stable.map((f,i)=>{
        if(i>0)distance+=len(segments[i-1]);
        const basis=source.closed&&i===last?stable[0]:f;
        const next:GraphFrame={...frames[i],position:add(origin,local(f.position)),
            forward:local(basis.tangent),right:local(basis.right),up:local(basis.up),distance};
        if(![next.position,next.forward,next.right,next.up].every(vec)||!finite(distance)||distance>1e9)
            throw Error('Geometry Graph displaced path produced invalid or oversized frames.');
        return next;
    });
    return {kind:'path',closed:source.closed,frames:output};
}
/** Project the path centerline (not every mesh vertex) onto explicit targets.
 * Missing samples either fail atomically or retain their source positions.
 */
function conformPath(source:GraphPath,node:GeometryGraphNode,context:GeometryGraphContext):GraphPath{
    const host=context.conformSurface;
    if(!host||typeof host.revision!=='string'||!host.revision||host.revision.length>8192||
       !vec(host.origin)||typeof host.raycast!=='function')
        throw Error('Geometry Graph Conform requires explicit surface targets and a query revision.');
    const basis=displacedPathBasis(context.worldUvLinear);
    const {add,sub,len,world}=basis;
    const frames=source.frames,last=frames.length-1,start=frames[0].distance;
    const span=frames[last].distance-start;
    if(span<=1e-9||source.closed&&last<3)throw Error('Geometry Graph Conform needs a nonzero sampled path.');
    if(source.closed&&len(world(sub(frames[last].position,frames[0].position)))>1e-4)
        throw Error('Geometry Graph Conform requires coincident closed-loop endpoints.');
    const count=source.closed?last:frames.length;
    const candidates=frames.slice(0,count).map((f,index)=>({
        index,progress:(f.distance-start)/span,position:add(host.origin,world(f.position)),
    }));
    const projected=projectSurfaceCandidates(candidates,{
        rayHeight:node.conformRayHeight??10,rayDepth:node.conformRayDepth??50,
        surfaceOffset:node.conformOffset??0,minNormalY:node.conformMinNormalY??.3,
        skipMissing:false,targetCount:host.targetCount,
    },host.raycast);
    if(projected.length!==count||projected.some((p,i)=>p.index!==i))
        throw Error('Geometry Graph Conform returned incomplete samples.');
    if((node.conformMissing??0)===0&&projected.some(p=>!p.surfaceNormal))
        throw Error('Geometry Graph Conform missed a target surface. Previous mesh retained.');
    if(projected.every(p=>!p.surfaceNormal))return source;
    const positions=projected.map(p=>sub(p.position,host.origin));
    const upHints=projected.map(p=>(node.conformAlign??1)===1?p.surfaceNormal??undefined:undefined);
    if(source.closed){positions.push(positions[0]);upHints.push(upHints[0]);}
    return rebuildDisplacedPath(source,positions,{x:0,y:0,z:0},basis,upHints);

}
/** Reverse travel direction without changing the world-space path or its up
 * hints. Both right and forward must flip together to retain handedness.
 */
function reversePath(source:GraphPath):GraphPath{
    const end=source.frames[source.frames.length-1].distance;
    const neg=(v:FrameVec3):FrameVec3=>({x:-v.x,y:-v.y,z:-v.z});
    return {kind:'path',closed:source.closed,frames:source.frames.slice().reverse().map(f=>({
        ...f,distance:end-f.distance,forward:neg(f.forward),right:neg(f.right),
    }))};
}
/** Interpolate sampled path frames in renderer-local coordinates while
 * preserving the physical length of each interpolated basis vector.
 * This also works under a nonuniform or mirrored renderer world matrix.
 * No exact Bezier reconstruction; an antipodal/degenerate frame fails closed.
 */
function sampledPathMetric(linear?:ReadonlyArray<number>){
    const m=linear??[1,0,0,0,1,0,0,0,1];
    if(!Array.isArray(m)||m.length!==9||!m.every(v=>finite(v)&&Math.abs(v)<=1e7))
        throw Error('Geometry Graph path sampling requires a valid world linear matrix.');
    const world=(v:FrameVec3):FrameVec3=>({
        x:m[0]*v.x+m[3]*v.y+m[6]*v.z,
        y:m[1]*v.x+m[4]*v.y+m[7]*v.z,
        z:m[2]*v.x+m[5]*v.y+m[8]*v.z,
    });
    const length=(v:FrameVec3)=>{const p=world(v);return Math.hypot(p.x,p.y,p.z);};
    const determinant=(a:FrameVec3,b:FrameVec3,c:FrameVec3)=>
        a.x*(b.y*c.z-b.z*c.y)-a.y*(b.x*c.z-b.z*c.x)+a.z*(b.x*c.y-b.y*c.x);
    const axis=(i:number):FrameVec3=>({x:m[i],y:m[i+1],z:m[i+2]});
    const a=axis(0),b=axis(3),c=axis(6);
    if(Math.abs(determinant(a,b,c))<=1e-12*Math.hypot(a.x,a.y,a.z)*Math.hypot(b.x,b.y,b.z)*Math.hypot(c.x,c.y,c.z))
        throw Error('Geometry Graph path sampling requires an invertible world linear matrix.');
    const lerp=(a:FrameVec3,b:FrameVec3,t:number):FrameVec3=>({
        x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,
    });
    const basis=(a:FrameVec3,b:FrameVec3,t:number):FrameVec3=>{
        const v=lerp(a,b,t),l=length(v),target=length(a)*(1-t)+length(b)*t;
        if(!finite(l)||!finite(target)||target<=1e-9||l<target*1e-6)
            throw Error('Geometry Graph path sampling encountered antipodal or degenerate frames.');
        const k=target/l;
        return {x:v.x*k,y:v.y*k,z:v.z*k};
    };
    const sample=(frames:GraphFrame[],distance:number):GraphFrame=>{
        const last=frames.length-1;
        if(distance<=frames[0].distance)return {...frames[0],distance};
        if(distance>=frames[last].distance)return {...frames[last],distance};
        let lo=0,hi=last;
        while(lo+1<hi){const mid=(lo+hi)>>1;if(frames[mid].distance<distance)lo=mid;else hi=mid;}
        const a=frames[lo],b=frames[hi];
        if(distance===b.distance)return {...b,distance};
        const t=(distance-a.distance)/(b.distance-a.distance);
        const f:GraphFrame={position:lerp(a.position,b.position,t),forward:basis(a.forward,b.forward,t),
            right:basis(a.right,b.right,t),up:basis(a.up,b.up,t),distance,
            widthFactor:a.widthFactor+(b.widthFactor-a.widthFactor)*t};
        const r=world(f.right),u=world(f.up),d=world(f.forward);
        const volume=Math.hypot(r.x,r.y,r.z)*Math.hypot(u.x,u.y,u.z)*Math.hypot(d.x,d.y,d.z);
        if(![f.position,f.forward,f.right,f.up].every(vec)||!finite(volume)||
           volume<=1e-20||Math.abs(determinant(r,u,d))<volume*1e-6)
            throw Error('Geometry Graph path sampling produced an invalid frame.');
        const roll=interpolateRollProvenance(a,b,t);
        if(roll)f.rollProvenance=roll;
        return f;
    };
    const chord=(a:FrameVec3,b:FrameVec3)=>length({x:b.x-a.x,y:b.y-a.y,z:b.z-a.z});
    return {sample,chord,world};
}
function clipPath(source:GraphPath,node:GeometryGraphNode,linear?:ReadonlyArray<number>):GraphPath{
    const start=node.clipStart??0,end=node.clipEnd??1;
    if(start===0&&end===1)return source;
    const frames=source.frames,first=frames[0].distance,span=frames[frames.length-1].distance-first;
    if(span<=1e-9)throw Error('Geometry Graph Clip requires a nonzero sampled path.');
    const from=first+span*start,to=first+span*end;
    const {sample}=sampledPathMetric(linear);
    const selected=[sample(frames,from),...frames.filter(f=>f.distance>from&&f.distance<to),sample(frames,to)];
    return {kind:'path',closed:false,frames:selected.map(f=>({...f,distance:f.distance-from}))};
}
/** Ring-preserving refinement of an already sampled path. Never rebuild
 * distance, remove rings, unwrap a rolled basis, or mutate upstream frames.
 * Merge the requested uniform grid with all original distances. This is
 * not a decimator or exact roll reconstruction. Retain duplicate rings. */
function preserveResampleRings(source:GraphPath,count:number,linear?:ReadonlyArray<number>):GraphPath{
    const frames=source.frames,first=frames[0].distance,last=frames[frames.length-1].distance,span=last-first;
    if(!finite(span)||span<=1e-9)throw Error('Geometry Graph Preserve Rings requires a nonzero sampled path.');
    const {sample,chord}=sampledPathMetric(linear);
    if(source.closed&&chord(frames[0].position,frames[frames.length-1].position)>1e-4)
        throw Error('Geometry Graph Preserve Rings requires coincident closed-loop endpoints.');
    const inserts:Array<{before:number;distance:number}>=[];
    let next=1;
    // Skip redundant grid points, never original rings.
    const epsilon=Math.max(1e-9,Math.max(Math.abs(first),Math.abs(last))*Number.EPSILON*4);
    for(let i=1;i<count;i++){
        const distance=first+span*i/count;
        while(next<frames.length-1&&frames[next].distance<distance)next++;
        const a=frames[next-1],b=frames[next];
        if(Math.abs(distance-a.distance)<=epsilon||Math.abs(b.distance-distance)<=epsilon)continue;
        if(!(distance>a.distance&&distance<b.distance))
            throw Error('Geometry Graph Preserve Rings grid distance precision is insufficient.');
        if(frames.length+inserts.length>=1025)
            throw Error('Geometry Graph Preserve Rings exceeds 1025 frames; reduce Resample segments or upstream samples.');
        if(inserts.length&&distance<=inserts[inserts.length-1].distance)
            throw Error('Geometry Graph Preserve Rings grid distance precision is insufficient.');
        inserts.push({before:next,distance});
    }
    if(!inserts.length)return source;
    const output:GraphFrame[]=[frames[0]];
    let cursor=0;
    for(let i=1;i<frames.length;i++){
        while(cursor<inserts.length&&inserts[cursor].before===i){
            const f=sample(frames,inserts[cursor++].distance);
            if(chord(output[output.length-1].position,f.position)<=1e-9||
               chord(f.position,frames[i].position)<=1e-9)
                throw Error('Geometry Graph Preserve Rings produced a coincident inserted sample.');
            output.push(f);
        }
        output.push(frames[i]);
    }
    return {kind:'path',closed:source.closed,frames:output};
}
/** Conservative sampled-ring reduction. Retained frames are verbatim;
 * error tests are at discarded source samples, not a continuous surface
 * certificate. No accumulation guarantee for chained reduction nodes.
 * Maximum source size is 1025; each candidate extends at most ceil(n/count)
 * edges, and every failed extension terminates the current greedy span. */
export type GeometryRollReductionStop='end'|'keyOrCoincident'|'spacing'|'target'|'travel'|'position'|'width'|'direction'|'magnitude'|'invalid';
export interface GeometryRollReductionErrors {
    travelDegrees:number;position:number;directionDegrees:number;magnitudeRelative:number;widthFactor:number;
}
export interface GeometryRollReductionDiagnostic {
    id:string;requestedSegments:number;inputRings:number;outputRings:number;removedRings:number;
    /** First stopping reason per retained edge, not independent failure totals. */
    stops:Record<GeometryRollReductionStop,number>;
    /** Maxima against the first reduction's reference, for all omitted
     * reference rings in final retained edges. Zero if none omitted. */
    maxAccepted:GeometryRollReductionErrors;
    /** Strictest effective limits across comparable effective reductions. */
    limits:GeometryRollReductionErrors;
    configuredLimits:GeometryRollReductionErrors;
    referenceRings:number;referenceRemovedRings:number;
    /** Optional keyed continuous profile vertex-chord error in world units,
     * measured at omitted original samples, not over triangle interiors. */
    maxProfileVertexError?:number;
    /** Subset of position stops caused by the profile vertex limit. */
    profileVertexStops?:number;
}
/** Per-generator visual LOD evidence. The stages use the exact same
 * reducer as authored Resample nodes. A terminal authored reduction chain
 * supplies its original reference and stricter limits to both LOD stages.
 * Otherwise the generator input is the reference. Not a surface certificate. */
export interface GeometryGraphMeshStatistics {
    id:string;vertices:number;indices:number;triangles:number;
}
/** Ordinary mixed-graph subset evidence, not a sampled-error certificate. */
export interface GeometryOrdinaryLodDiagnostic {
    id:string;level:1|2;inputRings:number;outputRings:number;closed:boolean;
}
export type GeometryProfileLodPolicy='vertex-error'|'step'|'complex-topology'|'nonconvex'|'uv-layout';
export interface GeometryProfileLodRegion {
    start:number;end:number;fromSlot:number;toSlot:number;
    inputRings:number;protectedRings:number;outputRings:number;
}
export interface GeometryProfileLodDiagnostic {
    policy:GeometryProfileLodPolicy;
    /** Disjoint reasons: key brackets first, then extra transition/interior
     * samples; UV layout supersedes both. Not all path-mandatory rings. */
    keyBrackets:number;transitionSamples:number;uvLayoutRings:number;
    /** Half-open authored key intervals, last includes final endpoint. */
    regions:GeometryProfileLodRegion[];
}
export interface GeometryRollLodDiagnostic {
    id:string;level:1|2;inputRings:number;outputRings:number;
    stages:GeometryRollReductionDiagnostic[];
    /** Mandatory profile sample rings, including protected UV layouts. */
    profileProtectedRings?:number;
    profile?:GeometryProfileLodDiagnostic;
}
function copyRollReduction(report:GeometryRollReductionDiagnostic):GeometryRollReductionDiagnostic{
    return {...report,stops:{...report.stops},maxAccepted:{...report.maxAccepted},
        limits:{...report.limits},configuredLimits:{...report.configuredLimits}};
}
/** Validate even dormant settings, so switching modes cannot activate
 * an invalid value. Defaults reproduce the original mode-2 decisions. */
function rollReductionLimits(node:GeometryGraphNode):GeometryRollReductionErrors{
    return {travelDegrees:45,
        position:bound(node.resamplePositionTolerance===undefined?0.01:node.resamplePositionTolerance,0,0.1,'Resample World Position Error'),
        directionDegrees:bound(node.resampleDirectionTolerance===undefined?2:node.resampleDirectionTolerance,0,10,'Resample Basis Direction (degrees)'),
        magnitudeRelative:bound(node.resampleMagnitudeTolerance===undefined?0.01:node.resampleMagnitudeTolerance,0,0.05,'Resample Basis Magnitude (fraction)'),
        widthFactor:bound(node.resampleWidthTolerance===undefined?0.005:node.resampleWidthTolerance,0,0.05,'Resample Width Factor Error'),
    };
}
function intersectReductionLimits(a:GeometryRollReductionErrors,b:Readonly<GeometryRollReductionErrors>):GeometryRollReductionErrors{
    return {travelDegrees:45,position:Math.min(a.position,b.position),
        directionDegrees:Math.min(a.directionDegrees,b.directionDegrees),
        magnitudeRelative:Math.min(a.magnitudeRelative,b.magnitudeRelative),
        widthFactor:Math.min(a.widthFactor,b.widthFactor)};
}
const reductionErrors=():GeometryRollReductionErrors=>({travelDegrees:0,position:0,directionDegrees:0,magnitudeRelative:0,widthFactor:0});
type ProfileVertexError=(a:GraphFrame,b:GraphFrame,f:GraphFrame)=>number;
const PROFILE_LOD_VERTEX_LIMIT=.01;
type AcceptedReduction=GeometryRollReductionErrors&{profileVertexError?:number};
function reduceRollRings(source:GraphPath,node:GeometryGraphNode,linear?:ReadonlyArray<number>,extraMandatory?:ReadonlySet<GraphFrame>,profileError?:ProfileVertexError):{path:GraphPath;report:GeometryRollReductionDiagnostic}{
    if(source.varyingRoll!=='adaptive')
        throw Error('Geometry Graph Reduce Roll Rings requires a varying Adaptive Roll upstream.');
    const count=node.resampleSegments??32,frames=source.frames,last=frames.length-1;
    const history=source.reductionHistory;
    if(history?.blocked)
        throw Error('Geometry Graph Reduce Roll Rings cannot compare the original rings after an intervening path change; place consecutive reducers before that operation.');
    const reference=history?.reference??frames;
    const configuredLimits=rollReductionLimits(node);
    const limits=history?intersectReductionLimits(configuredLimits,history.limits):configuredLimits;
    const report:GeometryRollReductionDiagnostic={id:node.id,requestedSegments:count,inputRings:frames.length,
        outputRings:frames.length,removedRings:0,stops:{end:0,keyOrCoincident:0,spacing:0,target:0,travel:0,position:0,width:0,direction:0,magnitude:0,invalid:0},
        maxAccepted:reductionErrors(),limits,configuredLimits,referenceRings:reference.length,referenceRemovedRings:reference.length-frames.length};
    if(profileError){report.maxProfileVertexError=0;report.profileVertexStops=0;}
    // First no-op does not establish a reduction history or constrain a
    // later effective reduction. A chained no-op must still revalidate.
    if(last<=count&&!history){report.stops.target=last;return {path:source,report};}
    const referenceIndex=new Map<GraphFrame,number>();
    reference.forEach((f,i)=>referenceIndex.set(f,i));
    const indices=frames.map(f=>referenceIndex.get(f)??-1);
    if(indices[0]!==0||indices[last]!==reference.length-1||
       indices.some((n,i)=>n<0||i>0&&n<=indices[i-1]))
        throw Error('Geometry Graph Reduce Roll Rings lost its original ordered ring subset.');
    const {sample,chord,world}=sampledPathMetric(linear);
    const curve=frames[0].rollProvenance?.curve;
    if(!curve||frames.some(f=>f.rollProvenance?.curve!==curve))
        throw Error('Geometry Graph Reduce Roll Rings requires complete authored Roll provenance.');
    if(source.closed&&chord(frames[0].position,frames[last].position)>1e-4)
        throw Error('Geometry Graph Reduce Roll Rings requires coincident closed-loop endpoints.');
    const maxGap=Math.ceil(last/count);
    function protectedRings(list:ReadonlyArray<GraphFrame>):boolean[]{
        const mandatory=list.map((f,i)=>i===0||i===list.length-1||f.rollProvenance!.keyIndex>=0||extraMandatory?.has(f)===true);
        for(let i=1;i<list.length;i++){
            const a=list[i-1],b=list[i];
            if(b.distance<=a.distance||chord(a.position,b.position)<=1e-9)
                mandatory[i-1]=mandatory[i]=true;
        }
        return mandatory;
    }
    const referenceMandatory=protectedRings(reference);
    const mandatory=history?protectedRings(frames):referenceMandatory;
    if(history)for(let i=0;i<frames.length;i++)mandatory[i]=mandatory[i]||referenceMandatory[indices[i]];
    // A direction and physical magnitude test for all three basis axes.
    // atan2(cross,dot) is stable at zero and handles reflected bases.
    const axisError=(a:FrameVec3,b:FrameVec3,errors:GeometryRollReductionErrors):GeometryRollReductionStop|undefined=>{
        const x=world(a),y=world(b),u=Math.hypot(x.x,x.y,x.z),v=Math.hypot(y.x,y.y,y.z);
        if(!finite(u)||!finite(v)||u<=1e-9||v<=1e-9)return 'invalid';
        if(Math.abs(u-v)>u*limits.magnitudeRelative)return 'magnitude';
        errors.magnitudeRelative=Math.max(errors.magnitudeRelative,Math.abs(u-v)/u);
        const p={x:x.x/u,y:x.y/u,z:x.z/u},q={x:y.x/v,y:y.y/v,z:y.z/v};
        const cross=Math.hypot(p.y*q.z-p.z*q.y,p.z*q.x-p.x*q.z,p.x*q.y-p.y*q.x);
        const dot=p.x*q.x+p.y*q.y+p.z*q.z;
        const angle=Math.atan2(cross,dot);
        if(!finite(angle))return 'invalid';
        if(angle>limits.directionDegrees*Math.PI/180)return 'direction';
        errors.directionDegrees=Math.max(errors.directionDegrees,angle*180/Math.PI);
        return undefined;
    };
    function inspect(lo:number,hi:number):AcceptedReduction|GeometryRollReductionStop|'profileVertex'{
        const a=frames[lo],b=frames[hi],x=a.rollProvenance!,y=b.rollProvenance!;
        if(b.distance<=a.distance||chord(a.position,b.position)<=1e-9)return 'invalid';
        const errors:AcceptedReduction=reductionErrors();
        errors.travelDegrees=Math.abs(y.travelDegrees-x.travelDegrees);
        if(errors.travelDegrees>limits.travelDegrees+1e-8)return 'travel';
        const pair=[a,b];
        try{
            // Reject a degenerate candidate interpolation even if the only
            // discarded ring happens not to lie at its midpoint.
            sample(pair,a.distance+(b.distance-a.distance)*.5);
            // Check every omitted original sample, including those
            // removed by an earlier reducer, in the unchanged metric.
            for(let k=indices[lo]+1;k<indices[hi];k++){
                if(referenceMandatory[k])return 'keyOrCoincident';
                const f=reference[k],g=sample(pair,f.distance);
                const position=chord(f.position,g.position),width=Math.abs(f.widthFactor-g.widthFactor);
                if(!finite(position)||!finite(width))return 'invalid';
                if(position>limits.position)return 'position';
                if(width>limits.widthFactor)return 'width';
                errors.position=Math.max(errors.position,position);errors.widthFactor=Math.max(errors.widthFactor,width);
                const failure=axisError(f.forward,g.forward,errors)||axisError(f.right,g.right,errors)||axisError(f.up,g.up,errors);
                if(failure)return failure;
                if(profileError){
                    const error=profileError(a,b,f);
                    // Position stop covers both centerline and keyed vertex
                    // chord limits; accepted maxima are reported separately.
                    if(!finite(error))return 'invalid';
                    if(error>PROFILE_LOD_VERTEX_LIMIT)return 'profileVertex';
                    errors.profileVertexError=Math.max(errors.profileVertexError??0,error);
                }
            }
        }catch{
            // Candidate interpolation can be singular. Keep source rings;
            // do not relax tolerance or replace the last good mesh.
            return 'invalid';
        }
        return errors;
    }
    const kept:GraphFrame[]=[frames[0]];
    for(let lo=0;lo<last;){
        let hi=lo+1,accepted:AcceptedReduction|undefined,reason:GeometryRollReductionStop;
        while(true){
            // Same greedy order. Superseded and rejected trials do not
            // contribute to the maximum accepted errors.
            if(last<=count){reason='target';break;}
            if(hi>=last){reason='end';break;}
            if(hi-lo>=maxGap){reason='spacing';break;}
            if(mandatory[hi]){reason='keyOrCoincident';break;}
            if(kept.length+last-hi<count+1){reason='target';break;}
            const trial=inspect(lo,hi+1);
            if(typeof trial==='string'){
                if(trial==='profileVertex'){reason='position';report.profileVertexStops!++;}
                else reason=trial;
                break;
            }
            accepted=trial;hi++;
        }
        report.stops[reason]++;
        // Even an unchanged current edge may omit original rings.
        // A tighter downstream limit may invalidate a previous decision.
        // Fail atomically rather than pretending that a no-op is exact.
        if(!accepted&&indices[hi]-indices[lo]>1){
            const check=inspect(lo,hi);
            if(typeof check==='string')
                throw Error('Geometry Graph Reduce Roll Rings cannot meet cumulative sampled limits ('+check+'); relax the downstream limit or reduce less upstream.');
            accepted=check;
        }
        if(accepted){
            const m=report.maxAccepted;
            m.travelDegrees=Math.max(m.travelDegrees,accepted.travelDegrees);
            m.position=Math.max(m.position,accepted.position);
            m.directionDegrees=Math.max(m.directionDegrees,accepted.directionDegrees);
            m.magnitudeRelative=Math.max(m.magnitudeRelative,accepted.magnitudeRelative);
            m.widthFactor=Math.max(m.widthFactor,accepted.widthFactor);
            if(profileError)report.maxProfileVertexError=Math.max(report.maxProfileVertexError??0,accepted.profileVertexError??0);
        }
        kept.push(frames[hi]);lo=hi;
    }
    // Minimum target enforced while extending, not by unverified
    // post-hoc splits. It can be exceeded by protected rings and errors.
    if(kept.length<Math.min(frames.length,count+1))throw Error('Geometry Graph Reduce Roll Rings target invariant failed.');
    report.outputRings=kept.length;report.removedRings=frames.length-kept.length;
    report.referenceRemovedRings=reference.length-kept.length;
    if(!history&&report.removedRings===0)return {path:source,report};
    // Reference arrays and frames are internal, never mutated/exposed.
    // One reference per chain, not a growing copy of prior reductions.
    return {path:{...source,frames:report.removedRings===0?frames:kept,
        reductionHistory:{reference,limits,blocked:false}},report};
}
/** Fixed default sampled tolerances for both levels. Derive far LOD
 * from medium so its retained ring set is nested and original omissions
 * are revalidated. Never reduce the spline before Adaptive Roll. */
/** Mixed graphs keep all upstream paths full resolution; ordinary
 * generators select a nested subset here, preserving frame distances. */
function reduceOrdinaryMixedLodPath(source:GraphPath,id:string,level:1|2):{path:GraphPath;report:GeometryOrdinaryLodDiagnostic}{
    const segments=source.frames.length-1,minimum=source.closed?4:2;
    const target=(divisor:number)=>Math.min(segments,Math.max(minimum,Math.ceil(segments/divisor)));
    const subset=(frames:GraphFrame[],count:number)=>count===frames.length-1?frames:
        Array.from({length:count+1},(_,i)=>frames[Math.round(i*(frames.length-1)/count)]);
    const medium=subset(source.frames,target(2)),frames=level===1?medium:subset(medium,target(4));
    return {path:{...source,frames},report:{id,level,inputRings:source.frames.length,outputRings:frames.length,closed:source.closed}};
}
function reduceRollLodPath(source:GraphPath,id:string,level:1|2,linear?:ReadonlyArray<number>,profileMandatory?:ReadonlySet<GraphFrame>,profileError?:ProfileVertexError):{path:GraphPath;report:GeometryRollLodDiagnostic}{
    // Targets are relative to the authored LOD0 path; the reducer inherits
    // the original reference and stricter limits, never a fresh budget.
    if(source.reductionHistory?.blocked)throw Error('Geometry Graph Roll LOD cannot use blocked reduction history.');
    const segments=source.frames.length-1,minimum=source.closed?4:3;
    const target=(divisor:number)=>Math.min(1024,Math.max(minimum,Math.ceil(segments/divisor)));
    const medium=reduceRollRings(source,{id,type:'resample',resampleMode:2,resampleSegments:target(2)},linear,profileMandatory,profileError);
    const far=level===2?reduceRollRings(medium.path,{id,type:'resample',resampleMode:2,resampleSegments:target(4)},linear,profileMandatory,profileError):undefined;
    const path=far?.path??medium.path;
    return {path,report:{id,level,inputRings:source.frames.length,outputRings:path.frames.length,
        stages:far?[medium.report,far.report]:[medium.report],
        ...(profileMandatory?{profileProtectedRings:profileMandatory.size}:{})}};
}
function resamplePath(source:GraphPath,node:GeometryGraphNode,linear?:ReadonlyArray<number>):GraphPath{
    if(node.resampleMode===1)return preserveResampleRings(source,node.resampleSegments??32,linear);
    const frames=source.frames,count=node.resampleSegments??32;
    const first=frames[0].distance,last=frames[frames.length-1],span=last.distance-first;
    if(span<=1e-9)throw Error('Geometry Graph Resample requires a nonzero sampled path.');
    const {sample,chord}=sampledPathMetric(linear);
    if(source.closed&&chord(frames[0].position,last.position)>1e-4)
        throw Error('Geometry Graph Resample requires coincident closed-loop endpoints.');
    const output:GraphFrame[]=[];
    let distance=0;
    for(let i=0;i<=count;i++){
        const f=sample(frames,i===count?last.distance:first+span*i/count);
        if(source.closed&&i===count){
            const initial=output[0];
            // Copy geometric seam, retain final width key (normally equal).
            f.position=initial.position;f.forward=initial.forward;f.right=initial.right;f.up=initial.up;
        }
        if(i>0){
            const step=chord(output[i-1].position,f.position);
            if(!finite(step)||step<=1e-9)throw Error('Geometry Graph Resample produced coincident consecutive samples.');
            distance+=step;
        }
        if(!finite(distance)||distance>1e9)throw Error('Geometry Graph Resample exceeded the distance budget.');
        output.push({...f,distance});
    }
    return {kind:'path',closed:source.closed,frames:output};
}
/** Concatenate two open sampled paths in travel order. A stays fixed; B
 * may be reversed explicitly or by nearest endpoint. Only sub-epsilon gaps
 * weld; bounded larger gaps get a straight connector segment. Rebuild one
 * coherent World frame field, preserving width factors and source up hints.
 */
function mergePaths(a:GraphPath,b:GraphPath,node:GeometryGraphNode,linear?:ReadonlyArray<number>):GraphPath{
    if(a.closed||b.closed)throw Error('Geometry Graph Merge Path requires open input paths; Clip closed paths first.');
    const basis=displacedPathBasis(linear);
    const {sub,len,unit,world}=basis;
    const tail=a.frames[a.frames.length-1];
    const gap=(p:GraphFrame)=>len(world(sub(p.position,tail.position)));
    const direction=node.mergeDirection??0;
    const reverse=direction===1||direction===2&&gap(b.frames[b.frames.length-1])<gap(b.frames[0]);
    const second=reverse?reversePath(b):b;
    const head=second.frames[0],distance=gap(head),weld=distance<=1e-5;
    if(!finite(distance)||!weld&&distance>(node.mergeMaxGap??.05)+1e-9)
        throw Error('Geometry Graph Merge Path endpoint gap exceeds Max Gap.');
    const incoming=unit(world(sub(tail.position,a.frames[a.frames.length-2].position)));
    const outgoing=unit(world(sub(second.frames[1].position,head.position)));
    const angle=(u:FrameVec3,v:FrameVec3)=>Math.acos(Math.max(-1,Math.min(1,u.x*v.x+u.y*v.y+u.z*v.z)))*180/Math.PI;
    const limit=node.mergeMaxAngle??120;
    const directions=weld?[incoming,outgoing]:[incoming,unit(world(sub(head.position,tail.position))),outgoing];
    for(let i=1;i<directions.length;i++)if(angle(directions[i-1],directions[i])>limit+1e-7)
        throw Error('Geometry Graph Merge Path join angle exceeds Max Angle.');
    const combined=a.frames.slice();
    if(weld)combined[combined.length-1]={...tail,widthFactor:(tail.widthFactor+head.widthFactor)*.5};
    combined.push(...second.frames.slice(weld?1:0));
    if(combined.length>1025)throw Error('Geometry Graph Merge Path exceeds 1025 frames; Resample inputs first.');
    const origin=combined[0].position;
    const positions=combined.map(f=>world(sub(f.position,origin)));
    const source:GraphPath={kind:'path',closed:false,frames:combined.map((f,i)=>i===0?{...f,distance:0}:f)};
    return rebuildDisplacedPath(source,positions,origin,basis);
}
/** Sample compatible contour sections using explicit part/loop/point correspondence.
 * Step retains the original sample positions. Continuous modes insert exact
 * key rings (and a midpoint when a transition has no interior path samples).
 * Every emitted polygon is validated by the extrusion builder.
 */
function sampleProfileKeys(node:GeometryGraphNode,source:GraphPath,context:GeometryGraphContext):
    {frames:GraphFrame[];sections:ReadonlyArray<GraphAuthoredProfile>}{
    const keys=node.profileKeys!,profiles=new Map<number,GraphAuthoredProfile>();
    let topology:string|undefined,uvSignature:string|undefined;
    for(const slot of graphProfileSlots(node)){
        const revision=context.profileRevisions?.[slot];
        if(typeof revision!=='string'||!revision||revision.length>32768)
            throw Error('Graph Profile Asset slot '+slot+' requires a valid revision.');
        const profile=parseGraphProfileAsset({format:'cocos-splines/profile',version:1,points:context.profileSources?.[slot],
            ...(context.profileHoles?.[slot]===undefined?{}:{holes:context.profileHoles[slot]}),
            ...(context.profileOuterContours?.[slot]===undefined?{}:{outerContours:context.profileOuterContours[slot]}),
            ...(context.profileOuterHoles?.[slot]===undefined?{}:{outerHoles:context.profileOuterHoles[slot]}),
            ...(context.profileUVs?.[slot]===undefined?{}:{uv:context.profileUVs[slot]})});
        const signature=graphProfileUVSignature(profile);
        if(uvSignature!==undefined&&uvSignature!==signature)
            throw Error('Geometry Graph Profile keys require matching custom UV metadata.');
        uvSignature=signature;
        const next=graphProfileTopology(profile);
        if(topology!==undefined&&topology!==next)
            throw Error('Geometry Graph Profile keys require matching vertex counts and contour topology.');
        topology=next;profiles.set(slot,profile);
    }
    if(source.closed&&keys[0].slot!==keys[keys.length-1].slot)
        throw Error('Geometry Graph closed Profile keys require matching first/last slots.');
    const original=source.frames,first=original[0].distance,span=original[original.length-1].distance-first;
    if(span<=1e-9)throw Error('Geometry Graph Profile keys require nonzero sampled arc length.');
    const mode=node.profileInterpolation??0;
    let frames=original;
    if(mode!==0){
        const epsilon=Math.max(1e-12,span*1e-10);
        const targets:number[]=[];
        for(const key of keys.slice(1,-1)){
            const distance=first+key.progress*span;
            if(!original.some(f=>Math.abs(f.distance-distance)<=epsilon))targets.push(distance);
        }
        for(let i=1;i<keys.length;i++){
            const a=keys[i-1],b=keys[i];
            if(a.slot===b.slot)continue;
            const lo=first+a.progress*span,hi=first+b.progress*span;
            if(!original.some(f=>f.distance>lo+epsilon&&f.distance<hi-epsilon))
                targets.push((lo+hi)*.5);
        }
        if(original.length+targets.length>1025)
            throw Error('Geometry Graph Profile morph exceeds 1025 frames after inserting key samples; Resample the input first.');
        if(targets.length){
            const {sample}=sampledPathMetric(context.worldUvLinear);
            frames=original.concat(targets.map(distance=>sample(original,distance))).sort((a,b)=>a.distance-b.distance);
        }
    }
    let current=0;
    const sections=frames.map(f=>{
        const progress=(f.distance-first)/span;
        while(current+1<keys.length&&keys[current+1].progress<=progress+1e-10)current++;
        const a=keys[current],from=profiles.get(a.slot)!;
        if(mode===0||current===keys.length-1||progress<=a.progress+1e-10)return from;
        const b=keys[current+1];
        if(a.slot===b.slot)return from;
        const to=profiles.get(b.slot)!;
        let t=Math.max(0,Math.min(1,(progress-a.progress)/(b.progress-a.progress)));
        if(mode===2)t=t*t*(3-2*t);
        return interpolateGraphProfile(from,to,t);
    });
    return {frames,sections};
}
/** Bounded first slice: continuous convex single-contour morphs only.
 * Validate every sampled polygon, even if it will later be omitted.
 * Compare the exact Extrude vertex formula against endpoint vertex chords
 * at the original sampled arc fraction in the renderer world metric.
 * This is not a continuous surface/normal/UV interpolation certificate. */
function profileLodVertexError(node:GeometryGraphNode,frames:GraphFrame[],sections:ReadonlyArray<GraphAuthoredProfile>,linear?:ReadonlyArray<number>):{policy:GeometryProfileLodPolicy;error?:ProfileVertexError}{
    const uv=sections[0].uv;
    if(uv?.sideIslandMode===2||uv?.atlasPacking===true||uv?.triangleUnwrap===true)return {policy:'uv-layout'};
    if(!(node.profileInterpolation===1||node.profileInterpolation===2))return {policy:'step'};
    const checked=new Map<GraphAuthoredProfile,GraphProfilePoint[]>();
    for(const section of sections){
        if(checked.has(section))continue;
        const parsed=parseGraphProfileAsset(section);
        if(parsed.holes?.length||parsed.outerContours?.length||parsed.outerHoles?.length)return {policy:'complex-topology'};
        const p=parsed.points;
        // Strict convexity excludes collinear, concave and near-degenerate
        // corners. All other profiles retain the prior transition protection.
        let sign=0;
        for(let i=0;i<p.length;i++){
            const a=p[i],b=p[(i+1)%p.length],c=p[(i+2)%p.length];
            const cross=(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x);
            if(!finite(cross)||Math.abs(cross)<=1e-9||sign!==0&&Math.sign(cross)!==sign)return {policy:'nonconvex'};
            sign=Math.sign(cross);
        }
        checked.set(section,p);
    }
    const {world}=sampledPathMetric(linear);
    const width=node.width??1,height=node.height??1;
    const vertices=new Map<GraphFrame,FrameVec3[]>();
    frames.forEach((f,i)=>vertices.set(f,checked.get(sections[i])!.map(p=>{
        const x=p.x*width*f.widthFactor,y=p.y*height*f.widthFactor;
        return {x:f.position.x+f.right.x*x+f.up.x*y,
            y:f.position.y+f.right.y*x+f.up.y*y,z:f.position.z+f.right.z*x+f.up.z*y};
    })));
    return {policy:'vertex-error',error:(a,b,f)=>{
        const av=vertices.get(a),bv=vertices.get(b),fv=vertices.get(f);
        if(!av||!bv||!fv||av.length!==fv.length||bv.length!==fv.length)return Infinity;
        const t=(f.distance-a.distance)/(b.distance-a.distance);
        if(!finite(t)||t<=0||t>=1)return Infinity;
        let max=0;
        for(let i=0;i<fv.length;i++){
            const p=av[i],q=bv[i],r=fv[i];
            const d=world({x:r.x-(p.x+(q.x-p.x)*t),y:r.y-(p.y+(q.y-p.y)*t),z:r.z-(p.z+(q.z-p.z)*t)});
            max=Math.max(max,Math.hypot(d.x,d.y,d.z));
        }
        return max;
    }};
}
/** Freeze full-resolution profile sampling. Step and unsupported morphs
 * keep all changing-section brackets. Error-aware morphs keep key brackets
 * and at least one original interior sample per changing key interval.
 * Span-dependent UV layouts keep all rings. */
function protectProfileLodRings(node:GeometryGraphNode,frames:GraphFrame[],sections:ReadonlyArray<GraphAuthoredProfile>,errorAware:boolean):
    {mandatory:Set<GraphFrame>;keyBrackets:number;transitionSamples:number;uvLayoutRings:number}{
    const mandatory=new Set<GraphFrame>();
    const uv=sections[0].uv;
    if(uv?.sideIslandMode===2||uv?.atlasPacking===true||uv?.triangleUnwrap===true)
        return {mandatory:new Set(frames),keyBrackets:0,transitionSamples:0,uvLayoutRings:frames.length};
    const first=frames[0].distance,span=frames[frames.length-1].distance-first;
    for(const key of node.profileKeys!){
        const distance=first+span*key.progress;
        let i=frames.findIndex(f=>f.distance>=distance);
        if(i<0)i=frames.length-1;
        mandatory.add(frames[i]);
        if(i>0)mandatory.add(frames[i-1]);
    }
    const keyBrackets=mandatory.size;
    if(!errorAware)for(let i=1;i<frames.length;i++)if(sections[i]!==sections[i-1]){
        mandatory.add(frames[i-1]);mandatory.add(frames[i]);
    }
    if(errorAware){
        const keys=node.profileKeys!,epsilon=Math.max(1e-12,span*1e-10);
        for(let i=1;i<keys.length;i++){
            const a=keys[i-1],b=keys[i];
            if(a.slot===b.slot)continue;
            const lo=first+a.progress*span,hi=first+b.progress*span,mid=(lo+hi)*.5;
            let closest:GraphFrame|undefined;
            for(const f of frames)if(f.distance>lo+epsilon&&f.distance<hi-epsilon&&
                (!closest||Math.abs(f.distance-mid)<Math.abs(closest.distance-mid)))closest=f;
            if(closest)mandatory.add(closest);
        }
    }
    return {mandatory,keyBrackets,transitionSamples:mandatory.size-keyBrackets,uvLayoutRings:0};
}
/** Assign each reference ring exactly once using the same boundary epsilon
 * as profile section sampling. No mesh data or frame references escape. */
function profileLodRegions(node:GeometryGraphNode,frames:GraphFrame[],kept:GraphFrame[],mandatory:ReadonlySet<GraphFrame>):GeometryProfileLodRegion[]{
    const keys=node.profileKeys!,retained=new Set(kept),first=frames[0].distance,span=frames[frames.length-1].distance-first;
    const regions=keys.slice(0,-1).map((a,i)=>({start:a.progress,end:keys[i+1].progress,
        fromSlot:a.slot,toSlot:keys[i+1].slot,inputRings:0,protectedRings:0,outputRings:0}));
    let i=0;
    for(const f of frames){
        const progress=(f.distance-first)/span;
        while(i+1<regions.length&&regions[i].end<=progress+1e-10)i++;
        const r=regions[i];r.inputRings++;
        if(mandatory.has(f))r.protectedRings++;
        if(retained.has(f))r.outputRings++;
    }
    return regions;
}
const meshCopy=(data:RoadGeometry):RoadGeometry=>({
    positions:data.positions.slice(),normals:data.normals.slice(),
    uvs:data.uvs.slice(),indices:data.indices.slice(),bands:data.bands,
    ringCount:data.ringCount,
    ...(data.sourceUvs===undefined?{}:{sourceUvs:data.sourceUvs.slice()}),
    ...(data.sourceVertexIds===undefined?{}:{sourceVertexIds:data.sourceVertexIds.slice()}),
    ...(data.triangleMaterialSlots===undefined?{}:{triangleMaterialSlots:data.triangleMaterialSlots.slice()}),
});
const nodePort=(type:GeometryNodeType):GeometryPortType=>
    type==='meshAsset'?'meshSource':
    type==='ribbon'||type==='tube'||type==='extrude'||type==='meshDeform'||type==='mergeMesh'||type==='output'?'mesh':'path';
/** Named typed inputs; order is stable for traversal, cache keys and Editor parity.
 * Keep the existing serialized input/meshInput fields, rather than introducing
 * an incompatible graph format. Additional named ports can extend this registry.
 */
export type GeometryInputKey='input'|'meshInput'|'pathInputB'|'meshInputB';
export interface GeometryInputPort {
    readonly key:GeometryInputKey;readonly type:GeometryPortType;readonly required:boolean;
}
export function geometryInputPorts(type:GeometryNodeType):ReadonlyArray<GeometryInputPort>{
    if(type==='spline'||type==='meshAsset')return [];
    const primary:GeometryInputPort={key:'input',type:type==='output'||type==='mergeMesh'?'mesh':'path',required:true};
    if(type==='mergeMesh')return [primary,{key:'meshInputB',type:'mesh',required:true}];
    if(type==='mergePath')return [primary,{key:'pathInputB',type:'path',required:true}];
    return type==='meshDeform'?[primary,{key:'meshInput',type:'meshSource',required:false}]:[primary];
}
export function geometryInputLinks(node:GeometryGraphNode):Array<{port:GeometryInputPort;sourceId:string}>{
    const links:Array<{port:GeometryInputPort;sourceId:string}>=[];
    for(const port of geometryInputPorts(node.type)){
        const sourceId=node[port.key];
        if(typeof sourceId==='string')links.push({port,sourceId});
    }
    return links;
}
/** Fail closed before copying untrusted imported mesh arrays into the runner.
 * 4096 vertices × 16 repeats <= 65536 output vertices.
 */
function validateImportedMesh(mesh:Readonly<MeshGeometry>|undefined):void{
    if(!mesh||!Array.isArray(mesh.positions)||!Array.isArray(mesh.indices))
        throw Error('Graph meshAsset needs a readable imported Mesh on the renderer.');
    const vertices=mesh.positions.length/3;
    if(!Number.isInteger(vertices)||vertices<3||vertices>4096||
       mesh.indices.length<3||mesh.indices.length>24576||mesh.indices.length%3!==0||
       mesh.positions.some(v=>!finite(v)||Math.abs(v)>1e6)||
       mesh.indices.some(v=>!Number.isInteger(v)||v<0||v>=vertices)||
       (mesh.uvs!==undefined&&(!Array.isArray(mesh.uvs)||
         mesh.uvs.length!==vertices*2||mesh.uvs.some(v=>!finite(v))))||
       (mesh.normals!==undefined&&(!Array.isArray(mesh.normals)||
         mesh.normals.length!==mesh.positions.length||
         mesh.normals.some(v=>!finite(v)))))
        throw Error('Graph meshAsset invalid/oversized. Max 4096 vertices, 24576 indices, one readable submesh.');
}

/** Validate structure AND numeric settings before any evaluation or cache write.
 * Reject missing IDs, cross-port connections, cycles and dead nodes.
 */
export function compileGeometryGraph(graph:GeometryGraph):GeometryGraphPlan{
    if(!graph||!Array.isArray(graph.nodes)||graph.nodes.length<3||
       graph.nodes.length>32||![1,2].includes(graph.version)||
       typeof graph.output!=='string')
        throw Error('Geometry Graph requires version 1 or 2, 3–32 nodes and one default output ID.');
    const multi=graph.version===GEOMETRY_GRAPH_MULTI_OUTPUT_VERSION;
    if(Object.keys(graph).some(k=>!['version','nodes','output'].includes(k)))
        throw Error('Unsupported Geometry Graph root property.');
    const table=new Map<string,GeometryGraphNode>();
    let sources=0,outputs=0,meshAssets=0;
    const occupiedMeshSlots=new Set<number>(),occupiedSplineSlots=new Set<number>();
    for(const node of graph.nodes){
        if(!node||typeof node.id!=='string'||!/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(node.id)||
           !['spline','meshAsset','offset','transform','noise','reverse','clip','resample','conform','mergePath','width','ribbon','tube','extrude','meshDeform','mergeMesh','output'].includes(node.type)||table.has(node.id))
            throw Error('Invalid/duplicate Geometry Graph node ID or type.');
        const keys=['id','type',...geometryInputPorts(node.type).map(p=>p.key),...(node.type==='spline'?['slot']:
            node.type==='meshAsset'?['slot']:
            node.type==='offset'?['right','up']:
            node.type==='transform'?['translateX','translateY','translateZ','rotateX','rotateY','rotateZ','pathScale','frameRoll','frameTwist','frameRollMode','frameRollKeys','frameRollSampling']:
            node.type==='noise'?['noiseMode','noiseRight','noiseUp','noiseForward','noiseFrequency','noiseOctaves','noisePersistence','noisePhase','noiseSeed','noiseFadeEnds']:
            node.type==='clip'?['clipStart','clipEnd']:
            node.type==='resample'?['resampleSegments','resampleMode','resamplePositionTolerance','resampleDirectionTolerance','resampleMagnitudeTolerance','resampleWidthTolerance']:
            node.type==='conform'?['conformRayHeight','conformRayDepth','conformOffset','conformMinNormalY','conformMissing','conformAlign']:
            node.type==='mergePath'?['mergeDirection','mergeMaxGap','mergeMaxAngle']:
            node.type==='width'?['multiplier','midMultiplier','endMultiplier','taperMode','widthKeys']:
            node.type==='ribbon'?['width','endWidth','uvMetersPerRepeat','thickness','capEnds','cornerMode','surfaceNormalMode']:
            node.type==='tube'?['radius','radialSegments','uvMetersPerRepeat','capEnds']:
            node.type==='extrude'?['width','height','profileShape','profileSlot','profileKeys','profileInterpolation','profileMaterials','uvMetersPerRepeat','capEnds','surfaceNormalMode']:
            node.type==='meshDeform'?['axis','width','height','deformShape','segments','repeats','repeatLayout','tileLength','uvMode','uvMetersPerRepeat']:
            [])];
        onlyKeys(node as unknown as Record<string,unknown>,keys);
        if(node.type==='spline'){
            sources++;
            const slot=bound(node.slot===undefined?0:node.slot,0,2,'Spline source slot');
            if(!Number.isInteger(slot)||occupiedSplineSlots.has(slot))
                throw Error('Geometry Graph Spline slot must be a unique integer 0–2.');
            occupiedSplineSlots.add(slot);
        }
        if(node.type==='meshAsset'){
            meshAssets++;
            const slot=bound(node.slot??0,0,2,'Mesh Asset slot');
            if(!Number.isInteger(slot)||occupiedMeshSlots.has(slot))
                throw Error('Geometry Graph Mesh Asset slot must be an unused integer 0–2.');
            occupiedMeshSlots.add(slot);
        }
        if(node.type==='output')outputs++;
        if(node.type==='offset'){
            bound(node.right??0,-1000,1000,'offset right');
            bound(node.up??0,-1000,1000,'offset up');
        }
        if(node.type==='transform'){
            for(const k of ['translateX','translateY','translateZ'] as const)
                bound(node[k]??0,-1000,1000,'Transform '+k);
            for(const k of ['rotateX','rotateY','rotateZ'] as const)
                bound(node[k]??0,-360,360,'Transform '+k);
            bound(node.pathScale??1,.01,100,'Transform pathScale');
            bound(node.frameRoll===undefined?0:node.frameRoll,-360,360,'Transform frameRoll');
            bound(node.frameTwist===undefined?0:node.frameTwist,-3600,3600,'Transform frameTwist');
            if(node.frameRollKeys!==undefined){
                if(node.frameRoll!==undefined||node.frameTwist!==undefined)
                    throw Error('Geometry Graph Roll keys cannot mix with frameRoll or frameTwist.');
                validateRollKeys(node.frameRollKeys);
            }
            if(node.frameRollSampling!==undefined&&node.frameRollSampling!==0&&node.frameRollSampling!==1)
                throw Error('Geometry Graph frameRollSampling must be integer 0 or 1.');
            if(node.frameRollMode!==undefined){
                const mode=bound(node.frameRollMode,0,1,'Transform frame roll mode');
                if(!Number.isInteger(mode))throw Error('Geometry Graph frameRollMode must be integer 0 or 1.');
            }
        }
        if(node.type==='noise'){
            const rules:Array<[keyof GeometryGraphNode,number,number,number,boolean?]>=[
                ['noiseMode',0,1,0,true],['noiseRight',-1000,1000,0],['noiseUp',-1000,1000,0],['noiseForward',-1000,1000,0],
                ['noiseFrequency',1,64,4,true],['noiseOctaves',1,6,2,true],
                ['noisePersistence',0,1,.5],['noisePhase',-1000,1000,0],
                ['noiseSeed',-2147483647,2147483647,12345,true],['noiseFadeEnds',0,.5,.1],
            ];
            for(const [key,min,max,def,integer] of rules){
                const n=bound(node[key]===undefined?def:node[key],min,max,'Noise '+key);
                if(integer&&!Number.isInteger(n))throw Error('Geometry Graph Noise '+key+' must be an integer.');
            }
        }
        if(node.type==='clip'){
            const begin=bound(node.clipStart===undefined?0:node.clipStart,0,1,'Clip start');
            const end=bound(node.clipEnd===undefined?1:node.clipEnd,0,1,'Clip end');
            if(end-begin<.001-1e-12)throw Error('Geometry Graph Clip requires end >= start + 0.001.');
        }
        if(node.type==='resample'){
            const count=bound(node.resampleSegments===undefined?32:node.resampleSegments,3,1024,'Resample segments');
            if(!Number.isInteger(count))throw Error('Geometry Graph Resample segments must be an integer.');
            if(node.resampleMode!==undefined&&node.resampleMode!==0&&node.resampleMode!==1&&node.resampleMode!==2)
                throw Error('Geometry Graph Resample mode must be integer 0, 1 or 2.');
            rollReductionLimits(node);
        }
        if(node.type==='conform'){
            const h=bound(node.conformRayHeight===undefined?10:node.conformRayHeight,0,10000,'Conform ray height');
            const d=bound(node.conformRayDepth===undefined?50:node.conformRayDepth,0,10000,'Conform ray depth');
            if(h+d<=1e-6)throw Error('Geometry Graph Conform needs a nonzero ray range.');
            bound(node.conformOffset===undefined?0:node.conformOffset,-1000,1000,'Conform offset');
            bound(node.conformMinNormalY===undefined?.3:node.conformMinNormalY,0,1,'Conform normal Y');
            for(const k of ['conformMissing','conformAlign'] as const){
                const n=bound(node[k]===undefined?(k==='conformAlign'?1:0):node[k],0,1,'Conform '+k);
                if(!Number.isInteger(n))throw Error('Geometry Graph Conform mode must be 0 or 1.');
            }
        }
        if(node.type==='mergeMesh'&&node.input===node.meshInputB)
            throw Error('Geometry Graph Merge Mesh requires distinct input nodes.');
        if(node.type==='mergePath'){
            const direction=bound(node.mergeDirection===undefined?0:node.mergeDirection,0,2,'Merge Path direction');
            if(!Number.isInteger(direction))throw Error('Geometry Graph Merge Path direction must be an integer.');
            bound(node.mergeMaxGap===undefined?.05:node.mergeMaxGap,0,10000,'Merge Path max gap');
            bound(node.mergeMaxAngle===undefined?120:node.mergeMaxAngle,0,179,'Merge Path max angle');
            if(node.input===node.pathInputB)throw Error('Geometry Graph Merge Path requires distinct input nodes.');
        }
        if(node.type==='width'){
            if(node.widthKeys!==undefined){
                if(node.multiplier!==undefined||node.midMultiplier!==undefined||
                   node.endMultiplier!==undefined)
                    throw Error('Geometry Graph Width keys cannot mix with legacy multipliers.');
                validateWidthKeys(node.widthKeys);
            }
            bound(node.multiplier??1,.01,20,'width multiplier');
            if(node.midMultiplier!==undefined)
                bound(node.midMultiplier,.01,20,'width mid multiplier');
            if(node.endMultiplier!==undefined)
                bound(node.endMultiplier,.01,20,'width end multiplier');
            if(node.taperMode!==undefined){
                const mode=bound(node.taperMode,0,1,'width taper mode');
                if(!Number.isInteger(mode))
                    throw Error('Geometry Graph width taperMode must be an integer 0 or 1.');
            }
        }
        if((node.type==='ribbon'||node.type==='extrude')&&node.surfaceNormalMode!==undefined&&
           node.surfaceNormalMode!==0&&node.surfaceNormalMode!==1)
            throw Error('Geometry Graph surfaceNormalMode must be integer 0 or 1.');
        if(node.type==='ribbon'){
            bound(node.width??4,.05,100,'ribbon width');
            bound(node.endWidth??0,0,100,'ribbon end width');
            bound(node.uvMetersPerRepeat??5,.01,10000,'UV length');
            bound(node.thickness??0,0,20,'ribbon thickness');
            if(node.capEnds!==undefined&&typeof node.capEnds!=='boolean')
                throw Error('Geometry Graph capEnds must be a boolean.');
            if(node.cornerMode!==undefined&&![0,1].includes(node.cornerMode))
                throw Error('Unsupported Geometry Graph ribbon corner mode.');
        }
        if(node.type==='tube'){
            bound(node.radius??1,.025,50,'Tube radius');
            const segments=bound(node.radialSegments??12,3,32,'Tube radial segments');
            if(!Number.isInteger(segments))
                throw Error('Geometry Graph Tube radial segments must be an integer.');
            bound(node.uvMetersPerRepeat??5,.01,10000,'Tube UV length');
            if(node.capEnds!==undefined&&typeof node.capEnds!=='boolean')
                throw Error('Geometry Graph Tube capEnds must be a boolean.');
        }
        if(node.type==='extrude'){
            if(node.profileMaterials!==undefined)validateProfileMaterialMapping(node.profileMaterials);
            if(node.profileInterpolation!==undefined){
                const mode=bound(node.profileInterpolation,0,2,'Profile interpolation');
                if(!Number.isInteger(mode)||node.profileKeys===undefined)
                    throw Error('Geometry Graph Profile interpolation requires keys and an integer mode 0–2.');
            }
            if(node.profileKeys!==undefined){
                if(node.profileSlot!==undefined)throw Error('Geometry Graph Profile keys cannot mix with profileSlot.');
                validateProfileKeys(node.profileKeys);
            }
            if(node.profileSlot!==undefined){
                const slot=bound(node.profileSlot,0,2,'Extrude profileSlot');
                if(!Number.isInteger(slot))throw Error('Geometry Graph Extrude profileSlot must be an integer.');
            }
            bound(node.width??1,.05,100,'Extrude width');
            bound(node.height??1,.05,100,'Extrude height');
            const shape=bound(node.profileShape??0,0,2,'Extrude profileShape');
            if(!Number.isInteger(shape))
                throw Error('Geometry Graph Extrude profileShape must be an integer.');
            bound(node.uvMetersPerRepeat??5,.01,10000,'Extrude UV length');
            if(node.capEnds!==undefined&&typeof node.capEnds!=='boolean')
                throw Error('Geometry Graph Extrude capEnds must be a boolean.');
        }
        if(node.type==='meshDeform'){
            const axis=bound(node.axis??2,0,2,'Mesh Deform axis');
            if(!Number.isInteger(axis))throw Error('Geometry Graph Mesh Deform axis must be X, Y, or Z.');
            bound(node.width??1,.05,100,'Mesh Deform width');
            bound(node.height??1,.05,100,'Mesh Deform height');
            const preset=bound(node.deformShape??0,0,1,'Mesh Deform shape');
            const segments=bound(node.segments??12,2,64,'Mesh Deform segments');
            const repeats=bound(node.repeats??1,1,16,'Mesh Deform repeats');
            const layout=bound(node.repeatLayout??0,0,1,'Mesh Deform repeat layout');
            const uv=bound(node.uvMode??2,0,2,'Mesh Deform UV mode');
            if(!Number.isInteger(preset)||!Number.isInteger(segments)||
               !Number.isInteger(repeats)||!Number.isInteger(layout)||
               !Number.isInteger(uv))
                throw Error('Geometry Graph Mesh Deform shape, segments, repeats, repeatLayout and uvMode must be integers.');
            // 0 keeps native source-axis length; positive override is local units.
            const tileLength=bound(node.tileLength??0,0,10000,'Mesh Deform tile length');
            if(tileLength>0&&tileLength<.01)
                throw Error('Geometry Graph tileLength must be 0 or >= 0.01.');
            bound(node.uvMetersPerRepeat??5,.01,10000,'Mesh Deform UV length');
        }
        table.set(node.id,{...node,...(node.profileKeys===undefined?{}:{profileKeys:node.profileKeys.map(k=>({...k}))}),
            ...(node.profileMaterials===undefined?{}:{profileMaterials:validateProfileMaterialMapping(node.profileMaterials)})});
    }
    if(sources<1||sources>3||meshAssets>3||(!multi&&outputs!==1)||
       (multi&&(outputs<2||outputs>4))||table.get(graph.output)?.type!=='output')
        throw Error('Geometry Graph requires 1–3 spline sources, one v1 output or 2–4 v2 outputs, and a valid default output.');
    for(const node of table.values()){
        for(const port of geometryInputPorts(node.type)){
            const sourceId=node[port.key];
            if(sourceId===undefined&&!port.required)continue;
            if(typeof sourceId!=='string'||!table.has(sourceId))
                throw Error('Missing Geometry Graph input '+node.id+'.'+port.key+'.');
            if(nodePort(table.get(sourceId)!.type)!==port.type)
                throw Error('Geometry Graph type mismatch at '+node.id+'.'+port.key+'.');
        }
    }
    const state=new Map<string,number>(),order:GeometryGraphNode[]=[];
    const visit=(id:string):void=>{
        const flag=state.get(id)||0;
        if(flag===1)throw Error('Geometry Graph cycle detected at '+id+'.');
        if(flag===2)return;
        state.set(id,1);
        const node=table.get(id)!;
        for(const link of geometryInputLinks(node))visit(link.sourceId);
        state.set(id,2);order.push(node);
    };
    visit(graph.output);
    const outputIds=Array.from(table.values()).filter(n=>n.type==='output')
        .map(n=>n.id).sort();
    if(multi)for(const id of outputIds)visit(id);
    if(order.length!==table.size)
        throw Error('Geometry Graph contains disconnected nodes. Connect or remove them.');
    return multi?
        {nodes:order,output:graph.output,version:2,outputs:outputIds}:
        {nodes:order,output:graph.output};
}
/** String is stored as a serialized component property: bound size and reject
 * prototype/dynamic fields before processing. No eval or arbitrary callbacks.
 */
export function parseGeometryGraph(text:string):GeometryGraphPlan{
    if(typeof text!=='string'||text.length<2||text.length>16384)
        throw Error('Geometry Graph JSON must be 2–16384 characters.');
    let raw:unknown;
    try{raw=JSON.parse(text);}catch{throw Error('Invalid Geometry Graph JSON syntax.');}
    return compileGeometryGraph(raw as GeometryGraph);
}
function validateFrames(context:GeometryGraphSplineSource):void{
    if(!context||typeof context.revision!=='string'||context.revision.length<1||
       context.revision.length>8192||typeof context.closed!=='boolean'||
       !Array.isArray(context.frames)||context.frames.length<2||
       context.frames.length>1025)
        throw Error('Geometry Graph requires 2–1025 bounded source frames and a revision.');
    let previous=-Infinity;
    for(const f of context.frames){
        if(!f||![f.position,f.forward,f.right,f.up].every(vec)||
           !finite(f.distance)||f.distance<0||f.distance<previous||
           f.distance>1e9)
            throw Error('Geometry Graph source frames contain invalid or unordered geometry.');
        previous=f.distance;
    }
}
function validateMesh(m:RoadGeometry):void{
    const vertices=m.positions.length/3;
    if(m.sourceVertexIds!==undefined&&(!Array.isArray(m.sourceVertexIds)||m.sourceVertexIds.length!==vertices||
       Array.from(m.sourceVertexIds).some(i=>!Number.isInteger(i)||i<0||i>=vertices)))
        throw Error('Geometry Graph generated invalid source vertex adjacency.');
    if(m.sourceUvs!==undefined&&(!Array.isArray(m.sourceUvs)||m.sourceUvs.length!==vertices*2||
       Array.from(m.sourceUvs).some(x=>!finite(x)||Math.abs(x)>1e8)))
        throw Error('Geometry Graph generated invalid source UV stream.');
    if(m.triangleMaterialSlots!==undefined&&(!Array.isArray(m.triangleMaterialSlots)||
       m.triangleMaterialSlots.length!==m.indices.length/3||Array.from(m.triangleMaterialSlots).some(s=>!Number.isInteger(s)||s<0||s>3)))
        throw Error('Geometry Graph generated invalid material mapping.');
    if(!Number.isInteger(vertices)||vertices<4||vertices>65536||
       m.normals.length!==m.positions.length||m.uvs.length!==vertices*2||
       m.indices.length<3||m.indices.length>393216||
       m.indices.length%3!==0||
       ![...m.positions,...m.normals,...m.uvs].every(x=>finite(x)&&Math.abs(x)<=1e8)||
       m.indices.some(i=>!Number.isInteger(i)||i<0||i>=vertices))
        throw Error('Geometry Graph generated invalid or oversized mesh geometry.');
}
/** Combine generated meshes in their common renderer-local space. No welding,
 * normal recomputation, UV remapping or material inference. Budget before
 * allocating arrays; no spread into function arguments (large mesh safe).
 */
function mergeMeshGeometry(a:RoadGeometry,b:RoadGeometry):RoadGeometry{
    const base=a.positions.length/3,vertices=base+b.positions.length/3;
    const indices=a.indices.length+b.indices.length;
    if(vertices>65536||indices>393216||vertices*32+indices*2>8*1024*1024)
        throw Error('Geometry Graph Merge Mesh exceeds combined geometry budget (65536 vertices / 393216 indices).');
    const result:RoadGeometry={
        positions:a.positions.concat(b.positions),
        normals:a.normals.concat(b.normals),
        uvs:a.uvs.concat(b.uvs),
        ...(a.sourceUvs!==undefined||b.sourceUvs!==undefined?
            {sourceUvs:(a.sourceUvs??a.uvs).concat(b.sourceUvs??b.uvs)}:{}),
        ...(a.sourceVertexIds!==undefined||b.sourceVertexIds!==undefined?
            {sourceVertexIds:(a.sourceVertexIds??Array.from({length:base},(_,i)=>i)).concat(
                (b.sourceVertexIds??Array.from({length:b.positions.length/3},(_,i)=>i)).map(i=>i+base))}:{}),
        indices:a.indices.concat(b.indices.map(i=>i+base)),
        // A merged mesh has no single ring/band topology.
        bands:0,ringCount:0,
    };
    validateMesh(result);
    return result;
}
export interface GeometryGraphMetrics {computed:number;reused:number;nodes:number}
/** Timings measure synchronous per-node graph evaluation only; they exclude
 * Bezier frame sampling, graph compilation, mesh uploads and gizmo generation.
 * Cached nodes report zero compute time rather than misleading elapsed time.
 */
export interface GeometryNodeTiming {
    id:string;type:GeometryNodeType;cached:boolean;durationMs:number;
}
export interface GeometryGraphProfile {
    totalMs:number;computed:number;reused:number;nodes:GeometryNodeTiming[];
}
const defaultProfileClock=():number=>{
    const p=(globalThis as unknown as {performance?:{now?:()=>number}}).performance;
    return typeof p?.now==='function'?p.now():Date.now();
};
const elapsedMs=(start:number,end:number):number=>{
    if(!finite(start)||!finite(end))return 0;
    return Math.round(Math.min(60000,Math.max(0,end-start))*1000)/1000;
};
/** Atomic per-node cache. If any node fails, previous cache/output remain valid.
 * A downstream node recomputes iff its own settings or an input version changes.
 */
export class GeometryGraphRunner {
    private cache=new Map<string,CacheEntry>();
    private sequence=0;
    private last:GeometryGraphMetrics={computed:0,reused:0,nodes:0};
    private profileEnabled=false;
    private lastProfile:GeometryGraphProfile|null=null;
    constructor(private readonly profileClock:()=>number=defaultProfileClock){}
    get metrics():GeometryGraphMetrics{return {...this.last};}
    /** Detached reports from last successful evaluation, including cache hits. */
    get rollSamplingDiagnostics():GeometryRollSamplingDiagnostic[]{
        return Array.from(this.cache.values()).flatMap(entry=>entry.rollSampling?[{...entry.rollSampling}]:[]);
    }
    /** Per-node reports from last successful evaluation, including warm hits. */
    get rollReductionDiagnostics():GeometryRollReductionDiagnostic[]{
        return Array.from(this.cache.values()).flatMap(entry=>entry.rollReduction?
            [copyRollReduction(entry.rollReduction)]:[]);
    }
    /** Generator-boundary LOD reports from the last successful evaluation.
     * Full-resolution runs have no implicit LOD reports. Detached on read. */
    get rollLodDiagnostics():GeometryRollLodDiagnostic[]{
        return Array.from(this.cache.values()).flatMap(entry=>entry.rollLod?
            [{...entry.rollLod,stages:entry.rollLod.stages.map(copyRollReduction),
                ...(entry.rollLod.profile?{profile:{...entry.rollLod.profile,regions:entry.rollLod.profile.regions.map(r=>({...r}))}}:{})}]:[]);
    }
    /** Detached ordinary mixed-graph reports from the last successful evaluation. */
    get ordinaryLodDiagnostics():GeometryOrdinaryLodDiagnostic[]{
        return Array.from(this.cache.values()).flatMap(entry=>entry.ordinaryLod?[{...entry.ordinaryLod}]:[]);
    }
    /** Scalar counts of an evaluated generated mesh (including output aliases).
     * No vertex array copy and no reference to mutable cached geometry. */
    getMeshStatistics(nodeId:string):GeometryGraphMeshStatistics|null{
        const value=this.cache.get(nodeId)?.value;
        if(value?.kind!=='mesh')return null;
        const {positions,indices}=value.geometry;
        return {id:nodeId,vertices:positions.length/3,indices:indices.length,triangles:indices.length/3};
    }
    /** Bounded detached snapshot of one cached protected path, or null.
     * Authored progress/travel refer to the originating Transform, not
     * current arc-length-normalized progress or measured basis rotation.
     * Never expose mutable cached frames or the shared curve descriptor. */
    getRollPathProvenance(nodeId:string):GeometryRollPathProvenance|null{
        const value=this.cache.get(nodeId)?.value;
        if(value?.kind!=='path'||value.varyingRoll!=='adaptive')return null;
        const first=value.frames[0].rollProvenance;
        if(!first||value.frames.some(f=>f.rollProvenance?.curve!==first.curve))
            throw Error('Geometry Graph protected path lost authored Roll provenance.');
        return {originId:first.curve.originId,closed:value.closed,frames:value.frames.map(f=>{
            const {progress,degrees,travelDegrees,keyIndex,interpolated}=f.rollProvenance!;
            return {distance:f.distance,progress,degrees,travelDegrees,keyIndex,interpolated};
        })};
    }
    /** Null before first profiled success. Clone all arrays to protect cache. */
    get profile():GeometryGraphProfile|null{
        const p=this.lastProfile;
        return p?{...p,nodes:p.nodes.map(n=>({...n}))}:null;
    }
    setProfilingEnabled(enabled:boolean):void{this.profileEnabled=enabled===true;}
    clear():void{this.cache.clear();this.lastProfile=null;}
    evaluate(plan:GeometryGraphPlan,context:GeometryGraphContext,
        selectedOutputId?:string):RoadGeometry{
        // Compile the supplied plan afresh for defensiveness against JS mutation.
        const checked=compileGeometryGraph({
            version:plan.version??1,nodes:plan.nodes,output:plan.output,
        });
        const rollLod=context.rollLodLevel;
        if(rollLod!==undefined&&(rollLod!==1&&rollLod!==2||!supportsRollAwareGraphLod(checked.nodes)))
            throw Error('Geometry Graph Roll LOD requires an eligible adaptive graph and visual level 1 or 2.');
        const requested=selectedOutputId===undefined||selectedOutputId===''?
            checked.output:selectedOutputId;
        if(requested!==checked.output&&
           !(checked.outputs?.includes(requested)))
            throw Error('Geometry Graph selected Output Node does not exist: '+String(requested));
        const splineSlots=new Map<number,GeometryGraphSplineSource>();
        if(context.splineSources!==undefined&&(!Array.isArray(context.splineSources)||context.splineSources.length>3))
            throw Error('Geometry Graph accepts at most three spline source slots.');
        for(const node of checked.nodes)if(node.type==='spline'){
            const slot=node.slot??0;
            const source=context.splineSources===undefined?(slot===0?context:undefined):context.splineSources[slot];
            if(!source)throw Error('Geometry Graph missing Spline source slot '+slot+'.');
            validateFrames(source);splineSlots.set(slot,source);
        }
        const noiseField=checked.nodes.some(n=>n.type==='noise'&&n.noiseMode===1)?compileGraphNoiseField(context.noiseField):undefined;
        const noiseKey=noiseField?JSON.stringify(noiseField):null;
        const next=new Map<string,CacheEntry>();
        let computed=0,reused=0;
        const timings:GeometryNodeTiming[]|null=this.profileEnabled?[]:null;
        let totalMs=0;
        const seqBase=this.sequence;
        try{
            for(const node of checked.nodes){
                const inputs=new Map<GeometryInputKey,CacheEntry>();
                for(const link of geometryInputLinks(node)){
                    const entry=next.get(link.sourceId);
                    if(!entry)throw Error('Geometry Graph dependency not evaluated: '+node.id+'.'+link.port.key);
                    inputs.set(link.port.key,entry);
                }
                const input=inputs.get('input');
                const splineSource=node.type==='spline'?splineSlots.get(node.slot??0):undefined;
                const rollLodGenerator=rollLod!==undefined&&['ribbon','tube','extrude'].includes(node.type);
                const key=JSON.stringify([
                    node,
                    rollLodGenerator?[rollLod,context.worldUvLinear??null]:null,
                    splineSource?.revision??null,
                    splineSource?.closed??null,
                    node.type==='meshAsset'?
                        (context.meshRevisions?.[node.slot??0]??
                         ((node.slot??0)===0?context.meshRevision:null)):null,
                    geometryInputPorts(node.type).map(port=>[port.key,inputs.get(port.key)?.version??null]),
                    graphProfileSlots(node).map(slot=>[slot,context.profileRevisions?.[slot]??null]),
                    ['transform','noise','clip','resample','conform','mergePath'].includes(node.type)?context.worldUvLinear??null:null,
                    node.type==='noise'&&node.noiseMode===1?noiseKey:null,
                    node.type==='conform'?[context.conformSurface?.revision??null,context.conformSurface?.origin??null,context.conformSurface?.targetCount??null]:null,
                    // World-space Profile UV also depends on this transform.
                    // It invalidates its Extrude branch even when a pure Core
                    // caller changes matrix without changing frame revision.
                    node.type==='extrude'&&((node.profileInterpolation??0)!==0||
                        graphProfileSlots(node).some(slot=>context.profileUVs?.[slot]?.uWorldSpace===true))?
                            context.worldUvLinear??null:null,
                ]);
                const prior=this.cache.get(node.id);
                if(prior?.key===key){
                    next.set(node.id,prior);reused++;
                    if(timings)timings.push({id:node.id,type:node.type,cached:true,durationMs:0});
                    continue;
                }
                const start=timings?this.profileClock():0;
                let source=input?.value;
                const secondaryPath=inputs.get('pathInputB')?.value;
                assertRollDownstreamSafe(node,source,secondaryPath);
                let rollLodReport:GeometryRollLodDiagnostic|undefined;
                let ordinaryLodReport:GeometryOrdinaryLodDiagnostic|undefined;
                let profileLodSections:ReadonlyArray<GraphAuthoredProfile>|undefined;
                if(rollLodGenerator){
                    if(source?.kind!=='path')throw Error('Geometry Graph Roll LOD lost path input.');
                    if(source.varyingRoll==='adaptive'){
                        if(node.type==='extrude'&&node.profileKeys){
                            if(source.reductionHistory)throw Error('Geometry Graph keyed Profile LOD cannot combine authored reduction history.');
                            const sampled=sampleProfileKeys(node,source,context);
                            const {policy,error:profileError}=profileLodVertexError(node,sampled.frames,sampled.sections,context.worldUvLinear);
                            const {mandatory,keyBrackets,transitionSamples,uvLayoutRings}=protectProfileLodRings(node,sampled.frames,sampled.sections,!!profileError);
                            const byFrame=new Map(sampled.frames.map((f,i)=>[f,sampled.sections[i]]));
                            const result=reduceRollLodPath({...source,frames:sampled.frames},node.id,rollLod!,context.worldUvLinear,mandatory,profileError);
                            source=result.path;rollLodReport=result.report;
                            rollLodReport.profile={policy,keyBrackets,transitionSamples,uvLayoutRings,
                                regions:profileLodRegions(node,sampled.frames,result.path.frames,mandatory)};
                            profileLodSections=result.path.frames.map(f=>{
                                const section=byFrame.get(f);
                                if(!section)throw Error('Geometry Graph Profile LOD lost a sampled section.');
                                return section;
                            });
                        }else{
                            const result=reduceRollLodPath(source,node.id,rollLod!,context.worldUvLinear);
                            source=result.path;rollLodReport=result.report;
                        }
                    }else if(source.varyingRoll===undefined){
                        const result=reduceOrdinaryMixedLodPath(source,node.id,rollLod!);
                        source=result.path;ordinaryLodReport=result.report;
                    }else throw Error('Geometry Graph Roll LOD cannot reduce sampled-only roll.');
                }
                let value:GraphValue;
                let rollSampling:GeometryRollSamplingDiagnostic|undefined;
                let rollReduction:GeometryRollReductionDiagnostic|undefined;
                if(node.type==='spline'){
                    value={kind:'path',frames:deepCopyFrames(splineSource!.frames),closed:splineSource!.closed};
                }else if(node.type==='meshAsset'){
                    const slot=node.slot??0;
                    const revision=context.meshRevisions?.[slot]??
                        (slot===0?context.meshRevision:undefined);
                    if(typeof revision!=='string'||!revision||revision.length>256)
                        throw Error('Graph meshAsset slot '+slot+' requires a bounded mesh revision.');
                    const imported=context.meshSources?.[slot]??
                        (slot===0?context.meshSource:undefined);
                    validateImportedMesh(imported);
                    const data=imported!;
                    value={kind:'meshSource',geometry:{
                        positions:data.positions.slice(),indices:data.indices.slice(),
                        uvs:data.uvs?.slice(),normals:data.normals?.slice(),
                    }};
                }else if(node.type==='offset'){
                    if(source?.kind!=='path')throw Error('Geometry Graph offset input is not a path.');
                    const right=node.right??0,up=node.up??0;
                    value={kind:'path',closed:source.closed,frames:source.frames.map(f=>({
                        ...f,position:{
                            x:f.position.x+f.right.x*right+f.up.x*up,
                            y:f.position.y+f.right.y*right+f.up.y*up,
                            z:f.position.z+f.right.z*right+f.up.z*up,
                        },
                    }))};
                }else if(node.type==='transform'){
                    if(source?.kind!=='path')throw Error('Geometry Graph Transform input is not a path.');
                    const transformed=transformPath(source,node,context.worldUvLinear);
                    const refined=refineRollSampling(transformed,node,context.worldUvLinear);
                    value=rollPath(refined,node);
                    rollSampling=diagnoseRollSampling(refined,node);
                    if(rollSampling&&node.frameRollSampling===1){
                        if(rollSampling.overBudgetSegments>0)
                            throw Error('Geometry Graph adaptive Roll cannot meet angular budget at sampled distance precision.');
                        rollSampling.originalSampledSegments=transformed.frames.length-1;
                    }
                }else if(node.type==='noise'){
                    if(source?.kind!=='path')throw Error('Geometry Graph Noise input is not a path.');
                    value=noisePath(source,node,context.worldUvLinear,node.noiseMode===1?noiseField:undefined);
                }else if(node.type==='reverse'){
                    if(source?.kind!=='path')throw Error('Geometry Graph Reverse input is not a path.');
                    value=reversePath(source);
                }else if(node.type==='clip'){
                    if(source?.kind!=='path')throw Error('Geometry Graph Clip input is not a path.');
                    value=clipPath(source,node,context.worldUvLinear);
                }else if(node.type==='resample'){
                    if(source?.kind!=='path')throw Error('Geometry Graph Resample input is not a path.');
                    if(node.resampleMode===2){
                        const result=reduceRollRings(source,node,context.worldUvLinear);
                        value=result.path;rollReduction=result.report;
                    }else value=resamplePath(source,node,context.worldUvLinear);
                }else if(node.type==='conform'){
                    if(source?.kind!=='path')throw Error('Geometry Graph Conform input is not a path.');
                    value=conformPath(source,node,context);
                }else if(node.type==='mergePath'){
                    const second=inputs.get('pathInputB')?.value;
                    if(source?.kind!=='path'||second?.kind!=='path')
                        throw Error('Geometry Graph Merge Path requires two Path inputs.');
                    value=mergePaths(source,second,node,context.worldUvLinear);
                }else if(node.type==='width'){
                    if(source?.kind!=='path')throw Error('Geometry Graph width input is not a path.');
                    const keys=node.widthKeys;
                    const start=keys?keys[0].multiplier:node.multiplier??1;
                    const end=keys?keys[keys.length-1].multiplier:node.endMultiplier??start;
                    const middle=node.midMultiplier??(start+end)/2;
                    const eased=node.taperMode===1;
                    if(source.closed&&Math.abs(start-end)>1e-8)
                        throw Error('Geometry Graph closed spline Width curve requires equal Start and End multipliers.');
                    const frames=source.frames;
                    const first=frames[0].distance,last=frames[frames.length-1].distance;
                    const span=last-first;
                    if(span<1e-8&&(keys?
                        keys.some(key=>Math.abs(key.multiplier-start)>1e-8):
                        Math.abs(start-middle)>1e-8||Math.abs(middle-end)>1e-8))
                        throw Error('Geometry Graph Width curve needs nonzero spline length.');
                    const smooth=(t:number):number=>eased?t*t*(3-2*t):t;
                    value={kind:'path',closed:source.closed,frames:frames.map(f=>{
                        const t=span>1e-8?
                            Math.min(1,Math.max(0,(f.distance-first)/span)):0;
                        let taper:number;
                        if(keys){
                            let nextIndex=1;
                            while(nextIndex<keys.length-1&&t>keys[nextIndex].progress)
                                nextIndex++;
                            const before=keys[nextIndex-1],after=keys[nextIndex];
                            const local=(t-before.progress)/(after.progress-before.progress);
                            taper=before.multiplier+(after.multiplier-before.multiplier)*
                                smooth(Math.min(1,Math.max(0,local)));
                        }else{
                            const part=t<=.5?smooth(t*2):smooth((t-.5)*2);
                            taper=t<=.5?
                                start+(middle-start)*part:
                                middle+(end-middle)*part;
                        }
                        const widthFactor=f.widthFactor*taper;
                        if(!Number.isFinite(widthFactor)||
                           widthFactor<1e-4||widthFactor>1000)
                            throw Error('Geometry Graph Width curve produced invalid frame scale.');
                        return {...f,widthFactor};
                    })};
                }else if(node.type==='ribbon'){
                    if(source?.kind!=='path')throw Error('Geometry Graph ribbon input is not a path.');
                    const width=node.width??4,thickness=node.thickness??0;
                    const frames=source.frames;
                    const settings={
                        width,endWidth:node.endWidth??0,
                        shoulderWidth:0,shoulderDrop:0,curbWidth:0,curbHeight:0,
                        thickness,capEnds:node.capEnds??false,
                        uvLength:node.uvMetersPerRepeat??5,
                        startProgress:0,endProgress:1,
                        widthAt:(i:number)=>frames[i].widthFactor,
                        cornerMode:(node.cornerMode??0) as RoadCornerMode,
                        correctReflectedBasis:true,
                        surfaceNormalMode:node.surfaceNormalMode,
                    };
                    const geometry=buildRoadGeometry(frames,settings,source.closed);
                    validateMesh(geometry);
                    value={kind:'mesh',geometry};
                }else if(node.type==='tube'){
                    if(source?.kind!=='path')throw Error('Geometry Graph Tube input is not a path.');
                    const geometry=buildTubeGeometry(source.frames,{
                        radius:node.radius??1,
                        radialSegments:node.radialSegments??12,
                        uvMetersPerRepeat:node.uvMetersPerRepeat??5,
                        capEnds:node.capEnds??false,
                    },source.closed);
                    validateMesh(geometry);
                    value={kind:'mesh',geometry};
                }else if(node.type==='extrude'){
                    if(source?.kind!=='path')throw Error('Geometry Graph Extrude input is not a path.');
                    let authored:ReadonlyArray<Readonly<GraphProfilePoint>>|undefined;
                    let authoredUV:Readonly<GraphProfileUV>|undefined;
                    let authoredHoles:ReadonlyArray<ReadonlyArray<Readonly<GraphProfilePoint>>>|undefined;
                    let authoredOuterContours:ReadonlyArray<ReadonlyArray<Readonly<GraphProfilePoint>>>|undefined;
                    let authoredOuterHoles:ReadonlyArray<ReadonlyArray<ReadonlyArray<Readonly<GraphProfilePoint>>>>|undefined;
                    let profileSections:ReadonlyArray<GraphAuthoredProfile>|undefined;
                    let extrusionFrames=source.frames;
                    if(profileLodSections){
                        profileSections=profileLodSections;
                    }else if(node.profileKeys){
                        const sampled=sampleProfileKeys(node,source,context);
                        extrusionFrames=sampled.frames;profileSections=sampled.sections;
                    }else if(node.profileSlot!==undefined){
                        const slot=node.profileSlot,revision=context.profileRevisions?.[slot];
                        if(typeof revision!=='string'||!revision||revision.length>32768)
                            throw Error('Graph Profile Asset slot '+slot+' requires a valid revision.');
                        const profile=parseGraphProfileAsset({format:'cocos-splines/profile',
                            version:1,points:context.profileSources?.[slot],
                            ...(context.profileHoles?.[slot]===undefined?{}:{holes:context.profileHoles[slot]}),
                            ...(context.profileOuterContours?.[slot]===undefined?{}:{outerContours:context.profileOuterContours[slot]}),
                            ...(context.profileOuterHoles?.[slot]===undefined?{}:{outerHoles:context.profileOuterHoles[slot]}),
                            ...(context.profileUVs?.[slot]===undefined?{}:{uv:context.profileUVs[slot]})});
                        authored=profile.points;authoredUV=profile.uv;authoredHoles=profile.holes;authoredOuterContours=profile.outerContours;authoredOuterHoles=profile.outerHoles;
                    }
                    const geometry=buildProfileExtrudeGeometry(extrusionFrames,{
                        width:node.width??1,height:node.height??1,
                        profileShape:(node.profileShape??0) as GraphProfileShape,
                        surfaceNormalMode:node.surfaceNormalMode,
                        profile:authored,profileSections,profileMaterials:node.profileMaterials,profileUV:authoredUV,profileHoles:authoredHoles,profileOuterContours:authoredOuterContours,profileOuterHoles:authoredOuterHoles,
                        worldUvLinear:context.worldUvLinear,
                        uvMetersPerRepeat:node.uvMetersPerRepeat??5,
                        capEnds:node.capEnds??false,
                    },source.closed);
                    validateMesh(geometry);
                    value={kind:'mesh',geometry};
                }else if(node.type==='meshDeform'){
                    if(source?.kind!=='path')throw Error('Geometry Graph Mesh Deform input is not a path.');
                    const meshSource=inputs.get('meshInput')?.value;
                    if(node.meshInput&&meshSource?.kind!=='meshSource')
                        throw Error('Geometry Graph meshInput did not resolve to a Mesh Asset.');
                    const geometry=buildGraphMeshDeformGeometry(source.frames,{
                        width:node.width??1,
                        height:node.height??1,
                        deformShape:node.deformShape??0,
                        axis:node.axis??2,
                        segments:node.segments??12,
                        repeats:node.repeats??1,
                        repeatLayout:node.repeatLayout??0,
                        tileLength:node.tileLength??0,
                        uvMode:node.uvMode??2,
                        uvMetersPerRepeat:node.uvMetersPerRepeat??5,
                    },source.closed,meshSource?.kind==='meshSource'?meshSource.geometry:undefined);
                    validateMesh(geometry);
                    value={kind:'mesh',geometry};
                }else if(node.type==='mergeMesh'){
                    const second=inputs.get('meshInputB')?.value;
                    if(source?.kind!=='mesh'||second?.kind!=='mesh')
                        throw Error('Geometry Graph Merge Mesh requires two generated Mesh inputs.');
                    value={kind:'mesh',geometry:mergeMeshGeometry(source.geometry,second.geometry)};
                }else{
                    if(source?.kind!=='mesh')throw Error('Geometry Graph output input is not a mesh.');
                    value=source;
                }
                // Propagate provenance centrally across every path operation.
                // Copy the wrapper (no mutation of upstream cached paths).
                if(value.kind==='path'){
                    const a=source?.kind==='path'?source.varyingRoll:undefined;
                    const b=secondaryPath?.kind==='path'?secondaryPath.varyingRoll:undefined;
                    const inherited=a==='adaptive'||b==='adaptive'?'adaptive':a??b;
                    const varyingRoll=node.type==='transform'&&hasVaryingRoll(node)?
                        (node.frameRollSampling===1?'adaptive':'sampled'):inherited;
                    const history=source?.kind==='path'?source.reductionHistory:undefined;
                    if(history&&!(node.type==='resample'&&node.resampleMode===2)){
                        // Identity operations preserve the reference; any
                        // changed path must not silently start a new budget.
                        value={...value,reductionHistory:value===source?history:{...history,blocked:true}};
                    }
                    if(varyingRoll!==undefined)value={...value,varyingRoll};
                    if(varyingRoll==='adaptive'){
                        const curve=value.frames[0].rollProvenance?.curve;
                        if(!curve||value.frames.some(f=>f.rollProvenance?.curve!==curve))
                            throw Error('Geometry Graph protected path lost authored Roll provenance.');
                    }
                }
                // The internal values are not exposed to callers; only a clone
                // is returned from the selected output.
                next.set(node.id,{key,version:++this.sequence,value,rollSampling,rollReduction,rollLod:rollLodReport,ordinaryLod:ordinaryLodReport});
                computed++;
                if(timings){
                    const durationMs=elapsedMs(start,this.profileClock());
                    totalMs+=durationMs;
                    timings.push({id:node.id,type:node.type,cached:false,durationMs});
                }
            }
            const result=next.get(requested)?.value;
            if(result?.kind!=='mesh')throw Error('Geometry Graph output was not a mesh.');
            // Commit the cache and profile only after successful cloning.
            // A failed graph evaluation keeps the last successful report.
            const output=meshCopy(result.geometry);
            this.cache=next;
            this.last={computed,reused,nodes:checked.nodes.length};
            if(timings)this.lastProfile={
                totalMs:Math.round(totalMs*1000)/1000,
                computed,reused,nodes:timings,
            };
            return output;
        }catch(error){
            this.sequence=seqBase;throw error;
        }
    }
    /** Compute and clone every declared output in one bounded, atomic pass.
     * Renderer consumers can instead request a single output via evaluate().
     */
    evaluateOutputs(plan:GeometryGraphPlan,context:GeometryGraphContext):
        Record<string,RoadGeometry>{
        const checked=compileGeometryGraph({
            version:plan.version??1,nodes:plan.nodes,output:plan.output,
        });
        this.evaluate(checked,context);
        const meshes:Record<string,RoadGeometry>={};
        for(const id of checked.outputs??[checked.output]){
            const value=this.cache.get(id)?.value;
            if(value?.kind!=='mesh')
                throw Error('Geometry Graph output was not a mesh: '+id);
            meshes[id]=meshCopy(value.geometry);
        }
        return meshes;
    }
}
