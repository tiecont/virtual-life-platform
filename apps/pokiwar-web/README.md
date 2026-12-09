# Pokiwar

Chạy `pnpm install --frozen-lockfile` rồi `pnpm play:pokiwar` từ thư mục gốc.
Mở `http://127.0.0.1:5178/`.

Chọn hai ô hoặc kéo từ ô này sang ô khác để đổi ngọc. Thẻ sáng khi có thể dùng.
Mở Timing Tuner để đổi tốc độ, chỉnh nhịp của nước tiếp theo, xuất JSON hoặc đấu
lại từ cùng một seed. Có thể đóng panel trong lúc chơi.

Trình duyệt chạy cầu nối WASM và lưu trạng thái trận trong bộ nhớ của tab.
Có thể dùng toàn bộ dải seed `u64`. Các ảnh Pet local có tên đúng ID trong
`assets/creative/` được ưu tiên, hình PixiJS được dùng khi thiếu ảnh.

```sh
pnpm --filter pokiwar-web test
pnpm --filter pokiwar-web build
pnpm --filter pokiwar-web wasm:build  # Sau khi sửa lõi hoặc cầu nối Rust
```
