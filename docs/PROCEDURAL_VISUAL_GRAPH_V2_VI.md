# Cocos Splines V2 — Phase 4.2a: Visual Geometry Graph Inspector

## Phạm vi triển khai

**Visual Geometry Graph** là một canvas dựng node bên trong Inspector của component `Splines.SplineGeometryGraphRenderer`, hoạt động cùng graph JSON v1 đã có ở Phase 4.1. **Không cần mở cửa sổ/panel riêng**, không dùng web runtime hoặc plugin Editor ngoài Cocos Creator 3.8.x. Canvas là trình soạn thảo cho graph đã được serialize trong Scene/Prefab; runtime chỉ xử lý graph JSON, không xử lý UI.

### Các thao tác

1. Chọn Node chứa **SplineGeometryGraphRenderer** trong Hierarchy.
2. Gán SplineContainer (ít nhất hai Knot). Mở nhóm **Visual Geometry Graph · typed sockets** ở cuối Inspector.
3. Cuộn ngang canvas để xem các node. Node **Spline** có output path, node **Offset/Width** dùng input path và output path, node **Ribbon** nhận path và xuất mesh, node **Output** nhận mesh.
4. Nhấn **+ Offset** hoặc **+ Width** để thêm node transform ngay trước Ribbon. Mỗi node có ID mới ổn định (offset1, width1, ...).
5. Chọn một card để sửa tham số trong bảng bên dưới: right/up, multiplier, ribbon width/endWidth/UV length/thickness/cap ends/corner mode. Editor chặn thông số không finite hoặc vượt giới hạn trước khi ghi.
6. Nhấn **socket Output** ở node nguồn, rồi **socket Input** ở node đích. Socket được kiểm tra theo kiểu path/mesh và quy tắc DAG. Trong pipeline tuyến tính V1, nối một transform vào trước transform khác sẽ **di chuyển node đó trong chuỗi** và giữ lại mọi node khác, không tự xóa node.
7. Nhấn **✕ Remove** để xóa Offset/Width đã chọn và nối hai phía lại; không cho xóa Spline/Ribbon/Output bắt buộc.
8. Kéo **tiêu đề card** để sắp xếp vị trí; nhấn **Auto Layout** để trở về bố trí tự động. Có thể chọn card rồi dùng phím **mũi tên** (8 pixel) hoặc Shift+mũi tên (24 pixel) để dịch bố trí.
9. Bật Rebuild On Change để geometry cập nhật sau các thay đổi graph. Nếu tắt, nhấn **Rebuild Graph**. Thay đổi bố trí card không đổi geometry và không làm resample spline.

## Hai property có nhiệm vụ khác nhau

| Property | Nội dung | Có ảnh hưởng geometry? |
|---|---|---|
| `graphJson` | DAG phiên bản 1, node ID/type/input + tham số | Có. Runtime validator + graph runner nhận thuộc tính này |
| `graphLayoutJson` | Vị trí card x/y trong canvas Inspector, ví dụ `{"source":{"x":12,"y":144}}` | **Không**. Chỉ Editor dùng và được serialize cùng component |

Cả hai string dùng **native `ui-prop` dump / `change-dump`** của Cocos Creator 3.8; không dùng `Editor.Message.request('scene','set-property')` thủ công, không tự snapshot, không thao tác Scene Node. Do đó chúng đi qua cơ chế Editor lưu Scene và quản lý Undo/Redo, Prefab overrides; tuy nhiên cần smoke test trong Cocos 3.8.8 thật trước khi kết luận tương thích hoàn chỉnh.

Vị trí kéo trong canvas chỉ được **commit một lần khi thả pointer**; pointermove tạo preview cục bộ, pointercancel không commit. Undo/Redo, mở lại Scene, hoặc sửa JSON thủ công được Inspector đọc lại từ property dump, không ghi đè dữ liệu cũ. Nếu JSON không hợp lệ, canvas hiển thị lỗi, các thao tác bị chặn và **không tự sửa/ghi lại graph**.

## Giới hạn Phase 4.2a

