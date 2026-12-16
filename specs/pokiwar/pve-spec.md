# Đặc Tả PvE, Thu Thập Pet, Nhiệm Vụ & World Boss (Pokiwar Phase 3–4 — `pve-spec.md`)

Trạng thái: **ĐÃ TRIỂN KHAI & NGHIỆM THU TRÊN `main` (WAVE 2 — 5 KHU VỰC / 30 ẢI / 35 PET / WORLD BOSS)**
Ngày cập nhật: 2026-12-16
Tài liệu nguồn dữ liệu thực thi: `packages/pokiwar-catalog/data/campaigns.json`, `packages/pokiwar-catalog/data/progression.json`, `crates/pokiwar-progression/src/{quests.rs,world_boss.rs}`

---

## 1. Nguyên Tắc Cốt Lõi Theo Pokiwar Bản Gốc

1. **Trong trận đấu (`pokiwar-combat-core`)**:
   - Mọi trận PvE đều sử dụng đúng luật bàn cờ 8×8 chuẩn Pokiwar và kết thúc thuần bằng `Knockout` hoặc `TurnLimit`.
   - **Không** có cơ chế ném Tinh cầu bắt Pet giữa trận khi HP địch thấp; không thay đổi điều kiện kết thúc trận của `pokiwar-combat-core`.
2. **Nhận Pet qua mốc thắng PvE (`required_wins`)**:
   - Mỗi ải PvE (**25 ải Pet + 5 ải Boss cuối khu vực = 30 ải**) có mục tiêu **số trận thắng tích lũy (`required_wins`)**.
   - Mỗi lần thắng ải đều nhận phần thưởng theo lượt (`per_win_rewards`).
   - Khi tổng số trận thắng tại ải đạt mốc `required_wins`, người chơi nhận thẳng `milestone_pet_id`. Nếu đã sở hữu Pet đó trong kho, hệ thống tự động quy đổi sang **Mảnh Pet** tương ứng theo bậc.
3. **Tinh cầu (Cấp 1, 2, 3) dùng ngoài trận**:
   - Tinh cầu rơi từ thưởng vượt ải, nhiệm vụ hoặc World Boss được mở tại màn hình **Kho / Triệu hồi ngoài trận** theo bảng xác suất phần nghìn nguyên (`u16`, tổng đúng `1000‰`).
   - Mở Tinh cầu trả về **Pet nguyên con**, **Mảnh Pet**, hoặc **nguyên liệu nuôi dưỡng** (Đá Ngũ Hành, Linh Thể, Hồn Hộ Vệ, Beri).

---

## 2. Bản Đồ 5 Khu Vực Hiện Hành (30 Ải = 5 × 6)

Mỗi khu vực gồm **5 ải Pet** đại diện đủ 5 hệ Ngũ Hành và **1 ải Boss `fixed_legendary` cuối khu vực**, nối nhau qua `unlock_after_stage_id` tạo đồ thị mở khóa tuyến tính không vòng lặp:

| Khu vực | ID | Thứ tự | Chủ đề & Bậc Pet | Số ải | Boss cuối khu vực (`fixed_legendary`) |
|---|---|---|---|---|---|
| **Khu vực 1: Đảo Ngũ Hành Khởi Nguyên** | `region_1` | 1 | 5 Pet Wave 1 bậc `basic` | 5 Pet + 1 Boss | `boss_r1_raijin` (Raijinken · Kim · bậc `s`, Lv 12) |
| **Khu vực 2: Thung Lũng Huyền Tinh** | `region_2` | 2 | 5 Pet Wave 1 bậc `s` | 5 Pet + 1 Boss | `boss_r2_hyorin` (Glacivern · Thủy · bậc `s`, Lv 22) |
| **Khu vực 3: Đỉnh Thần Vực Ngũ Hành** | `region_3` | 3 | 5 Pet Wave 1 bậc `mega` | 5 Pet + 1 Boss | `boss_r3_ignisrex` (Solarius · Hỏa · bậc `mega`, Lv 30) |
| **Khu vực 4: Thánh Địa Cổ Thụ** | `region_4` | 4 | 5 Pet Wave 2 bậc `s` | 5 Pet + 1 Boss | `boss_r2_sylvarion` (Sylvarion · Mộc · bậc `s`, Lv 27) |
| **Khu vực 5: Thâm Uyên Đăng Hồn** | `region_5` | 5 | 5 Pet Wave 2 bậc `mega` | 5 Pet + 1 Boss | `boss_r4_necrodraxx` (Necrodraxx · Thổ · bậc `mega`, Lv 30) |

### Quy ước `required_wins` & Phần thưởng mỗi trận (`per_win_rewards`)
- **Ải Pet Khu vực 1 (`r1_s1` → `r1_s5`)**: `required_wins = 3`, thưởng mỗi trận gồm `beri` (120–160), `exp` (45–65), `element_stones` (2–3 viên đúng hệ ải), `spirit_essence` (1–2), `capture_orbs.tier1` (1).
- **Boss Khu vực 1 (`r1_boss`)**: `required_wins = 5`, thưởng mỗi trận `beri = 240`, `exp = 100`, `element_stones = 4`, `spirit_essence = 3`, `guardian_soul = 1`, `capture_orbs.tier2 = 1`.
- **Ải Pet Khu vực 2 & 4**: `required_wins = 4`, thưởng `beri`, `exp`, `element_stones`, `spirit_essence`, `guardian_soul`, `capture_orbs.tier2`.
- **Boss Khu vực 2 & 4 (`r2_boss`, `r4_boss`)**: `required_wins = 5`, thưởng bậc S kèm `capture_orbs.tier2` & `tier3`.
- **Ải Pet & Boss Khu vực 3 & 5**: `required_wins = 5`, thưởng bậc Mega cao nhất kèm `guardian_soul` và `capture_orbs.tier3`.

