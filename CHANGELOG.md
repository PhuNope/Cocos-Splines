# Unreleased — V2 quality and distribution readiness

- Add multi-Junction lane cache stress and LRU regression; validate route options before cache lookup to prevent invalid-key aliasing.

- Share immutable compiled lane table snapshots between Junction and Network routing; use identity tokens for prepared table signatures and retain raw input validation.

- Reuse bounded compiled Junction lane mappings with exact authored-content validation; guard follower Inspector when Editor selection is unavailable.

- Expose read-only effective follower lane state and recorded traffic rejection in SplineAnimate Inspector.

- Add read-only Junction Lane Mapping Inspector diagnostics and reconcile selected historical roadmap gaps.

- Add LM01–LM10 offline native evidence review and V32 round-trip parity; correct merge cancellation regression playback lifecycle.

- Add settled merge-peer capacity demo, optional colored markers and FIFO/cancellation/cleanup integration regression.

- Install Lane Mapping runtime example, Portable V32 fixture and native acceptance checklist.

- Propagate effective lane state through itinerary previews, optimization, repeat closure and route guide revalidation.

- Use effective lane state in follower ShortestRoute, conservatively plan active adjacent pairs and retain mapped waits on route loss.

- Connect opt-in settled lane routes to Junction snapshots and partition route caches; deep-copy lane results and repair stale V32 rejection regression.

- Add bounded pure lane-aware network route search; fix V32 round-trip fixture hierarchy.

- Add Portable Authoring V32 for Junction lane layouts and directed mappings with typed restoration and legacy loss guards.

- Expose mapped follower wait reasons and LaneChanger diagnostics; shorten Junction tooltip to satisfy Inspector compact-copy checks.

- Add selected Junction Lane Mapping authoring reports and bounded 3D mapping/merge/uncovered/invalid Gizmos.

- Preserve blocked status on lane cancellation during Junction wait/blend and publish the mapped Switch pose before callbacks; cover returning commands over successive shifted/reversed lane maps.

- Remap active adjacent lane IDs across Junctions and synchronize LaneChanger command endpoints through transfer and completion.

- Allow active adjacent identity-lane mapping through Junctions with explicit pair clearance, preserved lateral phase and command revision under width/count changes.

- Retain mapped waits on invalid destination state; discard invalid traffic FIFO requests without releasing the previous slot, and clear cancelled mapped wait holds.

- Guard mapped Junction waits against disabled mapping/placement and replaced, retargeted or moved links; preserve source occupancy and require fresh admission.

- Integrate settled physical-lane follower Junction mapping with effective runtime layouts, destination clearance, traffic retry and offset blend.

- Add opt-in Junction lane mapping authoring, per-connection layouts and read-only validation/lookup; reject lossy V2–V31 portable exports.

- Add pure directed Junction lane mapping table compiler with explicit per-connection layouts, merge support and detached validated lookup results (Core preview only).

- Add manual step/restart controls and disable/re-enable cleanup to the Projection Tracking example.

- Fix V31 Editor component mock registration and add fixture-backed Projection integration QA with matching demo tangent parameterization and Node readback rollback.

- Add installable Projection Tracking demo and V31 fixture; update stale unsupported-schema regression to reject V32.

- Add V31 portable Projector and Positioner settings and internal Node bindings with strict validation and transactional readback.

- Visualize rejected local tracking candidates, accepted reacquisition and Positioner follow-distance connectors without committing runtime state.

- Add opt-in selected local projection window and anchor Gizmos to Projector and Positioner.

- Guard optional Physics 3D Collider decorator metadata and direct constructor calls when Creator feature cropping removes Physics 3D, including installed Population Graph setup.

- Share checked projection tracking policy between Projector and Positioner Follow Target, fix strict TypeScript tracking result narrowing, and add opt-in follow range/reacquisition.

- Add opt-in world-distance tracking loss detection and single-query automatic reacquisition with recorded outcomes and proximity rebaselining.

- Add opt-in continuous geometric-T projection tracking with seam-aware moving windows, explicit reset and read-only candidate Gizmos.

- Add opt-in fixed projection range to SplineProjector, Inspector and selected hit Gizmos with fail-closed range queries and proximity rebaselining.

- Add explicit geometric parameter-range world projection API, including closed seam search, without changing existing global projection defaults.

- Add integrated Length Monitor diagnostics QA across the real runtime, Scene IPC, Inspector formatter and registered ruler Gizmos for the installed nine-step V30 example.

- Add opt-in recorded runtime hysteresis baseline and latch markers to the selected Length Monitor ruler.

- Add manual read-only Length Monitor runtime diagnostics Inspector snapshot with bounded scalar IPC and runtime Scene access guards.

- Expose detached read-only Length Monitor baseline and hysteresis diagnostics without sampling geometry or consuming crossing events.

- Fix Length Monitor primary threshold baseline after configuration edits below tolerance, preserve ordinary change reporting, and isolate LM02 Play-mode regression from Editor mocks.

- Run the installable Length Monitor example regression in CI and verify the nine-step Local/World threshold sequence against real monitor event dispatch (headless).

- Page long fixed-order itinerary Gizmos in eight-leg windows with a bounded nonserialized plan cache and visible-leg revalidation.

- Compare greedy and fixed-order directional itinerary plans in Inspector for up to 128 authored waypoints, including closure and per-leg diagnostics.

- Optimize arrival directions for fixed-order itineraries up to 128 waypoints, with guarded directional runtime execution and repeat closure.

- Export bounded read-only Population Batch evidence JSON and compare captured observations offline, including complete accepted-index sets.

- Show per-member Prefab variant counts and Population Graph stage diagnostics in Analyze Batch without re-planning or mutating the Scene.

- Add 44-case Roll LOD compatibility headless matrix with glTF/material/UV/cache checks and separate native acceptance checklist.

- Add seven Roll LOD compatibility Gallery modes, reusable graph/profile presets and safe 27-mode Gallery upgrade.

- Explain keyed Profile LOD fallback policy, mandatory rings, key-interval reduction and sampled vertex-error first stops in Inspector diagnostics.

- Allow sampled world vertex-error-aware reduction in simple continuous keyed profile morphs while protecting keys and complex UV/profile layouts.

- Support conservative adaptive keyed Extrude LOD with exact sampled profile sections, protected transitions and UV-layout preservation.

- Support conservative terminal authored Reduce Roll Rings chains in visual/export LOD with cumulative sampled references and inherited stricter limits.

- Support mixed adaptive Roll and simple ordinary generator branches with independent nested LOD subsets, full shared sources and separate diagnostics.

- Extend Roll-aware LOD to full-path Clip, Preserve Rings and nonvarying Transform while retaining the generator-local sampled reduction reference.

- Add bounded Native Roll LOD evidence reviewer and RL01–RL10 manifest; include dedicated probe in offline example typecheck.

- Add native Roll LOD transition/hysteresis probe for open and closed geometry, CPU mesh readback, full bake/collider retention and cleanup evidence.

- Add three Roll-aware LOD Gallery comparison modes with fixed runtime observer levels, installed presets, CPU count logs and safe Gallery upgrade.

- Report actual Full/LOD1/LOD2 CPU vertex, index and triangle counts per generator and selected output, including signed triangle reduction and output totals.

- Add Analyze Roll LOD Inspector action with selection-guarded IPC and validated paired per-generator sampled diagnostics, without Scene writes.

- Expose detached per-generator Roll-aware LOD reduction stage diagnostics and an isolated paired renderer profile API; retain sampled limits and visual/collision state.

- Add conservative Roll-aware runtime and export LOD after full Adaptive Roll evaluation, preserving cumulative sampled limits and full-resolution collision/default bake.

- Protect consecutive Roll ring reductions against cumulative sampled error using a shared original reference and strictest chain limits; reject noncomparable intervening path changes.

- Add bounded per-node Roll reduction tolerances and report the active limits; preserve default behavior and fixed angular travel cap.

- Add sampled Roll reduction diagnostics to CPU profiling and repair stale Resample mode validation regression.

- Add opt-in sampled Reduce Roll Rings mode with authored key/travel and sampled world position/basis/width guards.

- Track unwrapped authored Roll angle/travel and key provenance through protected path operations; expose detached Core snapshots for future ring reduction.

- Add opt-in Preserve Rings Resample mode for protected adaptive Roll paths, preserving original frames and distance/UV coordinates.

- Close headless Adaptive Resample optimization review, retain adaptive default, and report both experimental policies' timing/work/retention tradeoffs.

- Add opt-in stable-span cache admission masks for Adaptive Resample and paired retention/performance benchmark.

- Fix adaptive policy benchmark classification of source-only interval reuse; report stable proof/span work savings separately.

- Extend Adaptive Resample policy benchmark with stable-span reuse workloads and paired observations; retain existing cache default.

- Add opt-in overlap-gated Adaptive Resample cache policy and benchmark comparison without changing defaults or proof budgets.

- Reduce Arc Correspondence cache-miss piece allocations and retain packed numeric span snapshots; add exact reference comparisons and microprofile.

- Share outward-rounded cubic blossom restriction intermediates without changing certified results; add frozen-reference parity and microprofile.

- Repair Roll QA Gallery typecheck and add bounded native Roll evidence review CLI and tests.

- Add six-case native Roll QA Gallery and installable presets with CPU evidence and manual acceptance checklist.

- Protect adaptive Roll samples from downstream frame-rebuilding operations and stacked variable rolls; document conservative full-resolution LOD policy.

- Add opt-in bounded adaptive Roll Sampling, preserving original samples and reporting refined interval counts.

- Add unwrapped roll sampling diagnostics and conservative resolution advice to Geometry Graph CPU profiles.

- Add opt-in differential side normals for Geometry Graph Ribbon and Extrude, preserving topology and hard profile bands.

- Correct reflected Geometry Graph Ribbon side/cap winding and normals without changing standalone Road defaults; expand mirrored roll regression.

- Add independent roll mesh regression, preset evaluation, branch-cache rollback and bounded 2/16-key headless profiling.

- Add three runnable Roll Curve Gallery comparisons and installable graph presets; repair stale-selection setup in the Inspector regression.

- Add Visual Graph multi-key roll editor with numeric and drag controls, signed curve plot, bounded edits and guarded single-commit gestures.

- Add bounded multi-key Geometry Graph Transform roll curves with absolute unwrapped angles, per-interval easing and closed seam validation.

- Add opt-in smoothstep frame roll interpolation and fix a duplicate test fixture declaration that blocked the Geometry Graph regression.

- Add distance-based cross-section frame roll and twist to Geometry Graph Transform, with whole-turn closed seam validation.

- Compare ordinary and directional optimized itineraries in the Inspector, including repeat closure and read-only constrained route gizmos.

- Add explicit Route Controller Inspector optimization, selected preview and confirmed authored waypoint-order application.

- Draw bounded selected-only authored route itinerary guides using Cocos-Gizmos v3, with direction arrows, transfer/return and reachability markers.

- Handle exact-marker constrained legacy route retries and add actual follower/controller/junction/traffic end-to-end directional cycle regression.

- Execute explicitly prepared direction-closed repeat itineraries, preserving initial arrival direction across cycle returns and retries.

- Execute explicitly prepared one-pass directional itineraries using validated waypoint order and fixed arrival constraints without modifying authored waypoint rows.

- Add explicit runtime first-arrival direction constraints to single-leg follower route commands, including traffic replans and physical route forecasting.

- Add explicit guarded runtime preparation/application of unconstrained optimized waypoint order without starting or modifying active routes.

- Add opt-in first-arrival direction constraints for optimized itinerary previews and retain ES2020 compatibility.

- Add bounded direction-aware optimized waypoint-order preview to SplineRouteController, without changing authored or live routes.

- Normalize absolute SVG geometry and viewport length attributes at 96 CSS px/in without introducing relative CSS layout.

- Accept bounded descriptive SVG title/desc and common RDF/DC/CC metadata without expanding metadata into geometry or fetching resources.

- Import local SVG symbol instances with explicit independent viewport sizes, opt-in viewBox mapping and bounded nested references.

- Expand local SVG defs/use instances with forward references, per-instance transforms and bounded cycle-safe geometry preflight.

- Accept common XML 1.0 UTF-8 declarations and well-formed SVG comments without relaxing geometry, external-resource or Scene preflight guards.

- Import explicitly sized nested SVG viewports through existing opt-in viewBox mapping, preserving affine geometry and preflight bounds.

- Assemble native broadphase acceptance evidence across nine workload/policy cases with manual observations and explicit non-certification.

