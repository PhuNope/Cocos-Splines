# Normal Map Bake — persistent Edit Mode example (Creator 3.8.8)

Install Examples copies the graph, matched profiles and a real 64 × 64 opaque RGBA8 asymmetric linear normal PNG. No external downloads needed. This is a persistent Scene recipe, not a Play-only Gallery mode or pre-authored scene/material asset.

1. Open a saved 3D scene. Create an open straight spline along +Z, length 3 world units, identity scale. Add Geometry Graph Renderer with MeshRenderer, assign spline and NormalBakeGraph.json (Use Graph Asset + Graph Asset). Set Samples Per Curve = 8, Generate Tangents = true. Assign Profiles/NormalBakeSourceProfile.json to Profile Asset A.
2. Import Textures/NormalBakeAsymmetric.png as linear normal-data Texture2D, no compression, opaque alpha, no mipmaps, no anisotropy, nearest min/mag, Clamp U/V. Upper-left encodes +X, upper-right +Y, lower-left -X, lower-right -Y, all with positive Z and unequal slopes. Do not flip green or apply sRGB decoding.
3. Create three opaque builtin-standard materials with identical neutral albedo, roughness and metallic. Enable USE_NORMAL_MAP for A/B, assign the sample map, UV0, tiling 1,1, offset 0,0. Set Normal Strength A = 0.5 and B = 2. Keep C unmapped. Assign Material/Material B/Material C (outer wall/start cap/end cap).
4. Rebuild and save reference renderer. Duplicate renderer with identical orientation and scale (same spline or translated identical copy for side-by-side). Assign Profiles/NormalBakeAtlasProfile.json to duplicate only. Identical geometry, independently packed triangle UV islands. Rotation enabled; not all islands necessarily rotate.
5. In Edit Mode select packed renderer. Texture Bake → Normal Map (Experimental), output=output, resolution=1024, gutter=4. Save NEW PNG in assets. Expected report: indexed-vertex, linear, 2 textured slots, 1 constant slot, 8192 referenced source pixels (same PNG decoded once). Covered/padded/transparent counts depend on packing. No automatic material assignment.
6. Import baked PNG as linear normal data and create new destination materials for all three slots using it, UV0, tiling 1,1, offset 0,0 and Normal Strength = 1. Preserve original materials. Rebuild packed renderer. Compare corresponding geometric points under several directional light angles with fixed camera/exposure. Inspect wall and both caps separately; neutral end cap should not acquire a bump. Transparent unused texels are expected; sample only covered/padded islands.

## Variations

- Repeat with A/B strengths 0/5, .25/1, then 1/1; bake separate filenames. Strength 0 on this positive-Z PNG should produce neutral direction.
- Try Repeat U/Clamp V, nonzero offset and negative U tiling; compare points. Negative tiling affects lookup, not tangent basis. Test mirrored UV geometry separately with TN03.
- Disable Generate Tangents, try UV1, strength outside 0–5, compressed/mip-filtered maps, unsupported material and existing destination. Expect clear rejection without overwrite.
- Save/reopen, prefab instance, Undo, GLB import and runtime chunks: record exact preview SHA, settings, report, PNG and before/after screenshots.

See extension docs/native-qa/README.md NB01–NB08. Native QA NOT RUN. CPU orthonormal indexed tangent contract is not a certification of GPU TBN parity or importer conventions. Reinstall preserves existing user files and .meta UUIDs.
