# Kế hoạch Unity parity — Cocos Splines

## Nguồn và giới hạn

- **Dreamteck.zip**: bản gửi có `Splines/Examples` (Following/Junctions/LengthEvents/Projection/RollerCoaster), không chứa Dreamteck runtime core. Đối chiếu theo ví dụ, không suy ra API đầy đủ.
- **SplineArchitect.zip**: có Spline/Segment, SplineConnector, SnapSettings, NoiseLayer/NoiseGroup, Population, Deformation và Editor Handles.
- **ToolBuddy.zip**: có Curvy Splines, Curvy Generator/CG Modules, controllers, JSON/SVG converters, ConformPath và các module processing.
- Chỉ đối chiếu hành vi. Không sao chép code/asset thương mại của Unity.

## Inventory code Cocos hiện tại (0.9.12)

Đã có: `SplineContainer/Knot`, `SplineAnimate`, `SplineJunction`, `SplineTrigger`, `SplinePositioner`, `SplineProjector`, `SplineRoad`, `SplineExtrude`, `SplineMeshDeform`, `Spline2DPath`, `SplineJunctionMesh`, `SplineInstantiate`, `SplineObjectController`, `SplineObjectBender`, `SplineMorph`, `SplineModifiers`. Chức năng hiện diện không đồng nghĩa parity hoàn toàn.

| Reference feature | Gap / next step | Phase |
| --- | --- | --- |
| SplineArchitect Editor handles, rotate, multi-knot selection | Chưa có workflow tương đương hoàn chỉnh | 1–2 |
| SplineArchitect SnapSettings / align / snapping | Thiếu tool tích hợp editor | 2 |
| SplineArchitect Noise/Population | Noise Layers, density masks/exclusions/world spacing, opt-in weighted prefab variants và explicit Collider World AABB avoidance (3.8c1). Còn thiếu terrain conform, Collider OBB/mesh chính xác, population graph | 3–4 |
| SplineArchitect connectors / Curvy connections | Có Junction cơ bản; thiếu network graph operations | 3/5 |
| Curvy JSON/SVG converters | Legacy Unity JSON import + Cocos versioned geometry JSON round-trip 3D/XY2D/XZ2D (preview); SVG single-path import/export 2D. Thiếu SVG multi-path/transform/arc và full component/prefab serialization | 3 |
| Curvy ConformPath, BuildVolumeCaps/Spots | Một phần qua geometry hiện có | 4 |
| Curvy Generator / CG module graph | Chưa có typed module graph + dirty propagation | 4 |
| Curvy advanced controllers | Animate/Positioner mới hỗ trợ một phần | 5 |
| Dreamteck example trains, switching, projection, length events | Kiểm chứng theo workflow ví dụ | 5 |

## Triển khai theo thứ tự phụ thuộc

### Phase 1 — Cleanup & Gizmos architecture

- [x] Slice 1.1: xóa alias `rebuild()` ở hai prefab spawners, cập nhật tests và migration.
- [x] Slice 1.2a: migrate Container/Knot drawers, tangent/rotation gizmo ports (chưa smoke test Editor).
- [ ] Slice 1.2b: tách Gizmos Drawer khỏi Component theo SOLID, dùng `@registerGizmos(Drawer)` Cocos-Gizmos v3. Kiểm tra resolve Asset DB và build Editor/Preview trước khi hard import.
- [ ] Slice 1.3: bỏ direct Gizmos callbacks từng nhóm sau khi chuyển xong; kiểm chứng selection và Undo/Redo.
- **Exit:** `npm test`, `npm run check:runtime`, smoke test Cocos Creator 3.8.8. Không giữ hai cơ chế Gizmos cùng chạy.

### Phase 2 — Spline Editor

- [x] Phase 2.1: Knot mark/select, local grid snap, axis align và batch snapshot (chưa smoke test Editor).
- [x] Phase 2.2a: World snap/align 3D + Local/World group Move bằng delta, kiểm tra affine worldMatrix, giữ 2D constraints.
- [ ] Phase 2.2b: interactive multi-knot drag, native Undo/Redo cho tangent/rotation, snap to surface.

Multi-select, Move/Rotate knots, kéo tangent trực tiếp, insert/split/join, snap grid/surface, align và Undo transaction. **Exit:** curve continuity, knot rotation, 2D/3D drag, undo.

### Phase 3 — Core & interoperability

Deterministic sampling/cache, nearest point, spline data, noise layers, connector graph, JSON/SVG round-trip. **Exit:** numerical and serialization regression tests.

- [x] Phase 3.1 — Network graph + direction-aware shortest routes across existing Junction links, seam support, optional world-gap validation, route preview API and SplineAnimate ShortestRoute (new enum 4; modes 0–3 unchanged).
- [x] Phase 3.2a — Editor Check Connectors (world gap + tangent axis-angle), safe position-only snap of an open spline endpoint to a link, Scene lease/revision preflight, serialized transaction + rollback and regression tests.
- [x] Phase 3.2b1 — G1/C1 endpoint tangent alignment for Broken target knots, including handle-node overrides, Knot rotation, nonuniform scale, Reversed spline side mapping, Scene guard and single-snapshot rollback.
- [x] Phase 3.3 — ShortestRoute On Arrived + opt-in auto-stop at exact normalized arc progress (including same-frame junction switch, reverse, boundary and editor/runtime event subscriptions), with rearm and regression tests.
- [x] Phase 3.4 — Shared bounded graph/route LRU with automatic invalidation on spline getRevision/worldMatrix/active Junction/links, negative-result caching, explicit clear/stats APIs and mock regression coverage.
- [x] Phase 3.5 — Opt-in World-distance shortest routes (sampled cumulative world arc, scale/rotation-aware, bounded 4096 samples/spline), Route Cost Space Inspector, independent world/local cache snapshots and regression tests.
- [x] Phase 3.6a — Route diagnostics (reachable/unreachable/invalid), opt-in per-Junction-exit Max Followers admission, waiting at marker + retry, occupied slot release on lifecycle/teleport, runtime & pure regression tests.
- [x] Phase 3.6b1 — FIFO per-exit admission queues, queue visibility + diagnostics, opt-in congestion-aware alternate path planning, independent route memo keys and runtime regression tests.
- [x] Phase 3.6b2a — Opt-in centerline world-arc headway and soft braking on shared spline, closed seam/reverse/nonuniform-scale support, blocked/cleared events, lifecycle cleanup and regression tests.
- [x] Phase 3.6b2b1 — Manual per-exit Green/Red signal (including unlimited exits), opted-in 0..10 priority admission with FIFO within tier, signal-aware reroute, diagnostics and runtime regression.
- [x] Phase 3.6b2b2a — Opt-in SplineTrafficController with deterministic Green/Yellow/All-Red phase scheduling, explicit conflict-pair validation, manual-state restoration, single-controller lease, runtime lifecycle and mock regression tests.
- [x] Phase 3.6b2b2b1 — Adaptive queue-demand SplineTrafficController with minimum/maximum Green, time-aged demand priority, explicit fixed-mode fallback, bounded dt, Yellow/All-Red safety and regression tests.
- [x] Phase 3.6b2b2b2a — Read-only bounded sampled 3D exit proximity diagnostics (candidate/missing/same-Green/uncertain, Editor Inspector action) and opt-in logical headway Lane ID (0–31) with regression tests.
- [x] Phase 3.6b2b2b2b1 — Opt-in physical lane centers using spline-frame offset and World sweep-sphere proximity against other opt-in followers (including cross-spline), offset-speed integration and mock regression.
- [x] Phase 3.6b2b2b2b2a — Sparse 3D spatial-hash broadphase for opt-in proximity, cached sampled sweep, safe oversized-query fallback, configurable sweep precision and read-only cross-system traffic telemetry with regression tests.
- [x] Phase 3.6b2b2b2b2b1 — Opt-in Cocos 3D Collider.worldBounds-derived conservative bounding-sphere proximity and explicit per-exit World asphalt half-width 3D conflict diagnostics (with vertical clearance), Inspector and mock regression.
- [x] Phase 3.6b2b2b2b2b2a — World-AABB obstacle narrowphase for swept follower spheres; read-only sampled nominal SplineRoad asphalt widths (taper/range/modifiers), auto-by-connection index Inspector and mock regression.
- [x] Phase 3.6b2b2b2b2b2b1 — Explicit stationary World OBB narrowphase for swept spheres, orthonormal basis validation, conservative registry broadphase radius, immutable snapshots and regression coverage. API-only; native Collider auto-adapter remains pending.
- [x] Phase 3.6b2b2b2b2b2b2a — Opt-in 3D BoxCollider World OBB preview adapter in SplineAnimate + Inspector, local center/size and orthogonal nonuniform world scale, bounds consistency check, fallback AABB, mock regression.
- [x] Phase 3.6b2b2b2b2b2b2b1 — Explicit stationary World Capsule narrowphase (swept sphere against cylinder and rounded caps), conservative registry broadphase, copy isolation, regression tests. Fixed BoxCollider Inspector test contract.
- [x] Phase 3.6b2b2b2b2b2b2b2a — Opt-in CapsuleCollider adapter, X/Y/Z and uniform world scale, bounds consistency check, AABB fallback, runtime and Inspector mock coverage. Native backend validation pending.
- [x] Phase 3.6b2b2b2b2b2b2b2b1 — Explicit WORLD mesh triangle swept sphere narrowphase with double-sided face/edge/corner contact, bounded immutable BVH, opt-in SplineProximityRegistry.setMesh and triangle test telemetry. Mock regression coverage; not yet a native MeshCollider adapter.
- [x] Phase 3.6b2b2b2b2b2b2b2b2a — Opt-in 3D MeshCollider → World triangle BVH adapter, supported triangle-list submeshes and half-float position reader, center + affine transform, worldBounds sanity check, convex/readability fallback, cached BVH on unchanged mesh hash/pose and tests.
- [x] Phase 3.6b2b2b2b2b2b2b2b2b1 — Opt-in bounded constant-WORLD-velocity prediction for registered follower shapes; relative-space segment sweeps, motion-expanded broadphase, pause/seek/disable lifecycle, telemetry and offline regression tests.
- [x] Phase 3.6b2b2b2b2b2b2b2b2b2a — Headless profiling harness + deterministic broadphase/BVH complexity gates, opt-in in-runtime limit() sampler (p50/p95, counters), CI JSON artifacts and manual Creator 3.8.8 acceptance checklist. **Native validation NOT executed.**
- [x] Phase 3.6b2b2b2b2b2b2b2b2b2b — Opt-in bounded constant-acceleration relative sweeps with per-segment quadratic chord error, acceleration-expanded broadphase and conservative rotation-envelope collision for non-spherical shapes, Inspector + offline tests. Native 3.8.8 validation pending.
- [ ] Phase 3.6b2b2b2b2b2b2b2b2b2c — Exact rotating geometry narrowphase, native Creator 3.8.8 physics validation/profiling, physical collision resolution and server-authoritative multiplayer traffic.
- [x] Phase 3.2b2a — Explicit Junction target endpoint AutoSmooth/Linear/Mirrored/Continuous → Broken conversion preserving currently evaluated tangents, including Knot-space vectors and handle nodes, read-only Scene planner + fingerprint/transaction, best-effort rollback, single snapshot and regression tests. Native Creator 3.8.8 undo/prefab acceptance pending.
- [x] Phase 3.2b2b1 — Explicit Junction Join → New Spline: two exact endpoints of distinct open source splines, transform-independent WORLD cubic copy into anchor-local space, reversed traversal and one seam Knot, scene/source revision guard, bounded Knot count, rollback on failure and single Editor snapshot. Sources, Junction and prefabs untouched. Pure/Scene/Editor regressions. Native 3.8.8 acceptance pending.
- [x] Phase 3.2b2b2a — Junction multi-link Fan-out Join: one anchor + 2–8 unique exits; one separately generated joined spline per exit under one new group, preserving branch topology without out-and-back geometry; multi-route planner and Scene guard, single snapshot, group-level cleanup, bounded 256-Knot batch, pure math and Editor regression tests. Native 3.8.8 acceptance pending.
- [x] Phase 3.2b2b2b1 — Multi-Junction endpoint-only route join: deterministic minimum-switch BFS over full spline chains across at least two distinct Junctions; up to eight unique open source splines and 128 output knots, World/Local Bezier derivative transforms, source-wide Scene fingerprint, one-snapshot Editor transaction with cleanup, Inspector destination UUID, regression coverage. Native Editor 3.8.8 acceptance pending.
- [x] Phase 3.2b2b2b2a — Optional Join seam treatment Preserve (default), G1 or C1 for two-link, fan-out and multi-Junction Join. Shared pure math, outgoing-only Broken Knot update, immutable source spline, original incoming curve preserved, zero-tangent fail-closed, Inspector mode and regression tests. Native Creator 3.8.8 acceptance pending.
- [x] Phase 3.2b2b2b2b1 — Opt-in Multi-Junction Partial Route Slicing: mid-spline Junction links with explicit anchor start and goal end sides, shortest-switch BFS across monotonic spans of unique open splines, normalized arc-progress → geometric t conversion respecting Reversed, exact de Casteljau cubic trimming, non-destructive Join geometry and Scene lease, bounded output/rollback tests. Native Creator acceptance pending.
- [x] Phase 3.2b2b2b2b2a — Opt-in cost-aware Editor Join routing: Fewest Switches (legacy default), Shortest World Distance and Balanced (world-distance + user-defined penalty per Junction transfer), bounded deterministic route search for Full/Partial paths, sampled world-arc lookup via tAtProgress, estimated costs in transaction result, Scene lease and editor regression tests. Native Creator 3.8.8 acceptance pending.
- [x] Phase 3.2b2b2b2b2b1 — Opt-in Editor route policy filter: Ignore (legacy default), Respect Junction ExitDirection (Preserve/Forward/Backward) and Respect Direction + Green-only snapshot signals (Red/Yellow excluded). Full/Partial, distance/balanced/fewest-switch modes, source Scene lease updated on signal changes, regression Math/Scene/Editor and rollback. No runtime capacity/signal forecast. Native Creator acceptance pending.
- [x] Phase 3.2b2b2b2b2b2a — Opt-in configured-capacity / potential-phase routing: validates per-exit maxFollowers against requested follower count, checks whether any valid SplineTrafficController phase can eventually open Green, supports manual Green fallback for unmanaged Junctions, and invalidates Scene route guards when controller/phase/capacity settings change. Not runtime occupancy or prediction. Pure Math/Scene/Editor regression.
- [x] Phase 3.2b2b2b2b2b2b1 — on-demand controller congestion snapshot, per-exit reservation/queue/capacity/available slots, exact fixed-cycle next Green forecast, adaptive/paused unknown forecast and offline adapter tests.
- [x] Phase 3.2b2b2b2b2b2 — bounded fixed-cycle queue discharge/clearance forecast, explicit service and capacity policies, analytic Green work across loops, stale-state guards and offline oracle/controller regressions.
- [x] Phase 3.2b2b2b2b2b3a — adaptive sampled world-arc metric in cost-aware Editor Join, per-segment seed and quarter-chord refinement for length and lookup, bounded evaluations/depth, fail-closed underresolved metrics, untouched legacy BFS and offline math/Scene tests.
- [x] Phase 3.2b2b2b2b2b3b — adaptive World-Arc diagnostic counters, accepted sampled defect/lookup ratios, selected versus candidate scope, source-specific sampling errors and transaction result propagation; math/Scene regression coverage.
- [x] Phase 3.2b2b2b2b2b3c1 — scoped read-only Join QA Scene capture menu, spline content/placement/identity and Junction fingerprints, independent Before/Joined/Undo/Redo plus optional Prefab instance evidence reviewer, regression coverage.
- [x] Phase 3.2b2b2b2b2b3c2 — post-commit Join Plan / generated geometry readback, authored and resolved controls, transform/identity scope, independent offline parity review and regression coverage.
- [x] Phase 3.2b2b2b2b2b3c3a — extended Join QA placement/topology snapshots and scoped Prefab root-position override isolation, Save/Reopen and revert evidence validator, manifest, CLI and regressions.
- [x] Phase 3.2b2b2b2b2b3c3b1 — selected spline content preimage, single Broken knot position/tangent override persistence and dimension-aware resolved geometry checks, isolation/revert regression coverage.
- [x] Phase 3.2b2b2b2b2b3c3b2 — guarded Creator 3.8.8 prefab association snapshot, root/ordered knot asset file ID comparison, opt-in override sequence association gate and synthetic regressions.
- [ ] Phase 3.2b2b2b2b2b3c4 — native Creator 3.8.8 Undo/Prefab/adaptive route acceptance and traffic forecast validation pending.
- [x] Phase 6.1 — Extension menu **Install Examples**: optional project-local examples in assets/CocosSplinesExamples, six runtime gallery modes, reusable Train/Road/Extrude/Junction sample scripts; idempotent, no overwrite, asset-db refresh and security/regression tests. **Native Creator 3.8.8 compile/scene smoke test pending.**
- [x] Phase 6.2 — **Create Example Gallery in Scene** menu: native Editor Scene messages for a compiled Gallery component, duplicate-safe read-only Scene lookup, Scene lease guard, single snapshot, guarded cleanup, project-local quick-start guide and offline Editor regression tests. Saving an actual .scene remains a manual Creator operation; native 3.8.8 smoke test pending.
- [x] Phase 6.3 — Example Gallery 10-feature catalog: four additional runtime demos (Projection, Trigger callbacks, Modifier speed/width, source-to-output Morph), TypeScript static catalog coverage, installation/update safety guide. Native Creator 3.8.8 visual test pending.
- [x] Phase 6.4 — Installable Example Gallery expanded to 13 feature modes (Mesh Deform with procedural input, two-phase Junction Traffic signals, runtime Prefab Spawning), three project-owned imported-asset setup scripts, additive no-overwrite installation, offline TypeScript/catalog tests; native Creator 3.8.8 visual/physics/prefab acceptance pending.
- [ ] Native Creator Editor 3.8.8 Junction array, Prefab, save/reopen and runtime smoke test.

### Phase 3.7a — SVG path import/export (preview)

