# Native Population Benchmark — setup and evidence

Native Creator 3.8.8 import / Play: **NOT RUN**. This fixture measures synchronous placement and empty Node instantiation/reuse, not rendering or gameplay scripts. Use a disposable empty 3D Scene, not production data.

1. Install the matching v2 preview and Cocos-Gizmos. Choose Extension → Cocos Splines → Install Examples. Wait for asset import and script compilation.
2. In Assets/CocosSplinesExamples/Performance, verify PopulationBenchmarkEmpty.prefab imports as a Prefab. Open it: exactly one active empty Node, identity local transform, no children/components. Do not edit it for the reference run. If import fails, mark BLOCKED and capture Console errors; a manually created empty Node prefab is a separate fixture, not equivalent evidence unless reviewed.
3. Add a new identity-world-transform Node in an empty Scene and attach CocosSplinesNativePopulationProbe (NativePopulationProbe.ts). Drag the saved PopulationBenchmarkEmpty prefab to Test Prefab. Enter the full 40-character Build SHA from PREVIEW_BUILD.txt. Set Warmup Cycles=3, Sample Cycles=30. Enable Auto Start explicitly.
4. Set Candidate Count and Use Graph as in the matrix. Play once, capture the complete JSON following [CocosSplinesNativePopulation] from Console or lastReportJson; stop Play. Use a fresh Play run for each row and each repeat. Keep the same imported Prefab asset/project across builds (UUIDs are project-owned).
5. Verify matched status, accepted count, preview root/child identity, pool active/idle count and reuse delta; raw samples must be complete and clock valid. Capture build, Creator/Gizmos versions, OS, CPU, RAM, runtime/browser/backend and run label. Save JSON without the console prefix. Never infer a native PASS from an offline test.

| Case | Use Graph | Candidates |
|---|---|---:|
| NP01 | Off | 128 |
| NP02 | Off | 256 |
| NP03 | Off | 512 |
| NP04 | Off | 1024 |
| NP05 | Off | 2048 |
| NP06 | On | 128 |
| NP07 | On | 256 |
| NP08 | On | 512 |
| NP09 | On | 1024 |
| NP10 | On | 2048 |

Each run measures preview, respawn-off, respawn-on. Each mode has 30 recorded samples after 3 warmups (99 operations total). Pool capacity equals count; after warmup the pooled controller expects a complete active and idle population, no new allocations and count reused per measured respawn. The unpooled controller reports zero pool counters. Both remain separate and resident; this is not a standalone heap comparison. At 2048, the staging peak can include four populations (up to 8192 instance Nodes, plus fixture roots); run small cases first and stop if memory pressure or errors appear.

P50/P95/P99 are synchronous durations, not FPS. Inclusive phase timings overlap; no rendering/GPU, GC/heap, deferred destruction, collider or physics workload. A cleanup request is not confirmation of engine cleanup. Count/ownership checks are not full transform parity. Prefab has no scripts or colliders. Do not compare results using different prefab contents, config, device or load. All cases remain NOT RUN until native evidence is captured.

## Opt-in native Physics workload (NP11–NP20)
Set With Physics on for the same five candidate counts and two graph modes (NP11–NP15 ordinary, NP16–NP20 graph). Use an identity-world-transform host, empty disposable Scene, active native 3D physics backend and the installed empty prefab. Re-install examples: byte-identical previous probe/math scripts are upgraded, customized files remain untouched (manually merge or back up/reinstall both together). A private straight spline at y=2 projects onto the top of a static BoxCollider at y=0 with offset .1. Another static box rejects candidate indexes floor(N/4)..floor(N/2)-1; a separate already-spawned priority-0 peer with a sphere footprint rejects floor(N/2)..floor(3N/4)-1. Both boundaries are halfway between candidate centers. Expected accepted = N - (floor(3N/4)-floor(N/4)), exactly N raycast calls per operation. Candidate Count 8–2048 for physics. Three lateUpdate preparation frames precede unmeasured peer spawn and preflight; if backend registration, geometry or exact row reason/index/slot/position parity fails, report blocked rather than measuring invalid fixture. Final preflight repeats parity; respawn samples check accepted node names and world positions (0.001 units), pool counters and ownership. Only synchronous raycast call is timed, not mapping or physics simulation; no mesh collider, GPU or deferred destruction metric. No native run performed. Neutral workload remains unchanged apart from explicit config metadata. Record both workload and backend in review. At 2048 expected accepted 1024.
