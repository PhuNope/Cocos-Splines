'use strict';
/**
 * Portable, versioned, geometry-only JSON. No node UUIDs, prefab refs or
 * arbitrary component payloads are deserialized. The resolved cubic handles
 * are expressed in the SplineContainer's LOCAL coordinates.
 */
const FORMAT='cocos-splines/geometry';
const VERSION=1,MAX_BYTES=200000,MAX_KNOTS=256,MAX_ABS=10000000;
const AXIS_EPS=1e-7;
function obj(v){return v!==null&&typeof v==='object'&&!Array.isArray(v);}
function number(n){return typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=MAX_ABS;}
function vector(v,size,label){
    if(!Array.isArray(v)||v.length!==size||v.some(n=>!number(n)))
        throw Error(label+' must be a finite '+size+'-element array within ±1e7.');
    return v.slice();
}
function fromVec(v,label){
    if(!obj(v))throw Error(label+' must be a vector object.');
    return vector([v.x,v.y,v.z],3,label);
}
function fromQuat(v,label){
    if(!obj(v))throw Error(label+' must be a quaternion object.');
    return vector([v.x,v.y,v.z,v.w],4,label);
}
function checkQuaternion(v){
    const len=Math.hypot(...v);
    if(Math.abs(len-1)>1e-3)throw Error('Spline local rotation quaternion must be normalized.');
}
function parseModel(model){
    if(!obj(model)||model.format!==FORMAT||model.version!==VERSION||
        model.space!=='container-local')
        throw Error('Unsupported spline JSON format/version/space. Expected cocos-splines/geometry v1.');
    if(!Number.isInteger(model.dimension)||model.dimension<0||model.dimension>2)
        throw Error('Spline dimension must be 0 (3D), 1 (XY2D) or 2 (XZ2D).');
    if(typeof model.closed!=='boolean'||typeof model.reversed!=='boolean')
        throw Error('closed and reversed must be Boolean.');
    if(!Number.isInteger(model.samplesPerCurve)||model.samplesPerCurve<4||
        model.samplesPerCurve>256)
        throw Error('samplesPerCurve must be an integer from 4 to 256.');
    if(!obj(model.localTransform))throw Error('Missing localTransform.');
    const root={
        position:vector(model.localTransform.position,3,'localTransform.position'),
        rotation:vector(model.localTransform.rotation,4,'localTransform.rotation'),
        scale:vector(model.localTransform.scale,3,'localTransform.scale'),
    };
    checkQuaternion(root.rotation);
    if(!Array.isArray(model.knots)||model.knots.length<2||model.knots.length>MAX_KNOTS)
        throw Error('Spline JSON requires 2–256 Knots.');
    const knots=model.knots.map((k,index)=>{
        if(!obj(k))throw Error('Invalid Knot at '+index);
        const p=vector(k.position,3,'knot '+index+' position');
        const ti=vector(k.tangentIn,3,'knot '+index+' tangentIn');
        const to=vector(k.tangentOut,3,'knot '+index+' tangentOut');
        const hidden=model.dimension===1?2:model.dimension===2?1:-1;
        if(hidden!==-1&&[p[hidden],ti[hidden],to[hidden]].some(v=>Math.abs(v)>AXIS_EPS))
            throw Error('Knot '+index+' has values outside its 2D local plane.');
        return {position:p,tangentIn:ti,tangentOut:to};
    });
    return {format:FORMAT,version:VERSION,space:'container-local',
        dimension:model.dimension,closed:model.closed,reversed:model.reversed,
        samplesPerCurve:model.samplesPerCurve,localTransform:root,knots};
}
function parseSplineJSON(input){
    if(typeof input!=='string'||input.length<2||input.length>MAX_BYTES)
        throw Error('Spline JSON text must be 2–200,000 characters.');
    let json;
    try{json=JSON.parse(input);}catch(e){throw Error('Invalid spline JSON syntax.');}
    return parseModel(json);
}
function serializeSplineJSON(scene){
    if(!obj(scene)||!Array.isArray(scene.knots))
        throw Error('Scene geometry response is missing Knots.');
    if(!obj(scene.localTransform))
        throw Error('Scene geometry response is missing localTransform.');
    // Never use spread for external Scene data; export a strict value-only allowlist.
    const model={
        format:FORMAT,version:VERSION,space:'container-local',
        dimension:scene.dimension,closed:scene.closed===true,
        reversed:scene.reversed===true,samplesPerCurve:scene.samplesPerCurve,
        localTransform:{
            position:fromVec(scene.localTransform.position,'localTransform.position'),
            rotation:fromQuat(scene.localTransform.rotation,'localTransform.rotation'),
            scale:fromVec(scene.localTransform.scale,'localTransform.scale'),
        },
        knots:scene.knots.map((k,i)=>({
            position:fromVec(k.position,'knot '+i+' position'),
            tangentIn:fromVec(k.tangentIn,'knot '+i+' tangentIn'),
            tangentOut:fromVec(k.tangentOut,'knot '+i+' tangentOut'),
        })),
    };
    const checked=parseModel(model);
    const output=JSON.stringify(checked,null,2)+'\n';
    if(output.length>MAX_BYTES)throw Error('Spline JSON exceeds 200,000 characters.');
    return output;
}
/** Authoring is a distinct, opt-in value-only schema. Resolved controls
 * are a readback witness, not the source of the imported tangent fields.
 */
const AUTHORING_FORMAT='cocos-splines/authoring';
function exactKeys(value,keys,label){
    if(!obj(value)||Object.keys(value).length!==keys.length||
       !keys.every(k=>Object.hasOwn(value,k)))throw Error('Invalid '+label+' fields.');
}
function authorTransform(value,label){
    exactKeys(value,['position','rotation','scale'],label);
    const result={position:vector(value.position,3,label+'.position'),
        rotation:vector(value.rotation,4,label+'.rotation'),
        scale:vector(value.scale,3,label+'.scale')};
    checkQuaternion(result.rotation);
    return result;
}
function parseAuthoringModel(model){
    exactKeys(model,['format','version','space','dimension','closed','reversed','samplesPerCurve','localTransform','knots'],'authoring model');
    if(model.format!==AUTHORING_FORMAT||model.version!==1||model.space!=='container-local')
        throw Error('Expected cocos-splines/authoring v1 in container-local space.');
    if(!Array.isArray(model.knots)||model.knots.length<2||model.knots.length>MAX_KNOTS)
        throw Error('Authoring JSON requires 2–256 Knots.');
    const localTransform=authorTransform(model.localTransform,'root transform');
    const knots=model.knots.map((k,i)=>{
        const label='knot '+i;
        exactKeys(k,['localTransform','mode','tension','tangentsInKnotSpace','tangentIn','tangentOut',
            'editTangentHandles','handleIn','handleOut','resolved'],label);
        if(!Number.isInteger(k.mode)||k.mode<0||k.mode>4||
           !number(k.tension)||k.tension<0||typeof k.tangentsInKnotSpace!=='boolean'||
           typeof k.editTangentHandles!=='boolean')throw Error('Invalid '+label+' authoring settings.');
        exactKeys(k.resolved,['position','tangentIn','tangentOut'],label+' resolved');
        return {localTransform:authorTransform(k.localTransform,label+' transform'),
            mode:k.mode,tension:k.tension,tangentsInKnotSpace:k.tangentsInKnotSpace,
            tangentIn:vector(k.tangentIn,3,label+' tangentIn'),tangentOut:vector(k.tangentOut,3,label+' tangentOut'),
            editTangentHandles:k.editTangentHandles,
            handleIn:k.handleIn===null?null:authorTransform(k.handleIn,label+' handleIn'),
            handleOut:k.handleOut===null?null:authorTransform(k.handleOut,label+' handleOut'),
            resolved:{position:vector(k.resolved.position,3,label+' resolved position'),
                tangentIn:vector(k.resolved.tangentIn,3,label+' resolved tangentIn'),
                tangentOut:vector(k.resolved.tangentOut,3,label+' resolved tangentOut')}};
    });
    // Validate resolved plane, metadata and root via the existing geometry schema.
    parseModel({format:FORMAT,version:VERSION,space:model.space,dimension:model.dimension,
        closed:model.closed,reversed:model.reversed,samplesPerCurve:model.samplesPerCurve,
        localTransform,knots:knots.map(k=>k.resolved)});
    return {format:AUTHORING_FORMAT,version:1,space:'container-local',dimension:model.dimension,
        closed:model.closed,reversed:model.reversed,samplesPerCurve:model.samplesPerCurve,localTransform,knots};
}
function parseSplineAuthoringJSON(input){
    if(typeof input!=='string'||input.length<2||input.length>MAX_BYTES)
        throw Error('Spline authoring JSON text must be 2–200,000 characters.');
    let model;try{model=JSON.parse(input);}catch(_){throw Error('Invalid spline authoring JSON syntax.');}
    return parseAuthoringModel(model);
}
function serializeSplineAuthoringJSON(model){
    const text=JSON.stringify(parseAuthoringModel(model),null,2)+'\n';
    if(text.length>MAX_BYTES)throw Error('Spline authoring JSON exceeds 200,000 characters.');
    return text;
}
function captureSplineAuthoring(root,classOf){
    if(!root||root.isValid===false)throw Error('Invalid SplineContainer root.');
    const containers=(root.components||[]).filter(c=>classOf(c)==='Splines.SplineContainer');
    if(containers.length!==1||containers[0].enabled===false)throw Error('Requires one enabled SplineContainer.');
    const spline=containers[0];
    if(typeof spline.getNaturalResolvedKnots!=='function')throw Error('Resolved geometry unavailable.');
    const transform=(node,label)=>({position:fromVec(node.position,label+' position'),
        rotation:fromQuat(node.rotation,label+' rotation'),scale:fromVec(node.scale,label+' scale')});
    const revision=typeof spline.getRevision==='function'?spline.getRevision():null;
    const ordered=[];
    for(const node of root.children||[]){
        const components=(node.components||[]).filter(c=>classOf(c)==='Splines.SplineKnot');
        if(!components.length)continue;
        if(components.length!==1||components[0].enabled===false||node.isValid===false)
            throw Error('Disabled, invalid or duplicate direct SplineKnot is unsupported.');
        ordered.push({node,knot:components[0]});
        if(ordered.length>MAX_KNOTS)throw Error('Authoring JSON exceeds 256 Knots.');
    }
    const resolved=spline.getNaturalResolvedKnots();
    if(!Array.isArray(resolved)||resolved.length!==ordered.length)throw Error('Authored and resolved Knot counts differ.');
    const knots=ordered.map(({node,knot},i)=>{
        const handle=(h,label)=>{
            if(h===null||h===undefined)return null;
            if(h.isValid===false||h.parent!==node||!(node.children||[]).includes(h))
                throw Error(label+' must be a valid direct child of its Knot.');
            return transform(h,label);
        };
        if(knot.tangentInHandle&&knot.tangentInHandle===knot.tangentOutHandle)
            throw Error('Shared tangent handle is unsupported.');
        const r=resolved[i];
        return {localTransform:transform(node,'knot '+i),mode:knot.mode,tension:knot.tension,
            tangentsInKnotSpace:knot.tangentsInKnotSpace,
            tangentIn:fromVec(knot.tangentIn,'raw tangentIn'),tangentOut:fromVec(knot.tangentOut,'raw tangentOut'),
            editTangentHandles:knot.editTangentHandles,
            handleIn:handle(knot.tangentInHandle,'incoming handle'),handleOut:handle(knot.tangentOutHandle,'outgoing handle'),
            resolved:{position:fromVec(r.position,'resolved position'),tangentIn:fromVec(r.tangentIn,'resolved tangentIn'),
                tangentOut:fromVec(r.tangentOut,'resolved tangentOut')}};
    });
    const result=parseAuthoringModel({format:AUTHORING_FORMAT,version:1,space:'container-local',
        dimension:spline.dimension,closed:spline.closed,reversed:spline.reversed,samplesPerCurve:spline.samplesPerCurve,
        localTransform:transform(root,'root'),knots});
    if(revision!==null&&revision!==spline.getRevision())throw Error('Spline changed during authoring capture.');
    return result;
}
/** Compare authored properties and resolved cubic witness after Scene readback.
 * Allow Float32-scale roundoff and equivalent quaternion signs only.
 */
function compareAuthoringValue(x,y,label){
    const near=(x,y)=>Math.abs(x-y)<=2e-6+2e-7*Math.max(Math.abs(x),Math.abs(y));
    const compare=(x,y,label)=>{
        if(Array.isArray(x)){
            if(!Array.isArray(y)||x.length!==y.length)throw Error('Authoring readback mismatch: '+label);
            const direct=x.every((v,i)=>near(v,y[i]));
            const flipped=label.endsWith('.rotation')&&x.every((v,i)=>near(v,-y[i]));
            if(!direct&&!flipped)throw Error('Authoring readback mismatch: '+label);
        }else if(obj(x)){
            if(!obj(y))throw Error('Authoring readback mismatch: '+label);
            for(const key of Object.keys(x))compare(x[key],y[key],label+'.'+key);
        }else if(typeof x==='number'&&label.endsWith('.tension')){
            if(!near(x,y))throw Error('Authoring readback mismatch: '+label);
        }else if(x!==y)throw Error('Authoring readback mismatch: '+label);
    };
    compare(x,y,label);
}
function assertAuthoringParity(expected,actual){
    const a=parseAuthoringModel(expected),b=parseAuthoringModel(actual);
    if(a.knots.length!==b.knots.length)throw Error('Authoring readback mismatch: knot count');
    for(const key of Object.keys(a)){
        if(key==='knots')a.knots.forEach((k,i)=>compareAuthoringValue(k,b.knots[i],'knots.'+i));
        else compareAuthoringValue(a[key],b[key],key);
    }
    return true;
}
// Explicit portable component catalog. No arbitrary class construction,
// callbacks or asset references. V6 adds authored Junction links.
const {parseGraph,parseLayout,STAGE}=require('./SplineGeometryGraphVisualModel');
const {parse:parsePopulationGraphTemplate}=require('./SplinePopulationGraphVisualModel');
const RENDER_RANGE={startProgress:['Float',0,1],endProgress:['Float',0,1],rangeMode:['Enum',0,2],startDistance:['Float',0,1e7],endDistance:['Float',0,1e7],capEnds:['Boolean'],rebuildOnChange:['Boolean'],showMeshGizmos:['Boolean'],gizmoEdgeLimit:['Integer',24,1200]};
const PROJECTOR='Splines.SplineProjector',POSITIONER='Splines.SplinePositioner';
const projectionNodeFields=type=>type===PROJECTOR?['sourceNode','projectedNode']:type===POSITIONER?['target','followTarget']:[];
const projectionComponent=type=>type===PROJECTOR||type===POSITIONER;
const PROJECTION_SETTINGS={useProjectionRange:['Boolean'],rangeStartT:['Float',0,1],rangeEndT:['Float',0,1],
    continuousTracking:['Boolean'],trackingSeedT:['Float',0,1],trackingHalfWidthT:['Float',.000001,.5],
    trackingMaxSeparation:['Float',0,1e7],trackingAutoReacquire:['Boolean'],showProjectionRangeGizmos:['Boolean'],
    alignToSpline:['Boolean'],splineOffset:['Vector3',-1e7,1e7],previewInEditor:['Boolean']};
