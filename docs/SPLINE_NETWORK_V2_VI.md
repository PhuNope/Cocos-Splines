# Spline Network / Shortest Route — v2 preview

## Phạm vi

Core/SplineNetworkGraph.ts tìm đường qua các SplineJunction đang hoạt động, không tạo Node, không thay Knot, không chỉnh prefab/mesh.

- Junction có 2+ links tạo các cạnh chuyển nhánh, giữ nguyên index trong mảng Connections.
- Di chuyển giữa marker theo normalized arc progress; chi phí = arc-distance theo **local units** của mỗi spline cộng transferPenalty khi chuyển.
- Graph có trạng thái Forward/Backward, không tự U-turn giữa đường. Exit Direction của link đích (Preserve/Forward/Backward) quyết định hướng đi sau chuyển.
- Closed spline wrap qua 1→0 / 0→1 đúng chiều không mất thêm khoảng cách.
- Dijkstra binary heap, chọn ít lần chuyển nhánh nếu đường cùng chi phí; giới hạn 512 spline, 512 junction, 2048 links, 4096 directional states, 65536 edges.
- maxWorldGap nếu >0: chặn link ở quá xa hoặc không có world position. Mặc định không chặn để tương thích Junction cũ.

## Cocos Inspector

1. Tạo các spline A/B/C và một hoặc nhiều SplineJunction có Connections đến từng đường.
2. Trong SplineAnimate chọn Junction Mode = Shortest Route (giá trị 4, không sửa enum cũ 0–3).
3. Gán Route Destination = SplineContainer đích; Route Destination Progress = normalized arc position (0..1).
4. Có thể đặt Route Transfer Penalty (mặc định 0.01 local units) và Route Max World Gap (0 tắt; >0 giới hạn khoảng cách world giữa hai đầu nối).
5. Khi follower chạy qua Junction, mode Shortest Route tính lại tuyến theo hướng đang đi, chọn đúng exitIndex trong Connections, gọi lại cơ chế chuyển nhánh/OnReach/OnSwitch hiện có.

## API

Import planSplineRoute từ đường dẫn Asset DB:

    db://cocos-splines/splines/Core/SplineNetwork

Ví dụ:

    const route = planSplineRoute(roadA, 0.25, roadC, 0.8, {
        startDirection: 1, transferPenalty: 0.01, maxWorldGap: 0.2,
    });
    console.log(route?.distance, route?.switchCount, route?.steps);
    follower.followRouteTo(roadC, 0.8, true); // true = stop on arrival (opt-in)
    const inspection = follower.planRouteTo(roadC, 0.8);

Route trả về các step 'travel' (splineId, progress, direction, distance) và 'switch' (junctionId, entryIndex, exitIndex, from/toSplineId, direction). Maps route.splines và route.junctions tra component từ Node UUID.

## Giới hạn

- Chi phí route tính theo local arc-length, không phải world-length dưới non-uniform scale.
- Không ghép road mesh, snapping hay tự sửa spline. Không có world gap validation khi Route Max World Gap = 0.
- Shortest Route chọn exit khi cắt qua Junction và có thể phát On Arrived/auto-stop tại Route Destination Progress. Chưa có traffic reservation hoặc routing đoàn tàu.
- Đường bị thay đổi trong Play sẽ được tính lại tại crossing tiếp theo. Nếu không có đường hợp lệ, follower tiếp tục trên spline hiện tại theo Loop Mode.
- Native Cocos Creator 3.8.8 Undo/Prefab/Scene smoke test còn phải kiểm tra. CI hiện test graph và mock runtime.

Manual smoke: tạo 2 Junction A→B/C và B→C, kiểm tra mode Shortest Route chọn tuyến ngắn, thử thay ExitDirection và Max World Gap, xác nhận onSwitch trả đúng entry/exit index.

## Phase 3.2a — Connector diagnostics / Snap Endpoint (Editor)

Trong Inspector của **Spline Junction** đã có mục **Connector validation / endpoint snap**.

1. Sau khi gán `Connections`, nhấn **Check Connectors**. Công cụ đọc link có SplineContainer hoạt động và đo trên toàn bộ các cặp: `gap` theo world units, `axisAngleDeg` (góc giữa trục tangent không xét dấu), `orientation` = `same` hoặc `opposed`. Kết quả hiển thị số cặp vượt `Position tolerance = 0.1` world units và `Angle tolerance = 15°`, cùng cặp có khoảng cách lớn nhất.
2. Nếu cần căn vị trí: đặt **Anchor link #** (mặc định 0) và **Target link #** (mặc định 1), nhấn **Snap Target Endpoint**. Link đích bắt buộc là `progress = 0` hoặc `1` trên một **spline mở khác với spline nguồn**. Chỉ dịch chuyển Knot đầu/cuối tương ứng, không chỉnh bất kỳ Node nào khác và không tự xoay tangent.
3. Với spline XY2D/XZ2D, anchor phải nằm đúng mặt phẳng 2D của target spline. Tọa độ trục ẩn của Knot được giữ nguyên; thao tác ngoài mặt phẳng bị từ chối.
4. Scene script tạo plan và guard trạng thái trước khi ghi. Editor dùng transaction `record:false`, đọc lại và tạo **một snapshot** khi thành công; lỗi ghi hoặc snapshot thì rollback vị trí. Nếu nguồn/Scene đổi, giao dịch bị hủy. Vì chỉ Snap Position, trường hợp tangent lệch góc phải chỉnh bằng gizmos theo cách bình thường sau khi Snap.

Các chỉ số của Junction link là **index gốc trong mảng Connections**, bao gồm nếu có ô trống trước chúng, không phải số thứ tự filtered entries. `Check Connectors` không thay đổi Scene. Nút Snap yêu cầu nút Spline Junction đang được chọn trong Hierarchy.

**Chưa hoàn thành:** tự động Align Tangent / C1 continuity, snap ở marker nằm giữa đường, snap Knot thuộc spline đóng, gộp connector graph, route cache, auto-stop khi follower đến đích và Creator 3.8.8 native Undo/Prefab smoke test.

## Phase 3.2b1 — Align Tangent G1 / C1 at endpoints (preview)

Trong Inspector `Spline Junction → Connector validation / endpoint snap`: chọn Anchor link # / Target link #, **Snap Target Endpoint** trước, sau đó chọn Tangent **G1** hoặc **C1**, chọn hướng `Same` hoặc `Opposed`, nhấn **Align Tangent**.

- Anchor và target phải là **hai spline mở khác nhau**, kết nối đúng ở `progress = 0` hoặc `1`, cách nhau tối đa **0.1 world units**. Nếu xa hơn, Snap Position trước.
- Chỉ **Knot đích** được phép sửa, và Knot này **phải đang ở TangentMode.Broken**. Nếu đang AutoSmooth/Linear/Mirrored/Continuous, phải chuyển sang Broken một cách chủ động trong Inspector; plugin không âm thầm đổi mode hoặc ghi đè nhánh tangent còn lại.
- G1: căn vector đạo hàm theo world direction của anchor, giữ nguyên **world-space magnitude** của handle target (độ dài tiếp tuyến gốc). Target 0-length không hỗ trợ G1.
- C1: căn cùng trục và sao chép **world-space cubic control vector length** của endpoint anchor (tương đương độ lớn đạo hàm `dP/du = 3 × handle` theo tham số từng đoạn Bezier, **không** tương đương matching velocity theo normalized arc distance khi độ dài đoạn khác nhau).
- `Same` căn hướng tăng progress của spline đích trùng với hướng tăng progress spline nguồn; `Opposed` đảo hướng (hữu ích khi switch đảo chiều). Hướng `Reversed` của hai spline được xử lý khi xác định Tangent In/Out gốc.
- Nếu target có `TangentInHandle`/`TangentOutHandle` đúng loại, thao tác sửa **position của child handle node đó**; không ghi vào vector field bị handle override. Với Knot không có handle node, ghi chính trường serialized tangent. Rotation của Knot, parent transform và nonuniform scale được xét khi đổi vector World → local.
- XY2D/XZ2D không căn một hướng nằm ngoài mặt phẳng target. Không dịch chuyển Knot position và không sửa tangent đầu kia. Scene guard giữ nguyên source, orientation, Knot hierarchy, handles khác và scene identity.
- Editor dùng `record:false`, read-back xác nhận giá trị, **một Scene snapshot** khi thao tác thành công, rollback target field nếu write/snapshot lỗi; nếu đã chuyển Scene, không viết rollback sang Scene mới.

**Giới hạn:** không hàn hình học hoặc road mesh, không dùng cubic refit để giữ curvature bên trong một đoạn sau khi sửa tangent, chưa áp dụng tangent align cho interior link hoặc closed spline. G1/C1 mô tả tính liên tục tại **hai vị trí endpoint đã trùng nhau**, không bảo đảm toàn bộ Junction mesh trơn. Kiểm tra Undo/Redo, Prefab override và save/reopen vẫn phải thực hiện trực tiếp trong Cocos Creator 3.8.8.

## Phase 3.3 — Runtime route arrival & optional auto-stop

`SplineAnimate` có thêm `Stop On Route Arrival` (mặc định **false**, giữ chuyển động cũ) và danh sách Inspector `On Route Arrived`. Khi `Junction Mode = Shortest Route` và `Route Destination` đúng bằng spline hiện tại, follower nhận biết lúc di chuyển qua `Route Destination Progress` (chuẩn hóa khoảng cách arc 0–1), cắt frame tại **chính mốc** và phát sự kiện một lần. Tính năng hoạt động khi tuyến đi qua Junction khác trong cùng frame, đi tiến/lùi, hoặc spawn trực tiếp trên vị trí đích.

Nếu `Stop On Route Arrival = true`, `SplineAnimate` đặt trạng thái playing=false tại mốc, không di chuyển quá. Nếu false, sự kiện vẫn phát nhưng follower tiếp tục qua đích; không bị gọi lại mỗi vòng Loop/PingPong. `On End Reached` / `On Beginning Reached` vẫn được phát nếu đích nằm ở biên 0/1.

