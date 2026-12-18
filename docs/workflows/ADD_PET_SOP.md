# **SOP v3.4: HỆ THỐNG QUẢN LÝ TOÀN BỘ GAME ASSETS & SẢN XUẤT PET CHUẨN POKIWAR**

## ***Unified 11-Rank × 3-Form Architecture • Open Combinatorial Fantasy System • Universal Asset Versioning • 2-Stage Promotion (Local Publish \-\> Prod Release) • Dynamic Prompt Compiler • R2 Immutable Bundles • PostgreSQL • Admin Portal***

Tài liệu quy chuẩn toàn diện (Single Source of Truth) cho toàn bộ vòng đời quản lý, versioning, đóng gói và phát hành 2 chặng cho TOÀN BỘ tài nguyên game (Pet, VFX, Audio, Arena, Board, UI, Item), tích hợp **kiến trúc thống nhất 11 Bậc × 3 Dạng Tiến Hóa (SOP v3.4)**, dây chuyền thiết kế tự do đa hệ văn hóa (**Open Combinatorial Fantasy System**), sinh prompt động và kiểm định Pet chuẩn Pokiwar bản web Flash gốc.

* **Phân vai vận hành:**  
  * **Người phát triển (Creative Director / Live-Ops Admin):** Ở **Local Admin Portal**, tạo/upload và tối ưu mọi loại assets game (`pet`, `vfx`, `audio`, `arena`, `board`, `ui`, `item`) kèm versioning rồi bấm **Publish Bundle** đẩy lên Cloudflare R2. Sau khi code Production sẵn sàng, vào **Production Admin Portal** kiểm tra Compatibility Gate và bấm **Release (Go Live)** hoặc **Rollback**.  
  * **Admin Portal Dual-Mode (ADMIN\_ASSET\_MODE \= local \| production):** Một ứng dụng duy nhất chạy theo 2 chế độ an toàn: Chế độ `local` gồm Universal Asset Manager (`/admin/assets`) quản lý toàn bộ tài nguyên game và Pet Production Studio (`/admin/pet-studio`) chuyên dụng cho Pet \-\> upload raw lên R2 `intake/`, chạy pipeline tối ưu local, kiểm thử Sandbox và Publish Bundle (kèm `manifest.json`) lên R2 `bundles/` (tuyệt đối không kết nối/ghi PostgreSQL Production); Chế độ `production` khóa toàn bộ thao tác ghi ổ đĩa/CLI, mở Release Control Tower quét các bundle mới từ R2, tự động chạy Compatibility Gate, cho phép Release đơn lẻ / Batch Release nguyên tử vào PostgreSQL Production, quản lý lịch sử phiên bản và Rollback 1 chạm.  
  * **AI Coding Agent:** Triển khai hệ thống quản lý assets đa thể loại & Pet Studio, vận hành dây chuyền đóng gói trên máy local (Bước 0–7 cho Pet hoặc optimizer chuẩn cho các asset khác: đồng bộ cache theo `sha256` từ R2 về `.asset-cache/`, chạy pipeline đóng gói ra `assets/runtime/`, kiểm định schema, mô phỏng 20 trận headless); chỉ thực thi xuất Bundle lên R2 khi có lệnh Publish và tuyệt đối không tự ý ghi vào PostgreSQL Production.

## Tên Pet, dạng tiến hóa và tuyệt kỹ

Trước khi tách lớp và khi xem lại trận, dùng [hướng dẫn thiết kế và kiểm tra chuyển động](../../specs/pokiwar/combat-presentation.md). Mỗi dạng có tư thế, điểm phát hiệu ứng và cách nối đòn riêng. Dùng thử cùng một trận khi tắt và bật VFX.

Dùng tên riêng fantasy tiếng Anh hoặc tiếng Nhật cho Pet. Giữ nguyên tên đã duyệt theo ID, kể cả khi tên thư mục khác tên hiển thị. Ví dụ, `fire_hac_viem_dao_02` là **Enjinmaru** và `tidecrest` là **Tidecrest**. Bậc, hệ và số dạng có nhãn riêng. Mô tả đặc quyền bằng tiếng Việt trong hồ sơ Pet. Mặt thẻ trong trận chỉ hiển thị hình. Khi đổi tên hiển thị, giữ ID, khóa lưu, đường dẫn nguồn và phiên bản đã phát hành.

Mọi Pet ở **tất cả 11 bậc (`D` → `ancient`)** đều có cùng **1 bậc (`rank`) duy nhất** qua **3 dạng tiến hóa `form` = `1`, `2`, `3`** (`progression_type: "evolvable"`) và **1 cấp độ chung (`Lv 1..30`)**: Dạng 1 → Dạng 2 tại `Lv 10`, Dạng 2 → Dạng 3 tại `Lv 20` (bảo toàn Cấp độ, EXP, Sao, Cổ Ngữ). **Luật 1 dạng `fixed_legendary` đã bị bãi bỏ hoàn toàn từ SOP v3.4** (`schema_version: "3.4.0"`). Tuyệt đối không đánh đồng `form: 1/2/3` với bậc `basic/s/mega`.
- **Cổng Mở Khóa Ultimate:** Nhóm **Sub-S (`D`, `C`, `B`, `A`)** **KHÔNG có Ultimate** ở cả 3 dạng (`Passive + Basic + Elemental + Auto-Rage` thuần túy; `ultimate_card_id: null`, `vfx.ultimate: null`). Nhóm **S+ (`S`, `legendary`, `mega`, `mega_s`, `galaxy`, `titan`, `ancient`)** mở khóa **1 thẻ Ultimate độc quyền trên mỗi dạng (`1, 2, 3`)** gắn với `owner_pet_id` và `(pet_rank, pet_form)`.
- Không suy ra dạng của Pet từ hậu tố ảnh trong thư viện. Chỉ thay đổi bàn cờ khi hiệu ứng đã đăng ký yêu cầu. Ví dụ dòng `tidecrest_line` (Hạng `S`, 3 dạng `water_tidecrest_01` → `water_tidecrest_02` → `tidecrest`) nhận và hồi Khiên tăng tiến theo dạng (`tide_ripple_guard` → `tide_prism_bastion` → `tide_sanctuary`).

Với Pet bậc S+ đã có `studio_key` trong catalog cục bộ (ví dụ `tidecrest`), sửa thẻ `type: "ultimate"` trong blueprint v3.4. Dùng `--check` để đối chiếu và `--sync` để cập nhật thẻ đã gắn đúng chủ trong catalog. Lệnh build kiểm tra lại danh tính, chỉ số và toàn bộ thẻ trước khi ghi metadata. Quy trình này chỉ thay đổi dữ liệu cục bộ.

```sh
pnpm --filter pokiwar-catalog build
node tools/pet-pipeline/studio-combat.mjs --sync tidecrest
node tools/pet-pipeline/studio-combat.mjs --check tidecrest
node tools/pet-pipeline/build-pet.mjs --key tidecrest --skip-sync
```

# **MỤC LỤC**

* **PHẦN 1:** Hệ thống Thống nhất 11 Bậc (`D` → `ancient`) × 3 Dạng Tiến Hóa, Cổng Ultimate, Kim Tự Tháp Cân Bằng / UI / Game-Feel & Vòng đời 8 Chặng  
* **PHẦN 2:** DNA Đồ họa Flash Vector, Quy trình Assets 2-Pass & Bản đồ Tài nguyên  
* **PHẦN 3:** Kiến trúc Dynamic Prompt Compiler v3.4 (11 Bậc × 3 Dạng • Tách Hình Thể & Khung Vật Lý • Cultural Motif • Composition Geometry • Biên Dịch 2 Tầng & Random Mutation)  
* **PHẦN 4:** Kiến trúc Quản Lý & Versioning Toàn Bộ Game Assets (Universal Asset Model • Lưu trữ 3 Tầng • manifest.json • PostgreSQL Schema • Blueprint v3.4)  
* **PHẦN 5:** Đặc Tả Admin Portal Dual-Mode (Universal Asset Manager • Pet Production Studio • Production Release Control Tower & API Contract)  
* **PHẦN 6:** Quy Trình Vận Hành Local \-\> Production (Bước 0–7, Publish Bundle & Prod Release), Mẫu Lệnh Giao Việc & 14 Điều Luật Cứng cho AI Agent

# **PHẦN 1: HỆ THỐNG THỐNG NHẤT 11 BẬC (`D` → `ancient`) × 3 DẠNG TIẾN HÓA & VÒNG ĐỜI 8 CHẶNG**

## **1.1. Kiến trúc SOP v3.4: 1 Bậc Duy Nhất × 3 Dạng Tiến Hóa (`form: 1 | 2 | 3`) + 1 Cấp Độ Chung (`Lv 1..30`)**

Từ **SOP v3.4 (2026-12-18)**, Pokiwar **bãi bỏ hoàn toàn** nhánh 1-dạng `fixed_legendary` (từng là Luật 3 cũ ở v3.2/v3.3) và thống nhất 100% Pet vào một kiến trúc duy nhất:

* **Thang 11 Bậc Chuẩn (`PET_RANKS`):**
  `['D', 'C', 'B', 'A', 'S', 'legendary', 'mega', 'mega_s', 'galaxy', 'titan', 'ancient']`
* **Tất cả 11 Bậc (`D` → `ancient`) bắt buộc có đúng 3 dạng tiến hóa (`form: 1 -> 2 -> 3`, `progression_type: "evolvable"`):**
  * Ba dạng trong cùng 1 `evolution_line` dùng chung **1 `rank` duy nhất**, **1 hệ Ngũ Hành duy nhất**, và **1 Cấp độ chung (`Lv 1..30`)**.
  * **Mốc tiến hóa:** Dạng 1 → Dạng 2 mở tại **`Lv 10`**; Dạng 2 → Dạng 3 mở tại **`Lv 20`**. Khi tiến hóa đổi sang `pet_id` kế tiếp, **toàn bộ Cấp độ, EXP, Sao Tinh Hồn (`1★–6★`) và Cổ Ngữ được bảo toàn 100%**.
  * **Cấm nhầm lẫn Dạng với Bậc:** Dạng 1/2/3 biểu thị mức trưởng thành hình thái của cùng một loài Pet trong cùng một `rank`, **KHÔNG phải** sự thăng hạng từ `basic → s → mega`. Pet Hạng `D` Dạng 3 vẫn mang khung và dải sức mạnh Hạng `D`; Pet Hạng `S` Dạng 1 ngay từ khi triệu hồi đã mang khung Vàng Hạng `S` và mở khóa Ultimate riêng của Dạng 1!
  * **Tương thích ngược có phạm vi hẹp:** `packages/asset-manifest-core` chỉ duy trì bộ đọc legacy cho các bundle/manifest R2 lịch sử mang `schema_version: "3.2.0"` hoặc `"3.3.0"`. Mọi authoring mới (`schema_version: "3.4.0"`) và toàn bộ `packages/pokiwar-catalog` cấm tuyệt đối `fixed_legendary` (`0` dòng đơn dạng).
* **Cổng Mở Khóa Ultimate (Ultimate Unlock Gate):**
  * **Sub-S (`D`, `C`, `B`, `A`):** **KHÔNG có Ultimate** ở cả 3 dạng (`form: 1, 2, 3`). Bộ kỹ năng gồm **Nội tại (`Passive`) + Đánh thường (`Basic`) + Đòn Hệ (`Elemental`) + Đánh Nộ tự động (`Auto-Rage`)** (`ultimate_card_id: null`, `vfx.ultimate: null`, `skill_cards: []` trong blueprint v3.4).
  * **S+ (`S`, `legendary`, `mega`, `mega_s`, `galaxy`, `titan`, `ancient`):** Mở khóa **Thẻ Ultimate độc quyền ở cả 3 dạng (`form: 1, 2, 3`)**, tăng tiến sức mạnh và tầm vóc hiệu ứng đồng thời theo cả hai trục: **`Dạng 1 < Dạng 2 < Dạng 3`** và **`S < legendary < mega < mega_s < galaxy < titan < ancient`**.

## **1.2. Kim Tự Tháp 11 Bậc (`D` → `ancient`): Cân Bằng, Khung UI/UX, Ngân Sách Hình Ảnh & Game-Feel**

| # | Mã Bậc (`rank`) | Nhóm | Ultimate | Mana / CD / Ngọc Bàn | Phí Tiến Hóa (`pm`) / Mảnh Trùng | Khung UI / Chân Dung (`RANK_VISUAL_TIERS`) | Cảm Giác Trận (`vfxScale` · `shake` · `hitstop` · `atmosphere`) | Ngân Sách Tạo Hình (3 Dạng `1 -> 2 -> 3`) |
| :---- | :---- | :---- | :---- | :---- | :---- | :---- | :---- | :---- |
| 1 | `D` | Sub-S | **Không** | — | `600‰` / `8` | **Matte Slate Stone** (`frame_rank_d_slate`) | `0.72×` · `0.25×` · `40ms` · `none` (không tối nền) | Mộc mạc, tối giản 3 màu phẳng, dáng gọn thân thiện, cấm giáp nặng / vòng sáng / bầu trời vũ trụ. |
| 2 | `C` | Sub-S | **Không** | — | `800‰` / `10` | **Tempered Bronze** (`frame_rank_c_bronze`) | `0.80×` · `0.35×` · `48ms` · `none` | Chiến linh sơ cấp gọn gàng, có mào/vuốt/vân hệ nhẹ, nét sạch, cấm hào quang lớn. |
| 3 | `B` | Sub-S | **Không** | — | `1000‰` / `12` | **Brushed Cobalt Steel** (`frame_rank_b_cobalt`) | `0.88×` · `0.50×` · `56ms` · `none` | Tinh anh sắc bén, phát triển lưỡi/sừng/vây nguyên tố rõ rệt, vẫn giữ gọn, cấm vòng thiên hà. |
| 4 | `A` | Sub-S | **Không** | — | `1250‰` / `15` | **Royal Amethyst Crest** (`frame_rank_a_amethyst`) | `0.96×` · `0.65×` · `66ms` · `none` (`dim 0.08`) | Cao thủ chiến đấu: mảng giáp lớp tinh gọn + 1 vũ khí/ấn đặc trưng sắc nét; cấm sky-dome vũ trụ & không có Ultimate. |
| 5 | `S` | **S+** | **Có (3 dạng)** | `40` / `3` / `4–6` | `1600‰` / `25` | **Gold Crest** (`frame_rank_s_gold`) | `1.05×` · `0.82×` · `80ms` · `focal` (`dim 0.28`) | Mở đầu nhóm S+: ấn tiêu điểm ánh vàng sắc sảo, viền năng lượng tinh gọn; **không chiếm toàn bầu trời** để nhường trần cho bậc cao hơn. |
| 6 | `legendary` | **S+** | **Có (3 dạng)** | `44` / `3` / `6–8` | `2000‰` / `35` | **Mythic Amber** (`frame_rank_legendary_amber`) | `1.12×` · `0.94×` · `92ms` · `horizon` (`dim 0.40`) | Thần thú / chiến thần cổ ngữ hổ phách, vật thể nguyên tố xoay quanh; mở lớp `back_aura` từ Dạng 2–3. |
| 7 | `mega` | **S+** | **Có (3 dạng)** | `48` / `3` / `8–10` | `2500‰` / `45` | **Platinum Blade** (`frame_rank_mega_platinum`) | `1.18×` · `1.05×` · `102ms` · `field` (`dim 0.50`) | Vũ trang bạch kim và lưỡi đao sinh học độ tương phản cực gắt, trường năng lượng chiến đấu phủ sân. |
| 8 | `mega_s` | **S+** | **Có (3 dạng)** | `52` / `3` / `10–12` | `3000‰` / `55` | **Astral Silk** (`frame_rank_mega_s_astral`) | `1.24×` · `1.15×` · `112ms` · `dome` (`dim 0.58`) | Mảnh mai siêu nhiên, dải lụa tinh quang / vương miện / pháp khí rộng 3.5–4× thân (zoomed-out 30/70), mái vòm năng lượng tinh vân. |
| 9 | `galaxy` | **S+** | **Có (3 dạng)** | `56` / `4` / `12–14` | `3800‰` / `70` | **Cosmic Nebula** (`frame_rank_galaxy_nebula`) | `1.32×` · `1.26×` · `122ms` · `cosmic` (`dim 0.68`) | Đỉnh cao Tiên hiệp – Vũ trụ: bất đối xứng táo bạo, đại vũ khí / tinh vân ngân hà cuộn sau lưng, bầu trời vũ trụ bung mở khi tung Ultimate. |
| 10 | `titan` | **S+** | **Có (3 dạng)** | `60` / `4` / `14–15` | `4600‰` / `85` | **Reactor Titan** (`frame_rank_titan_reactor`) | `1.38×` · `1.38×` · `132ms` · `seismic` (`dim 0.74`) | Cự nhân trọng giáp hình học dày, vai cực rộng, lõi lò phản ứng rực sáng, xung chấn địa chấn toàn trường. |
| 11 | `ancient` | **S+** | **Có (3 dạng)** | `65` / `4` / `16` | `5500‰` / `100` | **Sacred Ancient Mandala** (`frame_rank_ancient_mandala`) | `1.46×` · `1.50×` · `145ms` · `sacred` (`dim 0.82`) | Siêu thực thần thánh, hình học thiêng đồng tâm (vòng Mandala, thiên nhãn, nhật nguyệt), nhật thực Thánh Ấn phủ kín toàn màn hình! |

