# Cocos Splines V2 — Proximity native acceptance & profiling (Creator 3.8.8)

**Status:** Manual native validation pending. Headless Node.js tests and CI are not substitutes for running Cocos Creator with the project's actual physics backend.

## 1. Environment record

Before testing, write down Creator version (target 3.8.8), platform (Editor Preview / Web / native build), physics backend, operating system, CPU/GPU, canvas frame cap, target FPS, dependency versions, plugin commit SHA and test scene revision. Verify the Cocos Gizmos dependency is installed. Perform the same sequence on each backend used by the project; do not assume identical shape scale semantics.

## 2. Minimal reproducible scene

Create a 3D scene with a SplineContainer (straight line, bent section and cross-spline junction) and two SplineAnimate followers with distinct Target nodes. First leave all proximity options disabled to confirm baseline traversal. Then enable **Enable Proximity Avoidance** on both and set Radius and Safety Gap explicitly. Test with 16 samples; repeat with 2 and 64 samples on sharp bends. Enable **Proximity Predict Agents** and use a 0.25-second horizon, testing zero, approaching, receding, side-crossing and opposite-heading velocity.

Use visually distinct, temporary nodes to show follower positions. Do not add a Rigidbody unless the test intentionally compares the physics response: this feature performs admission/preview avoidance, not physical collision resolution.

### Collider matrix

| Shape | Setup | Expected behavior to inspect |
|---|---|---|
| Sphere/manual | Radius 0.5 on both followers | Static separation; blocked/cleared events only on state changes |
| BoxCollider / World AABB | Rotation and local center offset | AABB fallback matches reported worldBounds |
| BoxCollider / OBB opt-in | Rotated long/flat box; nonuniform orthogonal scale | Collision at narrow box geometry, less false-positive at AABB corners |
| CapsuleCollider | X, Y, Z directions; shifted center, uniform scaling | Contacts with cylindrical body and end caps; unsupported/sheared transforms fall back |
| MeshCollider | Indexed, non-convex, readable mesh asset (Allow Data Access) | Double-sided triangle contacts; BVH cache stable when mesh/transform stable |
| MeshCollider fallback | Convex mode, unreadable, oversized or unsupported mesh | Safe World AABB or manual sphere fallback, no missing obstacle/crash |

For each case, compare stationary and moving obstacle scenarios, seek and pause/resume, disable/enable, destroy, changing Target, and scene unload/reload. Verify that invalid bounds and expired references never leave ghost obstacles. Pay special attention to mesh center offsets, submeshes, transform changes, and backend-specific worldBounds inflation.

## 3. Prediction acceptance

1. Move follower A and B toward each other on the same path; confirm the measured velocity and the earlier predicted stop versus static mode.
2. Move A and B across perpendicular splines at the same height and repeat with a bridge at Y=3. Confirm vertical separation is respected.
3. Move an agent rapidly into the search volume from outside. Verify Broadphase candidates include the approaching agent.
4. Pause, seek, teleport and change splines. Verify the old velocity is cleared before the next query.
5. Test low and high frame intervals, high scene density, and sudden turn/acceleration. Note that linear prediction is **not** guaranteed under nonlinear motion or unordered client updates.
6. Disable all opt-in proximity toggles, reopen the scene, and verify that the original behavior is preserved.

### Advanced acceleration and rotation-envelope acceptance (preview)

With both followers explicitly enabling **Proximity Predict Agents**, separately toggle **Proximity Predict Acceleration** and **Proximity Predict Rotation Envelope**. The two advanced fields must remain OFF for existing serialized scenes.

1. Run a straight follower at two controlled speeds over successive frames; check that acceleration is unavailable after the first observed frame, then becomes the delta of World velocity divided by frame seconds. Invalid/out-of-range acceleration must not persist.
2. Apply acceleration towards and away from a crossing follower, repeat with minimum 2 and maximum 64 sweep samples. For a constant-acceleration path the inflated chord prediction must not miss contact even with two samples; it can report an earlier stop.
3. Rotate a non-spherical BoxCollider/OBB around its World orientation while a follower passes near its swept area. With rotation-envelope ON, check for conservative bounding-sphere blocking. With OFF, verify the existing narrowphase remains unchanged. This is *not* an exact rotated OBB/Mesh sweep and may cause false positive stops.
4. Repeat with offset child colliders and dynamically updated MeshCollider geometry. The envelope follows the **registered World shape center** and does not model orbiting a remote pivot exactly; record any observed discrepancy.
5. Pause, seek, reverse, teleport, disable and switch splines after measuring acceleration/angular speed. Verify registry resets all advanced motion fields. Reload the scene, change opt-in switches at runtime and ensure stale prediction cannot reappear.
6. Record accelerated candidate and rotational-envelope candidate counts plus prediction horizon in telemetry. Compare Editor Preview and target-platform builds; neither physics authority nor client/server synchronization is implied.

## 4. Profiling workflow

### Headless (CI / local Node.js)

Run:

```bash
npm install --no-save --no-package-lock --ignore-scripts typescript@5.9.3
npm run profile:proximity
```

The script checks complexity ceilings deterministically and writes `builds/proximity-profile-v2.json`. It logs p95 **Node.js runtime observations only**, not Editor frame time. The CI workflow uploads the JSON separately from the ZIP preview. Inspect `lastCandidates`, `lastBvhNodes`, `lastTriangleTests`, `lastFallback` and `lastPredictedCandidates`.

### Creator 3.8.8 query timing

