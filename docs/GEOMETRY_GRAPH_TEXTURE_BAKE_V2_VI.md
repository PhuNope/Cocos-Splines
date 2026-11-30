# Geometry Graph Texture Baking — CPU foundation (V2)

Phase 4.3g2b2b2b2c2b2n1.

`SplineGeometryTextureBake.js` is an Editor-side, data-only module. Pass one detached RoadGeometry from snapshotGeometryForBake().outputs[n].geometry to bakeGeometryTexture(geometry, options). Resolution: 64/128/256/512/1024/2048 square. Mode materialId uses explicit opaque RGBA8 palette (four material slots, defaults provided); localNormal interpolates renderer-local mesh normals and encodes normalized XYZ to RGB. This is **not** a tangent-space normal map and is not material albedo or PBR baking.

Returns width, height, RGBA8 Uint8Array pixels, Uint8Array coverage and report. Row 0 corresponds to UV v=1; uncovered pixels are transparent black. Pixel-center samples use half-open shared edges; sampled overlaps fail instead of overwriting. Degenerate UV triangles, nonfinite streams, out-of-atlas UVs, invalid material slots, empty output and excessive bounding-box work fail. Tiny islands may have zero sampled pixels; report.emptyTriangles exposes them. Overlap detection is resolution-dependent, not an exact geometric intersection test.

Use packed Profile UV0 atlas (prefer pixel gutters at the target resolution). Unwrapped tiled UVs are rejected if outside [0,1]. Multiple graph outputs must be baked separately, since each may have its own atlas. No dilation, supersampling, PNG file export, material asset reads, GPU shaders, or Inspector action yet. No scene/asset changes. Next: bounded gutter dilation and deterministic PNG encoder, then native Save/Inspector bridge and actual material channels. Native Creator 3.8.8 validation NOT RUN.
