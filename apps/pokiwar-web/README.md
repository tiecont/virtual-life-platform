# Pokiwar

Chạy `pnpm install --frozen-lockfile` rồi `pnpm play:pokiwar` từ thư mục gốc.
Mở `http://127.0.0.1:5178/`.

Trong **Bộ sưu tập**, chọn Pet của bạn và đối thủ rồi bấm **Bắt đầu trận mới**.
Ghép ngọc bằng cách kéo hoặc chọn hai ô liền kề. **Gợi ý** đánh dấu nước đi
hoặc kỹ năng do lõi Rust đề xuất. Bạn quyết định có thực hiện hay không.
**Cài đặt** cho phép chỉnh tốc độ và âm thanh. Trong **Thông số nâng cao**,
bạn có thể đổi seed `u64`, phát lại trận tự do và điều chỉnh nhịp diễn hoạt.

**Chiến dịch** dùng hồ sơ riêng. Xem **Kho Pet** để chọn Pet đã có, lên cấp,
tiến hóa hoặc tìm ải nhận Pet chưa sở hữu. Trình duyệt lưu tiến trình local
khi không có máy chủ. Dùng `pnpm play:pokiwar:full` để chạy cùng pokiwar-server.
Máy chủ dùng bộ nhớ tạm khi không cấu hình cơ sở dữ liệu.

## Hình ảnh trên máy phát triển

Vite dev và preview đọc các bộ hình đã duyệt trên máy qua `local-art.ts`.
Bản cục bộ có 15 dạng thường thuộc năm dòng đã gắn hình. Các dòng của Kuroba
và Ameton dùng lô 03, hai dòng của Sylvabud và Tidelume dùng lô 02.
Mỗi dạng giữ nguyên bậc. Hai Pet S độc lập Sylvathorn và Tidecrest nạp
trực tiếp từ Pet Studio với tuyệt kỹ riêng. Xem [quy trình đồng bộ](../../docs/workflows/ADD_PET_SOP.md).
Khi có hình cục bộ, bộ sưu tập đấu tự do chỉ hiện Pet đã gắn hình.
Bản cục bộ dùng bộ `crystal-v1` cho bàn ngọc, chú giải và bảng đếm. Kiếm vàng dùng để tấn công, khiên xanh lục tăng giáp, giọt nước xanh dương tăng Mana, lửa đỏ tăng Nộ và sao tím tích Điện tích hệ. Tim chỉ Máu của Pet. Tim, dấu chân và bông tuyết không rơi trên bàn.

Atlas R04 vẫn được giữ nguyên. Nếu thiếu toàn bộ bộ ảnh riêng, game dùng giao diện dự phòng. Nếu thiếu một phần hoặc sai SHA-256, trình nạp từ chối bộ ảnh. Để kiểm tra ảnh và đóng gói lại từ thư mục gốc của repo, dùng thư mục đích mới.

```sh
board=artifacts/pokiwar-production/board/crystal-v1
node tools/asset-pipeline/pack-board-icons.mjs --recipe tools/asset-pipeline/board-crystal.json \
  --source "$board/masters/source.png" --edits "$board/masters/edits.png" --out "$board/repacked"
node --test tools/asset-pipeline/board-crystal.unit.test.mjs
```

Mỗi đợt ngọc rơi có chung thời lượng `board_refill.fall_ms`, kể cả ngọc mới ở ngoài mép bàn. Sau đợt cuối, khi có đòn đánh, bảng đếm tổng kết các loại ngọc một lần. Chỉnh thời gian đọc bảng bằng `cascade.tally_ms` và độ lệch giữa các loại bằng `cascade.tally_stagger_ms`. Các pha lấy đà, ra đòn và thu thế phụ thuộc vào loại đòn cùng đặc điểm của rig. Nối đòn giữ nguyên nhịp ra chiêu.

Ảnh riêng nằm ngoài gói `dist`. Kiểm tra thư mục `assets/runtime/pet`,
`assets/intake/pet` và `artifacts/pokiwar-production/library` khi máy khác
thiếu hình. Mở **Bộ sưu tập** để kiểm tra hình của 17 vị trí. Nút **Tải lại Asset**
trong phần nâng cao cho biết số vị trí có đường dẫn sprite qua chú thích khi rê chuột.

```sh
pnpm --filter pokiwar-web test
pnpm --filter pokiwar-web build
pnpm --filter pokiwar-web wasm:build  # Sau khi sửa lõi hoặc cầu nối Rust
```

## Xem thử trận với nhạc và đấu trường riêng

Chạy `POKIWAR_DUEL_REVIEW=1 pnpm --filter pokiwar-web exec vite --host 127.0.0.1`
trên máy có thư viện nội bộ. Mở địa chỉ Vite in ra, vào **Cài đặt**, đặt seed
`65`, chọn Kuroenryu và Geodraxx ở **Bộ sưu tập**, rồi bắt đầu trận.
Bản xem thử dùng sảnh Dawn Prism Sanctum cho đấu tự do, nhạc chủ đề và các
đoạn hiệu ứng Google Flow dùng chung. Cả hai kênh âm thanh theo cài đặt trong game.

Máy chủ cục bộ kiểm tra SHA-256 của ảnh, bản nhạc, nguồn và đoạn âm thanh
tại `artifacts/asset-factory`. Nếu thiếu tệp hoặc sai mã băm, xem lỗi trên
máy chủ Vite và kiểm tra thư viện. Bỏ biến môi trường để quay lại cấu hình
thường. Các tệp xem thử nằm ngoài gói phát hành.

## Kiểm tra động tác từ Pet Studio

Xem [cách kiểm tra chuyển động, bàn ngọc và liên kích](../../specs/pokiwar/combat-presentation.md) để ghi và đo cùng một trận ở 60 fps.

Trong **Cài đặt**, bỏ chọn **Hiệu ứng chiến đấu** để quan sát bàn chân,
tay cầm và điểm tiếp xúc. Kuroenryu lướt sát sàn trước khi chém ngang.
Geodraxx trụ chân sau khi nhấc chân trước. Bật lại hiệu ứng để kiểm tra
vệt sáng theo lưỡi kiếm và thời điểm tinh thể nhô lên sau cú giậm.

Pet Studio lưu các lớp PNG và điểm xoay trong `pet-rig.json`. Khối tùy chọn
`performance` chứa tám đoạn diễn hoạt riêng cùng mã băm từng lớp nguồn.
Xem [quy trình Blender và Pet Studio](../../tools/pet-pipeline/blender-motion/README.md)
để xuất lớp, tạo cảnh, kiểm tra nhịp và lưu vào Intake.

Khi có dữ liệu Blender hợp lệ, game dùng ma trận đã lấy mẫu cho từng mảnh.
Với rig cũ, `src/scene/joint-art.ts` chọn các khớp đã đối chiếu theo mã
băm, hình khác dùng chuyển động theo lớp. Cổng duyệt sản xuất và cấp quyền
phát hành vẫn áp dụng riêng. Không đưa tệp .blend vào gói web.
