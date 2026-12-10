# Cocos Splines V2 — Phase 3.8c2b2b2: Explicit Shared Occupancy

## Mục đích

Khi có nhiều `SplineObjectController` trong **cùng một Scene**, có thể cho controller phía sau **tránh các prefab đã được controller phía trước spawn**. Tính năng mới **Avoid Peer Population** là opt-in và không tự quét Scene, không thay đổi mesh, spline, prefab asset hay instance thuộc controller khác.

Điểm va chạm được so theo **World position + bounding sphere radius của từng controller**, không phải Physics overlap/collider thực. `Shared Occupancy Radius` là bán kính bảo thủ **được công bố** của mọi instance do controller đó tạo và vẫn tồn tại khi Save/Reopen. Controller đang spawn có thể dùng bán kính từ Auto Prefab Footprint nếu chế độ tính tự động này đang hoạt động với Obstacle Avoidance; ngoài ra dùng bán kính Shared Occupancy Radius. Luôn chọn bán kính lớn hơn trong hai loại khi cả hai có mặt.

## Cấu hình

1. Tạo hai hoặc nhiều SplineObjectController và gán Spline, Prefabs, Count/Distance.
2. Controller A có `Occupancy Priority = 0` và `Shared Occupancy Radius` thích hợp (ví dụ 1.2). **Spawn/Respawn A trước**, để có Node Generated.
3. Controller B có `Occupancy Priority = 1`, `Shared Occupancy Radius` của chính B (ví dụ 0.8), bật **Avoid Peer Population**, kéo **Node đang chứa SplineObjectController A** vào danh sách `Occupancy Peer Nodes`.
4. Có thể đặt `Peer Occupancy Clearance` (ví dụ 0.5) để nới khoảng hở ngoài tổng bán kính.
5. **Respawn B**. Candidate B chỉ được nhận nếu khoảng cách hai tâm **lớn hơn** `radius(B) + radius(A) + clearance(B)`. Chạm biên cũng tính là chồng lấn.
6. Với A, B, C: đặt priority tăng dần, ví dụ A=0, B=1, C=2. Để C tránh cả A và B, gán cả A/B vào Peer Nodes và Spawn theo thứ tự.

## Ownership / thứ tự

- **Có hướng và explicit**: B đọc A; A không đọc/khởi tạo/xóa B. Mỗi reference phải có **Priority thấp hơn rõ ràng**, không chấp nhận bằng nhau hoặc cao hơn. Quy tắc này ngăn vòng phụ thuộc A→B→A.
- **Không tự Respawn peer.** Nếu chưa có `spawnedRoot`, peer đã unload, không cùng Scene, disabled, bị trùng reference hoặc priority không phù hợp, thao tác bị từ chối **trước khi clear** instance của controller đang triển khai.
- Peer phải được spawn trước. Root rỗng sau khi được spawn là hợp lệ nếu dữ liệu rõ ràng có Node Generated; không có root sẽ được coi là chưa sẵn sàng.
- Chỉ đọc **children trực tiếp của `peer.spawnedRoot`**, kể cả sau khi Save/Reopen. Không sử dụng danh sách instance runtime không được serialize. Những child bổ sung thủ công vào Generated Root cũng được tính là vùng chiếm chỗ.
- Danh sách peer tối đa **16 controller**, tổng cộng tối đa **32.768 occupant**, 2.048 candidate/controller. Vị trí và radius finite trong ±10⁷ World units, Shared Radius tối đa 100, clearance tối đa 10.000.
- `Rebuild On Change` của B theo dõi Node UUID, World Position và radius/priority của các peer khi bật Avoid Peer Population. Khi tắt, thay đổi peer không tạo invalidation cho B.
- Peer positions được snapshot trong một lượt synchronous trước khi thực thi lọc, tránh phụ thuộc việc hệ thống Physics cập nhật sau đó. Không có giao dịch toàn Scene giữa nhiều controller; cần Spawn các controller theo thứ tự mong muốn.

