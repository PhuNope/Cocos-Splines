# Native QA & Profiling — Creator 3.8.8 (V2 preview)

Status: **procedure and fixture supplied; native results not certified**.

## Install and run

1. Extract the flat Actions preview ZIP into `<project>/extensions/cocos-splines/`. Enable matching Cocos-Gizmos v3.0.3+ and reload extensions. Record the SHA from PREVIEW_BUILD.txt, exact Creator version, target (browser preview / native device), OS, CPU/GPU, resolution, FPS cap, VSync and power mode.
2. Run Extensions → Cocos Splines → Install Examples. Create a separate empty scene with one active node at identity transform. Add the installed CocosSplinesNativeProfilingV2 component (Performance/NativeProfilingSetup.ts). No camera, visible mesh or prefab is required for this transform-only workload. Do not add other moving followers or scripts for isolated runs.
3. Enter the SHA/device into Run Label. Enable Generate Fixture and Auto Start. Start with Follower Count 100, Warmup Frames 120, Sample Frames 600. Play in the intended target, keep the window foreground, avoid debugging pauses. Copy the single Console line beginning [CocosSplinesNativeQA] (or read lastReportJson). Stop Play. Repeat with 1000. Do three independent runs per configuration after a fresh Play.
4. Compare headway/proximity on vs off, then prediction off vs on, keeping other settings identical. For visual/GPU workloads use Generate Fixture off in your actual scene; record scene details and explicitly start the run. Passive observer never moves your nodes. No automatic CPU/GPU/GC timing or heap byte claims.
5. Record JSON reports and screenshots/logs separately. Retain failed runs. No release approval until acceptance checks below are verified.

## Reading a report

- wall: interval between consecutive lateUpdate timestamps; includes scheduling/rendering/waiting, not isolated spline CPU time. engineDelta: Cocos update dt; may be capped/scaled. p50/p95/p99 are nearest-rank, fps = sample count / elapsed seconds. Over-budget counts use 1000/60 and 1000/30 ms. Initial setup and warm-up excluded; no outlier filtering. Date.now fallback is lower resolution; backward clock cancels run. No timing threshold is imposed on CI.
- Registry counters are global: start/end and deltas are meaningful for isolated scenes; null delta means reset detected (a reset followed by enough new work cannot be detected by counters alone). Counter snapshots taken only at boundaries.
- Fixture: 100 followers per straight 1000-unit spline, at 8-unit spacing, separated paths, 2 units/sec, no visual meshes, no loop/junction/pool/lane-change/events in this fixture. Avoid very long runs that finish traversal; verify playing == followers and invalidProgress == 0. Headway/proximity registrations should match enabled settings. For a normal isolated run cleanup.remainingHeadway and remainingProximity must be zero. Report before/after registry sizes; other scene owners remain untouched.
- This fixture measures engine scheduling + follower traffic without rendering. Use the headless integration CI for pooling/event/lane parity; exercise those features in native scenes too.

## Native acceptance matrix (record PASS / FAIL / NOT RUN with evidence)

| ID | Check | Required evidence |
| --- | --- | --- |
| N01 | Fresh install and dependency, reopen scene | No property metadata warnings, missing class/script or dependency errors |
| N02 | Knot move/rotate/tangent, group move XY/XZ under scaled/rotated parent | Correct handles, one gesture Undo/Redo, Cancel no change |
| N03 | Nested Prefab instance, override/apply/revert, save/reopen, scene switch mid gesture | Correct serialized transforms and handle references; no stale IPC writes |
| N04 | Resample/Simplify, insert/remove/distribute knots | Source preserved, new topology saved, Undo/Redo verified |
| N05 | Road/Extrude/Deform, bank/steep/seam, nonuniform/mirrored transform, imported half-float normals/UV | Screenshot, no flipped cross sections, correct materials/UV and mesh cleanup |
| N06 | Geometry Graph multi-source/output, shared asset changes, LOD, collider/chunk, Conform | Correct materials, failed rebuild preserves old mesh, physics checks |
| N07 | Follower/traffic routes, loop/reverse, headway, proximity, lane changes, speed zones/events | Correct motion, no missed/duplicate event, no leaked occupancy |
| N08 | Repeated population/pool spawn/return, enable/disable/destroy, authored lifecycle hooks | Reuse and cleanup counters; no stale callbacks |
| N09 | Native 100 / 1000 transform-only fixture and representative rendered scene | Three JSON reports each, device/build/target metadata, frame percentiles and cleanup |
| N10 | Build target smoke test, stop/reload scene | No warnings/errors or unexpected remaining runtime nodes/materials/meshes |

Report acceptance per environment; a browser preview pass is not a native-device pass. No tag/release is created by this procedure.

## Compare builds offline

Use `docs/native-qa/compare-native-profiles.cjs` in the extension folder with `comparison-template.json` and instructions in `docs/native-qa/README.md`. Save separate report files for each independent Play run. No native acceptance is inferred from a comparable result.

### Native performance budget review (isolated fixtures)

