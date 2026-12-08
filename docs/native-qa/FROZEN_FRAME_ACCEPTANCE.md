# Frozen-frame native QA (experimental, NOT CERTIFIED)

Install Examples again from Extension → Cocos Splines → Install Examples.
Create an isolated 3D scene. Add a SplineContainer with one gentle, nonvertical
cubic; use a paused SplineAnimate with Physical Motion, Proximity Avoidance,
Use Collider Bounds, Box OBB or Capsule, World Up, +Z, Linear, open spline,
zero offsets, no modifiers or lanes/junctions. Use unit rigid source/target
transforms. Native collider bounds must be synchronized before capture.
Register static obstacles using existing proximity publishers. Do not use
unregistered physics objects as expected obstacles. Disable prediction for this
static test. The manual probe does not construct fixtures or perform motion.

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

## Automatic isolated fixture

Install Examples again; add `CocosSplinesNativeFrozenFrameFixture` to an empty scene node. Set Build SHA, Case ID FF01–FF06, Reverse and Capsule (off = Box). Enable Auto Start and press Play. The fixture creates a straight +Z spline, paused follower with native collider and optional explicitly registered stationary sphere (not a physics response body). It waits for native bounds and registry readiness, then captures the same JSON as the manual probe, deactivates and destroys only owned nodes, removes owned registry entries and logs cleanup. It refuses a nonempty proximity registry; never clears foreign entries. A bounds timeout or changed state is BLOCKED, not PASS. Scene transform must be identity. Run fresh Play for each of 24 case/direction/shape combinations; preserve the probe and fixture logs separately. The fixture does not simulate actual moving native collisions or certify deferred destruction. Native NOT RUN.

## Multi-run matrix review

Use the updated fixture with embedded probe/cleanup record schema `cocos-splines/frozen-frame-fixture-run/v1`. Save exactly one `[CocosSplinesFrozenFrameFixture]` completion line (or its JSON) per file. It now embeds the exact probe JSON and build/config identity; older fixture logs cannot establish this pairing. Give each fresh Play repeat a distinct Run Label within its case/shape/direction cell (r01, r02, r03). Retain blocked/canceled runs, do not discard failures. Setup failures before a fixture run is created are console warnings and must be documented separately; missing cells remain incomplete.

From extension directory:

```sh
node docs/native-qa/review-frozen-frame-matrix.cjs template > matrix.json
node docs/native-qa/review-frozen-frame-matrix.cjs review matrix.json > matrix-review.json
```

Fill full Build SHA, environment, repeats (2–5; default 3 = 72 runs), and `runs` with relative paths to all completion logs. One manifest per exact build/environment. The reviewer verifies all 24 cells, identity, fixed configuration, pose, diagnostic predicates, work budgets, cleanup, unique labels and hashes. It summarizes min/median/max work counts, not performance timings. Exit 0 means ready for manual review only, 1 malformed, 2 incomplete/inconsistent. Synthetic fixtures are not native evidence; independent execution and deferred cleanup are not attested. Orbit Sphere remains authoritative.

## Automatic matrix runner (same-session screening)

Install Examples again. In an empty scene attach `CocosSplinesNativeFrozenFrameMatrixRunner` (do not attach an auto-start fixture alongside it), set full Build SHA, Run Label, Repeats 2–5 (default 3) and Play. The runner executes the 24 combinations in repeat-major order, waits for each fixture's deferred root invalidation, configured cleanup frames and empty registry, and records every completed or blocked case. Setup/cleanup failure stops the session. Save the final `[CocosSplinesFrozenFrameMatrix]` JSON line to a file. The session result is not a native PASS. Create environment.json containing the environment object from the matrix template and fill actual values, then run:

```sh
node docs/native-qa/review-frozen-frame-matrix.cjs session session.json environment.json > session-review.json
```

A complete matching session is labeled `same-session-screening-matched`, never `ready-for-manual-review`. Same-session repeats are not independent Play sessions and must not be split into independent-run evidence. Native execution remains NOT RUN. No motion admission changes.

## Native error evidence (probe schema v2)

The probe now records 17 intended native evaluator samples by default, plus actual current-start Target readback. Manual probes may choose 2–257 samples; the automatic fixture/matrix keeps 17 per run. The offline reviewer replays sample order, translation + pivot radius × frame discrepancy arithmetic, maximum and allowance flag. FF05 must reject alignment explicitly; other cases require a measurement within allowance. Legacy v1 reports are incomplete for this evidence and cannot satisfy the new review. The matrix and same-session reports summarize measured runs, sample count and observed maximum per cell. A measurement within allowance is not a continuous error bound, independent proof of native poses, or future transform readback. Orbit guard remains authoritative.

