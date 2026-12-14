# Native profiling comparison (offline)

This tool compares existing C1 reports; it does not start Creator, measure native performance, or certify acceptance.

1. Copy `comparison-template.json` to a working folder outside the extension. Replace both SHA fields with the full commit IDs from PREVIEW_BUILD.txt and fill every environment field with actual values. Run Label inside the C1 report is informational; the operator must verify build identity and environment for each file.
2. Save at least three independent fresh Play reports per build (JSON only or one Console line containing [CocosSplinesNativeQA]). Keep all runs, including failures. Use one manifest per exact workload (100 vs 1000, feature toggles and different targets require separate comparisons). Paths resolve relative to the manifest.
3. From the extension directory with Node.js 18+ installed, run:

    node docs/native-qa/compare-native-profiles.cjs /path/to/comparison.json > result.json

Exit 0: comparable; 1: malformed/missing input; 2: valid but not comparable. On 2 the output retains all summary data and explains blockers; delta is null. A comparable result is not a PASS or a speedup guarantee. Review run min/max spread, P95/P99, FPS, work per frame and actual visual correctness. Positive delta means increase; zero baseline yields null percentage. No outlier removal. Percentiles are medians of per-run nearest-rank summaries, not percentiles pooled from raw frames.

For isolated fixtures, all expected followers must still play without blocking or nonfinite progress; global occupancies must match the enabled features and return to zero. Other scene owners invalidate an isolated fixture comparison. Passive scene comparisons cannot certify follower correctness; global counters include all scene owners. Counter resets with null work block comparison. Matching metadata is a manual assertion, not cryptographic attestation. Do not reuse or omit runs; tool cannot prove independent execution.

## Acceptance record

Use one record per build + Creator version + target/device. Copy the table below to the test report and replace NOT RUN only after real evidence. Attach log/report filenames and reproduction steps for failures.

| ID | Status | Evidence / reproduction |
| --- | --- | --- |
| N01 | NOT RUN | |
| N02 | NOT RUN | |
| N03 | NOT RUN | |
| N04 | NOT RUN | |
| N05 | NOT RUN | |
| N06 | NOT RUN | |
| N07 | NOT RUN | |
| N08 | NOT RUN | |
| N09 | NOT RUN | |
| N10 | NOT RUN | |

See examples/installable/Performance/NATIVE_QA.md for criteria. Neither the comparator nor CI creates a tag or release.

## Population density acceptance (Phase 4.8f3c3)

Use Creator 3.8.8 and a fresh project with the preview extension and its matching Gizmos dependency. Install Examples, create a straight open spline, and assign one visible prefab to SplineObjectController in Population Graph mode. Use the installed Population/TerrainDensityPopulationGraph.json or MaterialDensityPopulationGraph.json as the starting graph. Record the exact preview SHA, Creator version, target, graph JSON, source asset UUIDs, transforms and console output. All cases below are NOT RUN until exercised in the actual Editor. Use density 0 or 1 for deterministic binary cases; inspect original candidate indices in placement diagnostics.

| ID | Setup / action | Expected result | Status |
| --- | --- | --- | --- |
| D01 | Terrain with two adjacent blocks, two layers, opposite channel mappings; assign node in graphTerrainNodes slot 0 and configure actual global layer IDs | Density follows global layer ID, not channel index; no unintended blending across block boundary | NOT RUN |
| D02 | Paint a region from density 1 layer to density 0 layer; increment graphTerrainRevision and respawn | Newly disallowed candidates disappear; unaffected candidate indices remain stable | NOT RUN |
| D03 | Translate, rotate about Y and nonuniformly scale Terrain; position spline over known local region | Density follows transformed Terrain; outside region obeys outsideDensity | NOT RUN |
| D04 | CPU-readable indexed MeshRenderer with two triangle-list submeshes; assign graphMaterialNodes slot 0 and densities [1,0] | Accepted indices match first primitive, independent of material name; swapping densities reverses classification | NOT RUN |
| D05 | Overlap two submesh surfaces vertically; upper density 0, lower density 1 | Nearest hit from ray top rejects; does not fall through to lower surface; shortening ray changes hit only as expected | NOT RUN |
| D06 | Translate/rotate/scale the mesh; edit in-place mesh data and increment graphMaterialRevision | World-space vertical ray follows current geometry; repeated unchanged respawn is deterministic | NOT RUN |
| D07 | Remove required source, disable it, or disable mesh CPU access; attempt respawn with existing valid population | Error is surfaced, no partial replacement of existing generated instances | NOT RUN |
| D08 | Save/reopen scene, then test prefab instance overrides and Undo/Redo for graph and source assignments | Authored graph, ordered source slots, revision fields and original prefab state serialize correctly | NOT RUN |

For every case attach before/after screenshots or scene reproduction, placement diagnostics and console output. Separate Editor and Play results; do not infer native success from offline tests. D01–D08 supplement N01–N10 and do not replace them.

## Population batch Editor history acceptance (Phase 3.8c2b2b3d3)

Use Creator 3.8.8 with the exact preview SHA and the installed Population/BatchControllerSetup.md recipe. Record scene/prefab UUIDs, old/new generated root and child UUIDs, transforms and console. All cases NOT RUN until native verification.

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| B01 | Existing A/B/C populations, Analyze Batch, Cancel Respawn confirmation | No generated hierarchy change or Undo history entry | NOT RUN |
| B02 | Respawn Batch with input C/B/A and valid priorities | A/B/C published in priority order; existing roots preserved; one history operation | NOT RUN |
| B03 | Undo then Redo B02, compare children, transforms, serialized spawnedRoot and peer refs | One Undo restores original populations; Redo restores new populations, no orphan nodes | NOT RUN |
| B04 | Fresh empty publisher and Graph publisher; Respawn, Save/Reopen, Undo/Redo where available | Valid root references; expected empty root and graph instances; no duplicate nodes | NOT RUN |
| B05 | Invalid dependency, mismatched parent or induced staging failure | Original population retained; no successful snapshot; errors visible | NOT RUN |
| B06 | Batch on a prefab instance, test overrides, Undo/Redo and Save/Reopen | No lost unrelated overrides or ownership corruption | NOT RUN |
| B07 | Change selection during confirmation; attempt double action; Play mode | No stale-target mutation, duplicate batch or Edit action in Play | NOT RUN |
| B08 | Snapshot failure using controlled Editor adapter if available | UI distinguishes committed Scene from failed history; no false rollback claim | NOT RUN |

Do not certify Undo/Redo solely from successful scene:snapshot IPC or mocked regression results.

## Graph shared occupancy / footprint acceptance (Phase 4.8f3d3b, 3.8c2b2b3e2)

Use the installed Population/SharedOccupancyGraphSetup.md recipe and exact preview SHA on Creator 3.8.8. Record scene and prefab UUIDs, bounds, transforms, candidate diagnostics and generated hierarchy. All native statuses remain NOT RUN.

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| G01 | Install Examples into fresh project and reinstall over edited preset | Both graph JsonAssets import; existing edited file preserved | NOT RUN |
| G02 | Fixed preset, 10-unit A/B fixture, reversed batch input | Analyze Batch total 8, accepted 4, rejected 4; B indexes 2,3 | NOT RUN |
| G03 | Automatic preset with .5/1.5 sphere prefabs; change weights and seed | Candidate footprint follows original index and selected slot; match independent sphere rule | NOT RUN |
| G04 | Translate and nonuniformly scale B parent; update A published radius | Analyze/Respawn agree under static inputs; parent stretch conservatively bounds footprint | NOT RUN |
| G05 | Publish A footprints, reorder generated children, add untracked child | Radii follow Node references; untracked child uses manual fallback | NOT RUN |
| G06 | Save/reopen and Undo/Redo batch; test prefab override serialization | Node/radius arrays retain correct associations, no orphan or duplicate children | NOT RUN |
| G07 | Runtime pooled respawn, vary weights/scale and pool capacity | Reused nodes receive new planned radii; released nodes are not published | NOT RUN |
| G08 | Missing peer, equal priority, unreadable positive-weight prefab, late scale node | Error before destructive replacement; zero-weight unreadable slot is not queried | NOT RUN |
| G09 | Graph publisher B and graph consumer C with virtual batch; compare Analyze, Edit Respawn and Play | Same dependency order and candidate indexes under static inputs; no stale internal peer read | NOT RUN |

Offline fixtures and successful Scene snapshots do not certify native behavior.

## Textured / mixed albedo texture export (Creator 3.8.8)

Use installed GeometryGraph/TextureBakeSetup.md and record exact preview SHA, original/packed profile, shader uniforms, ImageAsset importer settings, PNG and screenshots. All cases remain NOT RUN.

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| T01 | Install Examples and assign MixedAlbedoGraph + advanced atlas profile | Three groups in expected physical order, original graph and profile untouched | NOT RUN |
| T02 | Asymmetric four-color texture, no tint or transform, compare raw mesh vs packed+baked | Same orientation and sampled colors on corresponding triangles, including rotated islands | NOT RUN |
| T03 | Nearest and matching bilinear filters, negative scale, repeat/clamp and nonzero offsets | Source mapping and seam behavior match native material at base level | NOT RUN |
| T04 | Non-white tint and base color scale | Compare sampled RGB to native unlit render; no double gamma or tint | NOT RUN |
| T05 | Mixed texture wall and constant caps; then all-constant | Correct group colors, 1/2 then 0/3 texture/constant counts; all-constant reads no source file | NOT RUN |
| T06 | Unsupported mipmap, alpha, UV1, compressed PNG, missing ImageAsset | Clear error, no new file or Scene change | NOT RUN |
| T07 | Cancel, change selection during dialog, existing PNG/meta, AssetDB refresh error | No overwrite; correct created/refresh-pending state | NOT RUN |
| T08 | Save/reopen, import atlas as Texture2D, manually assign white/no-transform material to duplicate | No stale references or Scene undo entries from export; verify texture import orientation | NOT RUN |

