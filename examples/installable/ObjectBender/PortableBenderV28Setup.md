# Portable Object Bender V28 — Creator 3.8.8

This is an Edit Mode authoring example, not a Play-mode gallery script. Install Examples copies a JSON template and these instructions without overwriting user-edited files. The template uses **placeholder asset UUIDs**, not bundled Mesh/Material assets.

## Setup

1. Open a disposable 3D Scene and create a Spline Container to expose its Inspector. Install Cocos-Gizmos and Cocos Splines first.
2. Import a saved static model (FBX/glTF or another supported Mesh asset) with one indexed submesh and Allow Data Access enabled. Choose a mesh elongated along local Z, approximately two units long; create a saved Material asset. Do not use an unsaved procedural mesh or material instance.
3. In the Spline Container Inspector, expand **Spline Authoring Group JSON (V1–V28)**. Paste the contents of PortableBenderV28.json into the JSON field.
4. Click Prepare / Check Asset Mapping. Replace the placeholder Mesh target UUID (11111111-1111-4111-8111-111111111128) with the actual Mesh or imported Mesh subasset UUID, not the FBX root UUID; replace Material target UUID (22222222-2222-4222-8222-222222222228) with the saved Material UUID. Recheck until both assets are OK.
5. Import Authoring Group JSON. The destination wrapper should contain one three-knot spline and its Bender child, with a nested Branch and three renderer nodes, including duplicate Part names. Preview starts disabled, so all three references should be the original Mesh. One renderer/node is intentionally inactive/disabled.
6. Select Bender Model; enable Preview In Editor and Apply Bend. Compare Keep Hierarchy and Sequential Meshes, adjust Axis as appropriate, and Restore. Restore must return the original shared Mesh and preserve local transforms and material. Optional: attach same-node Spline Noise Layers, add a layer, enable Use Noise Layers and rebuild.
7. Select the imported **Portable Bender Track** (source spline is the Bender's parent, not inside its model hierarchy). In the Inspector choose **V28 · Object Bender Hierarchy** and Export Authoring Group JSON. Check that the embedded hierarchy lists original asset UUIDs, not generated meshes. If child transforms were edited after capture, Restore and Apply before export. Export with preview disabled as a persistent-rest baseline.
8. Copy JSON and optional UUID mapping to a second project with the saved assets. To transfer source assets, first export an Asset Package Folder from the real exported JSON, verify/plan and install in the destination, then import its authoring JSON separately. Package coverage is partial; resolve dependency conflicts first.

## Native acceptance OB01–OB09 (NOT RUN)

| Case | Expected |
|---|---|
| OB01 | Install Examples adds both files and reinstall preserves edits; Inspector offers V28. |
| OB02 | Placeholder UUIDs are missing until mapped; wrong-type UUID blocks import before Scene writes. |
| OB03 | Successful import creates one wrapper, source spline, canonical nested hierarchy, three saved mesh bindings, correct local TRS and active/enabled flags; single undo snapshot. |
| OB04 | Preview off preserves rest meshes. Preview on generates one distinct owned mesh per supported renderer; Restore returns shared source and materials. |
| OB05 | With Noise Layers enabled, export/import preserves settings and typed layers; no generated mesh UUID in export. |
| OB06 | Export/import V28 from selected Track; re-export after import and compare normalized JSON, renderer order, geometry and materials. |
| OB07 | Save/reopen Scene and exercise Undo/Redo, prefab instance and preview lifecycle; verify references and no orphan generated meshes. |
| OB08 | Transfer saved assets through package or UUID mapping into a disposable second project; compare rendered output and source/meta hashes. |
| OB09 | Missing/wrong-type assets, unsupported child components, stale rest inventory or failed rebuild must reject rather than silently drop data; inspect wrapper cleanup. |

Record Creator version, platform, Console, source/target screenshots and geometry/asset comparison. Mock regression success does not certify native rendering, persistence or Undo/Redo. Do not claim pointwise geometry parity merely because UUID and JSON readback match.