## Actual transform readback fixture

Install Examples and attach `CocosSplinesNativeFrozenFrameReadback` alone in an empty identity-transform scene. Fill full Build SHA; choose Capsule, Reverse and Curved (off = straight). It uses an offset collider and explicitly seeks its own paused follower between 2–65 samples (.2–.8 progress), waits for native bounds and registry readiness, then reads actual Target position/quaternion, native world AABB and fresh verified target-local primitive. The report includes ideal and observed basis, initial primitive, sampled pose error and local-geometry discrepancy, total estimate, partial rows and cleanup request. Save `[CocosSplinesFrozenFrameReadback]` JSON. Review the report using the offline readback reviewer below. Unsupported rigid transforms, witness mismatch or unavailable native bounds produce BLOCKED, not a successful measurement. Curved mode may expose strict native matrix eligibility failures. No other followers are moved; these QA teleports do not exercise runtime admission or native collision interpolation. Observed estimates are not continuous error bounds. Native NOT RUN.

## Readback evidence review

Generate a manifest and fill the exact build SHA, environment, sample count, settle/timeout frames, allowance and relative paths to every readback report. The default 3 repeats cover 8 straight/curved × box/capsule × forward/reverse cells (24 reports, 408 samples at 17 per report). Retain failures and use distinct run labels per cell. One manifest per build/configuration/environment.

```sh
node docs/native-qa/review-frozen-frame-readback.cjs template > readback.json
node docs/native-qa/review-frozen-frame-readback.cjs review readback.json > readback-review.json
```

The reviewer recomputes quaternion axes, nominal native AABB, reference radius, sampled pose and local-primitive discrepancy, validates schedule/cleanup and summarizes maxima per cell. Exit 0 is ready for manual review, 1 malformed, 2 incomplete or inconsistent. Both straight and curved ideal poses are independently reconstructed using the fixed 32-chord LUT, De Casteljau and World-Up basis. The reviewer recomputes sampled error against the independent reference. This is a numerical reconstruction of the fixture LUT, not exact arc length or a continuous bound. Hashes do not prove independent execution, native collision interpolation or deferred destruction. No runtime clearance authority.

The fixture explicitly pins Samples Per Curve to 32. The curved controls are (0,0,0), (2,0,3), (2,0,7), (0,0,10). Reports whose ideal and actual values agree with one another but not with the independently reconstructed reference are rejected. Older straight reports produced under the previous loose straight-progress approximation may need re-review; straight mode uses zero endpoint handles and the same LUT inversion, not exact distance along the line.

## World transform and hierarchy profile

Enable Hierarchy on the readback component to use source translation (4,2,-3) and +90° Y rotation, separate target parent translation (-2,1,3) and -90° Y rotation, and collider child translation (.25,.125,-.5). The child has identity local rotation/scale. V2 reports include profile and sampled world matrices for source, target parent and collider node. Set `profile` in the readback manifest to `identity` or `hierarchy`; run each of the eight cells separately for each profile. Older v1 reports are identity-only and contain no matrix evidence. Offline review reconstructs world ideal pose, translated local primitive, AABB and expected matrices. A strict native rigid witness may block the hierarchy fixture; this is retained as evidence, not PASS. No native execution or continuous error certificate.

## Unsupported transform rejection fixture

Attach `CocosSplinesNativeFrozenFrameRejection` alone in an empty identity scene. Fill Build SHA and select Case ID: `source-nonuniform`, `source-negative`, `source-uniform`, `source-shear`, `target-nonuniform`, `target-negative`, `parent-nonuniform`. Select Box/Capsule and Forward/Reverse independently (28 combinations). The fixture first requires a valid rigid geometry witness, then changes only its own source/target/parent transform, waits the configured settle frames, and captures alignment, geometry, shadow, pose-write, candidate and sampled measurement outcomes with before/after pose and world matrices. Source cases must reject `unsupported-transform`; target/parent cases must reject `target-transform` while alignment remains eligible. A missing baseline, different rejection reason or changed diagnostic pose is BLOCKED, not a matched rejection. The emitted matched-rejection label is operator-reported diagnostic evidence, not native certification. The shear is constructed by nonuniform parent scale followed by child rotation; verify actual matrix columns are nonorthogonal in the log. Offline rejection evidence replay is available below. Native NOT RUN; no clearance relaxation.

