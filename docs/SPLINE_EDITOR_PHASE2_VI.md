# Phase 2.1 — Batch Knot Editing

Công cụ mới nằm trong **SplineContainer Inspector → Batch Knot Tools**.

## Chọn và chỉnh hàng loạt

1. Đánh dấu những Knot cần chỉnh bằng ô **Mark** trong danh sách Knot.
2. Dùng **Mark all** hoặc **Clear marks**; không tạo Node mới.
3. **Select in Scene** đưa danh sách Knot đánh dấu vào native Selection của Cocos Creator, thay thế các Node đã chọn.
4. **Snap marked** dùng Grid step theo tọa độ **local của SplineContainer** (`knot.node.position`), không theo World và không sửa tangent trực tiếp.
5. **Align marked** dùng Knot đánh dấu đầu tiên **theo thứ tự Hierarchy** làm mốc, chỉ sửa trục X/Y/Z được chọn.

XY2D chỉ thao tác X/Y, giữ Z. XZ2D chỉ thao tác X/Z, giữ Y. 3D cho phép X/Y/Z. Grid step phải hữu hạn, dương và không vượt 1,000,000.

## API extension

- `Editor.Message.request('cocos-splines','select-knot-ids',uuids)`
- `Editor.Message.request('cocos-splines','snap-selected-knots',uuids,gridStep)`
- `Editor.Message.request('cocos-splines','align-selected-knots',uuids,'x'|'y'|'z', 'local'|'world')` (mặc định `local`).

Khi không truyền `uuids`, Snap/Align dùng các Knot được chọn trong native Scene selection. Các UUID cung cấp phải thuộc một spline; ID lạ hoặc trùng lặp bị từ chối. Phép toán đặt lại thứ tự chọn theo Hierarchy để Anchor nhất quán.

## Undo / lỗi từng phần

Trước khi ghi, phép toán tính tất cả vị trí mới và kiểm tra đầu vào. Các thay đổi được gửi qua Scene `set-property` với `record:false`, sau đó tạo **một** `snapshot` cho toàn batch. Nếu không có thay đổi, không tạo snapshot. Nếu một ghi lỗi, công cụ khôi phục vị trí Node đã thay đổi và không tạo snapshot cho batch lỗi.

Đây là cách dùng Scene Undo API của extension hiện tại, **chưa được kiểm chứng Undo/Redo trực tiếp trong Cocos Creator 3.8.8**. Test Node mock xác minh số snapshot và rollback; không thể khẳng định native Undo stack đầy đủ từ mock test.

## Giới hạn

Surface snapping và chỉnh tangent/rotation hàng loạt vẫn nằm trong Phase 2. Những tính năng này nằm ở Phase 2 tiếp theo. Không thay đổi cấu trúc dữ liệu scene và không xóa tangent handle nodes đã serialize.

## Phase 2.2a — World-space alignment

Chọn **Space → World** trong Batch Knot Tools, rồi chọn Axis và Align marked. Grid snap vẫn luôn Local. World alignment khớp tọa độ world trên trục chọn với Knot mốc. 3D giữ hai tọa độ world còn lại; XY2D/XZ2D giữ nguyên local depth và dùng dịch chuyển world ngắn nhất trong mặt phẳng spline. Trục world vuông góc với mặt phẳng 2D, hoặc world transform suy biến, bị từ chối trước khi ghi. Dùng toàn bộ linear basis của world matrix (kể cả parent rotation, non-uniform scale và shear), không thay đổi tangent, rotation hay schema serialize. AutoSmooth có thể tự tính lại theo vị trí mới.

Các thay đổi vẫn lưu local Node.position qua một batch snapshot. Nếu snapshot bị Scene API từ chối, rollback các vị trí. Cần smoke test Creator 3.8.8: nested transforms, cả hai mặt phẳng 2D, no-op, Undo/Redo và save/reopen.

## Phase 2.2b — Kéo nhóm Knot trong Scene

Chọn từ hai Knot đang bật thuộc cùng một spline trong Hierarchy, hoặc đánh dấu chúng trong **SplineContainer Inspector → Batch Knot Tools** rồi chọn **Select in Scene**. Knot đầu tiên theo thứ tự Hierarchy đặt vị trí tay nắm Move của nhóm.

- Với spline 3D, kéo một trục hoặc một ô mặt phẳng của tay nắm.
- Với XY2D và XZ2D, kéo điểm màu vàng. Dịch chuyển được chiếu lên mặt phẳng spline để giữ độ sâu local của từng Knot.
- Thả chuột để lưu vị trí cả nhóm. Nhấn **Esc** để trả các Knot về vị trí ban đầu.

Mỗi Knot nhận cùng độ dịch chuyển local, giúp giữ khoảng cách tương đối giữa chúng. Khi thả chuột, extension gửi một batch cập nhật vị trí tới Scene. Kiểm thử tự động xác nhận một snapshot cho batch thành công và khôi phục vị trí nếu ghi lỗi. Smoke test trên Creator 3.8.8 vẫn cần xác nhận picking, Esc, Undo/Redo và lưu rồi mở lại Scene.
