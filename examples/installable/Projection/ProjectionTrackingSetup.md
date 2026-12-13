# Projection Tracking Example — V2 / V31

Install via **Cocos Splines → Install Examples**. Attach `CocosSplinesProjectionTrackingExampleV2` from Projection/ProjectionTrackingExample.ts to an empty identity-transform Node. Play. No Physics 3D, external assets or Gallery mode needed. The owned runtime subtree is created only in Play and destroyed with the example; no authored hierarchy changes. Select Projector/Positioner to view their guides where live Scene access is available. For visible meshes, add your own visuals in a separate manual Scene; the demo creates plain Nodes.

| Step | Source geometric T | Auto Reacquire | Both outcomes |
| --- | ---: | --- | --- |
| 0 | .12 | off | tracked |
| 1 | 1/6 | off | tracked |
| 2 | .20 | off | tracked |
| 3 | .95 | off | lost; both markers hold |
| 4 | .95 | on | reacquired |
| 5 | .90 | on | tracked |
| 6 | .85 | on | tracked |

The open four-knot path uses Broken handles at one third of each edge, matching the portable fixture with linear geometric T. It crosses itself at T=1/6 and 5/6. Seed .12, half-width .08 and max world separation .5; follow offset +1 local unit. One step per interval, no automatic replay. Set Auto Advance off to inspect the runtime fixture: `stepOnce()` advances exactly one step and returns false after completion; `currentStep` is -1 before setup/after cleanup, `stepCount` is 7. `restartDemo()` recreates only the owned runtime subtree and begins at step 0. Disabling the component cleans up the subtree, and re-enabling after start recreates a fresh fixture. These APIs are Play-only, not Editor Inspector command buttons. Check Console for [ProjectionExample]; lastError must remain empty. Nonidentity host transforms can change the world separation oracle.

## Manual portable fixture

Select a Spline Container in an editable Scene, open Spline Authoring Group JSON, paste PortableProjectionV31.json and Import JSON. The new spline has two components and three empty referenced child Nodes. Play, move Source along first branch, then teleport to world (2.8,-2.8,0) with identity transform. Disable Auto Project / Follow On Update first if stepping manually from code. Enable Auto Reacquire to recover. This manual fixture uses automatic updates by default; unlike the scripted sequence it does not drive Source or toggle settings. Disable Play before editing authored settings/export. Export schema V31; verify both marker bindings, save/reopen, Undo/Redo and export again. V2–V30 component export rejects Projection; V1 geometry only.

## Native acceptance PT01–PT08 (NOT RUN)

| ID | Acceptance |
| --- | --- |
| PT01 | Install examples twice; user-edited files and meta preserved. |
| PT02 | Add demo, Edit Mode no runtime children; Play builds four knots and separate markers. |
| PT03 | Seven logged steps match table; no branch jump at crossing, loss holds poses. |
| PT04 | Reacquisition finds third segment; follow placement is +1 local arc unit. |
| PT05 | Selected guide colors and next local window; no event/state mutation from drawing. |
| PT06 | Import fixture, inspect all four Node bindings and two independent markers. |
| PT07 | Save/reopen, Undo/Redo and V31 re-export preserve values and references. |
| PT08 | Disable/destroy demo and leave Play; no duplicate owned runtime tree or Physics warnings. Re-enable and verify step 0 with fresh markers; test manual step/restart and completion. |

Headless tests validate fixture, scripted orchestration and an integrated run of the real projection components, interop binding helper and Bezier/arc math against an independent polyline oracle. Cocos Node/TRS/frame and Gizmos backend remain mocks; native display, serialization and lifecycle require Creator 3.8.8 verification.