const PORTABLE_COMPONENTS=Object.freeze({
    [PROJECTOR]:{minVersion:31,fields:{...PROJECTION_SETTINGS,samples:['Integer',16,1024],autoProject:['Boolean'],
        snapToSpline:['Boolean'],enterExitRadius:['Float',0,1e7],notifyOnProject:['Boolean']},empty:['onProject','onEnter','onExit']},
    [POSITIONER]:{minVersion:31,fields:{...PROJECTION_SETTINGS,projectionSamples:['Integer',16,1024],
        positionMode:['Enum',0,2],progress:['Float',0,1],distance:['Float',0,1e7],followDistance:['Float',-1e7,1e7],
        wrapClosed:['Boolean'],rotationOffset:['Vector3',-1e7,1e7],followOnUpdate:['Boolean']},empty:[]},
    'cc.BoxCollider':{minVersion:18,fields:{center:['Vector3',-1e7,1e7],size:['Vector3',.000001,1e7],isTrigger:['Boolean']},empty:[]},
    'cc.SphereCollider':{minVersion:19,fields:{center:['Vector3',-1e7,1e7],radius:['Float',.000001,1e7],isTrigger:['Boolean']},empty:[]},
    'cc.CapsuleCollider':{minVersion:19,fields:{center:['Vector3',-1e7,1e7],radius:['Float',.000001,1e7],cylinderHeight:['Float',0,1e7],direction:['Enum',0,2],isTrigger:['Boolean']},empty:[]},
    'cc.MeshCollider':{minVersion:21,fields:{center:['Vector3',-1e7,1e7],convex:['Boolean'],isTrigger:['Boolean']},empty:[]},
    'cc.TerrainCollider':{minVersion:25,fields:{center:['Vector3',-1e7,1e7],isTrigger:['Boolean']},empty:[]},
    'cc.Terrain':{minVersion:22,fields:{receiveShadow:['Boolean'],useNormalMap:['Boolean'],usePBR:['Boolean'],lodEnable:['Boolean'],LodBias:['Float',-1e7,1e7]},empty:[]},
    'cc.MeshRenderer':{minVersion:23,fields:{},empty:[]},
    'Splines.SplineLengthMonitor':{fields:{threshold:['Float',0,1e7],tolerance:['Float',.000001,1e7],autoCheck:['Boolean']},
        empty:['onChanged','onGrowing','onShrinking','onCrossAbove','onCrossBelow']},
    'Splines.SplineModifiers':{fields:{interpolation:['Enum',0,1],showGizmos:['Boolean'],gizmoSamples:['Integer',8,96],
        showOffsetGizmos:['Boolean'],showWidthGizmos:['Boolean'],gizmoBaseWidth:['Float',.1,100],
        showKeyGizmos:['Boolean'],showFrameGizmos:['Boolean']},empty:['keys']},
    'Splines.SplineNoise':{fields:{seed:['Integer',-2147483648,2147483647]},empty:['layers']},
    'Splines.SplineSpeedProfile':{fields:{interpolation:['Enum',0,2],acceleration:['Float',0,10000],
        deceleration:['Float',0,10000],zoneLookaheadDistance:['Float',0,100000],showGizmos:['Boolean'],
        gizmoReverse:['Boolean'],gizmoSamples:['Integer',8,96],gizmoMarkerSize:['Float',.02,2]},empty:['keys','zones']},
    'Splines.SplineTrigger':{minVersion:5,fields:{positionMode:['Enum',0,2],progress:['Float',0,1],distance:['Float',0,1e7],direction:['Enum',0,2],workOnce:['Boolean'],oncePerFollower:['Boolean']},empty:['onCross']},
    'Splines.SplineEventTrack':{minVersion:5,fields:{showGizmos:['Boolean'],gizmoMarkerSize:['Float',.02,2]},empty:['markers','onCross']},
    'Splines.SplineJunction':{minVersion:6,fields:{},empty:['connections','onReach','onSwitch']},
    'Splines.SplineTrafficController':{minVersion:7,fields:{allRedSeconds:['Float',.05,300],adaptiveTraffic:['Boolean'],minGreenSeconds:['Float',.05,3600],maxGreenSeconds:['Float',.05,3600],maxDemandWaitSeconds:['Float',.05,3600],conflictProbeTolerance:['Float',.01,20],conflictProbeLookahead:['Float',1,200],conflictProbeIgnoreOrigin:['Float',0,200],conflictUseRoadWidths:['Boolean'],conflictAutoRoadWidths:['Boolean'],conflictVerticalTolerance:['Float',.01,100]},empty:['phases','conflicts','conflictRoadSources','conflictRoadHalfWidths']},
    'Splines.SplineRoad':{minVersion:8,fields:{...RENDER_RANGE,width:['Float',.05,1e7],endWidth:['Float',-1e7,1e7],shoulderWidth:['Float',0,1e7],shoulderDrop:['Float',0,1e7],curbWidth:['Float',0,1e7],curbHeight:['Float',0,1e7],thickness:['Float',0,1e7],samplesPerCurve:['Integer',2,128],cornerMode:['Enum',0,1],cornerTrimSafety:['Float',.5,.99],uvMetersPerRepeat:['Float',.001,1e7],uvDirection:['Enum',0,1],uvWidthTiles:['Float',.001,1e7],uvReverseAcross:['Boolean'],uvReverseLength:['Boolean'],uvOffsetU:['Float',-1e7,1e7],uvOffsetV:['Float',-1e7,1e7],asphaltColor:['Color']},empty:[]},
    'Splines.SplineExtrude':{minVersion:8,fields:{...RENDER_RANGE,radius:['Float',.001,1e7],endRadius:['Float',-1e7,1e7],sides:['Integer',3,64],segmentsPerCurve:['Integer',3,128],flipNormals:['Boolean'],uvTiling:['Float',.001,1e7]},empty:[]},
    'Splines.SplineObjectBender':{minVersion:28,fields:{useNoiseLayers:['Boolean'],layout:['Enum',0,1],partGap:['Float',0,1e7],axis:['Enum',0,2],rangeMode:['Enum',0,2],startProgress:['Float',0,1],endProgress:['Float',0,1],startDistance:['Float',0,1e7],endDistance:['Float',0,1e7],widthScale:['Float',.001,1e7],heightScale:['Float',.001,1e7],maxMeshes:['Integer',1,256],previewInEditor:['Boolean'],rebuildOnChange:['Boolean'],showMeshGizmos:['Boolean'],gizmoEdgeLimit:['Integer',24,1200]},empty:[]},
    'Splines.SplineMeshDeform':{minVersion:27,fields:{startProgress:['Float',0,1],endProgress:['Float',0,1],rangeMode:['Enum',0,2],startDistance:['Float',0,1e7],endDistance:['Float',0,1e7],rebuildOnChange:['Boolean'],showMeshGizmos:['Boolean'],gizmoEdgeLimit:['Integer',24,1200],useNoiseLayers:['Boolean'],axis:['Enum',0,2],mode:['Enum',0,1],repeatLayout:['Enum',0,1],repeatCount:['Integer',1,256],tileLength:['Float',0,1e7],flipFaces:['Boolean'],widthScale:['Float',.001,1e7],heightScale:['Float',.001,1e7],uvMode:['Enum',0,2],uvTilesPerUnit:['Float',.001,1e7]},empty:[]},
    'Splines.SplineGeometryGraphRenderer':{minVersion:10,fields:{graphJson:['String',16384],graphLayoutJson:['String',8192],outputId:['String',40],outputOrder:['String',200],renderAllOutputs:['Boolean'],samplesPerCurve:['Integer',2,64],sourceSubMesh:['Integer',0,3],sourceSubMeshB:['Integer',0,3],sourceSubMeshC:['Integer',0,3],rebuildOnChange:['Boolean'],showMeshGizmos:['Boolean'],gizmoEdgeLimit:['Integer',24,1200],generateTangents:['Boolean'],runtimeChunking:['Boolean'],chunkTriangles:['Integer',256,8192],lodNearDistance:['Float',1,80000],lodFarDistance:['Float',2,100000]},empty:['conformColliders']},
    'Splines.SplineObjectController':{minVersion:11,fields:{
        usePopulationGraph:['Boolean'],populationGraphJson:['String',16384],graphSamplesPerCurve:['Integer',2,64],
        graphTerrainRevision:['Integer',0,2147483647],graphMaterialRevision:['Integer',0,2147483647],
        usePrefabWeights:['Boolean'],method:['Enum',0,1],count:['Integer',1,2048],spacing:['Float',.001,1e7],
        startProgress:['Float',0,1],endProgress:['Float',0,1],offset:['Vector3',-1e7,1e7],randomPosition:['Vector3',-1e7,1e7],
        randomRotation:['Vector3',-1e7,1e7],randomScale:['Float',0,1],scaleMultiplier:['Float',.01,1e7],seed:['Integer',-2147483648,2147483647],
        enablePopulationRules:['Boolean'],density:['Float',0,1],minWorldSpacing:['Float',0,10000],
        avoidPeerPopulation:['Boolean'],occupancyPriority:['Integer',0,32767],sharedOccupancyRadius:['Float',0,100],
        publishPrefabFootprints:['Boolean'],peerOccupancyClearance:['Float',0,10000],avoidObstacleColliders:['Boolean'],
        obstacleClearance:['Float',0,10000],usePreciseObstacleShapes:['Boolean'],placementFootprintRadius:['Float',0,100],
        autoPrefabFootprint:['Boolean'],useMeshColliderBVH:['Boolean'],conformToSurface:['Boolean'],
        surfaceRayHeight:['Float',0,10000],surfaceRayDepth:['Float',0,10000],surfaceOffset:['Float',-1000,1000],
        minSurfaceNormalY:['Float',0,1],skipMissingSurface:['Boolean'],alignToSurfaceNormal:['Boolean'],alignToSpline:['Boolean'],
        includeEndPoint:['Boolean'],rebuildOnChange:['Boolean'],spawnOnStart:['Boolean'],showPlacementGizmos:['Boolean'],
        placementGizmoLimit:['Integer',8,256],placementGizmoSize:['Float',.02,2],showPlacementFootprints:['Boolean'],
        useObjectPool:['Boolean'],poolCapacity:['Integer',0,2048]},
        empty:['prefabs','prefabWeights','graphTerrainNodes','graphMaterialNodes','densityKeys','exclusions','occupancyPeerNodes','occupancySnapshotNodes','occupancySnapshotRadii','obstacleColliders','surfaceColliders']}
});
// V3 adds typed, bounded value arrays; the V2 scalar record is unchanged.
const PORTABLE_ARRAYS=Object.freeze({
    'Splines.SplineModifiers':{keys:{type:'Splines.SplineModifierKey',max:128,fields:{
        progress:['Float',0,1],offset:['Vec3',-1e7,1e7],scale:['Vec3',-1e7,1e7],width:['Float',.01,1e7],speed:['Float',.01,1e7],roll:['Float',-1e7,1e7]}}},
    'Splines.SplineNoise':{layers:{type:'Splines.SplineNoiseLayer',max:16,fields:{
        enabled:['Boolean'],frequency:['Integer',1,64],octaves:['Integer',1,6],persistence:['Float',0,1],
        phase:['Float',-1000,1000],seed:['Integer',-2147483647,2147483647],amplitude:['Vec3',-10000,10000],fadeEnds:['Float',0,.5]}}},
    'Splines.SplineSpeedProfile':{
        keys:{type:'Splines.SplineSpeedProfileKey',max:128,fields:{progress:['Float',0,1],multiplier:['Float',.01,10]}},
        zones:{type:'Splines.SplineSpeedProfileZone',max:64,fields:{start:['Float',0,1],end:['Float',0,1],maxMultiplier:['Float',.01,10]}}},
    'Splines.SplineEventTrack':{markers:{type:'Splines.SplineEventMarker',max:256,empty:['onCross'],fields:{
        id:['String',1,128],enabled:['Boolean'],positionMode:['Integer',0,2],progress:['Float',0,1],distance:['Float',0,1e7],direction:['Integer',0,2],repeat:['Integer',0,2],fireOnStart:['Boolean'],fireOnLoopEntry:['Boolean'],fireOnJunctionEntry:['Boolean']}}},
    'Splines.SplineJunction':{connections:{type:'Splines.SplineJunctionLink',min:2,max:64,splineReference:true,fields:{
        splineIndex:['Integer',0,31],positionMode:['Integer',0,2],progress:['Float',0,1],distance:['Float',0,1e7],maxFollowers:['Integer',0,2147483647],trafficSignal:['Integer',0,2],exitDirection:['Integer',0,2]}}},
    'Splines.SplineTrafficController':{
        phases:{type:'Splines.SplineTrafficPhase',min:1,max:32,fields:{greenExits:['IntegerArray',0,63],greenSeconds:['Float',.05,3600],yellowSeconds:['Float',0,300]}},
        conflicts:{type:'Splines.SplineTrafficConflict',max:1024,fields:{firstExit:['Integer',0,63],secondExit:['Integer',0,63]}},
        conflictRoadHalfWidths:{primitive:true,max:64,range:[0,100]}},
    'Splines.SplineObjectController':{
        densityKeys:{type:'Splines.SplinePopulationDensityKey',max:64,fields:{progress:['Float',0,1],density:['Float',0,1]}},
        exclusions:{type:'Splines.SplinePopulationExclusion',max:64,fields:{startProgress:['Float',0,1],endProgress:['Float',0,1]}}}
});
const TRAFFIC='Splines.SplineTrafficController',JUNCTION='Splines.SplineJunction';
const ROAD='Splines.SplineRoad',EXTRUDE='Splines.SplineExtrude',MODIFIERS='Splines.SplineModifiers',NOISE='Splines.SplineNoise';
const GRAPH='Splines.SplineGeometryGraphRenderer',POPULATION='Splines.SplineObjectController',BOX='cc.BoxCollider',SPHERE='cc.SphereCollider',CAPSULE='cc.CapsuleCollider';
const primitiveCollider=type=>type===BOX||type===SPHERE||type===CAPSULE;
const MESH_COLLIDER='cc.MeshCollider',TERRAIN_COLLIDER='cc.TerrainCollider',portableCollider=type=>primitiveCollider(type)||type===MESH_COLLIDER||type===TERRAIN_COLLIDER;
const TERRAIN='cc.Terrain',MATERIAL_SOURCE='cc.MeshRenderer';
const hasSplineSlots=type=>type===GRAPH||type===POPULATION;
// V12 references existing imported Prefab assets by full UUID, never by name or file path.
function parsePortablePrefabUuids(value){
    if(!Array.isArray(value)||value.length>128||!Array.from(value).every(uuid=>typeof uuid==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(uuid)))
        throw Error('Invalid portable Prefab UUID table.');
    return value.slice();
}
function parseColliderIndices(value,field='obstacle'){
    if(!Array.isArray(value)||value.length>64||!Array.from(value).every(n=>Number.isInteger(n)&&n>=0&&n<128))throw Error('Invalid portable Collider '+field+' indices.');
    return value.slice();
}
function parseOccupancyPeerIndices(value){
    if(!Array.isArray(value)||value.length>16||!Array.from(value).every(n=>Number.isInteger(n)&&n>=0&&n<128)||new Set(value).size!==value.length)throw Error('Invalid portable Occupancy peer indices.');
    return value.slice();
}
function validatePortablePopulation(settings,prefabUuids=[],activeText=settings.populationGraphJson,obstacleCount=0,surfaceIndices=[],terrainIndices=[],materialIndices=[],occupancyPeerIndices=[]){
    if(!settings.usePopulationGraph)throw Error('Portable Population requires Population Graph mode.');
    if(settings.spawnOnStart&&!prefabUuids.length)throw Error('Population template requires Spawn On Start disabled until Prefabs are assigned.');
    for(const flag of ['usePrefabWeights','avoidPeerPopulation','avoidObstacleColliders','conformToSurface'])
        if(settings[flag])throw Error('Unsupported Population template dependency mode: '+flag);
    const plan=parsePopulationGraphTemplate(activeText);
    const selector=plan.nodes.find(n=>n.type==='prefab');
    if(prefabUuids.length&&selector?.weights?.length!==prefabUuids.length)throw Error('Population Prefab slots must match graph weights.');
    for(const n of plan.nodes)if(n.type==='sharedOccupancy'&&!occupancyPeerIndices.length||n.type==='materialDensity'&&((n.slot??0)>=materialIndices.length||materialIndices[n.slot??0]==null)||n.type==='terrainDensity'&&((n.slot??0)>=terrainIndices.length||terrainIndices[n.slot??0]==null)||n.type==='obstacle'&&!obstacleCount||n.type==='surface'&&!surfaceIndices.length)
        throw Error('Population template graph requires unsupported Scene dependencies: '+n.type);
    if(obstacleCount&&!plan.nodes.some(n=>n.type==='obstacle'))throw Error('Portable Collider obstacles require an Obstacle Filter graph node.');
    const surfaces=plan.nodes.filter(n=>n.type==='surface');
    if(surfaceIndices.length&&!surfaces.length)throw Error('Portable surface Colliders require a Surface Projection graph node.');
    for(const n of surfaces)if(n.targetDensities?.length&&(n.targetDensities.length!==surfaceIndices.length||new Set(surfaceIndices).size!==surfaceIndices.length))throw Error('Surface density masks require distinct Collider slots matching targetDensities.');
    if(terrainIndices.length&&!plan.nodes.some(n=>n.type==='terrainDensity'))throw Error('Portable Terrain slots require a Terrain Layer Density graph node.');
    if(materialIndices.length&&!plan.nodes.some(n=>n.type==='materialDensity'))throw Error('Portable Material slots require a Mesh Material Density graph node.');
    if(occupancyPeerIndices.length&&!plan.nodes.some(n=>n.type==='sharedOccupancy'))throw Error('Portable Occupancy peers require a Shared Occupancy graph node.');
    if(occupancyPeerIndices.length&&(settings.spawnOnStart||settings.rebuildOnChange))throw Error('Portable Shared Occupancy requires explicit batch spawning, not automatic spawning/rebuild.');
    return plan.nodes.filter(n=>n.type==='spline').map(n=>n.slot??0);
}
function collectPortablePrefabUuids(model){
    const unique=new Set();
    const walk=n=>{
        for(const c of n.components||[])for(const uuid of c.prefabUuids||[])unique.add(uuid);
        n.children.forEach(walk);
    };
    model.roots.forEach(walk);
    if(unique.size>128)throw Error('Authoring group exceeds 128 distinct Prefab assets.');
    return [...unique];
}
/** Bind only an empty new controller; validate every loaded asset before assignment. */
function restorePortablePrefabs(node,uuids,assets,classOf){
    const expected=parsePortablePrefabUuids(uuids);
    const owners=(node?.components||[]).filter(c=>classOf(c)===POPULATION);
    if(!node||node.isValid===false||owners.length!==1||owners[0].isValid===false||!expected.length)
        throw Error('Invalid portable Prefab owner.');
    const owner=owners[0];
    if(!Array.isArray(owner.prefabs)||owner.prefabs.length)throw Error('Prefab restoration requires an empty array.');
    if(!Array.isArray(assets)||assets.length!==expected.length||assets.some((a,k)=>!a||a.isValid===false||classOf(a)!=='cc.Prefab'||a.uuid!==expected[k]||!a.data||a.data.isValid===false))
        throw Error('Invalid or unavailable portable Prefab asset.');
    validatePortablePopulation(owner,expected,owner.populationGraphAsset?JSON.stringify(owner.populationGraphAsset.json):owner.populationGraphJson,owner.obstacleColliders?.length||0,owner.surfaceColliders||[],owner.graphTerrainNodes||[],owner.graphMaterialNodes||[],owner.occupancyPeerNodes||[]);
    const previous=owner.prefabs,prepared=assets.slice();
    try{
        owner.prefabs=prepared;
        if(!Array.isArray(owner.prefabs)||owner.prefabs.length!==prepared.length||prepared.some((asset,k)=>owner.prefabs[k]!==asset))
            throw Error('Prefab binding readback failed.');
    }catch(error){owner.prefabs=previous;throw error;}
    return true;
}
function assertPortablePopulationDependencies(component,version=11){
    for(const field of ['parentNode','populationGraphAsset','modifiers','noise','spawnedRoot'])
        if(!(version>=15&&field==='populationGraphAsset')&&!(version>=16&&['modifiers','noise','parentNode'].includes(field))&&component[field]!=null)throw Error('Unsupported Population template dependency: '+field);
}
function portableVector(value,min,max){
    exactKeys(value,['x','y','z'],'portable Vec3');
    if(!Object.values(value).every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max))throw Error('Invalid portable Vec3.');
    return {x:value.x,y:value.y,z:value.z};
}
const DEFORM='Splines.SplineMeshDeform';
const rendererComponent=type=>type===ROAD||type===EXTRUDE||type===GRAPH||type===DEFORM;
const GRAPH_INPUT_FIELDS=['sourceMesh','sourceMeshB','sourceMeshC','profileAssetA','profileAssetB','profileAssetC'];
function parsePortableGraphInputUuids(uuids){
    if(!Array.isArray(uuids)||uuids.length!==6)throw Error('Invalid Graph input asset slot count.');
    return Array.from(uuids,(uuid,k)=>{
        if(uuid===null)return null;
        // Imported mesh subassets may use a full UUID with an @hex suffix.
        if(k<3&&typeof uuid==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:@[0-9a-f]{1,32})?$/.test(uuid))return uuid;
        if(k>=3)return parsePortablePrefabUuids([uuid])[0];
        throw Error('Invalid portable Mesh UUID.');
    });
}
function parsePortableColliderMeshUuid(uuid){
    const value=parsePortableGraphInputUuids([uuid,null,null,null,null,null])[0];
    if(value===null)throw Error('MeshCollider requires a Mesh UUID.');
    return value;
}
// Creator 3.8.8 exposes the inspector Terrain asset through _asset, not asset.
// Keep that version-specific access at this narrow dependency boundary.
function parsePortableTerrainUuid(uuid){return parsePortablePrefabUuids([uuid])[0];}
function parseTerrainIndices(value){
    if(!Array.isArray(value)||value.length>8||!Array.from(value).every(n=>Number.isInteger(n)&&n>=0&&n<128))throw Error('Invalid portable Terrain slot indices.');
    return value.slice();
}
function collectPortableTerrainAssets(model){
    const refs=new Set();
    const walk=n=>{for(const c of n.components||[])if(c.type===TERRAIN||c.type===TERRAIN_COLLIDER)refs.add(parsePortableTerrainUuid(c.terrainUuid));n.children.forEach(walk);};
    model.roots.forEach(walk);return [...refs];
}
function assertTerrainSnapshot(terrain,asset){
    const same=(a,b)=>!!a&&!!b&&a.length===b.length&&a.length<=16777216&&Array.prototype.every.call(a,(v,i)=>v===b[i]);
    if(!terrain.valid||!same(terrain.blockCount,asset.blockCount)||terrain.tileSize!==asset.tileSize||terrain.weightMapSize!==asset.weightMapSize||
        !same(terrain.weights,asset.weights)||!same(terrain.heights,asset.heights)||typeof terrain.getBlockLayers!=='function')throw Error('Terrain density requires built Terrain matching its saved asset.');
    const [x,z]=terrain.blockCount;
    if(!Number.isInteger(x)||!Number.isInteger(z)||x<1||z<1||x*z>65536||asset.layerBuffer?.length!==x*z*4)throw Error('Invalid Terrain layer table.');
    for(let j=0;j<z;j++)for(let i=0;i<x;i++){
        const layers=terrain.getBlockLayers(i,j),offset=(j*x+i)*4;
        if(!layers||layers.length!==4||layers.some((v,k)=>v!==asset.layerBuffer[offset+k]))throw Error('Terrain layers differ from saved asset.');
    }
}
// Dedicated TerrainCollider or a Terrain/TerrainCollider pair, never arbitrary components.
function terrainAssetOwner(node,type,classOf){
    if(!node||node.isValid===false||![TERRAIN,TERRAIN_COLLIDER].includes(type))throw Error('Invalid Terrain asset owner.');
    const components=node.components||[],matches=components.filter(c=>classOf(c)===type);
    const paired=components.length===2&&components.some(c=>classOf(c)===TERRAIN)&&components.some(c=>classOf(c)===TERRAIN_COLLIDER);
    if(matches.length!==1||matches[0].isValid===false||!(components.length===1||paired))throw Error('Terrain restoration requires dedicated owner or Terrain/Collider pair.');
    return matches[0];
}
function restorePortableTerrainColliderAsset(node,uuid,asset,classOf){
    const expected=parsePortableTerrainUuid(uuid),owner=terrainAssetOwner(node,TERRAIN_COLLIDER,classOf);
    if(!('terrain' in owner)||owner.terrain!=null)throw Error('TerrainCollider restoration requires empty asset slot.');
    if(!asset||asset.isValid===false||classOf(asset)!=='cc.TerrainAsset'||asset.uuid!==expected)throw Error('Invalid or unavailable TerrainCollider asset.');
    const visual=(node.components||[]).find(c=>classOf(c)===TERRAIN);
    if(visual&&(!visual._asset||visual._asset.uuid!==expected||visual._asset!==asset))throw Error('TerrainCollider must share restored Terrain asset.');
    const old=owner.terrain;
    try{owner.terrain=asset;if(owner.terrain!==asset)throw Error('TerrainCollider asset readback failed.');}
    catch(error){owner.terrain=old;throw error;}
    return true;
}
function restorePortableTerrainAsset(node,uuid,asset,classOf){
    const expected=parsePortableTerrainUuid(uuid),owner=terrainAssetOwner(node,TERRAIN,classOf);
    if(!('_asset' in owner)||owner._asset!=null)throw Error('Terrain restoration requires dedicated owner and empty asset slot.');
    if(!asset||asset.isValid===false||classOf(asset)!=='cc.TerrainAsset'||asset.uuid!==expected)throw Error('Invalid or unavailable Terrain asset.');
    const previous=owner._asset;
    try{owner._asset=asset;if(owner._asset!==asset)throw Error('Terrain asset binding readback failed.');assertTerrainSnapshot(owner,asset);}
    catch(error){owner._asset=previous;throw error;}
    return true;
}
function restorePortableTerrainSlots(node,targets,classOf){
    const owners=(node?.components||[]).filter(c=>classOf(c)===POPULATION),owner=owners[0];
    if(!node||node.isValid===false||owners.length!==1||owner.isValid===false||!Array.isArray(targets)||!targets.length||targets.length>8||!Array.isArray(owner.graphTerrainNodes)||owner.graphTerrainNodes.length)throw Error('Terrain restoration requires empty Population Terrain slots.');
    const prepared=targets.map(target=>{
        const terrain=terrainAssetOwner(target,TERRAIN,classOf);
        if(target.activeInHierarchy===false||terrain.enabled!==true||!terrain._asset||classOf(terrain._asset)!=='cc.TerrainAsset')throw Error('Terrain target requires dedicated active Terrain with restored asset.');
        assertTerrainSnapshot(terrain,terrain._asset);return target;
    });
    const previous=owner.graphTerrainNodes;
    try{owner.graphTerrainNodes=prepared;if(!Array.isArray(owner.graphTerrainNodes)||owner.graphTerrainNodes.length!==prepared.length||prepared.some((v,k)=>owner.graphTerrainNodes[k]!==v))throw Error('Terrain slot readback failed.');}
    catch(error){owner.graphTerrainNodes=previous;throw error;}return true;
}
function parseMaterialSourceUuids(value){
    if(!Array.isArray(value)||!value.length||value.length>16)throw Error('Material density source requires 1–16 explicit material slots.');
    return parsePortablePrefabUuids(value);
}
function validateMaterialSourceMesh(mesh,slotCount){
    const primitives=mesh?.struct?.primitives;
    if(!mesh||mesh.isValid===false||!mesh.allowDataAccess||mesh.struct?.morph||!Array.isArray(primitives)||primitives.length!==slotCount||slotCount<1||slotCount>16)throw Error('Material density requires static CPU-readable Mesh matching material slot count.');
}
function restorePortableMaterialSource(node,meshUuid,materialUuids,mesh,assets,classOf){
    const expected=parsePortableColliderMeshUuid(meshUuid),slots=parseMaterialSourceUuids(materialUuids);
    const components=node?.components||[],owner=components[0];
    if(!node||node.isValid===false||components.length!==1||classOf(owner)!==MATERIAL_SOURCE||owner.isValid===false||owner.mesh!=null||!Array.isArray(owner.sharedMaterials)||owner.sharedMaterials.some(x=>x!=null))throw Error('Material source restoration requires dedicated empty MeshRenderer.');
    if(!mesh||classOf(mesh)!=='cc.Mesh'||mesh.uuid!==expected)throw Error('Invalid Material source Mesh asset.');
    validateMaterialSourceMesh(mesh,slots.length);
    if(!Array.isArray(assets)||assets.length!==slots.length||Array.from(assets).some((a,k)=>!a||a.isValid===false||classOf(a)!=='cc.Material'||a.uuid!==slots[k]))throw Error('Invalid Material source material asset.');
    const oldMesh=owner.mesh,oldMaterials=owner.sharedMaterials.slice();
    try{owner.mesh=mesh;owner.sharedMaterials=assets.slice();if(owner.mesh!==mesh||owner.sharedMaterials.length!==assets.length||assets.some((a,k)=>owner.sharedMaterials[k]!==a))throw Error('Material source asset readback failed.');}
    catch(error){owner.mesh=oldMesh;owner.sharedMaterials=oldMaterials;throw error;}return true;
}
function restorePortableOccupancyPeers(node,targets,classOf){
    const owners=(node?.components||[]).filter(c=>classOf(c)===POPULATION),owner=owners[0];
    const active=n=>!!n&&n.isValid!==false&&n.active!==false&&n.activeInHierarchy!==false;
    const priority=c=>Number.isInteger(c.occupancyPriority)&&c.occupancyPriority>=0&&c.occupancyPriority<=32767;
    if(!active(node)||owners.length!==1||owner.isValid===false||owner.enabled!==true||!priority(owner)||owner.spawnOnStart||owner.rebuildOnChange||
       !Array.isArray(targets)||!targets.length||targets.length>16||new Set(targets).size!==targets.length||!Array.isArray(owner.occupancyPeerNodes)||owner.occupancyPeerNodes.length)
        throw Error('Occupancy restoration requires active owner, explicit batch mode and empty peer slots.');
    const prepared=targets.map(target=>{
        if(!active(target)||target===node)throw Error('Occupancy peer must be a distinct active Node.');
        const peers=(target.components||[]).filter(c=>classOf(c)===POPULATION),peer=peers[0];
        if(peers.length!==1||peer.isValid===false||peer.enabled!==true||!priority(peer)||peer.occupancyPriority>=owner.occupancyPriority||peer.spawnOnStart||peer.rebuildOnChange)
            throw Error('Occupancy peer must have strictly lower priority and explicit batch mode.');
        return target;
    });
    const previous=owner.occupancyPeerNodes;
    try{owner.occupancyPeerNodes=prepared;if(!Array.isArray(owner.occupancyPeerNodes)||owner.occupancyPeerNodes.length!==prepared.length||prepared.some((v,k)=>owner.occupancyPeerNodes[k]!==v))throw Error('Occupancy peer readback failed.');}
    catch(error){owner.occupancyPeerNodes=previous;throw error;}return true;
}
function restorePortableMaterialSourceSlots(node,targets,classOf){
    const owners=(node?.components||[]).filter(c=>classOf(c)===POPULATION),owner=owners[0];
    if(!node||node.isValid===false||owners.length!==1||owner.isValid===false||!Array.isArray(targets)||!targets.length||targets.length>8||!Array.isArray(owner.graphMaterialNodes)||owner.graphMaterialNodes.length)throw Error('Material restoration requires empty Population Material slots.');
    const prepared=targets.map(target=>{
        const components=target?.components||[],renderer=components[0];
        if(!target||target.isValid===false||target.activeInHierarchy===false||components.length!==1||classOf(renderer)!==MATERIAL_SOURCE||renderer.isValid===false||renderer.enabled!==true||classOf(renderer.mesh)!=='cc.Mesh'||!Array.isArray(renderer.sharedMaterials)||renderer.sharedMaterials.some(a=>!a||a.isValid===false||classOf(a)!=='cc.Material'))throw Error('Material target requires dedicated active MeshRenderer with restored assets.');
        validateMaterialSourceMesh(renderer.mesh,renderer.sharedMaterials.length);return target;
    });
    const previous=owner.graphMaterialNodes;
    try{owner.graphMaterialNodes=prepared;if(owner.graphMaterialNodes.length!==prepared.length||prepared.some((v,k)=>owner.graphMaterialNodes[k]!==v))throw Error('Material slot readback failed.');}
    catch(error){owner.graphMaterialNodes=previous;throw error;}return true;
}
/** Only saved, readable, single-primitive source Mesh assets. Native
 * rebuild verifies the actual vertex formats, topology and selected range. */
