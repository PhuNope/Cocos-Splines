'use strict';
/** Phase 4.2a Inspector node canvas. All saved data passes through Cocos
 * Creator 3.8 ui-prop.dump/change-dump, preserving native Undo/Prefab overrides.
 */
const base=require('./common').makeInspector('geometryGraph');
const graph=require('../../SplineGeometryGraphVisualModel');
const conflict=require('../../SplineGeometryGraphConflict');
const {formatGeometryGraphProfile,formatRollLodProfile}=require('../../SplineGeometryGraphProfileReport');
const authored=require('../../SplineGeometryProfileEditor');
const library=require('../../SplineGeometryProfileLibrary');
const template=base.template+[
 '<details class="spl-section spl-vg-panel" open>',
 '<summary>Visual Geometry Graph</summary>',
 '<div class="spl-vg-toolbar spl-vg-asset-toolbar">',
 '<button type="button" class="spl-btn spl-vg-export">Export JSON…</button>',
 '<select class="spl-vg-bake-format" aria-label="Bake file format"><option value="gltf">glTF</option><option value="glb">GLB</option></select>',
 '<label title="Compact identical position/normal/UV tuples; keep all triangles"><input type="checkbox" class="spl-vg-bake-optimize"> Optimize vertices</label>',
 '<button type="button" class="spl-btn spl-vg-bake">Bake Mesh…</button>',
 '<select class="spl-vg-chunk-budget" aria-label="Maximum triangles per baked chunk" title="Maximum triangles per baked chunk"><option value="256">256 tris</option><option value="1024">1024 tris</option><option value="4096" selected>4096 tris</option><option value="8192">8192 tris</option></select>',
 '<button type="button" class="spl-btn spl-vg-bake-chunks">Bake Chunks…</button>',
 '<button type="button" class="spl-btn spl-vg-import">Import JSON → Local…</button>',
 '<button type="button" class="spl-btn spl-vg-copy-local">Copy Asset to Local</button>',
 '<button type="button" class="spl-btn spl-vg-refresh">Refresh Asset View</button>',
 '</div>',
 '<details class="spl-section" open><summary>Bake Texture · UV0</summary>',
 '<div class="spl-vg-toolbar">',
 '<label>Output <select class="spl-vg-texture-output" aria-label="Texture output"></select></label>',
 '<label>Mode <select class="spl-vg-texture-mode"><option value="materialId">Material ID</option><option value="localNormal">Local Normal</option><option value="constantAlbedo">Constant Albedo</option><option value="texturedAlbedo">Textured Albedo (Experimental)</option><option value="constantOrm">Constant ORM (Experimental)</option><option value="sampledOrm">Sampled ORM (Experimental)</option><option value="emissive">Emissive (Experimental)</option><option value="vertexNormal">Normal Map (Experimental)</option><option value="gltfNormal">Normal Map for glTF/GLB (Experimental)</option><option value="pbrAtlas">PBR Atlas Set (Experimental, ≤1024)</option><option value="pbrAtlasMaterial">PBR Atlas + Creator Material (Experimental, ≤1024)</option><option value="pbrAtlasAssign">PBR Atlas + Assign Material (Experimental, ≤1024)</option><option value="pbrGltfAtlas">PBR Atlas Set for glTF/GLB (Experimental, ≤1024)</option><option value="pbrGlb">GLB + Embedded PBR (Experimental, ≤1024)</option><option value="pbrGlbAll">GLB + All Rendered PBR Outputs (ignores Output selector, ≤1024)</option></select></label>',
 '<label>Resolution <select class="spl-vg-texture-size">'+[64,128,256,512,1024,2048].map(n=>'<option value="'+n+'" '+(n===256?'selected':'')+'>'+n+' px</option>').join('')+'</select></label>',
 '<label>Gutter <select class="spl-vg-texture-gutter">'+[0,1,2,4,8,16,32].map(n=>'<option value="'+n+'" '+(n===4?'selected':'')+'>'+n+' px</option>').join('')+'</select></label>',
 '<label>PBR GLB LOD <select class="spl-vg-pbr-lod" aria-label="PBR GLB export LOD"><option value="0">LOD0 (full)</option><option value="1">LOD1 (half samples)</option><option value="2">LOD2 (quarter samples)</option><option value="all">All LODs (3 GLBs)</option></select></label>',
 '<label>PBR GLB chunks <select class="spl-vg-pbr-chunks" aria-label="PBR GLB maximum triangles per chunk"><option value="0">Off</option><option value="256">256 tris</option><option value="1024">1024 tris</option><option value="4096">4096 tris</option><option value="8192">8192 tris</option></select></label>',
 '<label><input type="checkbox" class="spl-vg-pbr-optimize"> PBR GLB lossless optimize</label>',
 '<button type="button" class="spl-btn spl-vg-pbr-validate">Validate PBR Export (CPU dry-run)…</button>',
 '<button type="button" class="spl-btn spl-vg-texture-bake">Bake Texture…</button>',
 '<button type="button" class="spl-btn spl-vg-pbr-original">Restore Original Materials…</button>',
 '<button type="button" class="spl-btn spl-vg-pbr-baked">Use Baked Materials…</button>',
 '<button type="button" class="spl-btn spl-vg-pbr-forget">Forget Material Record…</button>',
 '<button type="button" class="spl-btn spl-vg-pbr-history-refresh">Refresh Material History</button>',
 '</div><pre class="spl-vg-pbr-validation" style="white-space:pre-wrap;overflow-wrap:anywhere" role="status"></pre><pre class="spl-vg-pbr-history" style="white-space:pre-wrap;overflow-wrap:anywhere" role="status"></pre><div class="spl-vg-texture-status" role="status"></div></details>',
 '<div class="spl-vg-toolbar spl-vg-shared-toolbar">',
 '<button type="button" class="spl-btn spl-vg-edit-shared">Edit Shared Asset…</button>',
 '<button type="button" class="spl-btn spl-vg-save-shared">Save Shared JSON…</button>',
 '<button type="button" class="spl-btn spl-vg-discard-shared">Discard Draft</button>',
 '<button type="button" class="spl-btn spl-vg-review-shared">Compare with Source</button>',
 '<button type="button" class="spl-btn spl-vg-rebase-shared">Rebase Safe Changes</button>',
 '</div>',
 '<div class="spl-vg-source-mode" role="status">Local graph JSON</div>',
 '<details class="spl-section spl-vg-order-section" open>',
 '<summary>Output materials</summary>',
 '<div class="spl-vg-order-list" role="group" aria-label="Output material slot order"></div>',
 '<button type="button" class="spl-btn spl-vg-order-reset">Reset alphabetical order</button>',
 '</details>',
 '<details class="spl-section spl-profile-editor" open>',
 '<summary>Authored Profile Editor</summary>',
 '<div class="spl-vg-toolbar">',
 '<label>Profile Slot <select class="spl-profile-slot"><option value="0">A</option><option value="1">B</option><option value="2">C</option></select></label>',
 '<button type="button" class="spl-btn spl-profile-open">Edit Profile Asset…</button>',
 '<button type="button" class="spl-btn spl-profile-save">Save Profile JSON…</button>',
 '<button type="button" class="spl-btn spl-profile-discard">Discard Profile Draft</button>',
 '<button type="button" class="spl-btn spl-profile-undo">Undo Draft</button>',
 '<button type="button" class="spl-btn spl-profile-redo">Redo Draft</button>',
 '<label>Drag Snap <select class="spl-profile-snap"><option value="0">Free</option><option value="0.01">0.01</option><option value="0.05">0.05</option><option value="0.1">0.10</option></select></label>',
 '</div>',
 '<div class="spl-vg-toolbar spl-profile-library">',
 '<label>Profile Library <select class="spl-profile-preset">'+
  library.PRESETS.map(p=>'<option value="'+p.id+'">'+p.label+'</option>').join('')+
  '</select></label>',
 '<button type="button" class="spl-btn spl-profile-apply-preset">Load Preset into Draft</button>',
 '<button type="button" class="spl-btn spl-profile-create-preset">Create Preset JSON…</button>',
 '<button type="button" class="spl-btn spl-profile-export-draft">Export Draft As New JSON…</button>',
 '</div>',
 '<div class="spl-profile-status" role="status" aria-live="polite"></div>',
 '<div class="spl-profile-canvas"></div>',
 '</details>',
 '<div class="spl-vg-conflict" role="status" aria-live="polite"></div>',
 '<div class="spl-vg-toolbar">',
 '<button type="button" class="spl-btn spl-vg-add-offset">＋ Offset</button>',
 '<button type="button" class="spl-btn spl-vg-add-width">＋ Width</button>',
 '<button type="button" class="spl-btn spl-vg-add-transform">＋ Transform</button>',
 '<button type="button" class="spl-btn spl-vg-add-noise">＋ Noise</button>',
 '<button type="button" class="spl-btn spl-vg-add-reverse">＋ Reverse</button>',
 '<button type="button" class="spl-btn spl-vg-add-clip">＋ Clip</button>',
 '<button type="button" class="spl-btn spl-vg-add-resample">＋ Resample</button>',
 '<button type="button" class="spl-btn spl-vg-add-merge-path">＋ Merge Path</button>',
 '<button type="button" class="spl-btn spl-vg-add-merge-mesh">＋ Merge Mesh</button>',
 '<button type="button" class="spl-btn spl-vg-add-conform">＋ Conform</button>',
 '<button type="button" class="spl-btn spl-vg-switch-generator">Switch to Tube</button>',
 '<button type="button" class="spl-btn spl-vg-use-extrude">Use Extrude Profile</button>',
 '<button type="button" class="spl-btn spl-vg-use-deform">Use Mesh Deform</button>',
 '<button type="button" class="spl-btn spl-vg-attach-mesh">＋ Mesh Asset Input</button>',
 '<button type="button" class="spl-btn spl-vg-detach-mesh">✕ Mesh Asset Input</button>',
 '<button type="button" class="spl-btn spl-vg-add-output">＋ Output Branch</button>',
 '<button type="button" class="spl-btn spl-vg-duplicate-branch" title="Copy processing nodes, share source slots">Duplicate Branch</button>',
 '<button type="button" class="spl-btn spl-vg-add-spline-output">＋ Spline Output</button>',
 '<button type="button" class="spl-btn spl-vg-default-output">Set Default Output</button>',
 '<button type="button" class="spl-btn spl-vg-remove-output">✕ Remove Output</button>',
 '<button type="button" class="spl-btn spl-vg-remove">✕ Remove</button>',
 '<button type="button" class="spl-btn spl-vg-auto-layout">⇱ Auto Layout</button>',
 '<select class="spl-vg-jump" aria-label="Find graph node"><option value="">Find node…</option></select>',
 '<select class="spl-vg-focus-mode" aria-label="Highlight graph dependencies"><option value="all">All nodes</option><option value="upstream">Upstream</option><option value="downstream">Downstream</option><option value="dependencies">Dependencies</option><option value="output">Output branch</option></select>',
 '<button type="button" class="spl-btn spl-vg-focus-center" disabled>Center focus</button>',
 '<button type="button" class="spl-btn spl-vg-zoom-out" aria-label="Zoom out" disabled>−</button>',
 '<button type="button" class="spl-btn spl-vg-zoom-reset" aria-label="Reset zoom" disabled>100%</button>',
 '<button type="button" class="spl-btn spl-vg-zoom-in" aria-label="Zoom in" disabled>＋</button>',
 '<button type="button" class="spl-btn spl-vg-fit-graph" disabled>Fit graph</button>',
 '<button type="button" class="spl-btn spl-vg-fit-focus" disabled>Fit focus</button>',
 '<button type="button" class="spl-btn spl-vg-select-all" disabled>Select all</button>',
 '<button type="button" class="spl-btn spl-vg-clear-group" disabled>Clear group</button>',
 '<select class="spl-vg-arrange-mode" aria-label="Arrange selected nodes" disabled><option value="left">Align left</option><option value="center-x">Align center X</option><option value="right">Align right</option><option value="top">Align top</option><option value="center-y">Align center Y</option><option value="bottom">Align bottom</option><option value="distribute-x">Distribute horizontally</option><option value="distribute-y">Distribute vertically</option></select>',
 '<button type="button" class="spl-btn spl-vg-arrange" disabled>Arrange group</button>',
 '</div>',
 '<div class="spl-vg-viewport" tabindex="0" aria-label="Scrollable typed node graph">',
 '<div class="spl-vg-camera"><div class="spl-vg-stage" role="group" aria-label="Geometry graph nodes"></div></div>',
 '</div>',
 '<div class="spl-vg-minimap-label">Graph overview · click to navigate, arrow keys to pan</div>',
 '<button type="button" class="spl-vg-minimap" aria-label="Graph minimap, click to navigate or use arrow keys" disabled></button>',
 '<details class="spl-vg-branch-transfer"><summary>Branch Copy / Paste</summary>',
 '<div class="spl-vg-note">Copy selected Output branch to text, then use Ctrl+C / Ctrl+V in another graph. Slot numbers 0/1/2 = A/B/C. Asset bindings are NOT copied.</div>',
 '<button type="button" class="spl-btn spl-vg-copy-branch">Copy Branch to Text</button>',
 '<textarea class="spl-vg-branch-text" maxlength="20000" rows="5" aria-label="Portable branch JSON"></textarea>',
 '<label>Source slot mapping (source A/B/C to destination indices)<input class="spl-vg-branch-map" maxlength="256" aria-label="Source slot mapping JSON" value=\'{"spline":[0,1,2],"meshAsset":[0,1,2]}\'></label>',
 '<div class="spl-vg-toolbar"><button type="button" class="spl-btn spl-vg-preview-paste">Preview Paste</button><button type="button" class="spl-btn spl-vg-paste-branch" disabled>Paste as New Output</button></div>',
 '<div class="spl-vg-branch-status" role="status" aria-live="polite"></div></details>',
 '<div class="spl-vg-group-summary" role="status" aria-live="polite"></div>',
 '<details class="spl-vg-batch-panel"><summary>Batch Parameter Editing</summary>',
 '<div class="spl-vg-note">Select at least two compatible nodes. Set a JSON number, true/false, or null for an optional taper. Source and profile binding slots are excluded.</div>',
 '<div class="spl-vg-toolbar"><select class="spl-vg-batch-key" aria-label="Common parameter" disabled></select><input class="spl-vg-batch-value" maxlength="64" placeholder="New value" aria-label="Batch parameter value" disabled></div>',
 '<div class="spl-vg-toolbar"><button type="button" class="spl-btn spl-vg-batch-preview" disabled>Preview Batch</button><button type="button" class="spl-btn spl-vg-batch-apply" disabled>Apply Batch</button></div>',
 '<div class="spl-vg-batch-status" role="status" aria-live="polite"></div></details>',
 '<details class="spl-vg-batch-remove-panel"><summary>Batch Node Removal</summary>',
 '<div class="spl-vg-note">Remove selected path modifiers or merge nodes. Repair through primary inputs; unreachable secondary branches are listed in preview. Outputs, generators and source nodes cannot be directly selected for removal.</div>',
 '<div class="spl-vg-toolbar"><button type="button" class="spl-btn spl-vg-remove-preview" disabled>Preview Removal</button><button type="button" class="spl-btn spl-vg-remove-apply" disabled>Remove Selected Nodes</button></div>',
 '<div class="spl-vg-remove-status" role="status" aria-live="polite"></div></details>',
 '<div class="spl-vg-focus-summary" role="status" aria-live="polite"></div>',
 '<div class="spl-vg-layout-diagnostics" role="status" aria-live="polite"></div>',
 '<div class="spl-vg-properties" aria-live="polite">Select a node to edit its parameters.</div>',
 '<div class="spl-vg-toolbar">',
 '<button type="button" class="spl-btn spl-vg-profile">Profile CPU · Cold / Warm</button>',
 '<button type="button" class="spl-btn spl-vg-roll-lod-profile">Analyze Roll LOD</button>',
 '</div>',
 '<pre class="spl-vg-profile-report" role="status" aria-live="polite"></pre>',
 '<div class="spl-vg-status" role="status">Ready.</div>',
 '</details>'
].join('');
const style=base.style+[
'.spl-vg-toolbar{display:flex;gap:4px;flex-wrap:wrap;margin:7px 0}',
'.spl-vg-order-row{display:flex;align-items:center;gap:5px;margin:3px 0;font-size:11px}',
'.spl-vg-order-id{flex:1;min-width:0;overflow-wrap:anywhere}',
'.spl-vg-order-row .spl-btn{padding:2px 7px}',
'.spl-profile-canvas{margin:8px 0;font-size:11px}',
'.spl-profile-coordinates{display:flex;gap:10px;margin:8px 0}',
'.spl-profile-coordinates input{width:90px;color:inherit;background:#1b3544;border:1px solid #53728a;padding:3px}',
'.spl-profile-slot,.spl-profile-snap,.spl-profile-preset,.spl-profile-uv-island-mode{color:inherit;background:#1b3544;border:1px solid #53728a;border-radius:3px}',
'.spl-profile-preset-note{font-size:10px;color:#b0c4d0;align-self:center}',
'.spl-profile-status{white-space:pre-wrap;font-size:11px;color:#a9c1cf}',
'.spl-profile-count{margin:6px 0;color:#b6d4df}',
'.spl-profile-uv-controls{margin:8px 0;padding:7px;border:1px solid #42667b;border-radius:5px}',
'.spl-profile-uv-info{font-size:11px;color:#b5d3e1;line-height:1.6}',
'.spl-profile-uv-controls input{width:80px;color:inherit;background:#1b3544;border:1px solid #53728a;padding:3px}',
'.spl-vg-minimap-label{font-size:10px;margin-top:5px;opacity:.8}',
'.spl-vg-minimap{display:block;width:280px;max-width:100%;padding:0;border:1px solid #456479;border-radius:4px;background:#172531;cursor:crosshair}',
'.spl-vg-minimap:disabled{opacity:.4;cursor:default}',
'.spl-vg-mini-svg{display:block;width:100%;height:auto;pointer-events:none}',
'.spl-vg-mini-canvas{fill:#24394a}',
'.spl-vg-mini-wire{stroke:#92adbd;stroke-width:.65;opacity:.75}',
'.spl-vg-mini-node{fill:#7299b0}',
'.spl-vg-mini-node.output{fill:#dfaf69}',
'.spl-vg-mini-node.selected{fill:#b9efff;stroke:#fff;stroke-width:.7}',
'.spl-vg-focus-mode{max-width:100%;color:inherit;background:#263746;border:1px solid #53728a;border-radius:4px;padding:3px}',
'.spl-vg-branch-transfer{margin:6px 0;font-size:11px}',
'.spl-vg-branch-text,.spl-vg-branch-map{display:block;width:100%;box-sizing:border-box;max-width:100%;background:#263746;color:inherit;border:1px solid #53728a;margin:5px 0;font:11px monospace}',
'.spl-vg-branch-status{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;margin:4px 0}',
'.spl-vg-focus-summary{font-size:11px;white-space:pre-wrap;margin:4px 0}',
'.spl-vg-card.focus-muted,.spl-vg-wire.focus-muted,.spl-vg-mini-node.focus-muted,.spl-vg-mini-wire.focus-muted{opacity:.24}',
'.spl-vg-card.focus-muted.selected,.spl-vg-card.focus-muted.pending{opacity:.85}',
'.spl-vg-wire.focus-active{stroke-width:3.5}',
'.spl-vg-mini-viewport{fill:#74cce6;fill-opacity:.10;stroke:#98e3f6;stroke-width:1}',
'.spl-vg-viewport{overflow:auto;max-width:100%;height:360px;border:1px solid #3c6172;border-radius:6px;background:rgba(18,26,36,.65);touch-action:pan-x pan-y}',
'.spl-vg-camera{position:relative;overflow:hidden}',
'.spl-vg-stage{position:absolute;left:0;top:0;transform-origin:0 0;min-width:860px;min-height:410px}',
'.spl-vg-jump{max-width:100%;min-width:120px;color:inherit;background:#263746;border:1px solid #53728a;border-radius:4px;padding:3px}',
'.spl-vg-wire-meshSource{stroke:#8fb18c}',
'.spl-vg-wires{position:absolute;inset:0;pointer-events:none}',
'.spl-vg-wire{stroke-width:2.5;stroke:#64a8cf;opacity:.9}',
'.spl-vg-wire-mesh{stroke:#dbad69}',
'.spl-vg-card{position:absolute;width:144px;height:90px;border-radius:7px;box-sizing:border-box;border:1px solid #436477;background:#263746;color:#d2e9f0;box-shadow:0 2px 8px rgba(0,0,0,.24);overflow:hidden;user-select:none}',
'.spl-vg-arrange-mode{max-width:100%;color:inherit;background:#263746;border:1px solid #53728a;border-radius:4px;padding:3px}',
'.spl-vg-batch-remove-panel{margin:6px 0;font-size:11px}',
'.spl-vg-remove-status{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;margin:4px 0}',
'.spl-vg-batch-panel{margin:6px 0;font-size:11px}',
'.spl-vg-batch-key,.spl-vg-batch-value{max-width:100%;min-width:0;background:#263746;color:inherit;border:1px solid #53728a;border-radius:4px;padding:3px}',
'.spl-vg-batch-status{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;margin:4px 0}',
'.spl-vg-group-summary{font-size:11px;margin:4px 0}',
'.spl-vg-card.group-selected{border-color:#d7b86c;box-shadow:0 0 0 1px #d7b86c}',
'.spl-vg-card.group-selected.focus-muted{opacity:.85}',
'.spl-vg-mini-node.group-selected{fill:#e7c980;stroke:#fff;stroke-width:.5}',
'.spl-vg-card.selected{border-color:#9de0fb;box-shadow:0 0 0 1px #72baca}',
'.spl-vg-card.pending{outline:2px dashed #f0c57f}',
'.spl-vg-head{padding:4px 7px;font-size:12px;font-weight:700;background:#344e5f;cursor:grab;touch-action:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
'.spl-vg-head:active{cursor:grabbing}',
'.spl-vg-type{font-size:10px;color:#a9c1cf;padding:2px 8px}',
'.spl-vg-socket{position:absolute;bottom:5px;line-height:15px;height:20px;border:1px solid #53728a;border-radius:4px;background:#1d3041;color:#e1f2f8;font-size:10px;cursor:pointer;padding:1px 4px}',
'.spl-vg-socket.in{left:3px}.spl-vg-socket.out{right:3px}',
'.spl-vg-socket.mesh{border-color:#a68b63;color:#ffc98b}',
'.spl-vg-socket.meshSource{border-color:#8fb18c;color:#b7edba}',
'.spl-vg-socket.mesh-in,.spl-vg-socket.path-b-in,.spl-vg-socket.mesh-b-in{bottom:29px;left:3px}',
'.spl-vg-socket:hover{filter:brightness(1.3)}',
'.spl-vg-properties{margin:8px 0;padding:7px;border:1px solid #3b576b;border-radius:6px;font-size:11px}',
'.spl-vg-source,.spl-vg-note{font-size:10px;color:#b0c4d0;margin:4px 0}',
'.spl-vg-params{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px;margin-top:6px}',
'.spl-vg-params label{display:flex;flex-direction:column;gap:2px}',
'.spl-vg-width-keys{margin-top:9px;border-top:1px solid #476277;padding-top:6px}',
'.spl-vg-width-svg{display:block;max-width:100%;height:auto;margin:6px 0;background:#142a38;touch-action:none;border:1px solid #45687d;border-radius:5px}',
'.spl-vg-width-svg circle{cursor:grab;touch-action:none}',
'.spl-vg-width-svg circle:active{cursor:grabbing}',
'.spl-vg-width-row{display:grid;grid-template-columns:48px 1fr 1fr 25px;gap:6px;align-items:end;margin:4px 0}',
'.spl-vg-width-row label{display:flex;flex-direction:column;font-size:10px}',
'.spl-vg-width-row input{width:100%;min-width:0;box-sizing:border-box;background:#1b3544;color:inherit;border:1px solid #53728a}',
'.spl-vg-width-row button,.spl-vg-width-keys>button{background:#28485c;color:inherit;border:1px solid #53728a;border-radius:4px;cursor:pointer}',
'.spl-vg-width-row button:disabled,.spl-vg-width-keys>button:disabled{opacity:.4;cursor:default}',
'.spl-vg-params input:not([type=checkbox]),.spl-vg-params select{min-width:0;width:100%;box-sizing:border-box;border:1px solid #546b78;border-radius:4px;background:rgba(22,37,51,.9);color:inherit;padding:4px}',
'.spl-vg-params input[type=checkbox]{align-self:flex-start}',
'.spl-vg-layout-diagnostics{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;line-height:1.5;margin:6px 0;opacity:.9}',
'.spl-vg-status{font-size:11px;white-space:pre-wrap;color:#9ad6c9;min-height:15px}',
'.spl-vg-status.error{color:#f7b2a9}',
'.spl-vg-conflict{font-size:11px;white-space:pre-wrap;color:#eacb97;margin:6px 0}',
'.spl-vg-profile-report{font:11px/1.6 ui-monospace,monospace;white-space:pre;overflow:auto;max-height:440px;margin:6px 0;padding:7px;border:1px solid #3b576b;border-radius:6px;color:#a9d8db;background:rgba(14,26,36,.5)}'
].join('\n');
const $={...base.$,
  vgExport:'.spl-vg-export',vgImport:'.spl-vg-import',vgBake:'.spl-vg-bake',vgBakeChunks:'.spl-vg-bake-chunks',vgChunkBudget:'.spl-vg-chunk-budget',vgBakeFormat:'.spl-vg-bake-format',vgBakeOptimize:'.spl-vg-bake-optimize',
  vgTextureOutput:'.spl-vg-texture-output',vgTextureMode:'.spl-vg-texture-mode',vgTextureSize:'.spl-vg-texture-size',vgTextureGutter:'.spl-vg-texture-gutter',vgTextureBake:'.spl-vg-texture-bake',vgPbrValidate:'.spl-vg-pbr-validate',vgPbrValidation:'.spl-vg-pbr-validation',vgTextureStatus:'.spl-vg-texture-status',vgPbrOriginal:'.spl-vg-pbr-original',vgPbrBaked:'.spl-vg-pbr-baked',vgPbrForget:'.spl-vg-pbr-forget',vgPbrHistoryRefresh:'.spl-vg-pbr-history-refresh',vgPbrHistory:'.spl-vg-pbr-history',vgPbrChunks:'.spl-vg-pbr-chunks',vgPbrOptimize:'.spl-vg-pbr-optimize',vgPbrLod:'.spl-vg-pbr-lod',
  vgCopyLocal:'.spl-vg-copy-local',vgRefresh:'.spl-vg-refresh',
  vgEditShared:'.spl-vg-edit-shared',vgSaveShared:'.spl-vg-save-shared',
  vgDiscardShared:'.spl-vg-discard-shared',
  vgReviewShared:'.spl-vg-review-shared',
  vgRebaseShared:'.spl-vg-rebase-shared',
  vgConflict:'.spl-vg-conflict',
  vgProfileSlot:'.spl-profile-slot',vgProfileOpen:'.spl-profile-open',
  vgProfileSave:'.spl-profile-save',vgProfileDiscard:'.spl-profile-discard',
  vgProfileStatus:'.spl-profile-status',vgProfileCanvas:'.spl-profile-canvas',
  vgProfileUndo:'.spl-profile-undo',vgProfileRedo:'.spl-profile-redo',
  vgProfileSnap:'.spl-profile-snap',
  vgProfilePreset:'.spl-profile-preset',vgProfileApplyPreset:'.spl-profile-apply-preset',
  vgProfileCreatePreset:'.spl-profile-create-preset',vgProfileExportDraft:'.spl-profile-export-draft',
  vgProfile:'.spl-vg-profile',vgRollLodProfile:'.spl-vg-roll-lod-profile',vgProfileReport:'.spl-vg-profile-report',
  vgSourceMode:'.spl-vg-source-mode',
  vgOrderSection:'.spl-vg-order-section',
  vgOrderList:'.spl-vg-order-list',vgOrderReset:'.spl-vg-order-reset',
  vgStage:'.spl-vg-stage',vgViewport:'.spl-vg-viewport',
  vgProperties:'.spl-vg-properties',vgStatus:'.spl-vg-status',vgLayoutDiagnostics:'.spl-vg-layout-diagnostics',vgMinimap:'.spl-vg-minimap',
  vgAddOffset:'.spl-vg-add-offset',vgAddWidth:'.spl-vg-add-width',vgAddTransform:'.spl-vg-add-transform',vgAddNoise:'.spl-vg-add-noise',
  vgAddReverse:'.spl-vg-add-reverse',vgAddClip:'.spl-vg-add-clip',vgAddResample:'.spl-vg-add-resample',vgAddMergePath:'.spl-vg-add-merge-path',vgAddMergeMesh:'.spl-vg-add-merge-mesh',vgAddConform:'.spl-vg-add-conform',
  vgSwitchGenerator:'.spl-vg-switch-generator',vgUseExtrude:'.spl-vg-use-extrude',
  vgUseDeform:'.spl-vg-use-deform',
  vgAttachMesh:'.spl-vg-attach-mesh',vgDetachMesh:'.spl-vg-detach-mesh',
  vgAddOutput:'.spl-vg-add-output',vgDuplicateBranch:'.spl-vg-duplicate-branch',vgCopyBranch:'.spl-vg-copy-branch',vgBranchText:'.spl-vg-branch-text',vgBranchMap:'.spl-vg-branch-map',vgPreviewPaste:'.spl-vg-preview-paste',vgPasteBranch:'.spl-vg-paste-branch',vgBranchStatus:'.spl-vg-branch-status',vgAddSplineOutput:'.spl-vg-add-spline-output',
  vgDefaultOutput:'.spl-vg-default-output',
  vgRemoveOutput:'.spl-vg-remove-output',
  vgRemove:'.spl-vg-remove',vgAuto:'.spl-vg-auto-layout',vgJump:'.spl-vg-jump',vgFocusMode:'.spl-vg-focus-mode',vgFocusCenter:'.spl-vg-focus-center',vgFocusSummary:'.spl-vg-focus-summary',vgSelectAll:'.spl-vg-select-all',vgClearGroup:'.spl-vg-clear-group',vgGroupSummary:'.spl-vg-group-summary',vgBatchKey:'.spl-vg-batch-key',vgBatchValue:'.spl-vg-batch-value',vgBatchPreview:'.spl-vg-batch-preview',vgBatchApply:'.spl-vg-batch-apply',vgBatchStatus:'.spl-vg-batch-status',vgRemovePreview:'.spl-vg-remove-preview',vgRemoveApply:'.spl-vg-remove-apply',vgRemoveStatus:'.spl-vg-remove-status',vgArrangeMode:'.spl-vg-arrange-mode',vgArrange:'.spl-vg-arrange',vgCamera:'.spl-vg-camera',vgZoomOut:'.spl-vg-zoom-out',vgZoomReset:'.spl-vg-zoom-reset',vgZoomIn:'.spl-vg-zoom-in',vgFitGraph:'.spl-vg-fit-graph',vgFitFocus:'.spl-vg-fit-focus'};