- Compare native broadphase reports across builds with explicit timing/service/recovery budgets, trace parity and duplicate evidence checks.

- Retain native broadphase owner-completion traces and validate reported work, service, recovery and timing offline with explicit non-certification.

- Add installable Creator-hosted broadphase scheduler probe with bounded workload, work/contact checks, timing and recovery diagnostics; native verification remains pending.

- Add optional caller-owned recovery revision hints to wake pending broadphase retries without bypassing cohort quotas or hard caps; add paired recovery profiling.

- Add opt-in retry cohort probe priority with isolated ordinary service frames, rotating due-owner selection and explicit zero-work deferral telemetry.

- Add optional bounded exponential broadphase retry backoff with stable full-cap evidence, due-retry preservation and paired stress profiling.

- Add opt-in bounded broadphase retry cooldown after stable full-budget exhaustion, with explicit holds, cap-change recovery and paired stress profiling.

- Stress broadphase scheduling at the 4096-owner limit and dense 2048-obstacle buckets, with mixed impossible/feasible cohort diagnostics and explicit larger-cap recovery.

- Add opt-in broadphase-aware tail packing with stable measured cell/candidate estimates, protected attempts, zero-work deferrals and paired profiling.

- Profile shared broadphase caps with mixed frozen/rigid workloads, start-contact oracle, hard work gates, fairness metrics and an impossible-cap stress case.

- Add optional shared frame broadphase cell/candidate work caps with fail-closed incomplete collection, fallback accounting and scheduler diagnostics.

- Add paired broadphase collection profiling with independent cell oracle, ordered candidate parity, deterministic entry counts and observational timings for five workloads.

- Stream ordered spatial hash candidates into proximity planner maps without redundant intermediate Sets; preserve detached query API and conservative full-scan fallback.

- Add optional budget-aware tail packing with per-family and aged-owner protection, explicit zero-clearance deferrals and profiling.

- Add optional hysteretic adaptive query cost learning and paired profiling for changing workloads.

- Optimize scheduler-only zero-prefix holds in mixed frozen/rigid queries; benchmark exhaustive baseline alongside fast path.

- Add paired adaptive versus round-robin headless workload comparison, per-kind fairness/work metrics and CI profiling artifact.

- Add opt-in age-prioritized adaptive frame query allocation with measured work caps, hard budget enforcement and per-owner telemetry.

- Add mixed-query population stress profiling and deterministic scheduler fairness/work gates; restore missing scheduler TypeScript metadata.

- Add opt-in round-robin frame query scheduler for fresh frozen/rigid requests with shared budgets and stale publication detection.

- Add opt-in shared frame query budget scope for indexed dispatches, frozen pair tests and rigid intervals, with fail-closed exhaustion and conservative reservation accounting.

- Add experimental adaptive closed-loop seam and seam continuity API using shared stationary bridge selection; preserve full-orbit fallback and runtime behavior.

- Add experimental closed-loop frozen-frame seam compiler with explicit wrap, shared budgets and stationary full-orbit seam guards.

- Add independent shortest-rotation adaptive bridge surface coverage and mid-rotation registry contact regressions, including oblique corners and reversal fallback.

- Add explicit shortest fixed-pivot adaptive knot bridge model with full-orbit fallback; repair parallel-up corner fixture regression.

- Add outward-interval endpoint knot frame continuity analysis and bounded traversal diagnostics; preserve full orbit guards.

- Add experimental open cross-knot frozen-frame model with stationary full-orbit guards, shared budgets and unchanged runtime eligibility.

- Add deterministic operator capture plan and original-log intake for unified native frozen-frame QA, including missing/next coverage and strict run identity checks.

- Add unified raw native evidence gate across 68 positive, readback and rejection cells; fixed configuration, shared build/environment and cross-group duplicate rejection. No runtime admission change.

- Add offline negative transform rejection evidence replay across 28 cells, including independent matrix and diagnostic consistency checks.

- Add isolated unsupported transform rejection fixtures and negative witness regression; repair readback test aliasing.

- Add optional transformed hierarchy readback fixture and profile-bound offline matrix verification; fix signed-zero JSON roundtrip regression.

- Independently reconstruct fixed straight and curved readback fixture ideal poses in offline review, with pinned LUT resolution and allowance replay against the reference.

- Added offline actual transform readback evidence review with quaternion/axes, nominal AABB, sampled local geometry and error replay; eight-cell matrix and bounded evidence checks.

- Added isolated native transform readback QA fixture and sampled local primitive discrepancy estimates; no runtime admission change.

- Collect native sampled error evidence in Frozen Frame Probe v2 and matrix reviews; replay allowance and sample arithmetic, keep legacy reports incomplete. No runtime admission change.

- Added bounded sampled native evaluator/ideal-frame discrepancy diagnostics and actual start-pose readback; no continuous error certificate or runtime clearance relaxation.

- Added restricted static frozen-frame admission candidate preflight with registry publication revision and dual-model diagnostics. Existing runtime orbit guard remains authoritative.

- Added automatic same-session frozen-frame matrix screening runner with deferred fixture cleanup gate and distinct offline session review; independent native acceptance still required.

- Added multi-run frozen-frame fixture evidence binding and 24-cell offline matrix review with repeat floors and cleanup/work validation; no runtime admission change.

- Added automatic isolated frozen-frame QA fixture with six cases, Box/Capsule and forward/reverse options, bounded native readiness and owned cleanup.

- Added installable paused-follower frozen-frame native diagnostic probe and six-case offline evidence review; no native acceptance or runtime activation claimed.

- Added explicit position-then-rotation shadow admission diagnostics sharing the existing rigid pose compiler; fixed shadow runtime test registry initialization. Mandatory runtime orbit guard unchanged.

- Added explicit static shadow comparison of sampled orbit-sphere lookahead and frozen-frame envelope queries; no automatic runtime use or movement authority.

- Added immutable same-pose target-local collider and hierarchy/transform witness diagnostics; fixed signed-zero regression assertion. Runtime admission unchanged.

- Added read-only restricted World Up alignment eligibility diagnostics; fixed compiler regression duplicate test declaration. Runtime safety policy unchanged.

- Added restricted ideal fixed-up world-chord compiler from a rigid target-local primitive and proper world transform; cross-knot and unsupported transforms remain excluded, runtime unchanged.

- Added indexed frozen-frame piece admission with explicit envelope/model padding and shared pair-test budget; no runtime activation or native pose certificate.

- Added combined adaptive fixed-up pose envelopes with outward-rounded position and rotation padding, shared subdivision budgets and knot-side endpoint coverage. Engine-model validation and certified runtime sweep remain pending.

- Added continuous interval bounds for local unit tangents and ideal fixed-up frame displacement with singularity rejection and explicit traversal direction. Combined pose envelopes and runtime refinement remain pending.

- Added bounded adaptive piecewise cubic position envelopes with evaluator progress mapping, immutable segment coordinates and partial-proof budget results. Corrected invalid-control diagnostic regression. Runtime and orientation certification remain pending.

- Added continuous outward-rounded cubic position-to-chord envelopes for arbitrary local parameter intervals and optional affine world metric, plus resolved spline segment access. Orientation certification and runtime admission refinement remain pending.

- Enabled stopped rotating primitive junction admission across supported physical routing modes, with exit-direction pose checks before reservation, budget-aware holds and post-switch context guards. Rolling rotational carry remains disabled.

- Enabled guarded aligned Box/Capsule Shape Sweep runtime for open non-routed physical motion, retaining orbit sphere lookahead and direct pose-write clearance plus bounded rigid segment admission. Routed alignment and tighter certified curve envelopes remain pending.

- Added immutable sampled pose-to-rigid-motion adapter with world quaternion deltas, bounded angular steps, source-relative primitive reconstruction, and shared follower alignment evaluator. Rotating runtime admission remains pending.

- Added indexed explicit rotating primitive admission with full pivot-orbit broadphase, shared interval budgets, conservative domain fallback and uncertainty telemetry. Runtime activation and native validation pending.

- Added bounded pure rotating own-primitive sweep foundation with explicit signed fixed-axis motion, midpoint-orientation envelopes and fail-closed interval search. Registry/runtime integration and native validation pending.

- Consolidated physical collider snapshot reads, invalidated anchored shape motion history on geometry/external pose changes, and shared a bounded static pair budget across each lookahead forecast. Exhausted windows no longer claim coverage.

- Added Target-anchored physical primitive registration for fixed-orientation Box/Capsule followers, with offset-inclusive conservative prediction radius, actual pose publication and invalid-geometry sphere fallback. Native acceptance pending.

- Added fixed-orientation Box–Capsule narrowphase with relative motion, rounded axial extrusion and conservative bounded SAT/covering-sphere skew queries. Both motion directions reuse indexed dispatch; native acceptance pending.

- Added fixed-orientation Capsule–Capsule narrowphase using rounded Minkowski difference with bounded edge/face tests and explicit ill-conditioned-axis fallback. Existing indexed shape sweep dispatch reuses it automatically; native acceptance pending.

- Integrated opt-in fixed-orientation Box/Capsule Shape Sweep in physical follower lookahead, prefix and junction admission, with target-relative geometry guards and budget-aware stops. Prediction and published physical occupancy remain conservative spheres; native acceptance pending.

- Added indexed fixed-orientation primitive registry sweep with explicit Target anchor, conservative AABB/mesh fallback, bounded pair dispatch and shared telemetry. Runtime activation and native acceptance pending.

- Added pure fixed-orientation primitive translation sweep foundation: sphere-relative box/capsule queries, bounded continuous box SAT and explicit conservative sphere fallback for remaining pairs. Registry/runtime integration and native acceptance pending.

- Added verified rigid CapsuleCollider orientation support with invariant target-centered endpoint sphere radius and uniform-transform/native-bounds guards. Box orientation remains supported; exact own capsule sweep and native acceptance pending.

- Added verified rigid BoxCollider orientation support for physical followers under root/uniform parent transforms, using an orientation-invariant target-centered sphere. Corrected the previous missing-collider regression assertion. Native acceptance pending.

- Added translation-only Physical Collider Bounds integration with target-centered enclosing sphere, validated Target/child ownership, fresh radius queries, stale-plan guards and invalid-bounds fail-closed playback. Align To Spline and exact own-shape sweeps remain guarded; native acceptance pending.

- Added Physical Rotation Prediction spatial envelopes for registered rotating shapes and known offset pivots, including translation/acceleration composition and fresh runtime admission. Exact rotating narrowphase and native acceptance pending.

- Added Physical Acceleration Prediction with bounded inflated quadratic spatial envelopes, expanded broadphase, fresh static/predicted admission and callback guards; existing Inspector flags reused. Native acceptance pending.

- Integrated linear moving-obstacle prediction into physical followers with static-plus-envelope braking, fresh prefix and junction checks, callback guards and velocity-history cleanup. Acceleration/rotation prediction remains guarded; native acceptance pending.

- Added bounded linear translation-envelope Physical Proximity lookahead for moving registered obstacles, independent of follower traversal time. Existing static and legacy time-relative prediction unchanged; live integration and native acceptance pending.

- Added static Physical Proximity junction entry admission and destination-limited rolling envelope, with fresh overlap checks before capacity and callback carry revalidation. All supported physical routing modes can use static manual-sphere proximity; native acceptance pending.

- Integrated static Physical Proximity braking on unrouted open centerlines using manual sphere, bounded sampled lookahead and fresh admitted-prefix checks, with blocked/cleared and emergency reconciliation regressions. Prediction, own collider bounds and routed transfers remain guarded; native acceptance pending.

- Added bounded static Physical Proximity world-arc lookahead foundation with sampled window coverage, obstacle/budget distinction and analytic braking regression. Existing registry reused; live follower admission and native acceptance pending.

- Added stopped Physical RoundRobin Junction using the existing shared cursor only at actual Reach, immutable selected-exit retries, FIFO/capacity and callback/mode guards. No speculative cursor changes or rolling transfer; native acceptance pending.

- Added stopped Physical Manual Junction with synchronous Reach exit selection, no speculative gate request, same-exit FIFO retries and no-choice source continuation. Rolling carry is disabled for Manual; native acceptance pending.

- Added reached-entry Physical ShortestRoute replanning with explicit stale FIFO cancellation, same-entry alternate exits, unchanged-goal queue retention, forward/current goal release and fail-closed invalid routes. No rolling carry on a changed exit or repeated Reach; native acceptance pending.

- Added opt-in rolling Physical ShortestRoute: route-goal-limited destination braking, zero carry at an entry goal, current-leg arrival precedence and callback route-change carry guards. Reuses bounded physical time carry; offline regressions added, native acceptance pending.