function validatePortableDeformMesh(mesh,classOf){
    if(!mesh||mesh.isValid===false||classOf(mesh)!=='cc.Mesh'||mesh.allowDataAccess!==true||
        !Array.isArray(mesh.struct?.primitives)||mesh.struct.primitives.length!==1||
        typeof mesh.readAttribute!=='function'||typeof mesh.readIndices!=='function')
        throw Error('Portable Mesh Deform requires a readable single-submesh Source Mesh.');
    return parsePortableColliderMeshUuid(mesh.uuid);
}
function restorePortableDeformMesh(node,uuid,asset,classOf){
    const expected=parsePortableColliderMeshUuid(uuid),owners=(node?.components||[]).filter(c=>classOf(c)===DEFORM);
    if(!node||node.isValid===false||owners.length!==1||owners[0].isValid===false||
        !('sourceMesh' in owners[0])||owners[0].sourceMesh!=null)
        throw Error('Mesh Deform restoration requires one owner with an empty Source Mesh slot.');
    if(validatePortableDeformMesh(asset,classOf)!==expected)throw Error('Mesh Deform Source Mesh UUID mismatch.');
    const owner=owners[0],previous=owner.sourceMesh;
    try{owner.sourceMesh=asset;if(owner.sourceMesh!==asset)throw Error('Source Mesh binding readback failed.');}
    catch(error){owner.sourceMesh=previous;throw error;}
    return true;
}
function collectPortableDeformMeshes(model){
    const refs=new Set();
    const walk=n=>{for(const c of n.components||[])if(c.type===DEFORM)refs.add(parsePortableColliderMeshUuid(c.meshUuid));n.children.forEach(walk);};
    model.roots.forEach(walk);
    if(refs.size>128)throw Error('Authoring group exceeds 128 distinct Mesh Deform sources.');
    return [...refs];
}
function collectPortableColliderMeshes(model){
    const refs=new Set();
    const walk=n=>{for(const c of n.components||[])if(c.type===MESH_COLLIDER||c.type===MATERIAL_SOURCE)refs.add(parsePortableColliderMeshUuid(c.meshUuid));n.children.forEach(walk);};
    model.roots.forEach(walk);
    if(refs.size>128)throw Error('Authoring group exceeds 128 distinct Collider Mesh assets.');
    return [...refs];
}
function restorePortableColliderMesh(node,uuid,asset,classOf){
    const expected=parsePortableColliderMeshUuid(uuid),components=node?.components||[],owner=components[0];
    if(!node||node.isValid===false||components.length!==1||classOf(owner)!==MESH_COLLIDER||owner.isValid===false||!('mesh' in owner)||owner.mesh!=null)throw Error('MeshCollider restoration requires a dedicated owner and empty Mesh slot.');
    if(!asset||asset.isValid===false||classOf(asset)!=='cc.Mesh'||asset.uuid!==expected)throw Error('Invalid or unavailable Collider Mesh asset.');
    const previous=owner.mesh;
    try{owner.mesh=asset;if(owner.mesh!==asset)throw Error('Collider Mesh binding readback failed.');}
    catch(error){owner.mesh=previous;throw error;}
    return true;
}
function collectPortableGraphInputAssets(model){
    const refs=new Map();
    const walk=n=>{
        for(const c of n.components||[])c.graphInputUuids?.forEach((uuid,k)=>{
            if(uuid===null)return;
            const type=k<3?'cc.Mesh':'cc.JsonAsset';
            if(refs.has(uuid)&&refs.get(uuid)!==type)throw Error('Graph asset UUID has conflicting types.');
            refs.set(uuid,type);
        });
        n.children.forEach(walk);
    };
    model.roots.forEach(walk);
    if(refs.size>128)throw Error('Authoring group exceeds 128 distinct Graph input assets.');
    return [...refs].map(([uuid,type])=>({uuid,type,label:type==='cc.Mesh'?'Mesh':'Profile JsonAsset'}));
}
function restorePortableGraphInputs(node,uuids,assets,classOf){
    const expected=parsePortableGraphInputUuids(uuids);
    const owners=(node?.components||[]).filter(c=>classOf(c)===GRAPH),owner=owners[0];
    if(!node||node.isValid===false||owners.length!==1||owner.isValid===false)throw Error('Invalid portable Graph input owner.');
    if(GRAPH_INPUT_FIELDS.some(field=>!(field in owner)||owner[field]!=null))throw Error('Graph input restoration requires empty component slots.');
    if(!Array.isArray(assets)||assets.length!==6||Array.from(assets).some((asset,k)=>expected[k]===null?asset!==null:
        !asset||asset.isValid===false||asset.uuid!==expected[k]||classOf(asset)!==(k<3?'cc.Mesh':'cc.JsonAsset')||(k>=3&&!obj(asset.json))))
        throw Error('Invalid or unavailable Graph input asset.');
    validatePortableGraph(owner,expected,owner.useGraphAsset&&owner.graphAsset?JSON.stringify(owner.graphAsset.json):owner.graphJson);
    const previous=GRAPH_INPUT_FIELDS.map(field=>owner[field]);
    try{
        GRAPH_INPUT_FIELDS.forEach((field,k)=>{owner[field]=assets[k];});
        if(GRAPH_INPUT_FIELDS.some((field,k)=>owner[field]!==assets[k]))throw Error('Graph input binding readback failed.');
        if(typeof owner.validatePortableGraphInputs!=='function')throw Error('Graph input validator unavailable.');
        owner.validatePortableGraphInputs();
    }catch(error){GRAPH_INPUT_FIELDS.forEach((field,k)=>{owner[field]=previous[k];});throw error;}
    return true;
}
// Shared graph references carry a bounded JSON snapshot for exact content comparison.
function sharedGraphField(type){
    if(type===GRAPH)return 'graphAsset';
    if(type===POPULATION)return 'populationGraphAsset';
    throw Error('Unsupported shared Graph owner.');
}
function sharedGraphJson(type,json){
    if(typeof json!=='string'||json.length<2||json.length>16384)throw Error('Invalid shared Graph JSON size.');
    let value;
    try{value=JSON.parse(json);}catch{throw Error('Invalid shared Graph JSON.');}
    if(!obj(value))throw Error('Invalid shared Graph JSON.');
    const normalized=JSON.stringify(value);
    if(type===GRAPH)parseGraph(normalized);else if(type===POPULATION)parsePopulationGraphTemplate(normalized);
    else throw Error('Unsupported shared Graph owner.');
    return normalized;
}
function parsePortableSharedGraph(type,record){
    sharedGraphField(type);
    if(record===null)return null;
    exactKeys(record,['uuid','useAsset','json'],'shared Graph asset');
    if(typeof record.useAsset!=='boolean'||(type===POPULATION&&!record.useAsset))throw Error('Invalid shared Graph asset mode.');
    return {uuid:parsePortablePrefabUuids([record.uuid])[0],useAsset:record.useAsset,json:sharedGraphJson(type,record.json)};
}
function activePortableGraphText(type,settings,sharedGraph){
    return sharedGraph?.useAsset?sharedGraph.json:type===GRAPH?settings.graphJson:settings.populationGraphJson;
}
function captureSharedGraph(type,component,classOf){
    const asset=component[sharedGraphField(type)],useAsset=type===POPULATION?asset!=null:component.useGraphAsset;
    if(typeof useAsset!=='boolean')throw Error('Invalid shared Graph asset mode.');
    if(asset==null){
        if(useAsset)throw Error('Shared Graph asset mode requires a JsonAsset.');
        return null;
    }
    if(asset.isValid===false||classOf(asset)!=='cc.JsonAsset'||!obj(asset.json))throw Error('Invalid shared Graph JsonAsset.');
    return parsePortableSharedGraph(type,{uuid:asset.uuid,useAsset,json:JSON.stringify(asset.json)});
}
function collectPortableSharedGraphAssets(model){
    const refs=new Map();
    const walk=n=>{
        for(const c of n.components||[])if(c.sharedGraph){
            const {uuid,json}=c.sharedGraph;
            if(refs.has(uuid)&&refs.get(uuid)!==json)throw Error('Conflicting snapshots for shared Graph asset UUID.');
            refs.set(uuid,json);
        }
        n.children.forEach(walk);
    };
    model.roots.forEach(walk);
    if(refs.size>128)throw Error('Authoring group exceeds 128 distinct shared Graph assets.');
    return [...refs].map(([uuid])=>({uuid,type:'cc.JsonAsset',label:'Shared Graph JsonAsset'}));
}
function restorePortableSharedGraph(node,type,record,asset,classOf){
    const expected=parsePortableSharedGraph(type,record),field=sharedGraphField(type);
    const owners=(node?.components||[]).filter(c=>classOf(c)===type),owner=owners[0];
    if(!expected||!node||node.isValid===false||owners.length!==1||owner.isValid===false)throw Error('Invalid shared Graph owner.');
    if(!(field in owner)||owner[field]!=null||(type===GRAPH&&owner.useGraphAsset!==false))throw Error('Shared Graph restoration requires empty asset binding.');
    if(!asset||asset.isValid===false||classOf(asset)!=='cc.JsonAsset'||asset.uuid!==expected.uuid||!obj(asset.json)||
        sharedGraphJson(type,JSON.stringify(asset.json))!==expected.json)throw Error('Shared Graph asset content mismatch or unavailable asset.');
    const previous=owner[field],mode=owner.useGraphAsset;
    try{
        owner[field]=asset;
        if(type===GRAPH)owner.useGraphAsset=expected.useAsset;
        if(owner[field]!==asset||(type===GRAPH&&owner.useGraphAsset!==expected.useAsset))throw Error('Shared Graph binding readback failed.');
    }catch(error){owner[field]=previous;if(type===GRAPH)owner.useGraphAsset=mode;throw error;}
    return true;
}
function validatePortableGraph(settings,graphInputUuids,activeText=settings.graphJson){
    const view=parseGraph(activeText);
    for(const n of view.ordered){
        if(n.type==='conform'||(!graphInputUuids&&(n.type==='meshAsset'||(n.type==='extrude'&&(n.profileSlot!==undefined||n.profileKeys!==undefined)))))
            throw Error('Portable Geometry Graph does not support external mesh, collider or profile dependencies.');
        if(graphInputUuids){
            if(n.type==='meshAsset'&&!graphInputUuids[n.slot??0])throw Error('Missing portable Graph Mesh slot.');
            if(n.type==='extrude'){
                const slots=n.profileKeys?n.profileKeys.map(k=>k.slot):n.profileSlot===undefined?[]:[n.profileSlot];
                if(slots.some(slot=>!graphInputUuids[slot+3]))throw Error('Missing portable Graph Profile slot.');
            }
        }
    }
    if(settings.graphLayoutJson.length<2)throw Error('Invalid portable Graph layout.');
    let layout;
    try{layout=JSON.parse(settings.graphLayoutJson);}catch{throw Error('Invalid portable Graph layout JSON.');}
    if(!obj(layout))throw Error('Invalid portable Graph layout.');
    for(const [id,p] of Object.entries(layout)){
        if(!view.map.has(id))throw Error('Unknown portable Graph layout node.');
        exactKeys(p,['x','y'],'graph layout position');
        if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>STAGE.width-STAGE.cardWidth||p.y>STAGE.height-STAGE.cardHeight)
            throw Error('Invalid portable Graph layout position.');
    }
    parseLayout(settings.graphLayoutJson,activeText);
    if(settings.outputId.trim()&&!view.outputs.includes(settings.outputId.trim()))throw Error('Invalid portable Graph output ID.');
    if(settings.renderAllOutputs&&(view.graph.version!==2||view.outputs.length<2))throw Error('Render All Outputs requires a multi-output V2 Graph.');
    if(settings.outputOrder!==''){
        const order=settings.outputOrder.split(',').map(id=>id.trim());
        if(order.length!==view.outputs.length||view.outputs.length<2||new Set(order).size!==order.length||order.some(id=>!view.outputs.includes(id)))
            throw Error('Invalid portable Graph output order.');
    }
    if(settings.chunkTriangles%256!==0||settings.lodFarDistance<settings.lodNearDistance*1.25)throw Error('Invalid portable Graph runtime settings.');
    return view.ordered.filter(n=>n.type==='spline').map(n=>n.slot??0);
}
function assertPortableGraphDependencies(component,version=10){
    for(const field of ['graphAsset','sourceMesh','sourceMeshB','sourceMeshC','profileAssetA','profileAssetB','profileAssetC','materialSourceRenderer','materialSourceRendererB','materialSourceRendererC','materialB','materialC','materialD','colliderTarget','lodTarget'])
        if(!(version>=13&&['materialB','materialC','materialD'].includes(field))&&!(version>=14&&GRAPH_INPUT_FIELDS.includes(field))&&!(version>=15&&field==='graphAsset')&&component[field]!=null)throw Error('Unsupported Geometry Graph dependency: '+field);
    for(const field of ['useGraphAsset','autoBindImportedMaterials','generateCollider','runtimeLod'])
        if(!(version>=15&&field==='useGraphAsset')&&component[field]!==false)throw Error('Unsupported Geometry Graph mode: '+field);
    if(component.pbrMaterialHistory!=='')throw Error('Geometry Graph PBR material history is not portable.');
}
const networkComponent=type=>type===TRAFFIC||type===JUNCTION||portableCollider(type)||type===TERRAIN||type===MATERIAL_SOURCE;
function portableColor(value){
    exactKeys(value,['r','g','b','a'],'portable RGBA color');
    if(!Object.values(value).every(n=>Number.isInteger(n)&&n>=0&&n<=255))throw Error('Invalid portable RGBA color.');
    return {r:value.r,g:value.g,b:value.b,a:value.a};
}
function materialFields(type){
    if(type===ROAD)return ['roadMaterial'];
    if(type===EXTRUDE||type===DEFORM)return ['material'];
    if(type===GRAPH)return ['material','materialB','materialC','materialD'];
    throw Error('Unsupported portable Material owner.');
}
function parsePortableMaterialUuids(type,uuids){
    const fields=materialFields(type);
    if(!Array.isArray(uuids)||uuids.length!==fields.length)throw Error('Invalid portable Material slot count.');
    return Array.from(uuids,uuid=>uuid===null?null:parsePortablePrefabUuids([uuid])[0]);
}
function collectPortableMaterialUuids(model){
    const unique=new Set();
    const walk=n=>{
        for(const c of n.components||[])for(const uuid of c.materialUuids||[])if(uuid!==null)unique.add(uuid);
        n.children.forEach(walk);
    };
    model.roots.forEach(walk);
    if(unique.size>128)throw Error('Authoring group exceeds 128 distinct Material assets.');
    return [...unique];
}
function restorePortableMaterials(node,type,uuids,assets,classOf){
    const fields=materialFields(type),expected=parsePortableMaterialUuids(type,uuids);
    const owners=(node?.components||[]).filter(c=>classOf(c)===type);
    if(!node||node.isValid===false||owners.length!==1||owners[0].isValid===false)throw Error('Invalid portable Material owner.');
    const owner=owners[0];
    if(fields.some(field=>!(field in owner)||owner[field]!=null))throw Error('Material restoration requires empty component slots.');
    if(!Array.isArray(assets)||assets.length!==expected.length||Array.from(assets).some((asset,k)=>expected[k]===null?asset!==null:!asset||asset.isValid===false||classOf(asset)!=='cc.Material'||asset.uuid!==expected[k]))
        throw Error('Invalid or unavailable portable Material asset.');
    const previous=fields.map(field=>owner[field]);
    try{
        fields.forEach((field,k)=>{owner[field]=assets[k];});
        if(fields.some((field,k)=>owner[field]!==assets[k]))throw Error('Material binding readback failed.');
    }catch(error){fields.forEach((field,k)=>{owner[field]=previous[k];});throw error;}
    return true;
}
function assertPortableRenderer(node,component,type,classOf,version=8){
    if(version<13&&component[type===ROAD?'roadMaterial':'material']!=null)throw Error('Custom renderer Material is not portable.');
    const renderers=(node.components||[]).filter(c=>classOf(c)==='cc.MeshRenderer');
    if(renderers.length!==1)throw Error('Portable renderer requires one MeshRenderer.');
    const renderer=renderers[0];
    if(renderer.enabled===false||renderer.isValid===false)throw Error('Portable renderer requires an enabled MeshRenderer.');
    if(renderer.mesh!=null&&renderer.mesh!==(type===DEFORM?component._generated:component._mesh))throw Error('External Mesh is not portable.');
    const materials=renderer.sharedMaterials;
    const overrides=version>=13?materialFields(type).map(field=>component[field]):[];
    if(!Array.isArray(materials)||materials.some((mat,k)=>mat!=null&&mat!==component._fallback&&mat!==overrides[k]))throw Error('Custom MeshRenderer materials are not portable; assign the matching component Material slot.');
    const generators=(node.components||[]).filter(c=>['Splines.SplineRoad','Splines.SplineExtrude','Splines.SplineMeshDeform','Splines.SplineGeometryGraphRenderer','Splines.SplineJunctionMesh','Splines.Spline2DPath'].includes(classOf(c)));
    if(generators.length!==1)throw Error('Portable renderer requires a dedicated MeshRenderer node.');
}
function portableArraySpecs(type,version=29){
    if(!Object.hasOwn(PORTABLE_COMPONENTS,type))throw Error('Unsupported portable component type.');
    if(version>=30&&type==='Splines.SplineLengthMonitor')return {thresholds:{type:'Splines.SplineLengthThreshold',max:64,
        fields:{id:['String',1,64],enabled:['Boolean'],threshold:['Float',0,1e7],hysteresis:['Float',0,1e7]},empty:['onCrossAbove','onCrossBelow']}};
    if(version>=32&&type===JUNCTION){
        const base=PORTABLE_ARRAYS[JUNCTION].connections;
        return {connections:{...base,fields:{...base.fields,laneCount:['Integer',1,32],laneWidth:['Float',Number.MIN_VALUE,100]}},
            laneMappings:{type:'Splines.SplineJunctionLaneMapping',max:1024,fields:{
                entryIndex:['Integer',0,31],exitIndex:['Integer',0,31],fromLane:['Integer',0,31],toLane:['Integer',0,31]}}};
    }
    return PORTABLE_ARRAYS[type]||{};
}
function validatePortableLaneMappings(arrays,enabled=false){
    const links=arrays.connections,rows=arrays.laneMappings;
    // The legacy 64-link ceiling remains available for untouched Junctions.
    const authored=enabled||rows.length>0||links.some(l=>l.laneCount!==2||l.laneWidth!==3.5);
    if(authored&&links.length>32)throw Error('Portable lane mapping requires 2–32 connections.');
    const seen=new Set();
    for(const row of rows){
        const {entryIndex,exitIndex,fromLane,toLane}=row;
        const from=links[entryIndex],to=links[exitIndex],key=entryIndex+':'+exitIndex+':'+fromLane;
        if(!from||!to||entryIndex===exitIndex||fromLane>=from.laneCount||toLane>=to.laneCount||seen.has(key))
            throw Error('Invalid or duplicate portable Junction lane mapping.');
        seen.add(key);
    }
}
function parsePortableArrays(type,arrays,version=29){
    const specs=portableArraySpecs(type,version);
    exactKeys(arrays,Object.keys(specs),'portable typed arrays');
    const result={};
    for(const [key,spec] of Object.entries(specs)){
        const list=arrays[key];
        if(!Array.isArray(list)||list.length<(spec.min||0)||list.length>spec.max)throw Error(type+'.'+key+' requires '+(spec.min||0)+'–'+spec.max+' typed records.');
        if(spec.primitive){
            if(!list.every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=spec.range[0]&&n<=spec.range[1]))throw Error('Invalid manual road half width.');
            result[key]=list.slice();continue;
        }
        result[key]=list.map((record,i)=>{
            exactKeys(record,Object.keys(spec.fields),type+'.'+key+'['+i+']');
            const value={};
            for(const [field,[kind,min,max]] of Object.entries(spec.fields)){
                const v=record[field],valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
                if(kind==='IntegerArray'){
                    if(!Array.isArray(v)||!v.length||v.length>64||!v.every(n=>valid(n)&&Number.isInteger(n))||new Set(v).size!==v.length)throw Error('Invalid/duplicate traffic phase exit index.');
                    value[field]=v.slice();
                }else if(kind==='String'){
                    if(typeof v!=='string'||!v.trim()||v.length<min||v.length>max)throw Error('Invalid typed string '+key+'.'+field);
                    value[field]=v;
                }else if(kind==='Vec3'){
                    if(!Array.isArray(v)||v.length!==3||!v.every(valid))throw Error('Invalid typed Vec3 '+key+'.'+field);
                    value[field]=v.slice();
                }else{
                    if(kind==='Boolean'?typeof v!=='boolean':!valid(v)||(kind==='Integer'&&!Number.isInteger(v)))
                        throw Error('Invalid typed field '+key+'.'+field);
                    value[field]=v;
                }
            }
            return value;
        });
    }
    if(version>=32&&type===JUNCTION)validatePortableLaneMappings(result);
    if(version>=30&&type==='Splines.SplineLengthMonitor'&&(new Set(result.thresholds.map(r=>r.id)).size!==result.thresholds.length||
        result.thresholds.some(r=>/[\u0000-\u001f\u007f]/.test(r.id))))throw Error('Invalid or duplicate Length Threshold ID.');
    if(type===POPULATION&&new Set(result.densityKeys.map(k=>k.progress)).size!==result.densityKeys.length)throw Error('Duplicate population density key progress.');
    if(type==='Splines.SplineEventTrack'&&new Set(result.markers.map(m=>m.id)).size!==result.markers.length)
        throw Error('Duplicate event marker ID.');
    if(type==='Splines.SplineSpeedProfile'){
        if(new Set(result.keys.map(k=>k.progress)).size!==result.keys.length)throw Error('Duplicate speed profile key progress.');
        if(result.zones.some(z=>z.start===z.end))throw Error('Speed profile zone must have distinct endpoints.');
    }
    return result;
}
/** Instantiate only registered, allowlisted value classes. Called on a
 * newly created component inside the group transaction, before snapshot.
 * No untrusted class names or arbitrary property paths are accepted.
 */
