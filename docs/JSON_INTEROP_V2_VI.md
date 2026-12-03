# Cocos Splines V2 — JSON Geometry Round-trip (Preview)

## Mục tiêu

Đây là định dạng JSON **riêng của Cocos Splines**, không phải JSON của Unity. Dùng để sao chép hoặc trao đổi dữ liệu hình học spline giữa các project Cocos Creator. Giao diện: **SplineContainer Inspector → Cocos Splines JSON · Round-trip (V1)**.

- **Export selected Spline JSON**: chỉ đọc. Lấy cubic Bézier đã resolve từ `getNaturalResolvedKnots()`, không đổi Scene, không snapshot. Text được chọn sẵn để copy.
- **Import JSON as new Spline**: xác thực JSON trước khi tạo Node; luôn tạo một **spline sibling mới**. Không xoá hay thay đổi spline gốc hoặc Prefab instance.
- Giữ `dimension` (3D=0, XY2D=1, XZ2D=2), `closed`, `reversed`, `samplesPerCurve`, root **local position/rotation/scale**, đường cong và continuity Bézier.
- Khi import trong **cùng parent**, root local transform tạo cùng World placement. Khi import dưới **parent khác**, local transform được áp dụng tương đối parent đó (World transform có thể khác).

## Format V1

```json
{
  "format": "cocos-splines/geometry",
  "version": 1,
  "space": "container-local",
  "dimension": 0,
  "closed": false,
  "reversed": false,
  "samplesPerCurve": 32,
  "localTransform": {
    "position": [0, 0, 0],
    "rotation": [0, 0, 0, 1],
    "scale": [1, 1, 1]
  },
  "knots": [
    {
      "position": [0, 0, 0],
      "tangentIn": [-1, 0, 0],
      "tangentOut": [1, 0, 0]
    },
    {
      "position": [4, 0, 0],
      "tangentIn": [-1, 0, 0],
      "tangentOut": [1, 0, 0]
    }
  ]
}
```

Cubic giữa Knot A và B: `P0 = A.position`, `P1 = A.position + A.tangentOut`, `P2 = B.position + B.tangentIn`, `P3 = B.position`. Đóng spline có thêm cubic giữa Knot cuối và đầu. Import tạo Knot `Broken` với `tangentsInKnotSpace=false`; không có sai số từ phép làm tròn nếu JSON chứa số float hợp lệ.

## Cố ý KHÔNG round-trip

- Knot gốc dạng `AutoSmooth`/`Linear`/`Mirrored`/`Continuous`, góc xoay riêng Knot hoặc child tangent handles. Được **bake thành Bézier Broken** và hình dạng được giữ; workflow authoring / điều kiện tangents động khác biệt.
- Components đi kèm như Road, Extrude, TrafficController, prefab instances, triggers, Junction links và mọi reference Node/UUID. Chỉ geometry + root transform.
- Chỉ lưu **local** geometry, không lưu transform của tổ tiên và không tham chiếu asset nguồn.
- Không dùng JSON parser V1 này cho **Import Unity Splines JSON** cũ; nút Legacy/Unity Import trong Inspector vẫn hoạt động theo workflow cũ.

## Giới hạn / bảo vệ dữ liệu

- Đúng `format`, `version=1`, `space=container-local`; 2–256 Knot, <= 200.000 ký tự, giá trị hữu hạn trong ±10⁷.
- `samplesPerCurve` 4–256; quaternion local có độ dài gần bằng 1; mỗi Knot ở 2D phải nằm trên local plane tương ứng.
- Import lỗi trước snapshot cố dọn sạch root vừa tạo bằng Editor Scene message; nếu IPC trả về lỗi không rõ trạng thái, cần kiểm tra Scene thủ công.
- Undo/Redo trong Cocos Creator 3.8.8, nested Prefab overrides, Scene save/reopen, native Gizmos vẫn **chưa được chứng nhận** qua test mock.

## Checklist Cocos Creator 3.8.8

- [ ] Export 3D spline có parent xoay/scale không đồng đều; import sibling cùng parent, so sánh Knot points/handles trong World.
- [ ] Thử XY2D, XZ2D; Closed/Reversed, 2–256 Knot, spline AutoSmooth; so sánh các mẫu cubic ở `t=0,0.25,0.5,0.75,1`.
- [ ] Một Undo phải gỡ spline mới; Redo khôi phục; Save & Reopen Scene duy trì đủ Knot và transform.
- [ ] Thử import cạnh Nested Prefab; Prefab source và override không bị thay đổi.
- [ ] JSON phiên bản 2, sai plane, NaN/out-of-range hoặc rỗng phải trả lỗi trước khi tạo Node.
- [ ] Kiểm tra log và Scene nếu import gặp IPC failure hoặc snapshot rejection; rollback chỉ là best effort.

**Chỉ branch v2 preview, không tag, không release.**


## Phase 3.7b1 — Rich Spline Authoring JSON (V1, opt-in)