- Added installable Play-only Runtime LOD/Chunk Probe: deterministic ribbon, independent chunk/collider configurations, observer-driven LOD transitions, same-level rebuild, geometry/count and ownership diagnostics, synchronous timings. Native measurement pending.

- Added offline native geometry rebuild review with raw-sample timing and cache validation, ordered geometry count parity, build SHA/environment matching, bounded hashed evidence and explicit per-mode P95/P99 budgets. Native measurements pending.

- Added installable Play-only Native Geometry Rebuild Probe with deterministic private five-knot extrusion, stable update/warm rebuild/dirty rebuild timing and cache/mesh-count evidence. No GPU timing or native acceptance.

- Added offline native performance budget review for isolated C1 fixtures: explicit P95/P99 and optional work budgets, hashed evidence, duplicate/traversal guards and bounded reads. No default hardware threshold or native/release certification.

- Integrated optional creation lifecycle evidence links into native QA review: Before/Created/Undo/Redo snapshots, SHA-256 inputs, version checks, cached bounded issue summaries and PASS blockers. Actual native history acceptance remains pending.

- Added Capture PBR LOD Creation Lifecycle and offline Before/Created/Undo/Redo comparator: bounded Scene inventory, root absence/restoration, generated LOD serialization fingerprints and unrelated inventory drift. No automated native history actions or certification.

- Integrated optional serialization sequence evidence links in QA manifests: ordered hashed snapshots, same-root validator, plugin-version check, cached bounded results and evidence blockers without changing manual statuses. Build association remains operator-supplied; native history acceptance pending.

- Added offline LOD serialization sequence validation: Save/Reopen and scoped placement/bounds/baseline Undo/Redo, ordered capture metadata, unexpected changes and restoration drift diagnostics. Native history actions are not certified.

- Added Capture PBR LOD Serialization menu and offline same-root comparator: normalized layout/placement/bounds hashes, asset references, UUID/membership and exact baseline record fingerprint. Missing material refs/invalid baseline limit acceptance. No scene mutation, native execution pending.

- Added optional linked texture evidence review using the exact hashed inspection and three GLB buffers, bounded cached comparator summaries and PASS blockers. Fixed duplicate regression variable in j17c and added actual flipped PNG hash regression. Native acceptance pending.

- Added offline native LOD texture report comparator with original GLB strict texture proofs, recorded package ID association, channel binding and sampler checks, exact flip/180 diagnostic hashes. No alternative orientation accepted by strict verification; native acceptance pending.

- Added Inspect PBR LOD Textures menu for read-only native material/texture metadata, CPU byte availability, bounded hashes/quadrant samples and sampler diagnostics. Does not relax strict verification or certify GPU/color-space parity.

- Added Texture Reference/Alternate PBR LOD QA fixtures: asymmetric albedo/normal/ORM/emissive quadrants, isolated albedo change with identical geometry and other maps, exported PNG regression and installed native texture QA recipe. Native acceptance pending.

- Added v2 camera probe configuration/build metadata and offline report validator; recomputes sweep results and blocks linked PASS evidence on mismatch, incomplete samples, wrong build or unconfirmed restoration. Known pristine installed probe script can upgrade without changing .meta; native acceptance pending.

- Added installable Native LOD Camera Probe: dedicated perspective camera sweep in Play, after-draw engine selection and render-scene LOD cull-cache readback, guarded backend/forced-level support, camera restoration and JSON evidence. Not GPU visibility or native acceptance certification.

- Added Create PBR LOD QA Fixture menu and installable native QA recipe: deterministic sealed 8/4/2 triangle reference and same-count alternate packages using real encoder; no overwrite, no scene edits, native acceptance pending.

- Added offline PBR LOD native QA acceptance toolkit: scoped section-qualified checklist, preview SHA/environment manifest, manual case statuses, bounded evidence SHA-256 and coverage review. Actual native acceptance remains unverified.

- Added Scene LOD Health JSON export and offline comparison CLI: versioned bounded report, no overwrite, fresh-scan guard, validated same-Scene group changes and per-level count deltas. Not native acceptance certification.

- Added read-only Check Scene PBR LOD Health menu: bounded whole-scene discovery, structural/baseline health counts, per-level totals for valid groups, other native LODs skipped, incomplete-scan limits and failure-first Console/dialog summaries. Native acceptance pending.

- Added explicit Refresh PBR LOD Baseline menu: strict live verification, original package identity and non-downgrade checks, sealed-package initialization, confirmation, compare-and-swap write and snapshot rollback. Fixed duplicate regression test variable in j14b. Native acceptance pending.

- Added read-only Revalidate Original PBR LOD Package menu: match recorded original file digests and inspect current scene renderer content at selected strict tier, separate structural baseline status; no prefab instantiation or baseline mutation. Native acceptance pending.

- Added passive serialized PBR LOD provenance baseline on newly created groups. Audit reports matched/changed/unrecorded/invalid baseline and changed placement, bounds or LOD level. Records package identity and verification tier at creation, not live GLB/pixel equivalence. Native serialization acceptance pending.

- Added Audit Existing PBR LOD Group menu: read-only current-structure audit, exact renderer membership, finite stored bounds, per-level node/mesh/submesh/triangle and material reference counts, warnings and contextual failure. No historical or GLB content equivalence claim; native acceptance pending.

- Added PBR LOD hierarchy integrity guards: identity imported node transforms in strict geometry modes, exact native renderer membership, finite bounds, transient node/mesh/material reference and TRS fingerprint rechecked before history snapshot. Counts-only retains nonidentity imported transforms. Native acceptance pending.

- Added Validate PBR LOD Package menu with shared strict verification options, detached prefab instances destroyed after checks, no Scene attachment or native LODGroup, no Undo snapshot or selection change. Dialog/Console diagnostics; native lifecycle acceptance pending.

- Added structured imported LOD validation diagnostics: completed levels, checks and material/texture groups; first failure stage and contextual node/submesh/channel, cleanup and snapshot failures; Scene-to-Main propagation and Console report. Native acceptance pending.

- Added experimental opt-in Pixels + Sampler verification for imported PBR LOD textures: decoded embedded PNG RGBA8 hash, exact CPU ImageAsset bytes and dimensions, linear/clamp/no-mip state. DOM/compressed data fail closed; no GPU or color-space proof. Native acceptance pending.

- Added experimental optional PBR material reference verification after Tangent Frame: exact GLB material/texture names, owned subasset references, shared ORM and per-material oriented triangle proof. Native name preservation and decoded pixels/samplers remain unverified.

- Added experimental Tangent Frame + Winding verification: exact per-corner tangent XYZW, oriented triangle multiset, paired UV V/tangent W reflection and consistent convention across LODs. Previous modes retained; native acceptance pending.

- Added experimental Positions + UV / Normals verification: exact per-corner Float32 association and consistent glTF raw or V-flipped UV across LOD levels. Reject missing/changed attributes; preserve counts-only and position-only options. Native acceptance pending.

- Added experimental opt-in PBR LOD imported mesh position verification against exact Float32 GLB triangle multisets. Counts-only mode remains available; CPU-readable RGB32F required, no shading or transform equivalence claim. Native acceptance pending.

- Revalidate the confirmed AssetDB LOD prefab identities before scene hierarchy creation and snapshot; reject remapped or incomplete imports and remove an unrecorded hierarchy on failure. Native acceptance pending.

- Added source renderer proof for editor LOD packages and dry-run, with source identity/all-level geometry/material/pixel checks before aligned LODGroup creation. Older source-less packages retain Scene Origin mode. Fixed offline Material.isValid typing; native acceptance pending.

- Added source material descriptor and decoded PNG pixel fingerprints to PBR assignment history; recheck source pixels before assignment and original asset content before reapply, with stale/unknown/legacy Inspector diagnostics. Native reload acceptance pending.

- Added deterministic SHA-256 LOD package provenance in GLB extras, per-payload integrity and shared ordered content identity, strict publication, mixed-set rejection, explicit legacy confirmation and dry-run parity. Native acceptance pending.

- Added PBR Export Validation CPU dry-run for six PBR modes, with exact encoder/loader budgets, per-output/LOD/channel diagnostics and no file or Scene changes. Native acceptance pending.

- Added read-only Material History Inspector with explicit refresh, per-slot original/baked/current asset info, geometry/layout/reference conflict and missing-asset diagnostics. No Scene writes or polling; native acceptance pending.

- Added optional selected-renderer world TRS alignment for new PBR LODGroup, exact matrix guard, stale source checks and mock regressions. Scene-origin mode retained; native acceptance pending.

- Added Advanced PBR & LOD installable graph and Edit Mode recipe: independent spline slots, four material groups, full/chunked and all-level GLBs, native LODGroup and material history checks. Real graph/package regressions and AP01–AP08 native checklist.

- Added persistent per-output PBR material history with confirmed Original/Baked/Forget Inspector actions, native serialized record and slot transaction, stale atlas/reference guards and rollback regressions. Native persistence/Undo pending.

- Added experimental Create PBR LOD Group menu for imported LOD packages: real prefab UUID resolution, new static hierarchy, native LOD/LODGroup ratios and bounds, snapshot and cleanup guards. Native acceptance pending.

- Added All LODs PBR GLB package: shared source/material capture, independent LOD0/1/2 atlas and tangent streams, three sibling GLBs with exclusive reservation and rollback, per-level reports and 48 MiB combined budget. Native acceptance pending.

- Added explicit LOD0/1/2 embedded PBR GLB export using runtime sample reduction with independent atlas and tangent capture per level. Separate GLBs, unchanged Scene, exact group validation and real-graph regressions; native acceptance pending.

- Added optional spatial chunking and lossless vertex compaction for single/all-output embedded PBR GLB. Full-output atlas and tangent streams are preserved; chunk meshes share the corresponding output atlas. Exact triangle/PNG parity regressions; native acceptance pending.

- Added experimental GLB + All Rendered PBR Outputs: one snapshot, independent four-map atlases, exact material bindings, shared decoding and global file/geometry limits. Native acceptance pending.

- Added experimental opt-in PBR Atlas + Assign Material: confirm assignment after asset creation, validate physical slots and source snapshot, native serialized writes with readback/one snapshot and guarded rollback. Native Undo/Redo/Prefab acceptance pending.

- Install Examples adds a persistent PBR Bake recipe and asymmetric Albedo/ORM/Emissive PNGs, reusing the Normal Bake graph/profiles. Real-graph four-mode atlas/GLB regression and native PB01–PB06 checklist; native testing pending.

- Added experimental single-output GLB + Embedded PBR: one snapshot for mesh and glTF atlas, four aligned embedded PNG images, shared ORM and material refs, 24 MiB cap and offline parity tests. Native importer acceptance pending.

- Added experimental PBR Atlas + Creator Material for 3.8.8: real Texture2D subasset UUIDs, new texture sampler metadata, sibling opaque builtin-standard .mtl with unit factors and exclusive write. Preserve PNGs on material failure. Native acceptance pending.

- Added experimental glTF/GLB PBR Atlas Set: all four PNG channels align with exported UV V; normal also uses exported tangent W. Explicit target report, distinct default filename, asymmetric pixel/GLB accessor regression and native PA01–PA04 checklist. Material binding/embedding pending.

- Added experimental Creator PBR Atlas Set: one snapshot, shared source budget, four aligned PNGs, pre-encoded exclusive publication and ordinary write failure rollback. Native acceptance pending; no material mutation or GLB embedding.

- Added experimental glTF/GLB-target normal atlas export, matching exported UV V reflection and tangent W reversal. Cross-pipeline byte/texel regression coverage; native importer/GPU parity pending.

- Install Examples includes a persistent Normal Map Bake recipe with matched raw/atlas profiles, three material slots, asymmetric 64×64 linear normal PNG and native NB01–NB08 checklist. Native testing pending.

- Normal Map Bake now supports per-material Normal Strength 0–5 using the Creator scalar XY scaling contract after float filtering; the baked map is applied at strength 1. Native GPU parity remains pending.

- Added experimental Normal Map Texture Bake Inspector mode with indexed source/destination tangents, strict opaque builtin-standard UV0/strength-1 material capture, bounded linear PNG loading and neutral unmapped slots. Native acceptance and full CI verification pending.

- Added shared indexed-vertex normal atlas reprojection using detached Float32 source/destination tangent frames from the runtime generator. Native material adapter and Inspector pending.

- Enabled Generate Tangents with Runtime Chunking: compute full-output tangents before partition, copy XYZW to each leaf, preserve chunk cache/rollback and stride budget. Native acceptance pending.