function restorePortableArrays(node,type,arrays,cc,classOf,splineTargets,version=29){
    const checked=parsePortableArrays(type,arrays,version),specs=portableArraySpecs(type,version);
    const components=(node?.components||[]).filter(c=>classOf(c)===type);
    if(components.length!==1||node.isValid===false)throw Error('Requires one valid portable component.');
    const component=components[0],prepared={};
    const isJunction=type==='Splines.SplineJunction';
    if(isJunction&&version>=32)validatePortableLaneMappings(checked,component.enableLaneMapping===true);
    if(isJunction){
        if(!Array.isArray(splineTargets)||!splineTargets.length||splineTargets.length>32||new Set(splineTargets).size!==splineTargets.length)
            throw Error('Invalid Junction spline target table.');
    }else if(splineTargets!==undefined)throw Error('Unexpected spline target table.');
    for(const [key,spec] of Object.entries(specs)){
        if(!Array.isArray(component[key])||component[key].length)throw Error('Typed restoration requires an empty new '+key+' array.');
        if(spec.primitive||!checked[key].length){prepared[key]=checked[key].slice();continue;}
        const Ctor=cc.js?.getClassByName?.(spec.type);
        if(typeof Ctor!=='function'||typeof cc.Vec3!=='function')throw Error('Serialized value class unavailable: '+spec.type);
        prepared[key]=checked[key].map(record=>{
            const item=new Ctor();
            if(classOf(item)!==spec.type)throw Error('Unexpected serialized value class.');
            for(const key of spec.empty||[])if(!Array.isArray(item[key])||item[key].length)throw Error('Expected empty event handler array '+key);
            for(const [field,[kind]] of Object.entries(spec.fields)){
                if(spec.splineReference&&field==='splineIndex'){
                    const target=splineTargets[record[field]];
                    const sources=(target?.components||[]).filter(c=>classOf(c)==='Splines.SplineContainer');
                    if(!target||target.isValid===false||sources.length!==1||sources[0].isValid===false||sources[0].enabled===false||!('spline' in item)||item.spline!=null)
                        throw Error('Invalid Junction target spline.');
                    item.spline=sources[0];
                    if(item.spline!==sources[0])throw Error('Junction spline binding failed.');
                }else{
                    if(!(field in item))throw Error('Missing serialized value field '+field);
                    item[field]=kind==='Vec3'?new cc.Vec3(...record[field]):kind==='IntegerArray'?record[field].slice():record[field];
                }
            }
            return item;
        });
    }
    // All construction/validation precedes any assignment.
    const old=Object.fromEntries(Object.keys(prepared).map(k=>[k,component[k]]));
    try{for(const key of Object.keys(prepared))component[key]=prepared[key];}
    catch(error){for(const key of Object.keys(old))component[key]=old[key];throw error;}
    return true;
}
/** Only called for newly created Nodes within the same import wrapper. */
/** Restore the ordered per-exit Road table only after spline and Junction bindings exist. */
function restorePortableRoadSources(node,targets,classOf){
    if(!node||node.isValid===false||!Array.isArray(targets)||!targets.length||targets.length>64)
        throw Error('Invalid Road source target table.');
    const owners=(node.components||[]).filter(c=>classOf(c)===TRAFFIC);
    if(owners.length!==1||owners[0].isValid===false)throw Error('Requires one valid Traffic Controller.');
    const owner=owners[0],local=(node.components||[]).filter(c=>classOf(c)===JUNCTION);
    const junction=owner.junction||(local.length===1?local[0]:null);
    if(!junction||junction.isValid===false||classOf(junction)!==JUNCTION||!Array.isArray(junction.connections)||targets.length!==junction.connections.length)
        throw Error('Road source count must match Junction link count.');
    if(!Array.isArray(owner.conflictRoadSources)||owner.conflictRoadSources.length)throw Error('Road source restoration requires an empty array.');
    const prepared=targets.map((target,index)=>{
        const roads=(target?.components||[]).filter(c=>classOf(c)===ROAD);
        if(!target||target.isValid===false||roads.length!==1||roads[0].isValid===false||roads[0].enabled===false||
            !junction.connections[index]?.spline||typeof roads[0].getSpline!=='function'||roads[0].getSpline()!==junction.connections[index].spline)
            throw Error('Road source missing/disabled or does not match Junction exit spline.');
        return roads[0];
    });
    const old=owner.conflictRoadSources;
    try{
        owner.conflictRoadSources=prepared;
        if(!Array.isArray(owner.conflictRoadSources)||owner.conflictRoadSources.length!==prepared.length||
           prepared.some((road,index)=>owner.conflictRoadSources[index]!==road))throw Error('Road source binding readback failed.');
    }catch(error){owner.conflictRoadSources=old;throw error;}
    return true;
}
function restorePortableObstacles(node,targets,classOf){return restorePortableColliderSlots(node,targets,classOf,'obstacleColliders');}
function restorePortableColliderSlots(node,targets,classOf,field){
    if(!['obstacleColliders','surfaceColliders'].includes(field))throw Error('Unsupported portable Collider binding field.');
    const label=field==='surfaceColliders'?'Surface':'Obstacle';
    const owners=(node?.components||[]).filter(c=>classOf(c)===POPULATION);
    if(!node||node.isValid===false||owners.length!==1||owners[0].isValid===false||!Array.isArray(targets)||!targets.length||targets.length>64)throw Error('Invalid portable Collider owner or target table.');
    const owner=owners[0];
    if(!Array.isArray(owner[field])||owner[field].length)throw Error(label+' restoration requires an empty array.');
    const prepared=targets.map(target=>{
        const components=target?.components||[],colliders=components.filter(c=>portableCollider(classOf(c))),collider=colliders[0];
        if(!target||target.isValid===false||colliders.length!==1||collider.isValid===false)throw Error('Collider target requires one dedicated portable Collider.');
        const type=classOf(collider);
        if(type===TERRAIN_COLLIDER){
            terrainAssetOwner(target,TERRAIN_COLLIDER,classOf);
            if(!collider.terrain||collider.terrain.isValid===false||classOf(collider.terrain)!=='cc.TerrainAsset')throw Error('TerrainCollider target requires a restored Terrain asset.');
            const visual=components.find(c=>classOf(c)===TERRAIN);
            if(visual&&visual._asset!==collider.terrain)throw Error('TerrainCollider must share restored Terrain asset.');
        }else{
            if(components.length!==1)throw Error('Collider target requires one dedicated portable Collider.');
            if(type===MESH_COLLIDER&&(!collider.mesh||collider.mesh.isValid===false||classOf(collider.mesh)!=='cc.Mesh'))throw Error('MeshCollider target requires a restored Mesh asset.');
        }
        return collider;
    });
    if(field==='surfaceColliders'&&!prepared.some(c=>c.enabled!==false))throw Error('Surface Projection requires an enabled Collider target.');
    const previous=owner[field];
    try{owner[field]=prepared;if(!Array.isArray(owner[field])||owner[field].length!==prepared.length||prepared.some((v,k)=>owner[field][k]!==v))throw Error(label+' binding readback failed.');}
    catch(error){owner[field]=previous;throw error;}
    return true;
}
function restorePortableSplineReference(node,target,type,classOf,binding){
    if(type==='Splines.SplineJunction'||!Object.hasOwn(PORTABLE_COMPONENTS,type)||!node||!target||node.isValid===false||target.isValid===false)
        throw Error('Invalid portable spline binding.');
    const owners=(node.components||[]).filter(c=>classOf(c)===type);
    if(binding!==undefined&&!projectionNodeFields(type).includes(binding)&&!((binding==='modifiers'&&(type===ROAD||type===POPULATION))||(['noise','parentNode'].includes(binding)&&type===POPULATION)||(['splineB','splineC'].includes(binding)&&type===GRAPH)||(['graphSplineB','graphSplineC'].includes(binding)&&type===POPULATION)))throw Error('Unsupported portable binding field.');
    const traffic=type===TRAFFIC,field=binding??(traffic?'junction':'spline');
    const projectionNodeBinding=projectionNodeFields(type).includes(field);
    const sources=field==='parentNode'||projectionNodeBinding?[target]:(target.components||[]).filter(c=>classOf(c)===(field==='modifiers'?MODIFIERS:field==='noise'?NOISE:traffic?JUNCTION:'Splines.SplineContainer'));
    if(owners.length!==1||sources.length!==1||owners[0].isValid===false||sources[0].isValid===false||(['spline','splineB','splineC','graphSplineB','graphSplineC'].includes(field)&&sources[0].enabled===false))
        throw Error(traffic?'Requires one valid Traffic Controller and target Junction.':'Requires one valid portable component and one enabled target spline.');
    const owner=owners[0],source=sources[0];
    if(!(field in owner)||owner[field]!==null&&owner[field]!==undefined)
        throw Error('Portable reference restoration requires an empty '+field+' field.');
    owner[field]=source;
    if(owner[field]!==source)throw Error('Portable reference binding readback failed.');
    return true;
}
function portableFieldSpec(type,version){
    if(!Object.hasOwn(PORTABLE_COMPONENTS,type))throw Error('Unsupported portable component type.');
    const fields=PORTABLE_COMPONENTS[type].fields;
    if(version>=32&&type===JUNCTION)return {...fields,enableLaneMapping:['Boolean']};
    if(version>=29&&type==='Splines.SplineLengthMonitor')return {...fields,lengthSpace:['Enum',0,1],...(version>=30?{hysteresis:['Float',0,1e7]}:{})};
    return version>=26&&(type===ROAD||type===EXTRUDE)?{...fields,useNoiseLayers:['Boolean']}:fields;
}
function usesPortableNoiseGraph(text){
    return parseGraph(text).graph.nodes.some(n=>n.type==='noise'&&n.noiseMode===1);
}
function portableComponentFields(type,version=25){
    return Object.entries(portableFieldSpec(type,version)).map(([key,[dumpType]])=>({key,dumpType:dumpType==='Color'?'cc.Color':dumpType==='Vector3'?'cc.Vec3':dumpType}));
}
function parsePortableComponents(list,version=2){
    if(![2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32].includes(version))throw Error('Unsupported portable record version.');
    if(!Array.isArray(list)||list.length>(version>=11?12:version>=10?11:version>=8?10:version>=7?8:version>=6?7:version>=5?6:4))throw Error('Too many portable components per Node.');
    const seen=new Set();
    return list.map(c=>{
        exactKeys(c,['type','enabled','settings',...(version>=3?['arrays']:[]),...(version>=4?['splineIndex']:[]),...(version>=7&&c?.type===TRAFFIC?['junctionIndex']:[]),...(version>=8&&c?.type===ROAD?['modifierIndex']:[]),...(version>=9&&c?.type===TRAFFIC?['roadIndices']:[]),...(version>=10&&hasSplineSlots(c?.type)?['splineBIndex','splineCIndex']:[]),...(version>=12&&c?.type===POPULATION?['prefabUuids']:[]),...(version>=13&&rendererComponent(c?.type)?['materialUuids']:[]),...(version>=14&&c?.type===GRAPH?['graphInputUuids']:[]),...(version>=15&&hasSplineSlots(c?.type)?['sharedGraph']:[]),...(version>=16&&c?.type===POPULATION?['modifierIndex','noiseIndex','parentNodeIndex']:[]),...(version>=18&&c?.type===POPULATION?['obstacleIndices']:[]),...(version>=20&&c?.type===POPULATION?['surfaceIndices']:[]),...((version>=21&&c?.type===MESH_COLLIDER||version>=27&&c?.type===DEFORM)?['meshUuid']:[]),...((version>=22&&c?.type===TERRAIN||version>=25&&c?.type===TERRAIN_COLLIDER)?['terrainUuid']:[]),...(version>=22&&c?.type===POPULATION?['terrainIndices']:[]),...(version>=23&&c?.type===POPULATION?['materialIndices']:[]),...(version>=23&&c?.type===MATERIAL_SOURCE?['meshUuid','materialUuids']:[]),...(version>=24&&c?.type===POPULATION?['occupancyPeerIndices']:[]),...(version>=28&&c?.type===BENDER?['benderHierarchy']:[]),...(version>=31&&projectionComponent(c?.type)?['nodeBindings']:[])],'portable component');
        if(typeof c.type!=='string'||!Object.hasOwn(PORTABLE_COMPONENTS,c.type)||seen.has(c.type)||
           typeof c.enabled!=='boolean'||version<(PORTABLE_COMPONENTS[c.type].minVersion||2))throw Error('Invalid or duplicate portable component.');
        seen.add(c.type);
        const spec=portableFieldSpec(c.type,version);
        exactKeys(c.settings,Object.keys(spec),'portable component settings');
        const settings={};
        for(const [key,[kind,min,max]] of Object.entries(spec)){
            const v=c.settings[key];
            if(kind==='Color'){settings[key]=portableColor(v);continue;}
            if(kind==='Vector3'){settings[key]=portableVector(v,min,max);continue;}
            if(kind==='String'){if(typeof v!=='string'||v.length>min)throw Error('Invalid '+c.type+'.'+key);settings[key]=v;continue;}
            if(kind==='Boolean'?typeof v!=='boolean':
                typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||
                (kind!=='Float'&&!Number.isInteger(v)))throw Error('Invalid '+c.type+'.'+key);
            settings[key]=v;
        }
        let nodeBindings;
        if(projectionComponent(c.type)){
            if(settings.previewInEditor)throw Error('Portable Projection requires Editor preview disabled.');
            const fields=projectionNodeFields(c.type);
            exactKeys(c.nodeBindings,fields,'portable projection Node bindings');
            nodeBindings={};
            for(const field of fields){
                const index=c.nodeBindings[field];
                if(index!==null&&(!Number.isInteger(index)||index<0||index>=128))throw Error('Invalid portable projection Node index.');
                nodeBindings[field]=index;
            }
        }
        if(version>=3&&c.type==='Splines.SplineNoise'&&settings.seed===-2147483648)throw Error('Noise global seed exceeds runtime range.');
        if(version>=4&&c.splineIndex!==null&&(!Number.isInteger(c.splineIndex)||c.splineIndex<0||c.splineIndex>=32))
            throw Error('Invalid portable spline index.');
        if(networkComponent(c.type)&&c.splineIndex!==null)throw Error('Network component must not use a direct spline index.');
        if(version>=16&&c.type===POPULATION)for(const key of ['modifierIndex','noiseIndex','parentNodeIndex']){
            if(c[key]!==null&&(!Number.isInteger(c[key])||c[key]<0||c[key]>=128))throw Error('Invalid portable Population '+key+'.');
        }
        if(c.type===ROAD&&c.modifierIndex!==null&&(!Number.isInteger(c.modifierIndex)||c.modifierIndex<0||c.modifierIndex>=128))throw Error('Invalid portable Modifier index.');
        const obstacleIndices=version>=18&&c.type===POPULATION?parseColliderIndices(c.obstacleIndices):[];
        const surfaceIndices=version>=20&&c.type===POPULATION?parseColliderIndices(c.surfaceIndices,'surface'):[];
        const terrainIndices=version>=22&&c.type===POPULATION?parseTerrainIndices(c.terrainIndices):[];
        const materialIndices=version>=23&&c.type===POPULATION?parseTerrainIndices(c.materialIndices):[];
        const occupancyPeerIndices=version>=24&&c.type===POPULATION?parseOccupancyPeerIndices(c.occupancyPeerIndices):[];
        const prefabUuids=version>=12&&c.type===POPULATION?parsePortablePrefabUuids(c.prefabUuids):[];
        const materialUuids=version>=13&&rendererComponent(c.type)?parsePortableMaterialUuids(c.type,c.materialUuids):[];
        const graphInputUuids=version>=14&&c.type===GRAPH?parsePortableGraphInputUuids(c.graphInputUuids):undefined;
        const sharedGraph=version>=15&&hasSplineSlots(c.type)?parsePortableSharedGraph(c.type,c.sharedGraph):undefined;
        if(hasSplineSlots(c.type)){
            for(const key of ['splineBIndex','splineCIndex'])if(c[key]!==null&&(!Number.isInteger(c[key])||c[key]<0||c[key]>=32))throw Error('Invalid portable Graph spline slot.');
            const activeText=activePortableGraphText(c.type,settings,sharedGraph);
            if(c.type===GRAPH&&version<26&&usesPortableNoiseGraph(activeText))throw Error('Component Layers Noise Path requires authoring group V26.');
            const slots=c.type===GRAPH?validatePortableGraph(settings,graphInputUuids,activeText):validatePortablePopulation(settings,prefabUuids,activeText,obstacleIndices.length,surfaceIndices,terrainIndices,materialIndices,occupancyPeerIndices);
            if(slots.includes(1)&&c.splineBIndex===null||slots.includes(2)&&c.splineCIndex===null)throw Error('Missing portable Graph spline slot.');
        }
        const benderHierarchy=c.type===BENDER?parsePortableBenderHierarchy(c.benderHierarchy):undefined;
        if(benderHierarchy&&(c.splineIndex===null||benderHierarchy.nodes.filter(n=>n.renderer).length>settings.maxMeshes||
            (settings.rangeMode===1?settings.endDistance<=settings.startDistance:settings.endProgress<=settings.startProgress)))
            throw Error('Invalid portable Object Bender spline, range or mesh limit.');
        if(c.type===DEFORM&&(settings.rangeMode===1?settings.endDistance<=settings.startDistance:settings.endProgress<=settings.startProgress))throw Error('Invalid portable Mesh Deform range.');
        if(c.type===TRAFFIC){
            if(c.junctionIndex!==null&&(!Number.isInteger(c.junctionIndex)||c.junctionIndex<0||c.junctionIndex>=128))throw Error('Invalid portable Junction index.');
            if(version<9&&settings.conflictAutoRoadWidths)throw Error('Automatic Road references are not portable.');
            if(version>=9&&(!Array.isArray(c.roadIndices)||c.roadIndices.length>64||!c.roadIndices.every(n=>Number.isInteger(n)&&n>=0&&n<128)))throw Error('Invalid portable Road indices.');
            if(settings.conflictProbeIgnoreOrigin>=settings.conflictProbeLookahead)throw Error('Invalid traffic probe origin distance.');
            if(settings.adaptiveTraffic&&settings.minGreenSeconds>settings.maxGreenSeconds)throw Error('Invalid adaptive traffic min/max Green.');
        }
        if(version>=32&&c.type===JUNCTION)validatePortableLaneMappings(parsePortableArrays(c.type,c.arrays,version),settings.enableLaneMapping);
        return {type:c.type,enabled:c.enabled,settings,...(nodeBindings?{nodeBindings}:{}),...(benderHierarchy?{benderHierarchy}:{}),...(version>=3?{arrays:parsePortableArrays(c.type,c.arrays,version)}:{}),...(version>=4?{splineIndex:c.splineIndex}:{}),...(c.type===TRAFFIC?{junctionIndex:c.junctionIndex}:{}),...(c.type===ROAD?{modifierIndex:c.modifierIndex}:{}),...(version>=9&&c.type===TRAFFIC?{roadIndices:c.roadIndices.slice()}:{}),...(hasSplineSlots(c.type)?{splineBIndex:c.splineBIndex,splineCIndex:c.splineCIndex}:{}),...(version>=12&&c.type===POPULATION?{prefabUuids}:{}),...(version>=13&&rendererComponent(c.type)?{materialUuids}:{}),...(graphInputUuids?{graphInputUuids}:{}),...(version>=15&&hasSplineSlots(c.type)?{sharedGraph}:{}),...(version>=16&&c.type===POPULATION?{modifierIndex:c.modifierIndex,noiseIndex:c.noiseIndex,parentNodeIndex:c.parentNodeIndex}:{}),...(version>=18&&c.type===POPULATION?{obstacleIndices}:{}),...(version>=20&&c.type===POPULATION?{surfaceIndices}:{}),...((c.type===MESH_COLLIDER||c.type===DEFORM)?{meshUuid:parsePortableColliderMeshUuid(c.meshUuid)}:{}),...((c.type===TERRAIN||c.type===TERRAIN_COLLIDER)?{terrainUuid:parsePortableTerrainUuid(c.terrainUuid)}:{}),...(version>=22&&c.type===POPULATION?{terrainIndices}:{}),...(version>=23&&c.type===POPULATION?{materialIndices}:{}),...(version>=24&&c.type===POPULATION?{occupancyPeerIndices}:{}),...(c.type===MATERIAL_SOURCE?{meshUuid:parsePortableColliderMeshUuid(c.meshUuid),materialUuids:parseMaterialSourceUuids(c.materialUuids)}:{})};
    });
}
function capturePortableComponents(node,classOf,version=2,splineIndexOf,junctionIndexOf,modifierIndexOf,roadIndexOf,noiseIndexOf,nodeIndexOf,obstacleIndexOf,terrainIndexOf,materialIndexOf,occupancyIndexOf){
    const list=[];
    for(const component of node.components||[]){
        const type=classOf(component);
        // V2–V31 do not carry directed lane tables or per-link layouts.
        // Reject even disabled non-default authoring instead of dropping it.
        if(version<32&&type===JUNCTION&&(component.enableLaneMapping!==undefined&&component.enableLaneMapping!==false||
            component.laneMappings!==undefined&&(!Array.isArray(component.laneMappings)||component.laneMappings.length!==0)||
            (component.connections||[]).some(link=>link&&(link.laneCount!==undefined&&link.laneCount!==2||link.laneWidth!==undefined&&link.laneWidth!==3.5))))
            throw Error('Portable Junction Lane Mapping requires a future schema. Use V32.');
        if(version>=26&&version<28&&type===BENDER&&component.useNoiseLayers===true)
            throw Error('Portable Noise Layers for Object Bender require a future schema.');
        if(version===26&&type===DEFORM&&component.useNoiseLayers===true)
            throw Error('Portable Mesh Deform Noise Layers requires authoring group V27.');
        if(portableCollider(type)||type===TERRAIN||type===MATERIAL_SOURCE||!Object.hasOwn(PORTABLE_COMPONENTS,type))continue; // Collider records are captured only for referenced dedicated nodes.
        const spec=PORTABLE_COMPONENTS[type];
        if(version<31&&projectionComponent(type))throw Error('Portable Projection components require authoring group V31.');
        if(version<(spec.minVersion||2))continue;
        // V2–V28 have no length-space field. Never silently downgrade
        // World or malformed settings to Local during portable export.
        if(version<29&&type==='Splines.SplineLengthMonitor'&&component.lengthSpace!==undefined&&component.lengthSpace!==0)
            throw Error('Portable Length Monitor requires Local lengthSpace for this authoring schema. World requires a future schema.');
        if(version<30&&type==='Splines.SplineLengthMonitor'&&component.hysteresis!==undefined&&component.hysteresis!==0)
            throw Error('Portable Length Monitor requires zero hysteresis for this authoring schema. Nonzero hysteresis requires a future schema.');
        if(version<30&&type==='Splines.SplineLengthMonitor'&&component.thresholds!==undefined&&(!Array.isArray(component.thresholds)||component.thresholds.length))
            throw Error('Portable Length Monitor requires empty additional thresholds for this authoring schema.');
        if(version<26&&(type===ROAD||type===EXTRUDE)&&component.useNoiseLayers===true)
            throw Error('Renderer Noise Layers requires authoring group V26.');
        let nodeBindings;
        if(projectionComponent(type)){
            nodeBindings={};
            for(const field of projectionNodeFields(type)){
                const target=component[field];
                if(target!=null&&(typeof nodeIndexOf!=='function'||target.isValid===false||target.active===false||target.activeInHierarchy===false))
                    throw Error('Invalid portable projection Node reference.');
                nodeBindings[field]=target==null?null:nodeIndexOf(target);
            }
        }
        let splineIndex=null;
        if(component.spline!==null&&component.spline!==undefined){
            if(version<4||typeof splineIndexOf!=='function')
                throw Error(type+' has an explicit spline reference; portable reference remapping is not supported in this schema.');
            splineIndex=splineIndexOf(component.spline);
        }
        let splineBIndex=null,splineCIndex=null,prefabUuids=[],graphInputUuids,sharedGraph;
        if(version>=15&&hasSplineSlots(type))sharedGraph=captureSharedGraph(type,component,classOf);
        if(type===GRAPH){
            assertPortableGraphDependencies(component,version);
            if(version>=14)graphInputUuids=parsePortableGraphInputUuids(GRAPH_INPUT_FIELDS.map((field,k)=>{
                const asset=component[field];
                if(asset==null)return null;
                if(asset.isValid===false||classOf(asset)!==(k<3?'cc.Mesh':'cc.JsonAsset')||(k>=3&&!obj(asset.json)))throw Error('Invalid portable Graph input asset.');
                return asset.uuid;
            }));
            if(component.splineB!=null)splineBIndex=splineIndexOf(component.splineB);
            if(component.splineC!=null)splineCIndex=splineIndexOf(component.splineC);
        }
        if(type===POPULATION){
            assertPortablePopulationDependencies(component,version);
            if(version>=12){
                if(!Array.isArray(component.prefabs)||component.prefabs.length>128)throw Error('Invalid Prefab slot array.');
                prefabUuids=parsePortablePrefabUuids(Array.from(component.prefabs,asset=>{
                    if(!asset||asset.isValid===false||classOf(asset)!=='cc.Prefab'||!asset.data||asset.data.isValid===false)throw Error('Invalid portable Prefab asset.');
                    return asset.uuid;
                }));
            }
            if(component.graphSplineB!=null)splineBIndex=splineIndexOf(component.graphSplineB);
            if(component.graphSplineC!=null)splineCIndex=splineIndexOf(component.graphSplineC);
        }
        let modifierIndex=null,noiseIndex=null,parentNodeIndex=null,obstacleIndices=[],surfaceIndices=[],terrainIndices=[],materialIndices=[],occupancyPeerIndices=[];
        if(version>=24&&type===POPULATION){
            if(!Array.isArray(component.occupancyPeerNodes)||component.occupancyPeerNodes.length>16||new Set(component.occupancyPeerNodes).size!==component.occupancyPeerNodes.length)throw Error('Invalid portable Occupancy peer slots.');
            if(component.occupancyPeerNodes.length&&typeof occupancyIndexOf!=='function')throw Error('Occupancy remapping unavailable.');
            if(component.occupancyPeerNodes.length&&(node.active===false||node.activeInHierarchy===false||component.enabled!==true))throw Error('Occupancy owner must be active.');
            occupancyPeerIndices=Array.from(component.occupancyPeerNodes,n=>occupancyIndexOf(n));
        }
        if(version>=23&&type===POPULATION){
            if(!Array.isArray(component.graphMaterialNodes)||component.graphMaterialNodes.length>8)throw Error('Invalid portable Material slots.');
            if(component.graphMaterialNodes.length&&typeof materialIndexOf!=='function')throw Error('Material remapping unavailable.');
            materialIndices=Array.from(component.graphMaterialNodes,n=>materialIndexOf(n));
        }
        if(version>=22&&type===POPULATION){
            if(!Array.isArray(component.graphTerrainNodes)||component.graphTerrainNodes.length>8)throw Error('Invalid portable Terrain slots.');
            if(component.graphTerrainNodes.length&&typeof terrainIndexOf!=='function')throw Error('Terrain remapping unavailable.');
            terrainIndices=Array.from(component.graphTerrainNodes,n=>terrainIndexOf(n));
        }
        if(version>=20&&type===POPULATION){
            if(!Array.isArray(component.surfaceColliders)||component.surfaceColliders.length>64)throw Error('Invalid portable surface array.');
            if(component.surfaceColliders.length&&typeof obstacleIndexOf!=='function')throw Error('Surface remapping unavailable.');
            surfaceIndices=component.surfaceColliders.map(c=>obstacleIndexOf(c));
        }
        if(version>=18&&type===POPULATION){
            if(!Array.isArray(component.obstacleColliders)||component.obstacleColliders.length>64)throw Error('Invalid portable obstacle array.');
            if(component.obstacleColliders.length&&typeof obstacleIndexOf!=='function')throw Error('Obstacle remapping unavailable.');
            obstacleIndices=component.obstacleColliders.map(c=>obstacleIndexOf(c));
        }
        if(version>=16&&type===POPULATION){
            if(component.noise!=null){if(typeof noiseIndexOf!=='function')throw Error('Noise reference remapping unavailable.');noiseIndex=noiseIndexOf(component.noise);}
            if(component.parentNode!=null){if(typeof nodeIndexOf!=='function')throw Error('Parent Node reference remapping unavailable.');parentNodeIndex=nodeIndexOf(component.parentNode);}
        }
        const benderHierarchy=type===BENDER?capturePortableBenderHierarchy(component,classOf):undefined;
        const meshUuid=type===DEFORM?validatePortableDeformMesh(component.sourceMesh,classOf):null;
        let materialUuids=[];
        if(rendererComponent(type)){
            assertPortableRenderer(node,component,type,classOf,version);
            if(version>=13)materialUuids=parsePortableMaterialUuids(type,materialFields(type).map(field=>{
                const asset=component[field];
                if(asset==null)return null;
                if(asset.isValid===false||classOf(asset)!=='cc.Material')throw Error('Invalid portable Material asset.');
                return asset.uuid;
            }));
        }
        if((type===ROAD||version>=16&&type===POPULATION)&&component.modifiers!=null){
            if(typeof modifierIndexOf!=='function')throw Error('Modifier reference remapping unavailable.');
            modifierIndex=modifierIndexOf(component.modifiers);
        }
        let junctionIndex=null;
        if(type===TRAFFIC&&component.junction!=null){
            if(typeof junctionIndexOf!=='function')throw Error('Junction reference remapping unavailable.');
            junctionIndex=junctionIndexOf(component.junction);
        }
        let roadIndices=[];
        if(version>=9&&type===TRAFFIC){
            if(!Array.isArray(component.conflictRoadSources)||component.conflictRoadSources.length>64)throw Error('Invalid Road source array.');
            if(component.conflictRoadSources.length&&typeof roadIndexOf!=='function')throw Error('Road reference remapping unavailable.');
            roadIndices=component.conflictRoadSources.map(target=>roadIndexOf(target));
        }
        const arraySpecs=version>=3?portableArraySpecs(type,version):{};
        for(const field of spec.empty)if(!(version>=9&&type===TRAFFIC&&field==='conflictRoadSources')&&!(version>=12&&type===POPULATION&&field==='prefabs')&&!(version>=18&&type===POPULATION&&field==='obstacleColliders')&&!(version>=20&&type===POPULATION&&field==='surfaceColliders')&&!(version>=22&&type===POPULATION&&field==='graphTerrainNodes')&&!(version>=23&&type===POPULATION&&field==='graphMaterialNodes')&&!(version>=24&&type===POPULATION&&field==='occupancyPeerNodes')&&!Object.hasOwn(arraySpecs,field)&&(!Array.isArray(component[field])||component[field].length))
            throw Error(type+'.'+field+' must be empty for scalar-only portable export.');
        const settings={},arrays={};
        for(const [key,[kind]] of Object.entries(portableFieldSpec(type,version))){
            const v=type==='Splines.SplineLengthMonitor'&&(key==='lengthSpace'||key==='hysteresis')&&component[key]===undefined?0:component[key];
            settings[key]=kind==='Color'?portableColor({r:v?.r,g:v?.g,b:v?.b,a:v?.a}):kind==='Vector3'?{x:v?.x,y:v?.y,z:v?.z}:v;
        }
        for(const [key,arraySpec] of Object.entries(arraySpecs)){
            const source=type==='Splines.SplineLengthMonitor'&&key==='thresholds'&&component[key]===undefined?[]:component[key];
            if(!Array.isArray(source)||source.length<(arraySpec.min||0)||source.length>arraySpec.max)throw Error('Invalid typed array '+type+'.'+key);
            if(arraySpec.primitive){arrays[key]=source.slice();continue;}
            arrays[key]=source.map(item=>{
                if(!item||classOf(item)!==arraySpec.type)throw Error('Unexpected typed record class '+arraySpec.type);
                for(const field of arraySpec.empty||[])if(!Array.isArray(item[field])||item[field].length)throw Error(type+'.'+key+'.'+field+' must be empty for portable export.');
                const record={};
                for(const [field,[kind]] of Object.entries(arraySpec.fields)){
                    if(arraySpec.splineReference&&field==='splineIndex'){
                        if(!item.spline||typeof splineIndexOf!=='function')throw Error('Junction link requires an explicit spline reference.');
                        record[field]=splineIndexOf(item.spline);
                    }else record[field]=kind==='Vec3'?fromVec(item[field],field):item[field];
                }
                return record;
            });
        }
        list.push({type,enabled:component.enabled,settings,...(nodeBindings?{nodeBindings}:{}),...(benderHierarchy?{benderHierarchy}:{}),...(meshUuid?{meshUuid}:{}),...(version>=3?{arrays}:{}),...(version>=4?{splineIndex}:{}),...(type===TRAFFIC?{junctionIndex}:{}),...(type===ROAD?{modifierIndex}:{}),...(version>=9&&type===TRAFFIC?{roadIndices}:{}),...(hasSplineSlots(type)?{splineBIndex,splineCIndex}:{}),...(version>=12&&type===POPULATION?{prefabUuids}:{}),...(version>=13&&rendererComponent(type)?{materialUuids}:{}),...(graphInputUuids?{graphInputUuids}:{}),...(version>=15&&hasSplineSlots(type)?{sharedGraph}:{}),...(version>=16&&type===POPULATION?{modifierIndex,noiseIndex,parentNodeIndex}:{}),...(version>=18&&type===POPULATION?{obstacleIndices}:{}),...(version>=20&&type===POPULATION?{surfaceIndices}:{}),...(version>=22&&type===POPULATION?{terrainIndices}:{}),...(version>=23&&type===POPULATION?{materialIndices}:{}),...(version>=24&&type===POPULATION?{occupancyPeerIndices}:{})});
    }
    return parsePortableComponents(list,version);
}
function comparePortableComponents(a,b,label,version){
    if(a.length!==b.length)throw Error('Portable component readback mismatch: '+label);
    a.forEach((c,i)=>{
        const d=b[i];
        if(c.type!==d.type||c.enabled!==d.enabled||c.splineIndex!==d.splineIndex||c.junctionIndex!==d.junctionIndex||c.modifierIndex!==d.modifierIndex||c.noiseIndex!==d.noiseIndex||c.parentNodeIndex!==d.parentNodeIndex||c.splineBIndex!==d.splineBIndex||c.splineCIndex!==d.splineCIndex)throw Error('Portable component readback mismatch: '+label);
        if(JSON.stringify(c.nodeBindings)!==JSON.stringify(d.nodeBindings))throw Error('Portable projection Node binding readback mismatch: '+label);
        if(JSON.stringify(c.obstacleIndices)!==JSON.stringify(d.obstacleIndices))throw Error('Portable obstacle readback mismatch: '+label);
        if(JSON.stringify(c.occupancyPeerIndices)!==JSON.stringify(d.occupancyPeerIndices))throw Error('Portable Occupancy peer readback mismatch: '+label);
        if(JSON.stringify(c.materialIndices)!==JSON.stringify(d.materialIndices))throw Error('Portable Material density readback mismatch: '+label);
        if(c.terrainUuid!==d.terrainUuid||JSON.stringify(c.terrainIndices)!==JSON.stringify(d.terrainIndices))throw Error('Portable Terrain readback mismatch: '+label);
        if(c.meshUuid!==d.meshUuid)throw Error('Portable Collider Mesh readback mismatch: '+label);
        if(c.benderHierarchy){
            const x=c.benderHierarchy.nodes,y=d.benderHierarchy?.nodes;
            if(!y||x.length!==y.length)throw Error('Portable Bender hierarchy readback mismatch: '+label);
            x.forEach((row,j)=>{
                const other=y[j],path=label+'.benderHierarchy.'+j;
                if(row.parentIndex!==other.parentIndex||row.name!==other.name||row.active!==other.active||
                    JSON.stringify(row.renderer)!==JSON.stringify(other.renderer))throw Error('Portable Bender hierarchy readback mismatch: '+path);
                compareAuthoringValue(row.localTransform,other.localTransform,path+'.localTransform');
            });
        }
        if(JSON.stringify(c.surfaceIndices)!==JSON.stringify(d.surfaceIndices))throw Error('Portable surface readback mismatch: '+label);
        if(JSON.stringify(c.sharedGraph)!==JSON.stringify(d.sharedGraph))throw Error('Portable shared Graph readback mismatch: '+label);
        if(c.graphInputUuids&&(!d.graphInputUuids||c.graphInputUuids.length!==d.graphInputUuids.length||c.graphInputUuids.some((v,k)=>v!==d.graphInputUuids[k])))throw Error('Portable Graph input slot readback mismatch: '+label);
        if(c.materialUuids&&(!d.materialUuids||c.materialUuids.length!==d.materialUuids.length||c.materialUuids.some((v,k)=>v!==d.materialUuids[k])))throw Error('Portable Material slot readback mismatch: '+label);
        if(c.prefabUuids&&(!d.prefabUuids||c.prefabUuids.length!==d.prefabUuids.length||c.prefabUuids.some((v,k)=>v!==d.prefabUuids[k])))throw Error('Portable Prefab slot readback mismatch: '+label);
        if(c.roadIndices&&(c.roadIndices.length!==d.roadIndices.length||c.roadIndices.some((v,k)=>v!==d.roadIndices[k])))throw Error('Portable Road source readback mismatch: '+label);
        for(const [key,[kind]] of Object.entries(portableFieldSpec(c.type,version))){
            const x=c.settings[key],y=d.settings[key];
            if(kind==='Color'?['r','g','b','a'].some(k=>x[k]!==y[k]):kind==='Vector3'?['x','y','z'].some(k=>Math.abs(x[k]-y[k])>2e-6+2e-7*Math.max(Math.abs(x[k]),Math.abs(y[k]))):kind==='Float'?Math.abs(x-y)>2e-6+2e-7*Math.max(Math.abs(x),Math.abs(y)):x!==y)
                throw Error('Portable component readback mismatch: '+label+'.'+key);
        }
        if(c.arrays){
            const same=(x,y,path)=>{
                if(Array.isArray(x)){
                    if(!Array.isArray(y)||x.length!==y.length)throw Error('Portable typed array readback mismatch: '+path);
                    x.forEach((v,j)=>same(v,y[j],path+'.'+j));
                }else if(obj(x)){for(const key of Object.keys(x))same(x[key],y[key],path+'.'+key);}
                else if(typeof x==='number'?!Number.isFinite(y)||Math.abs(x-y)>2e-6+2e-7*Math.max(Math.abs(x),Math.abs(y)):x!==y)
                    throw Error('Portable typed array readback mismatch: '+path);
            };
            // Integers and booleans are exact, including large noise seeds.
            for(const [key,spec] of Object.entries(portableArraySpecs(c.type,version))){
                const x=c.arrays[key],y=d.arrays[key];
                if(x.length!==y.length)throw Error('Portable typed array readback mismatch: '+label+'.'+key);
                if(spec.primitive){same(x,y,label+'.'+key);continue;}
                x.forEach((record,j)=>{for(const [field,[kind]] of Object.entries(spec.fields)){
                    const path=label+'.'+key+'.'+j+'.'+field;
                    if(kind==='IntegerArray'){
                        if(record[field].length!==y[j][field].length||record[field].some((v,k)=>v!==y[j][field][k]))throw Error('Portable typed array readback mismatch: '+path);
                    }else if(kind==='Integer'||kind==='Boolean'){
                        if(record[field]!==y[j][field])throw Error('Portable typed array readback mismatch: '+path);
                    }else same(record[field],y[j][field],path);
                }});
            }
        }
    });
}
const AUTHORING_GROUP_FORMAT='cocos-splines/authoring-group';
const MAX_GROUP_SPLINES=32,MAX_GROUP_NODES=128,MAX_GROUP_DEPTH=16;
const GROUP_WRAPPER='Imported Authoring Group';
const identityTransform=()=>({position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]});
function groupName(name){
    if(typeof name!=='string'||!name.trim()||name.length>128||/[\x00-\x1f\x7f]/.test(name))
        throw Error('Group node name must be 1–128 characters without control characters.');
    return name;
}
// Mirrors the authored bounds of Core/SplineTrafficCycle and adaptive validation.

