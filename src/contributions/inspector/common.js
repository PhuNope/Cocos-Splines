'use strict';
/**
 * Cocos 3.8 Inspector: a ui-prop must have stable identity during the edit.
 * Calling replaceChildren() on every update destroys focused input widgets and
 * breaks some object-reference/enum editors.  Each ui-prop is declared in the
 * template and its dump rendered by Cocos, which owns commits, undo and prefab overrides.
 * https://docs.cocos.com/creator/3.8/manual/en/editor/extension/inspector.html
 */
const NAME='cocos-splines';
const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const style=`
:host{display:block;color:var(--color-normal-contrast,#d8e4ee)}
.spl-inspector{padding:3px 0 9px;font-size:12px;line-height:1.5}
.spl-header{padding:9px 10px;border:1px solid var(--color-border-normal,#374b5c);background:rgba(42,140,177,.09);border-radius:7px;margin:4px 0 9px}
.spl-header strong{font-size:13px;color:#82cae6}.spl-header p{margin:4px 0 0;opacity:.78;font-size:11px}
.spl-section{margin:7px 0;border:1px solid var(--color-border-normal,#364551);border-radius:6px;padding:6px 8px}
.spl-section>summary{cursor:pointer;font-weight:600;user-select:none;margin:0 0 6px}
.spl-prop{display:block;margin:5px 0;width:100%}
.spl-row[hidden],.spl-section[hidden]{display:none!important}
.spl-note{font-size:11px;color:var(--color-normal,#aebbc5);line-height:1.5;margin:8px 1px}
.spl-btns{display:flex;gap:5px;flex-wrap:wrap;margin:7px 0}
.spl-btn{background:rgba(52,102,131,.22);border:1px solid #4c7182;border-radius:5px;padding:5px 8px;font-size:11px;color:inherit;cursor:pointer}
.spl-btn:hover{background:rgba(73,141,172,.27)}.spl-btn:disabled{opacity:.4;cursor:default}
.spl-danger{border-color:#a05f63}.spl-error{color:#f9a9a5;white-space:pre-wrap;font-size:11px}
.spl-status{font-size:11px;min-height:14px;color:#8ad6bb;white-space:pre-wrap}
.spl-placement-results{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;line-height:1.65;padding:8px;margin:6px 0;background:rgba(90,126,149,.07);border:1px solid var(--color-border-normal,#374b5c);border-radius:5px;user-select:text}
.spl-index-input{width:57px;max-width:57px;background:transparent;border:1px solid var(--color-border-normal,#364551);color:inherit;border-radius:4px;padding:3px}
`;
const configs={
  routeController:{title:'Spline Route Controller',groups:[{title:'Follower & itinerary',fields:['follower','waypoints','playOnStart','repeat','requireReachableItinerary']},{title:'Retry policy',fields:['maxRouteRetries','retryDelay']},{title:'Selected scene guide',fields:['showGizmos','gizmoPreviewProgress','gizmoReverse','gizmoSamples','gizmoMarkerSize']}]},
  populationBatch:{title:'Spline Population Batch Controller',groups:[{title:'Batch members',fields:['controllers','runOnStart']}]},
  noise:{title:'Spline Noise Layers',groups:[{title:'Source & seed',fields:['spline','seed']},{title:'Noise layers',fields:['layers']},{title:'Scene gizmos (selected)',fields:['showGizmos','gizmoSamples','showSourceGizmos','showDisplacementGizmos']}]},
  modifiers:{title:'Spline Modifiers',groups:[{title:'Keyed spline modifiers',fields:['spline','interpolation','keys']},{title:'Scene gizmos (selected)',fields:['showGizmos','gizmoSamples','showOffsetGizmos','showWidthGizmos','gizmoBaseWidth','showKeyGizmos','showFrameGizmos']}]},
  geometryGraph:{title:'Procedural Geometry Graph · V1/V2',
    
    groups:[
        {title:'Spline & graph asset source',fields:['spline','splineB','splineC','useGraphAsset','graphAsset','outputId','renderAllOutputs','outputOrder','sourceMesh','sourceSubMesh','sourceMeshB','sourceSubMeshB','sourceMeshC','sourceSubMeshC','samplesPerCurve']},
        {title:'Local graph JSON & canvas layout',fields:['graphJson','graphLayoutJson']},
        {title:'Conform Path targets',fields:['conformColliders']},
        {title:'Static collision mesh (Preview/runtime)',fields:['generateCollider','colliderTarget']},
        {title:'Runtime spatial chunks',fields:['runtimeChunking','chunkTriangles']},
        {title:'Runtime visual LOD',fields:['runtimeLod','lodTarget','lodNearDistance','lodFarDistance']},
        {title:'Authored Extrude Profile Assets',fields:['profileAssetA','profileAssetB','profileAssetC']},
        {title:'Material & live update',fields:['material','materialB','materialC','materialD','autoBindImportedMaterials','materialSourceRenderer','materialSourceRendererB','materialSourceRendererC','rebuildOnChange']},
        {title:'Selected-only geometry wireframe',fields:['showMeshGizmos','gizmoEdgeLimit']},
    ]},
  objectController:{title:'Spline Object Controller',groups:[{title:'Source',fields:['spline','prefabs','parentNode','modifiers','noise']},{title:'Population Graph · opt-in',fields:['usePopulationGraph','populationGraphAsset','populationGraphJson','graphSplineB','graphSplineC','graphSamplesPerCurve','graphTerrainNodes','graphTerrainRevision','graphMaterialNodes','graphMaterialRevision']},{title:'Placement',fields:['method','count','spacing','startProgress','endProgress','includeEndPoint','alignToSpline','offset']},{title:'Variants & jitter',fields:['randomPosition','randomRotation','randomScale','scaleMultiplier','seed','spawnOnStart','rebuildOnChange']},{title:'Runtime Pool · opt-in',fields:['useObjectPool','poolCapacity']},{title:'Weighted prefab selection · opt-in',fields:['usePrefabWeights','prefabWeights']},{title:'Collider obstacle avoidance · opt-in',fields:['avoidObstacleColliders','obstacleColliders','obstacleClearance','usePreciseObstacleShapes','placementFootprintRadius','autoPrefabFootprint','useMeshColliderBVH']},{title:'Surface / Terrain Conform · opt-in',fields:['conformToSurface','surfaceColliders','surfaceRayHeight','surfaceRayDepth','surfaceOffset','minSurfaceNormalY','skipMissingSurface','alignToSurfaceNormal']},{title:'Shared Occupancy · opt-in',fields:['avoidPeerPopulation','occupancyPriority','occupancyPeerNodes','sharedOccupancyRadius','publishPrefabFootprints','peerOccupancyClearance']},{title:'Advanced Population · opt-in',fields:['enablePopulationRules','density','densityKeys','exclusions','minWorldSpacing']},{title:'Placement Debug Gizmos · selected only',fields:['showPlacementGizmos','placementGizmoLimit','placementGizmoSize','showPlacementFootprints','showPlacementIndices','placementLabelLimit']}]},
  junctionMesh:{title:'Spline Junction Mesh',groups:[{title:'Junction',fields:['junction','material','showMeshGizmos','gizmoEdgeLimit']},{title:'Patch geometry',fields:['setback','defaultWidth','surfaceLift','uvMode','uvBlendStart','uvMetersPerRepeat','tolerance','rebuildOnChange']}]},
  bender:{title:'Spline Object Bender',groups:[{title:'Source',fields:['spline','useNoiseLayers','axis','layout','partGap']},{title:'Range',fields:['rangeMode','startProgress','endProgress','startDistance','endDistance']},{title:'Mesh & Preview',fields:['widthScale','heightScale','maxMeshes','previewInEditor','rebuildOnChange','showMeshGizmos','gizmoEdgeLimit']}]},
  morph:{title:'Spline Morph',groups:[{title:'Sources & output',fields:['sourceA','sourceB','outputSpline']},{title:'Morph',fields:['blend','space','previewInEditor','updateOnChange']}]},
  knot:{title:'Spline Knot',groups:[{title:'Tangent mode',fields:['mode','tension','tangentIn','tangentOut','tangentsInKnotSpace']},{title:'Optional handles',fields:['tangentInHandle','tangentOutHandle','editTangentHandles']}]},
  extrude:{title:'Spline Extrude',groups:[{title:'Source & geometry',fields:['spline','useNoiseLayers','radius','endRadius','rangeMode','startProgress','endProgress','startDistance','endDistance','sides','segmentsPerCurve','capEnds','flipNormals','uvTiling']},{title:'Material & update',fields:['material','rebuildOnChange','showMeshGizmos','gizmoEdgeLimit']}]},
  road:{title:'Spline Road',groups:[{title:'Source & Road Surface',fields:['spline','modifiers','useNoiseLayers','width','endWidth','rangeMode','startProgress','endProgress','startDistance','endDistance','samplesPerCurve']},{title:'Sharp corners',fields:['cornerMode','cornerTrimSafety']},{title:'Shoulders & Curbs',fields:['shoulderWidth','shoulderDrop','curbWidth','curbHeight']},{title:'Volume & UV',fields:['thickness','capEnds','uvDirection','uvMetersPerRepeat','uvWidthTiles','uvReverseAcross','uvReverseLength','uvOffsetU','uvOffsetV']},{title:'Material & live update',fields:['roadMaterial','asphaltColor','rebuildOnChange','showMeshGizmos','gizmoEdgeLimit']}]},
  trigger:{title:'Spline Trigger',groups:[{title:'Marker',fields:['spline','positionMode','progress','distance','direction','workOnce','oncePerFollower']},{title:'Events',fields:['onCross']}]},
  trafficController:{title:'Spline Traffic Controller',
    
    groups:[{title:'Target Junction',fields:['junction']},
      {title:'Automatic phases',fields:['phases','allRedSeconds']},
      {title:'Adaptive queue demand (opt-in)',fields:['adaptiveTraffic','minGreenSeconds','maxGreenSeconds','maxDemandWaitSeconds']},
      {title:'Explicit forbidden Green pairs',fields:['conflicts']},
      {title:'Read-only 3D conflict probe',fields:['conflictProbeTolerance','conflictProbeLookahead','conflictProbeIgnoreOrigin','conflictUseRoadWidths','conflictAutoRoadWidths','conflictRoadSources','conflictRoadHalfWidths','conflictVerticalTolerance']}]},
  junction:{title:'Spline Junction',groups:[{title:'Routes',fields:['connections']},{title:'Lane Mapping (authoring preview)',fields:['enableLaneMapping','laneMappings']},{title:'Events',fields:['onReach','onSwitch']}]},
  instantiate:{title:'Spline Instantiate',groups:[{title:'Source',fields:['spline','prefab','parentNode']},{title:'Distribution',fields:['count','method','spacing','rangeMode','startProgress','endProgress','startDistance','endDistance','includeEndPoint','alignToSpline','positionOffset','rotationOffset','randomOffset','seed','scaleMultiplier','spawnOnStart','rebuildOnChange']},{title:'Runtime Pool · opt-in',fields:['useObjectPool','poolCapacity']}]},
  path2d:{title:'Spline 2D Path',groups:[{title:'Spline & appearance',fields:['spline','lineWidth','strokeColor','stepsPerCurve','rebuildOnChange']}]},
  deform:{title:'Spline Mesh Deform',groups:[{title:'Source mesh',fields:['spline','useNoiseLayers','sourceMesh','material']},{title:'Deform axis & distribution',fields:['axis','mode','repeatLayout','repeatCount','tileLength','flipFaces','widthScale','heightScale','rangeMode','startProgress','endProgress','startDistance','endDistance']},{title:'UV & rebuild',fields:['uvMode','uvTilesPerUnit','rebuildOnChange','showMeshGizmos','gizmoEdgeLimit']}]},
  positioner:{title:'Spline Positioner',groups:[{title:'Source & target',fields:['spline','target']},{title:'Placement',fields:['positionMode','progress','distance','followTarget','followDistance','wrapClosed','splineOffset','alignToSpline','rotationOffset']},{title:'Follow projection (opt-in)',fields:['projectionSamples','useProjectionRange','rangeStartT','rangeEndT','continuousTracking','trackingSeedT','trackingHalfWidthT','trackingMaxSeparation','trackingAutoReacquire','showProjectionRangeGizmos']},{title:'Preview & runtime',fields:['followOnUpdate','previewInEditor']}]},
  projector:{title:'Spline Projector',groups:[{title:'Source & projection',fields:['spline','sourceNode','projectedNode','samples','autoProject','snapToSpline','alignToSpline','splineOffset']},{title:'Projection range (opt-in)',fields:['useProjectionRange','rangeStartT','rangeEndT']},{title:'Continuous tracking (overrides range)',fields:['continuousTracking','trackingSeedT','trackingHalfWidthT','trackingMaxSeparation','trackingAutoReacquire','showProjectionRangeGizmos']},{title:'Proximity events',fields:['enterExitRadius','notifyOnProject','onProject','onEnter','onExit']},{title:'Editor preview',fields:['previewInEditor']}]},
  length:{title:'Spline Length Monitor',groups:[{title:'Length check',fields:['spline','lengthSpace','threshold','hysteresis','tolerance','autoCheck']},{title:'Additional thresholds',fields:['thresholds']},{title:'Gizmos',fields:['showGizmos','showHysteresisState']},{title:'Events',fields:['onChanged','onGrowing','onShrinking','onCrossAbove','onCrossBelow']}]},
  animate:{title:'Spline Animate' ,groups:[
    {title:'Spline source',fields:['spline','target','modifiers','worldOffset','splineOffset','constantSpeedWithOffset']},
    {title:'Playback',fields:['method','duration','speed','loopMode','easing','alignToSpline','upMode','upReference','forwardAxis','rotationOffset','orient2D','orient2DAngleOffset','playOnStart','startPositionMode','startProgress','startDistance']},
    {title:'Physical motion (opt-in)',fields:['enablePhysicalMotion','physicalAcceleration','physicalDeceleration','physicalRollingJunctions']},
    {title:'Follower lane & headway (opt-in)',fields:['headwayLaneId','enableHeadway','headwayWorldGap','headwayBrakeDistance']},
    {title:'Physical lane position (opt-in)',fields:['enableLanePlacement','laneCount','laneWidth','enableLaneChange']},
    {title:'3D proximity sweep (opt-in)',fields:['enableProximityAvoidance','proximityRadius','proximityUseColliderBounds','proximityUseBoxObb','proximityUseCapsule','proximityUseMeshCollider','proximityCollider','proximitySafetyGap','proximitySweepSamples','proximityPredictAgents','proximityPredictionHorizon','proximityPredictAcceleration','proximityPredictRotationEnvelope','proximityPredictRotatingNarrowphase']},
    {title:'Junction routing & follower events',fields:['junctionMode','routeDestination','routeDestinationProgress','routeTransferPenalty','routeMaxWorldGap','routeCostSpace','stopOnRouteArrival','onRouteArrived','enableTrafficCapacity','trafficPriority','rerouteAroundTraffic','junctionOffsetBlendDistance','onBeginningReached','onEndReached']},
    {title:'Editor preview',fields:['previewInEditor','previewPositionMode','previewProgress','previewDistance']},
  ]},
};
function makeInspector(type){
    const config=configs[type];if(!config)throw Error('Unknown inspector '+type);
    const selectors={status:'.spl-status'};
    let groups='';
    config.groups.forEach((g,i)=>{
        const items=g.fields.map(field=>{
            if(selectors['p_'+field])throw Error('Duplicate field '+field);
            selectors['p_'+field]='.spl-field-'+field;
            selectors['r_'+field]='.spl-row-'+field;
            return `<div class="spl-row spl-row-${field}"><ui-prop type="dump" class="spl-prop spl-field-${field}"></ui-prop></div>`;
        }).join('');
        groups+=`<details class="spl-section" open><summary>${escapeHtml(g.title)}</summary>${items}</details>`;
    });
    if(type==='trafficController'){
        groups+=`<div class="spl-btns"><button type="button" class="spl-btn spl-check-traffic-conflicts">Check 3D Conflict Candidates</button></div>`;
        selectors.checkTrafficConflicts='.spl-check-traffic-conflicts';
    }
    if(type==='junction'){
        groups+=`<details class="spl-section"><summary>Connector validation / endpoint snap</summary>
          
          <div class="spl-btns"><button type="button" class="spl-btn spl-check-connections">Check Connectors</button></div>
          <div class="spl-btns">
            <label>Join seam treatment
              <select class="spl-index-input spl-join-seam-mode" style="max-width:220px;width:220px">
                <option value="preserve">Preserve source curves (default)</option>
                <option value="g1">G1 · align outgoing direction</option>
                <option value="c1">C1 · align direction + magnitude</option>
              </select>
            </label>
          </div>
          <div class="spl-btns">
            <label>Anchor link # <input type="number" class="spl-index-input spl-connector-anchor" min="0" max="63" step="1" value="0"></label>
            <label>Target link # <input type="number" class="spl-index-input spl-connector-target" min="0" max="63" step="1" value="1"></label>
            <button type="button" class="spl-btn spl-snap-connector">Snap Target Endpoint</button>
            <button type="button" class="spl-btn spl-join-connector">Join Links → New Spline</button>
          </div>
          <div class="spl-btns">
            <label>Fan-out target links (comma-separated, 2–8)
              <input type="text" class="spl-index-input spl-fanout-targets" value="1,2" style="width:115px" placeholder="1,2,3">
            </label>
            <button type="button" class="spl-btn spl-join-fanout">Join Fan-out → New Splines</button>
          </div>
          <div class="spl-btns">
            <label>Destination Spline Node UUID
              <input type="text" class="spl-index-input spl-route-destination" style="width:170px" placeholder="Paste destination Node UUID">
            </label>
            <button type="button" class="spl-btn spl-join-route">Join Across Junctions → New Spline</button>
          </div>
          <div class="spl-btns">
            <label>Route traversal
              <select class="spl-index-input spl-route-mode" style="width:165px">
                <option value="full">Full splines (default)</option>
                <option value="partial">Allow mid-spline slicing</option>
              </select>
            </label>
            <label>Start from
              <select class="spl-index-input spl-route-start-side" style="width:95px">
                <option value="0">Start (0)</option><option value="1">End (1)</option>
              </select>
            </label>
            <label>Finish at
              <select class="spl-index-input spl-route-goal-side" style="width:95px">
                <option value="1">End (1)</option><option value="0">Start (0)</option>
              </select>
            </label>
          </div>
          <div class="spl-btns">
            <label>Route optimization
              <select class="spl-index-input spl-route-cost-mode" style="width:200px">
                <option value="switches">Fewest switches (default)</option>
                <option value="distance">Shortest world distance</option>
                <option value="balanced">Distance + switch penalty</option>
              </select>
            </label>
            <label>Switch penalty (world units)
              <input type="number" class="spl-index-input spl-route-switch-penalty"
                min="0" max="100000" step="0.5" value="10" style="width:95px">
            </label>
          </div>
          <div class="spl-btns">
            <label>Route exit policy
              <select class="spl-index-input spl-route-policy" style="width:235px">
                <option value="ignore">Ignore exit restrictions (default)</option>
                <option value="direction">Respect Preserve / Forward / Backward</option>
                <option value="direction-green">Respect direction + Green signal only</option>
              </select>
            </label>
          </div>
          <div class="spl-btns">
            <label>Configured admission (Editor estimate)
              <select class="spl-index-input spl-route-admission" style="width:235px">
                <option value="ignore">Ignore capacity (default)</option>
                <option value="capacity">Respect configured Max Followers</option>
                <option value="capacity-phases">Max Followers + potential Green phases</option>
              </select>
            </label>
            <label>Required followers
              <input type="number" class="spl-index-input spl-route-required-followers"
                min="1" max="4096" step="1" value="1" style="width:90px">
            </label>
          </div>
          <div class="spl-btns">
            <label>Tangent <select class="spl-index-input spl-tangent-mode" style="max-width:120px;width:120px"><option value="g1">G1 · direction</option><option value="c1">C1 · magnitude</option></select></label>
            <label>Forward <select class="spl-index-input spl-tangent-direction" style="max-width:125px;width:125px"><option value="same">Same</option><option value="opposed">Opposed</option></select></label>
            <button type="button" class="spl-btn spl-convert-connector-mode">Convert Target → Broken</button>
            <button type="button" class="spl-btn spl-align-connector">Align Tangent</button>
          </div>
        </details><div class="spl-btns"><button type="button" class="spl-btn spl-add-junction-mesh">＋ Add XZ Road Patch</button></div>`;
        selectors.addJunctionMesh='.spl-add-junction-mesh';
        selectors.checkConnections='.spl-check-connections';
        selectors.connectorAnchor='.spl-connector-anchor';
        selectors.connectorTarget='.spl-connector-target';
        selectors.snapConnector='.spl-snap-connector';
        selectors.joinConnector='.spl-join-connector';
        selectors.fanoutTargets='.spl-fanout-targets';
        selectors.joinFanout='.spl-join-fanout';
        selectors.routeDestination='.spl-route-destination';
        selectors.joinRoute='.spl-join-route';
        selectors.routeMode='.spl-route-mode';
        selectors.routeStartSide='.spl-route-start-side';
        selectors.routeGoalSide='.spl-route-goal-side';
        selectors.routeCostMode='.spl-route-cost-mode';
        selectors.routePolicy='.spl-route-policy';
        selectors.routeAdmission='.spl-route-admission';
        selectors.routeRequiredFollowers='.spl-route-required-followers';
        selectors.routeSwitchPenalty='.spl-route-switch-penalty';
        selectors.joinSeamMode='.spl-join-seam-mode';
        selectors.alignConnector='.spl-align-connector';
        selectors.convertConnectorMode='.spl-convert-connector-mode';
        selectors.tangentMode='.spl-tangent-mode';
        selectors.tangentDirection='.spl-tangent-direction';
    }
    if(type==='road'){
        groups+=`<div class="spl-btns"><button type="button" class="spl-btn spl-rebuild-road">↻ Rebuild Road</button></div>`;
        selectors.rebuildRoad='.spl-rebuild-road';
    }
    if(type==='deform'||type==='path2d'){
        groups+=`<div class="spl-btns"><button type="button" class="spl-btn spl-rebuild-geometry">↻ Rebuild ${type==='deform'?'Mesh':'2D Path'}</button></div>`;
        selectors.rebuildGeometry='.spl-rebuild-geometry';
    }
    if(type==='instantiate'||type==='objectController'){
        groups+=`<div class="spl-btns"><button type="button" class="spl-btn spl-spawn">＋ Spawn</button><button type="button" class="spl-btn spl-respawn">↻ Respawn</button><button type="button" class="spl-btn spl-clear-spawned spl-danger">✕ Clear Spawned</button></div>`;
        selectors.spawn='.spl-spawn';selectors.respawn='.spl-respawn';selectors.clearSpawned='.spl-clear-spawned';
    }
    if(type==='objectController'){
        groups+=`<details class="spl-section" open><summary>Placement statistics · read-only</summary>
          <div class="spl-btns"><button type="button" class="spl-btn spl-placement-analyze">Analyze Placement</button><button type="button" class="spl-btn spl-placement-csv-select" disabled>Select CSV</button></div><textarea class="spl-placement-csv" aria-label="Placement CSV" rows="5" readonly hidden></textarea><div class="spl-btns"><button type="button" class="spl-btn spl-placement-evidence-select" disabled>Select QA Evidence JSON</button></div><textarea class="spl-placement-evidence" aria-label="Placement QA Evidence JSON" rows="5" readonly hidden></textarea><div class="spl-btns"><input class="spl-index-input spl-placement-index" type="number" min="0" max="2047" step="1" placeholder="Index" aria-label="Candidate index"><button type="button" class="spl-btn spl-placement-inspect">Inspect</button><button type="button" class="spl-btn spl-placement-clear">Clear</button></div><div class="spl-placement-detail spl-placement-results" role="status" hidden></div>
          
          <div class="spl-placement-results" role="status">Chưa phân tích. Nhấn Analyze Placement.</div>
        </details>`;
        selectors.placementAnalyze='.spl-placement-analyze';
        selectors.placementSummary='.spl-placement-results';
        selectors.placementCsv='.spl-placement-csv';
        selectors.placementCsvSelect='.spl-placement-csv-select';
         selectors.placementEvidence='.spl-placement-evidence';
         selectors.placementEvidenceSelect='.spl-placement-evidence-select';
        selectors.placementIndex='.spl-placement-index';
        selectors.placementInspect='.spl-placement-inspect';
        selectors.placementClear='.spl-placement-clear';
        selectors.placementDetail='.spl-placement-detail';
    }
    if(type==='geometryGraph'){
        groups+=`<div class="spl-btns"><button type="button" class="spl-btn spl-rebuild-graph">↻ Rebuild Graph</button></div>`;
        selectors.rebuildGraph='.spl-rebuild-graph';
    }
    if(type==='junctionMesh'||type==='bender'||type==='morph'){
        const names={junctionMesh:['Rebuild Patch','rebuild-junction-patch'],bender:['Apply Bend','apply-bender'],morph:['Apply Morph','apply-morph']};
        const actions=names[type];
        groups+=`<div class="spl-btns"><button type="button" class="spl-btn spl-action">${actions[0]}</button>`+
            (type!=='junctionMesh'?'<button type="button" class="spl-btn spl-unapply">↶ Restore</button>':'')+'</div>';
        selectors.action='.spl-action';
        if(type!=='junctionMesh')selectors.unapply='.spl-unapply';
    }
    if(type==='animate'){
        groups+=`<div class="spl-btns"><button type="button" class="spl-btn spl-preview">▶ Preview position</button><button type="button" class="spl-btn spl-restore">↶ Stop / Restore</button></div>`;
        selectors.preview='.spl-preview';selectors.restore='.spl-restore';
    }
    if(type==='positioner'){
        groups+=`<div class="spl-btns"><button type="button" class="spl-btn spl-apply-pos">▶ Preview position</button><button type="button" class="spl-btn spl-restore-pos">↶ Restore</button></div>`;
        selectors.applyPositioner='.spl-apply-pos';selectors.restorePositioner='.spl-restore-pos';
    }
    if(type==='projector'){
        groups+=`<div class="spl-btns"><button type="button" class="spl-btn spl-project">◎ Project Now</button></div>`;
        selectors.projectNow='.spl-project';
    }
    if(type==='length'){
        groups+=`<div class="spl-btns"><button type="button" class="spl-btn spl-length">↔ Measure Length</button></div>`;
        selectors.measureLength='.spl-length';
    }
    if(type==='knot'){
        groups+=`<div class="spl-btns"><button type="button" class="spl-btn spl-handles">＋ Create Tangent Handles</button><button type="button" class="spl-btn spl-in">✥ Edit Tangent In</button><button type="button" class="spl-btn spl-out">✥ Edit Tangent Out</button><button type="button" class="spl-btn spl-container">↑ Select Container</button></div>`;
        selectors.handles='.spl-handles';
        selectors.selectIn='.spl-in';selectors.selectOut='.spl-out';
        selectors.container='.spl-container';
    }
    const template=`<div class="spl-inspector"><div class="spl-header"><strong>∿ ${escapeHtml(config.title)}</strong></div>${groups}<div class="spl-status" role="status"></div></div>`;
    const fields=config.groups.flatMap(g=>g.fields);
    function shouldShow(field,dump){
        const raw=dump?.value||{};
        const v=name=>raw[name]?.value;
        // The editing switch is meaningful only when one or both handle Nodes
        // are assigned. Hiding the ui-prop does not reset its serialized value.
        if((type==='positioner')&&field==='progress'&&Number(v('positionMode'))===1)return false;
        if((type==='positioner')&&field==='distance'&&Number(v('positionMode'))!==1)return false;
        if((type==='projector'||type==='positioner')&&['rangeStartT','rangeEndT'].includes(field)&&(v('useProjectionRange')===false||v('continuousTracking')===true))return false;
        if((type==='projector'||type==='positioner')&&['trackingSeedT','trackingHalfWidthT','trackingMaxSeparation','trackingAutoReacquire'].includes(field)&&v('continuousTracking')===false)return false;
        if((type==='projector'||type==='positioner')&&field==='trackingAutoReacquire'&&v('trackingMaxSeparation')===0)return false;
        if(type==='projector'&&['alignToSpline','splineOffset'].includes(field)&&!v('snapToSpline'))return false;
        if(type==='junction'&&field==='laneMappings'&&v('enableLaneMapping')===false)return false;
        if(type==='noise'&&['gizmoSamples','showSourceGizmos','showDisplacementGizmos'].includes(field)&&v('showGizmos')===false)return false;
        if(type==='modifiers'){
            if(['gizmoSamples','showOffsetGizmos','showWidthGizmos','gizmoBaseWidth','showKeyGizmos','showFrameGizmos'].includes(field)&&v('showGizmos')===false)return false;
            if(field==='gizmoBaseWidth'&&v('showWidthGizmos')===false)return false;
        }
        if(type==='knot'&&field==='editTangentHandles')return !!(v('tangentInHandle')||v('tangentOutHandle'));
        // Progress is backward-compatible normalized ARC length; 'Spline t' uses
        // the same 0..1 input but passes through the cubic arc lookup table.
        if(type==='trigger'){
            if(field==='progress')return Number(v('positionMode'))!==1;
            if(field==='distance')return Number(v('positionMode'))===1;
        }
        if(['road','extrude','instantiate','deform','bender'].includes(type)){
            if(['startProgress','endProgress'].includes(field))return Number(v('rangeMode'))!==1;
            if(['startDistance','endDistance'].includes(field))return Number(v('rangeMode'))===1;
        }
        if(type==='trafficController'&&['minGreenSeconds','maxGreenSeconds','maxDemandWaitSeconds'].includes(field))return v('adaptiveTraffic')===true;
        if(type==='trafficController'&&field==='conflictAutoRoadWidths')return v('conflictUseRoadWidths')===true;
        if(type==='trafficController'&&field==='conflictRoadSources')
            return v('conflictUseRoadWidths')===true&&v('conflictAutoRoadWidths')===true;
        if(type==='trafficController'&&field==='conflictRoadHalfWidths')
            return v('conflictUseRoadWidths')===true&&v('conflictAutoRoadWidths')!==true;
        if(type==='trafficController'&&field==='conflictVerticalTolerance')
            return v('conflictUseRoadWidths')===true;
        if(type==='animate'){
            if(['routeDestination','routeDestinationProgress','routeTransferPenalty','routeMaxWorldGap','routeCostSpace','stopOnRouteArrival','onRouteArrived'].includes(field))
                return Number(v('junctionMode'))===4;
            if(field==='rerouteAroundTraffic')return Number(v('junctionMode'))===4&&v('enableTrafficCapacity')===true;
            if(field==='trafficPriority')return v('enableTrafficCapacity')===true;
            if(['headwayWorldGap','headwayBrakeDistance'].includes(field))return v('enableHeadway')===true;
            if(['laneCount','laneWidth'].includes(field))return v('enableLanePlacement')===true;
            if(['proximityRadius','proximitySafetyGap','proximitySweepSamples','proximityUseColliderBounds','proximityPredictAgents'].includes(field))return v('enableProximityAvoidance')===true;
            if(['proximityPredictionHorizon','proximityPredictAcceleration','proximityPredictRotationEnvelope','proximityPredictRotatingNarrowphase'].includes(field))return v('enableProximityAvoidance')===true&&v('proximityPredictAgents')===true;
            if(['proximityCollider','proximityUseBoxObb','proximityUseCapsule','proximityUseMeshCollider'].includes(field))return v('enableProximityAvoidance')===true&&v('proximityUseColliderBounds')===true;
            if(field==='startProgress')return Number(v('startPositionMode'))!==1;
            if(field==='startDistance')return Number(v('startPositionMode'))===1;
            if(field==='previewProgress')return Number(v('previewPositionMode'))!==1;
            if(field==='previewDistance')return Number(v('previewPositionMode'))===1;
        }
        if(type==='animate'){
            if(['physicalAcceleration','physicalDeceleration'].includes(field))return v('enablePhysicalMotion')===true;
            if(field==='physicalRollingJunctions')return v('enablePhysicalMotion')===true&&Number(v('junctionMode'))===1&&v('enableTrafficCapacity')===true;
            if(field==='duration')return Number(v('method'))===0;
            if(field==='speed')return Number(v('method'))===1;
            if(['upMode','forwardAxis','rotationOffset'].includes(field))return v('alignToSpline')===true;
            if(field==='upReference')return v('alignToSpline')===true&&Number(v('upMode'))===2;
        }
        if(type==='bender'&&field==='partGap')return Number(v('layout'))===1;
        if(type==='deform'){
            if(field==='repeatLayout')return Number(v('mode'))===1;
            if(field==='repeatCount')return Number(v('mode'))===1&&Number(v('repeatLayout'))===0;
            if(field==='tileLength')return Number(v('mode'))===1&&Number(v('repeatLayout'))===1;
            if(field==='uvTilesPerUnit')return Number(v('uvMode'))===2;
        }
        if(type==='geometryGraph'&&field==='graphLayoutJson')return false;
        if(type==='geometryGraph'&&['lodTarget','lodNearDistance','lodFarDistance'].includes(field))return v('runtimeLod')===true;
        if(type==='geometryGraph'&&field==='chunkTriangles')return v('runtimeChunking')===true;
        if(type==='geometryGraph'&&field==='colliderTarget')return v('generateCollider')===true;
        if(type==='geometryGraph'&&field==='outputOrder')return v('renderAllOutputs')===true;
        if(type==='geometryGraph'&&field==='autoBindImportedMaterials')
            return v('renderAllOutputs')===true;
        if(type==='geometryGraph'&&['materialSourceRenderer','materialSourceRendererB',
           'materialSourceRendererC'].includes(field))
            return v('renderAllOutputs')===true&&v('autoBindImportedMaterials')===true;
        if(type==='geometryGraph'&&field==='graphAsset')return v('useGraphAsset')===true;
        if(type==='geometryGraph'&&field==='graphJson')return v('useGraphAsset')!==true;
        if(type==='objectController'){
            const graph=v('usePopulationGraph')===true;
            if(['populationGraphAsset','graphSplineB','graphSplineC','graphSamplesPerCurve','graphTerrainNodes','graphTerrainRevision','graphMaterialNodes','graphMaterialRevision'].includes(field))return graph;
            if(field==='populationGraphJson')return graph&&!v('populationGraphAsset');
            if(graph){
                if(['surfaceColliders','obstacleColliders','useMeshColliderBVH','occupancyPeerNodes'].includes(field))return true;
                if(['modifiers','noise','method','count','spacing','startProgress','endProgress','includeEndPoint','alignToSpline','offset','randomPosition','randomRotation','randomScale','scaleMultiplier','seed','usePrefabWeights','prefabWeights','avoidObstacleColliders','obstacleClearance','usePreciseObstacleShapes','placementFootprintRadius','autoPrefabFootprint','conformToSurface','surfaceRayHeight','surfaceRayDepth','surfaceOffset','minSurfaceNormalY','skipMissingSurface','alignToSurfaceNormal','avoidPeerPopulation','occupancyPeerNodes','peerOccupancyClearance','enablePopulationRules','density','densityKeys','exclusions','minWorldSpacing','showPlacementFootprints'].includes(field))return false;
            }
            if(field==='count')return Number(v('method'))===0;
            if(field==='spacing')return Number(v('method'))===1;
            if(field==='prefabWeights')return v('usePrefabWeights')===true;
            if(field==='placementLabelLimit')return v('showPlacementGizmos')===true&&v('showPlacementIndices')===true;
            if(['placementGizmoLimit','placementGizmoSize','showPlacementFootprints','showPlacementIndices'].includes(field))return v('showPlacementGizmos')===true;
            if(['obstacleColliders','obstacleClearance','usePreciseObstacleShapes'].includes(field))
                return v('avoidObstacleColliders')===true;
            if(['placementFootprintRadius','useMeshColliderBVH','autoPrefabFootprint'].includes(field))
                return v('avoidObstacleColliders')===true&&v('usePreciseObstacleShapes')===true&&
                    (field!=='placementFootprintRadius'||v('autoPrefabFootprint')!==true);
            if(['density','densityKeys','exclusions','minWorldSpacing'].includes(field))
                return v('enablePopulationRules')===true;
            if(['occupancyPeerNodes','occupancyPriority','sharedOccupancyRadius','peerOccupancyClearance'].includes(field))
                return v('avoidPeerPopulation')===true||field==='occupancyPriority'||field==='sharedOccupancyRadius';
            if(['surfaceColliders','surfaceRayHeight','surfaceRayDepth','surfaceOffset',
                'minSurfaceNormalY','skipMissingSurface','alignToSurfaceNormal'].includes(field))
                return v('conformToSurface')===true&&
                    (field!=='alignToSurfaceNormal'||v('alignToSpline')!==false);
        }
        if(type==='instantiate'){
            if(field==='count')return Number(v('method'))===0;
            if(field==='spacing')return Number(v('method'))===1;
        }
        return true;
    }
    return {
        template,style,$:selectors,
        update(dump){
            if(type==='objectController'&&this._splineDump!==dump)clearPlacementCsv(this);
            this._splineDump=dump;
            if(type==='knot'){
                const v=key=>dump?.value?.[key]?.value;
                if(this.$.handles)this.$.handles.disabled=!!(v('tangentInHandle')||v('tangentOutHandle'));
                if(this.$.selectIn)this.$.selectIn.disabled=!v('tangentInHandle');
                if(this.$.selectOut)this.$.selectOut.disabled=!v('tangentOutHandle');
            }
            for(const field of fields){
                const prop=dump&&dump.value&&dump.value[field];
                const row=this.$['r_'+field], widget=this.$['p_'+field];
                if(row)row.hidden=!prop||!shouldShow(field,dump);
                if(prop&&widget&&typeof widget.render==='function')widget.render(prop);
            }
            // An Editor with scene mainloop disabled still needs a redraw on slider commit.
            if(type==='road'||type==='deform'||type==='path2d'){
                const propValues=dump&&dump.value||{};
                const key=fields.map(f=>JSON.stringify(propValues[f]?.value??null)).join('|');
                if(this._roadSignature!==key){this._roadSignature=key;void callEditor(this,type==='road'?'rebuild-road':type==='deform'?'rebuild-mesh-deform':'rebuild-2d-path');}
            }
            if(type==='animate'){
                const enabled=dump&&dump.value&&dump.value.previewInEditor?.value;
                const progress=dump&&dump.value&&dump.value.previewProgress?.value;
                const previewMode=dump?.value?.previewPositionMode?.value;
                const previewDistance=dump?.value?.previewDistance?.value;
                const key=String(enabled)+'|'+String(progress)+'|'+String(previewMode)+'|'+String(previewDistance);
                if(key!==this._previewState){
                    this._previewState=key;
                    if(enabled===true)void callEditor(this,'preview-animate');
                    else if(this._previewWasOn)void callEditor(this,'stop-preview-animate');
                    this._previewWasOn=enabled===true;
                }
            }
        },
        ready(){
            if(type==='instantiate'||type==='objectController'){
                this.$.spawn.addEventListener('click',()=>void callEditor(this,'spawn-prefabs',type,'spawn'));
                this.$.respawn.addEventListener('click',()=>void callEditor(this,'spawn-prefabs',type,'respawn'));
                this.$.clearSpawned.addEventListener('click',()=>void callEditor(this,'spawn-prefabs',type,'clear'));
            }
            if(type==='objectController'){
                const analyze=async(focusIndex=null)=>{
                    const button=this.$.placementAnalyze,output=this.$.placementSummary;
                    if(button.disabled)return;
                    clearPlacementCsv(this);
                    const dump=this._splineDump,epoch=this._placementCsvEpoch;
                    button.disabled=true;
                    output.textContent='Đang tính thống kê (không tạo prefab)...';
                    try{
                        const result=await callEditor(this,'query-placement-summary',true,...(focusIndex===null?[]:[focusIndex]));
                        if(this._splineDump!==dump||this._placementCsvEpoch!==epoch)return;
                        if(result?.ok!==true)throw Error(result?.error||'Unknown error');
                        const summary=formatPlacementSummary(result.summary);
                        const csv=formatPlacementCsv(result.summary,result.rows);
                         const evidence=this.$.placementEvidence?formatPlacementEvidence(result.summary,result.rows,result.capture):null;
                         const detail=focusIndex!==null&&focusIndex>=0?formatPlacementCandidate(result.rows,focusIndex):null;
                        output.textContent=summary;
                        if(this.$.placementCsv){this.$.placementCsv.value=csv;this.$.placementCsv.hidden=false;}
                        if(this.$.placementCsvSelect)this.$.placementCsvSelect.disabled=false;
                         if(this.$.placementEvidence){this.$.placementEvidence.value=evidence;this.$.placementEvidence.hidden=false;}
                         if(this.$.placementEvidenceSelect)this.$.placementEvidenceSelect.disabled=false;
                        if(focusIndex!==null&&focusIndex>=0&&this.$.placementDetail){
                            this.$.placementDetail.textContent=detail;
                            this.$.placementDetail.hidden=false;
                        }
                    }catch(error){
                        if(this._splineDump===dump&&this._placementCsvEpoch===epoch)output.textContent='Không thể phân tích: '+String(error?.message||error);
                    }finally{button.disabled=false;}
                };
                this.$.placementAnalyze.addEventListener('click',()=>analyze());
                this.$.placementInspect?.addEventListener('click',()=>{
                    const raw=this.$.placementIndex?.value?.trim()??'';
                    const index=Number(raw);
                    if(!raw||!Number.isInteger(index)||index<0||index>2047){
                        if(this.$.placementDetail){this.$.placementDetail.hidden=false;this.$.placementDetail.textContent='Enter a candidate index (0–2047).';}
                        return;
                    }
                    return analyze(index);
                });
                this.$.placementClear?.addEventListener('click',()=>analyze(-1));
                this.$.placementEvidenceSelect?.addEventListener('click',()=>{
                    const field=this.$.placementEvidence;
                    if(!field||field.hidden||!field.value)return;
                    field.focus();field.select();
                });
                this.$.placementCsvSelect?.addEventListener('click',()=>{
                    const field=this.$.placementCsv;
                    if(!field||field.hidden||!field.value)return;
                    field.focus();field.select();
                });
            }
            if(type==='geometryGraph'){
                this.$.rebuildGraph.addEventListener('click',()=>
                    void callEditor(this,'rebuild-geometry-graph'));
            }
    if(type==='junctionMesh'||type==='bender'||type==='morph'){
                const name=type==='junctionMesh'?'rebuild-junction-patch':type==='bender'?'apply-bender':'apply-morph';
                this.$.action.addEventListener('click',()=>void callEditor(this,name));
                if(this.$.unapply)this.$.unapply.addEventListener('click',()=>void callEditor(this,type==='bender'?'restore-bender':'restore-morph'));
            }
            if(type==='trafficController'){
                this.$.checkTrafficConflicts.addEventListener('click',()=>
                    void callEditor(this,'check-traffic-conflicts'));
            }
            if(type==='junction'){
                this.$.addJunctionMesh.addEventListener('click',()=>void callEditor(this,'create-junction-mesh'));
                this.$.checkConnections.addEventListener('click',()=>void callEditor(this,'check-junction-connections'));
                this.$.joinRoute.addEventListener('click',()=>void callEditor(this,
                    'join-multi-junction-route',Number(this.$.connectorAnchor.value),
                    this.$.routeDestination.value.trim(),this.$.joinSeamMode.value,
                    this.$.routeMode.value,Number(this.$.routeStartSide.value),
                    Number(this.$.routeGoalSide.value),this.$.routeCostMode.value,
                    Number(this.$.routeSwitchPenalty.value),
                    this.$.routePolicy.value,this.$.routeAdmission.value,
                    Number(this.$.routeRequiredFollowers.value)));
                this.$.joinFanout.addEventListener('click',()=>void callEditor(this,
                    'join-junction-fanout',Number(this.$.connectorAnchor.value),
                    this.$.fanoutTargets.value,this.$.joinSeamMode.value));
                this.$.joinConnector.addEventListener('click',()=>void callEditor(this,
                    'join-junction-links',Number(this.$.connectorAnchor.value),Number(this.$.connectorTarget.value),
                    this.$.joinSeamMode.value));
                this.$.snapConnector.addEventListener('click',()=>void callEditor(this,
                    'snap-junction-endpoint',Number(this.$.connectorAnchor.value),Number(this.$.connectorTarget.value)));
                this.$.convertConnectorMode.addEventListener('click',()=>void callEditor(this,
                     'convert-junction-tangent-mode',Number(this.$.connectorTarget.value)));
                this.$.alignConnector.addEventListener('click',()=>void callEditor(this,
                    'align-junction-tangent',Number(this.$.connectorAnchor.value),
                    Number(this.$.connectorTarget.value),this.$.tangentMode.value,
                    this.$.tangentDirection.value));
            }
            if(type==='road')this.$.rebuildRoad.addEventListener('click',()=>void callEditor(this,'rebuild-road'));
            if(type==='deform'||type==='path2d')this.$.rebuildGeometry.addEventListener('click',()=>void callEditor(this,type==='deform'?'rebuild-mesh-deform':'rebuild-2d-path'));
            if(type==='animate'){
                this.$.preview.addEventListener('click',()=>void callEditor(this,'preview-animate'));
                this.$.restore.addEventListener('click',()=>void callEditor(this,'stop-preview-animate'));
            }
            if(type==='positioner'){
                this.$.applyPositioner.addEventListener('click',()=>void callEditor(this,'apply-positioner'));
                this.$.restorePositioner.addEventListener('click',()=>void callEditor(this,'restore-positioner'));
            }
            if(type==='projector')this.$.projectNow.addEventListener('click',()=>void callEditor(this,'project-now'));
            if(type==='length')this.$.measureLength.addEventListener('click',()=>void callEditor(this,'measure-length'));
            if(type==='knot'){
                this.$.container.addEventListener('click',()=>void callEditor(this,'select-container'));
                this.$.handles.addEventListener('click',()=>void callEditor(this,'create-tangent-handles'));
                this.$.selectIn.addEventListener('click',()=>void callEditor(this,'select-tangent-handle','in'));
                this.$.selectOut.addEventListener('click',()=>void callEditor(this,'select-tangent-handle','out'));
            }
        },
        close(){if(type==='objectController')clearPlacementCsv(this);this._splineDump=null;this._previewState=null;this._previewWasOn=false;},
    };
}
async function callEditor(inspector,message,...args){
    try{
        const result=await Editor.Message.request(NAME,message,...args);
        if(inspector?.$.status){
            inspector.$.status.className=result?.ok===false?'spl-error':'spl-status';
            inspector.$.status.textContent=result?.ok===false?(result.error||'Thao tác thất bại'):(result?.message||'');
        }
        return result;
    }catch(e){
        if(inspector?.$.status){inspector.$.status.className='spl-error';inspector.$.status.textContent=String(e?.message||e);}
        return {ok:false,error:String(e)};
    }
}
/** Text-only snapshot formatter. Never inject values into HTML. */
function formatPlacementSummary(stats){
    if(!stats||!Number.isInteger(stats.total)||stats.total<0||
       stats.total>2048||!Number.isInteger(stats.accepted)||
       stats.accepted<0||stats.accepted>stats.total||
       !Number.isInteger(stats.rejected)||stats.rejected!==stats.total-stats.accepted)
        throw Error('Invalid placement summary returned from Scene.');
    const legend=[
        ['accepted','✓ Accepted'],['surface','● Surface'],['collider','● Collider'],
        ['peer','● Peer'],['exclusion','● Exclusion'],['density','● Density'],
        ['spacing','● Spacing']
    ];
    let sum=0;
    const rows=legend.map(([reason,label])=>{
        const count=stats.byReason?.[reason];
        if(!Number.isInteger(count)||count<0||count>stats.total)
            throw Error('Invalid '+reason+' placement reason count.');
        sum+=count;
        const indices=reason==='accepted'?[]:stats.examples?.[reason];
        if(reason!=='accepted'&&(!Array.isArray(indices)||indices.length>3||
            indices.some(n=>!Number.isInteger(n)||n<0||n>2047)))
            throw Error('Invalid placement rejection examples.');
        return label+': '+count+(indices?.length?'  (index '+indices.join(', ')+')':'');
    });
    if(sum!==stats.total||stats.byReason.accepted!==stats.accepted)
        throw Error('Placement reason totals do not match candidate count.');
    const pct=stats.total?Math.round(stats.accepted/stats.total*1000)/10:0;
    let variantText='';
    if(stats.prefabVariants!==undefined){
        const variants=stats.prefabVariants;
        if(!Array.isArray(variants)||variants.length>2048)throw Error('Invalid Prefab variant summary.');
        let last=-1,total=0;
        const lines=variants.map(v=>{
            if(!v||!Number.isSafeInteger(v.slot)||v.slot<=last||!Number.isInteger(v.accepted)||v.accepted<1||v.accepted>stats.accepted)
                throw Error('Invalid Prefab variant count or order.');
            last=v.slot;total+=v.accepted;
            return 'Slot '+v.slot+': '+v.accepted;
        });
        if(total!==stats.accepted)throw Error('Prefab variant totals do not match accepted candidates.');
        variantText='\n\nPrefab variants (accepted only; authored slot index):\n'+(lines.length?lines.join('\n'):'No accepted placements.');
    }
    let graphText='';
    if(stats.graphStages!==undefined){
        const stages=stats.graphStages;
        if(!Array.isArray(stages)||stages.length<3||stages.length>31)throw Error('Invalid Population Graph stage count.');
        const ids=new Set();let previous=0,rejections=0;
        const distributions=['count','spacing','random','jitter'];
        const filters=['range','density','spatialDensity','textureDensity','terrainDensity','materialDensity','offset','rotation','scale','align','surface','obstacle','sharedOccupancy'];
        const stageRows=stages.map((s,i)=>{
            if(!s||typeof s.id!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(s.id)||ids.has(s.id)||
               !(i===0?distributions:i===stages.length-2?['prefab']:i===stages.length-1?['output']:filters).includes(s.type)||
               ![s.input,s.output,s.rejected].every(n=>Number.isInteger(n)&&n>=0&&n<=2048)||
               s.input!==previous||(i===0?(s.output!==stats.total||s.rejected!==0):s.output+s.rejected!==s.input)||
               !Array.isArray(s.examples)||s.examples.length!==Math.min(s.rejected,3)||s.examples.some((n,j)=>!Number.isInteger(n)||n<0||n>2047||(j>0&&n<=s.examples[j-1])))
                throw Error('Invalid Population Graph stage statistics.');
            ids.add(s.id);previous=s.output;rejections+=s.rejected;
            return s.id+' ('+s.type+'): '+s.input+' → '+s.output+' | Rejected: '+s.rejected+(s.examples.length?' (index '+s.examples.join(', ')+')':'');
        });
        if(previous!==stats.accepted||rejections!==stats.rejected)throw Error('Population Graph stage totals mismatch.');
        graphText='\n\nGraph stages (candidate counts; source path omitted):\n'+stageRows.join('\n')+'\nRange rejections are included in Exclusion.';
    }
    return 'Total: '+stats.total+'  |  Accepted: '+stats.accepted+' ('+pct+'%)  |  Rejected: '+
        stats.rejected+'\n' +rows.join('\n')+variantText+graphText+'\nSnapshot: press Analyze Placement again to refresh.';
}
function clearPlacementCsv(panel){
    panel._placementCsvEpoch=(panel._placementCsvEpoch||0)+1;
    if(panel.$.placementCsv){panel.$.placementCsv.value='';panel.$.placementCsv.hidden=true;}
    if(panel.$.placementCsvSelect)panel.$.placementCsvSelect.disabled=true;
    if(panel.$.placementEvidence){panel.$.placementEvidence.value='';panel.$.placementEvidence.hidden=true;}
    if(panel.$.placementEvidenceSelect)panel.$.placementEvidenceSelect.disabled=true;
    if(panel.$.placementDetail){panel.$.placementDetail.hidden=true;panel.$.placementDetail.textContent='';}
}
/** Numeric and enum-only CSV; reject malformed IPC and cross-check summary. */
function formatPlacementCsv(summary,rows){
    formatPlacementSummary(summary);
    if(!Array.isArray(rows)||rows.length!==summary.total||rows.length>2048||
       !Array.isArray(summary.prefabVariants))throw Error('Invalid placement CSV snapshot.');
    const reasons=['accepted','surface','collider','peer','exclusion','density','spacing'];
    const counts=Object.fromEntries(reasons.map(r=>[r,0])),slots=new Map();
    let last=-1;
    const lines=['candidate_index,progress,world_x,world_y,world_z,footprint_radius,prefab_slot,status,reason'];
    for(const row of rows){
        const p=row?.position;
        if(!row||!Number.isInteger(row.index)||row.index<=last||row.index>2047||
           !Number.isFinite(row.progress)||row.progress<0||row.progress>1||
           !p||![p.x,p.y,p.z].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e7)||
           !Number.isFinite(row.radius)||row.radius<0||row.radius>100||!reasons.includes(row.reason))
            throw Error('Invalid placement CSV row.');
        const accepted=row.reason==='accepted',slot=row.prefabSlot;
        if(accepted?(!Number.isSafeInteger(slot)||slot<0):slot!==null)
            throw Error('Invalid placement CSV prefab slot.');
        if(accepted)slots.set(slot,(slots.get(slot)||0)+1);
        counts[row.reason]++;last=row.index;
        lines.push([row.index,row.progress,p.x,p.y,p.z,row.radius,slot??'',accepted?'accepted':'rejected',row.reason].join(','));
    }
    if(reasons.some(r=>counts[r]!==summary.byReason[r])||
       slots.size!==summary.prefabVariants.length||
       summary.prefabVariants.some(v=>slots.get(v.slot)!==v.accepted))
        throw Error('Placement CSV totals do not match summary.');
    return lines.join('\r\n')+'\r\n';
}
/** Detached bounded JSON evidence from the same report as the displayed CSV. */
function formatPlacementEvidence(summary,rows,capture){
    const csv=formatPlacementCsv(summary,rows);
    const bounded=(s,n)=>typeof s==='string'&&s.length>0&&s.length<=n&&!/[\u0000-\u001f\u007f]/.test(s);
    if(!capture||!bounded(capture.nodeUuid,128)||!bounded(capture.pluginVersion,64)||
       !(capture.buildSha===null||typeof capture.buildSha==='string'&&/^[a-f0-9]{40}$/.test(capture.buildSha))||
       typeof capture.capturedAt!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(capture.capturedAt)||
       !Number.isFinite(Date.parse(capture.capturedAt))||new Date(capture.capturedAt).toISOString()!==capture.capturedAt)
        throw Error('Invalid placement evidence metadata.');
    const reasons=['accepted','surface','collider','peer','exclusion','density','spacing'];
    const report={
        schema:'cocos-splines/placement-evidence/v1',
        capture:{nodeUuid:capture.nodeUuid,pluginVersion:capture.pluginVersion,buildSha:capture.buildSha,capturedAt:capture.capturedAt},
        mode:summary.graphStages===undefined?'ordinary':'graph',
        summary:{total:summary.total,accepted:summary.accepted,rejected:summary.rejected,
            byReason:Object.fromEntries(reasons.map(r=>[r,summary.byReason[r]])),
            prefabVariants:summary.prefabVariants.map(v=>({slot:v.slot,accepted:v.accepted}))},
        stages:summary.graphStages===undefined?null:summary.graphStages.map(s=>[s.id,s.input,s.output,s.rejected]),
        csv
    };
    const json=JSON.stringify(report,null,2);
    if(json.length>1024*1024)throw Error('Placement evidence size limit.');
    return json;
}
function formatPlacementCandidate(rows,index){
    const row=rows.find(r=>r.index===index);
    if(!row)throw Error('Candidate index is absent from placement report.');
    return 'Candidate #'+row.index+' | '+row.reason+'\nProgress: '+row.progress+
        '\nWorld: '+[row.position.x,row.position.y,row.position.z].join(', ')+
        '\nFootprint radius: '+row.radius+'\nPrefab slot: '+(row.prefabSlot??'—')+
        '\nHighlight visible when selected and Placement Gizmos enabled.';
}
module.exports={makeInspector,style,callEditor,escapeHtml,formatPlacementSummary,formatPlacementCsv,formatPlacementEvidence,formatPlacementCandidate};