- [x] Strict single-path SVG d parser: M/L/H/V/C/S/Q/T/Z absolute/relative; convert lines/quadratics to exact cubic Bezier.
- [x] Create NEW sibling XY2D spline from SVG, Y-down mapping, user units-per-pixel, Broken Knot tangents in parent-local space, closed Z seam; best-effort cleanup before snapshot on failure.
- [x] Export XY2D/XZ2D from natural resolved Knot handles (supports AutoSmooth/Linear/Mirrored/Continuous/Broken), readonly Scene query; cubic path and viewBox text in Inspector.
- [x] Limits: 200 KB text, 256 segments; reject SVG transform/geometry collections instead of silently distorting; pure and mocked Editor regression tests.
- [x] Phase 3.7a1 — SVG A/a elliptical arc endpoint-to-center conversion, rotated/relative/repeated/compact flags, radius correction and degenerates, <=45° tangent-matched cubic approximation, strict limits and math/Editor regression tests.
- [x] Phase 3.7a2 — bounded multi-path SVG group import, restricted markup scanner (svg/g/path), preflight all paths, independent XY2D containers in one sibling group, shared coordinate units, one snapshot and group cleanup on failure; pure/Editor regressions.
- [x] Phase 3.7a3 — shared contour parser for multi-subpath M/m and post-Z continuation, true SVG current-point continuity, smooth tangent resets, independent open/closed spline roots with path/subpath origin naming, aggregate bounds and pure/Editor regression tests.
- [x] Phase 3.7a4 — bounded affine SVG transform list parser, shared strict markup scanner for single/group import, nested svg/g/path matrix composition, anchor/control and tangent flattening, reflected/rotated arc parity and fail-closed preflight, pure/Editor regressions.
- [x] Phase 3.7a5 — basic SVG geometry rect/rounded rect, circle/ellipse, line, polyline/polygon to canonical cubic path pipeline; corner inheritance/clamping, strict user-unit dimensions/points, mixed nested transforms, bounded aggregate preflight and pure/Editor regressions.
- [x] Phase 3.7a6 — opt-in root viewBox/viewport affine mapping, explicit width/height user-unit or px, preserveAspectRatio nine alignments/meet/slice/none, nested transform composition and tangent preservation, default raw-coordinate compatibility, preflight and pure/Editor regressions.
- [x] Phase 3.7a7 — read-only selected spline/group SVG export, bounded hierarchy traversal/dedup, common World XY/XZ coplanarity and transformed cubic controls, strict import roundtrip, Inspector text and exclusive native Save menu, selection/geometry recheck and offline regressions.
- [ ] Native Cocos Creator 3.8.8 XY2D spline geometry, prefab and native Undo acceptance; native SVG/authoring acceptance (see Phase 3.7b1).

### Phase 3.7b — Versioned Cocos JSON Geometry Round-trip (preview)

- [x] Strict `cocos-splines/geometry` v1 schema, bounded 200 KB/256 Knots, finite values, quaternion and planar validation; no arbitrary component/UUID/reference deserialization.
- [x] Read-only Scene export of natural-order **resolved Bézier** controls, closed/reversed, dimension, samplesPerCurve and local Node position/rotation/scale.
- [x] Non-destructive sibling import with explicit `Broken` tangent serialization, single snapshot and best-effort failure cleanup. Same-parent local transform reproduces World placement; different parent may change World placement.
- [x] Separate Inspector controls from legacy Unity JSON import, tests for cubic shape preservation / 3D/XY2D/XZ2D / invalid input / Scene IPC and error paths.
- [x] Phase 3.7b1 — separate opt-in authoring JSON v1 with Knot local transforms, modes/tension, raw tangents, direct handle transforms and rebuilt references, resolved cubic witness, strict allowlist and Scene readback before single snapshot; pure/Editor regressions. Geometry v1 unchanged.
- [x] Phase 3.7b2 — separate authoring group JSON v1, same-parent selection/hierarchy capture, ordered local transforms and spline records, shared authoring writer, whole-tree readback and identity-wrapper rollback, Inspector text and exclusive file export, bounded pure/Editor regressions.
- [x] Phase 3.7b3 — opt-in authoring group v2 portable scalar component configuration (LengthMonitor, Modifiers, Noise, SpeedProfile), exact class/field allowlist, implicit spline bindings only, strict empty array/reference guards, component script preflight, native dump writes and whole-group readback/rollback; v1 unchanged.
- [x] Phase 3.7b4a — opt-in group V3 portable typed Modifier Keys, Noise Layers, SpeedProfile Keys/Zones, exact bounded schemas, registered class/Vec3 reconstruction in new group, typed readback and rollback, V1/V2 compatibility, pure/Editor regressions.
- [x] Phase 3.7b4b — opt-in Group V4 internal spline bindings for four portable component types, preorder spline indices, deferred typed restoration inside wrapper, external-reference rejection, readback/rollback and regression fixtures. V1–V3 unchanged.
- [x] Phase 3.7b4c — opt-in Group V5 portable Trigger and Event Track authoring, bounded typed marker IDs/flags, internal spline references, strict empty EventHandler guards, V1–V4 compatibility and regression fixtures.
- [x] Phase 3.7b4d — opt-in Group V6 portable Junction network, bounded ordered typed links with internal spline indices, independent Junction hierarchy nodes, deferred restoration, strict reference/event guards and regression fixtures.
- [x] Phase 3.7b4e — opt-in Group V7 portable TrafficController configuration, fixed/adaptive timings, ordered typed phases/conflicts, manual road widths, internal/implicit Junction binding, cross-record exit/ownership validation and regression fixtures.
- [x] Phase 3.7b4f — opt-in Group V8 Road/Extrude authoring settings, internal spline/Modifier binding, RGBA fallback, dedicated transient renderer guards and regression fixtures.
- [x] Phase 3.7b4g — opt-in Group V9 automatic Traffic Road source remapping, ordered per-exit internal indices, spline identity validation, deferred restoration and regression fixtures.
- [x] Phase 3.7b4h — opt-in Group V10 local Geometry Graph renderer, V1/V2 DAG and layout, multi-output order, internal A/B/C spline slots, strict dependency guards, transaction-scoped rebuild before commit and regression fixtures.
- [x] Phase 3.7b4i — opt-in Group V11 local Population Graph templates, internal A/B/C spline slots, authored density/exclusion settings, dependency guards and no automatic spawning, regression fixtures.
- [x] Phase 3.7b4j1 — opt-in Group V12 existing Population Prefab asset UUID references, slot order/weight validation, AssetDB preflight, typed async binding, rollback and regression fixtures.
- [x] Phase 3.7b4j2 — opt-in Group V13 explicit Road/Extrude/Geometry Graph Material UUID slots, AssetDB preflight, guarded typed binding, rebuild/readback and regression fixtures.
- [x] Phase 3.7b4j3a — opt-in Group V14 local Geometry Graph Mesh/Profile assets, ordered typed slots, required source checks, read-only runtime input validation, deferred binding and regression fixtures.
- [x] Phase 3.7b4j3b — opt-in Group V15 shared Geometry/Population Graph JsonAssets, independent local text, active-source validation, bounded content comparison, guarded deferred binding and regression fixtures.
- [x] Phase 3.7b4j4a — explicit cross-project typed UUID mapping for V12–V15, Inspector prepare/check, strict partial mapping, collision guards, remapped preflight/readback and regression fixtures.
- [x] Phase 3.7b4j4b1 — bounded source asset package folder, direct AssetDB resolution, explicit serialized UUID traversal, source/meta SHA-256 manifest, no-overwrite export and regression fixture; dependency coverage explicitly partial.
- [x] Phase 3.7b4j4b2a — read-only package manifest/checksum validation, declared dependency linkage, destination UUID/path/content collision plan, Inspector review and regression fixtures.
- [x] Phase 3.7b4j4b2b — explicit confirmed source/meta installation, fresh plan, exclusive writes, refresh/readback, conservative owned-file rollback and regression fixtures (native acceptance pending).
- [x] Phase 3.7b4j4b3a — headless V1–V25 real-parser/source package matrix, .terrain binary support with explicit partial coverage, metadata-only conflict diagnostics and conservative rollback fixtures.
- [x] Phase 3.7b4j4b3b1 — bounded Creator 3.8.8 Terrain binary layer texture UUID scan, explicit AssetDB traversal, verification of declared binary dependencies and synthetic/integration regression fixtures.
- [x] Phase 3.7b4j4b3b2a — bounded glTF 2.0 core local image/buffer URI scan, indexed source/meta path and UUID resolution, buffer length checks, V2 coverage manifest with V1 reader compatibility, independent coverage verification and package regression fixtures.
- [x] Phase 3.7b4j4b3b2b1 — bounded GLB 2.0 header/chunk and embedded buffer validation, shared glTF external URI scanner, explicit JSON UUID traversal, V3 manifest with V1/V2 verification, package install/reuse regression fixtures.
- [x] Phase 3.7b4j4b3b2b2a — bounded FBX ASCII 7.x Texture/Video filename scan, relative path preference, indexed media source/meta resolution, V4 manifest with V1–V3 reader compatibility and package regression fixtures.
- [x] Phase 3.7b4j4b3b2b2b1 — bounded FBX binary 7.x 32/64-bit media node traversal, shared relative path resolver, V5 manifest with V1–V4 reader compatibility and source package regression fixtures.
- [x] Phase 3.7b4j4b3b2b2b2a — conservative linked embedded binary FBX PNG/JPEG signature, exact int64 IDs, explicit OO relationship and all-record path coverage, V6 manifest with V1–V5 verification and regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4j4b3b2b2b2b1 — bounded ASCII FBX canonical Base64 PNG/JPEG, exact int64 object IDs and OO links, shared binary/ASCII resolver, V7 manifest and source package regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4j4b3b2b2b2b2a — V8 unindexed local glTF/GLB .bin sidecars, no synthetic UUID/meta, exact referenced-path coverage, install/reuse/rollback regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4j4b3b2b2b2b2b1 — V9 unindexed glTF/GLB images and FBX media path-only sidecars, shared reference validation, V8 compatibility and package regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4j4b3b2b2b2b2b2a — bounded importer metadata structural/hash diagnostics, generated sidecar metadata classification, preflight/post-refresh Inspector evidence and rollback regression fixtures; strict byte policy unchanged.
- [x] Phase 3.7b4j4b3b2b2b2b2b2b1 — deterministic metadata normalization review candidates, exact JSON token whitespace comparison, source hash/AssetDB UUID/type/path observations and regression evidence. All differences still block.
- [ ] Phase 3.7b4j4b3b2b2b2b2b2b2 — collect real Creator 3.8.8 evidence and review specific normalization/registration exceptions; other embedded media, native asset package acceptance and full coverage.
- [x] Phase 3.7b4k1 — opt-in Group V16 Population internal Modifier/Noise/retained parent Node refs, typed preorder tables, deferred wrapper-scoped binding and regression fixtures.
- [x] Phase 3.7b4k2a — opt-in Group V17 referenced genuinely empty Population parent leaves and ancestor paths, deferred pruning, bounded preorder indices, strict orphan rejection, existing deferred wrapper binding, Inspector schema option and regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4k2b1 — opt-in Group V18 Population Graph Obstacle Filter with ordered internal dedicated static BoxCollider targets, bounded native settings, deferred wrapper-scoped restore, no orphan records, Inspector schema and regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4k2b2a — opt-in Group V19 ordered mixed static Box/Sphere/Capsule obstacles, strict type-specific shape fields, V18 compatibility, deferred binding and headless regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4k2b2b — opt-in Group V20 ordered Surface Projection primitive Collider slots, shared obstacle/surface target records, targetDensities validation, enabled-target requirement, deferred field-allowlisted restore and headless regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4k2b3a — opt-in Group V21 dedicated MeshCollider with typed Mesh UUID, asset preflight/mapping, guarded asset restore before Population bindings and headless regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4k2b3b1 — opt-in Group V22 saved Terrain density assets, ordered internal Terrain Node slots, typed UUID preflight/mapping, bounded height/weight/layer checks, guarded restore and headless regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4k2b3b2a — opt-in Group V23 static Material density MeshRenderer assets, ordered internal slots, primitive/material policy validation, guarded asset restore and headless regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4k2b3b2b1 — opt-in Group V24 explicit internal Shared Occupancy peer DAG, ordered slots, strict lower priority, explicit batch mode, wrapper-scoped deferred binding and headless regression fixtures. Native acceptance pending.
- [x] Phase 3.7b4k2b3b2b2a — opt-in Group V25 standalone static TerrainCollider and shared Terrain/Collider pair, typed asset mapping/preflight, ordered restore, strict node contract and headless regression fixtures. Native acceptance pending.
- [ ] Phase 3.7b4k2b3b2b2b — native V17–V25 save/reopen/Prefab, TerrainCollider backend and asset package acceptance.
- [ ] Native Creator group readback, typed-array/reference serialization, event markers, Junction links, TrafficController and renderer settings, automatic Road sources, Geometry Graph outputs, Population templates/Prefab and Material assets, Mesh/Profile inputs, shared Graph assets, handle refs, Undo/Redo and Prefab isolation; Prefab-aware migration remains separate.
- [ ] Native Creator Editor 3.8.8 Undo/Redo, Prefab/save-reopen acceptance and full CI verification remain pending.

### Phase 3.8a — Deterministic Noise Layers for Prefab Population (v2 preview)

- [x] Core `SplineNoiseMath`: bounded, stateless seeded 1D multi-octave value noise; integer cycles, normalized octave sum and exact 0/1 seam on closed splines; 16 layers max, finite-property preflight.
- [x] Serializable `Splines.SplineNoise` / `Splines.SplineNoiseLayer` with Editor Inspector settings and a revision signature, default no layers (neutral).
- [x] Optional `SplineObjectController.noise` applies Right/Up/Forward offsets during prefab placement, additive to existing Modifiers/jitter; no source Knot or mesh mutation. Null reference preserves legacy output.
- [x] Extension + Container menu **Add Noise Layers**, duplicate prevention, script availability preflight, one snapshot and installable TS asset UUIDs.
- [x] Automated pure noise, closed seam, disabled/default, input-boundary and mock population/Inspector/Editor regression tests added to v2 CI.
- [ ] Native Cocos Creator 3.8.8 Inspector layer serialization, prefab save/reopen, Gizmos and Undo/Redo acceptance.
- [ ] Next: density masks and interval-based population rules, noise preview Gizmos, optional procedural geometry consumers (none enabled by default).

### Phase 3.8b — Advanced Population Density/Exclusion/World Spacing (v2 preview)

- [x] Pure `SplinePopulationMath` with bounded 2048 candidate count, 64 density keys, 64 exclusion intervals, deterministic stable seed/index hash and strict finite World position validation.
- [x] Linear density masks, circular seam interpolation on closed paths, wrap-over-seam no-spawn intervals, and uniform density × mask thinning.
- [x] World-space center-to-center minimum spacing using spatial hash after Modifiers/Noise/Random Offset, including cross-seam and self-intersecting spline candidates. This is not Collider/OBB overlap prevention.
- [x] Serialized opt-in `SplineObjectController` properties, Inspector fields, revision invalidation, and preflight before deleting previous spawned Nodes. Disabled-by-default legacy placement and original prefab variant RNG index are preserved.
- [x] New deterministic mask, forbidden-range, spacing, invalid-policy, safe-respawn and compatibility regression tests registered in v2 CI.
- [ ] Native Cocos Creator 3.8.8 Inspector/Prefab/Undo/Redo acceptance and CI pass/artifact verification pending.
- [ ] Next: Collider-aware placement + terrain/material density masks, weighted prefab variants, typed procedural population module graph.

### Phase 3.8c1 — Weighted Prefab Variants & Explicit Collider World-AABB Avoidance (v2 preview)

- [x] Strict pure placement utilities: deterministic positive-weight CDF sampler with zero-weight exclusion; World-AABB sphere-center clearance with max 64 boxes and finite-coordinate validation.
- [x] Optional `usePrefabWeights` + `prefabWeights` serialized on ObjectController; unchanged uniform seed channel and order when off; max 128 variant slots when enabled.
- [x] Optional `avoidObstacleColliders` + explicit `obstacleColliders` + `obstacleClearance`; use active Collider.worldBounds only, no scene auto-scan or Physics overlap.
- [x] Candidate positions calculated after Modifiers/Noise/Jitter, obstacles filtered **before** spacing and density planner, stable original indexes; weight/bound preflight before deleting spawned Nodes.
- [x] Inspector groups + conditional controls, offline TypeScript stub update and new placement regression suite registered in v2 CI.
- [ ] Native Creator 3.8.8 Inspector, Prefab, Undo/Redo and build smoke acceptance.
- [x] Phase 3.8c2a: opt-in downward raycast surface/terrain projection on explicitly assigned 3D Physics Colliders, normal-aligned prefab orientation and preflight-safe population planning. Native Creator 3.8.8 still pending.
- [x] Phase 3.8c2b1: opt-in shape-aware population clearance for supported BoxCollider World OBB / CapsuleCollider + manually configured prefab footprint sphere radius; unsupported geometry conservatively falls back to AABB.
- [x] Phase 3.8c2b2a: opt-in static readable non-convex MeshCollider triangle BVH for double-sided sphere footprint surface contact, with conservative AABB fallback and bounded geometry/cache.
- [x] Phase 3.8c2b2b1: opt-in conservative static Prefab.data hierarchy spherical footprint from MeshRenderer and supported Colliders with scale-aware per-candidate narrowphase; fails before clear on missing bounds.
- [x] Phase 3.8c2b2b2: explicit priority-ordered cross-controller shared occupancy using already spawned World centers and published sphere radius; strict same-Scene/ownership validation and deterministic spatial hash, opt-in.
- [ ] Remaining: automated multi-controller batch scheduling, persisted per-instance radii, animated geometry/closed-solid occupancy, per-shape placement and candidate debug Gizmos.

### Phase 3.8c2a — Surface / Terrain Conform for Prefab Population (v2 preview)

- [x] Pure `SplinePopulationSurfaceMath`: validated directional hit projections, normal threshold, normal offset, missing-hit policy, closest explicit valid hit and orthonormal frame basis.
- [x] Optional ObjectController `conformToSurface` with 1–64 explicit active Physics 3D Collider/TerrainCollider targets, World -Y ray Height/Depth, slope threshold, normal offset, optional local-Up surface orientation and missing-hit skip/keep.
- [x] Projection of fully offset/jittered World candidates **before** obstacle, density and World-spacing filters; final projected positions reused at spawn, with no second raycast. Invalid Physics/raycast settings fail before clearing old objects.
- [x] Inspector conditional controls, offline Physics type stubs, runtime/pure regression tests registered in v2 CI, setup and Editor acceptance checklist.
- [ ] Native Cocos Creator 3.8.8 Physics Scene TerrainCollider/Prefab/Undo/Redo acceptance.
- [ ] Follow-ups: exact OBB/Capsule/Mesh overlap, Collider2D/terrain-native projection and performance batching/visual preview.

### Phase 3.8c2b1 — Precise OBB/Capsule Placement (v2 preview)

- [x] Pure `SplinePopulationPreciseMath` sphere-footprint vs validated World OBB / Capsule / AABB, finite/bounded inputs, correct rounded Capsule end tests and inclusive contact.
- [x] `SplineObjectController.usePreciseObstacleShapes` and `placementFootprintRadius` opt in only when Avoid Obstacle Colliders is enabled; no changes to legacy AABB path when off.
- [x] Reuse strict BoxCollider and CapsuleCollider native World adapter functions from SplineAnimate, with conservative World AABB fallback for transform/bounds mismatches and unsupported Mesh/Terrain colliders.
- [x] Rebuild signature considers shape transforms/radius while active; preflight before clear, original candidate indexes and density/spacing order preserved.
- [x] Inspector controls, automated pure/adapter/regression tests, doc and native Editor 3.8.8 acceptance checklist.
- [ ] Native Cocos Creator 3.8.8 acceptance; accurate MeshCollider BVH, prefab geometry bounds and multi-controller occupancy remain future work.

### Phase 3.8c2b2a — MeshCollider BVH for Population (v2 preview)