## Negative transform evidence review

From the extension directory:

```sh
node docs/native-qa/review-frozen-frame-rejection.cjs template > rejection.json
node docs/native-qa/review-frozen-frame-rejection.cjs review rejection.json > rejection-review.json
```

Fill exact build SHA, environment, repeats (1–5, default 3) and relative paths to all rejection completion logs. Default coverage is 84 reports across 28 cells. Reviewer reconstructs baseline straight 32-chord LUT pose, expected mutation matrices, independent determinant, scale and shear checks, all six diagnostic outcomes, unchanged sampled pose and owned registry cleanup. Keep blocked/canceled runs. Exit 0 means ready for manual review only, 1 malformed, 2 incomplete/inconsistent. This is not native certification or proof of deferred destruction; the original Orbit Sphere guard remains authoritative.

## Unified native evidence gate

```sh
node docs/native-qa/review-frozen-frame-unified.cjs template > native-evidence.json
node docs/native-qa/review-frozen-frame-unified.cjs review native-evidence.json > native-evidence-review.json
```

Fill one full build SHA and environment, then add raw relative report paths to the four groups: positive (24 cells), identity readback (8), hierarchy readback (8), rejection (28). The default 3 independent Play repeats require 204 raw reports across 68 cells; allowed repeats 3–5. Gate pins readback sample count 17, settle 8, timeout 120, allowance .001. Both readback profiles require schema v2 world matrices. The tool replays the existing reviewers directly, rejects summaries/session blobs, reused paths, duplicate raw bytes and mixed builds, and keeps failures. Exit 0 means ready for manual review only, 1 malformed, 2 incomplete/inconsistent. Scope is operator-reported independent Play; do not extract same-session records as independent evidence. Hashes cannot attest provenance. Native execution and continuous arithmetic/physics interpolation proof remain mandatory before considering admission relaxation. No runtime permission is granted by this gate.

## Operator capture plan and log intake

Create an empty unified configuration beside a new captures directory. Fill Build SHA and all environment fields. Generate the repeat-major plan:

```sh
node docs/native-qa/review-frozen-frame-unified.cjs template > native-evidence-config.json
node docs/native-qa/collect-frozen-frame-evidence.cjs plan native-evidence-config.json > capture-plan.json
```

For each step use the named component and exact Inspector settings. Use a fresh Play session in an empty identity scene, save the original console output with its single completion marker at the planned `captures/...log` path, and stop Play. Preserve failed/canceled captures; do not overwrite or relabel to hide failures. Setup errors without a completion record cannot be imported; preserve their logs separately for manual review. Do not use Matrix Runner logs for independent capture. The collector rejects visible session markers, multiple completion records, wrong labels, unexpected files, wrong build/profile and raw JSON summaries. It cannot attest session independence if log text is edited or incomplete.

```sh
node docs/native-qa/collect-frozen-frame-evidence.cjs collect native-evidence-config.json > native-evidence.json
node docs/native-qa/review-frozen-frame-unified.cjs review native-evidence.json > native-evidence-review.json
```

Keep config, manifest and captures under the same directory. The collector writes only the manifest to stdout, reports received/missing/next and review issues to stderr; exit 2 denotes incomplete or inconsistent evidence, 1 malformed input. It does not execute Creator, create or modify logs or grant clearance. Native NOT RUN.

## Experimental cross-knot model (offline only)

`compileCrossKnotFrozenFramePieces` accepts an open, monotone range with matching direction. Each segment uses the existing ideal frozen-frame chord proof; a zero-length sphere at the shared pivot covers the entire primitive orbit during any fixed-pivot orientation change. The sphere is intentionally conservative and counts against the same piece budget. Both one-sided cubic frames must be supported; zero derivative or near-parallel up may still block the plan. The existing `compileFrozenFramePieces` and `SplineAnimate` remain single-cubic restricted. No timing/interpolation, moving-pivot rotation, closed wrap or native certificate is implied.

## Knot frame continuity analysis (offline only)

`analyzeKnotFrameContinuity(left,right,{upHint,direction,minUpCross,alignedTolerance})` compares the exact one-sided ideal frames at a shared pivot. It uses outward intervals on endpoint derivatives and normalized frame axes, reports tangent chord lower/upper bounds and a unit-radius endpoint displacement factor `frameUpper` (capped at 2), and labels aligned/corner/reversal/indeterminate. Aligned is directional similarity within a diagnostic tolerance, not equality of derivatives or a C1 guarantee. `analyzeCrossKnotFrameContinuity` walks open monotone ranges with a bounded knot budget. An endpoint comparison cannot constrain arbitrary intermediate orientations, moving-pivot rotations or native engine pose interpolation. Full orbit bridges remain unchanged; no runtime clearance authority.

