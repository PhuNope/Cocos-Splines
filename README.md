# Cocos Splines

Cocos Splines is an Inspector-driven spline extension for **Cocos Creator >= 3.8.2**. It supports spline editing, runtime followers, junction routing and procedural geometry. All editing tools are available from the Inspector; no standalone spline panel is required.

## Installation

Extract the V2 preview ZIP directly into `<project>/extensions/cocos-splines` (package.json must be at that root), install the matching Cocos-Gizmos v3.0.3+ dependency, enable both extensions and allow Asset DB to import their TypeScript components. Use **Install Examples** to copy project-owned examples; existing user edits are preserved. Creator 3.8.8 native acceptance is still pending. See [V2 release readiness (Vietnamese)](docs/V2_RELEASE_READINESS_VI.md).

## Included components

- **Core:** SplineContainer, SplineKnot, SplinePosition modes (Normalized Distance, Distance, Bezier t).
- **Movement & events:** SplineAnimate, SplineJunction, SplineTrigger, SplinePositioner, SplineProjector, SplineLengthMonitor.
- **Geometry:** SplineRoad, SplineExtrude, Spline2DPath, SplineMeshDeform, SplineJunctionMesh.
- **Distribution & deformation:** SplineInstantiate, SplineObjectController, SplineObjectBender, SplineMorph, SplineModifiers.

`SplineAnimate.splineOffset` is relative to the current spline frame. `junctionOffsetBlendDistance` (default 1 world unit) preserves world position at a Junction and eases toward the new spline's offset. Set it to `0` for immediate switching. `constantSpeedWithOffset` can be enabled to maintain near-constant world-space speed, including while blending.

### Shared Geometry Graph Assets — Phase 4.2b (v2 preview)

SplineGeometryGraphRenderer now supports **native Cocos Creator `JsonAsset`** via `Use Graph Asset` + `Graph Asset`. Multiple renderers may reference the same read-only JSON graph asset while retaining independent spline frames, mesh output, and their previous local `graphJson`. The graph's **content** participates in the rebuild revision, not only its UUID. The Inspector has **Export JSON**, **Import JSON → Local**, **Copy Asset to Local** and **Refresh Asset View**; asset mode is read-only in the canvas, so Visual Graph edits never silently mutate a shared file. Export uses exclusive non-overwriting writes, while Import validates the typed DAG before native serialized Scene commits, with rollback on failure. [Shared Graph Assets guide](docs/PROCEDURAL_GEOMETRY_GRAPH_ASSETS_V2_VI.md).

### Visual Geometry Graph Inspector — Phase 4.2a (v2 preview)

**SplineGeometryGraphRenderer** now includes a scrollable **Visual Geometry Graph** canvas in its existing Inspector: drag cards to arrange them, click typed `path`/`mesh` sockets to reconnect nodes, insert/remove Offset and Width transforms, and edit typed parameters. The canvas updates **graphJson** via Cocos 3.8's native `ui-prop` `change-dump`; node arrangement is persisted independently as **graphLayoutJson**, so moving cards never changes tessellation or invalidates cached spline frames. Graph edits are validated first (limits, ports, cycles, orphans); failed edits do not rewrite scene data. Still based on V1's **single Spline → optional transforms → Ribbon → Output** pipeline; shared graph assets and branching are future iterations. See [Visual Geometry Graph guide](docs/PROCEDURAL_VISUAL_GRAPH_V2_VI.md).

### Procedural Geometry Graph — Phase 4.1 (v2 preview)

**SplineGeometryGraphRenderer** adds a bounded, typed spline-to-mesh DAG on a dedicated MeshRenderer Node. The V1 JSON graph supports `spline` (stable path frames) → optional `offset` / `width` nodes → `ribbon` → `output`, with strict path/mesh ports, dependency ordering, cycle detection and per-node dirty propagation/cache. Ribbon geometry reuses **SplineRoadMath** tessellation, UV, normals and caps; graph execution does not modify Knot, Spline, Road or original Mesh assets. The Inspector provides a JSON editor and **Rebuild Graph** button; an optional Cocos-Gizmos v3 selected wireframe previews generated geometry. Invalid graph/rebuild failure keeps the prior owned mesh. This is **the typed foundation**, not a visual drag-and-drop node canvas yet. See [Geometry Graph V2 guide](docs/PROCEDURAL_GEOMETRY_GRAPH_V2_VI.md).

### Multi-key Width Curves — Phase 4.3g2b2b2b2c2b2c (v2 preview)

Geometry Graph Width nodes optionally support **2–16 keys** keyed by normalized physical arc distance. In Visual Graph, select a Width node and click **Enable Multi-key Width Curve** to convert an existing Start/Mid/End taper without changing its geometry. Insert/delete interior keys, edit numeric progress/scale, or drag the SVG handles; drag preview does not write Scene data until release, which requests one native Inspector property commit. Linear and Smoothstep interpolation are preserved; closed splines require matching end scales. Existing graphs without `widthKeys` are unchanged. [Vietnamese guide](docs/GEOMETRY_GRAPH_MULTI_KEY_WIDTH_V2_VI.md). Native Cocos Creator 3.8.8 Editor/Prefab/Undo acceptance remains pending.

### Profile UV Edge/Quad Islands — Phase 4.3g2b2b2b2c2b2d (v2 preview)

Authored Profile JsonAsset supports optional `uv.sideIslandMode` with **0 Continuous (legacy default)**, **1 Edge Islands** (UV U restarts per cross-section side without changing geometry) and **2 Quad Islands** (each side-span quad gets independent U/V vertices, preserving visual geometry/normals/caps). A draft-only **Side UV islands** dropdown in the authored Profile Inspector offers native profile draft Undo/Redo and explicit checksum-guarded Save; installed examples show both modes. Normalized U fills each island; metric Side U and Follow Frame Scale remain opt-in. Quad Islands use extra side vertices, limited to the same 65,536-vertex graph mesh budget. See [Profile UV Islands guide](docs/GEOMETRY_GRAPH_PROFILE_UV_ISLANDS_V2_VI.md); native Cocos Creator 3.8.8 acceptance remains pending.

### World-space Profile UV Density — Phase 4.3g2b2b2b2c2b2e (v2 preview)

Authored Profile JsonAssets can now opt in with `uv.uWorldSpace: true` plus `uv.uMetersPerRepeat` to compute **side UV U from real world-space profile edge lengths**, including output Node nonuniform scale/shear, spline taper and authored edge weights. Renderer provides its local→world linear matrix; path V already uses world arc distance and is deliberately never scaled twice. Works with continuous, Edge and Quad Islands; cap UV and source geometry stay unchanged. In **Authored Profile Editor**, select **World-space side U (Node scale)** in an unsaved draft and explicitly Save Profile JSON to commit. See [usage and limitations](docs/GEOMETRY_GRAPH_WORLD_UV_V2_VI.md). Native Cocos Creator 3.8.8 GPU/Prefab validation remains pending.

### Disconnected outer contours — v2 preview

Authored Profile JSON accepts optional `outerContours` (1–3 additional disjoint CCW solids). The Extrude creates separate side walls and caps, with separate cap UV atlas islands. Each outer can contain up to three independent CW holes via `holes` (primary) and aligned `outerHoles` (additional). Select an outer or its hole before Add hole; the new hole belongs to that outer. `GeometryGraphMultiHollow` compares solid and hollow contours. Use the Contour selector and Add outer/Remove outer, or select Gallery `GeometryGraphMultiContour` and Play. See [profile contours guide](docs/GEOMETRY_GRAPH_PROFILE_HOLES_V2_VI.md).

### Profile Extrude with polygon holes — v2 preview

Authored Profile JSON v1 supports optional `holes`, an array of 1–3 clockwise interior contours (3–16 vertices each), strictly inside the existing CCW exterior. Caps are triangulated without filling holes; inner walls face the void. Existing UV mapping and atlas modes support separate contour seams. The Profile editor supports an active outer/inner contour selector, draggable point and edge handles, snap, numeric coordinates, point insertion/deletion and hole creation/removal with draft Undo/Redo. Advanced hole JSON remains collapsed by default. Choose Example Gallery `GeometryGraphProfileHoles` and Play. See [profile holes guide](docs/GEOMETRY_GRAPH_PROFILE_HOLES_V2_VI.md).

### UV Atlas Priority — v2 preview

Opt-in `uv.atlasPriority` sets relative linear texel-density multipliers for `outer`, `inner`, `cap` (each 0.25–4). Requires atlasPacking; all-one preserves the previous packing. Higher weights allocate more UV area relative to other surface groups while preserving island aspect and gutters. Configure in Profile Editor or run Gallery `GeometryGraphAtlasPriority`. No texture baking. See [advanced atlas guide](docs/GEOMETRY_GRAPH_PROFILE_UV_ATLAS_ADVANCED_V2_VI.md).

### Advanced UV Atlas — v2 preview

Opt-in Profile UV fields `atlasRotate: true` and `atlasPixelPadding: {resolution: 1024, pixels: 2}` allow proper 90-degree island rotation and minimum pixel gutters for a square atlas. Candidate search compares input and size-sorted layouts, preserving a common UV scale and winding. Pixel gutters override fractional padding while enabled. Edit in Authored Profile Editor; disable Atlas to clear dependent settings. Texture baking is not included. See [advanced atlas guide](docs/GEOMETRY_GRAPH_PROFILE_UV_ATLAS_ADVANCED_V2_VI.md).