Do not certify visual parity from mock tests; compare actual native render with source geometry/material.

## Renderer tangent stream acceptance (Creator 3.8.8)

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| TN01 | Toggle Generate Tangents on/off on BasicRibbonGraph with Normal Map | 48-byte tangent layout when on, legacy mesh when off; no lost material | NOT RUN |
| TN02 | Render All Outputs and mapped caps | XYZW in each bundle and correct material order | NOT RUN |
| TN03 | Mirrored UV and asymmetric normal map | Correct signed handedness and shading | NOT RUN |
| TN04 | Runtime Chunking with Generate Tangents | Full-output tangent copies at shared chunk borders; no lighting seam introduced by remap; verify toggle/rollback | NOT RUN |
| TN05 | Save/reopen, prefab override, invalid geometry and live toggle | Setting persists; last mesh retained on failure | NOT RUN |

Mock tests verify byte layout only, not actual GPU shading.

## Normal Map atlas bake acceptance (Creator 3.8.8)

Use installed GeometryGraph/NormalBakeSetup.md and exact preview SHA. Capture source/import settings, strengths, PNG, report and before/after renders. All cases NOT RUN.

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| NB01 | Install/reinstall, assign graph and paired profiles, enable tangents | Matched geometry and material ordering; edited files preserved | NOT RUN |
| NB02 | A .5, B 2, C unmapped, bake 1024/gutter 4 | Indexed-vertex report 2 textured / 1 constant, 8192 referenced pixels, source unchanged | NOT RUN |
| NB03 | Assign baked map at strength 1, compare wall/caps under several light angles | Expected normal directions and neutral cap; no new atlas seams | NOT RUN |
| NB04 | Strength 0/5 and .25/1, separate outputs | Expected attenuation/amplification, no double strength | NOT RUN |
| NB05 | Offset, negative tiling, repeat/clamp, nearest/bilinear | Expected lookup/orientation, inspect rotated islands | NOT RUN |
| NB06 | UV1, mipmap/compression, invalid strength, disabled tangents | Rejection without new asset or source mutation | NOT RUN |
| NB07 | Cancel/overwrite guard, save/reopen, prefab and Undo | No unintended history or changes | NOT RUN |
| NB08 | GLB/Creator import and runtime chunks | Compare signed tangents, UV reflection and shading; record nonuniform transform differences separately | NOT RUN |

Offline tests do not certify native GPU, texture import or GLB parity.

For NB08, export the full-resolution mesh with Generate Tangents and use **Normal Map for glTF/GLB (Experimental)** for the corresponding PNG. Compare the Creator-target PNG separately; the glTF export reflects V and W. Capture both PNGs, GLB, reports and importer settings. No automatic texture assignment; native status NOT RUN.

## PBR Atlas Set target acceptance (Creator 3.8.8 / external glTF viewer)

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| PA01 | Bake Creator and glTF sets from identical asymmetric mapped materials, same output/resolution/gutter | Four new PNGs per target; target report correct; source materials unchanged | NOT RUN |
| PA02 | Assign Creator set to packed renderer; export matching GLB and manually bind glTF set in external viewer | Corresponding surface texels align for Albedo, Normal, ORM and Emissive; normal scale and ORM factors set to 1 | NOT RUN |
| PA03 | Compare nonuniform UV offsets, rotated islands, mixed slots and asymmetric normal direction | All channel lookups align; only normal tangent handedness changes | NOT RUN |
| PA04 | Existing sibling PNG/meta, canceled export, source incompatibility | No overwrite or partial successful set; ordinary write failures roll back | NOT RUN |

Record exact preview SHA, both texture sets, GLB, source settings, target reports and screenshots. Different lighting models may yield different appearance even with matching authored channels. No native acceptance inferred from offline accessors/pixels.

## Creator PBR material generation acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| PM01 | Bake PBR Atlas + Creator Material | Four imported PNGs and sibling .mtl; actual Texture2D references resolve | NOT RUN |
| PM02 | Inspect importer and material, save/reopen | Clamp/linear/no mip filter; opaque builtin-standard, unit factors persist | NOT RUN |
| PM03 | Manually assign to packed mesh, compare reference | Correct normal/ORM, no double tint/strength; specular default .5 | NOT RUN |
| PM04 | Existing .mtl/meta, stale selection, incomplete PNG import or failed metadata update | No overwrite/Scene changes; preserve PNGs; distinguish material refresh pending | NOT RUN |

Record exact Creator version, preview SHA, importer settings including compression, UUIDs and screenshots. Mock tests do not certify native import.

## Embedded PBR GLB acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| PG01 | Bake GLB + Embedded PBR from valid packed output | One GLB, no PNG/MTL sidecars; four images, all material refs valid | NOT RUN |
| PG02 | Open in external glTF viewer and import in Creator 3.8.8 | All four maps resolve; compare reference at corresponding surface points | NOT RUN |
| PG03 | Multiple slots, rotated/mirrored UVs and different source strengths | Shared atlas per output, correct normal/ORM and material primitive order | NOT RUN |
| PG04 | Invalid UV, disabled tangents, stale selection, existing GLB/meta or size limit | No overwrite or partial successful export | NOT RUN |

Record preview SHA, GLB, viewer/importer versions, screenshots and validator output. Offline tests do not certify native import or identical lighting/specular response.

## Installable end-to-end PBR example
Use GeometryGraph/PbrBakeSetup.md after Install Examples; all cases NOT RUN.

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| PB01 | Install, import four asymmetric source maps, build paired renderers | Same geometry; three mapped/constant material groups, valid atlas UVs | NOT RUN |
| PB02 | Bake Creator atlas and Creator material mode at 1024/gutter 4 | Same four PNG pixel contents; actual imported Texture2D refs and unit factors | NOT RUN |
| PB03 | Export glTF atlas and embedded GLB before assigning baked material | Four corresponding embedded images, three primitives, no sidecars | NOT RUN |
| PB04 | Compare reference/Creator material and imported GLB under fixed lighting | Corresponding sampled channels align; compare normal strength and neutral cap | NOT RUN |
| PB05 | Change tiling/strength and test invalid options, existing filenames, cancel | No overwrite or source mutation; meaningful errors | NOT RUN |
| PB06 | Save/reopen scene and reinstall example after editing a fixture | Material refs persist, edited fixture and .meta preserved | NOT RUN |

Capture preview SHA, Creator/viewer versions, import settings, reports, PNGs/GLB, material UUIDs and screenshots. Offline byte parity does not certify GPU/importer results.

## PBR Material assignment acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| MA01 | Bake + Assign with explicit saved source overrides; confirm second dialog | Only selected output physical slots changed; other slots/source assets untouched | NOT RUN |
| MA02 | Native Undo then Redo | Previous material refs restored then baked refs restored; PNG/MTL remain | NOT RUN |
| MA03 | Cancel second dialog, change graph/selection or leave implicit target override | No assignment; generated assets retained if already exported | NOT RUN |
| MA04 | Prefab instance assignment, save/reopen, Undo/Redo | Native overrides and serialized references correct | NOT RUN |
| MA05 | Multiple outputs with nonzero logical slot IDs | Correct physical slot order, unrelated output untouched | NOT RUN |

Record exact preview SHA, Scene history, Inspector dumps, before/after refs and console. Mock tests do not certify Creator set-property/snapshot or prefab behavior.

## All-output embedded PBR GLB acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| MP01 | Render All Outputs on V2 graph, two independently packed outputs and distinct materials | One GLB, 8 embedded PNGs, physical order, no sidecars | NOT RUN |
| MP02 | Reorder outputs and include multiple groups per output | Exact output-specific texture binding | NOT RUN |
| MP03 | Shared source images, invalid second output, global budget or existing destination | Cache reused; no partial GLB published | NOT RUN |

Record preview SHA, viewer/Creator version, GLB, source settings and screenshots. Native import unverified.

## Chunked PBR GLB acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| CP01 | Export same packed geometry with chunks Off then 256/1024 and optimize off/on | All triangles and PBR atlas content preserved; mesh count changes; no sidecars | NOT RUN |
| CP02 | Compare adjacent chunks with asymmetric normal maps and mirrored UVs | No new shading discontinuity at shared boundaries; same atlas refs | NOT RUN |
| CP03 | All outputs, multiple material slots, reorder outputs | All chunks use their output's four maps, correct material groups | NOT RUN |
| CP04 | Exceed chunk/file budget, invalid geometry, existing destination | Clear rejection and no partial new GLB | NOT RUN |

Record exact preview SHA, both GLBs, reports, Creator/external viewer versions and seam screenshots. Offline triangle/PNG parity is not native GPU certification.

## LOD PBR GLB acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| LP01 | Export LOD0/1/2 of supported packed spline graph | Separate GLBs, matching group order, level-specific UV/tangents/atlas, reduced sampled segments subject to minimum | NOT RUN |
| LP02 | Open each GLB in Creator/external viewer, compare at intended viewing distances | Correct texture binding, no cross-level atlas reuse, record visual differences | NOT RUN |
| LP03 | Multi-output, chunk and optimize on, unsupported node rejection | Correct material refs and independent atlases; no Scene changes or partial files | NOT RUN |

Record preview SHA, GLBs, reports, viewer version and screenshots. No automatic LOD switch or native shading certification.

