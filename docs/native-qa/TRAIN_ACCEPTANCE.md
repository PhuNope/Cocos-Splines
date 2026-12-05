# Native Train acceptance pack

**NOT RUN / NOT_CERTIFIED / NOT_GRANTED.** This is evidence assembly, not automatic acceptance or release approval.

Use a disposable Creator 3.8.8 project and matching Gizmos dependency. Keep the same environment for both performance builds and the candidate functional checks. Read the full preview SHA in PREVIEW_BUILD.txt. Set all 48 budgets before collecting evidence. See TRAIN_PERFORMANCE.md for NT01–NT16 (3–5 equal repeats per build) and TRAIN_ORIENTATION.md for detailed settings.

## Folder layout

    acceptance.json
    performance/
      manifest.json
      budgets.json
      baseline/NT01-...json
      candidate/NT01-...json
    observations/
      install.log
      console.log
      ... separate evidence per observation ...

From the unpacked extension:

    node docs/native-qa/review-native-train-acceptance.cjs init acceptance.json

Fill candidateBuild, operator, environment (same fields as performance manifest), manifest/policy paths and actual observation results. Do not use a generated reviewer or budget result as a substitute for raw evidence.

| ID | Candidate-build manual verification |
|---|---|
| install-and-import | Install flat preview, dependency and examples; scripts and Inspector import cleanly |
| clean-console | Inspect warnings/errors during functional and performance runs; note exceptions |
| independent-play-runs | Separate fresh Play runs, labels, clock and settings for all NT01–NT16 cases |
| fixture-and-environment | Confirm Creator/Gizmos versions, target, hardware, OS, scene, settings, identity host and no competing writers |
| legacy-and-disabled-modes | Compare default uniform spacing/tangent behavior; disable optional modes and check unchanged defaults; unsupported traffic/dynamic combinations reject |
| bogie-hierarchy-and-wheelbase | Actual direct child pivots, world transforms, orientation/chord midpoint, rigid wheelbase and body/child update order |
| spacing-offsets-and-reorder | Mixed lengths, spans, spacing, asymmetric anchors, identity-based overrides; verify reordering and inactive settings |
| open-end-reversed-join-loop | Open clamps, reversed leg, loop seam, nominal free seam budget; inspect mesh clearance separately |
| dynamic-slack-and-propagation | Shared and propagated biases, ramp/brake/cruise, actual gap bounds, seek/reorder reset |
| endpoint-braking-and-controls | Short and long route, stop-short Speed=0, pause/resume, restart, changed braking settings, endpoint arrival |
| invalid-settings-and-rollback | Duplicate/foreign/invalid overrides, infeasible span/gap/braking, compare last committed body/pivot pose and motion after failure; use test-only fault injection if possible |
| serialization-and-cleanup | Save/reopen authored settings, disable/destroy/cancel and stop Play; verify temporary fixture removed after deferred cleanup |

Use NOT RUN, PASS, FAIL or BLOCKED. PASS/FAIL require nonempty notes and at least one separate evidence file; BLOCKED requires a reason; NOT RUN must be empty. Capture original logs, notes or screenshots per ID, record test actions and actual observed outcomes. Do not claim PASS from CI or reuse benchmark reports as independent observation files. If a failure-injection path cannot be observed safely, mark BLOCKED and explain. No gameplay assets need be modified.

    node docs/native-qa/review-native-train-acceptance.cjs review acceptance.json acceptance-result.json

Exit 0: REPORTED_READY_FOR_MANUAL_REVIEW, not certification.
Exit 1: INCOMPLETE_OR_INCONSISTENT (missing/failed evidence, mismatch or budget).
Exit 2: malformed input or I/O error.

The pack re-runs the raw report reviewer and budget gate, checks candidate SHA and full reported environment, retains evidence digests and rejects traversal, symlinks, reused paths and duplicate bytes. Output is exclusive-create. Direct JSON 256 KiB/file, observations 16 MiB/file, direct pack 64 MiB aggregate; raw performance reviewer retains its separate 64 MiB limit. A manual reviewer must inspect actual contents, verify independent runs and confirm the Creator-specific observations. Tool cannot certify native execution or approve a release; traffic integration is outside the coupled-mode scope.