### Per-triangle UV0 Unwrap — Phase 4.3g2b2b2b2c2b2g (v2 preview)

Authored Profile JsonAsset adds opt-in `uv.triangleUnwrap: true`: every Extrude side/cap triangle has its own three vertices with isolated UV0 and unchanged geometry/normals/winding. `uv.atlasPacking: true` can then pack these triangle islands with bounded gutters. Preflight enforces 65,536 vertices / 16,384 islands; default legacy UV is unchanged. The Profile Editor exposes a draft-only **Per-triangle UV unwrap** checkbox with Undo/Redo and explicit Save. **Example Gallery → GeometryGraphTriangleUV** generates an automatic Play-mode comparison without manual JSON references. See [Per-triangle UV guide](docs/GEOMETRY_GRAPH_PROFILE_TRIANGLE_UV_V2_VI.md). Native Creator 3.8.8 PBR/Prefab acceptance pending.

### Authored Profile UV0 Atlas Packing — Phase 4.3g2b2b2b2c2b2f (v2 preview)

Authored Profile JsonAsset v1 supports optional `uv.atlasPacking: true` with `uv.atlasPadding` (0–0.2, default 0.04). The deterministic Core grid packs **side + individual cap UV0 islands** into [0,1] with per-cell gutter and one uniform global scale, preserving topology/normals and avoiding overlap. Mode 0 packs the whole side perimeter, mode 1 packs each edge strip, mode 2 packs each spline-side quad. Existing profiles remain untouched by default. Edit via **Authored Profile Editor → Pack UV0 islands into atlas / Atlas padding** with draft Undo/Redo and explicit guarded Save. Examples include `UVAtlasProfile.json`; [Vietnamese atlas guide](docs/GEOMETRY_GRAPH_PROFILE_UV_ATLAS_V2_VI.md). Native 3.8.8 UV/PBR/Prefab testing pending; texture baking and per-triangle unwrap remain future work.

### Runnable UV Atlas Gallery mode — v2

The installed `CocosSplinesExampleGalleryV2` now offers **GeometryGraphUVAtlas** (enum value 13). Select the mode and Play to create a pair of temporary Profile Extrude renderers, comparing regular Quad Islands vs UV0 Atlas without assigning any JSON files. Optionally bind a checker Material in `UV Atlas Preview Material` to see the UV mapping, or override the built-in graph/profile through two optional JsonAsset slots. No source asset is mutated. Re-running **Install Examples** upgrades an unmodified legacy Gallery in place and preserves its `.meta` UUID; a customized Gallery script is never overwritten. See [Gallery quick-start](examples/installable/CREATE_GALLERY_IN_SCENE.md).

### Compact Inspector copy — v2

Component inspectors now show field controls and action/status UI without long embedded roadmap paragraphs. The 20 generated custom inspectors, Spline Container, Geometry Graph node/property editor and authored Profile editor were cleaned; runtime component tooltips are kept brief (up to 100 characters). Behavior and serialized properties are unchanged. See [Inspector copy cleanup](docs/INSPECTOR_COMPACT_COPY_V2_VI.md).

### Placement Statistics — exact Inspector reason counts (v2 preview)

SplineObjectController Inspector now includes an on-demand **Analyze Placement** button. It returns exact totals, accepted/rejected counts and the seven reason categories from the same non-mutating preview used by Respawn, plus up to three rejected candidate indexes for each category. The full plan (up to 2048 candidates) is counted even if Debug Gizmos draws only 8–256 markers. Analyze does not spawn, clear, mutate Scene objects or make an Undo snapshot; the Inspector displays an explicit **manual snapshot** that you can refresh after edits. See [Placement Statistics guide](docs/POPULATION_PLACEMENT_SUMMARY_V2_VI.md).

### Placement Debug Gizmos for Object Controllers (v2 preview)

An opt-in **Placement Debug Gizmos** group in SplineObjectController draws colored World-space candidate markers **when selected**, using the same non-destructive placement preflight as Respawn. Colors: green accepted, orange missing surface, red Collider, purple peer occupancy, grey exclusion, yellow density, blue World spacing. Preview records the **first** rejection reason, preserves seed/index and original Knot/Mesh/Prefab assets, and draws at most 256 reason-aware sampled markers. Draw estimated footprint spheres optionally. Cocos-Gizmos v3 is required; disabled by default. See [Placement Debug Gizmos guide](docs/POPULATION_DEBUG_GIZMOS_V2_VI.md).

### Shared Occupancy between multiple Object Controllers (v2 preview)

SplineObjectController → **Shared Occupancy · opt-in** filters final candidate centers against already spawned children of explicit peer Controller Nodes. Assign strictly increasing **Occupancy Priority** (e.g. first 0, second 1), spawn lower priority first, set conservative **Shared Occupancy Radius** on both controllers, and optional **Peer Occupancy Clearance**. No peer is ever respawned or modified. The new spatial hash keeps original candidate indexes and works after Save/Reopen using spawnedRoot children, but only captures World center + manually published sphere radius (not exact mesh overlap). Read-only peer validation happens before cleanup; disabled by default. See [Shared Occupancy guide](docs/POPULATION_SHARED_OCCUPANCY_V2_VI.md).

### Automatic static prefab footprint for placement (v2 preview)

SplineObjectController → **Auto Prefab Footprint** (requires Collider Avoidance + Precise Obstacle Shapes) derives an opt-in conservative sphere radius per selected prefab, from static MeshRenderer mesh bounds and supported Collider shapes across the prefab's nested Node hierarchy. Per-candidate radius accounts for prefab/parent scale, ScaleMultiplier, random scale and Modifiers. Missing/unsupported geometry fails preflight without deleting existing instances. Manual radius and legacy population remain unchanged when disabled. This is a static bounding sphere, not animated mesh geometry or multi-controller collision. See [Automatic Footprint guide](docs/POPULATION_AUTO_PREFAB_FOOTPRINT_V2_VI.md).

### MeshCollider triangle BVH population placement (v2 preview)

SplineObjectController now supports **Use Mesh Collider BVH** inside opt-in Precise Obstacle Shapes. It reuses the strict static World triangle BVH previously built for SplineAnimate, to evaluate sphere-footprint contact against readable non-convex 3D MeshColliders; convex/unreadable/unsupported geometry falls back conservatively to World AABB. BVHs are cached per Collider/mesh hash/pose. This checks double-sided triangle SURFACES, not enclosed-solid occupancy or the exact prefab shape. Disabled by default. See [Mesh BVH guide](docs/POPULATION_MESH_BVH_V2_VI.md).

### Precise OBB/Capsule obstacle placement (v2 preview)

SplineObjectController → **Collider obstacle avoidance** optionally enables **Use Precise Obstacle Shapes**. Valid BoxCollider OBB and CapsuleCollider world shapes are checked with a **manual spherical prefab footprint radius** + clearance; unsupported or mismatched Collider transforms conservatively fall back to the engine World AABB. Off by default; no changes to legacy population, Knot or source prefab. This is center-sphere placement clearance, not automatic prefab mesh collision or full Physics overlap. See [Precise Obstacle guide](docs/POPULATION_PRECISE_OBSTACLES_V2_VI.md).

### Surface / Terrain Conform for object population (v2 preview)

SplineObjectController now has optional **Surface / Terrain Conform** using Cocos Physics 3D downward raycasts against **explicit assigned Collider/TerrainCollider targets**. The nearest valid hit places a prefab center at the surface plus a normal offset, with an optional up-normal rotation while preserving projected spline forward. Missing hits can be dropped or left unprojected. Projection is performed before obstacle / World spacing filters, and preflight failures do not destroy previous objects. Disabled by default with no Physics queries. See [Surface Conform guide](docs/POPULATION_SURFACE_CONFORM_V2_VI.md). Native Creator 3.8.8 acceptance remains pending.

### Weighted Prefabs and explicit Collider avoidance (v2 preview)

SplineObjectController supports **Use Prefab Weights** with one nonnegative weight per prefab slot, and **Avoid Obstacle Colliders** (up to 64 explicitly assigned Collider worldBounds AABBs with World-unit clearance). Both are opt-in and preserve legacy seed/jitter/variant selection when disabled. Candidate positions are tested after Modifiers/Noise/Jitter and before Density/World Spacing; invalid bounds/weights fail preflight without clearing previous spawned objects. Collider avoidance is **conservative AABB center clearance**, not full mesh collision or terrain conform. See [setup and acceptance](docs/POPULATION_COLLIDERS_WEIGHTS_V2_VI.md).

### Advanced population density masks (v2 preview)

SplineObjectController → **Advanced Population · opt-in** lets you filter deterministic Count/Distance candidates by uniform **Density**, linear **Density Keys** over normalized arc progress, **Exclusion intervals** (closed-spline wrap supported), and **Min World Spacing** among final prefab centers after modifiers/noise/jitter. Candidate indexes remain unchanged, so filtering never reshuffles prefab variants or random offsets. Validation happens before clearing previously spawned instances; invalid rules do not delete the old population. **Disabled by default**, preserving existing scenes. This is center spacing, not collider collision avoidance. See [Advanced Population guide](docs/ADVANCED_POPULATION_V2_VI.md).

### Seeded Noise Layers for object population (v2 preview)