During a representative gameplay session, the project can opt in at runtime to the existing `SplineProximityRegistry` singleton (use the correct relative import from the project's scripts):

```ts
splineProximityRegistry.startProfiling(() => performance.now(), 2048);
// Run at the target frame rate under the chosen physics backend.
const partial = splineProximityRegistry.getProfilingSummary();
// After the capture:
const result = splineProximityRegistry.stopProfiling();
console.log(JSON.stringify(result, null, 2));
```

The profiler is **OFF** by default; its ring buffer is bounded and `clear()` resets samples. This timer covers only `SplineProximityRegistry.limit()`. For full-frame cost, also use the Creator Profiler and capture total frame CPU, graphics/GPU, memory, allocations, GC and physics. In particular, a moving MeshCollider can rebuild its BVH outside the measured `limit()` duration, so do not attribute that cost to the limit-timer alone.

Collect at least three comparable runs each with 100 / 500 / 1,000 agents, before and after enabling prediction and with a representative static mesh. Record p50/p95/max, fallback rate, candidate-pruning fraction, BVH node visits, triangle tests, memory growth over 2 minutes and frame-rate stability. Decide performance budgets from the *actual target hardware*, not generic CI latency values. If a large velocity horizon expands the query beyond the cell budget, fallback is correct but may be expensive; record it rather than suppressing it.

## 5. Acceptance gates and remaining blockers

- Headless CI must pass TypeScript, verify, regression, deterministic proximity complexity gates, and ZIP preview packaging.
- Native Creator 3.8.8 scene must save/reopen, instantiate, and survive component enable/disable without stale registry state. Validate actual 3D Collider.worldBounds semantics per backend and visible Gizmos/Inspector options.
- Compare Physics backend contact shapes with the geometry used by SplineProximity for Box, Capsule, and Mesh, including scales, convex settings and transformed children. Document disagreements instead of silently claiming parity.
- Measure representative load with Editor Preview and a target-platform build; require an owner-approved latency/memory budget before treating performance as production-ready.
- Native Undo/Redo, Prefab overrides and physical collision resolution are **not** certified by these headless tests. Multiplayer server authority and acceleration/rotation-aware prediction remain separate roadmap items.

Capture screenshots, CI URL, performance JSON, backend settings and scene/package revision with each acceptance report. Do not create tags or Releases until the owner explicitly approves.

### Rotating narrowphase foundation (3.6c1)

Pure offline query supports known world angular velocity about a world pivot, linear translation and optional constant acceleration, sphere against rigid OBB/capsule. `clear` means all intervals were pruned by a Lipschitz distance bound with numerical padding, `contact` has a sampled overlap witness, and `uncertain` requires conservative blocking at its lower fraction. Fractions refer to one linear query segment. This is not formal floating-point certification, a general rotating triangle mesh solver, physics response or a connected Creator feature yet. Native NOT RUN. Future registry integration must include remote-pivot orbital broadphase, motion reset lifecycle, opt-in controls and native validation before replacing the existing envelope.

### Directional angular velocity (3.6c2)

The current rotation-envelope toggle additionally publishes a WORLD rad/s vector from the shortest observed quaternion delta. Check clockwise/counterclockwise and nonidentity starting orientation, q/-q equivalence, tiny turns, invalid samples and pause/seek/spline-switch/disable resets. Near 180-degree ambiguity retains only the legacy scalar if valid. Observation intervals can alias rotations over pi; the directional estimate is not physical angular velocity authority. No pivot tracking or rotating narrowphase registry dispatch in this phase. Native NOT RUN.

### Explicit pivot-aware Registry (3.6c3a)

Script API: register shape, publish current pivot linear velocity (and optional acceleration), then `setAngularVelocity(owner, worldAngularVector, currentWorldPivot)`. Query `limit(..., horizon, {rotatingNarrowphase:true})`. Re-registering a shape invalidates the pivot; publish it again against the same pose. Without explicit pivot the legacy centre-based envelope remains a fallback, not a remote-orbit guarantee. Supported OBB/capsule queries use absolute time across polyline segments; uncertain intervals block at their lower fraction. Meshes and other unsupported shapes with valid pivot use a conservative pivot sphere. Native automatic pivot capture and UI are not enabled yet; no physics or native performance certification.

### Automatic Target pivot (3.6c3b1)

Enable Proximity Avoidance, Predict Agents and Predict Rotating Narrowphase on participating followers. On the obstacle, use a direct Target BoxCollider/OBB or CapsuleCollider with readable valid world shape. A stable local-shape witness permits publication of its Target world pivot; inspect registry angularVelocity/rotationPivot after each frame. Exercise offset local center, rotation sign, pause, seek, runtime toggle and changed target/shape. Child colliders and unsupported/ambiguous motion retain centre-envelope fallback, not certified remote-pivot motion. Native NOT RUN; no physics response or performance claim.

### Fixed descendant collider witness (3.6c3b2)

Automatic pivot accepts Box/CapsuleCollider under Target through at most 16 stable local-transform nodes. Explicitly select the collider. Check nested offsets, q/-q, independent child TRS, reparent and external edits. Only matching ancestry and target-relative shape publish a pivot. Changed context resets prior acceleration history; independent movement retains legacy fallback, not a certified remote-pivot orbit. Native NOT RUN.

### Rotating triangle mesh surface (3.6c4a)

Explicit registry API accepts an immutable WORLD triangle BVH, bounded pivot/angular vector and velocity. Query with rotatingNarrowphase; temporal samples reuse the same BVH by inverse rigid transform. Budget exhaustion and ambiguous intervals conservatively block. Mesh is a double-sided surface, not volume occupancy. Native SplineAnimate automatic mesh pivot is not yet enabled. Native NOT RUN; no guarantee of arbitrary animated meshes or physics response.

### Automatic mesh motion witness (3.6c4b)

Enable Use Collider Bounds, Use Mesh Collider, Predict Agents and Predict Rotating Narrowphase. Select a saved readable non-convex MeshCollider on Target or a stable descendant. Confirm source hash and Target-relative affine transform are stable while the world BVH follows pose; asset replacement, hash revision, center/relative transform edit, convex or unreadable mesh rejects pivot until a valid stable sample. Verify pause clears motion. A mesh hash is an engine revision proxy; unreported in-place edits and deforming geometry are not supported. Native NOT RUN. Current implementation rebuilds the WORLD BVH when registration pose changes; temporal queries reuse that BVH.

### Rotating telemetry and examples (3.6c5)

Use Install Examples / Traffic/RotatingProximitySetup.md and RotatingProximityExample.ts. Last/total rotating counters separate actual candidate owners, dispatched segment results, uncertainty, budget exhaustion and envelope fallback. Profiler aggregates the current rolling window. Native visual scene RC01–RC08 NOT RUN. Isolated comparison does not certify native physics or rendering.

### Shared rotating query budget (3.6c6a)

Default maxima per query: 1024 rotating dispatches, 4096 temporal intervals, 65536 BVH node/triangle considerations. Lower them with PredictionOptions.rotatingBudget {dispatches,intervals,meshWork}; zero forces envelope fallback for that resource. Remaining owners are still checked; budget exhaustion does not grant clearance. Numerical exceptions conservatively charge reserved work. Counters queryBudgetFallback and meshWork distinguish shared budget fallback and actual/charged BVH work. Candidate order can change conservative limits under exhaustion. Run npm profile proximity via existing package script and inspect rotating_256_obb_agents / rotating_mesh_2049_triangles; latency is observational, not a native FPS guarantee. RC01–RC08 remain NOT RUN.

### RC01–RC08 evidence review (3.6c6b)

From repository root, run `node docs/native-qa/rotating-qa-acceptance.cjs template > rotating-manifest.json`. Fill full preview build SHA and environment. For each case add actual observations and relative evidence paths; RC01 PASS also requires comparisonLog pointing to the isolated example Console output. `node docs/native-qa/rotating-qa-acceptance.cjs review rotating-manifest.json` validates required fields, comparison fractions/counters, file limits and SHA-256. Exit 2 = incomplete/inconsistent; exit 0 = ready for manual review only; exit 1 = malformed input. Never mark unexecuted cases PASS. Native RC01–RC08 NOT RUN here. The review cannot authenticate Creator runs or verify visual evidence. Use `npm run profile:proximity` for headless structural benchmark separately.

### Physical Traffic foundation (3.6d1a)

Pure SplineTrafficMotion proposal uses world units/sec and units/sec², a stationary stop boundary for one tick, and analytic acceleration/cruise/braking. Reconcile only an already-authorized world-distance prefix. Emergency clamps explicitly violate requested deceleration when necessary; no contact force/rigidbody response. No live follower mode yet. Native NOT RUN. Future integration must map real world arc distance and reconcile signal/headway/proximity admission transactionally, reset motion on lifecycle changes and preserve legacy behavior.

### Stop lookahead (3.6d1b)

Compile a sampled centerline world arc for the current geometry revision and call forecastTrafficStop with explicitly resolved exits, selected headway lanes and a traversal boundary. Querying must not enqueue or reserve slots, fire events, advance RoundRobin or mutate telemetry. Span travel never wraps implicitly. Closed-track headway may forecast beyond the seam. World arc is sampled, not exact; offset paths, moving geometry and actual Proximity admission require subsequent integration. Native NOT RUN.

### Initial Physical Motion follower (3.6d1c1)

On an open spline choose Speed, Once, Linear; enable Physical Motion and set positive Physical Acceleration/Deceleration. Speed is the target WORLD units/sec in this opt-in mode; controller rate scales the target up to 1000. Disable modifiers, Speed Profile, offsets, routing, headway, proximity and lane options for this initial slice. Invalid combinations pause with physicalMotionError. Read currentPhysicalSpeed in script. Test a nonuniformly scaled spline, stop at endpoint, reverse/seek/pause/restart and enable/disable. Explicit seek/restart is required if an external edit moves the target off centerline. Large dt is capped at 10 seconds; unused time is discarded. Native NOT RUN; no actual physics response or collision guarantee.

### Physical Headway (3.6d1c2)

With the initial Physical Motion open centerline settings, Enable Headway is now allowed. Use registered leaders in the same logical lane, including paused followers. Headway World Gap defines a stationary per-tick stop distance; Headway Brake Distance is intentionally ignored in physical mode (analytic braking replaces it). Verify smooth approach, hold, blocked/cleared events, resume, reverse and late leader movement. currentPhysicalSpeed and physicalEmergencyStop expose the committed speed and emergency discontinuity. A leader callback changing position causes another admission check before the next write. Existing overlap is held, not depenetrated. Native NOT RUN. Routing, actual proximity and lateral motion remain unsupported in this slice.

### Physical Junction FirstOther (3.6d2a1)

Use two open centerline splines with coincident junction link world positions, Speed/Once/Linear, Physical Motion, FirstOther and Enable Traffic Capacity. All selected transfers stop at the marker even if Green; only then reach/queue/admit, and destination resumes from rest on a later tick. Test Red/Yellow, FIFO/priority, occupied capacity, two followers, destination headway and geometry edits. Existing slot lifetime follows legacy gate semantics. Noncoincident exits pause with physicalMotionError. No rolling transition, other routing modes or native transaction guarantee. Native NOT RUN.

### Rolling FirstOther (3.6d2a2a)

Physical Rolling Junctions defaults OFF. Enable only for coincident aligned open centerlines; admission preview checks signal/capacity/FIFO, destination headway and available braking distance to the next stop. A short directional chord comparison (dot >= 0.9999) approximates tangent compatibility. Sharp turns stop. At marker, use actual admission and revalidate carry after callbacks. Late denial can cause emergency stop. At most one transfer per update; unused time is discarded. Verify preserved speed, red during Reach, short destination, reverse and sharp corner. Native NOT RUN; no multi-junction time preservation or other routing modes yet.

### Rolling time preservation (3.6d2a2b1)

Successful positive-speed rolling FirstOther transfers now consume only the actual analytic prefix time; continue on the destination in the same update. At most 16 leg proposals and 10 seconds per update, remaining time is discarded at the cap or on a stop, wait, emergency, callback invalidation or zero-time seam. Nonrolling behavior unchanged. Verify one large tick versus partitioned elapsed time, short destination, callback pause and recursive update. Geometry edits must update native revision for cached world arc invalidation. Native NOT RUN; no guarantee of identical multi-junction partition results or moving-leader simulation.

### Physical ShortestRoute (3.6d2a2b2a)

Use Physical Motion, Enable Traffic Capacity, ShortestRoute, valid open Route Destination, Stop On Route Arrival ON and Physical Rolling Junctions OFF. Route solver filters noncoincident transfers (max gap 1e-5 or stricter authored limit). Follower stops at each selected switch and at the exact route goal, including an interior progress or initial pose. Verify red/green, no early reservation, one arrival, unreachable destination and route change while waiting (pause/replan required). No congestion reroute or rolling ShortestRoute yet. Native NOT RUN.

### Physical Rolling ShortestRoute (3.6d2a2b2b)

Enable Physical Rolling Junctions with the preceding ShortestRoute settings. Aligned, admitted transfers may preserve speed and unused time, but destination lookahead must stop at the route goal (including mid-spline) or next selected junction, whichever is first. A goal at the destination entry has zero rolling clearance. Test an interior goal, a goal at the entry, late Red during Reach, a Switch callback changing the destination, and arrival once. A changed callback route discards old carry; a changed selected wait exit remains fail-closed. Existing one-leg sampled chord/braking limits and 16-leg / 10-second update cap apply. Native NOT RUN; no moving-leader prediction, congestion reroute, physical contact response or multiplayer guarantee.

### Physical ShortestRoute replan (3.6d2a2b2c)

While waiting at a reached entry, call followRouteTo with a changed goal: old queue request is cancelled immediately, occupied slot is retained and the marker remains the replan anchor. Identical programming does not cancel FIFO. On the next playing tick resolve the route; another exit of that exact entry may queue/admit from rest without another Reach, a forward goal on the current spline clears waiting and resumes on a later tick, and a goal at the marker arrives without transfer. Direct serialized edits take effect on retry, not immediately while paused. Unreachable or changed entry pauses and cancels the queue; different coincident entry requires explicit seek/restart. Check both queues, occupancy, event count, stopped pose and cleanup. Native NOT RUN. No speculative congestion rerouting or other routing modes.

### Physical Manual Junction (3.6d2a2b3a)

Use Physical Motion, Speed/Once/Linear, open centerline, JunctionMode Manual and Enable Traffic Capacity. Follower brakes at the reached marker before calling On Reach. Gameplay may synchronously call event.follower.requestJunctionExit(index). No valid choice continues on the original spline from rest next tick; selected exit validates coincident world positions, configuration, headway and actual gate admission. Red/capacity denial retries the same exit without repeating Reach. Rolling toggle does not carry velocity through Manual. Callback pause or invalidation discards the choice; outside-Reach requests do not program future crossings. Verify alternate exits, no request, invalid/entry index, red/green, FIFO and pause. Native NOT RUN.

### Physical RoundRobin Junction (3.6d2a2b3b)

Use the same open centerline settings as Physical Manual but JunctionMode RoundRobin. Each actual reached marker stops before selection; shared RoundRobin cursor advances once after valid Reach, including a selected exit that later fails admission or geometry validation. Preview and retries never advance the cursor. Manual requests are ignored. Verify three followers choose exits 1, 2, 1 in actual arrival order, repeated red retries preserve selection, each FIFO/capacity is independent, callback pause does not select, and mode edits pause/cancel queue. Rolling toggle is ignored for RoundRobin transfers. Native NOT RUN.

### Physical Proximity static lookahead foundation (3.6d3a)

forecastTrafficProximity scans an explicit compiled traffic world-arc span in equal WORLD-distance windows. It calls the existing registry with predictionSeconds=0, returns the bounded available sampled prefix and reason clear/obstacle/budget, and never grants movement authority. At most eight windows with up to 64 segments each; budget coverage is not permission to extrapolate. Zero travel does not test stationary overlap. Registry telemetry may change, occupants and reservations do not. Sampled chord approximation is not continuous curved-path proof. Offline math tests only; no live follower settings, native execution or actual collision admission in this slice. Next integrate analytic braking and recheck actual prefixes immediately before pose writes.

### Static Physical Proximity runtime (3.6d3b)

Enable Physical Motion and Enable Proximity Avoidance on an open centerline with Speed/Once/Linear, Junction Mode Off, manual sphere radius, valid gap and samples, all prediction and own collider shape flags disabled. Headway may also be enabled. The analytic stop uses the sampled static lookahead prefix (including coverage-budget stop); every materialized crossing/final prefix is checked again against current registry occupants. Test static cross-spline obstacle, smooth brake, blocked/cleared once, reverse, overlap and late obstacle inserted by marker callback (emergency clamp). Registry positions are snapshots, not synchronous physics; no contact response, continuous curve guarantee or junction transfer. Event nearestWorldDistance is null for this mode (arc clearance is not Euclidean distance). Native NOT RUN.

### Physical Proximity Junction admission (3.6d3c)

Static manual-sphere Physical Proximity can now combine with FirstOther, Manual, RoundRobin and ShortestRoute with Enable Traffic Capacity. An obstacle before a junction prevents reaching the marker; a late obstacle at Reach denies destination entry (including zero-distance seam) before acquiring capacity. Existing queue and reservation lifetimes remain unchanged. Proximity Cleared callback is followed by a new validated retry on the next tick. FirstOther/ShortestRoute rolling requires fully scanned clear source plus the separately scanned destination braking envelope; Manual/RoundRobin remain stopped. Verify all modes, blocked/cleared once, no speculative slot, late Switch obstacle emergency clamp, source obstacle and destination stop. Native NOT RUN; no rollback of already committed pose after a callback creates overlap, no contact forces or moving prediction.

### Physical moving obstacle prediction foundation (3.6d3d1)

forecastTrafficProximity accepts optional predictionSeconds in [0,1]. A registered obstacle with nonzero measured velocity uses its enclosing sphere swept along the full linear translation as a capsule. Every window uses the same horizon, independent of follower distance/time mapping; no velocity uses static shapes. Current occupancy is included; broadphase expands for maximum registered speed. Conservative spatial union may stop for obstacles that would pass before the follower arrives. No acceleration/rotation prediction, timing guarantee, live follower activation or native execution in this slice. Test crossing and opposing/receding obstacles and no velocity, plus fresh static admission in next integration.

### Physical Moving Prediction runtime (3.6d3d2)

Enable Proximity Predict Agents on a supported physical manual-sphere follower and set Prediction Horizon .01–1 s. Static and linear-envelope clearance are intersected before each pose, and entry checks deny present or predicted overlap before traffic admission. Verify an obstacle crossing the spline from outside the current path, blocked/cleared, late velocity mutation during marker callback, predicted seam wait and release, and invalid horizon. Valid moving physical followers publish measured frame displacement; stopped/waiting/seek or transfer contexts clear velocity. The spatial union is conservative and can stop unnecessarily; no time-of-impact, acceleration or rotating prediction, no actual collision response. Native NOT RUN.

### Physical Acceleration Prediction (3.6d3d3)

Enable Proximity Predict Agents and Proximity Predict Acceleration on a supported physical manual sphere. Horizon .01–1 s. Registered velocity and acceleration define constant-acceleration center motion; four inflated capsules conservatively cover that quadratic path, and absent acceleration falls back to linear/static. Broadphase includes acceleration displacement and chord error. Existing static admission remains mandatory; predicted occupancy also limits rolling and exit admission. Test zero-velocity accelerating cross traffic, turnaround, braking/resume, callback edits, and invalid flags. Measurements are frame estimates, not guaranteed instantaneous motion; bounded model only, no actual collision force or rotation. Native NOT RUN.

### Physical Rotation Prediction (3.6d3d4)

Enable Predict Agents and Predict Rotation Envelope on a supported physical manual sphere. A registered obstacle with nonzero angular speed and valid velocity uses its enclosing sphere when rotating; a valid offset pivot additionally pads by its full orbit diameter. Without published pivot the model assumes rotation about the registered center. Translation and acceleration combine with this conservative spatial union. Static checks remain required, no exact angular timing or narrowphase. Verify pure rotation with zero linear velocity, pivot-offset obstacle, combined acceleration, blocked/cleared and exit checks. Native NOT RUN. Own collider bounds remain a separate phase.

### Physical own collider bounds (3.6d4a)

Use Enable Physical Motion + Enable Proximity Avoidance + Proximity Use Collider Bounds, select a valid Target or child Collider (or Target's Collider automatically), and disable Align To Spline and own OBB/capsule/mesh options. Physical query/registration use the same target-centered enclosing world sphere from bounds, including child offset. Invalid native bounds stop playback rather than move using manual fallback; last known registered radius is retained on invalidation where available. Callback resize discards stale motion suffix and replans next tick. Test translated child bounds, resize/disable, foreign collider, static/predicted obstacle and junction entry. Bounds must be synchronized by the native backend; no claim for external deformation or stale bounds. Native NOT RUN; exact own-shape sweep and orientation changes remain unsupported.

### Physical Collider Orientation (3.6d4b)

For an aligned physical follower, enable Use Collider Bounds and select a valid Target/child BoxCollider with verified native world bounds and orthogonal nonreflected box geometry. Target must have no parent or a positive uniform orthogonal parent world transform. Align To Spline may now be enabled; the sphere uses world OBB corner length plus target-center offset and a small tolerance margin rather than the changing AABB diagonal. The actual query remains a swept sphere. Validate turning under root/uniform parent, offset child, changing bounds, blocked/cleared, rejection of nonuniform parent and unsupported aligned collider types. Native bounds must be synchronized. No exact rotating own-box sweep or deformation guarantee. Native NOT RUN.

### Physical CapsuleCollider Orientation (3.6d4c)

Enable Physical Motion, Proximity Avoidance, Use Collider Bounds and Align To Spline with a verified Target/child CapsuleCollider. Keep own shape sweep flags Off. Collider world transform must be positive uniform orthogonal, and Target must have no parent or a uniform orthogonal parent. The invariant radius is max distance from Target to either world cap center plus cap radius, inflated by the same tolerance as rigid box. Test each axis, offset child, zero cylinder height, turning, blocked/cleared, resize or invalid native bounds, nonuniform scale rejection and queue transfer. Native NOT RUN; actual query remains a target-centered swept sphere, not exact capsule contact.

### Fixed-orientation own primitive sweep foundation (3.6d4d1)

Pure sweepTranslatedPrimitive accepts world sphere/OBB/capsule at a starting pose and an explicit translation displacement, stationary primitive and safety gap. Sphere pairs use relative motion; OBB pairs use continuous SAT (conservative gap padding); other capsule pairs use enclosing moving sphere fallback. The method is explicit, invalid inputs throw. Query does not mutate shapes or native poses. This slice adds no Inspector behavior and cannot admit follower movement; no rotating shapes or mesh pair sweep yet. Offline regression only, native NOT RUN. Next integrate with indexed registry and guarded fixed-orientation runtime.

### Indexed fixed-orientation own primitive sweep (3.6d4d2)

Registry.limitPrimitive accepts a WORLD primitive snapshot and matching Target anchor, then a sampled Target path. It preserves offsets even when the first point is a later lookahead window. Indexed broadphase uses the target-centered enclosing radius; AABB/mesh bounds are conservative and unsupported pairs retain sphere fallback. Pair dispatch budget exhaustion returns stopped with budgetExhausted and no obstacle, not clear. No native poses or reservation writes, no moving prediction; runtime activation remains separate. Verify lateral false-positive reduction, offset windows, mesh fallback, no owner self collision, budget and geometry changes. Native NOT RUN.

### Physical fixed-orientation Shape Sweep runtime (3.6d4d3)

Enable Physical Motion, Proximity Avoidance, Use Collider Bounds and exactly one matching flag (Use Box OBB / Use Capsule). Disable Align To Spline. Native verified shape and Target anchor feed static lookahead, fresh movement prefix and stationary seam admission. Callback changes in orientation, offset or dimensions discard the stale plan even when the enclosing radius is unchanged. Keep Predict Agents Off to test lateral clearance reduction; when enabled, the conservative sphere prediction can stop earlier. Registry publication for physical followers remains a target-centered sphere for other agents. Test offset primitive, pass beside obstacle, stop at frontal obstacle, replan after transform edit, late Reach obstacle before capacity, and no false obstacle on budget exhaustion. Native NOT RUN; no exact rotating shape or native rigid-body response.

### Fixed-orientation Capsule–Capsule narrowphase (3.6d4d4)

Static Shape Sweep now dispatches capsule pairs through rounded Minkowski difference: edges and interior face, including parallel and zero-cylinder cases. Near-parallel ill-conditioned nonzero axes retain conservative sphere fallback. No new settings. Test beside a registered capsule obstacle with Predict Agents Off, frontal stop, skew axes, initial overlap and endpoint contact. Physical followers still publish conservative sphere occupancy (actual capsule publication is a separate phase), so capsule–capsule applies when the obstacle is registered as a capsule. Native NOT RUN; no rotating contact or collision response.

### Fixed-orientation Box–Capsule narrowphase (3.6d4d5)

Mixed primitive pairs use relative motion in the box frame. Axial or point capsules use rounded extruded AABB; skew pairs use continuous SAT and eight inflated midpoint spheres, conservatively combined. Skew contact may be early. Both directions use the same kernel, no new settings. Verify lateral clearance, axial stop/gap, skew stop, rotated axes, and overlap with a registered primitive obstacle. Physical followers still publish sphere occupancy; no rotating own-shape sweep or native collision response. Native NOT RUN.

### Physical anchored shape registration (3.6d4d6)

Fixed-orientation physical Box/Capsule Shape Sweep flags now publish verified inflated world geometry at the actual Target pose; indexed position and velocity remain Target-centered, enclosing radius includes offset and inflation. Other static narrowphase queries can use the published primitive; prediction still uses conservative enclosing spheres. Invalid requested geometry drops the primitive and preserves at least the last published radius, clearing motion estimates. Verify two physical followers with parallel close paths, stationary parked target, offset collider, disable/resize, prediction and registry cleanup. Native NOT RUN; snapshots are not synchronized collision resolution or exact rotating sweeps.

### Shape lifecycle and per-forecast budget (3.6d4d7)

Physical primitive publication/validation reuses a local bounds report within a synchronous operation, re-reading after callbacks. Changed relative geometry or enclosing radius and external anchor movement at update start invalidate published motion history. Static shape lookahead shares 4096 pair dispatches across its windows; budget exhaustion preserves only completed coverage, without claiming an obstacle. Verify ordinary translation history, geometry/offset edit, external seek, pause/disable and dense scene budget stop. No global frame budget or measured native speedup; native NOT RUN.

### Rotating own primitive foundation (3.6d4e1)

Pure sweepRigidPrimitive models one fixed world axis and signed angle around a linearly translating pivot. Midpoint orientation sweeps with rotation displacement padding conservatively exclude intervals; unresolved intervals stop at their lower bound. Whole pivot sphere fallback covers unsupported inflated gaps. Verify intermediate contact with clear endpoints, full revolution and reverse rotation, offset capsule/box, combined translation and rotation, and budget exhaustion. Core only: not exact TOI, not arbitrary spline alignment, no native pose or registry changes. Native NOT RUN.

### Indexed rotating own primitive admission (3.6d4e2)

Registry.limitRigidPrimitive accepts one explicit fixed-axis signed motion around a linearly moving pivot. Spatial Hash uses the full orbit radius and pivot segment; static obstacles use primitive or enclosing AABB (mesh). An uncertain result conservatively limits movement, and exhausted budgets hold the entire request without a fictitious obstacle. Shared maximum 4096 interval dispatches, 256 per pair; domain fallback adds one conservative sphere test per failed pair. Verify intermediate contact, full turn, offset pivot, sparse scene, dense budget exhaustion, mesh fallback, and owner exclusion. No Inspector/runtime behavior yet; moving obstacle prediction and arbitrary spline alignment remain separate. Native NOT RUN.

### Sampled spline pose motion adapter (3.6d4e3a)

compilePrimitivePoseMotion consumes ordered world position/unit quaternion samples and a verified rigid source pose. It creates immutable segments using straight pivot motion and shortest world-axis rotation, reconstructed from the original primitive. Reject steps above the angular cap (default 90 degrees) and ambiguous near-half turns; full turns require intermediate poses. A sample plan is not proof that an arbitrary spline stays within its interpolation envelope. SplineAnimate shares the orientation evaluator with final transform writes, but rotating admission is not yet enabled. Test quaternion sign, reverse and world composition, later windows, offset shapes, and invalid samples. Native NOT RUN.

### Guarded aligned physical shape runtime (3.6d4e3b1)

With Physical Motion/Proximity/Collider Bounds and exactly one verified Box OBB or Capsule flag, Align To Spline is now accepted for open Junction Off with non-TargetLocal Up and rigid parent. Static registry publishes actual shape; physical braking retains full orbit sphere. Each actual movement checks a direct pivot sphere chord, then explicit position-then-rotation segments when supported. Unsupported pose compilation retains cleared conservative sphere; unresolved rigid query holds. Test aligned box/capsule rotation, stable radius, registry pose, stop/resume, callback edits, unsupported Up and parent. Explicit seeks are not admission-checked. No rotating clearance reduction or routed aligned transfer yet. Native NOT RUN.

### Stopped rotating physical junction admission (3.6d4e3b2)

Aligned verified Box/Capsule followers now support FirstOther, Manual, RoundRobin and ShortestRoute with Traffic Capacity. Destination exit direction selects the alignment pose; pivot sphere and explicit translation/rotation segments must admit before acquiring a new slot, with prediction separately tightening clearance. A rigid interval budget denial holds without a fabricated obstacle. Rolling Junctions is intentionally ineffective for rotating own-shape mode: all such transfers stop. Test late Reach obstacle, destination angle, blocked retry, manual selection, RR cursor, route arrival and reservation lifetime. Switch callbacks occur after committed transfer; no rollback or collision response is implied. Native NOT RUN.

### Continuous positional chord envelope (3.6d4e4a)

boundCubicChordEnvelope and SplineContainer.boundSegmentChord bound continuous paired position deviation over explicit cubic local parameters, using outward interval arithmetic and optional affine world linear metric. Returned endpoints are local, bound is world-metric when requested. Reverse and zero-length intervals supported; numeric overflow returns unresolved. The proof concerns supplied controls, not native evaluation or frame rotation, and does not yet relax runtime braking. Verify reversed/plane-projected handles, world matrix with nonuniform scale/shear, curves with equal endpoints and intermediate excursion, and partial segments. Native NOT RUN.

### Piecewise positional envelopes (3.6d4e4b)

SplineContainer.planProgressChordEnvelope maps a non-wrapping normalized local arc-progress span through the current evaluator LUT, splits by knot boundaries and uses adaptive outward-rounded positional bounds. The ordered pieces retain local chord endpoints and segment/u bounds, optionally in world metric. Unresolved results include only the contiguous proved prefix; never interpret the rest as cleared. Test multiple knots, reverse, exact knot endpoints, zero movement, bounded dense curves, and nonuniform world scale. Runtime unchanged; no frame rotation proof or native validation yet.

### Ideal tangent and fixed-up orientation envelopes (3.6d4e4c1)

Core bounds normalized local Bézier derivatives and ideal constant-up frames against a midpoint reference. Near-zero derivative or near-parallel up returns unresolved. frameDisplacementFactor is a bound on the operator difference between ideal rotations; multiplying by pivot radius yields a rotational displacement bound in the same rigid metric. SplineContainer exposes explicit local segment APIs. Test planar and 3D constant-up, reverse, cusp and up singularities; no knot-slerp/TargetLocal guarantee, engine quaternion proof or changed runtime braking. Native NOT RUN.

### Combined fixed-up pose envelope (3.6d4e4c2)

SplineContainer.planProgressPoseEnvelope returns ordered frozen-midpoint-frame chord pieces with totalPadding, combining continuous position and rigid orientation displacement at the supplied pivot radius. Adaptive subdivision shares work caps; unresolved returns only the certified piece prefix. Explicit zero-width knot-side samples cover the selected frame at exact endpoints, but do not certify rotational interpolation across a discontinuous knot. Validate actual engine frame convention, rigid metric, geometry and extra native rounding allowance before narrowing clearance. Runtime still uses orbit sphere. Native NOT RUN.

### Axis-aware rotating narrowphase (Q2a)

The existing opt-in sphere-vs-rotating OBB/Capsule/Mesh query now excludes intervals using maximum perpendicular orbit radius and interval-local relative quadratic translation, plus the maximum angular chord displacement over the interval (saturates at a half-turn, not endpoint displacement). Axial offsets no longer inflate the geometric orbit bound. Full orbit remains in numerical padding; unresolved intervals still block, and shared caps/fallbacks are unchanged. Test high angular rates, long axial offsets, oblique/remote pivots, multiple revolutions and acceleration reversal. This is a tighter conservative model in ordinary bounded floating-point inputs, not exact TOI, a formal floating-point certificate, or a native CPU/physics guarantee. Native NOT RUN.

### Rotating 3D oracle and comparison (Q2b)

Run `node tests/spline-rotating-proximity-oracle-v2.test.cjs` from the source checkout (TypeScript compiler required). The test independently rotates OBB axes, capsule endpoints and mesh vertices forward in WORLD space using a quaternion, evaluates static distances and samples 1025 points per case. A sampled overlap must not be cleared or passed by a returned prefix; contact witnesses are independently checked. Frozen pre-Q2a solver uses the same input and caps. The generated `builds/rotating-proximity-q2-profile.json` records per-case statuses, intervals and BVH considerations plus aggregate improved/unchanged/regressed counts. Axial test cases require one interval in the current solver and strictly fewer intervals than the baseline. This is not a continuous oracle or a native CPU/GC benchmark; no assertion of universal performance improvement. Native NOT RUN.

### Two moving primitive foundation (Q2c)

Core/SplineMovingPrimitivePair exposes sampleMovingPrimitivePose(shape,motion,fraction) and sweepMovingPrimitivePair(aShape,aMotion,bShape,bMotion,gap,options). Both shapes use the same normalized fraction, linear WORLD pivot displacement and explicit signed rotation about a fixed unit WORLD axis (up to four revolutions). Input centers/pivots/displacements are bounded to 1e5 per component; orbit enclosure including numeric inflation must fit 100 World units. No acceleration, scale or arbitrary spline interpolation. Zero angles delegate to the existing relative translation kernel. Rotating intervals freeze both orientations at midpoint and add both angular chord bounds; unsupported inflated gap falls back to relative enclosing pivot spheres. Clear means no retained potential contact under the stated model; uncertain lower is a conservative prefix boundary, upper is the interval end (not a certified collision time). A translation result upper is 1. Budget 0–256, fraction tolerance 1e-6–0.1 (default .001). No native mutation, no registry integration, no exact TOI or formal floating-point certificate. Native NOT RUN.

### Moving OBB directional SAT (Q2d)

The two-moving-primitive solver now attempts an additional fixed-axis separation certificate for rotating OBB pairs at each interval. Candidate axes are the six midpoint box axes and nine cross products, excluding degenerate axes. Directional center motion and support extents are bounded using perpendicular and cross-product Rodrigues terms (cosine/sine bounds saturate for large angular windows), with linear relative translation, safety gap and numerical margin. A successful projection excludes the whole modeled interval; failure retains the Q2c generic sweep and pivot-sphere fallback. The test-only forward quaternion/corner-projection SAT oracle samples 120 seeded 3D cases and checks known overlap prefixes, plus long axial offsets, gap, oblique axes and multiple revolutions. Sampled evidence and ordinary floating-point bounds, not a formal certificate or exact TOI. Native NOT RUN; no runtime integration.

### Moving capsule directional exclusion (Q2e)

The moving-pair solver bounds both capsule spine endpoint projections over each angular interval, with relative linear travel and invariant spherical radii. Candidate fixed directions include spine axes, cross product, pivot axes and endpoint-to-spine vectors. Any separating projection excludes the interval; failure retains the generic Q2c sweep/fallback. Shared angular projection math also serves OBB. Independent sampled segment-distance oracle (144 seeded cases, up to 1025 samples each) covers skew/parallel/degenerate spines, eccentric pivots, multiple turns and gap. Correct old Q2d fallback-counter fixture to exercise mixed box/sphere instead of an OBB pair eligible for directional exclusion. No exact TOI or native performance claim; native NOT RUN.

### Mixed moving OBB/capsule directional exclusion (Q2f)

The mixed pair now attempts fixed separating projections using shared box support and capsule spine endpoint bounds. Canonical relative travel is box minus capsule; reverse query order negates travel. Candidate axes include box faces, spine cross products, pivot axes, endpoint-to-box and corner-to-spine vectors; this is sufficient exclusion, not a complete rotating SAT test. Inconclusive intervals retain Q2c generic sweep/fallback. Independent sampled oracle transforms the moving spine to the actual rotated box frame and minimizes segment/AABB squared distance across its piecewise quadratic regions. Tests include 144 seeded 3D cases in both dispatch orders plus axial/oblique, rounded corner, tangency and multi-turn examples. No exact TOI, runtime activation or native performance evidence. Native NOT RUN.

### Indexed explicit moving primitive admission (Q2g1)

Registry setExplicitMotion(owner,motion) accepts an already registered sphere/OBB/capsule (not AABB/mesh), copies and validates the model, and returns false for an absent owner. getExplicitMotion returns a detached copy; clearExplicitMotion, geometry republish, remove and clear invalidate it. Legacy velocity setters are independent. limitMovingPrimitive(owner,shape,motion,gap,options) uses one common normalized horizon: callers must publish all applicable models for that horizon; missing models are assumed static, not predicted. Current-center spatial hash expands by maximum full pivot orbit plus travel, static radius and query orbit. Static mesh uses enclosing AABB; domain failure uses conservative static pivot-sphere fallback or holds; explicit moving domain failure holds. Shared local interval cap 0–4096 (256 per pair). Partial spatial collection or exhausted interval budget holds zero with no fictitious obstacle. No reservations, atomic frame commit, runtime activation, or native guarantee. Native NOT RUN.

### Shared moving frame budget and telemetry (Q2g2)

SplineFrameQueryBudget.limitMovingPrimitive shares maxRigidIntervals with existing rigid queries; snapshot.movingIntervals is a subset, not additional capacity. Reservations are charged before dispatch, verified unused work refunded, invalid reports/exceptions retain reservations. Closed, busy and depleted requests hold at zero without registry dispatch. Optional broadphase meter is shared. Registry lastMoving/totalMoving counters cover dispatched queries, outcomes, candidate and interval work; denied session requests are counted in the session, not registry. Rolling proximity profile aggregates only retained readings, supports legacy telemetry with no moving counters. Node complexity workload requests 64 owners with 16 shared intervals; no native timing or fairness guarantee. Native NOT RUN.

### Exclusive explicit moving horizon (Q2g3)

Registry.openMovingHorizon(seconds,participants,optionalFrameLimits) opens one exclusive scope (duration >0 and <=1 seconds, 1–4096 distinct registered primitive owners). Clear all unscoped explicit models first. Publish every participant through handle.publish(owner,motion), including stationary participants; unlisted occupants are assumed static. Motion is a full-horizon signed fixed-axis rotation and linear WORLD pivot displacement, not velocity. handle.seal() succeeds only after complete publication; handle.limit(owner,gap,options) uses the registered start shape and its own published model. A result status queried only means the query ran; inspect plan and fraction. Other statuses return fraction 0 and plan null. Any geometry republish/remove/clear or external explicit model clear invalidates the entire scope via revision; inferred velocity setters are independent. No unscoped moving dispatch or publication during scope. close() is mandatory and idempotent; it clears scoped models and closes the optional budget. No pose commits before close: these independent query fractions are not a proof that independently clipped or sequentially committed participant paths remain collision-free. No native runtime activation or simultaneous commit protocol yet; native NOT RUN.

### Runtime motion proposal adapter (Q2g4a)

SplineAnimate.captureMovingMotionProposal(toProgress,seconds,modelAllowance,direction?) is explicit read-only preparation. Requires restricted Physical Motion Speed/Once, verified OBB or capsule, matching registered start shape/anchor, same-progress frozen-frame geometry witness and no prediction/headway/unsupported alignment. Destination must remain in the eligible segment. Core compiles two immutable position-then-rotation phases with equal normalized halves and positive composed gap; this is a proposed coordination split, not measured native interpolation or elapsed spline motion. isMovingMotionProposalCurrent recaptures the geometry/model and checks static revision. No registration, horizon opening, progress advancement, clearance or pose write; old admission remains authoritative. Offline mock tests do not certify native transform behavior. Native NOT RUN.

### Common two-phase shadow admission (Q2g4b)

SplineAnimate.inspectMovingMotionGroup(preparedCandidates,frameLimits,maxOccupants=4096) delegates to inspectMovingRuntimeGroup. Caller declares all moving participants, same duration; other registered obstacles assumed static. A bounded geometry-only registry copy preserves static shapes (immutable BVHs shared), rejects active/unscoped explicit motion. Translation must clear for every participant before advancing scratch geometry to the rotation seam. Both phases share the remaining dispatch/rigid/broadphase caps; snapshot construction separately capped. Each query includes maximum peer model allowance conservatively. Exact start and seam, revision and live witness checks. Results candidate-clear, candidate-limited, inconclusive, unavailable or stale are diagnostic only. No independent clipping, real registry mutation, native pose commit or authority; engine sequential writes may differ from the synchronized mathematical model. Native NOT RUN.

### Owner-major write-order preflight (Q2g4c1)

SplineAnimate.inspectMovingMotionWriteOrder(candidates,frameLimits,maxOccupants) first requires Q2g4b common-phase clearance, then simulates the exact caller order: each owner translates, rotates, then the next owner. Others remain stationary at their most recently completed shadow pose. Uses maximum group gap plus peer allowance and the remaining common-phase budget; no sorting/retry or individual clipping. The optional sequential report contains ordered attempted steps, status, possible obstacle and stage budget. Candidate-clear requires all modeled serial writes as well as both common phases to clear; remains diagnostic. Example: two followers moving forward together may clear common motion but rear-first write can hit the leader's old pose, while leader-first clears. No live pose writes, native readback, rollback or runtime authority. Native NOT RUN.

### Guarded owner-major commit protocol (Q2g4c2)

An explicit external scheduler can call `SplineAnimate.commitMovingMotionWriteOrder(candidates, limits, writer, options?)`. The scheduler supplies four synchronous functions:

| Function | Contract |
| --- | --- |
| `isContextCurrent()` | Verify exclusive scheduling, live targets, unchanged dependencies and stationary obstacles. This guard must remain valid after a participant writes. |
| `read(owner)` | Read the actual World position, rotation and collider-derived primitive at the native pose. |
| `writePosition(owner, value)` | Write World position only. |
| `writeRotation(owner, value)` | Write World rotation only. |

Each call performs fresh common-phase and serial preflight. It compares the whole roster before and after each write and rejects a changed registry revision or competing horizon. Non-writing participants must match their last verified snapshots. The writing participant's endpoint tolerance is capped at the smaller of one quarter of its model allowance and 0.00001 world units, with a corresponding quaternion-distance bound. The last observed pose becomes the next pre-write witness. The readback budget is planned before preflight with a default cap of 16,384 calls and a maximum of 65,536.

If a writer throws, returns false, or has missing or divergent readback, the protocol stops. It reports attempted writes, the verified prefix, and the last observed checkpoint. It never guesses whether a throwing setter changed the pose or attempts a reverse write. After any attempt, the scheduler must reconcile native pose, playback progress and registry state before returning control to normal playback. Readers and other writers must stay outside that interval. No ordinary `update()` path invokes this protocol. Endpoint comparison is headless-verified, and native interpolation, transform callbacks, lifecycle and recovery still require Creator 3.8.8 evidence.
