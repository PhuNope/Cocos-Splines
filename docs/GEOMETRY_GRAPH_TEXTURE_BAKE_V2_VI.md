# Geometry Graph Texture Baking — CPU foundation (V2)

Phase 4.3g2b2b2b2c2b2n1.

`SplineGeometryTextureBake.js` is an Editor-side, data-only module. Pass one detached RoadGeometry from snapshotGeometryForBake().outputs[n].geometry to bakeGeometryTexture(geometry, options). Resolution: 64/128/256/512/1024/2048 square. Mode materialId uses explicit opaque RGBA8 palette (four material slots, defaults provided); localNormal interpolates renderer-local mesh normals and encodes normalized XYZ to RGB. This is **not** a tangent-space normal map and is not material albedo or PBR baking.

Returns width, height, RGBA8 Uint8Array pixels, Uint8Array coverage and report. Row 0 corresponds to UV v=1; uncovered pixels are transparent black. Pixel-center samples use half-open shared edges; sampled overlaps fail instead of overwriting. Degenerate UV triangles, nonfinite streams, out-of-atlas UVs, invalid material slots, empty output and excessive bounding-box work fail. Tiny islands may have zero sampled pixels; report.emptyTriangles exposes them. Overlap detection is resolution-dependent, not an exact geometric intersection test.

Use packed Profile UV0 atlas (prefer pixel gutters at the target resolution). Unwrapped tiled UVs are rejected if outside [0,1]. Multiple graph outputs must be baked separately, since each may have its own atlas. No supersampling, material asset reads, GPU shaders or Inspector action yet. No scene/asset changes. See the gutter/PNG phase below. Native Creator 3.8.8 validation NOT RUN.

## Gutter dilation and PNG encoding (Phase 4.3g2b2b2b2c2b2n2)

Call `dilateTextureGutter(raster,4)` with the raw raster. Supports 0–32 pixel Manhattan-distance padding, deterministic row-major seed tie breaks, four-neighbor propagation, no wrap at image edges. Covered pixels remain byte-identical; new pixels copy the nearest seed without blending, and the original coverage mask is retained. The separate padding mask holds distance (0 for original/unfilled texels). Reports distinguish original covered, padded and still-transparent pixels. No repeated dilation of already padded rasters. For adjacent islands, ties choose one seed; this is not island-aware mipmap generation. Use adequate atlas separation, typically at least twice the requested gutter. Each texel enters the bounded queue at most once.

`SplineGeometryTexturePng.js` exports `encodeBakedTexturePng(raster)`, returning a Node Buffer (RGBA8 PNG, lossless deflate, validated dimensions, CRC32, no external dependencies). Preserves top-origin row order and alpha. No sRGB/gamma metadata; select correct color/data import settings. Determinism within the same Node/zlib environment. Does not write files or change materials. Native file export/asset import and actual PBR remain pending.

## Bake Texture Inspector (Phase 4.3g2b2b2b2c2b2n3a)

Select a single Geometry Graph Renderer. Pack Profile UV0 in [0,1], then choose an active output, diagnostic mode, resolution and gutter in Bake Texture. Confirm a NEW PNG inside Project/assets. The Inspector supports only outputs currently rendered (all rendered outputs are selectable in Render All Outputs mode), and blocks unsaved shared/profile drafts. Main rechecks selection/project across dialogs and evaluation, shares the Mesh Bake lock, then builds one isolated output from the read-only geometry snapshot. Exclusive write rejects existing files, orphan .meta, symlink directories and external paths; a failed partial write is removed. AssetDB refresh failure returns created=true/refreshPending=true, so do not repeat to the same path. The action never assigns materials, changes Scene properties or creates a Scene Undo entry. Local Normal is diagnostic, not a tangent-space normal map. Native save/import acceptance NOT RUN.
