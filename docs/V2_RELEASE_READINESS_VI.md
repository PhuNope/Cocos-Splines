# V2 — Kiểm tra sẵn sàng phát hành

**Trạng thái: PREVIEW trên v2, chưa chứng nhận native, chưa được duyệt phát hành.** Phiên bản manifest giữ nguyên cho đến khi chủ project chốt.

## Cổng nghiệm thu

| Cổng | Điều kiện | Trạng thái |
| --- | --- | --- |
| Offline | Typecheck runtime/examples, build, verify, regression, profiling, CI artifact roundtrip trên đúng commit | Xem CI của commit đang test |
| Distribution | package.json ở gốc sau một lần giải nén; assets/dist/docs/examples đầy đủ; metadata, installer và cấu hình Inspector hợp lệ | Audit tự động, xem CI |
| Native | N01–N10 tại Creator 3.8.8, log và cảnh báo property, Undo/Redo, Prefab, scene, GPU/Physics, benchmark thực tế | NOT RUN |
| Scope | Xác định hạng mục Unity parity mở rộng nào nằm ngoài V2 và hạng mục nào buộc phải xử lý | Cần chủ project duyệt |
| Release | Chủ project yêu cầu chốt, duyệt phiên bản, changelog và đúng commit đã nghiệm thu | Chưa duyệt |

## Kiểm tra package

Từ checkout: `npm run build`, `npm run audit:distribution`. Dry-run dùng thư mục tạm, kiểm tra tất cả source trong Install Examples, cài/reinstall vào project tạm và xóa project tạm. Không tạo ZIP/tag/release. Cả preview và local ZIP dùng cùng danh sách file. CI tải lại preview artifact và kiểm tra installer trên nội dung thật đã giải nén. Local `npm run package` chỉ đóng gói file ZIP trên máy (cần zip/unzip), không publish. Không chạy lệnh này trước khi cần local package.

## Phạm vi rà soát roadmap

Roadmap lịch sử vẫn chứa các mục chưa đánh dấu, kể cả yêu cầu được xử lý trong phase sau. Không coi số checkbox là tỷ lệ hoàn thành; không tự đóng các mục native hoặc yêu cầu chưa được đối chiếu. Các mục mở chính:
- Native: Undo/Redo và prefab overrides, gizmo picking, asset reimport, Collider/Terrain, geometry/PBR, runtime lifecycle, Creator build.
- Mở rộng: rotating-shape exact narrowphase/physical collision/server-authoritative traffic, richer SVG/JSON authoring metadata, terrain/material density masks, multi-controller scheduling/persisted footprints, texture baking, certified continuous geometric error bounds. Chưa có quyết định loại khỏi V2; cần xác định scope trước khi chốt.
- Các mục historical như group move, single-knot serialized transaction, closed/world arc distribution, graph branching có phần triển khai ở phase sau; đối chiếu bằng test/commit và native evidence, không xóa lịch sử.

Xem [roadmap](UNITY_PARITY_ROADMAP_VI.md), [native QA](../examples/installable/Performance/NATIVE_QA.md), [comparison](native-qa/README.md).

## Asset package acceptance

Headless V1–V25 matrix covers real parser and filesystem package operations with simulated AssetDB. `.terrain` binaries are accepted and explicit detail/normal UUIDs in known Creator 3.8.8 formats are scanned, but dependency coverage remains partial. Core glTF and GLB local external buffer/image paths are scanned when indexed by AssetDB; FBX ASCII Texture/Video local media filenames are also scanned; binary FBX 7.x media filename fields are scanned with bounded node traversal; embedded media resolution and unindexed sidecars remain unsupported. Metadata normalization is a blocking conflict, not automatically accepted. Native evidence and cross-project cases: [authoring package acceptance](native-qa/authoring-package-acceptance.md), all NOT RUN until executed on Creator.

## Checklist nâng cấp