## Pipeline

Spline placement + seed jitter → Surface/Terrain Conform (nếu bật) → Obstacle Collider AABB/OBB/Capsule/Mesh (nếu bật) → **Shared Occupancy** → Density/Exclusion/Min World Spacing → Instantiate.

- Candidate bị peer lọc không chiếm khoảng cách trong Min World Spacing.
- Bộ lọc dùng spatial hash 3D, giữ **index gốc**, prefab variant và jitter ổn định; không dùng `Math.random`.
- Tất cả peer validation + kiểm tra candidate xảy ra **trước `clear()`**. Nếu cấu hình sai, các object đã spawn trước đây vẫn được giữ nguyên. Lỗi Engine khi `instantiate` sau clear không được rollback hoàn toàn.
- Khi `Avoid Peer Population=false`, logic spawn cũ chạy như trước và không tham chiếu danh sách Peer Nodes.

## Giới hạn

- Đây là bán kính **cấu hình thủ công cho published instances**. Hãy đặt đủ lớn cho prefab có mesh dài, cây hoặc cấu trúc bất đối xứng. Nếu để 0, chỉ những tâm trùng nhau hoặc nằm trong bán kính còn lại mới bị loại. Auto footprint của controller *đang spawn* được dùng khi đã bật trong pipeline chính xác; auto footprint của peer **không được suy ra** từ các child sau khi Save/Reopen.
- Không tự quét Scene hoặc tự động batch khi Enable; API runtime explicit bên dưới hỗ trợ điều phối có chủ đích. Không làm collision giữa các spawned instances của chính B (dùng Min World Spacing), không hỗ trợ Physics OBB của từng prefab và không kiểm tra hàng rào giữa nhiều Scene.
- Các controller có cùng Priority không được reference nhau. Không tự động định nghĩa winner bằng thứ tự Hierarchy hoặc thời điểm thao tác.

## Checklist Cocos Creator 3.8.8

- [ ] Hai ObjectController khác Node cùng Scene; A=0, B=1. Spawn A rồi B, xác nhận không có tâm B nào cách A ≤ tổng radius + clearance.
- [ ] A có Radius=1, B Radius=0.5, Clearance=0.5; thử candidate đúng khoảng cách 2.0 → bị loại, >2.0 → được giữ.
- [ ] Thử đổi Priority ngang nhau, chọn chính B, chọn trùng A, chuyển A sang Scene khác, chưa Spawn A: B phải báo lỗi và giữ instance cũ.
- [ ] Move child trong A Generated Root, bật B Rebuild On Change ở Play: B phải cập nhật khi peer thay đổi vị trí.
- [ ] Save/Reopen Scene với A Generated Nodes đã lưu; Respawn B không cần metadata runtime của A.
- [ ] Test B + Density + Min World Spacing + MeshCollider BVH + Surface Conform. Candidate bị peer chặn không chiếm slot spacing.
- [ ] Với 3 controllers có priorities 0,1,2, Spawn lần lượt, Undo/Redo và Prefab overrides không làm peer ownership bị sai.
- [ ] Tắt Avoid Peer Population: B trả về placement legacy, không đọc peer refs.
- [ ] Test performance với 2.048 ứng viên và 16 peers (≤32.768 object), đặc biệt tránh chi phí Rebuild On Change liên tục.

**Chỉ đẩy lên nhánh `v2`; không tag/release khi chưa yêu cầu chốt. Native Cocos 3.8.8 smoke test vẫn cần thực hiện.**

## Explicit runtime batch (Phase 3.8c2b2b3a)

```ts
// Tắt Spawn On Start cho các controller do script quản lý.
// Gọi từ start() khi các Node đã active, không gọi trong onLoad().
const report = SplineObjectController.respawnBatch([controllerC, controllerA, controllerB]);
if (report.failed) console.warn(report.error);
```