## PBR all-level package acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| LPK01 | Select All LODs and save Road_LOD0.glb | Three independent GLBs; per-level reports; no PNG/MTL sidecars | NOT RUN |
| LPK02 | Multi-output and chunk/optimize enabled | Each level matches individual export geometry/material/texture binding | NOT RUN |
| LPK03 | Existing sibling/meta, invalid reduced graph, cancellation or budget limit | No overwrite or partial successful set; ordinary write failure rollback | NOT RUN |
| LPK04 | Import all three GLBs and manually configure LODGroup | Correct per-level textures; record switching/visual differences | NOT RUN |

Record preview SHA, reports, files, import settings and screenshots. No native LODGroup generation or GPU certification.

## Automatic PBR LODGroup acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| LG01 | Import three package GLBs, select _LOD0.glb from menu | New hierarchy at origin, three native LOD entries, actual imported mesh renderer references | NOT RUN |
| LG02 | Move camera through screen ratio thresholds 60%, 25%, 0% | Correct model switching, no simultaneous LODs, independent PBR textures retained | NOT RUN |
| LG03 | Save/reopen Scene, Undo/Redo creation | Native serialized references and bounds persist; source assets unchanged | NOT RUN |
| LG04 | Missing sibling/prefab, stale scene, malformed package, cancel | No successful partial hierarchy, no file mutations | NOT RUN |

Record preview SHA, Creator version, imported asset UUIDs, hierarchy, Inspector, camera screenshots and console. Mock tests do not certify native import or scene history.

## PBR material history acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| MR01 | Bake + Assign, save/reopen Scene | Original and baked UUID record persists; selected output can restore/reapply | NOT RUN |
| MR02 | Two outputs with distinct original refs, switch either output | Unrelated output untouched; native Undo/Redo restores history and refs | NOT RUN |
| MR03 | Manual slot edit, changed layout, deleted material, geometry change | Conflict rejected; geometry-only change permits original restoration but not stale baked reapply | NOT RUN |
| MR04 | Forget record, then undo; re-bake from restored original | No file edits; record-only forget, new bake replaces only its record | NOT RUN |

Capture exact preview SHA, saved Scene/Prefab, UUIDs, Inspector state and history. Offline mocks do not certify native serialization.

## Advanced installed PBR/LOD end-to-end acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| AP01 | Install AdvancedPbrLodGraph/Setup; create exact two-spline fixture | Four physical material groups; 520 LOD0 triangles; imported source maps | NOT RUN |
| AP02 | Export full and chunked optimized LOD0 | Eight shared-per-output textures; identical geometry attributes and PNGs | NOT RUN |
| AP03 | Export All LODs | 520/264/136 triangles, correct atlas and material bindings in three sibling GLBs | NOT RUN |
| AP04 | Import and Create PBR LOD Group | Three levels, correct counts and bounds, native camera switching | NOT RUN |
| AP05 | Bake + Assign road then pipe; save/reopen | Independent source material records and correct physical slots | NOT RUN |
| AP06 | Restore/reapply both outputs; Undo/Redo | Correct original and baked refs, unrelated output preserved | NOT RUN |
| AP07 | Geometry/layout change, manual ref edit, cancel, missing sibling | Stale atlas/conflict rejected, no overwrite or partial Scene mutation | NOT RUN |
| AP08 | Forget one record and reinstall Examples after editing fixture | Only selected record removed; user edits and .meta preserved | NOT RUN |

Record preview SHA, reports, GLBs, import settings, Scene, UUIDs and screenshots. Offline graph/package tests do not certify native behavior.

## LODGroup transform alignment acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| LT01 | Select renderer with nonzero position, rotation, positive nonuniform scale; use matching LOD package | New Scene root world matrix matches source; bounds recalculate | NOT RUN |
| LT02 | Parent with translation/rotation/uniform scale | Same world alignment, no source/prefab hierarchy modification | NOT RUN |
| LT03 | Parent-induced shear, negative/zero scale, stale source/selection | Match unavailable or rejected, no partial hierarchy; origin remains available | NOT RUN |
| LT04 | Save/reopen, Undo/Redo, camera movement at aligned placement | Persisted TRS, correct LOD switching and source unchanged | NOT RUN |

Record matrices, source/created UUIDs, import settings, camera/screenshots and preview SHA. Native tests remain pending.

## Material History Inspector acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| MH01 | Refresh each output before/after Bake + Assign, restore/reapply | Correct Original/Baked/current slot UUIDs and asset names; no new Undo entry | NOT RUN |
| MH02 | Change geometry, material refs, output order or delete material | Stale atlas / reference / layout / missing asset diagnostics; actions still validate | NOT RUN |
| MH03 | Switch selection/output during delayed refresh, close/reopen Inspector | Old response never populates another output; refresh explicitly | NOT RUN |
| MH04 | Save/reopen, native Undo/Redo, multi-selection and graph drafts | Refresh reflects current record; disabled where editing is unsafe | NOT RUN |

Record preview SHA, screenshots, material UUIDs and console. Offline status tests do not certify Inspector rendering or AssetDB responses.

## PBR export validation acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| PV01 | Validate all six PBR modes, then Bake unchanged settings | Matching CPU bytes/counts/coverage; no file or Scene changes during validation | NOT RUN |
| PV02 | Invalid UV overlap, tangents, missing PNG, unsupported material, invalid resolution | First failing stage and authoritative encoder error; no output | NOT RUN |
| PV03 | All output / All LODs with chunks and optimize | Per-level and output diagnostics; same file budgets as Bake | NOT RUN |
| PV04 | Switch selection/settings or close Inspector during validation | No stale report for another selection; no Scene mutation | NOT RUN |

Capture preview SHA, settings, report, actual exported bytes and Inspector screenshots. CPU pass does not certify destination or native import.

## LOD package provenance acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| PP01 | Export All LODs, validate unchanged snapshot | All siblings share package SHA-256; dry-run ID and byte count match | NOT RUN |
| PP02 | Mix same-layout files from another package or alter BIN/JSON | Integrity/provenance error before scene creation | NOT RUN |
| PP03 | Three legacy siblings, then one legacy + two new | Explicit default-cancel legacy warning; mixed set rejected | NOT RUN |
| PP04 | Import verified package and create aligned LODGroup | Native importer accepts extras; source unchanged | NOT RUN |

Record SHA, package IDs, GLBs and screenshots. Hashes are integrity checks, not signatures or proof of renderer identity.

## PBR source content acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| SC01 | Bake + Assign, save/reopen, Refresh while baked | Original assets resolved without switching refs; matching fingerprints | NOT RUN |
| SC02 | Change supported scalar/map/sampler setting on original Material with same UUID | Settings stale, reapply blocked, Original restoration allowed | NOT RUN |
| SC03 | Replace original PNG pixels under same UUID, refresh AssetDB | Pixel stale or source validation error; reapply blocked | NOT RUN |
| SC04 | Change source image during Bake confirmation, missing source asset, legacy history | Assignment blocked on changed content; missing check unknown; explicit legacy warning | NOT RUN |

Record preview SHA, asset UUIDs, source edits, history/report, Scene and console. Native reload/cache behavior remains unverified.

## Source renderer provenance acceptance

| ID | Action | Expected acceptance | Status |
| --- | --- | --- | --- |
| SP01 | Validate and Bake All LODs from same renderer | Shared ID, source identity and geometry/content proof match | NOT RUN |
| SP02 | Select original, duplicate or another renderer | Match only available for original unchanged source | NOT RUN |
| SP03 | Change source spline, output order, material or PNG | Alignment blocked; Scene Origin remains available | NOT RUN |
| SP04 | Change placement during import or use old source-less package | Stale guards reject or rollback; old package origin only | NOT RUN |

Record preview SHA, source UUIDs, GLBs and Scene. Source proof is not authentication or native cache certification.

### LOD imported-prefab mapping revalidation

| Case | Action | Expected | Status |
|---|---|---|---|
| LR01 | Import all three LOD GLBs; create group with stable AssetDB mapping | Correct prefab UUIDs, one history snapshot | NOT RUN |
| LR02 | Reimport or replace a GLB so its prefab subasset UUID changes during setup | Refuse changed mapping; no new committed hierarchy | NOT RUN |
| LR03 | Import becomes unavailable after hierarchy creation but before snapshot | Abort snapshot, remove new hierarchy if original Scene remains current; source unchanged | NOT RUN |

This validates imported identity/readiness, not the native importer's actual cached mesh or texture content when the UUID remains unchanged.

### Imported LOD position content verification (experimental)

| Case | Action | Expected | Status |
|---|---|---|---|
| LP01 | Import unchanged package with Allow Data Access and Float32 positions; select Verify Positions | All three levels match, one snapshot | NOT RUN |
| LP02 | Change imported geometry positions without changing counts | Position proof mismatch, no hierarchy attached | NOT RUN |
| LP03 | Disable Allow Data Access or use unsupported compressed positions | Strict mode refuses; Counts Only remains explicit | NOT RUN |
| LP04 | Import optimized/chunked package; reorder index/vertex streams without changing triangles | Exact local position multiset matches | NOT RUN |

Position proof excludes winding, node transforms, UVs, normals, tangents and material/texture content. Importer precision changes may cause an exact mismatch; do not report shading equivalence.

### Imported LOD UV and normal content verification

| Case | Action | Expected | Status |
|---|---|---|---|
| LA01 | Import an asymmetric UV atlas with CPU-readable Float32 attributes; select Positions + UV / Normals | All levels match a common raw or V-flipped convention | NOT RUN |
| LA02 | Modify UV0 or normal values while preserving triangle positions and counts | Refuse before attaching new hierarchy | NOT RUN |
| LA03 | Reorder vertices/triangles while retaining per-corner values | Proof unchanged | NOT RUN |
| LA04 | Use inconsistent UV V conventions across LODs, missing or compressed attributes | Refuse strict mode; explicit position/counts modes remain available | NOT RUN |

