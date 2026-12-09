# Native Roll QA — Cocos Creator 3.8.8

Status: NOT RUN. Requires the matching Cocos Splines v2 preview and Cocos Gizmos.

Install Examples, create an Example Gallery in an empty 3D Scene, select GeometryGraphRollQa and press Play. Six transient meshes are named RR01–RR06. Copy the full Console line starting [Cocos Splines Roll QA]. CPU probe PASS does not certify GPU appearance, Editor Undo/Redo or scene serialization.

| ID | Graph preset | Samples Per Curve | Source / renderer | Expected |
| --- | --- | ---: | --- | --- |
| RR01 | RollQaCoarseRibbon.json | 2 | open straight | warning, intentionally coarse |
| RR02 | RollQaAdaptiveRibbon.json | 2 | open straight | zero over-budget intervals |
| RR03 | RollQaFrameExtrude.json | 2 | open straight | zero over-budget intervals |
| RR04 | RollQaDifferentialExtrude.json | 2 | open straight | zero over-budget intervals |
| RR05 | RollQaClosedExtrude.json | 8 | closed four-knot | zero over-budget intervals, seam error <= 1e-6 |
| RR06 | RollQaMirroredRibbon.json | 2 | open straight; renderer scale (-1,1,1) | zero over-budget intervals |

Visual checks (record PASS/FAIL/NOT RUN separately):
- RR01 vs RR02: compare hidden-turn aliasing with adaptive refinement; the intentionally coarse reference is not a quality target.
- RR03 vs RR04: same topology/positions and material; inspect highlight continuity under a directional light. Hard edges remain.
- RR05: inspect closed seam from several angles; no end caps.
- RR06: inspect front/back culling and cap orientation; compare against RR02. CPU local winding parity alone does not prove GPU negative-scale culling.
- RR07: Stop Play. Temporary Gallery nodes disappear; no authored asset changes.

Persistent Edit Mode checks:
1. Create a separate SplineContainer (two straight knots about 8 units apart, or four distinct closed knots for RR05). Add a child with MeshRenderer and SplineGeometryGraphRenderer, assign the source, paste a preset into local Graph JSON, set Samples Per Curve per table and Rebuild. For RR06 set the renderer child scale, not the source spline scale.
2. RR08: select Transform in Visual Graph, drag an interior roll key (RR02), release, Undo, Redo. Record graphJson before/after; one release should be one edit. Verify rebuilt mesh and restored key.
3. RR09: on RR05 change the final degrees from 360 to 361. Rebuild must reject the invalid closed curve and retain the last good mesh. Undo or restore 360, rebuild and verify recovery.
4. RR10: save the test scene, reopen, rebuild and verify settings, keys, mesh and source references. Do not use runtime Gallery nodes for this check.
5. RR11: set a Resample downstream of Adaptive on RR02, expect explicit error and last-good mesh; move Resample before Transform and rebuild.
6. RR12: reinstall examples after editing a copied preset; verify custom contents and .meta UUID stay unchanged. Older installed docs may remain unchanged; read this new guide directly.

Evidence: record Creator version, plugin commit, platform/GPU, date, CPU probe line, screenshot or short video for RR01–RR06, and PASS/FAIL/NOT RUN per check with actual error text. A headless mock is not native evidence.

## Evidence review (from installed extension directory)

Use Node.js from the extension root, not the installed assets folder:

```sh
node docs/native-qa/review-native-roll.cjs init PREVIEW_BUILD.txt roll-review.json
node docs/native-qa/review-native-roll.cjs review roll-review.json
```

Fill environment, save exactly one CPU Console line to a local file, set `cpuLog` to its relative path, and fill all RR01–RR12 manual statuses, observations and relative evidence paths. Keep files next to the manifest or in subfolders. Review hashes captured evidence, checks CPU counts/budget/seam consistency and reports INCOMPLETE, REVIEW_REQUIRED or READY_FOR_HUMAN_REVIEW. None certifies native acceptance or authenticates the declared build. Exit 0 means ready for human review, 1 incomplete/review required, 2 invalid input. No files are overwritten. Screenshots and videos still require human inspection.
