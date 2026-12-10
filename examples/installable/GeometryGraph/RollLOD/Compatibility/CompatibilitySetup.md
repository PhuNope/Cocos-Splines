# Roll LOD Compatibility Gallery (V2 preview; native NOT RUN)

Install Examples → Create Example Gallery in Scene. Use an identity-transform Gallery Node and Play. The modes append enum IDs 27–33; existing IDs stay unchanged.

| Mode | ID | Graph preset | Profile A/B | Expected diagnostic |
|---|---:|---|---|---|
| GeometryGraphLodMixed | 27 | MixedBranch.json | none | mixed |
| GeometryGraphLodAuthored | 28 | AuthoredReduction.json | none | authored |
| GeometryGraphLodLinear | 29 | LinearProfile.json | ConvexA/B.json | vertex-error |
| GeometryGraphLodSmoothstep | 30 | SmoothstepProfile.json | ConvexA/B.json | vertex-error |
| GeometryGraphLodStep | 31 | StepProfile.json | ConvexA/B.json | step |
| GeometryGraphLodConcave | 32 | ConcaveProfile.json | ConcaveA/B.json | nonconvex |
| GeometryGraphLodQuadUv | 33 | QuadUvProfile.json | QuadA/B.json | uv-layout |

Each creates three independent renderers with 64 samples per curve, fixed observer distances 0/25/70, near/far thresholds 10/40, blue Full, green LOD1, orange LOD2. The camera does not drive LOD. Runtime Profile JsonAssets are separate copies, no drag/drop. Mixed uses one merged mesh from a protected Ribbon and offset ordinary Tube. Authored uses terminal Reduce Roll Rings with .005 position and 1° direction limits. LOD0 is already authored-reduced. If a first reduction is a no-op, implicit default limits remain valid; no exact reduction ratio or effective reduction is guaranteed. Linear/Smoothstep use convex sections; Step protects transitions; Concave protects changing sections; Quad UV retains every sampled ring.

Console prefix [Cocos Splines Roll LOD Gallery] includes compatibility, actual runtime level and detached CPU diagnostic snapshots. passed only means the expected runtime level and basic policy checks matched; not native rendering, physics or continuous surface certification. For persistent authoring, assign the graph JSON and named A/B Profile JSON assets to a SplineGeometryGraphRenderer; run Analyze Roll LOD. Use the separate Native Roll LOD probe for hysteresis and collision binding. Inspect geometry, UV/materials and full bake manually; no native result is claimed.

For cross-feature native QA, see the extension's docs/native-qa/ROLL_LOD_COMPATIBILITY_QA.md (RC01–RC12). Automated headless matrix results do not certify native rendering or physics.