Các API runtime:
```ts
follower.followRouteTo(roadC, 0.8, true); // yêu cầu mới: dừng ở mốc
follower.AddOnRouteArrivedEvent((event) => {
    console.log(event.spline, event.progress, event.direction, event.stopped);
});
follower.RemoveOnRouteArrivedEvent(callback, optionalTarget);
console.log(follower.routeArrived, follower.isPlaying);
```

Cũng có `onRouteArrived` (`EventHandler[]`) và Node event `spline-route-arrived`, payload `{follower,target,spline,progress,direction,stopped}`.

Gọi `followRouteTo`, `restart`, `seek` hay `setCurrentSpline` sẽ re-arm cho một lượt đến đích mới. Chỉnh đích/progress qua Inspector cũng sẽ phát lại khi đi tới đích mới. `play()` sau khi dừng **không tự re-arm** cùng đích để tránh duplicate. Chế độ Off/Manual/FirstOther/RoundRobin và Scene Editor preview không phát On Arrived.

**Giới hạn:** Tính năng này chỉ xử lý khi follower **thực sự đi tới mốc** theo hướng di chuyển trên spline đích; nếu đích nằm phía sau mà không có route reverse hợp lệ, không teleport hay tự quay đầu. Không có global route distance caching, traffic reservation hoặc báo route-unreachable tự động. Kiểm chứng Cocos Creator 3.8.8 trong runtime thật vẫn cần bổ sung.

## Phase 3.4 — Bounded Route Cache & automatic invalidation

`planSplineRoute()` / `nextShortestJunctionExit()` vẫn giữ nguyên signature và kết quả. Graph được compile một lần khi network topology không đổi và sử dụng chung giữa các follower; cùng điểm đầu/đích, chiều di chuyển và các tùy chọn thì kết quả Dijkstra được cache. Khi follower đi tới một Junction khác hoặc đổi progress, phần graph có thể được tái sử dụng, còn shortest-path được tính cho truy vấn mới.

**Khóa thay đổi:** tham chiếu đối tượng component/Node, Scene Node UUID, danh sách active+enabled Junctions, thứ tự/nguồn các Connections, `positionMode`, `progress`, `distance`, `exitDirection`, SplineContainer `enabled/count/closed/reversed/dimension/length`, `getRevision()` (Knot geometry/handles) và `node.worldMatrix` (kể cả parent transform và nonuniform scale). Đổi link/mesh/transform hoặc bật/tắt Junction sẽ tạo snapshot mới ở lần truy vấn tiếp theo. Nếu spline adapter không có geometry revision hoặc worldMatrix, cache tự bỏ qua (fail-safe, không giữ hình học cũ).

- Cache bounded LRU: tối đa **4 graph snapshots**, mỗi snapshot có tối đa **64 route queries** (gồm kết quả không có tuyến, `null`). Không dùng timer, không cần vòng Editor update.
- Kết quả route được clone thành object/steps mới, Maps của SplineContainer/Junction cũng được clone khi trả ra, nên UI/gameplay sửa route preview không làm bẩn dữ liệu cache.
- `invalidateSplineNetworkCache()` có thể được gọi từ gameplay/tooling khi thay đổi network bằng cơ chế không tác động tới `getRevision()` hoặc muốn giải phóng cache. `getSplineNetworkCacheStats()` trả về `{snapshots,paths,graphBuilds,graphHits,routeComputes,routeHits}` để so sánh hiệu năng.
- **Chưa chuyển sang world-distance routing**: chi phí route vẫn là local arc length; worldMatrix dùng để vô hiệu hóa điểm nối và kiểm tra `maxWorldGap`.
- Không cache riêng `SplineAnimate` để tránh lưu graph cũ sau khi đổi Scene. Registry global và các object Node có giới hạn số lượng phần tử trong LRU.

Native Cocos Creator 3.8.8: thử 2 follower chung route, gọi `getSplineNetworkCacheStats()` trước/sau crossing; di chuyển spline parent Node, sửa Knot, đổi Junction connections, bật/tắt Junction, xác nhận route được dựng lại và `On Route Arrived` không phát sai. CI mock chưa thay thế kiểm thử native Editor/Prefab.

## Phase 3.5 — World-distance Routing (opt-in)

Bổ sung `costSpace: 'local' | 'world'` trong `planSplineRoute`, `nextShortestJunctionExit` và `SplineAnimate → Junction routing → Route Cost Space`. **Local (0)** vẫn là mặc định, giữ đúng logic và đơn vị chi phí của scene cũ. **World (1)** dùng chiều dài cung đo theo tọa độ thế giới để chọn đường ngắn nhất, kể cả khi các spline bị scale, rotate hoặc có parent transform không đồng đều.

Cách tính: mỗi spline lấy mẫu các vị trí World theo **normalized LOCAL arc progress** trong khoảng 0..1, số mẫu `min(4096, max(64, segmentCount × min(samplesPerCurve, 64)))`. Tích lũy khoảng cách 3D giữa các mẫu, sau đó nội suy tổng quãng đường World ở các mốc Junction, điểm đầu và điểm đích. Độ dài dùng **polyline approximation**, không phải tích phân liên tục chính xác. Với spline nhiều curvature hoặc scale mạnh, tăng Samples Per Curve để giảm sai số; hệ thống vẫn giới hạn tối đa 4096 mẫu.

- `distance` trong từng travel step, `route.distance` và `route.cost` dùng **world units** khi World được chọn; Local vẫn sử dụng đơn vị local. `transferPenalty` tính bằng cùng đơn vị với costSpace đang chọn, không cộng world gap vào chi phí (gap chỉ là bộ lọc khi bật `maxWorldGap`).
- Chiều chạy (Forward/Backward), Closed seam, `exitDirection`, `On Route Arrived` và `Stop On Route Arrival` giữ nguyên.
- Graph World/Local được cache bằng **các snapshot khác nhau**; mỗi snapshot dùng cùng quy tắc LRU và invalidation của Phase 3.4. Thay đổi Knot, parent world matrix, Connections hoặc costSpace sẽ tính lại chi phí tương ứng.
- Khi World shape bị suy biến (chiều dài gần bằng 0 do scale), hoặc sampling trả về NaN/Infinity, route bị từ chối an toàn, không áp dụng nhánh sai.
- Với rất nhiều spline và follower, lần build graph World đầu tiên có chi phí cao hơn Local do lấy mẫu; subsequent queries tái dùng snapshot nếu chưa có sửa đổi.
- Cocos Creator 3.8.8 cần smoke test ở runtime: spline đường thẳng với Scale X=3/Scale Y=1, đường cong có parent rotation+scale, spline đóng, hai đường thay thế B/C với scale khác nhau; kiểm tra Route Cost Space=Local chọn B nhưng World chọn C, đồng thời việc thay parent transform khiến cache invalidated.

Ví dụ gọi trực tiếp:

```ts
const worldRoute = planSplineRoute(roadA, .25, roadC, .8, {
  costSpace: 'world', startDirection: 1, transferPenalty: .01,
  maxWorldGap: .2,
});
console.log(worldRoute?.distance); // approximated world-space arc distance
follower.routeCostSpace = RouteCostSpace.World;
follower.followRouteTo(roadC, .8, true);
```

`RouteCostSpace` được export từ `SplineAnimate.ts`. Tính năng này **không** thay đổi logic di chuyển/constant speed của follower: chỉ thay trọng số lựa chọn nhánh.

## Phase 3.6a — Route diagnostics & opt-in Junction exit capacity

- `inspectSplineRoute(start, startProgress, end, endProgress, options)` trả về trạng thái `reachable`, `unreachable` hoặc `invalid`, thông báo, route tùy chọn và các chỉ số `junctionCount`, `linkCount`, `saturatedExits`. Dùng `SplineAnimate.inspectRouteTo(destination, progress)` để xem chẩn đoán từ trạng thái/hướng hiện tại của follower. Chẩn đoán chỉ đọc, không gọi On Reach/On Switch và không giữ slot.
- Trên **SplineJunction → Connections[] → Max Followers**, đặt `1..4096` để giới hạn số **follower đã được cấp quyền chuyển vào link đích**; `0` (mặc định) là unlimited. Chỉ những `SplineAnimate` có bật **Enable Traffic Capacity** mới bị kiểm soát và tính vào hạn mức. Do đó tính năng này có thể bật từng follower mà không thay đổi scene cũ.
- Khi link đích đã đầy, follower opt-in vẫn ở nguyên source spline, dừng đúng Junction marker, phát Node event `spline-traffic-blocked` một lần cho mỗi lần vào trạng thái chờ, và thử lại trong các frame sau. Follower vẫn ở `isPlaying=true` và `isWaitingForTraffic=true` trong thời gian chờ; không chạy xuyên qua điểm nối. Khi giải phóng slot, follower chuyển spline theo chính cơ chế hiện có rồi tiếp tục thời gian còn lại trong frame. On Reach không bị gọi lại mỗi frame.
- Slot được giữ khi follower đã vào một link giới hạn, kể cả lúc pause hoặc Stop On Route Arrival. Slot trả lại khi chuyển sang link khác (nguyên tử, nếu đích đầy thì giữ slot cũ), khi `onDisable/onDestroy/restart/seek/setCurrentSpline`, hoặc chuyển sang exit unlimited. `getSplineTrafficOccupancy(junction, exitIndex)` trả số follower đang giữ slot. Các follower không opt-in không tính vào occupancy.
- Route graph **không loại bỏ** link đầy khi tính đường ngắn nhất: vì slot có thể được giải phóng, `inspectSplineRoute` vẫn trả `reachable` với `saturatedExits>0`. Nếu thay link đích hoặc xóa Junction trong lúc chờ, follower hủy chờ và không chuyển sang link không còn hợp lệ. `ShortestRoute` tính lại exit khi thử lại để hỗ trợ thay đổi destination.
- Giới hạn hiện tại: đây là admission control **theo destination link**, không phải phát hiện va chạm vật lý, traffic simulation, queue ưu tiên/fairness, hay khống chế tổng số object trực tiếp sinh trên spline. Không có thời gian chờ dự kiến và không có route rerouting tự động để tránh link đầy. Nếu follower tắt traffic trong khi đang chờ, chờ được hủy; follower tiếp tục spline nguồn. Không dành cho multiplayer authoritative replication.
- Chưa xác nhận Creator 3.8.8 runtime/native: kiểm tra đồng thời 3 follower ở Junction có Max Followers=1, pause/disable follower đầu, thay Connections trong Play, route arrival và Scene reload; sau đó kiểm tra chỉ số occupancy, On Switch, On Arrived.

