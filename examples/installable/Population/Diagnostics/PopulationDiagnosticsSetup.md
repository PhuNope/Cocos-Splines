# Population Placement Diagnostics — Creator 3.8.8
Status: **NOT RUN in native Creator**. This is a reproducible manual Scene recipe, not a pre-authored Scene or script. Install Examples adds the files without overwriting your edits.

## Setup
Use a disposable Scene with identity parent transforms. Import DiagnosticsLine10.json via SplineContainer > Cocos Splines JSON > Import JSON as new Spline. It is an open straight 3D spline from (0,0,0) to (10,0,0). Create two visually distinct centered static prefab assets A and B (e.g. colored cubes), with no extra scripts or random behavior. Create an active Object Controller B on a separate Node, assign the spline, and set Prefabs=[A,B]. Set Count=6, Include End Point=true, Start/End Progress=0/1, align=false, offsets/jitter=0, Scale Multiplier=1, Spawn On Start=false, Rebuild On Change=false, useObjectPool=false. Clear other modifiers, noise, filters, peers and Collider references. Set Seed=12345. Keep controller/root/parent transforms identity. Each ordinary test starts from this baseline unless stated. World X positions should be 0,2,4,6,8,10 within native floating point tolerance.

Use Analyze Placement and Select CSV (Ctrl+C, paste into a .csv file). The report is a planned snapshot, not a live spawned-node census. A rejected candidate has a blank prefab_slot. Candidate indexes are original zero-based indexes, not renumbered survivors. Enable Show Placement Gizmos for the selected controller. Enable Show Placement Indices to draw World XY digits; use a front view for readability. Inspect an index, then Clear. All inspection steps should leave generated Nodes, serialized authoring and history unchanged.

## Acceptance matrix PD01–PD10
| ID | Settings/action | Expected |
|---|---|---|
| PD01 | Ordinary baseline, Use Prefab Weights=true, weights [0,1] | 6 accepted; only slot 1:6. Respawn yields six B instances; indexes 0–5. |
| PD02 | Ordinary Prefabs=[A,null,B], weights [0,0,1] | 6 accepted; only authored slot 2:6. If Creator will not retain a null slot, record BLOCKED rather than changing the expected index. Restore [A,B] before later cases. |
| PD03 | Ordinary Enable Population Rules=true, Density=0, empty density keys and exclusions | 6 density rejections, no accepted/variants; blank slots. Explicit Respawn produces no instances. |
| PD04 | Ordinary Avoid Obstacle Colliders=true, one active BoxCollider centered at (0,0,0), size (.5,.5,.5), clearance 0, precise shapes off | Index 0 collider rejection; indexes 1–5 accepted. |
| PD05 | Move PD04 collider to (4,0,0), rules on, density 1, Min World Spacing=3 | Accepted [0,3,5]; collider [2], spacing [1,4]. |
| PD06 | Combined graph fixture (instructions below) | Accepted [1,3]; collider [0], density [2], spacing [4], peer [5]; slot 1:2; seven graph stages excluding source. |
| PD07 | Analyze PD06 repeatedly, Select CSV and compare against ExpectedGraphReport.csv | Same indexes/reasons/slots, position and radius within 1e-5; same planned totals and per-stage counts. No spawn. |
| PD08 | PD06 marker limit 8, label limit 1, inspect 4 then 1; Clear; repeat with large Count (e.g. 200) in a disposable ordinary setup and inspect 199 | Rejected/accepted detail and focused original index, even when not in sampled markers; white highlight ticks, bounded drawing. |
| PD09 | PD01 or PD06 with existing instances: Analyze/Inspect/Clear, invalid index 2047 for six candidates; then edit Count or graph and Analyze again | No extra Nodes, no history snapshot for diagnostics, explicit missing-index error and refreshed report; old focus invalidated on changed revision. |
| PD10 | Save/reopen PD06 Scene, select controller, Analyze and compare CSV; explicit Respawn after publisher exists | Native label settings persist as component properties; transient focus does not persist; same expected output after restoring the same peer occupancy. Portable Authoring JSON V1–V25 does not carry new label settings. |

## Combined graph fixture (PD06)
1. Set controller B back to baseline with exactly two nonempty prefab slots. Use Population Graph=true, assign DiagnosticsPopulationGraph.json as Population Graph Asset. Use an active BoxCollider at origin with size (.5,.5,.5) in B's Obstacle Colliders list; enable Avoid Obstacle Colliders if needed for the native Inspector to expose the reference. Keep precise shapes off for the ordinary test; the graph uses its own obstacle node and shape policy.
2. Create publisher controller A on a separate active Node using the same spline, ordinary Count=1 and Start Progress=End Progress=1 (one instance at x=10). Use a valid prefab, identity transforms, no jitter, Occupancy Priority=0, Shared Occupancy Radius=1, Publish Prefab Footprints=false. Spawn A explicitly before analyzing B; keep A's generated root present. B Occupancy Priority=1, Occupancy Peer Nodes=[A Node]. The graph sharedOccupancy node uses clearance=.25, candidate radius=.5. Ordinary Avoid Peer Population is not required for graph mode.
3. Analyze B. The graph filters in order: obstacle, peer, spatial density, minimum spacing, weighted prefab. The peer exclusion distance is 1.75 (1 + .5 + .25), so x=8 survives peer filtering while x=10 does not. The density sphere at x=4 eliminates index 2; surviving x=2,6,8 are spaced in original order, so x=8 is rejected. Prefab weights [0,1] choose slot 1 only. Respawn explicitly and compare generated B instances at x=2,6.
4. Compare CSV with ExpectedGraphReport.csv, allowing 1e-5 absolute difference in numeric coordinates/progress/radii. Do not require byte-identical numeric formatting from native floating point calculations. The graph trace reports the last available stage position/radius, not a physical collider measurement. The obstacle-rejected row never reaches peer-radius assignment.

| Graph stage | Input | Output | Rejected |
|---|---:|---:|---:|
| distribution | 0 | 6 | 0 |
| obstacle | 6 | 5 | 1 |
| peers | 5 | 4 | 1 |
| mask | 4 | 3 | 1 |
| spacing | 3 | 2 | 1 |
| prefabs | 2 | 2 | 0 |
| output | 2 | 2 | 0 |

## Evidence
Record build SHA from PREVIEW_BUILD.txt, Creator/Gizmos versions, OS, Scene, case ID, exact settings, observed counts, exported CSV, screenshots of the focused marker and spawned Nodes, and Undo/Redo/save/reopen observations where relevant. For rejected or blocked cases record the error. Mark each PD01–PD10 NOT RUN / PASS / FAIL / BLOCKED manually. Headless tests use analytic positions and mock obstacle/occupancy inputs, not native Creator physics or rendering. No native acceptance claim.

## Offline evidence review
See extension docs/native-qa/POPULATION_QA_REVIEW.md. For reproducible review use ordinary weights [0,1] and two slots (except PD02), clean ordinary Count=200 for PD08, PD01 baseline for PD09 and change Count to 7 after non-mutation evidence. Native acceptance is not certified by the reviewer.