function status(panel,message,isError=false){
  panel._vgStatusError=!!isError;
  if(!panel.$?.vgStatus)return;
  panel.$.vgStatus.textContent=message;
  panel.$.vgStatus.classList?.toggle?.('error',isError);
}
function changeSummary(values){
  if(values.length===0)return 'none';
  return values.slice(0,12).join(', ')+(values.length>12?' … +'+(values.length-12):'');
}
function summarizeReview(panel){
  const draft=panel._vgSharedDraft,review=panel._vgSharedReview;
  if(!draft||!review)return '';
  const analysis=conflict.analyzeSharedGraphChanges(
    draft.initialGraphJson,draft.graphJson,review.graphJson);
  review.analysis=analysis;
  if(review.sha256===draft.sha256)return 'Source checksum unchanged since draft opened.';
  return [
    'Source changed since your draft was opened.',
    'Your edits: '+changeSummary(analysis.draftChanges),
    'Source edits: '+changeSummary(analysis.sourceChanges),
    analysis.structuralConflict?
      'Topology differs. Automatic rebase is blocked; keep draft or explicitly discard it.':
      analysis.conflicts.length>0?
        'Conflicting fields: '+changeSummary(analysis.conflicts)+'. Rebase blocked.':
        'No overlapping parameter changes. Rebase Safe Changes keeps your draft edits.',
    'This comparison does NOT save or replace either version.',
  ].join('\n');
}
/** UI mirror of the core complete-permutation validation, independent of
 * user-supplied JSON source so shared assets are never edited by slot actions.
 */
