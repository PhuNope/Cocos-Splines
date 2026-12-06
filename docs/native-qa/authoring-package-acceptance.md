# Native Authoring Group / Asset Package acceptance — Creator 3.8.8

Status: **NOT RUN**. Headless package tests use synthetic asset bytes and simulated AssetDB. This checklist is for actual Creator projects, not a claim of native acceptance.

Record exact PREVIEW_BUILD.txt SHA, Creator version, matching Gizmos version, OS, Physics backend, source/destination project, asset paths/UUIDs, graph JSON and console log. Use disposable backed-up projects. Keep source package outside assets. No tag or release is created by these cases.

| ID | Native action | Required evidence / expected result | Status |
| --- | --- | --- | --- |
| AP01 | Export V12 Prefab and V13 Material packages | Original source/meta bytes, manifest hashes, correct typed direct UUIDs | NOT RUN |
| AP02 | Export V14 imported Mesh subasset and V15 shared JsonAsset | Source model + meta copied once; exact subasset UUID and graph text preserved | NOT RUN |
| AP03 | Export V22 Terrain Density and V25 Terrain/Collider pair | .terrain source/meta and typed UUID; verify height/weights/layers and pair identity | NOT RUN |
| AP04 | Export V23 Material Density mesh and materials | CPU-readable mesh, primitive order, material slot identity and placement indices | NOT RUN |
| AP05 | Verify package in fresh destination, resolve dependencies, confirm install | Review partial warnings; correct AssetDB UUID/type/path; exact source and metadata bytes | NOT RUN |
| AP06 | Reinstall identical package | Reuse only, no overwrite or refresh required | NOT RUN |
| AP07 | Existing same path/different UUID, same UUID/different path, altered metadata | Read-only conflict plan; installation blocked; original files unchanged | NOT RUN |
| AP08 | Native importer normalizes metadata on first import | Capture before/after bytes and hashes, preserve changed pair, report incomplete rollback; no automatic exception | NOT RUN |
| AP09 | Missing transitive texture/opaque model dependency | Missing explicit dependencies block; manual review of opaque dependencies; no full coverage claim | NOT RUN |
| AP10 | Import verified group after package installation | Exact authoring readback, local transforms, references, graph rebuild, no automatic scene import by package itself | NOT RUN |
| AP11 | Undo/Redo then save/close/reopen and Prefab instantiate | Reference identity within wrapper, slot order, graph settings and no missing scripts/assets | NOT RUN |
| AP12 | V24 explicit batch respawn and V25 surface raycast with supported backend | Compare candidate indices, priority order and actual hit positions before/after import | NOT RUN |

For each case attach source/destination manifest, plan, log, screenshot or serialized readback, and record PASS/FAIL/NOT RUN with reproduction. For AP08 attach exact metadata diff and importer/type/version; do not relax the byte equality policy without specific evidence and a reviewed rule. A successful installation does not prove that all external binary dependencies are present. Keep native acceptance open until these cases are executed and reviewed.

### Terrain binary dependency evidence (AP03/AP09)

Use an actual saved `.terrain` containing distinct detail and normal textures, including imported texture subassets. Record the native Terrain version, source UUIDs, manifest entries, unresolved rows and exact source/meta hashes. Remove one destination texture and verify preparation is blocked. Resolve it and retry; check rendered layers and native raycast. Test a pre-scanner package: if an embedded UUID is missing from the manifest, Verify Package must reject and request re-export. This remains NOT RUN.

### glTF external resources (AP02/AP09)

Use a real glTF 2.0 model with external .bin, shared texture and percent-encoded relative image path. Confirm native AssetDB indexes each source with its .meta; export/verify/install/reuse, compare relative layout and exact bytes, reopen imported mesh and check rendered materials. Missing/unindexed .bin must block export (no guessed UUID or raw sidecar installation). Test a legacy incomplete manifest and an unsafe URI; expect verification rejection. Record native importer results separately; NOT RUN.

### GLB binary resources (AP02/AP09)

Use an actual GLB 2.0 containing embedded BIN, an external texture and (if supported by native importer) an external buffer. Verify export/install/reuse with original bytes and UUIDs, compare materials/geometry in Creator, and record importer support. Remove an external source or tamper with a chunk header in a disposable copy; expect rejection. Legacy incomplete manifests must fail verification. Unknown chunks are not certified. NOT RUN.

### FBX ASCII media (AP02/AP09)

Use a real FBX ASCII 7.x export with Texture and Video relative filenames and stale absolute exporter paths. Verify exact indexed texture source/meta bytes and material appearance after install. Missing relative media must block export, never fall back to an absolute path. Embedded media and binary FBX remain partial; capture importer behavior separately. NOT RUN.

### FBX binary media (AP02/AP09)

Use real FBX binary exports before and after version 7500 with local textures, stale absolute paths and optional embedded media. Compare manifest source/metadata hashes and rendered material results after install; ensure missing external media rejects export. Embedded Content is warning-only and does not waive external filename checks. Native tests NOT RUN.

### Linked embedded FBX media (AP02/AP09)

Export real binary FBX with embedded PNG/JPEG, exact Video->Texture OO references and safe relative names. Verify that the source alone installs without the external image, inspect the native material, compare rendered image and asset database, and record any extracted media or metadata mutation. Test a second unlinked Texture naming the same path and an empty Content record; they must require external source. Signature recognition does not certify decoding. NOT RUN.

