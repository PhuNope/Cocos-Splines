# Rotating Proximity — Creator 3.8.8

Install Examples copies this guide and RotatingProximityExample.ts. Add CocosSplinesRotatingProximityExampleV2 to an empty Node and press Play. The component runs an isolated registry comparison once and logs JSON in the Console. It does not create renderers or drive live followers. Expected: envelope=0, toward approximately 0.904, away=1, mesh near the end of the horizon; nonzero BVH visits and rotating counters. The fractions are conservative admission limits, not exact physical time of impact.

## Visual native scene comparison

Create two separate crossing spline paths, each with a SplineAnimate follower and visible model. On both enable Proximity Avoidance and Predict Agents, set Prediction Horizon to 0.5–1 seconds, set appropriate world radii and safety gap. On the obstacle choose Use Collider Bounds and a saved BoxCollider (Use Box Obb), CapsuleCollider (Use Capsule) or readable non-convex MeshCollider (Use Mesh Collider). Assign the collider explicitly for a descendant. Use an offset local center and a curved spline with Align To Spline to produce rotation. Keep the hierarchy rigid. Compare identical runs with prediction disabled, Rotation Envelope only, then Predict Rotating Narrowphase. Rewind/restart between runs. A paused obstacle has no predicted motion. Enable the new mode on both publisher and query follower. This is a sampled world-space admission system, not rigid-body response.

## Counters

Read splineProximityRegistry.getTelemetry().lastRotating / totalRotating. candidates counts owners dispatched to rotating shape checks; segments counts attempts; clear/contact/uncertain are results; budgetExhausted is a subset of uncertain; fallback counts segment dispatches to envelopes, including rejected numeric domains. intervals counts tested temporal intervals. Contact is a sampled overlap witness; uncertain blocks conservatively. BVH node and triangle counts include rotating mesh work. The profiler summary aggregates only its current rolling sample window. Legacy rotation-envelope and grid fallback counters retain their prior meanings.

## RC01–RC08 (NOT RUN)

| Case | Expected |
|---|---|
| RC01 | Isolated comparison logs expected fractions and counts; no live registry mutation. |
| RC02 | Compare envelope vs rotating thin OBB on a bend; observe less premature blocking in suitable geometry. |
| RC03 | Offset capsule and nested fixed child maintain pivot; independent child edit rejects rigid estimate. |
| RC04 | Readable mesh rotates; BVH counters nonzero; no temporal BVH rebuild. |
| RC05 | Change asset/hash/center, disable read access or use convex mesh: pivot rejected. |
| RC06 | Pause, seek, switch spline, disable: prediction state resets. |
| RC07 | Tangency/complex geometry may be uncertain; no clearance on budget exhaustion. |
| RC08 | Repeat with profiler, record counts, frame time and visible behavior on target devices. |

Native Creator rendering, physics backend, and frame performance remain unverified. Surface mesh is not closed-volume occupancy. Motion is an estimate; unsupported geometry and independent child motion use legacy fallback, not a guaranteed orbit bound.

## Shared query limits

Per query, rotating narrowphase is capped at 1024 dispatches, 4096 temporal intervals and 65536 BVH node/triangle considerations. Script callers can lower these with rotatingBudget. queryBudgetFallback counts envelope dispatches caused by shared limits; meshWork counts actual or conservatively charged BVH considerations. The envelope can block earlier, especially in dense scenes; candidate order can affect that conservative result. This does not cap total registry work or certify native frame time.

## Evidence handoff

In the source repository use `node docs/native-qa/rotating-qa-acceptance.cjs template > rotating-manifest.json` and fill build SHA, environment and RC01–RC08 observations. Add the isolated example Console JSON as RC01 comparisonLog and evidence. Run `node docs/native-qa/rotating-qa-acceptance.cjs review rotating-manifest.json`. Ready for manual review is not native certification. All unexecuted cases remain NOT RUN.
