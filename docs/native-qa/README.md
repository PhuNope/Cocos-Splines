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