## Adaptive knot bridge (experimental offline model)

`compileAdaptiveKnotFrozenFramePieces` explicitly models a shortest SO(3) rotation at a fixed knot pivot between the two ideal frames. For a shortest rotation the displacement relative to its initial orientation is monotone in angle, bounded by the endpoint rotation operator norm. The incoming frozen reference primitive is translated to the knot and padded by its existing endpoint envelope plus `pivotRadius * frameUpper`, outward-rounded. When the combined padding cannot fit tolerance, the full-orbit stationary sphere remains. Results expose `bridgeModel` and `adaptiveBridges`. This model does not bound arbitrary rotations, non-shortest spin, moving pivots or Cocos physics interpolation; native world reconstruction errors still need a separately justified allowance. Existing runtime and full-orbit compiler remain unchanged.

## Shortest-rotation regression coverage

The headless shape regression independently reconstructs a relative rotation from the two endpoint bases (skew and trace), samples a Rodrigues fixed-axis rotation at 65 poses, and checks sphere/capsule surface and OBB corner/face samples against the actual padded bridge using independent point-to-primitive distances. Tests include aligned and nonzero oblique corners, both directions, offset geometry, identity and rigid world transforms, and registry contact at a mid-rotation surface point. Exact reversal retains full orbit. These samples are a regression of the explicit ideal shortest-rotation model only; they are not a continuous geometric proof, native arithmetic certificate, or evidence of Cocos rotation interpolation.

## Closed-loop seam model (offline only)

`compileClosedLoopFrozenFramePieces(lut,fromT,toT,localShape,{...options,wrap})` requires a closed LUT. `wrap:false` uses a monotone explicit parameter span; `wrap:true` crosses the seam once with direction-matching endpoints. Equal parameters with wrap mean a lap; 1→0 forward or 0→1 reverse means a seam-only change at a fixed pivot. The compiler reserves a stationary full-orbit seam piece and shares the piece/node budget across spans; `coveredSpan` identifies the consecutively covered side and `seamBridges` counts the seam separately from internal `knotBridges`. No implicit wrapping, multi-lap request, seam position snap or native interpolation guarantee. The existing open and single-cubic APIs retain their restrictions. Native execution and admission remain unchanged.

## Adaptive closed-loop seam (offline only)

`analyzeClosedLoopSeamContinuity` compares the last cubic's end and first cubic's start using the closed LUT. `compileAdaptiveClosedLoopFrozenFramePieces` opts into the same shortest-fixed-pivot model and full-orbit fallback used for open adaptive knots, including interior knots of closed spans. `adaptiveSeamBridges` is 0 or 1 and is included in the total `adaptiveBridges`. The ordinary closed-loop compiler remains full-orbit only. The seam must have an identical pivot, and both spans must pass the existing frame proof; unsupported frames may still block the whole request. One shared node/piece budget applies. No native interpolation or runtime authority.

## Shared frame query budget (opt-in)

`registry.createFrameQueryBudget({maxDispatches,maxPairTests,maxRigidIntervals})` creates a synchronous caller-owned scope; all participants must share that instance and call its `limitFrozenFramePieces` / `limitRigidPrimitive` wrappers. Dispatch cap counts indexed calls (one per frozen piece or rigid query); pair and interval caps are separate. Whole request dispatch capacity is reserved before execution, unused work refunded on a valid report, exceptions retain reservations. Closed, busy or exhausted scopes deny with budget and no clearance. Call `snapshot()` for counters, `close()` at frame end and create a new scope for the next frame. Direct registry queries bypass the scope; no automatic engine hook, fairness, CPU-time bound or runtime clearance relaxation. Broadphase work per dispatch can vary substantially.

## Explicit frame query scheduler (opt-in)

`new SplineFrameQueryScheduler(registry).runFrame(requests, limits)` accepts one fresh frozen or rigid request per owner. A retained round-robin order rotates first opportunity each frame, keeps existing owners' relative order, appends new owners and removes absent owners. At stable membership each owner is first once per N frames, but oversized requests may still be denied forever. Results are diagnostic; any registry publication during the batch marks clear/uncertain results stale. Requests are not queued across frames, no movement is performed, and caller must supply fresh geometry. `reset()` releases retained identities between scenes. Use one scheduler per participating population; direct queries bypass it. Native acceptance and Orbit Sphere admission remain unchanged.