Dùng **SplineContainer > Spline Authoring JSON (V1)**. Schema riêng `cocos-splines/authoring`, version 1, container-local; Geometry JSON v1 và Unity import không thay đổi. Lưu root/Knot local position/quaternion/scale, dimension/closed/reversed/samplesPerCurve, raw tangentIn/Out, tangent mode 0–4, tension, tangentsInKnotSpace, editTangentHandles, direct child handle local transform (null nếu không có), và natural resolved cubic witness. Import tạo sibling mới, Knot và handle mới, chỉ gán references đến Node mới tạo. Không lưu source UUID, tên Node, Prefab link/overrides, unrelated child Nodes, arbitrary components, gizmo color hoặc Junction/renderer data. Disabled/duplicate Knot, invalid/shared/non-direct handle references bị từ chối. Strict field allowlist, 2–256 Knots, 200 KB, finite bounds, quaternion và resolved plane validation. Authored values có thể nằm ngoài 2D plane vì runtime resolve projection; witness phải đúng plane. Sau tạo, đọc lại authoring và resolved geometry; compare metadata, numeric tolerance (absolute 2e-6 + relative 2e-7), equivalent quaternion signs. Sai thì best-effort remove root, không snapshot; thành công một snapshot. Native Creator 3.8.8 readback, handle serialization, Prefab, Undo/Redo chưa nghiệm thu. Native checklist: 5 tangent modes, rotated Knot with one/both handles, reversed/closed, XY/XZ, save/reopen, Undo/Redo, original Prefab unchanged. Do not use for full hierarchy backup.


## Phase 3.7b2 — Spline Authoring Group JSON (V1)

Schema riêng `cocos-splines/authoring-group`, version 1, parent-local. Chọn một group Node hoặc nhiều Node cùng parent; export theo sibling order, giữ tên, local TRS, hierarchy có spline (kể cả spline chứa group/spline con ngoài Knot subtree), và toàn bộ authoring v1 cho từng spline. Node không chứa spline, Knot/handle subtree ngoài dữ liệu authoring, components khác, UUID và Prefab links không được copy. Mọi selected root phải chứa spline; không hỗ trợ selection khác parent. Inspector Spline Authoring Group JSON có import/export text; Extension > Cocos Splines > Export Selected Spline Authoring Group JSON lưu file mới (không overwrite, recheck selection/project/model sau dialog). Import tạo wrapper identity `Imported Authoring Group`, restore các root theo thứ tự, đọc lại toàn bộ group và resolved witness, kiểm tra wrapper identity/direct child order, một snapshot; lỗi rollback wrapper best effort. Cùng parent giữ relative transforms; khác parent đổi World placement. Giới hạn 32 splines, 256 Knot tổng, 128 hierarchy nodes, depth 16, 200k characters; scan source tối đa 4096 nodes/depth64. Schema không phải backup hierarchy đầy đủ. Native acceptance pending.


## Phase 3.7b3 — Portable Component Configuration (Group V2, opt-in)

Checkbox **Include portable scalar component settings (V2)** trong Authoring Group JSON Inspector, mặc định tắt (V1 giữ nguyên, menu file export vẫn V1). V2 thêm components allowlist trên spline root hoặc direct child (kể cả child chỉ chứa component), giữ enabled và scalar settings của LengthMonitor, Modifiers, Noise, SpeedProfile; bounded <=4/node, <=128 tổng. Chỉ implicit spline links (null), empty event/key/layer/zone arrays; explicit references hoặc nonempty arrays của component được hỗ trợ gây lỗi export, không mất âm thầm. Các component khác vẫn không được copy. Không copy node active state, source UUID, callbacks, asset references, scripts tùy ý, Prefab metadata. Validate strict schema/ranges, preflight component scripts, create via native Editor IPC, locate exact component dump index, write allowlisted fields only; verify full V2 readback including enabled/settings before one snapshot. Disabled component import requires native enabled dump property; otherwise rollback. Native Creator 3.8.8 acceptance pending. Next: typed key/layer payloads and internal reference remapping.


## Phase 3.7b4a — Typed Component Arrays (Group V3)

Inspector Export schema selector V1/V2/V3 (default V1). V3 extends the V2 allowlist with explicit `arrays` on each component record: Modifiers keys (<=128; progress, offset/scale Vec3, width/speed/roll), Noise layers (<=16; enabled, frequency, octaves, persistence, phase, seed, amplitude Vec3, fadeEnds), SpeedProfile keys (<=128; progress/multiplier) and zones (<=64; start/end/maxMultiplier). LengthMonitor arrays remain empty; event handlers and explicit spline refs still rejected. Preserve record order including duplicate Modifier progress; reject duplicate SpeedProfile progress/equal zone endpoints. Wrapped zones require closed spline at runtime. Max 1024 typed records per group, existing 200k char limit. V3 validates raw arrays and scalar fields; captures only registered typed instances, reconstructs using cc.js.getClassByName fixed class names and cc.Vec3, not arbitrary JSON objects. Scene helper is restricted to descendant of new named authoring wrapper with an empty target array; all records prepared before assigning, readback checks arrays/integers/booleans/float tolerance before final snapshot; failure rolls back wrapper. This is a direct typed Scene assignment on newly created components, not native per-field array IPC; Creator 3.8.8 save/reopen and undo persistence remain unverified. V1/V2 schemas and file menu V1 remain unchanged. Native acceptance pending.