- Danh sách explicit 1–64 controller active trong cùng Scene, mỗi Node một controller; sort theo Occupancy Priority tăng dần, bằng priority giữ thứ tự input. Peer vẫn phải có priority thấp hơn nghiêm ngặt. Không mở rộng danh sách qua peer refs.
- Validate toàn bộ topology và external peer roots trước khi gọi respawn đầu tiên; lỗi preflight throw. Peer trong batch được đọc sau khi respawn, không dùng population cũ. External peer không được respawn; phải có generated root hợp lệ. Graph mode vẫn không consume shared occupancy; có thể làm publisher cho controller thường.
- Kết quả gồm completed (controller và count), failed, error, skipped. Nếu có lỗi trong lúc chạy, dừng ngay, không chạy controller sau; không rollback controller đã thành công hoặc side effects trong prefab lifecycle. Không hứa atomicity cho controller legacy khi instantiate lỗi. Nếu một publisher không có input hợp lệ và không có generated root, consumer sẽ fail theo contract hiện có.
- Không gọi batch lồng nhau. Nếu callback đổi topology của controller chưa chạy, batch dừng khi đến controller đó. Không thay đổi Spawn On Start/Rebuild On Change và không cung cấp native Editor Undo; API chỉ dùng runtime/Play.
- Native acceptance: tắt Spawn On Start cho A/B/C, dùng input đảo thứ tự, so sánh kết quả với manual A→B→C; test external peer, invalid dependency, failure report và lifecycle callback. NOT RUN trên Creator 3.8.8.

## Population Batch Controller (Phase 3.8c2b2b3b)

Add Component → Splines → Spline Population Batch Controller. Native Inspector exposes Controllers (component references, 1–64) and Run On Start (default off). Assign active Object Controllers in the same Scene, set their priority/peer references and **disable each member's Spawn On Start before Play**. Enable Run On Start to execute once in start(), after onEnable; disable Rebuild On Change as well if you want only explicit batch runs. The component never edits those flags automatically. A member with Spawn On Start enabled is rejected for automatic startup (its earlier onEnable may already have spawned). Manual Runtime `runBatch()` is independent of that startup flag. Inspect `state`, `lastError`, and `lastReport` from code. Invalid preflight returns null; partial execution returns a failure report. Reports contain copied arrays, not copied controller instances. Disabling/removing the batch component never clears member-owned instances. No automatic discovery, continuous scheduling, cross-batch exclusive ownership, native Editor Respawn button or Undo transaction. See installed Population/BatchControllerSetup.md for a reproduction recipe. Native acceptance NOT RUN.

## Read-only batch plan preview (Phase 3.8c2b2b3c1)

Call `SplineObjectController.previewBatch([c,b,a])` or `batch.previewBatch()` to inspect execution order before running. Each row returns the controller, original input index, priority, ordinary/graph mode, internal/external peer lists, current external occupant count, Spawn On Start and Rebuild On Change flags. The component defaults to checking startup conflicts if Run On Start is enabled; pass false to preview a manual run. Invalid topology throws; the same preflight is used for execution, including finite external occupant validation. Preview never generates nodes, reads stale internal populations, evaluates candidate placements or alters the component's execution state/report. It is a topology plan, not a guarantee of placement success or predicted instance counts. Runtime failures remain available via lastError/lastReport, with no automatic runtime warning output. The preview API is callable in Editor and Play; no custom Inspector button or native Undo is included. Native acceptance pending.

## Simulated placement preview (Phase 3.8c2b2b3c2)

Call `SplineObjectController.previewBatchPlacement([c,b,a])` or `batch.previewBatchPlacement()`. This reuses topology preflight and ordinary placement/Population Graph evaluation; external peer positions are captured by preflight and internal peers are replaced with virtual snapshots of accepted centers. Each row includes exact diagnostic totals for that simulation, accepted original indexes, internal/external occupant counts and whether a valid generated root is expected to be published. Published radius is the controller's manual Shared Occupancy Radius (same as runtime, not diagnostic candidate radius). Report totals sum only completed rows. Topology errors throw; per-controller planning failure returns completed, failed, error, skipped and partial totals. An empty ordinary non-pooled publisher without an existing root cannot satisfy a dependent peer; a valid existing root, graph output or runtime pool can publish an empty root. Pool settings are interpreted as Play-mode settings even when inspecting from Editor.

