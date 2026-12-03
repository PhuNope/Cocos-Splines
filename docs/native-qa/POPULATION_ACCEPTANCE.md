# Population native acceptance evidence pack

Status: **NOT RUN / NOT_CERTIFIED**. This is an evidence assembly protocol, not an automatic release approval.

## Folder layout

    acceptance.json
    performance/
      manifest.json
      budgets.json
      baseline/NP01-...json
      candidate/NP01-...json
    placement/
      manifest.json
      captures/...
    observations/
      install.log
      console.log
      repeated-runs.md
      fixture.md
      preview.png
      physics-pool.log
      cleanup.log

Keep the same imported test prefab, same project and comparable machine/settings between the two builds. Use actual distinct build SHAs, not version strings. Define tolerances before measurement. Performance NP01–NP20 requires at least three separate fresh Play runs per case/build and at least 30 samples per mode. Functional PD01–PD10 must use the candidate build and its own diagnostic scene. See POPULATION_PERFORMANCE.md and POPULATION_QA_REVIEW.md.

Create acceptance.json with:
    node docs/native-qa/review-population-acceptance.cjs init acceptance.json

Fill candidateBuild, operator, relative paths to both manifests and budget policy, and observations. The operator records actual results only. Preserve original raw files. Do not use a generated budget result as a substitute for raw evidence.

| Observation ID | Manual verification |
|---|---|
| install-and-import | Matching build and dependencies, install examples, prefab and scripts import without errors |
| clean-console | No unexpected warnings/errors during measurement; record any exceptions |
| independent-play-runs | Fresh Play runs, labels and settings, no duplicated captures |
| fixture-content-and-environment | Prefab bytes/hash, Creator/Gizmos versions, backend, machine and target |
| preview-read-only | Preview leaves generated hierarchy and authored scene unchanged |
| physics-and-pool-observation | Confirm projected positions, rejected counts, pool reuse and expected ownership |
| cancel-and-cleanup | Cancel/disable/stop; verify fixture and pool nodes no longer remain after engine cleanup |

Use NOT RUN, PASS, FAIL or BLOCKED per observation. PASS/FAIL require notes and independent evidence. BLOCKED requires a reason. NOT RUN must remain empty. Logs, text notes and screenshots are accepted; file contents are not automatically interpreted. Do not reuse captures as independent evidence.

Run:
    node docs/native-qa/review-population-acceptance.cjs review acceptance.json acceptance-result.json

Exit 0 means REPORTED_READY_FOR_MANUAL_REVIEW, not certification. Exit 1 means incomplete/inconsistent or failed budget; exit 2 means malformed input or I/O failure. It re-runs both existing reviewers, compares candidate build and Creator/Gizmos/OS, preserves raw evidence hashes, rejects traversal/symlinks and prevents overwrite. Observation limit 16 MiB/file, 64 MiB for direct pack inputs; underlying reviewers retain their own limits. Manual reviewer must still inspect observation contents, verify independent runs, assess any failures and approve release separately. No native acceptance or release granted by the tool.
