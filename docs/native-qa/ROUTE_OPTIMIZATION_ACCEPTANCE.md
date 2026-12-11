# Route Optimization native acceptance — Creator 3.8.8

Status: **NOT RUN**. The headless network regression combines the real pure
NetworkGraph planner and itinerary optimizer; it does not instantiate native
Scene components, validate physics, or certify a release.

## Setup and evidence

Install the preview into extensions/cocos-splines and its matching Cocos-Gizmos
dependency. Record PREVIEW_BUILD.txt SHA, Creator version, Gizmos version, OS,
scene UUID, authored waypoint order, source/destination spline transforms and
console logs. Use a fresh scene and save a copy before each edit. In Edit Mode
attach SplineAnimate and SplineRouteController, set the guide source/progress
and direction, and assign waypoints. Disable traffic initially; do not infer
live traffic guarantees from a static graph. In Play Mode use an explicit
prepared directional itinerary, not the Inspector comparison, to test movement.

## Fixtures and checklist

For the directional trap, create two open splines X/Y with local lengths 10,
Junction Early at X .3 / Y .1 (Y exit Forward), Junction Late at X .6 / Y .8
(Y exit Backward). Start X .2 Forward; authored Y .5 then Y .25. With both
directions accessible, the forward first arrival is shorter in isolation
(5 local units) than the backward first arrival (7). The backward first arrival
allows the next leg directly (2.5). The headless fixture additionally excludes
Late's X exit to make the greedy suffix unreachable; do not expect identical
native results unless the equivalent route exclusion policy is enabled. If
native max-world-gap checking is enabled, align corresponding markers in
world space. Do not enable teleport to force the expected result.

| ID | Action | Expected evidence | Status |
| --- | --- | --- | --- |
| RO01 | Compare Fixed Order with the directional trap, Local metric | Both reports, each leg's start/arrival direction, chosen cost and unchanged authored order | NOT RUN |
| RO02 | Change X world scale to 2 along its path and compare World metric | Fresh costs follow world arc, not local units; no movement or authoring writes | NOT RUN |
| RO03 | Remove a required exit or change its direction, then compare again | Unreachable/invalid reported where appropriate; no stale guide presented as a new plan | NOT RUN |
| RO04 | Closed ring, reverse direction, repeated waypoint, repeat enabled | Seam traversal, no duplicate dwell for return, matching first/return arrival direction for prepared cycle | NOT RUN |
| RO05 | 128 authored waypoints on a ring, compare and browse guide pages | 8 legs per page, exact range including return, last partial page; selection changes invalidate stale token | NOT RUN |
| RO06 | Change a visible leg's geometry or Junction after selecting a page | Page revalidation shows current valid route or rejects; previous page retained on rejected selection | NOT RUN |
| RO07 | Save/reopen, Undo/Redo authored edits around comparisons | Serialized waypoint order and follower pose unchanged by comparison/page selection; no comparison history operation | NOT RUN |
| RO08 | Play a prepared fixed-order directional route, including dwell and pause/resume | Authored index order, arrival direction, exact progress, dwell counted once; stop releases ownership | NOT RUN |
| RO09 | Change route topology between preparation and start, then reprepare | Stale plan rejected without movement; new reachable plan may start explicitly | NOT RUN |
| RO10 | Repeat with manual signal/traffic waiting on a supported setup | No FIFO reset during wait; static plan is not a live congestion or perpetual loop guarantee | NOT RUN |

Attach comparison screenshots, selected-page screenshots, runtime console
and before/after serialized scene evidence. Record every failure and exact
reproduction. Do not change NOT RUN to PASS based solely on CI.

## Headless regression

`node -r ./tests/setup-gizmos.cjs tests/spline-network-graph-v2.test.cjs`

The suite compares the optimizer with an exhaustive enumeration of waypoint
orders and arrival directions using the same actual single-leg network
planner; this independently checks itinerary composition, not Dijkstra itself.
It also checks known analytic costs, exclusions, determinism under reordered
graph arrays, local/world metrics, transfer penalties, fixed/reordered suffixes,
repeat closure, closed seams, empty routes and the 128-waypoint boundary.

The regression also independently replays each returned concrete route against
fixture topology, checking exact travel direction and seam handling, exit
policy, first-arrival termination, distance, transfer penalty and aggregates.
The world metric oracle is limited to the explicitly linear fixture arcs, not
an independent validation of arbitrary sampled world arc interpolation. The
128-waypoint fixture includes actual empty intermediate legs and a seam return.

## Runtime committed suffix diagnostics

