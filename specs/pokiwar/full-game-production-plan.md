# Bản Thiết Kế & Kế Hoạch Phát Triển Tổng Thể Pokiwar — Từ MVP Kỹ Thuật Lên Game Thương Mại Thực Thụ (`full-game-production-plan.md`)

- **Phiên bản đặc tả:** `2.1.0-master-production-sop-v3.4`
- **Ngày lập / cập nhật:** `2026-12-18` (Nâng chuẩn kiến trúc thống nhất **SOP v3.4: 11 Bậc × 3 Dạng Tiến Hóa**)
- **Phạm vi áp dụng:** Toàn hệ thống Pokiwar (`crates/pokiwar-combat-core`, `crates/pokiwar-combat-wasm`, `crates/pokiwar-progression`, `crates/pokiwar-balance-sim`, `packages/pokiwar-catalog`, `apps/game-runtime`, `apps/pokiwar-web`, `apps/platform-api`, `apps/admin-web`)
- **Nguyên tắc kiến trúc bất di bất dịch:**
  1. **100% Data-Driven & Composable Capabilities** (tuân thủ `AGENTS.md` — Gameplay Configuration Authority & SOP v3.4 Luật 1, 3, 7, 8, 13, 14): Cấm tuyệt đối hardcode `if (pet.id === '...')` hoặc bó hẹp luật chơi trong vài nhánh `enum` tĩnh.
  2. **Kiến Trúc Thống Nhất 11 Bậc (`D` → `ancient`) × 3 Dạng Tiến Hóa (`form: 1 | 2 | 3`)**: Bãi bỏ hoàn toàn `fixed_legendary` 1 dạng. Mọi Pet ở tất cả 11 bậc đều tiến hóa 3 dạng (`Lv 10` / `Lv 20`) dùng chung 1 `rank` và 1 Cấp độ chung; Sub-S (`D..A`) KHÔNG có Ultimate, chỉ S+ (`S..ancient`) mở khóa Ultimate ở cả 3 dạng theo Kim Tự Tháp 11 bậc.
  3. **Deterministic Integer Permille Math (`‰`, `1000‰ = 1.00×`)**: Toàn bộ toán học chiến đấu, Bạo kích, Xuyên giáp, Hút máu, Hồi phục, Pity Gacha và biến đổi bàn cờ đều dùng số nguyên `u64/i64` + `SplitMix64`, đồng bộ bit-exact giữa Client WASM và Authoritative Rust Server.
  4. **Zero-Dead-End UX**: Người chơi không bao giờ bị chặn ở nút mờ ("thiếu nguyên liệu") mà không có lối mua nhanh tại chỗ hoặc chuyển hướng có đường quay lại.
  5. **Operator-First LiveOps**: Nhà quản lý cấu hình được Banner, Pity, Pet Độc Quyền, Boss, Tháp, Shop, Hệ số Pet và Kiểu ăn ngọc bàn cờ trực quan qua Admin Portal mà không cần sửa code hay redeploy.

---

## 1. Tầm Nhìn Sản Phẩm & Kiểm Toán Khoảng Cách Hiện Trạng (Tech MVP vs Game Thương Mại Thực Thụ)

### 1.1. Hiện trạng nền móng đã hoàn thành (Giữ vững & Kế thừa)
Tính đến mốc **SOP v3.4 Overhaul** (`PR #131+`: **64 dòng 3 dạng = 192 Pet playable**, `0` dòng đơn dạng, `192` VFX tách lớp, `390+` asset bundles R2), dự án đã có khung kỹ thuật vững chắc:
- **Lõi mô phỏng thuần Rust (`crates/pokiwar-combat-core`)** `#![forbid(unsafe_code)]`, lưới `8×8`, 5 loại ngọc (`Sword`, `Shield`, `Mana`, `Rage`, `Elemental`), 5 hệ Ngũ Hành (`Kim > Mộc > Thổ > Thủy > Hỏa > Kim`), ăn `3/4/5/L/T`, cascade, deadlock shuffle, FNV-1a `state_hash`.
- **Authoritative Backend (`apps/game-runtime`)**: PostgreSQL + JWT + single-use WebSocket ticket + rate-limiting, xác thực replay PvE, PvP WebSocket (`1v1`, `3v3`, `5v5`), Boss Thế Giới cơ bản, Replay Viewer.
- **Pipeline Asset 2-Stage (`apps/admin-web` + `apps/platform-api`)**: Duyệt Pet, tách nền AI BiRefNet, Layer Rig, VFX đa lớp, phát hành nguyên tử trên R2 + PostgreSQL (`catalog_version`, Compatibility Gate).

### 1.2. Bảng Kiểm Toán Khoảng Cách (Gap Analysis) dưới 3 góc độ

| Trụ cột | Hiện trạng (Tech MVP) | Chuẩn Game Thương Mại Thực Thụ (Target v2.0) |
|---|---|---|
| **Chỉ số & Công thức Pet** | 180 Pet chỉ có 5 chỉ số phẳng (`HP/ATK/DEF/SPD/Shield`), `Max Mana/Rage/Hệ = 100` y hệt nhau; không có Crit, Xuyên giáp, Hút máu, Phản đòn, Hệ số Đánh thường/Kỹ năng riêng; 142 Pet mới sinh skill theo `lineIdx % 2/3`. | **16+ chỉ số & hệ số `‰` độc bản từng Pet** (`normal_atk_pm`, `elemental_atk_pm`, `skill_power_pm`, `def_efficiency_pm`, `crit_rate_pm`, `crit_dmg_pm`, `armor_pierce_pm`, `lifesteal_pm`, `heal_shield_pm`, `thorns_pm`, `mana_efficiency_pm`, `status_resist_pm`...), bể tài nguyên riêng, 8 vai trò chiến thuật & công thức giải thích minh bạch tới từng `%`. |
| **Tác động Bàn cờ 8×8** | `0/122` thẻ Ultimate ăn/biến đổi ô bàn cờ (`68` `power_strike` + `53` `board_surge` chỉ đếm ngọc + `1` `guard_buff`); `114/180` chiêu Nộ chỉ làm 1 lệnh đổi màu đơn giản. | **>10.000 tổ hợp `BoardImpact`** (`18` hình dạng hình học × `7` điểm neo thông minh × `5` chế độ ăn/hoán/gieo/đoạt linh × `5` màu ngọc × tham số bán kính/số lượng) + **Ngọc Đặc Biệt & Địa Hình Ô Cờ** (Bom, Băng Khóa, Lửa Cháy, Độc Chướng, Ảo Ảnh Boss) + **18 Buff/Debuff**. |
| **Buildcraft & Nuôi Dưỡng** | Chỉ có Lên cấp `Lv 1–30`, Tiến hóa 3 dạng, lắp 1 thẻ Ultimate. Hai người nuôi cùng 1 Pet có bộ chỉ số giống nhau 100%. | **5 trục Buildcraft**: Cấp độ (`Lv 1–60`) + Tiến hóa hình thái + **Đột phá Tinh Hồn `1★–6★`** (dùng Mảnh Pet mở nội tại & nâng cấp hình học Ultimate) + **6 Ô Cổ Ngữ / Ấn Ký Ngũ Hành (Runes — Bộ 2/4 món)** + **Cộng Hưởng Đội Hình Ngũ Hành**. |
| **Boss, Chiến Tích & Co-op** | Boss ải chỉ là 1 Pet tăng máu/cấp; đánh 1 mình hoàn toàn; chưa có hệ số Chiến Tích hay cơ chế Boss đặc thù. | **Hệ Số Chiến Tích (`Battle Merit`)** + **Hệ số Cấp Boss & Uy Áp Boss** + **6 Archetype Boss** (*Máu Trâu Hồi Sinh, Sát Thần One-Hit, Bàn Cờ Ảo Cuồng Ăn Ngọc, Phản Giáp Gai, Hút Linh Lực, Bá Vương Đa Pha*) + **Mời Bạn Bè Đánh Chung Co-op 2–3 người thời gian thực** (Chiến Tích cao vẫn không thể solo mù quáng). |
| **Leo Tháp Chiến Thuật** | Chưa có chế độ Tháp Thử Thách. | **Tháp Vô Tận 100+ tầng + 5 Tháp Ngũ Hành tuần**: mỗi cụm tầng là 1 bài toán chiến thuật riêng (*Boss máu thấp 0 hồi máu nhưng One-Hit chết, Khiên 15.000 + 100 HP, Bàn cờ Bom Đếm Ngược, Phản Giáp Gai, Liên Chiến 3 Wave Cấm Hồi Máu*). |
| **Banner, Gacha & Pet Độc Quyền** | Chỉ có mở Tinh Cầu C1/C2/C3 cố định, không có Banner sự kiện, không Pity, không Bảo hiểm 50/50, không Pet độc quyền. | **Hệ thống Đa Banner LiveOps**: Banner Thường (Wishlist), Banner Giới Hạn **Pet Độc Quyền (`banner_exclusive`)**, Banner Thẻ/Cổ Ngữ, Banner Tình Bạn, Banner Tân Thủ; đầy đủ **Soft Pity, Hard Pity, Bảo hiểm 50/50, Bảo lưu Pity xuyên kỳ, Điểm đổi Spark & Lịch sử quay**. |
| **Màn Hình & UX Mua Đồ / Chuyển Hướng** | Hub còn dạng danh sách tab kỹ thuật; thiếu nguyên liệu nâng cấp Pet chỉ khóa nút (dead-end); chưa có Cửa hàng đa tệ, Hộp thư, Điểm danh, Treo máy, Tân thủ FTUE, Gợi ý nước đi, Auto-Battle. | **Trang chủ Thánh Địa sống động**, **UX Mua Đồ & Ghép Nguyên Liệu Thẳng Trên Màn Nâng Cấp Pet** (Inline Quick-Buy + Chuyển hướng ải rơi đồ có thanh Breadcrumb quay lại), **5 Cửa Hàng Đa Tệ**, Thám hiểm Pet nhàn rỗi, Hộp thư, Điểm danh, Tân thủ FTUE, QoL trong trận (*Auto-Hint 5s, Preview vùng ăn ngọc, Battle Log, Auto-Battle*). |
| **Admin Portal & LiveOps** | **Lỗi Scroll nghiêm trọng** tại `/admin/pokiwar` (`<fieldset disabled>` khóa cuộn danh sách 180 Pet & Inspector; `.library`/`.list` đè scroll; `.layout` tràn khung + `<iframe>` nuốt wheel) và `/admin/assets` (`content-visibility: auto` trên `<tr>` làm giật thanh cuộn 382 dòng); trang chủ `/admin` còn thẻ *"City at a glance"* legacy. | **Sửa dứt điểm toàn bộ Scroll & Layout**, chuyển đổi `/admin` thành **Pokiwar LiveOps Control Tower**: Dashboard CCU/Kinh tế Sink-Source, Trình quản lý Banner/Pity, Trình thiết kế Boss/Tháp/Chiến Tích, Combat & Balance Studio v2 (vẽ hình học bàn cờ + chỉnh 16 hệ số + Winrate Heatmap), Quản lý Người chơi/Thư quà/Anti-cheat Replay. |