/** V28 Bender hierarchy subrecord (foundation only; not a group schema yet).
 * Canonical preorder, parent-local TRS, no Scene UUIDs or generated geometry.
 * Explicit single shared Material per static MeshRenderer; no implicit defaults.
 */
const BENDER='Splines.SplineObjectBender',BENDER_HIERARCHY_VERSION=1;
function parsePortableBenderHierarchy(value){
    exactKeys(value,['version','nodes'],'Bender hierarchy');
    if(value.version!==BENDER_HIERARCHY_VERSION||!Array.isArray(value.nodes)||!value.nodes.length||value.nodes.length>MAX_GROUP_NODES)
        throw Error('Invalid Bender hierarchy version or node count.');
    const ancestry=[],nodes=[];let meshCount=0;
    for(const [i,row] of Array.from(value.nodes).entries()){
        exactKeys(row,['parentIndex','name','localTransform','active','renderer'],'Bender node');
        const parent=row.parentIndex;
        if(i===0){
            if(parent!==null)throw Error('Bender hierarchy root must have no parent.');
        }else{
            const depth=ancestry.indexOf(parent);
            if(!Number.isInteger(parent)||depth<0)throw Error('Bender hierarchy must use canonical preorder parent indices.');
            ancestry.length=depth+1;
        }
        ancestry.push(i);
        if(ancestry.length>MAX_GROUP_DEPTH)throw Error('Bender hierarchy exceeds depth limit.');
        if(typeof row.active!=='boolean')throw Error('Bender node active must be Boolean.');
        const raw=row.localTransform;
        for(const key of ['position','rotation','scale']){
            if(!Array.isArray(raw?.[key])||!Array.from(raw[key]).every(number))
                throw Error('Invalid Bender local transform.');
        }
        const localTransform=authorTransform(raw,'Bender local transform');
        if(localTransform.scale.some(v=>Math.abs(v)<1e-6))throw Error('Bender local scale must be invertible.');
        let renderer=null;
        if(row.renderer!==null){
            const r=row.renderer;
            exactKeys(r,['enabled','meshUuid','materialUuid'],'Bender renderer');
            if(typeof r.enabled!=='boolean')throw Error('Bender renderer enabled must be Boolean.');
            renderer={enabled:r.enabled,meshUuid:parsePortableColliderMeshUuid(r.meshUuid),
                materialUuid:parsePortablePrefabUuids([r.materialUuid])[0]};
            meshCount++;
        }
        nodes.push({parentIndex:parent,name:groupName(row.name),localTransform,active:row.active,renderer});
    }
    if(!meshCount)throw Error('Bender hierarchy requires at least one MeshRenderer.');
    return {version:BENDER_HIERARCHY_VERSION,nodes};
}
/** Capture a dedicated Bender subtree without rebuilding or restoring it.
 * Rest asset references come exclusively from the owner inventory, not from
 * renderer.mesh (which may be a transient preview). Current local TRS is
 * authored data, not a claim of generated mesh equivalence after import.
 */
