# Adaptive Resample — native acceptance fixtures (Phase 2.25e1)

Status: **NOT RUN in native Cocos Creator**. These are geometry-only JSON fixtures, not saved Scenes or authoring assets. No scripts execute on import or installation.

## Setup
1. Install the matching V2 extension and Cocos-Gizmos dependency. Use the extension's **Install Examples** menu.
2. Open `assets/CocosSplinesExamples/Topology/AdaptiveResample/`. In a disposable Scene, select a SplineContainer (create a blank one if needed). Expand **Cocos Splines JSON**, paste the contents of one fixture, and click **Import JSON as new Spline**. The imported spline is a new sibling; select it and rename it for identification. Do not use Authoring JSON. Geometry import creates resolved Broken-mode knots.
3. Expand **Resample Spline** and select **Adaptive (fit to tolerance)**. Set Max Knots, Max error, Arc metric and Corner Angle as below; Continuous (Scene readback) must be selected and locked. Click **Create resampled copy**. Use separate source nodes for each case, leave the source unmodified, and keep both gizmos visible for comparison.
4. Max Knots is a cap, not an exact target. Corner Angle 0 disables protection; default 45 degrees is in the selected metric. Continuous proof bounds the represented paired cubic correspondence, not exact Hausdorff distance. It rejects unproved output before Undo snapshot.

## Native case matrix AR01–AR10

| ID | Fixture and settings | Expected evidence |
|---|---|---|
| AR01 | Straight17; Local, 0.02, cap 128, angle 45 | 17 to 2 knots, source unchanged; successful continuous copy. |
| AR02 | CornerXY; Local, 0.02, cap 128, angle 45 | Three knots, one protected corner at (8,0,0); incoming -X and outgoing +Y handles; XY plane maintained. |
| AR03 | ClosedRectangleXZ; Local, 0.02, cap 128, angle 45 | Four knots, four protected corners; closed seam, XZ plane and tangent directions retained. |
| AR04 | DenseCurve3D; Local, 0.15, cap 128, angle 45 | Successful copy with fewer than 17 knots; nonzero Z retained and proof succeeds. |
| AR05 | WorldCornerXY; Local then World, 10, cap 128, angle 45 | Local turn ~26.6° unprotected (2 knots); World turn ~63.4° protected (3 knots). Use identity parent; fixture root scale (1,4,1). Keep scale and plane on copy. |
| AR06 | CornerXY; Local, 10, cap 128, angle 0 | No protected corners; two knots; demonstrates explicit opt-out. |
| AR07 | CornerXY; Local, 10, cap 2, angle 45 | Rejection: protected topology exceeds cap. No new sibling or Undo entry. |
| AR08 | Switch Adaptive to Count/Spacing/Simplify and back | Corner Angle visibility and Continuous lock update; previous error-check mode restored. |
| AR09 | Successful AR02/AR03 copy: Undo, Redo, save, reopen | One creation undo; source unchanged; restored topology, plane, transform, seam and corner handles. Re-export geometry and compare. Save/reopen is a separate native check, not certified by the initial proof. |
| AR10 | Repeat AR04 in a parent with rotated nonuniform scale, World metric; then change source after a completed copy | Valid result or explicit proof rejection, no partial sibling on rejection; independent source/copy. Record matrix/transform, tolerance and actual outcome. |

For a successful case record source and output knot counts, protected corners, Continuous result, Inspector status, source/copy JSON exports, and Scene screenshots. For a rejection record error and sibling/Undo counts before and after. AR10 is exploratory, not guaranteed to fit a specific cap. Never mark a rejection as a successful fit.

## Core API (planning only)
```typescript
const plan = source.createAdaptiveResamplePlan({
    tolerance: 0.02,
    space: 'local',
    maxKnots: 128,
    cornerAngleDegrees: 45,
});
console.log(plan.count, plan.continuousBound, plan.adaptiveWork);
console.log(plan.adaptiveCache, plan.correspondenceCache);
```
World Core calls require an explicit shared row-major affine linear matrix (9 numbers, translation excluded). The Inspector obtains the authoritative Scene matrix. The Core plan does not create nodes or create an Undo entry. Use the Inspector to exercise the guarded creation and readback transaction.

## Evidence record (copy per run)
- Creator version / OS / Cocos-Gizmos version / extension commit:
- Scene path and fixture / case ID / parameters:
- Expected vs actual result; source/copy transform and knot counts:
- Proof/status and before/after sibling counts:
- Undo/Redo / save/reopen observations (where applicable):
- Screenshots, exported JSON, errors:
- Status: NOT RUN / PASS / FAIL / BLOCKED:

Headless fixture tests cover import schema, resolved controls, planar axes, proof and readback; they cannot substitute for native Editor acceptance.

## Offline acceptance evidence review (Phase 2.25e2)
Use `docs/native-qa/adaptive-qa-acceptance.cjs` from the installed extension folder (not the project example folder). See `docs/native-qa/ADAPTIVE_QA_REVIEW.md` for manifest creation, geometry roles, observed checks, and report commands. It never certifies native acceptance. Geometry comparisons use absolute 1e-7 and quaternion sign equivalence; proof status and UI/Undo observations still require native evidence and human review.