function readOutputOrder(ids,value){
  const sorted=ids.slice().sort();
  if(value==='')return sorted;
  if(typeof value!=='string'||value.length>200)
    throw Error('Output Order must be a comma-separated ID list.');
  const order=value.split(',').map(id=>id.trim());
  if(order.length!==sorted.length||new Set(order).size!==sorted.length||
     order.some(id=>!sorted.includes(id)))
    throw Error('Output Order must list every Output Node ID exactly once.');
  return order;
}
function profileStatus(panel,message,isError=false){
  if(!panel.$?.vgProfileStatus)return;
  panel.$.vgProfileStatus.textContent=message;
  panel.$.vgProfileStatus.classList?.toggle?.('error',isError);
}
function activeProfileContour(panel,profile){
  const contour=panel._vgAuthoredContour??0;
  return Number.isInteger(contour)&&contour>=0&&contour<authored.getProfileContours(profile).length?contour:0;
}
function renderAuthoredProfile(panel){
  const draft=panel._vgAuthoredDraft;
  const blocked=!!panel._vgAuthoredBusy||!!panel._vgSharedBusy||
    !!panel._vgSharedDraft;
  if(panel.$?.vgProfileSlot)panel.$.vgProfileSlot.disabled=!!draft||blocked;
  if(panel.$?.vgProfileOpen)
    panel.$.vgProfileOpen.disabled=!!draft||blocked;
  if(panel.$?.vgProfileSave)
    panel.$.vgProfileSave.disabled=!draft||blocked||
      draft.profileJson===draft.initialProfileJson;
  if(panel.$?.vgProfileDiscard)
    panel.$.vgProfileDiscard.disabled=!draft||blocked;
  if(panel.$?.vgProfileUndo)
    panel.$.vgProfileUndo.disabled=!draft||blocked||!draft.undo?.length;
  if(panel.$?.vgProfileRedo)
    panel.$.vgProfileRedo.disabled=!draft||blocked||!draft.redo?.length;
  if(panel.$?.vgProfilePreset)
    panel.$.vgProfilePreset.disabled=!draft||blocked;
  if(panel.$?.vgProfileApplyPreset)
    panel.$.vgProfileApplyPreset.disabled=!draft||blocked||!!panel._vgAuthoredDrag;
  if(panel.$?.vgProfileCreatePreset)
    panel.$.vgProfileCreatePreset.disabled=blocked||!!panel._vgAuthoredDrag;
  if(panel.$?.vgProfileExportDraft)
    panel.$.vgProfileExportDraft.disabled=!draft||blocked||!!panel._vgAuthoredDrag;
  if(!panel.$?.vgProfileCanvas)return;
  if(!draft){
    panel.$.vgProfileCanvas.textContent='';
    return;
  }
  try{
    const profile=authored.parseProfile(draft.profileJson);
    panel._vgAuthoredContour=activeProfileContour(panel,profile);
    const points=authored.getProfileContours(profile)[panel._vgAuthoredContour];
    panel._vgAuthoredSelected=Math.max(0,Math.min(panel._vgAuthoredSelected||0,points.length-1));
    if(panel._vgAuthoredEdge>=points.length)panel._vgAuthoredEdge=null;
    panel.$.vgProfileCanvas.innerHTML=
      authored.renderProfileControls(draft.profileJson,
        panel._vgAuthoredSelected,panel._vgAuthoredEdge??null,panel._vgAuthoredContour);
  }catch(error){
    panel.$.vgProfileCanvas.textContent=String(error?.message||error);
  }
}
function applyAuthoredEdit(panel,action,details={}){
  const draft=panel._vgAuthoredDraft;
  if(!draft||panel._vgAuthoredBusy)return;
  try{
    const {baseProfile,...params}=details;
    const next=action==='library-preset'?
      library.applyProfilePreset(draft.profileJson,params.preset):
      authored.applyProfileEdit(baseProfile||draft.profileJson,action,
        {index:panel._vgAuthoredSelected,contour:panel._vgAuthoredContour??0,...params});
    if(next!==draft.profileJson){
      // One history entry per pointer drag, regardless of move event count.
      // Input/insert/remove remain individually undoable transactions.
      const drag=panel._vgAuthoredDrag;
      if(!drag||!drag.historySaved){
        draft.undo.push(drag?.baseProfile||draft.profileJson);
        if(draft.undo.length>32)draft.undo.shift();
        draft.redo.length=0;
        if(drag)drag.historySaved=true;
      }
      draft.profileJson=next;
      if(action==='library-preset'||action==='set-holes'||action==='remove-hole'||action==='add-hole'||action==='set-outer-contours'||action==='set-outer-holes'||action==='remove-outer'||action==='add-outer'){
        const profile=authored.parseProfile(next);
        const entries=authored.getProfileContourEntries(profile);
        const owner=params.owner??0;
        panel._vgAuthoredContour=action==='add-hole'?
          entries.reduce((last,e,i)=>e.owner===owner&&e.hole!==null?i:last,0):
          action==='add-outer'?entries.findIndex(e=>e.owner===profile.outerContours.length&&e.hole===null):0;
        panel._vgAuthoredSelected=0;
        panel._vgAuthoredEdge=null;
      }else if(action==='insert'||action==='insert-edge'){
        panel._vgAuthoredSelected=Number(params.index??panel._vgAuthoredSelected)+1;
        panel._vgAuthoredEdge=null;
      }else if(action==='remove'){
        const profile=authored.parseProfile(next);
        const contour=activeProfileContour(panel,profile);
        const points=authored.getProfileContours(profile)[contour];
        panel._vgAuthoredSelected=Math.min(panel._vgAuthoredSelected,points.length-1);
        panel._vgAuthoredEdge=null;
      }
    }
    renderAuthoredProfile(panel);
    profileStatus(panel,'Unsaved Profile draft: '+draft.assetName);
  }catch(error){profileStatus(panel,String(error?.message||error),true);}
}
function restoreAuthoredHistory(panel,mode){
  const draft=panel._vgAuthoredDraft;
  if(!draft||panel._vgAuthoredBusy||panel._vgAuthoredDrag)return;
  const from=mode==='undo'?draft.undo:draft.redo;
  const to=mode==='undo'?draft.redo:draft.undo;
  if(!from?.length)return;
  const prior=draft.profileJson;
  const next=authored.formatProfile(from.pop());
  to.push(prior);if(to.length>32)to.shift();
  draft.profileJson=next;
  panel._vgAuthoredContour=activeProfileContour(panel,authored.parseProfile(next));
  panel._vgAuthoredEdge=null;
  renderAuthoredProfile(panel);
  profileStatus(panel,(mode==='undo'?'Undo':'Redo')+
    ' applied to unsaved Profile draft only.');
}
function snapProfileCoordinate(value,grid){
  return grid>0?Math.round(value/grid)*grid:value;
}
function invalidatePbrHistory(panel){
  panel._vgPbrHistoryToken=(panel._vgPbrHistoryToken||0)+1;
  if(panel.$?.vgPbrHistory)panel.$.vgPbrHistory.textContent='Refresh Material History to inspect the selected output (read-only snapshot).';
}
function formatPbrHistory(report){
  const titles={unrecorded:'No saved record',original:'Original Materials',baked:'Baked Materials',
    'original-and-baked':'Original and baked references identical','layout-conflict':'Material layout conflict','reference-conflict':'Material reference conflict'};
  const names=new Map((report.assets||[]).map(a=>[a.uuid,a]));
  const asset=uuid=>{
    if(!uuid)return '—';
    const a=names.get(uuid);
    return !a?uuid:a.state==='available'?(a.url||a.name)+' ['+uuid+']':a.state==='missing'?'MISSING / wrong type ['+uuid+']':'LOOKUP FAILED ['+uuid+']';
  };
  const lines=[report.outputId+' · '+(titles[report.status]||report.status),
    'Saved outputs ('+report.recordCount+'/4): '+(report.recordedOutputs.join(', ')||'none')];
  const content=report.sourceContent;
  if(content?.status==='matched')lines.push('Source PBR settings and decoded image pixels match recorded bake.');
  if(content?.status==='stale')lines.push('STALE ATLAS — source material settings '+(content.settingsMatch?'match':'CHANGED')+', source texture pixels '+(content.pixelsMatch?'match':'CHANGED')+'. Reapply is blocked.');
  if(content?.status==='unknown')lines.push('SOURCE CONTENT NOT VERIFIED — '+content.error+'. Reapply is blocked.');
  if(content?.status==='unrecorded')lines.push('Legacy record — no source content fingerprint; re-bake from originals to enable verification.');
  if(report.geometryMatches===false)lines.push('STALE ATLAS — geometry changed since bake. Reapply is blocked; restore originals if layout/references match.');
  if(report.layoutMatches===false)lines.push('Recorded physical layout differs; current slots not attributed to old record.');
  for(const s of report.slots){
    lines.push('Material '+'ABCD'[s.index]+' · logical group '+s.logicalSlot,
      '  Original: '+asset(s.original),'  Baked: '+asset(s.baked),'  Current: '+(report.layoutMatches===false?'not comparable':asset(s.current)));
  }
  lines.push('Snapshot only. Actions revalidate layout, geometry and asset references.');
  return lines.join('\n');
}
async function refreshPbrHistory(panel){
  if(panel.$?.vgPbrHistoryRefresh?.disabled||panel._vgBakeBusy)return;
  const ids=Editor.Selection.getSelected('node')||[],uuid=ids.length===1?ids[0]:null,outputId=panel.$?.vgTextureOutput?.value;
  if(!uuid||!panel._vgTextureOutputs.includes(outputId))return;
  const token=panel._vgPbrHistoryToken=(panel._vgPbrHistoryToken||0)+1;
  const current=()=>panel._vgPbrHistoryToken===token&&panel.$?.vgTextureOutput?.value===outputId&&
    Editor.Selection.getSelected('node')?.length===1&&Editor.Selection.getSelected('node')[0]===uuid;
  if(panel.$?.vgPbrHistory)panel.$.vgPbrHistory.textContent='Reading material history…';
  try{
    const result=await Editor.Message.request('cocos-splines','query-pbr-material-history',outputId,uuid);
    if(current()&&panel.$?.vgPbrHistory)panel.$.vgPbrHistory.textContent=result?.ok?formatPbrHistory(result.report):String(result?.error||'History unavailable.');
  }catch(error){if(current()&&panel.$?.vgPbrHistory)panel.$.vgPbrHistory.textContent=String(error?.message||error);}
}
function readTextureOptions(panel){
  const options={outputId:panel.$.vgTextureOutput.value,mode:panel.$.vgTextureMode.value||'materialId',
    resolution:Number(panel.$.vgTextureSize.value||256),gutterPixels:Number(panel.$.vgTextureGutter.value||4)};
  if(['pbrGlb','pbrGlbAll'].includes(options.mode)){
    const chunkTriangles=Number(panel.$?.vgPbrChunks?.value||0);
    if(chunkTriangles)options.chunkTriangles=chunkTriangles;
    options.optimize=panel.$?.vgPbrOptimize?.checked===true;
    const lod=panel.$?.vgPbrLod?.value||'0';
    if(lod==='all')options.lodPack=true;else options.lodLevel=Number(lod);
  }
  return options;
}
function formatPbrValidation(result){
  if(!result?.ok)return 'VALIDATION FAILED ['+(result?.stage||'unknown')+']: '+String(result?.error||'No result.');
  const r=result.report,lines=['CPU VALIDATION PASSED — snapshot only, no files created',
    r.mode+' · '+r.resolution+'px · gutter '+r.gutterPixels+' · '+r.textureTarget,
    r.fileCount+' output file(s) · '+r.fileBytes+' encoded bytes'];
  if(r.packageId)lines.push('LOD package SHA-256: '+r.packageId);
  if(r.source)lines.push('Source renderer: '+r.source.nodeUuid+' / '+r.source.componentUuid+' · geometry '+r.source.geometryDigest);
  for(const l of r.levels){
    lines.push('LOD'+l.lodLevel+' · '+l.triangles+' triangles · '+l.textureCount+' PNGs · '+l.fileBytes+' bytes'+
      (l.meshCount===undefined?'':' · '+l.meshCount+' meshes · '+l.vertices+' vertices · '+l.removedVertices+' removed'));
    for(const a of l.atlases){
      lines.push('  '+a.outputId+': covered '+a.coveredPixels+', padded '+a.paddedPixels+', transparent '+a.transparentPixels+
        ', empty triangles '+a.emptyTriangles+', source pixels '+a.sourcePixels+', raster work '+a.rasterWork);
      for(const c of a.channels)lines.push('    '+c.channel+': '+c.texturedSlots+' mapped / '+c.constantSlots+' constant · '+c.fileBytes+' bytes');
    }
  }
  return lines.concat(r.warnings.map(w=>'WARNING: '+w),'Destination, native import and scene assignment not checked. Bake revalidates current data.').join('\n');
}
function invalidatePbrValidation(panel){
  panel._vgPbrValidationToken=(panel._vgPbrValidationToken||0)+1;
  if(panel.$?.vgPbrValidation)panel.$.vgPbrValidation.textContent='';
}
function setGraphSelection(panel,id,ids=[]){
  panel._vgSelected=id||null;
  panel._vgGroupIds=id?[...new Set([id,...ids])]:[];
}
function graphGroupIds(panel){
  return panel._vgSelected?[...new Set([panel._vgSelected,...(panel._vgGroupIds||[])])]:[];
}
function normalizeGraphSelection(panel,view){
  if(!view?.map.has(panel._vgSelected)){setGraphSelection(panel,null);return;}
  setGraphSelection(panel,panel._vgSelected,graphGroupIds(panel).filter(id=>view.map.has(id)));
}
function groupLayoutAllowed(panel){
  return !!panel._vgMinimapState&&!panel._vgShared&&!panel._vgSharedBusy&&!panel._vgTextureMulti&&!panel._vgDrag;
}
function batchEditAllowed(panel){
  return !!panel._vgMinimapState&&!panel._vgDrag&&!panel._vgSharedBusy&&!panel._vgTextureMulti&&
    (!panel._vgShared||!!panel._vgSharedDraft);
}
function clearBatchPreview(panel,message=''){
  panel._vgBatchPreview=null;
  if(panel.$?.vgBatchApply)panel.$.vgBatchApply.disabled=true;
  if(panel.$?.vgBatchStatus)panel.$.vgBatchStatus.textContent=message;
}
function batchSelectionSignature(panel){return graphGroupIds(panel).slice().sort().join('|');}
function batchPreviewMatches(panel,p){
  return !!p&&batchEditAllowed(panel)&&p.graphJson===panel._vgGraphJson&&p.dump===panel._splineDump&&
    p.draft===panel._vgSharedDraft&&p.selection===batchSelectionSignature(panel)&&
    p.key===panel.$?.vgBatchKey?.value&&p.text===panel.$?.vgBatchValue?.value;
}
function refreshBatchControls(panel,view){
  const keys=view?graph.batchGraphParameterKeys(view,graphGroupIds(panel)):[];
  const enabled=!!view&&!panel._vgDrag&&!panel._vgSharedBusy&&!panel._vgTextureMulti&&
    (!panel._vgShared||!!panel._vgSharedDraft)&&keys.length>0;
  const select=panel.$?.vgBatchKey;
  if(select){
    const old=select.value;
    select.innerHTML=keys.map(key=>'<option value="'+key+'">'+key+'</option>').join('');
    select.value=keys.includes(old)?old:(keys[0]||'');
    select.disabled=!enabled;
  }
  if(panel.$?.vgBatchValue)panel.$.vgBatchValue.disabled=!enabled;
  if(panel.$?.vgBatchPreview)panel.$.vgBatchPreview.disabled=!enabled;
  if(panel._vgBatchPreview&&(!enabled||!batchPreviewMatches(panel,panel._vgBatchPreview)))
    clearBatchPreview(panel,'Selection, graph or value changed. Preview again.');
  if(!enabled&&panel.$?.vgBatchApply)panel.$.vgBatchApply.disabled=true;
}
function clearRemovalPreview(panel,message=''){
  panel._vgRemovalPreview=null;
  if(panel.$?.vgRemoveApply)panel.$.vgRemoveApply.disabled=true;
  if(panel.$?.vgRemoveStatus)panel.$.vgRemoveStatus.textContent=message;
}
function removalPreviewMatches(panel,p){
  return !!p&&batchEditAllowed(panel)&&p.graphJson===panel._vgGraphJson&&
    p.dump===panel._splineDump&&p.draft===panel._vgSharedDraft&&p.selection===batchSelectionSignature(panel);
}
function refreshRemovalControls(panel,view){
  const ids=graphGroupIds(panel);
  const enabled=!!view&&!panel._vgDrag&&!panel._vgSharedBusy&&!panel._vgTextureMulti&&
    (!panel._vgShared||!!panel._vgSharedDraft)&&ids.length>=2&&
    ids.every(id=>graph.REMOVABLE_GRAPH_TYPES.includes(view.map.get(id)?.type));
  if(panel.$?.vgRemovePreview)panel.$.vgRemovePreview.disabled=!enabled;
  if(panel._vgRemovalPreview&&(!enabled||!removalPreviewMatches(panel,panel._vgRemovalPreview)))
    clearRemovalPreview(panel,'Graph or selection changed. Preview again.');
  if(!enabled&&panel.$?.vgRemoveApply)panel.$.vgRemoveApply.disabled=true;
}
function renderGroupControls(panel,view){
  const ids=graphGroupIds(panel);
  refreshBatchControls(panel,view);refreshRemovalControls(panel,view);
  const mode=panel.$?.vgArrangeMode?.value||'left';
  const canArrange=!!view&&!panel._vgShared&&!panel._vgSharedBusy&&!panel._vgTextureMulti&&!panel._vgDrag&&ids.length>=2;
  if(panel.$?.vgArrangeMode)panel.$.vgArrangeMode.disabled=!canArrange;
  if(panel.$?.vgArrange)panel.$.vgArrange.disabled=!canArrange||!graph.GROUP_ARRANGEMENTS.includes(mode)||
    (mode.startsWith('distribute-')&&ids.length<3);
  if(panel.$?.vgSelectAll)panel.$.vgSelectAll.disabled=!view||!!panel._vgDrag;
  if(panel.$?.vgClearGroup)panel.$.vgClearGroup.disabled=!view||ids.length<2||!!panel._vgDrag;
  if(panel.$?.vgGroupSummary)panel.$.vgGroupSummary.textContent=view?
    ids.length+' selected · Ctrl/Shift-click cards to toggle · drag header or arrow keys to move group'+
      (ids.length>1?' · parameters/branch actions use primary: '+panel._vgSelected:''):'';
}
function toggleGraphSelection(panel,id,additive){
  const view=panel._vgMinimapState?.view;
  if(!view?.map.has(id))return;
  if(!additive){setGraphSelection(panel,id);return;}
  const ids=graphGroupIds(panel);
  if(ids.includes(id)){
    const rest=ids.filter(x=>x!==id);
    setGraphSelection(panel,rest[0]||null,rest);
  }else setGraphSelection(panel,id,[...ids,id]);
}
function graphScreenViewport(panel){
  const v=panel.$?.vgViewport;
  return {x:v?.scrollLeft||0,y:v?.scrollTop||0,width:v?.clientWidth||0,height:v?.clientHeight||0};
}
function graphViewportState(panel){
  return graph.graphCameraViewport(graphScreenViewport(panel),panel._vgZoom||1);
}
function renderCameraControls(panel){
  const z=panel._vgZoom||1,valid=!!panel._vgMinimapState&&!panel._vgDrag;
  const state=panel._vgMinimapState;
  const focus=state?graph.graphFocus(state.view,panel._vgSelected,panel._vgFocusMode||'all'):null;
  if(panel.$?.vgZoomReset){
    panel.$.vgZoomReset.textContent=Number((z*100).toFixed(1))+'%';
    panel.$.vgZoomReset.disabled=!valid||z===1;
  }
  if(panel.$?.vgZoomOut)panel.$.vgZoomOut.disabled=!valid||z<=graph.GRAPH_ZOOM.min;
  if(panel.$?.vgZoomIn)panel.$.vgZoomIn.disabled=!valid||z>=graph.GRAPH_ZOOM.max;
  if(panel.$?.vgFitGraph)panel.$.vgFitGraph.disabled=!valid;
  if(panel.$?.vgFitFocus)panel.$.vgFitFocus.disabled=!valid||!focus;
}
function applyGraphCamera(panel){
  const state=panel._vgMinimapState,stage=panel.$?.vgStage,camera=panel.$?.vgCamera;
  if(!state){
    if(camera?.style){camera.style.width='860px';camera.style.height='410px';}
    if(stage?.style)stage.style.transform='scale(1)';
    renderCameraControls(panel);return;
  }
  const z=panel._vgZoom||1;
  if(stage?.style){
    stage.style.width=state.size.width+'px';stage.style.height=state.size.height+'px';
    stage.style.transform='scale('+z+')';
  }
  if(camera?.style){
    camera.style.width=Math.ceil(state.size.width*z)+'px';
    camera.style.height=Math.ceil(state.size.height*z)+'px';
  }
  renderCameraControls(panel);
}
function scrollGraphCenter(panel,center){
  const state=panel._vgMinimapState,v=panel.$?.vgViewport;
  if(!state||!v)return;
  const p=graph.graphCameraScroll(state.size,graphScreenViewport(panel),panel._vgZoom||1,center);
  v.scrollLeft=p.x;v.scrollTop=p.y;refreshGraphMinimap(panel);
}
function changeGraphZoom(panel,value,center){
  if(!panel._vgMinimapState||panel._vgDrag)return;
  const before=graphViewportState(panel);
  const anchor=center||{x:before.x+before.width/2,y:before.y+before.height/2};
  panel._vgZoom=graph.clampGraphZoom(value);
  applyGraphCamera(panel);
  scrollGraphCenter(panel,anchor);
}
function fitGraphView(panel,focused){
  const state=panel._vgMinimapState;
  if(!state||panel._vgDrag)return;
  const focus=focused?graph.graphFocus(state.view,panel._vgSelected,panel._vgFocusMode||'all'):null;
  if(focused&&!focus)return;
  const bounds=graph.graphFocusBounds(state.positions,focus);
  const fit=graph.fitGraphCamera(bounds,graphScreenViewport(panel));
  if(!fit)return;
  changeGraphZoom(panel,fit.zoom,fit.center);
  if(fit.limited)status(panel,'Fit reached minimum zoom; some nodes may remain outside the viewport.');
}
function refreshGraphMinimap(panel){
  const el=panel.$?.vgMinimap,state=panel._vgMinimapState;
  if(!el)return;
  if(!state){el.innerHTML='';el.disabled=true;return;}
  el.innerHTML=graph.renderGraphMinimap(state.view,state.positions,panel._vgSelected,graphViewportState(panel),panel._vgFocusMode||'all',graphGroupIds(panel));
  el.disabled=false;
}
function panGraphMinimap(panel,x,y){
  const v=panel.$?.vgViewport,state=panel._vgMinimapState;
  if(!v||!state)return;
  const next=graph.graphMinimapNavigate(state.size,graphViewportState(panel),x,y);
  const z=panel._vgZoom||1;
  v.scrollLeft=next.x*z;v.scrollTop=next.y*z;
  refreshGraphMinimap(panel);
}
function renderFocusControls(panel,view){
  const valid=!!view?.map.has(panel._vgSelected);
  const mode=panel._vgFocusMode||'all';
  const focus=valid?graph.graphFocus(view,panel._vgSelected,mode):null;
  if(panel.$?.vgFocusMode){panel.$.vgFocusMode.value=mode;panel.$.vgFocusMode.disabled=!valid;}
  if(panel.$?.vgFocusCenter)panel.$.vgFocusCenter.disabled=!focus;
  if(panel.$?.vgFocusSummary)panel.$.vgFocusSummary.textContent=focus?
    'Focus: '+focus.mode+(focus.outputId?' · '+focus.outputId:'')+' · '+focus.nodes.size+'/'+view.ordered.length+' nodes · '+focus.edgeKeys.size+' wires · '+focus.upstreamCount+' upstream / '+focus.downstreamCount+' downstream':
    valid?'All nodes · select a focus mode.':'Select a node to highlight dependencies.';
}
function centerGraphFocus(panel){
  const state=panel._vgMinimapState,v=panel.$?.vgViewport;
  if(!state||!v)return;
  const focus=graph.graphFocus(state.view,panel._vgSelected,panel._vgFocusMode||'all');
  if(!focus)return;
  const b=graph.graphFocusBounds(state.positions,focus),t=graph.graphMinimapTransform(state.size);
  if(b)panGraphMinimap(panel,t.x+(b.x+b.width/2)*t.scale,t.y+(b.y+b.height/2)*t.scale);
}
const DEFAULT_BRANCH_MAPPING='{"spline":[0,1,2],"meshAsset":[0,1,2]}';
function clearBranchPreview(panel,message=''){
  panel._vgBranchPreview=null;
  if(panel.$?.vgPasteBranch)panel.$.vgPasteBranch.disabled=true;
  if(panel.$?.vgBranchStatus)panel.$.vgBranchStatus.textContent=message;
}
function branchPasteAllowed(panel){
  return !!panel._vgMinimapState&&!panel._vgDrag&&!panel._vgSharedBusy&&
    (!panel._vgShared||!!panel._vgSharedDraft)&&!panel._vgTextureMulti;
}
function refreshBranchControls(panel,valid){
  if(panel.$?.vgCopyBranch)panel.$.vgCopyBranch.disabled=!valid;
  if(panel.$?.vgPreviewPaste)panel.$.vgPreviewPaste.disabled=!valid||!branchPasteAllowed(panel);
  const prior=panel._vgBranchPreview;
  if(prior&&(prior.graphJson!==panel._vgGraphJson||prior.dump!==panel._splineDump||
    prior.text!==panel.$?.vgBranchText?.value||prior.mapping!==panel.$?.vgBranchMap?.value||!valid||!branchPasteAllowed(panel)))
    clearBranchPreview(panel,'Graph or clipboard changed. Preview again.');
}
function cancelRollDrag(panel){
  const drag=panel._vgRollDrag;
  if(!drag)return;
  panel._vgRollDrag=null;
  try{panel.$?.vgProperties?.releasePointerCapture?.(drag.pointerId);}catch(_){}
}
function rollEditAllowed(panel){
  return !!panel._vgSelected&&!panel._vgTextureMulti&&!panel._vgSharedBusy&&
    (!panel._vgShared||!!panel._vgSharedDraft);
}
function rollDragCurrent(panel,drag){
  return rollEditAllowed(panel)&&drag.id===panel._vgSelected&&drag.base===panel._vgGraphJson&&
    drag.dump===panel._splineDump&&drag.draft===panel._vgSharedDraft;
}
function render(panel){
  cancelRollDrag(panel);
  invalidatePbrHistory(panel);
  renderAuthoredProfile(panel);
  const draft=panel._vgSharedDraft;
  const reviewText=summarizeReview(panel);
  const sharedLocked=!!panel._vgShared&&!draft;
  const busy=!!panel._vgSharedBusy;
  if(panel.$?.vgProfile)
    panel.$.vgProfile.disabled=busy||!!draft||!!panel._vgProfileBusy;
  if(panel.$?.vgRollLodProfile)
    panel.$.vgRollLodProfile.disabled=busy||!!draft||!!panel._vgProfileBusy||
      !!panel._vgTextureMulti||!!panel._vgAuthoredDraft||!!panel._vgAuthoredBusy;
  if(panel.$?.vgProfileReport)
    panel.$.vgProfileReport.textContent=panel._vgProfile?
      (panel._vgProfile.rollLod?formatRollLodProfile(panel._vgProfile.rollLod):formatGeometryGraphProfile(panel._vgProfile)):'';
  if(panel.$?.vgSourceMode)panel.$.vgSourceMode.textContent=draft?
    'Shared JsonAsset · UNSAVED DRAFT. Graph edits are temporary; node layout stays locked.':
    panel._vgShared?
      'Shared JsonAsset mode · canvas is read-only until Edit Shared Asset is started.':
      'Local graph · editable Visual Canvas';
  for(const key of ['vgAddOffset','vgAddWidth','vgAddTransform','vgAddNoise','vgAddReverse','vgAddClip','vgAddResample','vgAddMergePath','vgAddMergeMesh','vgAddConform','vgSwitchGenerator','vgUseExtrude','vgUseDeform','vgAttachMesh','vgDetachMesh','vgAddOutput','vgDuplicateBranch','vgAddSplineOutput','vgDefaultOutput','vgRemoveOutput','vgAuto','vgCopyLocal']){
    const element=panel.$?.[key];
    if(element)element.disabled=busy||(
      key==='vgCopyLocal'?(!panel._vgShared||!!draft):
      key==='vgAuto'?!!panel._vgShared:sharedLocked);
  }
  if(panel.$?.vgEditShared)panel.$.vgEditShared.disabled=!panel._vgShared||!!draft||busy;
  if(panel.$?.vgSaveShared)panel.$.vgSaveShared.disabled=!draft||busy||
    draft.graphJson===draft.initialGraphJson;
  if(panel.$?.vgDiscardShared)panel.$.vgDiscardShared.disabled=!draft||busy;
  if(panel.$?.vgReviewShared)panel.$.vgReviewShared.disabled=!draft||busy;
  if(panel.$?.vgRebaseShared)panel.$.vgRebaseShared.disabled=
    !draft||busy||!panel._vgSharedReview||
    panel._vgSharedReview.sha256===draft.sha256||
    !panel._vgSharedReview.analysis?.canRebase;
  for(const key of ['vgExport','vgImport','vgBake','vgBakeChunks','vgChunkBudget','vgBakeFormat','vgBakeOptimize'])if(panel.$?.[key])
    panel.$[key].disabled=!!draft||busy||(['vgBake','vgBakeChunks','vgChunkBudget','vgBakeFormat','vgBakeOptimize'].includes(key)&&!!panel._vgBakeBusy);
  if(panel.$?.vgConflict)panel.$.vgConflict.textContent=reviewText;
  if(panel.$?.vgRefresh)panel.$.vgRefresh.disabled=!!draft||busy;
  const textureBlocked=!!draft||busy||!!panel._vgBakeBusy||!!panel._vgAuthoredDraft||!!panel._vgAuthoredBusy||!!panel._vgTextureMulti;
  for(const key of ['vgTextureOutput','vgTextureMode','vgTextureSize','vgTextureGutter','vgTextureBake','vgPbrOriginal','vgPbrBaked','vgPbrForget','vgPbrHistoryRefresh'])if(panel.$?.[key])panel.$[key].disabled=true;
  for(const key of ['vgPbrChunks','vgPbrOptimize','vgPbrLod'])if(panel.$?.[key])panel.$[key].disabled=true;
  if(panel.$?.vgPbrValidate)panel.$.vgPbrValidate.disabled=true;
  panel._vgTextureOutputs=[];
  const stage=panel.$?.vgStage,properties=panel.$?.vgProperties;
  if(!stage||!properties)return;
  try{
    const view=graph.parseGraph(panel._vgGraphJson);
    const textureOutputs=panel._vgRenderAllOutputs===true?view.outputs:[panel._vgProfileOutputId||view.graph.output];
    if(textureOutputs.every(id=>view.outputs.includes(id))){
      panel._vgTextureOutputs=textureOutputs.slice();
      if(panel.$?.vgTextureOutput){
        const previous=panel.$.vgTextureOutput.value;
        panel.$.vgTextureOutput.innerHTML=textureOutputs.map(id=>'<option value="'+id+'">'+id+'</option>').join('');
        panel.$.vgTextureOutput.value=textureOutputs.includes(previous)?previous:textureOutputs[0];
      }
      for(const key of ['vgTextureOutput','vgTextureMode','vgTextureSize','vgTextureGutter','vgTextureBake','vgPbrOriginal','vgPbrBaked','vgPbrForget','vgPbrHistoryRefresh'])if(panel.$?.[key])panel.$[key].disabled=textureBlocked;
      const embedded=['pbrGlb','pbrGlbAll'].includes(panel.$?.vgTextureMode?.value);
      if(panel.$?.vgPbrValidate)panel.$.vgPbrValidate.disabled=textureBlocked||!['pbrAtlas','pbrGltfAtlas','pbrAtlasMaterial','pbrAtlasAssign','pbrGlb','pbrGlbAll'].includes(panel.$?.vgTextureMode?.value);
      for(const key of ['vgPbrChunks','vgPbrOptimize','vgPbrLod'])if(panel.$?.[key])panel.$[key].disabled=textureBlocked||!embedded;
    }
    if(panel.$?.vgOrderList){
      const enabled=panel._vgRenderAllOutputs===true&&view.graph.version===2&&
        view.outputs.length>=2;
      if(panel.$.vgOrderSection)panel.$.vgOrderSection.hidden=!enabled;
      if(panel.$.vgOrderReset)
        panel.$.vgOrderReset.disabled=!enabled||busy||!panel._vgOutputOrder;
      if(enabled){
        try{
          const ids=readOutputOrder(view.outputs,panel._vgOutputOrder??'');
          panel.$.vgOrderList.innerHTML=ids.map((id,i)=>
            '<div class="spl-vg-order-row"><span class="spl-vg-order-id">'+
            'Material '+String.fromCharCode(65+i)+' · '+id+'</span>'+
            '<button type="button" class="spl-btn" data-order-index="'+i+
            '" data-order-move="-1" '+(busy||i===0?'disabled':'')+
            ' aria-label="Move '+id+' up">↑</button>'+
            '<button type="button" class="spl-btn" data-order-index="'+i+
            '" data-order-move="1" '+(busy||i===ids.length-1?'disabled':'')+
            ' aria-label="Move '+id+' down">↓</button></div>'
          ).join('');
        }catch(error){
          panel.$.vgOrderList.textContent=String(error?.message||error)+
            ' Reset alphabetically or correct Output Order in native property.';
        }
      }else panel.$.vgOrderList.innerHTML='';
    }
    const activeOutput=activeOutputId(view,panel._vgSelected);
    const finalGenerator=view.map.get(view.map.get(activeOutput)?.input);
    if(panel.$?.vgSwitchGenerator){
      panel.$.vgSwitchGenerator.textContent=finalGenerator?.type==='tube'?'Switch to Ribbon':'Switch to Tube';
      panel.$.vgSwitchGenerator.disabled=sharedLocked||busy||
        !['ribbon','tube','extrude','meshDeform'].includes(finalGenerator?.type);
    }
    if(panel.$?.vgUseExtrude)
      panel.$.vgUseExtrude.disabled=sharedLocked||busy||
        !['ribbon','tube','meshDeform'].includes(finalGenerator?.type);
    if(panel.$?.vgUseDeform)
      panel.$.vgUseDeform.disabled=sharedLocked||busy||
        !['ribbon','tube','extrude'].includes(finalGenerator?.type);
    const selectedDeform=view.map.get(panel._vgSelected);
    if(panel.$?.vgAttachMesh)
      panel.$.vgAttachMesh.disabled=sharedLocked||busy||
        selectedDeform?.type!=='meshDeform'||!!selectedDeform.meshInput;
    if(panel.$?.vgDetachMesh)
      panel.$.vgDetachMesh.disabled=sharedLocked||busy||
        selectedDeform?.type!=='meshDeform'||!selectedDeform.meshInput;
    const selectedOutput=view.map.get(panel._vgSelected)?.type==='output'?
      panel._vgSelected:null;
    if(panel.$?.vgAddOutput)
      panel.$.vgAddOutput.disabled=sharedLocked||busy||
        view.outputs.length>=4||view.ordered.length>30||
        !['ribbon','tube','extrude','meshDeform','mergeMesh'].includes(finalGenerator?.type);
    if(panel.$?.vgDuplicateBranch){
      const button=panel.$.vgDuplicateBranch;
      button.disabled=true;
      if(!sharedLocked&&!busy&&!panel._vgDrag){
        try{
          const plan=graph.planDuplicateOutputBranch(view,activeOutput);
          button.disabled=false;
          button.title='Duplicate '+activeOutput+' · '+plan.copiedCount+' copied nodes · '+plan.sharedCount+' shared sources';
        }catch(error){button.title=String(error?.message||error);}
      }else button.title='Graph editing is locked.';
    }
    if(panel.$?.vgAddSplineOutput)
      panel.$.vgAddSplineOutput.disabled=sharedLocked||busy||view.outputs.length>=4||
        view.ordered.length>29||view.ordered.filter(n=>n.type==='spline').length>=3||
        !['ribbon','tube','extrude','meshDeform'].includes(finalGenerator?.type);
    if(panel.$?.vgDefaultOutput)
      panel.$.vgDefaultOutput.disabled=sharedLocked||busy||
        !selectedOutput||selectedOutput===view.graph.output;
    if(panel.$?.vgRemoveOutput)
      panel.$.vgRemoveOutput.disabled=sharedLocked||busy||
        !selectedOutput||selectedOutput===view.graph.output;
    normalizeGraphSelection(panel,view);
    const layout=panel._vgPreviewLayout||panel._vgLayoutJson;
    const positions=graph.parseLayout(layout,panel._vgGraphJson),size=graph.graphCanvasSize(positions);
    if(panel.$?.vgLayoutDiagnostics&&!panel._vgDrag){
      panel.$.vgLayoutDiagnostics.textContent=graph.formatGraphLayoutDiagnostics(graph.diagnoseGraphLayout(view,positions));
    }
    if(stage.style){stage.style.width=size.width+'px';stage.style.height=size.height+'px';}
    stage.innerHTML=graph.renderGraphCanvas(panel._vgGraphJson,layout,panel._vgSelected,panel._vgPending,panel._vgFocusMode||'all',graphGroupIds(panel));
    renderGroupControls(panel,view);
    renderFocusControls(panel,view);
    panel._vgMinimapState={view,positions,size};applyGraphCamera(panel);refreshGraphMinimap(panel);refreshBranchControls(panel,true);
    if(panel.$?.vgJump){
      const jump=panel.$.vgJump;
      jump.innerHTML='<option value="">Find node…</option>'+view.ordered.map(n=>
        '<option value="'+n.id+'">'+n.id+' · '+n.type+'</option>').join('');
      jump.value=panel._vgSelected||'';
      jump.disabled=false;
    }
    properties.innerHTML=graph.renderNodeParameters(panel._vgGraphJson,panel._vgSelected);
    if(panel.$.vgRemove)panel.$.vgRemove.disabled=
      sharedLocked||busy||!['offset','transform','noise','reverse','clip','resample','conform','mergePath','mergeMesh','width'].includes(view.map.get(panel._vgSelected)?.type);
    if(!panel._vgDrag)
      status(panel,panel._vgPending?
        'Connecting from '+panel._vgPending+': click a matching input socket.':
        'Graph v'+view.graph.version+' valid · '+view.ordered.length+
        ' nodes · '+view.outputs.length+' output(s) · default: '+view.graph.output+
        ' · editing: '+activeOutput+' · drag headers to arrange.');
  }catch(error){
    panel._vgMinimapState=null;setGraphSelection(panel,null);renderGroupControls(panel,null);applyGraphCamera(panel);refreshGraphMinimap(panel);renderFocusControls(panel,null);refreshBranchControls(panel,false);
    if(panel.$?.vgLayoutDiagnostics)panel.$.vgLayoutDiagnostics.textContent='Layout diagnostics unavailable.';
    stage.textContent='Graph unavailable. Fix graphJson/layout JSON in the property Inspector.';
    properties.textContent='';
    if(panel.$?.vgJump){panel.$.vgJump.innerHTML='<option value="">Find node…</option>';panel.$.vgJump.disabled=true;}
    if(panel.$?.vgOrderSection)panel.$.vgOrderSection.hidden=true;
    if(panel.$.vgRemove)panel.$.vgRemove.disabled=true;
    if(panel.$?.vgDuplicateBranch)panel.$.vgDuplicateBranch.disabled=true;
    status(panel,String(error?.message||error),true);
  }
}
/** Native 3.8 ui-prop contract: pass a dump, change its value and dispatch
 * change-dump. Do not use low-level scene.set-property or a manual snapshot.
 */
