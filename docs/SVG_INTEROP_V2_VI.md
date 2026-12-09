# SVG Import / Export — Cocos Splines V2 (preview)

## Import bằng Inspector

1. Chọn một **SplineContainer** trong Hierarchy, mở Inspector mục **SVG Path · Import / Export (2D)**.
2. Dán toàn bộ chuỗi `<svg>...<path d="..."/>...</svg>` hoặc chỉ chuỗi `d` của một SVG path.
3. Chọn **Units per SVG pixel**: ví dụ 1 tương ứng 1 đơn vị local, 0.01 tương ứng 1 cm nếu scene dùng mét.
4. Nhấn **Import SVG as new XY2D Spline**. Extension tạo **SplineContainer mới cùng cấp**, không ghi đè spline đang chọn.

SVG dùng trục Y dương xuống dưới; importer đảo dấu Y sang trục Y dương lên của Cocos XY2D. Z local luôn là 0. Các đoạn được chuẩn hóa về cubic Bézier và Knot **Broken** (tangent parent-local, không phụ thuộc Knot rotation). Lệnh Z đóng đường cong, kể cả khi cần thêm đoạn thẳng từ điểm cuối về điểm đầu.

## Export

Chọn spline XY2D hoặc XZ2D, nhấn **Export selected spline to SVG text**. Kết quả nằm trong textarea và được chọn sẵn để sao chép. Không tự động ghi file, không sửa Prefab, không tạo Snapshot. Export dùng `getNaturalResolvedKnots()` nên nhận đúng tangent đã được resolve từ AutoSmooth/Linear/Mirrored/Continuous/Broken, và không phụ thuộc thuộc tính `reversed` để thay đổi thứ tự Knot.

Toạ độ export là **container-local**, không bao gồm translate/rotate/scale của Node cha. XY2D ánh xạ X/Y; XZ2D ánh xạ X/Z, đều đổi dấu trục vertical của SVG. Dữ liệu SVG tạo ra được làm tròn 9 chữ số thập phân, đủ cho đa số kiểm tra hình học nhưng không phải phép lưu dữ liệu bit-exact. Mặc định dùng Units per SVG pixel = 1 khi import lại kết quả export.

## Giới hạn và an toàn

- Chỉ một đường `<path>` hoặc chuỗi path `d`: M/m, L/l, H/h, V/v, C/c, S/s, Q/q, T/t, A/a, Z/z.
- A/a: ellipse xoay, large-arc/sweep flags, relative/repeated arguments và compact flags; hiệu chỉnh bán kính nhỏ theo SVG, zero radius → line, cùng endpoint → bỏ arc. Chia arc thành cubic Bézier tối đa 45°/đoạn, giữ endpoint và tiếp tuyến; không phải ellipse chính xác hay certified error bound. Negative radii/flags sai hoặc hình học vượt giới hạn bị từ chối.
- Import một spline vẫn chỉ nhận một path. **Import SVG Paths as Group** nhận tối đa 32 path trong svg/g lồng nhau (16 cấp), tối đa 256 Knot và 256 cubic segments tổng cộng. Mỗi path giữ nguyên thứ tự và tọa độ, được tạo thành một SplineContainer XY2D riêng. Hỗ trợ svg/g/path/rect/circle/ellipse/line/polyline/polygon với attributes geometry/presentation giới hạn; không áp dụng fill/stroke, display hoặc CSS; viewBox viewport mapping là tùy chọn opt-in. Group import hỗ trợ nhiều subpath trong một d; tối đa 32 spline độc lập tổng cộng. Hỗ trợ transform attribute trên svg/g/path (matrix, translate, scale, rotate, skewX/Y), flatten vào geometry; không hỗ trợ CSS transforms, ảnh, gradient hoặc external resource.
- Các giá trị NaN/Infinity, số ngoài giới hạn, đường dẫn trên 256 segment hoặc văn bản lớn hơn 200 KB bị từ chối.
- Input được **phân tích như text**; không render XML, tải URL hay thực thi script.
- Nếu import lỗi trong quá trình tạo Node, extension thử xoá root mới. Với lỗi Scene IPC, Undo/Redo và Prefab overrides trong Cocos Creator 3.8.8 vẫn cần kiểm tra thủ công.

## Checklist kiểm thử Cocos Creator 3.8.8

