# Aetheria Asset Dashboard

Từ thư mục gốc của repo, chạy:

```sh
docker compose --env-file .env -f infra/compose/assets.yml up -d --build
```

Mở [Asset Dashboard](http://127.0.0.1:8769/). Nếu dùng cổng khác, đặt
`ASSET_DASHBOARD_PORT` khi chạy Compose và mở địa chỉ tương ứng.
Trên Linux, người dùng có UID/GID khác 1000 có thể đặt
`ASSET_DASHBOARD_UID=$(id -u) ASSET_DASHBOARD_GID=$(id -g)` khi chạy Compose.

1. Bấm **Tạo prompt asset**, chọn thư mục gốc hoặc thư mục đã có trong
   `assets/creative/`. **Tạo thư mục con** tạo thư mục ngay dưới lựa chọn hiện tại.
2. Nhập ID, tên và prompt. Chọn ảnh PNG, JPEG hoặc WebP nếu có. Giới hạn ảnh
   là 20 MiB và 32 megapixel.
3. **Lưu và đồng bộ S3** ghi `asset.json` và ảnh vào thư mục của asset.
   Nếu có ảnh, dashboard tải ảnh lên bucket từ `S3_*` trong `.env` và đọc
   lại từ bucket để so sánh nội dung. Với prompt chưa có ảnh, thao tác chỉ ghi
   `asset.json`.
4. Chọn một asset trong thư viện để chỉnh prompt hoặc thay ảnh. Ảnh thay
   thế phải cùng định dạng để giữ nguyên đường dẫn. Mỗi nội dung ảnh có một
   khóa S3 riêng theo SHA-256. Dashboard hiển thị khóa của bản đã xác minh.
5. Nếu S3 báo lỗi, file vẫn có trong repo. Chọn **Đồng bộ lại S3** để gửi lại
   ảnh hiện tại mà không cần chọn file lần nữa.

Repo nhận các tệp trong working tree. Hãy xem lại trước khi stage hoặc commit.
Các phiên bản S3 được lưu trong tiền tố `assets/creative/` với yêu cầu ghi và
đọc object. Hãy dùng bucket riêng tư trong `.env`.

**Thư viện sản xuất cũ** mở dashboard thủ công trong
`artifacts/asset-factory/` nếu checkout có thư viện đó. Compose gắn thư mục cũ
ở chế độ chỉ đọc. Tiến độ riêng của dashboard cũ dùng bộ nhớ trình duyệt.

```sh
docker compose --env-file .env -f infra/compose/assets.yml logs dashboard
docker compose --env-file .env -f infra/compose/assets.yml down
```
