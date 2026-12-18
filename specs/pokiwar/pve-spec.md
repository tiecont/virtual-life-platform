# Đặc Tả PvE, Thu Thập Pet, Nhiệm Vụ & World Boss (Pokiwar SOP v3.4 — `pve-spec.md`)

Trạng thái: **ĐÃ CHUẨN HÓA THEO SOP v3.4 (11 BẬC `D` → `ancient` × 3 DẠNG · 64 DÒNG = 192 PET · 5 KHU VỰC / 30 ẢI / WORLD BOSS)**  
Ngày cập nhật: 2026-12-18  
Tài liệu nguồn dữ liệu thực thi: `packages/pokiwar-catalog/data/campaigns.json`, `packages/pokiwar-catalog/data/progression.json`, `crates/pokiwar-progression/src/{quests.rs,world_boss.rs}`

---

## 1. Nguyên Tắc Cốt Lõi Theo Pokiwar Bản Gốc & Kiến Trúc SOP v3.4

1. **Trong trận đấu (`pokiwar-combat-core`)**:
   - Mọi trận PvE đều sử dụng đúng luật bàn cờ 8×8 chuẩn Pokiwar và kết thúc thuần bằng `Knockout` hoặc `TurnLimit`.
   - **Không** có cơ chế ném Tinh cầu bắt Pet giữa trận khi HP địch thấp; không thay đổi điều kiện kết thúc trận của `pokiwar-combat-core`.
2. **Thống nhất 11 Bậc (`D` → `ancient`) × 3 Dạng Tiến Hóa (`form: 1 | 2 | 3`)**:
   - Thang bậc duy nhất: `PET_RANKS = ['D', 'C', 'B', 'A', 'S', 'legendary', 'mega', 'mega_s', 'galaxy', 'titan', 'ancient']`.
   - **Tất cả Pet thuộc cả 11 bậc (kể cả Boss Khu Vực và nhóm S+)** đều thuộc dòng tiến hóa 3 dạng (`progression_type: "evolvable"`, `0` dòng đơn dạng `fixed_legendary`), dùng chung **1 bậc (`rank`) duy nhất** và **1 cấp độ chung (`Lv 1..30`)**.
   - **Cổng Ultimate**: Nhóm **Sub-S (`D`, `C`, `B`, `A`)** không có Ultimate ở cả 3 dạng (`Passive + Basic + Elemental + Auto-Rage`); nhóm **S+ (`S` → `ancient`)** mở khóa thẻ Ultimate độc quyền ở cả 3 dạng (`Form 1 < Form 2 < Form 3` và `S < legendary < mega < mega_s < galaxy < titan < ancient`).
3. **Nhận Pet Dạng 1 qua mốc thắng PvE (`required_wins`)**:
   - Mỗi ải PvE (**25 ải Pet + 5 ải Boss cuối khu vực = 30 ải**) có mục tiêu **số trận thắng tích lũy (`required_wins`)**.
   - Mỗi lần thắng ải đều nhận phần thưởng theo lượt (`per_win_rewards`).
   - Khi tổng số trận thắng tại ải đạt mốc `required_wins`, người chơi luôn nhận **`milestone_pet_id` ở Dạng 1 (`form === 1`)** của dòng Pet tương ứng (kể cả 5 ải Boss Khu Vực!) để tự nuôi lên cấp và tiến hóa qua `Lv 10` (Dạng 2) → `Lv 20` (Dạng 3). Nếu đã sở hữu dòng Pet đó trong kho, hệ thống tự động quy đổi sang **Mảnh Pet** tương ứng theo `rank` (Bảng 3.3).
4. **Tinh cầu (Cấp 1, 2, 3) dùng ngoài trận**:
   - Tinh cầu rơi từ thưởng vượt ải, nhiệm vụ hoặc World Boss được mở tại màn hình **Kho / Triệu hồi ngoài trận** theo bảng xác suất phần nghìn nguyên (`u16`, tổng đúng `1000‰`, khóa theo `pet_rank`).
   - Mở Tinh cầu trả về **Pet Dạng 1 (`form: 1`)**, **Mảnh Pet**, hoặc **nguyên liệu nuôi dưỡng** (Đá Ngũ Hành, Linh Thể, Hồn Hộ Vệ, Beri).