Exact comparison can reject importer rounding/normal renormalization; the 131072 triangle/level limit bounds memory. It does not verify winding, tangents, material assignment, textures or node transforms.

### Imported LOD tangent frame and winding verification

| Case | Action | Expected | Status |
|---|---|---|---|
| LF01 | Import unchanged GLB with CPU-readable Float32 tangents; select Tangent Frame + Winding | All levels match and report UV convention | NOT RUN |
| LF02 | Reflect UV V and tangent W together, preserve XYZ and winding | Match flippedV convention | NOT RUN |
| LF03 | Change tangent XYZ, flip W alone, flip V alone or reverse one triangle | Refuse before hierarchy attachment | NOT RUN |
| LF04 | Cyclically rotate triangle corners and reorder vertices/triangles | Proof unchanged | NOT RUN |
| LF05 | Missing/compressed tangents or invalid W; exceed 65536 triangles/level | Refuse strict mode; explicit lower verification modes available | NOT RUN |

Exact local tangent frames are not a guarantee of shader, texture, material or hierarchy transform parity. Degenerate triangles with identical complete corners may not have distinguishable winding.

### Imported PBR material reference verification

| Case | Action | Expected | Status |
|---|---|---|---|
| LM01 | Import GLB preserving names and native texture references; opt in after Tangent Frame | Material references and per-triangle bindings match | NOT RUN |
| LM02 | Swap material groups or assign foreign material/texture | Refuse strict mode before attaching hierarchy | NOT RUN |
| LM03 | Swap Albedo/Normal or bind unrelated occlusion texture | Refuse channel/reference mismatch | NOT RUN |
| LM04 | Importer renames assets or uses split/converted ORM | Strict mode refuses unsupported mapping; Tangent Frame Only remains available | NOT RUN |

Strict reference checks do not prove decoded pixel content, sampler state, material factors or shader parity. Importer name and UUID conventions require native Creator 3.8.8 acceptance.

### Imported PBR texture CPU pixel/sampler verification

| Case | Action | Expected | Status |
|---|---|---|---|
| LX01 | Import unchanged package with CPU-readable RGBA8 ImageAssets and linear/clamp/no-mip sampler; opt into Pixels + Sampler | Exact decoded bytes and dimensions match every channel in all levels | NOT RUN |
| LX02 | Modify one texel without changing texture UUID/name/dimensions | Reject before hierarchy attachment | NOT RUN |
| LX03 | Change dimensions, wrap/filter, anisotropy or mip levels | Reject strict mode | NOT RUN |
| LX04 | DOM-backed, compressed or unavailable CPU image bytes | Refuse strict mode; reference-only remains explicit | NOT RUN |
| LX05 | Inspect asymmetric texture orientation and color-space behavior on native Creator | Record actual CPU layout and GPU output; do not infer GPU parity from CPU hash | NOT RUN |

RGBA8 byte order is exact; no row flipping, canvas conversion, GPU readback, image mutation or compressed decoding. CPU data availability and native import conventions must be verified on Creator 3.8.8.

### Imported LOD validation diagnostics

| Case | Action | Expected | Status |
|---|---|---|---|
| LD01 | Complete a strict LOD creation | Console and returned report list completed LOD0–2, counts and selected checks | NOT RUN |
| LD02 | Change a Normal Map pixel or sampler | First failure identifies LOD, submesh, material, channel, texture and check stage | NOT RUN |
| LD03 | Reject native history snapshot | Report history-snapshot and cleanup outcome; no committed hierarchy | NOT RUN |
| LD04 | Fail after LOD0 passes | Completed LOD0 retained in diagnostic report; failed level not reported as matched | NOT RUN |

Diagnostics are fail-fast; unexecuted checks are not reported as passed. No image bytes or proof hashes are added to the report. Native Console and IPC presentation require Creator acceptance.

### Read-only imported LOD validation

| Case | Action | Expected | Status |
|---|---|---|---|
| LV01 | Run Validate PBR LOD Package with unchanged imported package | Report selected checks for LOD0–2; no new Scene root or LODGroup | NOT RUN |
| LV02 | Run strict mode with changed imported texture or geometry | Contextual failure and detached instance cleanup | NOT RUN |
| LV03 | Cancel file/verification dialogs or change Scene during import load | No committed edits, selection unchanged | NOT RUN |
| LV04 | Compare Scene dirty flag, Undo stack, hierarchy and assets before/after validation | No authored edits; inspect deferred native destruction and asset cache behavior | NOT RUN |

Read-only refers to authored Scene/assets, not asset cache loading or temporary Node allocation. Native bounds, placement and history are not verified by this command.

### PBR LOD hierarchy integrity

| Case | Action | Expected | Status |
|---|---|---|---|
| LH01 | Create unchanged imported LOD package | Exact renderer membership, finite bounds, stable pre-snapshot fingerprint | NOT RUN |
| LH02 | Introduce imported local transform with strict geometry verification | Refuse before Scene attachment; Counts Only remains explicit | NOT RUN |
| LH03 | Swap equal-count renderer membership or modify node/mesh/material reference during setup | Refuse history snapshot; guarded rollback | NOT RUN |
| LH04 | Change bounds or root transform before snapshot | Fingerprint mismatch; no committed new hierarchy | NOT RUN |

Fingerprint is a transient reference/layout guard, not a second pixel or mesh byte proof. Native bounds are checked for finiteness and readback stability, not analytically recomputed independently. There remains a small IPC gap between readback and history snapshot.

### Existing PBR LOD Group structural audit

| Case | Action | Expected | Status |
|---|---|---|---|
| LAU01 | Select generated LOD root, audit before and after save/reopen | Valid current structure; level statistics and stored bounds, no scene/history writes | NOT RUN |
| LAU02 | Change one imported node transform or leave a material slot empty | Explicit warnings; no auto-repair | NOT RUN |
| LAU03 | Swap renderer membership between levels or invalidate stored bounds | Contextual structural failure, completed levels retained | NOT RUN |
| LAU04 | Select child/non-LOD node or change Scene/selection while requesting audit | Reject; selection and hierarchy unchanged | NOT RUN |

Audit is limited to the generated three-level structure and fixed screen ratios. No persistent baseline, original GLB content proof, independent bounds calculation or GPU checks. Native save/reopen and dirty flag acceptance remain pending.

### Persistent PBR LOD provenance baseline

| Case | Action | Expected | Status |
|---|---|---|---|
| LB01 | Create a group, save/reopen Scene, audit | Baseline matched; package and original verification tier recorded | NOT RUN |
| LB02 | Edit root placement, bounds, imported transform or mesh/material reference | Changed placement/bounds/LOD categories without auto-repair | NOT RUN |
| LB03 | Audit a pre-baseline group or corrupt metadata | Unrecorded or invalid, current structure still reported | NOT RUN |
| LB04 | Undo/Redo creation and inspect prefab/Scene serialization | Passive metadata persists with root; no runtime behavior | NOT RUN |
| LB05 | Baseline class not registered | Creation fails and new hierarchy is removed | NOT RUN |

Baseline is an editable local record, not tamper-proof or a live asset-content proof. Persistent hashes exclude transient node/component UUIDs and quantize transforms to 1e-6; verify actual save/reopen on Creator 3.8.8. Same-UUID mesh/pixel changes require separate package validation.

### Original PBR LOD package revalidation

| Case | Action | Expected | Status |
|---|---|---|---|
| LO01 | Select recorded root and exact original GLB package; choose supported strict tier | Current scene renderer content matches selected checks; original package matched | NOT RUN |
| LO02 | Choose different GLB package or root without baseline | Refuse original identity check | NOT RUN |
| LO03 | Modify mesh positions or CPU texture pixels under unchanged asset UUID | Strict content proof fails even if structural baseline matches | NOT RUN |
| LO04 | Move root, retain same geometry | Content checks may match; placement baseline reported changed separately | NOT RUN |
| LO05 | Cancel or change scene/selection/package during verification | No authored scene or baseline edits; no Undo snapshot | NOT RUN |

Requires original exact file bytes and supported CPU-readable streams. No automatic baseline refresh, independent bounds or GPU parity proof. Native acceptance pending.

### PBR LOD baseline refresh

| Case | Action | Expected | Status |
|---|---|---|---|
| LR01 | Move recorded root, reverify original package at same/higher tier, confirm refresh | Baseline matched; only metadata changes, one history snapshot | NOT RUN |
| LR02 | Choose lower tier, different package or invalid baseline | Refuse refresh | NOT RUN |
| LR03 | Initialize unrecorded group with sealed matching package | Passive baseline added after strict checks and confirmation | NOT RUN |
| LR04 | Cancel or change hierarchy after plan | No write | NOT RUN |
| LR05 | Reject snapshot after update or initialization | Restore prior metadata or request removal of new marker; report rollback failure if externally changed | NOT RUN |

Initial baseline establishes current association only, not historical origin. Native deferred component destruction, dirty flag and Undo/Redo must be verified. No automatic geometry/material repair.

### Scene-wide PBR LOD health check

| Case | Action | Expected | Status |
|---|---|---|---|
| LHC01 | Audit Scene with multiple recorded and older generated LOD roots | Per-group health and baseline counts, level totals | NOT RUN |
| LHC02 | Mix malformed marked group and custom native LOD | Marked group fails; unrelated native group skipped | NOT RUN |
| LHC03 | Change placement or material slot | Changed baseline or warning without authored edits | NOT RUN |
| LHC04 | Reach 20000 node/128 group scan limits | Explicit incomplete result, partial totals only | NOT RUN |
| LHC05 | Compare hierarchy, selection, dirty state and history before/after | No authored changes; verify native dialog and Console | NOT RUN |

Generated-layout detection is heuristic for groups without a marker. Totals exclude failed groups and are not live GPU workload. No GLB or GPU content verification. Native acceptance pending.