## Phase 3.6b — FIFO traffic queues & congestion-aware alternative routing

**FIFO admission:** Trên mỗi `SplineJunctionLink` có `Max Followers` (0 = unlimited). Với follower có `Enable Traffic Capacity = true`, các yêu cầu vào exit đã đầy được xếp vào hàng chờ theo **thứ tự lần đầu bị chặn** (First In First Out). Khi slot trống, follower ở đầu hàng được ưu tiên cấp slot trước follower mới hoặc follower update sớm hơn. Không xếp trùng khi cùng follower retry; sửa destination, reverse, seek, restart, disable/destroy hoặc xóa Junction sẽ hủy hàng chờ.

- `follower.isWaitingForTraffic`: có đang chờ hay không; `follower.trafficQueuePosition`: vị trí 1-based (0 nếu không chờ). `getSplineTrafficQueueLength(junction, exitIndex)` trả số follower đang chờ một exit. `inspectSplineRoute(...).waitingFollowers` là tổng người chờ trên các Junction đang bật.
- Admission là **atomic** giữa các exit: follower giữ slot cũ khi lối kế tiếp đã đầy, và chỉ nhả slot cũ khi được nhận vào exit đích. `releaseJunction()` trả tất cả slot và dọn tất cả hàng chờ khi Junction disable/destroy.
- `SplineAnimate → Enable Traffic Capacity → Reroute Around Traffic` (mặc định false) chỉ áp dụng cùng `Junction Mode = Shortest Route`. Khi lối đi ngắn nhất đang đầy hoặc đã có người xếp trước, route planner thử một tuyến hợp lệ khác bằng cách loại **các destination exits tạm thời không thể cấp slot** ở thời điểm đó. Chế độ Local/World, direction và maxWorldGap giữ nguyên. Nếu lối khác đi được, follower chuyển vào đó và phát Node event `spline-traffic-rerouted`; nếu không, follower đứng ở Junction và xếp hàng FIFO trên exit ban đầu.
- Một follower đã chờ cũng tính lại tuyến khi retry. Nếu đường tắc được giải phóng, follower đầu hàng nhận slot. Nếu vừa xuất hiện đường khác hợp lệ, follower có bật reroute có thể rời hàng cũ để sử dụng đường đó.
- Route cache tách kết quả với tập `excludedExits` (sắp xếp ổn định), không xóa/sửa graph chung. Vì vậy các truy vấn route bình thường không bị ảnh hưởng bởi các truy vấn traffic.
- Node events: `spline-traffic-blocked` phát lúc bắt đầu chờ, payload thêm `queuePosition`; `spline-traffic-rerouted` khi chọn nhánh thay thế. `onReach`, `onSwitch`, `onRouteArrived` vẫn theo đường đi thực tế, không spam khi đứng chờ.

**Giới hạn:** FIFO chỉ công bằng giữa các follower được quản lý bởi cùng runtime instance; không kiểm soát thứ tự tick từ mạng multiplayer, không dự đoán thời gian hết tắc, không mô phỏng xe cộ/đo khoảng cách an toàn giữa follower. Slot hiện chỉ được nhả khi chuyển link, teleport hoặc lifecycle, không tự động nhả khi một follower đi ra khỏi đoạn hình học đã vượt qua Junction. Reroute không chạy liên tục mỗi frame cho follower đang di chuyển; chỉ chạy tại lúc cần đổi spline hoặc chờ slot. Trường hợp Scene save/reopen, nested Prefab và nhiều follower trong Cocos Creator 3.8.8 vẫn cần test trực tiếp.

## Phase 3.6b2a — Safe headway along shared spline (opt-in)

`SplineAnimate` bổ sung mục Inspector **Follower headway (opt-in)**:

- `Enable Headway` (mặc định **Off**): chỉ các follower bật tùy chọn này mới đăng ký vật cản cho nhau. Follower đang `pause()` vẫn giữ chỗ, cho tới khi được `onDisable()`, `onDestroy()` hoặc tắt Enable Headway.
- `Headway World Gap` (mặc định 2 world units): khoảng cách tối thiểu theo **chiều dài cung của SplineContainer trong World**, không phải khoảng cách đường thẳng Euclidean hoặc local-progress.
- `Headway Brake Distance` (mặc định 4 world units, 0 = hard clamp): khi khoảng cách an toàn còn lại nhỏ hơn ngưỡng này, giảm bước di chuyển tối đa tỉ lệ với khoảng cách còn lại. Nếu đã hết khoảng cách an toàn, follower đứng chờ mà `isPlaying` vẫn true, tự đi tiếp khi xe phía trước tiến lên.

Mỗi frame, follower đồng bộ spline/progress/hướng vào `splineHeadwayRegistry`; trước khi xử lý Trigger, Junction hoặc On Arrived, bước cập nhật bị giới hạn ở mốc an toàn. Nếu bước ngắn hơn yêu cầu, thời gian còn lại trong frame được bỏ qua để không vượt quá vật cản khi chạy tốc độ cao hoặc `dt` lớn. Tính toán dùng world arc polyline samples như tính năng World-distance Routing và có cache theo `getRevision()` + worldMatrix của spline. Với closed spline, khoảng cách được kiểm tra qua vòng nối progress 1→0 hoặc 0→1 theo hướng chạy; hỗ trợ Forward/Backward, World scale và parent transform.

Runtime API: `follower.isHeadwayBlocked` (true khi không thể tiến thêm), Node events `spline-headway-blocked` và `spline-headway-cleared` (chỉ phát khi trạng thái thay đổi; payload gồm follower, spline, leader, nearestWorldGap, requiredWorldGap). Registry singleton `splineHeadwayRegistry` nằm trong Core/SplineHeadway; chỉ dùng trong gameplay, không dùng Editor preview.

Ví dụ test:

```ts
leader.enableHeadway = true;
follower.enableHeadway = true;
follower.headwayWorldGap = 2;
follower.headwayBrakeDistance = 4;
follower.node.on('spline-headway-blocked', (e) => console.log(e.leader));
```

**Giới hạn quan trọng:** Đây là headway 1 chiều dọc centerline của **cùng SplineContainer**, không phải collision detection 3D: không xét chiều dài/width vehicle, các đối tượng không có SplineAnimate opt-in, các spline khác nhau, offset/lane geometry, nút giao cắt vật lý, đoạn spline tự giao, vật thể đi ngược trên lane khác hay đường link teleport. Follower xuất hiện ban đầu quá gần nhau không được tách vật lý; chỉ ngăn di chuyển *tiến thêm*. Với scene có nhiều lane dùng chung centerline, tính năng có thể hạn chế xe thuộc lane khác nhau. Cần phối hợp traffic reservation hiện có để xử lý chuyển nhánh và kiểm tra trực tiếp trong Creator 3.8.8 trước khi dùng ở production. Các hạng mục traffic lights, priority, server authority và collision 3D vẫn chưa được triển khai.

## Phase 3.6b2b1 — Manual Traffic Signals & Priority Queue

**SplineJunction → Connections → Traffic Signal** có hai trạng thái:

- `Green = 0` (mặc định): Cho phép admission, nhưng vẫn phải thỏa `Max Followers` và hàng chờ ưu tiên. `Red = 1`: chặn tất cả follower có `Enable Traffic Capacity = true` xin vào **exit đó**, kể cả khi `Max Followers = 0`. Follower giữ nguyên tại marker, xếp hàng và retry khi Green.
- Từ script có thể điều khiển bằng `junction.setTrafficSignal(exitIndex, JunctionTrafficSignal.Red)` và đọc lại bằng `junction.getTrafficSignal(exitIndex)`. Phương thức `setTrafficSignal` trả boolean: false với index/state không hợp lệ hoặc khi state không đổi; thay đổi thành công phát Node event `spline-traffic-signal-changed` với `{junction,exitIndex,previous,state}`. Chỉ cập nhật property serialized của link; người dùng có thể tự xây controller đèn thời gian từ gameplay script.
- Trên `SplineAnimate` bật **Enable Traffic Capacity**, đặt **Traffic Priority 0..10** (mặc định 0). Hàng chờ của mỗi Junction exit xét mức ưu tiên cao trước; **cùng mức ưu tiên vẫn FIFO**. Khi priority đổi trong lúc đang đợi, follower được sắp xếp lại khi retry; không cướp slot đã cấp cho follower khác. Chờ Green không tự pause playback, nên `isPlaying` vẫn true.
- **Reroute Around Traffic** áp dụng cho cả exit đang Red và exit Green đã đầy/hàng đợi ưu tiên cao. Nếu có đường thay thế hợp lệ và không bị chặn, follower có thể chuyển sang exit đó thay vì xếp hàng. Tuyến loại trừ được cache riêng theo tập `excludedExits`; không sửa Network Graph hoặc link serialized.
- `inspectSplineRoute(...).redExits` đếm số exit Red trong các Junction hoạt động. `getSplineTrafficQueueLength` và `trafficQueuePosition` vẫn dùng như Phase 3.6b1. Payload `spline-traffic-blocked` có thêm `trafficSignal` và `trafficPriority`.

Ví dụ runtime:

```ts
import { JunctionTrafficSignal } from './Components/SplineJunction';
junction.setTrafficSignal(1, JunctionTrafficSignal.Red);
// sau khi đường thông:
junction.setTrafficSignal(1, JunctionTrafficSignal.Green);
ambulance.enableTrafficCapacity = true;
ambulance.trafficPriority = 10;
```

**Tương thích:** `Traffic Signal = Green`, `Traffic Priority = 0`, `Enable Traffic Capacity = false` theo mặc định. Scene cũ không chịu Red/priority trừ khi chủ động opt-in traffic. Red không thu hồi slot của xe đã đi qua; chỉ giới hạn lượt admission **tiếp theo**.

**Giới hạn:** Đây là tín hiệu **điều khiển bằng tay/script**, chưa có chu kỳ đèn tự động, yellow clearance, conflict matrix giữa các exit, right-of-way theo hướng tiếp cận, fairness chống starvation khi liên tục xuất hiện xe ưu tiên cao, vật lý 3D hay multiplayer authoritative. Cần smoke test trong Creator 3.8.8 với Prefab overrides, Undo, editor save/reopen và event listener khi script đổi trạng thái.

## Phase 3.6b2b2a — Automatic Traffic Light Controller (preview)

Có **Add Component → Splines → Spline Traffic Controller** (class `Splines.SplineTrafficController`). Thêm vào cùng Node của `SplineJunction` hoặc kéo Junction vào trường `Junction`. Controller **không tự thêm vào Scene cũ** và hoàn toàn không thay đổi các Junction đang sử dụng điều khiển thủ công. Chỉ các follower bật `Enable Traffic Capacity` mới tuân thủ đèn.

Mỗi `Phase` có `Green Exits` (mảng **chỉ số gốc** trong `SplineJunction.connections`), `Green Seconds` và `Yellow Seconds`. Chỉ các exit thuộc phase được Green/Yellow; các exit còn lại đều Red. Sau Green, exit đó chuyển Yellow (không cấp lượt admission mới), kế tiếp **tất cả exit Red** trong `All Red Seconds` (mặc định 1 giây), rồi mới bật Green của phase tiếp theo. Khi bật controller, lần đầu **All-Red** trong cùng khoảng thời gian clearance trước Phase 0. Không có Green chồng lấn khi chuyển pha, kể cả tick lớn hoặc event từ gameplay.

`Conflicts` là danh sách cặp `First Exit` / `Second Exit` không được Green đồng thời. Bộ lập lịch **bác bỏ cấu hình** khi hai exit thuộc cùng cặp conflict cùng xuất hiện trong một `Green Exits`, hoặc có chỉ số trùng, ngoài phạm vi, thời lượng không hợp lệ hay thời lượng All-Red dưới 0.05 s. Không tự suy ra cặp xung đột bằng hình học: **người tạo Scene phải liệt kê các cặp thực sự giao nhau**. Trong trường hợp không hợp lệ, controller giữ tất cả link ở Red và phát `spline-traffic-cycle-invalid` khi lỗi mới xuất hiện; tự phục hồi từ All-Red khi cấu hình được sửa.

`SplineJunctionLink.trafficSignal` nhận **Green=0**, **Red=1**, **Yellow=2**. Yellow giữ nguyên lịch pha quan sát được, nhưng admission và reroute xem như không mở đường. `inspectSplineRoute().yellowExits` cung cấp số exit đang Yellow; `redExits` vẫn đếm các exit Red.

### Runtime API và events

```ts
import {SplineTrafficController} from './Components/SplineTrafficController';
const controller = trafficNode.getComponent(SplineTrafficController)!;
controller.pauseCycle();     // mọi exit Red cho tới khi resume
controller.resumeCycle();    // restart từ All-Red clearance
controller.restartCycle();   // reset clock/phase về All-Red
console.log(controller.stage,controller.phaseIndex,controller.remainingSeconds);
console.log(controller.validationError,controller.isCycling);
```

Node gắn controller phát `spline-traffic-cycle-stage` với payload `{controller,junction,stage,phaseIndex,remainingSeconds}` khi đổi pha; `spline-traffic-cycle-invalid` khi mới phát hiện cấu hình lỗi. Junction vẫn phát `spline-traffic-signal-changed` cho từng exit thay đổi màu. Chạy trong Play/runtime; **Editor preview không chạy đồng hồ pha**.

Controller có quyền điều khiển các exit đang quản lý: nếu gameplay script tự đổi màu manual trong khi controller đang chạy, ở tick sau nó sẽ được đặt về màu của phase hiện tại. Tắt/xóa controller sẽ **khôi phục trạng thái thủ công trước khi controller chạy**, ghi nhớ theo danh tính `SplineJunctionLink` chứ không phải chỉ số mảng. Hai controller cùng tham chiếu một Junction không được phép cùng điều khiển: controller đến sau từ chối ghi cho đến khi controller đầu nhả quyền.

### Test gợi ý

Tạo Junction có 3 Connections. Phase 0: `Green Exits = [0]`, Green=2s, Yellow=1s; Phase 1: `Green Exits = [1,2]`, Green=2s, Yellow=1s; All-Red=1s; Conflicts=`(0,1)`. Khi Play: 0–1s toàn Red, 1–3s exit 0 Green, 3–4s exit 0 Yellow, 4–5s toàn Red, 5–7s exits 1 và 2 Green, 7–8s Yellow, 8–9s toàn Red, 9s quay về Phase 0. Đổi `Phase 0 Green Exits = [0,1]` khi Play: cấu hình bị chặn và tất cả Red.

**Giới hạn:** Chưa có tự động lựa chọn pha theo lưu lượng, minimum yellow clearance theo tốc độ xe, controller vật lý vùng giao cắt hoặc tính toán conflict từ road mesh. Đây là **tín hiệu điều tiết admission**: nó không ngăn một xe đã được cấp slot tiếp tục chạy, không preempt slot, không phối hợp traffic lights giữa các Junction. CI dùng mock Cocos; cần thử thêm trong Creator 3.8.8 với serialization của nested Phase/Conflict arrays, Prefab override, Undo/Redo và hot reload.

## Phase 3.6b2b2b1 — Adaptive Traffic Controller (preview)

Trong **SplineTrafficController → Adaptive queue demand**, bật `Adaptive Traffic` (mặc định **false**). Chế độ Fixed Cycle của Phase 3.6b2b2a giữ nguyên nếu tắt. Khi bật, controller đo nhu cầu bằng **số follower opt-in đang thực sự xếp hàng** qua `splineTrafficGate.waiting(junction, exitIndex)`. Với một Phase chứa nhiều exit, nhu cầu là tổng số người chờ của từng exit thuộc Phase. Controller không quét toàn Scene hoặc giả định có xe ở đầu đường.

- `Min Green Seconds` (mặc định **2**) — không chuyển sang Yellow trước khi Phase hiện tại đã Green tối thiểu khoảng thời gian này.
- `Max Green Seconds` (mặc định **15**) — giới hạn Green tối đa cho một Phase; khi chỉ một nhóm có nhu cầu, Green có thể kéo dài đến giới hạn này.
- `Max Demand Wait Seconds` (mặc định **30**) — ưu tiên các Phase có nhu cầu liên tục bị bỏ qua. Đây là **ngưỡng lập lịch theo nhu cầu của một Phase**, không phải bảo đảm mỗi follower được cấp slot trong 30 giây (có thể bị chặn bởi Max Followers/Traffic Signal/các controller khác).
- `Green Seconds` của mỗi Phase là thời gian Green thông thường trong Adaptive: clamp giữa Min/Max. Khi không có nhu cầu nào, controller quay vòng qua các Phase theo thứ tự cấu hình; khi có nhu cầu, chọn nhóm có hàng đợi, ưu tiên số người chờ nhiều, trừ khi một nhóm đã chờ quá ngưỡng. Cùng mức xét theo thời gian chờ rồi theo vòng tuần tự để tránh phụ thuộc update order.

Một Phase bắt buộc **Yellow → All-Red → Green** khi thay nhóm, kể cả có nhu cầu ưu tiên cao. `Yellow Seconds` được phép bằng 0 theo config hiện tại (khi đó chuyển trực tiếp sang All-Red); `All Red Seconds` luôn tối thiểu 0.05. Một tick có `dt` lớn được xử lý giới hạn tối đa 120 giây để tránh bù một lượng lớn đèn ảo khi app vừa resume; chỉ trạng thái cuối được áp lên Junction, không phát các đợt Green trung gian. Nếu cấu hình Adaptive không hợp lệ (Min/Max Green, Max Demand Wait) thì **All-Red** và error event giống fixed mode; sửa config sẽ khởi động lại từ All-Red.

Các API đọc trên controller: `phaseDemand: readonly number[]` và `phaseDemandAges: readonly number[]`, `stage`, `phaseIndex`, `remainingSeconds`. `restartCycle()`/`resumeCycle()` reset lượt chọn và All-Red mở đầu. Scene old/prefab không bị thay đổi vì `adaptiveTraffic=false` là mặc định. Để chương trình hoạt động với nhu cầu thật, bật `Enable Traffic Capacity` trên follower và cấu hình `Traffic Signal`/Max Followers tại Junction.

**Không bao gồm:** tự tính xung đột bằng mesh, cảm biến xe chưa tới Junction, ưu tiên dựa trên tổng số xe trên spline, điều phối toàn thành phố hoặc hard guarantee thời gian đợi khi capacity không giải phóng. Cần kiểm chứng Creator 3.8.8 với timer lifecycle, pause/resume, Prefab, multi-Junction và dữ liệu Scene thực tế.

## Phase 3.6b2b2b2a — Read-only 3D Conflict Probe & Logical Headway Lanes