---

## 2. Bản Đồ 5 Khu Vực Hiện Hành (30 Ải = 5 × 6)

Mỗi khu vực gồm **5 ải Pet** đại diện đủ 5 hệ Ngũ Hành và **1 ải Boss cuối khu vực** (kẻ địch ra trận ở **Dạng 3** để phô diễn đỉnh cao hình thái, còn phần thưởng `milestone_pet_id` trao **Dạng 1** của đúng dòng Boss đó), nối nhau qua `unlock_after_stage_id` tạo đồ thị mở khóa tuyến tính không vòng lặp:

| Khu vực | ID | Thứ tự | Khuyến nghị (`recommended_rank` / `form`) | Số ải | Boss cuối khu vực (`enemy_pet_id` D3 → `milestone_pet_id` D1) |
|---|---|---|---|---|---|
| **Khu vực 1: Đảo Ngũ Hành Khởi Nguyên** | `region_1` | 1 | `D` / Dạng `1` | 5 Pet + 1 Boss | `boss_r1_raijin` (Raijinken · Kim · Hạng `A`, D3) → trao `metal_raijin_01` (D1) |
| **Khu vực 2: Thung Lũng Huyền Tinh** | `region_2` | 2 | `C` / Dạng `2` | 5 Pet + 1 Boss | `boss_r2_hyorin` (Glacivern · Thủy · Hạng `A`, D3) → trao `water_glacivern_01` (D1) |
| **Khu vực 3: Đỉnh Thần Vực Ngũ Hành** | `region_3` | 3 | `B` / Dạng `2` | 5 Pet + 1 Boss | `boss_r3_ignisrex` (Solarius · Hỏa · Hạng `B`, D3) → trao `fire_solarius_01` (D1) |
| **Khu vực 4: Thánh Địa Cổ Thụ** | `region_4` | 4 | `A` / Dạng `3` | 5 Pet + 1 Boss | `boss_r2_sylvarion` (Sylvarion · Mộc · Hạng `A`, D3) → trao `wood_sylvarion_01` (D1) |
| **Khu vực 5: Thâm Uyên Đăng Hồn** | `region_5` | 5 | `S` / Dạng `3` | 5 Pet + 1 Boss | `boss_r4_necrodraxx` (Necrodraxx · Thổ · Hạng `A`, D3) → trao `earth_necrodraxx_01` (D1) |

### Quy ước `required_wins` & Phần thưởng mỗi trận (`per_win_rewards`)
- **Ải Pet Khu vực 1 (`r1_s1` → `r1_s5`)**: `required_wins = 3`, thưởng mỗi trận gồm `beri` (120–160), `exp` (45–65), `element_stones` (2–3 viên đúng hệ ải), `spirit_essence` (1–2), `capture_orbs.tier1` (1).
- **Boss Khu vực 1 (`r1_boss`)**: `required_wins = 5`, thưởng mỗi trận `beri = 240`, `exp = 100`, `element_stones = 4`, `spirit_essence = 3`, `guardian_soul = 1`, `capture_orbs.tier2 = 1`.
- **Ải Pet Khu vực 2 & 4**: `required_wins = 4`, thưởng `beri`, `exp`, `element_stones`, `spirit_essence`, `guardian_soul`, `capture_orbs.tier2`.
- **Boss Khu vực 2 & 4 (`r2_boss`, `r4_boss`)**: `required_wins = 5`, thưởng kèm `capture_orbs.tier2` & `tier3`.
- **Ải Pet & Boss Khu vực 3 & 5**: `required_wins = 5`, thưởng cao nhất kèm `guardian_soul` và `capture_orbs.tier3`.