- Phase 4.2b đã hỗ trợ **JsonAsset native dùng chung**. Để chỉnh graph, dùng **Copy Asset to Local** hoặc Import JSON thay vì sửa file chung qua canvas. Xem [Shared Graph Assets guide](PROCEDURAL_GEOMETRY_GRAPH_ASSETS_V2_VI.md). Custom importer cho `.graph`, đa input/output và chỉnh trực tiếp asset chung còn nằm ở các phase tiếp theo.
- V1 chỉ hỗ trợ **một nguồn Spline**, **một Ribbon**, **một Output** và chuỗi transform một input duy nhất. Nối dây tạo thêm branch output/multi-input hoặc bỏ rơi node sẽ bị từ chối. Multi-output/branching và output type mới thuộc Phase 4.2b/4.3.
- Không có Undo riêng trong canvas: tất cả sử dụng native Inspector change-dump. Nhiều thao tác liên tiếp thành các Editor property commits riêng; không đảm bảo một transaction hợp nhất cho nhiều chỉnh sửa.
- Canvas có kích thước cố định 860×410 px, scroll trong Inspector hẹp; node layout bị giới hạn trong stage. Hiển thị tối đa 32 node, ID an toàn, dữ liệu layout bounded, không inject code từ JSON vào HTML.
- Không tự tạo prefab hoặc Mesh asset vật lý; renderer vẫn xuất Mesh transient. Không có bake, export, asset graph browser, 3D live mesh preview trong card, shader compile hoặc arbitrary scripts.
- Editor sẽ đánh giá graph khi Rebuild; layout riêng không invalidation cache. Spline source Mesh/Knot/Scene khác vẫn bất biến theo các điều kiện Phase 4.1.

## Checklist kiểm thử Cocos Creator 3.8.8

- [ ] Node có SplineGeometryGraphRenderer → Inspector mở Visual Graph và hiển thị Spline→Ribbon→Output, không lỗi JS console.
- [ ] Add Offset + Add Width; đổi right/up, width multiplier, ribbon settings; nhấn Rebuild Graph để kiểm tra mesh đổi.
- [ ] Kéo một card, thả và Save/Reopen Scene: vị trí giữ nguyên; Undo/Redo đưa card về đúng vị trí mà không tạo thêm mesh.
- [ ] Nhấn Output của Width rồi Input của Offset: thứ tự Width/Offset đảo, tất cả node vẫn kết nối.
- [ ] Nối Ribbon (mesh) vào Offset (path): báo sai kiểu, không sửa graphJson.
- [ ] Remove Offset/Width; thử Remove Ribbon bắt buộc (không có chức năng).
- [ ] Graph JSON sai / cyclic / node ID lạ: canvas báo lỗi, graphJson không bị tự ghi đè, mesh cuối cùng còn giữ.
- [ ] Chỉnh `graphJson` qua raw ui-prop khi Inspector đang mở, kiểm tra canvas làm mới theo native dump.
- [ ] Test Prefab instance overrides và Undo/Redo khi chỉnh tham số và node layout; native Editor 3.8.8 smoke test bắt buộc.
- [ ] Nhiều graph renderer trong Scene, chuyển selection, graph không rò trạng thái giữa hai Inspector.
- [ ] Dùng Install Examples → GeometryGraph/BasicRibbonGraph.json; dán vào graphJson và mở lại canvas.

## Triển khai tiếp

**Phase 4.2b**: graph asset độc lập, import/export JSON và link shared graph, socket nhiều input và tự động layout từ topo order. **Phase 4.3**: Tube/Extrude/Profile/Mesh Deform generator nodes, đa output, node pipeline profiling, wireframe selection preview.

Mọi commit vẫn nằm ở **branch `v2`**. Không tạo tag hay GitHub Release trước khi người dùng yêu cầu **chốt**.


## Phase 4.2c-layout1 — Socket-aware Auto Layout

Graph hiện hỗ trợ named multi-input (Merge Path/Merge Mesh/Mesh Asset), nhiều nhánh và tối đa bốn output ở V2. Auto Layout giữ phân tầng theo dependency và bố trí barycenter hiện có, rồi thử hoán đổi hai hàng liền kề trong cùng tầng (tối đa sáu sweep) khi giảm số giao điểm nội bộ của đoạn thẳng nối các socket thực tế. Không tăng metric giao nhau so với baseline, không đổi x/depth, spacing, giới hạn stage hoặc graphJson. Đây là proxy đoạn thẳng, không phải bảo đảm mọi dây Bezier không giao nhau hoặc tối ưu toàn cục. Vị trí lưu thủ công được giữ khi đọc layout; Auto Layout chủ động reset vẫn theo hành vi hiện có. Native Creator visual/Undo acceptance pending. Các giới hạn V1/Phase 4.2a ở trên là ghi chú lịch sử.


## Phase 4.2c-layout2 — Layout Diagnostics

