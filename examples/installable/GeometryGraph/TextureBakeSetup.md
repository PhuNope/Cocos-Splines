# Mixed Albedo texture bake (Creator 3.8.8)

Install Examples provides MixedAlbedoGraph.json and Profiles/UVAdvancedAtlasProfile.json. This is a scene recipe, not a pre-authored scene or material asset.

1. Create a straight open spline (3 world units), add a Geometry Graph Renderer and assign the graph and Profile Asset A. Keep a low Samples Per Curve (e.g. 8) so individual triangle islands remain visible at 1024 px. Rebuild.
2. Create an opaque, noninterlaced 8-bit RGB/RGBA PNG with four unequal color quadrants: red upper left, green upper right, blue lower left, white lower right. Set Texture2D to uncompressed, no mip filtering, no anisotropy, matching nearest min/mag, Repeat U and Clamp V. Use this in an opaque builtin-unlit Material A, active Main Texture, no vertex color/alpha test; tiling 1,1 and offset 0,0.
3. Assign opaque builtin-unlit material B with constant yellow and C with constant cyan, no active texture. The material groups are local 0 (outer wall), 1 (start cap), 2 (end cap).
4. Bake Texture → Textured Albedo (Experimental), output=output, resolution=1024, gutter=4, save new PNG. Inspect PNG: all occupied wall islands contain samples from source texture; caps have distinct constant colors. Report: 1 textured slot, 2 constant slots; original materials unchanged.
5. Duplicate renderer/scene for comparison. Disable atlas/triangle flags on a copy of the profile to see original source material mapping. Compare the baked material (white tint, no UV transform, clamp, no mipmap) manually on the packed renderer. Use asymmetric source quadrant positions, not just symmetric checkerboards; orientation is not certified until native QA.
6. Replace Material A with a constant material and rebake to a NEW file (0 textured, 3 constant). Try unsupported mip filter or alpha test, and verify export fails before any file creation.

Run T01–T08 in extension docs/native-qa/README.md. Record preview SHA, source import settings, original and baked screenshots/PNG, and errors. Native acceptance NOT RUN. Re-running Install Examples adds missing files, never overwrites customized presets.