### Scene LOD health evidence export

Run Check Scene PBR LOD Health, choose **Export NEW JSON Report**, save outside assets if no import is desired. After save/reopen or reimport, export a second report. The file includes Scene UUID, capture time, plugin version, scan limits and structural report. Names and UUIDs are included; review before sharing.

Run `node docs/native-qa/compare-lod-health.cjs before.json after.json` from extension root. Exit 0 = unchanged reported groups/counts, 1 = changed, 2 = invalid/incomparable report. Reports must be complete, without scan limitations, same Scene UUID and scan limits. UUID changes count as removal/addition. This compares reported structure/statistics, not complete Scene bytes, GPU cost, pixel parity, or native acceptance. Store build SHA and Creator version separately with evidence.

### Native LOD health report export acceptance

| ID | Action | Expected | Status |
|---|---|---|---|
| LHE01 | Export health JSON before and after save/reopen | Valid reports; unchanged comparison for unchanged reported groups | NOT RUN |
| LHE02 | Edit one group, reimport assets, export again | Comparator reports changed group or explicitly unchanged reported structure; inspect content separately | NOT RUN |
| LHE03 | Cancel export, select existing filename, change Scene before write | No overwritten or stale report | NOT RUN |
| LHE04 | Compare different Scene or incomplete reports | Comparator refuses comparison | NOT RUN |

## PBR LOD native QA acceptance toolkit

Use a dedicated evidence folder outside the extension and project assets. The toolkit is offline and never launches Creator or certifies acceptance. It covers the selected PBR/LOD checklist sections, not all plugin QA or performance profiling.

    node docs/native-qa/lod-qa-acceptance.cjs init /absolute/path/to/qa.json /absolute/path/to/PREVIEW_BUILD.txt 3.8.8 3.0.3 editor-windows workstation-A

The generated manifest includes a full preview build SHA, plugin version, Creator and Gizmos versions, target and device label. Case IDs are section-qualified because historical checklist IDs may repeat. All cases begin NOT RUN. Edit observations, statuses (PASS, FAIL, BLOCKED, NOT RUN), and evidence paths relative to qa.json. Keep evidence in the same directory tree; no symlinks, absolute paths or traversal. Record actual steps/results, including failures. PASS and FAIL require evidence and observations; BLOCKED requires a reason. Do not mark unsupported native behavior PASS merely because strict mode rejects it unless that is the expected result for that case.

    node docs/native-qa/lod-qa-acceptance.cjs review /absolute/path/to/qa.json

Review reads evidence, calculates SHA-256, and emits a JSON summary of group coverage, failures and blockers. Exit 0 = all scoped cases reported PASS with readable evidence (human review still required), 1 = incomplete or failed cases, 2 = invalid manifest/evidence. Redirect stdout to a new review JSON if needed. The report never claims native certification, evidence authenticity, or performance acceptance. Retain raw evidence and the exact preview ZIP. For health comparisons use compare-lod-health.cjs separately. Never use a review report alone to authorize release.

### Synthetic PBR LOD QA fixture

Install Examples, then follow `GeometryGraph/NativeLodQaFixture.md`. The explicit generator creates deterministic 8/4/2 triangle reference and alternate packages without editing Scene or overwriting assets. Use the simple strip for import, provenance, audit and transaction cases; use the advanced fixture for source alignment and asymmetric PBR texture acceptance. Actual native evidence is pending.

### Native LOD camera switching evidence

Use the installed NativeLodCameraProbe on a dedicated disposable camera. Record Console JSON and visual evidence for existing AP04/LT04. Report matched/mismatch/blocked and camera restoration; do not replace native visual checks with cache readback. NOT RUN on Creator.

### Camera probe report validation

Re-run Install Examples to upgrade an unmodified j16b NativeLodCameraProbe.ts; customized copies are preserved. Set Build Sha from PREVIEW_BUILD.txt, run Play probe, save the single Console report line or JSON. Run `node docs/native-qa/validate-lod-camera-probe.cjs probe.json <full-build-sha>`. Exit 0 = matched reported evidence, 1 = review required (including legacy v1, mismatch, incomplete, wrong/missing SHA or unconfirmed restore), 2 = malformed input. The validator recomputes sample flags and sweep completeness, not native execution or GPU visibility. To link a report to a case in qa.json, add its relative path to both evidence and optional cameraProbeEvidence arrays. Review retains manually reported statuses but lists evidenceBlockers for PASS with non-matching linked probes. An absent optional link is not a certification; human visual review remains mandatory. Build SHA is operator-entered, not attested.

### Asymmetric PBR texture QA fixture

Use Create PBR LOD QA Fixture → Texture Reference / Texture Alternate and the installed GeometryGraph/NativePbrTextureQaFixture.md. The two sealed packages differ only in one albedo source quadrant, with unchanged geometry and remaining maps. CPU proof tests and quadrant checks are offline; native importer, color space, sampler and GPU response remain NOT RUN. See LX01–LX05 and related LM/LF cases.

### Native PBR LOD texture inspection

Select a generated root and run Inspect PBR LOD Textures. Save the [CocosSplinesNativeLodTextures] Console JSON for LX01–LX05/LM cases. Inspect reports actual bound material properties, shared ORM, format IDs, dimensions, compression, mipmaps, sampler fields and CPU byte representation. For supported RGBA8 views it reports the same digest domain as strict pixel proof and four storage-row quadrant samples (not GPU UV coordinates). Limits: 512 slots, 128 unique texture objects, 16 Mi pixels hashed; incomplete reports are explicit. CPU-sampler-compatible is readiness only, not equality with original GLB; unsupported/DOM-backed bytes are never read back or converted. No Scene edits or color-space/shader proof. Native NOT RUN.

### Compare native texture inspection with original GLBs

Save one [CocosSplinesNativeLodTextures] line or JSON, then run `node docs/native-qa/compare-lod-textures.cjs inspection.json /absolute/path/Original_LOD0.glb /absolute/path/assets`. Exit 0 = matched reported fields with recorded package ID association; 1 = review required; 2 = malformed/unreadable input. Original package reader validates all three GLBs. Whole-image hashes diagnose exact U/V mirrors or 180-degree rotation without accepting those alternatives; symmetric images can have ambiguous candidates. Unrecorded or legacy reports require review. Sampler enum values correspond to Creator 3.8.8. Name/reference consistency is not proof of AssetDB ownership, material-to-triangle assignment, shader/color space or GPU output. Use strict Revalidate Original separately. Evidence is operator-supplied, not native certification.

### Texture evidence links in QA manifests

For a positive texture-match case (for example pixels-sampler/LX01), include inspection.json and all three original sibling GLBs in the case's evidence array, using relative paths. Add an optional field `"textureEvidence": [{"inspection":"inspection.json","lod0":"Original_LOD0.glb"}]`. Each comparison uses the same captured buffers as SHA-256 evidence records, no subsequent file reopen; all three sibling paths must be listed. At most two links per case and sixteen unique comparisons per review. The review stores package ID, input digests, check counts, issue counts and the first sixteen issues; use compare-lod-textures.cjs for full details. A linked PASS with review-required comparison produces an evidenceBlocker without changing the manual case status. Malformed or mixed-package evidence is rejected. These optional links are intended for positive match evidence, not automated certification of expected-negative cases. No build attestation, GPU or native certification.

### PBR LOD serialization snapshots

Select the generated root and run Capture PBR LOD Serialization. Copy one [CocosSplinesLodSerialization] Console line or its JSON to before.json. Save/reopen the Scene (or perform the intended edit and Undo), reselect the same root, capture after.json. Run `node docs/native-qa/compare-lod-serialization.cjs before.json after.json`. Exit 0 = unchanged reported fields with no limitations, 1 = changed or limited, 2 = invalid/incomparable. Compare same Scene/root UUID only; identity and membership differences are separate from normalized layout/asset changes. Transform/bounds rounding uses existing 1e-6 quantization and quaternion sign canonicalization. Exact baseline record text is hashed separately. Missing material refs or invalid baseline prevent unchanged acceptance. Reports do not establish scene-file byte equality, dirty flags, actual history operations, asset content or GPU parity. Record the actual native actions, build SHA and screenshots separately. Native acceptance NOT RUN.

### Serialization sequence review

Use Capture PBR LOD Serialization for each step. For Save/Reopen, capture before saving and after reopening the same root; run `node docs/native-qa/validate-lod-serialization-sequence.cjs save-reopen before.json reopened.json`. For an edit, capture before, after the edit, after one Undo and after one Redo, then run `node docs/native-qa/validate-lod-serialization-sequence.cjs placement before.json edited.json undo.json redo.json`. Other explicit edit profiles are `bounds`, `baseline-refresh` (changed to matched, same baseline UUID) and `baseline-initialization` (unrecorded to matched). Each edit must change the intended fingerprints and no others except allowed baseline status changes. Before must equal Undo and Edited must equal Redo. Captures must have the same Scene/root UUID and plugin version, strictly increasing capture timestamps, no failed capture; limited capture never qualifies as matched. Exit 0 = matched reported sequence, 1 = review required, 2 = invalid/incomparable. Creation Undo where the root is absent is outside this same-root workflow; verify separately. Placement fingerprint includes parent, name and transforms, not just position. Record actual actions, build SHA, history and dirty flag separately. No automatic native acceptance or proof of actual history execution.

### Serialization evidence links in QA manifests

