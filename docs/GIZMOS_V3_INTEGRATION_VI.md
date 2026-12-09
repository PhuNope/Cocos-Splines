# Phase 1.2 — Cocos-Gizmos v3 integration

## Dependency và import

Cài/bật **Cocos-Gizmos v3.0.3+** rồi mới dùng Cocos-Splines. Đây là hard dependency.
Import chính thức: `import {registerGizmos} from 'db://cocos-gizmos/RegisterGizmos';`

Cocos Creator cho phép script import từ mount AssetDB của extension khác bằng `db://<extension>/<asset>`. Không có bản sao decorator trong Cocos-Splines.

## Architecture

- Core: `SplineContainer.ts` xử lý spline data/math; `SplineKnot.ts` xử lý tangents, rotation Node, coordinate transforms.
- Editor: `SplineContainerGizmos.ts` vẽ đường và knots; `SplineKnotGizmos.ts` khai báo Move/Rotate handles, vẽ selected tangents và lưu trạng thái để rollback.
- Kết nối trực tiếp qua `@registerGizmos(SplineContainerGizmos)` và `@registerGizmos(SplineKnotGizmos)`.
- `editorTangentIn` / `editorTangentOut` là property computed trong knot-local; setters chuyển AutoSmooth/Linear/Mirrored/Continuous sang Broken trước khi ghi nhằm bảo toàn nhánh tangent còn lại.
- `editorWorldEuler` đọc/ghi Node.worldRotation, không thêm property rotation serialized.
- Handles node cũ vẫn được đọc/ghi để không phá dữ liệu Scene, nhưng knot mới không cần tạo handle child nodes.

## Đã kiểm tra và còn cần xác minh

Mock TypeScript compile và test có hỗ trợ import chính thức bằng loader riêng cho Node unit tests. Loader không xuất hiện trong Assets/Editor runtime.

**Chưa xác nhận trên Editor thật**: Creator 3.8.8 AssetDB, 2D/3D Scene drawing, vị trí handle khi knot rotate, Undo/Redo Native, Prefab override, production build. Native Editor transaction API hiện xử lý Component fields; các computed editor fields không được serialized, nên **không được khẳng định Undo/Redo đã đúng** trước khi live-test. Drawer tự rollback dữ liệu ở phase cancel/Escape.

Smoke test: bật cả hai extension → chọn Container (curve) → chọn Knot (2 tangent handles, rotation gizmos) → kéo mỗi bên, đổi mode từ AutoSmooth, Escape, Undo/Redo, save/reopen scene, thử XY2D và XZ2D/3D, thử parent non-uniform scale và build game.

Phase 1.3 đã chuyển Road/Extrude/MeshDeform/JunctionMesh/ObjectBender sang Editor/SplineMeshDrawers.ts và Modifiers sang Editor/SplineModifierGizmos.ts. Core/SplineMeshGizmos.ts chỉ còn hàm buildMeshGizmoLines (pure data).

## Route itinerary guide (5.2b5)

Chọn SplineRouteController trong Scene (Edit Mode), bật Show Gizmos. Gizmo Preview Progress là normalized centerline distance trên spline đã khai báo của follower, Gizmo Reverse là hướng giả định. Guide đọc thứ tự waypoint đã khai báo (1–8), xanh lá forward, tím backward, vàng Junction transfer, xanh dương return, cyan waypoint, đỏ unreachable, xám unchecked, trắng start. Số vạch trên marker là thứ tự ghé (return đánh dấu 1); dùng Gizmo Marker Size và Gizmo Samples để điều chỉnh. Đây là đường centerline chẩn đoán theo greedy planner, không phải trajectory/traffic forecast hoặc directional cycle proof. Không chạy DP mỗi redraw, không thay đổi pose, route, queue hay Scene. Guide builder có thể nhận optimized report đã tính sẵn cho workflow tiếp theo. Giới hạn 256 steps, 2048 geometry evaluations, 4096 lines; invalid/over-budget không vẽ. Native 2D/3D visibility NOT RUN.

### Explicit Inspector optimization (5.2b6a)

Chọn một Node Route Controller, đặt Gizmo Preview Progress/Reverse rồi Optimize & Preview. Kết quả chỉ tối ưu thứ tự theo greedy leg planner (không ràng buộc hướng thực thi); bật Show Gizmos để xem guide đã tối ưu. Clear Preview trở về thứ tự authored. Apply Order yêu cầu xác nhận, dùng token một lần, kiểm tra lại cấu hình và chạy lại DP trước khi sắp xếp row hiện có, ghi một Scene snapshot khi có thay đổi. Không ghi nếu unchanged/stale, không tạo Node, không chạy follower. Guide revalidate bằng tối đa 9 leg queries, không chạy DP mỗi redraw. Native Undo/Redo, Prefab override và actual Creator UI NOT RUN.

### Compare Directions (5.2b6b)

Compare Directions tính hai preview từ cùng authored anchor: tối ưu thứ tự greedy và tối ưu cả hai hướng đến. Khi Repeat bật, directional yêu cầu hướng quay về khớp lần đến đầu tiên; chi phí gồm chặng tiếp cận + một vòng. Hiển thị hai order/cost/distance/switches/dwell, hướng đến từng row, chênh cost nếu cả hai reachable cùng cost space. Directional không nhất thiết rẻ hơn vì điều kiện closure nghiêm hơn. Show Gizmos chỉ vẽ directional report reachable, dùng tối đa 9 leg queries với hướng đã chọn để revalidate; không DP mỗi redraw. Nếu directional unreachable, không có directional recommendation; drawer trở về authored sequential guide. Clear Preview hoặc Optimize & Preview để quay lại chế độ order-only. Directional token bị chặn ở cả Inspector và component Apply; không ghi hướng serialized hoặc thực thi follower. Native NOT RUN.