### ASCII embedded media (AP02/AP09)

Test real FBX ASCII exports containing quoted Base64 Video Content with matching Texture and Video paths and OO connection. Compare native render after source-only package installation. Repeat with malformed or duplicate Content and unlinked Texture; external media must remain required. Record whether Creator supports ASCII embedded media at all, and any importer-created assets or metadata changes. NOT RUN.

### Unindexed buffer sidecars (AP02/AP09)

Use a real glTF/GLB external `.bin` with no `.meta` and no AssetDB UUID. Confirm V8 raw record, correct path/hash/length and no mapping entry. Install in a fresh project; check geometry and record whether the native importer generates `.meta` or indexes the buffer. If it does, expect conflict and conservative recovery; do not delete importer-created metadata. Verify reuse, missing file, conflicting bytes, and rollback. NOT RUN.

### Unindexed texture/media sidecars (AP02/AP09)

Use actual glTF/GLB images and FBX ASCII/Binary media with neither UUID nor metadata. Verify raw paths/hashes and native rendered results. If Creator registers media or generates metadata, current policy reports conflict and preserves affected files. Record importer version and generated metadata; test missing media, stale metadata, reuse and embedded image exclusion. NOT RUN.

### Metadata diagnostics evidence (AP07/AP08)

Save Verify Package / Plan Import JSON before installing. If refresh changes metadata, copy the labelled post-refresh-before-rollback diagnostic from Inspector before running a new plan. Record exact package/native hashes, Creator/importer version, field paths/categories, retained files, UUID/type/URL readback, rendered result and manually reviewed metadata diff. Categories are not an allowlist. Formatting-only differences, generated metadata and changed root/subasset identities remain conflicts. NOT RUN.

### Normalization review candidate evidence (AP07/AP08)

Inspect metadataReview in Plan Import or post-refresh-before-rollback. Compare expected/observed source and metadata hashes, path/root UUID and rootUrlMatches, expected/observed entry UUID/type values and sourceMatches/identityMatches. A whitespace-only-review-candidate is still blocked; record actual Creator/importer version, raw metadata diff, duplicate-key review, dependency and rendering evidence before proposing any acceptance exception. Structural changes and sidecar registration need separate evidence; all native checks remain NOT RUN.

### Duplicate JSON key evidence (AP07/AP08)

Review `metadataDiagnostic.keyReview.before/after`: `unique-keys`, `duplicate-key`, `limit-exceeded`, `invalid`, or `absent`. Repeated decoded names in the same object (including Unicode escapes) block normalization review as `blocked-ambiguous-metadata` unless a stronger identity/registration conflict applies. A scan limit cannot qualify as a review candidate. The bounded scan reports no key names or values; this is diagnostic-only, not a new import exception or a validation of unchanged metadata. Test both original and importer-modified metadata; native acceptance NOT RUN.

### Dependency identity evidence (AP07/AP08)

Inspect `metadataDiagnostic.referenceReview` on changed valid metadata pairs. Compare distinct additions/removals and occurrence changes, normalized UUID samples, scan statuses and unknown counts. Exercise a newly inserted/deleted parent object, compact UUID spelling, repeated references and opaque importer fields. Verify any referenced UUID against native AssetDB and actual imported asset behavior separately. `completeCoverage:false` is intentional; no exception to byte equality. Native NOT RUN.

### Subasset mapping evidence (AP02/AP07/AP08)

Use a real model with Mesh/Material/Texture subassets. Compare `metadataDiagnostic.subassetReview` before/after UUID bindings, key digests, counts and importer/type hints; test swapped keys with identical UUID sets, missing entries and duplicate bindings. Match each typed manifest entry to actual AssetDB and rendered data separately. This is top-level metadata evidence only; native NOT RUN.

### Reference path/slot evidence (AP07/AP08)

Compare `metadataDiagnostic.referenceReview.slotReview` for swapped reference values, relocated parent objects and reordered dependency arrays. Confirm actual Material/Texture assignment in native Creator; the diagnostic compares JSON locations, not runtime slot semantics. Record digest samples and scan statuses; native NOT RUN.

### Recovery inventory (AP08)

Simulate interrupted refresh, metadata rewrite and raw-sidecar registration. Save `packageDiagnostic.recovery` separately from any pre-rollback plan, check each touched source/meta pair against actual on-disk hashes, and verify pre-existing files are not included. Confirm incomplete rollback and refresh-required flags; report is read-only and never a recovery authorization. Back up files and replan after manual resolution. Native NOT RUN.

### Object Bender V28 source package (AP02/AP07/AP08)

Use a dedicated Bender root with nested MeshRenderers, a shared source mesh and another imported subasset, explicit shared materials, and optional Noise Layers. Verify that direct entries list original Mesh and Material UUIDs exactly once, including assets shared with Mesh Deform. Compare source/meta hashes and typed AssetDB identities after install/reuse in a fresh project. Missing or wrong-type Bender-only references must block package export; incorrect destination identities must block install. V28 Scene import remains intentionally disabled until staged hierarchy restoration is implemented. Native geometry, material appearance, prefab and lifecycle acceptance NOT RUN; package coverage remains partial.