Backup project/scene/prefab trước khi thay extension; cài đúng Cocos-Gizmos, giữ UUID metadata, không copy đè examples đã sửa; kiểm tra serialized enum/default và component references. Không tự động migration các custom script hoặc scene legacy. Chạy N01–N10 trên bản ZIP chính xác dự kiến chốt. Không có tuyên bố Unity parity 100% hay native performance pass.


Linked embedded FBX binary PNG/JPEG paths have a conservative OO/identity/signature coverage rule; native importer and decoding evidence still pending. ASCII embedded PNG/JPEG now shares the conservative binary relationship resolver; Creator decoding and importer acceptance are still pending.

V8 supports referenced unindexed `.bin` buffers without fabricated metadata/UUID; native indexing behavior and unindexed image/media policy remain pending.

V9 extends raw sidecars to model-referenced unindexed images and FBX audio. Native registration/metadata generation remains a blocking conflict; native acceptance pending.

Importer metadata diagnostics report bounded field categories and hashes in Inspector Plan Import, including pre-rollback evidence. No automatic acceptance of normalized/generated metadata; native validation pending.

Metadata review evidence now records source hashes and typed AssetDB readback for changed metadata, with whitespace-only versus structural/identity review classification. No normalization exception enabled; native evidence remains outstanding.

Metadata review now checks duplicate decoded JSON keys on both changed metadata snapshots, with bounded token/depth limits. Ambiguous or incomplete evidence cannot qualify for normalization review; unchanged byte-equality import policy and native NOT RUN status are preserved.

Changed metadata pairs now include bounded explicit dependency identity diagnostics. Recognized UUID additions/removals or occurrence changes block identity review; opaque and incomplete scans cannot promote candidates. Coverage remains partial, byte-equality policy unchanged, native NOT RUN.

Subasset mapping diagnostics compare top-level subMetas key-to-UUID bindings and importer/type hints, including swapped mappings with unchanged UUID counts. Invalid/duplicate/incomplete evidence cannot promote review candidates. Native type and render acceptance remain NOT RUN; byte-equality policy unchanged.

Reference slot diagnostics now detect relocated/rebound recognized UUIDs even with equal aggregate counts. Typed JSON paths distinguish array indices, object keys and UUID-map key/value roles; native slot semantics remain unverified. Byte-equality policy unchanged.

Failed installs now retain a read-only recovery inventory after rollback/refresh attempt even without a pre-rollback plan. Matching hashes do not authorize repair or deletion; manual resolution and a fresh plan are required. Native NOT RUN.

Advanced authoring Phase 2.24a adds a continuous paired-cubic bound foundation, not a complete spline certification. Existing Resample/Simplify sampled tolerance remains unchanged until piecewise correspondence and final-control validation are integrated.

Phase 2.24b1 adds an explicit piecewise correspondence verifier, including coverage/closed seam checks and interval-enclosed range restriction. Caller-provided common-metric cubics and monotone ranges only; LUT correspondence generation, world transform uncertainty and Editor integration remain pending. Existing sampled tolerance unchanged.

Phase 2.24b2a generates complete monotone cubic ranges from uniform source ArcLUT cells and target fit-distance boundaries. Zero-distance cells/spans remain in the correspondence and must be checked, not treated as constant geometry. Existing sampled Resample/Simplify behavior remains unchanged pending integration.

Phase 2.24b2b integrates opt-in continuous local Resample core proof (`errorMode:'continuous'`); success returns `continuousBound` on final reconstructed cubics. Rejected/unresolved proofs throw. Sampled estimate remains separate and default; world/custom metrics and native serialized/Inspector acceptance are not covered. No runtime component schema change.

Phase 2.24c1 adds opt-in continuous local Simplify. Candidate merges and final reconstructed controls are checked against the original source; bounded total work and reserved final proof may retain extra knots. Existing sampled mode remains default. Native/World Inspector integration not yet covered.

Phase 2.24c2a adds continuous World core mode via explicit `worldLinear` row-major 3x3 shared affine matrix. Outward interval proof transforms the difference rather than rounded world positions; translation cancels. It certifies represented controls/matrix only, not native transform capture or serialization. Arbitrary callbacks remain unsupported for continuous mode. Sampled behavior unchanged.