- [ ] Nhập path `M 0 0 C 2 3 5 3 8 0`, kiểm tra Knot XY2D và 2 tangent, Y đã đảo chiều.
- [ ] Nhập path đóng `M 0 0 L 10 0 L 10 10 Z`, kiểm tra closed seam và mesh preview.
- [ ] Export spline XY2D có Knot AutoSmooth và nhập lại vào một sibling; so sánh điểm cubic nội suy ở t = 0, 0.25, 0.5, 0.75, 1.
- [ ] Export spline XZ2D; kiểm tra trục Z ánh xạ vào Y của SVG.
- [ ] Undo một lần sau Import, redo, save/reopen Scene và thử Prefab instance.
- [ ] Import `M 10 0 A 10 10 0 0 1 0 10`, kiểm tra ba Knot XY2D, Y đảo dấu và tiếp tuyến; thử ellipse xoay, arc lớn, relative, closed circle hai arc.
- [ ] Import nested translate/rotate/scale, kiểm tra Knot và tangent; thử transform suy biến hoặc arc flags sai phải lỗi, không tạo Node.
- [ ] Đảm bảo selection, Gizmos, refreshPreview và asset-db hoạt động khi extension Cocos-Gizmos v3 được bật.

**Không tạo release/tag khi chưa được yêu cầu.** Xem `docs/UNITY_PARITY_ROADMAP_VI.md` để theo dõi các bước sau.


## Phase 3.7a2 — Multiple Path Group Import

Chọn một SplineContainer hoặc parent Node. Dán SVG chứa nhiều `<path>` (có thể trong `<g>` không transform), nhấn **Import SVG Paths as Group**. Tất cả path được parse/validate trước Scene writes, tạo `Imported SVG Paths` với `SVG Path 01`, `SVG Path 02`...; không tự nối các path. Cùng parent-local units, Y flip, Broken tangent và closed/open riêng. Một snapshot sau khi tất cả hoàn thành; nếu lỗi trước snapshot, thử remove toàn bộ group và báo rõ nếu cleanup thất bại. Selection guard trước tạo và commit; không chứng nhận native Scene-switch race/Undo/Redo. Single-path import/export không đổi. Native checklist: import group 3 path gồm line/arc/closed, so sánh tọa độ tương đối, Undo/Redo một lần, save/reopen; thử invalid path thứ hai không tạo group.


## Phase 3.7a3 — Multiple Subpath Import

Import SVG Paths as Group nhận bare d hoặc nhiều path, trong mỗi path có nhiều M/m. Mỗi contour tạo một XY2D SplineContainer riêng; tên SVG Path 01 · Subpath 01/02... khi path có nhiều contour. Relative m dùng current point trước đó, sau Z là điểm bắt đầu contour vừa đóng; lệnh vẽ ngay sau Z mở contour mới tại điểm này. Các implicit line pairs sau M/m, smooth tangent reset, mixed open/closed và A/a được giữ. Không nối contour, không suy diễn fill/hole topology; path chỉ chứa moveto hoặc contour không đủ Knot bị từ chối thay vì bỏ qua âm thầm. Tối đa 32 drawable contours, 256 tổng Knot/segments, preflight toàn bộ trước tạo Scene. Single import vẫn strict một contour; snapshot/rollback dùng group transaction đã có. Native Creator acceptance pending.


## Phase 3.7a4 — SVG Transform Flattening

Cả single và group import dùng chung restricted XML scanner với ma trận affine 2D `[a,b,c,d,e,f]`. Hỗ trợ matrix(6), translate(1/2), scale(1/2), rotate(angle hoặc angle,cx,cy), skewX/Y(angle), transform list trên svg/g/path, parent*local và SVG list order. Transform anchor và cubic controls trước scale/Y flip; tangent vector chỉ dùng phần tuyến tính (không cộng translation). Arc được xấp xỉ thành cubic trước transform, reflection/negative scale giữ thứ tự contour. Mỗi path kế thừa ma trận group độc lập, không ghi Node transform. Tối đa 32 operations mỗi attribute, 4096 ký tự, matrix/geometry bounded ±1e7, singular/ill-conditioned linear part và skew gần 90° bị từ chối; invalid input preflight trước Scene writes. Single import markup hiện dùng cùng strict scanner như group (không XML declarations/comments/styles, reference, shape khác svg/g/path); bare d không đổi. Không áp dụng viewBox/viewport sizing hoặc CSS transforms. Native acceptance pending.


## Phase 3.7a5 — Basic SVG Shape Conversion