- [x] Reuse `SplineMeshColliderAdapter` and immutable `SplineProximityMesh` BVH from SplineAnimate for opt-in non-convex, CPU-readable MeshCollider triangle surface tests.
- [x] Add sphere/point static triangle distance query with BVH pruning and radius=0 exact surface touch, double-sided face/edge/vertex contact.
- [x] Extend `SplinePopulationPreciseMath` to handle mesh shapes with strict validation, preserving original AABB/OBB/Capsule cases.
- [x] Optional `SplineObjectController.useMeshColliderBVH`; cache by Collider identity, mesh identity/hash, world pose and bounds; unreadable/convex/unsupported data must fall back to conservative AABB.
- [x] Inspector flag, mock controller/cache/fallback and pure triangle regression, CI registration, native Editor acceptance checklist.
- [ ] Native Creator 3.8.8 MeshCollider import, Prefab/Undo/Redo and performance smoke tests remain pending.
- [ ] Not solid mesh containment; next: prefab bounds inference, occupancy across controllers, more efficient Editor placement previews.

### Phase 3.8c2b2b1 — Auto Static Prefab Footprint (v2 preview)

- [x] Pure `SplinePrefabFootprintMath`: conservative static local AABB/Box/Sphere/Capsule radius, nested local Node position/scale, root translation ignored because ObjectController overwrites World placement, finite/size/cycle preflight.
- [x] Account for affine parent World-matrix stretch and each candidate's scaleMultiplier, seeded randomScale, Modifiers.scale; stable per-variant selection for weighted/uniform prefab distribution.
- [x] Extend precise sphere-to-AABB/OBB/Capsule/Mesh filters with validated per-candidate radii. Auto mode is opt-in, legacy Manual radius is unchanged by default.
- [x] Strict preflight (Prefab.data, readable static Mesh bounds, Collider geometry, hierarchy limits, radius limits) before deleting existing spawned Nodes. Zero-weight unselectable variants do not block valid spawn.
- [x] Inspector conditional Auto flag, offline Creator types, regression tests registered in CI and native 3.8.8 acceptance documentation.
- [ ] Native Creator 3.8.8 prefab Mesh.minPosition/maxPosition, nested transform, save/reopen/Undo/Redo smoke test.
- [ ] Next: explicit cross-controller occupancy and per-instance bounds for animated/skinned or arbitrary shape geometry.

### Phase 3.8c2b2b2 — Explicit Shared Occupancy (v2 preview)

- [x] `SplineSharedOccupancyMath` pure 3D spatial hash: bounded 2.048 candidate/32.768 occupant, finite center/radius/clearance validation, inclusive sphere contact, stable original candidate indexes.
- [x] Opt-in ObjectController `avoidPeerPopulation`, 16 explicit `occupancyPeerNodes`, strict monotonic `occupancyPriority`, published `sharedOccupancyRadius` and consumer `peerOccupancyClearance`; no automatic Scene scans or peer respawns.
- [x] Read-only snapshot of direct children in peer serialized `spawnedRoot`; strict same Scene/active/duplicate/self/priority checks, before any existing own population is cleared.
- [x] Pipeline order Surface Conform → Collider Avoidance → Shared Occupancy → Density/World Spacing; per-candidate Auto Prefab Footprint is reused on the follower when already active.
- [x] Peer node position/radius/priority changes invalidate follower Rebuild On Change signature only while opted in; Inspector conditional controls, mock runtime and pure regressions.
- [ ] Native Cocos Creator 3.8.8 multi-controller Play/Undo/Prefab/save-reopen acceptance and large-scene performance profiling.
- [x] Phase 3.8c2b2b3a — explicit runtime Population Batch Scheduling API: stable priority/input order, full dependency topology preflight, external peer readiness, sequential live peer snapshots, reentrancy guard, partial failure report and headless regression cases. Native acceptance pending; not an atomic Scene transaction.
- [x] Phase 3.8c2b2b3b — runtime SplinePopulationBatchController, native serialized component-reference array and opt-in start, state/error/detached partial report, same-Scene and startup guards, installable setup recipe and headless regression cases. Native Inspector/Play acceptance pending.
- [x] Phase 3.8c2b2b3c1 — read-only batch topology preview API, shared runtime preflight, internal/external dependencies and occupant count, startup flags, external snapshot validation and state isolation. Remove runtime warning to restore Editor-only logging contract. Offline regression cases added; native acceptance pending.
- [x] Phase 3.8c2b2b3c2 — simulated placement preview with virtual internal peer snapshots, ordinary/graph publisher support, exact per-stage candidate summaries under static inputs, partial failure and empty publisher readiness, offline regressions. Native acceptance pending.
- [x] Phase 3.8c2b2b3c3 — Batch Diagnostics Inspector with explicit Analyze Batch, bounded read-only Scene IPC, compact totals/reasons/dependencies/partial failure, native property widgets and stale-selection guards; headless integration regressions. Native acceptance pending.
- [x] Phase 3.8c2b2b3d1 — synchronous Editor batch ownership transaction: complete placement planning, inactive staging across all members, overlapping-root/input guards, rollback before irreversible retirement, existing root identity preservation and headless failure regressions. Native acceptance pending.
- [x] Phase 3.8c2b2b3d2 — explicit Editor Respawn Batch Inspector action, native confirmation, single-selection and duplicate-operation guards, bounded commit result, one post-commit Scene snapshot and explicit committed/history-failure status. Offline integration regressions added.
- [ ] Phase 3.8c2b2b3d3 — native Creator 3.8.8 Undo/Redo acceptance and any fixes required by native history/serialization behavior.
- [x] Phase 3.8c2b2b3e1 — opt-in per-instance planned sphere publication, Node-reference/CCFloat snapshots, manual fallback and floor, ordinary/graph publisher parity, virtual batch and Editor transaction integration; regression cases. Native serialization acceptance pending.
- [ ] Phase 3.8c2b2b3e2 — native footprint save/reopen, pooling and prefab override acceptance.
- [x] Phase 4.8f3d1 — Population Graph sharedOccupancy candidate filter with explicit World radius/clearance, host peer snapshots, graph dependency scheduling and virtual Editor/runtime batch parity, visual schema and peer rejection diagnostics. Offline regressions added; native acceptance pending.
- [x] Phase 4.8f3d2 — opt-in automatic graph candidate footprint using downstream deterministic prefab selection, upstream cumulative scale, parent stretch, manual radius floor, cache dependencies and trace radii; native acceptance pending.
- [x] Phase 4.8f3d3a — installable fixed/automatic Shared Occupancy graph presets, scene recipe, exact fixture regressions and native acceptance protocol G01–G09.
- [ ] Phase 4.8f3d3b — execute native Creator graph/peer/automatic footprint acceptance; native evidence remains NOT RUN.

### Phase 3.8d — Placement Debug Gizmos (v2 preview)

- [x] One authoritative non-destructive placement preflight shared by Respawn and preview, with exact Noise/Modifier/Surface, Collider, Peer, Density/Exclusion/World Spacing behavior.
- [x] Optional rejection callback in `planPopulation`; immutable `SplinePlacementDiagnostics` attributes the *first* failed stage for every original candidate index. Strict candidate-subset validation prevents misleading visual results.
- [x] Cocos-Gizmos v3 `@registerGizmos(SplinePlacementGizmos)` drawer isolated in Editor folder, selected-only and disabled by default. Color legend covers accepted, surface, collider, peer, exclusion, density, spacing.
- [x] Bounded, reason-aware marker sample (up to 256 drawn from at most 2048 fully planned candidate positions), optional footprint spheres, revision cache and single-warning handling of invalid preview.
- [x] Inspector controls, pure/controller/Gizmos mock regression and Vietnamese setup/acceptance docs.
- [ ] Native Cocos Creator 3.8.8 Editor gizmos/Physics/Undo/Redo/performance smoke tests and visual legend/index labels.
- [x] Phase 3.8d1: exact candidate/reason counters and rejected index examples shown on demand in ObjectController Inspector (read-only).
- [ ] Next: in-Scene index labels and Phase 4 Procedural Geometry Graph.

### Phase 3.8d1 — Placement Summary (v2 preview)

- [x] Pure reason histogram from full, already validated `PlacementDiagnostic[]` (0–2048 candidates), exact Accepted/Rejected totals, and at most three original candidate indexes per rejection class.
- [x] Read-only `SplineObjectController.summarizePlacement()` calls the same non-destructive preflight as Respawn/Gizmos, not a separate approximate planner.
- [x] Scene `queryPlacementSummary(uuid)` and Editor `query-placement-summary` IPC; no Scene snapshot, no Undo entry, no generated nodes or caller mutation.
- [x] Inspector **Analyze Placement** button, explicit manual snapshot, text-only seven-reason count display with bounded examples, defensive result validation and pending-request guard.
- [x] Native 3.8.8 acceptance checklist and offline Core/Scene/Editor/Inspector regression integration.
- [ ] Native Cocos Creator 3.8.8 Inspector, physics and performance smoke acceptance. Future: variant-level histogram, scene marker index labels, CSV export.
- [ ] Next: Phase 4 Procedural Geometry Graph, keeping V2 no-tag/no-release protocol.

### Phase 4 — Procedural geometry

#### Phase 4.1 — Typed Spline Geometry Graph foundation (v2 preview)