Add **Spline Noise Layers** from the Extensions menu or SplineContainer Inspector. The opt-in `SplineNoise` Component exposes up to 16 deterministic multi-octave layers (`frequency`, `octaves`, `persistence`, `phase`, `seed`, `amplitude`, `fadeEnds`). Output is a Right/Up/Forward displacement sampled at normalized spline progress; closed loops tile continuously at the seam. Assign `SplineNoise` to **SplineObjectController → Noise** to offset generated prefab instances. With the field empty, legacy population is identical. No Knot, Road or source Mesh geometry changes. See [Noise Layers guide](docs/NOISE_LAYERS_V2_VI.md). Native Creator 3.8.8 validation remains pending.

### Versioned spline JSON round-trip (v2 preview)

SplineContainer Inspector → **Cocos Splines JSON · Round-trip (V1)** exports exact **resolved** local Bézier controls and root local transform, plus dimension (3D/XY2D/XZ2D), Closed, Reversed, and Samples Per Curve. Import always creates a NEW sibling spline. The original spline/Prefab is not modified; previous Unity JSON import remains separate and unchanged. Converted Knots use **Broken** tangents (geometry remains the same, original tangent authoring modes/handle Nodes are not cloned). Only geometry and root local transform are included—no Road/Junction/Prefab/component references. Same-parent import preserves World placement; cross-parent import is local-relative. See [JSON guide](docs/JSON_INTEROP_V2_VI.md). Native Editor 3.8.8 Undo/Redo and prefab smoke tests still required.

### SVG path interoperability (v2 preview)

SplineContainer Inspector → **SVG Path · Import / Export (2D)** accepts one SVG `<path>` or plain `d` commands M/L/H/V/C/S/Q/T/Z (absolute or relative). SVG Y-down is converted to Cocos XY2D Y-up. Import generates a **new sibling spline** and never rewrites the source; choose Units per SVG pixel. Export reads the spline’s **resolved natural cubic controls**, producing local-space SVG text for XY2D or XZ2D; no file write is performed. SVG arcs (`A`), `transform`, multiple paths and other SVG shapes are rejected explicitly. Full native Creator 3.8.8 validation is pending. See `docs/SVG_INTEROP_V2_VI.md`.

### Speed Zone Lookahead — Phase 5.4b1 (v2 preview)

Set **SplineSpeedProfile → Zone Lookahead Distance** above zero to progressively cap playback rate before entering a slower zone, measured along the sampled World centerline. Forward/reverse and closed Loop seam approaches are supported. Zero retains 5.4a behavior. The cap is dimensionless and may override the configured rate ramp; it is not physical braking on an offset trajectory. Boundary-exact handling of very narrow zones, prediction across junctions and scene gizmos remain pending.

### Boundary-aware Speed Zones — Phase 5.4b2 (v2 preview)

Assigned active Speed Profiles now split real playback time at zone boundaries, junction transfers and loop/reversal transitions. The remaining time is evaluated using the new zone/source, including reverse travel and narrow zones. Directional interval membership uses the same raw easing/offset-arc mapping as movement; the original trigger and traffic path stays authoritative. Existing no-profile behavior is unchanged. Playback remains bounded (512 traversal iterations; excess time may be dropped); native Editor/Physics acceptance remains pending.

### Speed Profile Gizmos — Phase 5.4b3 (v2 preview)

Assign an explicit Spline to SplineSpeedProfile, enable **Show Gizmos**, and select the component Node. Blue = slower key/curve, green = neutral, purple = faster, red = Speed Zone, amber = effective lookahead approach. Spheres mark authored keys and crosses mark zone endpoints. Toggle **Gizmo Reverse** to preview reverse travel. The guide splits at authored boundaries (including narrow zones) and samples the same World centerline metric used by lookahead. Closed paths preview Loop wrapping. This is a base-rate-1 diagnostic, not the actual follower's modifier/group/traffic speed or braking trajectory. Requires Cocos-Gizmos v3; native acceptance pending.

### Adjacent lane changes — Phase 5.5a (v2 preview)

On SplineAnimate enable Lane Placement, Headway, Proximity Avoidance and Enable Lane Change. Configure shared lane width/count and initial Headway Lane ID. During runtime call `follower.requestLaneChange(1, 1.5)` (adjacent lane ID, seconds); false means rejected. The follower moves longitudinally through existing traversal, then sweeps a SmootherStep lateral increment at the new position. Both lanes are reserved in headway while transitioning; blocked lateral motion holds and retries while playing. Read currentLaneId, targetLaneId, isChangingLane, isLaneChangeBlocked, laneChangeProgress. Completion does not modify serialized Headway Lane ID. Pause freezes, seek/restart/setCurrentSpline/disable reset to the authored lane. Requires Junction Mode Off, no Constant Speed With Offset, no own Collider Bounds, and no open-path Loop teleport. This is sampled registered-follower clearance, not continuous physics or predictive merging; dt capped at .25s during lane changes, longitudinal and lateral sweeps are sequential. Explicit restart/seek is required after changing layout or incompatible settings mid-transition. Native acceptance pending.


### Lane Changer controller — Phase 5.5b (v2 preview)

Add Splines/Spline Lane Changer, assign an already configured SplineAnimate, set Change Duration, Max Retries and Retry Delay. `changer.request(1)` accepts a single command (not a guarantee of admission); retry attempts are bounded and use playing time. Read state, retryCount, pendingLaneId, isBlocked and lastError. `cancel()` clears a waiting request or starts a position-continuous return from an active change, keeping both lane registrations until the source center is reached. `returnToPreviousLane()` after completion issues a new checked admission. No change to serialized lane IDs. Disable/destroy clears orchestration only; admitted motion continues under the follower. Seek/restart/source change invalidates commands. Lane-only lease permits Group playback control. 5.5a restrictions still apply; return restarts interpolation from rest, not velocity-continuous. Install Examples → Traffic/LaneChangerSetup.ts.

### Lane Changer offset arc and predictive lateral sweep — Phase 5.5c1 (v2 preview)

Constant Speed With Offset can remain enabled. Longitudinal traversal uses the current offset arc; each accepted lateral increment reprojects raw progress to the same normalized centerline position under the new arc, avoiding a longitudinal jump. Geometric seeks remap after resetting transient lane and junction state. Do not toggle offset-speed mode during an active change (pause/reset required). Enable Proximity Predict Agents to predict registered obstacles during lateral admission and increments, with the same horizon/acceleration/rotation-envelope options as longitudinal avoidance. Sweeps are still sequential and use sampled geometry; this is not a guaranteed constant magnitude of the combined 3D velocity, continuous collision detection, or junction support. Offset arc rebuild cost is bounded by existing sampling limits; native performance acceptance pending.

### Combined lane sweep guard — Phase 5.5c2a (v2 preview)

During a lane transition the follower records accepted longitudinal traversal pieces and their real elapsed times, then samples a simultaneous longitudinal/SmootherStep lateral candidate before accepting the lateral increment. Closed seams and PingPong reversals retain separate progress pieces; unused frame time holds the final progress. The existing longitudinal and endpoint lateral sweeps remain authoritative. A combined conflict holds lateral motion while preserving committed longitudinal progress and events; this is a conservative sampled guard, not a fully coupled continuous trajectory integrator. Prediction uses the existing opt-in horizon and envelope flags. Junction Mode Off remains required until 5.5c2b. Native acceptance pending.

### Lane change through junctions — Phase 5.5c2b (v2 preview)

Active adjacent-lane transitions may cross a routed junction. The same follower lane layout/IDs apply on the destination; there is no lane remapping. Before acquiring the exit slot, both destination lane partitions and the straight entry-correction envelope must be clear. Spatial denial waits at the junction marker even without Traffic Capacity; a spatially denied follower does not reserve or queue for a slot until clear. Traffic signals/capacity remain authoritative when enabled. The lateral clock freezes during junction waiting, the transfer frame and an active junction offset blend. It resumes after the correction settles and the raw coordinate is remapped. The controller follows an admitted transfer without invalidating its command revision; explicit seek/restart/source changes still invalidate it. Junction Mode Off is no longer required. A noncoincident transfer requires positive Junction Offset Blend Distance. Existing restrictions on open Loop paths and own Collider Bounds remain. Sequential movement plus combined clearance guard, not fully coupled integration. Native acceptance pending.

### Lane Changer Gizmos — Phase 5.5c3 (v2 preview)

Select the Spline Lane Changer Node and enable Show Gizmos. In Edit Mode configure Gizmo Target Lane (adjacent), Gizmo Preview Progress, Gizmo Reverse, Gizmo Preview Distance (World centerline units) and Gizmo Samples. In Play Mode the drawer uses live progress/direction, active or pending target, current lateral offset and dual reservation; the configured distance remains illustrative. Blue = source, green = target, purple = additional reserved lane (during return), amber = Headway clearance interval/crossbars, cyan = illustrative transition, red = reported blocked state. Sphere shows configured Proximity Radius at actual live target (or hypothetical edit anchor); no own Collider Bounds visualization. Lane guides use unblended paths including modifier offsets, not the actual junction correction. Candidate is a fresh SmootherStep illustration, not an exact prediction or admission result; no route traversal, traffic queries, transforms or scene writes. Closed previews wrap; open paths clamp. Requires Cocos-Gizmos V3. Native acceptance pending.

### Spline Event Track — Phase 5.6a (v2 preview)