## Phase 3.7b4b — Internal spline bindings (Group V4, opt-in)

V4 thêm `splineIndex` (null hoặc chỉ số SplineContainer theo thứ tự duyệt preorder của cây JSON) cho bốn component portable hiện có. Không lưu UUID/tên làm khóa. Giữ implicit null; hỗ trợ self, forward/backward references giữa các spline trong nhóm. Reference ngoài nhóm, index sai, target disabled/duplicate bị từ chối. Import dựng đủ hierarchy và typed arrays trước khi gắn binding vào component mới trong cùng wrapper; kiểm tra toàn bộ group readback và rollback wrapper nếu lỗi. V1–V3 không đổi, file menu vẫn V1. Chưa hỗ trợ Junction, arbitrary references, Prefab migration hoặc native Creator 3.8.8 save/reopen/Undo/Redo certification. Direct typed Scene assignment tương tự V3.

## Phase 3.7b4c — Portable Event Authoring (Group V5, opt-in)

V5 adds SplineTrigger (position mode, progress/distance, direction, workOnce, oncePerFollower) and SplineEventTrack (showGizmos, marker size, ordered typed marker array up to 256). Marker IDs are nonempty/unique (max 128 chars); preserves enabled, position mode, progress/distance, direction, repeat and start/loop/junction entry flags. Component/marker EventHandler arrays must be empty: reject rather than silently discard; runtime callbacks/history are never transferred. Explicit spline references use V4 internal indices; implicit null remains null. Existing direct spline-root/child restriction, total 128 components/1024 typed records/200k chars retained; V5 permits up to six portable components per node. V1–V4 continue omitting these two component classes. Native save/reopen/Undo/Redo and gameplay verification pending. No Junction network or arbitrary Node/asset references. File export menu remains V1.

## Phase 3.7b4d — Portable Junction Network (Group V6, opt-in)

V6 adds `SplineJunction` to the portable catalog. Each ordered `connections` array contains 2–64 typed links, with an explicit internal `splineIndex`, positionMode/progress/distance, exitDirection, maxFollowers and trafficSignal. Link order (including multiple links to the same spline) is preserved. Junction-only sibling/group nodes may be included anywhere in the selected hierarchy outside Knot/handle subtrees; other portable components retain their prior scope. Null/external/disabled targets, malformed fields, nonempty onReach/onSwitch EventHandlers and incomplete junctions are rejected before writes. Import creates the complete tree first, then reconstructs registered SplineJunctionLink instances with references to new SplineContainers inside the same wrapper. Whole-group readback checks every link and rollback removes the wrapper on failure. No geometry alignment, TrafficController configuration, runtime queues/history, prefab migration or arbitrary asset references. Bounds remain 32 splines, 128 hierarchy nodes/components, 1024 total typed records and 200k chars; V6 allows seven portable types per node. V1–V5 unchanged; native Creator 3.8.8 acceptance pending.

## Phase 3.7b4e — Portable Traffic Configuration (Group V7, opt-in)

V7 preserves SplineTrafficController settings, typed phases (1–32), ordered greenExits, conflicts and manual per-exit World half widths, with explicit preorder junctionIndex or implicit same-node Junction (null). Controller-only hierarchy nodes supported. Validate target link indices, conflicting Greens, unique phase exit indices, timing, adaptive bounds, manual widths and exclusive enabled ownership before Scene writes. Reconstruct registered phase/conflict classes and defensive array copies, defer explicit Junction binding until V6 links restored; whole-group parity then single snapshot, rollback on failure. Road source references/automatic Road widths rejected; no runtime clock, queues, leases, occupancy, callbacks or Prefab migration. Bounds: 64 exits, 1024 total typed/width records per group, 128 components, 200k chars, eight portable types per node. V1–V6 unchanged. Native Cocos Creator 3.8.8 acceptance pending. Editor validation mirrors runtime compiler rules; not a native traffic simulation.

## Phase 3.7b4f — Portable Road / Extrude (Group V8, opt-in)

V8 adds SplineRoad and SplineExtrude authored geometry/range/UV/gizmo settings, Road fallback RGBA and explicit internal spline/Modifier component references. Preserve scalar settings and enabled state; create component via native IPC (MeshRenderer dependency via requireComponent), restore references before readback and use existing post-commit preview refresh. Dedicated enabled MeshRenderer required, generated mesh/fallback material are transient; custom component or renderer materials, external mesh and competing known mesh generators rejected. No renderer lighting/render flags, asset serialization, automatic Traffic Road sources, or prefab migration. Road fallback material now updates color when already bound. Existing spline root/direct-child scope retained; implicit Extrude requires same-node spline, implicit Road requires same-node/direct-parent spline. V1–V7 unchanged. Native Creator 3.8.8 import, MeshRenderer creation, Color dump, generated mesh parity and Undo/Prefab acceptance pending.