- [x] Versioned JSON graph with `spline` / `offset` / `width` / `ribbon` / `output` nodes, typed path/mesh ports, one selected output, strict schema/numeric limits (3–32 nodes).
- [x] Compile by dependency-first traversal; reject unknown node names/types/fields, missing inputs, wrong port types, disconnected nodes and cycles before execution.
- [x] Pure `GeometryGraphRunner` reuses source frames, caches computed node values by parameters/upstream node version and uses atomic cache swap on failure; graph parameter edits dirty only affected downstream nodes.
- [x] Ribbon node reuses canonical `SplineRoadMath.buildRoadGeometry` (UVs, normals, thickness, end caps, winding) rather than duplicate mesh tessellation.
- [x] `SplineGeometryGraphRenderer` uses stable World frames from `SplineWorldFrames`, converts to renderer-local, creates transient meshes with a two-phase commit, and preserves prior output if JSON/geometry/mesh allocation fails. Supports material, Rebuild On Change and selected-only wireframe through Cocos-Gizmos v3 decorator.
- [x] Dedicated JSON Inspector / Rebuild Graph action, native Cocos Creator 3.8.8 acceptance guide and Core/component regression tests in V2 CI.
- [ ] Native Cocos Creator 3.8.8 JSON Inspector, Material, parent scale, closed seam and Undo/Redo smoke tests.
- [x] Phase 4.2a: in-Inspector visual graph canvas with typed path/mesh socket reconnection, Offset/Width insertion/removal, numeric parameter editing, draggable card layout, native dump commits and isolated frame layout serialization.
- [x] Phase 4.2b: shared **native JsonAsset** graph references for multiple GeometryGraphRenderer instances, content-based revision invalidation, bounded non-overwriting JSON export/import and copy-to-local with rollback; shared canvas read-only.
- [x] Phase 4.2c-layout1: socket-aware straight-wire crossing proxy and bounded deterministic adjacent-row optimization on the existing depth/barycenter layout; never increases proxy crossings, preserves manual positions and geometry JSON, regression coverage.
- [x] Phase 4.2c-layout2: read-only displayed-layout diagnostics (socket crossing proxy, card overlap pairs, backward wires, fan-in/out, canvas extent and bounded examples), Inspector refresh after commits/reload, no writes during drag, offline model/Inspector regression.
- [x] Phase 4.2c-layout3: read-only Geometry Graph minimap, socket wire/node/selection and viewport rendering, letterbox-aware click navigation and keyboard panning, scroll synchronization, invalid state cleanup and model/Inspector regressions.
- [x] Phase 4.2c-layout4: named-port upstream/downstream/dependency and active-output branch focus, canvas/minimap highlighting, bounded focus centering and read-only Inspector tests.
- [x] Phase 4.2c-layout5: transient zoom camera, bounded Fit Graph/Fit Focus, scroll and minimap conversion, zoom-aware single-commit drag, model/Inspector regression coverage.
- [x] Phase 4.2c-edit1: duplicate output processing DAG, reuse source slots, remap all named inputs, preserve default output, bounded graph validation, one Inspector graph commit and Core parity tests.
- [x] Phase 4.2c-edit2: versioned text branch clipboard, explicit source-slot permutations, reuse/add source nodes, validated preview and stale-preview guard, one graph-only paste commit, Core/Inspector regressions.
- [x] Phase 4.2c-edit3: transient multi-node selection, Ctrl/Cmd/Shift toggle, select all/clear group, canvas/minimap group highlighting, bounded common-delta drag and keyboard nudge, one native layout commit and cancellation guards, model/Inspector regressions.
- [x] Phase 4.2c-edit4: group left/center/right/top/middle/bottom alignment and horizontal/vertical distribution with fixed endpoints, deterministic ties, minimum 8px card gap, no-op detection, one layout commit; corrected group selection regression assertion for combined focus classes.
- [x] Phase 4.2c-edit5: common compatible scalar parameter intersection, pure all-or-nothing batch plan, per-node preview and stale-state guard, one native graph-only commit/shared draft edit, Core/Inspector regression tests.
- [x] Phase 4.2c-edit6: atomic multi-node removal, typed primary-input bypass, deterministic repair and unreachable dependency preview, preserve every Output, stale-preview guard, one native graph commit/shared draft edit, Core/Inspector regressions.
- [ ] Phase 4.2c: native shared visual editing/asset-db UX and graph zoom/fit/group drag/batch edit acceptance in Creator 3.8.8.
- [x] Phase 4.3a: `tube` generator (path→mesh), bounded radius/radialSegments, UV seam/caps, anisotropic and mirrored frame winding, native Inspector Ribbon↔Tube switching, regression tests.
- [x] Phase 4.3b: bounded Profile Extrude generator (Rectangle/Beveled/U Channel preset), concave cap triangulation, hard-edge normals, mirrored/nonuniform winding, UV, typed Inspector selection and installable example JSON; headless regression tests.
- [x] Phase 4.3c: bounded `meshDeform` generator uses standalone CPU deformation kernel with generated Strip/Box Shell presets, arc-distance frame lookup, mirrored winding, typed Inspector and installable example. Imported source Mesh assets remain future work.
- [x] Phase 4.3d: opt-in Geometry Graph V2 with 2–4 typed mesh output branches, per-renderer Output ID selection, shared JsonAsset multi-renderer usage, branch add/default/remove, V1 fallback, atomic per-node cache, headless regression.
- [x] Phase 4.3e: opt-in cold/warm per-node CPU profiler for Geometry Graph v1/v2, isolated diagnostic runner, bounded Inspector report, deterministic timing regressions and safe Scene IPC.
- [x] Phase 4.3f1: typed `meshAsset` → `meshDeform.meshInput` source port, native Source Mesh property per renderer, bounded readable imported Mesh adapter, CPU cache invalidation, Graph Inspector attach/detach, installable example and headless regressions.
- [x] Phase 4.3f2a: 3 native imported Mesh Asset slots (A/B/C), typed slot mapping and isolated cache signatures; Mesh Deform axis X/Y/Z for imported/preset meshes; Visual Graph slot/axis selectors, multi-source example and headless regressions.
- [x] Phase 4.3f2b: opt-in Mesh Deform Source Length repeat/trim (physical tile length or 0=source axis bounds), clipped final triangles, Original/Continuous/Distance UV, graph/Inspector bounds and installable example; legacy Count remains default.
- [x] Phase 4.3g1: opt-in selection of imported FBX submesh 0–3 per native Source Mesh A/B/C slot; indexed read-only Mesh adapter, unique submesh revisions, renderer cache invalidation/rollback, independent multi-output routing and installable example. Still one output mesh / material slot per renderer.
- [x] Phase 4.3g2a: opt-in Render All Outputs for V2 typed graph (2–4 branches), one transient Cocos 3.8 Mesh with distinct submesh primitives and sorted Output Node ↔ Material A/B/C/D slots, native renderer properties, atomic ownership, bounded CPU packing and installable example.
- [x] Phase 4.3g2b1: per-renderer Output ID → Material A/B/C/D ordering override (default alphabetic), native Inspector up/down/reset, shared JsonAsset isolation, invalid-permutation rollback and cached rebuild tests.
- [x] Phase 4.3g2b2a: opt-in FBX/glTF model MeshRenderer shared Material binding for graph meshAsset output branches, indexed source submesh A/B/C, per-slot explicit override precedence, hot material refresh without mesh rebuild, fail-closed mismatch/absent material, atomic Mesh/Material rollback and mocked regression.
- [x] Phase 4.3g2b2b1: author-owned Profile JsonAsset v1 (3–16 simple CCW x/y points), typed Extrude profileSlot A/B/C and visual preset selector, content revision isolation, invalid-asset rollback, installable L/Octagon profiles and mocked Core/Renderer/Inspector regressions.
- [x] Phase 4.3g2b2b2a: in-Inspector Profile SVG editor for existing native JsonAsset A/B/C with selectable/draggable points, bounded numeric input, insert/remove, temporary drafts, explicit confirmation, checksum conflict guard, safe AssetDB refresh and no Scene mutation.
- [x] Phase 4.3g2b2b2b1: edge selection and drag (both endpoints), edge-handle insert (bounded t/offset), optional SVG point/edge drag snap, 32-step draft-only Undo/Redo with one step per drag and save reset, atomic invalid-polygon rollback and automated Inspector/model regression.
- [x] Phase 4.3g2b2b2b2a: authored Profile JsonAsset v1 UV0 seamEdge + per-edge edgeWeights, normalized weighted side perimeter UV, per-renderer/profile-slot cache invalidation, Inspector seam/weight/reset with draft Undo/Redo, insert/remove index migration, strict validation, installable UV example and headless regression tests.
- [x] Phase 4.3g2b2b2b2b1: Profile Library templates (Rectangle, Beveled Rectangle, U Channel, L Section, Octagon, UV Seam Example) selectable in Geometry Graph Inspector; apply to existing JsonAsset draft, one-step Undo/Redo, no Scene mutations, no writes before explicit Save, validation and headless tests.
- [x] Phase 4.3g2b2b2b2b2: V2 preview delivery as a **single GitHub artifact ZIP** (no ZIP-in-ZIP), directly installable extension root, deterministic clean staging, automatic nested-archive rejection and CI package contract test.
- [x] Phase 4.3g2b2b2b2c1: opt-in Profile UV0 nominal side U meters/repeat [0.01,10000], stable seam/weight mapping, backward-compatible normalized mapping, Inspector draft numeric field/reset, polygon/renderer/cache/Undo tests and installable UVMetricProfile example.
- [x] Phase 4.3g2b2b2b2c2a: explicit new Profile Library JsonAsset creation and Export Draft As New JSON via native Save + confirmation; strict project/assets path + symlink + orphan .meta guards, exclusive no-overwrite writes, asset-db refresh, no automatic Scene binding, and model/main/Inspector tests.
- [x] Phase 4.3g2b2b2b2c2b1: optional Profile UV `uFollowFrameScale` per-ring local side-band UV0 physical tiling at widthFactor and frame basis scale, seam/edge weights, bounded geometry regression/Inspector draft Undo/Save and installable taper sample; no change to default legacy UV.
- [x] Phase 4.3g2b2b2b2c2b2a: optional Start/Mid/End Width multiplier curve in typed Geometry Graph (distance-normalized linear/smoothstep), legacy fixed-width unchanged, closed-loop seam validation, Visual Inspector nullable control points, per-frame Extrude/UV integration, cache-isolated regression and installable TaperWidthExtrudeGraph demo.
- [x] Phase 4.3g2b2b2b2c2b2c — Opt-in 2–16 Width keys at normalized physical arc progress, bounded typed V1/V2 schema, strict 0/1 endpoints, ordered-gap and closed-seam validation, legacy Start/Mid/End lossless conversion, linear/smoothstep interpolation with graph-cache isolation, Visual Graph numeric editing and draggable SVG handles (native Inspector commit only on release), plus offline regression tests. Native Creator 3.8.8 acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2d — Opt-in Profile UV Edge Islands (independent U per profile side, shared geometry) and Quad Islands (per-span face U/V seams with duplicated side vertices), strict runtime + Inspector enum, nominal/metric U, optional frame-local UV, cap isolation, vertex budget preflight, isolated graph cache, draft Undo/Redo, installer examples and regression tests. Native Cocos Creator 3.8.8 validation pending.
- [x] Phase 4.3g2b2b2b2c2b2e — Opt-in authored Profile World-space U texel density. Renderer injects local-to-world linear matrix, pure Core computes per-ring physical profile edge lengths including nonuniform scale/shear and taper without double-scaling world arc V; accepts continuous/edge/quad UV modes, keeps legacy default and cap UVs, bounds malformed/singular transforms, isolates Extrude graph cache, supports draft-only Inspector toggle + Undo/Redo + explicit Save, installable JsonAsset example and regression coverage. Native Cocos Creator 3.8.8 acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2f — Authored Profile UV0 Atlas Packing: optional strict atlasPacking/atlasPadding [0,0.2], deterministic candidate grid, uniform scaling preserving island U/V aspect/relative density with bounded gutter and nonoverlap, pack single side/edge strips/quad islands including separate endcaps; old UV/topology unchanged by default, no input mutation, native Editor draft controls/history, installed example, cache/geometry/schema regression and CI. Native Creator 3.8.8 acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2g — Authored Profile Per-triangle UV0 Unwrap: opt-in triangleUnwrap Boolean, each side/cap triangle owns 3 vertices with unchanged geometry/normals/winding and rebased UV origin. Compatible with existing Atlas Packing, continuous/edge/quad modes, world metrics and width taper; 65536 vertex/16384-island preflight; strict JSON, editor draft toggle/Undo/Redo, cache isolation, installable Profile JSON + runnable Gallery comparison (enum 14) and safe pristine Gallery migration. Regression and native 3.8.8 acceptance pending CI/native respectively.
- [x] Phase 4.3g2b2b2b2c2b2h — advanced atlas rotation and pixel gutters: optional proper 90-degree island rotation, stable size-order candidates, uniform fit scale, explicit square resolution and minimum per-side pixel gutter, atomic failure and strict runtime/editor schema, draft controls and regression tests. Native Creator acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2i — bounded authored Profile polygon holes: one CCW exterior, up to three CW interior contours, strict containment and intersection checks, constrained planar cap triangulation without additional cap vertices, inward-facing hole walls, independent contour UV seams, atlas and triangle unwrap integration, Inspector JSON draft editing and preview, runnable Gallery and example. Native Creator acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2j — interactive contour editing in authored Profile Inspector: select outer/inner contour, drag points and edges, snap, coordinate fields, insert/remove points, valid hole creation/removal, grouped draft Undo/Redo, outer-only UV seam/weights preserved, collapsed advanced JSON. Native Creator acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2k — disconnected outer contours: up to three additional CCW solids, disjoint/non-nested validation, independent cap triangulation and UV cap islands, outer contour handles and draft creation/removal, automatic Gallery and installable JSON. Holes remain on primary outer. Native acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2l — holes per outer solid: aligned outerHoles lists, per-solid validation and cap triangulation, independent cap UV islands, owner-aware contour editing, paired Gallery and installable JSON; regression and native acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2m — UV atlas relative density priority for outer walls, inner walls and caps, 0.25–4 linear weights; deterministic packing, fractional/pixel gutters and rotation compatible; all-one weights retain previous UVs; draft controls, example and regression coverage. Native acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2n1 — CPU UV0 atlas raster foundation: material-group ID palette and renderer-local normal maps, bounded resolution/work, half-open shared edges, sampled overlap rejection, coverage diagnostics, detached output and offline regressions. Native acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2n2 — bounded deterministic nearest-seed Manhattan gutter dilation, immutable original coverage, distinct padding-distance mask and lossless RGBA8 PNG encoder, CRC and pixel-roundtrip tests. Native import pending.
- [x] Phase 4.3g2b2b2b2c2b2n3a — explicit single-output diagnostic texture export Inspector, guarded save/confirmation, exclusive PNG write and AssetDB refresh, no Scene mutation, offline regressions. Native import pending.
- [x] Phase 4.3g2b2b2b2c2b2n3b1 — opaque builtin constant albedo via actual base-pass linear uniforms, physical material groups and sRGB RGBA8, strict unsupported shader/map validation, Inspector export and offline regressions. Native acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2n3b2a — optional CPU source UV stream across Profile triangle unwrap, atlas rotation/padding/priority, graph copies/cache and Merge Mesh (UV0 fallback), bounded validation and offline regressions; native acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b1 — bounded opaque CPU source texture sampler, barycentric source UV interpolation, per-axis repeat/clamp, nearest/bilinear, UV scale/offset, explicit linear/sRGB filtering, PNG/gutter compatibility and offline regressions. Native extraction pending.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2a — bounded static 8-bit PNG decoding, five filters, CRC/strict inflate and palette/alpha, color metadata hints, shared CRC and sampler regression fixtures.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b1 — bounded AssetDB source ImageAsset resolver from detached UUID descriptors, path/metadata/size and stale-selection guards, decoded sampler slot integration; corrected repeat seam regression fixture.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b2 — experimental opaque builtin Texture2D albedo capture, encoded sampling/linear tint, guarded AssetDB integration and Inspector PNG export; native acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b3a — mixed constant/textured albedo slot partition, exact sRGB coverage, zero-image all-constant path, installable recipe and offline regressions.
- [ ] Phase 4.3g2b2b2b2c2b2n3b2b2b3b — execute native asymmetric UV/tint acceptance T01–T08.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4a — constant linear ORM from builtin-standard PBR uniforms, effective map-free AO=1, exact slot mapping, native Inspector export and offline regressions; native acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4b1 — sampled ORM CPU composition, exact slot coverage, linear float filtering, scalar factors, AO override and aggregate source budget; offline regressions.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4b2 — native PBR/AO texture descriptors, UV0/default channel guards, shared AssetDB read budget and Sampled ORM Inspector export; offline regressions, native acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4c1 — experimental LDR emissive constant/map bake, map replacement semantics, scale validation, mixed slot atlas and Inspector export; native acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4d1 — triangle-local source/destination derivative frames, signed handedness, normal reprojection and bounded CPU atlas fixture; no native parity claim.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4d2a — strict indexed per-vertex tangent generation, source vertex adjacency through unwrap/cache/merge, CPU fixtures; no renderer stream yet.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4d2b1 — opt-in single/multi-output renderer tangent XYZW, stride/budget validation, legacy layout unchanged, chunk guard and mocked regressions; native acceptance pending.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4d2b2a — glTF/GLB tangent export with W reflection, lossless optimization and export chunk remap; compact tooltip regression fix.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4d2b2b1 — full-output runtime tangent generation, chunk remap and upload, tangent-aware cache and budget, toggle/rollback fixtures.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4d2b2b2a — detached Float32 source/destination tangent pairs, shared indexed-vertex CPU normal reprojection and stream/handedness validation.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4d2b2b2b1 — experimental Normal Map Inspector/Scene capture: Generate Tangents required, opaque builtin-standard UV0, strength 1, explicit linear PNG maps or neutral slots, indexed tangent streams, native raster V reflection only, bounded AssetDB decode and exclusive export; regression tests added.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4d2b2b2b3 — per-material normal strength [0,5], float sampled signed XY scaling before reprojection, detached legacy default 1, validation before image IO, neutral and negative-Z behavior, regression cases.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4d2b2b2b4 — installable persistent Normal Bake example: paired profiles, three-slot graph, asymmetric linear PNG, .5/2/neutral recipe, NB01–NB08 matrix and offline installer/graph/tangent/PNG regressions.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4d2b2b2b5 — explicit glTF/GLB normal atlas target, exported V/W convention, unchanged Creator mode, renderer buffer/chunk/GLB accessor and asymmetric atlas regression coverage.
- [x] Phase 4.3g2b2b2b2c2b2n3b2b2b4e1 — experimental Creator PBR Atlas Set, single geometry/material snapshot, shared decode budget, four aligned PNGs, exclusive reservation and ordinary-failure rollback, regression cases.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2a — glTF-target PBR Atlas Set: shared snapshot, all-channel exported UV policy, normal W reversal, distinct target report/default filename, asymmetric pixel and GLB accessor regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2b — opt-in Creator PBR material asset generation, actual Texture2D subasset UUIDs, new texture sampler metadata, unit factors and exclusive write; mock regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2c — embedded PBR GLB for one full-resolution output, shared snapshot and glTF atlas, aligned image bufferViews, shared ORM/material bindings, 24 MiB budget, offline regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2d — installable PBR Bake example, reuse graph/paired profiles and normal fixture, three asymmetric PNGs, four-mode real graph regression and native PB01–PB06 checklist.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2e — opt-in PBR Bake + Assign, confirmed physical slot mapping, scene/component and source snapshot checks, native serialized write/readback and one snapshot, guarded rollback and mock tests.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2f — multi-output embedded PBR GLB, single geometry evaluation, per-output atlas/material bindings, shared source cache and global budgets, offline regression.
- [ ] Phase 4.3g2b2b2c2b2n3b2b2b4e2 — native PBR set/material/GLB import and assignment Undo/Redo/Prefab acceptance.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2g — chunked/optimized single/all-output PBR GLB, full-output tangent/atlas preservation, shared image refs, exact triangle and PNG parity tests.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2h — explicit LOD0/1/2 PBR GLB export, runtime sample reduction policy, independent atlas/tangents, material layout checks and real-graph regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2i — all-level PBR GLB package, shared source context/material cache, independent LOD atlases, three exclusive sibling writes with rollback and regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j1 — experimental native LODGroup setup from imported PBR package, actual glTF prefab subasset IDs, new static hierarchy, default ratios, bounds and snapshot, mock regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j2 — persistent per-output material history, restore/reapply/forget transactions, geometry/reference conflict guards and mock regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j3 — advanced installable two-output PBR/LOD graph and Edit Mode recipe, real graph/package regression, native AP01–AP08 checklist.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j4 — selected-renderer world TRS alignment for new LODGroup, explicit placement confirmation, shear/singular/stale guards, matrix readback and mock regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j5 — read-only Material History Inspector, explicit refresh, recorded/current asset refs, stale geometry/layout and missing asset diagnostics, offline tests.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j6 — exact CPU PBR export dry-run, shared validators and encoders, per-level/channel report, first-failure stages and parity regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j7 — SHA-256 content-addressed LOD package provenance, per-level payload checks, strict writer/reader, explicit legacy consent and deterministic dry-run parity.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j8 — bake-relevant material settings and decoded texture pixel fingerprints, source content recheck on initial assignment/reapply, read-only original asset inspection and legacy compatibility.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j9 — source renderer identity and per-LOD geometry/material/pixel proof embedded in package payload, guarded alignment and dry-run integration.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j10 — revalidate confirmed AssetDB glTF prefab mapping before hierarchy creation and history snapshot; reject remapped/unready imports and roll back unrecorded hierarchy; offline regression cases, native acceptance pending.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j11a — experimental opt-in CPU-readable exact Float32 mesh-local unoriented triangle position multiset proof against GLB; ignores index/chunk ordering, fails before attachment on mismatch/unreadable streams; mock regression. Material/UV/normal/tangent/transform verification and native acceptance pending.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j11b — opt-in exact Float32 position/normal/UV0 per-corner triangle proof; consistent raw or reflected V across all levels, 131072 triangles/level cap, detached failure cleanup and offline regression; native acceptance pending.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j11c — opt-in oriented per-corner Float32 tangent-frame proof; cyclic index rotations allowed, reversed winding rejected, paired V/W reflection and ±1 handedness, 65536 triangles/level cap, offline regressions; native acceptance pending.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j11d1 — optional strict imported material/texture name and GLB-owned reference checks, per-material oriented triangle proof, shared ORM and texture identity guards, regression cases; native acceptance and pixel/sampler proof pending.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j11d2a — optional exact embedded PNG decoded RGBA8 vs imported CPU ImageAsset bytes, dimensions and linear/clamp/no-mip sampler; bounded 16 textures/16 Mi pixels per level; fail closed on DOM/compressed/unsupported formats; offline regressions.
- [ ] Phase 4.3g2b2b2c2b2n3b2b2b4e2j11d2b — native imported texture CPU availability, orientation, name mapping, sampler/color space and shader acceptance; additional supported image adapters only after native evidence.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j12a — bounded structured imported LOD diagnostics, completed level counts/checks, first failure stage/node/submesh/material/channel/texture, Scene-to-Main propagation and history cleanup report; offline regressions, native acceptance pending.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j12b — Validate PBR LOD Package menu, shared proof preparation and detached prefab checks, no attachment/LODGroup/snapshot/selection change, dialog and Console diagnostics; mock regressions.
- [ ] Phase 4.3g2b2b2c2b2n3b2b2b4e2j12c — native detached prefab lifecycle, dialog presentation and Scene dirty/history acceptance.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j13a — strict identity-node transform check, exact native LOD membership and finite bounds, transient hierarchy/reference/TRS fingerprint and scene readback before Undo snapshot; fail/rollback and offline regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j13b — read-only Existing PBR LOD Group audit menu for selected generated-layout root, shared membership/bounds validation, per-level counts/reference availability and transform warnings, contextual first failure, Scene/selection guards and offline regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j14a — passive serialized PBR LOD baseline component, package identity/file digests and creation verification tier, separate placement/bounds/per-level structural fingerprints, audit matched/changed/unrecorded/invalid, transaction rollback on unavailable component; mock regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j14b — revalidate selected existing LOD root against exact original recorded GLB digests, shared strict per-level content inspector (no prefab instantiation), independent structural baseline status, read-only menu and mock regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j14c — explicit verified baseline refresh/initialization, original identity and tier downgrade guards, compare-and-swap plan/commit, no-op and snapshot rollback, mock regressions; native acceptance pending.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j15a — bounded read-only Scene-wide PBR LOD health check, marked roots and generated-layout candidates, separate other native groups, structural/baseline counts and partial-scan reporting, dialog/Console, mock regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j15b — versioned health JSON export, exclusive new file write, stale report guard, validated offline same-Scene comparison CLI and regression cases.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j15c — offline scoped native LOD QA manifest, section-qualified case catalog, build/environment metadata, bounded evidence hashing and coverage/blocker review CLI; offline regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j16a — deterministic sealed reference/alternate synthetic PBR LOD package generator, explicit editor menu, installed disposable Scene QA recipe and strict reader regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j16b — installable Play-only perspective camera sweep probe, native engine selection and LOD cull-cache samples after draw, forced-level/backend guards, camera restoration, JSON evidence and offline math regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j16c — versioned camera probe config/build record, offline independent sample/status validator, legacy limited-readback handling, optional manifest-linked probe evidence blockers and regression tests.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j17a — deterministic asymmetric four-channel texture reference/alternate fixture, exact exported PNG quadrant and signed normal checks, isolated albedo mutation proof and installed native QA recipe.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j17b — read-only native texture inspection of existing LOD groups, material/property bindings, format/dimensions/sampler/mip metadata, bounded RGBA8 hashes and quadrant samples, unsupported representation diagnostics, Console JSON and mock regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j17c — offline texture inspection comparator, baseline package ID association, independent binding/dimension/sampler/pixel checks and exact whole-image flip/180 diagnostic digests, bounded input and regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j17d — optional positive texture evidence links in native QA manifest, exact hashed-buffer snapshot GLB comparisons, bounded cached summaries and PASS evidence blockers; independent pixel flip regression and j17c duplicate test variable fix.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j18a — read-only selected LOD serialization fingerprints, split placement/bounds/layout/asset/identity/membership/baseline fields, limited capture handling and offline same-root comparison CLI, mock regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j18b — same-root before/edited/undo/redo and save/reopen sequence validator, explicit placement/bounds/baseline refresh/initialization scopes, timestamp/version guards, drift and limited capture diagnostics, offline regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j18c — optional ordered serialization sequence evidence links, hashed-byte parsing/cache, manifest plugin-version check, bounded review and PASS blockers without changing manual status; synthetic regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j18d — bounded read-only Scene inventory and top-level LOD fingerprints, creation/absence/restoration lifecycle comparator, collateral drift and partial-capture guards, mock regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j18e — optional ordered creation lifecycle evidence links, exact hashed-byte review, shared sequence caching, version guards, bounded issue summaries and PASS blockers; real mock capture regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j19a — offline isolated-fixture performance evidence review with explicit median budgets, exact hashed inputs, duplicate/traversal guards, comparability checks, bounded reads and regression tests.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j19b1 — installable Play-only geometry rebuild fixture, stable update / warm rebuild / alternating dirty knot rebuild, synchronous call timing, cache and mesh metadata, bounded schedule and offline predicates.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j19b2 — independent raw geometry rebuild sample review, cache/mesh predicate and timing recomputation, ordered geometry-count parity, build/environment/clock guards, hashed multi-run budget comparison and synthetic regressions.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j19c1 — Play-only runtime LOD/chunk probe with independent chunk/collider toggles, five-step transitions and same-level rebuild, geometry counts, mesh reuse, collider identity and binding cleanup readback, bounded timing and offline predicates.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j19c2 — independent offline runtime LOD/chunk evidence review, raw timing and geometry/cache/collider checks, same-workload multi-run comparison and regression coverage.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j19c2a — optional four-configuration runtime LOD matrix in scoped acceptance manifest; hashed evidence, build/config checks, completion blockers, legacy manifest compatibility, initial/partial-cycle mesh continuity regression.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j19c2b — explicit per-transition runtime LOD performance budget gate, mandatory P95/P99 and optional median caps, raw byte hashes, CLI/template and synthetic regression coverage.
- [x] Phase 4.3g2b2b2c2b2n3b2b2b4e2j19c2c — four-configuration runtime LOD performance budget matrix, shared build/environment/workload guards, global evidence deduplication, per-configuration results and CLI/template regression coverage.
- [ ] Phase 4.3g2b2b2c2b2n3b2b2b4e2j19c3 — collect all four native chunk/collider configurations on Creator 3.8.8; review timing and binding cleanup; native acceptance pending.
- [ ] Phase 4.3g2b2b2c2b2n3b2b2b4e2j15d — actual Creator save/reopen/reimport evidence capture and human acceptance review.
- [ ] Phase 4.3g2b2b2c2b2n3b2b2b4e2j13c — native hierarchy bounds/transform, baseline serialization after save/reopen, Undo/Redo and deferred lifecycle acceptance; no original package equivalence claim.
- [ ] Phase 4.3g2b2b2c2b2n3b2b2b4e2j — native LOD package/chunk/LODGroup/material restore/transform/history Inspector/export validation/provenance/content acceptance.
- [ ] Phase 4.3g2b2b2b2c2b2n3b2b2b4d2b2b2b2 — execute native Creator 3.8.8 normal map PBR/Undo/Prefab/FBX/GPU acceptance and compare shader parity.
- [x] Inspector UX cleanup: remove 20 static Inspector footnotes and all verbose inline roadmap/feature paragraphs (including Phase 4.2b shared JsonAsset explanation); trim Spline Container, Visual Graph and Profile Editor helper text and shorten long native component tooltips. No data/API/runtime changes; add template + tooltip regression coverage. Native 3.8.8 visual check pending.
- [x] Example Gallery UV Atlas: append GeometryGraphUVAtlas enum (13, preserving 0–12 Scene values), generate Graph and temporary cloned Profile JsonAssets at Play for side-by-side regular/atlas Extrude, optional author-supplied Profile/Graph/checker Material without modifying assets; safe byte-for-byte legacy ExampleGallery.ts upgrade on Install Examples preserving Cocos .meta UUID and edited projects; catalog/offline TypeScript/installer/runtime mock regression. Native Creator 3.8.8 Play/PBR acceptance pending.
- [ ] Native Cocos Creator 3.8.8 Visual Graph drag/Undo/Redo/Prefab override acceptance.

