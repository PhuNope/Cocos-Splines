# Native PBR texture fixture (Creator 3.8.8)

Re-run Install Examples, create a disposable project/Scene and use **Extension → Cocos Splines → Create PBR LOD QA Fixture → Texture Reference**. Export to an empty existing folder inside assets. Repeat with Texture Alternate and a distinct filename/folder. Both use an XY strip, 8/4/2 triangles, a single material group and four 64×64 embedded opaque RGBA8 maps per LOD. No source renderer proof. Texture Alternate differs only in the top-left albedo quadrant's R value (192→193); the whole file/package digest changes. Do not overwrite the originals.

## CPU reference

Coordinates below refer to decoded PNG rows, top-origin. Sample at (16,16), (48,16), (16,48), (48,48) for TL/TR/BL/BR respectively. The encoder flips exported V and tangent W together. Normal RGB is normalized and Y is reflected for glTF; compare strict proof or direction, not unnormalized input RGB. All alphas are 255.

| Channel | TL | TR | BL | BR |
|---|---|---|---|---|
| Albedo (sRGB) | 192,80,40 | 50,160,80 | 40,80,200 | 220,185,75 |
| ORM (linear R=AO, G=roughness, B=metallic) | 64,32,224 | 160,224,32 | 224,96,160 | 96,176,96 |
| Emissive (sRGB) | 180,20,10 | 10,120,30 | 20,40,160 | 0,0,0 |
| Normal (linear, expected direction after glTF conversion) | +X,-Y,+Z | ~0,-Y,+Z | -X,~0,+Z | ~0,+Y,+Z |

1. Import Reference GLBs, enable CPU mesh data access if available. Run Validate PBR LOD Package using Material References and Pixels + Sampler. Record exact Console stage, texture names/UUIDs, byte layout, pixel format, dimensions, mip count and native sampler availability. Unsupported data is BLOCKED for positive strict cases, never inferred as a match.
2. Verify actual glTF bindings: baseColor/albedo, normal, metallicRoughness + occlusion share ORM, emissive; linear clamp, no mip in the GLB. Check actual native material properties, color space/import conversions and sampler independently. The strict CPU hash is not a shader/color-space proof.
3. Create at Scene Origin using the highest supported verification tier. Look from +Z toward the strip (use a separate camera and directional light). Compare against an external glTF viewer with controlled lighting; inspect each channel, normal response under varying light, AO/roughness/metallic behavior and emissive with low light. Record screenshots, lighting/exposure and camera settings; do not expect equal rendered RGB across engines. Verify each LOD and save/reopen.
4. Selecting Texture Alternate as the original package for Reference must fail recorded identity. For a same-UUID mutation test, use a disposable copy/project and alter only the imported albedo content if the native importer permits it while preserving the original GLB and UUID. Strict Pixels + Sampler must fail if CPU bytes differ; otherwise record BLOCKED and actual importer behavior. Alternate package is NOT itself evidence of same-UUID mutation.
5. Run the QA toolkit using the existing pixels-sampler/LX01–LX05, material-references/LM01–LM04 and tangent-winding/LF01–LF05 cases as applicable. Record original build SHA, Creator/Gizmos versions and raw evidence. NormalBakeSetup.md and AdvancedPbrLodSetup.md remain required for advanced source-renderer and multi-output tests.

Offline tests check the actual embedded PNG quadrants, strict proof identity and changed albedo hash. Native importer, GPU parity, color space and sampler acceptance are NOT RUN.

After creating the reference group (Counts Only is allowed), select its root and run **Inspect PBR LOD Textures**. Copy the Console JSON prefixed [CocosSplinesNativeLodTextures]. Read CPU byte representation, formats, dimensions, sampler and mipmaps; compare quadrant samples only for supported RGBA8 views. This is diagnostic readiness, not strict content match or GPU color-space verification. Keep the original strict Validate report as separate evidence.

Save the inspection JSON and use `node docs/native-qa/compare-lod-textures.cjs inspection.json /absolute/path/TextureReference_LOD0.glb /absolute/path/assets`. The comparison identifies exact whole-image flip or 180-degree matches as differences, never successful strict proof. It compares reported texture bindings and bytes, not visual rendering.

For a positive texture match case, copy the raw inspection report and all three original GLBs into the QA evidence folder. List all four files in evidence and add textureEvidence with inspection and lod0 relative paths, as described in docs/native-qa/README.md. Review recomputes the comparison using the hashed evidence bytes. Expected-negative cases require separate human observations.
