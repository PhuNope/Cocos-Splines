'use strict';
/** SplineContainer is edited entirely inside Cocos's standard Inspector. */
const {style,callEditor}=require('./common');
const NAME='cocos-splines';
const fields=['closed','reversed','samplesPerCurve','dimension','showGizmos','showGizmosAlways','showTangentGizmos','gizmoSteps','gizmoColor'];
const $={info:'.spl-info',knots:'.spl-knots',add:'.spl-add',refresh:'.spl-refresh',reverse:'.spl-reverse',status:'.spl-status',json:'.spl-json',import:'.spl-import',nativeJson:'.spl-native-json',nativeJsonImport:'.spl-native-json-import',nativeJsonExport:'.spl-native-json-export',authorJson:'.spl-author-json',authorJsonImport:'.spl-author-json-import',authorJsonExport:'.spl-author-json-export',authorGroupJson:'.spl-author-group-json',authorGroupImport:'.spl-author-group-import',authorGroupExport:'.spl-author-group-export',authorGroupComponents:'.spl-author-group-components',authorGroupMapping:'.spl-author-group-mapping',authorGroupCheckAssets:'.spl-author-group-check-assets',authorGroupPackage:'.spl-author-group-package',authorGroupPackageReview:'.spl-author-group-package-review',authorGroupPackageInstall:'.spl-author-group-package-install',authorGroupPackagePlan:'.spl-author-group-package-plan',svg:'.spl-svg',svgImport:'.spl-svg-import',svgImportGroup:'.spl-svg-import-group',svgExport:'.spl-svg-export',svgExportGroup:'.spl-svg-export-group',svgScale:'.spl-svg-scale',svgViewport:'.spl-svg-viewport',list:'.spl-knot-list',road:'.spl-create-road',trigger:'.spl-create-trigger',junction:'.spl-create-junction',positioner:'.spl-create-positioner',projector:'.spl-create-projector',length:'.spl-create-length',path2d:'.spl-create-2d-path',deform:'.spl-create-deform',modifiers:'.spl-create-modifiers',noise:'.spl-create-noise',objectController:'.spl-create-objectcontroller',morph:'.spl-create-morph',bender:'.spl-create-bender',junctionMesh:'.spl-create-junctionmesh',gridStep:'.spl-grid-step',alignAxis:'.spl-align-axis',markAll:'.spl-mark-all',markNone:'.spl-mark-none',selectMarked:'.spl-select-marked',snapMarked:'.spl-snap-marked',alignMarked:'.spl-align-marked',distributeMarked:'.spl-distribute-marked',distributeArc:'.spl-distribute-arc',arcMetric:'.spl-arc-metric',resampleMode:'.spl-resample-mode',resampleTarget:'.spl-resample-target',resampleTargetLabel:'.spl-resample-target-label',resampleTolerance:'.spl-resample-tolerance',resampleSpace:'.spl-resample-space',resampleErrorMode:'.spl-resample-error-mode',resampleCorner:'.spl-resample-corner',resampleCornerRow:'.spl-resample-corner-row',resampleButton:'.spl-resample-create',coordinateSpace:'.spl-coordinate-space',moveX:'.spl-move-x',moveY:'.spl-move-y',moveZ:'.spl-move-z',moveMarked:'.spl-move-marked',surfaceTarget:'.spl-surface-target',surfaceRefresh:'.spl-surface-refresh',surfaceHeight:'.spl-surface-height',surfaceDrop:'.spl-surface-drop',surfaceSnap:'.spl-surface-snap',surfaceAlignNormal:'.spl-surface-align-normal',surfaceSmoothNormal:'.spl-surface-smooth-normal',surfaceCreaseAngle:'.spl-surface-crease-angle',surfaceWeldSeams:'.spl-surface-weld-seams'};
for(const field of fields)$['p_'+field]='.spl-field-'+field;
const template=`<div class="spl-inspector spl-container-inspector">
  <div class="spl-header"><strong>∿ Spline Container</strong></div>
  <details class="spl-section" open><summary>Spline settings</summary>
    <ui-prop type="dump" class="spl-prop spl-field-closed"></ui-prop>
    <ui-prop type="dump" class="spl-prop spl-field-reversed"></ui-prop>
    <ui-prop type="dump" class="spl-prop spl-field-samplesPerCurve"></ui-prop>
    <ui-prop type="dump" class="spl-prop spl-field-dimension"></ui-prop>
  </details>
  <details class="spl-section" open><summary>Scene Gizmos (Cocos-Gizmos extension)</summary>
    <ui-prop type="dump" class="spl-prop spl-field-showGizmos"></ui-prop>
    <ui-prop type="dump" class="spl-prop spl-field-showGizmosAlways"></ui-prop>
    <ui-prop type="dump" class="spl-prop spl-field-showTangentGizmos"></ui-prop>
    <ui-prop type="dump" class="spl-prop spl-field-gizmoSteps"></ui-prop>
    <ui-prop type="dump" class="spl-prop spl-field-gizmoColor"></ui-prop>

  </details>
  <div class="spl-info">Đang tải knots…</div>
  <details class="spl-section" open><summary>Batch Knot Tools</summary>

    <div class="spl-btns spl-batch-inputs"><label>Coordinate space <select class="spl-coordinate-space" aria-label="Knot coordinate space"><option value="local">Local (Container)</option><option value="world">World (3D only)</option></select></label></div>
    <div class="spl-btns"><button type="button" class="spl-btn spl-mark-all">✓ Mark all</button><button type="button" class="spl-btn spl-mark-none">Clear marks</button><button type="button" class="spl-btn spl-select-marked">Select in Scene</button></div>
    <div class="spl-btns spl-batch-inputs"><label>Grid step <input class="spl-grid-step" type="number" min="0.0001" max="1000000" step="0.25" value="1" aria-label="Grid step (local units)"></label><button type="button" class="spl-btn spl-snap-marked">Snap marked</button></div>
    <div class="spl-btns spl-batch-inputs"><label>Axis <select class="spl-align-axis" aria-label="Align axis"><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select></label><button type="button" class="spl-btn spl-align-marked">Align marked</button><button type="button" class="spl-btn spl-distribute-marked" title="Evenly space at least three marked Knots on this axis, preserving extremes and other coordinates">Distribute marked</button></div>

    <div class="spl-btns spl-batch-inputs"><label>ΔX <input class="spl-move-x" type="number" step="0.5" value="0" aria-label="Move delta X"></label><label>ΔY <input class="spl-move-y" type="number" step="0.5" value="0" aria-label="Move delta Y"></label><label>ΔZ <input class="spl-move-z" type="number" step="0.5" value="0" aria-label="Move delta Z"></label><button type="button" class="spl-btn spl-move-marked">Move marked</button></div>
    <div class="spl-btns spl-batch-inputs"><label>Arc metric <select class="spl-arc-metric" aria-label="Arc distance metric"><option value="local">Local</option><option value="world">World</option></select></label><button type="button" class="spl-btn spl-distribute-arc">Distribute along Arc</button></div>

    <div class="spl-surface-panel">

      <div class="spl-btns spl-batch-inputs"><label>Surface target <select class="spl-surface-target" aria-label="Surface target mesh or collider"><option value="">Find scene surfaces…</option></select></label><button type="button" class="spl-btn spl-surface-refresh">Refresh meshes</button></div>
      <p class="spl-note"><label><input class="spl-surface-align-normal" type="checkbox"> Align to normal</label></p>
      <div class="spl-btns spl-batch-inputs"><label><input class="spl-surface-smooth-normal" type="checkbox" disabled> Smooth normals on shared mesh vertices</label><label><input class="spl-surface-weld-seams" type="checkbox" disabled> Weld UV-split positions for smoothing (1e-5 world units)</label><label>Crease angle (°) <input class="spl-surface-crease-angle" type="number" min="0" max="89" step="1" value="60" disabled aria-label="Surface normal smoothing crease angle"></label></div>
      <div class="spl-btns spl-batch-inputs"><label>Start above <input class="spl-surface-height" type="number" step="1" min="0" max="1000000" value="10" aria-label="Surface cast height"></label><label>Cast depth <input class="spl-surface-drop" type="number" step="1" min="0.01" max="1000000" value="100" aria-label="Surface max drop"></label><button type="button" class="spl-btn spl-surface-snap">Snap to Surface</button></div>
    </div>
  </details>
  <details class="spl-section"><summary>Resample Spline · new copy</summary>

     <div class="spl-btns spl-batch-inputs">
       <label>Mode <select class="spl-resample-mode" aria-label="Resample mode"><option value="count">Knot count</option><option value="spacing">Max spacing</option><option value="simplify">Simplify (remove redundant Knots)</option><option value="adaptive">Adaptive (fit to tolerance)</option></select></label>
       <label><span class="spl-resample-target-label">Target</span> <input type="number" class="spl-resample-target" aria-label="Resample target" min="2" max="128" step="1" value="12"></label>
       <label>Max error <input type="number" class="spl-resample-tolerance" aria-label="Maximum resample deviation" min="0.0001" max="10000" step="0.05" value="0.25"></label>
       <label>Arc metric <select class="spl-resample-space" aria-label="Resample distance metric"><option value="local">Local</option><option value="world">World</option></select></label>
       <label>Error check <select class="spl-resample-error-mode" aria-label="Resample error check"><option value="sampled">Sampled (default)</option><option value="continuous">Continuous (Scene readback)</option></select></label>
       <label class="spl-resample-corner-row" hidden>Corner Angle (0 = off) <input type="number" class="spl-resample-corner" aria-label="Adaptive corner angle" min="0" max="180" step="1" value="45"></label>
       <button type="button" class="spl-btn spl-resample-create">Create resampled copy</button>
     </div>
     <p class="spl-note">Continuous checks planned and actual Scene cubic controls in Local or World space before Undo Snapshot. Failed proof rejects the copy. Adaptive uses Max Knots as a limit, protects authored turns at or above Corner Angle in the selected metric (0 disables), and always requires Continuous. Save/reopen verification is separate.</p>

   </details>
   <div class="spl-btns"><button type="button" class="spl-btn spl-add">＋ Add Knot</button><button type="button" class="spl-btn spl-refresh">↻ Refresh mesh</button><button type="button" class="spl-btn spl-reverse">⇄ Reverse direction</button></div>
  <details class="spl-section" open><summary>Road · Trigger · Junction</summary>

    <div class="spl-btns"><button type="button" class="spl-btn spl-create-2d-path">＋ Add 2D Path</button><button type="button" class="spl-btn spl-create-deform">＋ Add Mesh Deform</button></div>
    <div class="spl-btns"><button type="button" class="spl-btn spl-create-positioner">＋ Positioner</button><button type="button" class="spl-btn spl-create-projector">＋ Projector</button><button type="button" class="spl-btn spl-create-length">＋ Length Monitor</button></div>
    <div class="spl-btns"><button type="button" class="spl-btn spl-create-modifiers">＋ Modifiers</button><button type="button" class="spl-btn spl-create-noise">＋ Noise Layers</button><button type="button" class="spl-btn spl-create-objectcontroller">＋ Object Controller</button></div>
    <div class="spl-btns"><button type="button" class="spl-btn spl-create-morph">＋ Morph</button></div>
    <div class="spl-btns"><button type="button" class="spl-btn spl-create-road">＋ Add Road</button><button type="button" class="spl-btn spl-create-trigger">＋ Add Trigger</button><button type="button" class="spl-btn spl-create-junction">＋ Add Junction</button></div>
  </details>
  <details class="spl-section" open><summary>Bezier knots · chỉnh trực tiếp</summary><div class="spl-knot-list spl-knots"></div></details>
  <details class="spl-section"><summary>Import Unity Splines JSON</summary>

    <textarea class="spl-json" rows="5" spellcheck="false" placeholder='{"closed":false,"knots":[...]}'></textarea>
    <div class="spl-btns"><button type="button" class="spl-btn spl-import">Import as new spline</button></div>
  </details>
  <details class="spl-section"><summary>Cocos Splines JSON</summary>

    <textarea class="spl-native-json" rows="6" spellcheck="false" placeholder='{"format":"cocos-splines/geometry","version":1,...}'></textarea>
    <div class="spl-btns"><button type="button" class="spl-btn spl-native-json-import">Import JSON as new Spline</button><button type="button" class="spl-btn spl-native-json-export">Export selected Spline JSON</button></div>
  </details>
  <details class="spl-section"><summary>Spline Authoring JSON (V1)</summary>
    <div class="spl-info">Preserve authored Knot modes, rotations, raw tangents and direct handle Nodes. Import creates a verified new sibling; no Prefab or arbitrary component references are copied.</div>
    <textarea class="spl-native-json spl-author-json" rows="6" spellcheck="false" placeholder='{"format":"cocos-splines/authoring","version":1,...}'></textarea>
    <div class="spl-btns"><button type="button" class="spl-btn spl-author-json-import">Import Authoring JSON</button><button type="button" class="spl-btn spl-author-json-export">Export Authoring JSON</button></div>
  </details>
  <details class="spl-section"><summary>Spline Authoring Group JSON (V1–V31)</summary>
    <div class="spl-info">Select sibling splines or a group. Preserves spline-bearing hierarchy and authored geometry; unrelated children/components are not copied.</div>
    <label>Export schema <select class="spl-author-group-components"><option value="1">V1 · Geometry &amp; authoring</option><option value="2">V2 · Scalar components</option><option value="3">V3 · Typed keys / layers / zones</option><option value="4">V4 · Internal spline references</option><option value="5">V5 · Trigger / Event Track</option><option value="6">V6 · Junction Network</option><option value="7">V7 · Traffic Configuration</option><option value="8">V8 · Road / Extrude</option><option value="9">V9 · Automatic Road Sources</option><option value="10">V10 · Geometry Graph</option><option value="11">V11 · Population Graph Template</option><option value="12">V12 · Population Prefab Assets</option><option value="13">V13 · Renderer Material Assets</option><option value="14">V14 · Mesh / Profile Assets</option><option value="15">V15 · Shared Graph Assets</option><option value="16">V16 · Population Scene References</option><option value="17">V17 · Empty Population Parents</option><option value="18">V18 · BoxCollider Obstacles</option><option value="19">V19 · Primitive Collider Obstacles</option><option value="20">V20 · Surface Projection Colliders</option><option value="21">V21 · MeshCollider Assets</option><option value="22">V22 · Terrain Density Assets</option><option value="23">V23 · Material Density Assets</option><option value="24">V24 · Shared Occupancy Peers</option><option value="25">V25 · TerrainCollider Assets</option><option value="26">V26 · Renderer Noise Layers</option><option value="27">V27 · Mesh Deform</option><option value="28">V28 · Object Bender Hierarchy</option><option value="29">V29 · Length Monitor Space</option><option value="30">V30 · Length Thresholds</option><option value="31">V31 · Projection / Tracking</option><option value="32">V32 · Lane Mapping</option></select></label>
    <div class="spl-info">V15 restores shared Geometry / Population Graph JsonAssets by exact UUID and matching JSON content. Local graph text is preserved. Existing assets are required.</div>
    <div class="spl-info">V28 preserves a dedicated Object Bender hierarchy with saved readable single-submesh Mesh and explicit shared Material assets. Include its source spline in the selection; preview meshes are not exported. Native Creator validation pending.</div>
    <div class="spl-info">V29 preserves Length Monitor Local / World measurement space. Earlier component schemas accept Local only. Native save/reopen validation pending.</div>
    <div class="spl-info">V30 preserves Length Monitor hysteresis and additional thresholds. Event handlers must be empty for portable export.</div>
    <div class="spl-info">V31 preserves Projector / Positioner projection settings and internal Node bindings. Disable Editor Preview and remove serialized event handlers before export.</div>
    <textarea class="spl-native-json spl-author-group-json" rows="6" spellcheck="false" placeholder='{"format":"cocos-splines/authoring-group","version":1,...}'></textarea>
    <details class="spl-section"><summary>Cross-project Asset Mapping (optional)</summary>
      <div class="spl-info">Prepare a UUID mapping from the group JSON, edit targetUuid values, then check the destination AssetDB. Leave blank for exact UUID import. No asset files are copied.</div>
      <textarea class="spl-native-json spl-author-group-mapping" rows="5" spellcheck="false" placeholder="Optional asset mapping JSON"></textarea>
      <div class="spl-btns"><button type="button" class="spl-btn spl-author-group-check-assets">Prepare / Check Asset Mapping</button><button type="button" class="spl-btn spl-author-group-package">Export Asset Package Folder</button><button type="button" class="spl-btn spl-author-group-package-review">Verify Package / Plan Import</button><button type="button" class="spl-btn spl-author-group-package-install">Install Verified Package Assets</button></div>
      <textarea class="spl-native-json spl-author-group-package-plan" rows="6" readonly spellcheck="false" placeholder="Read-only package verification and destination collision report"></textarea>
    </details>
    <div class="spl-btns"><button type="button" class="spl-btn spl-author-group-import">Import Authoring Group JSON</button><button type="button" class="spl-btn spl-author-group-export">Export Authoring Group JSON</button></div>
  </details>
  <details class="spl-section"><summary>SVG Path · Import / Export (2D)</summary>

    <div class="spl-btns spl-batch-inputs"><label>Units per SVG pixel <input class="spl-svg-scale" type="number" min="0.000001" max="10000" step="0.1" value="1" aria-label="SVG import units per pixel"></label></div>
    <label><input class="spl-svg-viewport" type="checkbox"> Map SVG viewBox to viewport (width / height, preserveAspectRatio)</label>
    <div class="spl-info">Off: original SVG user coordinates. On: viewport coordinates before units-per-pixel scaling. Slice does not clip paths.</div>
    <textarea class="spl-svg" rows="6" spellcheck="false" placeholder='M 0 0 C 50 0 50 80 100 80 or M 10 0 A 10 10 0 0 1 0 10'></textarea>
    <div class="spl-btns"><button type="button" class="spl-btn spl-svg-import">Import SVG as new XY2D Spline</button><button type="button" class="spl-btn spl-svg-import-group">Import SVG Paths as Group</button><button type="button" class="spl-btn spl-svg-export">Export selected spline to SVG text</button><button type="button" class="spl-btn spl-svg-export-group">Export selected group to SVG text (World plane)</button></div>
  </details><div class="spl-status" role="status"></div>
</div>`;
const ownStyle=style+`
.spl-info{font-size:11px;opacity:.85;margin:9px 0}
.spl-native-json{width:100%;box-sizing:border-box;min-height:85px;background:var(--color-normal-fill-emphasis,#202c38);color:inherit;border:1px solid #4b6678;border-radius:4px;padding:7px;resize:vertical}
.spl-json{width:100%;box-sizing:border-box;min-height:70px;background:var(--color-normal-fill-emphasis,#202c38);color:inherit;border:1px solid #4b6678;border-radius:4px;padding:7px;resize:vertical}
.spl-knots{display:flex;flex-direction:column;gap:6px;min-width:0}
.spl-knot{padding:6px 7px;border:1px solid var(--color-border-normal,#415162);background:rgba(60,110,146,.07);border-radius:5px;min-width:0}
.spl-knot summary{font-size:11px;font-weight:600;cursor:pointer;user-select:none}
.spl-knot .spl-btns{margin:5px 0}.spl-knot-grid{display:grid;grid-template-columns:60px minmax(0,1fr);gap:5px;align-items:center;margin-top:7px}
.spl-knot-grid label{font-size:10px;color:var(--color-normal,#aebbc5)}
.spl-vec{display:flex;gap:3px;min-width:0}.spl-axis{display:flex;flex:1;min-width:0;align-items:center;gap:2px}
.spl-axis span{font-size:10px;color:#8cbdd4}.spl-axis input{min-width:0;width:100%;box-sizing:border-box}
.spl-knot-grid input,.spl-knot-grid select{background:var(--color-normal-fill-emphasis,#202c38);color:inherit;border:1px solid #536471;border-radius:4px;padding:4px 3px;font-size:11px}
.spl-knot-grid input:disabled{opacity:.5;cursor:not-allowed}.spl-knot-grid input:focus{outline:1px solid #6baac9}
.spl-knot .spl-btn{padding:3px 6px;font-size:10px}
.spl-mark{display:inline-flex;align-items:center;gap:4px;margin-left:7px;font-size:10px;font-weight:400;color:var(--color-normal,#aebbc5)}
.spl-mark input{margin:0;cursor:pointer}
.spl-batch-inputs{align-items:center}
.spl-batch-inputs label{display:flex;align-items:center;gap:5px;font-size:11px}
.spl-batch-inputs input,.spl-batch-inputs select{width:80px;background:var(--color-normal-fill-emphasis,#202c38);color:inherit;border:1px solid #536471;border-radius:4px;padding:4px}
.spl-surface-panel{margin-top:8px;padding-top:8px;border-top:1px solid var(--color-border-normal,#415162)}
.spl-surface-target{min-width:135px;max-width:230px}

`;
function createButton(label,action,cls=''){
    const b=document.createElement('button');b.type='button';b.className='spl-btn '+cls;b.textContent=label;b.addEventListener('click',action);return b;
}
function xyzRow(panel,root,grid,label,key,value,knotUuid,disabled=false){
    const lbl=document.createElement('label');lbl.textContent=label;grid.append(lbl);
    const wrap=document.createElement('div');wrap.className='spl-vec';
    const coords=['x','y','z'];
    for(const axis of coords){
        const unit=document.createElement('label');unit.className='spl-axis';
        const a=document.createElement('span');a.textContent=axis.toUpperCase();
        const input=document.createElement('input');input.type='number';input.step='0.01';input.value=Number(value?.[axis]||0).toFixed(3);input.setAttribute('aria-label',`${label} ${axis}`);input.dataset.axis=axis;input.disabled=disabled;
        unit.append(a,input);wrap.append(unit);
        input.addEventListener('change',async()=>{
            const next={x:Number(wrap.querySelector('input[data-axis="x"]').value),y:Number(wrap.querySelector('input[data-axis="y"]').value),z:Number(wrap.querySelector('input[data-axis="z"]').value)};
            if(Object.values(next).some(n=>!Number.isFinite(n)))return show(panel,'Tọa độ phải là số hữu hạn.',true);
            await submit(panel,knotUuid,key,next);
        });
    }
    grid.append(wrap);
}
function numberRow(panel,grid,label,key,value,knotUuid,disabled=false){
    const l=document.createElement('label');l.textContent=label;const input=document.createElement('input');input.type='number';input.step='0.01';input.min=0;input.value=String(value);input.disabled=disabled;grid.append(l,input);
    input.addEventListener('change',async()=>{const v=Number(input.value);if(!Number.isFinite(v)||v<0)return show(panel,'Tension phải ≥ 0.',true);await submit(panel,knotUuid,key,v);});
}
function modeRow(panel,grid,value,knotUuid){
    const l=document.createElement('label');l.textContent='Tangent';const select=document.createElement('select');
    ['AutoSmooth','Linear','Mirrored','Continuous','Broken'].forEach((name,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=name;select.append(option);});
    select.value=String(value);grid.append(l,select);select.addEventListener('change',()=>void submit(panel,knotUuid,'mode',Number(select.value)));
}
function checkboxRow(panel,grid,label,key,value,knotUuid){
    const l=document.createElement('label');l.textContent=label;
    const input=document.createElement('input');input.type='checkbox';input.checked=!!value;
    grid.append(l,input);
    input.addEventListener('change',()=>void submit(panel,knotUuid,key,input.checked));
}
function show(panel,msg,error=false){if(panel?.$.status){panel.$.status.className=error?'spl-error':'spl-status';panel.$.status.textContent=msg||'';}}
async function submit(panel,id,key,value){
    const r=await callEditor(panel,'set-knot-field',id,key,value);
    if(r?.ok){show(panel,'Đã cập nhật '+key+'.');if(!panel._editing)await refresh(panel);}
}
function renderKnots(panel,data){
    // Never destroy focused native numeric inputs mid-edit.
    if(panel._editing)return;
    const host=panel.$.knots;host.replaceChildren();
    const valid=new Set(data.knots.map(k=>k.uuid));
    for(const id of panel._marked)if(!valid.has(id))panel._marked.delete(id);
    if(!data.knots.length){host.textContent='Spline chưa có knot. Nhấn Add Knot.';return;}
    for(const knot of data.knots){
        const details=document.createElement('details');details.className='spl-knot';
        details.open=panel._openedKnots?.has(knot.uuid)||false;
        const summary=document.createElement('summary');summary.textContent=`${knot.index+1}. ${knot.name} `;
        const markLabel=document.createElement('label');markLabel.className='spl-mark';
        const checkbox=document.createElement('input');checkbox.type='checkbox';
        checkbox.checked=panel._marked.has(knot.uuid);
        checkbox.setAttribute('aria-label','Mark '+knot.name+' for batch editing');
        checkbox.addEventListener('click',event=>event.stopPropagation());
        checkbox.addEventListener('change',()=>{
            if(checkbox.checked)panel._marked.add(knot.uuid);
            else panel._marked.delete(knot.uuid);
        });
        markLabel.addEventListener('click',event=>event.stopPropagation());
        markLabel.append(checkbox,document.createTextNode('Mark'));
        summary.append(markLabel);details.append(summary);
        details.addEventListener('toggle',()=>{if(!panel._openedKnots)panel._openedKnots=new Set();if(details.open)panel._openedKnots.add(knot.uuid);else panel._openedKnots.delete(knot.uuid);});
        const buttons=document.createElement('div');buttons.className='spl-btns';
        buttons.append(createButton('◎ Select',()=>void callEditor(panel,'select-knot-id',knot.uuid)));
        const canSplit=data.closed||knot.index<data.knots.length-1;
        const splitButton=createButton('⊕ Split after',async()=>{
            const result=await callEditor(panel,'split-after-knot',knot.uuid);
            if(result?.ok){show(panel,'Đã chia đoạn Bezier không đổi hình dáng.');await refresh(panel);}
        });
        splitButton.disabled=!canSplit;
        splitButton.title=canSplit?'Split cubic Bezier tại giữa đoạn sau knot, giữ nguyên curve.':'Knot cuối của spline mở không có segment sau.';
        buttons.append(splitButton);
        const moveUp=createButton('↑',async()=>{const r=await callEditor(panel,'move-knot-id',knot.uuid,'up');if(r?.ok)await refresh(panel);});
        moveUp.disabled=knot.index===0;moveUp.title='Đưa knot lên trước trong Hierarchy';buttons.append(moveUp);
        const moveDown=createButton('↓',async()=>{const r=await callEditor(panel,'move-knot-id',knot.uuid,'down');if(r?.ok)await refresh(panel);});
        moveDown.disabled=knot.index===data.knots.length-1;moveDown.title='Đưa knot xuống sau trong Hierarchy';buttons.append(moveDown);
        buttons.append(createButton('− Delete',async()=>{
            if(data.knots.length<=2)return show(panel,'Cần ít nhất hai knot.',true);
            if(typeof confirm==='function'&&!confirm(`Xóa ${knot.name}?`))return;
            const result=await callEditor(panel,'delete-knot-id',knot.uuid);
            if(result?.ok)await refresh(panel);
        },'spl-danger'));
        details.append(buttons);
        const grid=document.createElement('div');grid.className='spl-knot-grid';
        xyzRow(panel,details,grid,'Position','position',knot.position,knot.uuid);
        modeRow(panel,grid,knot.mode,knot.uuid);
        checkboxRow(panel,grid,'Knot Local','tangentsInKnotSpace',knot.tangentsInKnotSpace,knot.uuid);
        if(knot.hasHandles)checkboxRow(panel,grid,'Edit Handles','editTangentHandles',knot.editTangentHandles,knot.uuid);
        numberRow(panel,grid,'Tension','tension',knot.tension,knot.uuid,knot.mode!==0);
        xyzRow(panel,details,grid,'Tangent In','tangentIn',knot.tangentIn,knot.uuid,knot.mode!==4);
        xyzRow(panel,details,grid,'Tangent Out','tangentOut',knot.tangentOut,knot.uuid,knot.mode===0||knot.mode===1);
        details.append(grid);host.append(details);
    }
}
async function refresh(panel){
    if(panel._closed)return;
    const token=panel._requestToken=(panel._requestToken||0)+1;
    try{
        const s=await Editor.Message.request(NAME,'get-spline');
        if(panel._closed||token!==panel._requestToken)return;
        if(!s||!s.found){panel._splineData=null;panel.$.info.textContent=s?.message||s?.error||'Chọn một SplineContainer';panel.$.knots.textContent='';return;}
        if(panel._surfaceRoot!==s.rootUuid){panel._surfaceRoot=null;
            panel.$.surfaceTarget.replaceChildren();const option=document.createElement('option');
            option.value='';option.textContent='Click Refresh meshes';panel.$.surfaceTarget.append(option);}
        panel._splineData=s;
        panel.$.info.textContent=`${s.knots.length} knots · ${s.segments} curves · ${Number(s.length).toFixed(2)} units`;
        const hiddenAxis=s.dimension===1?'z':s.dimension===2?'y':null;
        const space=panel.$.coordinateSpace;
        for(const option of space.options)option.disabled=option.value==='world'&&s.dimension!==0;
        if(s.dimension!==0&&space.value==='world')space.value='local';
        panel.$.surfaceSnap.disabled=s.dimension!==0;
        panel.$.distributeArc.disabled=s.knots.length<3;
        panel.$.resampleButton.disabled=s.knots.length<2;
        for(const axis of ['x','y','z']){
            const entry=panel.$['move'+axis.toUpperCase()];
            entry.disabled=axis===hiddenAxis;
            if(entry.disabled)entry.value='0';
        }
        const axis=panel.$.alignAxis;
        for(const option of axis.options)option.disabled=option.value===hiddenAxis;
        if(axis.value===hiddenAxis)axis.value='x';
        renderKnots(panel,s);
    }catch(e){if(!panel._closed&&token===panel._requestToken)show(panel,String(e?.message||e),true);}
}
module.exports={
    template,style:ownStyle,$,
    ready(){
        this._closed=false;this._openedKnots=new Set();this._marked=new Set();this._editing=false;this._splineData=null;this._surfaceRoot=null;
        // Only native input widgets should block a list redraw; buttons such as
        // Select/Split still need the list to refresh immediately after clicking.
        const isInput=el=>el&&typeof el.matches==='function'&&el.matches('input,select,textarea');
        this.$.knots.addEventListener('focusin',e=>{if(isInput(e.target))this._editing=true;});
        this.$.knots.addEventListener('focusout',e=>{
            if(isInput(e.target)){this._editing=false;void refresh(this);}
        });
        for(const [key,msg] of [['modifiers','create-modifiers'],['noise','create-noise-layers'],['objectController','create-object-controller'],
            ['morph','create-morph']]){
            this.$[key].addEventListener('click',()=>void callEditor(this,msg));
        }
        this.$.path2d.addEventListener('click' ,async()=>{const r=await callEditor(this,'create-2d-path');if(r?.ok)show(this,'Đã thêm 2D Path dưới spline (yêu cầu Canvas).');});
        this.$.deform.addEventListener('click',async()=>{const r=await callEditor(this,'create-mesh-deform');if(r?.ok)show(this,'Đã thêm Mesh Deform. Kéo imported Mesh vào Source Mesh.');});
        this.$.road.addEventListener('click',async()=>{const r=await callEditor(this,'create-road');if(r?.ok)show(this,'Đã thêm Road vào spline. Chọn node Road để chỉnh mặt đường.');});
        this.$.trigger.addEventListener('click',async()=>{const r=await callEditor(this,'create-trigger');if(r?.ok)show(this,'Trigger được tạo. Chọn node Trigger để cài progress và event.');});
        this.$.junction.addEventListener('click',async()=>{const r=await callEditor(this,'create-junction');if(r?.ok)show(this,'Junction được tạo. Chọn node Junction để liên kết các spline.');});
        this.$.positioner.addEventListener('click',async()=>{const r=await callEditor(this,'create-positioner');if(r?.ok)show(this,'Đã thêm Spline Positioner.');});
        this.$.projector.addEventListener('click',async()=>{const r=await callEditor(this,'create-projector');if(r?.ok)show(this,'Đã thêm Spline Projector.');});
        this.$.length.addEventListener('click',async()=>{const r=await callEditor(this,'create-length-monitor');if(r?.ok)show(this,'Đã thêm Spline Length Monitor.');});
        const chosen=()=>Array.from(this._marked);
        const batch=async(message,...args)=>{
            if(!chosen().length){show(this,'Mark at least one Knot in the list.',true);return;}
            const result=await callEditor(this,message,chosen(),...args);
            if(result?.ok){show(this,result.message||'Updated.');await refresh(this);}
        };
        this.$.markAll.addEventListener('click',()=>{
            if(!this._splineData)return;
            this._marked=new Set(this._splineData.knots.map(k=>k.uuid));
            renderKnots(this,this._splineData);
        });
        this.$.markNone.addEventListener('click',()=>{
            this._marked.clear();
            if(this._splineData)renderKnots(this,this._splineData);
        });
        this.$.selectMarked.addEventListener('click',()=>void batch('select-knot-ids'));
        const space=()=>this.$.coordinateSpace.value;
        this.$.snapMarked.addEventListener('click',()=>{
            const step=Number(this.$.gridStep.value);
            if(!Number.isFinite(step)||step<=0||step>1e6)return show(this,'Grid step must be > 0 and <= 1000000.',true);
            void batch('snap-selected-knots',step,space());
        });
        this.$.alignMarked.addEventListener('click',()=>void batch('align-selected-knots',this.$.alignAxis.value,space()));
        this.$.distributeMarked.addEventListener('click',()=>{
            if(chosen().length<3)return show(this,'Mark at least three Knots to distribute.',true);
            void batch('distribute-selected-knots',this.$.alignAxis.value,space());
        });
        let priorErrorMode=this.$.resampleErrorMode.value,wasAdaptive=false;
        this.$.resampleMode.addEventListener('change',()=>{
            const count=this.$.resampleMode.value==='count';
            const simplify=this.$.resampleMode.value==='simplify';
            const adaptive=this.$.resampleMode.value==='adaptive';
            if(adaptive&&!wasAdaptive)priorErrorMode=this.$.resampleErrorMode.value;
            if(adaptive)this.$.resampleErrorMode.value='continuous';
            else if(wasAdaptive)this.$.resampleErrorMode.value=priorErrorMode;
            wasAdaptive=adaptive;
            this.$.resampleErrorMode.disabled=adaptive;
            this.$.resampleCornerRow.hidden=!adaptive;
            this.$.resampleTargetLabel.textContent=adaptive?'Max Knots':'Target';
            this.$.resampleTarget.disabled=simplify;
            this.$.resampleTarget.min=count||adaptive?'2':'0.0001';
            this.$.resampleTarget.max=count||adaptive?'128':'1000000';
            this.$.resampleTarget.step=count||adaptive?'1':'0.25';
            this.$.resampleTarget.value=adaptive?'128':count?'12':'1';
        });
        this.$.resampleButton.addEventListener('click',async()=>{
            if(!this._splineData?.found)return show(this,'Select a SplineContainer first.',true);
            const mode=this.$.resampleMode.value;
            const target=Number(this.$.resampleTarget.value);
            const tolerance=Number(this.$.resampleTolerance.value);
            if(mode!=='simplify'&&(!Number.isFinite(target)||target<=0||((mode==='count'||mode==='adaptive')&&!Number.isInteger(target))))
                return show(this,'Enter a positive target (integer Knot count).',true);
            if(mode==='adaptive'&&(target<2||target>128))return show(this,'Max Knots must be 2–128 (3–128 for closed).',true);
            if(!Number.isFinite(tolerance)||tolerance<0.0001||tolerance>10000)
                return show(this,'Maximum deviation must be 0.0001–10000.',true);
            const cornerAngle=Number(this.$.resampleCorner.value);
            if(mode==='adaptive'&&(!this.$.resampleCorner.value.trim()||!Number.isFinite(cornerAngle)||cornerAngle<0||cornerAngle>180))
                return show(this,'Corner Angle must be 0–180 degrees.',true);
            const result=await callEditor(this,'resample-selected-spline',mode,target,tolerance,
                this.$.resampleSpace.value,mode==='adaptive'?'continuous':this.$.resampleErrorMode.value,cornerAngle);
            if(result?.ok){
                show(this,result.message||'Created a separate spline.');
                await refresh(this);
            }
        });
        this.$.distributeArc.addEventListener('click',()=>{
            if(chosen().length<3)return show(this,'Mark at least three consecutive Knots.',true);
            void batch('distribute-selected-knots-by-arc',this.$.arcMetric.value);
        });
        this.$.moveMarked.addEventListener('click',()=>{
            const delta={x:Number(this.$.moveX.value),y:Number(this.$.moveY.value),z:Number(this.$.moveZ.value)};
            if(Object.values(delta).some(n=>!Number.isFinite(n)||Math.abs(n)>1e6))
                return show(this,'Move delta must contain finite values within ±1000000.',true);
            void batch('move-selected-knots',delta,space());
        });
        const updateSurfaces=async()=>{
            if(!this._splineData?.rootUuid)return show(this,'Select the SplineContainer first.',true);
            const rootUuid=this._splineData.rootUuid;
            const result=await callEditor(this,'list-surface-targets');
            if(this._closed||this._splineData?.rootUuid!==rootUuid)return;
            if(!result?.ok)return;
            const selector=this.$.surfaceTarget,previous=selector.value;
            selector.replaceChildren();
            const none=document.createElement('option');
            none.value='';none.textContent='Choose a target mesh…';selector.append(none);
            for(const target of result.targets||[]){
                const item=document.createElement('option');
                item.value=target.kind+':'+target.uuid;
                item.textContent=target.name+' ('+target.kind+') ['+target.uuid.slice(0,8)+']';
                selector.append(item);
            }
            if(Array.from(selector.options).some(item=>item.value===previous))selector.value=previous;
            this._surfaceRoot=rootUuid;
            syncNormalOptions();
            show(this,'Found '+(result.targets?.length||0)+' readable mesh surface(s).');
        };
        const syncNormalOptions=()=>{
            const selected=this.$.surfaceTarget.value;
            const collider=selected.startsWith('collider:');
            const canSmooth=this.$.surfaceAlignNormal.checked&&!collider;
            if(collider)this.$.surfaceSmoothNormal.checked=false;
            this.$.surfaceSmoothNormal.disabled=!canSmooth;
            this.$.surfaceCreaseAngle.disabled=!canSmooth||!this.$.surfaceSmoothNormal.checked;
            this.$.surfaceWeldSeams.disabled=!canSmooth||!this.$.surfaceSmoothNormal.checked;
        };
        this.$.surfaceTarget.addEventListener('change',syncNormalOptions);
        this.$.surfaceAlignNormal.addEventListener('change',syncNormalOptions);
        this.$.surfaceSmoothNormal.addEventListener('change',syncNormalOptions);
        syncNormalOptions();
        this.$.surfaceRefresh.addEventListener('click',()=>void updateSurfaces());
        this.$.surfaceSnap.addEventListener('click',()=>{
            const value=this.$.surfaceTarget.value;
            const colon=value.indexOf(':');
            const kind=value.slice(0,colon),target=value.slice(colon+1);
            const height=Number(this.$.surfaceHeight.value);
            const maxDrop=Number(this.$.surfaceDrop.value);
            if(!target||!['mesh','collider'].includes(kind))
                return show(this,'Choose a MeshRenderer or Collider target.',true);
            if(!Number.isFinite(height)||height<0||height>1e6||
               !Number.isFinite(maxDrop)||maxDrop<=0||maxDrop>1e6)
                return show(this,'Start above >= 0 and cast depth > 0; both <= 1000000.',true);
            const creaseAngle=Number(this.$.surfaceCreaseAngle.value);
            if(this.$.surfaceAlignNormal.checked&&this.$.surfaceSmoothNormal.checked &&
               (!Number.isFinite(creaseAngle)||creaseAngle<0||creaseAngle>89))
                return show(this,'Crease angle must be a finite number from 0 to 89 degrees.',true);
            void batch('snap-selected-to-surface',target,height,maxDrop,
                this.$.surfaceAlignNormal.checked,
                this.$.surfaceAlignNormal.checked&&this.$.surfaceSmoothNormal.checked,
                creaseAngle,kind,this.$.surfaceWeldSeams.checked);
        });
        this.$.add.addEventListener('click',async()=>{const r=await callEditor(this,'add-knot');if(r?.ok)await refresh(this);});
        this.$.refresh.addEventListener('click',async()=>{const r=await callEditor(this,'refresh-preview');if(r?.ok){show(this,'Mesh đã cập nhật.');await refresh(this);}});
        this.$.reverse.addEventListener('click',async()=>{const r=await callEditor(this,'reverse-direction');if(r?.ok)await refresh(this);});
        this.$.import.addEventListener('click',async()=>{const r=await callEditor(this,'import-json',this.$.json.value);if(r?.ok){show(this,`Imported ${r.knots} knots.`);await refresh(this);}});
        this.$.nativeJsonImport.addEventListener('click',async()=>{
            const r=await callEditor(this,'import-spline-json',this.$.nativeJson.value);
            if(r?.ok){show(this,'Imported '+r.knots+' JSON Knots into a new sibling Spline.');
                await refresh(this);}
        });
        this.$.nativeJsonExport.addEventListener('click',async()=>{
            const r=await callEditor(this,'export-spline-json');
            if(r?.ok){
                this.$.nativeJson.value=r.json;
                this.$.nativeJson.focus();
                this.$.nativeJson.select();
                show(this,'Exported '+r.knots+' Knots. JSON text selected for copying.');
            }
        });
        this.$.authorJsonImport?.addEventListener('click',async()=>{
            const r=await callEditor(this,'import-spline-authoring-json',this.$.authorJson.value);
            if(r?.ok){show(this,'Imported '+r.knots+' authored Knots; geometry readback verified.');await refresh(this);}
        });
        this.$.authorJsonExport?.addEventListener('click',async()=>{
            const r=await callEditor(this,'export-spline-authoring-json');
            if(r?.ok){this.$.authorJson.value=r.json;this.$.authorJson.focus();this.$.authorJson.select();
                show(this,'Exported '+r.knots+' authored Knots. JSON text selected.');}
        });
        this.$.authorGroupPackageInstall?.addEventListener('click',async()=>{
            if(this._authorGroupAssetBusy)return;
            this._authorGroupAssetBusy=true;
            try{
                const source=this.$.authorGroupJson.value,mapping=this.$.authorGroupMapping.value;
                this.$.authorGroupPackagePlan.value='';
                const r=await callEditor(this,'install-spline-authoring-asset-package');
                if(r?.packageDiagnostic)this.$.authorGroupPackagePlan.value=JSON.stringify(r.packageDiagnostic,null,2);
                if(r?.ok){
                    this.$.authorGroupPackagePlan.value=JSON.stringify(r.plan,null,2);
                    // Never replace a draft edited during the native dialog.
                    if(this.$.authorGroupJson.value===source&&this.$.authorGroupMapping.value===mapping){
                        this.$.authorGroupJson.value=r.authoring;this.$.authorGroupMapping.value=r.mapping;
                    }
                    show(this,'Installed '+r.installed+' assets; reused '+r.reused+'. Partial dependency coverage. Import Authoring Group JSON separately.');
                }
            }finally{this._authorGroupAssetBusy=false;}
        });
        this.$.authorGroupPackageReview?.addEventListener('click',async()=>{
            if(this._authorGroupAssetBusy)return;
            this._authorGroupAssetBusy=true;
            try{
                this.$.authorGroupPackagePlan.value='';
                const r=await callEditor(this,'inspect-spline-authoring-asset-package');
                if(r?.ok){
                    this.$.authorGroupPackagePlan.value=JSON.stringify(r.plan,null,2);
                    const c=r.plan.counts,missing=r.plan.dependencies.filter(d=>d.status==='missing').length,metadata=r.plan.items.filter(item=>item.metadataDiagnostic).length;
                    show(this,'Verified package: '+c.new+' new, '+c.reuse+' reusable, '+c.conflict+' conflicts, '+missing+' missing dependencies; '+metadata+' metadata diagnostics. Partial coverage. No files installed.',c.conflict>0||missing>0);
                }
            }finally{this._authorGroupAssetBusy=false;}
        });
        this.$.authorGroupPackage?.addEventListener('click',async()=>{
            if(this._authorGroupAssetBusy)return;
            this._authorGroupAssetBusy=true;
            try{
                const r=await callEditor(this,'export-spline-authoring-asset-package',this.$.authorGroupJson.value);
                if(r?.ok)show(this,'Exported '+r.files+' source assets + metadata to '+r.folder+'. Partial dependency coverage; '+r.unresolved+' unresolved, '+r.warnings+' warnings. Review manifest.json.');
            }finally{this._authorGroupAssetBusy=false;}
        });
        this.$.authorGroupCheckAssets?.addEventListener('click',async()=>{
            if(this._authorGroupAssetBusy)return;
            this._authorGroupAssetBusy=true;
            try{
                const source=this.$.authorGroupJson.value,mapping=this.$.authorGroupMapping.value;
                const r=await callEditor(this,'inspect-spline-authoring-group-assets',source,mapping.trim());
                if(r?.ok){
                    if(source!==this.$.authorGroupJson.value||mapping!==this.$.authorGroupMapping.value)return show(this,'Group or mapping changed; check again.',true);
                    this.$.authorGroupMapping.value=r.mapping;
                    const missing=r.assets.filter(a=>a.status!=='ok');
                    show(this,missing.length?missing.length+' missing/wrong-type asset(s): '+missing.slice(0,3).map(a=>a.type+' '+a.uuid).join('; '):
                        'AssetDB ready: '+r.assets.length+' asset(s), '+r.changed+' remapped. Shared graph content checked during import.',missing.length>0);
                }
            }finally{this._authorGroupAssetBusy=false;}
        });
        this.$.authorGroupImport?.addEventListener('click',async()=>{
            const r=await callEditor(this,'import-spline-authoring-group-json',this.$.authorGroupJson.value,this.$.authorGroupMapping?.value.trim()||'');
            if(r?.ok){show(this,'Imported '+r.splines+' splines / '+r.knots+' Knots; group readback verified. '+(r.mappedAssets||0)+' asset UUID(s) remapped.');await refresh(this);}
        });
        this.$.authorGroupExport?.addEventListener('click',async()=>{
            const schema=Number(this.$.authorGroupComponents?.value??1);
            if(!Number.isInteger(schema)||schema<1||schema>32)throw Error('Invalid authoring schema.');
            const r=await callEditor(this,'export-spline-authoring-group-json',schema>=3?schema:schema===2);
            if(r?.ok){this.$.authorGroupJson.value=r.json;this.$.authorGroupJson.focus();this.$.authorGroupJson.select();show(this,'Exported '+r.splines+' authored splines.');}
        });
        this.$.svgImport.addEventListener('click',async()=>{
            const scale=Number(this.$.svgScale.value);
            if(!Number.isFinite(scale)||scale<=0||scale>10000)
                return show(this,'SVG units per pixel must be > 0 and <= 10000.',true);
            const r=await callEditor(this,'import-svg',this.$.svg.value,scale,this.$.svgViewport?.checked===true);
            if(r?.ok){show(this,'Imported '+r.knots+' SVG knots into a new XY2D spline.');await refresh(this);}
        });
        this.$.svgImportGroup?.addEventListener('click',async()=>{
            const scale=Number(this.$.svgScale.value);
            if(!Number.isFinite(scale)||scale<=0||scale>10000)
                return show(this,'SVG units per pixel must be > 0 and <= 10000.',true);
            if(this._svgGroupBusy)return;
            this._svgGroupBusy=true;
            try{
                const r=await callEditor(this,'import-svg-group',this.$.svg.value,scale,this.$.svgViewport?.checked===true);
                if(r?.ok){show(this,'Imported '+r.paths+' splines from '+(r.sourcePaths??r.paths)+' SVG paths / '+r.knots+' knots into a new group.');await refresh(this);}
            }finally{this._svgGroupBusy=false;}
        });
        this.$.svgExport.addEventListener('click',async()=>{
            const r=await callEditor(this,'export-svg');
            if(r?.ok){this.$.svg.value=r.svg;this.$.svg.focus();this.$.svg.select();
                show(this,'Exported '+r.knots+' knots. SVG text selected for copying.');}
        });
        this.$.svgExportGroup?.addEventListener('click',async()=>{
            const r=await callEditor(this,'export-svg-group');
            if(r?.ok){this.$.svg.value=r.svg;this.$.svg.focus();this.$.svg.select();
                show(this,'Exported '+r.paths+' splines / '+r.knots+' knots in World '+(r.dimension===1?'XY':'XZ')+'; plane offset '+r.planeOffset+' omitted. SVG text selected.');}
        });
        void refresh(this).then(()=>updateSurfaces());
    },
    update(dump){
        for(const field of fields){const p=dump?.value?.[field],widget=this.$['p_'+field];if(p&&widget?.render)widget.render(p);}
        void refresh(this);
    },
    close(){this._closed=true;this._marked?.clear();this._splineData=null;this._surfaceRoot=null;this._requestToken=(this._requestToken||0)+1;},
};
