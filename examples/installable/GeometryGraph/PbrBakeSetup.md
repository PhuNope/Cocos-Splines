# PBR Atlas / Creator Material / Embedded GLB — Edit Mode example (Creator 3.8.8)

Use Extensions → Cocos Splines → Install Examples. All files are copied to assets/CocosSplinesExamples/GeometryGraph. This persistent Edit Mode recipe reuses NormalBakeGraph.json and its paired profiles; no Play-mode gallery, pre-authored .scene, external texture downloads or fixed project UUIDs.

## 1. Build reference geometry
- Open a saved 3D scene; create an open straight spline along +Z, length 3 units, identity scale.
- Add Geometry Graph Renderer and MeshRenderer. Assign the spline, Use Graph Asset, NormalBakeGraph.json, Profile Asset A = Profiles/NormalBakeSourceProfile.json; Samples Per Curve = 8, Generate Tangents = true.
- The graph has outer wall (slot 0), start cap (slot 1), end cap (slot 2).
- Duplicate the renderer with the same orientation/scale and a translated identical spline for side-by-side comparison. Assign Profiles/NormalBakeAtlasProfile.json on the duplicate only. Save scene; do not bake the overlapping reference UVs.

## 2. Import source maps
Four 64 × 64 RGBA8 PNGs with opaque alpha and no gamma metadata are included:
- Textures/PbrBakeAlbedo.png: sRGB red/green/blue/yellow quadrant pattern.
- Textures/NormalBakeAsymmetric.png: linear asymmetric positive-Z tangent directions.
- Textures/PbrBakeOrm.png: linear AO/Roughness/Metallic quadrants, distinct values in each channel.
- Textures/PbrBakeEmissive.png: sRGB colored quadrants and black.

Use Texture2D subassets, uncompressed RGBA8, nearest min/mag, clamp U/V, no mip filtering/anisotropy, no alpha artifact correction. builtin-standard explicitly decodes albedo/emissive sRGB; do not apply an extra hardware sRGB conversion to those bytes or any gamma conversion to data maps. Confirm platform import settings.

## 3. Create three opaque builtin-standard source materials
All use technique 0, UV0, default ORM RGB mapping, tiling (1,1), offset (0,0), no alpha test, vertex color, anisotropy or separate AO map.

| Property | A (outer wall) | B (start cap) | C (end cap) |
| --- | --- | --- | --- |
| Albedo | White + PbrBakeAlbedo | Constant white | Constant white |
| Albedo Scale | (0.8,0.7,0.9) | (0.25,0.5,0.75) | (0.15,0.3,0.6) |
| Normal | NormalBakeAsymmetric | Same map | Disabled |
| Normal Strength | 0.5 | 2 | 1 |
| PBR Map | PbrBakeOrm | Same map | Disabled |
| Occlusion | 0.6 | 0.8 | 1 |
| Roughness | 0.7 | 0.4 | 0.9 |
| Metallic | 0.8 | 0.25 | 0.1 |
| Emissive Map | PbrBakeEmissive | Disabled | Disabled |
| Emissive | Ignored with map | Black | Black |
| Emissive Scale | (0.5,0.75,1) | (1,1,1) | (1,1,1) |
| Specular Intensity | 0.5 | 0.5 | 0.5 |

Assign Material, Material B, Material C on both renderers and rebuild. Enable maps explicitly. Keep reference and packed source materials unchanged until all exports are completed.

## 4. Export from the packed renderer
Select the duplicate in Edit Mode, Texture Bake output=output, resolution=1024, gutter=4. Use a new project Assets folder (create it before baking).
1. PBR Atlas Set: save Manual_albedo.png → four aligned PNGs.
2. PBR Atlas + Creator Material: save Creator_albedo.png → four PNGs and Creator.mtl after successful AssetDB import. If material generation is blocked, inspect the status; PNGs remain, do not overwrite.
3. PBR Atlas Set for glTF/GLB: save Gltf_albedo.png → four glTF-target PNGs.
4. GLB + Embedded PBR: save Embedded.glb → one binary model, no PNG/MTL sidecars.

Expected referenced source pixels: albedo 4096, normal 8192, ORM 8192, emissive 4096 (24576 total); shared decoded cache reads each distinct source image once. Albedo and emissive each have 1 mapped / 2 constant slots, normal and ORM each have 2 mapped / 1 constant slots. Reports must agree on covered, padded and transparent counts across channels for a given target.

## 5. Compare
- Inspect Creator.mtl references and factors: opaque builtin-standard, white color, unit albedo/emissive scales, AO/roughness/metallic/normal strength=1, specular=.5, UV0, tiling 1 offset 0. Verify its four texture import settings and UUIDs. Compare its maps with Manual output (same pixels).
- Only after exporting all four variants, duplicate packed renderer again or save a separate scene and manually assign Creator.mtl to all three slots. Rebuild. Compare corresponding wall and cap points against the reference under several light angles. Use identical camera/exposure. Baked normal must not be strengthened twice; the end cap is neutral.
- Open Embedded.glb in an external glTF 2.0 viewer and import into Creator. Compare glTF target PNGs with embedded images and inspect normals, emissive, AO, roughness, metallic. Material groups remain separate but share four textures. Different lighting/specular models can change appearance.
- Re-run after changing source tiling/offset or strength (new filenames). Test overwrite, missing maps, disabled tangents, invalid UV, cancel and save/reopen. Reinstall Examples must preserve edits and existing .meta UUIDs.

Native QA PB01–PB06 in docs/native-qa/README.md. Native tests NOT RUN; offline graph/atlas/GLB regression is not a substitute for Creator AssetDB or viewer validation. No automatic assignment or scene/material UUID dependency.
