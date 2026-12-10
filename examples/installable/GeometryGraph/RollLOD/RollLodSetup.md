# Roll-aware LOD Gallery — V2 preview

Install Examples, create an empty identity-transform Gallery Node (or use Create Example Gallery in Scene), select GeometryGraphLodBankingRoad (24), GeometryGraphLodTwistedExtrude (25) or GeometryGraphLodClosedLoop (26), and Play.

Each mode creates three separate translated splines with identical graph inputs and Samples Per Curve = 64. Blue = LOD0 (z=-6); green = LOD1 (z=0); orange = LOD2 (z=6). The viewing camera does not control LOD: separate observer Nodes above the first knot select distances 0, 25, 70 with thresholds 10/40. Runtime LOD is enabled and automatic rebuild disabled to keep the three previews stable. Moving the camera is safe; moving observers requires rebuild. Use an identity transform so World distance assumptions hold.

The console prefix [Cocos Splines Roll LOD Gallery] reports actual selected runtime levels and detached CPU output statistics; counts are not GPU readback. A successful log is not a visual, collision, performance or continuous error certificate. Targets do not guarantee ring reductions.

For persistent Edit Mode testing, use the corresponding RollLodBankingRoad.json, RollLodTwistedExtrude.json, RollLodClosedLoop.json as Graph Asset on your own renderer (closed spline for Closed Loop). Set Samples Per Curve = 64 and run Analyze Roll LOD. Assign an observer and enable Runtime LOD and Rebuild On Change for live switching in Play. Ordinary Bake Mesh and collision stay full resolution.

Manual checks (Creator 3.8.8, all NOT RUN): verify levels in console and hierarchy; compare banking direction, strong twist, UV continuity, caps and closed seam; verify camera movement does not change fixed levels; stop Play and confirm temporary nodes disappear. For live switching use the persistent renderer workflow above. Record commit/build, screenshots and logs; no native acceptance inferred from headless tests.

For the dedicated dynamic hysteresis and collider QA fixture, see NativeRollLodQA.md. It runs separately from the fixed comparison Gallery.
