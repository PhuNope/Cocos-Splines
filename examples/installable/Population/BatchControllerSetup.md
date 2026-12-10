# Runtime Population Batch setup (Creator 3.8.8)

1. Create a straight open spline of length 10 and three separate Object Controller nodes A, B, C in the same scene. Assign the spline and a visible prefab to each. Set Count A=2, B=6, C=6; include endpoints, no jitter. Disable Spawn On Start and Rebuild On Change on all three before Play.
2. Set occupancy priorities A=0, B=1, C=2 and Shared Occupancy Radius A=1, B=.5, C=.5. Enable Avoid Peer Population on B and C. B peers=[A], clearance=.5; C peers=[A,B], clearance=0. A has no peer avoidance.
3. Add SplinePopulationBatchController to a separate active node. Drag C, B, A component references into Controllers (in that order). Enable Run On Start. Play. Expected: A places at 0/10, B at 4/6, C at 2/8 along the spline, using original candidate indexes. The batch runs once at start(), after all onEnable callbacks.
4. From a runtime script with a reference to the batch, call batch.runBatch(); inspect batch.state, batch.lastError, batch.lastReport. A complete run has completed entries A,B,C and counts 2,2,2. Reports are detached containers, not ownership handles.
5. Test invalid duplicate references, wrong priority, missing external peer root, and disabled member. Preflight fails without starting any controller. For an execution failure in B, A remains committed, C is skipped; B's own rollback behavior depends on its placement path. Do not assume global rollback.
6. Disable or remove the batch component during Play: member populations remain owned by their Object Controllers. Re-enable does not schedule a second start. Manual runBatch is explicit. Save/reopen to check serialized references and Run On Start.

No authored scene is included. Native acceptance remains NOT RUN; record Creator version, build SHA, screenshots and console output. Not an Editor Undo action.

Before Play, or from a runtime script, call `batch.previewBatch()` to inspect ordered controller rows, internal/external peers, external occupant count and startup flags. This read-only preflight does not predict accepted placement counts or spawn anything. Invalid configuration throws without replacing the last execution report. Automatic startup failures are available through lastError; no runtime warning is emitted.

Call `batch.previewBatchPlacement()` for the simulated counts A=2, B=2, C=2 (14 candidates, 8 rejected). Compare accepted indexes and peer rejection totals with Play results. The preview uses planned internal centers, never the old generated children. It does not simulate prefab lifecycle effects or changing Physics targets and does not modify the Scene.

Select the Batch Controller Node in the Editor and click **Analyze Batch** for a static-input simulation without spawning. Check Total 14 / Accepted 6 / Rejected 8, then compare Play results. Try an invalid peer, switch selection while analyzing, and verify that no generated objects or Undo entries are created by analysis.

Editor ownership staging is now an internal API; Analyze Batch is still read-only. The native Respawn Batch action now requests a Scene snapshot; native Undo/Redo acceptance remains pending. Editor transaction creates an empty generated root for a fresh empty publisher, unlike legacy ordinary non-pooled runtime spawning.

Use Respawn Batch… in Edit mode to replace the generated populations after confirming. A successful action requests one Scene snapshot. If the snapshot fails, the population may already be committed; inspect the Scene/history before retrying. Test Undo, Redo and Save/Reopen using the native QA protocol. Analyze Batch remains read-only.

Optional: enable Publish Prefab Footprints on A and use supported mesh/collider prefab variants with different size or scale. Respawn and compare Analyze Batch with actual peer avoidance. Reorder generated children and verify radii follow Node identity. Save/reopen and test Undo/Redo; native acceptance pending. Respawn after modifying geometry or scale; published radii are planned conservative spheres, not live collider bounds.

Graph consumer option: switch B to Population Graph and insert Shared Occupancy after Count, before Weighted Prefab. Set count 6, clearance .5, footprintRadius .5; keep A as its explicit lower-priority peer. Analyze Batch should show B retaining original indexes 2 and 3 under the recipe's manual radius settings. The ordinary Avoid Peer Population toggle is not required in graph mode. Native acceptance pending.

Enable Auto Footprint in the graph Shared Occupancy node to use the downstream Weighted Prefab choice, upstream graph scale and parent stretch. Move all Scale/Offset/Surface nodes before this automatic filter. The manual footprint radius is a minimum; supported readable prefab geometry is required for selectable slots. Native acceptance pending.

For graph consumers, Install Examples now provides SharedOccupancyPopulationGraph.json and AutoFootprintPopulationGraph.json. Follow SharedOccupancyGraphSetup.md for exact slot requirements and reference tests.

Analyze Batch also reports accepted original Prefab slot counts per member and Graph stage candidate counts for graph-mode members. These are from the same simulated placement, not standalone previews; slot indexes are local to each controller. Native NOT RUN.

After Analyze Batch, Select Batch Evidence JSON and copy to a local JSON file. Use the offline comparator described in docs/POPULATION_SHARED_OCCUPANCY_V2_VI.md to compare the same batch UUID across captures. This is static simulation evidence only, not native execution.