Inspector hiển thị số node/wire/output, straight-wire crossings (proxy), card overlap pairs (giao diện tích dương, không tính chạm biên), backward wires (input socket nằm bên trái output socket), fan-in/fan-out, canvas dimensions và tối đa bốn ví dụ mỗi nhóm overlap/backward. Áp dụng cho layout đang hiển thị, kể cả vị trí manual/shared read-only. Cập nhật khi graph/layout thay đổi hoặc kết thúc drag, không tính diagnostics từng pointermove. Không ghi graph/layout dump, không rebuild geometry hoặc tạo Undo entry. Invalid JSON hiển thị unavailable. Native acceptance pending.


## Phase 4.2c-layout3 — Graph Minimap

Graph overview nằm dưới canvas, hiển thị toàn bộ extent theo tỷ lệ giữ nguyên aspect, dây socket dạng đoạn thẳng, node, output, node đang chọn và vùng viewport. Click trên minimap để đưa vùng đó về giữa viewport (clamp ở biên); phím mũi tên pan 80 px, Shift+mũi tên 240 px. Đồng bộ khi cuộn, Find node, Auto Layout, drag preview và graph/layout reload. Hoạt động cả shared read-only mode, không đổi selection, graphJson, graphLayoutJson, geometry hoặc Undo history. Minimap không phải zoom editor; wire preview là sơ đồ đoạn thẳng. Native Creator 3.8.8 acceptance pending.


## Phase 4.2c-layout4 — Branch Focus & Dependency Highlighting

Chọn node hoặc Find Node, chọn All nodes / Upstream / Downstream / Dependencies / Output branch. Dependencies là hợp ancestors và descendants qua tất cả named input ports, không tự thêm sibling/co-parent. Output branch gồm toàn bộ upstream của active output (ưu tiên default nếu node dùng chung, hoặc output đang chọn). Node/wire ngoài focus được làm mờ trên canvas và minimap, không ẩn/xóa, vẫn giữ layout. Center focus cuộn đến tâm bounding box, không zoom. Chỉ là trạng thái Inspector tạm thời, không serialize, không đổi output runtime, graphJson/layout hoặc Undo. Shared read-only dùng Find Node để chọn. Native acceptance pending.


## Phase 4.2c-layout5 — Canvas Zoom & Fit

Dùng − / % / + để zoom theo bước 1.25, reset về 100%, Fit graph hoặc Fit focus (bounding box node của nhánh đang highlight). Camera tạm thời 2.5–200%, fit tối đa 100%, 16 px padding khi có thể; nếu chạm min zoom thì báo chưa fit hết. Cuộn, minimap, Find Node, Center Focus chuyển đổi giữa screen pixels và graph units; drag node chia cả pointer delta và scroll delta cho zoom tại lúc bắt đầu kéo. Zoom bị khóa trong khi kéo, commit layout một lần khi thả. Không serialize camera, không đổi graphJson/layout khi zoom/fit, không rebuild geometry hoặc tạo Undo. Tỷ lệ rất nhỏ dùng để overview, reset để sửa socket/parameter. Native Creator 3.8.8 CSS transform, clipping, scrollbar, hit testing và undo acceptance pending.


## Phase 4.2c-edit1 — Duplicate Branch

Chọn node/Output và nhấn Duplicate Branch. Nguồn là active output (ưu tiên default khi node dùng chung), sao chép toàn bộ DAG upstream gồm path modifiers, mesh generators, merge nodes và Output, mỗi node xử lý đúng một lần; giữ nguyên Spline/Mesh Asset source slot nodes, profile/material asset bindings. Mọi named input được remap, tham số lồng nhau được deep copy. Graph chuyển V2 nếu cần, giữ nguyên default Output và renderer Output selection, tự chọn Output mới trong canvas; graphLayoutJson không bị ghi, node mới dùng cơ chế bố trí tránh card đã lưu. Giới hạn 32 nodes, 4 outputs, 16384 ký tự graph JSON; từ chối upstream Output lồng và graph không hợp lệ. Một native graphJson commit (hoặc shared draft edit chưa save). Không tự tạo asset hay mesh vật lý. Native Undo/Redo, shared draft save/reload acceptance pending.


## Phase 4.2c-edit2 — Portable Branch Copy / Paste