Road không biến dạng asset nguồn, stable frames, extrusion, caps, terrain conform, mesh/profile/volume, module graph typed IO với cache và dirty propagation. **Exit:** UV, winding, normals, material/source immutability tests.

#### Phase 4.4 — Geometry Graph Processing Nodes

- [x] Phase 4.4a — typed Transform Path node in Graph v1/v2: renderer-local XYZ translation, ordered X/Y/Z Euler rotation in degrees, positive uniform path-only scale about renderer origin; preserve profile size, rotate basis vectors, update sampled world-arc metric, strict bounds and atomic cache behavior. Visual Inspector insertion/removal/reconnection and editable parameters, installable JSON example and offline regression coverage. Native Creator 3.8.8 validation pending.
- [x] Phase 4.4b — typed deterministic Noise Path node (Graph v1/v2): Right/Up/Forward amplitude, bounded integer frequency/octaves/seed, persistence/phase/open endpoint fade, reused SplineNoiseMath and stable World frames, physical sampled distance recomputation, exact closed-loop ring seam, zero-amplitude passthrough, strict schema and failure-safe cache; Visual Inspector, installer examples and offline runtime/model tests. Native 3.8.8 acceptance pending. Transform example also registered in installer.
- [x] Phase 4.4c — typed Reverse, Clip and Resample Path nodes (Graph v1/v2). Reverse flips travel/right basis together; Clip uses normalized sampled arc interval and opens partial closed paths; Resample selects 3–1024 equal-input-arc intervals and recomputes world chord distance, preserves sampled seam, interpolates width and physical basis lengths, rejects degenerate frames. Visual Inspector, cache isolation, strict schema, installable example and offline tests; native 3.8.8 validation pending. No wrapped clip or exact Bezier reconstruction.
- [x] Phase 4.4d — typed Conform Path node with explicit renderer-local Collider references (1–64 active unique same-scene targets), World -Y raycast, normal threshold/offset, Fail/Keep missing policy and surface/source up hints, reusable PopulationSurfaceMath + stable displaced frame builder, sampled world distance, closed seam and atomic mesh failure. Manual rebuild refreshes Physics; live rebuild signature tracks target pose/bounds (same-bounds geometry edits require manual rebuild). Visual Inspector, installer example and headless tests; native Creator 3.8.8 Physics validation pending.
- [x] Phase 4.5a — independent Spline A/B/C slots for Graph V2 (1–3 unique sources, 2–4 outputs), V1 one source (default A, optional B/C). Native component references, per-slot frame revision/cache, typed DAG branch isolation, Visual Graph Add Spline Output and source slot selector, output branch removal/downgrade, explicit missing-source rollback, installable example and offline regression tests. Native Creator 3.8.8 acceptance pending.
- [x] Phase 4.5b — named typed input-port registry (required/optional, Path/Mesh/MeshSource), Core/editor parity, generic dependency traversal, per-port upstream cache keys, cycle/dead-node checks, explicit clicked socket targeting (legacy inference only for unique compatible port), per-socket wire routing, material dependency tracing, conservative shared JSON topology review. Existing serialized input/meshInput unchanged. Regression coverage using current Mesh Deform dual inputs. Merge Path/Mesh nodes and additional same-type ports follow in 4.5c/d; native 3.8.8 validation pending.
- [x] Phase 4.5c — binary Merge Path with named required Path A/B ports, 1–3 sources also allowed in single-output V1. Forward/reverse/nearest B, World gap/angle guard, exact-near weld or bounded straight bridge, shared stable frame rebuild and continuous sampled World UV distance, width preservation (averaged welded ring), open-path only, 1025-frame cap, Visual Graph add/remove/reconnect, installable example and headless regression tests. Fixed 4.5b legacy socket diagnostic; native validation pending.
- [x] Phase 4.5d — binary Merge Mesh with named required Mesh A/B ports, deterministic concatenation in common renderer-local space, preserve position/normal/UV, offset B indices, combined preallocation budgets (65536 vertices / 393216 indices), atomic cache, one output material (no imported material inference for merged branches), Visual Graph add/remove/reconnect, example and headless regression tests. No vertex weld, boolean union or per-input submesh preservation; use separate outputs for multiple materials. Native acceptance pending.
- [x] Phase 4.5e — dependency-layered deterministic Visual Graph layout with parent barycenter ordering, nonoverlapping automatic cards for all 32 nodes, bounded dynamic canvas extents, legacy manual position preservation and collision-free placement of new nodes, named-port wire routing metadata, find/jump-to-node navigation, scroll-aware drag and branch-aware toolbar targeting/selection (shared nodes prefer default output). Auto Layout writes only graphLayoutJson; shared asset layout remains read-only. Offline regression tests; native Creator 3.8.8 acceptance pending.

#### Next Geometry Graph expansion

- [x] Phase 4.6a — Profile Keys: 2–16 normalized sampled-arc keys selecting authored slots A/B/C, step selection per ring, strict matching vertex counts and simple outer polygons, closed first/last slot guard, per-ring perimeter UV, endpoint cap triangulation, transition normals, slot-aware revisions and native inspector key table, shared asset conflict review, installable examples and headless regressions. Native acceptance pending.
- [x] Phase 4.6b — Profile Morphing: Step default (legacy), Linear/Smoothstep via profileInterpolation 0/1/2, normalized sampled-arc correspondence, insert missing key rings and a midpoint for undersampled changing intervals, bounded 1025 frames, per-sampled-polygon validation, slope-aware normals, per-ring perimeter UV, endpoint caps, matching closed seam and revision-aware cache. Inspector mode selector, shared parameter support, installable example and headless regressions. No automatic vertex matching or guarantee against intersections between sampled rings; native validation pending.
- [x] Phase 4.6c1 — compatible ordered contour topology for Step/Linear/Smoothstep Profile Keys: main outer and holes, additional disconnected solids and their holes, strict per-part/per-loop vertex counts, explicit index correspondence, validation of every sampled section including containment/disjointness, per-loop normalized U, independent hole-aware end cap triangulation, closed seam, existing static/simple API compatibility, installer example and offline regressions. Native acceptance pending.
- [x] Phase 4.6c2 — compatible custom UV metadata across keyed profiles: strict identical parsed configuration for all referenced slots, per-section seam/weighted U, metric local/world U and frame scale, continuous/edge/quad islands, triangle unwrap and atlas options, shared morph-aware side sampling, world-matrix cache invalidation, installer example and offline regressions. UV settings themselves do not interpolate; weights/seam still apply only to main outer contour per existing asset schema. Native acceptance pending.
- [x] Phase 4.6d — Extrude profileMaterials mapping (outer/inner/startCap/endCap, optional flattened edgeSlots overrides -1 inherit or 0–3), static and keyed profiles, triangle metadata preserved through UV islands/unwrap, shared vertex bundle per output and grouped index primitives, single selected output or all V2 outputs, deterministic physical A–D material order (output order then used local group ID; max four total), manual mapping JSON Inspector, shared asset conflict tracking, installable example and headless regressions. Merge Mesh retains single-material flattening contract. Native Creator 3.8.8 acceptance pending.
- [x] Phase 4.7a — explicit Mesh Bake to self-contained glTF 2.0 model inside Project/assets, isolated current graph evaluation, local coordinates, output/material group primitives and placeholder materials, bounded binary encoding, exclusive new-file creation, native save/confirmation + AssetDB refresh, no auto-assignment or source/Scene mutation, headless tests. Native importer acceptance pending; original Cocos materials manually reassigned.
- [x] Phase 4.7b — opt-in runtime/Preview static triangle collider generation on an explicit empty same-node MeshCollider (non-convex, zero center, no RigidBody on node/parents). Separate position/index-only mesh, exact Float32 seam welding, degenerate triangle removal, bounded output, ordered multi-output geometry, rollback on bind failure, release on disable/destroy, external meshes preserved, Inspector and offline regressions. Native Physics backend acceptance pending; no Editor serialized mesh writes or dynamic convex cooking.
- [x] Phase 4.7c1 — spatially partitioned Mesh Baking: deterministic centroid median triangle partitions, 256/1024/4096/8192 triangles per mesh, up to 128 meshes, compact local vertex remaps preserving attributes and triangle winding, shared output/group material table, independent glTF nodes/meshes and AABB accessors, aggregate bounded input/binary budgets, Inspector Bake Chunks and offline tests. Native import/culling acceptance pending.
- [x] Phase 4.7c2 — opt-in runtime/Preview child MeshRenderer chunks with centroid partition parity, per-chunk shared vertex/material primitives, exact stream/physical-slot reuse, staged node/mesh ownership and rollback, material/visibility sync, explicit bounds and cleanup on disable/destroy, static collider compatibility, Inspector and offline regressions. Graph evaluation/partition still whole-output; no local spline-segment reevaluation or native performance claim. Edit Mode uses original single renderer. Native culling/ownership acceptance pending.
- [x] Phase 4.7d — opt-in renderer-wide distance-based visual LOD (full/half/quarter path samples, explicit observer Node, nearest sampled source segment world distance, 10% hysteresis, separate per-level graph runners, full-resolution bake/collider and camera-only collision reuse, chunk compatibility, unchanged material groups, Inspector and offline regressions). Conservative supported-node allowlist; unsupported path/mesh operations remain LOD0. No per-chunk LOD, simplification, crossfade or native performance claim. Native acceptance pending.
- [x] Phase 4.7e — optional exact attribute-tuple vertex compaction (no tolerance or face deletion, UV/hard normal seams preserved), standalone binary GLB 2.0 alongside embedded glTF, single/chunk bake options, bounded binary encoding, shared material groups, geometry/size/degenerate diagnostics in export response and extras, exclusive asset write and offline regression coverage. Native GLB import acceptance pending.
- [x] Phase 4.8a — data-only Typed Population Graph v1: bounded versioned JSON, path/candidates/instances ports, topological compilation, cycle/type/disconnected validation, world arc Count distribution, existing density/exclusion/spacing and weighted-prefab policies, immutable compiled plan, deterministic candidate IDs, revision-based atomic node cache and read-only instance descriptors, installable JSON example and headless regression tests. No native spawning yet.
- [x] Phase 4.8b — fixed world-arc Spacing (optional open endpoint), seeded Random, stratified Jitter with 0–1 amplitude, Progress Range candidate masks (closed wrap, open endpoint inclusive), binary-search arc interpolation, independent deterministic distribution streams, stable candidate IDs, bounded 2048 count, cache/rollback regressions and three installable JSON examples. No 2D surface scatter or native spawning yet.
- [x] Phase 4.8c — candidate frame/world Position Offset, seeded local intrinsic XYZ Rotation, uniform positive Scale multiplier, World/Upright/Surface Alignment, existing surface projection and precise obstacle shape filtering (AABB/OBB/capsule/mesh) via revisioned host snapshots; stable IDs, preserved metadata and defensive copies, bounded parameters, atomic cache, installable examples and regression tests. Native host/physics integration and prefab spawning remain Phase 4.8d; fixed spherical footprint is explicit, not auto prefab footprint.
- [x] Phase 4.8d — opt-in Population Graph on existing SplineObjectController, local JSON or JsonAsset, source slots A/B/C, shared world-frame sampling, explicit surface raycast/precise obstacle adapters, prefab slot binding, world position/orientation and authored-scale multiplier, staged instance replacement preserving previous children on preparation failure, existing Spawn/Respawn/Clear/Play lifecycle and accepted-only preview markers, graph-specific Inspector fields, offline regressions. Native Creator acceptance pending; full graph rejection diagnostics and visual editor remain Phase 4.8e.
- [x] Phase 4.8e1 — local visual typed pipeline Inspector: select nodes, replace distribution, insert/remove/reorder compatible candidate stages, structured parameter editing, strict schema/type validation, atomic rewiring and native change-dump commits; shared assets and multi-selection locked, runtime compiler parity and offline Inspector tests. Native editor acceptance pending.
- [x] Phase 4.8e2 — exact first-rejection diagnostics from evaluator stage snapshots (including density policy callback reasons), per-node flow counts and examples, read-only Analyze Placement bridge, existing selected-only gizmos for accepted/rejected markers, cache-safe defensive reports, installable PopulationGraphSetup native example script and regressions. Range uses exclusion color/category; source path omitted in counts. Shared assets remain read-only. Native Creator acceptance and authored .scene assets pending.

### Phase 5 — Runtime networks & controllers

Follower speeds, junction routing, trains/wagons, projection, triggers và connection constraints. **Exit:** deterministic routing/event tests.

- [x] Phase 5.1a — fixed-route SplineTrainController: ordered full spline legs and reverse traversal, single world-arc head, 1–128 independent cars, consistent center spacing, open clamp/stop and continuous loop wrap, endpoint/tangent validation, shared world arc and stable frame cache, runtime seek/play/pause/restart, pose preflight and best-effort rollback, native serialized fields and installable API example. Native Creator acceptance pending.
- [x] Phase 5.1b1 — fixed open route consist-wide admission: explicit endpoint junction link indices, shared SplineTrafficGate FIFO and signals, independent token per route transition, multi-junction retention until tail center plus clearance passes, blocked head stop margin, rollback of newly acquired slots, pause/disable cleanup and guarded initialization. No traffic seeks, live route edits, loop or repeated exit in this slice. Native acceptance pending.
- [x] Phase 5.1b2a — manual dynamic endpoint branching on open routes with traffic enabled, single initial leg, explicit requestJunctionExit, append-only committed route history (max 64 legs), selection replacement cancels queued token, branch locked on admission, cars follow committed history even if exit direction changes, stop at undecided endpoint and explicit finish, admission at stop margin even with small timesteps, rollback and offline tests. Native acceptance pending.
- [x] Phase 5.1b2b1 — fixed cyclic traffic: explicit seam junction, periodic gate occurrence ordering, rebased reservation distances after wrap, bounded one-cycle tick, tail/clearance fit, same-exit prior-lap guard, completed-lap counter and bounded fixed route history; repeated-loop and seam regression tests. Native acceptance pending.
- [x] Phase 5.1b2b2 — dynamic route history compaction: discard fully cleared prefix only after pose and traffic commit; remap occupied/FIFO tokens without reacquiring; retain absolute public distance and expose history origin/discard count; revisit cleared splines with bounded 64-leg active window; repeated cycles and held/queued remap tests. Native acceptance pending. Automatic route planning and physical coupler/bogie/orientation smoothing remain separate extensions.
- [x] Phase 5.2a — itinerary SplineRouteController over existing SplineAnimate planner/arrival/traffic: 1–128 serialized waypoints, normalized/distance/t coordinates, dwell, repeat without teleport, deferred startup, pause/resume/stop, exclusive controller ownership, read-only single waypoint diagnosis, unreachable/external interruption status, lifecycle cleanup and installable example. Native acceptance pending.
- [x] Phase 5.2b — read-only greedy itinerary preview with carried arrival direction (including zero-step legs), repeat return, cumulative distance/cost/switch/dwell totals, optional start preflight, bounded opt-in waypoint retry and explicit replan, no FIFO reset during active traffic wait; pure math and offline runtime regressions. Native acceptance pending; global itinerary optimization and scene gizmo preview remain extensions.
- [x] Phase 5.3a — independent follower Group Controller: shared exclusive route/group lease, batch preflight, deferred start, pause/resume active subset, group runtime speed factor without serialized mutation, live traffic/headway/proximity counts, cleanup and installable example; existing follower motion and traffic retained. Native acceptance pending.
- [x] Phase 5.3b — group formation preview and explicit stopped same-spline non-traffic initialization, normalized/world range and fixed world spacing, wrapped/full closed ranges without duplicate seam, backwards ordering, fit/overlap validation, best-effort pose rollback, centerline gap diagnostics, optional initialization on group start, examples and offline tests. Native acceptance pending; active spacing remains existing headway/proximity rather than forced repositioning.
- [x] Phase 5.4a — opt-in SplineSpeedProfile: spatial rate keys, step/linear/smooth interpolation, overlapping/wrapped rate-cap zones, source filtering, cached validated curves, combined modifier/group playback rate ramp, bounded substeps with existing traversal/traffic authority, lifecycle resets, diagnostic and example. Native acceptance pending.
- [x] Phase 5.4b1 — opt-in sampled World centerline lookahead for upcoming rate-cap zone entries, forward/reverse and closed Loop seam, minimum overlapping approach envelopes, default 0 preserves 5.4a, shared World arc cache, integration regression cases. Dimensionless rate envelope, not a physical acceleration guarantee. Native acceptance pending.
- [x] Phase 5.4b2 — boundary-aware directional half-open zone sampling in raw easing/offset-arc space, real-time budget split and ramp integral inversion at entry/exit, immediate resampling after junction/loop/reversal (including destination-only profiles), existing traversal/traffic authority, bounded 512-iteration guard and offline regression cases. Native acceptance pending; extremely small intervals below existing traversal tolerance are not certified.
- [x] Phase 5.4b3 — selected-only opt-in Speed Profile Gizmos via Cocos-Gizmos v3 decorator, explicit source, speed key markers, exact zone boundary splits, colored sampled centerline guide, world-distance lookahead with forward/reverse preview and closed Loop seam, bounded diagnostic plan and offline tests. Base rate 1 preview only; no runtime follower/Scene mutation. Native acceptance pending.
- [x] Phase 5.5a — opt-in scripted adjacent lane changes on same spline: SmootherStep lateral offset, runtime-only lane identity, target front/rear centerline gap and static registered proximity sweep, dual-lane headway during transition, pause/hold/resume, explicit reset on seek/restart/source change, bounded timestep, Inspector and offline tests. No junction/offset-speed/own collider-shape mode in this slice; native acceptance pending.
- [x] Phase 5.5b — SplineLaneChanger component, single pending adjacent command, lane-only controller ownership, bounded admission retries with playing-time delay, waiting cancel, position-continuous return during active change retaining both reservations, fresh return-to-previous admission, command revision invalidation, installable example and offline integration tests. Native acceptance pending.
- [x] Phase 5.5c1 — offset-arc compatibility: preserve normalized centerline progress when lateral offset updates the arc; geometric seeks remap after reset; freeze offset mode during transition; opt-in lateral prediction with existing horizon, acceleration and rotation-envelope flags; offline integration cases. Sequential longitudinal/lateral sweeps remain; native acceptance pending.
- [x] Phase 5.5c2a — conservative sampled simultaneous-motion clearance guard using accepted longitudinal time pieces (including seam/reversal), SmootherStep lateral candidate and existing prediction flags; reject lateral increment on combined conflict without rolling back committed triggers or progress; retain sequential sweeps. Offline tests added; native acceptance pending.
- [x] Phase 5.5c2b — active adjacent-lane transition across junctions with unchanged follower lane layout, destination dual-lane clearance and conservative entry sweep before Traffic Gate admission, frozen lateral clock during waiting/transfer/blend, remap settled offset arc, command revision continuity, offline tests. Fully coupled integration and per-link lane mapping are not included; native acceptance pending.
- [x] Phase 5.5c3 — Cocos-Gizmos V3 selected-only Lane Changer diagnostics: hypothetical edit preview, live command/return/blocked state, source/target/reserved lane guides, centerline World headway clearance, illustrative SmootherStep candidate and sphere radius; bounded read-only drawing, regression tests and docs. Native acceptance pending. No fully coupled trajectory or lane remapping.
- [x] Phase 5.6a — authored event marker array (Progress, local Distance, Spline T), direction, per-marker repeat policies and weak follower history, ordered traversal/explicit seek dispatch, callbacks and installable example. Native acceptance pending.
- [x] Phase 5.6b — opt-in start (first playing update after enable/restart), loop entry and admitted junction entry marker policies, shared repeat/direction filtering, start-exclusive ordinary crossings, selected-only Cocos-Gizmos V3 marker diagnostics and offline regression coverage. Native acceptance pending.
- [x] Phase 5.7a — runtime-only bounded owner-local prefab pool, opt-in SplineInstantiate integration, prefab identity isolation, inactive configuration and baseline root transform restore, ownership/cleanup, Inspector and offline regression tests. Native lifecycle acceptance pending.
- [x] Phase 5.7b — inactive prefab subtree lifecycle hooks, failure discard, per-follower weak epoch history, release traffic/headway/proximity and rate/lane leases, reset follower transient state and captured route defaults, pooled local event history and runtime callbacks, installable example and offline tests. Native acceptance pending; custom state/child transforms require hooks.
- [x] Phase 5.7c — shared staged population ownership transaction, runtime-only SplineObjectController/Population Graph multi-prefab pool, weighted identity selection, bounded idle retention, baseline transform and lifecycle reset, rollback on staging failure, Inspector and offline regression tests. Double-buffer warmup; native performance/lifecycle acceptance remains pending.