- Mesh Bake now preserves opt-in destination tangents in glTF/GLB, exact vertex compaction and exported chunks, with W reflection for exported UV V. Fixed Generate Tangents tooltip length. Native import acceptance pending.

- Added experimental Generate Tangents renderer toggle for single/multi-output meshes, preserving legacy layout and rejecting incompatible runtime chunking. Native QA pending.

- Added strict indexed tangent generation and preserved source vertex adjacency through triangle unwrap, graph cache and merge. Native tangent upload and normal bake integration pending.

- Added triangle-local tangent normal CPU atlas core with signed source/destination UV derivative bases and rotated/mirrored normal reprojection. Shared native tangent streams and Inspector integration pending.

- Added experimental LDR Emissive atlas export for opaque builtin-standard constant/map groups, respecting shader map replacement and linear emissive scale. HDR rejected; native acceptance pending.

- Connected experimental Sampled ORM Inspector export to builtin PBR/AO Texture2D descriptors, common AssetDB budget and decoded source reuse. Native acceptance pending.

- Added sampled ORM CPU atlas composition: linear floating-point filtering, PBR scalar factors, separate AO override and combined source limits. Native material extraction and Inspector pending.

- Added experimental Constant ORM export for opaque builtin-standard material groups, linear R=1/G=roughness/B=metallic, with map-free AO semantics. Source PBR/AO maps and native acceptance pending.

- Textured Albedo now accepts mixed constant/textured and all-constant opaque builtin material groups, with exact slot validation, counts and zero-image constant path. Added installable graph recipe and native QA T01–T08 (not executed).

- Added experimental Textured Albedo Inspector mode for opaque builtin UV0 PNG Texture2D sources with sampler/tiling and linear tint. Native UV/import acceptance pending.

- Added guarded AssetDB PNG source resolver for explicit ImageAsset descriptors, with bounded file decoding and sampler integration. Corrected repeat seam fixture. Native material extraction and Textured Albedo Inspector pending.

- Added bounded source PNG decoder for static 8-bit noninterlaced images with palette/alpha, five filters, CRC and exact inflate checks. Native source asset resolution and material binding pending.

- Added CPU source texture atlas sampling with source UV interpolation, explicit per-axis wrap, nearest/bilinear filtering, linear/sRGB color semantics and UV transform. Native source decoding and Inspector integration pending.

- Preserve authored source UV coordinates through Profile triangle unwrap and atlas packing, including rotation/priority/padding. CPU graph snapshots and mixed Merge Mesh retain vertex-aligned sampling UVs; live UV0 and legacy schema unchanged. Source texture sampling pending.

- Added Constant Albedo texture export for opaque builtin standard/unlit materials using linear base-pass uniforms and physical group mapping. Source texture sampling and native acceptance pending.

- Added Geometry Graph Bake Texture Inspector workflow for one rendered output, diagnostic mode, resolution and gutter. Exclusive PNG asset creation and refresh with selection guards; no automatic material assignment. Native acceptance pending.

- Added bounded texture gutter dilation and lossless RGBA8 PNG encoding with separate padding mask and preserved raster coverage. File export and native import remain pending.

- Added CPU Geometry Graph UV0 texture raster foundation for material-group colors and renderer-local normal diagnostics, bounded work and sampled overlap validation. PNG export, PBR and native Inspector remain pending.

- Added fixed and automatic Shared Occupancy graph example presets, reproducible setup instructions, shipped-preset regression coverage and native acceptance checklist. Native execution pending.

- Added automatic graph Shared Occupancy candidate footprints with deterministic downstream prefab selection, scale and parent stretch, manual floor, cache invalidation and diagnostics. Native acceptance pending.

- Added Population Graph Shared Occupancy node with explicit world-space candidate radius/clearance, host peer snapshots, peer rejection diagnostics and batch dependencies. Visual editor schema and offline regressions updated; native acceptance pending.

- Added opt-in per-instance published prefab footprint radii, serialized by Node identity with manual floor/fallback, and integrated virtual occupancy, runtime placement and Editor batch staging. Native serialization acceptance pending.

- Added explicit Edit-mode Respawn Batch Inspector action with native confirmation, serialized batch ownership transaction, one post-commit snapshot request and explicit snapshot-failure reporting. Native Undo/Redo acceptance pending.

- Added internal Edit-mode population batch ownership staging with full placement planning, inactive staged instances, cross-root guards and pre-retirement rollback. Native Inspector mutation and Undo snapshot bridge remain pending.

- Added read-only Batch Diagnostics Inspector with explicit Analyze Batch, compact per-controller summaries, dependency and partial failure reporting, bounded Scene IPC and stale selection protection. Native acceptance pending.

- Added read-only batch placement simulation using virtual accepted peer positions, rejection summaries, stable candidate indexes and partial failure diagnostics. No instantiation or pool changes; native acceptance pending.

- Added read-only population batch dependency preview sharing execution preflight, external occupancy validation and startup diagnostics. Removed runtime warning from batch startup; errors remain available in state/report. Placement simulation and native validation remain pending.

- Added SplinePopulationBatchController with native Inspector member references, opt-in once-at-start batch, manual runtime API and detached execution report. Member ownership unchanged; native acceptance pending.

- Added explicit runtime SplineObjectController.respawnBatch scheduling with deterministic priority order, topology preflight, external peer readiness and partial failure reports. Existing individual spawn behavior unchanged; native Creator acceptance pending.

- Hardened Population Graph material-density batch validation and sparse source rejection; collapsed Terrain weight samples reuse reads within one sample only. Added native density acceptance protocol and offline regression cases; Creator validation remains pending.

- Added headway/proximity indexing, shared geometry/offset sampling, modifier and container caches, mesh deformation and graph preparation optimizations; headless integration and operation-count regressions.
- Added installable native profiling fixture and offline multi-run comparison. Native Creator 3.8.8 acceptance and device baselines are still NOT RUN.
- Unified preview/local distribution inputs, including all bundled examples; validates manifest paths, script metadata and actual example installation from extracted package. Local audit dry-run creates no archive.
- Preview branch v2 only. Package version unchanged; no tag, release or publish.

# Unreleased — Phase 4.2b Shared Geometry Graph Assets (V2 Preview)

- Added native Cocos `JsonAsset` reuse for typed Geometry Graphs, with an explicit `Use Graph Asset` opt-in, read-only shared source and independent component-local fallback, output Mesh and layout.
- Graph revisions track active asset **content**, invalidating downstream DAG nodes on asset change without needless spline frame resampling. Missing/corrupt assets reject rebuild while preserving previous mesh.
- Added Inspector actions to **Export JSON…**, **Import JSON → Local…**, **Copy Asset to Local** and **Refresh Asset View**; the Visual Graph is read-only when shared mode is active.
- Bounded, strict graph import/export workflow validates before touching files; export never overwrites existing files or UUID metadata. Import/Copy uses serialized Cocos Scene property writes + one Undo snapshot with rollback on failures.
- Added offline shared-asset regression, import/export safety tests, docs and native Cocos Creator 3.8.8 acceptance checklist. Native asset reimport, Prefab override and Undo testing remain pending.
- No tag/release; changes are on branch `v2` only.

# Unreleased — Phase 4.2a Visual Geometry Graph Inspector (V2 Preview)

- Added a scrollable, interactive node canvas directly inside the Geometry Graph Inspector. Cards can be dragged, selected and keyboard-nudged; typed path/mesh sockets support validated reconnection/reordering; Offset/Width nodes can be inserted or removed, and node parameters are editable.
- Added a bounded, standalone JS Visual Graph model with strict v1 DAG validation, numeric contracts, no unknown properties/cycles/orphans, safe HTML escaping and deterministic layout.
- Graph edits commit only through the native Cocos Creator Inspector `ui-prop` `change-dump` protocol. New serialized `graphLayoutJson` stores presentation-only positions separately from executable `graphJson`; dragging commits once on pointer release, not on every frame, and does not invalidate geometry/frame caches.
- Added offline model/runtime schema parity and Inspector interaction regressions, Visual Graph usage/Editor acceptance guide. Native Cocos Creator 3.8.8 Undo/Redo/Prefab smoke tests are pending.
- Independent graph assets, multi-input socket branching and profile generators remain future phases; no tag/release.

# Unreleased — Phase 4.1 Typed Procedural Geometry Graph (V2 Preview)

- Added **SplineGeometryGraphRenderer** with versioned JSON DAG (`spline`, `offset`, `width`, `ribbon`, `output`) and strict typed path/mesh ports; graphs reject cycles, invalid links, orphan nodes, unsafe settings and unregistered operations.
- Added pure **SplineGeometryGraph** evaluator with per-node value cache, dependency-aware dirty propagation and atomic cache commit, reusing the canonical Road tessellator to produce UV-mapped ribbon/volume meshes.
- Runtime/Editor renderer samples stable World spline frames into mesh-local geometry and replaces only its owned generated Mesh after parse, graph evaluation and mesh allocation succeed; failed Rebuild preserves previous mesh.
- Added dedicated JSON Inspector, Rebuild Graph IPC, optional selected-only wireframe Gizmos, V2 documentation and Core/component regression. Visual drag-and-drop node canvas is a future phase; native Creator 3.8.8 validation pending.
- No tag or release; all work remains on branch `v2`.

# Unreleased — Phase 3.8d1 Placement Reason Statistics (V2 Preview)

- Added on-demand **Analyze Placement** in SplineObjectController Inspector: exact totals, Accepted/Rejected and Surface/Collider/Peer/Exclusion/Density/Spacing counts, with up to three rejected indexes per reason.
- Summarizes the authoritative non-destructive preview before any Scene mutation, independent of sampled Gizmo marker count. Read-only Editor→Scene IPC has no snapshot/Undo/Respawn and returns a small bounded payload.
- Added defensive summary validation, textContent-only UI, request guard, strict native acceptance checklist and Core/IPC/Inspector regression.
- Native Cocos Creator 3.8.8 smoke tests remain pending; no tag/release.

# Unreleased — Phase 3.8d Placement Debug Gizmos (V2 Preview)

- Added optional selected-only Placement Debug Gizmos for SplineObjectController, registered through official Cocos-Gizmos v3 decorator with the drawer isolated under Editor.
- Extracted the exact, non-destructive placement preflight shared by Respawn and preview so diagnostic World centers and acceptance match actual placement. No Scene mutation or instantiate during preview.
- Added pure stage attribution for missing surface, Collider, Peer, Exclusion, Density and Spacing filters. Rejection callback is opt-in and does not alter legacy deterministic plan result or candidate indexes.
- Added bounded preview markers (8–256), optional conservative footprint spheres, reason colors, revision-based cache, Inspector fields, regression tests and native Editor acceptance notes.
- Native Cocos Creator 3.8.8 Editor, Prefab/Undo and performance validation remains pending; no tag/release.

# Unreleased — Phase 3.8c2b2b2 Shared Occupancy (V2 Preview)

- Added opt-in **Avoid Peer Population** with explicit Node references to earlier-priority SplineObjectControllers, a published conservative sphere radius per controller and optional World-space peer clearance.
- New pure spatial-hash filter operates on previously spawned peer-root children, preserves stable original candidate indexes and runs before Density/Min World Spacing. Priority must strictly increase to avoid mutual dependency cycles; peers are never mutated or spawned.
- Strict same-Scene, active peer, duplicate/self, priority, finite radius and generated-root preflight occurs before deleting own instances. Rebuild On Change tracks peer World positions and published radius only while enabled.
- Added Inspector controls, strict math/component mock regression and Vietnamese setup/Editor checklist. Auto batch scheduling and precise persisted per-instance occupancy remain future work; native Cocos 3.8.8 validation pending. No tag/release.

# Unreleased — Phase 3.8c2b2b1 Auto Prefab Footprint (V2 Preview)

- Added opt-in automatic conservative prefab sphere footprint from serialized `Prefab.data` static MeshRenderer bounds / Box-, Sphere-, Capsule- and MeshCollider bounds across nested Node hierarchies. No temporary instantiate, changes to prefab assets or source Knot data.
- Per-candidate radius accounts for selected weighted/uniform variant, prefab-local hierarchy, parent World affine stretch, scaleMultiplier, seeded random scale and Modifiers.scale; new precise filter overload accepts validated radius arrays.
- Unsupported/unreadable geometry, huge/cyclic hierarchies and oversize radii reject Respawn before clearing previously generated instances. Manual radius remains default when disabled.
- Added Inspector flag, offline Creator types, pure/controller regression and native Editor checklist. No automatic animated mesh bounds or multi-controller occupancy; no tag/release.