For a positive restoration case, list the raw snapshot files in `evidence`, then add `"serializationEvidence": [{"profile":"placement","snapshots":["before.json","edited.json","undo.json","redo.json"]}]`. For Save/Reopen use profile `save-reopen` and two ordered files. All filenames must be distinct within a sequence and relative to the evidence folder. At most two links per case and thirty-two unique sequences per review, each snapshot at most 64 KiB. The reviewer parses the exact hashed bytes and recomputes sequence results, checks plugin version against the manifest, and records per-step paths/hashes, drift and limitations. A linked PASS with review-required result blocks overall reported completion without changing manual status. Malformed, out-of-order or incomparable snapshots reject review. Build SHA remains operator-supplied in the manifest; snapshot version is not independent build attestation. Links are optional positive evidence only, not proof of real native actions or dirty flag/history behavior. Creation Undo that removes the root is not covered. Native acceptance NOT RUN.

### Creation Undo/Redo lifecycle evidence

Use a disposable Scene. Run Capture PBR LOD Creation Lifecycle (no selection needed) before creating a PBR LODGroup, after creation, after one Undo and after one Redo. Save one [CocosSplinesLodCreationLifecycle] Console line or JSON per step. Run `node docs/native-qa/validate-lod-creation-lifecycle.cjs before.json created.json undo.json redo.json`. Exactly one new top-level generated root must appear with captured structure and matched baseline, disappear after Undo, and return with the same UUID/fingerprints after Redo. Other root order, node/component inventory, local TRS, active/enabled state and available MeshRenderer mesh/material references must remain unchanged. Top-level generated LOD snapshots also compare bounds, membership and baseline. Limits: 256 top-level roots, 10,000 nodes, 20,000 components and depth 512; incomplete scans are invalid, limited captures require review. Exit 0 matched reported lifecycle, 1 review required, 2 invalid. This does not read arbitrary component properties, source asset contents, native history stack/dirty flags, or nested generated group-specific fields. Document actual native history operations and build separately. NOT RUN in Creator.

### Creation lifecycle evidence links in QA manifests

For a positive creation Undo/Redo case (such as automatic-group/LG03 or baseline/LB04), include all four raw Scene inventory snapshots in `evidence` and add `"creationLifecycleEvidence": [{"snapshots":["before.json","created.json","undo.json","redo.json"]}]`. The four distinct relative paths must be in that order. Review uses the exact hashed bytes, recomputes lifecycle results, checks plugin version against the manifest, and records the created root UUID, per-step paths/digests and issue counts (first sixteen detailed issues). At most two sequences per case, sixteen distinct sequences per review and 2 MiB per snapshot, subject to existing evidence totals. A linked PASS with drift, limitations or version mismatch produces an evidence blocker without rewriting the manual result. Invalid, incomplete or out-of-order evidence rejects review. The link is optional and does not substitute for Save/Reopen, source asset content, native history/dirty flag or human visual checks. Build SHA remains operator-supplied; native acceptance NOT CERTIFIED.

### Native performance budget review (isolated fixtures)

Copy `docs/native-qa/performance-review-template.json`, fill the comparison metadata and all budget tolerances (null placeholders intentionally reject). Run `node docs/native-qa/review-native-performance.cjs performance-review.json`. The tool compares 3–30 reports per build using the existing comparator, captures SHA-256 on the exact input bytes, rejects traversal/symlinks and blocks exact duplicate report bytes. Explicit wall P95 and P99 budgets are mandatory. Optional mean, tail, over-budget frame counts and work-per-frame counters may be added. For each metric allowed increase is max(maxIncreaseAbsolute, baseline median × maxIncreasePercent / 100). A supplied maxCandidateMedian is a separate hard cap. Units are those of the metric (ms, frame counts, operations/frame); lower is treated as the budget direction. Choose tolerances for the actual workload/device before testing. Zero baseline uses the absolute tolerance. Exit 0 = WITHIN_REPORTED_BUDGET, 1 = OVER_BUDGET or NOT_COMPARABLE, 2 = malformed input. Passive observation is not eligible for this gate. At most 2 MiB/report and 64 MiB total. No automatic outlier removal, independence attestation, GPU/heap/GC or rebuild timing inference. All native QA and release approval remain manual.

### Native Geometry Rebuild Probe