### Phase 6 — Quality & release

Editor 3.8.8 smoke checks, example scenes, docs, performance, breaking-change migration review. Chỉ release khi manual Editor validation hoàn tất.

- [x] Quality/performance A — Event Track cached coordinate snapshots with direct authored mutation/revision detection; per-prefab idle pool index with bounded deterministic FIFO eviction; offline complexity gates for 256 markers/1024 queries and 128 variants/1024 acquisitions. Native timings pending.
- [x] Quality/performance B1 — bounded shared spline geometry/frame cache for exact offset LUT rebuilds (including changing lane offsets), scratch-safe cumulative arc builder, private modifier/world-offset invalidation and blended-cache invalidation with null base. Offline parity and 32-follower × 8-offset complexity gate; native timings pending.
- [x] Quality/performance B2a — cached stable modifier ordering, binary lower-bound interpolation with legacy duplicate/invalid-progress rules, caller-owned sampleInto output, live mutable values, offline parity and 4096-sample ordering gate.
- [x] Quality/performance B2b — synchronous scoped modifier batch sampling in base and blended offset arc LUTs; per-follower scratch for single samples, shared position/roll sample on apply; legacy sample-only fallback; offline exact parity, one ordering validation per LUT and scope/reentrancy tests.
- [x] Quality/performance B3a — spline/lane Headway partition index, dual claims, registration-order tie parity, in-place same-partition updates, query telemetry and 100/1000 occupant oracle tests; avoid zero prediction maxima scans during Proximity removal.
- [x] Quality/performance B3b — exact owner-indexed maximum heaps for Proximity radius/speed/acceleration, positive-only entries, O(log N) updates and O(1) margins, deterministic 20k mutation oracle and 1000 dynamic occupant stress/cleanup; native timing pending.
- [x] Quality/performance B4a — dense-lane progress bins with conservative world-arc bounds, original exact planner and registration tie parity, immutable internal arc bounds, full-scan fallback for external arcs; 1000-follower dynamic/plateau/seam oracle and bounded candidate gate.
- [x] Quality/performance B4b — headless integrated 100/1000-follower two-generation pool stress, real follower/lane changer/event track and registries, dual lane transitions, position/registration parity, per-lifetime/global events and cleanup telemetry. Native acceptance pending.
- [x] Quality/performance B5a — Road modifier batch width sampling, Extrude ring scratch/trig/length reuse, shared frame step cap and mesh parity/operation-count tests. Native render profiling pending.
- [x] Quality/performance B5b1 — scalar input snapshot before control-vector collection/legacy revision JSON, direct mutation and hierarchy invalidation, single-sample rotation and alias-safe degenerate point outputs; 4096 stable-read allocation gate and pure-math parity.
- [x] Quality/performance B5b2 — shared mesh deformation scalar position/normal accumulation, component-local frame scratch, single update signature, skip discarded Graph tangent pass; exact legacy formula parity across axes/repeats/UV/winding and 8192-vertex frame reuse gate.
- [x] Quality/performance B5c1 — combined local position/tangent/up sample and world-frame scratch reuse, exact derivative/transport preservation, legacy provider fallback, 129-frame validation count and transform/loop/planar/degenerate parity tests; repair B5b2 scratch naming collision.
- [x] Quality/performance B5c2 — one exact-content parsed graph cache, same-source frame sharing across referenced slots, constant scratch local conversion, shared LOD reduction and single rebuild profile/signature preparation; 1024 stable-update and transaction/identity regression gates.
- [x] Quality/performance C1 — installable native profiling fixture/observer, bounded warmup and wall/engine frame percentiles, registry delta and owned cleanup diagnostics, QA acceptance checklist and offline measurement tests.
- [x] Quality/performance C2a — offline native profile comparison, 3–30 independent runs per build, exact workload/environment/clock matching, fixture cleanup and counter checks, median/range summaries, explicit NOT_COMPARABLE and native acceptance record. Synthetic CLI regression only.
- [ ] Quality/performance C2b — execute Native Creator 3.8.8 N01–N10 acceptance matrix and capture real device/target baselines; resolve native issues before final release approval.
- [x] Quality/performance D1 — shared preview/local distribution contract, all installer catalog sources and script UUID audit, actual example install/reinstall on extracted artifact, dry-run and release-readiness guide. No tag/release; native gates remain open.
- [x] Phase 4.8f1 — opt-in surface-region density masks on Population Graph surface nodes; nearest valid hit then deterministic target-slot retention, stable authored slots across disabled targets, editor schema and exact density rejection diagnostics, installed graph and regression tests.
- [x] Phase 4.8f2 — World-space spatialDensity candidate node, ordered sphere/AABB probability regions with smooth exterior falloff, immutable bounded schema, deterministic original-index filtering, post-transform/projection placement, exact diagnostics and installed example; 2048 × 64 parity gate.
- [x] Phase 4.8f3a — CPU textureDensity candidate node with bounded normalized scalar grid, World plane projection, nearest/bilinear filtering, reject/clamp/repeat, V flip/invert, deterministic filtering, immutable plan/schema parity, diagnostics and installed example.
- [x] Phase 4.8f3b — Editor PNG-to-density draft importer, bounded PNG/RGBA dimensions, channel selection, area-weighted aspect-preserving downsample, JSON budget preflight, async selection/draft guards, no scene commit until Apply; offline decoder adapter and Inspector tests.
- [x] Phase 4.8f3c1 — Terrain layer density node using explicit Terrain Nodes and Creator 3.8.8 public getBlockLayers/getWeight APIs, per-block layer-ID mapping, normalized local bilinear weights, manual terrain paint revision, diagnostics, examples and headless adapter tests. Native Creator acceptance pending.
- [x] Phase 4.8f3c2 — static CPU-readable MeshRenderer submesh density masks, bounded vertical BVH query, nearest-hit/no-fallthrough semantics, explicit slots, diagnostics, editor and example; shorten terrain revision tooltip to pass compact Inspector gate.
- [x] Phase 4.8f3c2a — density preflight hardening: validate complete material candidate batch before mesh queries, reject sparse mesh sources/invalid slot counts, deduplicate collapsed Terrain weight texels per sample without caching paint values, add offline regression cases and native density acceptance protocol. CI and native evidence tracked separately.
- [ ] Phase 4.8f3c3 — native Terrain paint/transform and MeshRenderer material density acceptance (see docs/native-qa/README.md).

## Chính sách legacy

Chỉ xóa khi đã xác định call sites, API thay thế, tests và migration. Không tự ý đổi enum/default đã serialize (`cornerMode=Legacy`, `repeatLayout=Count`, `SplineMorph.space=World`...) khi chưa có data migration. Các hàm `rebuild()` tạo geometry vẫn canonical, không phải legacy alias.

### Phase 1.3 — Đã chuyển mesh/modifier drawers

- [x] Road, Extrude, MeshDeform, JunctionMesh, ObjectBender cùng dùng SplineMeshDrawers.
- [x] SplineModifiers vẽ hoàn toàn trong Editor/SplineModifierGizmos.
- [x] Core/SplineMeshGizmos chỉ xây dựng dữ liệu wireframe, không truy cập globalThis.
- [ ] Manual Cocos Creator Scene validation: draw depth, selected components, nested model transforms và Undo/Redo.

### Phase 2.2b — Interactive group Move (preview)

- [x] Thêm Move handle World trên Knot đầu tiên trong nhóm được chọn (Cocos-Gizmos v3; không dùng legacy direct callbacks).
- [x] Dịch nhóm theo cùng delta World, giữ Knot ngoài selection đứng yên, Cancel rollback, no-op không snapshot.
- [x] Node mock tests cho multi-select, bất biến vị trí, nhóm thuộc spline khác và 2D constraints.
- [ ] Native Undo/Redo, prefab overrides và Scene mouse picking cần smoke test Cocos Creator 3.8.8.
- [ ] Surface snap/align, drag nhóm trong XY2D/XZ2D và materialization/migration tangent-handle nodes.

### Phase 2.3 — CPU Surface Snapping (preview)

- [x] Raycast MeshRenderer đích được chọn, World-Y, CPU triangles, hỗ trợ mesh transform và toàn batch rollback/snapshot.
- [x] UI chọn surface target, refresh, cast height/drop; không phụ thuộc Collider hoặc copy Unity code.
- [ ] Surface snapping lên Physics Terrain/Collider tùy chọn, surface normal orientation, 2D projected snap và Cocos Editor 3.8.8 smoke tests.

### Phase 2.4 — Surface Normal Alignment (preview)

- [x] Triangulated World normal với winding correction; từ chối tam giác quá dốc khi Align bật.
- [x] Opt-in checkbox (mặc định tắt); Knot +Y theo normal, giữ hướng heading +Z nhiều nhất có thể.
- [x] Đồng bộ position / local rotation trong một batch, snapshot + rollback, không thay rotation ở chế độ cũ.
- [x] Unit + integration tests cho orientation với parent rotation, rotation-only, cancel khi lỗi.
- [ ] Cocos Editor 3.8.8 smoke tests, bảo toàn hình dạng spline khi dùng Knot-space tangent (hiện cần kiểm tra thủ công).

### Phase 2.5 — Crease-aware Smooth Surface Normals

- [x] Barycentric smoothing normals tại các đỉnh **chung chỉ số** theo trọng số diện tích, có crease threshold 0–89 độ.
- [x] Mặc định tắt; tránh thay đổi path Surface Snap cũ, không tác động vị trí hit.
- [x] Unit tests cho ranh giới tam giác, crease=0, hard seam, mesh nonuniform scale, opt-in và Scene contract.
- [x] Opt-in seam-position adjacency welding (1e-5 World units) for UV-split MeshRenderer vertices; keeps positions, mesh indices and crease guard unchanged. Native Creator 3.8.8 acceptance pending.

### Phase 2.6 — Collider & Terrain support (preview)

- [x] Physics 3D Collider target selection, strict raycast hit isolation, TerrainCollider/primitive Collider support where physics is active.
- [x] No hit => no edit; optional hitNormal orientation, mesh-only smoothing, Node regression/Scene contract tests.
- [ ] Verify 3D Physics Scene behavior and TerrainCollider in Cocos Creator 3.8.8; native Undo/Redo and prefab overrides.

### Phase 2.7 — Transaction Read-back / Undo safety

- [x] Editor-only atomic batch transaction, stale-data guard và Scene transform readback trước/sau khi ghi.
- [x] Snapshot false/throw rollback, reverse property rollback, single snapshot after verify, tests cho partial write/rotation failures.
- [ ] Native Cocos 3.8.8 Undo/Redo thực tế, Prefab overrides và các interactive Gizmos transactions cần live Editor integration.

### Phase 2.8 — Unified Gizmo Transactions (preview)

- [x] Tách lifecycle snapshot/cancel/rollback của Group Move, Tangent và Rotate sang Editor-only SplineGizmoEditTransaction.
- [x] No-op/duplicate End không yêu cầu snapshot; xử lý lỗi IPC đồng bộ và bất đồng bộ, bảo vệ gesture mới và Scene changes.
- [x] Tests với interactive Gizmos mocks cho Cancel, failed snapshot và tự kiểm tra lifecycle.
- [ ] Cocos Creator 3.8.8 native Undo stack, prefab override và tích hợp onControlBegin/End cần kiểm chứng thực tế.
- [ ] Mở rộng backend nếu cần sang native scene undo transaction API chính thức sau khi có kết quả smoke test.

### Phase 2.9 — Gizmo Scene Invalidation (preview)

- [x] Guard selection, group membership, reparent, deleted/disabled Knot and disabled spline at begin/update/end, redraw and pending rollback.
- [x] Restore only surviving group knots still under original parent; avoid stale async rollback and snapshots on invalidated edits.
- [x] Node mock regression tests for selection change, reparent/delete and disabled component.
- [ ] Real Cocos 3.8.8 teardown callbacks, Undo history grouping and prefab overrides require on-device Editor tests.

### Phase 2.10 — Interactive 2D Group Move

- [x] Multi-selected Knot Group Move 2D: XY handles X/Y/XY, XZ handles X/Z/XZ, không tạo Node proxy.
- [x] Local planar delta từ World drag point, giữ nguyên hidden axis, parent rotation/nonuniform scale, Cancel và transaction snapshots.
- [x] Node/planar math tests for XY2D/XZ2D, tilted parent, no-op, snapshot failure and dimension change.
- [ ] Native Cocos Creator 3.8.8 mouse picking/Undo/Redo, prefab overrides, tilted-container local-axis visual fidelity.

### Phase 2.11 — True local-plane Group Move visualization

- [x] Bổ sung `frameNode` vào Cocos-Gizmos v3 (renderer, picking, Move solver cùng local basis).
- [x] XY2D/XZ2D Group Move sử dụng Container-local port + frame, giữ hidden axis và immutable group baseline.
- [x] Có capability check để ẩn handle 2D khi dependency chưa nâng cấp; không thêm legacy code.
- [x] Unit tests frame axes, nonuniform scale/rotation, cancellation/no-op và rollback.
- [ ] Native 3.8.8 Editor mouse picking, one-gesture Undo, Prefab overrides, multi-scene teardown vẫn cần smoke test.

### Phase 2.12 — Single-owner Group History + Prefab-aware Scene path

- [x] Extensible `history:'external'` in Cocos-Gizmos v3: no duplicate native SelectGizmo Undo hooks for computed group ports.
- [x] Real Node.position writes through Editor scene set-property (record:false) and one snapshot per completed changed Group Move.
- [x] Typed, prevalidated group commit, serialized reverse rollback, stale and reparent protection, Node integration regression tests.
- [ ] Real Editor 3.8.8 Undo/Redo one-gesture acceptance, Prefab Instance/nested overrides, apply/revert and on-disk save/reopen validation.
- [ ] Upgrade single-Knot Tangent/Rotate to serialized transaction after Group acceptance.

### Phase 2.13 — Individual Knot Tangent / Rotate serialized history

- [x] Tangent Move external-history path writes component mode and tangentIn/out through scene set-property, plus changed handle Node position.
- [x] Knot Rotate writes Node.rotation local quaternion rather than editor-only World Euler; q/-q equivalence.
- [x] Component index from query-node, one snapshot, no-op/Cancel skip, partial failure rollback and stale handle guards.
- [x] Regression tests for serialized field paths, AutoSmooth→Broken, handle position, local quaternion and IPC failures.
- [ ] Native Creator 3.8.8 Undo one-gesture consistency and Prefab overrides, especially Nested Prefab/handle Nodes.

### Phase 2.14 — Cross-Knot serialized history coordination

- [x] Per-SplineContainer WeakMap history gate for Group/Tangent/Rotate, including different Knot drawer instances.
- [x] Hold through async set-property/snapshot/rollback, release on Cancel/no-op/error.
- [x] Suppress stale handle selection during pending Scene commits; unrelated splines remain independent.
- [x] Invalidate original spline arc LUT on transaction completion; existing road/extrude/deform revision observers can respond after Editor restores state.
- [x] Regression tests for pending snapshot races and rollback-before-release.
- [ ] Native Editor undo-stack grouping, Prefab Instance overrides, Editor update cadence and actual multi-scene lifecycle still need Creator 3.8.8 smoke testing.

### Phase 2.15 — Scene Lease / stale IPC fail-closed

- [x] Capture original SplineContainer→Scene ancestry at Gizmo begin, validate during drag/end and async commit.
- [x] Stop follow-up query/set-property/snapshot/rollback after Scene unload, ancestor reparent or same-UUID nested Prefab root replacement.
- [x] Preserve normal single-snapshot flow while Scene lease remains valid; tests cover delayed IPC and active Group Move invalidation.
- [ ] Actual Creator native Scene-switch cancellation, Undo/Redo history and Nested Prefab override/apply/revert still require live validation.

### Phase 2.16 — Axis Distribution

- [x] Distribute marked Knot coordinates evenly on an active axis, preserving extremes and hierarchy.
- [x] Local/World 3D and Local 2D constraints; shared batch transaction and regression tests.
- [ ] Creator native Undo/Redo and Prefab smoke test; arc-length redistribution is separate.

### Phase 2.17 — Local Arc Distribution

- [x] Distribute interior Knot positions along original local arc, contiguous open spline selection, reversed and 2D constraints.
- [x] Reuse evaluator and batch transaction; geometry revision guard and regression tests.
- [ ] Closed-loop redistribution, World arc metric, shape-preserving resampling and native Creator acceptance.

### Phase 2.18 — Closed / World Arc Distribution