# Unreleased — Phase 3.8c2b2a MeshCollider BVH Population (V2 Preview)

- Added an opt-in static non-convex MeshCollider triangle BVH contact filter for SplineObjectController with manual sphere footprint, clearance and double-sided surface tests (face, edge and vertex), reusing SplineAnimate mesh reading and World transform adapters.
- Supports radius=0 point-on-triangle contact and BVH pruning. MeshCollider data validation failures, unreadable/convex meshes or bounds mismatches retain conservative World AABB fallback.
- Added per-Collider weak BVH cache keyed by mesh identity/hash, pose, center and bounds and opt-in Inspector flag; disabled by default, no source Knot/Mesh/Prefab mutation.
- Added pure and mocked integration regressions and documentation. Mesh-solid occupancy, automatic prefab bounds and native Editor 3.8.8 validation remain pending. No tag/release.

# Unreleased — Phase 3.8c2b1 OBB/Capsule Population Clearance (V2 Preview)

- Added opt-in **Use Precise Obstacle Shapes** and a manual spherical **Placement Footprint Radius** on SplineObjectController (only with Avoid Obstacle Colliders enabled).
- Valid BoxCollider OBB and CapsuleCollider shapes reuse strict world-space conversion adapters from SplineAnimate and exact center-to-shape sphere tests; mismatched/unsupported shapes fall back to conservative AABB.
- Placement shape filtering runs before density/World spacing and before instance cleanup, preserving previous population on invalid active bounds or radius. Legacy AABB path is unchanged when toggled off.
- Added standalone pure tests and mocked controller regression for rotated OBB overreject, Capsule ends, radius, fallback, signature and opt-out. Native Creator 3.8.8 validation pending.
- MeshCollider BVH and automatic prefab bounds intentionally remain unimplemented; no tag/release.

# Unreleased — Phase 3.8c2a Surface / Terrain Conform (V2 Preview)

- Added opt-in Physics 3D downward raycasts against explicit active target Collider/TerrainCollider components for prefab population. Closest valid target hit, slope threshold, normal offset and drop/keep missing-hit policy; unlisted hits cannot be used.
- Optional local-Up alignment to the hit normal with the spline's World forward projected onto the tangent plane, preserving deterministic jitter and variant seed selection.
- Surface projection is validated and planned before cleanup/instantiation; the resulting World centers are passed to Collider avoidance, Density, Exclusions and World Spacing, then reused exactly at spawn.
- Added Inspector settings, pure math, TypeScript Physics stubs, regression coverage and Vietnamese Creator acceptance notes. This is not accurate Mesh BVH/OBB collision detection.
- Native Cocos Creator 3.8.8 Physics, Terrain, Prefab and Undo/Redo smoke tests remain pending. No tag/release.

# Unreleased — Phase 3.8c1 Collider-aware Population and Weighted Variants (V2 Preview)

- Added explicit Collider World-AABB center clearance for prefab population: opt-in list of up to 64 active colliders, conservative sphere-to-AABB overlap and world-unit clearance, tested on final spline-frame placement after noise/jitter.
- Added opt-in weighted prefab selection with zero-weight exclusion, strict length/finite validation and deterministic seed/index sampling; unweighted legacy selection is unchanged.
- Obstacle candidates are removed before density/World spacing so blocked spots cannot reserve space. Invalid active bounds/weights fail during preflight before clearing saved spawned instances.
- Added Inspector controls, pure math and component regressions, Cocos offline Node type and native acceptance checklist. Detailed 3D physics overlap/terrain conform not yet supported.
- Native Cocos Creator 3.8.8 smoke tests remain pending. No tag or release.

# Unreleased — Phase 3.8b Advanced Population Rules (V2 Preview)

- Added opt-in density masks keyed by normalized arc, seed-stable candidate thinning, open/closed exclusion intervals and World-center minimum spacing after final modifiers/noise/jitter.
- Dense/partial mask operations keep original candidate indexes and prefab variant/random channels, so thinning never causes jitter reshuffles. Closed density masks interpolate periodically; wrapped exclusion intervals apply across seam.
- Pure `SplinePopulationMath` validates rules, dimensions and 2048 planned candidate positions before clearing previous object population. Spacing uses a 3D spatial hash; excludes center overlap only, not collider geometry.
- Added Inspector properties, revision-aware runtime regeneration, standalone pure/component regression suite and setup/acceptance guide. Disabled by default; no Knot/mesh/source changes.
- Native Creator 3.8.8 regression, Prefab/Undo and GitHub Actions artifact verification pending; no tag/release.

# Unreleased — Phase 3.8a Deterministic Noise Layers (V2 Preview)

- Added opt-in serialized SplineNoise layers (frequency, octaves, persistence, phase, individual seed, amplitude and open-end fade), with stable hash interpolation, normalized octave weights and exact closed-loop 0/1 seam.
- ObjectController can explicitly reference SplineNoise for spline-frame population offsets; no Noise reference preserves previous placement, source geometry remains immutable.
- Added Add Noise Layers menu + SplineContainer button, idempotent component creation, standalone Noise Inspector, runtime type/meta registration, new tests and Vietnamese setup/acceptance guide.
- Native Creator 3.8.8 smoke tests, Undo/Redo and nested Prefab serialization remain pending. No tag/release.

# Unreleased — Phase 3.7b Versioned JSON Geometry Round-trip (V2 Preview)

- New strictly versioned `cocos-splines/geometry` v1 text serializer/parser with bounded validation, local 3D/XY2D/XZ2D, closed/reversed, samplesPerCurve, root local transform and resolved cubic geometry.
- Editor export uses an isolated read-only Scene method, preserving effective evaluated Bézier controls; import creates a NEW sibling spline with Broken tangents, no source/Prefab edits, and one snapshot on success.
- Original Unity JSON importer is unchanged. Authoring-level Knot modes, rotations, nested tangent handle Nodes and asset/component references are intentionally not serialized in the geometry schema.
- Regression suite covers closed spline cubic control points, 2D hidden-axis rejection, malformed JSON/schema/transform, Editor set-property contracts, snapshot failure cleanup and non-mutating export. Native Creator 3.8.8 smoke testing still required; no tag or release.

# Unreleased — Phase 3.7a SVG Path Interoperability (V2 Preview)

- Added strict editor-independent SVG Path converter (`src/SplineSvgConverter.js`). Imports M/L/H/V/C/S/Q/T/Z commands (absolute and relative), converting straight lines and quadratic curves to exact cubic Bézier handles; rejects arc commands, multiple subpaths and transforms rather than misinterpreting geometry.
- **Import SVG as new XY2D Spline** creates a sibling Node hierarchy with Broken-mode knots and parent-local tangent vectors. SVG Y-down converts to Cocos Y-up; an explicit units-per-pixel setting is available. No destructive edit of the current spline. Partial pre-snapshot failures attempt to remove only the newly created root.
- **Export selected spline to SVG text** is a read-only Scene query through `getNaturalResolvedKnots()`, preserving resolved cubic controls for XY2D/XZ2D and natural knot order. Exports an SVG path, viewBox, and easy-to-copy Inspector textarea.
- Bounded 200 KB SVG input/output, max 256 segments and coordinate limits; no script or external reference execution. Regression tests cover relative/smooth curves, closing seam, round-trip geometry, validation, Inspector/Editor IPC, snapshot and rollback contracts.
- Native Cocos Creator 3.8.8 scene, Undo/Redo, Prefab, SVG screenshot and Gizmos acceptance remains pending. No tag or release.

# Unreleased — Phase 2.19 Non-Destructive Spline Resampling

- Added **Resample Spline · new copy** to SplineContainer Inspector, with target Knot count (open 2–128 / closed 3–128) or maximum nominal arc spacing, Local/World length metric and explicit maximum estimated deviation.
- New pure TypeScript `SplineResampleMath` fits cubic Bezier spans by least squares over arc-distance samples of the ORIGINAL curve. Generates Broken tangent pairs at evenly spaced arc targets, measures the maximum correspondence deviation at 49 samples/span and refuses the plan if that sample estimate exceeds tolerance. The value is not a mathematically certified continuous Hausdorff bound.
- Generates a separate sibling SplineContainer, preserving the original spline, Knot nodes, handles and Prefab Instance data. Reuses official Scene Editor create-node/create-component/set-property, checks original source revision/transforms/hierarchy before creation and before snapshot, and requests one final snapshot on success. On failure, best-effort cleanup removes the newly constructed spline only when the original Scene identity remains current.
- Copies the source root local position/rotation/scale and spline closed/dimension/samplesPerCurve settings; source reversed traversal is materialized as new natural Knot hierarchy (`reversed=false` on the copy).
- World option uses the original Container affine matrix for both sampling distances and deviation metric, supporting non-uniform scale. Tangent vectors remain in the new Container's local coordinates; 2D projections remain in their authored plane.
- Does **not** copy per-Knot rotations, arbitrary Knot child Nodes, bound Road/MeshDeform components, junction links or the source Prefab's identity; the generated sibling is intentionally independent. No destructive Knot deletion/replacement or unreliable external Prefab edits.
- New regression tests cover count/spacing, curved/straight/closed splines, World metric, error rejection, generated Inspector controls, one-snapshot sibling creation, source untouched, failure cleanup and stale source fingerprint.
- Native Creator 3.8.8 structural Undo/Redo and Prefab override behavior still require a real Editor smoke test. No tag or GitHub Release; preview branch only.

# Unreleased — Phase 2.18 Closed / World Arc Distribution

- Supports cyclic contiguous selections and full-loop distribution, deterministic seam anchor, local/world arc metric on original Bezier geometry, 2D hidden-axis preservation and metric-aware preflight. Bounded LUT sampling.

# Unreleased — Phase 2.17 Local Arc Distribution

- Redistribute interior Knots along the original open spline's local arc using the runtime evaluator; fixed endpoints, contiguous enabled selection, reverse traversal, planar constraints and revision preflight. Reuses batch position history. Not shape-preserving resampling.

# Unreleased — Phase 2.16 Axis Distribution

- Added Distribute marked to Batch Knot Tools; deterministic axis spacing with fixed extremes, Local/World and planar constraints, existing batch transaction and rollback. Not arc-length resampling. Regression tests cover planner, Inspector and Editor message flow.

# Unreleased — Phase 2.15 Scene Lease / Async Editor IPC Invalidation

- Added `SplineGizmoSceneLease`: immutable Scene hierarchy identity captured when a Knot Gizmo gesture begins, including ancestor/root Node object identities and validity. This detects Scene unload/reload, nested Prefab editing-root replacement and ancestor reparenting even when a newly opened Scene reuses UUIDs.
- Group Move, Knot Rotate and Tangent Move validate the captured lease at gesture update/end and during async serialized Editor operations. A stale gesture cancels without requesting a snapshot or restoring old Nodes into a different Scene.
- Serialized Group and Knot writers now guard **before and after** each asynchronous `scene:set-property`, `scene:query-node` (Tangent component index) and `scene:snapshot`, and before rollback. If an old request completes after unload, they abort without issuing further set-property/rollback to the now-current Scene.
- The existing per-SplineContainer history gate still releases only after the in-flight operation handles success/error; Scene Lease prevents an obsolete commit from contaminating a newer Scene.
- Regression coverage includes a fake Scene with nested Prefab ancestors, same-UUID root replacement, delayed query/set-property/snapshot, active Group Move unload/cancel and normal successful commits.
- **Limit:** requests ALREADY submitted to the Editor cannot be forcibly cancelled by this feature. It prevents follow-up requests and wrong-Scene rollback; it does not guarantee Creator will not process an already in-flight request after a Scene switch. Native Undo stack, actual Prefab override serialization and Scene teardown timing still require Creator 3.8.8 manual acceptance.
- Preview code on `v2` only; no tag or GitHub Release.

# Unreleased — Phase 2.14 Serialized Gizmo History Concurrency & Revision Recovery

