# Population Diagnostics native evidence reviewer

PD01–PD10 remain NOT RUN until executed in native Creator 3.8.8. This Node.js CLI checks reported evidence offline, never certifies native behavior.

Create an evidence folder outside the extension. Save environment.json with buildSha (40 hex characters from PREVIEW_BUILD.txt), creator, gizmos, pluginVersion, os and scene. Run from the extension:

```sh
node docs/native-qa/population-qa-acceptance.cjs init /path/to/evidence/environment.json /path/to/evidence/manifest.json
node docs/native-qa/population-qa-acceptance.cjs review /path/to/evidence/manifest.json /path/to/evidence/report.json
```

Use new output filenames; existing files are never overwritten. Review returns 0 for complete internally consistent reported PASS, otherwise nonzero. The result always says NOT_CERTIFIED.

Fill status, observations, evidence (relative paths), csv (role-to-path), checks per case. PASS requires distinct specified CSV captures and a non-CSV observation log/screenshot. FAIL requires observations/evidence; BLOCKED needs a reason; NOT RUN has no captures/checks.

Follow Population/Diagnostics/PopulationDiagnosticsSetup.md. For the reviewer use ordinary weights [0,1] and two valid slots for all ordinary cases except PD02; use clean ordinary Count=200 for PD08, and PD01 baseline for PD09, changing Count to 7 after non-mutation checks.

| Case | CSV roles | Reported checks |
|---|---|---|
| PD01 | report | spawnedCount: 6, onlyPrefabB: true |
| PD02 | report | nullSlotRetained: true (otherwise BLOCKED) |
| PD03 | report | spawnedCount: 0 |
| PD04, PD05 | report | none beyond CSV and observations |
| PD06 | report | stages, spawnedCount: 2, onlyPrefabB: true |
| PD07 | first, repeat | firstStages, repeatStages, nodesBefore, nodesAfter |
| PD08 | graph, large | focused4, focused1, cleared, focused199, whiteTicks, boundedDrawing: true |
| PD09 | before, after, refreshed | nodesBefore, nodesAfter, undoBefore, undoAfter, authoringUnchanged, missingIndexError, oldFocusInvalidated: true for the three Boolean checks |
| PD10 | before, reopened | spawnedCount: 2; onlyPrefabB, labelSettingsPersisted, focusNotPersisted, peerRestored: true |

Transcribe stage rows as [id,input,output,rejected] in Inspector order excluding source. PD09 counters are taken before/after Analyze/Inspect/Clear and invalid index, before changing Count to 7 for refreshed. PD07 counters cover repeated Analyze only. Use separate capture files even when identical.

Ordinary checks compare exact candidate indexes, reasons, slots and expected line positions/progress, but do not prescribe an absolute footprint radius. Repeated captures compare radius too. Graph cases compare all numeric fields with the deterministic reference (absolute tolerance 1e-5). CSV accepts BOM, LF/CRLF and decimal/exponent numeric fields; no quoting or blank rows. Duplicate/out-of-order indexes, malformed slots, invalid numbers and oversized input fail. Reason totals and prefab histograms are recomputed; stage counts, focus, Undo and serialization checks are reported by the operator, not inferred from screenshots. SHA-256 identifies bytes, not provenance. Review native screenshots/logs manually; no automatic release or native acceptance.

## Inspector evidence capture (V2)
After Analyze Placement, choose **Select QA Evidence JSON**, copy the read-only text and save to a new .json evidence file. It contains schema `cocos-splines/placement-evidence/v1`, selected Node UUID, extension version, preview SHA when available (null in a source checkout or non-preview package), UTC capture time, mode, totals, reason/variant counts, stage tuples and the exact CSV. It is one historical planned snapshot, not a live census; re-analyze after changes. Selecting text does not write files or mutate Scene. Current manifest reviewer still takes CSV roles; save the `csv` string as CSV and copy `stages` to the reported stage checks. Keep JSON as supporting evidence alongside actual screenshots/logs. Direct JSON manifest ingestion and snapshot drift tooling are follow-up work. Native evidence is not certified.