Phase 2.24c2b1 exposes Continuous (plan proof) in the Resample Spline inspector and captures the authoritative Scene affine linear matrix for World mode. Proof payload is validated before allocation; existing source revision and one-snapshot copy transaction remain. The UI explicitly labels planned-control proof only; serialized engine geometry and native Undo/Redo acceptance are still unverified.

Phase 2.24c2b2a re-proves actual in-memory Scene evaluator geometry before the Undo snapshot for Continuous topology copies. Requires exact shared world frame and generated Knot identity/order; failed readback uses existing guarded cleanup. Does not certify disk serialization, save/reopen or mutations after readback. Native acceptance NOT RUN.

Phase 2.25a implements adaptive nonuniform resampling in Core API with mandatory continuous proof and bounded greedy work. Adaptive boundaries are accepted by the readback verifier; Editor transport/UI and native acceptance remain pending. Existing Count/Spacing/Simplify behavior unchanged.

Phase 2.25b exposes Adaptive in the Resample Spline inspector. Max Knots is a cap; error check is forced Continuous; exact adaptive boundaries reach Scene readback before snapshot. No fallback to uniform or sampled mode. Native acceptance NOT RUN.

Phase 2.25c1 adds optional bounded post-proof Knot pruning to Adaptive. It retains the last complete proof if refinement fails or runs out of budget; reports trial/removal counts and early stop. Editor uses fixed 32-trial cap and existing readback. Native acceptance NOT RUN.

Phase 2.25c2 uses a certified violating point to guide Adaptive split position. The proof itself is unchanged; split heuristics retain authored-knot preference and bounded progress, and all output must still pass full proof and Scene readback. Native/performance acceptance NOT RUN.

Phase 2.25c3a protects authored corner positions in Adaptive with default 45° in selected metric. Core supports angle override; Inspector uses default. Exact corner position is checked at readback; tangent direction itself is not certified, and collapsed adjacent spans have no defined turn. Native acceptance NOT RUN.

Phase 2.25c3b constrains protected corner endpoint handles and checks both actual limiting directions within 0.1° in the selected metric. Inspector Corner Angle defaults to 45°, 0 disables. Angular validation is numerical, not interval-certified; native acceptance NOT RUN.

Phase 2.25d1 adds headless Adaptive profiling (`npm run profile:adaptive`, included in npm test). Report `builds/adaptive-profile-v2.json`; CI logs contain scenario timings and deterministic counters. Geometry and work gates only; no timing SLA, no native acceptance, and no claim of speedup before measured baseline comparison.

Phase 2.25d2a adds bounded per-operation proof reuse without changing logical work budgets or final proof coverage. Benchmark compares cached/uncached output exactly excluding telemetry and reports actual computed nodes plus observational timings. Native acceptance and measured speedup not yet established.

Phase 2.25d2b caches correspondence span blocks without altering continuous proof coverage or work budgets. Stationary source/target cells fall back to the original sweep. Benchmark disables both caches for comparison and checks exact output parity; report includes built/reused piece counters. Native acceptance and measured speedup not established.

Phase 2.25d3a replaces per-subdivision nested allocations with lazy depth-bounded reusable typed-array workspace. Exact prior DFS parity tested against frozen test-only reference; microprofile reports observational timings. Existing proof/cache budgets and Scene readback remain unchanged. No measured native speedup claim.

Phase 2.25d3b adds four-way comparison and nested-reference microprofile, JSON and Markdown reports with independent CI artifact. Prior CI run 47063359651 confirms workload-dependent cache overhead; no universal speedup or heap-byte measurement. Default capacities unchanged; new comparison CI/native acceptance pending.

Phase 2.25d4a defaults to deferred cache admission in Adaptive Core. No cached entries retained on first successful candidate; later candidates use original bounded cache. `cacheAdmission: 'eager'` allows comparison, not an alternative proof algorithm. Existing capacity caps, scene readback and proof limits unchanged. Five-way CI report; new timing results and native acceptance pending.

