# Shared Occupancy Graph examples (Creator 3.8.8)

These are installed JsonAsset presets and a manual scene recipe, not pre-authored scenes.

## Fixed footprint: reproducible baseline

1. Make a straight, open spline of exactly 10 World units, with identity parent transforms. Set up two active Object Controllers A and B on separate Nodes, assigned to the same spline. Disable Spawn On Start and Rebuild On Change on both before Play. A uses ordinary Count=2, Include End Point, no random offset/scale or modifiers, priority 0, Shared Occupancy Radius=1 and Publish Prefab Footprints off.
2. B uses Population Graph with SharedOccupancyPopulationGraph.json assigned as Population Graph Asset and exactly one nonempty prefab slot. Set Occupancy Priority=1 and Occupancy Peer Nodes=[A's Node]. Leave ordinary Avoid Peer Population off. Node clearance=.5 and footprintRadius=.5.
3. Add a Spline Population Batch Controller on a separate active Node. Assign Controllers=[B,A]. Analyze Batch before spawning: 8 total, 4 accepted, 4 rejected. A indexes [0,1], B indexes [2,3] at distances 4 and 6; B peer rejection indexes [0,1,4,5]. Sphere contact counts as rejection.
4. Click Respawn Batch in Edit mode, confirm, and compare the generated positions. Inspect B's Analyze Placement after A exists. For runtime testing use a fresh unspawned copy of the scene and Run On Start or call runBatch explicitly.

## Automatic footprint: two prefab variants

Switch B to AutoFootprintPopulationGraph.json. Assign exactly two supported static prefabs in slot order (small, large). For a deterministic fixture use centered SphereCollider-only roots with authored local scale (1,1,1), no extra geometry/children, radii .5 and 1.5 respectively. The preset uses weighted selection [1,3], seed 55, uniform scale .8–1.2, seed 17, clearance .5, manual radius floor .25. Identity parent transforms are assumed for the reference fixture.

Compare B's diagnostics with the rule: distance to nearest A center > 1 + .5 + max(.25, selected prefab radius × graph scale). Use the actual candidate index, not the renumbered output. Change the downstream weights to [1,0], then [0,1], and compare. To edit parameters locally, clear Population Graph Asset and paste a copy of its JSON into Population Graph Json first; do not accidentally edit a shared asset.

Enable Publish Prefab Footprints on B only if it must publish its own inferred footprints to a third, lower-precedence consumer C (priority 2). Publication and automatic candidate filtering are independent. Change A's published/manual radius, reorder A's generated children, move/scale B's parent and rerun Analyze Batch. After geometry edits, explicitly Respawn publishers before testing consumers.

## Native acceptance

Follow the B01–B08 and G01–G09 cases in docs/native-qa/README.md in the extension. Record the preview SHA, scene, prefab dimensions, candidate indexes, actual transforms, and errors. All native cases remain NOT RUN. No automatic Scene discovery, live exact mesh collision, or guaranteed native Undo/Redo is implied.

Re-running Install Examples adds missing files without overwriting edited presets.
