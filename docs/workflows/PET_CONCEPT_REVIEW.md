# Duyệt concept trong Pet Studio

Mở **Pet Studio → Duyệt Pet** tại `/admin/pet-studio?tab=review` bằng phiên operator có MFA.
Chọn lô và trạng thái để xem các bộ có ít nhất một ảnh khớp. Các số trên bộ lọc đếm ảnh.
Chọn ảnh để mở bản gốc, hoặc chọn **128 px** để kiểm tra khả năng nhận diện khi thu nhỏ.
Mỗi lần **Cần sửa** phải có ghi chú. **Bỏ** và **Bỏ cả bộ** chuyển thẳng sang trạng thái **Đã bỏ** mà không cần ghi chú (vẫn có thể khôi phục bằng **Đưa về chờ** hoặc **Duyệt**). **Duyệt cả 3 dạng** chỉ dùng cho bộ đủ ba ảnh và không còn yêu cầu sửa.
Các lô có hậu tố `-cu` giữ phiếu cũ để tra cứu. Tham khảo [quy chuẩn sản xuất](ADD_PET_SOP.md) trước khi tạo tiếp.

## Dữ liệu và nhập ảnh

Platform API kiểm tra phiên, CSRF và phiên bản ảnh. Bảng `pet_review_images` lưu ảnh xem trước,
nguồn, SHA-256 và khóa R2 hiện hành. `pet_review_history` lưu lịch sử từng quyết định.
Khi đổi trạng thái, máy chủ tạo bản bất biến trong `intake/pet-review/` theo thư mục
`chua-duyet`, `da-duyet`, `can-sua` hoặc `da-bo`, tải lại và xác minh SHA-256 trước khi chốt giao dịch.
Bản lưu ở đường dẫn cũ được giữ nguyên. Dùng PostgreSQL để đếm trạng thái hiện tại.
Duyệt concept không phát hành tài sản và không thay đổi cấu hình tiến hóa trong game.

Chạy trên máy phát triển với PostgreSQL `virtual_city_dev` tại 127.0.0.1, cấu hình R2 riêng và operator đã đăng ký.
Áp dụng migration 0077 qua `pnpm db:migrate` sau khi kiểm tra đúng kết nối local.
Các lệnh sau chạy ở thư mục gốc. Lệnh nhập mặc định chỉ kiểm tra dữ liệu.

```sh
node --env-file=.env --import tsx tools/pet-pipeline/sync-pet-review.mjs
node --env-file=.env --import tsx tools/pet-pipeline/sync-pet-review.mjs --batch=lo-09 --sync
node --env-file=.env tools/pet-pipeline/verify-pet-review.mjs
node --env-file=.env --import tsx tools/pet-pipeline/test-pet-review.ts
```

Bỏ `--batch` để đồng bộ toàn thư viện concept. Công cụ đối chiếu phiếu theo mã, dạng và SHA-256.
Có thể chạy lại sau lỗi mạng. Tệp trùng không thay quyết định hiện có. Nếu một ô đã có ảnh khác,
dùng bản riêng để giữ lịch sử. Không ghi đè bản đã duyệt.

## Tạo nhóm tiếp theo

Đối chiếu Original, ghi từng dòng `mã|nhận diện|động tác D1|động tác D2|động tác D3`
trong `artifacts/pokiwar-production/library/lo-09/edition-2k/direction.txt`.
Đặt URL dự án Flow được phép trong `active-project.json` và tạo `inspected.json` rỗng dạng mảng khi bắt đầu lô.
Chạy `node tools/pet-pipeline/queue-concept-series.mjs lo-09`. Đối chiếu `queue.json` với lịch sử
trên dự án trước khi gửi, mỗi lần một ảnh 2K gốc. Khi hết hạn mức Pro thì kiểm tra Ultra.
Khi cả hai hết hạn mức thì dừng và lưu những ảnh đã nhận.

Sau khi tải, lưu phiếu `resultsN.json` và danh sách đường dẫn `pathsN` theo thứ tự tải.
Chạy `node tools/pet-pipeline/match-concept-downloads.mjs lo-09 N check edition-2k`,
kiểm tra trực quan mã và ảnh trùng tên trước khi thay `check` bằng `accept`.
Chỉ thêm các cặp `key`, `sha256` đã kiểm tra vào `inspected.json`.
Chạy lại lệnh tạo hàng đợi để mở khóa D3 từ D1, rồi D2 từ hai mốc, sau đó nhập ảnh vào trạng thái chờ.