Mở Branch Copy / Paste trong Visual Geometry Graph. Chọn output hoặc node, Copy Branch to Text, Ctrl+C JSON từ textarea; mở renderer đích, Ctrl+V. Slot mapping JSON gồm hai hoán vị `spline` và `meshAsset` của [0,1,2] (A/B/C); mặc định giữ số slot. Ví dụ spline [1,0,2] đổi A↔B. Preview Paste liệt kê source reused/new và output mới; chỉ Paste as New Output sau khi xem mapping. Preview mất hiệu lực khi graph/clipboard/dump thay đổi. Reuse source node theo type+slot, thêm source node nếu thiếu; không copy component asset bindings, material/profile assets hay physical files, phải gán ở renderer đích. Graph clipboard chứa một V1 dependency DAG và schema version, không gồm layout, giới hạn 20000 ký tự clipboard, 32 nodes, 4 outputs và 16384 graph JSON; giữ default output, remap named ports, một native graphJson commit (hoặc shared draft). Không tự ghi clipboard OS hoặc tự lưu asset. Native acceptance pending.


## Phase 4.2c-edit3 — Multi-node Selection & Group Movement

Click một card để chọn primary; Ctrl/Cmd/Shift-click để thêm/bỏ card, Select all để chọn toàn bộ, Clear group giữ primary. Primary dùng cho parameter, branch và socket actions; group dùng cho layout, không phải batch edit geometry. Kéo header của card trong nhóm hoặc dùng mũi tên (8 graph units, Shift 24); kéo card ngoài nhóm bắt đầu nhóm mới. Common translation clamp giữ khoảng cách tương đối tại biên stage; zoom-aware delta, pointercancel không ghi. Một native graphLayoutJson commit khi thả, graphJson giữ nguyên. Canvas/minimap highlight nhóm, trạng thái selection không serialize; graph thay đổi hoặc close sẽ bỏ nhóm. Shared read-only/draft và multi-component dump không được move. Native Creator hit testing, pointer capture và Undo/Redo acceptance pending.


## Phase 4.2c-edit4 — Align & Distribute

Chọn tối thiểu hai card, chọn Align left/center X/right/top/center Y/bottom, nhấn Arrange group. Căn theo min/max/midpoint của bounding box selection (card cùng kích thước); trục còn lại và card ngoài nhóm giữ nguyên. Distribute horizontally/vertically yêu cầu tối thiểu ba card, giữ hai endpoint và chia đều khoảng cách, tie-break theo ID; nếu span không đủ card size + 8 graph units mỗi khoảng thì từ chối, hãy kéo endpoint ra xa trước. Alignment có thể tạo overlap nếu các card cùng hàng/cột; xem Layout Diagnostics. No-op không ghi, thao tác hợp lệ một native graphLayoutJson commit; không đổi geometry, selection hoặc camera. Shared asset/draft, multi-component dump và drag active bị khóa. Native acceptance pending.


## Phase 4.2c-edit5 — Batch Parameter Editing

Chọn ít nhất hai node, mở Batch Parameter Editing. Dropdown chỉ chứa scalar parameter chung, có kiểm tra Width Keys/Profile Keys mode; loại slot và profileSlot để tránh đổi asset binding. Nhập JSON number, true/false hoặc null để reset optional mid/end multiplier. Preview Batch liệt kê từng node trước/sau (unset là không có field serialized); Apply Batch tính lại và commit một graphJson nếu toàn bộ hợp lệ. Preview bị vô hiệu khi graph, selection, property dump, shared draft hoặc input đổi. Không thay đổi layout, topology, source slots hoặc selection; no-op/invalid không ghi. Shared read-only, multi-component, drag/busy bị khóa; shared draft chỉ thay dữ liệu draft. Chưa batch chỉnh nested key arrays hoặc xóa node; native Undo/Redo acceptance pending.


## Phase 4.2c-edit6 — Batch Node Removal & Connection Repair

Chọn ít nhất hai path modifiers hoặc merge nodes, mở Batch Node Removal, Preview Removal. Tất cả consumer ports được bypass theo primary input của node bị xóa (qua nhiều node liên tiếp), kiểm tra typed ports và graph topology. Preview liệt kê selected removal, additional unreachable nodes và từng wire repair. Với Merge Path/Mesh, nhánh B chỉ bị prune nếu không còn Output nào sử dụng; mọi Output/default Output được giữ. Từ chối nếu selection gồm protected source/generator/output hoặc repair tạo duplicate input/cycle/invalid graph. Remove Selected Nodes tính lại plan, một native graphJson commit/shared draft; không ghi layout hay asset bindings, không xóa physical assets. Preview stale bị khóa, selection được clear sau thành công. Native acceptance pending.