---

## 2. Hệ Thống 11 Bậc × 3 Dạng, Chỉ Số Chiều Sâu RPG, Công Thức Toán Học `‰` & Buildcraft Độc Bản Cho 192+ Pet

### 2.0. Kim Tự Tháp Thống Nhất 11 Bậc (`D` → `ancient`) × 3 Dạng Tiến Hóa (SOP v3.4)
- **Thang 11 Bậc duy nhất (`PET_RANKS`):** `D < C < B < A < S < legendary < mega < mega_s < galaxy < titan < ancient`.
- **100% 3-Form Evolvable (`progression_type: "evolvable"`):** Toàn bộ Pet ở cả 11 bậc (`D` tới `ancient`) đều có đúng 3 dạng (`form: 1 -> 2` tại `Lv 10`, `form: 2 -> 3` tại `Lv 20`) chia sẻ **1 bậc `rank` duy nhất** và **1 Cấp độ chung (`Lv 1..30`)**, bảo toàn toàn bộ Cấp, EXP, Sao Tinh Hồn và Cổ Ngữ. Tuyệt đối không dùng lại nhánh `fixed_legendary` 1 dạng và không đánh đồng `form: 1/2/3` với `basic/s/mega`.
- **Cổng Mở Khóa Ultimate & Phân Tầng Game-Feel:**
  - **Sub-S (`D`, `C`, `B`, `A`):** **KHÔNG có Ultimate** ở cả 3 dạng (`Passive + Basic + Elemental + Auto-Rage`). Khung chân dung mộc mạc → tinh anh (`Matte Slate Stone → Tempered Bronze → Brushed Cobalt Steel → Royal Amethyst Crest`), phí tiến hóa rẻ (`600‰ → 1250‰`), hiệu ứng VFX/rung lắc tiết chế (`shakeMul 0.25×..0.65×`, `hitstop 40..66ms`, `atmosphere: none`, **cấm sky-dome vũ trụ**).
  - **S+ (`S`, `legendary`, `mega`, `mega_s`, `galaxy`, `titan`, `ancient`):** Mở khóa **Ultimate độc quyền cho cả 3 dạng** (`Form 1 < Form 2 < Form 3`), tăng tiến đồng bộ:
    - **Mana Ultimate:** `40 (S) → 44 (legendary) → 48 (mega) → 52 (mega_s) → 56 (galaxy) → 60 (titan) → 65 (ancient)`
    - **Cooldown:** `3` lượt (`S..mega_s`) → `4` lượt (`galaxy..ancient`)
    - **Ngân sách ngọc bàn cờ:** `4–6` ô (`S`) → `6–8` (`legendary`) → `8–10` (`mega`) → `10–12` (`mega_s`) → `12–14` (`galaxy`) → `14–15` (`titan`) → `16` ô (`ancient`)
    - **Khung UI / Chân dung:** **Gold Crest → Mythic Amber → Platinum Blade → Astral Silk → Cosmic Nebula → Reactor Titan → Sacred Ancient Mandala**
    - **Bầu không khí & Game-Feel:** `S` (*focal* crest vàng không nuốt màn hình, `0.82×` shake, `80ms` hitstop) → `legendary` (*horizon*) → `mega` (*field*) → `mega_s` (*dome*) → `galaxy` (*cosmic* tinh vân) → `titan` (*seismic* địa chấn) → `ancient` (*sacred* nhật thực Mandala toàn màn hình, `1.50×` shake, `145ms` hitstop).

### 2.1. Bảng 18 Chỉ Số & Hệ Số Chiến Đấu Cốt Lõi Của Mỗi Pet (`PetCombatProfile`)
Mỗi Pet trong `packages/pokiwar-catalog/data/pets.json` và `crates/pokiwar-combat-core::PetConfig` sở hữu đầy đủ bộ chỉ số sau (toàn bộ trường mới dùng `#[serde(default = ...)]` để tương thích ngược tuyệt đối với các fixture/replay cũ):

| Nhóm | Trường kỹ thuật | Đơn vị | Khoảng giá trị mẫu (180 Pet) | Ý nghĩa & Công thức thực thi trong Engine (`pokiwar-combat-core`) |
|---|---|---|---|---|
| **Cơ bản** | `max_hp` | `u32` | `780 – 3,600+` | Sinh lực tối đa (tăng theo Cấp Pet, Đột Phá Sao, Cổ Ngữ, Duyên Sưu Tập). |
| **Cơ bản** | `atk` | `u32` | `72 – 340+` | Sức tấn công gốc dùng cho Đánh thường, Đòn Hệ và kỹ năng scale theo `% ATK`. |
| **Cơ bản** | `def` | `u32` | `45 – 280+` | Giáp gốc. |
| **Cơ bản** | `speed` | `u32` | `80 – 190+` | Tốc độ xác định quyền đi trước & cộng thưởng thanh hành động Co-op. |
| **Cơ bản** | `max_shield` | `u32` | `260 – 1,800+` | Trần lớp Khiên tối đa có thể tích lũy. |
| **Bể Năng Lượng** | `max_mana` / `max_rage` / `max_elemental_charge` | `u16` | `80 – 140` | Không còn cố định `100` mọi Pet: Pháp Sư có bể Mana rộng (`120–140`), Sát Thủ/Cuồng Chiến có ngưỡng Nộ gọn (`80–90`) để nổ Nộ sớm! |
| **Hệ số Đánh Thường** | `normal_atk_pm` | `‰` (`u16`) | `850 – 1,350‰` | Nhân thẳng vào sức mạnh ngọc Kiếm: `effective_sword_pm = config.sword_atk_pm * normal_atk_pm / 1000`. |
| **Hệ số Đòn Hệ** | `elemental_atk_pm` | `‰` (`u16`) | `850 – 1,380‰` | Nhân thẳng vào sức mạnh ngọc Ngũ Hành: `effective_el_pm = config.elemental_atk_pm * elemental_atk_pm / 1000`. |
| **Hệ số Kỹ Năng** | `skill_power_pm` | `‰` (`u16`) | `900 – 1,350‰` | Nhân tổng sát thương Tuyệt Kỹ Nộ & Thẻ Bài Ultimate trước khi qua Giáp. |
| **Hệ số Phòng Thủ** | `def_efficiency_pm` | `‰` (`u16`) | `850 – 1,400‰` | Hệ số Giáp hiệu dụng: `eff_def = def * def_efficiency_pm / 1000 * (1000 + def_up_pm - armor_break_pm) / 1000`. |
| **Xuyên Giáp** | `armor_pierce_pm` | `‰` (`u16`) | `0 – 350‰` (tối đa `700‰` cùng skill/rune) | Bỏ qua một tỷ lệ phần trăm Giáp hiệu dụng của mục tiêu trước khi tính giảm sát thương. |
| **Tỷ Lệ Bạo Kích** | `crit_rate_pm` | `‰` (`u16`) | `50 – 280‰` (`5% – 28%`) | Xác suất tung đòn Chí Mạng (quay tất định bằng `SplitMix64::roll_pm()`). |
| **Sát Thương Bạo Kích** | `crit_dmg_pm` | `‰` (`u16`) | `1,350 – 2,200‰` (`135% – 220%`) | Bội số sát thương khi nổ Bạo Kích. |
| **Kháng Bạo Kích** | `crit_resist_pm` | `‰` (`u16`) | `0 – 200‰` | Trừ trực tiếp vào `crit_rate_pm` của kẻ tấn công (`net_crit = max(0, atk_crit - def_crit_res)`). |
| **Hút Máu (Lifesteal)** | `lifesteal_pm` | `‰` (`u16`) | `0 – 180‰` | Hồi máu bằng `hp_damage * lifesteal_pm / 1000` (chịu ảnh hưởng `heal_shield_pm` và debuff *Vết Thương Sâu*). |
| **Hệ số Hồi Máu & Khiên** | `heal_shield_pm` | `‰` (`u16`) | `850 – 1,450‰` | Nhân mọi lượng Khiên tạo ra (ngọc Khiên, `GuardBuff`, `ShieldRegen`) và mọi lượng Hồi Máu trực tiếp/theo lượt. |
| **Phản Sát Thương** | `thorns_pm` | `‰` (`u16`) | `0 – 220‰` | Phản lại một tỷ lệ sát thương thực nhận về kẻ ra đòn (kích hoạt trên đòn trực diện, không phản ngược từ phản đòn). |
| **Hiệu Suất Năng Lượng** | `mana_efficiency_pm` / `rage_efficiency_pm` | `‰` (`u16`) | `850 – 1,400‰` | Nhân lượng Mana / Điện tích Hệ / Nộ hấp thụ từ mỗi viên ngọc ăn được trên bàn cờ. |
| **Chính Xác & Kháng Hiệu Ứng** | `status_acc_pm` / `status_resist_pm` | `‰` (`u16`) | `0 – 300‰` | Quyết định khả năng gán thành công các Debuff khống chế (Câm Lặng, Phá Giáp, Vết Thương Sâu, Đóng Băng). |

### 2.2. Chuỗi Công Thức Sát Thương & Hồi Phục Tất Định (Integer Permille Pipeline)
Toàn bộ các bước dưới đây chạy trên `u64` với phép chia nguyên làm tròn xuống (floor division) để đảm bảo kết quả khớp từng bit trên mọi kiến trúc CPU/WASM:

1. **Sát thương gốc cụm ngọc hoặc kỹ năng (`base_raw`)**:
   - Đánh thường Kiếm: `base_raw = eff_atk * cells.len() * sword_atk_pm / 1000 * normal_atk_pm / 1000 * shape_mult_pm / 1000 * combo_mult_pm / 1000`
   - Đòn Ngũ Hành: `base_raw = eff_atk * cells.len() * elemental_atk_pm_cfg / 1000 * pet.elemental_atk_pm / 1000 * shape_mult_pm / 1000 * combo_mult_pm / 1000 * element_mult_pm / 1000`
   - Tuyệt Kỹ Nộ / Ultimate: `base_raw = (skill.base + eff_atk * skill.atk_scale_pm / 1000 + board_bonus_value) * pet.skill_power_pm / 1000 * element_mult_pm / 1000`
2. **Nội tại tấn công & Bạo kích (`crit_raw`)**:
   - Áp dụng nội tại (`ElementalMastery`, `LowHpFury`, `CritMastery`, `ComboSurge`).
   - Kiểm tra Bạo kích: `net_crit_pm = (actor.crit_rate_pm + buff_crit_pm).saturating_sub(target.crit_resist_pm).clamp(0, 950)`.
   - Nếu `rng.next_pm() < net_crit_pm`: `is_crit = true`, `crit_raw = after_passive * (actor.crit_dmg_pm + buff_crit_dmg_pm) / 1000`.