## Phase 3.7b4g — Automatic Road Source Remapping (Group V9, opt-in)

V9 adds TrafficController `roadIndices`: ordered internal preorder SplineRoad indices, including repeated references, not UUIDs. Empty table allowed only when automatic diagnostics are not active; nonempty table must match all Junction exits with enabled Roads bound to the same spline, explicit or implicit same-node/direct-parent. Active automatic diagnostic uses runtime limit 32 links. Manual widths may be empty in automatic mode or retained as a complete inactive table. Nonempty null/partial/external Road tables rejected; older V1–V8 unchanged. Restore ordered actual Road components after spline/Junction/Modifier bindings, within import wrapper; validate identities and group readback before snapshot, rollback on failure. Does not certify sampled asphalt widths, native serialization, material portability or geometry diagnostic outcomes. Native QA pending.

## Phase 3.7b4h — Portable Geometry Graph (Group V10, opt-in)

V10 adds local SplineGeometryGraphRenderer V1/V2 graph text, explicit canvas layout, output selection/order, tangent/chunk settings and internal spline slots A/B/C. Reuse VisualModel graph and layout validation; validate required source slots and output permutations before Scene writes. Preserve explicit unused internal spline slot assignments too. Asset graph mode, imported meshes/materials/profile assets, conform collider dependencies, collider generation, camera LOD bindings and PBR restore history are rejected; no asset serialization. Existing dedicated MeshRenderer and root/direct-child rules apply. Native runtime graph evaluation/mesh parity, Creator dump serialization, Undo/Redo and Prefab acceptance pending. V1–V9 unchanged.

Enabled imported Geometry Graphs rebuild through a wrapper-scoped Scene action after all internal bindings and before readback/snapshot. Rebuild errors abort the transaction and remove its wrapper. Disabled graphs retain authoring only. No changes to global preview refresh behavior.

## Phase 3.7b4i — Portable Population Graph Template (Group V11, opt-in)

V11 adds local SplineObjectController Population Graph V1 templates with no Prefab assets or generated objects. Preserve graph text (including seeded distribution, density curves, exclusions, spatial/texture masks, prefab-slot weights), graph sampling, ordinary authored scalar/Vec3 settings and typed density/exclusion records, pool and gizmo settings. Internal spline A/B/C references remap; implicit A follows the actual direct-parent lookup. Graph mode required and Spawn On Start must be false. Reject Prefab refs, graph asset, explicit parent, Modifier/Noise, generated root and occupancy snapshot refs; reject external Scene filter nodes (surface/terrain/material/obstacle/shared occupancy) and enabled ordinary peer/obstacle/surface/weighted-prefab modes. No spawn/rebuild of population during import. Assign matching Prefab slots after import before preview/respawn/enable auto spawn. Template validation uses existing VisualModel parser, not runtime placement certification. V1–V10 unchanged. Native serialization and Prefab migration pending.

## Phase 3.7b4j1 — Portable Population Prefab Asset References (Group V12, opt-in)

V12 preserves existing Prefab assets by exact full lowercase UUID in ordered `prefabUuids` (0–128 slots, duplicate slots allowed). Graph weights must match nonempty slot count; empty templates still require Spawn On Start false. AssetDB preflight on export/import checks exact UUID and `cc.Prefab` before Scene creation. Scene restoration loads each unique UUID, verifies actual Prefab type, valid data and owner/wrapper identity across async loads, then assigns the complete ordered table to an empty new controller; no spawning in Edit Mode. Group readback checks slot UUID order before snapshot, failure rolls back wrapper. Maximum 128 distinct Prefab assets per group; slots count toward 1024 record budget. No asset file copying, UUID remap by name/path, compressed IDs, dependency migration, asset content hash, shared graph/Material/Mesh/JsonAsset, or native save/reopen certification. Works only when matching assets already exist in destination project. V1–V11 unchanged. Native Creator 3.8.8 acceptance pending.

## Phase 3.7b4j2 — Portable Material Asset References (Group V13, opt-in)

V13 preserves explicit component Material UUID slots: Road roadMaterial, Extrude material, Geometry Graph material A/B/C/D (including null gaps, unused and repeated slots). Exact lowercase full UUIDs only, up to 128 distinct Material assets per group; slots count toward the 1024 record budget. A UUID cannot be both a Prefab and Material. AssetDB verifies exact UUID/type before Scene creation; async Scene binding checks actual Material instance, wrapper and empty owner slots across loads, restores ordered table without mutating the shared asset. Enabled Road/Extrude with explicit materials rebuild during restoration; enabled Graph rebuilds after all bindings. Group readback checks slot UUID order and failure rolls back wrapper. Manual MeshRenderer-only overrides, mismatched physical slots, external Mesh, imported source Material binding and PBR restore history remain unsupported; generated fallback materials are not serialized. No asset content copying or hash verification. V1–V12 unchanged. Native Creator serialization and physical material assignment acceptance pending.

## Phase 3.7b4j3a — Local Geometry Graph Mesh / Profile Assets (Group V14, opt-in)

