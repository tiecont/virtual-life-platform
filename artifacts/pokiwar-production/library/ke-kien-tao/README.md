# Kẻ Kiến Tạo

Bộ concept nội bộ do chủ dự án tạo trong Google Flow. Bậc đề xuất **A**. Ba ảnh được tải bằng tùy chọn **2K Original size** và đã được kiểm tra đủ **3/3** trong [Admin Flow Library](http://127.0.0.1:3400/admin/assets/flow-library), với model được ghi trong Admin là **Nano Banana 3**.

Các tệp ảnh trong bảng nằm trong thư mục Aetheria trên máy. Sau khi clone Git trên máy khác, mở từng link Flow và tải bằng tùy chọn **2K Original size** để khôi phục ảnh gốc cùng tên.

| Dạng | Ảnh PNG gốc | Prompt đã dùng | Kết quả Flow |
| --- | --- | --- | --- |
| 1 · Baby chibi | [1752 × 2336](form-1/concept_raw.png) | [Prompt 1](form-1/prompt.txt) | [Tạo ảnh thú cưng](https://flow.google.com/project/e781e7da-0e88-4ef7-882b-9273b42c2c32/edit/3728d36f-9565-4e42-873f-8ae783946352) |
| 2 · Cỡ vừa, chiến đấu | [2336 × 1752](form-2/concept_raw.png) | [Prompt 2](form-2/prompt.txt) | [Generating pet growth image](https://flow.google.com/project/e781e7da-0e88-4ef7-882b-9273b42c2c32/edit/194bfd07-f2a7-4e76-bf77-de71c9087b19) |
| 3 · Trưởng thành | [2336 × 1752](form-3/concept_raw.png) | [Prompt 3](form-3/prompt.txt) | [Tạo ảnh giống thú cưng](https://flow.google.com/project/e781e7da-0e88-4ef7-882b-9273b42c2c32/edit/c1e9a361-3331-4c97-9def-f44a4366e6d6) |

Ảnh đầu vào cho Dạng 1 và Dạng 3 nằm trong [gallery nội bộ](../../local-gallery/pet-nu/images/anh-00001.jpg). Dạng 2 dùng trực tiếp hai ảnh Flow của Dạng 1 và Dạng 3 làm mẫu. Prompt Dạng 2 xác định mốc hình thể ở giữa, có khả năng chiến đấu và giữ Dạng 3 là đỉnh sức mạnh thị giác.

Trạng thái Pet Studio **Đã duyệt concept (2026-12-11) · Intake draft (`metal_aetherblade_01..03`: Auronis / Valkyron / Aetherion)** (chưa Clean Pass cuối, chưa Layer Rig, chưa Publish R2, chưa Release Production):

- `metal_aetherblade_01` (**Auronis**): [blueprint.json](../../../../assets/intake/pet/metal_aetherblade_01/blueprint.json) — BiRefNet tách sạch nền lưới và vòng sáng sàn (384×512 RGBA, 63.72% alpha=0, 20 trận `pokiwar-balance-sim` 0 crash).
- `metal_aetherblade_02` (**Valkyron**): [blueprint.json](../../../../assets/intake/pet/metal_aetherblade_02/blueprint.json) — BiRefNet tách sạch nền và vòng sáng sàn, giữ nét 6 phi kiếm và màn hình hologram (512×384 RGBA, 74.15% alpha=0, 20 trận `pokiwar-balance-sim` 0 crash).
- `metal_aetherblade_03` (**Aetherion**): [blueprint.json](../../../../assets/intake/pet/metal_aetherblade_03/blueprint.json) — BiRefNet tách sạch nền lưới và vòng sáng ngoài, còn đĩa sáng nhỏ ngay dưới chân ngai trong lòng bệ ngồi (512×384 RGBA, 56.55% alpha=0, 20 trận `pokiwar-balance-sim` 0 crash).

Lưu ý: vẫn cần bước Clean Pass nền trống (nếu muốn loại bỏ hoàn toàn đĩa sáng dưới bệ Dạng 3) và kiểm tra quyền/IP trước khi Publish hoặc Release Production.

[Xem ba dạng cạnh nhau](duyet-concept.webp)