3. **Xuyên Giáp & Giảm trừ Phòng Thủ (`after_def`)**:
   - `total_pierce_pm = (actor.armor_pierce_pm + skill.armor_pierce_pm).min(750)`.
   - `pierced_def = target_eff_def * (1000 - total_pierce_pm) / 1000`.
   - `after_def = max(1, crit_raw * 1000 / (1000 + pierced_def * config.def_scale))`.
   - Trên UI, chỉ số `% Giảm sát thương của Giáp` được hiển thị trực tiếp cho người chơi: `def_mitigation_pct = (eff_def * 10 * 100) / (1000 + eff_def * 10)` (ví dụ `DEF hiệu dụng = 100 → Giảm 50.0% ST`).
4. **Giảm trừ Khiên, Giảm Sát Thương, Bất Khuất, Hút Máu & Phản Đòn**:
   - `mitigated = max(1, after_def * (1000 - min(750, dmg_reduction_pm)) / 1000)`.
   - Khiên hấp thụ (trừ khi kỹ năng có `bypass_shield = true`). Nếu mục tiêu có trạng thái **Bất Khuất (`Undying`)**, HP giữ lại tối thiểu `1` và tiêu thụ trạng thái.
   - **Hút Máu**: `raw_heal = hp_damage * total_lifesteal_pm / 1000 * actor.heal_shield_pm / 1000 * (1000 - anti_heal_pm) / 1000`.
   - **Phản Đòn**: Nếu mục tiêu còn sống và có `thorns_pm > 0`, phản `mitigated * thorns_pm / 1000` về kẻ tấn công (không vượt quá để tạo vòng lặp vô hạn).

### 2.3. Tám Vai Trò Chiến Thuật Độc Bản (Loại Bỏ Thiết Kế Trùng Lặp Trên 180 Pet)
Mỗi dòng Pet trong 180 Pet được định vị rõ thuộc 1 trong 8 vai trò chiến thuật gắn liền với hình thái, chất liệu và bộ VFX:
1. **Sát Thủ Bạo Kích (*Crit Assassin*)**: `crit_rate_pm` & `crit_dmg_pm` cực cao, ngưỡng Nộ ngắn (`85`), đánh thường hệ số cao, Ultimate chém chữ `X` hoặc `VChevron` xuyên giáp.
2. **Chiến Thần Phá Giáp (*Armor Breaker*)**: `armor_pierce_pm` cao, gán Debuff *Phá Giáp*, chuyên trị Boss Máu Trâu & Tanker.
3. **Thiết Giáp Phản Chấn (*Thorns Juggernaut*)**: `def_efficiency_pm`, `max_shield`, `thorns_pm`, `crit_resist_pm` cao; Ultimate tạo vòng hộ ấn `HollowRing` hút ngọc Khiên & phản sát thương.
4. **Pháp Sư Khống Bàn (*Board Architect*)**: `mana_efficiency_pm`, `elemental_atk_pm` và `max_mana` cao (`125–140`); Ultimate hoán ngọc / gieo ấn tạo chuỗi Cascade 3–5 sóng liên hoàn.
5. **Huyết Ma Thôn Phệ (*Vampiric Reaper*)**: `lifesteal_pm` cao, nội tại `VampiricSoul` càng thấp máu hút máu càng mạnh, Ultimate *Thôn Phệ* ăn ngọc + hút máu + gán *Vết Thương Sâu*.
6. **Thánh Linh Hộ Thuẫn (*Sanctuary Warden*)**: `heal_shield_pm` cực cao (`1250–1450‰`), chuyên hồi máu, giải Debuff, bật *Bất Khuất* hoặc *Đỡ Đòn Đồng Đội* trong Co-op & Leo Tháp One-Hit.
7. **Độc Vương / Viêm Đế Bào Mòn (*DoT Executioner*)**: `status_acc_pm` cao, gán chồng tầng Độc xuyên khiên / Thiêu Đốt theo `% Max HP`, chuyên trị Boss Khiên Bất Tử.
8. **Kiếm Thánh Liên Kích (*Tempo Striker*)**: `normal_atk_pm` và `speed` cao nhất hệ, tận dụng cụm ≥4 ngọc lấy thêm lượt & cộng hưởng combo tăng tiến.

### 2.4. Năm Trục Buildcraft Nuôi Dưỡng Pet (Chiều Sâu Dài Hạn)
1. **Cấp Độ & Đột Phá Mốc Cấp (`Lv 1 → Lv 60`)**:
   - Dùng Sách EXP + Beri tăng cấp (hỗ trợ bấm `+1`, `+5`, `Tối đa`).
   - Các mốc `Lv 10 / 20 / 30 / 40 / 50` yêu cầu Đá Ngũ Hành + Linh Thể để mở trần cấp kế tiếp.
2. **Tiến Hóa Hình Thái (`Dạng 1 → Dạng 2 → Dạng 3` — Áp dụng cho TẤT CẢ 11 Bậc `D` → `ancient` theo SOP v3.4)**:
   - Mọi dòng Pet (`progression_type: "evolvable"`, `0` dòng `fixed_legendary`) đều tiến hóa trong **cùng 1 `rank` duy nhất** tại mốc `Lv 10` (Dạng 1 → 2) và `Lv 20` (Dạng 2 → 3), bảo toàn toàn bộ Cấp độ, EXP, Sao Tinh Hồn (`1★–6★`) và Cổ Ngữ; chi phí tiến hóa nhân theo hệ số bậc `rank_evolution_cost_pm` (`D: 600‰` → `ancient: 5500‰`).
3. **Đột Phá Tinh Hồn (`1★ → 6★ Awakening`)** — *Áp dụng cho toàn bộ 11 bậc và bảo lưu xuyên suốt 3 dạng tiến hóa*:
   - Tiêu hao **Mảnh Pet** cùng dòng tiến hóa (hoặc Mảnh Vạn Năng cùng bậc) giúp mọi lần mở trùng Gacha/đánh ải đều mang lại sức mạnh thật:
     - `1★`: `+6% HP / ATK / DEF` cơ bản.
     - `2★`: Mở khóa/cộng thêm `+40‰` hệ số chuyên biệt theo Vai trò (VD: `+4% Crit Rate` hoặc `+8% Hồi Khiên`).
     - `3★`: Giảm `5` tiêu hao Mana của Thẻ Ultimate (hoặc `+100‰` hệ số Kỹ năng).
     - `4★`: **Cường hóa Nội tại bậc II** (tăng mạnh hiệu lực hoặc thêm điều kiện kích hoạt phụ).
     - `5★`: `+12%` tổng chỉ số gốc & `+100‰` `crit_dmg_pm` / `def_efficiency_pm`.
     - `6★ (Thức Tỉnh Tối Thượng)`: **Nâng cấp Hình học Bàn Cờ của Ultimate** (`+1` bán kính / `+2` số mục tiêu ăn ngọc / `+25%` thưởng mỗi viên ngọc ăn được) + khung hào quang 6 Sao!
4. **Cổ Ngữ / Ấn Ký Ngũ Hành (Runes — 6 Ô Khắc Ấn + Hiệu Ứng Bộ 2/4 Món)**:
   - Mỗi Pet trang bị 6 ô Cổ Ngữ (`I: Công`, `II: Máu`, `III: Giáp`, `IV: Bạo/Tốc/Hiệu suất`, `V: Nguyên tố/Xuyên giáp/Hồi phục`, `VI: Kháng/Hút máu/Phản đòn`), cường hóa `+0 → +15` (mỗi mốc `+3/+6/+9/+12/+15` mở hoặc nâng dòng phụ).
   - **6 Bộ Cổ Ngữ Kinh Điển**:
     - *Bộ Lôi Sát*: (2 món) `+8% Crit Rate` · (4 món) `+30% Crit DMG`, mỗi khi Bạo kích hồi `+6 Mana`.
     - *Bộ Huyết Ma*: (2 món) `+10% ATK` · (4 món) `+12% Lifesteal`, khi HP dưới `40%` tăng thêm `+8% Lifesteal`.
     - *Bộ Bàn Thạch*: (2 món) `+15% DEF` · (4 món) Đầu trận nhận Khiên bằng `18% Max HP` và `+12% Phản đòn`.
     - *Bộ Thiên Cơ*: (2 món) `+15% Hiệu suất Mana` · (4 món) Mỗi khi ăn cụm ≥4 ngọc hoặc Cascade ≥2, hồi `+10 Mana` và `+8 Điện tích Hệ`.
     - *Bộ Phá Quân*: (2 món) `+12% Xuyên Giáp` · (4 món) Gây thêm `+20%` sát thương lên mục tiêu có Khiên hoặc HP trên `70%`.
     - *Bộ Trường Sinh*: (2 món) `+15% Hiệu suất Hồi máu & Khiên` · (4 món) Cuối lượt tự giải 1 Debuff ngẫu nhiên và hồi `4% Max HP`.
5. **Cộng Hưởng Đội Hình Ngũ Hành (`Team Resonance` cho `3v3`, `5v5`, `Co-op`)**:
   - *Đồng Hệ (3 Pet cùng hệ)*: `+12%` chỉ số đặc trưng hệ (Kim `+Crit`, Mộc `+Hồi phục`, Thủy `+Mana/Khiên`, Hỏa `+ATK`, Thổ `+DEF`).
   - *Tương Sinh Liên Hoàn (VD: Kim → Thủy → Mộc hoặc đủ 5 Hệ)*: `+10%` toàn bộ chỉ số & `+15%` sát thương cộng hưởng chuỗi kỹ năng.

---

## 3. Bàn Cờ Chiến Thuật 8×8 Đa Biến (>10.000 Tổ Hợp `BoardImpact` + Ô Đặc Biệt + 18 Trạng Thái)

### 3.1. Động Cơ Tác Động Bàn Cờ Tổ Hợp (`BoardImpact` Engine)
Thay vì Ultimate chỉ trừ máu hoặc tất cả ăn ngọc giống hệt nhau, mọi Thẻ Ultimate và Kỹ năng Nộ đều cấu hình 1 hoặc nhiều bước `BoardImpact` tổ hợp từ **5 trục độc lập** (`18 × 7 × 5 × 5 × 4 = 12,600+` kiểu tác động bàn cờ tất định):

