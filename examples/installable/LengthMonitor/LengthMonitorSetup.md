# Length Monitor Example — Creator 3.8.8

Install Examples → assets/CocosSplinesExamples/LengthMonitor/.

## Runtime comparison

Create a saved empty 3D scene. Add an identity-transform Node (including its ancestors), attach **CocosSplinesLengthMonitorExampleV2**, then Play. No camera or mesh is generated; watch the Console and expand the runtime hierarchy. The source is a straight diagonal from (0,0,0) to (6,8,0); two monitors read the same spline. The example changes only its own scale parent, manually checks both monitors once per step, and stops after the last step. Select a monitor in the running hierarchy if the Editor supports live Gizmos; otherwise use the edit-mode fixture below. Stop Play to repeat. Step Seconds controls the interval. The demo does not alter project assets or unrelated nodes.

Expected values (rounded; allow numerical sampling error):

| Step | X,Y scale | Local | World | World crossing events (dispatch order) |
| --- | --- | ---: | ---: | --- |
| 0 | 1,1 | 10 | 10 | baseline |
| 1 | 2,.5 | 10 | 12.649 | none |
| 2 | 2.2,.5 | 10 | 13.793 | primary above |
| 3 | 2,.5 | 10 | 12.649 | none |
| 4 | 1.8,.5 | 10 | 11.517 | none |
| 5 | 1.6,.5 | 10 | 10.4 | primary below |
| 6 | 3,.5 | 10 | 18.439 | primary above, high above |
| 7 | .5,.5 | 10 | 5 | primary below, low below, high below |
| 8 | 1,1 | 10 | 10 | low above |

Primary = 12 ± 1, low = 8 ± .5, high = 16 ± 1. Local emits no crossings. The lower band retains the previous state until the opposite boundary is reached. One step per update, not a performance benchmark.

## Authored V30 fixture

Open PortableLengthMonitorV30.json in a text editor. In Spline Container Inspector → Spline Authoring Group JSON, paste it and import. Use an identity parent. The imported spline has a same-node World Length Monitor (length 10) with the three thresholds above. Enable Show Gizmos manually (visual preference outside V30). Change the spline Node scale to (2,.5,1) and compare the World ruler with Local. In Edit Mode no gameplay events should fire. Export V30, compare settings/rows and round-trip; V29 must reject nonzero hysteresis/rows. EventHandler arrays are empty, so no scene reference remapping is required.

## Native acceptance LM01–LM12 (NOT RUN)

| Case | Expected |
| --- | --- |
| LM01 | Install/compile on Creator 3.8.8; no property warnings. |
| LM02 | Runtime sequence matches table; no Local crossings. |
| LM03 | Stop/re-enter Play; repeat cleanly, no orphan runtime hierarchy. |
| LM04 | Import V30, verify same-node source resolution and ordered rows. |
| LM05 | Select monitor, toggle Show Gizmos, compare Local and World ruler. |
| LM06 | Save/reopen scene and Prefab, check thresholds/mode/Gizmos. |
| LM07 | Export/import V30, reject V29 without partial mutation, Undo/Redo. |
| LM08 | Reinstall examples, preserve customized copies and .meta UUIDs. |
| LM09 | In Play script, read getLengthDiagnostics() between checks; verify baseline stays recorded, sampleSide and latchedSide can differ inside a positive band, and next check still emits expected crossings. Change mode/config and verify pending before check. |
| LM10 | Select a single live Length Monitor, Refresh Runtime Snapshot, compare with script API, switch selection while requesting, close Inspector, and verify Edit Mode/separate Preview reports unavailable. No Scene/Undo changes. |
| LM11 | In accessible Play Scene, enable Show Gizmos and Show Hysteresis State; compare live green measurement with cyan recorded baseline and row chevrons/dash. Pause manual checks, change length, verify baseline stays recorded; change config or return to Edit Mode and verify markers are suppressed as appropriate. |
| LM12 | On the nine-step demo, compare recorded API/Inspector snapshot and Gizmos before/after a manual check (where live Scene access is available). Verify latch order, current length vs recorded baseline, no duplicate crossing after viewing, invalid/pending row suppression, and no gameplay events or runtime snapshot in Edit Mode. |

Headless tests cover schema, runtime math, diagnostics and installation; this checklist is not native certification.