- Added `SplineGizmoHistoryGate`, an Editor-only WeakMap keyed by SplineContainer Node. Prevents overlapping serialized Scene transactions across distinct Knot drawers on the same spline.
- Group Move, Tangent Move and Knot Rotate now claim the same per-spline lock at `begin`. A blocked native Gizmo gesture aborts before its computed property can be mutated; handles are hidden while a prior gesture's serialized commit is pending.
- The lock is released only after the Editor request succeeds or **all asynchronous rollback/error handlers finish**, not merely when the user releases the mouse. Cancel, stale input and no-op release immediately.
- The gate is scoped to each SplineContainer, so independent splines remain editable concurrently. No global Editor listener, polling, temporary Node or private Undo API.
- Commit completion invalidates the **original** SplineContainer's arc-length cache even if the edited Knot was deleted/reparented. Road/Extrude/MeshDeform already watch `getRevision()` in their `update()` loops, so existing revision tracking can pick up native Undo/Redo or rollback results on the next Editor update.
- Added regression tests for two drawers racing while Scene snapshot IPC is delayed, lock ownership, async rollback-before-unlock, Cancel, no-op and independent splines.
- **Limits:** Node tests do not prove Cocos Creator 3.8.8 reliably dispatches redraw/Undo events, preserves Nested Prefab overrides or groups native Undo history into one user-visible step. Manual Editor validation remains mandatory.
- Preview code on `v2`; no tag or GitHub Release.

# Unreleased — Phase 2.13 Serialized Tangent / Knot Rotate History

- Converted individual Knot Tangent Move and Knot Rotate Gizmos to `history:'external'`, matching the single-owner Group Move design. Requires a Cocos-Gizmos v3 preview exposing `Gizmos3D.supportsExternalHistory`.
- Implemented `SplineGizmoKnotHistory`: an editor-only, isolated writer for **real serialized fields**. When dragging an AutoSmooth tangent into Broken, it writes `__comps__.<index>.mode`, `tangentIn`, `tangentOut`, and changed tangent-handle Node `position` as appropriate, with `record:false`.
- Knot Rotate commits the affected Node **local quaternion** through `scene:set-property(path:'rotation', type:'cc.Quat')`, even when the Gizmo interacts in World Euler space and its parent is transformed.
- All changed fields in a gesture are sent through Scene property messages before **one** `scene:snapshot`; no-op / Cancel do not request a snapshot.
- Added real-component-index lookup via `scene:query-node`, validation against stale Scene and reparented/deleted handle Nodes, strict partial-write rollback, and quaternion sign-equivalence for no-op detection.
- Added tests for TangentMode materialization, two tangents, tangent handle position, rotation, failed writes/snapshot, late query-node result, stale hierarchy, exact paths, and native-hook suppression by the matching Gizmos v3 preview.
- This is an Editor property pathway intended to preserve Prefab Instance overrides without altering internal prefab metadata. **Native Creator 3.8.8 Undo/Redo, Nested Prefab overrides and actual override persistence still require live acceptance testing**; CI cannot certify them.
- No legacy callbacks, tags or GitHub Releases were added. Preview code on `v2` only.

# Unreleased — Phase 2.12 Multi-Knot Undo Owner / Prefab-Safe Scene Writes

- New opt-in `history:'external'` Cocos-Gizmos v3 handle descriptor suppresses native SelectGizmo onControlBegin/Update/End/Cancel for computed Move ports while continuing the official onGizmoChanged begin/update/end/cancel callbacks and repaint. Other Gizmos retain native handling by default.
- 3D, XY2D and XZ2D multi-Knot Group Move now require `Gizmos3D.supportsExternalHistory`. The owning Splines transaction writes the REAL serialized `Node.position` for each changed Knot through `Editor.Message.request('scene','set-property',{record:false,...})` and requests exactly one `scene/snapshot` after successful batch writes.
- This Editor property pathway is intended to let Cocos Creator track Prefab Instance overrides, instead of snapshotting an editor-only computed group property. No private prefab metadata or temporary Scene nodes are modified.
- Extracted `SplineGizmoGroupHistory` for typed prevalidation, exact-node targeting, no-op handling, rejecting stale or reparented nodes, fail-closed partial writes and reverse serialized rollback when a write/snapshot fails.
- Added mocked integration regression tests for 3D/2D Group Move, property paths, one snapshot, cancellation, partial write failure, stale edits, rejected snapshot and reparenting.
- **Important:** native Cocos Creator 3.8.8 Undo stack grouping, serialized Prefab overrides, save/reopen behavior and native Scene-Gizmos event ordering are NOT yet certified by Node mocks. Verify in an actual editor copy of the Scene.
- Existing individual Knot Tangent/Rotate gestures still use their previous snapshot path; this phase focuses on group transforms. Both plugins are preview builds; no tags or GitHub Releases.

# Unreleased — Phase 2.11 Container-local 2D Gizmo Frames

- Updated Cocos-Gizmos v3 development dependency to use an opt-in `frameNode` Move handle reference. SplineContainer's Node now provides the true coordinate origin and rotated/scaled local axis basis for multi-Knot XY2D and XZ2D Group Move.
- Added non-serialized `SplineKnot.editorGroupLocalPosition` Vec3 port that reads/writes Node local positions and clamps the dimension's hidden axis.
- XY2D Group Move uses X/Y/XY; XZ2D uses X/Z/XZ; both are now framed in the Container's local plane, instead of displaying World-axis handles and projecting the drag afterwards.
- Gizmo renderer, picking and Move solver receive the same reference frame through Cocos-Gizmos' new `Gizmos3D.supportsMoveFrameNode` capability. No temporary Nodes, component rotation changes, legacy Gizmos callbacks or serialized duplicate position fields.
- The original 3D World Group Move, normal tangent/rotation handles, Undo snapshot lifecycle and Cancel/rollback continue unchanged.
- When an older Gizmos extension does not support `frameNode`, the 2D Group Move handles fail closed rather than misleading the user with World-axis visuals. Install the matching Cocos-Gizmos v3 preview build to test this phase.
- Automated tests cover local port hidden-axis locking, filtered 2D axes, matching root frame reference, rotated/non-uniformly scaled ancestors, no-op, Cancel and snapshot failure. Native Editor mouse picking, Undo history and Prefab overrides still require live Creator 3.8.8 validation.
- Preview changes pushed to `v2`, no tag or GitHub Release.

# Unreleased — Phase 2.10 2D Multi-Knot Group Move

- Added Group Move Gizmos to XY2D and XZ2D SplineContainer editor modes using official Cocos-Gizmos v3 handles.
- XY2D uses Gizmos2D Move X/Y/XY, falling back to filtered 3D handles if Gizmos2D is unavailable. XZ2D exposes only 3D X/Z/XZ handles.
- Converted dragged World position into Container local space with `inverseTransformPoint`. All selected Knot positions are derived from an immutable local baseline, with the inactive local axis preserved independently for every Knot.
- Respects parent rotation, translation and nonuniform scale; does not modify unrelated Knots, opposite spline, or tangent data.
- Reuses existing shared Gizmo gesture transactions: Cancel/Esc restores local positions; one snapshot is requested on changed End, none on no-op/invalid selection, and failed snapshot rolls back.
- Includes pure dimension-constraint tests and mocked Scene Gizmos tests for tilted/scaled containers, both 2D dimensions, redo-safe baseline, Cancel, no-op, rejection and mid-gesture dimension switches.
- Numeric Inspector Local/World rules are unchanged (2D remains Local-only); this slice adds a **Scene Gizmo** gesture, not 2D World numeric alignment.
- Manual Cocos Creator 3.8.8 testing still required for handle picking, tilted parent UX, native Undo/Redo and prefab overrides. No tag or GitHub Release; `v2` preview only.

# Unreleased — Phase 2.9 Gizmo Scene / Selection Invalidation

- A unified Gizmo transaction now accepts an optional live Scene validity guard. Invalid gestures cancel before committing: no Scene snapshot or false Undo history entry.
- Knot drawers detect deselection, membership changes in a 3D multi-Knot group, deleted/disabled Knot, disabled SplineContainer, reparented group Knot, deleted tangent-handle Node and missing Editor Selection API after a known selection.
- Performs validation in official Cocos-Gizmos v3 begin/update/end and redraw hooks instead of private Cocos Editor event listeners or polling.
- Restores surviving knots still under their original parent, without mutating deleted or reparented nodes. Async snapshot failure cannot rollback an invalidated/changed Scene context.
- Prevents stale drawers from rendering handles for disabled/deleted Knot components.
- Added tests for selection changes both at End and redraw, reparenting, deletion, component disable, stale async snapshots and transaction guard behavior.
- Native Editor Undo stack and Prefab overrides still require **live Creator 3.8.8 smoke tests**. This phase does not claim they are certified.
- Preview code pushed only to `v2` — no tag or GitHub Release.

# Unreleased — Phase 2.8 Shared Gizmo Gesture Transactions

- Refactored Knot tangent Move, Knot Rotate, and 3D selected Knot Group Move to use a single editor-only SplineGizmoEditTransaction abstraction.
- Preserves existing official Cocos-Gizmos v3 handle registration and begin/update/end/cancel callbacks. No additional serialized properties, transform proxies, nodes or legacy API.
- Captures immutable before-state per gesture. Cancel/Escape restores exactly the affected tangent/mode, Knot world rotation or selected group positions.
- On End, tests the actual relevant state and requests one Scene snapshot only when the gesture changed something; duplicate End and no-op do not request snapshots.
- Handles synchronous/async rejected snapshots with guarded rollback. If a newer gesture or external Scene change has occurred, emits a warning rather than overwriting newer edits.
- Added regression tests for failure rollback across Group/Tangent/Rotate and standalone async gesture lifecycle, no-op, cancellation and stale state.
- **Native Creator 3.8.8 Undo/Redo, prefab serialization and the plugin's native hook/snapshot interaction remain unverified in the live Editor.** Automated tests only validate request semantics and rollback.
- Changes remain on `v2`; no tag or GitHub Release.

# Unreleased — Phase 2.7 Knot Batch Transaction Hardening

- Extracted reusable editor-only `SplineBatchEditTransaction` coordinator to keep Scene writes, verification, native snapshot request and rollback separate from Knot math and Inspector UI.
- Added read-only `queryKnotBatchState` Scene service, validating direct Knot children and reporting actual Node position/local quaternion.
- Before mutating, compare the current Node data to the planned baseline; stale edits abort without writing or making a snapshot.
- After setting properties, read back every selected Knot: silently ignored/partial Scene writes now trigger reverse-order rollback rather than false success.
- Exactly one snapshot is requested after successful verification. Rejected or thrown snapshot requests trigger rollback; `undefined` is treated as possible success for Creator IPC.
- Added focused tests for snapshot errors, mutation-then-throw, stale inputs, no-op state, quaternion sign equivalence, and Scene read-back contracts.
- Native Cocos Creator 3.8.8 Undo/Redo, prefab overrides, and changes done by Gizmos drag still require manual verification. **No claim of native Undo/Redo correctness based on Node mocks.**
- Code pushed to `v2`; no tag or GitHub Release.

# Unreleased — Phase 2.6 3D Collider & Terrain Surface Snap

- Added explicitly typed MeshRenderer vs Physics Collider surface targets in the SplineContainer Inspector.
- Added physics raycast support for Box/Sphere/Capsule/Cylinder/Cone/Mesh/Terrain/Plane/Simplex 3D Colliders with Cocos Creator 3.8 `PhysicsSystem.raycast`; no readable mesh data or Allow Data Access required on this path.
- Filters every raycast result against only the selected node's Collider components; nearer colliders on other objects cannot change the snap target.
- TerrainCollider relies on enabled 3D Physics backend in the Editor Scene. Returns an actionable error when unavailable or when the selected Collider has no hit.
- Can align Knot Up to the normalized hit normal where supported. Mesh-only smoothing is disabled for Collider targets. Original CPU MeshRenderer path stays intact.
- Preserved fail-closed no-hit behavior, batch validation and rollback with one Scene snapshot per successful edit.
- Renamed the Editor message `list-surface-meshes` to `list-surface-targets`, and Scene methods to `listSurfaceTargets` / `snapToSurfaceTarget`. Updated integration tests.
- Tests cover exact-target filtering, active Physics, invalid normals, Collider/Mesh co-location and rollback. Native Creator 3.8.8 physics backend, Scene picking and Undo/Redo still require manual validation.
- No tag and no GitHub Release; `v2` preview build only.

# Unreleased — Phase 2.5 Crease-aware Surface Normal Smoothing

- Added opt-in normal smoothing to Surface Snap when Align Knot +Y is active, with a validated 0–89° crease-angle control (60° default).
- Built area-weighted adjacent-face normals per shared vertex and barycentric interpolation at the hit; uses World-space transformed geometry, without modifying mesh source or raycast positions.
- Preserves hard edges across split indices, ignores unstable adjacent faces, retains all-or-nothing planning and atomic position/rotation snapshot/rollback.
- Added math, Scene contract and Inspector wiring tests; legacy flat-normal and position-only defaults remain unchanged.
- Manual Cocos Creator 3.8.8 Gizmos, prefab and native Undo/Redo testing is outstanding. No tag or GitHub Release created.