V14 adds ordered six-slot graphInputUuids (Mesh A/B/C, Profile JsonAsset A/B/C). Null gaps and repeated references preserved. Exact full UUIDs; Mesh may include imported @hex subasset suffix. Required meshAsset and extrude profileSlot/profileKeys references validated against slot table. AssetDB preflight verifies exact type, async Scene restore checks wrapper/owner identity and actual loaded assets, then validates used inputs via runtime mesh reader/profile parser even for disabled graphs. Rebuild enabled graph after bindings; readback/rollback before snapshot. Existing assets only, no copying or content hash. Up to 128 distinct graph inputs; cross-type UUID collisions rejected. V1–V13 unchanged. Shared graph assets, Population Graph JsonAsset, imported source materials, conform/camera/collider references and native acceptance remain separate.

## Phase 3.7b4j3b — Shared Graph JsonAssets (Group V15, opt-in)

V15 adds nullable sharedGraph {uuid,useAsset,json} for Geometry Graph Renderer and Population Controller. Preserve local graph text separately, including dormant local text; Geometry supports assigned inactive asset, Population asset always takes precedence. Bounded 16 KiB JSON snapshot uses existing graph parser and exact normalized JSON string comparison (whitespace ignored, object key order retained). Validate active graph layout, required spline/mesh/profile slots and Prefab weights against active content, not dormant local text. AssetDB checks UUID/type before creation; load exact JsonAsset, compare content and bind only empty wrapper-owned component slots before Prefabs, Graph inputs and rebuild. Readback includes shared asset mode/content; rollback on failure. Up to 128 distinct shared Graph UUIDs; conflicting snapshots or cross-type collisions rejected. Does not write/copy assets, resolve missing UUIDs, or certify native save/reopen. V1–V14 unchanged. External Scene dependencies remain unsupported.

## Phase 3.7b4j4a — Explicit cross-project asset mapping (V12–V15, opt-in import)

No group schema bump. Paste a group JSON, expand Cross-project Asset Mapping, click Prepare / Check Asset Mapping to generate identity rows, edit targetUuid (sourceUuid/type remain fixed), check again, then import. Optional separate JSON format `cocos-splines/asset-mapping` v1: `entries: [{sourceUuid,targetUuid,type}]`. Partial mappings allowed; omitted assets use original UUID. Exact typed UUIDs (Mesh may use @hex subasset suffix), known unique sources, no merging distinct source identities, simultaneous substitutions (swaps allowed). Only Prefab/Material/Mesh/Profile/Shared Graph reference fields rewritten; local graph text and shared content snapshot untouched. Read-only check reports AssetDB missing/wrong-type/ok; actual import repeats preflight, runtime binding and readback with remapped model; Shared Graph JSON content checked at binding, rollback on failure. No asset copying, fuzzy search, UUID regeneration or binary content certification. Existing imports remain valid with empty mapping. Native acceptance pending.

## Phase 3.7b4j4b1 — Source dependency package (partial coverage)

Paste V12–V15 group JSON in Inspector, expand Cross-project Asset Mapping, click Export Asset Package Folder, choose a NEW `.spline-package` directory outside Project/assets. Export creates authoring-group.json, asset-mapping.json, manifest.json and assets/ source files with their existing .meta files. Direct typed asset UUIDs resolve through AssetDB; imported subasset UUIDs resolve to their source model; recursively follow explicit serialized __uuid__ references in supported JSON sources and metadata (full/compact UUIDs). Manifest records relative files, byte counts, SHA-256, resolved references, unresolved dependencies and coverage warnings. Always marked partial: no script class discovery, opaque model external dependencies, engine assets, Effect includes or arbitrary sidecars guaranteed. Review manifest and resolve missing dependencies manually. Max 512 references, 128 MiB aggregate, 64 MiB per file, 8 MiB serialized scan. Strict project path/meta UUID checks, no symlinks, no source mutation, exclusive output directory, cleanup only created output on failure. No automatic asset installation, meta merging, collision resolution or destination scene mutation. Do not blindly copy metadata into an existing project. Native Creator dialog/AssetDB/subasset behavior pending acceptance.

## Phase 3.7b4j4b2a — Read-only package verification and destination import plan

Inspector > Cross-project Asset Mapping > Verify Package / Plan Import selects manifest.json. Validate manifest schema and complete direct reference linkage, bounded dependency graph, portable path syntax, case aliases and file/directory conflicts; verify authoring/mapping and every source/meta SHA-256, exact metadata UUID, identity mapping, observed serialized UUID coverage and absence of unlisted files/links. Destination plan uses AssetDB UUID/path/type plus exact source/meta bytes: new, reuse, conflict; existing source and metadata must both match and be correctly indexed to reuse. Missing/unknown transitive dependencies reported separately; present dependencies remain unverified. Partial coverage always; canPrepareInstall indicates no detected conflict/missing dependency, NOT full dependency proof or permission to install. Report is read-only; no Scene changes, copying, overwriting, metadata regeneration, AssetDB refresh or automatic install. Native AssetDB/dialog acceptance pending. Next: explicit, separately confirmed transactional install with fresh revalidation.