Cả hai nút import nhận rect (x/y mặc định 0, width/height dương, rx/ry kế thừa nếu chỉ một giá trị, clamp nửa kích thước, zero radius → góc vuông), circle (cx/cy mặc định 0, r dương), ellipse (rx/ry dương), line, polyline và polygon. Chuyển về canonical path d trước khi dùng chung arc/cubic, transform và Y flip. Circle/ellipse/rounded rect là cubic approximation; polygon đóng, polyline/line mở. Polygon bỏ điểm cuối lặp đúng điểm đầu; không tự triangulate fill hoặc suy diễn lỗ. Geometry attributes chỉ nhận số user-unit hữu hạn (không CSS units, % hoặc auto), shape suy biến/thiếu dimension hoặc points lỗi bị từ chối; không âm thầm bỏ qua shape. Giữ 32 drawable elements/contours và 256 tổng knot/segment group budget, XML allowlist và all-path preflight. Single import yêu cầu đúng một drawable contour. Native checklist: import group rect bo góc + ellipse xoay + polyline/polygon, kiểm tra tangent, closed, transform, Undo/Redo. Native acceptance pending.


## Phase 3.7a6 — SVG ViewBox & Viewport Mapping

Checkbox **Map SVG viewBox to viewport** mặc định tắt để giữ nguyên user coordinates và round-trip cũ. Khi bật, root viewBox `(minX,minY,width,height)` được ánh xạ vào root width/height (số hoặc px; thiếu dimension dùng dimension tương ứng của viewBox). Hỗ trợ preserveAspectRatio mặc định xMidYMid meet, chín alignment xMin/Mid/Max YMin/Mid/Max, meet/slice và none (scale X/Y độc lập). Mapping compose root transform * viewport matrix * descendants, trước units-per-pixel và Y flip; tangent chỉ dùng linear part. Không có viewBox thì identity; bare d không đổi. Slice giữ toàn bộ spline, không clip hình học; không áp dụng CSS, nested svg viewport, percentages hay document layout. ViewBox sai, viewport không dương, ma trận vượt giới hạn hoặc option không phải Boolean bị từ chối trước Scene writes. Native checklist: import cùng SVG với checkbox off/on, compare meet/slice/none, nonzero minX/minY, root/nested transform, scale, Undo/Redo. Native acceptance pending.


## Phase 3.7a7 — SVG Group Export

Chọn một group Node hoặc nhiều spline/group Nodes. Menu **Extension > Cocos Splines > Export Selected Splines as SVG Group** mở Save dialog, ghi file SVG mới (exclusive create, không overwrite), kiểm tra lại selection/project/geometry sau dialog. Trong SplineContainer Inspector có Export selected group to SVG text (World plane). Export duyệt descendants theo thứ tự hierarchy/selection, dedup UUID khi chọn cả cha/con, tối đa 4096 Nodes và 32 splines/256 tổng knots/segments. Dùng resolved natural-order cubic controls và affine worldMatrix, tất cả spline phải cùng XY2D hoặc XZ2D và đồng phẳng World XY/XZ trong tolerance 1e-5 world units; từ chối 3D, mixed dimensions, disabled containers hoặc off-plane control. Trục vuông góc (planeOffset) không lưu trong SVG; XZ export map Z thành SVG Y. Import lại group ở identity parent, scale=1, viewport mapping tắt để giữ tọa độ trong mặt phẳng; XY2D import không tự khôi phục XZ hay planeOffset. Không lưu hierarchy, authoring modes, materials, transforms hoặc Prefab metadata. Không snapshot, không Scene mutation; native Save dialog/AssetDB/Undo acceptance pending.

## Phase 3.7a8 — Nested SVG Viewports

Khi bật **Map SVG viewBox to viewport**, single/group import hỗ trợ SVG lồng bên trong svg/g. Mỗi viewport lồng phải có width/height dương, số hoặc px; x/y tùy chọn (mặc định 0, cho phép âm). Ma trận compose parent × transform × translate(x,y) × viewBox mapping; không có viewBox thì mapping identity. Hỗ trợ meet/slice/none và alignment như root, giữ tangent và thứ tự contour. Không clip đường cong theo viewport; không hỗ trợ phần trăm, CSS units, implicit nested dimensions, CSS layout, symbols/use hoặc external reference. Checkbox tắt vẫn từ chối nested svg như trước. Giữ giới hạn 16 cấp, 32 contours, 256 knots/segments, preflight toàn bộ trước ghi Scene. Native QA: nhập nested svg nhiều cấp, meet/slice/none, compare vị trí/tangent, sibling sau nested, Undo/Redo, save/reopen; lỗi width/height không tạo Node. Native NOT RUN.

## Phase 3.7a9 — XML Document Compatibility