Re-run Install Examples. In a disposable empty Scene, attach CocosSplinesNativeGeometryRebuildProbe from Performance/NativeGeometryRebuildProbe.ts to an active identity-transform node. Set Build Sha to the full preview commit, Samples Per Curve (2–64; default 32), Warmup Cycles (1–30; default 5), Sample Cycles (3–120; default 30). Play once. It creates a private runtime-only five-knot spline and five-node extrusion graph, disables visual MeshRenderer, and runs one operation per lateUpdate: stable update (no geometry change), explicit warm rebuild (same inputs), dirty rebuild (toggle the middle knot's height). Warmup excluded. Each recorded sample includes elapsed synchronous graph-call milliseconds, separate knot mutation/refresh time, vertices/triangles from mesh metadata, mesh identity change, last graph computed/reused counters and preparation counter deltas. Stable update metrics are last evaluation, not newly computed work. Warm and dirty rebuild include synchronous mesh creation; deferred GPU upload/destruction, engine scheduling, heap/GC and draw workload are not measured. Cleanup is requested, not confirmed. Capture one [CocosSplinesNativeGeometry] Console line per fresh Play; matched means cache/mesh expectations in supplied reports only. Record actual build, machine and settings separately. No native timing or acceptance has been run.

### Native geometry rebuild budget review

Copy `docs/native-qa/geometry-review-template.json` into a dedicated evidence folder. Fill build/environment metadata and all six mandatory P95/P99 tolerances; null placeholders reject. Capture 3–30 independent fresh Play reports per build using the same NativeGeometryRebuildProbe config, exact fixture and clock. Use full Build SHA in each report. Run `node docs/native-qa/review-native-geometry.cjs geometry-review.json`. Review independently recomputes timing statistics from raw samples and checks cache/mesh expectations, per-cycle equivalent-state counts, ordered vertex/triangle counts across runs and builds, build SHA, cleanup request, matching configuration and environment. Zero P95/P99 is insufficient clock resolution, not zero cost. Stable update computed/reused are prior graph evaluation metrics. Budget allows max(absolute tolerance, baseline median × percent tolerance / 100) increase; optional candidate median cap independently enforced. Hashes cover exact input bytes; duplicate bytes block comparison, no outlier filtering. Exit 0 WITHIN_REPORTED_BUDGET; 1 OVER_BUDGET or NOT_COMPARABLE; 2 malformed input. Frame-like fields in probe timing summarize synchronous operation durations, not FPS or frame overruns. Count parity is not vertex-content parity. No native certification, GPU/heap/GC metrics or deferred cleanup confirmation. Environment and build SHA are operator-supplied.

### Native runtime LOD/chunk probe

Re-run Install Examples, attach CocosSplinesNativeLodChunkProbe (Performance/NativeLodChunkProbe.ts) to an active identity-world-transform host in an empty disposable Scene. Set full Build SHA, Chunked and With Collider independently; run all four combinations separately (collider mode requires a supported native physics backend and no parent RigidBody). The private straight five-knot ribbon uses 64 samples/curve, 256 triangles/chunk and near/far distances 20/60. Expected LOD triangle counts are 512/256/128. A cycle moves the observer at x=8 through y=35/90/35/5/5, producing 0→1→2→1→0 then explicit 0→0 rebuild. One call per lateUpdate, warmup excluded (default 3 cycles, 15 recorded cycles). Transition samples time graph.update; same-level samples time graph.rebuild. Root renderer disabled, chunk nodes follow visibility. Record total vertices/triangles, mesh count, reused meshes, max triangles/chunk, frame cache counters, collider mesh identity/count. Collider must stay full resolution and retain identity during LOD transitions; same-level explicit rebuild replaces collider by current contract. Same-level chunks must reuse all meshes; single mesh rebuild replaces the mesh. Deactivation checks chunk and collider bindings released before requesting destruction. Copy [CocosSplinesNativeLodChunk] JSON. Synchronous call duration excludes observer motion, report inspection, rendering and deferred destruction; no GPU/culling/physics cook completion or heap claims. Native acceptance NOT RUN.


### Runtime LOD/chunk evidence review and comparison

Save a single raw JSON report or Console line per fresh Play. Run `node docs/native-qa/review-native-lod-chunk.cjs validate report.json <full-build-sha>` to recompute all five steps, reported timing summaries, mesh/cache/collider predicates and binding cleanup. Startup failure and incomplete or mismatched reports require review. Copy `lod-chunk-comparison-template.json` into the evidence folder, enter both full build SHAs and exact environment fields, and list 3–30 independent reports per build. Run `node docs/native-qa/review-native-lod-chunk.cjs compare manifest.json`. Compare each chunk/collider configuration separately, with identical workload, clock, geometry/reuse counts and environment. Duplicate report bytes, zero P95/P99, mismatches or missing cleanup block comparison. Per-step median of run summaries and min/max ranges are reported, with candidate minus baseline milliseconds; no automatic performance pass or speedup claim. Exit 0 = matched/comparable reported evidence, 1 = review required/not comparable, 2 = malformed input. Relative regular files only, no traversal or symlinks, 256 KiB per report. Timing is synchronous CPU call duration, not frame FPS, GPU or physics-cook completion. Environment, run independence and SHA remain operator assertions; native acceptance NOT CERTIFIED.


### Runtime LOD/chunk acceptance matrix (optional manifest evidence)

In a manifest created by `lod-qa-acceptance.cjs init`, add a top-level `runtimeLodChunkEvidence` array with four entries, each of the form `{"path":"chunk-off-collider-off.json","chunked":false,"collider":false}`. List each Boolean combination exactly once, with distinct relative paths. Keep the original PBR checklist unchanged. Run `lod-qa-acceptance.cjs review qa.json`. The optional matrix reviews exact hashed report bytes, verifies build and declared configuration, and blocks overall reported completion for missing, duplicate or unmatched evidence. Invalid input rejects review. Older manifests without this field retain existing scope and behavior. This matrix is not a native performance budget or native certification; operator must capture genuine Play reports and review visual/physics behavior separately.


### Runtime LOD/chunk performance budget gate

Copy `lod-chunk-budget-template.json` into the evidence folder. Fill both build SHAs, exact environment, 3–30 fresh Play reports per build for one chunk/collider configuration, and all ten mandatory tolerance pairs (null deliberately rejects). Step indices 0–4 are 0→1, 1→2, 2→1, 1→0 and explicit 0→0 rebuild. Each step requires P95 and P99; optional meanMs, p50Ms and maxMs rules are supported. For each metric, allowed increase in milliseconds is max(maxIncreaseAbsolute, baseline median × maxIncreasePercent / 100). An optional maxCandidateMedian is an independent hard cap in milliseconds. Choose budgets before collecting samples. Run `node docs/native-qa/review-native-lod-chunk.cjs budget manifest.json`. Exit 0 WITHIN_REPORTED_BUDGET, 1 OVER_BUDGET or NOT_COMPARABLE, 2 invalid input. Non-comparable evidence never evaluates budgets. No aggregate average hides a failing step. The existing compare/validate commands retain their semantics. Hashes cover raw file bytes. No native acceptance or GPU/physics/frame-time certification.


### Runtime LOD/chunk performance budget matrix

Copy `lod-chunk-budget-matrix-template.json` into the evidence folder and fill the shared build SHAs, exact environment, all four configurations and each configuration's ten mandatory P95/P99 tolerance pairs (null placeholders deliberately reject). Use 3–30 independent Play reports per build per configuration (24–240 reports total). Keep fixture sample/warmup counts and clock identical across the matrix. Each configuration compares only its own baseline and candidate; there is no cross-configuration performance ranking. Distinct relative report paths are mandatory globally; duplicate bytes, mismatched declared configuration, incompatible workload/clock or invalid evidence prevent a matrix pass. Run `node docs/native-qa/review-native-lod-chunk.cjs budget-matrix manifest.json`. Exit 0 WITHIN_REPORTED_BUDGET, 1 OVER_BUDGET or NOT_COMPARABLE, 2 malformed input. NOT_COMPARABLE takes precedence, while other configurations retain their individual results. A single failing budget fails an otherwise comparable matrix. Raw report size is at most 256 KiB and total evidence at most 60 MiB. No native certification or default performance thresholds.


### Native Multi-Junction Join QA evidence

In a disposable Creator 3.8.8 Scene, use Extension > Cocos Splines > Capture Join QA Snapshot before Join, after successful Join, after one Undo, after one Redo, and optionally after creating a prefab from the result and adding exactly one instance to the same Scene (retain the original). Copy each `[CocosSplinesJoinQa]` Console line to a distinct file. Run `node docs/native-qa/validate-join-qa.cjs before.json joined.json undo.json redo.json [prefab-instance.json]`. Capture includes up to 256 spline containers, 128 direct-child knots each, 20000 Scene nodes; hashes of scoped authored/resolved geometry, settings, root local placement, knot identity and Junction lease. Prefab comparison ignores instance UUID/placement, compares content hash. Undo/Redo requires same spline identities and no scoped collateral drift; changed identity is review-required, not necessarily a native defect. Exit 0 matched reported sequence, 1 review-required, 2 malformed input. Preserve the actual Join transaction log, PREVIEW_BUILD.txt, Creator/Gizmos versions and visual observations separately. This does not prove arbitrary Scene properties, native history operations, prefab asset serialization or override persistence; those require human/native checks. NOT_CERTIFIED.


### Join Plan / Generated Geometry Parity

Multi-Junction Join emits `[CocosSplinesJoinGeometryParity]` after successful commit and readback. Save the raw line to `join-geometry.json`; run `node docs/native-qa/validate-join-geometry.cjs join-geometry.json`. Compares ordered authored and natural resolved positions/tangents/modes, local root TRS (quaternion sign equivalence), parent, settings and independent Broken hierarchy. Fixed component tolerance 1e-5 + 1e-7 × max(abs(expected),abs(actual)) accommodates float32 readback; no continuous world geometry certificate. Exit 0 matched reported geometry, 1 review-required, 2 malformed. Evidence unavailable or mismatched never rolls back a committed Join; review separately. No asset persistence, appearance parity or native acceptance proof. NOT_CERTIFIED.


### Prefab root-position override / Save-Reopen evidence

Use the existing Capture Join QA Snapshot menu in a disposable Creator 3.8.8 Scene. Keep the original joined spline plus two instances of the same prefab (target and untouched control). Capture baseline; change only target root local position to a known distinct value and capture overridden; save, close/reopen the same Scene and capture reopened; revert the position override using Creator and capture reverted; save and reopen again and capture reopened-reverted. Keep UUIDs and parent identities stable. Fill `join-prefab-override-template.json` with full build SHA, operator-recorded prefab asset UUID, the three spline UUIDs, target local XYZ and five distinct relative snapshot paths. Run `node docs/native-qa/validate-join-prefab-override.cjs manifest.json`. Exit 0 matched-reported-override-sequence, 1 review-required, 2 malformed. Extended snapshots include placement vectors and topologyHash; old v1 lifecycle reviews remain supported, but this reviewer requires the new fields. Placement hashes are recomputed; other content/topology hashes are compared as reported. Exact hashes across reopen and revert are deliberately conservative, changed UUIDs or float representations require review. Only root local position override is evaluated; no knot override, native prefab association, file serialization, actual Save/Reopen, override metadata, or asset UUID verification. Record screenshots/Creator operations and PREVIEW_BUILD.txt separately. NOT_CERTIFIED.


### Prefab Knot Position / Tangent Override

Use `join-prefab-knot-override-template.json` with the existing `validate-join-prefab-override.cjs` command. At each of the same five stages select exactly the target instance SplineContainer root before Capture Join QA Snapshot, so its contentDetail is included. Set zero-based knotIndex (natural hierarchy order, open non-reversed), knotField to position, tangentIn or tangentOut, and overrideValue to the intended local vector. Change exactly one field per sequence, using enabled Broken knots, container-local tangents and no handle nodes. The override must change effective geometry after dimension projection. The reviewer recomputes the target content hash, verifies baseline resolved controls, allows float tolerance on the specified field, independently projects the changed resolved vector to XY/XZ as applicable, and requires all other content unchanged. Original/control and other spline identities, placement and Junction fingerprints remain unchanged. Reopen and revert hashes are exact conservative comparisons. Existing root-position manifests work unchanged. Selected detail is bounded by the existing 256 KiB snapshot cap; oversized captures reject. Asset association and actual native override metadata/actions remain operator assertions; NOT_CERTIFIED.


### Prefab asset association evidence (opt-in)

Set `requirePrefabAssociation: true` in either override manifest to require reported linkage. New Join QA snapshots read Creator 3.8.8 engine-internal `Node.prefab`, `PrefabInfo.root`, `asset._uuid`, and `fileId` without writing them. Only complete root-owned direct Knot mappings are supported; absent/partial metadata, nested roots, duplicate file IDs or inaccessible getter return unavailable (explicit null prefab is unlinked). The target and control must report the manifest asset UUID and identical ordered root/knot file IDs at baseline, with stable association across all five stages. Original can be unlinked or linked to the same mapping; unavailable original blocks the opt-in review. Old manifests omit the flag and retain previous behavior. Reported linkage is not asset database existence or serialized prefab file proof; native metadata/Save/Reopen must still be observed on actual Creator. No runtime API change. NOT_CERTIFIED.

## Authoring Group / Asset Package acceptance

See [Authoring Package acceptance matrix](authoring-package-acceptance.md). The headless V1–V25 fixture matrix does not certify native asset importers, Physics, Undo/Redo or Prefab persistence.

### Adaptive Resample native QA
See [ADAPTIVE_QA_REVIEW.md](ADAPTIVE_QA_REVIEW.md) for the AR01–AR10 offline manifest and evidence review; native acceptance NOT RUN.

### Population Diagnostics native QA
See [POPULATION_QA_REVIEW.md](POPULATION_QA_REVIEW.md) for PD01–PD10 offline CSV evidence review. Native acceptance NOT RUN.

### Population Graph performance baseline
See [POPULATION_PERFORMANCE.md](POPULATION_PERFORMANCE.md) for the headless benchmark and report interpretation. NOT_CERTIFIED.

### Native Population review
See [POPULATION_PERFORMANCE.md](POPULATION_PERFORMANCE.md) for `review-native-population.cjs init` and `review` workflow (NP01–NP20). Observational comparisons only; native acceptance remains NOT_CERTIFIED.

### Native Population budget gate
See [POPULATION_PERFORMANCE.md](POPULATION_PERFORMANCE.md). `gate-native-population.cjs init budgets.json` creates explicit null placeholders; `check manifest.json budgets.json result.json` revalidates raw reports and applies P95/P99 per-case budgets. No native approval.

### Population native acceptance pack
See [POPULATION_ACCEPTANCE.md](POPULATION_ACCEPTANCE.md) for the combined functional/performance evidence workflow and manual review checklist.

### Native Train performance review
See [TRAIN_PERFORMANCE.md](TRAIN_PERFORMANCE.md) for the NT01–NT16 matrix and `review-native-train.cjs`. Reported comparisons only; native acceptance NOT_CERTIFIED.

### Native Train budget gate
See [TRAIN_PERFORMANCE.md](TRAIN_PERFORMANCE.md). `gate-native-train.cjs init budgets.json` creates 48 unfilled per-case Cold Seek/P95/P99 thresholds. `check manifest.json budgets.json result.json` independently re-reads all raw evidence and requires performance.now; no release certification.

### Native Train acceptance pack
See [TRAIN_ACCEPTANCE.md](TRAIN_ACCEPTANCE.md) for the combined NT01–NT16 raw performance/budget matrix and 12 candidate-build manual observations. `review-native-train-acceptance.cjs` never grants native certification or release approval.

## Frozen-frame native diagnostic

See [FROZEN_FRAME_ACCEPTANCE.md](FROZEN_FRAME_ACCEPTANCE.md) for the six-case operator-owned scene probe and offline evidence reviewer. Native NOT RUN; no automatic certification.

## Native frozen-frame readback

See [FROZEN_FRAME_ACCEPTANCE.md](FROZEN_FRAME_ACCEPTANCE.md) and `review-frozen-frame-readback.cjs` for eight-cell sampled readback review. Native NOT RUN.

## Broadphase scheduler evidence review

`node docs/native-qa/review-native-broadphase.cjs report.json` accepts schema v2 JSON or one tagged Console line, up to 2 MiB. Validates fixture config/caps, ordered sample indices, owner IDs, impossible-prefix and contact classification, aggregate accounting, timing summaries, cleanup and recovery. Recomputes service distribution and trace SHA-256 separately from input SHA-256. Blocks incomplete/canceled runs, insufficient clock resolution and legacy v1 missing owner IDs. Exit 0 CONSISTENT_REPORTED_EVIDENCE; 1 NOT_REVIEWABLE; 2 malformed. No native origin, independence, held-owner geometry or device attestation. Retain all reports and operator environment metadata. Budget comparison and manual acceptance remain separate.

## Native broadphase performance budget comparison

Copy `docs/native-qa/broadphase-budget-template.json` to an evidence folder. Fill both exact build SHA and every environment field, choose explicit budget tolerances **before** collecting 3–30 fresh Play reports per build, same mode/policy/owner count/warmup/samples/clock. Both builds need probe schema v2. Run `node docs/native-qa/review-native-broadphase-budget.cjs manifest.json`. Required budgets: scheduler P95/P99 (lower), completed (higher), never-served (lower). For mixed-recovery add unrecovered and recoveryWindowPenaltyFrames rules (lower): null recovery is penalized as observation-window length + 1, not actual latency. Optional metrics include max wait, empty frames, exhaustion, total cell/candidate work and engine delta P95. Allowed regression = max(absolute tolerance, baseline median × percent / 100). Optional candidateBound is max for lower-is-better or min for higher-is-better. Null placeholders reject. Median of each run's metric, min/max retained. Within-build trace equality required; requireTraceParity defaults to true in template for pure performance changes, explicitly set false for intended scheduling changes and review service budgets. Exact duplicate bytes or canonical report payloads blocked, paths relative/no traversal or symlinks, up to 2 MiB/file and 64 MiB total. Exit 0 WITHIN_REPORTED_BUDGET; 1 OVER_BUDGET/NOT_COMPARABLE; 2 malformed. No native attestation, independence proof, runtime FPS or release approval. Do not omit failed runs.

## Native broadphase acceptance matrix (NOT RUN)

Create an acceptance manifest with `node docs/native-qa/review-native-broadphase-acceptance.cjs init acceptance.json`. Fill baseline/candidate SHA, operator, environment and workload. One manifest covers one owner count (64, 256 or 1024); repeat for all three, on each intended target/device. All nine mode × policy cases must reference raw budget manifests from the preceding procedure (3–30 reports per build per case, at least 54 reports per owner count). Keep null for unrun cases. Do not substitute a precomputed budget result. All cases must use the same sample/warmup count, environment and clock. Each budget manifest may choose its own explicit tolerances.

Manual observations start NOT RUN:

| Check | Required operator evidence |
| --- | --- |
| install-and-import | Exact preview install, Gizmos dependency, component import |
| clean-console | No metadata warnings, missing scripts, or unexpected errors |
| build-and-environment | PREVIEW_BUILD SHA and actual device/Creator settings |
| independent-play-runs | Fresh Play runs, no selective omission |
| sparse-and-dense-fixtures | Workloads run and reported predicates reviewed |
| mixed-recovery-transition | Changed requests at midpoint, recovery trace reviewed |
| budget-and-hold-diagnostics | Hard limits and fail-closed diagnostic holds reviewed |
| cancel-disable-destroy | Cancellation, disable, destroy and restart tested |
| isolated-registry-cleanup | Private registry zero and unrelated scene owners untouched |
| production-traffic-smoke | Actual representative follower/traffic scene behavior checked; diagnostic scheduler is not clearance authority |

Set PASS/FAIL only with notes and independent log/text/image evidence; BLOCKED needs notes; NOT RUN has no evidence. Paths relative to manifest, no traversal/symlinks. Review with `node docs/native-qa/review-native-broadphase-acceptance.cjs review acceptance.json result.json`. Result must not already exist. Recompute raw budget reports, reject duplicate report evidence across cases, compare SHA/config/environment, retain input hashes, block incomplete or over-budget cases. Exit 0 REPORTED_READY_FOR_MANUAL_REVIEW, 1 INCOMPLETE_OR_INCONSISTENT, 2 malformed. This is an evidence package for manual review, not native certification or release approval. No actual native tests have been run by this tool, and N01–N10 remain separate.

## Native Roll LOD acceptance (RL01–RL10, NOT RUN)

`node docs/native-qa/review-native-roll-lod.cjs init PREVIEW_BUILD.txt manifest.json` creates a NOT RUN manifest. Capture separate Open Ribbon and Closed Extrude probe logs with exact build SHA and distinct labels. Fill cpuLogs.open/closed, environment and ten manual cases using relative paths. RL01/02 PASS must cite their own matched raw log. `node docs/native-qa/review-native-roll-lod.cjs review manifest.json` independently checks all 12 observations in each raw report, fixed topology, count consistency, cleanup and evidence SHA-256; blocks duplicate logs/labels, wrong builds and missing evidence. Exit 0 READY_FOR_HUMAN_REVIEW, 1 incomplete/inconsistent, 2 malformed. No actual native origin, session independence, GPU/Physics certification or release approval. See examples/installable/GeometryGraph/RollLOD/NativeRollLodQA.md.

## Roll LOD compatibility matrix (RC01–RC12, NOT RUN)

See [Roll LOD compatibility QA](ROLL_LOD_COMPATIBILITY_QA.md). The Core regression suite emits a deterministic 44-case synthetic matrix (42 preset/density/metric combinations + two UV fallback cases), including glTF stream and material group checks. RC01–RC12 are separate manual native cases; do not treat synthetic success as native evidence or replace the RL01–RL10 probe review.

## Route Optimization acceptance

See [ROUTE_OPTIMIZATION_ACCEPTANCE.md](ROUTE_OPTIMIZATION_ACCEPTANCE.md) for RO01–RO10. Native NOT RUN; headless graph tests do not certify Creator.

Route runtime evidence: see RO15–RO16 in [ROUTE_OPTIMIZATION_ACCEPTANCE.md](ROUTE_OPTIMIZATION_ACCEPTANCE.md) and run `node docs/native-qa/compare-route-itinerary.cjs BEFORE.json AFTER.json`. Reported observations only, not native acceptance.

Route trace: `node docs/native-qa/analyze-route-trace.cjs TRACE.json` (RO17–RO18). Retained tick-clock estimates only; native NOT RUN.

Trace viewer: `node docs/native-qa/view-route-trace.cjs TRACE.json > report.html` creates a standalone script-free offline report (RO19).

Trace comparison: `node docs/native-qa/compare-route-traces.cjs BEFORE.json AFTER.json` (RO20). Descriptive equal-window deltas only; no native or performance verdict.

Route diagnostics end-to-end: RO21 in [ROUTE_OPTIMIZATION_ACCEPTANCE.md](ROUTE_OPTIMIZATION_ACCEPTANCE.md) covers actual runtime exports through offline CLI analysis/view/comparison. Headless only; native NOT RUN.

## Lane Mapping acceptance (LM01–LM10, NOT RUN)

Use the standalone Traffic/LaneMappingExample.ts and PortableLaneMappingV32.json from Install Examples. Follow Traffic/LaneMappingSetup.md. On the actual candidate build, record Creator 3.8.8, Gizmos version, OS, device and operator; execute all ten cases. Save independent logs/notes/screenshots for each reported PASS/FAIL. For LM09, export the imported pristine five-root fixture as V32 in its original order before the round-trip and again after re-import; save both raw JSON files separately (identical bytes are permitted). Record V31 refusal, Undo/Redo and Console behavior separately in LM09 notes/evidence. Do not fabricate evidence or use CI logs as a native run.

Create a manifest: `node docs/native-qa/review-lane-mapping.cjs init FULL_BUILD_SHA manifest.json`. Fill environment, cases and roundTrip.before/after with paths relative to the manifest folder; NOT RUN must have empty notes/evidence, BLOCKED needs notes. Review: `node docs/native-qa/review-lane-mapping.cjs review manifest.json result.json`. No output overwrite; exit 0 = REPORTED_READY_FOR_MANUAL_REVIEW, 1 = INCOMPLETE_OR_INCONSISTENT, 2 = malformed or I/O error. Review checks fixture parity and before/after V32 parity, path safety, bounded inputs and SHA-256; it cannot authenticate native origin or certify gameplay, visual continuity or release readiness. All ten native cases remain NOT RUN until performed.

## Consolidated V2 evidence inventory (Q1d)

See [V2 readiness / Q1d](../V2_RELEASE_READINESS_VI.md) for the cross-feature evidence index and suggested native execution order. [Network API guide](../SPLINE_NETWORK_V2_VI.md) covers Lane Mapping authoring, read-only queries, runtime lifecycle and cache limits. Each fixture retains its own manifest, status and evidence requirements. No case is promoted from NOT RUN by documentation or headless CI.