Add Splines/Spline Event Track and assign its explicit source spline. Configure up to 256 markers, with unique nonempty IDs, Position Mode (Normalized Distance, spline-local Distance, Spline T), Direction and Repeat (Every Crossing, Once Per Follower, Once Globally). Each marker and the track have Cocos EventHandler arrays; subscribe via addOnCrossEvent/removeOnCrossEvent or Node event spline-track-event. Payload includes marker ID, source, follower, target, progress, local distance, geometric t, direction and reason (traversal or seek). Tracks participate in accepted traversal in spatial order, after co-located legacy triggers and before co-located junctions. Same-track ties preserve array order. Explicit seek with fireEvents=true dispatches without routing. Disabled or invalid configurations do not dispatch. Repeat history is per marker object, weakly references followers, survives disable/enable and resets on resetEvents or marker replacement. Ordinary crossings are start-exclusive/end-inclusive, including loop interior crossings; spawn/loop-entry/junction-entry policies are deferred to 5.6b. Install Examples → Events/EventTrackSetup.ts. Native acceptance pending.

### Event Track entry policies and Gizmos — Phase 5.6b (v2 preview)

Each marker has Fire On Start, Fire On Loop Entry and Fire On Junction Entry (all off by default). Start is delivered at the first positive playing update after enable or restart, not on Play resume, seek or manual setCurrentSpline. Loop Entry matches the opposite endpoint (0 forward, 1 reverse); ordinary exit crossing remains separate. PingPong has no entry event. Junction Entry fires only after admitted switch, after On Switch and before leftover traversal. All reasons share direction/repeat history; 0 and 1 are distinct authored coordinates even on closed splines. Enable Show Gizmos on the selected Event Track Node: blue every crossing, amber once per follower, purple once globally, grey disabled, green crossbar any entry option, longitudinal ticks indicate direction. Gizmos read resolved marker coordinates, never dispatch events or move Nodes. Coincident markers may overlap; no text labels. Native acceptance pending.

### Runtime Object Pooling — Phase 5.7a (v2 preview)

Enable Use Object Pool on SplineInstantiate and set Pool Capacity (0–2048, default 64). Runtime respawn/clear releases only pool-owned prefab instances into detached inactive storage, then reuses by exact Prefab asset identity. Root position, rotation and scale are restored to the initial instantiated values before placement; authored root active state is restored after configuration. Foreign scene nodes are never pooled (the existing explicit clear semantics still destroy generated-root children). Invalid capacity fails before clearing; changing prefab evicts old idle entries; disable/destroy disposes the pool. Inspect poolStats (active, idle, created, reused, destroyed), clearIdlePool() to trim storage. Core SplinePrefabPool is owner-local and runtime-only; configure must leave the node inactive under the chosen parent until activation. This slice does not reset custom component state, child transforms, external controller leases or repeat history; use only reuse-safe prefabs until 5.7b. No Population Graph integration yet. Native lifecycle/performance acceptance pending.

### Pooled follower lifecycle — Phase 5.7b (v2 preview)

Pool invokes optional onSplinePoolAcquire(context) after placement while inactive (parent first), and onSplinePoolRelease(context) after deactivation and before detaching (children first). Context contains root node, prefab and reused flag. Hooks run even on inactive children; do not activate/reparent or re-enter the pool. Acquire failure destroys the node and throws; release failure discards it and records lastLifecycleError on the core pool. Follower release revokes playback/lane controller leases, releases traffic/headway/proximity, clears transient traversal/lane/speed/route state and restores routing defaults captured on first acquire. Normal onEnable restores authored start configuration. Runtime follower callbacks and pooled track/trigger callbacks are cleared (register again in onEnable); serialized EventHandlers stay. Once Per Follower uses a weak lifetime epoch, so external markers fire again on reuse; external Once Globally remains consumed. A track/trigger inside the returned prefab resets its own history. External controllers must issue a new command; stale commands fail their existing lease/revision checks. Custom state, child transforms, arbitrary serialized fields and Node event listeners are not automatically reset; implement hooks as needed. Install Examples → Population/PoolLifecycleSetup.ts. Native acceptance pending.

### Object Controller and Population Graph Pooling — Phase 5.7c (v2 preview)

Enable Use Object Pool on SplineObjectController (Pool Capacity is the total idle budget across variants, 0–2048). Both ordinary placement and Population Graph use exact Prefab asset identity, including weighted selection. All new nodes are staged inactive under the generated root, with transforms and acquire hooks completed before activation; old children remain until staging/activation succeeds. Failed staging releases/destroys only newly staged nodes. A successful commit retires old nodes into the pool when owned; manually saved nodes are never pooled. Turning pooling off disposes old leases after successful graph replacement; ordinary nonpooled placement keeps its existing clear-first behavior. The first two generations may allocate up to two populations; later respawns reuse idle variants when capacity permits. Activation callbacks may have external effects and are not a general gameplay/physics rollback; hooks must not re-enter spawners or change ownership. poolStats, poolLifecycleError, clearIdlePool() expose diagnostics. Native lifecycle and performance acceptance pending.

### Runtime hot-path complexity — Quality / Performance A (v2 preview)

Event Track caches validated marker coordinate conversions by spline identity/revision/length and authored marker identity/order/values. Direct edits invalidate the cache; enabled and entry flags remain live. Repeat history and crossing order are unchanged; returned crossing snapshots are independent. Each lookup still compares marker fields (O(markers)), but stable geometry no longer repeatedly resolves every geometric T or allocates a validation Set. Pool uses exact prefab identity buckets with expected constant-time matching lookup and deterministic FIFO reuse within a variant (previously LIFO); global oldest idle entries are evicted when reducing capacity. Instance identity order is not an API guarantee. Offline regression gates assert 256 conversions across 1024 stable 256-marker queries (262144 without caching) and zero unrelated validity reads in 1024 matching acquisitions among 128 variants. These are operation-count checks, not native FPS or memory measurements. Invalid idle entries in other buckets are removed on retain/trim/dispose or matching acquisition. Native Creator profiling pending.

### Shared Offset Arc Frames — Quality / Performance B1 (v2 preview)

Constant Speed With Offset reuses a private bounded World position/frame table per live spline (WeakMap; one table, up to 2049 samples). Geometry revision, local length, World matrix and rotation invalidate it. Followers still build their own exact sampled cumulative distance LUT from current lane, local and modifier offsets; no quantization/interpolation across lane widths. World offset and modifier identity/revision invalidate the private LUT. The arc builder snapshots previous point scalars and accepts reusable scratch samples; blended arcs without a base offset now also track geometry changes. Offline gate: 32 followers × 8 changing offsets on unchanged 256-step geometry use 257 position and frame samples instead of 65792 each; numeric parity with the original polyline is tested. Modifier sampling, cumulative arithmetic and key checks still run per needed LUT; the first geometry sample table allocates storage. This is not a native FPS or memory benchmark.

### Modifier sampling — Quality / Performance B2a (v2 preview)

SplineModifiers caches stable key ordering by key identity, authored progress and array order. Ordinary samples still check key identity/progress (O(keys)) to support direct edits; unchanged ordering avoids per-sample sort and temporary key-array allocation. Finite progress keys use binary lower-bound interpolation; duplicate endpoints/interior ties, invalid progress fallback and numeric sanitization match the legacy rules. Offset/scale/width/speed/roll values and interpolation mode remain live. sample() returns an independent result; sampleInto(progress, output) fills caller-owned storage from createModifierValues() in Core/SplineModifierMath. Do not alias output to authored key vectors. The offline gate compares 4096 samples to legacy selection and checks one ordering rebuild. Follower batch integration and native timing remain pending.

### Follower scratch and modifier batches — Quality / Performance B2b (v2 preview)

SplineModifiers.withSamplingBatch(consume) resolves key order once and provides a synchronous sampler accepting caller-owned ModifierValues storage. No authored key or interpolation edits inside the batch; the sampler expires on return or throw. Nested batches with separate scratch are supported. SplineAnimate uses scoped scratch batches for base offset and junction-blended LUT construction, avoiding per-sample ordering validation and result-object allocation. Each follower owns a scratch result for individual speed/position samples; apply reuses the position sample for roll, capturing the roll scalar before transform writes. Public sample() remains independent; sample-only providers use the ordinary path. Direct edits between batches/updates still invalidate order and arc caches. Offline checks cover one order validation for 257/513 sample LUTs and one modifier sample per placement, exact sampled polyline parity and expired sampler rejection. No native FPS/GC result is claimed. Headway and Proximity stress remain next.

### Headway partition index — Quality / Performance B3a (v2 preview)

SplineHeadwayRegistry indexes active positions by spline identity and lane ID; a transitioning follower appears in both lane buckets but counts once in registry size. Updates within the same partition mutate internal state without allocating new records; public get() still returns an independent copy. Same-distance ties preserve original global registration order even after switching lanes or splines. Query complexity is O(occupants in the requested lane), not O(all registered followers); dense single-lane queries remain linear. getTelemetry() reports occupants, tracks, queries, lastCandidates and totalCandidates (candidate count includes self if registered). clear() resets telemetry and indexes. Offline oracle tests compare the complete plan to the full-scan planner for 100/1000 occupants, including reverse, closed seam, lane transfers and ties; 1000 queries scan 10000 partition entries instead of 1000000 global entries in the distributed fixture. Proximity removal skips prediction maximum rescans when the maximum is zero; nonzero max shrink and radius maintenance still scan the registry. Native timing/GC and dense lane stress remain pending.

### Dynamic Proximity maximum indexes — Quality / Performance B3b (v2 preview)