### Nhiệm vụ & World Boss Raid (Tích hợp Phase 3–4)
- **16 Nhiệm vụ (`crates/pokiwar-progression/src/quests.rs`)**: Gồm các nhóm `daily` (reset 00:00 UTC), `weekly` và `achievement` theo dõi thắng PvE, mở Tinh cầu, trận PvP, tiến hóa và Raid Boss; nhận thưởng Beri, Linh Thể, Hồn Hộ Vệ và Tinh cầu C1/C2.
- **World Boss Raid (`crates/pokiwar-progression/src/world_boss.rs`)**: Boss thế giới `12,000 HP`, Lv 30, tối đa `20` lượt, `3` lượt tham gia/ngày, cho phép chốt sát thương sau tối thiểu 1 nước đi hợp lệ; **Giờ Vàng (`12:00–14:00` & `19:00–22:00` UTC)** nhân `1.5×` Beri & Linh Thể; kèm 3 mốc thưởng tích lũy (`2,500` / `7,500` / `15,000` sát thương) và Bảng xếp hạng trên PostgreSQL (`0003_pokiwar_world_boss.sql`).

---

## 3. Hệ Thống Nuôi Dưỡng, Tiến Hóa & Mảnh Pet

### 3.1. Cấp độ Pet (Lv 1 → Lv 30)
- Chi tiết từng cấp lưu trong `progression.json` (`levels[0..29]`):
  - `exp_to_next`: EXP cần để lên cấp kế tiếp (`0` ở Lv 30).
  - `beri_to_next`: Beri tiêu hao kèm theo (`0` ở Lv 30).
  - Cộng chỉ số theo **phần nghìn (`‰`)** số nguyên từ chỉ số gốc của Pet trong `pets.json`:
    - Mỗi cấp tăng thêm `+25‰` HP/ATK/DEF (`+725‰` tại Lv 30) và `+10‰` Speed (`+290‰` tại Lv 30).
    - Phép tính trong engine luôn dùng số nguyên: `effective_stat = base_stat + (base_stat * bonus_pm) / 1000`.

### 3.2. Tiến hóa Pet thường trong cùng một bậc

Pet khởi đầu và Pet thường nhận qua Tinh cầu đều thuộc dạng 1. Pet từ S trở lên có một ngoại hình cố định, khóa mảnh riêng và tuyệt kỹ riêng. Các Pet này không tham gia công thức tiến hóa.

Tiến hóa giữ nguyên dòng tiến hóa (`evolution_line`) và cấp độ hiện tại của Pet, nâng cấp `pet_id` theo `evolves_from` trong `pets.json`:

| Bước tiến hóa | Cấp tối thiểu | Đá Ngũ Hành (đúng hệ) | Linh Thể | Hồn Hộ Vệ | Mảnh Pet (dòng tiến hóa) | Beri |
|---|---|---|---|---|---|---|
| Dạng 1 → 2 | Lv 10 | 25 | 10 | 3 | 15 | 2,500 |
| Dạng 2 → 3 | Lv 20 | 60 | 30 | 12 | 35 | 10,000 |

### 3.3. Quy đổi Pet trùng → Mảnh Pet (`duplicate_shard_conversion`)
Khi nhận được Pet đã có sẵn (từ `milestone_pet_id` hoặc mở Tinh cầu):
- Bậc `basic` → **10 Mảnh Pet**
- Bậc `s` → **25 Mảnh Pet**
- Bậc `mega` → **60 Mảnh Pet**

---

## 4. Bảng Xác Suất Mở Tinh Cầu Ngoài Trận (`1000‰`)

Toàn bộ trọng số sử dụng số nguyên dương (`weight_pm`, tổng mỗi cấp bắt buộc đúng **`1000`**):

### 4.1. Tinh Cầu Cấp 1 — Sơ Cấp (`orb_tier_1`, phí mở `100 Beri`)
- `60‰`: Pet ngẫu nhiên bậc `basic` (×1)
- `240‰`: Mảnh Pet bậc `basic` (×3)
- `420‰`: Đá Ngũ Hành ngẫu nhiên (×3)
- `180‰`: Linh Thể (×2)
- `100‰`: Beri (×300)

### 4.2. Tinh Cầu Cấp 2 — Trung Cấp (`orb_tier_2`, phí mở `350 Beri`)
- `50‰`: Pet ngẫu nhiên bậc `s` (×1)
- `110‰`: Pet ngẫu nhiên bậc `basic` (×1)
- `220‰`: Mảnh Pet bậc `s` (×4)
- `300‰`: Đá Ngũ Hành ngẫu nhiên (×6)
- `200‰`: Linh Thể (×4)
- `120‰`: Hồn Hộ Vệ (×1)

### 4.3. Tinh Cầu Cấp 3 — Cao Cấp (`orb_tier_3`, phí mở `800 Beri`)
- `40‰`: Pet ngẫu nhiên bậc `mega` (×1)
- `140‰`: Pet ngẫu nhiên bậc `s` (×1)
- `220‰`: Mảnh Pet bậc `mega` (×5)
- `200‰`: Mảnh Pet bậc `s` (×6)
- `220‰`: Hồn Hộ Vệ (×2)
- `180‰`: Linh Thể (×8)