function capturePortableBenderHierarchy(owner,classOf){
    const root=owner?.node;
    if(!root||root.isValid===false||owner.isValid===false||classOf(owner)!==BENDER||
        typeof owner.getRestMeshBindings!=='function')throw Error('Invalid portable Bender owner.');
    const bindings=owner.getRestMeshBindings();
    if(!Array.isArray(bindings)||!bindings.length||bindings.length>MAX_GROUP_NODES)
        throw Error('Invalid Bender rest inventory.');
    const visited=new Set(),nodes=[];let cursor=0;
    const walk=(node,parentIndex,depth)=>{
        if(!node||node.isValid===false||visited.has(node)||depth>MAX_GROUP_DEPTH||nodes.length>=MAX_GROUP_NODES)
            throw Error('Invalid or oversized Bender hierarchy.');
        visited.add(node);
        if(!Array.isArray(node.components)||!Array.isArray(node.children))throw Error('Invalid Bender node components or children.');
        const local=node.components.filter(c=>classOf(c)==='cc.MeshRenderer');
        const noises=node.components.filter(c=>classOf(c)==='Splines.SplineNoise');
        if(local.length>1||noises.length>1||node.components.some(c=>c.isValid===false||
            !(local.includes(c)||node===root&&(c===owner||noises.includes(c))))||
            node===root&&node.components.filter(c=>c===owner).length!==1)
            throw Error('Portable Bender requires a dedicated hierarchy with only static MeshRenderers and root Noise.');
        let renderer=null;
        if(local.length){
            const r=local[0],binding=bindings[cursor++];
            if(!binding||binding.renderer!==r||r.node!==node)throw Error('Bender rest inventory order or ownership mismatch.');
            const mesh=binding.sourceMesh;
            if(mesh?.struct?.morph)throw Error('Portable Bender does not support morph Mesh assets.');
            const meshUuid=validatePortableDeformMesh(mesh,classOf);
            const materials=r.sharedMaterials;
            if(r._materialInstances?.some(Boolean)||!Array.isArray(materials)||materials.length!==1||
                !materials[0]||materials[0].isValid===false||classOf(materials[0])!=='cc.Material')
                throw Error('Portable Bender requires one explicit shared Material asset per renderer.');
            renderer={enabled:r.enabled,meshUuid,materialUuid:materials[0].uuid};
        }
        const index=nodes.length;
        nodes.push({parentIndex,name:node.name,localTransform:{position:fromVec(node.position,'Bender position'),
            rotation:fromQuat(node.rotation,'Bender rotation'),scale:fromVec(node.scale,'Bender scale')},active:node.active,renderer});
        if(node.children.length>MAX_GROUP_NODES-nodes.length)throw Error('Bender hierarchy exceeds node limit.');
        for(const child of node.children){
            if(child?.parent!==node)throw Error('Bender hierarchy parent changed.');
            walk(child,index,depth+1);
        }
    };
    walk(root,null,1);
    if(cursor!==bindings.length)throw Error('Bender rest inventory contains external renderers.');
    if(owner.spline?.node&&visited.has(owner.spline.node))throw Error('Bender spline must be outside its model hierarchy.');
    return parsePortableBenderHierarchy({version:BENDER_HIERARCHY_VERSION,nodes});
}

/** Validate pre-created, inactive hierarchy before binding any assets.
 * The root remains inactive and Bender is not installed at this stage.
 * Descendants must be authored in canonical order with empty renderer slots.
 */
function preparePortableBenderRestTargets(root,value,classOf){
    const model=parsePortableBenderHierarchy(value),rows=model.nodes,targets=[];
    if(!root||root.active!==false||root.activeInHierarchy===true)throw Error('Bender rest restoration requires an inactive root.');
    let cursor=0;const visited=new Set();
    const visit=(node,parentIndex)=>{
        const index=cursor++,row=rows[index];
        if(!row||!node||node.isValid===false||visited.has(node)||row.parentIndex!==parentIndex||
            node.name!==row.name||typeof node.active!=='boolean'||(index!==0&&node.active!==row.active)||
            !Array.isArray(node.components)||!Array.isArray(node.children))
            throw Error('Bender staged hierarchy readback mismatch.');
        visited.add(node);
        compareAuthoringValue(row.localTransform,{position:fromVec(node.position,'Bender position'),
            rotation:fromQuat(node.rotation,'Bender rotation'),scale:fromVec(node.scale,'Bender scale')},'Bender staged transform.'+index);
        const comps=node.components;
        if(comps.length!==(row.renderer?1:0))throw Error('Bender staged hierarchy requires only expected MeshRenderers.');
        if(row.renderer){
            const renderer=comps[0];
            if(!renderer||renderer.isValid===false||classOf(renderer)!=='cc.MeshRenderer'||renderer.node!==node||
                renderer.enabled!==row.renderer.enabled||renderer.mesh!=null||!Array.isArray(renderer.sharedMaterials)||
                renderer.sharedMaterials.some(a=>a!=null)||renderer._materialInstances?.some(Boolean))
                throw Error('Bender staged MeshRenderer must have empty asset slots and expected enabled state.');
            targets.push({renderer,row:row.renderer});
        }
        for(const child of node.children){
            if(child?.parent!==node)throw Error('Bender staged parent mismatch.');
            visit(child,index);
        }
    };
    visit(root,null);
    if(cursor!==rows.length)throw Error('Bender staged hierarchy is incomplete.');
    return targets;
}
/** Synchronous binding transaction after all assets have loaded. Never
 * activate the root, create components, rebuild or destroy shared assets.
 */
function restorePortableBenderRestAssets(root,value,assets,classOf){
    const targets=preparePortableBenderRestTargets(root,value,classOf);
    if(!(assets instanceof Map))throw Error('Bender rest assets require a UUID map.');
    const prepared=targets.map(({renderer,row})=>{
        const mesh=assets.get(row.meshUuid),material=assets.get(row.materialUuid);
        if(mesh?.struct?.morph||validatePortableDeformMesh(mesh,classOf)!==row.meshUuid)
            throw Error('Bender rest Mesh UUID mismatch or morph Mesh.');
        if(!material||material.isValid===false||classOf(material)!=='cc.Material'||material.uuid!==row.materialUuid)
            throw Error('Bender rest Material UUID/type mismatch.');
        return {renderer,mesh,material,oldMesh:renderer.mesh,oldMaterials:renderer.sharedMaterials.slice()};
    });
    const touched=[];
    try{
        for(const entry of prepared){
            touched.push(entry);
            const {renderer,mesh,material}=entry;
            renderer.mesh=mesh;renderer.sharedMaterials=[material];
            if(renderer.mesh!==mesh||renderer.sharedMaterials.length!==1||renderer.sharedMaterials[0]!==material)
                throw Error('Bender rest binding readback failed.');
        }
    }catch(error){
        const failures=[];
        for(const {renderer,oldMesh,oldMaterials} of touched.reverse()){
            try{renderer.mesh=oldMesh;}catch(e){failures.push(String(e));}
            try{renderer.sharedMaterials=oldMaterials;}catch(e){failures.push(String(e));}
            try{if(renderer.mesh!==oldMesh||renderer.sharedMaterials.length!==oldMaterials.length||
                oldMaterials.some((a,i)=>renderer.sharedMaterials[i]!==a))failures.push('rollback readback mismatch');}
            catch(e){failures.push(String(e));}
        }
        if(failures.length)throw Error(String(error?.message||error)+'; Bender rest rollback incomplete: '+failures.join('; '));
        throw error;
    }
    return {renderers:prepared.length};
}

