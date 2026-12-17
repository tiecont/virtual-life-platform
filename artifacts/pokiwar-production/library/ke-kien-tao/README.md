# Kẻ Kiến Tạo

Bộ concept nội bộ do chủ dự án tạo trong Google Flow. Bậc đề xuất **A**. Ba ảnh được tải bằng tùy chọn **2K Original size** và đã được kiểm tra đủ **3/3** trong [Admin Flow Library](http://127.0.0.1:3400/admin/assets/flow-library), với model được ghi trong Admin là **Nano Banana 3**.

Các tệp ảnh trong bảng nằm trong thư mục Aetheria trên máy. Sau khi clone Git trên máy khác, mở từng link Flow và tải bằng tùy chọn **2K Original size** để khôi phục ảnh gốc cùng tên.

| Dạng | Ảnh PNG gốc | Prompt đã dùng | Kết quả Flow |
| --- | --- | --- | --- |
| 1 · Baby chibi | [1752 × 2336](form-1/concept_raw.png) | [Prompt 1](form-1/prompt.txt) | [Tạo ảnh thú cưng](https://flow.google.com/project/e781e7da-0e88-4ef7-882b-9273b42c2c32/edit/3728d36f-9565-4e42-873f-8ae783946352) |
| 2 · Cỡ vừa, chiến đấu | [2336 × 1752](form-2/concept_raw.png) | [Prompt 2](form-2/prompt.txt) | [Generating pet growth image](https://flow.google.com/project/e781e7da-0e88-4ef7-882b-9273b42c2c32/edit/194bfd07-f2a7-4e76-bf77-de71c9087b19) |
| 3 · Trưởng thành | [2336 × 1752](form-3/concept_raw.png) | [Prompt 3](form-3/prompt.txt) | [Tạo ảnh giống thú cưng](https://flow.google.com/project/e781e7da-0e88-4ef7-882b-9273b42c2c32/edit/c1e9a361-3331-4c97-9def-f44a4366e6d6) |

Ảnh đầu vào cho Dạng 1 và Dạng 3 nằm trong [gallery nội bộ](../../local-gallery/pet-nu/images/anh-00001.jpg). Dạng 2 dùng trực tiếp hai ảnh Flow của Dạng 1 và Dạng 3 làm mẫu. Prompt Dạng 2 xác định mốc hình thể ở giữa, có khả năng chiến đấu và giữ Dạng 3 là đỉnh sức mạnh thị giác.

Trạng thái Pet Studio **Đã hoàn thiện quy trình Pet Studio 100% (2026-12-16) · Đã Publish R2 Stage-1 (`metal_aetherblade_01..03`: Auronis / Valkyron / Aetherion, chờ Stage-2 Release qua Admin Portal)**:

- `metal_aetherblade_01` (**Auronis**): [blueprint.json](../../../../assets/intake/pet/metal_aetherblade_01/blueprint.json) — 6 lớp `512×512` RGBA từ ảnh Flow 2K gốc, rig Blender 5.3 headless 8 clip (`auronis.layout.json` / `auronis.json`, `sole: 441`), VFX riêng `vfx_metal_aetherblade_01_blade_shift` (`v1.0.0-389b29e0`), ảnh thẻ kỹ năng riêng, 20 trận `pokiwar-balance-sim` 0 crash -> R2 **`v1.0.0-55f5976a`** (`bundles/pet/metal_aetherblade_01/v1.0.0-55f5976a/`).
- `metal_aetherblade_02` (**Valkyron**): [blueprint.json](../../../../assets/intake/pet/metal_aetherblade_02/blueprint.json) — 6 lớp `512×512` RGBA + `back_aura` vòng halo cộng sáng độc lập (SOP Luật 6), rig Blender 5.3 headless 8 clip (`valkyron.layout.json` / `valkyron.json`, `native_facing: left`, `sole: 419`, 6 phi kiếm + thương công kích), VFX riêng `vfx_metal_aetherblade_02_lance_array` (`v1.0.0-294faa1a`), ảnh thẻ riêng, 20 trận `pokiwar-balance-sim` 0 crash -> R2 **`v1.0.0-161601f6`** (`bundles/pet/metal_aetherblade_02/v1.0.0-161601f6/`).
- `metal_aetherblade_03` (**Aetherion**): [blueprint.json](../../../../assets/intake/pet/metal_aetherblade_03/blueprint.json) — Clean Pass loại sạch đĩa sáng sàn trong lòng chân ngai + `back_aura` vòng lõi chủ quyền cộng sáng độc lập (SOP Luật 5–6), rig Blender 5.3 headless 8 clip lơ lửng (`aetherion.layout.json` / `aetherion.json`, `floating_hover`), VFX riêng `vfx_metal_aetherblade_03_sovereign_core` (`v1.0.0-bc42235a`), ảnh thẻ riêng, 20 trận `pokiwar-balance-sim` 0 crash -> R2 **`v1.0.0-e02dc5a9`** (`bundles/pet/metal_aetherblade_03/v1.0.0-e02dc5a9/`).

Lưu ý: Cả 3 dạng cùng bộ 5 khung thẻ ngũ hành `ui:card_frame_{earth,fire,metal,water,wood}` đã vượt cổng tương thích SOP Luật 14 (**100/100 bundle READY, 0 blocked**) và sẵn sàng cho Stage-2 Release qua Production Admin Portal (`/admin/assets`).

[Xem ba dạng cạnh nhau](duyet-concept.webp)