### Nhiệm vụ & World Boss Raid (Tích hợp Phase 3–4)
- **16 Nhiệm vụ (`crates/pokiwar-progression/src/quests.rs`)**: Gồm các nhóm `daily` (reset 00:00 UTC), `weekly` và `achievement` theo dõi thắng PvE, mở Tinh cầu, trận PvP, tiến hóa và Raid Boss; nhận thưởng Beri, Linh Thể, Hồn Hộ Vệ và Tinh cầu C1/C2.
- **World Boss Raid (`crates/pokiwar-progression/src/world_boss.rs`)**: Boss thế giới `12,000 HP`, Lv 30, tối đa `20` lượt, `3` lượt tham gia/ngày, cho phép chốt sát thương sau tối thiểu 1 nước đi hợp lệ; **Giờ Vàng (`12:00–14:00` & `19:00–22:00` UTC)** nhân `1.5×` Beri & Linh Thể; kèm 3 mốc thưởng tích lũy (`2,500` / `7,500` / `15,000` sát thương) và Bảng xếp hạng trên PostgreSQL (`0003_pokiwar_world_boss.sql`).

---

## 3. Hệ Thống Nuôi Dưỡng, Tiến Hóa 3 Dạng Toàn Hệ Thống & Mảnh Pet

### 3.1. Một Cấp Độ Chung Xuyên Suốt 3 Dạng (`Lv 1 → Lv 30`)
- Chi tiết từng cấp lưu trong `progression.json` (`levels[0..29]`):
  - `exp_to_next`: EXP cần để lên cấp kế tiếp (`0` ở Lv 30).
  - `beri_to_next`: Beri tiêu hao kèm theo (`0` ở Lv 30).
  - Cộng chỉ số theo **phần nghìn (`‰`)** số nguyên từ chỉ số gốc của Pet trong `pets.json`:
    - Mỗi cấp tăng thêm `+25‰` HP/ATK/DEF (`+725‰` tại Lv 30) và `+10‰` Speed (`+290‰` tại Lv 30).
    - Phép tính trong engine luôn dùng số nguyên: `effective_stat = base_stat + (base_stat * bonus_pm) / 1000`.

### 3.2. Tiến hóa 3 dạng cho TẤT CẢ 11 Bậc (`D` → `ancient`)

Mọi Pet mới thu thập (từ khởi đầu, `milestone_pet_id` PvE hay mở Tinh cầu) đều ở **Dạng 1 (`form: 1`)** và tiến hóa trong **cùng một `rank`** duy nhất:
- Tiến hóa giữ nguyên `evolution_line`, `rank`, **Cấp độ hiện tại, EXP, cấp Sao và Cổ Ngữ**, nâng cấp `pet_id` theo chuỗi `evolves_from` trong `pets.json`.
- Chi phí nền theo bước tiến hóa được nhân với hệ số bậc `rank_evolution_cost_pm` (làm tròn xuống số nguyên) để **Sub-S (`D/C/B/A`) có chi phí nuôi rẻ và dễ tiếp cận**, trong khi **S+ (`S → ancient`) tăng dần tương xứng tầm vóc**:

| Bước tiến hóa | Cấp tối thiểu (`min_pet_level`) | Đá Ngũ Hành nền | Linh Thể nền | Hồn Hộ Vệ nền | Mảnh Pet nền | Beri nền |
|---|---|---|---|---|---|---|
| Dạng 1 → 2 (`from_form: 1, to_form: 2`) | **Lv 10** | 25 | 10 | 3 | 15 | 2,500 |
| Dạng 2 → 3 (`from_form: 2, to_form: 3`) | **Lv 20** | 60 | 30 | 12 | 35 | 10,000 |

### 3.3. Kim Tự Tháp Kinh Tế, Cân Bằng & Cảm Giác 11 Bậc (`rank_evolution_cost_pm` & `duplicate_shard_conversion`)

