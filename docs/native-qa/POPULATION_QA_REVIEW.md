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
After Analyze Placement, choose **Select QA Evidence JSON**, copy the read-only text and save to a new .json evidence file. It contains schema `cocos-splines/placement-evidence/v1`, selected Node UUID, extension version, preview SHA when available (null in a source checkout or non-preview package), UTC capture time, mode, totals, reason/variant counts, stage tuples and the exact CSV. It is one historical planned snapshot, not a live census; re-analyze after changes. Selecting text does not write files or mutate Scene. The reviewer accepts the JSON directly through an optional `json` role-to-path map. Keep actual screenshots/logs as independent evidence. Use the offline snapshot diff described below to compare two captures. Native evidence is not certified.

## Direct JSON review (same manifest v1)
Use `json: {"report":"PD06-report.json"}` in place of `csv: {"report":"PD06-report.csv"}`, listing the capture path in evidence. For each role choose exactly one format; mixed CSV/JSON roles are allowed and old manifests remain valid. New init includes both maps. PD06 and PD07 stage checks are derived from JSON; omit the corresponding manual stage keys or provide identical values. PD08/PD10 graph captures also require exact fixture stages. The reviewer recomputes summary counts/slots from the embedded CSV, checks stage flow, requires the expected mode, matches full SHA and plugin version to the environment, and checks Node UUID/time order for repeated JSON captures in PD07/PD09/PD10. Null build SHA cannot qualify as native evidence; use a CI preview. Separate capture paths and an independent non-CSV/non-JSON observation file are required for JSON PASS cases. Mixed-format sequences only compare metadata between JSON captures. This verifies reported data consistency, not authenticity, actual Editor actions, or native certification. General snapshot comparison is separate.

## Placement Snapshot Diff
Save two captures from Analyze Placement (CSV or QA Evidence JSON), then run:

```sh
node docs/native-qa/placement-snapshot-diff.cjs before.json after.json diff.json
```

Output is a new JSON file; existing files are never overwritten. Exit 0 = no detected change, 1 = changes found (report written), 2 = invalid input or I/O failure. Mixed CSV/JSON is supported. JSON uses the same strict parser as the native reviewer; no environment manifest required. Null SHA, changed builds/versions or reversed capture dates are warnings, not a claim of same environment. Different JSON Node UUIDs reject by default; pass `--allow-different-node` for intentional comparison. Candidate index is only nominal correspondence, NOT persistent object identity; changing Count/distribution may relocate every index. Never use the report to infer actual Node lifetime or prefab asset identity.

The report gives added/removed/changed/unchanged indexes, acceptance transitions among shared indexes, reason transitions, accepted-to-accepted prefab slot changes, World Euclidean displacement, progress and radius drift, reason/variant count deltas, maximum raw drift, and graph stage additions/removals/count deltas/order changes where both inputs are graph JSON. Different known modes are changes. Graph stages are matched by authored ID, not stage type or graph topology proof. CSV cannot verify mode, stage counts or identity. Default absolute tolerance 1e-5 for position distance/progress/radius; override with `--tolerance N` (0–1). Metadata warnings alone do not mark candidate differences. Inputs are bounded regular files; output includes SHA-256, not proof of provenance. No Scene changes or native certification.