function commitProperty(panel,key,nextValue){
  if(panel._vgSharedDraft){
    if(key!=='graphJson')throw Error('Shared asset layout is component-local and locked during a shared edit.');
    if(panel._vgSharedBusy)throw Error('Shared asset save is pending.');
    if(nextValue===panel._vgSharedDraft.graphJson)return false;
    panel._vgProfile=null;panel._vgProfileRequestToken++;
    panel._vgSharedDraft.graphJson=nextValue;
    panel._vgGraphJson=nextValue;
    return true;
  }
  if(panel._vgShared)throw Error('Shared JsonAsset is read-only: use Edit Shared Asset or Copy to Local.');
  if(!['graphJson','graphLayoutJson'].includes(key))
    throw Error('Visual Graph cannot edit '+key+'.');
  const dump=panel._splineDump?.value?.[key];
  const prop=panel.$?.['p_'+key];
  if(!dump||typeof dump.value!=='string'||!prop||
     typeof prop.dispatch!=='function')
    throw Error('Missing Cocos Inspector dump for '+key+'.');
  if(nextValue===dump.value)return false;
  panel._vgProfile=null;panel._vgProfileRequestToken++;
  const prior=dump.value;
  try{
    prop.dump=dump;
    dump.value=nextValue;
    prop.dispatch('change-dump');
  }catch(error){dump.value=prior;throw error;}
  if(key==='graphJson')panel._vgGraphJson=nextValue;
  else panel._vgLayoutJson=nextValue;
  return true;
}
/** Native component-level ui-prop commit, allowed even with shared graph
 * read-only. This does not call scene:set-property or modify Graph JSON.
 */