No instantiate, clear, pool acquisition, execution-state/report update or serialized change. The simulation assumes static transforms, explicit Physics targets, assets and configuration; it does not simulate lifecycle callbacks, generated collider changes, prefab failures, Scene hierarchy changes caused by spawn, or native Undo. Actual runtime counts may differ under such changes. The preview is an API, not a custom Inspector panel. Native acceptance remains NOT RUN.

## Batch Diagnostics Inspector (Phase 3.8c2b2b3c3)

Select one active Node with exactly one SplinePopulationBatchController. Configure Controllers and Run On Start using the native property widgets. Click Analyze Batch to query a read-only placement simulation: totals, ordered members, rejection reasons, up to three accepted/rejected indexes, internal/external peer names and counts, expected generated root and partial failure/skipped members. Snapshot results are not live; analyze again after scene or peer changes. Selection changes, local configuration changes and closed panels invalidate pending responses. No spawn, set-property, snapshot or Undo is performed by analysis. The IPC contains bounded plain data, not native component references or the full candidate list. Native acceptance pending.

## Editor batch ownership transaction (Phase 3.8c2b2b3d1)

The internal `respawnEditorBatch()` API is Edit-mode only. It plans all members against virtual occupancy, stages all new children inactive, validates hierarchy ownership, detaches old children only after staging succeeds, then publishes new children and retires the old ones. Failed staging/publication attempts restore original children in original order (unless a native callback destroys or mutates them irreversibly; rollback failures are surfaced). Existing generated roots and transforms are retained; fresh members publish empty roots even when no candidates pass. Shared, nested or mismatched root parents and explicit input references inside generated roots are rejected. The transaction does not use the runtime pool or runOnStart. Graph and ordinary placement reuse their existing configuration logic. Cleanup errors after irreversible retirement are returned separately. This is not a native Undo transaction; do not expose the internal API as a user-facing editor action until the snapshot bridge is implemented. Arbitrary prefab callbacks and external side effects are outside the ownership guarantee. Native Creator acceptance NOT RUN.

## Respawn Batch Inspector (Phase 3.8c2b2b3d2)

Select exactly one Batch Controller Node and click Respawn Batch…; confirm the native dialog. The synchronous Edit-mode transaction recomputes current placement plans and stages the complete batch. After publication the main process requests one native Scene snapshot, following the existing single-controller workflow. Cancel/preflight failure requests no snapshot. A rejected snapshot is explicitly reported as committed Scene changes with history failure, not rolled back. An unknown transport/rollback outcome is reported separately; inspect the hierarchy before retrying. Analyze Batch remains read-only. Native Undo/Redo and prefab override behavior are NOT RUN; see native QA checklist. The action is not a guarantee of one Undo entry on every Creator version.

## Published per-instance footprints (Phase 3.8c2b2b3e1)

Enable Publish Prefab Footprints on a publisher and respawn. The existing static prefab geometry estimator measures a conservative sphere about each prefab origin, including authored hierarchy scales, placement modifier/jitter or graph scale, and parent transform stretch. The published radius is max(planned radius, Shared Occupancy Radius). Two hidden serialized arrays (Node references and CCFloat radii) retain per-instance planned values without depending on child order or names. Untracked/manual children and pre-existing scenes use manual radius; disabling publication ignores metadata. A malformed active snapshot is rejected before consuming peer placement. Ordinary and Graph publishers, pooling, runtime batch simulation and Editor ownership transaction use the same planned radii. Graph mode consumes peer occupancy only when a Shared Occupancy node is present (Phase 4.8f3d1). Geometry without readable supported bounds or out-of-range footprints requires manual mode. Snapshot radii are spawn-time estimates, not live collider bounds; respawn after editing instance scale/geometry or parent transforms. Native Save/Reopen and Undo/Redo remain NOT RUN.