During an owned active itinerary, call `route.previewRemainingItinerary()`.
It returns the live state/phase, original committed waypoint indices, required
arrival directions (null for ordinary routes), current dwell and retry time
separately, traffic-wait flag, and a detached route preview of the remaining
visits in this pass. Already-arrived dwell is not re-counted as a future leg.
Repeat does not append another cycle. Editing authored rows after start does
not change this diagnostic's committed order. No movement, retry, admission
or reoptimization is triggered; cost is a current static planner estimate,
not an ETA. Idle/completed/failed/unowned commands and stale pose are rejected.
RO11 (NOT RUN): inspect during travel, signal wait, pause, dwell, retry and final
dwell; verify state/clock/queue and authored rows are unchanged and all
remaining directions match the committed plan.

## Cheap runtime telemetry

`route.getItineraryTelemetry()` returns a detached scalar-only snapshot,
without querying the network, inspecting geometry, or scanning authored
rows. Poll this instead of previewRemainingItinerary for routine monitoring.
Execution index is zero-based within the committed storage; authored index
is the original row index. An ordinary start at a nonzero index counts only
that suffix in its first pass; subsequent repeat passes count the entire
committed array. Arrival-completed passes count arrivals before final dwell
completion, and are distinct from directional return cycles. Terminal
counters/target are retained until stop or replacement by a committed
itinerary. Live follower fields are null (traffic wait false) if ownership
is lost. The last controller error is truncated to 512 characters. No ETA
or path-distance progress is implied. RO12 (NOT RUN): poll in Play through
initial suffix, repeat, traffic wait, retry, pause, final dwell and external
command replacement; verify no Scene writes or extra route queries.

## Inspector snapshot (RO13, NOT RUN)

Select exactly one active SplineRouteController Node and expand Runtime
Diagnostics. Click Refresh Runtime Snapshot. The panel shows the current
scalar snapshot, not a continuously updating view. Repeat manually during
travel, dwell, retry and pause. Selection/configuration changes or closing
the panel discard in-flight results; duplicate clicks are ignored. No
history operation, path search or runtime command is sent. If Creator
runs Preview in a separate process and Scene IPC only accesses Edit Mode,
the panel explicitly reports runtime unavailable; it does not fabricate a
live snapshot from the edit clone. In that case inspect getItineraryTelemetry()
from a runtime script. Native accessibility in Creator 3.8.8 is NOT RUN.

## Integrated runtime telemetry QA (RO14, NOT RUN natively)

The headless animate-runtime suite now validates each directional-cycle tick
through the same scalar IPC validator and formatter as Inspector. Actual
arrival callbacks independently determine pass and cycle counts; actual
follower command, pose, direction, gate counts and waits are cross-checked.
128 consecutive reads at a red signal run with route inspection methods
trapped; no planner invocation, movement, queue/slot change or event is
allowed. Pause during traffic wait, retry and dwell is sampled explicitly;
stop resets counters without releasing the follower's occupied exit.
This is component integration with mocked engine primitives/geometry, not
native Preview IPC accessibility, transform, performance or serialization
certification. RO14: reproduce the same two-road directional repeat in
Creator and compare runtime logs and (where accessible) Inspector snapshots.

## Runtime evidence export (RO15, NOT RUN natively)

From a runtime script, call `route.exportItineraryEvidence('red-gate', elapsedSeconds)`.
The returned JSON string uses schema cocos-splines/route-itinerary-evidence/v1.
It includes the same scalar telemetry, committed retry delay, up to 128
committed normalized waypoint rows with execution/authored indices and
arrival directions, and optional caller label/time. The controller/spline
Node UUIDs are observational labels at capture, not cross-run identities or
a topology fingerprint. Missing or invalid UUIDs are null. Ordinary suffix
starts retain the full committed array; directional suffix starts retain
only their committed order. Terminal data persists until stop/replacement.
The exporter is explicit, runtime-only, bounded to 128 Ki UTF-16 code units,
and does not sample pose, plan routes, write files, or send network requests.
The caller owns persistence; review error text and identifiers before sharing.
RO15: capture at travel, red wait, pause, dwell, retry, completion and stop;
compare to direct telemetry, verify no command or queue changes, and save
JSON externally if needed. Native Preview accessibility is not required.

## Offline evidence comparison (RO16, NOT RUN natively)

From the extension root, run:
`node docs/native-qa/compare-route-itinerary.cjs BEFORE.json AFTER.json`.
The tool reads bounded regular UTF-8 files, rejects malformed schema,
inconsistent telemetry/committed rows, invalid suffix indices or timers,
and emits JSON with SHA-256 of both raw inputs. Exit 0 OBSERVED_MATCH,
1 OBSERVED_DIFFERENCES, 2 invalid input or usage. Exact reported scalar
values are compared, with configuration, execution-row and telemetry
changes separated. Metadata labels and sample times are reported but do
not by themselves change the observation status; a different known
controller UUID does. Counter differences are arithmetic only, emitted
only for matching reported configuration and non-null matching controller
UUID with committed rows. They do not imply the same run or elapsed time.
No UUID remapping, topology equivalence, native origin, timing alignment,
or replay verification. RO16: compare two independently captured JSON
files and manually review changed rows, clocks and native logs.