# Unreleased — Phase 2.4 Surface Normal Alignment

- Added opt-in **Align Knot +Y to surface normal** in Surface Snap. Default is disabled to preserve existing geometry and behavior.
- Compute upward triangle normals in World space and stable Knot local quaternions using parent orientation, preserving World forward heading where possible.
- Extend surface batch commits/rollback to include actual Node `rotation` property alongside `position`, including rotation-only edits and no-op detection.
- Validate steep surfaces and invalid rotation data before any Scene write; new regressions cover inverted winding, parent rotations, Scene service, combined snapshot and rollback.
- Knots with knot-space tangents or tangent-handle Nodes can change spline curvature when rotated; Editor integration and Undo/Redo still need live validation.
- Changes pushed directly to `v2`; no tag or GitHub Release.

# Unreleased — Phase 2.3 Surface Snap (MeshRenderer)

- Added downward World-Y surface snapping for selected 3D Knots against an explicitly chosen readable MeshRenderer, with no physics Collider dependency.
- Inspector enumerates eligible mesh targets outside the SplineContainer, validates raycast height/depth and provides a Snap to Surface action.
- Supports translated/rotated/non-uniformly scaled meshes with CPU triangle raycasts, and converts snapped world hits into spline-local Knot positions.
- All-or-nothing batch planning, one Scene snapshot for changes, rollback on partial Scene write errors, and 20,000-triangle / 64-knot caps.
- Source mesh data is never modified; only normal RGB32F single-submesh MeshRenderers with Allow Data Access are supported in this slice.
- Added standalone geometry tests, batch edit integration tests and Scene service contract tests. Native Editor Undo/Redo and prefab cases still require manual smoke tests.
- Development stays on `v2`; no tag or GitHub Release.

# Unreleased — Phase 2.2b Interactive multi-knot Gizmos

- Added a Cocos-Gizmos v3 World Move handle for multi-selected 3D knots in the same SplineContainer, anchored on first selected Knot in natural hierarchy order.
- Drag updates the group's Node world positions from an immutable baseline, preventing cumulative drift. Cancel/Escape rolls back all positions; successful end requests one Scene snapshot; no-op never snapshots.
- Added snapshot requests for changed computed tangent/rotation editing ports on Gizmo end. Native Creator Undo/Redo behavior still requires a live smoke test.
- Added mock regression tests for selection scoping, cancellation and no-op, including cross-spline and 2D safeguards.
- No tag or GitHub Release. Every validated v2 commit produces a test ZIP artifact.

# Unreleased — Phase 2.2a World-space Knot tools

- Local/World coordinate space in SplineContainer Batch Knot Tools.
- World-space grid snap and World X/Y/Z alignment for 3D splines under rotated/translated/nonuniformly scaled parents.
- Numeric group Move marked by Delta X/Y/Z. 2D axes are constrained to their authored local plane.
- Added a read-only Scene worldMatrix query and singular-transform validation.
- Extended regression tests for world transforms, partial-failure rollback and no-op.
- Native Creator Undo/Redo and Scene picking still require manual testing. No tag or release created.

# Unreleased — Phase 2.1 Batch Knot Editing

- Added multi-select via Inspector Knot marks and Scene selection.
- Added local grid snap and axis alignment for marked/selected Knot nodes, respecting XY2D and XZ2D dimensions.
- Added one Scene snapshot per batch, validation, no-op suppression and best-effort rollback on partial failures.
- Added pure placement math and Node regression integration tests. Live Cocos Creator Editor Undo/Redo and Scene selection still require manual testing.

# Unreleased — Phase 1.3 Mesh and Modifiers Gizmos

- Migrated Road/Extrude/MeshDeform/JunctionMesh/ObjectBender wireframes and Modifiers visual guides into dedicated Editor drawer classes using the upstream registerGizmos decorator.
- Core/SplineMeshGizmos is now pure geometry data construction, with rendering in Editor/SplineMeshDrawers.
- Removed direct onDrawGizmosSelected methods from all six migrated components and updated coverage.
- Live Editor verification is still required; Node CI does not certify Cocos Scene rendering.

# Unreleased — Phase 1.2 Core Gizmos v3 drawers

- Migrated SplineContainer and SplineKnot Gizmo draw callbacks into Editor-only drawers registered with upstream Cocos-Gizmos decorator from the read-only AssetDB mount.
- Added computed editor tangent/world-rotation properties, direct Move/Rotate handles and cancel restoration.
- Added Node mock loader and offline TypeScript declarations for tests; Cocos Editor must load the actual v3 module.
- Manual Scene/Undo/build validation is outstanding, and other mesh/modifier gizmos will migrate in Phase 1.3.

# Unreleased — Phase 1 legacy API cleanup

- Removed compatibility `rebuild()` aliases from `SplineInstantiate` and `SplineObjectController`; use `respawn()`.
- Updated runtime tests and added an API regression guard.
- Added a migration guide and Unity reference parity roadmap. Gizmos decorator refactor is scheduled for Phase 1.2 and is **not** included in this commit.

# 0.9.12 — Junction Mesh Road-Matched UV

- Added opt-in `SplineJunctionMesh.uvMode = RoadMatched` and `uvBlendStart` Inspector controls. `WorldProjected` stays the default for existing scenes.
- Junction patch uses **actual asphalt edge positions and UVs** from each linked `SplineRoad` mesh at outer and inner rings. Matches `Length Along U/V`, UV flips, offsets, width tiles, Road width modifiers and corner trim, with integer phase unwrapping for Repeat textures.
- An inner fan blends the incompatible orientations of multiple Road branches without internal UV cuts. UV edge continuity needs the same shared Material + Repeat wrapping, with straight/smooth roads near connection endpoints.
- Added fallback to legacy projected UV if any Road cannot be matched. Diagnostics only in Scene Editor.
- Known limitation: different lane markings from three or more Road branches can still warp near the center; not a Boolean road union or automatic marking remover.
- Added geometry, runtime component, editor and documentation regression tests.

# 0.9.11 — Editor-only warnings

- Component diagnostic `console.warn` messages are emitted only in the Cocos Scene Editor (`EDITOR_NOT_IN_PREVIEW`), never in Play/Preview or runtime builds.
- Keep `console.error` for actual callback failures.
- Added regression test for Editor-only Road tight-bend warning and a scan to keep future component warnings Editor-only.

## 0.9.10 — Road sharp-bend corner join and inner-edge trim
- Added SplineRoad Corner Mode: Legacy (default, unchanged scenes) / JoinAndTrim. Mitered section joins connect offset edge lines at local corners to reduce outside gaps. When the local bend radius is smaller than the road half-width, the inside profile is smoothly compressed to avoid folded/inverted inner-road triangles. Works with shoulder, curb, thickness, material, and U/V road UV orientation.
- Corner Trim Safety (default 0.93, range 0.5–0.99) controls how much inner curvature clearance to retain. The method preserves source UVs and triangle indexing; compacting the inner width may compress the asphalt texture at extreme bends.
- Tested right/left 90° joins, a radius-2 arc with width 6, flat and pitched sections, open endpoints, and loop seams. It is not a Boolean polygon union; near-180° hairpins, overlapping distant segments or 3D road intersections still require redesigned path/Junction geometry.
- New settings are opt-in so existing scenes retain their geometry; runtime TS UUIDs preserved. No physical Editor validation yet.

## 0.9.9 — Stable world-space mesh frames for steep splines
- A shared continuous (parallel-transport) spline frame field fixes 180-degree right/up flips when a 3D spline is steep, loops, or its up hint becomes nearly tangent to the path.
- Used by SplineRoad, SplineExtrude, SplineMeshDeform and SplineObjectBender; improved support for rotated/non-uniformly scaled source nodes, and closed-loop seam continuity.
- Added a warning for extremely tight Road bends: if road half-width exceeds bend radius, the inside edge may self-intersect independently of the frame problem.
- SplineJunctionMesh remains a planar XZ junction overlay, not a grade-aware 3D mesh; Spline2DPath is Canvas Graphics rather than 3D mesh extrusion.
- New steep-grade, banking, closed seam and Road/Extrude component tests; runtime UUIDs unchanged. Live Cocos Editor rendering still needs validation.

## 0.9.8 — Road UV orientation
- SplineRoad supports Length Along U (horizontal source textures) or Length Along V (legacy/vertical) with continuous world-distance tiling.
- Added width UV tiling, flip across/along, and UV U/V offsets. All defaults preserve existing road texture orientation and appearance.
- Road Inspector, HTML docs, UV math and mock component regression tests updated.
- No changes to existing script UUIDs; development branch only.

## 0.9.7
- Visualize SplineModifiers with selected-only Gizmos: offset trajectory, configurable width guides, speed-colored key markers, optional roll/scale key axes.
- Full Vietnamese modifier guide: per-field semantics, interpolation, consumer mapping, code/API, vehicle speed, road widening, lane change and prefab scale examples.
- Gizmo unit tests and Inspector regression checks; previous script UUIDs preserved.

## 0.9.6 — Physical-size mesh repeat and atlas-safe UV
- SplineMeshDeform Repeat Layout adds SourceLength: derives tile count from source mesh longitudinal bounds, optional Tile Length override in world units, clips the final tile instead of stretching all tiles.
- Partial source triangles interpolate authored UV0 and smooth normals, preserve UV islands under KeepOriginal; generated PBR tangents are recomputed.
- Count mode remains the default to preserve existing serialized scenes and has unchanged behavior.
- Improved world-length sampling accuracy for curved source splines.
- Updated Inspector and HTML manual with FBX railway guidance, and added non-integer fit/UV atlas regression tests.

## 0.9.5
- Added Inspector Spawn/Respawn/Clear Spawned for SplineInstantiate and SplineObjectController, with serialized generated-root ownership and spawnOnStart duplicate prevention.
- Preserved the legacy rebuild() API as an alias for respawn(). Manual instances are not destroyed on Play/disable.
- Added ObjectBender layout modes KeepHierarchy (default) and SequentialMeshes with Part Gap to arrange coincident mesh parts.
- Expanded HTML docs for spawner lifecycle and overlapping MeshRenderers.

## 0.9.4 — Mesh Gizmos and Morph Space

- Optional selected wireframe gizmos for SplineRoad, SplineExtrude, SplineMeshDeform, SplineJunctionMesh, and SplineObjectBender. Bounded edge sampling and no new renderer/material instances.
- SplineMorph.space = World (default, compatible) / Local (source-local control points, independent of source Node world transforms).
- Updated Inspector, HTML docs and regression tests.
- Junction Offset Blend Distance accepts values above 1 (world distance along destination), with a warning in docs for short destination spans.

## 0.9.3
- Sửa Inspector của SplineAnimate: hiện `Junction Offset Blend Distance` đã có trong runtime.
- Bổ sung `SplineUpMode.TargetLocal` và `upReference` tùy chọn để điều khiển hướng Up theo local object hoặc Node tham chiếu.
- Mở rộng tài liệu HTML: ý nghĩa Junction Preserve/Forward/Backward, Morph world-space position/shape, Up Mode Target Local.
- Giữ tương thích khai báo Cocos Creator >= 3.8.2 và giữ UUID script.

# Changelog

## 0.9.2

- Smooth `SplineAnimate.splineOffset` when changing splines at a Junction. `junctionOffsetBlendDistance` controls transition length (default 1 unit; 0 for immediate change). Blended path participates in world-distance constant-speed sampling when enabled.
- Keep manual `setCurrentSpline()` and explicit `seek()` immediate; preserve JunctionMode Off behavior and backwards routing.
- Simplify the multi-page HTML docs: remove Git / release workflow, offline/Internet wording and version-specific fix history. Document the Junction offset blend.
- Declare Cocos Creator Editor compatibility `>=3.8.2` in the extension manifest; automated tests do not guarantee live compatibility on every older editor version.
- Add Junction offset regression tests for both travel directions and disabled smoothing.

# v0.9.1 — Offset travel speed, Morph Preview and HTML documentation