## Frame query population profile

Run `npm run profile:frame-query` in the source repository. The standalone headless profiler compiles runtime TypeScript, runs mixed frozen/rigid scheduler requests for sparse 64/256 full cycles, a sparse 1024 partial cycle and dense 128 overlapping owners, and writes `builds/frame-query-profile-v2.json`. It checks dispatch/pair/interval caps, service fairness for equal-cost full cycles, no false clearance of overlaps and exact query accounting. It reports first-opportunity counts, service distribution, wait, budget deferral, utilization and observational latency percentiles. A 64-owner full-cycle version is included in normal shape regression. No elapsed-time threshold is used; partial cycles cannot establish complete service. Node headless only, not Cocos/native performance or movement acceptance.

## Adaptive query allocation (opt-in)

Pass `{initialPairTests:16,initialRigidIntervals:16,headroom:1.5}` as the third `runFrame` argument to enable cost learning and age priority. Requests with more consecutive budget deferrals run first, with the rotating owner ring breaking ties. A stable clear/uncertain report updates the per-owner cap from measured work and headroom; observed cap exhaustion grows it, while a denied dispatch does not. Requested per-query limits and shared frame caps remain hard. Stale/failed reports do not learn costs. Changing kind, leaving the batch, reset or returning to default round-robin discards relevant history. Per-result allocation includes prior deferral age, requested/effective work cap and next learned cap. This is diagnostic scheduling only; age priority is not a guarantee of service or collision clearance. No native authority.

## Paired frame query policy comparison

`npm run profile:frame-query` now emits profile schema v2 with `comparison`: both policies run independently on the same deterministic workloads, identical frame caps and obstacle publications. Mixed cost, changing contention and deliberate start overlaps exercise both query kinds. Metrics include per-kind completed/deferrals, maximum consecutive deferral (including trailing waits), Jain service fairness (null if nobody completes), work spent on budget results, peak/total work, utilization and observational latency. A known overlapping starting pivot must never clear. There is no assertion that adaptive wins or that headless timings transfer to native. Validation CI uploads `cocos-splines-frame-query-profile-<sha>`; quick paired regression is also in the existing shape test. Runtime admission unchanged.

## Diagnostic start-contact optimization

`SplineFrameQueryScheduler(registry)` enables early zero-prefix hold for its shared budget; `new SplineFrameQueryScheduler(registry,false)` retains exhaustive behavior for comparisons. Once the indexed query already has a conservative zero fraction, further candidates cannot improve clearance; the diagnostic returns the possible obstacle and null nearest distance, rather than exhausting work. A zero-angle rigid root sweep with a possible hit at zero can also return immediately (one interval). Rotating root envelopes are not eligible for that shortcut. Direct registry calls and ordinary budget scopes default to existing exhaustive behavior. Profile v3 compares both policies with and without this fast path on identical workloads. No native/runtime clearance change.

## Hysteretic cost learning (experimental)

Use `costLearning:'hysteresis', shrinkAfter:3` in adaptive options to preserve a learned cap through short periods of cheap query work. It does not learn a larger cap from a frame-clipped or caller-limited failure. Actual learned-cap exhaustion doubles the cap within hard limits; successful stable reports increase it when needed, or shrink it by at most half after the specified number of low-cost completions. Initial cap is the lower floor; requested/frame caps always apply. Immediate learning remains default for comparison. Profile v4 includes both policies and an exhaustive start-contact baseline. No clearance guarantee, native performance claim or runtime authority.

## Budget-aware tail packing (experimental)

Enable `workPacking:true, protectAfter:8` in adaptive options. A last stable completed work count estimates the next request's cost; a positive remaining work tail may be reserved for a cheaper request instead of attempting an estimated non-fitting request. The first actual dispatch in each query family, cold estimates and owners aged at least `protectAfter` are not packing-skipped. Caller/learned caps still apply, and skipping returns a zero-clearance budget diagnostic, with no indexed work or cost learning. `packingSkipped` is a separate count (not a registry budget denial); `allocation.estimatedWork` and `packingSkipped` explain each decision. Predictions may be wrong and are not geometry bounds. Age protection ensures an opportunity, not completion. Default policy unchanged; profile v5 includes paired packing comparison. Native/runtime authority unchanged.