function commitOutputOrder(panel,value){
  if(panel._vgSharedBusy)throw Error('Shared graph operation pending.');
  const dump=panel._splineDump?.value?.outputOrder;
  const prop=panel.$?.p_outputOrder;
  if(!dump||typeof dump.value!=='string'||!prop||
     typeof prop.dispatch!=='function')
    throw Error('Missing native Cocos Inspector dump for Output Order.');
  if(value===dump.value)return false;
  const previous=dump.value;
  try{
    prop.dump=dump;dump.value=value;prop.dispatch('change-dump');
  }catch(error){dump.value=previous;throw error;}
  panel._vgOutputOrder=value;
  return true;
}
function activeOutputId(view,selectedId){
  return graph.activeGraphOutputId(view,selectedId);
}
function focusGraphNode(panel,id){
  const positions=graph.parseLayout(panel._vgPreviewLayout||panel._vgLayoutJson,panel._vgGraphJson);
  if(!Object.hasOwn(positions,id))return;
  panel._vgPending=null;setGraphSelection(panel,id);render(panel);
  const viewport=panel.$?.vgViewport,p=positions[id];
  if(viewport){
    scrollGraphCenter(panel,{x:p.x+graph.STAGE.cardWidth/2,y:p.y+graph.STAGE.cardHeight/2});
  }
}
function editGraph(panel,action,details){
  try{
    if(panel._vgSharedBusy)throw Error('Shared asset operation pending.');
    const prior=graph.parseGraph(panel._vgGraphJson);
    const output=graph.applyGraphEdit(panel._vgGraphJson,action,details);
    if(!commitProperty(panel,'graphJson',output))return;
    panel._vgPending=null;panel._vgPreviewLayout=null;
    if(action==='insert'||action==='add-output'||action==='add-spline-output'||action==='duplicate-output-branch'||action==='add-merge-path'||action==='add-merge-mesh'){
      const next=graph.parseGraph(output);
      const created=next.ordered.find(n=>!prior.map.has(n.id)&&
        (action==='insert'||(action==='add-merge-path'?n.type==='mergePath':action==='add-merge-mesh'?n.type==='mergeMesh':n.type==='output')));
      panel._vgSelected=created?.id||null;
    }else if(action==='remove'||action==='remove-output')panel._vgSelected=null;
    else if(action==='set-default-output')panel._vgSelected=details.id;
    else if(action==='replace-generator'){
      const next=graph.parseGraph(output);
      panel._vgSelected=next.map.get(details.outputId||next.graph.output)?.input||null;
    }else if(action==='connect')panel._vgSelected=details.target;
    setGraphSelection(panel,panel._vgSelected);
    render(panel);
  }catch(error){status(panel,String(error?.message||error),true);}
}
function commitLayout(panel,next){
  try{
    graph.parseLayout(next,panel._vgGraphJson);
    const changed=commitProperty(panel,'graphLayoutJson',next);
    panel._vgPreviewLayout=null;render(panel);
    if(changed)status(panel,'Layout saved via native Inspector · geometry unchanged.');
  }catch(error){
    panel._vgPreviewLayout=null;render(panel);
    status(panel,String(error?.message||error),true);
  }
}
async function refreshAsset(panel){
  if(panel._vgSharedDraft||panel._vgSharedBusy)return;
  const requestToken=(panel._vgRequestToken||0)+1;
  panel._vgRequestToken=requestToken;
  try{
    const info=await Editor.Message.request('cocos-splines','query-geometry-graph-asset');
    if(panel._vgRequestToken!==requestToken||!panel._vgShared)return;
    if(!info?.ok||!info.assetMode)throw Error(info?.error||'Shared graph unavailable.');
    graph.parseGraph(info.graphJson);
    if(panel._vgGraphJson!==info.graphJson){
      panel._vgProfile=null;
      panel._vgProfileRequestToken=(panel._vgProfileRequestToken||0)+1;
    }
    panel._vgGraphJson=info.graphJson;
    panel._vgSelected=null;panel._vgPending=null;
    render(panel);
    status(panel,'Shared JsonAsset: '+(info.assetName||'unnamed')+' · read-only view.');
  }catch(error){
    if(panel._vgRequestToken!==requestToken||!panel._vgShared)return;
    panel._vgProfile=null;
    panel._vgProfileRequestToken=(panel._vgProfileRequestToken||0)+1;
    panel._vgGraphJson='invalid shared graph';
    render(panel);
    status(panel,String(error?.message||error),true);
  }
}
function closest(target,selector){
  return target&&typeof target.closest==='function'?target.closest(selector):null;
}
const inspector={
  template,style,$,
  update(dump){
    if(this._vgRollDrag){cancelRollDrag(this);this._vgRendered=false;}
    invalidatePbrHistory(this);invalidatePbrValidation(this);
    base.update.call(this,dump);
    this._vgTextureMulti=[dump?.values,dump?.value?.graphJson?.values].some(v=>Array.isArray(v)&&v.length>1);
    const graphJson=dump?.value?.graphJson?.value,
      layoutJson=dump?.value?.graphLayoutJson?.value;
    if(typeof graphJson!=='string'||typeof layoutJson!=='string'){
      status(this,'Both graphJson and graphLayoutJson are required.',true);return;
    }
    if(this._vgDrag){
      const drag=this._vgDrag;
      if(drag.dump===this._splineDump&&drag.graphJson===graphJson&&drag.layoutJson===layoutJson&&!this._vgTextureMulti&&dump?.value?.useGraphAsset?.value!==true)return;
      this._vgDrag=null;this._vgPreviewLayout=null;
      this.$?.vgStage?.releasePointerCapture?.(drag.pointerId);
      this._vgRendered=false;
    }
    const profileIdentity=JSON.stringify(['profileAssetA','profileAssetB','profileAssetC']
      .map(key=>dump?.value?.[key]?.value??null));
    const changedProfiles=this._vgProfileAssetIdentity!==undefined&&
      this._vgProfileAssetIdentity!==profileIdentity;
    if(changedProfiles){
      this._vgAuthoredDraft=null;this._vgAuthoredDrag=null;
      this._vgAuthoredToken=(this._vgAuthoredToken||0)+1;
      if(this._vgAuthoredBusy)this._vgAuthoredBusy=false;
      profileStatus(this,'Profile Asset binding changed. Previous draft closed to prevent stale writes.');
    }
    this._vgProfileAssetIdentity=profileIdentity;
    const shared=dump?.value?.useGraphAsset?.value===true;
    const assetIdentity=JSON.stringify(dump?.value?.graphAsset?.value??null);
    const changedShared=this._vgShared!==shared||this._vgAssetIdentity!==assetIdentity;
    const rendererOutputId=dump?.value?.outputId?.value??'';
    const rendererOrder=dump?.value?.outputOrder?.value??'';
    const renderAllOutputs=dump?.value?.renderAllOutputs?.value===true;
    const changedOrder=this._vgOutputOrder!==rendererOrder||
      this._vgRenderAllOutputs!==renderAllOutputs;
    const changedOutput=this._vgProfileOutputId!==rendererOutputId;
    if(changedShared||changedProfiles||(!shared&&this._vgGraphJson!==graphJson)||
       changedOutput||changedOrder){
      this._vgProfile=null;
      this._vgProfileRequestToken=(this._vgProfileRequestToken||0)+1;
    }
    this._vgProfileOutputId=rendererOutputId;
    if(changedShared||(!shared&&this._vgGraphJson!==graphJson))setGraphSelection(this,null);
    if(changedShared){
      this._vgSharedDraft=null;
      this._vgSharedReview=null;
      this._vgRequestToken=(this._vgRequestToken||0)+1;
    }
    const changed=this._vgGraphJson!==graphJson||
      this._vgLayoutJson!==layoutJson||changedShared||changedOutput||
      changedOrder||changedProfiles;
    this._vgShared=shared;this._vgAssetIdentity=assetIdentity;
    this._vgOutputOrder=rendererOrder;
    this._vgRenderAllOutputs=renderAllOutputs;
    this._vgLayoutJson=layoutJson;
    if(!shared)this._vgGraphJson=graphJson;
    else if(changedShared){this._vgGraphJson='Asset loading';}
    if(changed||!this._vgRendered||this._vgTextureMulti!==this._vgTextureRenderedMulti){this._vgTextureRenderedMulti=this._vgTextureMulti;this._vgRendered=true;render(this);}
    if(shared&&changedShared&&this.$?.vgRefresh)void refreshAsset(this);
    if(!shared&&changedShared)this._vgRequestToken=(this._vgRequestToken||0)+1;
  },
  ready(){
    base.ready.call(this);
    setGraphSelection(this,null);this._vgPending=null;this._vgDrag=null;
    if(this.$?.vgArrangeMode)this.$.vgArrangeMode.value='left';
    this._vgRendered=false;this._vgPreviewLayout=null;this._vgMinimapState=null;this._vgFocusMode='all';this._vgZoom=1;
    this._vgBranchPreview=null;this._vgBatchPreview=null;this._vgRemovalPreview=null;
    if(this.$?.vgBranchMap)this.$.vgBranchMap.value=DEFAULT_BRANCH_MAPPING;
    this._vgShared=false;this._vgAssetIdentity=null;this._vgRequestToken=0;
    this._vgSharedDraft=null;this._vgSharedReview=null;this._vgSharedBusy=false;
    this._vgProfile=null;this._vgProfileBusy=false;
    this._vgProfileRequestToken=0;this._vgProfileOutputId='';this._vgPbrHistoryToken=0;
    this.$?.vgPbrHistoryRefresh?.addEventListener('click',()=>void refreshPbrHistory(this));
    this.$?.vgTextureOutput?.addEventListener('change',()=>invalidatePbrHistory(this));
    this._vgOutputOrder='';this._vgRenderAllOutputs=false;
    this._vgAuthoredDraft=null;this._vgAuthoredBusy=false;
    this._vgAuthoredToken=0;this._vgAuthoredSelected=0;this._vgAuthoredContour=0;
    this._vgAuthoredEdge=null;
    this._vgProfileAssetIdentity=undefined;this._vgAuthoredDrag=null;
    this.$?.vgProfileSlot?.addEventListener('change',event=>{
      const slot=Number(event.target?.value);
      if(!Number.isInteger(slot)||slot<0||slot>2)return;
      this._vgAuthoredSlot=slot;
    });
    this.$?.vgProfileOpen?.addEventListener('click',()=>void (async()=>{
      if(this._vgAuthoredDraft||this._vgAuthoredBusy||this._vgSharedBusy||
         this._vgSharedDraft)return;
      const slot=Number(this.$?.vgProfileSlot?.value??this._vgAuthoredSlot??0);
      if(!Number.isInteger(slot)||slot<0||slot>2)return;
      const token=++this._vgAuthoredToken;
      this._vgAuthoredBusy=true;render(this);
      try{
        const result=await Editor.Message.request('cocos-splines',
          'begin-geometry-profile-edit',slot);
        if(token!==this._vgAuthoredToken)return;
        if(!result?.ok)throw Error(result?.error||'Cannot open Profile Asset.');
        const canonical=authored.formatProfile(result.profileJson);
        this._vgAuthoredDraft={nodeUuid:result.nodeUuid,assetUuid:result.assetUuid,
          slot,assetName:result.assetName||'Profile',sha256:result.sha256,
          profileJson:canonical,initialProfileJson:canonical,
          undo:[],redo:[]};
        this._vgAuthoredSelected=0;this._vgAuthoredEdge=null;this._vgAuthoredContour=0;
        profileStatus(this,'Editing '+this._vgAuthoredDraft.assetName+
          ' in memory; no file/Scene changes until Save.');
      }catch(error){
        if(token===this._vgAuthoredToken)
          profileStatus(this,String(error?.message||error),true);
      }finally{
        if(token===this._vgAuthoredToken){
          this._vgAuthoredBusy=false;render(this);
        }
      }
    })());
    this.$?.vgProfileSave?.addEventListener('click',()=>void (async()=>{
      const draft=this._vgAuthoredDraft;
      if(!draft||this._vgAuthoredBusy||this._vgSharedBusy)return;
      if(draft.profileJson===draft.initialProfileJson)return;
      const token=this._vgAuthoredToken;
      this._vgAuthoredBusy=true;render(this);
      try{
        const response=await Editor.Message.request('cocos-splines',
          'save-geometry-profile-edit',{nodeUuid:draft.nodeUuid,
          slot:draft.slot,assetUuid:draft.assetUuid,sha256:draft.sha256,
          profileJson:draft.profileJson});
        if(token!==this._vgAuthoredToken||draft!==this._vgAuthoredDraft)return;
        if(response?.canceled){
          profileStatus(this,'Save canceled. Profile draft remains editable.');
          return;
        }
        if(!response?.ok)
          throw Error(response?.error||'Profile save failed. Draft retained.');
        draft.sha256=response.sha256||draft.sha256;
        draft.profileJson=authored.formatProfile(response.profileJson||draft.profileJson);
        draft.initialProfileJson=draft.profileJson;
        draft.undo.length=0;draft.redo.length=0;
        profileStatus(this,response.message||'Profile saved.',!!response.refreshPending);
      }catch(error){
        if(token===this._vgAuthoredToken&&draft===this._vgAuthoredDraft)
          profileStatus(this,String(error?.message||error),true);
      }finally{
        if(token===this._vgAuthoredToken){this._vgAuthoredBusy=false;render(this);}
      }
    })());
    const exportNewProfile=source=>void (async()=>{
      if(this._vgAuthoredBusy||this._vgSharedBusy||this._vgSharedDraft||
         this._vgAuthoredDrag)return;
      const draft=this._vgAuthoredDraft;
      if(source==='draft'&&!draft)return;
      const preset=this.$?.vgProfilePreset?.value;
      if(source==='preset'&&!library.PRESETS.some(x=>x.id===preset)){
        profileStatus(this,'Select a valid Profile Library preset.',true);return;
      }
      const payload=source==='preset'?{presetId:preset}:{
        nodeUuid:draft.nodeUuid,slot:draft.slot,assetUuid:draft.assetUuid,
        profileJson:draft.profileJson,
      };
      const token=this._vgAuthoredToken;
      this._vgAuthoredBusy=true;render(this);
      try{
        const result=await Editor.Message.request('cocos-splines',
          'export-geometry-profile-asset',payload);
        if(token!==this._vgAuthoredToken||
           (source==='draft'&&draft!==this._vgAuthoredDraft))return;
        if(result?.canceled)
          profileStatus(this,'Profile JSON creation canceled; nothing changed.');
        else if(!result?.ok)
          throw Error(result?.error||'Profile JSON creation failed.');
        else profileStatus(this,result.message||
          'New Profile JSON created. Manually assign it to a Profile Asset slot.',
          !!result.refreshPending);
      }catch(error){
        if(token===this._vgAuthoredToken)
          profileStatus(this,String(error?.message||error),true);
      }finally{
        if(token===this._vgAuthoredToken){
          this._vgAuthoredBusy=false;render(this);
        }
      }
    })();
    this.$?.vgProfileCreatePreset?.addEventListener('click',()=>exportNewProfile('preset'));
    this.$?.vgProfileExportDraft?.addEventListener('click',()=>exportNewProfile('draft'));
    this.$?.vgProfileApplyPreset?.addEventListener('click',()=>{
      if(!this._vgAuthoredDraft||this._vgAuthoredBusy||this._vgSharedBusy||
         this._vgAuthoredDrag)return;
      const preset=this.$?.vgProfilePreset?.value;
      if(!library.PRESETS.some(p=>p.id===preset)){
        profileStatus(this,'Choose a valid Profile Library preset.',true);return;
      }
      applyAuthoredEdit(this,'library-preset',{preset});
      profileStatus(this,'Profile Library preset '+preset+
        ' applied to the UNSAVED draft. Use Undo Draft to restore the old profile, or Save Profile JSON to commit.');
    });
    this.$?.vgProfileDiscard?.addEventListener('click',()=>{
      if(!this._vgAuthoredDraft||this._vgAuthoredBusy)return;
      this._vgAuthoredDraft=null;this._vgAuthoredDrag=null;
      this._vgAuthoredEdge=null;
      this._vgAuthoredToken++;
      render(this);profileStatus(this,'Profile draft discarded. Source JsonAsset unchanged.');
    });
    this.$?.vgProfileUndo?.addEventListener('click',()=>restoreAuthoredHistory(this,'undo'));
    this.$?.vgProfileRedo?.addEventListener('click',()=>restoreAuthoredHistory(this,'redo'));
    this.$?.vgProfileCanvas?.addEventListener('keydown',event=>{
      if(!this._vgAuthoredDraft||!event.ctrlKey||
         (event.target?.tagName==='INPUT'))return;
      if(event.key.toLowerCase()==='z'){
        event.preventDefault?.();
        restoreAuthoredHistory(this,event.shiftKey?'redo':'undo');
      }else if(event.key.toLowerCase()==='y'){
        event.preventDefault?.();restoreAuthoredHistory(this,'redo');
      }
    });
    this.$?.vgProfileCanvas?.addEventListener('click',event=>{
      const el=closest(event.target,'button');
      if(!el||!this._vgAuthoredDraft)return;
      if(this._vgAuthoredDrag)return;
      if(el.classList?.contains('spl-profile-add-hole')||el.classList?.contains('spl-profile-remove-hole')){
        const profile=authored.parseProfile(this._vgAuthoredDraft.profileJson);
        const entry=authored.getProfileContourEntries(profile)[activeProfileContour(this,profile)];
        if(el.classList.contains('spl-profile-add-hole'))
          applyAuthoredEdit(this,'add-hole',{owner:entry.owner});
        else if(entry.hole!==null)
          applyAuthoredEdit(this,'remove-hole',{owner:entry.owner,hole:entry.hole});
      }
      else if(el.classList?.contains('spl-profile-add-outer'))
        applyAuthoredEdit(this,'add-outer',{});
      else if(el.classList?.contains('spl-profile-remove-outer')){
        const profile=authored.parseProfile(this._vgAuthoredDraft.profileJson);
        const entry=authored.getProfileContourEntries(profile)[activeProfileContour(this,profile)];
        if(entry.owner>0&&entry.hole===null)applyAuthoredEdit(this,'remove-outer',{part:entry.owner-1});
      }
      else if(el.classList?.contains('spl-profile-insert'))
        applyAuthoredEdit(this,'insert',{});
      else if(el.classList?.contains('spl-profile-remove'))
        applyAuthoredEdit(this,'remove',{});
      else if(el.classList?.contains('spl-profile-insert-edge')&&
              Number.isInteger(this._vgAuthoredEdge))
        applyAuthoredEdit(this,'insert-edge',{
          index:this._vgAuthoredEdge,t:.5,offset:.12});
      else if(el.classList?.contains('spl-profile-set-uv-seam')&&
              !this._vgAuthoredContour&&Number.isInteger(this._vgAuthoredEdge))
        applyAuthoredEdit(this,'set-uv-seam',{index:this._vgAuthoredEdge});
      else if(el.classList?.contains('spl-profile-reset-uv'))
        applyAuthoredEdit(this,'reset-uv',{});
      else if(el.classList?.contains('spl-profile-clear-uv-meters'))
        applyAuthoredEdit(this,'clear-u-meters-per-repeat',{});
    });
    this.$?.vgProfileCanvas?.addEventListener('change',event=>{
      if(!this._vgAuthoredDraft||!event.target)return;
      const cls=event.target.classList;
      if(this._vgAuthoredDrag)return;
      if(cls?.contains('spl-profile-contour')){
        const contour=Number(event.target.value);
        const profile=authored.parseProfile(this._vgAuthoredDraft.profileJson);
        if(!Number.isInteger(contour)||contour<0||contour>=authored.getProfileContours(profile).length)return;
        this._vgAuthoredContour=contour;
        this._vgAuthoredSelected=0;this._vgAuthoredEdge=null;
        renderAuthoredProfile(this);return;
      }
      if(cls?.contains('spl-profile-outer-holes')){
        let outerHoles;
        try{outerHoles=JSON.parse(event.target.value);}
        catch{profileStatus(this,'Invalid additional hole JSON.',true);return;}
        applyAuthoredEdit(this,'set-outer-holes',{outerHoles});return;
      }
      if(cls?.contains('spl-profile-outer-contours')){
        let outerContours;
        try{outerContours=JSON.parse(event.target.value);}
        catch{profileStatus(this,'Invalid outer contours JSON.',true);return;}
        applyAuthoredEdit(this,'set-outer-contours',{outerContours});return;
      }
      if(cls?.contains('spl-profile-holes')){
        let holes;
        try{holes=JSON.parse(event.target.value);}
        catch{profileStatus(this,'Invalid hole contours JSON.',true);return;}
        applyAuthoredEdit(this,'set-holes',{holes});
        return;
      }
      if(cls?.contains('spl-profile-uv-triangle-unwrap')){
        applyAuthoredEdit(this,'set-triangle-unwrap',{
          enabled:event.target.checked===true});
        return;
      }
      if(cls?.contains('spl-profile-uv-atlas')){
        applyAuthoredEdit(this,'set-atlas-packing',{
          enabled:event.target.checked===true});
        return;
      }
      if(cls?.contains('spl-profile-uv-atlas-priority')){
        if(event.target.checked===true)
          applyAuthoredEdit(this,'set-atlas-priority',{outer:1,inner:1,cap:1});
        else applyAuthoredEdit(this,'clear-atlas-priority',{});
        return;
      }
      for(const key of ['outer','inner','cap']){
        if(cls?.contains('spl-profile-uv-priority-'+key)){
          const current=authored.parseProfile(this._vgAuthoredDraft.profileJson).uv?.atlasPriority;
          if(!current)return;
          const raw=String(event.target.value??'').trim();
          const value=raw===''?NaN:Number(raw);
          applyAuthoredEdit(this,'set-atlas-priority',{...current,[key]:value});
          return;
        }
      }
      if(cls?.contains('spl-profile-uv-atlas-rotate')){
        applyAuthoredEdit(this,'set-atlas-rotate',{enabled:event.target.checked===true});
        return;
      }
      if(cls?.contains('spl-profile-uv-pixel-padding')){
        if(event.target.checked===true)
          applyAuthoredEdit(this,'set-atlas-pixel-padding',{resolution:1024,pixels:2});
        else applyAuthoredEdit(this,'clear-atlas-pixel-padding',{});
        return;
      }
      if(cls?.contains('spl-profile-uv-atlas-resolution')||
         cls?.contains('spl-profile-uv-atlas-pixels')){
        const current=authored.parseProfile(this._vgAuthoredDraft.profileJson).uv?.atlasPixelPadding;
        if(!current)return;
        const raw=event.target.value;
        if(!/^\d+$/.test(raw)){
          profileStatus(this,'Enter a whole number for Atlas pixel padding.',true);return;
        }
        const value=Number(raw);
        const resolution=cls.contains('spl-profile-uv-atlas-resolution')?value:current.resolution;
        const pixels=cls.contains('spl-profile-uv-atlas-pixels')?value:current.pixels;
        applyAuthoredEdit(this,'set-atlas-pixel-padding',{resolution,pixels});
        return;
      }
      if(cls?.contains('spl-profile-uv-padding')){
        const raw=event.target.value;
        if(raw===''){
          applyAuthoredEdit(this,'clear-atlas-padding',{});
          return;
        }
        const padding=Number(raw);
        if(!Number.isFinite(padding)||padding<0||padding>.2){
          profileStatus(this,'Profile UV Atlas padding must be within [0,0.2].',true);
          return;
        }
        applyAuthoredEdit(this,'set-atlas-padding',{padding});
        return;
      }
      if(cls?.contains('spl-profile-uv-island-mode')){
        const raw=event.target.value;
        if(!/^[012]$/.test(raw)){
          profileStatus(this,'Invalid side UV island mode.',true);return;
        }
        applyAuthoredEdit(this,'set-side-island-mode',{mode:Number(raw)});
        return;
      }
      if(cls?.contains('spl-profile-uv-world-space')){
        applyAuthoredEdit(this,'set-u-world-space',{
          enabled:event.target.checked===true});
        return;
      }
      if(cls?.contains('spl-profile-uv-follow-frame')){
        applyAuthoredEdit(this,'set-u-follow-frame-scale',{
          enabled:event.target.checked===true});
        return;
      }
      if(cls?.contains('spl-profile-uv-meters')){
        const raw=event.target.value;
        if(raw===''){
          applyAuthoredEdit(this,'clear-u-meters-per-repeat',{});
          return;
        }
        const meters=Number(raw);
        if(!Number.isFinite(meters)||meters<.01||meters>10000){
          profileStatus(this,'Profile UV side U meters/repeat must be in [0.01,10000].',true);
          return;
        }
        applyAuthoredEdit(this,'set-u-meters-per-repeat',{meters});
        return;
      }
      if(cls?.contains('spl-profile-uv-weight')){
        if(this._vgAuthoredContour||!Number.isInteger(this._vgAuthoredEdge))return;
        if(event.target.value===''||!Number.isFinite(Number(event.target.value))){
          profileStatus(this,'Profile UV edge weight must be finite.',true);return;
        }
        applyAuthoredEdit(this,'set-edge-weight',{
          index:this._vgAuthoredEdge,weight:Number(event.target.value)});
        return;
      }
      if(!cls?.contains('spl-profile-x')&&!cls?.contains('spl-profile-y'))return;
      const profile=authored.parseProfile(this._vgAuthoredDraft.profileJson);
      const contour=activeProfileContour(this,profile);
      const pt=(authored.getProfileContours(profile)[contour])[this._vgAuthoredSelected];
      if(!pt)return;
      const value=Number(event.target.value);
      if(event.target.value===''||!Number.isFinite(value)){
        profileStatus(this,'Profile point coordinate must be finite.',true);return;
      }
      applyAuthoredEdit(this,'move',{
        x:cls.contains('spl-profile-x')?value:pt.x,
        y:cls.contains('spl-profile-y')?value:pt.y,
      });
    });
    this.$?.vgProfileCanvas?.addEventListener('pointerdown',event=>{
      if(!this._vgAuthoredDraft||this._vgAuthoredBusy||this._vgAuthoredDrag)return;
      const circle=closest(event.target,'[data-profile-point]');
      const edge=circle?null:closest(event.target,'[data-profile-edge]');
      const kind=circle?'point':edge?'edge':null;
      if(!kind)return;
      const index=Number(circle?.dataset?.profilePoint??
        edge?.dataset?.profileEdge);
      const profile=authored.parseProfile(this._vgAuthoredDraft.profileJson);
      const contour=activeProfileContour(this,profile);
      const points=authored.getProfileContours(profile)[contour];
      if(!Number.isInteger(index)||index<0||index>=points.length)return;
      this._vgAuthoredSelected=index;
      this._vgAuthoredEdge=kind==='edge'?index:null;
      this._vgAuthoredDrag={pointerId:event.pointerId,index,kind,contour,
        startX:event.clientX,startY:event.clientY,
        baseProfile:this._vgAuthoredDraft.profileJson,historySaved:false};
      this.$.vgProfileCanvas.setPointerCapture?.(event.pointerId);
      event.preventDefault?.();
      renderAuthoredProfile(this);
    });
    this.$?.vgProfileCanvas?.addEventListener('pointermove',event=>{
      const drag=this._vgAuthoredDrag;
      if(!drag||drag.pointerId!==event.pointerId||!this._vgAuthoredDraft)return;
      const svg=this.$.vgProfileCanvas.querySelector?.('svg');
      const rect=svg?.getBoundingClientRect?.();
      if(!rect||rect.width<=0||rect.height<=0)return;
      const grid=Number(this.$?.vgProfileSnap?.value||0);
      const snap=Number.isFinite(grid)&&grid>=0&&grid<=.1?grid:0;
      if(drag.kind==='edge'){
        if(!Number.isFinite(drag.startX)||!Number.isFinite(drag.startY))return;
        const dx=snapProfileCoordinate(
          (event.clientX-drag.startX)/rect.width*240/104,snap);
        const dy=snapProfileCoordinate(
          -(event.clientY-drag.startY)/rect.height*240/104,snap);
        applyAuthoredEdit(this,'move-edge',{
          baseProfile:drag.baseProfile,index:drag.index,contour:drag.contour,dx,dy});
      }else{
        const x=snapProfileCoordinate(Math.max(-1,Math.min(1,
          ((event.clientX-rect.left)/rect.width*240-120)/104)),snap);
        const y=snapProfileCoordinate(Math.max(-1,Math.min(1,
          (120-(event.clientY-rect.top)/rect.height*240)/104)),snap);
        applyAuthoredEdit(this,'move',{baseProfile:drag.baseProfile,index:drag.index,contour:drag.contour,x,y});
      }
    });
    const finishProfileDrag=event=>{
      const drag=this._vgAuthoredDrag;
      if(!drag||drag.pointerId!==event.pointerId)return;
      this._vgAuthoredDrag=null;
      this.$.vgProfileCanvas.releasePointerCapture?.(event.pointerId);
    };
    this.$?.vgProfileCanvas?.addEventListener('pointerup',finishProfileDrag);
    this.$?.vgProfileCanvas?.addEventListener('pointercancel',finishProfileDrag);
    // Legacy headless Inspector smoke mocks only provide the Rebuild button.
    // The real Cocos panel registers every selector in this module.
    if(!this.$?.vgStage||!this.$.vgProperties||!this.$.vgAddOffset||
       !this.$.vgAddWidth||!this.$.vgRemove||!this.$.vgAuto)return;
    this.$?.vgOrderList?.addEventListener('click',event=>{
      if(!this._vgRenderAllOutputs||this._vgSharedBusy)return;
      const button=closest(event.target,'button[data-order-index]');
      if(!button||button.disabled)return;
      try{
        const view=graph.parseGraph(this._vgGraphJson);
        const ids=readOutputOrder(view.outputs,this._vgOutputOrder);
        const index=Number(button.dataset?.orderIndex);
        const direction=Number(button.dataset?.orderMove);
        if(!Number.isInteger(index)||![-1,1].includes(direction)||
           index<0||index>=ids.length||index+direction<0||
           index+direction>=ids.length)
          throw Error('Invalid Output Order move request.');
        [ids[index],ids[index+direction]]=[ids[index+direction],ids[index]];
        const next=ids.join(',')===view.outputs.join(',')?'':ids.join(',');
        if(commitOutputOrder(this,next)){
          render(this);status(this,'Output-to-Material order saved on renderer.');
        }
      }catch(error){status(this,String(error?.message||error),true);}
    });
    this.$?.vgOrderReset?.addEventListener('click',()=>{
      try{
        if(commitOutputOrder(this,'')){
          render(this);status(this,'Alphabetic Output ID order restored.');
        }
      }catch(error){status(this,String(error?.message||error),true);}
    });
    const actions={
      vgExport:'export-geometry-graph-asset',
      vgImport:'import-geometry-graph-asset',
      vgCopyLocal:'copy-geometry-graph-to-local',
    };
    for(const [button,message] of Object.entries(actions)){
      this.$?.[button]?.addEventListener('click',()=>void
        Editor.Message.request('cocos-splines',message).then(result=>{
          if(!result?.ok&&!result?.canceled)status(this,
            String(result?.error||'Geometry Graph operation failed.'),true);
          else if(result?.message)status(this,result.message);
        }).catch(error=>status(this,String(error?.message||error),true)));
    }
    const bakeMesh=chunked=>void(async()=>{
      if(this._vgSharedDraft||this._vgSharedBusy||this._vgBakeBusy)return;
      this._vgBakeBusy=true;
      try{
        const options={format:this.$?.vgBakeFormat?.value||'gltf',optimize:this.$?.vgBakeOptimize?.checked===true,...(chunked?{chunkTriangles:Number(this.$?.vgChunkBudget?.value||4096)}:{})};
        const result=await Editor.Message.request('cocos-splines','bake-geometry-graph-mesh',options);
        if(!result?.ok&&!result?.canceled)status(this,String(result?.error||'Mesh Bake failed.'),true);
        else if(result?.message)status(this,result.message);
      }catch(error){status(this,String(error?.message||error),true);}
      finally{this._vgBakeBusy=false;}
    })();
    for(const [key,action] of [['vgPbrOriginal','original'],['vgPbrBaked','baked'],['vgPbrForget','forget']]){
      this.$?.[key]?.addEventListener('click',()=>void(async()=>{
        if(this.$[key].disabled||this._vgBakeBusy)return;
        const ids=Editor.Selection.getSelected('node')||[],uuid=ids.length===1?ids[0]:null;
        const outputId=this.$.vgTextureOutput.value;
        if(!uuid||!this._vgTextureOutputs.includes(outputId))return;
        const token=this._vgProfileRequestToken,current=()=>this._vgProfileRequestToken===token&&Editor.Selection.getSelected('node')?.length===1&&Editor.Selection.getSelected('node')[0]===uuid;
        this._vgBakeBusy=true;render(this);
        try{
          const result=await Editor.Message.request('cocos-splines','switch-pbr-materials',outputId,action,uuid);
          if(current()&&this.$.vgTextureStatus)this.$.vgTextureStatus.textContent=result?.canceled?'Canceled.':String(result?.message||result?.error||'Material switch failed.');
        }catch(error){if(current()&&this.$.vgTextureStatus)this.$.vgTextureStatus.textContent=String(error?.message||error);}
        finally{this._vgBakeBusy=false;if(this._vgGraphJson!==null){if(!current()&&this.$.vgTextureStatus)this.$.vgTextureStatus.textContent='';render(this);}}
      })());
    }
    this.$?.vgTextureMode?.addEventListener('change',()=>render(this));
    for(const key of ['vgTextureOutput','vgTextureMode','vgTextureSize','vgTextureGutter','vgPbrChunks','vgPbrOptimize','vgPbrLod'])
      this.$?.[key]?.addEventListener('change',()=>invalidatePbrValidation(this));
    this.$?.vgPbrValidate?.addEventListener('click',()=>void(async()=>{
      if(this.$.vgPbrValidate.disabled||this._vgBakeBusy)return;
      const ids=Editor.Selection.getSelected('node')||[],uuid=ids.length===1?ids[0]:null,options=readTextureOptions(this);
      if(!uuid||!this._vgTextureOutputs.includes(options.outputId))return;
      const token=this._vgPbrValidationToken=(this._vgPbrValidationToken||0)+1;
      const current=()=>this._vgGraphJson!==null&&this._vgPbrValidationToken===token&&
        Editor.Selection.getSelected('node')?.length===1&&Editor.Selection.getSelected('node')[0]===uuid&&
        JSON.stringify(readTextureOptions(this))===JSON.stringify(options);
      this._vgBakeBusy=true;render(this);
      if(this.$.vgPbrValidation)this.$.vgPbrValidation.textContent='Validating PBR export in memory (full CPU encode)…';
      let result;
      try{result=await Editor.Message.request('cocos-splines','validate-geometry-graph-pbr',options,uuid);}
      catch(error){result={ok:false,stage:'request',error:String(error?.message||error)};}
      finally{
        this._vgBakeBusy=false;
        if(this._vgGraphJson!==null){
          const show=current();render(this);
          if(show&&this.$.vgPbrValidation)this.$.vgPbrValidation.textContent=formatPbrValidation(result);
        }
      }
    })());
    this.$?.vgTextureBake?.addEventListener('click',()=>void(async()=>{
      invalidatePbrValidation(this);
      if(this._vgSharedDraft||this._vgSharedBusy||this._vgBakeBusy||this._vgAuthoredDraft||this._vgAuthoredBusy||this._vgTextureMulti||this.$.vgTextureBake.disabled)return;
      const ids=Editor.Selection.getSelected('node')||[],uuid=ids.length===1?ids[0]:null;
      const outputId=this.$.vgTextureOutput.value;
      if(!uuid||!this._vgTextureOutputs.includes(outputId))return;
      const options=readTextureOptions(this);
      const token=this._vgProfileRequestToken;
      const current=()=>this._vgProfileRequestToken===token&&Editor.Selection.getSelected('node')?.length===1&&Editor.Selection.getSelected('node')[0]===uuid;
      this._vgBakeBusy=true;render(this);
      if(this.$.vgTextureStatus)this.$.vgTextureStatus.textContent='Baking texture…';
      try{
        const result=await Editor.Message.request('cocos-splines','bake-geometry-graph-texture',options,uuid);
        if(current()&&this.$.vgTextureStatus)this.$.vgTextureStatus.textContent=result?.canceled?'Canceled.':String(result?.message||result?.error||'Texture Bake failed.');
      }catch(error){if(current()&&this.$.vgTextureStatus)this.$.vgTextureStatus.textContent=String(error?.message||error);}
      finally{this._vgBakeBusy=false;if(this._vgGraphJson!==null){if(!current()&&this.$.vgTextureStatus)this.$.vgTextureStatus.textContent='';render(this);}}
    })());
    this.$?.vgBake?.addEventListener('click',()=>bakeMesh(false));
    this.$?.vgBakeChunks?.addEventListener('click',()=>bakeMesh(true));
    this.$?.vgRefresh?.addEventListener('click',()=>void refreshAsset(this));
    this.$?.vgProfile?.addEventListener('click',()=>void (async()=>{
      if(this._vgProfileBusy||this._vgSharedBusy||this._vgSharedDraft)return;
      const token=this._vgProfileRequestToken;
      let message='',isError=false;
      this._vgProfileBusy=true;render(this);
      try{
        const response=await Editor.Message.request('cocos-splines','profile-geometry-graph');
        if(token!==this._vgProfileRequestToken)return;
        if(!response?.ok)throw Error(response?.error||'Unable to profile Geometry Graph.');
        const formatted=formatGeometryGraphProfile(response.profile);
        this._vgProfile=response.profile;
        if(this.$?.vgProfileReport)this.$.vgProfileReport.textContent=formatted;
        message='Cold / Warm per-node profiling complete. No graph JSON was written.';
      }catch(error){
        if(token!==this._vgProfileRequestToken)return;
        this._vgProfile=null;
        message=String(error?.message||error);isError=true;
      }finally{
        this._vgProfileBusy=false;render(this);
        if(token===this._vgProfileRequestToken&&message)
          status(this,message,isError);
      }
    })());
    this.$?.vgRollLodProfile?.addEventListener('click',()=>void (async()=>{
      if(this._vgProfileBusy||this._vgSharedBusy||this._vgSharedDraft||
         this._vgTextureMulti||this._vgAuthoredDraft||this._vgAuthoredBusy)return;
      const selected=()=>Editor.Selection?.getSelected?.('node')||[];
      const ids=selected(),uuid=ids.length===1?ids[0]:null;
      if(!uuid){status(this,'Select exactly one Geometry Graph Renderer Node.',true);return;}
      const token=this._vgProfileRequestToken;
      const current=()=>token===this._vgProfileRequestToken&&selected().length===1&&
        selected()[0]===uuid&&!this._vgSharedDraft&&!this._vgAuthoredDraft&&!this._vgTextureMulti;
      let message='',isError=false;
      this._vgProfile=null;this._vgProfileBusy=true;render(this);
      try{
        const response=await Editor.Message.request('cocos-splines','profile-geometry-graph-roll-lod',uuid);
        if(!current())return;
        if(!response?.ok)throw Error(response?.error||'Unable to analyze Roll LOD.');
        formatRollLodProfile(response.profile);
        this._vgProfile={rollLod:response.profile};
        message='Roll LOD manual snapshot complete. No graph JSON was written.';
      }catch(error){
        if(!current())return;
        this._vgProfile=null;message=String(error?.message||error);isError=true;
      }finally{
        this._vgProfileBusy=false;
        if(this._vgGraphJson!==null)render(this);
        if(current()&&message)status(this,message,isError);
      }
    })());
    this.$?.vgEditShared?.addEventListener('click',()=>void (async()=>{
      if(!this._vgShared||this._vgSharedDraft||this._vgSharedBusy)return;
      const token=this._vgRequestToken;
      this._vgSharedBusy=true;render(this);
      try{
        const info=await Editor.Message.request('cocos-splines','begin-shared-geometry-graph-edit');
        if(token!==this._vgRequestToken||!this._vgShared)return;
        if(!info?.ok)throw Error(info?.error||'Cannot open shared asset draft.');
        graph.parseGraph(info.graphJson);
        this._vgSharedDraft={nodeUuid:info.nodeUuid,assetUuid:info.assetUuid,
          sha256:info.sha256,initialGraphJson:info.graphJson,graphJson:info.graphJson};
        this._vgProfile=null;
        this._vgProfileRequestToken=(this._vgProfileRequestToken||0)+1;
        this._vgSharedReview=null;
        this._vgGraphJson=info.graphJson;this._vgSelected=null;this._vgPending=null;
        render(this);
        status(this,'Editing a temporary shared draft. Save requires confirmation and changes the source JSON file.');
      }catch(error){
        if(token===this._vgRequestToken)status(this,String(error?.message||error),true);
      }finally{
        const message=this.$?.vgStatus?.textContent,wasError=this._vgStatusError;
        this._vgSharedBusy=false;render(this);
        if(message)status(this,message,wasError);
      }
    })());
    this.$?.vgSaveShared?.addEventListener('click',()=>void (async()=>{
      const draft=this._vgSharedDraft;
      if(!draft||this._vgSharedBusy)return;
      const token=this._vgRequestToken;
      this._vgSharedBusy=true;render(this);
      try{
        const result=await Editor.Message.request('cocos-splines',
          'save-shared-geometry-graph-edit',{nodeUuid:draft.nodeUuid,
            assetUuid:draft.assetUuid,sha256:draft.sha256,graphJson:draft.graphJson});
        if(token!==this._vgRequestToken||this._vgSharedDraft!==draft)return;
        if(result?.canceled){status(this,'Save canceled. Draft retained.');return;}
        if(!result?.ok){
          if(result?.conflict)
            throw Error('Shared JSON changed on disk. Choose Compare with Source to review differences without losing your draft.');
          throw Error(result?.error||'Shared JSON save failed.');
        }
        this._vgSharedDraft=null;
        this._vgSharedReview=null;
        this._vgGraphJson=result.graphJson;
        this._vgPending=null;
        render(this);
        status(this,result.message||'Shared JSON saved.');
      }catch(error){
        if(token===this._vgRequestToken&&this._vgSharedDraft===draft)
          status(this,String(error?.message||error),true);
      }finally{
        const message=this.$?.vgStatus?.textContent,wasError=this._vgStatusError;
        this._vgSharedBusy=false;render(this);
        if(message)status(this,message,wasError);
      }
    })());
    this.$?.vgDiscardShared?.addEventListener('click',()=>{
      if(!this._vgSharedDraft||this._vgSharedBusy)return;
      this._vgSharedDraft=null;this._vgSharedReview=null;
      this._vgPending=null;this._vgSelected=null;
      this._vgGraphJson='Asset loading';render(this);
      void refreshAsset(this);
    });
    this.$?.vgReviewShared?.addEventListener('click',()=>void (async()=>{
      const draft=this._vgSharedDraft;
      if(!draft||this._vgSharedBusy)return;
      const token=this._vgRequestToken;
      this._vgSharedBusy=true;render(this);
      try{
        const latest=await Editor.Message.request('cocos-splines',
          'begin-shared-geometry-graph-edit');
        if(token!==this._vgRequestToken||this._vgSharedDraft!==draft)return;
        if(!latest?.ok)throw Error(latest?.error||'Cannot read latest source.');
        if(latest.assetUuid!==draft.assetUuid||latest.nodeUuid!==draft.nodeUuid)
          throw Error('Graph asset selection changed. Review canceled.');
        graph.parseGraph(latest.graphJson);
        this._vgSharedReview={sha256:latest.sha256,graphJson:latest.graphJson};
        render(this);
        status(this,'Source comparison updated. Draft remains untouched.');
      }catch(error){
        if(token===this._vgRequestToken&&this._vgSharedDraft===draft)
          status(this,String(error?.message||error),true);
      }finally{
        const message=this.$?.vgStatus?.textContent,wasError=this._vgStatusError;
        this._vgSharedBusy=false;render(this);
        if(message)status(this,message,wasError);
      }
    })());
    this.$?.vgRebaseShared?.addEventListener('click',()=>{
      const draft=this._vgSharedDraft,review=this._vgSharedReview;
      if(!draft||!review||this._vgSharedBusy)return;
      try{
        if(review.sha256===draft.sha256)
          throw Error('Source has not changed. No rebase needed.');
        const analysis=conflict.analyzeSharedGraphChanges(
          draft.initialGraphJson,draft.graphJson,review.graphJson);
        if(!analysis.canRebase)throw Error('Conflicting graph changes. Automatic rebase blocked.');
        draft.initialGraphJson=review.graphJson;
        draft.graphJson=analysis.mergedGraphJson;
        draft.sha256=review.sha256;
        this._vgGraphJson=draft.graphJson;
        this._vgSharedReview=null;
        this._vgPending=null;
        render(this);
        status(this,'Draft rebased onto the reviewed source. Save Shared JSON still requires confirmation.');
      }catch(error){status(this,String(error?.message||error),true);}
    });
    const insert=type=>{
      try{
        const view=graph.parseGraph(this._vgGraphJson);
        const outputId=activeOutputId(view,this._vgSelected);
        const generator=view.map.get(view.map.get(outputId)?.input);
        if(!generator||!['ribbon','tube','extrude','meshDeform'].includes(generator.type))
          throw Error('Missing selected mesh generator.');
        editGraph(this,'insert',{type,before:generator.id});
      }catch(error){status(this,String(error?.message||error),true);}
    };
    this.$.vgAddOffset.addEventListener('click',()=>insert('offset'));
    this.$.vgAddWidth.addEventListener('click',()=>insert('width'));
    this.$?.vgAddTransform?.addEventListener('click',()=>insert('transform'));
    this.$?.vgAddNoise?.addEventListener('click',()=>insert('noise'));
    this.$?.vgAddReverse?.addEventListener('click',()=>insert('reverse'));
    this.$?.vgAddClip?.addEventListener('click',()=>insert('clip'));
    this.$?.vgAddResample?.addEventListener('click',()=>insert('resample'));
    this.$?.vgAddMergePath?.addEventListener('click',()=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      try{
        const view=graph.parseGraph(this._vgGraphJson);
        const generator=view.map.get(view.map.get(activeOutputId(view,this._vgSelected))?.input);
        if(!generator||!['ribbon','tube','extrude','meshDeform'].includes(generator.type))
          throw Error('Select a mesh generator or output for Merge Path.');
        const selected=view.map.get(this._vgSelected);
        const sourceId=selected&&graph.TYPES[selected.type].output==='path'&&selected.id!==generator.input?selected.id:undefined;
        editGraph(this,'add-merge-path',{before:generator.id,sourceId});
      }catch(error){status(this,String(error?.message||error),true);}
    });
    this.$?.vgAddConform?.addEventListener('click',()=>insert('conform'));
    this.$?.vgAddMergeMesh?.addEventListener('click',()=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      try{
        const view=graph.parseGraph(this._vgGraphJson),selected=view.map.get(this._vgSelected);
        const output=view.map.get(activeOutputId(view,this._vgSelected));
        const sourceId=selected&&selected.type!=='output'&&graph.TYPES[selected.type].output==='mesh'&&selected.id!==output.input?selected.id:undefined;
        editGraph(this,'add-merge-mesh',{before:output.id,sourceId});
      }catch(error){status(this,String(error?.message||error),true);}
    });
    this.$?.vgSwitchGenerator?.addEventListener('click',()=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      try{
        const view=graph.parseGraph(this._vgGraphJson);
        const outputId=activeOutputId(view,this._vgSelected);
        const generator=view.map.get(view.map.get(outputId)?.input);
        if(!generator||!['ribbon','tube','extrude','meshDeform'].includes(generator.type))
          throw Error('Output mesh generator is missing.');
        editGraph(this,'replace-generator',{
          type:generator.type==='tube'?'ribbon':'tube',outputId,
        });
      }catch(error){status(this,String(error?.message||error),true);}
    });
    this.$?.vgUseExtrude?.addEventListener('click',()=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      const view=graph.parseGraph(this._vgGraphJson);
      editGraph(this,'replace-generator',{
        type:'extrude',outputId:activeOutputId(view,this._vgSelected),
      });
    });
    this.$?.vgAttachMesh?.addEventListener('click',()=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      editGraph(this,'attach-mesh-asset',{id:this._vgSelected});
    });
    this.$?.vgDetachMesh?.addEventListener('click',()=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      editGraph(this,'detach-mesh-asset',{id:this._vgSelected});
    });
    this.$?.vgUseDeform?.addEventListener('click',()=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      const view=graph.parseGraph(this._vgGraphJson);
      editGraph(this,'replace-generator',{
        type:'meshDeform',outputId:activeOutputId(view,this._vgSelected),
      });
    });
    this.$?.vgAddOutput?.addEventListener('click',()=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      const view=graph.parseGraph(this._vgGraphJson);
      editGraph(this,'add-output',{
        fromOutputId:activeOutputId(view,this._vgSelected),
      });
    });
    for(const key of ['vgBranchText','vgBranchMap'])this.$?.[key]?.addEventListener('input',()=>clearBranchPreview(this,'Preview required.'));
    this.$?.vgCopyBranch?.addEventListener('click',()=>{
      try{
        const view=graph.parseGraph(this._vgGraphJson),outputId=activeOutputId(view,this._vgSelected);
        this.$.vgBranchText.value=graph.exportGraphBranch(view,outputId);
        clearBranchPreview(this,'Branch copied to text field. Select and copy the JSON.');
        this.$.vgBranchText.select?.();
      }catch(error){clearBranchPreview(this,String(error?.message||error));}
    });
    this.$?.vgPreviewPaste?.addEventListener('click',()=>{
      clearBranchPreview(this);
      if(!branchPasteAllowed(this))return;
      try{
        const text=this.$.vgBranchText.value,mapping=this.$.vgBranchMap.value;
        const plan=graph.planPasteGraphBranch(graph.parseGraph(this._vgGraphJson),text,mapping);
        this._vgBranchPreview={graphJson:this._vgGraphJson,dump:this._splineDump,text,mapping,plan};
        this.$.vgPasteBranch.disabled=false;
        this.$.vgBranchStatus.textContent=['New Output: '+plan.outputId+' · '+plan.addedCount+' new nodes',
          ...plan.bindings.map(b=>b.type+' '+b.from+' → '+b.to+' · '+(b.reused?'reuse ':'new ')+b.nodeId),
          'Verify destination Spline, Mesh and Profile/Material asset bindings. Paste does not copy assets.'].join('\n');
      }catch(error){clearBranchPreview(this,String(error?.message||error));}
    });
    this.$?.vgPasteBranch?.addEventListener('click',()=>{
      const p=this._vgBranchPreview;
      if(!p||!branchPasteAllowed(this)||p.graphJson!==this._vgGraphJson||p.dump!==this._splineDump||
        p.text!==this.$.vgBranchText.value||p.mapping!==this.$.vgBranchMap.value){
        clearBranchPreview(this,'Graph or clipboard changed. Preview again.');return;
      }
      clearBranchPreview(this);
      try{
        const plan=graph.planPasteGraphBranch(graph.parseGraph(this._vgGraphJson),p.text,p.mapping);
        if(!commitProperty(this,'graphJson',plan.json))return;
        setGraphSelection(this,plan.outputId);this._vgPending=null;this._vgPreviewLayout=null;
        render(this);
        clearBranchPreview(this,'Pasted '+plan.outputId+'. Check destination asset bindings.');
      }catch(error){clearBranchPreview(this,String(error?.message||error));}
    });
    this.$?.vgDuplicateBranch?.addEventListener('click',()=>{
      if(this._vgDrag||this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      try{
        const view=graph.parseGraph(this._vgGraphJson);
        editGraph(this,'duplicate-output-branch',{fromOutputId:activeOutputId(view,this._vgSelected)});
      }catch(error){status(this,String(error?.message||error),true);}
    });
    this.$?.vgAddSplineOutput?.addEventListener('click',()=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      editGraph(this,'add-spline-output',{fromOutputId:activeOutputId(graph.parseGraph(this._vgGraphJson),this._vgSelected)});
    });
    this.$?.vgDefaultOutput?.addEventListener('click',()=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      editGraph(this,'set-default-output',{id:this._vgSelected});
    });
    this.$?.vgRemoveOutput?.addEventListener('click',()=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft)return;
      editGraph(this,'remove-output',{id:this._vgSelected});
    });
    this.$.vgRemove.addEventListener('click',()=>{
      if(this._vgSelected)editGraph(this,'remove',{id:this._vgSelected});
    });
    this.$.vgAuto.addEventListener('click',()=>{
      if(this._vgShared||this._vgSharedBusy)return;
      commitLayout(this,'{}');
      if(this.$?.vgViewport){this.$.vgViewport.scrollLeft=0;this.$.vgViewport.scrollTop=0;refreshGraphMinimap(this);}
    });
    this.$?.vgViewport?.addEventListener('scroll',()=>refreshGraphMinimap(this));
    this.$?.vgMinimap?.addEventListener('click',event=>{
      // Use the actual SVG bounds, not the bordered button or nominal size.
      const svg=this.$.vgMinimap.querySelector?.('.spl-vg-mini-svg'),rect=svg?.getBoundingClientRect?.();
      if(!rect||rect.width<=0||rect.height<=0||!Number.isFinite(event.clientX)||!Number.isFinite(event.clientY))return;
      panGraphMinimap(this,(event.clientX-rect.left)*graph.MINIMAP.width/rect.width,
        (event.clientY-rect.top)*graph.MINIMAP.height/rect.height);
    });
    this.$?.vgMinimap?.addEventListener('keydown',event=>{
      const v=this.$?.vgViewport,state=this._vgMinimapState;
      if(!v||!state||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
      event.preventDefault?.();
      const p=graphViewportState(this),step=(event.shiftKey?240:80)/(this._vgZoom||1),t=graph.graphMinimapTransform(state.size);
      const x=p.x+p.width/2+(event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0);
      const y=p.y+p.height/2+(event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0);
      panGraphMinimap(this,t.x+x*t.scale,t.y+y*t.scale);
    });
    this.$?.vgFocusMode?.addEventListener('change',event=>{
      const mode=event?.target?.value;
      if(!graph.FOCUS_MODES.includes(mode)||!this._vgMinimapState)return;
      this._vgFocusMode=mode;render(this);
    });
    this.$?.vgFocusCenter?.addEventListener('click',()=>centerGraphFocus(this));
    this.$?.vgZoomOut?.addEventListener('click',()=>changeGraphZoom(this,(this._vgZoom||1)/graph.GRAPH_ZOOM.step));
    this.$?.vgZoomIn?.addEventListener('click',()=>changeGraphZoom(this,(this._vgZoom||1)*graph.GRAPH_ZOOM.step));
    this.$?.vgZoomReset?.addEventListener('click',()=>changeGraphZoom(this,1));
    this.$?.vgFitGraph?.addEventListener('click',()=>fitGraphView(this,false));
    this.$?.vgFitFocus?.addEventListener('click',()=>fitGraphView(this,true));
    this.$?.vgJump?.addEventListener('change',event=>{
      try{focusGraphNode(this,event?.target?.value??this.$.vgJump.value);}
      catch(error){status(this,String(error?.message||error),true);}
    });
    this.$?.vgRemovePreview?.addEventListener('click',()=>{
      clearRemovalPreview(this);
      if(!batchEditAllowed(this))return;
      try{
        const plan=graph.planBatchGraphRemoval(this._vgGraphJson,graphGroupIds(this));
        this._vgRemovalPreview={graphJson:this._vgGraphJson,dump:this._splineDump,
          draft:this._vgSharedDraft,selection:batchSelectionSignature(this)};
        this.$.vgRemoveApply.disabled=false;
        this.$.vgRemoveStatus.textContent=[
          'Selected removal: '+plan.removed.join(', '),
          'Additional unreachable nodes: '+(plan.pruned.join(', ')||'none'),
          'Repaired wires: '+plan.rewired.length,
          ...plan.rewired.map(r=>r.target+'.'+r.port+': '+r.from+' → '+r.to),
          'All existing Outputs and default Output are preserved. Review before applying.'
        ].join('\n');
      }catch(error){clearRemovalPreview(this,String(error?.message||error));}
    });
    this.$?.vgRemoveApply?.addEventListener('click',()=>{
      const p=this._vgRemovalPreview;
      if(!removalPreviewMatches(this,p)){clearRemovalPreview(this,'Graph or selection changed. Preview again.');return;}
      clearRemovalPreview(this);
      try{
        const plan=graph.planBatchGraphRemoval(this._vgGraphJson,graphGroupIds(this));
        if(!commitProperty(this,'graphJson',plan.json))return;
        setGraphSelection(this,null);this._vgPending=null;this._vgPreviewLayout=null;
        render(this);
        clearRemovalPreview(this,'Removed '+plan.removed.length+' selected and '+plan.pruned.length+' unreachable nodes.');
      }catch(error){clearRemovalPreview(this,String(error?.message||error));}
    });
    this.$?.vgBatchKey?.addEventListener('change',()=>clearBatchPreview(this,'Preview required.'));
    this.$?.vgBatchValue?.addEventListener('input',()=>clearBatchPreview(this,'Preview required.'));
    this.$?.vgBatchPreview?.addEventListener('click',()=>{
      clearBatchPreview(this);
      if(!batchEditAllowed(this))return;
      try{
        const key=this.$.vgBatchKey.value,text=this.$.vgBatchValue.value;
        if(typeof text!=='string'||!text.trim()||text.length>64)throw Error('Enter a JSON scalar value.');
        let value;try{value=JSON.parse(text);}catch{throw Error('Enter a valid JSON number, Boolean or null.');}
        if(value!==null&&typeof value!=='number'&&typeof value!=='boolean')throw Error('Only number, Boolean or null values are supported.');
        const plan=graph.planBatchGraphParameter(this._vgGraphJson,graphGroupIds(this),key,value);
        if(!plan.changes.length){clearBatchPreview(this,'No changes needed.');return;}
        this._vgBatchPreview={graphJson:this._vgGraphJson,dump:this._splineDump,draft:this._vgSharedDraft,
          selection:batchSelectionSignature(this),key,text,value};
        this.$.vgBatchApply.disabled=false;
        const show=v=>v===null?'(unset)':String(v);
        this.$.vgBatchStatus.textContent=[key+' · '+plan.changes.length+' changed nodes',
          ...plan.changes.map(c=>c.id+': '+show(c.before)+' → '+show(c.after))].join('\n');
      }catch(error){clearBatchPreview(this,String(error?.message||error));}
    });
    this.$?.vgBatchApply?.addEventListener('click',()=>{
      const p=this._vgBatchPreview;
      if(!batchPreviewMatches(this,p)){clearBatchPreview(this,'Selection, graph or value changed. Preview again.');return;}
      clearBatchPreview(this);
      try{
        const plan=graph.planBatchGraphParameter(this._vgGraphJson,graphGroupIds(this),p.key,p.value);
        if(!plan.changes.length||!commitProperty(this,'graphJson',plan.json))return;
        this._vgPending=null;this._vgPreviewLayout=null;
        render(this);
        clearBatchPreview(this,'Applied '+p.key+' to '+plan.changes.length+' nodes.');
      }catch(error){clearBatchPreview(this,String(error?.message||error));}
    });
    this.$?.vgArrangeMode?.addEventListener('change',()=>renderGroupControls(this,this._vgMinimapState?.view));
    this.$?.vgArrange?.addEventListener('click',()=>{
      if(!groupLayoutAllowed(this))return;
      try{
        const next=graph.arrangeGraphNodes(this._vgLayoutJson,this._vgGraphJson,graphGroupIds(this),this.$.vgArrangeMode.value);
        if(next===this._vgLayoutJson){status(this,'Selected nodes are already arranged.');return;}
        commitLayout(this,next);
      }catch(error){status(this,String(error?.message||error),true);}
    });
    this.$?.vgSelectAll?.addEventListener('click',()=>{
      const view=this._vgMinimapState?.view;if(!view||this._vgDrag)return;
      setGraphSelection(this,this._vgSelected||view.ordered[0].id,view.ordered.map(n=>n.id));
      this._vgPending=null;render(this);
    });
    this.$?.vgClearGroup?.addEventListener('click',()=>{
      if(this._vgDrag)return;
      setGraphSelection(this,this._vgSelected);this._vgPending=null;render(this);
    });
    this.$.vgStage.addEventListener('click',event=>{
      if(this._vgIgnoreClick){this._vgIgnoreClick=false;return;}
      if(this._vgDrag)return;
      const socket=closest(event.target,'[data-socket]');
      if(socket){
        if((this._vgShared&&!this._vgSharedDraft)||this._vgSharedBusy)return;
        const id=socket.dataset.node;
        if(socket.dataset.socket==='out'){
          this._vgPending=id;setGraphSelection(this,id);render(this);
        }else if(this._vgPending){
          const port=socket.dataset.port??(socket.dataset.socket==='mesh-in'?'meshInput':socket.dataset.socket==='path-b-in'?'pathInputB':socket.dataset.socket==='mesh-b-in'?'meshInputB':'input');
          editGraph(this,'connect',{source:this._vgPending,target:id,port});
        }else status(this,'Click an output socket first, then an input socket.',true);
        return;
      }
      const card=closest(event.target,'.spl-vg-card');
      if(card){this._vgPending=null;toggleGraphSelection(this,card.dataset.node,!!(event.ctrlKey||event.metaKey||event.shiftKey));render(this);}
    });
    this.$.vgProperties.addEventListener('click',event=>{
      const rollButton=closest(event.target,'[data-roll-action]');
      if(rollButton){
        if(!rollEditAllowed(this)||rollButton.disabled||this._vgRollDrag)return;
        const action=rollButton.dataset.rollAction;
        if(action==='enable')editGraph(this,'roll-keys-enable',{id:this._vgSelected});
        else if(action==='add'||action==='remove')editGraph(this,'roll-key-'+action,{id:this._vgSelected,index:Number(rollButton.dataset.rollIndex)});
        return;
      }
      const profileButton=closest(event.target,'[data-profile-action]');
      if(profileButton){
        if((this._vgShared&&!this._vgSharedDraft)||this._vgSharedBusy||!this._vgSelected||profileButton.disabled)return;
        const kind=profileButton.dataset.profileAction;
        if(kind==='enable'||kind==='disable')editGraph(this,'profile-keys-'+kind,{id:this._vgSelected});
        else if(kind==='add'||kind==='remove')editGraph(this,'profile-key-'+kind,{id:this._vgSelected,index:Number(profileButton.dataset.profileIndex)});
        return;
      }
      const button=closest(event.target,'[data-width-action]');
      if((this._vgShared&&!this._vgSharedDraft)||this._vgSharedBusy||
         !button||!this._vgSelected||button.disabled)return;
      const kind=button.dataset.widthAction;
      if(kind==='enable')editGraph(this,'width-keys-enable',{id:this._vgSelected});
      else if(kind==='add')editGraph(this,'width-key-add',{id:this._vgSelected});
      else if(kind==='remove')editGraph(this,'width-key-remove',{
        id:this._vgSelected,index:Number(button.dataset.widthIndex)});
    });
    this.$.vgProperties.addEventListener('change',event=>{
      if((this._vgShared&&!this._vgSharedDraft)||this._vgSharedBusy||!this._vgSelected)return;
      const rollInput=closest(event.target,'[data-roll-field]');
      if(rollInput){
        if(!rollEditAllowed(this)||this._vgRollDrag||rollInput.disabled)return;
        try{
          const keys=graph.parseGraph(this._vgGraphJson).map.get(this._vgSelected)?.frameRollKeys;
          const index=Number(rollInput.dataset.rollIndex),field=rollInput.dataset.rollField;
          if(!keys||!Number.isInteger(index)||!keys[index]||!['progress','degrees'].includes(field)||
             String(rollInput.value).trim()===''||!Number.isFinite(Number(rollInput.value)))
            throw Error('Invalid Roll key input.');
          editGraph(this,'roll-key-set',{id:this._vgSelected,index,...keys[index],[field]:Number(rollInput.value)});
        }catch(error){status(this,String(error?.message||error),true);}
        return;
      }
      const materialInput=closest(event.target,'[data-profile-materials]');
      if(materialInput){
        try{const value=materialInput.value.trim();
          if(value.length>4096)throw Error('Profile material mapping too large.');
          editGraph(this,'profile-materials-set',{id:this._vgSelected,value:value?JSON.parse(value):null});
        }catch(error){status(this,String(error?.message||error),true);}
        return;
      }
      const profileInput=closest(event.target,'[data-profile-field]');
      if(profileInput){
        const keys=graph.parseGraph(this._vgGraphJson).map.get(this._vgSelected)?.profileKeys;
        const index=Number(profileInput.dataset.profileIndex),field=profileInput.dataset.profileField;
        if(!keys||!Number.isInteger(index)||!keys[index]||!['progress','slot'].includes(field)||
           profileInput.value===''||!Number.isFinite(Number(profileInput.value))){
          status(this,'Invalid Profile key input.',true);return;
        }
        editGraph(this,'profile-key-set',{id:this._vgSelected,index,...keys[index],[field]:Number(profileInput.value)});
        return;
      }
      const widthInput=closest(event.target,'[data-width-field]');
      if(widthInput){
        const keys=graph.parseGraph(this._vgGraphJson).map.get(this._vgSelected)?.widthKeys;
        const index=Number(widthInput.dataset.widthIndex);
        const field=widthInput.dataset.widthField;
        if(!keys||!Number.isInteger(index)||!keys[index]||
           !['progress','multiplier'].includes(field)||widthInput.value===''||
           !Number.isFinite(Number(widthInput.value))){
          status(this,'Invalid Width key input.',true);return;
        }
        const next={...keys[index],[field]:Number(widthInput.value)};
        editGraph(this,'width-key-set',{id:this._vgSelected,index,...next});
        return;
      }
      const input=closest(event.target,'[data-graph-param]');
      if(!input)return;
      const key=input.dataset.graphParam;
      const optionalTaper=key==='midMultiplier'||key==='endMultiplier';
      if(input.value===''&&!optionalTaper&&key!=='capEnds'){
        status(this,'Graph parameter cannot be empty.',true);return;
      }
      editGraph(this,'param',{id:this._vgSelected,key,
        value:key==='capEnds'?!!input.checked:
          (optionalTaper&&input.value==='')?null:Number(input.value)});
    });
    this.$.vgProperties.addEventListener('pointerdown',event=>{
      if(this._vgSharedBusy||this._vgShared&&!this._vgSharedDraft||
         event.button!==0||!this._vgSelected)return;
      const rollHandle=closest(event.target,'[data-roll-key]');
      if(rollHandle){
        if(!rollEditAllowed(this)||this._vgRollDrag||this._vgWidthDrag)return;
        try{
          const node=graph.parseGraph(this._vgGraphJson).map.get(this._vgSelected);
          const keys=node?.frameRollKeys,index=Number(rollHandle.dataset.rollKey);
          if(!keys||!Number.isInteger(index)||!keys[index])return;
          const mode=node.frameRollMode,limit=graph.rollCurvePlot(keys,mode).limit;
          this._vgRollDrag={id:this._vgSelected,index,keys,mode,limit,base:this._vgGraphJson,
            dump:this._splineDump,draft:this._vgSharedDraft,pointerId:event.pointerId,preview:null};
          this.$.vgProperties.setPointerCapture?.(event.pointerId);
          event.preventDefault?.();
        }catch(error){cancelRollDrag(this);status(this,String(error?.message||error),true);}
        return;
      }
      if(this._vgRollDrag)return;
      const handle=closest(event.target,'[data-width-key]');
      if(!handle)return;
      const keys=graph.parseGraph(this._vgGraphJson).map.get(this._vgSelected)?.widthKeys;
      const index=Number(handle.dataset.widthKey);
      if(!keys||!Number.isInteger(index)||!keys[index])return;
      this._vgWidthDrag={id:this._vgSelected,index,keys,base:this._vgGraphJson,
        pointerId:event.pointerId,preview:null};
      this.$.vgProperties.setPointerCapture?.(event.pointerId);
      event.preventDefault?.();
    });
    this.$.vgProperties.addEventListener('pointermove',event=>{
      const roll=this._vgRollDrag;
      if(roll){
        if(roll.pointerId!==event.pointerId)return;
        if(!rollDragCurrent(this,roll)){cancelRollDrag(this);render(this);return;}
        const svg=this.$.vgProperties.querySelector?.('.spl-vg-roll-svg');
        const rect=svg?.getBoundingClientRect?.();
        if(!rect||rect.width<=0||rect.height<=0)return;
        const x=(event.clientX-rect.left)/rect.width*320,y=(event.clientY-rect.top)/rect.height*140;
        if(!Number.isFinite(x)||!Number.isFinite(y))return;
        const i=roll.index,keys=roll.keys;
        const progress=i===0?0:i===keys.length-1?1:Math.max(keys[i-1].progress+.001,
          Math.min(keys[i+1].progress-.001,Math.round((x-20)/280*1000)/1000));
        const degrees=Math.max(-roll.limit,Math.min(roll.limit,Math.round((70-y)/54*roll.limit*10)/10));
        roll.preview={progress,degrees};
        const positions=keys.map((k,j)=>j===i?roll.preview:k);
        const plot=graph.rollCurvePlot(positions,roll.mode,roll.limit);
        const circle=svg.querySelector?.('[data-roll-key="'+i+'"]');
        circle?.setAttribute?.('cx',plot.points[i].x);circle?.setAttribute?.('cy',plot.points[i].y);
        svg.querySelector?.('[data-roll-line]')?.setAttribute?.('d',plot.path);
        return;
      }
      const drag=this._vgWidthDrag;
      if(!drag||drag.pointerId!==event.pointerId)return;
      const svg=this.$.vgProperties.querySelector?.('.spl-vg-width-svg');
      const rect=svg?.getBoundingClientRect?.();
      if(!rect||rect.width<=0||rect.height<=0)return;
      const rawProgress=Math.max(0,Math.min(1,
        ((event.clientX-rect.left)/rect.width*320-20)/280));
      const rawScale=.01+(124-(event.clientY-rect.top)/rect.height*140)/100*19.99;
      const scale=Math.max(.01,Math.min(20,
        Math.round(rawScale*1000)/1000));
      const i=drag.index,keys=drag.keys;
      const progress=i===0?0:i===keys.length-1?1:Math.max(
        keys[i-1].progress+.001,Math.min(keys[i+1].progress-.001,
          Math.round(rawProgress*1000)/1000));
      if(!Number.isFinite(progress)||!Number.isFinite(scale))return;
      drag.preview={progress,multiplier:scale};
      const positions=keys.map((k,j)=>j===i?drag.preview:k);
      const px=k=>(20+k.progress*280).toFixed(3);
      const py=k=>(124-(k.multiplier-.01)/19.99*100).toFixed(3);
      const circle=svg.querySelector?.('[data-width-key="'+i+'"]');
      circle?.setAttribute?.('cx',px(drag.preview));
      circle?.setAttribute?.('cy',py(drag.preview));
      svg.querySelector?.('[data-width-line]')?.setAttribute?.('points',
        positions.map(k=>px(k)+','+py(k)).join(' '));
    });
    const finishWidthDrag=event=>{
      const roll=this._vgRollDrag;
      if(roll){
        if(roll.pointerId!==event.pointerId)return;
        const valid=rollDragCurrent(this,roll),value=roll.preview,old=roll.keys[roll.index];
        cancelRollDrag(this);
        if(event.type==='pointerup'&&valid&&value&&(value.progress!==old.progress||value.degrees!==old.degrees)){
          // Restore the committed chart first; failed validation cannot leave a phantom preview.
          render(this);
          editGraph(this,'roll-key-set',{id:roll.id,index:roll.index,...value});
        }else render(this);
        return;
      }
      const drag=this._vgWidthDrag;
      if(!drag||drag.pointerId!==event.pointerId)return;
      this._vgWidthDrag=null;
      this.$.vgProperties.releasePointerCapture?.(event.pointerId);
      const value=drag.preview,old=drag.keys[drag.index];
      if(event.type==='pointerup'&&value&&drag.base===this._vgGraphJson&&
         drag.id===this._vgSelected&&
         (value.progress!==old.progress||value.multiplier!==old.multiplier))
        editGraph(this,'width-key-set',{id:drag.id,index:drag.index,...value});
      else render(this);
    };
    this.$.vgProperties.addEventListener('pointerup',finishWidthDrag);
    this.$.vgProperties.addEventListener('pointercancel',finishWidthDrag);
    this.$.vgProperties.addEventListener('lostpointercapture',event=>{if(this._vgRollDrag)finishWidthDrag(event);});
    this.$.vgStage.addEventListener('pointerdown',event=>{
      const handle=closest(event.target,'[data-drag]');
      if(this._vgShared||this._vgSharedBusy||this._vgTextureMulti||this._vgDrag||!handle||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey)return;
      try{
        const id=handle.dataset.drag;
        const positions=graph.parseLayout(this._vgLayoutJson,this._vgGraphJson);
        if(!Object.hasOwn(positions,id))return;
        const ids=graphGroupIds(this);
        setGraphSelection(this,id,ids.includes(id)?ids:[]);
        this._vgPending=null;
        this._vgDrag={id,ids:graphGroupIds(this),graphJson:this._vgGraphJson,layoutJson:this._vgLayoutJson,dump:this._splineDump,startX:event.clientX,startY:event.clientY,
          x:positions[id].x,y:positions[id].y,preview:null,moved:false,
          scrollX:this.$?.vgViewport?.scrollLeft||0,scrollY:this.$?.vgViewport?.scrollTop||0,
          zoom:this._vgZoom||1,pointerId:event.pointerId};
        renderCameraControls(this);renderGroupControls(this,this._vgMinimapState?.view);
        this.$.vgStage.setPointerCapture?.(event.pointerId);
        event.preventDefault?.();
      }catch(error){status(this,String(error?.message||error),true);}
    });
    this.$.vgStage.addEventListener('pointermove',event=>{
      const drag=this._vgDrag;
      if(!drag||drag.pointerId!==event.pointerId)return;
      try{
        const dx=graph.graphDragDelta(event.clientX-drag.startX,(this.$?.vgViewport?.scrollLeft||0)-drag.scrollX,drag.zoom),
          dy=graph.graphDragDelta(event.clientY-drag.startY,(this.$?.vgViewport?.scrollTop||0)-drag.scrollY,drag.zoom);
        if(Math.abs(dx)>2||Math.abs(dy)>2)drag.moved=true;
        drag.preview=graph.moveGraphNodes(drag.layoutJson,drag.graphJson,drag.ids,dx,dy);
        this._vgPreviewLayout=drag.preview;render(this);
      }catch(error){status(this,String(error?.message||error),true);}
    });
    const finish=event=>{
      const drag=this._vgDrag;
      if(!drag||drag.pointerId!==event.pointerId)return;
      this._vgDrag=null;
      this.$.vgStage.releasePointerCapture?.(event.pointerId);
      if(event.type==='pointercancel'||!drag.moved||drag.dump!==this._splineDump||drag.graphJson!==this._vgGraphJson||drag.layoutJson!==this._vgLayoutJson||this._vgSharedBusy||this._vgTextureMulti){
        this._vgPreviewLayout=null;render(this);return;
      }
      this._vgIgnoreClick=true;
      commitLayout(this,drag.preview||this._vgLayoutJson);
    };
    this.$.vgStage.addEventListener('pointerup',finish);
    this.$.vgStage.addEventListener('pointercancel',finish);
    this.$.vgStage.addEventListener('keydown',event=>{
      if(this._vgShared||this._vgSharedBusy||this._vgTextureMulti||this._vgDrag||!this._vgSelected||
        !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
      const step=event.shiftKey?24:8;
      const dx=event.key==='ArrowRight'?step:event.key==='ArrowLeft'?-step:0;
      const dy=event.key==='ArrowDown'?step:event.key==='ArrowUp'?-step:0;
      event.preventDefault?.();
      try{commitLayout(this,graph.moveGraphNodes(this._vgLayoutJson,this._vgGraphJson,graphGroupIds(this),dx,dy));}
      catch(error){status(this,String(error?.message||error),true);}
    });
  },
  close(){
    invalidatePbrHistory(this);invalidatePbrValidation(this);
    base.close.call(this);
    clearBranchPreview(this);clearBatchPreview(this);clearRemovalPreview(this);
    if(this.$?.vgBatchValue)this.$.vgBatchValue.value='';
    if(this.$?.vgBranchText)this.$.vgBranchText.value='';
    if(this.$?.vgBranchMap)this.$.vgBranchMap.value=DEFAULT_BRANCH_MAPPING;
    this._vgMinimapState=null;this._vgFocusMode='all';this._vgZoom=1;applyGraphCamera(this);refreshGraphMinimap(this);renderFocusControls(this,null);
    if(this.$?.vgLayoutDiagnostics)this.$.vgLayoutDiagnostics.textContent='';
    this._vgGraphJson=null;this._vgLayoutJson=null;
    this._vgPreviewLayout=null;setGraphSelection(this,null);renderGroupControls(this,null);
    cancelRollDrag(this);
    this._vgPending=null;this._vgDrag=null;this._vgWidthDrag=null;this._vgRendered=false;
    this._vgShared=false;this._vgAssetIdentity=null;
    this._vgSharedDraft=null;this._vgSharedReview=null;this._vgSharedBusy=false;
    this._vgProfile=null;this._vgProfileBusy=false;
    this._vgOutputOrder='';this._vgRenderAllOutputs=false;
    this._vgAuthoredToken=(this._vgAuthoredToken||0)+1;
    this._vgAuthoredDraft=null;this._vgAuthoredDrag=null;
    this._vgAuthoredEdge=null;
    this._vgAuthoredBusy=false;this._vgProfileAssetIdentity=undefined;
    this._vgProfileRequestToken=(this._vgProfileRequestToken||0)+1;
    this._vgRequestToken=(this._vgRequestToken||0)+1;
  },
};
module.exports=inspector;
