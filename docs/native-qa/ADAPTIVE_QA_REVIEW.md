# Adaptive Resample native evidence reviewer
Status: AR01–AR10 NOT RUN until a real native session records evidence. Run using Node.js from the built extension (dist must exist).
Create an evidence directory outside the extension. Save environment.json with full 40-character buildSha (from PREVIEW_BUILD.txt), creator, gizmos, pluginVersion, os, scene strings. Then:
```sh
node docs/native-qa/adaptive-qa-acceptance.cjs init /path/to/evidence/environment.json /path/to/evidence/manifest.json
node docs/native-qa/adaptive-qa-acceptance.cjs review /path/to/evidence/manifest.json /path/to/evidence/report.json
```
Output must not already exist; use a new filename for reruns. Review exits nonzero for incomplete/inconsistent reports. No automatic release or certification.
For each case edit status (NOT RUN / PASS / FAIL / BLOCKED), observations, evidence (relative forward-slash paths), geometry (role to path) and checks. Export Cocos Splines JSON, not authoring JSON. Keep separate capture files even if identical. Add an actual screenshot/log with Inspector and manual observations; hashes identify bytes, not authenticity.
| Case | Geometry roles | Reported checks |
|---|---|---|
| AR01–AR04, AR06 | sourceBefore, sourceAfter, copyAfter | continuous: "within", protectedCorners: number |
| AR05 | sourceBefore, sourceAfter, copyLocal, copyWorld | localContinuous/worldContinuous: "within", localProtectedCorners: 0, worldProtectedCorners: 1 |
| AR07 | sourceBefore, sourceAfter | outcome: "rejected", error, siblingsBefore/After, undoBefore/After |
| AR08 | none | cornerVisibility, continuousLocked, previousModeRestored: true |
| AR09 | sourceBefore, sourceAfter, copyAfter, copyRedo, copyReopened | continuous: "within", undoRemoved, redoRestored, saveReopened: true, undoBefore/After |
| AR10 | sourceBefore, sourceAfter; success adds copyAfter, sourceEdited, copyAfterSourceEdit | outcome: "success" or "rejected", worldLinear: nine finite numbers; success continuous: "within"; rejection error and sibling/undo counters |
SourceBefore/After refer to immediately before/after creation, not the intentional later source edit in AR10. AR09 source and copy exports must represent the same case throughout. Geometry exports cover resolved local controls, dimension, seam, local transform, count and order; they do not contain all authoring fields, parent world transforms or Undo history. Absolute comparison threshold 1e-7 in serialized coordinates and quaternion sign equivalence. This is a drift check, not a continuous positional proof or tangent-angle certification. Reported checks are human observations; verify the actual screenshots, corner directions, selected metric, proof and native lifecycle separately. No native PASS is inferred from a headless report, even if all ten cases report PASS.