Phase 2.25d4b selects default cache capacities from source grid size and proof budget, without altering proof/fitting budgets or topology. Reports effective capacities and tests explicit tiny/zero caps. Dense cubic workloads and fixed-capacity deferred comparison added. Prior admission report PASS; capacity performance and native acceptance not yet certified.

Phase 2.25e1 adds five importable Adaptive geometry fixtures to Install Examples and AR01–AR10 native checklist under Topology/AdaptiveResample. Headless fixture proof/readback and install payload regressions added. Capacity performance CI 47069216377 PASS; dense 128/256 reduce to 3 knots but cache overhead remains (111.422 vs 94.767 ms, 211.041 vs 190.434 ms). Native AR01–AR10 NOT RUN. No tag/release.

Phase 2.25e2 adds offline AR01–AR10 evidence manifests and reports (geometry drift, source/copy topology and transform checks, undo/reopen comparisons, reported rejection/observations, bounded SHA-256 evidence files). Absolute 1e-7 geometry comparison is not continuous proof; reports always NOT_CERTIFIED. Native acceptance pending; no tag/release.

Phase 3.8d2a adds accepted Prefab variant counts to read-only Analyze Placement for ordinary and Population Graph placement. Original slot indexes preserved; counts describe planned accepted instances, not existing spawned Nodes. No new serialized fields. Native acceptance pending; Adaptive native AR01–AR10 still NOT RUN.

Phase 3.8d2b adds read-only placement CSV text to Analyze Placement, with Select CSV for manual copy/save. Full rows and summary share one evaluation; rejected slots blank; coordinates represent last available stage, not necessarily spawned objects. No automatic disk writes or native acceptance.

Phase 3.8d2c adds opt-in candidate index labels (World XY line glyphs, not billboard text) to selected Placement Gizmos. At most 64 labels on existing sampled markers; default off. Native readability and save/reopen pending. Fixes stale CSV IPC signature assertion from CI 47072680188; new CI pending.

Phase 3.8d2d adds fresh candidate lookup/temporary revision-bound highlight, bounded marker/label budgets, no Scene writes. Label settings remain native component properties only; existing portable authoring schemas are unchanged to preserve compatibility after CI 47074982009 failure. Native acceptance pending.

Phase 3.8d2e adds Population/Diagnostics installable geometry, Graph, reference CSV and PD01–PD10 checklist. Headless graph checks use analytic positions and mock obstacles/peers; native rendering, selection, physics and persistence remain NOT RUN. Candidate Inspection CI 47075960202 PASS.

## Roadmap reconciliation after Train 5.3f1

Train fixed/dynamic rigid, coupler, bogie, slack and braking stress regressions and installable example are implemented; CI 47618658124 PASS, DT01–DT08 native NOT RUN. Earlier density/material masks, population batch and graph, continuous proof, texture baking and placement CSV/index labels have subsequent implementation entries; the older scope bullets are historical, not proof that those capabilities are absent. Do not close native gates or infer exact rotating geometry/animated footprint/server authority from these entries. Noise preview (3.8a2) now has an opt-in selected-only drawer, pending its new CI and native verification. Remaining feature expansion must be distinguished from evidence collection and explicit release-scope approval.

## Broadphase native QA handoff

Installable `CocosSplinesNativeBroadphaseProbe` provides isolated Creator-hosted scheduler work/timing and recovery evidence for sparse, dense and mixed workloads (see Performance/NATIVE_QA.md). This does not measure follower motion, rendering, physics or native release acceptance. Record actual Creator/device/build SHA and three independent runs per configuration; all native checks remain NOT RUN. No tag or release approval.

Broadphase evidence review now validates v2 owner-completion traces and raw timing/work aggregates offline. V1 requires recapture. This is not native certification; all manual checks and release approval remain outstanding.

Native broadphase budget review supports paired same-config v2 reports with mandatory scheduler P95/P99, completion and never-served tolerances, mixed recovery guards and trace parity. Operator device metadata and thresholds required; native NOT RUN, no release approval.

