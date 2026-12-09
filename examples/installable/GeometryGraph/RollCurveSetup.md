# Geometry Graph Roll Curve — example setup

Install Examples from the extension menu. Open an empty 3D Scene, choose Create Example Gallery in Scene, select the Example enum and Play. Blue is the unrolled reference and orange is the rolled variant. No JsonAsset assignment is required.

| Gallery | Local Graph JSON | Input |
| --- | --- | --- |
| GeometryGraphBankingRoad | BankingRoadGraph.json | Open spline |
| GeometryGraphTwistedExtrude | TwistedExtrudeGraph.json | Open spline |
| GeometryGraphClosedLoopTwist | ClosedLoopTwistGraph.json | Closed spline |

For persistent editing, create a SplineContainer and dedicated MeshRenderer + SplineGeometryGraphRenderer, assign the spline, paste the matching JSON into Graph Json and set Samples Per Curve to 32. ClosedLoopTwist needs a closed spline with at least four distinct knots. Rebuild Graph, select Transform in Visual Graph and adjust the roll keys. Do not add scalar frameRoll/frameTwist alongside frameRollKeys. Use sufficient sampling for fast twists.

Native acceptance (RR01–RR06, NOT RUN):
- RR01: Gallery Play creates two independent meshes without errors; Stop removes temporary geometry.
- RR02: Banking Road tilts only the cross-section; compare centerlines.
- RR03: Twisted Extrude shows two full rotations, with open caps and continuous UV distance.
- RR04: Closed Loop Twist completes one turn with coincident seam rings; no end caps.
- RR05: In a persistent local graph, drag a key, Undo/Redo, save and reopen. An invalid closed endpoint difference must retain the prior good mesh.
- RR06: Reinstall preserves edited JSON and Gallery scripts, and existing .meta UUIDs.

This is procedural mesh banking, not a change to SplineAnimate orientation or Physics.