1. **Trục 1 — `BoardPatternShape` (18 Hình học trên lưới 8×8)**:
   - `RowSweep` (Quét ngang `1..3` hàng — Sóng thần / Kiếm khí ngang)
   - `ColPierce` (Xuyên dọc `1..3` cột — Thiên thương / Lôi trụ giáng lâm)
   - `CrossPlus` (Thập tự thánh phán `+` theo bán kính & độ rộng nhánh)
   - `XSlash` (Song đao trảm chéo `X`)
   - `SlashMain` (Nhất đao chéo thuận `\`) & `SlashAnti` (Nguyệt liềm chéo nghịch `/`)
   - `DiamondBurst` (Tinh thể lăng kính hình thoi Manhattan `|dr| + |dc| ≤ r`)
   - `SquareCrater` (Hố thiên thạch vuông `3×3` hoặc `5×5`)
   - `HollowRing` (Vòng ma trận bát giác rỗng bao quanh tâm)
   - `VChevron` (Cánh ưng bổ nhào / Nanh thú chữ `V`) & `CaretFang` (Mũi giáo phá trận `^`)
   - `CornerSigils` (Tứ trụ phong ấn 4 góc `2×2`)
   - `BorderVortex` (Xoáy lốc viền ngoài bàn cờ)
   - `CheckerWeb` (Lưới ma văn đan xen chẵn/lẻ)
   - `SpiralCoil` (Xoắn ốc long hồn xoay từ tâm)
   - `MeteorRain` (`count` thiên thạch rơi điểm đạo theo `SplitMix64`)
   - `Starburst8` (Bát phương tinh mang tỏa 8 hướng)
   - `GemHunt` (Truy sát & thôn phệ tối đa `count` viên ngọc theo màu chỉ định trên toàn bàn cờ)
2. **Trục 2 — `BoardPatternAnchor` (7 Chế độ khóa tâm thông minh)**:
   - `Center`, `RichestGem` *(tự quét 64 ô tìm vị trí ăn được nhiều ngọc `focus_gem` nhất!)*, `RichestAttack` *(tìm vùng nhiều Kiếm + Hệ nhất)*, `TopSky`, `BottomEarth`, `CasterFlank`, `EnemyFlank`.
3. **Trục 3 — `BoardPatternMode` (5 Chế độ tương tác ngọc)**:
   - `Devour` *(Ăn nát toàn bộ ngọc trong hình → cộng tài nguyên & thưởng sát thương theo số ngọc ăn → rơi ngọc + nổ Cascade)*
   - `DevourFocus` *(Ăn sạch vùng hình, riêng viên trùng `focus_gem` nổ gấp đôi `2× bonus_per_gem`)*
   - `Transmute` *(Khắc ấn biến toàn bộ ô trong hình thành `focus_gem` → kích nổ chuỗi Cascade lớn)*
   - `DevourAndSeed` *(Ăn sạch vòng ngoài, rơi ngọc xong gieo `seed_count` viên `focus_gem` hoặc Ngọc Bom tại tâm)*
   - `SiphonDevour` *(Thôn phệ ngọc chuyển hóa thành Khiên/Hồi máu + trừ tài nguyên tương ứng của đối thủ)*
4. **Trục 4 & 5 — `focus_gem` (5 màu ngọc) × `radius` (`1..4`) × `count` (`1..18`) × `bonus_per_gem`**:
   - Cho phép mọi Thẻ Ultimate nhóm S+ (`S..ancient`, 3 dạng mỗi dòng) và toàn bộ 192+ Kỹ năng Nộ không bao giờ lặp cảm giác; khi chạy diễn hoạt PixiJS, sự kiện `BattleEvent::BoardPatternResolved` vẽ đúng khung hình học bằng bảng màu VFX của Pet đó (tỷ lệ theo bậc `RANK_VISUAL_TIERS`, nhóm Sub-S giữ tiết chế không sky-dome), bật chữ báo kiểu ăn ngọc (`THẬP TỰ THÁNH PHÁN · ĂN 13 NGỌC!`), phóng hạt năng lượng về Pet rồi thả rơi ngọc Cascade thật!

### 3.2. Ngọc Đặc Biệt & Địa Hình Ô Cờ (`Special Gems & Board Hazards`)
Lớp trạng thái gắn trực tiếp lên từng ô `BoardTileState` (`[TileOverlay; 64]` trong `MatchState`):
- **Ngọc Cường Hóa / Bom (`BombGem`)**: Tự sinh khi ăn cụm `Line5 / ShapeL / ShapeT` hoặc do Ultimate gieo; khi được ghép ăn sẽ nổ thêm vùng `3×3` xung quanh.
- **Ngọc Cầu Vồng (`WildcardGem`)**: Ghép ăn được với mọi màu ngọc, dùng làm điểm nhấn cho Pet Pháp Sư & Boss Huyễn Thuật.
- **Ô Đóng Băng (`FrozenTile { durability }`)**: Không thể kéo hoán đổi trực tiếp; phá băng bằng cách ghép ăn ô kề hoặc dùng Ultimate phá bàn cờ (`BoardImpact`).
- **Ô Hỏa Ngục / Độc Chướng (`HazardTile { owner, kind, turns_left }`)**: Nằm đè lên ô cờ; nếu bị bỏ mặc hết hạn sẽ phát nổ trừ HP; nếu chủ động ăn sẽ hóa giải (hoặc kích hoạt hiệu ứng riêng).
- **Ô Ảo Ảnh / Cọc Đồ Đằng Boss (`IllusionTile` / `BossTotem`)**: Đặc sản của Boss "Bàn Cờ Ảo" — che giấu màu ngọc thật hoặc tự nhân đôi lượng tài nguyên Boss ăn được cho đến khi tổ đội phá hủy cọc.

### 3.3. Hệ Thống 18 Trạng Thái Chiến Thuật (`StatusKind`)
Mở rộng từ 6 trạng thái cũ lên 18 trạng thái chuẩn hóa theo quy tắc chồng tầng (`RefreshMax` / `Stackable`):
- **Buff (9)**: `AtkUp`, `DefUp`, `DamageReduction`, `ShieldRegen`, `HpRegen` *(Hồi máu mỗi lượt)*, `CritUp` *(Tăng Bạo kích)*, `Thorns` *(Phản đòn)*, `Immunity` *(Miễn nhiễm Debuff)*, `Undying` *(Bất khuất 1 lần chặn đòn kết liễu còn 1 HP)*, cộng thêm `CoopGuard` *(Đỡ đòn cho đồng đội trong Co-op)*.
- **Debuff (9)**: `Burn` *(Thiêu đốt % Max HP)*, `Poison` *(Độc xuyên khiên)*, `ArmorBreak` *(Phá Giáp `-30% DEF`)*, `Weaken` *(Suy yếu `-25% ATK`)*, `GrievousWounds` *(Vết Thương Sâu `-60%` Hồi máu & Tạo Khiên — khắc tinh Boss Máu Trâu!)*, `Silence` *(Câm lặng, khóa Thẻ Ultimate 1–2 lượt)*, `FreezeStun` *(Đóng băng nhịp Nộ/mất lượt)*, `DoomMark` *(Ấn Diệt Vong đếm ngược nổ sát thương cực lớn nếu không giải)*, `ManaLock` *(Giảm 50% hấp thụ Mana từ bàn cờ)*.

---

## 4. Hệ Số Chiến Tích (`Battle Merit`), Thiết Kế Boss Đa Cơ Chế, Thu Phục Pet & Co-op Mời Bạn Bè Đánh Chung

### 4.1. Công Thức Hệ Số Chiến Tích (`Battle Merit Score`) & Luật Cổng Cấp Boss
Mỗi Pet và đội hình có điểm **Chiến Tích (`merit_score`)** minh bạch, tính hoàn toàn bằng số nguyên:
```text
pet_merit =
    eff_hp * 2
  + eff_atk * 18
  + eff_def * 14
  + eff_speed * 10
  + eff_max_shield * 2
  + (crit_rate_pm * crit_dmg_pm) / 100
  + (armor_pierce_pm + lifesteal_pm + thorns_pm) * 3
  + (normal_atk_pm + elemental_atk_pm + skill_power_pm + def_efficiency_pm + heal_shield_pm - 5000).max(0) * 2
  + star_level * 450
  + ultimate_card_level * 280
  + equipped_runes_power
```
- **Hệ Số Cấp Boss (`boss_tier_level`: Cấp 1 → Cấp 100) & Yêu Cầu Chiến Tích (`required_merit`)**:
  - Boss cấp càng cao thì `required_merit` tăng theo đường cong lũy tiến: `required_merit(level) = base_merit * (1000 + level * 140 + (level^2) * 8) / 1000`.
  - **Cơ chế Uy Áp Cấp Boss (`Boss Suppression`)**: Nếu Chiến Tích cá nhân/tổ đội thấp hơn `required_merit`, người chơi vẫn nhìn thấy rõ cảnh báo đỏ và nếu cố vào sẽ chịu Uy Áp (giảm sát thương gây ra theo tỷ lệ thiếu hụt, tối đa `-45%`).
  - **Luật Thiết Kế Cốt Lõi — "Chiến Tích Cao KHÔNG Đồng Nghĩa Đi Solo Thắng Được!"**:
    - Với các **Boss Tinh Anh Co-op (`coop_recommended`)** và **Boss Thần Thoại (`coop_mandatory`)**, dù 1 người có Chiến Tích gấp `2×` ngưỡng yêu cầu, việc đứng solo 1 mình vẫn sẽ thất bại vì **Cơ chế Khắc Chế Bắt Buộc Nhiều Vai Trò (Multi-Role Mechanical Checks)**:
      1. *Ấn Phán Quyết Đôi*: Boss khóa cứng 1 Pet bằng `FreezeStun` hoặc `DoomMark` mỗi 3 lượt — cần đồng đội giải ấn hoặc phá cọc bàn cờ giùm.
      2. *Ngưỡng Phá Khiên Liên Hợp*: Khi Boss bước vào pha Cuồng Nộ, cần tối thiểu `2` đợt Ultimate / chuỗi ăn ngọc cộng hưởng trong 2 lượt để phá vỡ `Aegis Shield`, nếu không Boss tung đòn diệt đoàn.
      3. *Trần Sát Thương Đơn Lượt (Per-Turn Damage Cap)* hoặc *Khắc Chế Ngũ Hành Đảo Pha*: Boss đổi hệ Ngũ Hành sau mỗi pha (`70% → 30% HP`), buộc tổ đội phải có nhiều hệ phối hợp.

### 4.2. Sáu Archetype Boss Thực Chiến (Cấu Hình Hoàn Toàn Bằng JSON Từ Admin)

| Archetype Boss | Đặc trưng chỉ số & cơ chế | Khắc chế & Chiến thuật thắng |
|---|---|---|
| **1. Thiết Giáp Máu Trâu (*Colossus Regenerator*)** | `HP ×8`, `DEF ×2.2`, tự hồi `6% Max HP` + `12% Khiên` mỗi 2 lượt. | Mang Pet có **Vết Thương Sâu (`GrievousWounds`)**, **Xuyên Giáp cao**, **Thiêu Đốt `% HP`**; tuyệt đối không dùng đội hình sát thương nhỏ rỉa máu. |
| **2. Sát Thần One-Hit (*Glass Executioner*)** | Máu thấp (`HP ×0.7`), **0 hồi máu**, nhưng đòn Nộ / Ultimate gây `900% ATK` **1-Hit tử vong**! | Cấm để Boss đầy Nộ: dùng Pet **Rút Nộ (`ResourceDrain`)**, **Câm Lặng**, **Bất Khuất (`Undying`)**, **Khiên Chặn Tuyệt Đối**, hoặc dồn Burst Bạo Kích kết liễu trong 2–3 lượt. |
| **3. Huyễn Thuật "Bàn Cờ Ảo" (*Illusion Board Overlord*)** | Hệ số ăn ngọc bàn cờ của Boss `×2.0`, mỗi lượt gieo `4–6` **Ô Ảo Ảnh / Ô Đóng Băng** và dùng kỹ năng hoán `12` ô tạo chuỗi Cascade `4–6` sóng liên tiếp! | Bắt buộc mang Pet **Pháp Sư Khống Bàn** có Ultimate ăn ngọc diện rộng (`CrossPlus`, `SquareCrater`, `BorderVortex`, `GemHunt`) để phá mắt trận & tước ngọc trước khi Boss tới lượt. |
| **4. Phản Giáp Hắc Ám (*Mirror Warden*)** | `thorns_pm = 500‰`, trừng phạt người chơi nếu Bạo kích trực diện hoặc đánh nhiều hit nhỏ. | Dùng **Độc xuyên khiên (`Poison`)**, **Thiêu Đốt (`Burn`)**, **Hút Máu cao** để bù phản đòn, hoặc Pet có kỹ năng *Miễn Phản Sát Thương*. |
| **5. Thôn Phệ Linh Lực (*Void Siphoner*)** | Hút sạch `35 Mana + 35 Nộ` của người chơi mỗi 2 lượt và gắn `ManaLock` lên bàn cờ. | Dùng Pet **Kiếm Thánh Đánh Thường** (`normal_atk_pm` cao không phụ thuộc Mana) kết hợp bộ Cổ Ngữ *Thiên Cơ*. |
| **6. Bá Vương Đa Pha (*Multi-Phase Raid Sovereign*)** | Kết hợp **Vừa Trâu + Vừa Dame To + Vừa Bàn Cờ Ảo** qua 3 pha (`100% → 70%`: Giáp Trâu; `70% → 30%`: Bàn Cờ Ảo & Đổi Hệ; `<30%`: Cuồng Nộ One-Hit). | **Bắt buộc Tổ Đội Co-op 2–3 Bạn Bè** phối hợp đủ 3 vai trò: *Tank/Hộ Thuẫn* + *Khống Bàn/Phá Giáp* + *Chủ Lực Sát Thủ*. |

### 4.3. Luật Thu Phục Pet Trong Chiến Dịch PvE & Săn Boss
- **Đánh thắng theo mốc (`required_wins`) để thu phục Pet** (chuẩn Pokiwar gốc):
  - Ải Pet thường (Khu vực 1–2): thắng **`3 lần`** nhận Pet gốc; lần 4+ rơi **Mảnh Pet** + nguyên liệu.
  - Ải Pet bậc Cao / Tinh Anh (Khu vực 3–5): thắng **`5 lần`** nhận Pet gốc; tỉ lệ xuất hiện **Phục Kích Pet Ẩn (Rare Encounter)** rơi thêm Mảnh S/Mega.
  - Ải Boss Khu Vực / Boss Độc Bản: kẻ địch ra trận ở **Dạng 3** đầy đủ uy lực; thắng **`5 lần`** hoặc **`10 lần`** (tích *Ấn Chinh Phục Boss*) để triệu hồi **Dạng 1 (`form: 1`)** của dòng Pet Boss 3 dạng đó (`metal_raijin_01`, `water_glacivern_01`, `fire_solarius_01`, `wood_sylvarion_01`, `earth_necrodraxx_01`...) và tự nuôi tiến hóa lên Dạng 2 (Lv 10) → Dạng 3 (Lv 20).
  - **Càn Quét Nhanh (Blitz / Sweep)**: Khi đã đạt **3 Sao** tại ải (Thắng + Không mất Pet + Dưới `N` lượt), mở khóa nút **Càn Quét x1 / x3 / x5** giúp người chơi cày nguyên liệu/mảnh mượt mà không nhàm chán.

### 4.4. Hệ Thống Mời Bạn Bè Đánh Chung (Real-Time Co-op Party Raid 2–3 Người)
Xây dựng trên WebSocket của `apps/game-runtime` (`/ws/pokiwar/v1/coop`):
1. **Tạo & Mời Tổ Đội**:
   - Chủ phòng chọn Boss & Cấp độ (hiển thị Chiến Tích tổ đội cộng gộp so với `required_merit` của Boss).
   - Mời trực tiếp từ **Danh sách Bạn bè trực tuyến**, phát **Mã phòng / Link mời**, hoặc mở **Ghép Đội Nhanh (Auto-Match)**.
   - Hỗ trợ **Mượn 1 Linh Thú Trợ Chiến của Bạn Bè** cho ải PvE khó (bạn bè nhận Điểm Tình Bạn mỗi lần được mượn!).
2. **Luật Chiến Đấu Tổ Đội Thời Gian Thực**:
   - 2–3 người chơi luân phiên hành động trên **cùng 1 bàn cờ 8×8 đồng bộ Authoritative** (hoặc chế độ Đồng Bộ Liên Kích: mỗi người 1 lượt 20 giây trước khi Boss hành động).
   - **Cơ chế Hợp Kích Tổ Đội (`Party Chain Burst`)**: Khi đồng đội A phá giáp / tạo ấn trên bàn cờ và đồng đội B ăn tiếp trong cùng vòng, sát thương cộng hưởng `+25%` kèm hoạt ảnh hợp kích.
   - **Công cụ Giao tiếp Nhanh**: Chạm giữ vào ô bàn cờ để **Ping gợi ý nước đi** cho đồng đội + bộ Sticker/Lệnh nhanh (*"Phá băng giúp!"*, *"Đừng ăn Nộ!"*, *"Bật khiên lượt này!"*, *"Dồn Ultimate!"*).
   - **An toàn Rớt Mạng**: Grace window `30s` cho phép reconnect; nếu đồng đội mất kết nối lâu hơn, AI chiến thuật tạm điều khiển Pet của họ để không làm hỏng trận của cả nhóm!

---

## 5. Hệ Thống Leo Tháp Chiến Thuật Đa Tầng (`Spire of Trials` & 5 Tháp Ngũ Hành)

Leo tháp không phải là copy-paste 100 tầng tăng 5% máu/công nhàm chán, mà là **chuỗi thử thách giải đố chiến thuật** có mục tiêu & luật đặc biệt ở từng tầng (`tower_floor_rules` trong JSON):

| Loại Tầng Tháp | Ví dụ Tầng | Luật Đặc Biệt & Ý Nghĩa Chiến Thuật |
|---|---|---|
| **Tầng Sát Sư 1-Hit** | Tầng `10, 25, 45, 70, 95` | **Boss máu rất thấp, 0 hồi máu, nhưng One-Hit là chết ngay** (`boss_atk_mult = 5000‰`, `boss_hp_mult = 450‰`, `boss_no_heal = true`). Người chơi phải dùng tốc độ, rút Nộ, Khiên Hộ Mệnh, Bất Khuất hoặc sốc sát thương dứt điểm trước khi Boss chạm tay! |
| **Tầng Pháo Đài Khiên** | Tầng `15, 35, 60, 85` | Boss chỉ có `150 HP` nhưng khởi đầu với **`18,000 Khiên`** và tự tái tạo Khiên nếu bị đánh nhỏ giọt → buộc dùng **Độc xuyên khiên (`Poison`)**, **Phá Khiên** hoặc **Cascade ≥ 3 sóng**. |
| **Tầng Bàn Cờ Bom & Băng** | Tầng `20, 40, 65, 90` | 12 ô trung tâm bị **Đóng Băng** + xuất hiện 2 **Bom Đếm Ngược 3 Lượt** (nổ mất `80% HP`) → kiểm tra kỹ năng chọn Pet có **Ultimate Ăn Ngọc Hình Học (`CrossPlus` / `SquareCrater` / `DiamondBurst`)** để gỡ bom! |
| **Tầng Phản Giáp Gai** | Tầng `30, 55, 80` | Boss phản `65%` sát thương đòn đánh trực diện → bắt buộc chuyển sang lối chơi *Thiêu Đốt / Độc / Hút Máu*. |
| **Tầng Liên Chiến Sinh Tồn** | Tầng `50, 75, 100` | Đánh liên tiếp **3 đợt quái/Boss**, **giữ nguyên HP & Mana giữa các đợt**, cấm hồi máu tự nhiên → tôn vinh giá trị của Pet Hồi Phục, Hộ Thuẫn và quản lý tài nguyên bàn cờ. |
| **5 Tháp Ngũ Hành Theo Ngày** | Kim (T2/T6), Mộc (T3/T6), Thủy (T4/T7), Hỏa (T5/T7), Thổ (T5/CN) | Chỉ cho phép mang Pet đúng 1 hệ Ngũ Hành → buộc người chơi phát triển đồng đều kho 180 Pet thay vì chỉ nuôi 1 con. |

- **Tính năng đi kèm Leo Tháp**:
  - **Càn Quét Hằng Ngày**: Nhận ngay rương thưởng các tầng đã vượt để tiết kiệm thời gian.
  - **Sổ Tay Chiến Thuật Tầng (Clear Replay Showcase)**: Xem top 3 đội hình + Replay thật của người chơi khác vừa vượt qua tầng đó để học hỏi cách phá giải!

---

## 6. Hệ Thống Quản Lý Banner, Gacha, Hệ Số Pity, Bảo Hiểm 50/50 & Pet Độc Quyền

### 6.1. Năm Loại Banner Triệu Hồi
1. **Banner Giới Hạn & Pet Độc Quyền (`limited_exclusive`)**:
   - Mở theo khung thời gian (`start_at` → `end_at`), tâm điểm là 1 **Pet Độc Quyền (`banner_exclusive: true`)** thuộc nhóm S+ (`S / legendary / mega / mega_s / galaxy / titan / ancient` — nhận ở **Dạng 1** và tiến hóa đủ **3 dạng `1 → 2 → 3`** trong cùng 1 `rank`, mỗi dạng mở khóa Ultimate riêng) không xuất hiện ở Tinh Cầu thường hay ải PvE.
   - Dùng **Vé Tinh Cầu Giới Hạn (Astral Ticket)** (kiếm từ Nhiệm vụ, Leo Tháp, Boss, Sự kiện, Shop) hoặc **Ngọc Tinh Tú**.
2. **Banner Thường Trực Ngũ Hành (`standard_permanent`)**:
   - Dùng Tinh Cầu C1/C2/C3 và Beri; tích hợp **Danh Sách Nguyện Ước (Wishlist 3 Pet)** giúp tăng trọng số ra đúng dòng Pet người chơi muốn đột phá `6★`.
3. **Banner Tân Thủ (`newbie_guaranteed`)**:
   - Chỉ mở 1 lần cho tài khoản mới: giảm giá 20%, tối đa `20 lượt` **chắc chắn 100% nhận 1 Pet bậc S chủ lực** để có khởi đầu hưng phấn.
4. **Banner Thẻ Ultimate & Cổ Ngữ Độc Quyền (`card_rune_banner`)**:
   - Có **Định Hướng Vận Mệnh (Epitomized Path)** chọn 1 Thẻ Ultimate mục tiêu.
5. **Banner Tình Bạn (`friendship_banner`)**:
   - Quay miễn phí bằng **Điểm Tình Bạn** nhận được từ việc đánh Co-op cùng bạn bè & cho mượn Pet Trợ Chiến!

### 6.2. Toán Học Pity, Soft Pity, Bảo Hiểm 50/50 & Bảo Lưu Pity (100% Authoritative Server-Side)
Mọi tham số đều nằm trong bảng `pokiwar_gacha_banners` do Admin cấu hình, chạy bằng `SplitMix64` có audit log từng lượt quay (`pokiwar_pull_history`):

| Cơ chế | Thông số mặc định (Admin tùy chỉnh được) | Luật vận hành minh bạch |
|---|---|---|
| **Tỷ lệ nền bậc S/Độc Quyền** | `base_ssr_rate_pm = 15‰` (`1.5%`) | Xác suất gốc trước ngưỡng Soft Pity. |
| **Bảo hiểm mốc 10 lượt (`ten_pull_floor`)** | Mỗi `10` lượt | Chắc chắn tối thiểu nhận 1 Pet bậc B/A hoặc gói Mảnh bậc S. |
| **Soft Pity (Tăng dần mềm)** | `soft_pity_start = 55`, `soft_pity_step_pm = 45‰` | Từ lượt `55` trở đi chưa nổ tâm điểm: `effective_rate_pm = min(1000, base_ssr_rate_pm + (pity_count - 54) * 45)`. |
| **Hard Pity (Chắc chắn 100%)** | `hard_pity_count = 75` | Tại đúng lượt `75`: `effective_rate_pm = 1000‰` (chắc chắn 100% nổ bậc S/Độc Quyền, reset `pity_count = 0`). |
| **Bảo Hiểm 50/50 (`guarantee_50_50`)** | `featured_share_pm = 500‰` | Lần nổ bậc S đầu tiên có `50%` là **Pet Độc Quyền**. Nếu lệch sang Pet S thường → bật cờ **`guaranteed_featured = true`**. Lần nổ S kế tiếp **chắc chắn 100% ra đúng Pet Độc Quyền** rồi reset cờ về `false`! |
| **Bảo Lưu Pity (`pity_group`)** | `carry_over = true` | Khi Banner Giới Hạn kỳ A kết thúc và chuyển sang kỳ B cùng `pity_group`, cả `pity_count` lẫn `guaranteed_featured` đều được **giữ nguyên sang kỳ mới**! |
| **Điểm Đổi Thưởng (`Spark / Mileage`)** | `+1 Ấn Tinh Tú / lượt quay` | Đủ mốc (VD: `120` Ấn) cho phép đổi thẳng **Pet Độc Quyền**, **Mảnh Đột Phá** hoặc **Thẻ Ultimate** trong Shop Banner — đảm bảo không ai bị "xui vô hạn". |

---

## 7. Thiết Kế Màn Hình Từ A → Z & Hệ Thống UX Mua Đồ / Chuyển Hướng Liền Mạch

### 7.1. Bản Đồ Điều Hướng Toàn Hệ Thống (Navigation Flow)

```mermaid
flowchart LR
    AUTH["Đăng nhập / Khách / Tân thủ FTUE"] --> HOME["Trang Chủ Thánh Địa (Living Sanctuary)"]
    HOME --> PETS["Quản Lý & Nâng Cấp Pet (5 Tab: Hệ số / Cấp & Sao / Tiến hóa / Thẻ / Cổ Ngữ)"]
    HOME --> PVE["Bản Đồ Chiến Dịch PvE (3/5 lần thu phục + Càn quét)"]
    HOME --> TOWER["Tháp Thử Thách & 5 Tháp Ngũ Hành"]
    HOME --> BOSS["Săn Boss & Tổ Đội Co-op Mời Bạn Bè"]
    HOME --> PVP["Đấu Trường PvP (1v1 / 3v3 / 5v5 + BXH + Replay)"]
    HOME --> GACHA["Đài Triệu Hồi Đa Banner (Pity + 50/50 + Độc quyền)"]
    HOME --> SHOP["Trung Tâm Cửa Hàng Đa Tệ (5 Shop)"]
    HOME --> SOCIAL["Bạn Bè / Hộp Thư / Điểm Danh / Nhiệm Vụ / Thám Hiểm Treo Máy"]
    HOME --> CODEX["Sổ Tay Linh Thú 180+ Pet & Duyên Phận Sưu Tập"]

    PETS -- "Thiếu nguyên liệu -> Popup tại chỗ" --> INLINE["Inline Quick-Buy / Ghép Đồ (Không rời màn Pet!)"]
    INLINE -- "Cần đánh ải rơi đồ" --> PVE
    INLINE -- "Cần leo tháp" --> TOWER
    PVE -- "Breadcrumb: Quay lại nâng cấp Pet" --> PETS
    TOWER -- "Breadcrumb: Quay lại nâng cấp Pet" --> PETS
```

### 7.2. Chuẩn UX Vàng — Mua Đồ & Kiếm Nguyên Liệu Thẳng Trên Giao Diện Nâng Cấp Pet (`Zero-Dead-End UX`)
Đây là chuẩn UX bắt buộc phải áp dụng cho **mọi màn hình nâng cấp** (*Lên cấp Pet, Tiến hóa, Đột phá Sao, Nâng cấp/Chế tạo Thẻ Ultimate, Cường hóa Cổ Ngữ*):
1. **Hiển thị rõ nguyên liệu hiện có / yêu cầu**: VD `Đá Hỏa: 18 / 25` (đỏ khi thiếu, xanh khi đủ) kèm dấu `+` phát sáng ngay trên thẻ nguyên liệu bị thiếu.
2. **Bấm thẳng vào nguyên liệu thiếu → Bật `Inline Acquisition Drawer` ngay trên giao diện Pet** (tuyệt đối không đá người chơi ra ngoài):
   - **Tầng 1 — Mua Nhanh Tại Chỗ (`1-Tap Inline Buy`)**: Hiển thị ngay các mặt hàng đang bán nguyên liệu đó trong Shop Beri / Shop Đấu Trường / Shop Boss / Shop Mảnh Dư. Bộ đếm số lượng **tự điền sẵn đúng số còn thiếu (`+7`)** kèm tổng giá và nút **"Mua ngay (+7 Đá Hỏa)"** → giao dịch atomic ngay tại chỗ → đóng drawer → nút *Tiến hóa / Lên cấp* lập tức sáng xanh để bấm!
   - **Tầng 2 — Ghép / Quy Đổi Tại Chỗ (`Inline Synthesis`)**: Nếu có Đá sơ cấp / Mảnh Vạn Năng / Rương Tự Chọn trong túi, cho phép mở hộp hoặc ghép đổi ngay trong drawer.
   - **Tầng 3 — Chuyển Hướng Thông Minh Có Đường Quay Lại (`Contextual Redirect + Return Stack`)**: Liệt kê các ải PvE / Tầng Tháp / Boss đang mở có rơi nguyên liệu này kèm nút **"Càn quét x3 tại chỗ"** (nếu ải đã đạt 3 sao!) hoặc **"Đi đánh ngay →"**. Khi chuyển sang Bản đồ ải/Tháp, trên đỉnh màn hình luôn ghim thanh trạng thái:
     > `Mục tiêu: Gom 7 Đá Hỏa cho Ignisdaemon (18/25) · [← Quay lại Nâng Cấp Ignisdaemon]`
     Khi đánh xong đủ `25/25`, thanh trạng thái chuyển xanh nhấp nháy để người chơi bấm 1 phát quay về đúng con Pet đang nâng cấp!

### 7.3. Danh Sách Màn Hình & UX Bắt Buộc Của Game Client (`apps/pokiwar-web`)
1. **Màn hình Trang Chủ (`Living Sanctuary`)**:
   - Hiển thị Pet chủ lực đang thở/tương tác khi chạm vào, **Điểm Chiến Tích tổng**, đồng hồ **Rương Thám Hiểm Treo Máy** (cử tối đa 5 Pet nhàn rỗi đi farm Beri/EXP/Đá theo hệ), Carousel Banner Gacha Giới hạn đang đếm ngược, lối tắt có chấm đỏ thông báo (*Điểm danh, Hộp thư, Nhiệm vụ, Lời mời Co-op từ bạn bè*).
2. **Màn hình Quản Lý & Nâng Cấp Pet (`Pet Sanctuary & Detail`)**:
   - Lọc theo Hệ, Bậc, Vai trò, Sao, Yêu thích; sắp xếp theo Chiến Tích / Cấp / Bậc / Hệ.
   - **5 Tab chi tiết**:
     - *Tổng quan & Hệ số*: Hiện đầy đủ 16+ chỉ số & hệ số (`% Giảm ST của Giáp`, `Crit`, `Hút máu`, `Đánh thường % ATK`, `Đòn Hệ % ATK`, `Xuyên giáp`), công thức 4 tầng kỹ năng và **Sơ đồ lưới 8×8 thu nhỏ minh họa vùng ăn ngọc của Ultimate**!
     - *Lên cấp & Đột phá `1★–6★`* (kèm Inline Quick-Buy).
     - *Tiến hóa hình thái* (xem trước chỉ số + hình dáng + VFX dạng tiếp theo).
     - *Thẻ Bài Ultimate* (lắp/tháo/nâng cấp/chế tạo + Inline Quick-Buy).
     - *Cổ Ngữ / Ấn Ký* (6 ô + thanh kích hoạt bộ 2/4 món + nút Tự lắp bộ tối ưu).
3. **Trung Tâm Cửa Hàng Đa Tệ (`Shop Hub`)**: 5 gian hàng (*Tạp Hóa Beri*, *Shop Đấu Trường PvP*, *Shop Boss & Leo Tháp*, *Shop Mảnh Dư & Spark Gacha*, *Shop Tình Bạn*), hiển thị giờ làm mới tự động, hạn mức mua ngày/tuần, xác nhận mua mượt.
4. **Sổ Tay Linh Thú & Duyên Phận Sưu Tập (`Codex & Bonds`)**: Tra cứu toàn bộ 180+ Pet (kể cả chưa sở hữu, xem đủ hệ số & vùng ăn ngọc bàn cờ, nút *Xem thử chiêu thức* trong Sandbox), kích hoạt mốc thưởng *Duyên Phận Bộ Sưu Tập* cộng chỉ số vĩnh viễn.
5. **Tân Thủ Tương Tác (`FTUE Onboarding`)**: Chọn 1 trong 5 Pet khởi đầu (có nút xem thử chiêu thức từng hệ) → 1 trận hướng dẫn 3 bước ngắn gọn (*Ghép 4 lấy thêm lượt → Tích Nộ/Mana tung Ultimate ăn ngọc bàn cờ → Khắc chế Ngũ Hành*) có nút *Bỏ qua* cho người chơi cũ.
6. **UX Trong Trận Đấu (`Battle HUD & QoL`)**:
   - **Auto-Hint**: Sau 5 giây không thao tác, nhẹ nhàng phát sáng 1 cặp ngọc hợp lệ (ưu tiên cụm 4/5 viên).
   - **Preview Vùng Ăn Ngọc & Dự Tính**: Rê chuột / chạm giữ vào nút Thẻ Ultimate sẽ phủ ánh sáng mờ lên chính xác các ô trên bàn cờ 8×8 mà chiêu đó sắp ăn/hoán đổi!
   - **Tooltip Trạng Thái & Pet**: Chạm vào icon Buff/Debuff hoặc chân dung Pet để đọc ngay hệ số thực chiến & số lượt còn lại.
   - **Battle Log & Auto-Battle**: Nhật ký chiến đấu dễ đọc cho người chơi (gọn gàng bên hông) + nút **Tự Động Đánh (`Auto`)** cho các ải PvE đã từng vượt qua.

---

## 8. Hệ Thống Quản Trị Cho Nhà Quản Lý (`/admin` LiveOps & Game Director Control Tower)

Để nhà quản trị thực sự làm chủ toàn bộ trò chơi mà không phải nhờ lập trình viên sửa code:

1. **Sửa Dứt Điểm Toàn Bộ Lỗi Scroll & Hiệu Năng UI trên `apps/admin-web`**:
   - `/admin/pokiwar`: Loại bỏ `<fieldset disabled>` bọc danh sách 180 Pet và cột Inspector (thay bằng `<div className={styles.list}>` và `<div className={styles.inspectorScroll}>`, chỉ disable từng control bên trong), gỡ double-scroll giữa `.library` và `.list`, khóa chiều cao `.layout` vừa khít viewport và không để `<iframe>` nuốt wheel trên màn hình nhỏ.
   - `/admin/assets` & `/admin/pet-studio`: Gỡ `content-visibility: auto` trên `table tbody tr` (`workspace.css:340`) và `.list button` (`studio.module.css:267`) để cuộn 180–382+ dòng mượt 60fps không giật thanh cuộn.
2. **Pokiwar LiveOps Dashboard (`/admin` — Thay thế hoàn toàn dashboard "City at a glance" cũ)**:
   - Theo dõi thời gian thực: Người chơi hoạt động (CCU/DAU), số trận PvE / PvP / Co-op / Leo Tháp / World Boss, tỷ lệ vượt FTUE, biểu đồ **Nguồn Sinh vs Nguồn Tiêu (Economy Sink & Source)** của Beri, Tinh Cầu, Đá Ngũ Hành, Vé Gacha.
3. **Trình Quản Lý Banner & Gacha (`/admin/banners`)**:
   - Tạo/chỉnh sửa/bật tắt/lên lịch Banner, gắn cờ **Pet Độc Quyền (`banner_exclusive`)**, chỉnh bảng xác suất `1000‰`, chỉnh `soft_pity_start`, `soft_pity_step_pm`, `hard_pity_count`, `guarantee_50_50`, kiểm tra phễu tỷ lệ nổ thực tế vs lý thuyết.
4. **Trình Thiết Kế Boss, Tháp & Chiến Dịch (`/admin/pve-designer`)**:
   - Cấu hình trực quan **Archetype Boss** (*Máu Trâu / One-Hit / Bàn Cờ Ảo / Đa Pha*), hệ số cấp Boss, ngưỡng **Chiến Tích (`required_merit`)**, số trận thắng thu phục Pet (`3 / 5 / 10`), luật đặc biệt từng tầng Tháp và phần thưởng rơi đồ.
5. **Combat & Balance Studio v2 (`/admin/pokiwar`)**:
   - Biên tập đầy đủ 16+ hệ số nhân của từng Pet, trình chọn trực quan **Hình học × Điểm neo × Chế độ Ăn Ngọc Bàn Cờ** kèm xem trước lưới 8×8 ngay tại Inspector, chạy Rehearsal thấy thực tế số ô ăn được / Bạo kích / Hút máu, và bảng **Balance Analytics** (Winrate Heatmap, tỷ lệ chọn Pet, cảnh báo Pet lệch cân bằng từ `pokiwar-balance-sim`).
6. **Quản Trị Shop, Người Chơi, Hộp Thư & Chống Gian Lận (`/admin/economy`, `/admin/players`)**:
   - Chỉnh danh mục & giá vật phẩm trên 5 Cửa Hàng, lên lịch Giờ Vàng & Mùa Giải PvP.
   - Gửi **Thư Quà / Đền Bù Bảo Trì** (toàn server hoặc theo danh sách ID có đính kèm Beri/Vé Gacha/Mảnh Pet).
   - Tra cứu hồ sơ người chơi (kho Pet, Chiến Tích, lịch sử Gacha/Pity, lịch sử giao dịch Economy Ledger) và **Kiểm toán Replay** các trận bị gắn cờ nghi vấn (`state_hash` mismatch / thời gian thắng bất thường).

---

## 9. Kiến Trúc Kỹ Thuật, Database Schema (PostgreSQL) & Hợp Đồng API/WebSocket

### 9.1. Kiến Trúc Composable Engine (Một Lõi Duy Nhất Cho Mọi Chế Độ)
```text
packages/pokiwar-catalog/data/*.json  (Pets 16+ hệ số, Skills, Cards + BoardImpact, Towers, Bosses, Banners, Shops, Runes)
                │
                ▼  (Validated by TS validator + Rust `aetheria-game-runtime --check-catalog`)
crates/pokiwar-combat-core/           (Pure Deterministic Rust: StatMultipliers + BoardImpact + SpecialTiles + 18 Statuses + CoopHooks)
        ├──▶ crates/pokiwar-combat-wasm/   ──▶ apps/pokiwar-web/ (PixiJS 8 + Sanctuary + Inline Quick-Buy + Co-op + Tower + Gacha)
        ├──▶ crates/pokiwar-balance-sim/   ──▶ Headless 100k+ match balance & Winrate Heatmap
        └──▶ apps/game-runtime/            ──▶ Authoritative REST + PvP WS + Co-op Raid WS + PostgreSQL
                                                      ▲
                                                      │ (Atomic Release + LiveOps Config)
                                            apps/platform-api/ ◀── apps/admin-web/ (LiveOps Control Tower)
```

### 9.2. Các Bảng PostgreSQL Cần Bổ Sung (Migrations Idempotent `0004`–`0009` tại `apps/game-runtime` & `apps/platform-api`)
1. **Gacha & Banner (`0004_pokiwar_gacha_banners.sql`)**:
   - `pokiwar_gacha_banners` (`id`, `slug`, `kind`, `pity_group`, `title`, `featured_pet_ids`, `exclusive_pet_ids`, `currency_kind`, `cost_per_pull`, `drop_table_json`, `soft_pity_start`, `soft_pity_step_pm`, `hard_pity_count`, `guarantee_50_50`, `starts_at`, `ends_at`, `active`).
   - `pokiwar_player_pity_state` (`player_id`, `pity_group`, `pity_count`, `ten_pull_count`, `guaranteed_featured`, `spark_tokens`, `wishlist_pet_ids`, `updated_at`).
   - `pokiwar_pull_history` (`id`, `player_id`, `banner_id`, `pull_index`, `pity_before`, `was_guaranteed`, `reward_kind`, `reward_ref_id`, `reward_amount`, `rng_seed`, `created_at`).
2. **Shop, Economy Ledger & Mail (`0005_pokiwar_shop_mail_ledger.sql`)**:
   - `pokiwar_shop_items` (`id`, `shop_tab`, `item_kind`, `item_ref_id`, `quantity`, `currency_kind`, `price`, `limit_period`, `limit_max`, `sort_order`, `active`).
   - `pokiwar_shop_purchases` (`player_id`, `shop_item_id`, `period_bucket`, `bought_count`).
   - `pokiwar_player_mail` (`id`, `player_id`, `title`, `body`, `attachments_json`, `read_at`, `claimed_at`, `expires_at`, `created_at`).
   - `pokiwar_economy_ledger` (`id`, `player_id`, `source`, `currency_kind`, `delta`, `balance_after`, `ref_id`, `created_at`) — phục vụ biểu đồ Sink/Source và chống dupe tiền tệ.
3. **Runes, Star Awakening, Codex Bonds & Idle Expeditions (`0006_pokiwar_buildcraft_idle.sql`)**:
   - `pokiwar_player_runes` (`id`, `player_id`, `set_id`, `slot`, `rarity`, `level`, `main_stat_json`, `sub_stats_json`, `equipped_pet_id`).
   - Mở rộng hồ sơ Pet (`star_level`, `awakening_nodes`) & bảng `pokiwar_idle_expeditions` (`id`, `player_id`, `slot_index`, `pet_ids`, `element_bonus`, `duration_secs`, `started_at`, `claimed_at`).
4. **Tactical Spire Tower & Multi-Archetype Bosses (`0007_pokiwar_tower_boss.sql`)**:
   - `pokiwar_tower_progress` (`player_id`, `tower_id`, `highest_floor`, `daily_sweep_date`, `best_turns_json`).
   - `pokiwar_tower_clear_replays` (`tower_id`, `floor`, `player_id`, `turns_used`, `merit_score`, `squad_json`, `replay_id`, `created_at`).
5. **Friends & Co-op Party Raid (`0008_pokiwar_social_coop.sql`)**:
   - `pokiwar_friendships` (`player_a`, `player_b`, `status`, `last_gift_a`, `last_gift_b`, `created_at`).
   - `pokiwar_coop_raid_records` (`id`, `boss_id`, `boss_level`, `party_player_ids`, `total_merit`, `cleared`, `turns_used`, `rewards_json`, `replay_id`, `created_at`).

### 9.3. Nhóm API & WebSocket Mới (`apps/game-runtime`)
- **Shop & Inline Quick-Buy**: `GET /api/pokiwar/v1/shop`, `POST /api/pokiwar/v1/shop/buy` (hỗ trợ mua thẳng từ màn Pet), `GET /api/pokiwar/v1/items/sources?kind=...&ref=...` (trả về danh sách Shop + Công thức ghép + Ải/Tháp rơi đồ cho Inline Drawer!).
- **Gacha & Banners**: `GET /api/pokiwar/v1/banners`, `POST /api/pokiwar/v1/banners/:id/pull` (`count: 1 | 10`), `PUT /api/pokiwar/v1/banners/:id/wishlist`, `POST /api/pokiwar/v1/banners/:id/spark-exchange`, `GET /api/pokiwar/v1/banners/history`.
- **Buildcraft**: `POST /api/pokiwar/v1/pets/:id/awaken-star`, `POST /api/pokiwar/v1/runes/equip`, `POST /api/pokiwar/v1/runes/:id/upgrade`, `POST /api/pokiwar/v1/expeditions/start|claim`.
- **Tower & Blitz**: `GET /api/pokiwar/v1/tower/status`, `POST /api/pokiwar/v1/tower/submit-clear`, `POST /api/pokiwar/v1/tower/sweep`, `POST /api/pokiwar/v1/pve/sweep`.
- **Social, Mail & Co-op**: `GET/POST /api/pokiwar/v1/friends/*`, `GET/POST /api/pokiwar/v1/mail/*`, `WS /ws/pokiwar/v1/coop` (tạo phòng, mời bạn bè, ready check, ping ô bàn cờ, đồng bộ lượt tổ đội, chia thưởng).

---

## 10. Kế Hoạch Phát Triển Chi Tiết & Cổng Nghiệm Thu (`Milestone M1 → M6`)

Để triển khai sạch sẽ, không chồng chéo và kiểm soát tài nguyên máy ổn định, toàn bộ quá trình lên đời game thương mại được chia thành **6 Milestone khép kín**, mỗi Milestone đi qua đầy đủ cổng kiểm thử tự động trước khi sang Milestone tiếp theo:

### Milestone M1 — Sửa Dứt Điểm Admin Scroll + Lõi Chiến Đấu Chiều Sâu + >10.000 Tổ Hợp Ăn Ngọc Bàn Cờ + Thiết Kế Độc Bản 180 Pet
- **M1.1 (`apps/admin-web`)**: Sửa toàn bộ lỗi Scroll/Layout trên `/admin/pokiwar` (thay `<fieldset disabled>` scroll container, tách `.inspectorScroll`, chỉnh `.layout` + `<iframe>`), `/admin/assets` & `/admin/pet-studio` (gỡ `content-visibility: auto` trên `<tr>`/`.list button`).
- **M1.2 (`crates/pokiwar-combat-core` & `pokiwar-progression`)**: Cài đặt **16+ chỉ số & hệ số `‰`** trên `PetConfig`, **Bạo kích / Xuyên giáp / Hút máu / Phản đòn / Hồi máu**, mở rộng **10+ cơ chế Nội tại**, và động cơ **`BoardImpact` 18 Hình học × 7 Điểm neo × 5 Chế độ** + sự kiện `BoardPatternResolved`.
- **M1.3 (`packages/pokiwar-catalog` & `tools/pet-pipeline`)**: Hoàn thiện chuẩn **SOP v3.4: 64 dòng 3 dạng = 192 Pet playable** (`0` dòng đơn dạng `fixed_legendary`; phân bố `1 D`, `8 C`, `20 B`, `34 A`, `1 S` [`tidecrest_line`]), **192 Nội tại, 192 Kỹ năng Nộ**, Sub-S (`D..A`, 189 dạng) khóa `ultimate_card_id: null` / `vfx.ultimate: null`, nhóm S+ (`S..ancient`, mở đầu là 3 dạng `tidecrest_line`: `tide_ripple_guard` → `tide_prism_bastion` → `tide_sanctuary`) có Ultimate riêng theo `(rank, form)` (bảo toàn kiểm định `studio-combat.mjs --check tidecrest`); chạy `pokiwar-balance-sim` đạt **`0 Balance Flags`**.
- **M1.4 (`apps/pokiwar-web` & `/admin/pokiwar`)**: Diễn hoạt phá ô bàn cờ theo đúng hình học + số nảy Bạo kích/Hút máu trên PixiJS; hiển thị bảng **16+ Hệ Số & Công Thức 4 Tầng Kỹ Năng + Sơ Đồ Ăn Ngọc Bàn Cờ** trên *Kho Pet*, *Sổ Tay*, *Kho Thẻ*, *HUD trong trận* và *Admin Combat Studio*.
- **Cổng nghiệm thu M1**: `cargo test --workspace`, `pokiwar-balance-sim` = `0` flags, WASM + Web + Admin build xanh, Playwright headless xác nhận cuộn mượt 180–382 dòng & Ultimate các Pet khác nhau ăn các hình học khác nhau trên bàn cờ.

### Milestone M2 — Trang Chủ Thánh Địa Sống Động, Quản Lý Pet 5 Tab, Trung Tâm Cửa Hàng Đa Tệ & UX Mua Đồ / Chuyển Hướng Tại Chỗ
- **M2.1 (`apps/game-runtime` — DB `0005`)**: Triển khai **5 Cửa Hàng Đa Tệ**, API `items/sources`, Hộp Thư (`mail`), Điểm Danh 7 ngày, Càn Quét ải 3 sao (`pve/sweep`), Thám Hiểm Pet nhàn rỗi và sổ cái `economy_ledger`.
- **M2.2 (`apps/pokiwar-web`)**: Thiết kế lại **Trang Chủ Thánh Địa**, màn **Quản Lý & Nâng Cấp Pet 5 Tab**, thành phần dùng chung **`Inline Acquisition Drawer` (Mua nhanh đúng số lượng thiếu ngay trên màn nâng cấp Pet + Ghép đồ tại chỗ + Chuyển hướng ải/tháp kèm thanh Breadcrumb quay lại)**, và **Trung Tâm Cửa Hàng**.
- **M2.3 (QoL Trong Trận)**: Auto-Hint sau 5s, Preview vùng ăn ngọc bàn cờ khi rê nút Ultimate, Tooltip chi tiết Buff/Debuff, Battle Log người chơi và Auto-Battle cho ải đã vượt.
- **Cổng nghiệm thu M2**: E2E Playwright xác nhận luồng *thiếu nguyên liệu trên màn Pet → bấm dấu `+` mua ngay tại chỗ không đổi trang → nâng cấp/tiến hóa thành công*, cùng luồng chuyển hướng ải và quay lại đúng Pet đang thao tác.

### Milestone M3 — Hệ Thống Banner, Gacha, Soft/Hard Pity, Bảo Hiểm 50/50, Pet Độc Quyền & Buildcraft (`1★–6★` + Cổ Ngữ)
- **M3.1 (`apps/game-runtime` & `pokiwar-progression` — DB `0004`, `0006`)**: Triển khai động cơ Gacha Đa Banner (`limited_exclusive`, `standard`, `newbie`, `card_rune`, `friendship`) với Soft Pity, Hard Pity, Bảo hiểm 50/50, Carry-over Pity, Wishlist, Spark Exchange & Audit History; triển khai **Đột Phá Tinh Hồn `1★–6★`** và **6 Bộ Cổ Ngữ (Runes)** + **Duyên Phận Sưu Tập**.
- **M3.2 (`apps/pokiwar-web`)**: Đài Triệu Hồi Đa Banner hiển thị rõ đồng hồ Pity (`42/75`), trạng thái Bảo Hiểm `100% Pet Độc Quyền`, bảng tỷ lệ minh bạch, lịch sử quay, Shop Spark và giao diện khảm/cường hóa 6 ô Cổ Ngữ.
- **Cổng nghiệm thu M3**: Unit test thống kê 100.000 lượt quay xác minh chính xác Soft/Hard Pity & Bảo hiểm 50/50 + Carry-over; E2E kiểm thử quay Banner, nhận Pet Độc Quyền, đột phá Sao & lắp đủ bộ 4 Cổ Ngữ thấy chỉ số thực chiến thay đổi đúng công thức.

### Milestone M4 — Hệ Số Chiến Tích, Ngọc/Ô Đặc Biệt, 18 Buff/Debuff, 6 Archetype Boss & Hệ Thống Leo Tháp Chiến Thuật
- **M4.1 (`crates/pokiwar-combat-core`)**: Bổ sung **Ngọc Đặc Biệt & Địa Hình Ô Cờ** (`BombGem`, `WildcardGem`, `FrozenTile`, `HazardTile`, `IllusionTile`, `BossTotem`), mở rộng đủ **18 Trạng thái Chiến thuật** (`ArmorBreak`, `GrievousWounds`, `Silence`, `Undying`, `DoomMark`, `FreezeStun`...) và hệ thống chuyển Pha Boss (`PhaseTrigger`).
- **M4.2 (`crates/pokiwar-progression` & `apps/game-runtime` — DB `0007`)**: Cài đặt **Hệ Số Chiến Tích (`Battle Merit`)**, **Uy Áp Cấp Boss**, **6 Archetype Boss** (*Máu Trâu, Sát Thần One-Hit, Bàn Cờ Ảo, Phản Giáp, Hút Linh Lực, Bá Vương Đa Pha*) và **Tháp Vô Tận 100+ tầng + 5 Tháp Ngũ Hành tuần** kèm Càn quét & Replay mẫu.
- **M4.3 (`apps/pokiwar-web`)**: Giao diện Tháp Thử Thách, biểu tượng trực quan từng luật tầng (*"Boss máu thấp · 0 hồi máu · One-Hit KO!"*), hiển thị Chiến Tích vs Ngưỡng Boss và diễn hoạt PixiJS cho Ô Băng / Bom / Ảo Ảnh / Chuyển Pha Boss.
- **Cổng nghiệm thu M4**: Test Rust phủ đủ 6 Archetype Boss & 6 loại tầng Tháp (xác nhận Boss One-Hit thực sự kết liễu nếu không có Khiên/Bất Khuất/Rút Nộ, và Boss Bàn Cờ Ảo tạo địa hình ảo ảnh đúng luật); E2E vượt tầng Tháp & xem Replay mẫu.

### Milestone M5 — Mạng Xã Hội Bạn Bè, Mượn Pet Trợ Chiến & Co-op Tổ Đội Đánh Boss Thời Gian Thực (2–3 Người)
- **M5.1 (`apps/game-runtime` — DB `0008`)**: API Bạn bè, tặng Điểm Tình Bạn, đăng ký Pet Trợ Chiến, và phòng **WebSocket Co-op Raid (`/ws/pokiwar/v1/coop`)** hỗ trợ mời bạn bè, kiểm tra Chiến Tích tổ đội, cơ chế Hợp Kích (`Party Chain Burst`), Đỡ Đòn Đồng Đội (`CoopGuard`), Ping ô bàn cờ và AI dự phòng khi rớt mạng.
- **M5.2 (`apps/pokiwar-web`)**: Sảnh Bạn Bè, Phòng Chờ Tổ Đội Co-op hiển thị vai trò & Chiến Tích 2–3 thành viên, Ping tương tác trực tiếp trên lưới 8×8, và màn tổng kết bảng đóng góp sát thương / khiên / phá bàn của từng thành viên.
- **Cổng nghiệm thu M5**: Kiểm thử tích hợp 2–3 client WebSocket cùng đánh 1 Boss Bá Vương Đa Pha (xác minh solo thất bại do cơ chế tổ đội, Co-op phối hợp phá khiên/giải ấn thắng lợi và cộng thưởng Điểm Tình Bạn + Chiến Tích).

### Milestone M6 — Pokiwar LiveOps Admin Control Tower Toàn Diện, Tân Thủ FTUE & Đóng Gói Chuẩn Production
- **M6.1 (`apps/admin-web` & `apps/platform-api`)**: Thay thế dashboard legacy bằng **Pokiwar LiveOps Dashboard**, mở các phân hệ `/admin/banners`, `/admin/pve-designer`, `/admin/economy`, `/admin/players` (gửi thư quà, kiểm toán Economy Ledger, xem Replay chống gian lận), và tích hợp **Balance Heatmap** trong `/admin/pokiwar`.
- **M6.2 (`apps/pokiwar-web`)**: Hoàn thiện luồng **Tân Thủ FTUE**, tối ưu bộ nhớ GPU/texture PixiJS, responsive trên nhiều kích thước màn hình, âm thanh SFX/BGM phân lớp theo pha trận & Bạo kích.
- **M6.3 (Pre-Production Qualification)**: Hoàn thiện bộ 5 khung thẻ SOP Luật 14 (`ui:card_frame_*`), kiểm định bảo mật, tải trọng WebSocket, `pnpm test:governance`, toàn bộ Rust/Web/E2E CI xanh 100% và sẵn sàng phát hành Stage-2 Production.