**Traffic conflict probe (Cocos Editor & runtime):** trên Node chứa `SplineTrafficController`, nhấn **Check 3D Conflict Candidates** trong custom Inspector hoặc gọi `controller.diagnoseConflicts()`. Kết quả là bản phân tích **chỉ đọc**: `candidates`, `missingPairs`, `unsafePhases`, `skipped`, `ambiguousExits`, `validExits`, `sampledTrajectories`, `comparisons`. Không cập nhật các `Conflict Pairs`, đèn, Phase, Knot hay Mesh và không ghi Scene Undo snapshot.

- Tại mỗi Junction Connection, lấy mẫu **16 đoạn downstream centerline World** từ `getProgress()` theo `Exit Direction = Forward/Backward`, trong phạm vi `Conflict Probe Lookahead` mặc định **20 world units**. Bỏ qua **Conflict Probe Ignore Origin** mặc định **1 world unit** quanh điểm bắt đầu vì các nhánh của Junction thường trùng nhau tại tâm; đánh dấu `Preserve` là *uncertainDirection* và thử cả Forward/Backward khi khả thi. Đây là cảnh báo, không thể biết hướng follower lúc chạy.
- Sử dụng khoảng cách gần nhất **giữa hai đoạn 3D** (xét cả độ cao Y, nonuniform scale, parent transforms), ngưỡng `Conflict Probe Tolerance` mặc định **0.75 world units**. Vì vậy tuyến cầu vượt đủ xa theo trục Y không bị coi là giao cắt chỉ bởi hình chiếu XZ. Có thể phát hiện các đoạn gần nhau/chồng lên nhau, không chỉ đúng giao điểm hình học. Phân tích giới hạn tối đa **32 Connections** và **64 trajectory directions** để giữ công việc bounded.
- `missingPairs` là những cặp exit gần nhau nhưng chưa được khai báo trong `Conflicts` (thứ tự cặp không quan trọng). `unsafePhases` là chỉ số Phase đang cho hai exit có hình học gần nhau cùng Green, **kể cả cặp đã được khai báo**, giúp tìm ra những pha thiết kế sai trước khi bật controller. Kết quả này là đánh giá hình học độc lập với trạng thái đèn runtime.
- Một Connection bị thiếu/disabled spline, không đủ đường downstream sau khoảng bỏ qua, bị suy biến World scale hoặc có tiến trình/samples không hữu hạn sẽ xuất hiện trong `skipped` kèm lý do. Kết quả **không bao giờ tự thêm cặp conflict** bởi tính xấp xỉ và nguy cơ false positives/false negatives.
- Để test đáng tin: đặt `Exit Direction` tường minh; mô hình Junction bao gồm các mốc đường tiếp cận thực, kiểm tra độ cao cầu vượt/đường hầm và xác nhận từng cảnh báo. Không suy đoán chiều rộng road, Mesh/Collider, biển báo, logic ưu tiên, hình học offset/làn, giao cắt trên đường không nằm trong khoảng lookahead hay va chạm của phương tiện. Tránh xem báo cáo này là chứng nhận an toàn giao thông.

**Logical lane awareness (SplineAnimate):** trường `Headway Lane ID` có miền **0–31**, mặc định **0**. Headway World Gap/Brake Distance chỉ áp dụng giữa các follower đã bật `Enable Headway` **trên cùng `SplineContainer` và cùng Lane ID**. Chỉnh Lane ID khi chạy sẽ cập nhật registry vào lần update tiếp theo; khi disable/destroy follower được xóa khỏi registry. Các follower đặt Lane ID khác nhau có thể vượt nhau theo cùng centerline nhưng **chỉ về mặt headway bookkeeping**, plugin **không** tự tạo vật thể ở làn đường vật lý, không dời node offset, không dự đoán va chạm 3D. Với Scene cũ, Lane ID 0 giữ nguyên hành vi trước đó.

Smoke tests trên Creator 3.8.8: hai spline cắt chữ X ở cùng độ cao → báo missing conflict; tăng World Y một spline > tolerance → không báo; đổi scale/parent của spline → probe cập nhật; chọn `Preserve` → cảnh báo uncertain; báo cáo read-only không sửa Scene; hai follower cùng spline lane 0 và lane 1 → không tự cản nhau; hai follower lane 1 → giới hạn headway hoạt động.

## Phase 3.6b2b2b2b1 — Physical lane centers and opt-in swept-sphere follower proximity

**Physical lane placement (SplineAnimate)**: bật `Enable Lane Placement` để cộng offset của tâm làn vào `Spline Offset X` trước khi xoay theo spline-frame World. `Lane Count` mặc định 2 (1..32), `Lane Width` mặc định 3.5 World units và `Headway Lane ID` là chỉ số làn từ 0 đến `Lane Count-1`. Công thức: `lateral = (laneId - (laneCount - 1)/2)*laneWidth`. Ví dụ 2 làn: Lane ID 0 ở -1.75, Lane ID 1 ở +1.75 theo trục Right của spline. Thiết lập không thay đổi Road Mesh: muốn đường và xe trùng nhau cần tự thiết lập tổng bề rộng `SplineRoad` (vd 2 làn × 3.5 = 7 units), bề rộng shoulder/curb riêng. Hệ thống vẫn cộng `Spline Offset`, `World Offset`, spline modifiers như trước; khi `Constant Speed with Offset` bật, chiều dài đường chạy đã offset tính cả làn được cache theo lane offset + spline revision + world transform. Editor preview nhìn thấy vị trí làn; không chạy event gameplay.

`Enable Lane Placement` mặc định **Off**, vì vậy các scene trước đó và follower chỉ dùng Lane ID logic không bị dịch chuyển. Nếu bật nhưng `Lane Count/Width/Lane ID` không hợp lệ, vị trí an toàn quay về offset 0 thay vì sinh NaN và `follower.laneLayoutValid` trả `false`; chỉnh lại Inspector để đúng. `Headway Lane ID` vẫn chia nhóm headway trên cùng spline, dù chưa bật placement vật lý.

**World proximity (SplineAnimate)**: bật `Enable Proximity Avoidance` (mặc định Off) cho **cả follower cần tránh và các follower đóng vai trò vật cản**. Thiết lập `Proximity Radius` (mặc định 0.5 World units) và `Proximity Safety Gap` (mặc định 0.2 World units), đều được xem như mô hình hình cầu quanh vị trí target World. Registry singleton `splineProximityRegistry` ghi nhận vị trí World gần nhất của mỗi follower opt-in, kể cả khi đang `pause()`. Follower sẽ lấy mẫu 16 đoạn trên quỹ đạo World dự kiến của bước update; trước khi xử lý Trigger/Junction/Route Arrival, tính giao của đoạn chuyển động với các hình cầu đứng yên có bán kính tổng `rFollower + rOther + safetyGap` rồi giới hạn bước đi ngay trước va chạm. Có thể phát hiện follower trên **hai SplineContainer khác nhau** tại giao điểm, kể cả khi update dt lớn; khác cao độ World Y và/hoặc lane thực đủ tách sẽ không tự chặn nhau.

`follower.isProximityBlocked` chỉ true khi không thể đi thêm vì khoảng trống an toàn đã hết. Node event `spline-proximity-blocked` và `spline-proximity-cleared` phát **khi trạng thái thay đổi**, payload `{follower,spline,obstacle,nearestWorldDistance,proximityRadius,safetyGap}`. Follower vẫn `isPlaying=true` khi đứng chờ, tự di chuyển tiếp khi vật cản đi ra hoặc bị disable/destroy. Seek/switch/restart cập nhật vị trí đăng ký ngay; disable/destroy giải phóng. Không đăng ký collision trong Editor preview, không thay đổi `Collider`, không tạo physics objects hoặc scene snapshots.

**Giới hạn rõ ràng:** Đây là proximity **xấp xỉ tĩnh trên vị trí đã cập nhật** + hình cầu, không phải rigid-body, continuous collider collision detection theo mesh thực, broadphase spatial index hay hệ thống dự đoán vị trí/velocity nhiều xe. Các follower chưa bật Proximity không được tính làm vật cản. Trong cùng frame, kết quả có thể phụ thuộc thứ tự update vì vị trí snapshot thay đổi tuần tự. Đối tượng vừa teleport chồng lấp có thể dừng đến khi không còn chồng lấp; không có thuật toán tự tách. Đường rất cong hoặc chuyển động khác thường có thể vượt giữa các đoạn lấy mẫu 16 segments. Khi thử trên Creator 3.8.8, kiểm tra ít nhất hai follower ở một giao cắt X, follower tạm dừng trên giao lộ, hai lane song song có thể vượt nhau, cầu vượt chênh Y, đổi Prefab/offset và chuyển Junction.

## Phase 3.6b2b2b2b2a — 3D Spatial Hash Broadphase & Runtime Traffic Telemetry

Khi `SplineAnimate.Enable Proximity Avoidance = true`, các follower đăng ký sphere World vào `SplineProximityRegistry`. **Spatial broadphase** dùng sparse 3D hash grid với kích thước ô mặc định **8 world units**. Vị trí tâm mỗi sphere chỉ nằm trong một ô, nên cập nhật khi follower di chuyển giữa các ô có chi phí thấp và không nhân số bản ghi theo bán kính sphere. Trước khi sweep, follower lấy mẫu một lần đường đi của bước `deltaTime` (mặc định 16 segments), tính AABB bao toàn bộ polyline và nới AABB theo **bán kính follower + safety gap + bán kính lớn nhất của mọi sphere đang đăng ký**. Các center cells giao AABB được lấy làm ứng viên. Chỉ **các ứng viên** mới chạy narrowphase intersection đoạn–sphere.

Nếu số ô bị truy vấn vượt 4096 (hoặc tọa độ không đủ an toàn cho spatial indexing), hệ thống **fallback sang toàn bộ registry** — giữ tính đúng đắn, không bỏ qua va chạm chỉ vì vùng quét quá dài. Nếu sphere thay đổi vị trí, kích thước hoặc bị disable/destroy, index và max radius tự cập nhật; `clear()` dọn toàn bộ index và telemetry. Vì bán kính lớn nhất nằm trong AABB padding, hệ thống tránh false-negative do sphere tâm ngoài đường chạy nhưng vùng chiếm chỗ vẫn giao với quỹ đạo. Phép quét hình học chính vẫn là **swept-sphere xấp xỉ**, không phải Physics Collider solver.