## Population Graph Shared Occupancy (Phase 4.8f3d1)

In Visual Population Graph, insert Shared Occupancy after position/surface transforms and before density/spacing if peer-rejected candidates should not reserve spacing. Assign Occupancy Peer Nodes and strictly greater Occupancy Priority on the graph controller. The node's presence opts in independently of the ordinary Avoid Peer Population toggle. It consumes the same explicit lower-priority peer snapshots, including published per-instance footprints; its `footprintRadius` and `clearance` are explicit World-unit values (not automatically scaled by the graph or selected prefab). The existing component radius/clearance fields must remain valid but are not the graph node's query parameters. Example node: `{"id":"peers","type":"sharedOccupancy","input":"distribution","clearance":0.5,"footprintRadius":0.5}`. Connect the downstream prefab/filter input to `peers`. Multiple filters use the same snapshot. Batch topology derives dependencies from the graph, and virtual snapshots replace internal live populations. No implicit Scene search, no self-occupancy, no native acceptance claim. A filter only checks the positions at its stage; later transforms may change the final separation.

### Automatic Graph Candidate Footprint (Phase 4.8f3d2)

Enable `autoFootprint` on Shared Occupancy. The filter uses the same weighted prefab slot and original candidate index as downstream Weighted Prefab; radius is max(manual footprintRadius, inferred prefab sphere × cumulative graph scale × parent stretch). All selectable prefab slots must have supported readable bounds; zero-weight slots are skipped. Place automatic Shared Occupancy after all Scale, Offset and Surface nodes (compiler and visual editor reject later ones). Cache keys include downstream weights/seed and actual numeric footprint inputs, not only peer revision. Diagnostic markers carry the maximum queried radius for that candidate. No live geometry or exact collider intersection; native acceptance pending. Publication remains independently controlled by Publish Prefab Footprints.

### Installable presets (Phase 4.8f3d3a)

Use Install Examples to add `SharedOccupancyPopulationGraph.json`, `AutoFootprintPopulationGraph.json` and `SharedOccupancyGraphSetup.md`. The fixed 10-unit fixture keeps B indexes [2,3] against A's endpoint centers. Automatic preset uses two prefab slots, random scale and weighted selection. Offline tests compare the shipped preset with an independent unfiltered placement baseline. Native acceptance G01–G09 is defined in docs/native-qa/README.md; not executed yet.

### Batch member diagnostics — Phase 3.8c2b2b3f

Analyze Batch now reports accepted counts grouped by original authored Prefab slot **per controller**, including sparse/null slots and deterministic weighted selection. Graph members also show the candidate-flow stage counts and rejected examples already calculated during the same virtual-occupancy preflight. Internal peers still use simulated new populations, not stale children. No second placement pass, no spawn, no Undo entry, no aggregate of unrelated slot numbers. Scene IPC validates and copies bounded stage/variant data; Inspector independently checks totals. Native Creator acceptance pending.

### Batch evidence export — Phase 3.8c2b2b3g

Analyze Batch → Select Batch Evidence JSON selects the detached report from the same single read-only preflight. Copy into a local JSON file. Includes declared package version, preview SHA (null if unavailable), UTC capture time, complete/partial status, per-member summary, all accepted candidate indexes, local prefab-slot histogram, graph stages, peer counts and failure/skipped identities. No rejected full trace, positions, prefab asset identities or native attestation. Maximum 64 controllers × 2048 candidates; serialized JSON capped at 8 MiB. Evidence clears on reanalysis, selection change, close or committed/uncertain Respawn. Compare two captures for the same batch UUID with `node docs/native-qa/compare-population-batch.cjs before.json after.json`. Exit 0 observed match, 1 observed differences/partial, 2 invalid. Partial comparisons do not produce aggregate deltas. Raw file hashes are included; a match does not establish input equivalence. No Scene mutation or Undo entry.