Broadphase native acceptance matrix assembles nine raw performance budget cases per owner count and ten operator observations, with build/environment/clock alignment and duplicate evidence checks. Run separately for 64/256/1024 owners on each intended device; all native checks remain NOT RUN. A ready evidence package is only eligible for manual review, not release approval.

## Lane Mapping readiness (5.10f2a)

Portable V32, lane-aware route adapter, active pair follower and itinerary phases have passed CI through b85d6bb (49107550412). Standalone Lane Mapping example adds native LM01–LM10 handoff; new merge peer and owned marker assets demonstrate capacity without changing runtime policy. Offline integration adds real follower FIFO/merge contention, cancellation, admission and reservation cleanup. Prior example CI 49121827915 typecheck/build/structure PASS, regression pending at review. New CI pending. Native Creator 3.8.8 LM01–LM10 NOT RUN; no global deadlock or collision-free guarantee, no release approval. Native sample should record actual build SHA, engine and device, each case result and observed gate state before release consideration.

Phase 5.10f2b — CI 49121827915 PASS (installable example); 49122806149 failed merge cancel/requeue regression because cancellation pauses playback and followRouteTo only configures navigation. Test explicitly resumes via play(); runtime behavior unchanged. Offline LM01–LM10 review CLI validates case completeness, build/environment, bounded independent evidence hashes and pristine V32 fixture before/after parity; output always NOT_CERTIFIED/NOT_GRANTED. New CI pending; all native cases NOT RUN. No release approval.

Q1 reconciliation: 069c9d1 CI 49196931616 PASS; LM01–LM10 native NOT RUN. Historical checklist gaps for adaptive, density, noise, candidate diagnostics and lane mapping are reconciled with later entries. Q1a adds manual read-only Junction Inspector diagnostics in Edit Mode, new CI pending. No serialized fields or admission changes. Native release gates remain open.

Q1b adds read-only manual SplineAnimate lane/traffic runtime snapshot (effective layout, active pair, queue, occupied slot and recorded rejection). No live clearance calculation, serialized state or runtime change. Running Scene accessibility is required; separate Preview processes may be inaccessible. Q1a CI typecheck/build/structure PASS, regression pending at review. New CI pending; native NOT RUN.

Q1c1: Q1a CI 49200937981 PASS; Q1b CI 49201424714 failed legacy Inspector mock without Editor global. Guard optional selection API. Junction compiled-table memo uses bounded one-table weak ownership and direct scalar content comparison, live spline validation, detached results and cleanup. Operation-count regressions (1024 stable reads) added; new CI pending. No wall-clock/native speedup measured, raw network snapshots and pure route-miss compilation remain separate optimization scope. Native NOT RUN.

Q1c2a: d4eed75 CI 49203223731 PASS (includes Q1b fix and compiled-table operation gate). Shared immutable lane snapshot and private prepared-table registry allow Network adapter compact token signatures and graph compiler reuse on route misses. Direct mutation comparison and raw table validation remain; no routing/admission/serialization changes. 128 distinct route query regression added; CI pending. Multi-Junction complexity and native timing remain separate.

Q1c2b: a58382c CI 49205518502 PASS. Added deterministic multi-Junction route-request workload (13 splines, 12 Junctions, 128 requests), raw planner parity, cache bounds, edits and cleanup. Shared route option validation now precedes cache lookup so malformed numeric/directional options cannot borrow a cached valid result; invalid progress rejected before graph build. This is an operation-count regression, not an actual live-follower or native CPU/GC benchmark. New CI pending; Creator acceptance NOT RUN.

## Q1d — danh mục nghiệm thu và phạm vi còn mở

Baseline code `898774e` (Q1c2b); CI 49205518502 của Q1c2a PASS, CI 49207550769 của baseline đang chạy tại thời điểm lập danh mục. Không dùng CI cũ để đánh dấu candidate mới PASS.