**Inspector:** `Proximity Sweep Samples` trong nhóm `3D proximity sweep (opt-in)`, từ **2–64**, mặc định **16**. Lấy mẫu nhiều hơn giúp bắt góc cong gắt tốt hơn nhưng tăng phép thử và phép lấy vị trí World. Cấu hình tương thích: nếu `Enable Proximity Avoidance` tắt thì không đăng ký follower và không chạy broadphase.

**Runtime telemetry (read-only, không quét toàn Scene):**

```ts
import {getSplineTrafficTelemetry} from './Core/SplineTrafficTelemetry';
const snapshot=getSplineTrafficTelemetry();
console.log(snapshot.junction); // occupied, waiting, activeJunctions, occupiedExits, queuedExits
console.log(snapshot.headwayFollowers);
console.log(snapshot.proximity); // occupants, spatialCells, queries, fallbackQueries,
                                // lastCandidates, lastSegmentTests,
                                // lastSamplePoints, lastVisitedCells,
                                // lastFallback, totalCandidates, totalSegmentTests
```

`splineProximityRegistry.getTelemetry()` cũng trả snapshot dạng object độc lập (không có identity hoặc tọa độ người sở hữu), `splineTrafficGate.getTelemetry()` trả thống kê queue/slot. Các chỉ số `last*` là truy vấn gần nhất của runtime hiện tại, `total*` được tích lũy từ lần clear gần nhất. Chúng không được serialize và không tạo lịch sử dài; phù hợp để hiển thị debug UI tự xây trong gameplay. Hệ thống không tự chụp Scene hoặc lưu/đưa dữ liệu lên mạng.

**Test:** đối chiếu swept-sphere optimized với solver full-scan; 250 sphere ngoài vùng quét chỉ cho 1 ứng viên; cập nhật cell khi mover đi xa; sphere bán kính 100; đường cong chữ U có endpoint gần nhau; vùng quét quá lớn kích hoạt fallback; số lần sample đường đi cố định `samples+1` thay vì `N*(samples+1)`; so sánh số slot/queue/headway/proximity qua telemetry.

**Giới hạn:** chưa dùng Cocos Physics Collider shape, mesh boolean, broadphase cho Headway (headway cùng spline/lane vẫn dùng registry), mô phỏng tương lai của vật cản đang chạy hay server authority. Chi phí query phụ thuộc vào vùng World bao polyline được lấy mẫu, mật độ sphere và số cell; các vùng lớn fallback full scan. Kết quả theo snapshot vị trí cập nhật gần nhất nên có thể khác nhau theo thứ tự cập nhật các follower cùng frame. Cần thử trực tiếp với nhiều follower, scale và prefab trong Creator 3.8.8.

## Phase 3.6b2b2b2b2b1 — Conservative 3D Collider bounds & road half-width conflicts

**Collider-derived Proximity (SplineAnimate, opt-in):** `Enable Proximity Avoidance = true`, `Proximity Use Collider Bounds = true`. Tùy chọn kéo một **Cocos Physics 3D Collider** vào `Proximity Collider` hoặc để trống để đọc Collider trên Target Node. Plugin lấy `Collider.worldBounds` (World AABB), tính hình cầu bao bảo thủ nằm tại Target bằng công thức:

```ts
effectiveRadius = hypot(bounds.halfExtents.x, bounds.halfExtents.y, bounds.halfExtents.z)
                + distance(bounds.center, target.worldPosition);
```

Nhờ tâm Collider có thể lệch tâm Target, bán kính bao tính cả phần lệch vị trí và World scale/rotation trong AABB. Registry SpatialHash và swept-sphere dùng `proximityEffectiveRadius` thay cho `proximityRadius`; khi bounds không khả dụng, Collider disabled, số không hữu hạn hoặc bán kính quá giới hạn (100 World units), dùng `Proximity Radius` thủ công. Hai getter `follower.proximityBoundsValid` và `follower.proximityEffectiveRadius` hỗ trợ debug. Khi không bật, toàn bộ cơ chế cũ không đổi. `spline-proximity-blocked` / `cleared` payload cung cấp `proximityRadius` thực tế và `source: 'collider'|'manual'`.

**Quan trọng:** Đây chỉ là **world bounding sphere bao lấy 3D Collider.worldBounds**, không phải mesh/OBB SAT, Cocos Physics contact solver hoặc capsule/box sweep chính xác. Hình cầu bao làm tăng false positives ở Collider dạng hộp dài. Vật thể di chuyển trong cùng frame có thể gây lệch snapshot; hiệu năng/đa collider/nested Prefab và Physics backend phải thử trực tiếp trong Creator 3.8.8. Một Collider trên child Node chỉ được dùng khi gán rõ vào `Proximity Collider`; trường tự động chỉ tìm trên Target. Không áp dụng Collider2D và không động chạm Collider physics settings.

**Road-width conflict diagnostics (SplineTrafficController, opt-in):** Bật `Conflict Use Road Widths`, nhập `Conflict Road Half Widths` gồm **đúng một số half-width World cho mỗi Junction Connection index**. Lấy giá trị từ SplineRoad Width/End Width thực tế tại vùng exit (tính cả modifiers khi cần); các giá trị này hiện do người dựng scene nhập, **chưa tự đọc Mesh hoặc phát hiện chiều rộng tại Knot**. Nếu không bật, chẩn đoán dùng phép đo 3D centerline cũ. Khi bật, hai trajectory được xét giao cắt giả định trong hình chiếu XZ khi:

`horizontalDistance <= tolerance + halfWidthA + halfWidthB`

và đồng thời:

`verticalGap <= Conflict Vertical Tolerance` (mặc định 0.75 World).

Vì chiều rộng đường chỉ làm tăng vùng giao nhau **theo phương ngang** chứ không tăng chiều cao, bridge/overpass cao hơn ngưỡng không bị đánh dấu chỉ vì road width lớn. Các số liệu `candidates[*].horizontalDistance`, `verticalGap`, `roadWidthsApplied` giúp phân biệt kết quả bề rộng với kết quả centerline. `missingPairs` và `unsafePhases` giữ nguyên, thao tác **Check 3D Conflict Candidates** chỉ đọc, không tự sửa đèn hoặc thêm conflict pair. Lưu ý thuật toán lấy mẫu polyline và nearest XZ projection chỉ xấp xỉ; road shoulder, curb, lane body, mesh triangles, miter corners, collider volumes và physics chưa được tính chính xác. Một cặp gần nhau vẫn cần xác minh bằng mắt và thêm conflict thủ công.

**Compatibility / smoke:** `Proximity Use Collider Bounds = false` và `Conflict Use Road Widths = false` theo mặc định. Test Collider Box lệch tâm/nonuniform World bounds, fallback khi không có shape; hai road song song cách 2.2 World units với half-width 1 mỗi bên và tolerance 0.3 phát ra warning; nâng một road lên Y=4, vertical tolerance 0.5 thì không còn warning. Test Editor Prefab/Undo, inspector arrays và runtime onDisable/Destroy riêng trong Creator 3.8.8.

## Phase 3.6b2b2b2b2b2a — Collider World-AABB narrowphase & Auto Road Width probe

**Collider World-AABB narrowphase (opt-in):** Trong `SplineAnimate`, bật cả `Enable Proximity Avoidance` và `Proximity Use Collider Bounds`, gán `Proximity Collider` (3D) hoặc để trống để dùng Collider trên Target. Khác Phase trước chỉ lấy hình cầu bao, bây giờ `SplineProximityRegistry` ghi thêm snapshot `worldBounds` dạng AABB và narrowphase so sánh **hình cầu chuyển động của follower** với **AABB World của vật cản**. Khoảng cách tiếp xúc được giải theo từng đoạn đường lấy mẫu bằng phép tìm thời điểm đầu tiên `distance(point,AABB) <= radiusFollower+safetyGap`, tính đúng các góc bo của sphere; kết quả ít false positive hơn nhiều với vật cản dài/mỏng. Spatial hash vẫn dùng hình cầu bao bảo thủ để lấy ứng viên, không bỏ sót vật cản ngoài ô vì AABB kéo dài. Nếu `worldBounds` bị thiếu/hỏng hoặc tùy chọn tắt, follower vẫn đăng ký hình cầu cũ và dùng narrowphase sphere–sphere tương thích ngược.

**Không phải collision solver vật lý**: AABB bao World của Collider xoay/mesh thường rộng hơn hình dạng thật; với chuyển động của chính follower, hiện dùng bounding sphere lấy từ Collider nên còn false positives. Đây là phép quét hình cầu theo polyline dự đoán từ spline trên *snapshot vị trí Collider hiện tại*, không phải continuous box/capsule-capsule, mesh-mesh, rigidbody contact, hoặc dynamic obstacle prediction. Bản này không tạo Collider, không chỉnh Physics, không tự di chuyển một rigidbody. `SplineProximityRegistry.get(owner).bounds` là defensive copy, được dọn khi owner disable/destroy.

**Tự lấy Road width cho Conflict Diagnostics (opt-in):** Ở `SplineTrafficController`, bật `Conflict Use Road Widths`, rồi bật `Conflict Auto Road Widths`. Gán `Conflict Road Sources`: **mỗi Junction Connection phải có đúng một tham chiếu Component `SplineRoad` cùng thứ tự index**, và mỗi Road phải tham chiếu cùng spline với Connection đó. Nếu thiếu/sai Road hoặc Road không phủ vùng downstream, exit ấy được ghi vào `skipped` kèm lý do rõ ràng. `SplineRoad.sampleAsphaltHalfWidthAt(progress)` đọc ngay **bề rộng asphalt danh nghĩa** theo `Width`, `End Width`, `Range`, `SplineModifiers.width` mà **không rebuild Mesh/Material**. Diagnostic lấy **giá trị half-width lớn nhất** trong 17 mẫu của từng hướng exit để so sánh bảo thủ. Vẫn lọc xung đột theo khoảng hở cao độ `Conflict Vertical Tolerance`. Nếu tắt Auto, bộ half-width nhập thủ công như Phase trước vẫn hoạt động; nếu tắt `Conflict Use Road Widths`, dùng centerline-only.

