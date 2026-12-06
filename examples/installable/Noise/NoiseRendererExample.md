# Noise Renderer Example — Creator 3.8.8

Install Examples → `assets/CocosSplinesExamples/Noise/NoiseRendererExample.ts`.

Create an empty scene, disable competing cameras, add an identity-transform Node and attach **CocosSplinesNoiseRendererExampleV2**. Press Play. This standalone fixture builds ten independent renderer setups at runtime, with no imported model, prefab, texture, or scene writes. Stop Play to rerun.

The rows along Z are Road, Extrude, Mesh Deform, Object Bender and Geometry Graph. Gray left column is baseline; cyan right column is the same source path with two authored layers. Expand each row in Hierarchy to inspect the source and renderer. Mesh Deform uses a readable subdivided strip, Bender uses two child strips with separate transforms. All five noisy renderers have their own same-Node Spline Noise Layers, with seed 42 and matching layer values. No noise is applied to knots or gameplay. The Graph uses Noise Path Component Layers mode; baseline uses its legacy inline zero-displacement mode.

Before Play, set **Closed Loop** to compare constant-radius loop seams, **Crop Range** to render the middle half, and **Physical Repeat** to switch Mesh Deform between Source Length and Count. The Graph clips after Noise Path in the processed arc domain; traditional components select the source range before displacement. Do not expect pointwise or UV-identical geometry between different consumer sampling/metric policies. For a closed loop, the Road/Extrude/Graph continuous cross-section seam is the primary check; repeated independent strips can have deliberate topology/UV seams. No collision, physical rail alignment or portable-authoring test is implied.

## Native acceptance NR01–NR10 (NOT RUN)

| Case | Expected |
|---|---|
| NR01 | Install and compile in Creator 3.8.8 without metadata warnings; reinstall preserves custom files and .meta. |
| NR02 | Play open/full-range: 10 renderer groups, 12 generated meshes (Bender has two children per column), all visible, no demo error. |
| NR03 | Road cyan centerline displaced, width retained subject to corner treatment, UV based on sampled world distance. |
| NR04 | Extrude cyan tube has displaced end caps and correct radial/cap normals; compare Flip Normals manually. |
| NR05 | Mesh Deform Source Length uses displaced sampled length and clips last tile; authored UV0 retained. Repeat Count fills selected range. |
| NR06 | Object Bender both children follow same arc, unchanged transforms/materials/UV0. Restore returns source mesh references; Apply regenerates. |
| NR07 | Geometry Graph Noise Path uses both layers, live update and bake reflect component settings. |
| NR08 | Closed Loop, full range: continuous constant-radius tube seam and Road seam; no unwanted open caps. |
| NR09 | Crop Range: traditional layers retain original source phase; Graph clip uses processed arc. Edit one cyan noise seed during Play, then disable layer/component; other rows remain unchanged. |
| NR10 | Stop Play or disable fixture: owned nodes, generated meshes, source mesh and materials cleaned; no external assets destroyed. |

Record platform/Creator version, screenshots, console logs and any discrepancies. Headless orchestration and renderer math regressions are not a substitute for native GPU/serialization evidence. The fixture is runtime-only; select a Noise component in the authored editor scene to test its selected-only gizmos separately.