Single/group import nhận BOM đầu file, XML declaration 1.0 (encoding UTF-8 tùy chọn, standalone yes/no tùy chọn) và XML comments hợp lệ ở ranh giới markup, trước/sau root hoặc giữa các element. Khoảng trắng ngoài document được trim như trước. Không chuyển đổi encoding khác: input là text đã decode. Comment không ảnh hưởng thứ tự path, transform hoặc budget; không loại comment trong attribute hay ghép token bị chia. DTD, entity/reference, processing instruction khác, CDATA, declaration lặp/sai vị trí, comment malformed, ký tự control XML không hợp lệ vẫn bị từ chối. Giới hạn 200 KB bao gồm cả comment/declaration; không thay đổi geometry, viewport option hay Scene transaction. Native NOT RUN.

## Phase 3.7a10 — Local reusable geometry (defs/use)

SVG single/group import hỗ trợ defs, id và use tham chiếu fragment nội bộ (#id), kể cả forward reference, nhóm g, shape/path và use lồng. href hoặc xlink:href (khai báo xmlns:xlink chuẩn ở root), chỉ một attribute. Mỗi instance compose parent × use transform × translate(x,y) × target local transform; không kế thừa transform của ancestor tại definition site. defs không tạo spline trực tiếp; target visible vẫn được import như thường. IDs duy nhất, ASCII [A-Za-z_][A-Za-z0-9_.:-] tối đa 128 ký tự. Không hỗ trợ symbol, target svg/defs, use width/height, CSS, URL ngoài, external assets. Hình học chỉ được parse cubic khi được render/expand; toàn bộ XML, shape attributes, transforms, references và cycle graph được preflight. Giới hạn 4096 XML elements, 32 expansion depth, 4096 visits, 32 drawable paths/contours, 256 knots/segments; giữ transaction hiện có, không tạo shared prefab instance. Native NOT RUN.

## Phase 3.7a11 — Reusable symbol viewport geometry

Bật **Map SVG viewBox to viewport** để import symbol. Mỗi symbol cần id duy nhất và viewBox hợp lệ; preserveAspectRatio tùy chọn, mặc định meet. Mỗi use trực tiếp trỏ symbol cần width/height dương rõ ràng (user units hoặc px), x/y và transform tùy chọn. Ma trận parent × use transform × translate(x,y) × symbol transform × instance viewBox mapping × descendant transforms; không kế thừa ancestor tại definition site. Symbol không tạo spline nếu không được use; mỗi instance giữ viewport độc lập, hỗ trợ nested symbol references và forward refs. Không clip slice, không layout phần trăm/default size, refX/refY, external resources hoặc use width/height cho path/group/use target. Giữ depth/cycle/visit/output limits, preflight trước Scene mutation. Native NOT RUN.

## Phase 3.7a12 — Descriptive metadata compatibility

Single/group import bỏ qua title, desc (text/comment only) và metadata với text hoặc tập con RDF/DC/CC thông dụng. Chấp nhận namespace chuẩn rdf, dc, cc ở root hoặc trong metadata theo scope, XML predefined/numeric character references chỉ ở descriptive content (không decode sang geometry), id duy nhất trên toàn document kể cả metadata, xml:lang/xml:space, rdf:about/resource/datatype chỉ là text inert. Không tải hay resolve URI metadata. Không tự import metadata vào Knot/Node name hoặc preserve khi export. Không bỏ qua arbitrary foreign markup, geometry/script/style trong metadata, CDATA, custom entity hoặc DTD; namespace/attribute ngoài allowlist vẫn reject. Metadata tính vào cùng giới hạn 4096 elements, 16 XML levels, 200 KB input; không tiêu thụ drawable budget. Không thay đổi Scene transaction. Native NOT RUN.

## Phase 3.7a13 — Absolute SVG length units

Các thuộc tính chiều dài shape (line, rect, circle, ellipse), viewport width/height, nested viewport x/y và use x/y/width/height hỗ trợ số không đơn vị, px, mm, cm, in, pt, pc, Q (không phân biệt hoa/thường). Quy đổi theo 96 CSS px/in, trước transform/viewBox và Units per SVG pixel. Ví dụ 1in = 96px = 25.4mm = 2.54cm = 72pt = 6pc = 101.6Q. Kích thước viewport vẫn chỉ áp dụng khi bật mapping; use width/height chỉ hợp lệ với symbol. Path d, points, viewBox và transform arguments vẫn là số không đơn vị. Từ chối %, em/rem/vw/vh, calc, khoảng trắng giữa số và suffix, đơn vị lạ, giá trị vượt giới hạn trước/sau quy đổi và kích thước không dương theo rule cũ. Không suy ra tỷ lệ vật lý thực của scene nếu người dùng chưa đặt Units per SVG pixel phù hợp; không CSS layout. Native NOT RUN.