| Nhóm | Fixture / quy trình | Evidence cần giữ | Native |
| --- | --- | --- | --- |
| Install, Gizmos, Scene, physics, build | [N01–N10](../examples/installable/Performance/NATIVE_QA.md) | Exact preview SHA, Creator/Gizmos versions, Console, thao tác Editor/Play, target build | NOT RUN |
| Knot / adaptive / history | [AR01–AR10](../examples/installable/Topology/AdaptiveResample/AdaptiveResampleSetup.md); [Join QA](native-qa/README.md) | Source/copy geometry, Undo/Redo, Prefab overrides, save/reopen, rejection | NOT RUN |
| Population | [PD01–PD10](../examples/installable/Population/Diagnostics/PopulationDiagnosticsSetup.md), [Population acceptance](native-qa/POPULATION_ACCEPTANCE.md) | Candidate CSV, generated roots, terrain/collider observations, native probe reports | NOT RUN |
| Geometry / frozen frame / roll / LOD | [QA index](native-qa/README.md), [Frozen frame](native-qa/FROZEN_FRAME_ACCEPTANCE.md), [Roll LOD](native-qa/ROLL_LOD_COMPATIBILITY_QA.md) | Mesh/texture/readback, camera/LOD, persistence, GPU observations | NOT RUN |
| Asset package | [Authoring package acceptance](native-qa/authoring-package-acceptance.md) | AssetDB and importer metadata, references, rollback/reinstall | NOT RUN |
| Routing | [RO01–RO21](native-qa/ROUTE_OPTIMIZATION_ACCEPTANCE.md) | Route preview, committed itinerary, raw trace and runtime snapshots | NOT RUN |
| Lane mapping | [LM01–LM10](../examples/installable/Traffic/LaneMappingSetup.md) | Independent per-case evidence, pristine V32 before/after, V31 refusal, Console | NOT RUN |
| Train | [Dynamic Train](../examples/installable/Train/DynamicTrainExample.md), [Train acceptance](native-qa/TRAIN_ACCEPTANCE.md) | Runtime continuity, orientation, cleanup, independent reports and budget | NOT RUN |
| Native performance | [Native profiling index](native-qa/README.md), [Proximity acceptance](PROXIMITY_NATIVE_ACCEPTANCE_VI.md) | Raw comparable runs, exact workload/device/clock and predeclared budgets | NOT RUN |

Danh mục là index có chủ đích, không thay thế từng case checklist hoặc tự xác nhận đã đối chiếu toàn bộ Unity runtime. Các manifest/review offline chỉ kiểm tra evidence được báo cáo; không chứng minh nguồn native hoặc cấp quyền release. Không trộn SHA trong một acceptance pack, trừ phép so sánh baseline/candidate được reviewer hỗ trợ. Giữ cả kết quả fail/block và lý do; không tạo dữ liệu giả.

### Thứ tự đề xuất sau Q1d

1. Smoke N01–N10 trên preview chính xác (đặc biệt Console warning và lifecycle).
2. LM01–LM10 với cả script demo và fixture V32; thu evidence bằng reviewer đã có.
3. Các nhóm Undo/Redo, Prefab, AssetDB/serialization, geometry/GPU/physics và native benchmarks theo ma trận trên.
4. Đối chiếu scope với chủ project: exact rotating collision, animated/skinned footprints, multiplayer authority và parity mở rộng vẫn là feature chưa cam kết. Các feature đã có nhưng giới hạn (ví dụ continuous plan/readback proof, texture/terrain import) không được diễn giải thành parity toàn phần.
5. Chỉ chốt version, tag và Release sau khi chủ project yêu cầu; mọi preview hiện tại giữ manifest version và không publish Release.