| Bậc (`rank`) | Hệ số phí tiến hóa (`rank_evolution_cost_pm`) | Quy đổi Pet trùng → Mảnh (`duplicate_shard_conversion`) | Ultimate (3 dạng) | Khung UI & Cảm giác chiến đấu (`RANK_VISUAL_TIERS`) |
|---|---|---|---|---|
| `D` | `600‰` (`0.60×` — rất rẻ) | `8` Mảnh | Không | Matte Slate Stone · VFX/Shake nhẹ `0.25×` · không tối nền |
| `C` | `800‰` (`0.80×`) | `10` Mảnh | Không | Tempered Bronze · VFX/Shake `0.35×` · không tối nền |
| `B` | `1000‰` (`1.00×` chuẩn) | `12` Mảnh | Không | Brushed Cobalt Steel · VFX/Shake `0.50×` · không tối nền |
| `A` | `1250‰` (`1.25×`) | `15` Mảnh | Không | Royal Amethyst Crest · VFX/Shake `0.65×` · cấm sky-dome |
| `S` | `1600‰` (`1.60×`) | `25` Mảnh | Có (`Mana 40 / CD 3 / 4–6 ô`) | **Gold Crest** · ấn tiêu điểm `focal` (không chiếm bầu trời) |
| `legendary` | `2000‰` (`2.00×`) | `35` Mảnh | Có (`Mana 44 / CD 3 / 6–8 ô`) | **Mythic Amber** · `horizon` |
| `mega` | `2500‰` (`2.50×`) | `45` Mảnh | Có (`Mana 48 / CD 3 / 8–10 ô`) | **Platinum Blade** · `field` |
| `mega_s` | `3000‰` (`3.00×`) | `55` Mảnh | Có (`Mana 52 / CD 3 / 10–12 ô`) | **Astral Silk** · `dome` |
| `galaxy` | `3800‰` (`3.80×`) | `70` Mảnh | Có (`Mana 56 / CD 4 / 12–14 ô`) | **Cosmic Nebula** · `cosmic` |
| `titan` | `4600‰` (`4.60×`) | `85` Mảnh | Có (`Mana 60 / CD 4 / 14–15 ô`) | **Reactor Titan** · `seismic` |
| `ancient` | `5500‰` (`5.50×`) | `100` Mảnh | Có (`Mana 65 / CD 4 / 16 ô`) | **Sacred Ancient Mandala** · `sacred` (nhật thực Mandala toàn màn hình) |

---

## 4. Bảng Xác Suất Mở Tinh Cầu Ngoài Trận (`1000‰` — Theo `pet_rank`)

Toàn bộ trọng số sử dụng số nguyên dương (`weight_pm`, tổng mỗi cấp bắt buộc đúng **`1000`**), dùng trường `pet_rank: PetRank | null` (thay cho `pet_tier` cũ). Mọi lượt rơi Pet nguyên con đều trả về **Dạng 1 (`form: 1`)** thuộc đúng `pet_rank` đã trúng:

- **Tinh Cầu Cấp 1 — Sơ Cấp (`orb_tier_1`, phí mở `100 Beri`)**: Phân bổ cho nhóm khởi đầu (`pet_rank: "D"` & `"C"` nguyên con Dạng 1 / Mảnh `D`–`C`) cùng Đá Ngũ Hành, Linh Thể và Beri (tổng `1000‰`).
- **Tinh Cầu Cấp 2 — Trung Cấp (`orb_tier_2`, phí mở `350 Beri`)**: Phân bổ cho nhóm chủ lực PvE (`pet_rank: "B"` & `"A"` nguyên con Dạng 1 / Mảnh `B`–`A`) cùng Đá Ngũ Hành, Linh Thể và Hồn Hộ Vệ (tổng `1000‰`).
- **Tinh Cầu Cấp 3 — Cao Cấp (`orb_tier_3`, phí mở `800 Beri`)**: Mở khóa cơ hội triệu hồi nhóm tinh anh & S+ (`pet_rank: "S"` và `"A"` nguyên con Dạng 1 / Mảnh `S`–`A`, mở rộng thêm `legendary+` qua Banner Sự Kiện) cùng Hồn Hộ Vệ và Linh Thể (tổng `1000‰`).

*(Bảng trọng số chi tiết từng mục nằm trong `packages/pokiwar-catalog/data/progression.json` và được xác thực tổng đúng `1000‰` bởi `packages/pokiwar-catalog/src/validator.ts`.)*
