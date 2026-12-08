# Frozen-frame native QA (experimental, NOT CERTIFIED)

Install Examples again from Extension → Cocos Splines → Install Examples.
Create an isolated 3D scene. Add a SplineContainer with one gentle, nonvertical
cubic; use a paused SplineAnimate with Physical Motion, Proximity Avoidance,
Use Collider Bounds, Box OBB or Capsule, World Up, +Z, Linear, open spline,
zero offsets, no modifiers or lanes/junctions. Use unit rigid source/target
transforms. Native collider bounds must be synchronized before capture.
Register static obstacles using existing proximity publishers. Do not use
unregistered physics objects as expected obstacles. Disable prediction for this
static test. No automatic fixture construction or motion is performed.

Add CocosSplinesNativeFrozenFrameProbe from Performance/NativeFrozenFrameProbe.ts.
Assign the follower, full SHA from PREVIEW_BUILD.txt, case ID and end progress.
Call captureProbe() from a gameplay Button click event or test script after
the follower is paused and native transforms/bounds have settled. Save the
single console JSON line to a separate file per case. Use independent fresh
Play sessions, same build, record Creator version, device, backend, scene,
actual collider dimensions, positions, direction and observations separately.

| Case | Setup / expected diagnostic |
| --- | --- |
| FF01 | No obstacle, both models clear |
| FF02 | Elongated collider, lateral obstacle inside orbit radius but outside both modeled swept volumes |
| FF03 | Obstacle in both modeled paths, both uncertain |
| FF04 | End progress equals current progress, initial overlap |
| FF05 | Unsupported alignment, e.g. TargetLocal Up, both unavailable |
| FF06 | Nearby indexed candidate, Max Pair Tests = 0, Max Intervals = 0, both budget |

Repeat the matrix separately for forward/reverse and Box/Capsule, retaining
all reports and failures. Use a short single-cubic span to avoid subdivision or
lookahead window limits in FF01–FF04. For reverse, set travel direction and
start orientation before capture. An unavailable or incomplete result in a
case expected to compare is not PASS. A positive Model Allowance is required
but is experimental, not a validated native error bound.

From extension directory:

```sh
node docs/native-qa/review-frozen-frame.cjs FF01.json FF02.json FF03.json FF04.json FF05.json FF06.json
```

Exit 0 means ready for manual review only; 1 malformed; 2 incomplete or
inconsistent. Report hashes bind supplied bytes, not independent execution.
The probe records unchanged sampled target pose, not all scene state or
native physics interpolation. Native bounds, backend behavior, visual
observations and repeatability must be reviewed separately. Orbit Sphere
remains authoritative. Native execution: NOT RUN.