Proximity broadphase retains exact maximum radius, measured speed and measured acceleration using three owner-indexed max heaps (Core/SplineOwnerMaximum.ts). Maximum lookup is O(1); changes/removal are O(log N) expected, with one entry per positive owner metric and no stale heap records. Equal maxima remain correct on removal, position/shape updates preserve prediction state, and setVelocity still clears previous acceleration/angular speed. getMaximumTelemetry() exposes exact margins and per-index entries/comparisons. The swept-sphere/shape/BVH narrowphase and prediction formulas are unchanged. Offline tests compare 20000 deterministic heap mutations against a full-scan oracle and stress 1000 moving occupants with repeated shape/speed/acceleration updates and cleanup. These are operation-count gates, not native timings. Dense-lane Headway and native Creator acceptance remain pending.

### Dense lane Headway — Quality / Performance B4a (v2 preview)

Each lane maintains 64 sparse normalized-progress bins. Lanes with at least 64 occupants use conservative World arc bounds from the internally built immutable headwayWorldArc table; bins that cannot contain an equal/nearer leader are skipped. Exact candidate gap, open tolerance, closed wrap, braking and registration-order ties retain the original planner. External or mutable arc tables and smaller lanes use full scan. Internal headwayWorldArc samples are now frozen (the API already returned readonly data). Bin updates follow both claims during lane changes and remove empty bins. getTelemetry() adds lastBins and indexedQueries; lastCandidates/totalCandidates count visited entries including self. Complexity is O(64 + visited occupants × arc lookup), not guaranteed logarithmic; all-coincident or flat arc regions can still require full scans. Offline 1000-follower oracle gates at most 34 candidate visits per evenly spaced query versus 1000 previously, plus dynamic migration, plateau, reverse, seam and tolerance parity. Native timing remains pending.

### Integrated runtime stress — Quality / Performance B4b (v2 preview)

The compiled animate-runtime regression now exercises 100 and 1000 pooled followers on separated straight splines (100 per lane), two generations, four 0.25-second updates per generation, and 10% adjacent lane changes. Uses actual SplinePrefabPool hooks, SplineAnimate, SplineLaneChanger, SplineEventTrack, dense Headway and Proximity prediction with a minimal active-root engine mock. Checks exact expected progress, world/registry positions, dual claims and completed lane transitions, per-follower epoch events versus persistent external global events, reuse identity/count, and zero traffic/index entries after return. Emits JSON operation counters in CI logs. This is deterministic headless integration, not a native scene, physics simulation, frame-time benchmark or guarantee for congested arbitrary layouts. Native Creator acceptance remains pending.

### Geometry generation — Quality / Performance B5a (v2 preview)

Road computes modifier widths once per ring in runtime using a scoped batch when supported; the Editor bend diagnostic retains its original sample coordinates. Extrude reuses scratch vectors, ring center transform, side sine/cosine tables and one local spline length snapshot per build. Position, radial normal, UV and winding formulas stay the same. Road and Extrude clamp requested ring steps to the existing WorldFrameField maximum (2048), avoiding out-of-range frame access on very long splines; this changes only previously unsupported requests above that limit. No new serialized properties. Headless mesh parity and allocation/length-read regression gates are not native rendering, FPS or GC benchmarks. Further SplineContainer, deform and native QA work remains.

### SplineContainer input snapshot — Quality / Performance B5b1 (v2 preview)

SplineContainer compares raw knot identity/order, position/rotation scalars, effective tangent vectors, handle presence, tangent modes/tension and container flags before collecting resolved control vectors or serializing the existing revision. Stable reads still scan enabled direct knots (O(knots)); reusable scalar arrays avoid temporary Vec3 clones and revision JSON on unchanged geometry. Direct mutation, handle invalidation, hierarchy reorder, enabled state and refresh remain supported. Raw changes that produce an identical legacy revision do not rebuild the arc LUT. Rotation uses one curve sample for tangent and up; world-position methods reuse the caller output. Degenerate single-knot point outputs no longer alias cached control positions. getSamplingTelemetry() reports inputChecks, inputChanges and lutBuilds. Offline component tests compare legacy revision and pure math samples under edits and gate 4096 stable reads against vector allocations/rebuilds. Native Creator FPS and GC remain unmeasured.

### Mesh deformation kernel — Quality / Performance B5b2 (v2 preview)

The shared CPU deformMesh kernel evaluates vertex positions and authored normal transforms with scalar arithmetic, preserving original operation grouping and normalization. Recomputed face normals accumulate scalars without temporary triangle vectors. SplineMeshDeform reuses local transform scratch per frame and distance sample; cached frames remain independent. Update compares one signature. Geometry Graph's RoadGeometry output has no tangent channel, so it requests generateTangents:false; standalone deformMesh and SplineMeshDeform still generate PBR vec4 tangents by default. The explicit opt-out returns an empty tangents array. Existing exact progress frame cache is per build. Tests compare legacy vector formulas over axes, winding, UV modes, count/physical repeats and authored/generated normals, with an 8192-vertex/128-frame gate. No native rendering, allocation byte count or FPS claim. Further shared frame and graph renderer profiling remains.

### Shared world frame sampling — Quality / Performance B5c1 (v2 preview)

SplineContainer.evaluateLocalFrame(t, uniform, position, tangent, up) fills three distinct caller-owned Vec3 outputs from one curve sample. WorldFrameField uses this for the center and up/tangent hint, retaining the original two world derivative samples, degenerate tangent fallback, endpoint transforms and stable transport/interpolation. Local scratch is reused within each field; returned frame values stay detached, and at(t) still evaluates live geometry (rebuild the field after edits as before). Providers lacking the combined API retain the individual evaluation path. A spatial 129-frame field requires 387 input checks instead of at least 645 on the original path; planar up has a lower baseline. Tests compare exact fields/at(t) under mirrored nonuniform affine transforms, closed/reversed paths, planar dimensions and degenerate geometry. B5b2's mesh-deform scratch name collision is repaired. No native FPS/GC benchmark or cross-component persistent frame cache is claimed.

### Geometry Graph preparation — Quality / Performance B5c2 (v2 preview)

Each renderer retains one successfully compiled graph plan keyed by exact active JSON text, including serialized JsonAsset content. Stable updates reuse the plan; invalid input never replaces it. Profile data is prepared once during rebuild, mesh fingerprinting still detects content changes, and referenced spline slots are deduplicated. Same-source slots share a frame field only when identity, geometry revision, transforms, state and resolution all match; prior fields are reused across slots and committed atomically with the mesh. Local conversion uses six reusable vectors and independent frame outputs; LOD reduction shares identical fields within a rebuild. Explicit rebuild still recreates mesh and re-queries physics, including Conform. getPreparationTelemetry() reports successful planParses, attempted frameBuilds/frameReuses and committed cachedSlots/cachedFields. Offline tests exercise three aliases, 1024 unchanged updates, direct asset edits, distinct source identities, transforms and failed mesh commit. This is not a global renderer cache or native frame-time benchmark. Native acceptance remains pending.

### Native QA & Profiling — Quality / Performance C1 (v2 preview)

Install Examples adds `Performance/NativeProfilingSetup.ts`, `NativeFrameWindow.ts` and `NATIVE_QA.md`. Add CocosSplinesNativeProfilingV2 to an empty scene, Play with 100 or 1000 transform-only followers, warmup 120 frames and sample 600; or disable fixture to observe a representative scene. Emits one JSON report with wall/engine delta percentiles, operation counter deltas, fixture progress/registration and owned cleanup diagnostics. No global registry reset, scene asset mutation, automatic native execution or release. Follow N01–N10 checklist and record actual device/build/target evidence. Native acceptance remains NOT RUN until evidence is supplied.

### Native profile comparison — Quality / Performance C2a (v2 preview)

The packaged `docs/native-qa/compare-native-profiles.cjs` compares C1 reports with a separate exact-environment manifest and at least three runs per build. See [comparison instructions](docs/native-qa/README.md). Reports with mismatched settings/clocks, failed isolated fixture checks or counter resets are not comparable. Median/min/max run summaries and signed deltas are observational, not release approval. The native acceptance matrix remains NOT RUN until actual Creator evidence is available.

### Surface-region density masks — Population Graph 4.8f1 (v2 preview)

Surface Projection accepts optional targetDensities (one 0–1 probability per explicitly assigned Surface Colliders array slot, maximum 64) and densitySeed. [] or omitted preserves existing behavior. After nearest valid hit selection, deterministic index-based retention filters candidates before later spacing/obstacle stages; a rejected surface never falls through to a deeper hit. skipMissing:false still retains misses unmasked. Disabled targets cannot shift authored weights; masked graphs require distinct Collider references. Analyze Placement reports density versus missing-surface rejections using the same projection, no extra raycast. The Visual Population Graph exposes both parameters. Install Examples adds SurfaceDensityPopulationGraph.json (three target slots: 1, .35, 0). This models explicitly separated terrain/collider regions or material proxy colliders, not automatic Terrain splat or mesh material sampling. Native Creator acceptance remains pending.

### Spatial Density Field — Population Graph 4.8f2 (v2 preview)

