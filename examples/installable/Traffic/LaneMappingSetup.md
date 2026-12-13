# Lane Mapping — Creator 3.8.8
Install with Extension → Cocos Splines → Install Examples.
Keep Cocos Splines and Cocos Gizmos enabled. Use an empty 3D scene; add a node with CocosSplinesLaneMappingExampleV2 from Traffic/LaneMappingExample.ts, then Play. The runtime-only tree creates three straight splines and two directed junctions, a follower, lane changer and route controller. It creates transform markers, not a road mesh, camera or vehicle mesh. Observe the Console and Hierarchy; attach a visual child to Vehicle Marker in a custom copy if desired. Disable Auto Green to hold the first red exit, then call releaseFirstSignal() from your own test script. Restart Demo recreates only the owned runtime tree. No editor scene is modified by the component.

- Active Pair=true: start lane 0 → 1; J1 maps 0/1 → 2/3, J2 maps 2/3 → 1/0 if still changing. Completion may occur earlier than J2; settled mapping still leads to the correct destination. Active pair merges are disallowed.
- Active Pair=false: start settled lane 2 → J1 lane 3 → J2 lane 0. J1 also maps lane 1 to 3 (directed merge).
- First exit starts red with capacity 1; wait reason should be signal, queue position 1. Auto Green releases after the observed wait. J2 is green.
- Route Controller visits B at .25 and C at .8. Preview logs arrival layouts before starting; actual lane change completion may differ from the conservative preview. Observe() exposes the current effective state.

## Edit Mode portable fixture
Import Traffic/PortableLaneMappingV32.json using Authoring Group JSON import. It has 3 splines, 2 Junctions and no external assets or follower runtime state. Select J1 to see green/amber connectors and uncovered lane markers. Select all five imported roots when exporting V32; V31 must reject lossy export. Re-import under a fresh parent and verify connections, indices, widths and rows; do not expect identical Node UUIDs. Add a follower separately if testing an authored scene. The script demo and JSON are independent fixtures, not two components to run on the same network.

## Native acceptance LM01–LM10 (NOT RUN)

| ID | Check |
| --- | --- |
| LM01 | Install, compile, re-install preserves project edits and .meta |
| LM02 | Play active pair, first red wait and queue |
| LM03 | Green releases; no visible snap at J1, both lane IDs remap |
| LM04 | Settled mode merges lane 2 to 3 and then to 0 |
| LM05 | Both waypoints reached once, correct actual final lane |
| LM06 | Manual red/green and diagnostic reason |
| LM07 | Disable/re-enable/restart removes only owned runtime nodes; no stale reservations |
| LM08 | V32 import and selected Junction Gizmos |
| LM09 | V32 export/re-import, V31 rejection and Undo/Redo |
| LM10 | No unexpected Creator Console errors/warnings; record actual engine version and result |

Record PASS/FAIL per case only after real Creator testing. Offline typecheck and fixture parser tests are not native acceptance. Lane connectors illustrate authored relationships, not a collision-free trajectory.