- **SplineAnimate:** Added `constantSpeedWithOffset` (defaults `true`). With nonzero Spline Offset or keyed Modifier Offset, a cached world-space arc-length lookup maps eased elapsed time to the actual follower trajectory. Linear Easing now keeps approximately constant physical speed on bends; Speed mode measures units/second on the offset path, Time mode still takes the requested duration.
- Trigger and Junction markers remain at normalized *centerline* arc positions. `seekDistance`, `seekAtT` and `setCurrentSpline` map back to the correct centerline progress while compensation is active. Disabling compensation preserves the old centerline-speed behavior.
- **SplineMorph:** After Restore while Preview In Editor remains ON, changes to Blend or source reactivate preview; no further change leaves the output restored, without the old permanent lock.
- **Documentation:** 20-page Vietnamese offline HTML documentation set at `docs/index.html`, with individual pages for every major system, API reference, TypeScript examples, troubleshooting and Git workflow.
- New runtime regression tests for real offset world-space step uniformity (Speed and Time), reverse mapping, and Morph Restore -> Blend -> Preview off.
- Unchanged UUIDs for existing runtime scripts; no main branch release is triggered from dev.

---

# v0.9.0 — Advanced spline tools (dev)

- Added keyed SplineModifiers (offset, scale, speed, width, roll) with deterministic interpolation.
- Added multi-prefab SplineObjectController with Count/Distance distribution and deterministic jitter.
- Added SplineObjectBender for CPU deformation of readable static mesh renderers under one model hierarchy, with reversible Editor preview.
- Added SplineMorph to blend separate source splines into an output SplineContainer, restoring originals after preview.
- Added SplineJunctionMesh for non-watertight planar XZ road-junction fill geometry.
- Connected modifier speed/offset/roll to SplineAnimate, modifier width to SplineRoad.
- Added Inspector sections and menu actions without standalone panels.
- Added geometry/mock regression tests. Legacy UUIDs unchanged. Collider/Particle deferred.

## 0.8.0 — Dreamteck-inspired spline utilities

- New `SplinePositioner`: place at normalized arc progress, absolute spline-local distance or geometric t; follow another Node's nearest position on the spline with longitudinal offset; explicit Editor preview/restore.
- New `SplineProjector`: stable world-space closest-point query under nonuniform scale, optional marker snap, radius enter/exit events, opt-in continuous On Project events, selected gizmo.
- New `SplineLengthMonitor`: threshold crossing/growing/shrinking events in gameplay; length inspection in Editor.
- New `SplineAnimate.splineOffset` (X right / Y up / Z forward) without changing existing `worldOffset` or serialized data.
- Inspector-only editor integration: new buttons in Container, custom inspectors, optional Cocos-Gizmos markers, no standalone panel.
- Source package and regression tests for 0.8 features; 16 prior runtime script UUIDs preserved; no live Creator validation yet.

## 0.7.5 — Shared Material binding and live Inspector synchronization

- All mesh-producing components (`SplineRoad`, `SplineExtrude`, `SplineMeshDeform`) explicitly use `renderer.setSharedMaterial(asset, 0)` rather than the deprecated alias. No implicit MaterialInstance is created by the spline runtime for user-assigned `.mtl` assets.
- Synchronize the material reference independently of geometry rebuild, even when `rebuildOnChange` is disabled; recognize replaced Material objects with the same UUID.
- Clearing the component's previously assigned material now releases that renderer binding; preserve a material assigned directly to MeshRenderer when the component's material field is empty.
- Keep default fallbacks unique to each component, and avoid rewriting the road fallback color every frame. Clean up fallback references on destruction.
- Geometry signatures no longer include custom Material asset UUID: changing only the Material does not rebuild GPU meshes.
- Mock regression tests cover two spline nodes referencing the exact same Material, updates, reassignment and clearing. Runtime TypeScript UUIDs unchanged; no scene migration required. Actual Cocos Editor reimport behavior still requires live testing.

## 0.7.4 — MeshDeform builtin-standard lighting / normal-map fix (Cocos 3.8.8)

- **Smooth imported normals:** where a readable source mesh has supported NORMAL attributes, retain its authored smoothing while bending and transforming into the spline frame. Avoid faceted/inconsistent lighting from averaging face normals at UV seams. Fall back to recomputing normals for unsupported/missing source formats.
- **Generate `vec4` tangents:** derive tangent vectors and handedness from FINAL deformed positions + UVs, including UV Distance mode, for tangent-space normal maps on `builtin-standard`. Degenerate cap UVs get finite perpendicular fallback.
- **Flip Faces:** still flips both winding and normals; it never changes the Material asset. For Axis Y, normally keep Flip Faces OFF since parity correction already applies.
- Maintain all runtime script UUIDs and scene serialization from 0.7.3; add geometry regression for normals, tangents, UV, Stretch/Repeat and Face Flip.
- Verified offline TypeScript/tests; actual Cocos Creator 3.8.8 screenshot rendering must be validated in the user's project.

## 0.7.3 — MeshDeform front-face / inward normal fix (Cocos 3.8.8)

- Fix `SplineMeshDeform` for **Axis X** and **Axis Y**: the source-to-spline basis has negative determinant for both axes, so copying triangle indices made triangles face inward/backwards after deform. Flip each triangle's winding automatically on X/Y **before** generating vertex normals; Axis Z remains unchanged.
- Add serialized `Flip Faces` override in MeshDeform Inspector for meshes whose source winding differs from the standard. This flips indices and resulting normals together, not just lighting normals.
- Applies to Stretch, Repeat and segmented meshes; keeps the source mesh, existing vertex positions, UV coordinates, and UUIDs unchanged. Existing scene/prefab components automatically receive default `flipFaces = false`.
- Add winding regression tests for all three axes, Repeat, and manual inversion. Verified with TypeScript/mock tests; test in actual Cocos Creator 3.8.8 Editor and device builds before production.

## 0.7.2 — Cocos 3.8.8 MeshDeform FormatInfo hotfix

- Fix **false `Source POSITION format UNSUPPORTED`**: Cocos 3.8.8 `Mesh.readAttributeFormat()` returns a `gfx.FormatInfo` **object** with `.name`, not the `gfx.Format` enum integer used in v0.7.1 comparisons.
- Resolve `FormatInfo.name`, numeric/string formats and the primitive's actual vertex-bundle attribute format (no wrong assumption that primitive index equals vertex bundle index).
- Support 32-bit signed/unsigned integer POSITION/UV0 as well as existing float and 16-bit formats, preserving correct IEEE half-float decoding. Unsupported normalized/packed attributes fail clearly rather than producing corrupt geometry.
- Add engine-faithful runtime mock regression tests for all three format lookup methods; preserve **all existing runtime UUIDs** and serialized fields.

## 0.7.1 — Junction routing hotfix

- Fixed `SplineAnimate.junctionMode = Off` incorrectly switching to another spline when `SplineJunction.onReach` called `follower.requestJunctionExit(...)`.
- `requestJunctionExit()` now only controls routing in `Manual` mode. `First Other` and `Round Robin` select their own exits. `On Reach` events continue firing in all modes.
- No runtime TypeScript or `.meta` UUID changes; no serialization migration.
- Manual calls to `setCurrentSpline()` from *other scripts* can still change spline regardless of Junction Mode, by design.


## v0.7.0 — Knot edit mode, MeshDeform packed-position support, XY2D tangents

- `SplineKnot.editTangentHandles` toggles **always-visible curve + tangent arms** for knots with referenced handle Nodes without mutating `SplineContainer.showGizmosAlways`. Turning it off keeps handle Nodes/curve geometry intact. Selecting a knot always forces tangent visualization even if `showGizmos` and `showTangentGizmos` are both disabled.
- Add **Edit Tangent In / Edit Tangent Out** in Knot Inspector. They enable editing and single-select a child handle Node (move with W). Container inline knot editor also displays **Edit Handles** for knots with handles. Creating handles automatically enables knot-local editing.
- Fix XY2D tangents: selected knot draws 2D tangent lines/points regardless of global toggles, plus a Gizmos3D overlay/fallback for Scene setups where Gizmos2D Graphics are not visible (e.g. no Canvas).
- Fix MeshDeform source POSITION formats: accept **RGB32F, RGB16F, RGB16I, RGB16UI** as in Cocos-Gizmos DrawMesh v2.0.3. Optional UV0 accepts RG32F/RG16F/RG16I/RG16UI; RGB16F and RG16F are decoded from IEEE-754 half bits. Unsupported formats still return an explicit warning; source must be readable and single-submesh.
- Added offline runtime/Inspector/2D-gizmo/mesh-format regression tests; **all 15 existing v0.6 TypeScript UUIDs preserved**. The additional pure mesh reader script has its own UUID.


## 0.6.0 — Coordinate modes + Junction tutorial

- Add `SplinePositionMode` (Normalized Distance / Distance / Spline T) with arc-length conversion and clamp guards.
- Trigger and Junction links accept absolute distance or cubic t; marker positions resolve dynamically when spline length changes. Event payloads include normalized progress, distance and t.
- Animate Start and Preview can seek via distance/t; new public APIs `seekDistance`, `seekAtT`, `setCurrentSplineAtDistance`, `currentDistance`, `currentT`.
- Road, Extrude, Instantiate and Mesh Deform support Start/End range by distance or t, leaving old normalized values as default.
- Inspector conditionally shows the active input controls; scene preview applies the chosen distance/t.
- Add Vietnamese Junction guide with 3-way routing, manual callback, events, and common issues.
- All v0.5 runtime TypeScript UUIDs unchanged. New pure conversion module has its own .meta UUID.


## v0.5.0
- Optional Cocos-Gizmos integration for curve, knot, tangent, Trigger and Junction previews; add real movable tangent-handle nodes from Knot inspector.
- 2D spline plane evaluation (XY2D/XZ2D), Canvas Graphics path and 2D follower orientation.
- Imported mesh bending/stretch/repeat component with UV length mapping. Rope texture shader is packaged separately, not mounted in extension.
- Preserve existing runtime UUIDs and no standalone spline panel. Add offline geometry and editor tests.



## v0.4.0 — 2026-11-05

- **Road Builder (Scene + Inspector):** menu Create Road Spline, Container Inspector Add Road, new `SplineRoad` child renderer. Road profile includes asphalt width/taper, sloped shoulders, curbs, base thickness, capped ends, UV along distance and knot bank/roll. No custom panel.
- **SplineTrigger:** normalized distance event markers, forward/backward filter, workOnce/oncePerFollower, Cocos EventHandler and node.emit payload.
- **SplineJunction:** configurable multi-link route connections and entry/exit events; `SplineAnimate` follows Off/FirstOther/RoundRobin/Manual mode.
- **SplineAnimate:** traversal events for start/end and crossing a junction in the same frame, editor preview never triggers gameplay events.
- Added API examples, offline tests for road/trigger/junction, UUID files for new scripts; previous six runtime UUIDs preserved.
- Limitation: road mesh is procedural (not a persistent `.mesh` asset) and junction does not weld road geometry. No live Editor 3.8.8 test.


## v0.3.0 — 2026-11-05

### Fixes
- Fix **Select Knot / Select Container** accidentally multi-selecting: clear the `node` selection before selecting a target.
- Replace deprecated `renderer.getMaterial(0)` with `renderer.getSharedMaterial(0)` in SplineExtrude.
- Keep knot list editable while buttons are clicked; avoid re-rendering focused input widgets.
- Fix imported knot rotation editor path: set `eulerAngles` instead of sending Vec3 to Quaternion `rotation`.

### Unity-inspired additions
- `SplineContainer` Inspector: De Casteljau **Split After**, Move Up/Down, Reverse Direction; Native scene snapshots.
- Split geometry preserves cubic Bezier shape for closed/open, Manual/AutoSmooth, converts affected tangent modes to Broken.
- `SplineKnot`: optional `tangentsInKnotSpace` property; Unity JSON imports enable it, existing v0.2 knots retain old behavior.
- `SplineAnimate`: EaseIn/EaseOut/SmootherStep, World/Spline Up mode, forward axis ±X/±Y/±Z and rotation offset; conditional native Inspector fields.
- `SplineExtrude`: normalized partial Start/End range, end-radius taper and Flip Normals.
- `SplineInstantiate`: Count/Distance distribution, partial Start/End, reproducible Seed/Random Offset, Position/Rotation Offset and Scale Multiplier.
- More geometry, inspector, selection and runtime mocks; preserved six existing runtime `.meta` UUIDs.

### Limitations
- Not a complete Unity Splines port; no mesh profile, multi-spline container, linked knots or scene-native drag handles overlay.
- No live Cocos Creator 3.8.8 editor/device test; validate on a sample project before production.

## v0.2.0
- Inline Container Inspector and stable native Animate Inspector, edit preview and restore, preserved UUIDs.

## v0.1.0
- Spline geometry, runtime Animate, Extrude, Instantiate and Editor tools.

## 0.8.1
- Runtime subscribe/unsubscribe APIs for Junction, Trigger, Animate boundaries, Projector, and Length Monitor.
- Main branch release workflow; dev-only development.