- [x] Closed partial run across seam and full-loop distribution, Local/World metric with transformed chord lengths.
- [x] Runtime metric LUT, revision/order/matrix preflight and planar constraints.
- [ ] Shape-preserving resampling and native Creator acceptance.

### Phase 2.19 — Non-destructive Resample Spline

- [x] Resample with Knot count or target spacing and Local/World arc metric; open/closed and planar geometry supported.
- [x] Fit independent Bezier handles, sample-estimated maximum deviation threshold, bounded 128 new Knots and 65536 source LUT samples.
- [x] Editor creates a separate sibling spline with copied root transform and spline settings; source topology/Prefab untouched, best-effort failure cleanup and source revision checks.
- [x] Pure math and Editor-message integration tests.
- [ ] Certified continuous geometric error bound, native Undo/Redo for structural edits, orientation/child-component copying, destructive source replacement.
- [x] Phase 2.20: Simplify spline greedy (open/closed, local/world metric), giữ endpoint/closed anchor, new sibling copy; sampled tolerance (not certified continuous bound).
- [x] Phase 2.21: retained Simplify Knot names and local rotations via source-index mapping. New Broken tangents stay spline-local; source Prefab handles and arbitrary child components are not cloned.
- [x] Phase 2.22: safe Simplify Knot copying: preserve tension/tangent-space/edit flag, rebuild independent handle nodes and cc.Node references, convert fitted tangents into knot-local coordinates where required, and guard stale source metadata.
- [x] Phase 2.23: whitelist-only Container appearance cloning (Gizmos visibility/color/density), source metadata in topology fingerprint, and per-copy counts of omitted extra components/children. No generic component cloning or source references.
- [ ] Native 3.8.8 acceptance: verify recreated handle refs persist through save/reopen, Prefab overrides and Undo/Redo. Extra components and unrelated child nodes are not copied.
- [ ] Phase 2.20 acceptance: Cocos Creator 3.8.8 Undo/Redo, Prefab overrides, Scene save/reopen; performance on 128 Knot closed splines.

- [x] Native 3.8.8 feedback — Train example Boolean decorator metadata: explicit CCBoolean for wrapClosed, backwards, loopRoute, playOnStart; safe byte-exact installer upgrade preserving UUIDs and user edits; native verification pending.

- [x] Native 3.8.8 feedback — audit all serialized component/example property decorators: CCFloat for prefabWeights and conflictRoadHalfWidths, CCInteger for greenExits, correct stale Train HTML examples; TypeScript AST regression rejects JS primitive constructors, empty decorator calls and ambiguous array/null defaults. Native verification pending.

- [x] Native 3.8.8 feedback — remove redundant scalar ValueType decorator metadata on 20 instantiated Vec3/Color properties across 11 runtime files; preserve tooltip, names, initial values, array/reference metadata and .meta UUIDs. Extend AST property regression with positive and negative fixtures. Native verification pending.

- [x] Authoring Asset Package metadata review hardening — bounded original-token duplicate JSON key scan (decoded names per object), before/after diagnostic status, ambiguous/incomplete evidence cannot qualify as normalization review candidate; existing byte-equality import policy unchanged. Headless regression added; native AP07/AP08 remain NOT RUN.

- [x] Authoring Asset Package metadata dependency identity diagnostics — bounded explicit UUID/dependency scan on both changed metadata snapshots, normalized compact UUIDs, added/removed/occurrence deltas, bounded samples, opaque/ambiguous/limit evidence cannot qualify for normalization review; parent-object reference changes block identity review. Regression cases added; native acceptance pending.

- [x] Authoring Asset Package subasset mapping diagnostics — bounded top-level subMetas key/normalized UUID comparison, importer/type hints, key additions/removals/rebinding, duplicate/invalid evidence gates and bounded key-digest samples; no normalization exception. Regression cases added; native acceptance pending.

- [x] Authoring Asset Package reference path/slot diagnostics — bounded typed JSON path digest comparison of normalized recognized UUID locations, added/removed/rebound counts and capped samples, array order and map-key/value role distinction, fail-closed review gate; regression cases added. Native acceptance pending.

- [x] Authoring Asset Package recovery inventory — read-only post-rollback snapshot for touched source/meta pairs including failures before AssetDB plan, manifest-linked hashes/stat evidence, bounded safe reads, manual preserve/replan guidance and regression cases. Automatic repair remains disabled; native acceptance pending.

- [x] Phase 2.24a — continuous paired-cubic deviation foundation: convex hull of difference cubic, adaptive De Casteljau subdivision, outward binary64 intervals and squared threshold comparisons, bounded depth/node budget, explicit within/exceeds/unresolved, dense oracle regressions. Common-metric controls only; not yet integrated with LUT piecewise correspondence, Resample/Simplify Inspector or native transforms.
- [ ] Phase 2.24b — construct complete piecewise parameter correspondence (including closed seam and degenerate LUT intervals), validate final reconstructed controls in metric space and integrate opt-in continuous bounds into Resample/Simplify. Native acceptance pending.

- [x] Phase 2.24b1 — explicit complete monotone piecewise cubic correspondence verifier: exact range coverage, closed seam checks, stationary ranges, outward interval blossom restriction, global node budget, per-piece witness. Caller supplies ranges in a common metric; no inferred arc-length mapping yet.
- [ ] Phase 2.24b2 — derive full correspondence from original arc LUT and candidate fit spans, handle zero-length LUT runs without dropping intervals; integrate opt-in checks against reconstructed output controls.

- [x] Phase 2.24b2a — automatic source arc LUT / candidate fit distance correspondence, uniform-grid exact segment boundaries, monotone sweep, stationary source/target spans retained, closed anchor, bounded piece count and malformed LUT rejection. Chord approximation only; no claim of exact arc distance or engine-space certification.
- [ ] Phase 2.24b2b — wire opt-in continuous verification of final reconstructed Resample controls (local first), expose diagnostics and reject unresolved proofs; then Simplify and explicit world metric handling.

- [x] Phase 2.24b2b — opt-in continuous local Resample core validation via `errorMode:'continuous'`; complete LUT correspondence, pinned open/closed endpoints, final reconstructed Broken-mode cubic controls, fail-closed within/exceeds/unresolved, bounded proof budget, dense independent verification and regression cases. Sampled default preserved; arbitrary metric callbacks/world mode rejected for continuous proof.
- [ ] Phase 2.24c — integrate continuous local Simplify validation with per-merge/final correspondence and bounded total work, then explicit affine world metric and Inspector controls.

- [x] Phase 2.24c1 — opt-in continuous local Simplify core: verify reconstructed candidate merge against original span, cache candidate outcomes, preserve untouched cubic parameterization and zero-length LUT cells, reserve final proof work, verify complete reconstructed output including closed seam. Sampled default unchanged; bounded greedy optimization may retain more knots. Regression cases added.
- [ ] Phase 2.24c2 — explicit affine world-space metric proof with transform rounding and native Inspector integration; evaluate adaptive optimization and certified output persistence.

- [x] Phase 2.24c2a — explicit shared affine world linear metric for continuous paired/piecewise bounds, Resample and Simplify: row-major 3x3 snapshot, signed outward-rounded interval transform of difference cubics, translation cancellation, same linear map for approximate LUT/diagnostics, reject custom callbacks and invalid matrices. Rotation/nonuniform scale/reflection/shear supported for represented coefficients; singular maps permitted as world pseudometric unless path length collapses. Native matrix capture, transform/serialization verification and Inspector integration remain pending.

- [x] Phase 2.24c2b1 — Inspector Sampled/Continuous plan-proof selection for Count/Spacing/Simplify, authoritative Scene world matrix capture (column-major to row-major), strict proof payload gate before node creation, existing revision/snapshot transaction, planned bound/old-new counts in status, mock Editor regression. Sampled remains default. Native serialized output is explicitly not yet reverified.
- [ ] Phase 2.24c2b2 — verify actual reconstructed Scene geometry and shared world transform before snapshot, including retained rotated handles, 2D projection and rounding; rollback on proof/readback failure; native Creator acceptance.

- [x] Phase 2.24c2b2a — pre-snapshot Scene readback proof: rebuild source correspondence, evaluate actual target Knot controls using Container collect (rotation, linked handles, plane projection), exact sibling world matrix and ordered generated Knot IDs, source/target revision checks, rollback on failed or missing proof. Mock Editor and core regression added. Save/reopen, native Undo/Redo and asynchronous Scene mutation acceptance still pending.

- [x] Phase 2.25a — adaptive nonuniform resample core: minimum topology seed, split a proven failing span, prefer authored knot distance near span midpoint, cache fitted spans, global fitting/proof work limits, complete reconstructed cubic proof, explicit adaptive distance boundaries and readback support. Deterministic greedy search, not globally minimum knots. Local/explicit affine World supported; no Inspector action yet.
- [ ] Phase 2.25b — expose adaptive tolerance/max Knot control in Inspector and route adaptive boundaries through guarded Scene readback; native acceptance.

- [x] Phase 2.25b — Adaptive Inspector mode, Max Knots cap (not target), mandatory Continuous proof, SplineContainer adaptive plan API, Scene-owned affine metric and work limits, exact nonuniform distance mapping through guarded readback, work diagnostics and mock rollback tests. Native Creator acceptance and save/reopen remain pending.

- [x] Phase 2.25c1 — bounded post-proof adaptive pruning: try removing generated split boundaries before authored ones; accept only a fresh complete reconstructed proof; share fit cache and total proof work, retain last valid topology on failed/unresolved/limited refinement, preserve endpoints and closed anchor. Core maxRefinementAttempts (default 32, 0 disables); Editor diagnostics and regressions. Greedy, not global minimality; witness-driven split-position refinement remains open.

- [x] Phase 2.25c2 — certified dyadic witness parameter for paired and piecewise deviations; map piece-local witness through the target range to adaptive distance, prefer eligible authored boundaries closest to witness, clamp generated splits to central 20–80% for progress, deterministic midpoint fallback. Witness count diagnostics and regression tests. First certified violation, not global maximum. Sharp-corner constraints and native/performance acceptance remain open.

- [x] Phase 2.25c3a — Adaptive authored sharp-corner position constraints: detect limiting incoming/outgoing cubic directions (including zero endpoint derivative), evaluate angle in selected Local/World metric, default 45° (Core override 0 disables), seed exact source positions, never prune protected boundaries, fail if protected topology exceeds Max Knots, verify exact protected positions in Scene readback. Collapsed spans have no defined direction; exact tangent-angle retention is not yet constrained. Inspector uses fixed default. Regression cases and diagnostics added.

- [x] Phase 2.25c3b — constrained positive-ray least-squares endpoint handles for protected Adaptive corners, independent selected-metric direction readback check (0.1° numeric threshold), closed seam, Corner Angle Inspector control 0–180° (0 disables), validated plan/readback transport. Positional interval proof remains mandatory. Native/performance acceptance pending.

- [x] Phase 2.25d1 — headless Adaptive performance baseline and deterministic complexity regression gates. Profile straight inputs at 16/32/64/128/256/512 Knots, closed rectangles at 16/128/512, affine World, curved lobe and unprotected corner. Independent seed/full/readback timings, proof/fit work and output topology, deterministic repeat and linear-work gates; npm run profile:adaptive in npm test, JSON report in builds. Timing observations are not CI thresholds or native benchmarks.
- [ ] Phase 2.25d2 — use baseline to optimize source interval restriction/cache and correspondence construction; compare certified results and work counts before/after. Native acceptance still pending.

- [x] Phase 2.25d2a — per-operation bounded source interval and complete piece-proof cache, fixed source snapshot/metric/tolerance/depth, exact control/range keys, no unresolved reuse. Cached results charge original logical visits; fresh readback remains uncached. Cache telemetry and cached/uncached equality gates in benchmark. Default 4096 entries per cache; 0 disables. Correspondence construction and allocation optimization remain open.

- [x] Phase 2.25d2b — bounded per-operation Arc Correspondence span cache for strictly increasing source/target distance grids; binary search source cells, reuse exact distance span blocks with target index remapping, snapshot grid, copy mutable output, preserve full coverage validation and logical proof budgets. Zero-length cases and disabled cache use original ordered sweep. Cached/uncached parity, randomized non-dyadic grid tests, closed seam and cache telemetry. Default 32768 stored pieces; allocation micro-optimization and measured performance comparison remain open.

- [x] Phase 2.25d3a — allocation-bounded continuous subdivision workspace: lazy Float64Array/Uint8Array DFS slots (maxDepth+1), in-place De Casteljau child construction, root fast path, reuse scratch across piece checks, preserve exact outward arithmetic, visited count and witness order. Frozen test-only pre-change DFS reference with randomized affine/budget/numeric parity tests, subdivision microprofile. No runtime legacy switch. Measured before/after latency and native acceptance pending.

- [x] Phase 2.25d3b — four-way same-run cache ablation (none/proof/arc/both), rotated order, exact output parity, work savings and observational speedup, test-only nested subdivision versus workspace microprofile, Markdown/JSON comparison report and dedicated V2 performance artifact workflow. Previous run 47063359651: curved_lobe 77→48 computed nodes, median 2.133→1.639 ms; straight_512 433.745→483.613 ms with caches, no reuse. Default capacity unchanged pending repeated independent measurements. Native acceptance pending.

- [x] Phase 2.25d4a — deferred adaptive cache admission: no proof key construction/interval retention or arc block storage on first candidate; admit bounded entries on later candidates only. Default Adaptive policy; explicit eager Core option for baseline comparison; zero caps still disable. Same proof budgets, exact cached/uncached/eager parity. Five-way report adds eager-both baseline; single-candidate zero-retention gates. Prior CI 47065199591 confirms eager overhead on straight_512 (492.068 vs 542.665 ms) and workload-dependent benefits. No automatic capacity tuning; native and measured new-policy acceptance pending.

- [x] Phase 2.25d4b — workload-aware default cache capacity: proof min(4096, work, max(128, cells×2)), correspondence min(32768, work, max(256, cells×4)); explicit caps and eager baseline unchanged. Cache cap telemetry, tiny/zero/fixed parity and capacity gates, dense analytic cubic inputs 128/256 Knots, six-way report including deferred fixed baseline. Prior CI 47068300290 confirms deferred admission reduced straight_512 median 525.755→476.376 ms (no retained entries). New capacity heuristic is bounded, not claimed optimal; native acceptance and new benchmark confirmation pending.

- [x] Phase 2.25e1 — installable Adaptive Resample geometry fixtures (Straight17, CornerXY, ClosedRectangleXZ, DenseCurve3D, WorldCornerXY), Inspector and Core guide, AR01–AR10 native evidence checklist, install payload and resolved fixture proof/plane regression. Performance CI 47069216377 PASS (14 scenarios; dense 128/256 both reduce to 3 knots, cache slower than uncached on these workloads). Workload caps remain heuristic; no universal speedup. Native Creator AR01–AR10 NOT RUN; save/reopen and native undo remain open.

- [x] Phase 2.25e2 — Adaptive native acceptance report tooling: bounded evidence manifest/review CLI packaged in docs, strict case coverage, hashes, geometry source preservation and redo/reopen drift checks, explicit reported checks and rejection counters. Automated evidence consistency only; native AR01–AR10 remain open. Capacity validation CI 47069216395 PASS.

- [x] Phase 3.8d2a — accepted-only Prefab variant histogram for Analyze Placement: use exact ordinary accepted diagnostic indexes and shared seeded variant picker, map compacted choices to original authored slot (including null slots), use actual Graph instance prefabSlot assignments, sparse ordered counts, exact sum and IPC presentation validation. No spawn or mutation. Rejected variants are not inferred. CSV export/index labels and native acceptance remain open. Adaptive Examples CI 47070390540 PASS.

- [x] Phase 3.8d2b — complete placement CSV snapshot from one preflight (summary and all rows), original candidate/accepted prefab slot, World position/progress/footprint/reason, bounded enum/numeric-only CSV with totals cross-check, read-only selectable Inspector field, stale dump/close invalidation, no file or Scene writes. Native UX and index labels pending. Adaptive QA tooling CI 47071082886 PASS.

- [x] Phase 3.8d2c — optional selected-only candidate index glyphs in SplinePlacementGizmos Drawer, using existing drawLine API (world XY seven-segment digits, original candidate indices), reason colors, independent cap 1–64, only sampled markers, no text API/Scene Nodes or new placement evaluations for label toggles. Inspector and authoring metadata allowlist, regression coverage. Correct CSV test source signature assertion after CI 47072680188 failure at line 279; histogram CI 47071911193 PASS. Native visibility and serialization acceptance pending.

- [x] Phase 3.8d2d — candidate index lookup from fresh complete placement report, transient revision-bound focus, selected drawer reserves one marker and label slot for focused candidate, six white axis ticks, Inspector details/Clear, no serialized focus or snapshot. Correct CI 47074982009 portable schema failure by keeping new label settings outside existing V1–V25 required keys (native Cocos properties remain). Native interaction/readability and CI pending.

- [x] Phase 3.8d2e — installed Population Diagnostics fixtures: 10-unit geometry, deterministic combined Graph (obstacle, peer, spatial density, spacing, weighted slots), reference CSV, PD01–PD10 native recipe. Headless actual preset/report/CSV parity and zero-density spawn regression. Candidate Inspection CI 47075960202 PASS including CSV/portable compatibility fixes. Native PD01–PD10 NOT RUN; new example CI pending.

- [x] Phase 3.8d2e correction — CI 47080142175 exposed an inclusive peer exclusion boundary at x=8 (distance 2, combined radii + clearance 2). Set diagnostics fixture peer clearance to 0.25, giving 1.75 exclusion distance and preserving the intended distinct spacing/peer rows. Existing strict reason/stage/CSV assertions retained; runtime policy unchanged. New CI and native PD01–PD10 pending.

- [x] Phase 3.8d2f — Population Diagnostics offline native evidence reviewer: strict bounded CSV, candidate/reason/slot and graph numeric parity, repeat/reopen drift, recomputed reason/variant totals, reported stage/UI/lifecycle checks, bounded relative evidence with SHA-256, PD01–PD10 manifest/CLI and regression matrix. Ordinary absolute radii not prescribed. Fixture fix CI 47083842394 PASS; reviewer CI pending. Native PD01–PD10 NOT RUN; automated review NOT_CERTIFIED.

- [x] Phase 3.8d2g — Inspector QA Evidence JSON capture: same preflight and validated CSV, detached totals/reasons/variants/stage tuples, selected Node UUID, extension version, preview SHA or null and UTC timestamp; single-selection guard before/after rows query; read-only select action, clear on dump change/close/failure, no extra Scene request or Undo. Source/generated editor files synchronized; mock regression added. QA reviewer CI 47086793834 PASS; new CI pending. Direct JSON ingestion and snapshot diff follow-up; native PD01–PD10 NOT RUN.

- [x] Phase 3.8d2h1 — direct placement Evidence JSON review: optional per-role JSON map alongside legacy CSV, bounded schema/metadata, full preview SHA/plugin version match, recomputed CSV totals and histogram, stage flow and fixture checks, mode validation, automatic PD06/PD07 stage ingestion with conflict detection, repeated JSON Node/time consistency, separate independent evidence. Actual Inspector formatter roundtrip/mixed/CLI/negative regression tests. Evidence Capture CI 47088211583 PASS; new CI pending. Native NOT_CERTIFIED; general snapshot diff remains next.