## Phase 3.7b4j4b2b — Explicit transactional asset installation

Inspector > Cross-project Asset Mapping > Install Verified Package Assets selects a trusted manifest, verifies it and plans against destination AssetDB, asks for explicit confirmation (Cancel default), then re-reads package and rejects changed plan. Installs only new source/.meta pairs using exclusive writes and original relative paths; identical indexed assets are reused. Refresh AssetDB and require every package source/subasset to read back as reusable (exact UUID/type/source/meta hash). No automatic scene import, asset overwrite, UUID regeneration or metadata rewriting. Failure removes only unchanged files created by this call, preserves modified/replaced pairs and native-generated directory metadata, reports incomplete rollback/refresh for manual recovery. AssetDB watcher/importer effects cannot be made atomic with filesystem operations; native metadata normalization may cause conservative rejection. Successful install returns verified authoring JSON and identity mapping for separate explicit import. Coverage remains partial; unlisted scripts, binary dependencies and engine assets not certified. Native refresh timing, file watcher races, save/reopen and recovery acceptance pending.

## Phase 3.7b4k1 — Population internal Scene references (Group V16)

V16 adds nullable modifierIndex, noiseIndex and parentNodeIndex for SplineObjectController. Modifier and Noise use typed preorder component tables, parentNode uses retained hierarchy preorder (excluding Knot/handle nodes and pruned empty nodes). Explicit references must belong to the retained group; null preserves implicit runtime behavior. All bindings deferred until every target is created, wrapper-scoped Scene binding, readback/rollback. Existing graph-mode requirement retained; Modifier/Noise are authoring references and ordinary placement settings, not new Population Graph evaluation nodes. Parent affects generated root placement. No generated instances copied. Empty-only parent targets, external nodes, terrain/material/occupancy/collider dependencies and non-graph mode remain unsupported. Native acceptance pending; V1–V15 unchanged.

## Phase 3.7b4k2a — Referenced empty Population parent Nodes (Group V17)

Select V17 · Empty Population Parents in SplineContainer → Spline Authoring Group JSON. In addition to V16, a genuinely empty leaf Node explicitly assigned to Population parentNode is retained with its name, local TRS and ancestor path, even when the target follows the controller in sibling order. Unrelated empty Nodes remain pruned. The same preorder Node index and deferred wrapper-scoped binding/readback are reused; empty JSON leaves without a Population parent reference are rejected. Targets outside the selected hierarchy, Knot/handle subtrees, or otherwise-pruned targets with unsupported components/children remain rejected. V1–V16 retain their existing behavior. This is not a complete Scene serializer: arbitrary components, generated objects, Collider/Terrain/material/occupancy Scene bindings and native Creator 3.8.8 acceptance remain out of scope.

## Phase 3.7b4k2b1 — Portable BoxCollider obstacles (Group V18)

Select V18 · BoxCollider Obstacles in the Spline Authoring Group JSON Inspector. A Population Graph containing Obstacle Filter can reference up to 64 ordered BoxCollider slots (duplicates preserved). Export retains only referenced dedicated leaf Nodes and their ancestor path, captures local TRS, center, positive size, enabled and isTrigger, remaps by preorder Node index, and restores references after all Nodes exist. Invalid indices, non-BoxCollider targets, orphan box records, external targets, extra components/children, custom physics material, inactive hierarchy, nondefault physics group and RigidBody ancestry are rejected. Shared graph/Prefab restore and final readback reuse existing transaction and rollback; V1–V17 unchanged. This is a static obstacle dependency slice, not complete physics Scene portability: no surface projection, ordinary-placement obstacle flag, Sphere/Capsule/Mesh/TerrainCollider, physics layer/mask customization or material migration. Native Creator 3.8.8 built-in component creation, property dumps, Physics bounds, Undo/Redo, Prefab and save/reopen acceptance pending.

## Phase 3.7b4k2b2a — Portable primitive Collider obstacles (Group V19)

Select V19 · Primitive Collider Obstacles. Extends the V18 dedicated static leaf obstacle contract to cc.SphereCollider (center, positive radius) and cc.CapsuleCollider (center, positive radius, nonnegative cylinderHeight, direction enum 0–2), retaining enabled/isTrigger, Node local TRS, and ordered mixed Box/Sphere/Capsule references with duplicates. Same bounded validation, default physics material/group, static active hierarchy, explicit references, wrapper-scoped deferred binding and final readback. V18 still accepts only BoxCollider; V1–V18 unchanged. No changes to runtime obstacle geometry or physics algorithms; this is authoring portability, not a new exact Sphere narrowphase. Surface projection, Mesh/Terrain and custom physics settings remain separate. Native Creator 3.8.8 creation/property dumps, physics, Undo/Redo and Prefab/save-reopen acceptance pending.

## Phase 3.7b4k2b2b — Portable Surface Projection Colliders (Group V20)