*Lưu ý tương thích ngược:* Các mã tier cũ `common_1..3`, `galaxy_awakened`, `special_fantasy` chỉ còn được `packages/asset-manifest-core` nhận diện khi đọc manifest v3.2/v3.3 lịch sử hoặc quy đổi qua `normalizePetRank()` (`common_1 → D`, `common_2 → C`, `common_3 → B`, `galaxy_awakened → galaxy`, `special_fantasy → legendary`). Không sinh dữ liệu catalog mới bằng các mã tier cũ này.

## **1.3. Quy tắc vào trận: Xuất hiện đồng thời (simultaneous\_idle) — KHÔNG có Spawn**

* Hai Pet của phe ta và phe địch **đứng sẵn đồng thời ở hai bên bàn cờ** ngay khi kết thúc chuyển cảnh mở màn và lập tức chạy hoạt ảnh chờ lượt (`Idle`).  
* **Hệ quả kỹ thuật bắt buộc:** Loại bỏ hoàn toàn trạng thái `Spawn`, hoạt ảnh `spawn` và âm thanh `spawn` riêng của từng Pet khỏi State Machine, Blueprint và Admin Portal. Hệ thống chỉ phát 1 âm thanh mở trận dùng chung (`sfx_battle_start`).

## **1.4. Toàn bộ 8 chặng vòng đời chuẩn của 1 Pet**

1. **Ngoài trận – Album / Chưa sở hữu:** Bóng đen (`silhouette`), hệ Ngũ Hành, bậc hiếm và gợi ý nguồn thu thập.  
2. **Ngoài trận – Kho Pet & Đội hình:** Chân dung (`portrait_128`), khung phẩm chất/sao, hoạt ảnh `Idle` ở trang chi tiết.  
3. **Ngoài trận – Nâng cấp sức mạnh:** Lên cấp (`Lv 1..30`), tiến hóa 3 dạng `Form 1 → Form 2 (Lv 10) → Form 3 (Lv 20)` đổi sang `pet_id` kế tiếp (áp dụng cho **tất cả 11 bậc `D..ancient`**, bảo toàn cấp/EXP/Sao/Cổ Ngữ), Đột phá Tinh Hồn `1★–6★`, khảm Cổ Ngữ và mở lớp Aura ở bậc `legendary+`.  
4. **Trong trận – Chờ lượt (Idle & Status):** Chuyển động thở/lơ lửng/vẫy đuôi-dải lụa liên tục \+ hiển thị lớp `back_aura` xoay nhẹ (từ bậc `legendary+` Dạng 2–3) \+ biểu tượng hiệu ứng (Khiên, Bỏng, Đóng băng, Choáng, Hào quang đầy Nộ).  
5. **Trong trận – Đánh thường.** Khi ghép ngọc Kiếm, diễn đòn theo hình thể. Pet cận chiến tiếp cận và chạm đích. Pet đánh xa truyền lực tới điểm phát đang chuyển động. Trong liên kích, giữ nhịp ra chiêu thường và nối từ thế vừa chạm sang động tác tiếp theo. Chỉ trở về thế chờ sau đòn cuối nếu trận còn tiếp diễn.
6. **Trong trận – Hấp thụ tài nguyên (Resource Absorb)**. Ngay khi từng cụm ngọc bắt đầu tan, Pet đang ăn ngọc phản ứng nhẹ bằng các khớp và ánh sáng riêng cho Kiếm, Khiên, Mana, Nộ hoặc Hệ. Nối phản ứng vào nhịp thở, chuyển động cánh, đuôi và đòn kế tiếp. Không bay hạt từ ngọc lên thanh tài nguyên. Chọn thời gian lấy đà, ra đòn và hồi thế theo đặc điểm khung xương, hệ và tốc độ của Pet. Chỉ cập nhật chỉ số theo sự kiện của Combat Engine.
7. **Trong trận – Nộ và Ultimate.** Khi thanh Nộ đầy, Combat Engine tự kích hoạt đòn Nộ sau chuỗi ngọc cho **mọi Pet ở cả 11 bậc**. HUD nháy thanh Nộ, không hiện thẻ và không chờ người chơi bấm. **Chỉ nhóm S+ (`S`, `legendary`, `mega`, `mega_s`, `galaxy`, `titan`, `ancient`)** mới có một thẻ Ultimate độc quyền dạng đứng **cho mỗi dạng (`form: 1, 2, 3`)**, hiển thị ảnh và không in tên chiêu; nhóm **Sub-S (`D`, `C`, `B`, `A`)** không có Ultimate ở bất kỳ dạng nào. Tác động lên bàn cờ, trạng thái và số lần gây sát thương phải khớp với sự kiện của engine và Kim Tự Tháp 11 bậc. Khiên có thể giữ lượt mà không gây sát thương.
8. **Trong trận – Trúng đòn / Gục / Thắng (Hit, Faint, Victory):** Giật lùi \+ chớp trắng khi dính đòn; ngã gục/tan biến khi HP về 0; ăn mừng nhẹ khi chiến thắng.

# **PHẦN 2: DNA ĐỒ HỌA FLASH VECTOR, QUY TRÌNH ASSETS 2-PASS & BẢN ĐỒ TÀI NGUYÊN**

## **2.1. DNA Thị giác chuẩn Pokiwar ("Flash Vector Gradient" thay vì Sticker phẳng)**

Để Pet đạt độ sắc sảo, bóng bẩy và huyền ảo đúng chất webgame Flash Á Đông thập niên 2010 (hệ Áo Kỳ Truyền Thuyết / Tái Nhĩ Hào / Aola Star / Pokiwar), toàn bộ quy chuẩn hình ảnh khóa cứng theo 4 đặc trưng:

* **Nét mực sắc bén biến thiên (Razor-sharp tapered lineart):** Nét mảnh và vuốt nhọn tại chóp giáp, tóc, vũ khí; viền màu đậm trùng tông hoặc bỏ viền tại lõi năng lượng phát quang (chỉ Pet Thường cấp 1 giữ viền đều tròn trịa hơn).  
* **Chuyển sắc Vector bóng bẩy (Sleek glossy hard-edged vector gradients):** Thay thế tô màu phẳng bị lì bằng chuyển sắc vector sạch, gắt độ tương phản ở giáp, tinh thể, tóc và dải lụa. Tuyệt đối tránh chất liệu 3D nhựa/đất sét, vết xước kim loại kiểu phương Tây hoặc cọ sơn dầu mờ.  
* **Tỷ lệ khung & Luật Bất Đối Xứng:** Pet bậc cao (Mega/Galaxy/Titan) phá vỡ đối xứng trái–phải bằng vũ khí ngoại cỡ vắt chéo, một bên tay cự giáp, dải lụa uốn rộng hoặc ấn chú sau lưng. **Khóa tỷ lệ: tối đa 20–25% toàn bộ Pet trong game mới có cánh; 75–80% còn lại dùng 7 kiểu điểm neo bóng dáng không cánh.**  
* **Kiểm thử trên nền tối sâu (\#0B0A18) & Phân tách 2 lớp kiểu Flash MovieClip:**  
  * Luôn sinh và duyệt ảnh Concept trên nền đêm tối `#0B0A18` để AI mở khóa đúng độ phát sáng trắng–neon rực rỡ (tránh bẫy nền trắng làm xỉn màu).  
  * Trong game, Pet bậc cao được cấu thành từ 2 lớp hiển thị độc lập: `core_body.webp` (thân, giáp, vũ khí, dải lụa sắc nét) và `back_aura.webp` (tùy chọn, hoặc dùng VFX thư viện chung) chứa ấn thái cực/vòng năng lượng/cầu lửa render ở chế độ **`Additive / Screen`** xoay hoặc thở độc lập sau lưng Pet.  
  * **Tách bạch VFX kỹ năng:** Các hiệu ứng buff theo lượt (như tấm khiên lục giác năng lượng chắn trước mặt) là lớp VFX do engine vẽ đè trong trận, tuyệt đối không vẽ cố định vào `core_body`.

## **2.2. Quy trình tạo ảnh 2-Pass (Tách Sáng tạo khỏi Ràng buộc Kỹ thuật)**

Không ép AI làm cả 2 việc cùng lúc trong 1 prompt:

9. **Bước 1A — Concept Pass (concept\_raw.png):** Mở khóa sáng tạo tối đa theo 7 trục để AI sinh dáng cực ngầu trên nền tối `#0B0A18` (cho phép có đủ vũ khí, hào quang, ấn trận) giúp bạn duyệt đúng thần thái và khí chất Pet.  
10. **Bước 1B — Clean Production Pass (core\_body\_raw.png):** Khi đã chốt `concept_raw.png`, dùng chính ảnh đó làm ảnh gốc (Image-to-Image) với lệnh giữ nguyên 100% tạo hình nhân vật, nhưng **gỡ bỏ bóng sàn, khói mờ loang mép và tách phần hào quang nền rời ra** để pipeline tách nền bằng AI Alpha Matting (`BiRefNet` / `RMBG-2.0`) cắt sắc từng mũi giáp mà không bị lem viền. (Với Pet Thường không có hào quang phức tạp, có thể dùng trực tiếp 1-Pass).

## **2.3. Bản đồ Tổng thể Assets suốt vòng đời Pet**

70% hiệu ứng thuộc **Thư viện Dùng Chung** (5 khung thẻ bài Ngũ Hành, bộ 6 Motion Rig vật lý trong Registry, gói VFX 5 hệ, gói SFX mặc định 5 hệ, từ điển Board Mutation Primitives). Danh mục Assets đầu vào cho mỗi Pet mới:

| STT | Chặng vòng đời | Asset đầu vào (Lưu trên R2 intake/\<pet\_id\>/, khai báo r2\_key trong blueprint.json) | Loại | Bắt buộc | Nguồn sinh từ Dynamic Compiler |
| :---- | :---- | :---- | :---- | :---- | :---- |
| 1 | Duyệt thần thái & Lưu trữ gốc | `concept_raw.png` | Ảnh 2D | Khuyên lưu | Sinh bằng prompts/01\_concept.txt (Bước 1A). |
| 2 | Idle, Đánh thường, Hit, Faint, Victory, Album, Kho | `core_body_raw.png` | Ảnh 2D | **Bắt buộc** | Sinh bằng prompts/02\_clean\_pass.txt từ concept\_raw.png. Agent tách nền bằng BiRefNet/RMBG-2.0 sinh sprite.webp, portrait\_128.webp, silhouette.webp. |
| 3 | Hào quang nền xoay/phát sáng riêng | `back_aura_raw.png` | Ảnh 2D | Tùy chọn (Galaxy/Ancient) | Tách lớp vòng ấn/vầng sáng nền để render chế độ Additive sau lưng Pet (hoặc trỏ ID từ kho aura\_vfx dùng chung). |
| 4 | Chuyển động đa lớp (Vũ khí, dải lụa, đuôi, cánh) | `parts/body.png, parts/weapon.png, parts/ribbon.png...` | Ảnh 2D tách lớp | Tùy chọn (Pet S+) | Cắt nhanh 2–4 lớp từ core\_body\_raw.png bằng Krita/Photoshop để gắn rig chuyển động độc lập. |
| 5 | Tiến hóa đổi dáng (**Mọi bậc `D` → `ancient`**) | `<line>_01, <line>_02, <line>_03 (thư mục intake riêng, dùng chung 1 rank)` | Ảnh 2D | **Bắt buộc (3/3 dạng)** | Sinh bằng prompts/03\_evolution.txt cho Dạng 1 (→ Dạng 2) và Dạng 2 (→ Dạng 3); Dạng 3 là `null`. |
| 6 | Bật Thẻ Bài kỹ năng (Card Cut-in) | `cards/<skill_id>_art.png` | Ảnh 2D (16:9 / 4:3) | **Bắt buộc cho S+ (3 dạng)** | Sinh bằng prompts/04\_skill\_card.txt kèm ảnh tham chiếu core\_body\_raw.png. Nhóm Sub-S (`D..A`) không có thẻ Ultimate (`skill_cards: []`). |
| 7 | Đánh thường (Ăn ngọc Kiếm) | `audio/attack_normal.wav` | Âm thanh SFX | Tùy chọn (Fallback hệ) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4A (0.4s–0.8s, khớp chất liệu material). |
| 8 | Kích hoạt Thẻ Bài / Tung Nộ | `audio/skill_<skill_id>.wav` | Âm thanh SFX/Cry | **Khuyên bắt buộc Pet S+** | Sinh bằng prompts/05\_audio\_sfx.txt mục 4B (1.0s–1.8s). |
| 9 | Trúng đòn (Hit) | `audio/hit_voice.wav` | Âm thanh Voice/SFX | Tùy chọn (Fallback) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4C (0.25s–0.5s). |
| 10 | Gục ngã (Faint) | `audio/faint.wav` | Âm thanh Voice/SFX | Tùy chọn (Fallback) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4D (0.6s–1.2s). |
| 11 | Chiến thắng (Victory) | `audio/victory.wav` | Âm thanh Voice/SFX | Tùy chọn (Fallback) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4E (0.7s–1.3s). |
| 12 | Toàn bộ dữ liệu, trục thiết kế & kịch bản trận | `blueprint.json` | JSON v3.0 | **Bắt buộc** | Admin Portal tự khởi tạo sẵn 80% trong Git repo, bạn hoàn thiện chỉ số, execution\_sequence và liên kết r2\_key. |

*\*Toàn bộ file ảnh .png và âm thanh .wav đầu vào được upload lên Cloudflare R2 từ Admin Portal (không commit file nhị phân vào Git); chỉ blueprint.json và prompts/\*.txt nằm trực tiếp trong Git repo.\**

# **PHẦN 3: KIẾN TRÚC DYNAMIC PROMPT COMPILER v3.4 (11 BẬC × 3 DẠNG & OPEN COMBINATORIAL FANTASY SYSTEM)**

Để mở khóa độ đa dạng tạo hình không giới hạn mà vẫn khóa chặt DNA 2D Flash Vector, **Kim Tự Tháp 11 Bậc × 3 Dạng Tiến Hóa** và khả năng vận hành của Combat Engine, Dynamic Prompt Compiler v3.4 kết hợp trục `(rank, form)` chuẩn với bộ trục mở tách đôi **Hình thể thị giác (`entity_archetype`)** khỏi **Khung chuyển động vật lý (`motion_rig`)**, cùng **Motif văn hóa (`cultural_motif`)** và **Bố cục hình học (`composition_geometry`)**.

## **3.1. Bộ Trục Thông Số Mở (Đầu vào cho UI Admin Portal Tab 1)**

### **Trục 1 — Hệ Ngũ Hành (element)**

| Mã (id) | Tên hiển thị | Bảng màu & Mô-típ ánh sáng tự động biên dịch | Audio/VFX Fallback |
| :---- | :---- | :---- | :---- |
| `metal` | Kim | Bạc ánh thép, vàng kim, xám titan, lõi trắng–vàng chói; họa tiết tia sét, lưỡi đao, bánh răng sắc cạnh. | `metal` |
| `wood` | Mộc / Thảo | Xanh ngọc lục bảo, xanh rừng đậm, nhấn vàng chanh/vàng kim; họa tiết gân lá phát sáng, dây leo gai, phong đao. | `wood` |
| `water` | Thủy | Xanh dương coban, xanh điện cyan, trắng băng tuyết; họa tiết tinh thể băng, sóng lượn, giọt nước ánh sáng. | `water` |
| `fire` | Hỏa | Đỏ thẫm, cam rực, đen than, lõi vàng–trắng chói; họa tiết ngọn lửa vuốt nhọn, dung nham, tro tàn phát sáng. | `fire` |
| `earth` | Thổ | Nâu hắc diện thạch, vàng cát, cam hổ phách, xám đá tảng; họa tiết mảnh đá bay, tinh thể đất, địa chấn. | `earth` |
| `light` | Quang (Mở rộng) | Trắng ngọc trai, vàng thánh quang, xanh lam nhạt; họa tiết tia sáng hình học, ấn nhật nguyệt. | `metal` |
| `dark` | Ám (Mở rộng) | Tím đen vũ trụ, đỏ huyết, bạc lạnh, lõi hồng tím neon; họa tiết dây tơ bóng tối, khói sắc cạnh, ấn ma pháp. | `fire` |

### **Trục 2 — Cấp bậc (`rank`: 11 Bậc) & Dạng tiến hóa (`form`: `1 | 2 | 3`)**

Chọn 1 trong 11 bậc chuẩn tại Bảng 1.2 (`D, C, B, A, S, legendary, mega, mega_s, galaxy, titan, ancient`) và 1 trong 3 dạng (`form: 1 | 2 | 3`). Mọi tổ hợp đều khóa `progression_type = "evolvable"`.

* **Quy tắc tự động (Rank & Form Budget Guardrail — SOP v3.4):**  
  * **Sub-S (`D`, `C`, `B`, `A`):** Ngân sách hình ảnh mộc mạc → tinh anh gọn gàng, tối đa 3 mảng màu chính ở Dạng 1; tự động bơm `no giant galaxy halo ring behind back`, `no cosmic sky-dome backdrop`; **`back_aura = null`**, **`skill_cards = []` (KHÔNG có Ultimate)**.
  * **`S`:** Khởi đầu nhóm S+: sắc nét với 1 ấn tiêu điểm ánh vàng (`Gold Crest`), cấm vòng thiên hà khổng lồ hay bầu trời vũ trụ chiếm khung (`atmosphere: focal`); mở khóa 1 thẻ Ultimate riêng cho từng dạng `1, 2, 3`.
  * **`legendary / mega / mega_s`:** Mở khóa cổ ngữ hổ phách (`Mythic Amber`), vũ trang bạch kim (`Platinum Blade`), dải lụa tinh quang 30/70 (`Astral Silk`), và `back_aura` từ Dạng 2–3.
  * **`galaxy / titan / ancient`:** Mở khóa ngân sách tối thượng từ tinh vân vũ trụ (`Cosmic Nebula`), cự nhân lò phản ứng (`Reactor Titan`) tới đối xứng thần thánh Mandala (`Sacred Ancient Mandala`), lõi trắng phát quang cực mạnh và `back_aura` ấn trận/vầng sáng phía sau ở Dạng 2–3.
  * **Phân cấp 3 dạng (`form: 1 -> 2 -> 3`):** Dạng 1 (`Lv 1..9`) gọn gàng giữ nhận diện gốc và chừa không gian tiến hóa; Dạng 2 (`Lv 10..19`) mở rộng mào/vũ khí/tư thế; Dạng 3 (`Lv 20..30`) giải phóng toàn bộ ngân sách thị giác của `rank` đó (`03_evolution.txt` sinh cho Dạng 1 & 2, `null` cho Dạng 3).

### **Trục 3 — Chất liệu chủ đạo (material) — Tác động cả Hình ảnh lẫn Âm thanh SFX**

| Mã (id) | Tên hiển thị | Từ vựng Hình ảnh biên dịch | Từ vựng Âm thanh SFX tự động ghép |
| :---- | :---- | :---- | :---- |
| `crystal` | Tinh thể / Pha lê | `sharp angular faceted translucent crystal plates, internal glowing energy veins, crisp prismatic specular highlights` | `resonant crystal chime, sharp glass-blade slice, sparkling gem shatter` |
| `organic` | Sinh học (Lông/Vảy/Lá) | `sleek stylized fur/scales/botanical plates, razor-pointed tufts, glossy natural vector shading` | `ferocious swift claw swipe, crisp elemental whoosh, nimble creature cry` |
| `armored_metal` | Giáp cổ / Kim loại | `ornate segmented polished alloy armor with crisp metallic filigree trim, sharp beveled edges (no dirty scratches)` | `sharp metallic blade clang, heavy armored impact, resonant steel ring` |
| `pure_energy` | Năng lượng thuần khiết | `luminous elemental spirit body formed of stylized hard-edged plasma/flame/water streams, blinding white-core luminance` | `crackling plasma surge, ethereal resonant chime, high-voltage energy burst` |
| `mecha` | Cơ khí / Công nghệ | `thick interlocking geometric mecha plates, visible precision joints, glowing reactor cores and visor optics` | `hydraulic servo punch, heavy bass mechanical slam, charging laser hum` |
| `shadow_cloth` | Vải lụa / Bóng tối / Rối | `flowing elongated razor-tipped silk ribbons, ornate dark cloth folds, ethereal floating threads or spirit seals` | `eerie silk whip snap, hollow spectral echo, ominous mystical bell` |

### **Trục 4A — Đại nhóm Hình thể Fantasy (entity\_archetype)**

Tách rời hoàn toàn khỏi skeleton chuyển động để nghệ sĩ thoải mái sáng tạo mọi dạng tồn tại từ sinh vật, thần chiến đến pháp bảo thành tinh:

| Mã (id) | Tên hiển thị | Phạm vi tạo hình mở rộng |
| :---- | :---- | :---- |
| `beast_mythic` | Thần Thú / Linh Điểu / Côn Trùng | Dã thú bốn chân, thần điểu, hải thú, rồng phương Đông, bọ ngựa/bọ cạp giáp xác. |
| `humanoid_avatar` | Nhân Hình / Thần Chiến / Rối Ma | Tỷ lệ 3.5–5.5 đầu kiểu Flash chiến thần, tiên tử, tinh linh hoặc rối ma điều khiển dây tơ. |
| `elemental_cosmic` | Thực Thể Nguyên Tố / Hư Không | Tinh linh thuần năng lượng, khối plasma, slime nguyên tố, thực thể hư không phi giải phẫu. |
| `living_relic` | Pháp Bảo / Thánh Vật Thành Tinh | Nhật luân cổ đại, phi kiếm thành tinh, chuông cổ, đèn lồng hồn phách có lõi mắt phát sáng. |
| `duo_swarm` | Hợp Thể / Kỵ Sĩ / Triệu Hồi | Tổ hợp 2 thực thể thống nhất (tiểu tinh linh + cự thú hộ vệ, pháp sư + rối chiến hoặc bầy vệ tinh). |

### **Trục 4B — Khung Chuyển Động Vật Lý (motion\_rig) — Khóa cứng 6 Rig vào Engine Capabilities Registry**

6 khung vật lý được khai báo trong `assets/style-guide/registries/capabilities.json` (`motion_rigs`) để Combat Engine & Battle Director nội suy chuyển động đồng bộ:

| Mã (motion\_rig) | Tên hiển thị | Hành vi vật lý trong trận | Default Idle Motion |
| :---- | :---- | :---- | :---- |
| `grounded_small` | Chân ngắn / Nhảy nhẹ | Trọng tâm thấp, nhún nhảy gọn quanh bệ đứng. | `grounded_small_idle` |
| `grounded_agile` | Linh hoạt / Lao chém | Tư thế săn mồi/võ sĩ đứng chắc, lao nhanh cận chiến sắc bén. | `grounded_agile_idle` |
| `grounded_heavy` | Hạng nặng / Trụ vững | Khối nặng bám trụ kiên cố, rung chấn khi di chuyển/đánh. | `grounded_heavy_idle` |
| `floating_hover` | Lơ lửng trọng lực nhẹ | Trôi lơ lửng không chạm đất, nhịp phất dải lụa/vòng năng lượng. | `floating_hover_idle` |
| `serpentine_coil` | Uốn lượn chữ S | Cuộn thân uốn sóng dọc trục đứng, lao xiên khi tấn công. | `serpentine_coil_idle` |
| `radiant_emblem` | Thánh vật xoay đồng tâm | Xoay vòng ấn/vệ tinh quanh tâm giữa khung (lý tưởng cho `living_relic` / `ancient`). | `radiant_emblem_idle` |

#### **Bảng Ánh xạ Tương thích Ngược (`blueprint.json` v3.2 `body_plan` -> v3.3)**

Các `blueprint.json` cũ dùng `body_plan` vẫn được compiler & validator tự động quy đổi không gãy dữ liệu:

| `body_plan` (v3.2 Legacy) | `entity_archetype` (v3.3) | `motion_rig` (v3.3) |
| :---- | :---- | :---- |
| `starter_critter` | `beast_mythic` | `grounded_small` |
| `agile_quadruped` / `insectoid_armored` | `beast_mythic` | `grounded_agile` |
| `celestial_humanoid` / `mystic_puppeteer` | `humanoid_avatar` | `floating_hover` |
| `xuanhuan_avatar` | `humanoid_avatar` | `grounded_agile` |
| `heavy_titan` | `humanoid_avatar` | `grounded_heavy` |
| `serpentine_dragon` | `beast_mythic` | `serpentine_coil` |
| `floating_entity` | `elemental_cosmic` | `floating_hover` |
| `duo_rider` | `duo_swarm` | `grounded_agile` |

### **Trục 5 — Phong Cách Văn Hóa / Mỹ Thuật (`cultural_motif`, chọn 1 hoặc phối tối đa 2)**

| Mã (id) | Tên hiển thị | Ngôn ngữ trang trí biên dịch vào Prompt |
| :---- | :---- | :---- |
| `xuanhuan` | Tiên Hiệp / Huyền Huyễn | Ấn ngọc, dải lụa tiên hiệp bay gió, bùa chú và phi kiếm Á Đông. |
| `mythic_ancient` | Thần Thoại Cổ Đại / Sa Mạc | Phù điêu đền cổ, vòng nhật nguyệt, khối tháp obelisk và cổ ngữ vàng đồng. |
| `cyber_mecha` | Cơ Khí Tương Lai / Cyber | Mảng giáp hợp kim sắc nét, kính visor quang học, ống dẫn năng lượng và động cơ phản lực. |
| `gothic_abyss` | Gothic / Hắc Ám Hư Không | Đỉnh nhọn kiến trúc Gothic, vương miện hắc ám, đèn lồng xiềng xích và ánh tím huyết. |
| `royal_celestial` | Hoàng Gia / Thánh Kỵ Sĩ | Hoa văn hoàng tộc tinh xảo, giáp vai nghi lễ, trường kích/quyền trượng thánh kỵ sĩ. |
| `tribal_primal` | Bộ Lạc / Hoang Dã Nguyên Thủy | Hoa văn chiến tranh bộ lạc, nanh vuốt chạm khắc, bùa xương thú nguyên thủy. |

### **Trục 6 — Bố Cục Hình Học & Góc Máy (`composition_geometry`)**

Gỡ bỏ khóa cứng góc nhìn 3/4 ở `WORLD_LOCK` để `ancient` và `living_relic` đạt đúng thế uy nghi:

| Mã (id) | Tên hiển thị | Luật góc nhìn & Bố cục |
| :---- | :---- | :---- |
| `asymmetric_dynamic` | Góc 3/4 Phải Bất Đối Xứng | Góc 3/4 chiến đấu hướng sang PHẢI (`facing RIGHT`), nhấn đường chéo bất đối xứng (mặc định cho đa số Pet). |
| `sacred_symmetry` | Đối Xứng Thần Thánh / Mandala | **Gỡ bỏ lệnh `facing RIGHT`:** góc chính diện đối xứng tâm hoặc vòng tròn Mandala (dành cho `ancient` hoặc `living_relic`). |
| `spiral_vortex` | Xoáy Ly Tâm Uốn Lượn | Đường xoắn ốc năng lượng/đuôi/lụa cuộn động từ tâm khung hình. |
| `dominant_monolith` | Khối Nặng Trụ Vững | Bố cục tháp khối vững chãi từ dưới lên trên, mở rộng vai/thân trên áp đảo. |

### **Trục 7 — Điểm neo bóng dáng (silhouette\_anchor) — Luật Chống Spam Cánh**

Admin Portal **hiển thị thanh thống kê trực tiếp** tỷ lệ Pet có cánh hiện tại trong Catalog và cảnh báo vàng nếu vượt mốc **25%**.

| Mã (id) | Tên hiển thị | Luật bơm vào Prompt & Bộ lọc Negative tự động |
| :---- | :---- | :---- |
| `oversized_weapon` | Vũ khí ngoại cỡ vắt chéo / cầm tay | Đại kiếm, lưỡi hái, trường thương, song luân, đại bác dài vượt khung thân. **`Tự động bơm NO WINGS`**. |
| `asymmetric_limb` | Cự giáp / Tay quái thú bất đối xứng | Một bên cánh tay/vai bọc cự giáp quái thú hoặc lưỡi đao lớn gấp 2–3 lần bên còn lại. **`Tự động bơm NO WINGS`**. |
| `flowing_ribbons_tails` | Dải lụa dài / Đa đuôi uốn chữ S | Dải lụa tiên hiệp, khăn choàng rách gió hoặc nhiều đuôi năng lượng uốn rộng hai bên. **`Tự động bơm NO WINGS`**. |
| `orbiting_relics` | Ấn trận / Pháp khí / Phi kiếm bay quanh | Vòng thái cực, trống sấm, chuỗi hạt, 4–6 phi kiếm hoặc tinh cầu quay quanh sau lưng. **`Tự động bơm NO WINGS`**. |
| `low_predator_coil` | Dáng vồ sát đất / Cuộn thân chữ S | Lấp khung bằng cơ bắp, đuôi móc sắc và dáng vồ chéo góc mạnh mẽ. **`Tự động bơm NO WINGS`**. |
| `spectral_vortex` | Xoáy năng lượng / Màn sương sắc cạnh | Phù hợp thực thể phi vật chất, lơ lửng trên xoáy nguyên tố góc cạnh. **`Tự động bơm NO WINGS`**. |
| `winged_majesty` | Đôi cánh lớn sắc cạnh (Giới hạn \<= 25%) | Chỉ mở khi chọn đúng mục này: cánh năng lượng/tinh thể/lông vũ vuốt nhọn như lưỡi kiếm xòe rộng sau lưng. |

### **Trục 8 — Khí chất (vibe) & Hạt nhân nguyên bản (seed)**

* **Khí chất (`vibe`):** `fierce_agile`, `regal_mystic`, `ethereal_dreamy` (*Mộng ảo – Thanh tao*, dùng cho tiên linh / mỹ nhân dạ hội), `brutal_heavy`, `mischievous_dark`, `ancient_divine`, `playful_bright`.
* **Ý tưởng hạt nhân (`seed`):** Văn bản ngắn gọn (1–2 câu) định danh nét độc bản không trùng lặp (có thể tự nhập, bấm **`Random Mutation`** hoặc sinh gián tiếp từ **`Reference Deconstructor`**).

## **3.2. Cơ chế Biên Dịch 2 Tầng & Random Mutation trong Code**

### **Tầng 1: Deterministic Rule Engine (Bắt buộc — Chạy tức thì 0ms trong Admin Portal)**

Hàm thuần `compilePetPrompts(axes: PetDesignAxesInput): CompiledPromptBundle` thực hiện 4 phép tính cứng:

11. **WORLD\_LOCK\_V33 tinh gọn:**  
    * Chỉ khóa **chất liệu đồ họa 2D Flash Vector Gradient** (nét mực sắc bén biến thiên, chuyển sắc bóng bẩy tương phản cao trên nền `#0B0A18` hoặc `#FFFFFF` cho `common_1`, cấm 3D/nhựa/sơn dầu mờ) và **vệ sinh kỹ thuật** (chừa lề ít nhất 15% bốn phía, không bóng sàn, không chữ/UI).  
    * **Không ép cứng `facing RIGHT` trong WORLD\_LOCK:** chỉ áp dụng `facing RIGHT` khi `composition_geometry === 'asymmetric_dynamic'`; khi `composition_geometry === 'sacred_symmetry'` trình biên dịch sinh bố cục đối xứng tâm không có `facing RIGHT`.  
12. **Giao thoa Hệ × Chất liệu (Element × Material Matrix):** Tra bảng tổ hợp 7×6 để tạo cụm mô tả màu sắc \+ chất liệu mượt mà.  
13. **Bơm Bộ lọc Loại trừ Động (Dynamic Negative Injection):** Giữ nguyên bộ lọc cấm 3D, cấm bóng sàn, tự động bơm `NO WINGS` khi `silhouette_anchor !== 'winged_majesty'`, bơm `no chibi` cho các dạng trưởng thành không phải `compactScale`, cấm `giant galaxy halo ring` ở `D..S` và cấm `cosmic sky-dome backdrop` ở toàn bộ nhóm Sub-S (`D..A`).  
14. **Xuất đồng bộ trọn gói 6 file Prompt \+ Draft `blueprint.json` v3.4 (`schema_version: "3.4.0"`):** `01_concept.txt`, `02_clean_pass.txt`, `03_evolution.txt` (sinh cho **Dạng 1 và Dạng 2 của tất cả 11 bậc `D..ancient`**, chỉ `null` ở Dạng 3), `04_skill_card.txt`, `05_audio_sfx.txt`, `06_back_aura.txt` (từ `legendary+` Dạng 2–3).

### **Hàm Đột Biến Ngẫu Nhiên: `generateRandomMutation(currentWingRatio)`**

Phối ngẫu nhiên các cặp trục **đối lập về văn hóa và vật liệu** (ví dụ `xuanhuan` × `cyber_mecha`, `gothic_abyss` × `royal_celestial`, `wood` × `mecha`, `living_relic` × `radiant_emblem` × `sacred_symmetry`) để gợi ý nhanh ý tưởng dị biến trên Tab 1. Nếu `currentWingRatio >= 25%` (hoặc `>= 0.25`), hàm **tự động loại `winged_majesty`** khỏi tập lựa chọn.

### **Tầng 2 & Reference Deconstructor (Vision LLM — Chỉ chạy tại Local)**

Widget **Reference Deconstructor** gọi `POST /api/admin/pet-studio/deconstruct-reference` (chặn cứng ở `production` mode) với system prompt chỉ cho phép AI **bóc tách cấu trúc thiết kế trừu tượng** (tỷ lệ, bố cục, tương phản sáng tối, motif văn hóa, điểm neo) và viết lại thành **`seed` nguyên bản 100%** + tự điền toàn bộ trục Tab 1.

# **PHẦN 4: KIẾN TRÚC QUẢN LÝ & VERSIONING TOÀN BỘ GAME ASSETS (SOP v3.4)**

## **4.1. Danh mục Toàn bộ Loại Assets được Quản lý & Serve trong Game (asset\_type)**

Mọi tài nguyên phục vụ cho Client/Server game đều được chuẩn hóa dưới cùng một mô hình **Versioned Asset Bundle** định danh bằng bộ ba `(asset_type, asset_key, version)`. Không còn bất kỳ asset tĩnh nào hardcode ngoài tầm kiểm soát của Admin Portal:

| Mã asset\_type | Phạm vi tài nguyên trong game | Sản phẩm runtime được tối ưu & serve | Yêu cầu QA / Kiểm định riêng |
| :---- | :---- | :---- | :---- |
| `pet` | Toàn bộ vòng đời Pet & Thẻ Bài kỹ năng | `sprite.webp, back_aura.webp, parts/*.webp, portrait_128.webp, silhouette.webp, cards/*_final.webp, audio/*.ogg/.mp3, runtime_meta.json, qc_preview.png` | Pass Schema v3.4 (tương thích ngược v3.2/v3.3) \+ 20 trận giả lập headless (crashes \=== 0\) \+ Pet Sandbox QC |
| `vfx` | Hiệu ứng chiêu thức, đòn đánh, nổ ngọc bàn cờ, trạng thái (Khiên lục giác, Bỏng, Băng), vòng hào quang sao (aura\_vfx) | Sprite sheet / .webp frames / JSON particle config / shader params | Kiểm tra blend\_mode, kích thước khung, đối chiếu ID trong Code Registry |
| `audio` | Nhạc nền (BGM), SFX hệ thống (sfx\_battle\_start, UI click), gói SFX Fallback theo (element, material) | .ogg \+ .mp3 chuẩn hóa \-14 LUFS, metadata thời lượng & điểm lặp (loop\_start\_ms, loop\_end\_ms) | Kiểm tra không clipping, đúng ngưỡng thời lượng, đúng \-14 LUFS |
| `arena` | Bối cảnh đấu trường trận đấu, nền sảnh, bệ đứng Pet, lớp parallax | bg\_desktop.webp, bg\_mobile.webp, lớp foreground/ambient, tọa độ neo 2 vị trí Pet (left\_anchor, right\_anchor) | Kiểm tra độ tương phản nền tối (\#0B0A18 tone) làm nổi Pet & bàn cờ |
| `board` | Bộ ngọc Match-3 (Kiếm, Khiên, Mana, Nộ, Ngũ Hành), khung bàn cờ, hiệu ứng khóa/đóng băng/cường hóa ô ngọc | Atlas / .webp kích thước chuẩn lưới ô \+ config mapping theo gem\_type | Kiểm tra đủ toàn bộ gem\_type và trạng thái ô ngọc bắt buộc |
| `ui` | Khung Thẻ Bài theo 5 hệ Ngũ Hành, khung phẩm chất/sao, icon hệ/trạng thái, nút HUD chiến đấu | .webp / .svg \+ thông số 9-slice / padding vùng đặt ảnh và text | Kiểm tra tỷ lệ co giãn và độ nét ở mật độ màn hình 1x / 2x |
| `item` | Đá tiến hóa, mảnh Pet, tiền tệ, rương, banner sự kiện, khung avatar | icon\_128.webp, art\_full.webp, metadata mô tả hiển thị | Kiểm tra dung lượng tối ưu và khóa ID chống trùng |

## **4.2. Kiến trúc Lưu trữ 3 Tầng & Quy tắc Versioning Bất Biến (Git • R2 • PostgreSQL \+ Redis)**

* **Tầng 1 — Git Repo (Source of Truth về Code, Registry & Metadata Intake):**  
  * Chỉ theo dõi mã nguồn, registry năng lực (`assets/style-guide/registries/`), metadata text (`assets/intake/<asset_type>/<asset_key>/blueprint.json` hoặc `asset.json`) và bộ prompt (`prompts/*.txt` cho Pet).  
  * **Tuyệt đối không commit bất kỳ file nhị phân nặng nào vào Git.** Bắt buộc đưa `.asset-cache/` và `assets/runtime/` vào `.gitignore`.  
* **Tầng 2 — Cloudflare R2 (Lưu trữ Nhị phân Đầu vào & Phân phối Bundle Bất Biến):**  
  * Tái sử dụng module R2 sẵn có trong repository. Hệ thống phân định 2 vùng chứa độc lập hoàn toàn:  
    * **Vùng intake (Private):** Tiền tố `intake/<asset_type>/<asset_key>/...` chứa toàn bộ assets thô đầu vào do Local Admin Portal upload lên khi bấm **Lưu**. Trong Git repo chỉ lưu đối tượng `AssetRef: { "r2_key": "intake/...", "sha256": "<hex>", "updated_at": "<ISO>" }`.  
    * **Vùng bundles (Public Immutable CDN):** Tiền tố `bundles/<asset_type>/<asset_key>/<version>/...` chứa từng phiên bản đóng gói hoàn chỉnh do Local Admin Portal bấm **Publish Bundle** đẩy lên.  
    * **Quy ước \<version\> bất biến:** `v<major>.<minor>.<patch>-<short_sha8>` (ví dụ `v1.0.0-9c4f21a8`). Tuyệt đối không ghi đè thư mục version cũ để đảm bảo Rollback tức thì và không dính cache CDN cũ. Header bắt buộc cho file runtime: `Cache-Control: public, max-age=31536000, immutable`. Mọi thư mục version trên R2 bắt buộc chứa 1 file **`manifest.json`** tự chứa.  
* **Tầng 3 — PostgreSQL Production & Redis Cache (Single Source of Truth cho Live Game):**  
  * Chỉ Production Admin Portal mới có quyền ghi vào PostgreSQL Production khi bạn bấm **Release** (hoặc Rollback / Unpublish). Bất cứ khi nào có thay đổi Release/Rollback, transaction DB tự động tăng **`catalog_version`** (số nguyên tăng dần) và bắn tín hiệu làm mới cache Redis. Game Server và Client dựa vào `catalog_version` để hot-reload đúng bản tài nguyên đang active mà không cần restart server.

## **4.3. Hợp đồng manifest.json Thống Nhất cho Mọi Loại Asset (Bundle Manifest v3.4)**

Mỗi khi bấm Publish Bundle ở Local, CLI sinh ra file `bundles/<asset_type>/<asset_key>/<version>/manifest.json` theo cấu trúc chuẩn sau (`3.4.0` cho bundle SOP v3.4 có `rank`/`form`/`motion_rigs`, vẫn đọc tương thích ngược với `3.2.0` & `3.3.0`):

```json
{
  "manifest_version": "3.4.0",
  "asset_type": "pet",
  "asset_key": "light_solar_astrolabe_03",
  "display_name": "Thái Dương Tinh Bàn",
  "version": "v1.0.0-9c4f21a8",
  "content_sha256": "9c4f21a87e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d",
  "r2_prefix": "bundles/pet/light_solar_astrolabe_ancient/v1.0.0-9c4f21a8/",
  "files": [
    { "path": "sprite.webp", "r2_key": "bundles/pet/light_solar_astrolabe_ancient/v1.0.0-9c4f21a8/sprite.webp", "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "size_bytes": 68420, "mime_type": "image/webp" },
    { "path": "portrait_128.webp", "r2_key": "bundles/pet/light_solar_astrolabe_ancient/v1.0.0-9c4f21a8/portrait_128.webp", "sha256": "589152346b4c96570530b213f5b14f832b86b18c6da585a47b4452a500095931", "size_bytes": 12450, "mime_type": "image/webp" },
    { "path": "runtime_meta.json", "r2_key": "bundles/pet/light_solar_astrolabe_ancient/v1.0.0-9c4f21a8/runtime_meta.json", "sha256": "ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb", "size_bytes": 2180, "mime_type": "application/json" }
  ],
  "required_capabilities": {
    "min_engine_schema": "3.3.0",
    "board_ops": ["CONVERT_GEMS"],
    "motion_presets": ["radiant_emblem"],
    "motion_rigs": ["radiant_emblem"],
    "statuses": []
  },
  "asset_dependencies": [
    { "asset_type": "vfx", "asset_key": "vfx_wood_emerald_cross_slash", "min_version": "v1.0.0" },
    { "asset_type": "vfx", "asset_key": "vfx_board_wood_crystal_bloom", "min_version": "v1.0.0" },
    { "asset_type": "ui", "asset_key": "card_frame_wood", "min_version": "v1.0.0" }
  ],
  "qa_report": {
    "validated": true,
    "sim_matches": 20,
    "sim_crashes": 0,
    "checked_at": "2026-12-09T05:00:00Z"
  },
  "payload": {
    "blueprint": { "comment": "Snapshot đầy đủ blueprint.json v3.4 (hoặc metadata loại asset tương ứng)" },
    "runtime_meta": { "comment": "Tọa độ neo, audio fallback, thông số hiển thị" }
  },
  "published_at": "2026-12-09T05:05:00Z",
  "published_by": "local-studio"
}
```

## **4.4. Mô hình Bảng PostgreSQL Quản lý Versioning Toàn Bộ Assets (Production)**

Tái sử dụng PostgreSQL hiện có của dự án, bổ sung 4 bảng cốt lõi chuẩn hóa (cùng projection sang bảng nghiệp vụ `pets` / `pet_skill_cards` trong cùng transaction khi release Pet):

* **game\_assets (Con trỏ Active đang serve cho Game):** Lưu trữ `id, asset_type, asset_key (UNIQUE (asset_type, asset_key)), display_name, status ('released' | 'disabled'), active_version, active_r2_prefix, active_manifest (JSONB), updated_at, updated_by`.  
* **game\_asset\_versions (Lịch sử mọi phiên bản bất biến đã/đang phát hành):** Lưu trữ `id, asset_type, asset_key, version (UNIQUE (asset_type, asset_key, version)), r2_prefix, content_sha256, manifest (JSONB), state ('released' | 'superseded' | 'rolled_back'), release_batch_id, released_at, released_by, release_notes`.  
* **asset\_release\_batches (Nhật ký phát hành nguyên tử & Audit):** Lưu trữ `id, catalog_version (BIGINT tăng dần tự động), action ('RELEASE' | 'BATCH_RELEASE' | 'ROLLBACK' | 'UNPUBLISH'), actor, summary, items_json (JSONB), created_at`.  
* **game\_catalog\_state (1 dòng duy nhất lưu con trỏ toàn cục):** Lưu trữ `active_catalog_version, updated_at` — Game Server và Client chỉ cần gọi `GET /api/catalog/manifest?since=<version>` để kiểm tra và tải phần chênh lệch (delta) khi có bản Release mới.

## **4.5. Checklist Nghiệm thu & Cấu trúc Thư mục Repo Chuẩn**

Giữ nguyên 7 tiêu chuẩn duyệt ảnh \+ 4 tiêu chuẩn duyệt âm thanh cho Pet từ bản trước, đồng thời áp dụng quy tắc tối ưu chung cho mọi asset khác (WebP không vỡ nét, Audio chuẩn \-14 LUFS, JSON hợp lệ Schema). Cập nhật cây thư mục chuẩn hóa cho toàn bộ assets:

```
aetheria-soulbound/
├── apps/
│   └── admin-portal/                      # Admin Portal Dual-Mode (ADMIN_ASSET_MODE=local|production)
│       └── src/features/
│           ├── asset-manager/             # Universal Asset Manager + Production Release Control Tower
│           └── pet-studio/                # Pet Production Studio 4 Tab (gắn trực tiếp vào Asset Manager)
├── packages/
│   ├── asset-manifest-core/               # Schema v3.4 (11 bậc × 3 dạng, tương thích ngược v3.2/v3.3), Compatibility Gate & Version parser
│   ├── pet-prompt-compiler/               # Tầng 1 Rule Engine 11 bậc × 3 dạng & blueprint v3.4 template cho Pet
│   └── storage-r2/                        # Module cấu hình & uploader Cloudflare R2 sẵn có trong repo
├── assets/
│   ├── style-guide/
│   │   ├── references/                    # Ảnh mẫu chuẩn DNA Flash Vector
│   │   └── registries/                    # Danh mục năng lực code (board_ops, motions, statuses, vfx_contracts)
│   ├── intake/                            # [GIT TRACKED] Chỉ lưu JSON metadata & prompts/*.txt (KHÔNG binary)
│   │   ├── pet/<pet_id>/
│   │   │   ├── blueprint.json             # Schema v3.4 chứa AssetRef trỏ R2 intake/pet/<pet_id>/...
│   │   │   └── prompts/*.txt
│   │   ├── vfx/<vfx_key>/asset.json
│   │   ├── audio/<audio_key>/asset.json
│   │   ├── arena/<arena_key>/asset.json
│   │   ├── board/<board_key>/asset.json
│   │   ├── ui/<ui_key>/asset.json
│   │   └── item/<item_key>/asset.json
│   └── runtime/                           # [GITIGNORED] Local build output phục vụ QC & Sandbox trước khi Publish
│       └── <asset_type>/<asset_key>/
├── .asset-cache/                          # [GITIGNORED] Local intake cache tải từ R2 theo sha256
│   └── intake/<asset_type>/<asset_key>/
├── tools/
│   ├── asset-pipeline/                    # CLI dùng chung: sync-intake, build-asset, publish-bundle
│   └── pet-pipeline/                      # CLI chuyên sâu Bước 0–7 cho Pet (xuất ra bundle tương thích asset-pipeline)
└── docs/
    └── workflows/
        └── ADD_PET_SOP.md                 # Bản sao nội bộ SOP v3.4 trong repo
```

## **4.6. Mẫu chuẩn blueprint.json cho Pet (Schema v3.4 — Thống nhất 11 Bậc × 3 Dạng)**

```json
{
  "schema_version": "3.4.0",
  "pet": {
    "id": "wood_jade_mantis_01",
    "name": "Bọ Ngựa Ngọc Bích (Dạng 1)",
    "element": "wood",
    "tier": "S",
    "rank": "S",
    "form": 1,
    "evolution_line": "wood_jade_mantis_line",
    "evolves_from": null,
    "progression_type": "evolvable",
    "design_axes": {
      "element": "wood",
      "tier": "S",
      "rank": "S",
      "form": 1,
      "material": "crystal",
      "entity_archetype": "beast_mythic",
      "motion_rig": "grounded_agile",
      "cultural_motif": ["xuanhuan", "tribal_primal"],
      "composition_geometry": "asymmetric_dynamic",
      "silhouette_anchor": "asymmetric_limb",
      "vibe": "fierce_agile",
      "has_wings": false,
      "seed": "Bọ ngựa tinh thể ngọc bích rừng cổ Dạng 1 với 1 càng lưỡi liềm sắc bén bất đối xứng"
    },
    "attack_style": "melee",
    "scale_ratio": 0.78,
    "acquisition": {
      "methods": ["stage_boss_drop", "shard_exchange"],
      "album_hint": "Thu thập tại Tinh Cầu Rừng Pha Lê hoặc Đấu Trường Thảo; tiến hóa Dạng 2 tại Lv 10 và Dạng 3 tại Lv 20."
    },
    "evolution": {
      "next_pet_id": "wood_jade_mantis_02",
      "min_level": 10,
      "stone_cost": 25
    },
    "fixed_upgrade": {
      "max_stars": 5,
      "breakthrough_levels": [10, 20, 30],
      "aura_vfx_by_star": {
        "3": "vfx_aura_wood_crystal_t1",
        "5": "vfx_aura_wood_crystal_t2"
      }
    },
    "base_stats": { "hp": 1190, "atk": 92, "def": 58, "crit_rate": 0.14 }
  },
  "rendering": {
    "animation_mode": "procedural_single",
    "segmentation_engine": "birefnet",
    "concept_source": {
      "r2_key": "intake/pet/wood_jade_mantis_s/concept_raw.png",
      "sha256": "7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069",
      "updated_at": "2026-12-09T04:30:00Z"
    },
    "core_body_source": {
      "r2_key": "intake/pet/wood_jade_mantis_s/core_body_raw.png",
      "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "updated_at": "2026-12-09T04:30:00Z"
    },
    "back_aura": {
      "enabled": false,
      "source": null,
      "blend_mode": "additive",
      "rotation_deg_per_sec": 0
    }
  },
  "choreography": {
    "battle_entry": "simultaneous_idle",
    "motion_rig": "grounded_agile",
    "motion_preset": "grounded_agile",
    "idle": { "motion": "grounded_agile_idle", "ambient_vfx": "vfx_wood_crystal_glint" },
    "normal_attack": {
      "trigger": "sword_match",
      "motion": "melee_scythe_dash",
      "impact_vfx": "vfx_wood_crystal_slash",
      "hit_stop_ms": 70,
      "camera_shake": "medium"
    },
    "resource_absorb": { "flash_color": "#50FFB0", "vfx": "vfx_absorb_spark" },
    "hit_reaction": { "motion": "recoil_flash_white" },
    "faint": { "motion": "fade_collapse" },
    "victory": { "motion": "victory_blade_salute" }
  },
  "audio": {
    "attack_normal": {
      "r2_key": "intake/pet/wood_jade_mantis_s/audio/attack_normal.wav",
      "sha256": "ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb",
      "updated_at": "2026-12-09T04:30:00Z"
    },
    "hit_voice": {
      "r2_key": "intake/pet/wood_jade_mantis_s/audio/hit_voice.wav",
      "sha256": "589152346b4c96570530b213f5b14f832b86b18c6da585a47b4452a500095931",
      "updated_at": "2026-12-09T04:30:00Z"
    },
    "faint": {
      "r2_key": "intake/pet/wood_jade_mantis_s/audio/faint.wav",
      "sha256": "4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a",
      "updated_at": "2026-12-09T04:30:00Z"
    },
    "victory": {
      "r2_key": "intake/pet/wood_jade_mantis_s/audio/victory.wav",
      "sha256": "ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d",
      "updated_at": "2026-12-09T04:30:00Z"
    },
    "fallback_element": "wood",
    "fallback_material": "crystal"
  },
  "skill_cards": [
    {
      "id": "ngoc_liem_doat_menh_f1",
      "name": "Ngọc Liềm Đoạt Mệnh",
      "type": "ultimate",
      "rarity": "S",
      "pet_rank": "S",
      "pet_form": 1,
      "card_art": {
        "r2_key": "intake/pet/wood_jade_mantis_s/cards/ngoc_liem_doat_menh_art.png",
        "sha256": "bc54f4d60f1cec0f9a6cb70e13f2107a4f34fb63faecb3a7fd08014dd2b3fa02",
        "updated_at": "2026-12-09T04:30:00Z"
      },
      "sfx": {
        "r2_key": "intake/pet/wood_jade_mantis_s/audio/skill_ngoc_liem_doat_menh.wav",
        "sha256": "1b4f0e9851971998e732078544c96b36c3d01cedf7caa332359d6f1d61557a4d",
        "updated_at": "2026-12-09T04:30:00Z"
      },
      "cost": { "mana": 40, "rage": 0 },
      "cooldown_turns": 3,
      "description": "Chuyển 3 viên ngọc Thổ thành ngọc Kiếm và chém xuyên giáp gây sát thương nhân theo số viên Kiếm trên bàn cờ.",
      "execution_sequence": [
        {
          "step": 1,
          "action": "PLAY_CARD_CUTIN",
          "dim_backdrop": 0.65,
          "pet_motion": "skill_cast_scythe_raise",
          "duration_ms": 650
        },
        {
          "step": 2,
          "action": "BOARD_MUTATE",
          "operation": "CONVERT_GEMS",
          "params": { "from": "earth", "to": "sword", "max_count": 3 },
          "board_vfx": "vfx_board_wood_crystal_bloom",
          "duration_ms": 380
        },
        {
          "step": 3,
          "action": "DEAL_DAMAGE",
          "formula": "atk * 1.45 + COUNT_GEMS('sword') * 55",
          "vfx": "vfx_wood_emerald_cross_slash",
          "hit_stop_ms": 110,
          "camera_shake": "heavy"
        }
      ]
    }
  ],
  "publishing": {
    "asset_type": "pet",
    "current_bundle_version": "v1.0.0-9c4f21a8",
    "last_published_r2_prefix": "bundles/pet/wood_jade_mantis_s/v1.0.0-9c4f21a8/",
    "last_published_at": "2026-12-09T05:05:00Z"
  }
}
```

*(Ghi chú: Trạng thái đã lên Production hay chưa KHÔNG lưu cứng trong Git JSON mà được quản lý duy nhất tại PostgreSQL Production — vì cùng 1 bundle có thể đã release ở Staging nhưng chưa release ở Production.)*

# **PHẦN 5: ĐẶC TẢ ADMIN PORTAL DUAL-MODE (UNIVERSAL ASSET MANAGER & PET PRODUCTION STUDIO)**

## **5.1. Kiến trúc Dual-Mode (ADMIN\_ASSET\_MODE \= local \| production)**

Một mã nguồn Admin Portal duy nhất nhưng phân tách quyền hạn tuyệt đối theo môi trường:

* **Chế độ local (Workstation sáng tạo & đóng gói):** Mở toàn bộ công cụ tạo/chỉnh sửa: Universal Asset Manager (`/admin/assets`) và Pet Production Studio (`/admin/pet-studio`). Có quyền gọi R2 `intake/` (upload raw), chạy CLI local (`tools/asset-pipeline/`, `tools/pet-pipeline/`), mở Sandbox test và bấm **Publish Bundle to R2** (`bundles/<type>/<key>/<version>/`). **Không có nút ghi trực tiếp vào PostgreSQL Production và không giữ credentials Production DB.**  
* **Chế độ production (Live-Ops Release Control Tower):** Ẩn toàn bộ chức năng ghi đĩa local / chạy CLI build. Mở giao diện Release Queue, Compatibility Gate, Batch Release, Version History & 1-Click Rollback cho toàn bộ 7 loại `asset_type`. Mọi xem trước (ảnh sprite, VFX, âm thanh, arena, Pet Sandbox) đều đọc trực tiếp từ R2 Public CDN theo `r2_prefix` của từng version.

## **5.2. Đặc tả Giao diện Universal Asset Manager (/admin/assets)**

* **Màn hình 1 — Live Catalog & Version Explorer (Chạy ở cả Local & Production):** Bộ lọc nhanh theo asset\_type (Tất cả \| Pet \| VFX \| Audio \| Arena \| Board \| UI \| Item), trạng thái (Active \| Có bản mới chờ Release \| Blocked \| Disabled) và thanh tìm kiếm. Hiển thị cho từng Asset: Preview thumbnail, asset\_key, active\_version đang chạy trên Prod, latest\_published\_version trên R2, và trạng thái đồng bộ. Bấm vào bất kỳ Asset nào mở Version Timeline: xem diff metadata, nghe thử âm thanh / xem ảnh từ R2, và nút Rollback về phiên bản này (1 chạm trên Production).  
* **Màn hình 2 — Universal Asset Intake & Publish (Chỉ bật ở local mode):** Form tạo/sửa nhanh cho các loại asset phi-Pet (vfx, audio, arena, board, ui, item): chọn asset\_type, đặt asset\_key, khai báo metadata & asset\_dependencies, kéo-thả file gốc \-\> bấm Lưu Intake lên R2 (upload lên R2 intake/\<type\>/\<key\>/ \+ ghi asset.json vào Git repo). Nút Build & Optimize Local (nén WebP / chuẩn hóa Audio \-14 LUFS / kiểm tra độ phân giải) \-\> Preview trực tiếp kết quả \-\> bấm Publish Bundle (vX.Y.Z-\<hash\>) lên R2.  
* **Màn hình 3 — Production Release Control Tower (Trọng tâm của production mode):**  
  * **Hàng chờ phát hành (Release Queue):** Tự động quét R2 bundles/ và đối chiếu với PostgreSQL Production để gom tất cả các phiên bản bundle mới chưa release (hiển thị rõ tag NEW hoặc UPDATE v1 \-\> v2).  
  * **Cổng Kiểm Tra Tương Thích Tự Động (Compatibility Gate):** Với mỗi bundle đang chờ, Backend Production tự chạy 4 chốt kiểm tra và hiển thị đèn trạng thái:  
    * **1\. Code Capability Check:** Đối chiếu required\_capabilities (min\_engine\_schema, board\_ops, motion\_presets, statuses) với bản code đang chạy thực tế trên Production. Nếu thiếu \-\> báo đỏ **`BLOCKED: Cần deploy code Production chứa [tên capability]`** và khóa cứng nút Release.  
    * **2\. Asset Dependency Check:** Đối chiếu asset\_dependencies xem các asset phụ thuộc (vfx, ui, audio) đã RELEASED trong DB hay chưa, hoặc đã được tick chọn chung vào cùng một Release Batch hay chưa.  
    * **3\. Integrity & QA Check:** Xác nhận 100% file trong manifest.json tồn tại trên R2 và qa\_report.validated \=== true (với pet bắt buộc sim\_matches \>= 20 và sim\_crashes \=== 0).  
    * **4\. Diff & Preview:** So sánh trực quan phiên bản mới với phiên bản đang chạy (ảnh trước/sau, chỉ số thay đổi, danh sách file thay đổi).  
  * **Hành động phát hành:** Nút Release đơn lẻ (chỉ mở khi đèn Compatibility Gate báo Xanh); Nút Batch Release nguyên tử (Tick chọn nhiều assets: cho phép chọn cùng lúc 1 VFX \+ 1 Audio \+ 1 Pet phụ thuộc và ghi tất cả vào PostgreSQL trong 1 transaction duy nhất, tăng catalog\_version và làm mới cache Redis).

### Thư viện ảnh Google Flow (`/admin/assets/flow-library`)

**Quy trình tạo ba dạng concept từ [Pet Studio → Original](http://127.0.0.1:3400/admin/pet-studio?tab=original)**

1. **Chọn đúng hồ sơ.** Tra theo mã Pet hoặc tên trong Original. Chỉ hỏi lại khi có nhiều hồ sơ cùng tên mà chưa xác định được mã. Ghi tên, mã, bậc và các ô Dạng 1–3 đã có ảnh. Mỗi bộ concept cần đủ **3/3 dạng**, **áp dụng cho TẤT CẢ 11 bậc từ `D` tới `ancient`** — khi đưa vào game, cả 3 dạng (`form: 1 -> 2 -> 3`) đều tiến hóa trong cùng 1 `rank` (`progression_type: "evolvable"`) theo SOP v3.4 mục 1.1.
2. **Mỗi Pet có ba dạng concept.** Lô thường gồm 10 Pet với 30 ảnh. Khi chủ dự án yêu cầu duyệt chung 100 Pet, gom 300 ô vào một trang và xuất một tệp quyết định. Mỗi mã cần đủ ba ảnh concept riêng biệt, theo đúng ô Dạng 1, 2 và 3. Mọi ảnh đã chọn trong Original, kể cả `keep` và `remake`, đều đã duyệt ngoại hình. Giữ đặc điểm nhận diện của mẫu. Điều chỉnh tỷ lệ và tư thế theo bước 3. Nền cảnh, chữ, khung ghép và lỗi cắt ảnh cần được xử lý riêng. Ảnh chỉ tăng độ nét dùng để đối chiếu và không được tính vào bộ ba dạng.
   - **Bố cục chung.** Xem [mẫu Kẻ Kiến Tạo](https://flow.google.com/project/e781e7da-0e88-4ef7-882b-9273b42c2c32/edit/194bfd07-f2a7-4e76-bf77-de71c9087b19). Mỗi ảnh có một Pet toàn thân ở giữa, viền rõ, đủ đầu, chân, cánh, đuôi và phụ kiện thuộc tạo hình. Chừa lề quanh toàn bộ hình, dùng nền đơn sắc tương phản hoặc trong suốt. Khi trình duyệt chỉ thêm vòng sáng bên dưới. Giữ vòng sáng ở lớp riêng để có thể tắt mà không ảnh hưởng đến cơ thể.
   - **Trình tự áp dụng từ lô 08 và các lô sau.** Xem cả dòng Pet trước khi làm. Xác minh phiếu duyệt theo mã, dạng và SHA-256. Giữ nguyên ảnh đã duyệt, chuyển ô đúng yêu cầu cụ thể và lưu lịch sử. Áp dụng lỗi chung cho cả những ô chủ dự án chưa kịp xem. Một ô bỏ trống không phải là một lượt duyệt.
   - **Dựng mốc trước.** Chọn ảnh đúng nhất của cùng Pet. Ưu tiên mốc chủ dự án đã duyệt. Nếu chưa có, dựng lại mốc chính, thường là Dạng 3, từ Original. Nếu Dạng 1 hoặc 2 được duyệt làm gốc thì phát triển Dạng 3 trực tiếp từ ảnh đó. Kiểm tra hình mới trước khi đưa vào Flow làm Image Reference cho dạng còn thiếu. Dùng chính tệp vừa kiểm tra, lưu SHA-256 của từng ảnh đầu vào. Dựng Dạng 1 từ mốc phù hợp, sau đó dùng cặp Dạng 1 và 3 để vẽ Dạng 2. Khi mốc thay đổi, rà lại mọi dạng phụ thuộc trước khi trình duyệt.
3. **Truy nguyên về Original.** Mở ảnh kích thước gốc ngay tại ô dạng của Pet, lấy tệp từ liên kết `/api/admin/pet-studio/original/<tên-tệp>` để kiểm tra nguồn. Chỉ đính kèm Original trực tiếp khi cần dựng mốc. Khi đã có mốc đạt chuẩn, đính kèm concept cùng Pet theo bước 2. Kiểm tra tên tệp, ảnh xem trước và số ảnh trong ô prompt trước khi tạo. Tuyệt đối không tìm, mở hoặc tải ảnh từ `local-gallery/`, ảnh ghép trước khi cắt, web hoặc hồ sơ Pet khác. Nếu ảnh lỗi, tải lại đúng tệp Original. Ảnh tham chiếu đã duyệt trong Original chưa có số dạng được xếp mặc định vào **Dạng 3**. Giữ nguyên các ảnh đã có số dạng. Nếu hồ sơ chưa có ảnh nào, báo thiếu nguồn.
   - **Duyệt bổ sung.** Chỉ thao tác **Bỏ** của người duyệt mới là quyết định loại cuối cùng. Nếu khung có UI, trận đấu hoặc chữ, kiểm tra từng Pet có thể nhìn rõ trước khi bỏ qua. Các khung gần giống cần đối chiếu riêng. Chạy `python3 tools/pet-pipeline/vision-audit.py recheck` để lập danh sách chưa trình duyệt. Không trình lại ảnh đã bị người duyệt bỏ.
   - **Lô 11.293 khung.** Với danh sách cố định này, chạy `python3 tools/pet-pipeline/review-frames.py sheets` để xem các lưới trong `/tmp/aetheria-recheck/`. Đối chiếu từng vùng trong `review-layouts.txt` và các cặp trùng đã kiểm tra trực tiếp trong `review-prior-matches.json`. Khung không rõ chủ thể vẫn phải có ô duyệt. Chạy `python3 tools/pet-pipeline/review-frames.py publish` rồi `node tools/pet-pipeline/build-review-sheets.mjs`. Giữ nguyên `batch-decisions.json` và các lượt duyệt cũ. Số ô xem không đại diện cho số Pet khác nhau.
   - **Lọc trùng và đề xuất bậc trước khi duyệt.** Đối chiếu mã khung và thứ tự các vùng với `review-ranks.txt` trước khi chạy `python3 tools/pet-pipeline/rank-review.py`. Bậc theo cảnh hoặc nhóm tạo hình chỉ là gợi ý, không ghi vào quyết định của người duyệt. Để riêng các ảnh gần trùng, ảnh khớp Original và ảnh chưa rõ chủ thể. Tạo bản phóng to từ từng vùng gốc bằng `node tools/pet-pipeline/build-review-hd.mjs`, chạy `python3 tools/pet-pipeline/test-review-batches.py --hd` rồi khởi động lại `python3 tools/pet-pipeline/serve-studio-review.py --port 3438`. Kiểm tra bộ lọc và ảnh phóng to trên [trang chia lô](http://127.0.0.1:3438/recheck).
   - **Lưu Original.** Sau khi đối chiếu quyết định và lọc trùng, lưu tệp ảnh và ảnh xem trước độc lập vào `artifacts/pokiwar-production/library/original/assets/`. Catalog Original chỉ dùng mã ảnh nội bộ. Để riêng toàn bộ đường dẫn, liên kết ngoài và nhật ký kiểm duyệt trong khu vực xử lý. Thống kê riêng ảnh xếp mặc định vào Dạng 3 và ảnh có số dạng từ nguồn.
4. **Thiết kế ba tư thế riêng.** Ghi trước loài, khuôn mặt, màu chủ đạo, số chi, kiểu di chuyển, sừng, đuôi, cánh và vật nhận diện. Đối chiếu hình với ý kiến chủ dự án, sửa mô tả sai trước khi tạo. Không thêm cánh, thú cưỡi, bạn đồng hành, đổi số chân hay biến Pet thành người. Mỗi dạng đổi đường trục, điểm tựa và động tác, có mức trưởng thành riêng. Với loài thân tròn, có thể phát triển thân thuôn, chi hoặc đuôi theo cấu trúc của loài và góp ý của chủ dự án. [Kẻ Kiến Tạo](https://flow.google.com/project/e781e7da-0e88-4ef7-882b-9273b42c2c32/edit/194bfd07-f2a7-4e76-bf77-de71c9087b19), #0368 và #1767 là mốc so sánh nội bộ.
   - **Chuẩn duyệt ngày 14/12/2026 áp dụng từ lô 08.** Đối chiếu bộ [#2012](../../artifacts/pokiwar-production/library/lo-08/redo/audit/d1-v2/2012.jpg) và [#1756](../../artifacts/pokiwar-production/library/lo-08/redo/audit/d1-v2/1756.jpg) theo [sáu SHA-256](../../artifacts/pokiwar-production/library/lo-08/redo/audit/d1-v2/sha256.txt). Bản rồng Dạng 2 được chọn là bản hạ thấp thân, cánh xếp sau vai. Mốc nhận diện là Original hoặc ảnh cùng dòng đã duyệt. Với Dạng 1 được phép ghép thêm **một** mẫu #1951-D1 hoặc #2997-D1 chỉ để học nét, tỷ lệ chibi và mảng sáng. Chỉ rõ vai trò từng ảnh trong prompt. Không sao chép mặt, màu, tai, cánh hay phụ kiện của mẫu nét.
   - **Vẽ đúng cá tính trước khi phát triển bộ ba.** Chọn nét nổi bật riêng ở đường bao, hình mắt, vật liệu và cách di chuyển. Dùng nét viền màu nhấn nhả, khối màu lớn, bóng cel sắc và phản quang gọn. Dạng 1 sẵn sàng vào trận, biểu cảm theo loài. Tránh dùng chung khuôn đầu tròn, vai mềm, chi ngắn. Dùng ảnh mốc đã kiểm tra để phát triển đầu còn lại, sau đó gắn cả Dạng 1 và Dạng 3 để vẽ Dạng 2. Đổi cả trọng tâm lẫn cấu trúc cơ thể theo tuổi. Ví dụ #2012 giữ tóc sóng, miện và cổ băng trong khi đuôi phát triển từ một đến ba. #1756 giữ bốn cánh kính và đuôi chóp lá qua ba tư thế lơ lửng, thủ thấp và bay. Chỉ áp dụng các đặc điểm giải phẫu đó cho đúng dòng.
   - **Kiểm tra chéo trước khi trình.** So từng bộ cạnh Original và các Pet gần giống ở cùng kích thước, cả khung gốc và 128 px, tắt hiệu ứng và thu phóng mô phỏng. Loại sai chi, lẫn mẫu, trùng mặt hoặc tư thế giữa các dòng, Dạng 2 quá gần Dạng 3 và hình thiếu độ rõ. Khi thay mốc phải kiểm tra lại mọi ảnh phụ thuộc. Lưu nguyên lịch sử. Chỉ giữ phiếu khớp mã, dạng và SHA-256 của đúng bản được chọn.
   - **Tỷ lệ và hướng.** Nếu Original quá nhỏ, dáng đứng cứng, chân quá dài hoặc thiếu chi tiết, giữ nhận diện, vẽ lại pose, góc máy và tỷ lệ trong khung chiến đấu Pokiwar. Với tư thế động bất đối xứng, góc 3/4 hướng phải, trọng tâm rõ, mắt hướng về đối thủ. Không ép hướng với bố cục đối xứng thiêng. Một Pet toàn thân trên nền phẳng tương phản, lề an toàn 15% kể cả cánh và phụ kiện. So ở cùng tỷ lệ sân đấu và 128 px trước khi dùng làm gốc.
   - **Mốc chibi áp dụng từ 18/12/2026.** Chỉ D1 là chibi. Dùng Original cùng dòng để nhận diện. Gắn thêm đúng một mẫu đã duyệt theo hình thể, chọn Solpup #1951, Velvetin #2997, Lunette #2510 hoặc Pyrelune #1367. Mẫu thứ hai chỉ hướng dẫn tỷ lệ, nét và mảng sáng. Đầu và mào chiếm phần chính của dáng non, thân gọn, chi ngắn, mắt rõ hoặc giữ khe mắt gốc. Giản lược trang bị còn một dấu hiệu sức mạnh. Giữ thế chiến đấu, tránh em bé, người lớn thu nhỏ, lông sợi và khối 3D.
   - **Dạng 2 lấy [Valkyron](../../artifacts/pokiwar-production/library/ke-kien-tao/duyet-concept.webp) làm mốc trưởng thành.** Gắn D1 đã kiểm tra, D3 đã kiểm tra rồi đến [mẫu Valkyron](../../artifacts/pokiwar-production/library/ke-kien-tao/form-2/concept_raw.png). Hai ảnh đầu quyết định nhận diện. Mẫu thứ ba chỉ quy định tầm vóc và uy lực. Với hình người, giữ vóc chiến binh trẻ khoảng 14 tuổi theo [prompt gốc](../../artifacts/pokiwar-production/library/ke-kien-tao/form-2/prompt.txt). Với loài khác, dùng giai đoạn tương ứng theo giải phẫu. D2 đã qua chibi, cầm vũ khí hoặc dùng năng lực rõ ràng, trang bị và khối thân còn nhẹ. Giữ màu, khuôn mặt, cách di chuyển và vũ khí của chính dòng. Tránh sao chép tóc, phi kiếm, vòng hoặc nền của Valkyron.
   - **Nếu D2 và D3 giống nhau, vẽ lại cả hai.** Giữ D1 đạt chuẩn. Tạo D3 từ D1 và Original trưởng thành trước, làm rõ đặc trưng cuối ở đường bao, tầm với và trọng tâm. Dùng D3 mới đã kiểm tra để dựng D2 với tư thế riêng. Đối chiếu ở 128 px. Khi bỏ qua hiệu ứng phải còn thấy khác biệt về tỷ lệ, mức phát triển và động tác. Loại cặp chỉ đổi pose, phóng to hoặc thêm hoa văn. Đưa các ảnh thay thế vào cùng một lần cập nhật cho mỗi bộ, giữ bản cũ và trạng thái chờ chủ dự án duyệt.
   - **Dạng 3.** Mạnh nhất trong bộ, có tư thế chiến đấu chủ động. Tách rõ mắt và từng cấu trúc vật liệu. Dùng hiệu ứng phép theo chuyển động, có khoảng trống quanh mặt và thân. Khi sản xuất, tách riêng lớp hào quang. So ba ảnh cùng lúc và tự làm lại các lỗi trước khi trình. Không dùng thu phóng hoặc thêm giáp đơn thuần để mô tả tiến hóa.
   - **Chuẩn chi tiết Pokiwar do chủ dự án duyệt ngày 13/12/2026.** Đối chiếu với [#0368 Dạng 2 V3](https://flow.google.com/u/2/project/961833f1-e604-418e-9719-14589be1ce3c/edit/7c69a046-48d5-4639-8920-7610fa8f1b9d), SHA-256 `d998153cc7c317cf645c39496226bd2dd652bef88370795654dbd73f1a88d26b`. [Prompt và nguồn đã lưu](../../artifacts/pokiwar-production/library/lo-03/flow/revisions/0368-D2-v3.json). Dùng V3 để so chất lượng nét và vật liệu. Đính kèm đúng mốc của Pet theo bước 2. Giữ nguyên file đã duyệt và gắn quyết định với đúng SHA-256.
   - **So với thư viện local trước khi vẽ.** Xem [album Pet nữ](../../artifacts/pokiwar-production/local-gallery/pet-nu/index.html) và các bộ trong [Original](../../artifacts/pokiwar-production/library/original/assets/). Ở #2019, so đầu, thân và điểm tì của từng dạng. Ở #1832, quan sát cách giữ mảng trắng thoáng bên cạnh giáp sắc cạnh. Với nhân vật hình người, so khoảng trống giữa mặt và phụ kiện ở [cặp nữ tóc vàng](../../artifacts/pokiwar-production/local-gallery/pet-nu/images/anh-00001.jpg). Các ảnh nghiên cứu chỉ xem trong máy. Chỉ gửi lên Flow những đầu vào đã có quyền xử lý.
   - **Khung prompt cho các Pet sau.** “Vẽ sprite chiến đấu anime 2D thời game Flash Pokiwar. Giữ [đường bao, mắt, đặc điểm loài và màu nhận diện]. Tạo [động tác, góc nhìn và tỷ lệ ở cấp này]. Viền ngoài đậm theo màu vật liệu, nét trong thanh, vuốt nhọn. Chia màu thành mảng lớn với bóng cel cắt cạnh. Chỉ chuyển sắc nhẹ bên trong một số mảng. Chấm sáng nhỏ ở mắt hoặc cạnh ngọc, giáp. Tách mặt, tay chân và phụ kiện bằng khoảng trống.” Với #0368, tách móng, đốt bụng ngà, giáp nâu và các mặt tinh thể lam tím. Loại bản có ánh viền liên tục, bóng mềm quanh từng chi tiết, bề mặt phồng như nhựa hoặc cảm giác tượng 3D. Giữ chi tiết bằng nét và cách chia mảng. Nếu D1 trong Original là một hạt mầm bay, giữ dáng ấy, dành thay đổi cấu trúc chi cho cấp sau.
5. **Tạo, tải và kiểm tra ảnh.** Chọn Google Flow **Nano Banana 3 · Image · 1:1 · High · x1**. Kiểm tra model, quyền xử lý nguồn, hạn mức và chi phí hiển thị trước khi gửi.
   - **Bộ chuẩn #0055 được duyệt ngày 14/12/2026.** Dùng [D1](../../artifacts/pokiwar-production/library/lo-08/edition-2k/art/0055-D1.jpg), [D2](../../artifacts/pokiwar-production/library/lo-08/edition-2k/art/0055-D2.jpg) và [D3 v2](../../artifacts/pokiwar-production/library/lo-08/edition-2k/revisions/0055-D3-v2.jpg) theo [ba mã SHA-256](../../artifacts/pokiwar-production/library/lo-08/edition-2k/revisions/0055-approved.sha256). Giữ đúng hình thể mầm bay ở D1. D2 mọc chi, đứng thủ, đuôi còn là nụ. D3 trưởng thành hạ trọng tâm, ngực và vai khỏe, mắt thu hẹp, hàm khép, bờm lá và đuôi dương xỉ hoàn thiện. D3 cười, mặt non chỉ giữ làm lịch sử đầu vào của D2. Khi sửa riêng một dạng, lưu đúng ảnh gốc đã dùng và phiếu duyệt theo phiên bản.
   - **Chỉ Dạng 1 là chibi (17/12/2026, áp dụng khi rà lại lô 09 và mọi lô sau).** Giữ nét Flash 2D đơn giản xuyên suốt. Dùng đường bao liền mạch, mảng màu lớn, ít nét trong và bóng cel gọn. Chỉ D1 dùng đầu lớn, thân nhỏ, chi ngắn. D2 đã qua giai đoạn chibi, thân và chi phát triển theo loài, đầu nhỏ đi tương đối, tư thế và điểm tựa riêng, đặc điểm chính đang hình thành. D3 trưởng thành hoàn toàn, tỷ lệ đầu so với thân nhỏ nhất trong bộ nếu giải phẫu cho phép, dáng dứt khoát, trọng tâm có lực và đặc điểm loài hoàn thiện. Với hình thể không có thân hoặc chi, dùng tỷ lệ khối chính và phần phụ có sẵn, hướng vận động và ánh mắt. Không tự thêm giải phẫu hay phụ kiện. Đối chiếu #0055 D3 v2, #1756 và #2012. Giữ nhận diện từ D1 và lấy cấu trúc trưởng thành từ Original cùng dòng. Loại chỉ dẫn đầu to, thân tí hon, mắt em bé khỏi cả phần mô tả riêng của D2 và D3.
   - **Kiểm tra theo bộ.** Đặt Original, D1, D2, D3 cạnh nhau ở 128 px. Phải đọc được thứ tự lớn lên từ dáng và tỷ lệ khi bỏ qua giáp và hiệu ứng. Loại D2 còn giống em bé hoặc đã giống D3. Loại D3 chỉ đổi tư thế, thêm giáp, phóng to hoặc giữ mặt và tỷ lệ non. Khi sửa mốc, kiểm tra lại các ảnh phụ thuộc trước khi dùng. Dựng D3 đạt chuẩn rồi mới tạo D2 từ hai mốc đã kiểm tra. Giữ ảnh cũ, nguồn và quyết định duyệt theo SHA-256. Với lô 09, ưu tiên 2K trên Flow, khi hết hạn mức 2K được phép dùng bản gốc 1K. Ghi kích thước thật và chuyển sang tài khoản đã được chỉ định nếu cần.
   - **Áp dụng cho các dòng sau.** Kiểm tra ba dáng cạnh nhau ở 128 px. D1 có thể vào trận, giữ đúng cách vận động của loài. D2 phải có nét chuyển tiếp riêng, chưa hoàn thiện đặc điểm chính của D3. D3 thay tỷ lệ đầu và thân, biểu cảm, trọng tâm và sức nặng theo giải phẫu từng loài. Giữ nét Flash 2D sạch và mảng bóng cel rõ. Loại D3 chỉ phóng to mặt non hoặc D2 sao chép hình thể trưởng thành. Không chuyển đặc điểm riêng của #0055 sang loài khác.
   - **Nét và màu tạo hình.** Trước khi đặt tên loài, nhìn Original ở 128 px và xác định đường bao, khoảng trống, mảng màu cùng vài nét nhận diện. Để nguyên mảng trơn. Với hổ #1832, vằn là nét màu trên nền trắng. Với hồ ly #1086, đuôi là đường cong khép kín, màu trắng chuyển lam ở chóp và một nét xoáy. Không tự thêm sợi, túm lông, diềm xù, vảy hay chất liệu để lấp chỗ trống. Ngay cả đám lửa, lá và mây cũng có thể chỉ gồm vài mảng màu. Độ nét 2K dùng để giữ mép hình sạch.
   - **Dáng đứng không quyết định khuôn mặt.** Chỉ vẽ da, mặt, tóc và tay chân người ở nơi Original thực sự có. Giữ mặt tối và khe mắt dưới mũ của #1172, hình giáp lá và dải trắng rỗng của #1605. Không mặc định vẽ người mặc giáp. Với dòng đã có gương mặt người, giữ nét riêng của chính dòng ấy. So cùng Original trước khi chọn mốc. Nếu mẫu chibi khác dòng làm đổi đường bao, chỉ dùng nguồn cùng dòng. Khi thấy lỗi ở D1, tách cả các ảnh phụ thuộc để vẽ lại.
   - **Chia việc khi có nhiều nguồn.** Kiểm tra riêng khả năng tạo 2K và 1K trên từng tài khoản Flow Ultra và Pro. Khi được phép dùng cả Meshy MCP, chia theo mã Pet và dạng, đối soát các lượt đã gửi trước khi chạy song song. Dùng đúng mốc đã kiểm tra ở bước 2. Với lô 08, chủ dự án cho phép tối đa 93 ảnh Nano Banana Pro trên Meshy với tổng chi phí tối đa 837 credit. Giới hạn này chỉ áp dụng cho lô 08.
   - **Độ phân giải lô 08.** Giữ ba bộ chủ dự án đã duyệt #1756, #2012 và #0055 với D3 v2. Vẽ lại 97 bộ còn lại. Đặt chỉ dẫn dáng theo từng cấp trong `edition-2k/direction.txt`. `corrections.json` thay thế động tác của đúng ô cần sửa để tránh yêu cầu mâu thuẫn. Chạy `node tools/pet-pipeline/concept-edition.mjs lo-08` trong thư mục gốc. Dùng hàng đợi riêng `edition-2k/web/queue.html` thay cho hàng đợi cũ trong `redo/`. Ngày 15/12/2026 chủ dự án cho phép chuyển các ô còn thiếu sang 1K khi Flow hết hạn mức 2K, giữ nguyên concept. Đặt `edition-2k/target-size.json` thành số `1024` hoặc `2048` trước khi tạo hàng đợi. Chỉ tải JPEG hoặc PNG ở kích thước gốc tương ứng. Xác minh cả hai chiều, giữ nhãn 1K và 2K riêng trên cùng trang duyệt. Giữ nguyên 225 ảnh 2K hiện có. Nếu hết lượt, kiểm tra tài khoản Pro hoặc Ultra được chủ dự án chỉ định. Ghi nguồn, liên kết kết quả, SHA-256 và các ảnh tham chiếu đã dùng. Khi đổi dự án Flow, đặt URL dự án được phép trong `edition-2k/active-project.json` dưới dạng chuỗi JSON rồi tạo lại hàng đợi. Giữ nguyên dự án, định dạng và lời nhắc của các ảnh đã tải. Phiếu cũ giữ làm lịch sử và hướng dẫn nghệ thuật. Lô 08 đã dùng hết ngân sách Meshy. Chưa nhập nháp vào game hoặc đồng bộ lên storage.
   - **Làm lại từ phiếu duyệt.** Giữ nguyên thư mục `flow/` ban đầu. Đặt phiếu trong `redo/owner.json`, các yêu cầu chuyển dạng trong `transfers.json`, mô tả nhận diện và ba động tác riêng trong `direction.txt`. Chạy `node tools/pet-pipeline/chain-concepts.mjs lo-08` với mã lô tương ứng. Chỉ gửi các mục đủ ảnh nguồn trong `queue.json`, theo đúng thứ tự `inputs`. Sau từng đợt, đối chiếu `resultsN.json` và `pathsN` bằng `node tools/pet-pipeline/match-concept-downloads.mjs lo-08 N`. Kiểm tra bằng mắt cả hình, mã, prompt và đường dẫn, nhất là khi tên trùng. Thêm `accept` để lưu kết quả kỹ thuật. Chỉ ghi các mã đã tự kiểm tra hình vào `inspected.json` rồi tạo lại hàng đợi. Đây là bước kiểm tra nội bộ. Chủ dự án duyệt trên trang dựng bằng `node tools/pet-pipeline/chain-concepts.mjs lo-08 --review` sau khi đủ tất cả bộ ba. Lượt duyệt phải khớp cả mã, dạng và SHA-256. Mỗi ảnh thay thế hay chuyển ô phải được duyệt lại.
   - **Độ phân giải.** Mặc định 2K. Từ **bậc S trở lên** theo mục 1.1, ưu tiên **8K** khi Flow Ultra hỗ trợ và trong hạn mức đã cho phép. Nếu Flow chỉ cho tạo 2K rồi tải **8K Upscaled**, giữ cả bản gốc 2K và bản nâng 8K của cùng kết quả. Ghi rõ nguồn gốc 8K, kiểm tra kích thước thực, lưu SHA-256 riêng và liên kết hai tệp với cùng mã ảnh. Chỉ tính một dạng. Nếu chưa có 8K, lưu bản gốc tốt nhất khả dụng và lý do, không tự phóng ảnh để ghi nhận đạt 8K. Đưa đủ cả 3 dạng (`form: 1, 2, 3`, `progression_type: "evolvable"`) của dòng S+ vào game theo SOP v3.4.
   - **Kiểm tra nét.** So với Original và chuẩn V3 ở cùng chiều cao, xem 100% và 128 px. Mí, đồng tử, đốm sáng, ngón, móng, mép giáp, lớp lông và mặt cắt ngọc phải tách rõ khi có trong mẫu. Nếu viền dày nuốt chi tiết, mảng màu bệt, chi dính nhau hoặc thiếu chi tiết nhận diện thì sửa prompt theo đúng lỗi và tạo lại riêng dạng đó. Duyệt chủ dự án quyết định bản chuẩn.
   - **Kiểm tra tách lớp.** Lưu tệp gốc đúng định dạng, prompt, link kết quả và mã nguồn Original. Kiểm tra thử lớp Pet trên nền sáng, nền tối, nền ô caro và ở 128 px. Khi tắt vòng, cơ thể phải toàn vẹn, nền trong suốt, không sót chữ, viền hộp, bóng sàn hoặc vụn ảnh. Nếu mẫu có vùng trong suốt, giữ nguyên alpha khi nạp. Với nền phẳng, chọn màu tách phù hợp với bảng màu nhân vật.
6. **Nhập và duyệt.** Nhập vào Flow Library cùng tên Pet và bậc, đúng dạng và công đoạn. Mở lại Admin và kiểm tra từng bộ 3/3 bằng ảnh, link Flow và mã tệp riêng biệt. Trình ba dạng cạnh nhau. Ảnh concept có vòng sáng dùng để duyệt. Khi chuyển sang sản xuất sau khi duyệt, dùng thân đã tách trong suốt và [vòng sáng rời](../../artifacts/pokiwar-production/library/lo-01/index.html) ở lớp `back_aura` nếu lớp đó còn trống. Khi đã có hào quang riêng, phối trên lớp hiệu ứng trước khi nạp để giữ đủ hai hiệu ứng. Giữ riêng các bước kiểm tra runtime, đồng bộ và phát hành.

Thư viện lưu ảnh gốc trong `.asset-cache/intake/flow-library/`, bỏ qua ảnh trùng SHA-256 và cho phép sửa phân loại. Bộ lọc bậc, dạng và chủ đề mỹ thuật hoạt động độc lập.

Nút **Sync với storage** sao lưu một chiều ảnh gốc và từng phiên bản metadata vào `intake/flow-library/` của bucket riêng. Admin đọc `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` và `S3_FORCE_PATH_STYLE` từ env phía server. Ảnh đã sync vẫn cần đi qua các bước duyệt, đóng gói và phát hành của SOP trước khi xuất hiện trong game.

## **5.3. Đặc tả Pet Production Studio (/admin/pet-studio) — Gắn trực tiếp vào Universal Asset Manager**

Ở bước duyệt concept, dùng [Thư viện ảnh Google Flow](#thư-viện-ảnh-google-flow-adminassetsflow-library) để xem đủ ba dạng và đối chiếu prompt gốc. Sau khi chủ dự án duyệt, dùng ảnh gốc đã duyệt cho Google Flow Layer Intake trong Tab 2.

Giữ nguyên toàn bộ thiết kế 4 Tab chuyên sâu cho Pet từ bản trước, điều chỉnh Tab 4 khớp mô hình 2 chặng:

* **Tab 1 — Dynamic Prompt Studio (SOP v3.4 · 11 Bậc × 3 Dạng & Open Combinatorial):** Thanh Wing Quota Meter \<= 25%, bộ chọn `rank` (11 bậc `D..ancient`) \+ `form` (`1 | 2 | 3`) \+ `entity_archetype` (5) \+ `motion_rig` (6) \+ `cultural_motif` (chọn 1 hoặc phối tối đa 2) \+ `composition_geometry` (4, bỏ ép `facing RIGHT` với `sacred_symmetry`), nút **`Random Mutation`** phối dị biến tránh cánh khi `>= 25%`, và widget **`Reference Deconstructor`** (chỉ bật ở `ADMIN_ASSET_MODE=local`, kéo-thả ảnh tham khảo để Vision LLM bóc tách ngữ pháp thiết kế trừu tượng thành `seed` nguyên bản và auto-fill Tab 1). Xem trước 6 prompt tức thì và bấm Khởi tạo Intake trong Git (`assets/intake/pet/<pet_id>/`).
* **Tab 2 — Asset Intake, Live Arena QC & Lưu R2:** Kéo-thả ảnh 2-Pass \+ âm thanh, Live Arena Mockup 128px / 200px \+ Audio QC Bar \+ nút Lưu Assets lên R2 & Cập nhật Repo (upload lên R2 intake/pet/\<pet\_id\>/... qua module R2 có sẵn, tính sha256 và ghi blueprint.json).  
* **Tab 3 — Blueprint & Skill Sequence Editor:** Khóa `progression_type = "evolvable"` + `(rank, form: 1|2|3)` cho tất cả 11 bậc (`evolution !== null` ở Dạng 1–2, `evolution: null` ở Dạng 3), áp Cổng Ultimate (`Sub-S`: 0 thẻ Ultimate; `S+`: 1 thẻ Ultimate riêng theo dạng), khóa `simultaneous_idle` (không Spawn), dropdown `execution_sequence` khóa theo Registry và tự động trích xuất danh sách `asset_dependencies` (vfx, ui, audio).  
* **Tab 4 — Local Pipeline Runner, Pet Sandbox & Publish Bundle (local mode):** Chạy Bước 0 (sync-intake từ R2 về .asset-cache/) \-\> Bước 1–7 local ra assets/runtime/pet/\<pet\_id\>/. Test trên Pet Sandbox 7 nút (không có nút Spawn). Nút Publish Pet Bundle to R2 (chỉ mở khi pass Validate \+ 20 trận sim 0 crash \+ tick QC Sandbox): tự động đóng gói manifest.json, đẩy immutable lên R2 bundles/pet/\<pet\_id\>/\<version\>/ và cập nhật khối publishing trong blueprint.json. Sau đó hiển thị thông báo mở Production Release Control Tower để kiểm tra Compatibility Gate và bấm Go Live.

## **5.4. Hợp đồng API Bridge & Production Control API**

* **Nhóm Local Studio API (chỉ bật khi ADMIN\_ASSET\_MODE=local):**  
  * `GET /api/admin/assets/local-overview` — Danh sách intake/runtime local, thống kê theo asset\_type và wing\_ratio.  
  * `GET /api/admin/assets/registries` — Trả về toàn bộ Code Registries (`board_ops`, `motion_rigs`, `motion_presets`, `statuses`) và danh sách Asset Keys hiện có.  
  * `POST /api/admin/pet-studio/compile` — Biên dịch bộ trục SOP v3.4 (11 bậc × 3 dạng + Open Combinatorial, tương thích ngược `body_plan`) \-\> 6 prompt \+ nháp `blueprint.json` v3.4.  
  * `POST /api/admin/pet-studio/deconstruct-reference` — Chỉ bật ở `local` mode (`assertLocalAssetMode`): nhận ảnh tham khảo, gọi Vision LLM (Gemini/OpenAI theo biến môi trường) chỉ bóc tách DNA thiết kế trừu tượng (tỷ lệ, bố cục, chất liệu, motif) và tái tạo `seed` nguyên bản \+ auto-fill các trục Tab 1 (báo lỗi cấu hình rõ ràng nếu chưa có API key).
  * `POST /api/admin/assets/:assetType/:assetKey/intake` — Khởi tạo hoặc upload raw assets lên R2 intake/\<type\>/\<key\>/, tính sha256, ghi JSON vào Git repo.  
  * `POST /api/admin/assets/:assetType/:assetKey/build` — Chạy CLI pipeline local (SSE streaming log; với pet chạy Bước 0–7).  
  * `POST /api/admin/assets/:assetType/:assetKey/publish` — Đóng gói manifest.json và đẩy immutable bundle lên R2 bundles/\<type\>/\<key\>/\<version\>/.  
* **Nhóm Production Control Tower API (bật ở production mode — kết nối PostgreSQL & Redis Production):**  
  * `GET /api/admin/releases/queue` — Quét R2 bundles/, so với PostgreSQL Production và chạy tự động Compatibility Gate trả về danh sách READY / BLOCKED kèm lý do chi tiết.  
  * `GET /api/admin/releases/catalog` — Danh sách toàn bộ assets đang live trong game\_assets \+ active\_catalog\_version.  
  * `GET /api/admin/releases/:assetType/:assetKey/versions` — Lịch sử toàn bộ phiên bản (game\_asset\_versions) và diff giữa các version.  
  * `POST /api/admin/releases/execute` — Nhận 1 hoặc nhiều { asset\_type, asset\_key, version } (Batch Release): chạy lại Compatibility Gate trên server \-\> mở 1 PostgreSQL Transaction upsert game\_assets, game\_asset\_versions, bảng domain (pets/pet\_skill\_cards nếu có), ghi asset\_release\_batches, tăng catalog\_version \-\> invalidate Redis cache.  
  * `POST /api/admin/releases/:assetType/:assetKey/rollback` — Chuyển con trỏ active\_version về một version cũ bất biến trong 1 PostgreSQL Transaction \+ ghi audit \+ tăng catalog\_version \+ làm mới Redis.  
  * `POST /api/admin/releases/:assetType/:assetKey/status` — Bật/tắt ('released' \<-\> 'disabled') khẩn cấp một asset đang live.  
* **Endpoint Game Client / Server Consume (Runtime):**  
  * `GET /api/catalog/manifest?since=<catalog_version>` — Trả về danh sách assets active (trỏ thẳng tới r2\_prefix Public CDN) để Game Server & Client đồng bộ hot-reload.

# **PHẦN 6: QUY TRÌNH VẬN HÀNH LOCAL \-\> PRODUCTION, MẪU LỆNH & 14 ĐIỀU LUẬT CỨNG CHO AI AGENT**

## **6.1. Pipeline Toàn Trình: Local Build (Bước 0–7) \-\> Publish Bundle (Bước 8A) \-\> Production Release (Bước 8B)**

15. **Bước 0 — Đồng bộ Intake từ R2 (sync-intake — Chạy Local):**  
    * Đọc danh sách AssetRef (r2\_key, sha256) từ blueprint.json hoặc asset.json, so sánh với cache local tại `.asset-cache/intake/<asset_type>/<asset_key>/`. Nếu file đã khớp sha256 thì bỏ qua không tải lại; nếu thiếu hoặc hash thay đổi thì tải từ R2 về thư mục cache để chạy offline.  
16. **Bước 1–7 (Local Build & QA):**  
    * Với Pet: Chạy đủ 7 bước chuyên sâu (validate-intake, validate-refs, process-sprites bằng BiRefNet/RMBG-2.0 \+ back\_aura, process-audio \-14 LUFS, bind-choreography, register-and-test 20 trận headless balance-sim với 0 crash, render-qc \+ Pet Sandbox) xuất ra `assets/runtime/pet/<pet_id>/`.  
    * Với các asset\_type khác (vfx, audio, arena, board, ui, item): Chạy `tools/asset-pipeline/build-asset` (validate schema \+ nén WebP / chuẩn hóa Audio \-14 LUFS \+ tính metadata & checksum) xuất ra `assets/runtime/<asset_type>/<asset_key>/`.  
17. **Bước 8A — Xuất Bản Gói Tài Nguyên (publish-bundle — Chạy tại Local Admin Portal / CLI):**  
    * Xác nhận bản build local đã pass QA (với Pet phải pass 20 trận headless 0 crash). Sinh phiên bản bất biến vX.Y.Z-\<short\_sha8\> và file manifest.json (ghi đủ danh sách file \+ sha256, required\_capabilities, asset\_dependencies, qa\_report, payload). Upload 100% file trong `assets/runtime/<type>/<key>/` \+ manifest.json lên R2 `bundles/<type>/<key>/<version>/` với header `Cache-Control: public, max-age=31536000, immutable`. Tuyệt đối không kết nối Production DB.  
18. **Bước 8B — Phát hành Production (release-production — Chỉ chạy trên Production Admin Portal):**  
    * Production Admin Portal quét thấy bundle mới trong Release Queue. Hệ thống chạy Compatibility Gate đối chiếu required\_capabilities với bản code đang chạy trên Production và kiểm tra asset\_dependencies đã có trong DB (hoặc cùng nằm trong Release Batch). Khi bấm Release (hoặc Batch Release), backend mở 1 PostgreSQL Transaction nguyên tử lưu bản ghi version \+ cập nhật con trỏ active\_version (và projection sang bảng nghiệp vụ nếu là Pet) \+ tăng catalog\_version \+ làm mới Redis để Game Server lập tức serve người chơi.

## **6.2. Hai Mẫu Lệnh Chuẩn để Bạn Giao Việc cho AI Agent**

### **Mẫu Lệnh A — Giao Agent xây dựng Hệ Thống Quản Lý Toàn Bộ Assets & Pet Studio trên Admin Portal**

```
Đọc kỹ toàn bộ tài liệu SOP v3.4 tại `docs/workflows/ADD_PET_SOP.md` (đặc biệt Phần 1, Phần 4, Phần 5 và Phần 6).

Nhiệm vụ: Triển khai hệ thống Universal Asset Versioning & Dual-Mode Admin Portal (`ADMIN_ASSET_MODE = local | production`), bao gồm:
1. Package dùng chung `packages/asset-manifest-core/` (Schema manifest & blueprint v3.4 cho 11 bậc × 3 dạng, tương thích ngược v3.2/v3.3, Compatibility Gate validator, Version parser) và `packages/pet-prompt-compiler/` (11 bậc × 3 dạng, Rank Budget, Dynamic Negative Injection, xuất 6 prompt + blueprint v3.4).
2. Cài đặt PostgreSQL Schema (4 bảng: `game_assets`, `game_asset_versions`, `asset_release_batches`, `game_catalog_state`) cùng Redis cache invalidation theo `catalog_version`.
3. Universal Asset Manager tại `/admin/assets`: Live Catalog, Intake form cho 6 loại asset phi-Pet, và Production Release Control Tower (Release Queue, Compatibility Gate, Batch Release nguyên tử, Version Diff & 1-Click Rollback).
4. Nâng cấp Pet Production Studio tại `/admin/pet-studio` gắn vào Asset Manager: 4 Tab hoàn chỉnh, đổi nút ghi Prod DB thành nút Publish Bundle lên R2 `bundles/pet/`.
5. Bộ CLI scripts trong `tools/asset-pipeline/` và `tools/pet-pipeline/`: hỗ trợ Bước 0 `sync-intake` tải cache về `.asset-cache/`, đóng gói local và `publish-bundle`.

Ràng buộc bắt buộc:
- Môi trường Local tuyệt đối không kết nối hay ghi vào PostgreSQL Production; chỉ Publish Bundle lên R2 `bundles/`.
- Mọi asset trên R2 `bundles/` là bất biến (`Cache-Control: immutable`); cấm ghi đè version cũ.
- Compatibility Gate phải chặn cứng Release nếu thiếu capability code hoặc asset dependency.
- Giữ nguyên 100% quy chuẩn Pet Pokiwar SOP v3.4: thống nhất 11 bậc (`D..ancient`) × 3 dạng tiến hóa (`evolvable`, `form: 1|2|3`, bãi bỏ `fixed_legendary`), Cổng Ultimate (`Sub-S`: không Ultimate, `S+`: Ultimate riêng 3 dạng), `simultaneous_idle` (không Spawn), tỷ lệ cánh <= 25%.
```

### **Mẫu Lệnh B — Giao Agent chạy dây chuyền đóng gói & xuất bản Bundle cho 1 Asset/Pet mới**

```
Thực hiện quy trình sản xuất & đóng gói tài nguyên mới theo đúng tài liệu `docs/workflows/ADD_PET_SOP.md` (SOP v3.4).

- Target Asset Type: [ĐIỀN_TYPE, vd: pet, vfx, audio, arena, board, ui, item]
- Target Asset Key: [ĐIỀN_KEY, vd: wood_jade_mantis_01]
- Metadata: assets/intake/[TYPE]/[KEY]/ (blueprint.json v3.4 hoặc asset.json)

Yêu cầu bắt buộc:
1. Chạy Bước 0 `sync-intake` để đối chiếu `sha256` và tải assets thô từ R2 `intake/` về `.asset-cache/intake/[TYPE]/[KEY]/`.
2. Chạy tiếp tục pipeline đóng gói local ra `assets/runtime/[TYPE]/[KEY]/`. Nếu là Pet, bắt buộc chạy đủ 7 bước, tách nền BiRefNet/RMBG-2.0, chuẩn hóa âm thanh -14 LUFS, và pass 20 trận giả lập headless balance-sim với 0 crash.
3. Xác minh tính toàn vẹn và đối chiếu Registry. Nếu thiếu bất kỳ asset phụ thuộc nào, dừng ngay (Fail-Fast).
4. Khi nhận lệnh Publish: sinh version bất biến `vX.Y.Z-<hash>` cùng `manifest.json`, đẩy lên R2 `bundles/[TYPE]/[KEY]/[VERSION]/` với header immutable.
5. TUYỆT ĐỐI KHÔNG tự ý ghi vào PostgreSQL Production. Việc Release Go-Live chỉ được thực hiện qua Production Admin Portal sau khi đã kiểm tra Compatibility Gate.
```

## **6.3. Bộ 14 Điều Luật Bất Di Bất Dịch cho AI Agent (Lưu vào AGENTS.md)**

1. **Cấm tự bịa cơ chế chiến đấu:** Không tự thêm Board Mutation Operation hay hiệu ứng thẻ bài ngoài định nghĩa của blueprint.json và Registry.  
2. **Cấm khởi tạo trạng thái Spawn:** Hai Pet luôn vào thẳng trạng thái simultaneous\_idle cùng lúc; cấm tạo animation, audio hoặc nút test spawn.  
3. **Thống nhất 11 Bậc (`D` → `ancient`) × 3 Dạng Tiến Hóa (`form: 1 | 2 | 3`) & Bãi bỏ `fixed_legendary` (SOP v3.4):** Toàn bộ 11 bậc (`D, C, B, A, S, legendary, mega, mega_s, galaxy, titan, ancient`) bắt buộc là `progression_type: "evolvable"` gồm 3 dạng dùng chung 1 `rank` và 1 Cấp độ (`Lv 1..30`; tiến hóa tại `Lv 10` và `Lv 20`; `evolution !== null` ở Dạng 1–2 và `evolution === null` ở Dạng 3). Bãi bỏ hoàn toàn luật 1 dạng `fixed_legendary` cho `schema_version: "3.4.0"` và Catalog (chỉ đọc tương thích ngược manifest lịch sử `3.2.0`/`3.3.0`). Nhóm Sub-S (`D..A`) KHÔNG có Ultimate ở cả 3 dạng; nhóm S+ (`S..ancient`) mở khóa Ultimate độc quyền ở cả 3 dạng theo Kim Tự Tháp 11 bậc.  
4. **Bảo vệ Luật Đa dạng & Chống Spam Cánh:** Trình biên dịch bắt buộc bơm NO WINGS vào Negative khi silhouette\_anchor \!== "winged\_majesty", và Admin Portal phải cảnh báo nếu tỷ lệ Pet có cánh trong Catalog vượt 25%.  
5. **Giữ đúng DNA Flash Vector & Tách nền AI Alpha Matting:** Không dùng khóa màu chroma-key thô làm hỏng giáp sáng/tinh thể; luôn dùng BiRefNet/RMBG-2.0 \+ edge defringe, tuyệt đối không vẽ lại hay áp bộ lọc làm mờ lên core\_body\_raw.png.  
6. **Phân lớp Độc lập core\_body và back\_aura:** Hào quang nền tách riêng phải được cấu hình hòa trộn additive phía sau nhân vật, không gộp bết vào silhouette cắt nền của thân chính.  
7. **100% Data-Driven — Cấm Hardcode theo Pet ID:** Không bao giờ viết rẽ nhánh if (pet.id \=== '...') trong combat-core hay battle-director.  
8. **Nguyên tắc Dừng Sớm (Fail-Fast):** Thiếu file, sai schema v3.2/v3.3/v3.4, hoặc thiếu tham chiếu Registry phải ngắt pipeline ngay và xuất danh sách lỗi cụ thể.  
9. **Chỉ thực thi CLI Script Định Danh:** Mọi bước xử lý từ Agent hoặc Admin Portal đều gọi cùng một bộ script chuẩn tại tools/pet-pipeline/ và tools/asset-pipeline/; không viết script ad-hoc riêng lẻ.  
10. **Chuẩn hóa Âm thanh Đồng nhất (-14 LUFS):** Cắt khoảng lặng, chuẩn hóa độ lớn \-14 LUFS, cảnh báo thời lượng vượt ngưỡng và hỗ trợ fallback theo cả (element, material).  
11. **Bắt buộc Mô phỏng Headless trước khi Nghiệm thu:** Chưa vượt qua kiểm định schema và tối thiểu 20 trận balance-sim đạt 0 crash thì tuyệt đối không đánh dấu Pet hoàn thành.  
12. **Bảo tồn Dữ liệu Gốc & Bất Biến Phiên Bản trên R2:** Tuyệt đối không commit file ảnh/âm thanh nhị phân vào Git repo (chỉ lưu r2\_key \+ sha256 trong JSON); không xóa dữ liệu raw trên R2 intake/; tuyệt đối không ghi đè thư mục bundles/\<type\>/\<key\>/\<version\>/ đã publish — mọi sửa đổi bắt buộc tạo version mới.  
13. **Cô Lập Môi Trường Local và Production (2-Stage Promotion):** Môi trường Local chỉ được phép Publish Bundle lên R2 bundles/ kèm manifest.json, tuyệt đối không kết nối hay ghi trực tiếp vào PostgreSQL Production. Mọi hành động Release / Rollback vào Production DB chỉ thực thi qua Production Admin Portal.  
14. **Bắt Buộc Vượt Qua Compatibility Gate & Transaction Nguyên Tử Trước Khi Serve:** Production Admin Portal phải chặn cứng (khóa nút Release) nếu bản code Production hiện tại thiếu bất kỳ năng lực nào trong required\_capabilities hoặc thiếu asset\_dependencies chưa được release (trừ khi nằm chung Batch Release). Mọi lệnh Release/Rollback phải chạy trong 1 PostgreSQL transaction nguyên tử và tăng catalog\_version \+ làm mới Redis cache ngay sau commit.

## **6.4. Data-Driven Pet Trait Registry v2.0 & Cơ Chế Tự Học Từ Ảnh Mẫu (SOP v3.3+)**

Để mở rộng đa dạng ngoại hình, tỷ lệ thân (ví dụ: chiến binh SD 2.5–3.5 đầu so với tiên linh 6.5–7 đầu), huyết thống sinh vật (hồ ly, kỳ lân, rồng, bọ ngựa, cá voi...), thần hộ vệ/thú cưỡi và hệ thống đa vũ khí (giàn 4 trọng pháo chữ X, trận vạn kiếm, cổ cầm/tỳ bà...) **mà không phải sửa code TypeScript mỗi lần có dạng mới**:

- **Registry Dữ Liệu Rạch Ròi (`assets/style-guide/registries/pet-design-traits.json`):** Khai báo **392 Trait tích hợp sẵn chia thành 12 nhóm độc lập** (`body_proportion`, `species_motif`, `weapon_system`, `back_structure`, `companion_summon`, `headgear_crest`, `outfit_armor`, `elemental_fx_motif`, `palette_mode`, `pose_trait`, `expression_trait`, `style_subtheme`).
- **Biên Dịch Độc Lập Trục (`@aetheria/pet-prompt-compiler`):**
  - Mỗi Trait chỉ mô tả đúng phần của mình (1–2 câu chuẩn), không rò rỉ chi tiết chéo giữa các trục.
  - Cờ `hasWings` trên `back_structure` điều khiển trực tiếp SOP Law 4 (`NO WINGS` và `Wing Quota <= 25%`), tách biệt hoàn toàn vũ khí sau lưng (`mecha_thruster_backpack` + `quad_x_cannon_arsenal`) khỏi cánh (`wings_six_tiered_seraph`...).
  - Cờ `compactScale: true` (trên `compact_sd_warrior` / `chibi_mecha_frame` / `starter_critter_chibi`) cho phép chiến binh SD giữ tỷ lệ nhỏ gọn sắc cạnh mà không bị ép dáng 6.5–7 đầu hay bị cấm nhầm bởi `no chibi`.
- **API & UI Tìm Kiếm / Tự Học Trên Pet Studio (Local Mode Only):**
  - Tab 1 tích hợp **tìm kiếm tức thì toàn từ điển 392+ Traits** (không phân biệt dấu tiếng Việt), nút **Random 12 Nhóm** (tôn trọng Wing Quota) và form **Thêm Trait Mới**.
  - `GET/POST /api/admin/pet-studio/traits` (guarded by `assertLocalAssetMode` + `requireOperatorAuth` + CSRF) đọc và lưu Trait mới thẳng vào `pet-design-traits.json`.
  - Widget **Bóc Tách Từ Ảnh Mẫu (`/api/admin/pet-studio/deconstruct-reference`)** tự map ảnh tham khảo vào cả 12 nhóm Trait hiện có và đề xuất thêm `suggestedNewTraits` (kèm nút **Lưu & Áp Dụng Trait** một chạm) nếu gặp hình thái/vũ khí chưa từng có trong từ điển.
