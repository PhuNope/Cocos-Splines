# Dynamic Train Example — Creator 3.8.8

Install Examples → `assets/CocosSplinesExamples/Train/DynamicTrainExample.ts`. This is a standalone runtime example, not a Gallery mode or a serialized Scene.

1. Open a new empty scene. Disable other cameras if necessary. Create an empty Node with identity position/rotation/scale, add **CocosSplinesDynamicTrainExampleV2**, and press Play. Keep the Cocos Splines and Cocos-Gizmos extensions enabled.
2. Default **Switch Exit After Wait** is enabled: the train brakes at the unselected endpoint, waits, selects red exit 1, joins its FIFO, then replaces that choice with green exit 2. Turn this option off before Play to open the original red exit instead.
3. Expand **Dynamic Train Demo (runtime)** in the Hierarchy to inspect the generated controller, cars, direct-child bogies and junction. The overhead camera and unlit box meshes require no external assets. Console logs show approach → choose → denied → wait → branch → finish → complete. Stop Play to rerun; disabling the example destroys its owned fixture.
4. The entry is 100 world units. Cars have length 4, gap 1, wheelbase 2, authored extents 1, stop gap .5, tail clearance .5. Conservative rear reach = 29, front reach = 9, so the initial stop is head 90.5. Speed command 4, acceleration/deceleration 4, positive slack .4 and propagation on. The two exits are straight with ±11.31° heading change, each approximately 81.584 units long. The destination head is approximately 172.584, i.e. total route length minus front reach 9. Values assume an identity-transform fixture.

## Native acceptance DT01–DT08 (NOT RUN)

| Case | Expected |
|---|---|
| DT01 | Install, import and compile without metadata warnings. Reinstall preserves customized script and .meta. |
| DT02 | Play builds one owned fixture, no external assets; camera sees three cars and two exits. |
| DT03 | Head approaches 90.5 smoothly, reaches speed zero, no reservation before branch choice. |
| DT04 | Red exit 1 waits without movement or changing slack; queue length is one. |
| DT05 | Default replaces the queued choice with exit 2; old wait removed, green branch admitted, no early committed branch. |
| DT06 | With Switch Exit After Wait off, exit 1 turns green and is admitted instead. |
| DT07 | Bogies follow route and preserve wheelbase, gaps stay in .6–1.4, history prefix clears only after strict rear clearance, destination speed zero. |
| DT08 | Stop Play or disable fixture: all owned reservations, waits, nodes and runtime rendering assets released; no unrelated scene assets altered. |

Record Creator version/platform, screenshots or video, console logs and actual head/velocity/slot state. Do not mark PASS without native evidence. This demonstrates logical exit admission, not collision avoidance, physical wheel/rail contact or an interlocking system. The scripted scenario has one train; separate headless tests cover multi-train FIFO. No native scene or prefab is imported by the installer.