## Bounded runtime trace (RO17, NOT RUN natively)

Call `route.startItineraryTrace('traffic-run', 256)` before starting a route.
The runtime-only recorder stores one initial scalar snapshot at time zero,
then one post-lateUpdate snapshot per finite nonnegative dt, even while idle
or paused. The clock is accumulated controller tick time, not wall time or
movement time. No interpolation, catch-up samples or guarantee of seeing
events between ticks. Invalid dt is skipped and counted. Capacity 1–512,
default 256; overwrite oldest in O(1) and report droppedSamples with
absolute zero-based sequence numbers. Stop explicitly with
`route.stopItineraryTrace()` (one final sample at the same clock time), then
`route.exportItineraryTrace()` returns JSON schema
cocos-splines/route-itinerary-trace/v1; export is bounded to 2 Mi UTF-16 code
units. A capture fault/clock overflow freezes the recorder without affecting
route logic. stopRoute alone does not stop tracing; disabling the controller
stops and retains final idle telemetry, destroying clears it. Starting
another trace replaces only a stopped trace; clear explicitly after stop.
No automatic persistence, no replay, no route planning or geometry reads.
RO17: trace red wait, pause, retry, dwell, completion, wrap and disable;
compare retained snapshots to runtime logs and record any missed transitions.

## Offline trace analysis (RO18, NOT RUN natively)

Run `node docs/native-qa/analyze-route-trace.cjs TRACE.json` for a bounded
strict UTF-8 read, input SHA-256, validated trace schema and retained sample
sequence/clock checks. Exit 0 means analysis produced, not native PASS;
exit 2 means invalid input or usage. Durations use previous-sample hold
between adjacent retained samples, with mutually exclusive states (traffic
wait during traveling; paused remains paused; active without ownership is
unowned). Zero-duration transitions still appear in observations. Dropped
prefix and unsampled tail are excluded, not filled with invented state.
Counter decreases/jumps and configuration changes are observations for review,
not failures: stop/restart or missed transitions may explain them. RO18:
review native logs alongside the analysis, including dropped samples, pause,
retry and clock/recorder faults. No precise event times or native certification.

## Offline trace timeline viewer (RO19, NOT RUN natively)

Run `node docs/native-qa/view-route-trace.cjs TRACE.json > report.html` and
open report.html in a browser. The report recomputes analysis from validated
raw trace (not a supplied analysis JSON), records raw input SHA-256, shows
retained coverage, estimated timeline, mode durations, transition and review
tables and expandable scalar snapshots linked by absolute sequence number.
No scripts, remote assets, external requests or Cocos dependencies; all
untrusted labels/errors are HTML escaped. The report is bounded to 4 MiB
UTF-8, with explicit failure instead of truncation. Empty/single-sample and
zero-time intervals remain inspectable. The timeline is a previous-sample
hold estimate, not replay. Dropped prefix/unsampled tail are not drawn.
RO19: open report generated from native trace, inspect linked samples and
compare with raw trace/logs. Browser/native visual acceptance NOT RUN.

## Offline trace comparison (RO20, NOT RUN natively)

Run `node docs/native-qa/compare-route-traces.cjs BEFORE.json AFTER.json`.
Both raw traces are independently validated and analyzed; both input hashes
are reported. Per-mode retained seconds and shares, endpoint changes and
observed net counter changes remain visible even for limited coverage.
Arithmetic between-window deltas require stopped, positive, equal-duration
windows without dropped samples, invalid ticks, recorder faults, counter
decreases or observed configuration changes, and matching reported endpoint
configuration. These are descriptive gates, not workload or identity proof.
Exit 0 OBSERVED_WINDOWS_COMPARABLE, 1 LIMITED_OBSERVATIONS, 2 invalid input.
No sample alignment, replay, performance regression verdict or native PASS.
RO20: compare two native captures, inspect each timeline and review blockers.

## Consolidated route diagnostics integration (RO21, NOT RUN natively)

The headless directional two-road fixture now records a full bounded trace
from the committed start through red gates, topology retry, paused retry
and dwell, and two directional return cycles. Real controller evidence
and trace exports pass the same offline validators, comparator, analysis,
HTML renderer and command-line readers used by the distributed tools.
Every recorded sample is compared to a separate post-tick observation;
arrival callbacks/gate/pose assertions remain independent of the recorder.
An interval oracle sums adjacent observed samples without using analyzer
segments. Full self-comparison tests zero deltas (not independent runs);
a second real wrapped window must suppress deltas. Temporary raw files
exercise CLI output, hashes and exit codes and are removed afterward.
This is headless integration with mocked engine primitives/geometry, not
native process accessibility or visual/movement certification. RO21:
repeat the fixture in Creator, retain raw JSON/logs and inspect generated
reports; record actual build, environment and manual observations.