API Lane Mapping, cache và lifecycle: [Network guide](SPLINE_NETWORK_V2_VI.md#lane-mapping--hướng-dẫn-api-hợp-nhất-phase-510--q1).

Q2a: Q1d CI 49208052130 PASS. Existing opt-in rotating proximity uses an axis-aware interval displacement bound, with full-orbit numerical padding and existing fail-closed budget handling. No schema change, default unchanged. Regression added for axial offset, multi-turn/oblique motion, subnormal angular velocity and acceleration reversal. New CI pending, native NOT RUN; exact rotating primitive-pair collision and native performance remain open.

Q2b: frozen Q1d solver and independent forward WORLD quaternion/distance oracle (144 seeded 3D + nine targeted cases), same caps, witness/prefix validation and deterministic axial operation-count gates. CI regression emits per-case JSON in builds/rotating-proximity-q2-profile.json; sampled checks cannot certify no missed continuous contact. Q2a CI 49216142411 still running at review, new CI pending. No production code or schema change; native NOT RUN.

Q2c: Q2b CI 49216990335 PASS. New engine-independent two-moving-primitive contract and conservative shared-fraction sweep, static translation parity, detached pose samples, summed angular chord padding and bounded pivot-sphere fallback. Tests cover all ordered primitive pairs for translation plus moving sphere oracle. No registry/runtime activation, no exact collision witness or native acceptance. New CI pending.

Q2d: rotating OBB pair fixed-axis directional projection exclusion before existing Q2c fallback, no serialized/API changes. Tests include axial root exclusion versus the reconstructed Q2c root and independent 3D corner-projection SAT sampling. Q2c CI 49219855054 still running at review; new CI pending. Native NOT RUN; no exact TOI or performance guarantee.

Q2e: Q2c CI 49219855054 PASS. Q2d CI 49220341059 failed old fallback-count expectation after successful directional exclusion; corrected fixture uses unspecialized box/sphere, retaining fallback assertions. Add capsule endpoint projection exclusion and shared angular projection helper; independent 3D segment-distance oracle. New CI pending; native NOT RUN, no runtime integration or schema change.

Q2f: mixed rotating OBB/capsule directional interval exclusion, shared support/spine projection helpers and canonical reverse-order travel. Independent segment/AABB distance oracle, 144 seeded cases in both orders. Q2e CI 49234423128 regression in progress at review; new CI pending. Native NOT RUN; next staged explicit registry admission rather than automatic prediction of unknown simultaneous motion.

Q2g1: Q2e/Q2f full CI PASS. New indexed explicit moving query and per-owner motion publication with geometry invalidation, separate broadphase maximum and query-local budget. All applicable models must share a caller-coordinated horizon; unmodeled obstacles static. No automatic SplineAnimate integration or simultaneous commit authority. New CI pending, native NOT RUN.

Q2g2: explicit moving queries share existing frame rigid interval budget, with reservation/refund and fail-closed denial; moving telemetry and rolling profile. Q2g1 CI 49237594261 still running at review; new CI pending. No automatic horizon publication, native authority or total CPU cap. Native NOT RUN.

Q2g3: Q2g1 and Q2g2 full CI PASS. Exclusive explicit horizon lifecycle with declared roster, complete seal, static/motion revision checks, scoped shared budget and cleanup. Missing/unsealed/stale queries hold zero, no invented obstacle. Independent partial admissions cannot authorize combined motion; runtime commit protocol remains open. New CI pending, native NOT RUN.

Q2g4a: Q2g3 full CI PASS. Read-only SplineAnimate proposal adapter with immutable two-phase motion model, strict registered geometry match and revision/witness checks. Existing runtime authority unchanged. No coordinated admission/commit, no native certificate, new CI pending. Native NOT RUN.

Q2g4b: Q2g4a full CI PASS. Detached bounded geometry snapshot and common two-phase shadow admission, remaining frame caps carried across phases, combined allowance and stale witness checks. SplineAnimate group diagnostic only, no real pose or registry mutation. New CI pending; native NOT RUN. Coordinated commit and sequential-write safety remain open.

Q2g4c1: Q2g4b full CI PASS. Owner-major sequential shadow preflight after common-phase admission, with remaining shared budget, maximum group gap, exact requested order and revision checks. No live commit; sequential model not native certification. New CI pending. Next guarded commit/readback protocol; native NOT RUN.