Copy `docs/native-qa/performance-review-template.json`, fill the comparison metadata and all budget tolerances (null placeholders intentionally reject). Run `node docs/native-qa/review-native-performance.cjs performance-review.json`. The tool compares 3–30 reports per build using the existing comparator, captures SHA-256 on the exact input bytes, rejects traversal/symlinks and blocks exact duplicate report bytes. Explicit wall P95 and P99 budgets are mandatory. Optional mean, tail, over-budget frame counts and work-per-frame counters may be added. For each metric allowed increase is max(maxIncreaseAbsolute, baseline median × maxIncreasePercent / 100). A supplied maxCandidateMedian is a separate hard cap. Units are those of the metric (ms, frame counts, operations/frame); lower is treated as the budget direction. Choose tolerances for the actual workload/device before testing. Zero baseline uses the absolute tolerance. Exit 0 = WITHIN_REPORTED_BUDGET, 1 = OVER_BUDGET or NOT_COMPARABLE, 2 = malformed input. Passive observation is not eligible for this gate. At most 2 MiB/report and 64 MiB total. No automatic outlier removal, independence attestation, GPU/heap/GC or rebuild timing inference. All native QA and release approval remain manual.

### Native Geometry Rebuild Probe

Re-run Install Examples. In a disposable empty Scene, attach CocosSplinesNativeGeometryRebuildProbe from Performance/NativeGeometryRebuildProbe.ts to an active identity-transform node. Set Build Sha to the full preview commit, Samples Per Curve (2–64; default 32), Warmup Cycles (1–30; default 5), Sample Cycles (3–120; default 30). Play once. It creates a private runtime-only five-knot spline and five-node extrusion graph, disables visual MeshRenderer, and runs one operation per lateUpdate: stable update (no geometry change), explicit warm rebuild (same inputs), dirty rebuild (toggle the middle knot's height). Warmup excluded. Each recorded sample includes elapsed synchronous graph-call milliseconds, separate knot mutation/refresh time, vertices/triangles from mesh metadata, mesh identity change, last graph computed/reused counters and preparation counter deltas. Stable update metrics are last evaluation, not newly computed work. Warm and dirty rebuild include synchronous mesh creation; deferred GPU upload/destruction, engine scheduling, heap/GC and draw workload are not measured. Cleanup is requested, not confirmed. Capture one [CocosSplinesNativeGeometry] Console line per fresh Play; matched means cache/mesh expectations in supplied reports only. Record actual build, machine and settings separately. No native timing or acceptance has been run.

### Native geometry rebuild budget review

Copy `docs/native-qa/geometry-review-template.json` into a dedicated evidence folder. Fill build/environment metadata and all six mandatory P95/P99 tolerances; null placeholders reject. Capture 3–30 independent fresh Play reports per build using the same NativeGeometryRebuildProbe config, exact fixture and clock. Use full Build SHA in each report. Run `node docs/native-qa/review-native-geometry.cjs geometry-review.json`. Review independently recomputes timing statistics from raw samples and checks cache/mesh expectations, per-cycle equivalent-state counts, ordered vertex/triangle counts across runs and builds, build SHA, cleanup request, matching configuration and environment. Zero P95/P99 is insufficient clock resolution, not zero cost. Stable update computed/reused are prior graph evaluation metrics. Budget allows max(absolute tolerance, baseline median × percent tolerance / 100) increase; optional candidate median cap independently enforced. Hashes cover exact input bytes; duplicate bytes block comparison, no outlier filtering. Exit 0 WITHIN_REPORTED_BUDGET; 1 OVER_BUDGET or NOT_COMPARABLE; 2 malformed input. Frame-like fields in probe timing summarize synchronous operation durations, not FPS or frame overruns. Count parity is not vertex-content parity. No native certification, GPU/heap/GC metrics or deferred cleanup confirmation. Environment and build SHA are operator-supplied.

### Native runtime LOD/chunk probe

Re-run Install Examples, attach CocosSplinesNativeLodChunkProbe (Performance/NativeLodChunkProbe.ts) to an active identity-world-transform host in an empty disposable Scene. Set full Build SHA, Chunked and With Collider independently; run all four combinations separately (collider mode requires a supported native physics backend and no parent RigidBody). The private straight five-knot ribbon uses 64 samples/curve, 256 triangles/chunk and near/far distances 20/60. Expected LOD triangle counts are 512/256/128. A cycle moves the observer at x=8 through y=35/90/35/5/5, producing 0→1→2→1→0 then explicit 0→0 rebuild. One call per lateUpdate, warmup excluded (default 3 cycles, 15 recorded cycles). Transition samples time graph.update; same-level samples time graph.rebuild. Root renderer disabled, chunk nodes follow visibility. Record total vertices/triangles, mesh count, reused meshes, max triangles/chunk, frame cache counters, collider mesh identity/count. Collider must stay full resolution and retain identity during LOD transitions; same-level explicit rebuild replaces collider by current contract. Same-level chunks must reuse all meshes; single mesh rebuild replaces the mesh. Deactivation checks chunk and collider bindings released before requesting destruction. Copy [CocosSplinesNativeLodChunk] JSON. Synchronous call duration excludes observer motion, report inspection, rendering and deferred destruction; no GPU/culling/physics cook completion or heap claims. Native acceptance NOT RUN.
