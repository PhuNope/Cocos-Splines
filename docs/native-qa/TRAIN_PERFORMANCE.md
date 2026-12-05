# Native train performance evidence — NOT CERTIFIED

Run the installed Performance/TrainBenchmarkSetup.md fixture in Creator. Use NT01–NT04 geometric loop, NT05–NT08 shared dynamic loop, NT09–NT12 propagated dynamic loop, NT13–NT16 propagated endpoint; each group is 1, 4, 8, 16 cars in that order. Each build needs 3–5 equal independent repeats per case (at least 96 reports total across two builds). Use unique Run Label per case/build and full SHA. Keep Creator/Gizmos, target, device, scene, power mode, FPS cap, settings, warmup and clock identical.

From the unpacked extension:
```sh
node docs/native-qa/review-native-train.cjs init manifest.json
node docs/native-qa/review-native-train.cjs review manifest.json result.json
```
Fill both groups' build/environment and relative report paths. Raw JSON or exactly one probe Console line per file. Paths cannot traverse directories or be symlinks; files limited to 256 KiB and aggregate 64 MiB. Output is exclusive-create (no overwrite). Exit 0 reported comparable, 1 blocked/incompatible, 2 invalid input/output.

Reviewer independently integrates absolute-time speed and cascade command response for the fixed fixture, checks raw tick order, arc bounds, measured gaps (.6–1.4 plus .0002 native tolerance), wheelbase (2 plus .0002), seam or endpoint braking, recomputes summaries, compares reported offset/gap/wheelbase traces within .002 world units. Reports hashes, blockers and per-case medians/ranges of cold seek, mean/P50/P95/P99/max tick time. No ratios emitted unless complete comparable matrix; ratio baseline/candidate. The probe's reciprocal timing field is not scene FPS. Environment is operator-reported, hashes/labels do not attest independent native execution, no raw world transforms, GPU, physics or memory evidence. No performance budget or release approval. Creator execution NOT RUN in CI.

## Performance budget gate (5.1c9f7)

```sh
node docs/native-qa/gate-native-train.cjs init budgets.json
node docs/native-qa/gate-native-train.cjs check manifest.json budgets.json budget-result.json
```

Fill all 48 selectors (NT01–NT16 × coldSeekMs/p95Ms/p99Ms) before evaluation. Each requires nonnegative `maxIncreaseAbsoluteMs` and `maxIncreasePercent`; optional nonnegative `maxCandidateMedianMs` is an extra cap. Null placeholders deliberately reject. Allowed regression is max(absolute, baseline median × percent/100); the candidate-minus-baseline median must not exceed it and must satisfy the optional cap. Cold seek is one measurement per repeat; tail medians are medians of per-run nearest-rank statistics, not pooled samples. No average across cases, no outlier removal. The gate re-reads the raw files via reviewer, requires full comparable matrix and performance.now (Date.now is observation-only), includes policy/manifest SHA256 and evidence digests. Exit 0 WITHIN_REPORTED_BUDGET, 1 OVER_BUDGET or NOT_COMPARABLE, 2 invalid input/output. Exclusive output creation. Thresholds are operator choices, not native measured defaults or release approval. Actual Creator evidence NOT RUN.

## Combined native acceptance pack
See [TRAIN_ACCEPTANCE.md](TRAIN_ACCEPTANCE.md). Re-run the raw performance matrix and budget policy together with independent functional observations; all outcomes remain operator-reported and require manual review.
