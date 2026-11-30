# Advanced PBR, chunks, LOD package and material history (Creator 3.8.8)

Install via Extensions → Cocos Splines → Install Examples. This Edit Mode example uses AdvancedPbrLodGraph.json plus the existing NormalBakeAtlasProfile.json and four asymmetric PBR source PNGs. It is not a pre-authored Scene or a Play-mode gallery. Create the saved Scene and material assets locally so UUIDs are project-owned.

## 1. Build the two-output reference

- In a new saved 3D Scene, create two straight open splines along local +Z, each 12 units long and with exactly two knots. For Spline A use endpoints (0,0,0) and (0,0,12); for Spline B use (4,0,0) and (4,0,12). Keep transforms at identity and use straight tangents. Both must have constant width and a consistent +Y up vector.
- Add SplineGeometryGraphRenderer and MeshRenderer to a separate identity-transform Node. Assign Spline and Spline B to the two independent containers. Use Graph Asset = AdvancedPbrLodGraph.json. Set Profile Asset A to Profiles/NormalBakeAtlasProfile.json, Samples Per Curve = 32, Generate Tangents on, Render All Outputs on, Output Order = outputRoad,outputPipe. Keep visual runtime LOD disabled and Imported Material binding disabled.
- Rebuild. Each output has 32 longitudinal segments, four profile edges, 256 wall triangles and four cap triangles (260 total). Both end caps share logical slot 1; wall uses 0. Expect 520 triangles and exactly four physical material groups. Check renderer report before proceeding.

## 2. Materials and texture setup

Follow PbrBakeSetup.md section 2 for import settings of all four existing source PNGs, and section 3 for materials A, B, C. Create an additional saved Material D with constant white albedo, Albedo Scale (0.8,0.2,0.1), normal/PBR/emissive maps disabled, AO=1, roughness=.2, metallic=.9, black emission, specular=.5. All four use opaque builtin-standard, UV0, no alpha test, vertex colors or anisotropy. Set explicit references:

| Physical field | Output / logical group | Material |
| --- | --- | --- |
| Material | outputRoad / 0 (wall) | A (mapped) |
| Material B | outputRoad / 1 (caps) | B (mapped normal/ORM) |
| Material C | outputPipe / 0 (wall) | C (constant) |
| Material D | outputPipe / 1 (caps) | D (constant) |

Rebuild and save. Output UV atlases are independent and overlap in normalized UV space by design; never merge them into a single atlas. The four-map source fixtures remain unchanged.

## 3. Chunked PBR and all-level package

Create an empty output folder inside Assets. Before assigning any baked material:
1. Texture Bake → GLB + All Rendered PBR Outputs, resolution 1024, gutter 4, PBR GLB LOD = LOD0, chunks Off, optimize Off. Export Full.glb.
2. Same settings, chunks 256, optimize On. Export Chunked.glb.
3. Same settings as step 2, PBR GLB LOD = All LODs (3 GLBs). Save Advanced_LOD0.glb. Expect Advanced_LOD0.glb, Advanced_LOD1.glb and Advanced_LOD2.glb; no PNG/MTL sidecars.
4. Compare reports: 520/264/136 triangles for the three levels on the exact straight two-knot fixture; LOD0 must split into at least four mesh chunks total, while LOD1/2 each fit one chunk per output. Each GLB has eight embedded PNGs and four material groups. Optimization is lossless; it need not remove vertices if the full attribute tuples differ. The package must fit the existing 24 MiB per-file and 48 MiB combined caps.
5. Check the full and chunked GLBs in a glTF viewer: matching surface and signed tangent basis, output-specific texture bindings. Different LODs intentionally have independently packed UVs/normal maps. Do not reuse LOD0 textures for other levels.

## 4. Native LODGroup

After Creator imports all three package files, choose Extensions → Cocos Splines → Create PBR LOD Group. Select Advanced_LOD0.glb, confirm. The new Scene root is at origin; it contains LOD0/1/2 children and a native LODGroup using 60%, 25%, 0% screen ratios. Inspect imported renderers and triangle counts. Disable the original comparison renderer temporarily to avoid overlapping rendering; do not delete it. Move a perspective camera and verify only the correct level is visible. Save/reopen, Undo/Redo the creation, compare with individual GLBs. Re-enable the source renderer when proceeding to material history.

## 5. Persistent material history

Keep the output order fixed. Select outputRoad and PBR Atlas + Assign Material, save Road_albedo.png and confirm assignment. Expect only Material A/B references to become the same baked .mtl. C/D must stay original. Select outputPipe, bake Pipe_albedo.png and confirm: only C/D change. Save Scene and reopen.
- Restore Original Materials for outputRoad; only A/B restore. Use Baked Materials; only A/B reapply.
- Restore both outputs; edit the spline geometry, rebuild, then try Use Baked Materials. Reapply must refuse the stale atlas; original references remain intact.
- Restore geometry from Undo or rebuild with original settings, test manual slot edit, deleted asset and reordered output rejection. Undo manual changes before continuing.
- Forget Material Record removes only the selected output's record and leaves all current references/files intact. Re-bake only from explicit original source materials.
- Test cancel at the second confirmation, existing filenames and missing sibling GLBs. No operation should overwrite source assets or existing .meta. The history is a serialized UUID string, not a dependency reference: retain source materials manually.

Native AP01–AP08 are NOT RUN. Record preview SHA, Creator version, import settings, export reports, GLBs, Scene, material UUIDs and screenshots. Offline fixture checks validate geometry, binding, package reader and transaction behavior; they do not certify Creator import, native LOD switching, persistence or Undo/Redo. No external assets are required.