Select V20 · Surface Projection Colliders. Population Graph Surface Projection can reference internal dedicated static Box/Sphere/Capsule Collider leaves. The ordered surfaceIndices table is independent of obstacleIndices; one Collider record can serve both lists or multiple controllers, and unrelated colliders are omitted. Up to 64 surface slots, at least one enabled target, and strict targetDensities length/distinct slot validation for masked graphs preserve the authored slot order (including disabled slots). Unmasked duplicate slots follow the existing runtime contract. Both lists bind after Node creation using the same wrapper-scoped, field-allowlisted transaction and readback/rollback; Prefab restoration validates the active graph with both resolved tables. V1–V19 retain their schema restrictions. This does not change raycasting, trigger filtering, surface algorithms or ordinary-placement conformToSurface mode. Mesh/TerrainCollider and custom physics materials/groups remain unsupported. Native Creator 3.8.8 physics raycast, component dump, save/reopen, Prefab and Undo/Redo acceptance pending.

## Phase 3.7b4k2b3a — MeshCollider asset dependencies (Group V21)

V21 · MeshCollider Assets extends dedicated static Collider leaves to cc.MeshCollider, preserving center, convex, enabled, isTrigger, local TRS and required imported Mesh UUID (including mesh subasset suffix). Both Population obstacle/surface tables reuse one target record. Mesh UUID participates in existing typed asset preflight and explicit cross-project mapping; shared UUIDs are deduplicated, wrong-type collisions rejected. Scene Edit Mode restore validates wrapper/owner identity before and after asynchronous asset load, binds Mesh before Population Collider slots, and uses transaction rollback and final readback. Missing/wrong Mesh assets fail; geometry is not embedded or generated. V1–V20 remain restricted. No change to runtime BVH/raycast algorithms; native Creator 3.8.8 mesh assignment/property dumps, physics, Prefab/save-reopen/Undo-Redo acceptance pending. Custom physics material/group, RigidBody, and TerrainCollider remain unsupported.

## Phase 3.7b4k2b3b1 — Terrain density dependencies (Group V22)

V22 · Terrain Density Assets preserves up to eight dense ordered graphTerrainNodes slots and graph layer IDs, with dedicated active cc.Terrain leaves, local TRS, TerrainAsset UUID, receiveShadow/useNormalMap/usePBR/lodEnable/LodBias. Requires saved built Terrain; compares live height/weight arrays and block layer channels with referenced asset, bounded to 16,777,216 values per array and 65,536 blocks. Rejects external/missing/disabled targets, custom effects, baked lightmap textures, extra components/children, missing slots and orphan records. Existing typed asset preflight/mapping supports cc.TerrainAsset; guarded Edit Mode restore loads asset before binding slots, with readback and rollback. Creator 3.8.8 inspector setter _asset is version-specific and deprecated; isolated in the Terrain dependency boundary. Save terrain painting to the asset before export; no embedded Terrain binary or cross-project asset copying, no TerrainCollider, sparse slots, custom effect or baked-lightmap portability. Asset contents remain external dependencies. Native Creator Terrain rebuild, asset-db type, transform, property dumps, paint parity, Prefab/save-reopen/Undo-Redo acceptance pending.

## Phase 3.7b4k2b3b2a — Material density assets (Group V23)

V23 · Material Density Assets preserves up to eight dense ordered graphMaterialNodes slots. Dedicated enabled static MeshRenderer leaves retain local TRS, CPU-readable imported Mesh UUID and 1–16 explicit ordered shared Material UUIDs, with exactly one material per primitive and no morph or instance materials. Graph materialDensities length must match the referenced primitive count. Asset preflight/mapping and guarded Edit Mode restore precede Population slot binding; restore checks triangle list, vertex/triangle budgets, asset identity and readback with rollback. V1–V22 schemas remain unchanged. This is density-source portability, not full renderer visual parity: shadow/bake/probe/lightmap/render-layer settings, material instances, skinned/morphed or generated meshes, sparse slots and embedding assets are outside scope. Native Creator 3.8.8 assignment, CPU mesh access, property persistence, sample parity, Prefab/save-reopen/Undo-Redo pending. V22 regression fixture UUID collision corrected independently without relaxing preflight.

## Phase 3.7b4k2b3b2b1 — Shared Occupancy peers (Group V24)

V24 · Shared Occupancy Peers preserves 1–16 distinct ordered internal occupancyPeerNodes for Shared Occupancy Population Graph consumers, including forward references and transitive dependencies. Each target must be an enabled, active portable Population Controller with strictly lower occupancyPriority; strict priority makes cycles impossible. Existing scalar footprint radius/priority/clearance/publication settings and graph policy are retained. Participating controllers must disable Spawn On Start and Rebuild On Change; use the existing explicit Population batch respawn in priority order after import with valid Prefabs. No spawnedRoot, generated children or serialized occupancy snapshots/radii are exported; they remain prohibited. Deferred wrapper-scoped binding after all nodes and shared graph assets exist, before Prefab validation, with exact readback and rollback. V1–V23 remain unchanged. No changes to runtime placement/batch algorithms or ordinary placement avoidPeerPopulation mode. Native Creator 3.8.8 dependency identity, batch placement parity, Prefab/save-reopen and Undo-Redo acceptance pending.

