# Roll LOD compatibility QA — Phase 4.5c5e2

## Automated headless evidence

Run the existing test `node -r ./tests/setup-gizmos.cjs tests/geometry-graph-roll-regression-v2.test.cjs` from the repository after npm ci/build. It compiles Core into a temporary directory and exercises seven installed compatibility presets at 65 and 257 original source rings, under identity, scaled/sheared and reflected world metrics (42 cases), plus two UV fallback cases. For each level compare fresh/warm results, retained position/UV tuples, exact material group indices, normalized normals/float32 exported positions and glTF V conversion. Check cache invalidation without source revision changes, invalid matrix rollback and full restoration. Atlas and triangle unwrap must preserve full streams. Output `ROLL LOD COMPATIBILITY MATRIX` is synthetic CPU evidence only; triangle counts are measured on these inputs, not performance or real project guarantees. The existing renderer mock suite additionally exercises profile revision changes, UV fallback, runtime LOD, collider binding and detached export snapshots.

## Native matrix (all NOT RUN)

Use the exact preview SHA in PREVIEW_BUILD.txt, Cocos Creator 3.8.8, installed Gizmos version, OS/device/GPU/physics backend. Install Examples and open each Gallery mode on an identity-transform Node. Record Console JSON, screenshots and notes separately; do not label a missing case PASS. Three fixed observers verify LOD levels, not dynamic transitions.

| ID | Case | Required manual evidence |
|---|---|---|
| RC01 | Mixed | Both branches visible, no broken join/materials; compare output counts and diagnostics. |
| RC02 | Authored | Retained original reference and stricter effective limits when reduction is effective; full bake retains authored LOD0. |
| RC03 | Linear | Morph transition, keys, sampled error report and no unexpected visual gaps. |
| RC04 | Smoothstep | Same as RC03 with eased morph; inspect transition curvature. |
| RC05 | Step | Both sides of discontinuity preserved; inspect normals/UV and winding. |
| RC06 | Concave | Nonconvex fallback; inspect shape and transition. |
| RC07 | Quad UV | Full retention at both reduced levels; inspect checker layout. |
| RC08 | Persistent renderer | Change profile revision, switch regular/quad/atlas/triangle UV, compare policies after rebuild; test Undo/Redo and save/reopen. |
| RC09 | World transforms | Persistent graph under nonuniform scale/shear and mirrored basis; inspect normals, culling and world UV. |
| RC10 | Bake/export | Full and explicit LOD exports, material groups, native reimport, UV orientation, compare full-resolution collision binding and actual contacts. |
| RC11 | Runtime/cleanup | Move observer through hold bands, switch LOD0↔2, cancel/disable/stop Play; verify ownership. |
| RC12 | Unsupported combinations | Authored reduction + keyed morph on same branch, multiple varying rolls or unsupported path ops remain full resolution; no silent geometry loss. |

For dynamic hysteresis/collider binding use the separate NativeRollLodProbe and RL01–RL10 evidence reviewer. RC cases supplement rather than replace it. Store raw logs, screenshots and export files under a build-specific folder. Native acceptance remains NOT RUN until an operator runs and reviews all relevant cases. No GPU timing, continuous error or native physics certification follows from CI.