Insert Spatial Density Field (spatialDensity) after distribution, offset or surface projection as appropriate. baseDensity defaults to 1; regions defaults to []; seed defaults to 0. Each of up to 64 world-space regions has shape sphere (center/radius) or box (center/halfExtents, axis-aligned), density 0–1 and optional falloff 0–10000 world units outside the core. Core boundary inclusive. Outside the core the smoothstep weight fades from 1 to 0 over the shell; ordered layers blend over the preceding density, with later full-weight regions overriding earlier. Deterministic original-index probability gate; use distinct seeds for independent thinning stages. No physics queries or collider dependencies. Existing diagnostics classify rejects as density; old graphs unchanged. Place before minWorldSpacing so rejected candidates do not reserve spacing. Installed SpatialDensityPopulationGraph.json assumes a world path passing x=0–10 near y=z=0; adjust region coordinates for your scene. Native acceptance pending; no rotated boxes, scene-node-bound volumes, texture/splat sampling or native benchmark claimed.

### Texture Density Mask — Population Graph 4.8f3a (v2 preview)

Texture Density Mask (textureDensity) samples an authored scalar grid (1–64 columns/rows; row-major values 0–1) using the candidate's current world position. Choose plane xz (default), xy or yz and minU/maxU/minV/maxV world bounds. Nearest or bilinear (default) sample grid endpoints at UV 0 and 1, not GPU texel centers. Outside reject (default) returns zero even with invert enabled; clamp extends edge values; repeat wraps UV before interpolation, so author matching seam edges for continuous repetition. flipV reverses row orientation; invert uses 1 minus sampled density. The stable original-index gate uses seed (default 0). Insert after offset/surface and before spacing when desired. Existing graphs unchanged, rejection reason density. Install Examples adds TextureDensityPopulationGraph.json (path x=0–10, z=0, two prefab slots). Graph JSON remains limited to 16 KiB: large grids with many decimal places can exceed this limit; use compact numeric precision or smaller grids. This is CPU data, not a native Texture2D/terrain splat/material reader or image importer. Native acceptance pending.

### PNG density map import — Population Graph 4.8f3b (v2 preview)

Select a local Texture Density Mask node, choose a PNG, channel (luminance/red/green/blue/alpha), and max grid edge (default 32, 1–64). Import PNG to draft area-averages decoded 8-bit canvas values with aspect ratio preserved, no upsampling, rounding to 0.01; other texture settings including World bounds/plane and flipV/invert remain as authored. Luminance uses 0.2126 R + 0.7152 G + 0.0722 B on decoded encoded values, not linear-light conversion. Transparent RGB may be altered by canvas premultiplication; use Alpha for transparent masks. PNG file cap 16 MiB, IHDR max 4096 per edge and 4 Mi pixels. No GPU readback, filesystem writes, automatic asset mutation or image URL import. Import is a draft only; Apply parameters commits via existing Inspector protocol, then Respawn. Graph text must fit 16 KiB; reduce max edge if rejected. Requires Inspector createImageBitmap and Canvas 2D support; actual Creator 3.8.8 decoder/Undo acceptance remains NOT RUN. No native Terrain splat/material adapter yet.

### Terrain Layer Density — Population Graph 4.8f3c1 (v2 preview)

Assign Terrain Nodes (0–7) in Object Controller's Population Graph section, insert Terrain Layer Density (terrainDensity) and choose slot, layers [{layerId,density}], defaultDensity (1), outsideDensity (0), seed (0). IDs refer to global Terrain layer IDs 0–255, not RGBA channel indices. The adapter uses Creator 3.8.8 public getBlockLayers/getWeight/size/blockCount/weightMapSize, verified against https://github.com/cocos/cocos-engine/blob/v3.8.8/cocos/terrain/terrain.ts . Samples use inverse Node transform and terrain-local XZ, bilinear within each block, no cross-block interpolation, normalized active-channel weights; single-layer blocks use their one layer's density, no-layer blocks default. Exact shared block boundaries select the next block except the far edge. This is a CPU probability model, not an exact GPU texture-filter match; no height projection, raycast or material readback. Add Surface Projection separately to place on ground. Explicit Respawn/Analyze reads current weights; increment graphTerrainRevision after paint/layer edits for rebuildOnChange (no full weight-buffer hash each frame). Missing/unbuilt Terrain or invalid samples fail preflight without deleting existing population. Install Examples adds TerrainDensityPopulationGraph.json. Native Creator 3.8.8 test remains NOT RUN.

### Mesh Material Density — Population Graph 4.8f3c2 (v2 preview)

Assign up to eight static MeshRenderer Nodes in graphMaterialNodes. Insert materialDensity with slot 0–7, materialDensities (one 0–1 probability per primitive/material index, max 16), rayHeight 5, rayDepth 10, outsideDensity 0, seed 0. CPU-readable indexed triangle-list mesh required (max 65,536 vertices and 16,384 triangles per source). Reuses immutable triangle BVHs; selects nearest double-sided triangle on a bounded World-down ray, exact height ties favor lower primitive index. A zero-density nearest hit never falls through to a deeper submesh. Does not move candidate positions; use Surface Projection separately. Material assignment is by primitive index, not material asset identity, texture alpha, shader, skinning or visibility. Intended for static meshes only. Explicit Respawn/Analyze rebuilds geometry; increment graphMaterialRevision after in-place changes. Invalid input fails before population commit. Install Examples adds MaterialDensityPopulationGraph.json. Native Creator acceptance remains pending.

## Documentation

Start at [`docs/index.html`](docs/index.html) for the multi-page guide, Inspector usage, API references and TypeScript examples.

## Compatibility notes

The extension declares a minimum editor version of `>=3.8.2`. Automated tests cover TypeScript and a mocked Cocos runtime; full Cocos Creator Editor validation, including older 3.8.x patch versions, has not been performed. Mesh bending currently targets readable static meshes; junction patches are planar XZ surface patches. Collider and Particle tools are not included.

Licensed under MIT.

### Mesh Gizmos and Morph coordinate space

Selected mesh generators (Road, Extrude, MeshDeform, JunctionMesh, ObjectBender) can show a bounded wireframe when Cocos-Gizmos is installed. `SplineMorph.space` now supports `World` (legacy default) and `Local` (source-local knot/control-point blending).


### Prefab spawners (0.9.5)
`SplineInstantiate` and `SplineObjectController` offer Inspector **Spawn**, **Respawn**, **Clear Spawned**, and **Spawn On Start**. A saved generated root skips automatic Play spawns. ObjectBender supports **KeepHierarchy** or **SequentialMeshes** with **Part Gap**. See `docs/pages/objects.html` and `docs/pages/bender.html`.

### Physically sized railway tiles (v0.9.6)

`SplineMeshDeform`: select **Repeat** → **Repeat Layout: Source Length** → **Tile Length: 0 (Auto)** → **UV Mode: KeepOriginal** for imported meshes with UV atlases. The last instance is geometrically cropped to fit a non-integer path length (interpolating UV0/normals); full instances keep their authored dimensions. Old Count mode is still supported and remains the serialized default. See `docs/pages/deform.html`.

### SplineModifiers Gizmos & examples

Select SplineModifiers with Cocos-Gizmos installed to preview cyan Offset trajectories, green Width multipliers, key markers colored by Speed, and optional Scale/Roll axes. The gizmo guides do not alter a mesh or move knots. See [`docs/pages/length-modifiers.html`](docs/pages/length-modifiers.html) for Inspector, API and worked examples (vehicle slowdowns, road widening, lane changes and object scaling).

### Road UV orientation (v0.9.8)

SplineRoad can map spline distance along **U** (horizontal road images) or **V** (vertical road images, legacy default). Set `uvDirection`, `uvMetersPerRepeat`, `uvWidthTiles`, optional reverse-axis toggles, and U/V offsets in the Inspector. Configure the texture sampler for Repeat wrapping on the longitudinal axis. No source image rotation needed. See `docs/pages/road.html`.

### Steep 3D spline geometry (v0.9.9)
Road, Extrude, MeshDeform and ObjectBender use continuous frames to avoid abrupt section flips near vertical tangents. Road warns when sharp bends can self-overlap; JunctionMesh remains a surface patch intended for approximately coplanar junctions. See `docs/pages/road.html`.

### Sharp road corners (v0.9.10)

`SplineRoad` → **Sharp Corners** → **Corner Mode = Join And Trim** joins outside edge offsets with miters and smoothly trims inner corners where road width exceeds bend radius. Existing scenes default to Legacy. Not a general 3D mesh Boolean union. See `docs/pages/road.html`.

### Junction Mesh Road-Matched UV (v0.9.12)

`SplineJunctionMesh` → **UV Mode = Road Matched** samples the actual asphalt edge vertices and UV0 coordinates from each connected `SplineRoad` and blends directions only near the junction center. Set **UV Blend Start = 0.55** and assign the **same shared Material** to all Road meshes and the junction; texture samplers must use **Repeat U/V**. Supports both longitudinal UV axes, reverse, offset, tiling and variable Road width. Legacy `World Projected` remains the default. The center still distorts painted lane markings; no mesh Boolean or automatic marking removal. See [`docs/pages/junction-mesh.html`](docs/pages/junction-mesh.html).

### Breaking API cleanup (Phase 1)

`SplineInstantiate.rebuild()` and `SplineObjectController.rebuild()` have been removed. Use `respawn()` to replace their generated instances or `spawn()` to preserve existing ones. Geometry components' canonical `rebuild()` functions are unchanged. See [migration notes](docs/LEGACY_MIGRATION_VI.md) and [Unity parity roadmap](docs/UNITY_PARITY_ROADMAP_VI.md).

### Cocos-Gizmos v3 dependency (development branch)