## Phase 3.7b4k2b3b2b2a — TerrainCollider assets (Group V25)

V25 · TerrainCollider Assets supports explicit Surface Projection/Obstacle Filter references to dedicated static cc.TerrainCollider leaves, or canonical co-located enabled Terrain + TerrainCollider pairs sharing the same saved TerrainAsset. The pair retains the visual Terrain even when only its Collider is referenced. Collider center/trigger/enabled and local TRS are retained; Terrain uses the existing V22 saved-data checks. Typed asset preflight and mapping deduplicate the common UUID, reject mismatched pairs and preserve both references. Import restores Terrain first, then Collider.terrain, then controller slot references; wrapper-scoped guards and readback rollback apply. No new collision algorithm: Surface Projection uses existing physics raycasts; obstacle filtering uses existing World AABB fallback. Requires an appropriate Physics 3D backend with TerrainCollider support. No generated asset, custom physics material/group, RigidBody, arbitrary mixed components or dynamic terrain; V1–V24 schema restrictions unchanged. Native Creator 3.8.8 component creation, Terrain heightfield/raycast, save/reopen, Prefab and Undo/Redo acceptance remain pending.

## Phase 3.7b4j4b3a — V1–V25 package compatibility and Terrain source support

Asset Package accepts `.terrain` sources with original metadata, checksums and typed TerrainAsset UUIDs, including shared Terrain/TerrainCollider references. Binary contents are opaque; layer textures and importer dependencies are not certified. Explicit serialized UUIDs in .meta still traverse the existing dependency scanner. A headless integration matrix uses the real authoring parser and filesystem package workflow for V1–V25, simulated AssetDB only. Asset-free groups reject package export; asset-bearing groups verify direct typed dependencies, identity mapping, export/verify/install/reuse and exact bytes. Metadata-only changes are diagnosed separately and still block reuse/install; changed transaction-owned pairs are preserved for manual recovery. Do not treat importer-generated metadata differences as safe or auto-merge them. Native acceptance remains NOT RUN; use the checklist in docs/native-qa/authoring-package-acceptance.md.

## Phase 3.7b4j4b3b1 — Terrain binary dependency scan

The source package scanner reads explicit detailMapId/normalMapId UUID fields from Creator 3.8.8 TerrainAsset binary versions 3–8 (versions 1–2 have no embedded IDs; default marker and unsupported versions handled separately). Bounded length/count parsing skips height/normal/weight/layer arrays without allocating them; full/compact UUIDs and subasset suffixes use the existing normalizer. Resolved textures are included through AssetDB; missing UUIDs appear in unresolved dependencies and block install preparation until present. Verify Package re-scans binary references and rejects omitted UUIDs, even for older packages: re-export those packages. Known malformed binaries fail closed. Unknown versions/IDs warn and coverage remains partial; no binary modification, importer metadata normalization, or full native dependency certification. Synthetic layout tests cover all versions and tampering; actual Creator importer verification remains pending.

## Phase 3.7b4j4b3b2a — glTF 2.0 local external resources

Core glTF `.gltf` buffers and images URI fields are scanned within the 8 MiB JSON budget. Relative paths (including percent-encoded spaces and parent folders within assets) are normalized, checked against the project asset path policy, and resolved through AssetDB to source UUIDs. External `.bin` buffers must meet declared byteLength; image sources and buffer files must already be indexed with original .meta files. Embedded data URIs and bufferView images need no separate file. Missing, unindexed, remote, unsafe, unsupported or too-short external sources block package export. Verification independently requires every declared external path in the package even for older manifests; re-export incomplete packages. New manifest V2 coverage is explicit-uuid-and-local-gltf-resources; V1 manifests remain readable with the same stricter verification. No downloading, copying unindexed sidecars, editing source URI, arbitrary extension-specific dependency discovery, GLB/FBX scanning, or metadata normalization. Coverage remains partial; native AssetDB support for .bin and texture importers must be tested.

## Phase 3.7b4j4b3b2b1 — GLB 2.0 binary dependency scanner

GLB parsing checks magic/version/total length, aligned chunk bounds, JSON-first ordering, one optional BIN chunk directly after JSON, bounded JSON size and chunk count. Embedded buffer 0 must match BIN byteLength (up to three padding bytes); other buffers require URIs. JSON uses the same bounded glTF URI resolver and typed AssetDB/source-meta workflow; explicit serialized UUIDs inside the JSON chunk are also scanned. Unknown chunks remain opaque and warn. Source bytes are unchanged. Manifest V3 declares explicit-uuid-and-local-gltf-glb-resources; V1/V2 readers are retained with current dependency verification. Legacy GLB packages with missing paths/UUIDs or malformed GLB must be re-exported. This checks container framing and core resource coverage, not full glTF semantic validity, extensions, bufferView/accessor correctness, decoded image data or native import. FBX and unindexed sidecars remain pending; all coverage remains partial.