**Giới hạn width tự động:** chỉ lấy bề rộng asphalt danh nghĩa, **không** tính shoulder/curb, độ vươn của miter ở góc gắt, Boolean road patch, lane collision hoặc độ dày mặt đường. Độ rộng thay đổi nhanh giữa 17 mẫu có thể bị bỏ qua. Việc gán Road thủ công theo index có chủ đích để tránh tự chọn nhầm Road trong scene có nhiều MeshRenderer. Tool vẫn read-only: không thay đổi Conflict Pairs, đèn, knots, mesh hay undo snapshot.

**Smoke test trong Creator 3.8.8:** Follower có Collider Box dài với sphere bảo thủ ban đầu báo chặn nhầm, AABB narrowphase cần cho phép đi ngang khi có clearance; follower khác đi xuyên AABB phải bị chặn; remove/destroy thì được đi tiếp. Kiểm tra SplineRoad tapered, width modifier, road range crop, road cùng khác spline, child-node road và Prefab override; Inspector phải lưu đúng mảng Road Component và tự ẩn half-width thủ công khi bật Auto.

### Explicit World OBB proximity (V2 preview)

Runtime callers can register a stationary oriented box using `SplineProximityRegistry.setObb(owner, {center, half, axes})` (Core/SplineProximity). All values use world coordinates: `half` is the non-negative half extent on each axis, and the three axes must form an orthonormal basis. The registry derives a conservative bounding sphere and defensively copies the box; `get(owner).obb` is a detached snapshot. Re-register when the box moves or changes size; `set` replaces it with the existing sphere/AABB representation. Remove the owner on teardown. The moving follower remains a sphere and the path is sampled into line segments. This is static-obstacle admission, not rigid-body resolution. Existing Cocos Collider integration still uses World AABB; no automatic OBB conversion or Inspector option is implied. Creator native validation and capsule/mesh support remain pending.

### BoxCollider OBB adapter (V2 preview)

In SplineAnimate > 3D proximity sweep, enable Proximity Avoidance, Use Collider Bounds, then Use Box Obb. Set Proximity Collider to a 3D BoxCollider (or leave it blank for the first 3D Collider on Target). This extra toggle defaults off; old scenes retain AABB behavior. Local center and size are transformed by the collider node's world matrix, including child nodes and orthogonal nonuniform scale. Shear, reflected/singular matrices, invalid values and disagreement with engine worldBounds fall back to the existing AABB; missing/invalid bounds retain manual sphere fallback. The comparison is a sanity check, not a guarantee that every physics backend's actual shape matches the derived OBB. The moving follower still sweeps a conservative target-centered sphere; the stationary obstacle can use OBB. No physics queries or rigid-body mutations are performed. Validate rotated, offset and scaled colliders in Creator 3.8.8 on the selected physics backend before relying on the preview.

### Explicit World Capsule proximity (V2 preview)

Use `SplineProximityRegistry.setCapsule(owner, {a, b, radius})` to register a stationary world capsule. The points are the centers of its rounded ends (not the outer tips); coincident points represent a sphere. The radius is a positive world distance. The enclosing broadphase sphere is derived internally and must fit the existing 100-world-unit radius limit. Swept sphere contact is evaluated on each sampled path segment against the cylindrical body and hemispherical caps, with the safety gap included in the sweep radius. Input/read-back data are copied. Re-register after movement/resize and remove the owner on teardown; set() or setObb() replaces the shape. Native CapsuleCollider conversion and Inspector controls are separate work. This is stationary-obstacle admission, not a physical collision solver.

### CapsuleCollider adapter (V2 preview)

Enable Proximity Avoidance, Use Collider Bounds and Use Capsule in SplineAnimate, then assign a 3D CapsuleCollider. The opt-in defaults off. The adapter uses local center, radius, cylinderHeight (excluding hemispheres) and direction (X=0, Y=1, Z=2), transformed by the collider node world matrix. Only positive orthogonal uniform scale is accepted; nonuniform scale, shear, reflection, invalid or mismatched engine bounds keep the existing AABB fallback. Invalid world bounds keep manual sphere fallback. Stationary obstacle capsules do not change the moving follower's conservative target-centered sphere. Verify native physics backend shape behavior in Creator 3.8.8; mock tests are not a substitute.

### Explicit WORLD Mesh Narrowphase (V2 preview)

Call `splineProximityRegistry.setMesh(owner, worldVertices, triangleIndices)` for static WORLD-space triangles. Vertices are `{x,y,z}` points; indices are triangle triplets, not an engine Mesh object. The builder defensively copies triangle data into an immutable double-sided BVH (max 65,536 source vertices / 16,384 triangles, 100-world-unit bounding radius per registered chunk). The runtime moving follower continues to sweep a sphere, enlarged by Safety Gap, against stationary mesh triangles. First contact checks face planes and rounded triangle edges/vertices; degenerate triangles reduce safely to segments. Swept-AABB BVH culling avoids testing unrelated triangles, with `lastTriangleTests` and `totalTriangleTests` in proximity telemetry. World triangle data must be rebuilt/re-registered after geometry or transform changes; `set()`, `setObb()`, or `setCapsule()` replaces it, and `remove()` frees the registry reference. This does not yet read Cocos MeshCollider, manage dynamic triangle meshes, or resolve rigid-body collisions. Try with opt-in preview scenes before production.

### Native MeshCollider -> WORLD triangle BVH adapter (V2 preview)

In SplineAnimate, enable Proximity Avoidance, Use Collider Bounds, and Use Mesh Collider, then assign a 3D MeshCollider with `convex = false` and a readable `mesh` asset (Allow Data Access enabled). The toggle is OFF by default. For a valid indexed triangle-list mesh, the adapter reads position attributes (including RGB16F half-float), all supported submeshes (up to 16), applies local Collider.center + affine node.worldMatrix, checks the resulting WORLD triangle bounds against the native Collider.worldBounds and caches a frozen BVH. The registry accepts pre-built BVHs without repeating the expensive build on unchanged mesh asset/hash, pose and bounds. Unsupported primitive formats, unreadable meshes, convex-hull mode, mismatched bounds, invalid transforms or oversized meshes safely retain the existing World AABB or manual sphere fallback. Non-indexed meshes are not supported in this preview.

Static meshes benefit most. A *moving* MeshCollider causes the World BVH to rebuild when its world transform changes (potentially every frame); profile carefully and use simpler Box/Capsule primitives for moving followers. In-place mesh modifications without a changed mesh hash/identity require resetting the opt-in setting to refresh the cache. The engine collision backend remains independent: this is only opt-in proximity admission, not physics query or rigid-body resolution. Native Creator 3.8.8 backend tests are still required.

### Dynamic-agent prediction (V2 preview, opt-in)

SplineAnimate > 3D proximity sweep: enable Proximity Avoidance, then enable **Proximity Predict Agents**. Adjust **Proximity Prediction Horizon** (0.01–1 seconds; default 0.25). Both moving followers should opt in: each publishes its last measured WORLD linear velocity, while the querying follower optionally predicts nearby registered shapes. Existing static behavior remains the default. The estimate uses per-update Target World displacement divided by frame seconds, capped at 100 World units/second. Pause, seek, manual spline switching, disable, destroy, invalid/teleport-like movement and runtime opt-out clear stale velocities.

The engine-independent solver transforms each moving query segment into the relative frame of a linearly translating obstacle, covering Sphere, AABB, OBB, Capsule and Mesh BVH without moving or rebuilding the shapes. Broadphase expands by the maximum registered speed multiplied by the bounded query horizon to avoid missing agents outside the initial search volume. `SplineProximityRegistry.limit(owner,path,radius,gap,samples,predictionSeconds)` and `planSplineProximity(...,metrics,predictionSeconds)` keep old defaults. Public APIs include `setVelocity(owner,{x,y,z})` and `clearVelocity(owner)`; telemetry includes `lastPredictedCandidates` and `lastPredictionSeconds`. Prediction covers linear translation only. It cannot guarantee safety with acceleration, turning, mismatched update order, networking or rigid-body dynamics. Verify native Cocos Creator 3.8.8 physics and frame pacing before production.

### Opt-in proximity performance profiling (V2 preview)

CI runs `npm run profile:proximity`. This creates `builds/proximity-profile-v2.json` containing **headless Node.js** timing observations for sparse (1025), predictive (601), dense mesh (2049 triangles) and intentionally oversized/fallback scenarios. All *pass/fail* criteria are deterministic candidate, BVH node and triangle-test counts, NOT wall-clock timing thresholds (runner performance varies). `SplineProximityRegistry.getTelemetry()` now also exposes `lastBvhNodes` and `totalBvhNodes`.

To measure actual runtime **proximity query cost** in Creator 3.8.8, opt in explicitly:

```ts
import {splineProximityRegistry} from './SplineProximity'; // use your project-relative path
splineProximityRegistry.startProfiling(() => performance.now(), 2048);
// Play your representative scene, then:
const report = splineProximityRegistry.stopProfiling();
console.log(report);
```

`getProfilingSummary()` returns a rolling report while active. The profile captures only `registry.limit()`, not renderer, Rigidbody, Cocos Collider transforms, World BVH rebuilds, other traffic components, or total frame time. The sampler is bounded (2048 queries by default) and default **OFF** with no timer calls. Summary includes p50/p95/max/mean latency, mean/p95 candidates, estimated candidate pruning, segment/triangle/BVH work, prediction queries and fallback count. Use the native Cocos Profiler for whole-frame CPU/GPU and memory observations. See `docs/PROXIMITY_NATIVE_ACCEPTANCE_VI.md` for manual backend scenarios; headless CI cannot certify Creator physics behavior.

