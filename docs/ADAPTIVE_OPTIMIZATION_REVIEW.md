# Adaptive Resample optimization review — Phase 2.25d5c4

## Decision

Code-only optimization is complete for this roadmap slice. Keep `cacheAdmission: 'adaptive'` as the default. `eager`, `overlap`, and `stableSpans` remain available to Core callers; overlap and stableSpans are experimental, not Inspector settings. No universal speedup, measured heap reduction, or native acceptance is claimed. Do not use timing as a CI correctness gate.

## Reproducible evidence

- Commit 990681c8445fd514fddbb47cc78b5db47608bf5a: shared ordered outward interval blossom restriction; dedicated profile 48291424203 reported 1.264x ordinary and 3.684x stationary median speedups.
- Commit 6bc27d5adbe3d7b44048f050b63c6dd31478d51a: packed arc cache; full CI 48292329591 and profile 48292329691 PASS. 512-knot microprofiles 1.472x / 1.702x / 3.265x; 128-knot admission and mixed cases slower.
- Commit 61f6350ac436b0db6c527b47798b7b5c8f228be6: full CI 48360283729 and dedicated profile 48360283686 PASS. 16 workloads, 8 configurations, three measured independent rounds per configuration after warmup.

Run `npm run profile:adaptive` from repository root; outputs are builds/adaptive-profile-v2.json and .md. Review raw paired timings, CPU/run metadata and work counts. Same-run comparisons only; do not compare absolute milliseconds across runner hardware as though controlled.

## Selected observed medians (ms)

| Workload | Adaptive | Overlap | Stable spans |
|---|---:|---:|---:|
| Dense lobe 128 | 108.709 | 92.928 | 93.620 |
| Dense lobe 256 | 215.285 | 188.918 | 187.180 |
| Curved lobe | 1.310 | 1.336 | 2.331 |
| Repeated lobes 25 knots | 26.573 | 28.143 | 55.127 |
| Repeated lobes 97 knots | 111.687 | 111.009 | 218.925 |

| Repeated lobe workload | Adaptive proof nodes computed | Stable proof nodes computed | Adaptive retained arc pieces | Stable retained arc pieces |
|---|---:|---:|---:|---:|
| 25 knots | 994 | 2376 | 2112 | 1344 |
| 97 knots | 4117 | 9706 | 8512 | 5440 |

Stable spans has less retention but misses reusable results on changed spans, including spans that return after rejected merge trials. Candidate-level overlap avoids admission on whole-path changes but can also miss older reuse. Adaptive gives the stronger observed high-reuse tradeoff. Native Creator performance, actual heap, editor responsiveness and serialized readback acceptance remain NOT RUN. No promotion based on descriptive timing alone.

## Correctness

Cache variants must return identical geometry, proof, witness, logical work and error estimates (excluding cache telemetry). Preserve stationary source/target coverage, capacity, world-affine metric, source immutability and bounded proof work. The interval proof is paired-parametric, not exact Hausdorff distance. The 5% paired timing margin is descriptive. Report summaries validate the paired observation against the raw timings and list work increases and retention decreases separately.

## Next independent slice

Review roll-aware downstream resampling: existing protected adaptive roll path rules remain in force until a separately tested path can preserve angular detail. Native acceptance is a separate gate, not closed by headless evidence.