The spline core drawers import the upstream `registerGizmos` decorator via `db://cocos-gizmos/RegisterGizmos` (Cocos-Gizmos v3.0.3+ must be installed/enabled). Selected knots offer two interactive tangent Move handles and a rotation handle. See [integration notes](docs/GIZMOS_V3_INTEGRATION_VI.md); native Undo/Redo and Cocos Creator Editor 3.8.8 still require manual verification.

### Editor-only mesh and modifier drawers

Road/Extrude/MeshDeform/JunctionMesh/ObjectBender and Modifiers now use standalone Cocos-Gizmos v3 drawers. Geometry preview caches stay with their owning Components and are exposed via read-only methods; drawing is no longer implemented by runtime Components. Cocos Creator live smoke tests remain required.

### Phase 2.1 — Batch Knot Editor (development)

Mark knots in the SplineContainer Inspector and use **Select in Scene**, **Snap marked** or **Align marked**. Snap uses container-local grid units and respects 2D dimensions. See [Vietnamese editor guide](docs/SPLINE_EDITOR_PHASE2_VI.md). Node CI covers math, batch snapshots, validation and rollback; native Cocos Creator Editor Undo/Redo must still be tested.

### V2 test builds (not releases)

Active development branch: [`v2`](https://github.com/PhuNope/Cocos-Splines/tree/v2). Every successful push to `v2` runs validation and publishes a downloadable ZIP under [GitHub Actions artifacts](https://github.com/PhuNope/Cocos-Splines/actions/workflows/ci-release.yml). The artifact is named `cocos-splines-v2-<full commit SHA>`, and contains the installable `cocos-splines-v2-<short SHA>.zip`.

To test, open the latest successful **v2** workflow run, download its Artifact, unzip that GitHub artifact, then extract the nested extension ZIP into `<your-project>/extensions/` to obtain `extensions/cocos-splines/package.json`. Enable `Cocos-Gizmos v3.0.3+` first, then enable Cocos-Splines in Extension Manager.

To build locally after `npm run build`, run `npm run package:preview`. The preview packager does **not** create Git tags or GitHub Releases. **No release/tag is authorized until explicitly approved by the owner.** Preview outputs are identified by commit SHA; `package.json` version remains unchanged until release authorization.

Automated validation does not replace testing inside Cocos Creator 3.8.x, especially Gizmos interactions, native Undo/Redo and prefab serialization.

### V2 Phase 2.2a — World knot positioning (preview)

Batch Knot Tools now offers **Local / World** for 3D curves with correctly transformed nested rotation/nonuniform scale, plus **Move marked** by numeric Delta X/Y/Z. XY2D/XZ2D remain constrained to local editing to avoid invalid off-plane placements. See [editing guide](docs/SPLINE_EDITOR_PHASE2_VI.md). This is not yet interactive multi-knot dragging and does not certify native Editor Undo/Redo.

### V2 Phase 2.2b — Interactive group move preview

Select multiple 3D Knot nodes belonging to one SplineContainer in the **Batch Knot Tools → Select in Scene** action. A single group Move Gizmo appears at the first selected Knot's world position: drag to translate the selected knots without moving unrelated knots. Escape restores the group. On release, a Scene snapshot is requested. Creator 3.8.8's actual native Undo/Redo, mouse picking and prefab behavior remain to be manually verified; see [Vietnamese editor guide](docs/SPLINE_EDITOR_PHASE2_VI.md).

### V2 Phase 2.3 — Mesh Surface Snap (preview)

In SplineContainer Inspector → Batch Knot Tools, mark 3D Knots, click **Refresh meshes**, select a readable MeshRenderer outside the spline and **Snap to Surface**. A CPU World-Y raycast lands knots on the triangle mesh without Physics Collider. Requires imported mesh **Allow Data Access**, single submesh and RGB32F position attributes; max 20,000 triangles and 64 knots. Missing ray hits abort the entire batch. See [guide](docs/SPLINE_EDITOR_PHASE2_VI.md). Live Creator Editor Undo/Redo, asset import variations and prefab overrides still need testing.

### V2 Phase 2.4 — Surface normal alignment (preview)

Surface Snap now optionally aligns the selected Knots' **local +Y** axis with the upward mesh surface normal while attempting to preserve their existing world forward heading. The checkbox is **off by default**, and position-only snapping remains unchanged. Rotation changes may affect knot-local tangent curves; see [Vietnamese editor guide](docs/SPLINE_EDITOR_PHASE2_VI.md). Requires real Cocos Editor testing for native Undo/Redo and Prefab overrides.

### V2 Phase 2.5 — Smooth surface normal alignment (preview)

Surface Snap now offers **Smooth normals on shared mesh vertices**, enabled only when **Align Knot +Y** is on. The default is **off**, with an optional crease-angle threshold (0–89°, default 60°). It reduces Knot rotation discontinuities between neighboring triangles that share vertex indices; split UV/hard-edge vertices remain sharp. The smoothing never alters hit positions. See [Vietnamese editor guide](docs/SPLINE_EDITOR_PHASE2_VI.md). Native Creator Editor smoke tests still required.

### V2 Phase 2.6 — Collider/Terrain Surface Snap (preview)

Surface Snap can now target an explicit **(mesh)** MeshRenderer or **(collider)** 3D Physics Collider (including TerrainCollider, when supported by the selected Physics backend). Collider raycasts use Cocos Creator's PhysicsSystem, filter hits to only the selected target, and do not require mesh Allow Data Access. Smooth normals remain mesh-only; position and optional hitNormal rotation use the existing atomic batch workflow. See [Phase 2 editor guide](docs/SPLINE_EDITOR_PHASE2_VI.md). Test in an actual Creator 3.8.8 Scene before using for production terrain. `list-surface-meshes` was renamed to `list-surface-targets` in the developing `v2` branch.

### V2 Phase 2.7 — Verified batch editing (preview)

All Inspector batch Knot operations use an isolated transaction coordinator: read Scene transform state before editing to avoid overwriting stale data, apply edits via official Scene property messages, read back results, then request one native Scene snapshot. Failed writes, mismatched read-back and rejected snapshots trigger best-effort reverse rollback. Unit tests cover these paths; **Creator Editor native Undo/Redo is not certified until verified in a real 3.8.8 scene**. See [test checklist](docs/SPLINE_EDITOR_PHASE2_VI.md).

### V2 Phase 2.8 — Shared Gizmo transaction lifecycle (preview)

Knot tangent Move, Knot Rotate and 3D multi-Knot Group Move now share `SplineGizmoEditTransaction` for baseline capture, cancel restoration, no-op detection, one requested Scene snapshot on completed edits, and guarded rollback when a snapshot request fails. This uses the existing official Gizmos v3 `begin/update/end/cancel` lifecycle rather than an extra legacy handle system. **Automated tests do not certify native Editor Undo/Redo or prefab overrides**; test in a real Creator 3.8.8 Scene before production use.

### V2 Phase 2.9 — Gizmo invalidation safety (preview)

Knot Group Move, Tangent and Rotate transactions now cancel when Scene context changes while dragging (selection, reparent, deleted Knot, disabled component, changed group membership). Surviving group members in the original spline are restored; reparented objects are not overwritten. Guarded async failures do not revert newer changes. No polling or legacy Editor API is introduced. Validate native Undo/Redo and Prefab overrides in Creator 3.8.8 before using in production; see [editor checklist](docs/SPLINE_EDITOR_PHASE2_VI.md).

### V2 Phase 2.10 — Multi-Knot Group Move in 2D (preview)

The Editor Group Move handle now works for multi-selected Knots on **XY2D** (X/Y/XY handles) and **XZ2D** (X/Z/XZ handles), alongside the existing 3D Group Move. Dragging is converted to SplineContainer-local coordinates, so the hidden 2D axis and every Knot's relative offset are preserved, including under rotated or non-uniformly scaled Containers. Cancel restores the group; valid End requests one Scene snapshot. Note: with a heavily tilted Container, World-axis handle visuals can differ from the actual projected local-plane motion. [Editor test guide](docs/SPLINE_EDITOR_PHASE2_VI.md). Native Undo/Redo is not certified without Creator testing.

### V2 Phase 2.11 — Container-local Group Move handles

XY2D and XZ2D multi-Knot Group Move now uses the **SplineContainer local coordinate frame** for the rendered arrows, drag planes, picking and position changes, including rotated and nonuniformly scaled Containers. This requires the **matching Cocos-Gizmos v3 development preview** with `Gizmos3D.supportsMoveFrameNode`; the original v3.0.3 stable ZIP does not include this feature. Install/update **Gizmos first**, then the Cocos Splines `v2` preview. Older Gizmos builds hide only the unsupported 2D Group Move, rather than showing incorrect World axes. 3D Group Move and individual Tangent/Rotate tools remain available. See [Vietnamese test checklist](docs/SPLINE_EDITOR_PHASE2_VI.md).

### V2 Phase 2.12 — One history owner for multi-Knot Group Move (preview)

Multi-Knot 3D/XY2D/XZ2D Group Move no longer relies on native SelectGizmo history for a computed group property. The matching **Cocos-Gizmos v3 development preview** exposes `supportsExternalHistory` and `history:'external'`; Splines writes each affected **serialized Node.position** through the official Scene Editor set-property message with `record:false`, then requests a **single** Scene snapshot after all writes succeed. Prevalidation, partial-write rollback, no-op and stale-context protections are covered by automated tests. This is intended to preserve Prefab Instance overrides, but native 3.8.8 Editor Undo/Redo and Prefab apply/revert still require manual validation. See [Vietnamese acceptance checklist](docs/SPLINE_EDITOR_PHASE2_VI.md). Install Gizmos first, then Splines.

### V2 Phase 2.13 — Serialized Knot Tangents and Rotation (preview)

Individual Knot Tangent Move and Rotate Gizmos now share the same **external-history ownership** as multi-Knot Group Move. The Editor writes the real `SplineKnot.mode`, `tangentIn/out`, tangent handle Node positions, or `Node.rotation` (local quaternion) via official `scene:set-property` messages with `record:false`, followed by one snapshot after a completed change. Cancel and failed commits restore previous data. Install the matching Cocos-Gizmos v3 preview (supportsExternalHistory) first. Native Undo grouping and Prefab Instance overrides must still be verified in Creator 3.8.8. See [Vietnamese Phase 2 guide](docs/SPLINE_EDITOR_PHASE2_VI.md).

### V2 Phase 2.14 — Serialized Gizmo history gate (preview)

Knot Group Move / Tangent / Rotate now share an Editor-only per-SplineContainer history gate: another Knot drawer in the **same spline** cannot begin a drag while a previous `scene:set-property`/snapshot/rollback is pending. A different SplineContainer is unaffected. Cancel and no-op release immediately; async rejected snapshots release only after rollback. When a transaction settles, the original SplineContainer's revision cache is invalidated; Road/Extrude/MeshDeform's existing update-time revision signatures can then rebuild from the actual Knot state (including native Undo/Redo). See [Vietnamese test guide](docs/SPLINE_EDITOR_PHASE2_VI.md). Requires the matching Cocos-Gizmos v3 preview with `supportsExternalHistory`. Native Undo/Redo and Prefab overrides remain unverified in a real Creator 3.8.8 Editor.

### V2 Phase 2.15 — Scene Lease for stale Editor IPC

The Knot Gizmos history pipeline now captures an immutable hierarchy **Scene Lease** at drag begin. If the Scene is unloaded, a nested Prefab editor root is replaced or an ancestor is reparented, pending Group/Tangent/Rotate serialization checks the lease before and after each Editor IPC operation and refuses further property writes, snapshot or cross-Scene rollback. An already submitted IPC request cannot be revoked; this prevents **subsequent** wrong-Scene requests. Regression tests cover delayed `query-node`, `set-property`, snapshot, active drag cancellation and same-UUID root replacement. Requires the existing matching Cocos-Gizmos v3 preview; no Gizmos upgrade is needed for this phase. [Creator acceptance instructions](docs/SPLINE_EDITOR_PHASE2_VI.md).

### V2 Phase 2.19 — Resample Spline (create new copy)

Open **SplineContainer Inspector → Resample Spline · new copy**. Choose `Knot count` or `Max spacing`, a Local/World arc metric and a maximum *sample-estimated* geometry deviation. The tool fits Broken-mode cubic Bezier tangents to the original curve sampled at even arc distances and creates a **new sibling SplineContainer**, leaving all source Knots and Prefab instances unchanged. It refuses a plan whose sampled deviation exceeds the tolerance. Supports open/closed 3D/XY2D/XZ2D and non-uniformly scaled Containers; the source root's local transform is copied. Individual Knot rotation/child handles/attached generators are not copied; this is a geometry resample, not a full prefab clone. Native Editor Undo/Redo remains to be validated in Creator 3.8.8. See [Vietnamese editor guide](docs/SPLINE_EDITOR_PHASE2_VI.md).

**Noise Layers preview (selected only):** select Spline Noise Layers, assign Source Spline (or use the component's own/parent SplineContainer), enable Show Gizmos. Cyan = noise-displaced centerline, gray = source, amber = displacement vectors. Gizmo Samples 8–128, with independent source/vector visibility; preview uses ordinary Object Controller's world rotation × spline frame and the same deterministic noise sample. No Knot edits, prefab spawning, or runtime signature changes. Uniform normalized-arc sampling may alias high-frequency octaves; not a certified curve/mesh result. Native Creator 3.8.8 acceptance pending.

**Geometry Graph Noise Path — Component Layers:** add Spline Noise Layers to the SAME Node as the Geometry Graph Renderer, insert Noise Path before Ribbon/Tube/Extrude/Mesh Deform, choose Noise Source = Component Layers (same Node), or set `noiseMode:1` in JSON. Uses all enabled layers and global seed, summed once in the upstream path frame; path's normalized sampled WORLD arc and open/closed status govern noise (not the Noise component's own spline assignment). Disabled component or no effective displacement passes through. Missing component/invalid enabled layer fails without replacing the mesh. Inline mode 0 (default) preserves existing graph parameters. Live rebuild, profiling and bake use the same field. Graph JSON is not a self-contained copy of the component: configure the component separately on each renderer, including after branch/shared graph copying. Native/import serialization acceptance pending; sampled resolution is not a continuous geometry guarantee.

**Spline Road — Noise Layers:** add Spline Noise Layers to the Road Node and enable Use Noise Layers (default off). Uses the full source normalized progress, stable World frame offsets and rebuilt sampled tangents/UV distance. Cropping does not restart the noise phase; exact closed ring seam, open Fade Ends recommended near junctions. The underlying spline, followers, traffic centerline and physical collision are not displaced; nominal traffic width does not describe the displaced centerline. Road-Matched Junction reads generated asphalt rings, but arbitrary noise may still create junction gaps or self-intersections. Use sufficient Samples Per Curve. Native scene serialization and portable authoring package support for this opt-in setting are not certified.

**Spline Extrude — Noise Layers:** add Spline Noise Layers on the Extrude Node and enable Use Noise Layers (default off). Shared sampled World frame displacement preserves original source progress, and effective noise switches longitudinal UVs to sampled displaced world length. Open caps use displaced centers and tangents; radial/cap normals are converted from world using the output matrix transpose. Constant-radius full closed tubes share the first/last ring; legacy radius taper is unchanged (unequal end radius can leave a seam). Disabled/zero displacement retains legacy mesh and UV formulas. The underlying spline and gameplay/collision remain unchanged. Native Creator 3.8.8 and portable schema acceptance pending.

**Spline Mesh Deform — Noise Layers:** add Spline Noise Layers to the same Mesh Deform Node and enable Use Noise Layers (default off). Effective displacement builds a bounded sampled world arc of the selected source range, preserving original noise progress. Stretch/Repeat Count distribute along the displaced sampled arc; Repeat Source Length clips the last tile against that arc, Distance UV uses its length, and original/continuous UV modes retain their existing atlas contract. Normals/tangents use the existing mesh deformation math. No effective sampled displacement uses the legacy evaluator and metric exactly. Invalid layers/missing component keep the previous mesh and preview; source geometry is read-only. Sampling is approximate (192–2048 full-range steps), not exact analytic arc length, and source mesh subdivision is still required. No gameplay, collision or portable package certification.

**Spline Object Bender — Noise Layers:** add Spline Noise Layers on the same root Node as Object Bender, enable Use Noise Layers (off by default), and Apply/Rebuild. Both Keep Hierarchy and Sequential Meshes map captured root-local longitudinal coordinates to the selected displaced sampled world arc. UV0 and materials are preserved; child transforms and original mesh assets are not modified. Restore releases generated meshes and returns original references. All child meshes and preview lines are prepared before binding; failed allocation or bind restores the previous references (if the engine itself rejects rollback, Restore is required). No effective sampled displacement retains the legacy path. Rest geometry is captured until Restore; restore and recapture after changing hierarchy/source geometry. Visual approximation only, not collider/gameplay deformation. Native Creator 3.8.8 and portable schema acceptance pending.

**Noise renderer comparison example:** Install Examples → Noise/NoiseRendererExample.ts; add CocosSplinesNoiseRendererExampleV2 to an empty Node and Play. Five baseline/noise pairs share the same authored seed and two-layer settings. See the installed Noise/NoiseRendererExample.md for crop, loop, repeat and NR01–NR10 native acceptance (NOT RUN).

**Portable authoring V26 — Renderer Noise Layers:** choose V26 in Spline Authoring Group JSON export. Road/Extrude preserve Use Noise Layers and the typed same-Node SplineNoise component; Geometry Graph Noise Path Component Layers requires that same-Node component (local or active shared graph). Existing V1–V25 records retain their exact schemas; older component-bearing schemas reject active noise renderer settings rather than silently dropping them. Disabled noise component is valid and remains disabled. Internal spline links, layer values, assets and readback/rollback use existing group workflows. Mesh Deform/Object Bender with Noise Layers are not portable in V26 (source mesh/hierarchy dependencies); native Creator 3.8.8 import and serialization NOT RUN. The Inspector export selector now dispatches every offered schema numerically (V17–V25 previously fell through to V1).

**Portable authoring V27 — Mesh Deform:** saves explicit readable single-submesh Source Mesh UUID, optional component Material, axis, stretch/repeat settings, physical tile length, flip, width/height, range, UV mode/scale, rebuild/gizmo settings and Use Noise Layers. Same-Node Noise Layers is required when enabled. Source assets are checked/remapped by existing package workflow; native import binds the typed asset inside the new wrapper, rebuilds enabled Mesh Deform after all bindings, rejects swallowed rebuild failures and rolls back the whole group on error. No generated mesh bytes or renderer overrides are serialized. V1–V26 shapes unchanged; Object Bender remains excluded. Native Creator 3.8.8 NOT RUN.