function validatePortableTraffic(c,linkCount){
    const {phases,conflicts,conflictRoadHalfWidths:widths}=c.arrays,s=c.settings;
    if(widths.length&&widths.length!==linkCount||s.conflictUseRoadWidths&&!s.conflictAutoRoadWidths&&widths.length!==linkCount)
        throw Error('Manual road half widths must match Junction link count.');
    const pairs=new Set();
    for(const {firstExit:a,secondExit:b} of conflicts){
        if(a>=linkCount||b>=linkCount||a===b)throw Error('Invalid traffic conflict pair.');
        pairs.add(Math.min(a,b)+':'+Math.max(a,b));
    }
    let loop=0;
    for(const p of phases){
        if(p.greenExits.some(i=>i>=linkCount))throw Error('Traffic phase exit index outside Junction.');
        const members=new Set(p.greenExits);
        for(const pair of pairs){
            const [a,b]=pair.split(':').map(Number);
            if(members.has(a)&&members.has(b))throw Error('Conflicting traffic exits cannot be Green in the same phase.');
        }
        loop+=p.greenSeconds+p.yellowSeconds+s.allRedSeconds;
    }
    if(loop>120000)throw Error('Traffic cycle duration exceeds safe limit.');
}
function parseAuthoringGroupModel(model){
    exactKeys(model,['format','version','space','roots'],'authoring group');
    if(model.format!==AUTHORING_GROUP_FORMAT||![1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32].includes(model.version)||model.space!=='parent-local')
        throw Error('Expected cocos-splines/authoring-group v1–v32 in parent-local space.');
    if(!Array.isArray(model.roots)||!model.roots.length||model.roots.length>MAX_GROUP_NODES)
        throw Error('Authoring group requires nonempty roots.');
    const portable=model.version>=2;
    let nodes=0,splines=0,knots=0,componentCount=0,recordCount=0,benderExtraNodes=0;
    const referenceIndices=[],junctionRecords=[],trafficRecords=[],modifierRecords=[],noiseRecords=[],populationRecords=[],roadRecords=[],roadSources=[],emptyNodeIndices=[],boxIndices=new Set(),enabledColliderIndices=new Set(),terrainTargets=new Set(),materialTargets=new Map(),populationTargets=new Map(),pairedTerrainIndices=new Set();
    const projectionRecords=[],splineClosed=[];
    const walk=(n,depth,parentSpline=false,parentSplineIndex=null)=>{
        if(depth>MAX_GROUP_DEPTH||++nodes>MAX_GROUP_NODES)
            throw Error('Authoring group hierarchy exceeds depth 16 or 128 nodes.');
        const nodeIndex=nodes-1;
        if(!obj(n)||!['group','spline'].includes(n.kind))throw Error('Invalid authoring group node.');
        const isSpline=n.kind==='spline',localSplineIndex=isSpline?splines:parentSplineIndex;
        exactKeys(n,['name','kind',isSpline?'authoring':'localTransform','children',...(portable?['components']:[])],'group node');
        const components=portable?parsePortableComponents(n.components,model.version):[];
        const collider=components.find(c=>portableCollider(c.type)),terrain=components.find(c=>c.type===TERRAIN);
        const paired=model.version>=25&&components.length===2&&terrain&&collider?.type===TERRAIN_COLLIDER;
        if(paired){
            if(components[0]!==terrain||terrain.terrainUuid!==collider.terrainUuid)throw Error('Terrain/Collider pair must use one Terrain asset and canonical component order.');
            pairedTerrainIndices.add(nodeIndex);
        }
        if(collider){
            if(isSpline||!(components.length===1||paired)||!Array.isArray(n.children)||n.children.length)throw Error('Portable Collider requires a dedicated leaf Node.');
            boxIndices.add(nodeIndex);
            if(collider.enabled)enabledColliderIndices.add(nodeIndex);
        }
        if(terrain){
            if(isSpline||!(components.length===1||paired)||!terrain.enabled||!Array.isArray(n.children)||n.children.length)throw Error('Portable Terrain requires dedicated enabled leaf Node.');
            terrainTargets.add(nodeIndex);
        }
        if(components.some(c=>c.type===MATERIAL_SOURCE)){
            if(isSpline||components.length!==1||!components[0].enabled||!Array.isArray(n.children)||n.children.length)throw Error('Portable Material source requires dedicated enabled MeshRenderer leaf Node.');
            materialTargets.set(nodeIndex,components[0]);
        }
        const renderers=components.filter(c=>rendererComponent(c.type));
        if(renderers.length>1)throw Error('Portable renderer requires a dedicated MeshRenderer node.');
        const localModifier=components.find(c=>c.type===MODIFIERS);
        if(localModifier)modifierRecords.push(localModifier);
        const localNoise=components.find(c=>c.type===NOISE);
        if(localNoise)noiseRecords.push(localNoise);
        for(const c of renderers){
            const requiresNoise=c.type===GRAPH?usesPortableNoiseGraph(activePortableGraphText(c.type,c.settings,c.sharedGraph)):c.settings.useNoiseLayers===true;
            if(requiresNoise&&(model.version<26||!localNoise))throw Error('Portable renderer Noise Layers requires V26 and a same-Node Spline Noise Layers component.');
            if(c.type===GRAPH){
                const slots=validatePortableGraph(c.settings,c.graphInputUuids,activePortableGraphText(c.type,c.settings,c.sharedGraph));
                if(slots.includes(0)&&c.splineIndex===null&&!isSpline)throw Error('Portable Graph requires an internal slot A spline.');
                for(const key of ['splineBIndex','splineCIndex'])if(c[key]!==null)referenceIndices.push(c[key]);
            }else if(c.splineIndex===null&&!(isSpline||((c.type===ROAD||c.type===DEFORM)&&parentSpline)))throw Error('Portable renderer requires an internal spline source.');
            if(c.type===ROAD){roadRecords.push(c);roadSources.push({c,splineIndex:c.splineIndex===null?localSplineIndex:c.splineIndex});}
        }
        const bender=components.find(c=>c.type===BENDER);
        if(bender){
            if(isSpline||!Array.isArray(n.children)||n.children.length||components.some(c=>c!==bender&&c.type!==NOISE))
                throw Error('Portable Bender requires one dedicated group root with embedded hierarchy and optional Noise.');
            if(bender.settings.useNoiseLayers&&!localNoise)throw Error('Portable Bender Noise Layers requires a same-Node Spline Noise Layers component.');
            const rows=bender.benderHierarchy.nodes,root=rows[0];
            if(root.name!==n.name||JSON.stringify(root.localTransform)!==JSON.stringify(authorTransform(n.localTransform,'group transform')))
                throw Error('Portable Bender hierarchy root does not match group name or transform.');
            const depths=[];
            for(const [i,row] of rows.entries()){
                depths[i]=row.parentIndex===null?depth:depths[row.parentIndex]+1;
                if(depths[i]>MAX_GROUP_DEPTH)throw Error('Portable Bender exceeds authoring group depth limit.');
            }
            benderExtraNodes+=rows.length-1;recordCount+=rows.length+rows.filter(row=>row.renderer).length*2;
        }
        const localJunction=components.find(c=>c.type===JUNCTION);
        if(localJunction)junctionRecords.push(localJunction);
        for(const c of components){
            if(projectionComponent(c.type)){
                const sourceIndex=c.splineIndex===null?localSplineIndex:c.splineIndex;
                if(sourceIndex===null)throw Error('Portable Projection requires an internal spline source.');
                projectionRecords.push({c,sourceIndex});
                recordCount+=Object.values(c.nodeBindings).filter(i=>i!==null).length;
            }
            if(c.type===POPULATION){
                const slots=validatePortablePopulation(c.settings,c.prefabUuids,activePortableGraphText(c.type,c.settings,c.sharedGraph),c.obstacleIndices?.length||0,c.surfaceIndices||[],c.terrainIndices||[],c.materialIndices||[],c.occupancyPeerIndices||[]);
                recordCount+=(c.prefabUuids?.length||0)+(c.obstacleIndices?.length||0)+(c.surfaceIndices?.length||0)+(c.terrainIndices?.length||0)+(c.materialIndices?.length||0)+(c.occupancyPeerIndices?.length||0);
                if(model.version>=16)populationRecords.push(c);
                if(model.version>=24)populationTargets.set(nodeIndex,c);
                if(slots.includes(0)&&c.splineIndex===null&&!parentSpline)throw Error('Population template requires an internal slot A spline or direct spline parent.');
                for(const key of ['splineBIndex','splineCIndex'])if(c[key]!==null)referenceIndices.push(c[key]);
            }
            if(c.type===TRAFFIC){trafficRecords.push({c,localJunction});recordCount+=c.roadIndices?.length||0;}
            if(model.version>=4&&c.splineIndex!==null)referenceIndices.push(c.splineIndex);
            if(c.type==='Splines.SplineJunction')for(const link of c.arrays.connections)referenceIndices.push(link.splineIndex);
            recordCount+=(c.materialUuids?.length||0)+(c.graphInputUuids?.length||0)+(c.sharedGraph?1:0)+(c.meshUuid?1:0)+(c.terrainUuid?1:0);
            for(const list of Object.values(c.arrays||{}))recordCount+=list.length;
        }
        if(recordCount>1024)throw Error('Authoring group exceeds 1024 typed component records.');
        if(!bender&&components.some(c=>!networkComponent(c.type))&&!isSpline&&!parentSpline)throw Error('Portable components require a spline root or its direct child.');
        componentCount+=components.length;if(componentCount>128)throw Error('Authoring group exceeds 128 portable components.');
        if(!Array.isArray(n.children)||n.children.length>MAX_GROUP_NODES)
            throw Error('Invalid group children.');
        const name=groupName(n.name);
        const payload=isSpline?parseAuthoringModel(n.authoring):authorTransform(n.localTransform,'group transform');
        if(isSpline){
            splineClosed.push(payload.closed);
            splines++;knots+=payload.knots.length;
            if(splines>MAX_GROUP_SPLINES||knots>MAX_KNOTS)throw Error('Authoring group exceeds 32 splines or 256 total Knots.');
        }else if(!n.children.length&&!components.length){
            if(model.version<17)throw Error('Empty non-spline group node.');
            emptyNodeIndices.push(nodeIndex);
        }
        const children=n.children.map(c=>walk(c,depth+1,isSpline,isSpline?localSplineIndex:null));
        const extra=portable?{components}:{};
        return isSpline?{name,kind:'spline',authoring:payload,children,...extra}:{name,kind:'group',localTransform:payload,children,...extra};
    };
    const roots=model.roots.map(r=>walk(r,1));
    if(nodes+benderExtraNodes>MAX_GROUP_NODES)throw Error('Authoring group including Bender hierarchy exceeds 128 nodes.');
    if(!splines)throw Error('Authoring group has no splines.');
    if(referenceIndices.some(index=>index>=splines))throw Error('Portable spline index is outside the authoring group.');
    if([...roadRecords,...populationRecords].some(c=>c.modifierIndex!==null&&!modifierRecords[c.modifierIndex]))throw Error('Portable Modifier index is outside the authoring group.');
    if(populationRecords.some(c=>c.noiseIndex!==null&&!noiseRecords[c.noiseIndex]))throw Error('Portable Noise index is outside the authoring group.');
    if(populationRecords.some(c=>c.parentNodeIndex!==null&&c.parentNodeIndex>=nodes))throw Error('Portable Population parent Node index is outside the authoring group.');
    const obstacleTargets=new Set(populationRecords.flatMap(c=>[...(c.obstacleIndices||[]),...(c.surfaceIndices||[])]));
    if([...obstacleTargets].some(i=>!boxIndices.has(i))||[...boxIndices].some(i=>!obstacleTargets.has(i)))throw Error('Portable obstacle/surface indices must reference dedicated portable Collider nodes, with no orphan colliders.');
    if(populationRecords.some(c=>c.surfaceIndices?.length&&!c.surfaceIndices.some(i=>enabledColliderIndices.has(i))))throw Error('Surface Projection requires an enabled Collider target.');
    const terrainSlots=new Set(populationRecords.flatMap(c=>c.terrainIndices||[]));
    if([...terrainSlots].some(i=>!terrainTargets.has(i))||[...terrainTargets].some(i=>!terrainSlots.has(i)&&!(pairedTerrainIndices.has(i)&&obstacleTargets.has(i))))throw Error('Portable Terrain indices must reference dedicated Terrain nodes with no orphan records.');
    const materialSlots=new Set(populationRecords.flatMap(c=>c.materialIndices||[]));
    if([...materialSlots].some(i=>!materialTargets.has(i))||[...materialTargets.keys()].some(i=>!materialSlots.has(i)))throw Error('Portable Material indices must reference dedicated MeshRenderer nodes with no orphan records.');
    for(const c of populationRecords)if(c.materialIndices?.length){
        const plan=parsePopulationGraphTemplate(activePortableGraphText(c.type,c.settings,c.sharedGraph));
        for(const n of plan.nodes)if(n.type==='materialDensity'&&n.materialDensities.length!==materialTargets.get(c.materialIndices[n.slot??0]).materialUuids.length)throw Error('Material density policy must match source primitive slots.');
    }
    // Every edge points to a strictly lower priority, so a cycle is impossible.
    for(const [index,c] of populationTargets)if(c.occupancyPeerIndices.length){
        if(!c.enabled||c.settings.spawnOnStart||c.settings.rebuildOnChange)throw Error('Occupancy owner must be enabled and use explicit batch mode.');
        for(const peerIndex of c.occupancyPeerIndices){
            const peer=populationTargets.get(peerIndex);
            if(peerIndex===index||!peer||!peer.enabled||peer.settings.occupancyPriority>=c.settings.occupancyPriority||peer.settings.spawnOnStart||peer.settings.rebuildOnChange)
                throw Error('Occupancy peer must reference a distinct enabled internal Population Controller with strictly lower priority and explicit batch mode.');
        }
    }
    const parentIndices=new Set(populationRecords.map(c=>c.parentNodeIndex));
    for(const {c,sourceIndex} of projectionRecords){
        if(sourceIndex>=splines)throw Error('Portable projection spline index is outside the group.');
        if(c.settings.useProjectionRange&&!c.settings.continuousTracking&&c.settings.rangeStartT>c.settings.rangeEndT&&!splineClosed[sourceIndex])
            throw Error('Descending portable projection range requires a closed spline.');
        for(const index of Object.values(c.nodeBindings))if(index!==null){
            if(index>=nodes)throw Error('Portable projection Node index is outside the group.');
            parentIndices.add(index);
        }
    }
    if(emptyNodeIndices.some(index=>!parentIndices.has(index)))throw Error('Empty group node must be an explicit Population parent Node target or Projection Node target.');
    const owners=new Set();
    for(const {c,localJunction} of trafficRecords){
        const target=c.junctionIndex===null?localJunction:junctionRecords[c.junctionIndex];
        if(!target)throw Error('Traffic Controller requires an internal Junction.');
        if(c.enabled&&owners.has(target))throw Error('Multiple enabled Traffic Controllers target the same Junction.');
        if(c.enabled)owners.add(target);
        validatePortableTraffic(c,target.arrays.connections.length);
        if(model.version>=9){
            const links=target.arrays.connections,indices=c.roadIndices;
            const automatic=c.settings.conflictUseRoadWidths&&c.settings.conflictAutoRoadWidths;
            if((indices.length||automatic)&&indices.length!==links.length)throw Error('Road source count must match Junction link count.');
            if(automatic&&links.length>32)throw Error('Automatic Road probe supports at most 32 Junction links.');
            indices.forEach((index,k)=>{
                const road=roadSources[index];
                if(!road||!road.c.enabled||road.splineIndex!==links[k].splineIndex)
                    throw Error('Road source missing/disabled or does not match Junction exit spline.');
            });
        }
    }
    const result={format:AUTHORING_GROUP_FORMAT,version:model.version,space:'parent-local',roots};
    if(model.version>=12)collectPortablePrefabUuids(result);
    if(model.version>=13){
        const prefabs=new Set(collectPortablePrefabUuids(result));
        if(collectPortableMaterialUuids(result).some(uuid=>prefabs.has(uuid)))throw Error('Asset UUID cannot be both Prefab and Material.');
    }
    if(model.version>=14){
        const prior=new Set([...collectPortablePrefabUuids(result),...collectPortableMaterialUuids(result)]);
        if(collectPortableGraphInputAssets(result).some(ref=>prior.has(ref.uuid)))throw Error('Graph input asset UUID has conflicting types.');
    }
    if(model.version>=15){
        const prior=new Set([...collectPortablePrefabUuids(result),...collectPortableMaterialUuids(result),...collectPortableGraphInputAssets(result).filter(ref=>ref.type==='cc.Mesh').map(ref=>ref.uuid)]);
        if(collectPortableSharedGraphAssets(result).some(ref=>prior.has(ref.uuid)))throw Error('Shared Graph asset UUID has conflicting types.');
    }
    if(model.version>=21)collectPortableAssetReferences(result);
    return result;
}
function parseSplineAuthoringGroupJSON(input){
    if(typeof input!=='string'||input.length<2||input.length>MAX_BYTES)
        throw Error('Authoring group JSON text must be 2–200,000 characters.');
    let model;try{model=JSON.parse(input);}catch(_){throw Error('Invalid authoring group JSON syntax.');}
    return parseAuthoringGroupModel(model);
}
function serializeSplineAuthoringGroupJSON(model){
    // Compact records leave room for more authored knots in the same budget.
    const text=JSON.stringify(parseAuthoringGroupModel(model))+'\n';
    if(text.length>MAX_BYTES)throw Error('Authoring group JSON exceeds 200,000 characters.');
    return text;
}
// Explicit import-time mapping, separate from the versioned authoring schema.
const ASSET_MAPPING_FORMAT='cocos-splines/asset-mapping';
function collectPortableAssetReferences(model){
    const refs=new Map();
    const add=(uuid,type,label)=>{
        if(refs.has(uuid)&&refs.get(uuid).type!==type)throw Error('Asset UUID has conflicting types.');
        if(!refs.has(uuid))refs.set(uuid,{uuid,type,label});
    };
    if(model.version>=12)collectPortablePrefabUuids(model).forEach(uuid=>add(uuid,'cc.Prefab','Prefab'));
    if(model.version>=13)collectPortableMaterialUuids(model).forEach(uuid=>add(uuid,'cc.Material','Material'));
    if(model.version>=14)collectPortableGraphInputAssets(model).forEach(r=>add(r.uuid,r.type,r.label));
    if(model.version>=15)collectPortableSharedGraphAssets(model).forEach(r=>add(r.uuid,r.type,r.label));
    if(model.version>=21)collectPortableColliderMeshes(model).forEach(uuid=>add(uuid,'cc.Mesh','Collider Mesh'));
    if(model.version>=22)collectPortableTerrainAssets(model).forEach(uuid=>add(uuid,'cc.TerrainAsset','Terrain Asset'));
    if(model.version>=27)collectPortableDeformMeshes(model).forEach(uuid=>add(uuid,'cc.Mesh','Mesh Deform Source Mesh'));
    if(model.version>=28){
        const walk=n=>{
            for(const c of n.components||[])if(c.type===BENDER)for(const row of c.benderHierarchy.nodes)if(row.renderer){
                add(row.renderer.meshUuid,'cc.Mesh','Object Bender Source Mesh');
                add(row.renderer.materialUuid,'cc.Material','Object Bender Material');
            }
            n.children.forEach(walk);
        };
        model.roots.forEach(walk);
        if([...refs.values()].filter(r=>r.type==='cc.Material').length>128)throw Error('Authoring group exceeds 128 distinct Material assets including Bender.');
        if(refs.size>512)throw Error('Authoring group exceeds 512 distinct portable assets.');
    }
    return [...refs.values()];
}
function createPortableAssetMapping(model){
    const checked=parseAuthoringGroupModel(model);
    return {format:ASSET_MAPPING_FORMAT,version:1,entries:collectPortableAssetReferences(checked).map(({uuid,type})=>({sourceUuid:uuid,targetUuid:uuid,type}))};
}
function parsePortableAssetMapping(input,model){
    const refs=collectPortableAssetReferences(model),sources=new Map(refs.map(r=>[r.uuid,r.type]));
    if(input===undefined||input==='')return {format:ASSET_MAPPING_FORMAT,version:1,entries:[]};
    if(typeof input!=='string'||input.length>200000)throw Error('Asset mapping must be bounded JSON text.');
    let value;try{value=JSON.parse(input);}catch{throw Error('Invalid asset mapping JSON syntax.');}
    exactKeys(value,['format','version','entries'],'asset mapping');
    if(value.format!==ASSET_MAPPING_FORMAT||value.version!==1||!Array.isArray(value.entries)||value.entries.length>512)
        throw Error('Invalid asset mapping format or entry count.');
    const seen=new Set();
    const entries=value.entries.map(row=>{
        exactKeys(row,['sourceUuid','targetUuid','type'],'asset mapping entry');
        if(!sources.has(row.sourceUuid)||sources.get(row.sourceUuid)!==row.type||seen.has(row.sourceUuid))
            throw Error('Unknown, duplicate or wrong-type asset mapping source.');
        seen.add(row.sourceUuid);
        const targetUuid=row.type==='cc.Mesh'?parsePortableGraphInputUuids([row.targetUuid,null,null,null,null,null])[0]:
            parsePortablePrefabUuids([row.targetUuid])[0];
        if(targetUuid===null)throw Error('Asset mapping target cannot be null.');
        return {sourceUuid:row.sourceUuid,targetUuid,type:row.type};
    });
    const bySource=new Map(entries.map(r=>[r.sourceUuid,r.targetUuid])),targets=new Set();
    for(const {uuid} of refs){
        const target=bySource.get(uuid)??uuid;
        // Reject accidental identity collapse, including collisions with unchanged assets.
        if(targets.has(target))throw Error('Asset mapping would merge distinct source assets.');
        targets.add(target);
    }
    return {format:ASSET_MAPPING_FORMAT,version:1,entries};
}
function remapPortableAuthoringAssets(model,input){
    // Parser returns a detached normalized model; never mutate caller data.
    const checked=parseAuthoringGroupModel(model),mapping=parsePortableAssetMapping(input,checked);
    const bySource=new Map(mapping.entries.map(r=>[r.sourceUuid,r.targetUuid]));
    const remap=uuid=>uuid===null?null:bySource.get(uuid)??uuid;
    const walk=n=>{
        for(const c of n.components||[]){
            for(const field of ['prefabUuids','materialUuids','graphInputUuids'])
                if(c[field])c[field]=c[field].map(remap);
            if(c.sharedGraph)c.sharedGraph={...c.sharedGraph,uuid:remap(c.sharedGraph.uuid)};
            if(c.meshUuid)c.meshUuid=remap(c.meshUuid);
            if(c.terrainUuid)c.terrainUuid=remap(c.terrainUuid);
            if(c.benderHierarchy)for(const row of c.benderHierarchy.nodes)if(row.renderer){
                row.renderer.meshUuid=remap(row.renderer.meshUuid);
                row.renderer.materialUuid=remap(row.renderer.materialUuid);
            }
        }
        n.children.forEach(walk);
    };
    checked.roots.forEach(walk);
    const result=parseAuthoringGroupModel(checked);
    if(JSON.stringify(result).length+1>MAX_BYTES)throw Error('Remapped authoring group exceeds 200,000 characters.');
    return {model:result,mapping,changed:mapping.entries.filter(row=>row.sourceUuid!==row.targetUuid).length};
}
function groupAuthoringStats(model){
    const checked=parseAuthoringGroupModel(model);
    let nodes=0,splines=0,knots=0,components=0;
    const walk=n=>{nodes++;components+=n.components?.length||0;for(const c of n.components||[])if(c.benderHierarchy)nodes+=c.benderHierarchy.nodes.length-1;if(n.kind==='spline'){splines++;knots+=n.authoring.knots.length;}n.children.forEach(walk);};
    checked.roots.forEach(walk);return {nodes,splines,knots,...(checked.version>=2?{components}:{})};
}
function captureSplineAuthoringGroup(ids,resolve,classOf,includeComponents=false){
    if(typeof includeComponents!=='boolean'&&![3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32].includes(includeComponents))throw Error('Portable component option must be Boolean or 3–32.');
    const version=typeof includeComponents==='number'?includeComponents:includeComponents?2:1;
    if(!Array.isArray(ids)||!ids.length||ids.length>MAX_GROUP_NODES||
       new Set(ids).size!==ids.length||!ids.every(id=>typeof id==='string'&&id))
        throw Error('Select distinct sibling group or spline Nodes.');
    const selected=ids.map(id=>resolve(id));
    if(selected.some(n=>!n||n.isValid===false||!n.parent))throw Error('Select valid non-Scene Nodes.');
    const parent=selected[0].parent;
    if(selected.some(n=>n.parent!==parent))throw Error('Select one group or Nodes sharing the same parent.');
    const ordered=parent.children.filter(n=>selected.includes(n));
    if(ordered.length!==selected.length)throw Error('Selection hierarchy changed.');
    const visited=new Set(),splineIndices=new Map(),references=[],junctionIndices=new Map(),junctionReferences=[],modifierIndices=new Map(),modifierReferences=[],roadIndices=new Map(),roadReferences=[],noiseIndices=new Map(),noiseReferences=[],nodeReferences=[],obstacleReferences=[],terrainReferences=[],materialReferences=[],occupancyReferences=[],recordNodes=new Map();let scanned=0,splines=0,knots=0;
    const referenceIndex=target=>{
        if(!target||target.isValid===false||classOf(target)!=='Splines.SplineContainer')throw Error('Invalid explicit spline reference.');
        let index=references.indexOf(target);
        if(index===-1){index=references.length;references.push(target);}
        return index;
    };
    const junctionIndex=target=>{
        if(!target||target.isValid===false||classOf(target)!==JUNCTION)throw Error('Invalid explicit Junction reference.');
        let index=junctionReferences.indexOf(target);
        if(index===-1){index=junctionReferences.length;junctionReferences.push(target);}
        return index;
    };
    const modifierIndex=target=>{
        if(!target||target.isValid===false||classOf(target)!==MODIFIERS)throw Error('Invalid explicit Modifier reference.');
        let index=modifierReferences.indexOf(target);
        if(index===-1){index=modifierReferences.length;modifierReferences.push(target);}
        return index;
    };
    const roadIndex=target=>{
        if(!target||target.isValid===false||classOf(target)!==ROAD)throw Error('Invalid explicit Road reference.');
        let index=roadReferences.indexOf(target);
        if(index===-1){index=roadReferences.length;roadReferences.push(target);}
        return index;
    };
    const noiseIndex=target=>{
        if(!target||target.isValid===false||classOf(target)!==NOISE)throw Error('Invalid explicit Noise reference.');
        let index=noiseReferences.indexOf(target);
        if(index===-1){index=noiseReferences.length;noiseReferences.push(target);}
        return index;
    };
    const nodeIndex=target=>{
        if(!target||target.isValid===false)throw Error('Invalid explicit Population parent Node reference.');
        let index=nodeReferences.indexOf(target);
        if(index===-1){index=nodeReferences.length;nodeReferences.push(target);}
        return index;
    };
    const occupancyIndex=target=>{
        if(!target||target.isValid===false||target.active===false||target.activeInHierarchy===false)throw Error('Invalid explicit Occupancy peer Node.');
        for(let a=target,depth=0;a;a=a.parent)if(++depth>64||a.active===false||a.activeInHierarchy===false)throw Error('Occupancy peer requires active hierarchy.');
        const owners=(target.components||[]).filter(c=>classOf(c)===POPULATION);
        if(owners.length!==1||owners[0].isValid===false||owners[0].enabled!==true)throw Error('Occupancy peer requires one enabled Population Controller.');
        let index=occupancyReferences.indexOf(target);if(index===-1){index=occupancyReferences.length;occupancyReferences.push(target);}return index;
    };
    const materialIndex=target=>{
        if(!target||target.isValid===false)throw Error('Invalid explicit Material Node reference.');
        let index=materialReferences.indexOf(target);if(index===-1){index=materialReferences.length;materialReferences.push(target);}return index;
    };
    const terrainIndex=target=>{
        if(!target||target.isValid===false)throw Error('Invalid explicit Terrain Node reference.');
        let index=terrainReferences.indexOf(target);if(index===-1){index=terrainReferences.length;terrainReferences.push(target);}return index;
    };
    const obstacleIndex=target=>{
        if(!target||target.isValid===false||!(version>=25?portableCollider(classOf(target)):version>=21?(primitiveCollider(classOf(target))||classOf(target)===MESH_COLLIDER):version>=19?primitiveCollider(classOf(target)):classOf(target)===BOX)||!target.node||target.node.isValid===false)throw Error(version>=21?'Only internal portable Collider references are supported.':version>=19?'Only internal primitive Collider obstacle references are supported.':'Only internal BoxCollider obstacle references are supported.');
        let index=obstacleReferences.indexOf(target);
        if(index===-1){index=obstacleReferences.length;obstacleReferences.push(target);}
        return index;
    };
    const makeRecord=(node,authored,components,children)=>{
        const name=groupName(node.name),extra=includeComponents?{components}:{};
        const record=authored?{name,kind:'spline',authoring:authored,children,...extra}:{name,kind:'group',localTransform:{position:fromVec(node.position,'group position'),
            rotation:fromQuat(node.rotation,'group rotation'),scale:fromVec(node.scale,'group scale')},children,...extra};
        if(version>=16)recordNodes.set(record,node);
        return record;
    };
    const walk=(node,depth,parentSpline=false)=>{
        if(!node||node.isValid===false||visited.has(node)||++scanned>4096||depth>64)
            throw Error('Invalid or oversized source hierarchy.');
        visited.add(node);
        const classes=(node.components||[]).map(classOf);
        // Knot and handle subtrees are represented only by the authored
        // spline record, not by independent hierarchy entries.
        if(classes.includes('Splines.SplineKnot'))return null;
        let authored=null;
        if(classes.includes('Splines.SplineContainer')){
            if(++splines>MAX_GROUP_SPLINES)throw Error('Authoring group exceeds 32 splines.');
            authored=captureSplineAuthoring(node,classOf);knots+=authored.knots.length;
            if(version>=4){
                const target=node.components.find(c=>classOf(c)==='Splines.SplineContainer');
                if(splineIndices.has(target))throw Error('Duplicate spline component in source group.');
                splineIndices.set(target,splines-1);
            }
            if(knots>MAX_KNOTS)throw Error('Authoring group exceeds 256 total Knots.');
        }
        const components=includeComponents?capturePortableComponents(node,classOf,version,referenceIndex,junctionIndex,modifierIndex,roadIndex,noiseIndex,nodeIndex,obstacleIndex,terrainIndex,materialIndex,occupancyIndex):[];
        if(version>=9&&components.some(c=>c.type===ROAD)){
            const target=node.components.find(c=>classOf(c)===ROAD);
            if(roadIndices.has(target))throw Error('Duplicate Road component in source group.');
            roadIndices.set(target,roadIndices.size);
        }
        if(version>=8&&components.some(c=>c.type===MODIFIERS)){
            const target=node.components.find(c=>classOf(c)===MODIFIERS);
            if(modifierIndices.has(target))throw Error('Duplicate Modifier component in source group.');
            modifierIndices.set(target,modifierIndices.size);
        }
        if(version>=16&&components.some(c=>c.type===NOISE)){
            const target=node.components.find(c=>classOf(c)===NOISE);
            if(noiseIndices.has(target))throw Error('Duplicate Noise component in source group.');
            noiseIndices.set(target,noiseIndices.size);
        }
        if(version>=7&&components.some(c=>c.type===JUNCTION)){
            const target=node.components.find(c=>classOf(c)===JUNCTION);
            if(junctionIndices.has(target))throw Error('Duplicate Junction component in source group.');
            junctionIndices.set(target,junctionIndices.size);
        }
        const bender=components.find(c=>c.type===BENDER);
        if(!bender&&components.some(c=>!networkComponent(c.type))&&!authored&&!parentSpline)throw Error('Portable components require a spline root or its direct child.');
        // A dedicated Bender owns its entire embedded subtree. Do not also
        // prune/serialize those model nodes as ordinary group children.
        const children=bender?[]:(node.children||[]).map(c=>walk(c,depth+1,!!authored)).filter(Boolean);
        // V17 delays pruning until all forward parent references are known.
        // Unrelated nodes are not serialized or required to have valid TRS.
        if(version>=17)return {node,authored,components,children};
        if(!authored&&!children.length&&!components.length)return null;
        return makeRecord(node,authored,components,children);
    };
    const scannedRoots=ordered.map(n=>walk(n,1));
    const requiredParents=new Set(nodeReferences);
    const requiredObstacles=new Map(obstacleReferences.map(c=>[c.node,c]));
    const requiredTerrains=new Set(terrainReferences),requiredMaterials=new Set(materialReferences);
    const retain=entry=>{
        if(!entry)return null;
        const {node,authored,components}=entry;
        const children=entry.children.map(retain).filter(Boolean);
        if(requiredMaterials.has(node)){
            const native=node.components||[],renderer=native[0],mesh=renderer?.mesh;
            if(authored||components.length||(node.children||[]).length||native.length!==1||classOf(renderer)!==MATERIAL_SOURCE||renderer.isValid===false||renderer.enabled!==true||!mesh||classOf(mesh)!=='cc.Mesh'||renderer._materialInstances?.some(Boolean)||!Array.isArray(renderer.sharedMaterials))throw Error('Portable Material source requires dedicated enabled static MeshRenderer leaf and shared assets.');
            for(let a=node,depth=0;a;a=a.parent)if(++depth>64||a.active===false||a.activeInHierarchy===false)throw Error('Portable Material source requires active hierarchy.');
            const materialUuids=parseMaterialSourceUuids(renderer.sharedMaterials.map(a=>{if(!a||a.isValid===false||classOf(a)!=='cc.Material')throw Error('Material source requires explicit Material assets.');return a.uuid;}));
            validateMaterialSourceMesh(mesh,materialUuids.length);
            components.push(...parsePortableComponents([{type:MATERIAL_SOURCE,enabled:true,settings:{},arrays:{},splineIndex:null,meshUuid:parsePortableColliderMeshUuid(mesh.uuid),materialUuids}],version));
        }
        const box=requiredObstacles.get(node),native=node.components||[];
        const paired=version>=25&&box&&classOf(box)===TERRAIN_COLLIDER&&native.length===2&&native.includes(box)&&native.some(c=>classOf(c)===TERRAIN);
        if(requiredTerrains.has(node)||paired){
            const terrain=native.find(c=>classOf(c)===TERRAIN),asset=terrain?._asset;
            if(authored||components.length||(node.children||[]).length||!(native.length===1||paired)||!terrain||terrain.isValid===false||terrain.enabled!==true||!asset||asset.isValid===false||classOf(asset)!=='cc.TerrainAsset'||terrain.effectAsset!=null||terrain._lightmapInfos?.some(info=>info?.texture)||paired&&box.terrain!==asset)throw Error('Portable Terrain requires dedicated enabled Terrain leaf, saved asset and default effect without baked lightmaps.');
            for(let a=node,depth=0;a;a=a.parent)if(++depth>64||a.active===false||a.activeInHierarchy===false)throw Error('Portable Terrain requires active hierarchy.');
            assertTerrainSnapshot(terrain,asset);
            const settings=Object.fromEntries(Object.keys(PORTABLE_COMPONENTS[TERRAIN].fields).map(key=>[key,terrain[key]]));
            components.push(...parsePortableComponents([{type:TERRAIN,enabled:true,settings,arrays:{},splineIndex:null,terrainUuid:parsePortableTerrainUuid(asset.uuid)}],version));
        }
        if(box){
            if(authored||components.length!==(paired?1:0)||(node.children||[]).length||!(native.length===1&&native[0]===box||paired)||box.sharedMaterial!=null)throw Error('Portable obstacle requires a dedicated Collider leaf with default physics material.');
            let ancestor=node,depth=0;
            while(ancestor){
                if(++depth>64||ancestor.active===false||ancestor.activeInHierarchy===false||(ancestor.components||[]).some(c=>classOf(c)==='cc.RigidBody'))throw Error('Portable obstacle requires active static hierarchy without RigidBody.');
                ancestor=ancestor.parent;
            }
            if(typeof box.getGroup==='function'&&box.getGroup()!==1)throw Error('Portable obstacle requires default physics group.');
            const vec=v=>({x:v?.x,y:v?.y,z:v?.z});
            const type=classOf(box),settings={center:vec(box.center),isTrigger:box.isTrigger};
            if(type===BOX)settings.size=vec(box.size);
            else if(type===SPHERE)settings.radius=box.radius;
            else if(type===CAPSULE)Object.assign(settings,{radius:box.radius,cylinderHeight:box.cylinderHeight,direction:box.direction});
            let meshUuid,terrainUuid;
            if(type===TERRAIN_COLLIDER){
                if(version<25||!box.terrain||box.terrain.isValid===false||classOf(box.terrain)!=='cc.TerrainAsset')throw Error('TerrainCollider requires a valid Terrain asset.');
                terrainUuid=parsePortableTerrainUuid(box.terrain.uuid);
            }else if(type===MESH_COLLIDER){
                if(!box.mesh||box.mesh.isValid===false||classOf(box.mesh)!=='cc.Mesh')throw Error('MeshCollider requires a valid Mesh asset.');
                meshUuid=parsePortableColliderMeshUuid(box.mesh.uuid);settings.convex=box.convex;
            }else if(!primitiveCollider(type))throw Error('Unsupported portable Collider.');
            components.push(...parsePortableComponents([{type,enabled:box.enabled,settings,arrays:{},splineIndex:null,...(meshUuid?{meshUuid}:{}),...(terrainUuid?{terrainUuid}:{})}],version));
        }
        if(!authored&&!components.length&&!children.length){
            if(!requiredParents.has(node))return null;
            // This slice admits only genuinely empty leaves, not objects
            // whose unsupported components/children would be silently lost.
            if((node.components||[]).length||(node.children||[]).length)
                throw Error('Population parent target must be a genuinely empty Node or an already supported authoring node.');
        }
        return makeRecord(node,authored,components,children);
    };
    const roots=version>=17?scannedRoots.map(retain):scannedRoots;
    if(roots.some(n=>!n))throw Error('Every selected root must contain supported spline authoring data.');
    if(version>=4){
        const indices=references.map(target=>{
            if(!target||target.isValid===false||!splineIndices.has(target))
                throw Error('Explicit spline reference is outside the authoring group.');
            return splineIndices.get(target);
        });
        const junctionTargets=junctionReferences.map(target=>{
            if(!junctionIndices.has(target))throw Error('Explicit Junction reference is outside the authoring group.');
            return junctionIndices.get(target);
        });
        const modifierTargets=modifierReferences.map(target=>{
            if(!modifierIndices.has(target))throw Error('Explicit Modifier reference is outside the authoring group.');
            return modifierIndices.get(target);
        });
        const roadTargets=roadReferences.map(target=>{
            if(!roadIndices.has(target))throw Error('Explicit Road reference is outside the authoring group.');
            return roadIndices.get(target);
        });
        const noiseTargets=noiseReferences.map(target=>{
            if(!noiseIndices.has(target))throw Error('Explicit Noise reference is outside the authoring group.');
            return noiseIndices.get(target);
        });
        const retainedIndices=new Map();
        if(version>=16){const enumerate=n=>{retainedIndices.set(recordNodes.get(n),retainedIndices.size);n.children.forEach(enumerate);};roots.forEach(enumerate);}
        const parentTargets=nodeReferences.map(target=>{
            if(!retainedIndices.has(target))throw Error('Explicit Population parent Node is outside the retained authoring group.');
            return retainedIndices.get(target);
        });
        const obstacleTargets=obstacleReferences.map(c=>{
            if(!retainedIndices.has(c.node))throw Error('Explicit Collider obstacle is outside the retained authoring group.');
            return retainedIndices.get(c.node);
        });
        const terrainTargets=terrainReferences.map(target=>{
            if(!retainedIndices.has(target))throw Error('Explicit Terrain Node is outside the retained authoring group.');return retainedIndices.get(target);
        });
        const materialTargets=materialReferences.map(target=>{
            if(!retainedIndices.has(target))throw Error('Explicit Material Node is outside the retained authoring group.');return retainedIndices.get(target);
        });
        const occupancyTargets=occupancyReferences.map(target=>{
            if(!retainedIndices.has(target))throw Error('Explicit Occupancy peer is outside the retained authoring group.');return retainedIndices.get(target);
        });
        const remap=n=>{
            for(const c of n.components){
                if(c.splineIndex!==null)c.splineIndex=indices[c.splineIndex];
                if(c.nodeBindings)for(const field of Object.keys(c.nodeBindings))if(c.nodeBindings[field]!==null)c.nodeBindings[field]=parentTargets[c.nodeBindings[field]];
                if(hasSplineSlots(c.type))for(const key of ['splineBIndex','splineCIndex'])if(c[key]!==null)c[key]=indices[c[key]];
                if(c.type===JUNCTION)for(const link of c.arrays.connections)link.splineIndex=indices[link.splineIndex];
                if(c.type===TRAFFIC&&c.junctionIndex!==null)c.junctionIndex=junctionTargets[c.junctionIndex];
                if((c.type===ROAD||version>=16&&c.type===POPULATION)&&c.modifierIndex!==null)c.modifierIndex=modifierTargets[c.modifierIndex];
                if(version>=16&&c.type===POPULATION){
                    if(c.noiseIndex!==null)c.noiseIndex=noiseTargets[c.noiseIndex];
                    if(c.parentNodeIndex!==null)c.parentNodeIndex=parentTargets[c.parentNodeIndex];
                    if(version>=18)c.obstacleIndices=c.obstacleIndices.map(index=>obstacleTargets[index]);
                    if(version>=20)c.surfaceIndices=c.surfaceIndices.map(index=>obstacleTargets[index]);
                    if(version>=22)c.terrainIndices=c.terrainIndices.map(index=>terrainTargets[index]);
                    if(version>=23)c.materialIndices=c.materialIndices.map(index=>materialTargets[index]);
                    if(version>=24)c.occupancyPeerIndices=c.occupancyPeerIndices.map(index=>occupancyTargets[index]);
                }
                if(version>=9&&c.type===TRAFFIC)c.roadIndices=c.roadIndices.map(index=>roadTargets[index]);
            }
            n.children.forEach(remap);
        };
        roots.forEach(remap);
    }
    return parseAuthoringGroupModel({format:AUTHORING_GROUP_FORMAT,version,space:'parent-local',roots});
}
function assertAuthoringGroupParity(expected,actual){
    const a=parseAuthoringGroupModel(expected),b=parseAuthoringGroupModel(actual);
    if(a.version!==b.version)throw Error('Authoring group readback version mismatch.');
    const compare=(x,y,label)=>{
        if(x.name!==y.name||x.kind!==y.kind||x.children.length!==y.children.length)
            throw Error('Authoring group readback mismatch: '+label);
        if(x.kind==='spline')assertAuthoringParity(x.authoring,y.authoring);
        else compareAuthoringValue(x.localTransform,y.localTransform,label+'.localTransform');
        if(a.version>=2)comparePortableComponents(x.components,y.components,label+'.components',a.version);
        x.children.forEach((child,i)=>compare(child,y.children[i],label+'.children.'+i));
    };
    if(a.roots.length!==b.roots.length)throw Error('Authoring group readback mismatch: root count');
    a.roots.forEach((n,i)=>compare(n,b.roots[i],'roots.'+i));
    return true;
}
module.exports={preparePortableBenderRestTargets,restorePortableBenderRestAssets,parsePortableBenderHierarchy,capturePortableBenderHierarchy,validatePortableDeformMesh,restorePortableDeformMesh,collectPortableDeformMeshes,terrainAssetOwner,restorePortableTerrainColliderAsset,restorePortableOccupancyPeers,parseOccupancyPeerIndices,parseMaterialSourceUuids,validateMaterialSourceMesh,restorePortableMaterialSource,restorePortableMaterialSourceSlots,parsePortableTerrainUuid,restorePortableTerrainAsset,restorePortableTerrainSlots,parsePortableColliderMeshUuid,collectPortableColliderMeshes,restorePortableColliderMesh,restorePortableColliderSlots,restorePortableObstacles,ASSET_MAPPING_FORMAT,collectPortableAssetReferences,createPortableAssetMapping,parsePortableAssetMapping,remapPortableAuthoringAssets,sharedGraphField,parsePortableSharedGraph,collectPortableSharedGraphAssets,restorePortableSharedGraph,GRAPH_INPUT_FIELDS,parsePortableGraphInputUuids,collectPortableGraphInputAssets,restorePortableGraphInputs,materialFields,parsePortableMaterialUuids,collectPortableMaterialUuids,restorePortableMaterials,parsePortablePrefabUuids,collectPortablePrefabUuids,restorePortablePrefabs,restorePortableRoadSources,restorePortableSplineReference,parsePortableArrays,restorePortableArrays,portableComponentFields,parsePortableComponents,capturePortableComponents,AUTHORING_GROUP_FORMAT,GROUP_WRAPPER,identityTransform,parseAuthoringGroupModel,parseSplineAuthoringGroupJSON,serializeSplineAuthoringGroupJSON,groupAuthoringStats,captureSplineAuthoringGroup,assertAuthoringGroupParity,AUTHORING_FORMAT,parseAuthoringModel,parseSplineAuthoringJSON,serializeSplineAuthoringJSON,captureSplineAuthoring,assertAuthoringParity,FORMAT,VERSION,MAX_BYTES,MAX_KNOTS,parseModel,parseSplineJSON,serializeSplineJSON};