- [x] Phase 3.8d2h2 — offline Placement Snapshot Diff CLI: validated CSV/JSON/mixed input, index-only nominal correspondence, added/removed/changed indexes, reason/acceptance and accepted-slot transitions, Euclidean World/progress/radius tolerance and maxima, reason/variant count deltas, graph stage ID/order/flow changes, mode change, metadata warnings and explicit different-node override, SHA-256 and no-overwrite output. Regression and package audit coverage. Direct JSON review CI 47089758571 PASS; new CI pending. No native certification, no persistent identity inference; Population Graph performance profiling next.

- [x] Phase 3.8d2i1 — Population Graph headless performance baseline: 30 deterministic scenarios (128–2048 candidates, distribution/density/64 AABBs/512 peers/spacing/combined), independent analytic candidate oracle and seeded RNG, cold/warm/trace/prefab edit/report CSV modes, stage and cache parity gates, rotated observational median/p95, JSON/Markdown report CI artifact. Snapshot Diff CI 47092953818 PASS; new profile CI pending. Native host/physics/instantiation not measured; no latency gate or optimization yet.

- [x] Phase 3.8d2i2a/i2b1 — baseline CI 47096326947 PASS (2048 candidates cold trace combined 9.598 ms, peer 6.167 ms, spacing 3.854 ms, collider 3.242 ms). Prioritize Shared Occupancy numeric nested-cell grid, precompute query cell coordinates, skip empty columns; preserve exact inclusive narrowphase and validation/order/references. Frozen test-only old grid, exhaustive randomized sphere parity and full-cap sparse case; same-process five-size filter comparison report (reference excludes validation). New CI and measured gains pending; native not certified. Minimum spacing and diagnostics allocation next.

- [x] Phase 3.8d2i2b2 — Minimum Spacing nested numeric grid and empty column skipping; strict boundary and greedy order unchanged, no coordinate packing/clamp (tiny spacing included). 180 randomized policy cases, frozen prior grid plus exhaustive greedy oracle, callback order, full candidate cap, and five-size same-process comparison with neutral density. Shared Occupancy CI 47115572109 PASS; isolated 2048 filter median 5.188→0.290 ms (17.9×, asymmetric validation), full peer cold trace 2.516 ms. New spacing CI pending. Native NOT_CERTIFIED; collider optimization next.

- [x] Phase 3.8d2i2b3a — Collider query optimization: exact AABB/OBB partial-axis rejection, scalar OBB projection (no temporary vector), shared validated loop and fixed-radius no duplicate validation/allocation; original obstacle order, capsule/mesh narrowphase and inclusive boundary preserved. Frozen valid-input reference, 180 randomized mixed shapes, fixed/per-radius parity, full caps, mesh validation order; 30 same-process analytic filter comparisons. No global broadphase index, no native or mesh latency claim. Spacing CI 47120922602 still running at implementation check; new CI pending. Next assess measured gains before a global broadphase or diagnostics allocation.

- [x] Phase 3.8d2i2b3b / i2c1 — Spacing CI 47120922602 PASS (2048 isolated 3.356→0.319 ms); Collider CI 47121912839 PASS (fixed AABB 1.243→0.609, OBB 1.788→0.943, mixed 1.392→0.861 ms; asymmetric validation). Defer global collider BVH pending native/dense/mesh evidence. Graph Diagnostics trace stable subset merge, direct bounded index arrays, first-three examples without per-stage Sets/rejected arrays/final sort; preserve exact cached attribution and detached output. Frozen test-only trace parity, 2048 sparse/all-rejected, repeated radii/cache and 30 paired warm graph benchmarks. New CI pending; no measured heap/native claim. Next assess results and optimize report allocations only if warranted.

- [x] Phase 3.8d2i2c2 — Placement Report shared validated histogram collector, direct accepted index set, optional row-slot lookup in the same assignment pass; preserve summary-only API, unordered assignments, sparse safe-integer slots, exact schema/CSV and detached output. Frozen reference, 120 seeded report cases and malformed/mutation parity, 30 paired validated report-only benchmarks. Trace CI 47123409179 pending when checked; report CI pending. No heap/native claim. Next consolidate baseline/current report evidence, then native profiling protocol.

- [x] Phase 3.8d2i2d — offline fixed-v1 population profile comparison: exact 30-scenario matrix, fixture/reason/stage/cache/hash validation, six latency modes separate from reported correctness parity, metadata warnings, input SHA-256, bounded CLI no-overwrite, regression/packaging audit and producer self-validation. Trace CI 47123409179 PASS (2048 combined warm paired 0.814→0.237 ms; cold trace 2.343 ms). Placement report CI pending when checked; actual cross-build artifacts not yet compared. No native certification. Next native population collector and profiling examples.

- [x] Phase 3.8d2i3a1 — explicit per-controller native operation collector: preview/respawn real paths, graph host/evaluation, ordinary preflight/diagnostic attribution, native physics raycast, report and synchronous commit inclusive timing, pool counter snapshots, preview counts, clock validity and transient cleanup; no serialized switch or auto profiling. Mock regression and injected clock tests. Existing controller fresh runner, graph trace included in evaluation, commit includes pool/instantiation (not isolated), native run NOT RUN. Prior comparison/report CI pending at implementation check. Next installable native probe with bounded repeated captures and review.

- [x] Phase 3.8d2i3a2 — NativePopulationProbe installable script + pure schedule/sample math: private straight spline, two independent controllers, preview/off/on rotating operations, 2–30 warmups and 3–120 samples, 1–2048 candidates, graph or ordinary, explicit saved QA prefab/full SHA, pool steady-state reuse and ownership checks, raw inclusive phase readings and P50/P95/P99, cancel/cleanup request. Auto Start false; no actual native run, physics workload or full transform parity. Collector CI 47125946736 PASS and comparison CI 47125072997 PASS. New CI pending. Next fixture setup and native review.

- [x] Phase 3.8d2i3b1 — installable empty Node benchmark Prefab + setup guide and explicit 10-run matrix; register both NativePopulationProbe scripts in installer source/dist (previous CI omitted install catalog and component typecheck), add component/math to examples tsconfig, audit package and non-overwrite/meta regression. Synchronize stale generated installer with source including adaptive example entries. Probe CI 47130882009 PASS for previous coverage; new CI pending. Prefab serialized asset import and native run NOT RUN. Next native physics workload.

- [x] Phase 3.8d2i3b2 — opt-in native physics workload for both modes: static surface + obstacle + lower-priority spawned peer, analytic half-step quarter-block rejection oracle, three readiness frames, pre/post full row parity, per-respawn world-position/name checks, exact raycast counts and accepted-aware pool predicates. Pristine installed probe/math upgrade, pure fixture tests, NP11–NP20 guide. Fixture CI 47137780453 PASS; new CI pending. Native physics backend and import/Play NOT RUN. Next independent native performance reviewer.

- [x] Phase 3.8d2i3c1 — offline native population reviewer, full NP01–NP20 matrix, raw operation/phase/analytic counts and two-generation pool continuity, recomputed timing, 1–5 equal repeats, matching environment/prefab/protocol/clock, evidence hashes and bounded no-overwrite CLI, cross-build and pool ratios only for complete comparable reports. Tests, packaging checks, docs. Physics CI 47143260182 PASS; reviewer CI pending. No native evidence collected, no independent position parity attestation or budget gate. Next explicit performance budget gate.

- [x] Phase 3.8d2i3c2 — Native Population Performance Budget Gate: 24 explicit workload/placement/operation/tail selectors, 120 independent case checks, absolute/percent tolerance max and optional hard cap, >=3 repeats and >=30 samples, re-review raw evidence, blocked matrix separation, input hashes/no overwrite. Regression tests with synthetic 120-report matrix, exact boundary, per-workload cap and malformed/incomplete evidence. Reviewer CI 47145351753 still running at implementation check; new CI pending. Native NOT RUN / NOT_CERTIFIED; next native acceptance evidence checklist and actual Creator runs.

- [x] Phase 3.8d2i3d1 — combined native population acceptance pack: re-review raw performance budgets and PD01–PD10, bind candidate SHA and Creator/Gizmos/OS, require seven independent operator observation categories with bounded hashed logs/images and no overwrite; readiness for manual review only. Regression covers incomplete PD despite valid budgets, build mismatch, missing observation evidence and CLI. Reviewer CI 47145351753 PASS, budget CI 47146237882 PASS. New CI pending. Actual native execution remains NOT RUN, release NOT_GRANTED. Next 3.8d2i3d2 requires actual Creator evidence; do not manufacture native PASS.

- [x] Phase 5.1c1 — fixed non-traffic train virtual bogie orientation: opt-in Orientation Span (world-arc separation, default 0), two route samples across fixed joins/loop seam, open endpoint clamp, center frame up projection, degenerate/back-facing/parallel fallback, unchanged centers/spacing/rotation offset and transactional pose writes. Reject invalid span or traffic/dynamic mode before pose writes. No actual bogie transforms, coupler constraint, body clearance or physical train collision. Offline math/controller tests, native acceptance pending. Population acceptance pack CI 47152692096 PASS; actual Creator acceptance remains NOT RUN. Next train orientation native smoke and optional bogie transform binding as a separate feature.

- [x] Phase 5.1c2 — optional SplineTrainBogieBinding rows keyed by car identity, direct child front/rear pivots with independent rotation offset, shared virtual span sampling, separate tangent orientation, body-first writes and parent-first best-effort rollback, validation before writes, fixed non-traffic only. Tests for crossing a reversed join, endpoints, reordered cars, invalid hierarchy and rollback. Fix Phase 5.1c1 CI 47161127548 tooltip (157 > 100 chars); actual train regressions did not run on failed CI. New CI pending, native NOT RUN. No rigid body/wheelbase/traffic clearance changes. Next optional body placement mode only after CI review.

- [x] Phase 5.1c3 — optional Center On Bogie Chord body placement, default off, same valid orientation chord midpoint (including unbound cars), center-frame fallback, logical route distances and sample coordinates unchanged. Reject unaligned/zero-span/traffic modes before writes. Open-end and compatibility regression; native QA pending. Bogie binding CI 47161653810 PASS; new CI pending. No physical wheelbase or clearance guarantee.

- [x] Phase 5.1c4 — per-car Orientation Overrides keyed by Node identity, zero uses tangent, unlisted inherits global span, effective span shared with bogie pivots and midpoint mode; validate duplicates/foreign rows/range and reject traffic/dynamic overrides. Analytic circular two-leg fixture with reversed second leg, seam and midpoint checks, reorder, zero/global fallback and degenerate chord regression. Phase 5.1c3 CI 47250603293 in progress at implementation check; new CI pending. Native NOT RUN. Next per-car center spacing design (separate from visual spans).

- [x] Phase 5.1c5 — per-car Spacing Overrides by Node identity, cumulative world-arc offsets, head row open ignored/loop minimum gap, fixed non-traffic only. Pure bounded immutable layout, open clamp/loop fit, uniform legacy path unchanged; integration with seek/tick and orientation/bogie sampling, validation/rollback and reversed-leg/seam tests. Phase 5.1c3 CI 47250603293 PASS; Phase 5.1c4 CI 47251108682 PASS. New CI pending; native NOT RUN. No rigid body clearance or traffic reservation changes. Next variable consist length and native QA.

- [x] Phase 5.1c6 — opt-in Variable Consist Length: symmetric nominal arc dimensions, per-car Node length overrides, default length and uniform coupling gap, derived adjacent center gaps, open front/rear extent fitting and arrival, loop total length plus seam gap, fixed non-traffic only and explicit conflict with manual spacing overrides. Legacy disabled path unchanged; regression covers pure layout, single/exact-fit/caps, reordered/reversed route, rollback and loop bogie composition. Phase 5.1c5 CI 47254722363 PASS; new CI pending. Native NOT RUN; no physical coupling or mesh clearance claim. Next rigid wheelbase design/feasibility and native QA.

- [x] Phase 5.1c7 — opt-in rigid wheelbase local chord solve, effective span becomes world Euclidean target, bounded 32 scan + 32 bisection steps, residual-based acceptance, open shifted window and loop wrap, body midpoint and optional bogie pivots use solved samples. Reject unsolved/invalid chord before any pose writes; preserve logical center/spacing and legacy mode. Pure analytic and controller regression for straight/circular, reversed join/seam, endpoints, nonconvergence, multi-car failure and rollback. Phase 5.1c6 CI 47257642592 PASS; new CI pending. Native NOT RUN, no global root/physical mesh/traffic/coupler or performance guarantee. Next solver profiling/native QA and coupler feasibility.

- [x] Phase 5.1c8 — wheelbase solver optimization: position-only native spline calls during search, same exact uniform position path as frame field; reuse identical endpoint coordinates per solve (scratch-safe), no cross-frame cache. Preserve scan/bisection and residual acceptance. Frozen prior solver, exact result/callback parity, controller full-frame count gate, 20 headless benchmark scenarios and JSON/Markdown CI artifact. Phase 5.1c7 CI 47259417988 PASS; new CI pending. Native NOT RUN; timings observational. Next coupler feasibility and native profile.

- [x] Phase 5.1c9a — first opt-in Coupler Constraint on open fixed non-traffic routes (max 16 cars): nominal chord-axis body end anchors, positive Euclidean gap, sequential trailing center solve, nominal-first bounded local scan/bisection and ordering/residual checks, zero body Euler correction, length + rigid wheelbase mode required. Keep head coordinate, return solved trailing locations, stage all geometry before transactional writes. Pure and controller regression for straight/curve, invalid settings and rollback. Wheelbase optimization CI 47261225486 PASS (20 headless benchmark cases); new CI pending. Native NOT RUN; no physical attachment/mesh clearance, loop or traffic claim. Next coupler performance and endpoint/loop feasibility.

- [x] Phase 5.1c9b — defer full bogie frames during coupler candidate evaluation, keep center frame and exact positions/chord validation; full bogie frames only for accepted bound pivots. Reuse exact nominal probe with deterministic inputs, preserve search order/tolerance and transactional writes. Frozen 5.1c9a pure solver parity, controller frame-count gate (3 unbound vs 5 with one bound pair on nominal 3-car straight), 16 nested analytic pair profiles appended to existing train CI reports. Phase 5.1c9a CI 47262966752 PASS; new CI pending. Native NOT RUN, no actual speed claim. Next open endpoint and loop feasibility separately.

- [x] Phase 5.1c9c — fixed loop sequential couplers and endpoint arc budget: unwrapped head-relative trailing travel then wrap locations, nominal uncoupled seam clearance / open rear extent, reserve minimum downstream pair arc gaps, reject insufficient budget transactionally. Open head remains nominally clamped; no automatic feasible-start relocation, global backtracking or physical seam clearance. Regression covers pure budget, curved reversed loop seam, playback wrap, rollback, impossible endpoint and valid endpoint clamp. Phase 5.1c9b CI 47264441001 PASS (36 headless scenarios); new CI pending. Native NOT RUN. Next per-car coupler offsets and native QA.

- [x] Phase 5.1c9d — optional asymmetric longitudinal Coupler Offsets by car Node, unlisted half-length defaults, anchor-derived nominal pair gaps, outer body/anchor maximum extents for open bounds and free seam budget, same Euclidean gap solver. Explicit validation, inactive outside coupled mode, no changes to length-only spacing. Pure layout/budget and controller regression for asymmetry, reorder, endpoint, seam, invalid rows and rollback. Phase 5.1c9c CI 47266661925 PASS; new CI pending. Native NOT RUN; inset anchors can overlap body mesh, no collision guarantee. Next bounded coupler slack design and native QA.

- [x] Phase 5.1c9e — bounded geometric Coupler Slack: symmetric positive world anchor gap interval with nominal-first acceptance and existing direction checks, zero slack preserves exact solver tolerance/results, explicit bounds .01–5000, active only in constrained mode. Nominal route layout/budget and transactional writes unchanged. Pure interval/ordering tests and curved loop controller regression for nominal acceptance, wrap, invalid values, rollback and exact restoration. Phase 5.1c9d CI 47288757226 PASS; new CI pending. Native NOT RUN; no force, acceleration, damping or physical clearance claim. Next native train evidence and evaluate stateful slack/traffic integration separately.

- [x] Phase 5.1c9f1 — opt-in kinematic Dynamic Coupler Slack: exact linear drive speed ramp integration, time-based shared extension/compression bias, interior preferred gap with strict interval check and geometric fallback, state committed after pose writes, seek/disable reset and pause freeze, endpoint arrival stop. Pure split-step parity and controller ramp/brake/rollback/loop/default-path regression. Phase 5.1c9e CI 47294222229 PASS; new CI pending. Native NOT RUN; no mass, spring forces, per-car propagation, automatic braking or traffic claim. Next per-pair response design and dynamic profiling/native QA.

- [x] Phase 5.1c9f2 — opt-in per-pair slack propagation: exact equal-time-constant first-order cascade with ramp/cruise segments, downstream preferred gaps, detached bias API, commit after pose transaction, ordered Cars snapshot and seek/restart reset on topology changes. Shared bias default preserved. Pure analytic and split-step tests, 14 downstream cap, controller straight/loop/reorder/rollback/disabled restoration regression. Phase 5.1c9f1 CI 47298215790 PASS; new CI pending. Native NOT RUN; no physical forces, independent velocities or exact achieved gap guarantee. Next endpoint braking and dynamic profile; traffic compatibility remains separate.

- [x] Phase 5.1c9f3 — opt-in automatic endpoint braking: fixed open dynamic slack mode, nominal body/anchor-aware endpoint, analytic triangular/trapezoidal speed phases, exact segmented integration and slack cascade, lowered command stop-short, reject infeasible edited stopping distance, transactional commit and zero-speed arrival. Pure split-step, ramp/cruise/brake, small/large dt and controller rollback/default regression. Phase 5.1c9f2 CI 47299804934 PASS; new CI pending. Native NOT RUN; not physics collision avoidance. Next dynamic profiling and native evidence, then traffic feasibility.

- [x] Phase 5.1c9f4 — full controller headless dynamic profiling: actual controller with analytic Cocos stubs, 16 scenarios (4 modes × 1/4/8/16 cars, mixed bindings), cold seek/warm tick separation, exact repeated traces, nested solver and transform counts, geometry/stop-envelope gates, JSON/Markdown existing CI reporting. Total 52 train scenarios. Phase 5.1c9f3 CI 47312940184 PASS; new CI pending. Native NOT RUN; no runtime behavior or native performance claim. Next native train evidence tooling / measured optimization, then traffic feasibility.

- [x] Phase 5.1c9f5 — installable Native Train Performance Probe: isolated two-leg reversed native spline fixture, disabled auto-scheduled controller driven manually at fixed .05 s, four modes × 1/4/8/16 cars, bound pivots, cold seek/warmup/reset and bounded raw tick samples, gap/wheelbase/order/stop-envelope checks, report SHA/clock/status/cleanup request. Pure predicate and install/typecheck coverage. Phase 5.1c9f4 CI 47315020410 PASS (52 headless cases); new CI pending. Native NOT RUN / NOT_CERTIFIED. Next offline native train evidence reviewer and actual Creator runs before measured optimization or traffic integration.