### Advanced Acceleration & Rotation Envelope Prediction (V2 preview, additional opt-ins)

Enable **Proximity Avoidance**, **Proximity Predict Agents**, and optionally **Proximity Predict Acceleration** and/or **Proximity Predict Rotation Envelope** in SplineAnimate. Both new switches default **OFF**; the pre-existing velocity-only prediction remains unchanged. The acceleration feature uses two successive measured World velocity samples to estimate constant acceleration (maximum 80 world units/second squared), and predicts an accelerating obstacle's translation for at most the existing one-second horizon. The relative moving path becomes a quadratic curve. Each sampled chord is conservatively inflated by |acceleration| × (segment seconds)² / 8, so constant-acceleration curvature cannot tunnel through a shape between segment endpoints. Broadphase includes the extra 0.5 × maximum acceleration × horizon² displacement and still falls back safely on oversized queries.

The rotation feature measures the shortest relative World quaternion angle per frame (up to 30 radians/second). For a rotating non-spherical registered shape, **the predicted narrowphase uses its existing enclosing sphere**, rather than assuming the current OBB/Capsule/Mesh orientation is fixed. This is an orientation-independent conservative **envelope** centered at the shape's measured World center, not an exact future rotated geometry test. It may stop followers earlier than necessary, and is an approximation for shapes with a center orbiting an offset pivot. Quaternion sign flips are handled as identical orientations. Zero/non-finite/outlier observations are ignored. Telemetry includes `lastAcceleratedCandidates` and `lastRotationEnvelopeCandidates`.

Engine-neutral APIs are `setAcceleration(owner, {x,y,z})` (after `setVelocity`), `setAngularSpeed(owner, radiansPerSecond)`, and optional query options `{ acceleration:true, rotationEnvelope:true }` appended after the existing predictionSeconds parameter in `SplineProximityRegistry.limit` / `planSplineProximity`. Calling `setVelocity` on each frame resets older acceleration/angular measurements; pausing, seeking, switching sources, disabling and removing an owner clear all old motion. Neither feature predicts a future turn/physics impulse accurately, and neither provides authoritative network collision avoidance. Native Creator 3.8.8 test and target-platform profiling remain required.

### Fixed-order itinerary Inspector diagnostics (Phase 5.2b7b)

Select one active Route Controller in Edit Mode and click Compare Fixed Order. Both plans use the same hypothetical authored source, progress and direction, not the live follower. The compact report includes 1–128 authored rows plus optional return, each leg's status, direction and route cost, full or prefix totals, directional planner queries/states and repeat closure. Cost delta only when both plans are complete and the greedy return also matches its first arrival direction (if repeating). No reorder, Apply token, movement, native snapshot, or optimized guide is produced; any prior cached optimized order is cleared. Native NOT RUN. Long-route Gizmos remain a separate bounded drawing problem.

### Long itinerary Gizmos (Phase 5.2b7c)

Compare Fixed Order now retains a reachable plan (at most 4096 route steps) in nonserialized memory for selected-only Gizmos v3. With Show Gizmos enabled, Previous/Next 8 Legs selects a page (1–17 including a possible Repeat return), and the Inspector displays its exact leg range. Page-local ordinal ticks, not global waypoint labels, are intentional. No full-route DP on redraw; only the visible ≤8 constrained legs are replanned to compare their saved route signatures, and positions are sampled freshly. Existing per-page 256 route-step, 2048 point-evaluation and 4096 line budgets remain; over-budget/invalid pages draw nothing. A changed visible route or authored settings suppresses the guide until comparison is refreshed; edits outside the visible page are not proof of global freshness. The page token is not an Apply token. Clear Preview, new comparisons, disable/stop and destruction clear the cached plan. No geometry cache or native GPU performance claim; Creator acceptance NOT RUN.

## Lane Mapping — hướng dẫn API hợp nhất (Phase 5.10 / Q1)

### Authoring và runtime

1. Trên SplineJunction bật `enableLaneMapping`; khai báo 2–32 `connections` hợp lệ, đặt `laneCount` và `laneWidth` cho từng link. Lane ID bắt đầu từ 0; lane width là khoảng cách trong frame-X của spline, không tự tạo road mesh.
2. Khai báo các `SplineJunctionLaneMapping` trong `laneMappings` bằng `entryIndex`, `exitIndex`, `fromLane`, `toLane`. Chỉ số giữ nguyên theo Connections đã serialize, không theo danh sách link lọc. Kiểm tra lại khi đổi thứ tự Connections. Mapping có hướng, không tự sinh chiều ngược.
3. Trên SplineAnimate bật `enableLanePlacement`, cấu hình `laneCount`, `laneWidth`, `headwayLaneId` khớp layout nguồn; nếu cần đổi làn bật `enableLaneChange`. SplineLaneChanger cung cấp `request(laneId)` và `returnToPreviousLane()`. Bật `enableTrafficCapacity` khi cần signal/capacity theo cấu hình gate của ví dụ.
4. Với active pair, cả hai lane phải có mapping tương thích và giữ cặp kề nhau ở đích; không coi merge hai lane đang chuyển làn thành một lane là hợp lệ. Mapping settled có thể nhiều nguồn vào một lane đích nhưng không cấp reservation trước.
5. Dùng `currentLaneId`, `currentLaneCount`, `currentLaneWidth`, `currentLateralOffset`, `reservedSecondaryLaneId` để quan sát layout runtime, thay vì đọc các default authoring sau khi qua Junction. Không ghi đè authored layout chỉ để phản ánh trạng thái mapped.

### Query và điều khiển

Ví dụ TypeScript trong script đã có các biến `junction: SplineJunction`, `follower: SplineAnimate`, `destination: SplineContainer` hợp lệ (đường dẫn import phụ thuộc project):

```ts
const validation = junction.validateLaneMapping();
const report = junction.inspectLaneMapping();
const transfer = junction.queryLaneMapping(0, 1, 0);
const preview = follower.inspectRouteTo(destination, 0.8);
if (preview.status === 'reachable') {
    follower.followRouteTo(destination, 0.8, true);
    follower.play();
}
```

- `validateLaneMapping()` / `inspectLaneMapping()`: disabled, valid hoặc invalid; không sửa Scene, không chọn exit hay reserve slot.
- `queryLaneMapping()`: disabled, unmapped, mapped (transfer detached) hoặc invalid. `getLaneMappingSnapshot()` là immutable witness cho adapter, trả null khi tắt và có thể throw nếu bảng bật nhưng không hợp lệ; ưu tiên API report cho UI.
- `planSplineRoute(source, sourceProgress, destination, destinationProgress, options)` nhận progress theo normalized arc 0..1. Mặc định legacy không xét lane; truyền `startLane: {laneId: 0, laneCount: 3, laneWidth: 3.5}` để opt-in, tùy chọn `secondaryLaneId` kề primary và `goalLaneId` (primary ở đích). Không tự lập hành động đổi làn. `startDirection` / `goalDirection` là 1 hoặc -1; `costSpace` local mặc định hoặc world sampled arc. Trả route hoặc null; input sai có thể throw. `inspectSplineRoute` chuyển lỗi thành status invalid, tách unreachable và reachable.
- Route lane-aware có `fromLane` / `toLane` trên switch và `arrivalLane`; active pair được giữ trong toàn bộ plan để preview bảo thủ. Runtime có thể hoàn tất đổi làn trước điểm tới. Route reachable không phải cam kết Green, capacity, collision clearance hoặc giờ đến.
- Follower `routeLaneState()` lấy trạng thái hiệu lực để lập tuyến khi hỗ trợ mapped routing; `inspectRouteTo()` và `planRouteTo()` chỉ lập tuyến. `followRouteTo()` cấu hình navigation, không tự play. `cancelRouteNavigation()` pause và hủy navigation; khi đặt lại tuyến cần gọi `play()` rõ ràng.
- Quan sát `isWaitingForTraffic`, `trafficQueuePosition`, `trafficReservation`, `mappedJunctionWaitDiagnostic`, `isChangingLane` và `isReturningLane`. Đây là trạng thái tại thời điểm đọc, không dự báo clearance. Không tự mutate dữ liệu trả về để điều khiển follower.

### Inspector / cache / portability

- Junction: manual authoring diagnostics trong Edit Mode, summary merge/uncovered và tối đa 24 dòng preview; Gizmos chỉ thể hiện mapping authored.
- Follower: manual runtime snapshot trong running Scene, không polling hoặc yêu cầu geometry; nếu Preview chạy process riêng không truy cập được, đọc getter trên script runtime.
- `junction.laneMappingCacheStats` và `getSplineNetworkCacheStats()` là counter operation, không phải số đo FPS/GC. Junction memo giữ một compiler theo content; adapter dùng immutable prepared witness và graph LRU 4 snapshots / 64 route entries mỗi snapshot. Direct scalar edits được revalidate. `invalidateSplineNetworkCache()` dành cho reset bulk, không cần gọi mỗi frame. Không cache lane table do caller tự giả mạo bằng identity.
- Portable Authoring V32 lưu bảng mapping và layout authored, không lưu queue, reservations hoặc trạng thái active pair. V31 từ chối lossy export; không giả định UUID Node giữ nguyên khi re-import.

### Ví dụ và nghiệm thu

Cài Install Examples, mở [LaneMappingSetup.md](../examples/installable/Traffic/LaneMappingSetup.md). Script runtime và PortableLaneMappingV32.json là hai fixture độc lập. Demo có ba spline, hai Junction, red/green, capacity 1 và hai waypoint. Dùng [Lane Mapping native evidence](native-qa/README.md#lane-mapping-acceptance-lm01lm10-not-run) để thu LM01–LM10; chưa có native PASS. Không suy ra collision-free trajectory, global deadlock freedom hoặc native performance từ CI.

