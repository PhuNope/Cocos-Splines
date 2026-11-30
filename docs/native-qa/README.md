# Native profiling comparison (offline)

This tool compares existing C1 reports; it does not start Creator, measure native performance, or certify acceptance.

1. Copy `comparison-template.json` to a working folder outside the extension. Replace both SHA fields with the full commit IDs from PREVIEW_BUILD.txt and fill every environment field with actual values. Run Label inside the C1 report is informational; the operator must verify build identity and environment for each file.
2. Save at least three independent fresh Play reports per build (JSON only or one Console line containing [CocosSplinesNativeQA]). Keep all runs, including failures. Use one manifest per exact workload (100 vs 1000, feature toggles and different targets require separate comparisons). Paths resolve relative to the manifest.
3. From the extension directory with Node.js 18+ installed, run:

    node docs/native-qa/compare-native-profiles.cjs /path/to/comparison.json > result.json

Exit 0: comparable; 1: malformed/missing input; 2: valid but not comparable. On 2 the output retains all summary data and explains blockers; delta is null. A comparable result is not a PASS or a speedup guarantee. Review run min/max spread, P95/P99, FPS, work per frame and actual visual correctness. Positive delta means increase; zero baseline yields null percentage. No outlier removal. Percentiles are medians of per-run nearest-rank summaries, not percentiles pooled from raw frames.

For isolated fixtures, all expected followers must still play without blocking or nonfinite progress; global occupancies must match the enabled features and return to zero. Other scene owners invalidate an isolated fixture comparison. Passive scene comparisons cannot certify follower correctness; global counters include all scene owners. Counter resets with null work block comparison. Matching metadata is a manual assertion, not cryptographic attestation. Do not reuse or omit runs; tool cannot prove independent execution.

## Acceptance record

Use one record per build + Creator version + target/device. Copy the table below to the test report and replace NOT RUN only after real evidence. Attach log/report filenames and reproduction steps for failures.

| ID | Status | Evidence / reproduction |
| --- | --- | --- |
| N01 | NOT RUN | |
| N02 | NOT RUN | |
| N03 | NOT RUN | |
| N04 | NOT RUN | |
| N05 | NOT RUN | |
| N06 | NOT RUN | |
| N07 | NOT RUN | |
| N08 | NOT RUN | |
| N09 | NOT RUN | |
| N10 | NOT RUN | |

See examples/installable/Performance/NATIVE_QA.md for criteria. Neither the comparator nor CI creates a tag or release.
