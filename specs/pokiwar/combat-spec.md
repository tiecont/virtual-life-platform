# Đặc Tả Lõi Chiến Đấu Pokiwar (`combat-spec.md`)

Trạng thái: **ĐÃ TRIỂN KHAI & CHUẨN HÓA THEO SOP v3.4 (11 BẬC `D` → `ancient` × 3 DẠNG TIẾN HÓA)**  
Phiên bản đặc tả: `1.4.0-sop-v3.4`  
Áp dụng cho: `crates/pokiwar-combat-core` (Rust native & `wasm32-unknown-unknown`)

Tài liệu này định nghĩa toàn bộ luật chơi, toán học số nguyên, trạng thái bàn cờ 8×8, hệ Ngũ Hành, công thức sát thương, thứ tự kích hoạt Thẻ Bài và điều kiện thắng/thua của lõi mô phỏng thuần (`pokiwar-combat-core`).

---

## 1. Bất biến lõi (Core Determinism & Integer Math Invariants)

1. **Headless & Zero-UI**: `pokiwar-combat-core` tuyệt đối không chứa code đồ họa, âm thanh, timer thời gian thực (`std::time`), I/O, mạng hay biến toàn cục có trạng thái.
2. **All-Integer Permille Math**: Mọi hệ số nhân, tỉ lệ giảm sát thương, phần trăm hồi phục đều dùng số nguyên **phần nghìn (permille, ký hiệu `‰`)**, với `1000 = 1.00×`. Phép chia luôn là **chia nguyên làm tròn xuống (integer floor division)** trên `u64`/`i64` trước khi ép về `u32`. Không dùng số thực (`f32`/`f64`) trong bất kỳ phép tính trạng thái hoặc kết quả nào để đảm bảo `x86_64` và `wasm32-unknown-unknown` cho ra kết quả khớp từng bit.
3. **Seeded PRNG (`SplitMix64`)**: Toàn bộ ngẫu nhiên (sinh bàn cờ, thả ngọc mới khi cascade, xáo bài deadlock) dùng một bộ `SplitMix64` có trạng thái `rng_state: u64` nằm ngay trong `MatchState`.
   - Bước nhảy: `z = rng_state.wrapping_add(0x9E37_79B9_7F4A_7C15)`; `rng_state = z`; trộn bit chuẩn SplitMix64 (`z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9)`, `z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB)`, `z ^ (z >> 31)`).
   - Chọn ngọc từ `[0..5)`: dùng phép nhân chia nguyên chuẩn `(value >> 32) * 5 >> 32` (hoặc Lemire's fast range trên `u64`) để tránh modulo bias.
4. **Pure Reducer Contract**:
   ```rust
   pub fn apply_action(
       state: &MatchState,
       config: &CombatConfig,
       action: CombatAction,
   ) -> Result<TurnResolution, CombatError>
   ```
   - `TurnResolution` trả về `{ next_state: MatchState, events: Vec<BattleEventEnvelope>, state_hash: u64 }`.
   - `state_hash` là mã băm tất định (FNV-1a 64-bit trên JSON compact của `MatchState` theo thứ tự trường khai báo, không có map) dùng để đối chiếu client WASM vs server Authoritative ở GĐ4.

---

## 2. Hệ Ngũ Hành (5 Elements) & Ma trận khắc chế

### 2.1. Danh sách 5 hệ (`Element`)
```rust
#[repr(u8)]
pub enum Element {
    Metal = 0, // Kim
    Wood  = 1, // Mộc
    Water = 2, // Thủy
    Fire  = 3, // Hỏa
    Earth = 4, // Thổ
}
```

### 2.2. Chu trình tương khắc
Chu trình khắc chế 1 chiều khép kín:
$$\text{Kim (Metal)} > \text{Mộc (Wood)} > \text{Thổ (Earth)} > \text{Thủy (Water)} > \text{Hỏa (Fire)} > \text{Kim (Metal)}$$

Bảng đối chiếu quan hệ (`ElementRelation`) giữa hệ đòn đánh (`attacker_el`) và hệ mục tiêu (`defender_el`):

| Hệ công \ Hệ thủ | `Metal` (Kim) | `Wood` (Mộc) | `Water` (Thủy) | `Fire` (Hỏa) | `Earth` (Thổ) |
|---|---|---|---|---|---|
| `Metal` (Kim) | `Neutral` (`1000‰`) | `Advantage` (`1250‰`) | `Neutral` (`1000‰`) | `Disadvantage` (`800‰`) | `Neutral` (`1000‰`) |
| `Wood` (Mộc) | `Disadvantage` (`800‰`) | `Neutral` (`1000‰`) | `Neutral` (`1000‰`) | `Neutral` (`1000‰`) | `Advantage` (`1250‰`) |
| `Water` (Thủy) | `Neutral` (`1000‰`) | `Neutral` (`1000‰`) | `Neutral` (`1000‰`) | `Advantage` (`1250‰`) | `Disadvantage` (`800‰`) |
| `Fire` (Hỏa) | `Advantage` (`1250‰`) | `Neutral` (`1000‰`) | `Disadvantage` (`800‰`) | `Neutral` (`1000‰`) | `Neutral` (`1000‰`) |
| `Earth` (Thổ) | `Neutral` (`1000‰`) | `Disadvantage` (`800‰`) | `Advantage` (`1250‰`) | `Neutral` (`1000‰`) | `Neutral` (`1000‰`) |

- Các hệ số `advantage_mult_pm = 1250`, `neutral_mult_pm = 1000`, `disadvantage_mult_pm = 800` được cấu hình trong `CombatConfig` để dễ tinh chỉnh cân bằng ở GĐ2.
- *Chu trình tương sinh* (`Kim → Thủy → Mộc → Hỏa → Thổ → Kim`) được giữ lại cho cơ chế cộng hưởng/đá tiến hóa/đội hình ở GĐ2–3, chưa kích hoạt trong trận đấu 1v1 của GĐ1.

---

## 3. Bàn cờ 8×8 & 5 loại Ngọc tài nguyên (`GemKind`)

### 3.1. Hệ tọa độ bàn cờ
- Kích thước cố định: `BOARD_SIDE = 8`, `BOARD_CELLS = 64`.
- Quy ước chỉ số: `row` từ `0` (trên cùng) đến `7` (dưới cùng); `col` từ `0` (trái cùng) đến `7` (phải cùng).
- Chỉ số ô phẳng: `cell = row * 8 + col` (`0..64`), ngược lại `row = cell / 8`, `col = cell % 8`.

### 3.2. Năm loại ngọc (`GemKind`) & Giá trị mỗi viên
```rust
#[repr(u8)]
pub enum GemKind {
    Sword     = 0, // Kiếm: sát thương vật lý (không áp dụng khắc chế Ngũ Hành)
    Shield    = 1, // Khiên: cộng giáp hấp thụ sát thương
    Mana      = 2, // Mana: tích lũy năng lượng kích hoạt Thẻ Bài
    Rage      = 3, // Tích Nộ để tự phát đòn khi đầy thanh
    Elemental = 4, // Ngũ Hành: mang hệ của Pet đang hành động -> cộng Elemental Charge + gây sát thương hệ
}
```

Giá trị cơ bản trên **1 viên ngọc** khi ăn (giả sử cụm 3 viên là `3 × base`, áp dụng hệ số hình dạng và cascade cho sát thương, hệ số hình dạng riêng cho Khiên):

| Loại Ngọc | Tác dụng chính | Giá trị cơ bản / 1 viên (mặc định trong `CombatConfig`) |
|---|---|---|
| `Sword` (Kiếm) | Gây sát thương vật lý lên đối thủ | `sword_atk_pm = 400‰` của `effective_atk` mỗi viên (tức 3 viên = `1.20 × atk` sát thương gốc, `Neutral`) |
| `Shield` (Khiên) | Cộng Khiên (`shield`) cho bản thân (chặn tối đa `max_shield`) | `shield_per_gem = 18` điểm Khiên mỗi viên (3 viên = `+54` Khiên) |
| `Mana` (Mana) | Cộng Mana cho bản thân (chặn tối đa `max_mana`) | `mana_per_gem = 10` Mana mỗi viên (3 viên = `+30` Mana) |
| `Rage` (Nộ) | Cộng Nộ cho bản thân (chặn tối đa `max_rage`) | `rage_per_gem = 10` Nộ mỗi viên (3 viên = `+30` Nộ) |
| `Elemental` (Ngũ Hành) | Cộng `elemental_charge` VÀ gây sát thương theo **Ngũ Hành của Pet hành động** (áp dụng ma trận khắc chế) | `elemental_charge_per_gem = 10` điểm/viên + `elemental_atk_pm = 380‰` của `effective_atk` mỗi viên |

*Ghi chú*: Để cảm giác Pokiwar rõ rệt, mỗi viên `Sword` hoặc `Elemental` trong cụm ăn ngọc góp phần tạo nên một đợt đánh hoàn chỉnh của cụm/làn sóng thay vì bắn lắt nhắt từng viên một.

---

## 4. Khởi tạo bàn cờ, Hoán đổi & Nhận diện hình dạng (3 / 4 / 5 / L / T)

### 4.1. Khởi tạo bàn cờ đầu trận (`init_board`)
- Bốc ngẫu nhiên 64 ô từ `SplitMix64` sao cho:
  1. **Không có cụm ăn sẵn nào** (0 đường ngang/dọc $\ge 3$ cùng màu).
  2. **Có ít nhất 1 nước đi hợp lệ** (`find_legal_moves(board).is_empty() == false`).
- Thử tối đa `MAX_BOARD_GEN_ATTEMPTS = 64` lần. Nếu vẫn chưa đạt (xác suất cực thấp), dùng `fallback_board()` cố định đã kiểm chứng không match sẵn và có nước đi hợp lệ.

### 4.2. Hoán đổi hợp lệ (`CombatAction::Swap { actor, from, to }`)
Nước đi `Swap { actor, from, to }` chỉ hợp lệ khi thỏa đủ 4 điều kiện:
1. Trận đấu ở pha `MatchPhase::Playing` và đúng lượt của `actor`.
2. `from < 64 && to < 64`, hai ô kề nhau theo 4 hướng vuông góc (`|row(from) - row(to)| + |col(from) - col(to)| == 1`).
3. `board[from] != board[to]`.
4. Sau khi thử đổi chỗ `from` và `to`, trên bàn cờ tồn tại ít nhất 1 hàng hoặc cột có $\ge 3$ viên liên tiếp cùng `GemKind`.
- Nếu vi phạm bất kỳ điều kiện nào: trả về `TurnResolution` chứa đúng 1 sự kiện `SwapRejected { actor, from, to, reason }`, **không tiêu tốn lượt**, không thay đổi RNG/HP/tài nguyên.

### 4.3. Thuật toán gom cụm & phân loại hình dạng (`MatchCluster` & `MatchShape`)
Ở mỗi làn sóng (`wave = 1, 2, ...`):
1. Quét toàn bộ **đoạn chạy ngang** độ dài $\ge 3$ (`h_runs`) và **đoạn chạy dọc** độ dài $\ge 3$ (`v_runs`).
2. Đánh dấu tất cả các ô thuộc ít nhất 1 `h_run` hoặc `v_run`.
3. Gom các ô đã đánh dấu cùng `GemKind` kề nhau 4 hướng thành các **thành phần liên thông (`MatchCluster`)** (theo thứ tự duyệt từ trên xuống dưới, từ trái sang phải để thứ tự cụm luôn tất định).
4. Phân loại `MatchShape` cho từng cụm dựa trên cấu trúc hình học của cụm đó:

| `MatchShape` | Điều kiện hình học | `shape_mult_pm` | Thưởng Extra Turn | Bonus tài nguyên cụm |
|---|---|---|---|---|
| `Line3` | Đoạn dài nhất = 3, không có giao ngang-dọc | `1000‰ (1.00×)` | Không | `0` |
| `Line4` | Đoạn dài nhất = 4, không có giao ngang-dọc | `1500‰ (1.50×)` | **Có** | `+0` |
| `Line5` | Có ít nhất 1 đoạn chạy thẳng (ngang hoặc dọc) độ dài $\ge 5$ mà không kèm nhánh giao | `2000‰ (2.00×)` | **Có** | `+10 Mana`, `+10 Nộ` |
| `ShapeL` | Có cả đoạn ngang và đoạn dọc giao nhau tại **đầu mút** của cả hai đoạn (tạo góc vuông L, $\ge 5$ ô) | `1850‰ (1.85×)` | **Có** | `+8 Mana`, `+8 Nộ` |
| `ShapeT` | Có cả đoạn ngang và đoạn dọc giao nhau tại **điểm giữa** của ít nhất 1 đoạn (tạo chữ T hoặc dấu `+`, $\ge 5$ ô) | `2000‰ (2.00×)` | **Có** | `+10 Mana`, `+10 Nộ` |

*Quy tắc ưu tiên phân loại khi cụm phức tạp (VD: T hoặc + có 1 nhánh dài 5)*:
- Nếu vừa có giao cắt ngang-dọc vừa có nhánh dài $\ge 5$, chọn hệ số cao hơn (`max(2000, ...)` — `ShapeT` và `Line5` đều `2000‰`). Nếu giao nhau tại điểm giữa (hoặc nhiều hơn 1 ngã tư) $\rightarrow$ `ShapeT`; nếu giao tại góc $\rightarrow$ `ShapeL`; nếu không giao $\rightarrow$ phân theo độ dài thẳng (`Line5` nếu $\ge 5$, `Line4` nếu $= 4$, `Line3` nếu $= 3$).
- Các ô trong cụm được sắp theo chỉ số tăng dần. Dùng ô giữa (chỉ số vị trí `(len - 1) / 2` trong danh sách) làm `anchor_cell`.
- **Giới hạn Extra Turn liên tiếp**: `MAX_CONSECUTIVE_EXTRA_TURNS = 2`. Nghĩa là một người chơi có thể hành động tối đa `1 lượt gốc + 2 lượt thưởng = 3 lần hoán đổi liên tiếp` trong 1 chuỗi, tránh khóa bàn vô hạn trong PvP/PvE.

---

## 5. Đổ ngọc liên hoàn (Cascade) & Xáo bài (Deadlock Shuffle)

### 5.1. Trình tự 1 làn sóng (`wave`)
Khi có ít nhất 1 cụm khớp trên bàn cờ, mỗi làn sóng `wave = 1, 2, ...` chạy theo đúng thứ tự bất biến sau:
1. **Phát hiện cụm & tính combo**:
   - `combo_index = wave` (wave 1 là `combo_index = 1`).
   - Hệ số combo: `combo_mult_pm = (1000 + (wave - 1) * 150).min(2000)` (Wave 1: `1.00×`, Wave 2: `1.15×`, Wave 3: `1.30×`, ..., trần `2.00×`).
2. **Nổ ngọc (`MatchCleared`)**: Xóa các ô đã ăn khỏi bàn cờ (`board[cell] = None`).
3. **Tích lũy tài nguyên (`EnergyOrbsLaunched` → `ResourceUpdated`)**
   - Web phát phản ứng của Pet khi từng cụm bắt đầu tan ở `MatchCleared`, kể cả Kiếm và Hệ. Giữ sự kiện `EnergyOrbsLaunched` cho replay. HUD nhận số liệu từ `ResourceUpdated` và không đợi hạt bay.
   - Cộng dồn `Shield`, `Mana`, `Rage`, `ElementalCharge` (có áp dụng `shape_mult_pm` cho Shield theo tỉ lệ `1000 + (shape_mult_pm - 1000)/2`, và bonus Mana/Nộ của `Line5`/`ShapeL`/`ShapeT`), cập nhật vào `PetState` (chặn trần `max_*`).
4. **Thực thi đòn đánh từ ngọc công (`Sword` & `Elemental`)**:
   - Nếu làn sóng có tổng sát thương `Sword` hoặc `Elemental` $> 0$: gộp từng loại đòn theo wave, xử lý Kiếm trước và Ngũ Hành sau. Tính và cộng sát thương thô từng cụm với hệ số riêng, rồi giảm trừ theo Thủ/Khiên cho từng loại đòn. Mỗi đòn phát `PetActionStarted` rồi `DamageImpact`.
   - **Kiểm tra hạ gục tức thì**: Nếu `opponent.hp == 0` sau `DamageImpact`, phát `PetFainted` + `MatchEnded` và **DỪNG NGAY LẬP TỨC** (không chạy trọng lực/cascade dư thừa sau khi trận đã kết thúc).
5. **Trọng lực & Rơi ngọc mới (`GemsFell` + `GemsSpawned`)**:
   - Xử lý từng cột `col = 0..8`: dồn các viên còn lại xuống đáy (`row = 7` lên `0`), ghi nhận danh sách `{ from, to, gem }` vào `GemsFell`.
   - Các ô trống ở đỉnh cột được sinh ngọc mới từ `SplitMix64` theo thứ tự cột `0..8`, từ trên xuống dưới, ghi nhận `{ cell, gem, drop_rows }` vào `GemsSpawned` (với `drop_rows` là số ô viên ngọc rơi từ phía trên đỉnh bàn cờ xuống `cell`, bằng `row + 1`).
6. **Lặp lại**: Tăng `wave += 1`. Nếu `wave <= MAX_CASCADE_WAVES (20)` và bàn cờ còn cụm khớp mới $\rightarrow$ quay lại bước 1. Nếu sau wave 20 bàn vẫn còn match, đưa bàn về trạng thái ổn định bằng cùng quy trình xáo, với `reason: "cascade_limit"`.

### 5.2. Xử lý hết nước đi (`Deadlock Shuffle`)
- Ngay khi cascade kết thúc (không còn cụm khớp nào) và cả 2 Pet đều còn sống:
- Quét toàn bộ 112 cặp kề nhau (56 ngang + 56 dọc). Nếu không tìm thấy cặp nào tạo `try_swap == Some`:
  1. Xáo ngẫu nhiên toàn bộ 64 ô hiện tại bằng Fisher-Yates dùng `SplitMix64` (giữ nguyên hoặc sinh lại nếu cấu hình cho phép; mặc định giữ số lượng từng màu hiện tại rồi mới fallback nếu xáo `32` lần vẫn kẹt hoặc có match sẵn).
  2. Bảo đảm bàn cờ mới **không có match sẵn** và **có ít nhất 1 nước đi hợp lệ**.
  3. Phát sự kiện `BoardShuffled { cells, reason: Deadlock }`.

---

## 6. Chu kỳ lượt đi, Chỉ số Pet, Công thức sát thương & Buff/Debuff

### 6.1. Cấu trúc chỉ số Pet (`PetState`)
| Trường | Kiểu | Mô tả |
|---|---|---|
| `id` | `String` | Mã định danh Pet (VD: `"pyreclaw"`) |
| `element` | `Element` | Hệ Ngũ Hành (`Metal`, `Wood`, `Water`, `Fire`, `Earth`) |
| `max_hp`, `hp` | `u32` | Máu tối đa và máu hiện tại |
| `atk`, `def`, `speed` | `u32` | Công cơ bản, Thủ cơ bản, Tốc độ (xác định ai đi trước) |
| `shield`, `max_shield` | `u32` | Lớp giáp tạm thời hấp thụ sát thương trước HP |
| `mana`, `max_mana` | `u16` | Năng lượng dùng Thẻ Bài (mặc định `max_mana = 100`) |
| `rage`, `max_rage` | `u16` | Điểm Nộ dùng Thẻ Bài mạnh (mặc định `max_rage = 100`) |
| `elemental_charge`, `max_elemental_charge` | `u16` | Năng lượng Ngũ Hành tích từ ngọc Ngũ Hành (mặc định `100`) |
| `statuses` | `Vec<StatusInstance>` | Danh sách Buff/Debuff đang hiệu lực |
| `cards` | `[CardSlotState; 4]` | 4 Thẻ Bài mang vào trận + cooldown còn lại |

### 6.2. Thứ tự lượt & Luật hành động 4 lớp Pokiwar trong lượt
- **Lượt đầu tiên**: Pet có `speed` cao hơn đi trước; nếu bằng nhau, `Side::Player` đi trước (trừ khi cấu hình chỉ định `first_actor_override`).
- **Bù tài nguyên cho người đi sau (Second-Actor Compensation)**: Trong `CombatConfig`, các trường `second_actor_bonus_mana`, `second_actor_bonus_shield`, `second_actor_bonus_rage` (mặc định `0` ở fixture GĐ1; mặc định **`20 Mana`, `110 Khiên`, `20 Nộ`** ở catalog chuẩn 4 lớp) được cộng trực tiếp cho `first_actor.other()` ngay khi khởi tạo trận (chặn trần theo `max_*`).
- **Đầu lượt (`TurnStarted`)**: Giảm `cooldown` của thẻ bài đang hồi của `active_side` đi 1 (tối thiểu 0); áp dụng **Kỹ năng Bị động đầu lượt** (`TurnStartShield` / `TurnStartResource` kèm sự kiện `PassiveTriggered`); sau đó tick các trạng thái đầu lượt.
- **Chuẩn 4 lớp kỹ năng Pokiwar (`side_ultimate_cards` + `side_rage_skills` + `side_passives`) theo SOP v3.4 (11 Bậc × 3 Dạng):**
  1. **Đánh thường (`Swap`):** Ăn ngọc `Sword` / `Elemental` trên bàn 8×8.
  2. **Đánh Nộ tự động (`Auto-Rage`):** Áp dụng cho **tất cả 11 bậc (`D` → `ancient`) × cả 3 dạng (`form: 1, 2, 3`)**. Khi đầy thanh và hiệu ứng hợp lệ, engine phát `RageSkillTriggered`, trừ Nộ và thực hiện đòn riêng theo §7.3.
  3. **Bị động (`PassiveEffect`):** Nội tại gắn theo từng Pet (`TurnStartShield`, `TurnStartResource`, `ElementalMastery`, `DamageMitigation`, `LowHpFury`, `OnElementalHitStatus`...), phát `PassiveTriggered` khi kích hoạt.
  4. **Cổng Mở Khóa Thẻ Bài Ultimate (`UseCard { actor, slot_index }`):**
     - **Nhóm Sub-S (`D`, `C`, `B`, `A`) — cả 3 dạng `form: 1, 2, 3`:** **KHÔNG có Ultimate** (`ultimate_card_id: null`, `0` thẻ; gọi `UseCard` trả `UnknownCard`). Bộ kỹ năng chuẩn chỉ gồm `Passive + Basic + Elemental + Auto-Rage`.
     - **Nhóm S+ (`S`, `legendary`, `mega`, `mega_s`, `galaxy`, `titan`, `ancient`) — cả 3 dạng `form: 1, 2, 3`:** Mỗi dạng đều sở hữu **đúng 1 Thẻ Bài Ultimate độc quyền** tại `slot_index = 0` (`cost.rage = 0`, tiêu `Mana` / `ElementalCharge`), phát `CardCutInTriggered`, và tăng tiến sức mạnh theo cả `Form 1 < Form 2 < Form 3` lẫn 7 bậc S+ `S < legendary < mega < mega_s < galaxy < titan < ancient`.
     - *Tuyệt đối không đánh đồng Dạng 2/3 với Bậc `S`/`Mega`*: một Pet Hạng `A` Dạng 3 vẫn thuộc nhóm Sub-S (không có Ultimate); một Pet Hạng `S` Dạng 1 đã thuộc nhóm S+ (có Ultimate Dạng 1). *(Cấu hình cũ `side_loadouts` 4 thẻ và `phase1_fixture()` vẫn được giữ tương thích ngược cho fixture GĐ1, nhưng không được phép cấu hình đồng thời với `side_ultimate_cards`.)*
- **Trong lượt, người chơi có thể chọn**:
  1. `UseCard { actor, slot_index }`:
     - Kiểm tra thẻ tồn tại, `cooldown_remaining == 0`, đủ `mana` / `rage` / `elemental_charge`. Lệnh không hợp lệ trả lỗi và giữ nguyên trạng thái.
     - Trừ tài nguyên, đặt `cooldown_remaining = card.cooldown`, phát `CardCutInTriggered` và thực thi hiệu ứng thẻ.
     - Nếu `card.ends_turn == true`: kết thúc lượt và chuyển sang đối thủ; ngược lại giữ lượt để tiếp tục thao tác.
  2. `UseRageSkill { actor }` trả lỗi `AutomaticRage` trong trận catalog. Chỉ cấu hình cũ tắt `auto_rage` mới nhận lệnh này theo các bước sau.
     - Kiểm tra Pet có `rage_skill` (`NoRageSkill`), đủ `rage >= rage_cost` (`InsufficientResources`), và bàn cờ đáp ứng điều kiện hiệu ứng (`CardHasNoEffect`).
     - Trừ `rage`, phát `RageSkillTriggered` và thực thi hiệu ứng; kết thúc lượt nếu `ends_turn == true`.
  3. `Swap { from, to }`:
     - Thực hiện hoán đổi và toàn bộ chuỗi cascade.
     - Mỗi lượt tiêu hao chạy bước cuối lượt để giảm thời hạn buff. Nếu có cụm đủ điều kiện và streak chưa đạt `max_extra_turns_per_turn = 2`, tăng streak, phát `ExtraTurnGranted` và giữ phe cho lượt kế tiếp. Nếu không, đặt streak về 0 và chọn phe đối thủ. Phát `TurnEnded` trước khi mở lượt tiếp theo. Lượt thưởng cũng giảm cooldown, tick trạng thái và tính vào giới hạn tổng. Lượt cuối phát `TurnEnded` rồi `MatchEnded` mà không cấp lượt thưởng.

### 6.3. Công thức sát thương chuẩn (Integer Permille Pipeline)
Cho mỗi đòn đánh có `base_power: u32`, `attack_element: Option<Element>` (`None` nếu là `Sword` vật lý, `Some(actor.element)` nếu là `Elemental` hoặc thẻ hệ):

**Công/Thủ hiệu dụng** (nhân trên `u64`, chia nguyên xuống):

- `effective_atk = atk * (1000 + atk_up_pm) / 1000`. Dùng để tính sức mạnh gốc của ngọc Kiếm và Ngũ Hành.
- `effective_def = def * (1000 + def_up_pm) / 1000`. Dùng thay Thủ cơ bản ở bước 3.
- Thiếu buff tương ứng thì hệ số cộng bằng 0. Khi áp lại `AtkUp` hoặc `DefUp`, lấy riêng giá trị lớn hơn giữa cường độ cũ và mới, và giữa thời hạn còn lại và mới (`RefreshMax`). Không cộng cường độ của cùng trạng thái.

1. **Hệ số tổng hợp**:
   - `shape_mult = cluster.shape_mult_pm` (với Thẻ Bài: `1000‰`).
   - `combo_mult = wave.combo_mult_pm` (với Thẻ Bài: `1000‰`).
   - `element_mult = match attack_element { Some(el) => element_multiplier_pm(el, defender.element), None => 1000 }`.
2. **Sát thương thô (`raw_damage`)**:
   $$\text{raw} = \left\lfloor \frac{\left\lfloor \frac{\text{base\_power} \times \text{shape\_mult}}{1000} \right\rfloor \times \text{combo\_mult}}{1000} \right\rfloor \times \frac{\text{element\_mult}}{1000}$$
   *(mỗi phép chia đều làm tròn xuống ngay sau phép nhân tương ứng để tránh tràn `u64` và đồng bộ 100%)*.
3. **Giảm trừ theo Thủ (`def`)**:
   - Hằng số mặc định `DEF_SCALE = 10` (`def = 50` giảm `33.3%` sát thương, `def = 100` giảm `50%`).
   $$\text{after\_def} = \max\left(1, \left\lfloor \frac{\text{raw} \times 1000}{1000 + \text{effective_def} \times 10} \right\rfloor\right)$$
4. **Giảm trừ theo Buff `DamageReduction`**:
   - Cộng tổng `magnitude_pm` của các status `DamageReduction` trên người thủ, chặn trần tối đa `MAX_DMG_REDUCTION_PM = 750` (75%).
   $$\text{mitigated\_damage} = \max\left(1, \left\lfloor \frac{\text{after\_def} \times (1000 - \text{reduction\_pm})}{1000} \right\rfloor\right)$$
5. **Hấp thụ Khiên & trừ HP**:
   - `shield_absorbed = min(defender.shield, mitigated_damage)`
   - `defender.shield -= shield_absorbed`
   - `hp_damage = mitigated_damage - shield_absorbed`
   - `defender.hp = defender.hp.saturating_sub(hp_damage)`

### 6.4. Hệ thống Buff / Debuff (`StatusKind`)
| Trạng thái | Cách tính | Thời điểm giảm thời hạn |
|---|---|---|
| `Burn` | `max_hp * magnitude_pm / 1000`, trừ Khiên trước HP, bỏ qua Thủ và giảm sát thương | Sau tick đầu lượt chủ sở hữu |
| `Poison` | `max_hp * magnitude_pm / 1000`, trừ thẳng HP, bỏ qua Khiên, Thủ và giảm sát thương | Sau tick đầu lượt chủ sở hữu |
| `ShieldRegen` | `max_shield * magnitude_pm / 1000`, cộng Khiên đến trần | Sau tick đầu lượt chủ sở hữu |
| `AtkUp`, `DefUp` | Công/Thủ hiệu dụng theo §6.3 | Cuối lượt chủ sở hữu |
| `DamageReduction` | Giảm sát thương theo §6.3, chặn hiệu lực ở `750‰` | Cuối lượt chủ sở hữu |

Mỗi loại dùng `RefreshMax`. Tick đầu lượt theo thứ tự bảng, phát `StatusTicked` rồi `StatusExpired` nếu hết thời hạn. Nếu tick hạ gục Pet, kết thúc trận ngay. Tên loại trong JSON dùng `snake_case`.

---

## 7. Bộ dữ liệu chuẩn GĐ1 (Golden Vertical Slice: 2 Pet & 4 Thẻ Bài)

### 7.1. Hai Pet mẫu (tôn vinh đối xứng Ngũ Hành)
| Thuộc tính | Pet A — Người chơi (`pyreclaw` / **Hỏa Sư**) | Pet B — AI (`tidelume` / **Thủy Long**) |
|---|---|---|
| `id` | `pyreclaw` | `tidelume` |
| `name` | Hỏa Sư | Thủy Long |
| `element` | `Fire` (Hỏa) | `Water` (Thủy) |
| `max_hp` | `1200` | `1300` |
| `atk` | `64` | `58` |
| `def` | `32` | `40` |
| `speed` | `105` | `98` |
| `max_shield` | `400` | `450` |
| `max_mana` | `100` | `100` |
| `max_rage` | `100` | `100` |
| `max_elemental_charge` | `100` | `100` |

Thông số chung của fixture GĐ1: `max_turns_per_match = 60`, `max_extra_turns_per_turn = 2`, `def_scale = 10`, hệ số Ngũ Hành `1250 / 1000 / 800‰`. Các giá trị ngọc và hình dạng theo §3.2 và §4.3.

*Lý do thiết kế*: Thủy Long khắc Hỏa Sư (`1.25×` vs `0.80×` ở đòn hệ), nhưng Hỏa Sư có `atk` và `speed` cao hơn, đòn `Sword` đánh trung tính (`1.00×`) và có thể lật kèo nhờ 4 Thẻ Bài chiến thuật (tạo Khiên, hút Mana/Nộ, đổi màu ngọc tạo combo, nổ đếm ngọc trên bàn). Điều này giúp kiểm chứng cả khắc chế Ngũ Hành lẫn chiến thuật Thẻ Bài ngay ở GĐ1.

### 7.2. Bốn Thẻ Bài đại diện cho 4 cơ chế đặc trưng của Pokiwar

Cả 2 Pet trong GĐ1 dùng chung bộ 4 Thẻ Bài chuẩn này:

| Slot | `card_id` | Tên hiển thị | Chi phí (Mana / Nộ / Điện tích) | Cooldown | `ends_turn` | Cơ chế & Công thức chính xác |
|---|---|---|---|---|---|---|
| 0 | `crimson_nova` | **Bộc Phá Nguyên Tố** | `30 / 20 / 0` | `2 lượt` | **`true`** | Đếm số viên ngọc `Elemental` đang có trên bàn cờ 8×8 (`count`). Gây sát thương hệ của Pet: `base_power = 90 + count * 18` (hệ của Pet, hệ số hình dạng và combo đều `1000‰`). Nếu mục tiêu còn sống sau va chạm, áp `Burn(30‰, 2 lượt)`. |
| 1 | `aegis_ward` | **Hộ Thuẫn Linh Giáp** | `25 / 0 / 0` | `3 lượt` | **`false`** | Cấp trạng thái `DamageReduction(400‰ = 40%, 2 lượt)` cho bản thân VÀ cộng ngay `+120` Khiên (`shield`). Không mất lượt. |
| 2 | `siphon_fang` | **Hấp Tinh Đoạt Nộ** | `20 / 0 / 0` | `2 lượt` | **`false`** | Hút tối đa `25 Mana` và `25 Nộ` của đối thủ (`drained = min(25, target.res)`), chuyển `500‰` lượng hút được (`drained / 2`, làm tròn xuống) cho bản thân. Không mất lượt. |
| 3 | `prism_shift` | **Chuyển Hóa Ngũ Hành** | `30 / 0 / 0` | `2 lượt` | **`false`** | Biến toàn bộ ngọc `Shield` trên bàn cờ 8×8 thành ngọc `Elemental` (phát `BoardGemsTransformed`). Nếu tạo thành cụm ăn ngọc mới, **lập tức giải quyết cascade đầy đủ** (không tính vào streak extra turn). Nếu đối thủ chưa gục, người chơi vẫn giữ quyền `Swap` trong lượt! |

*Ghi chú về `prism_shift` nếu trên bàn không có viên `Shield` nào*: Lệnh trả lỗi và giữ nguyên tài nguyên, cooldown và bàn cờ.

### 7.3. Trận dùng catalog hiện hành (SOP v3.4 — 11 Bậc × 3 Dạng)

Web, PvE và mô phỏng bật `auto_rage`. Engine xét thanh Nộ của bên đang hành động sau toàn bộ chuỗi ngọc hoặc sau hiệu ứng thẻ. Đầu lượt, engine xét lại sau nội tại và trạng thái. Nếu trận còn tiếp tục, Nộ đã đầy và hiệu ứng hợp lệ, engine phát `RageSkillTriggered`, trừ Nộ rồi thực hiện hiệu ứng đã cấu hình. Mỗi lần xét chỉ kích hoạt một lần. Lượt thưởng và quyền giữ lượt do hành động ban đầu quyết định. AI và người chơi không gửi `UseRageSkill`. Cấu hình lịch sử thiếu `auto_rage` giữ hành vi cũ để đọc lại replay.

Nhóm Sub-S (`D`, `C`, `B`, `A`) không có thẻ Ultimate ở cả 3 dạng (`form: 1, 2, 3`). Mỗi Pet nhóm S+ (`S`, `legendary`, `mega`, `mega_s`, `galaxy`, `titan`, `ancient`) có một thẻ Ultimate riêng cho từng dạng `form: 1, 2, 3` tại ô `0`. Chỉ Ultimate dùng thẻ dọc có hình (không in chữ lên mặt thẻ). Nộ được báo trên thanh tài nguyên. Việc đếm ngọc, đổi ngọc, gây sát thương hay tạo khiên phụ thuộc vào hiệu ứng đã khai báo cho từng thẻ.

### 7.4. Kim Tự Tháp 11 Bậc (`D` → `ancient`): Cân Bằng Ultimate, UI Frame & Game-Feel

| Bậc (`rank`) | Ultimate (3 dạng) | Mana Ultimate | Cooldown | Ngân sách ngọc bàn cờ | Khung UI / Chân dung | VFX · Shake · Hitstop · Atmosphere (`BattleDirector`) |
|---|---|---|---|---|---|---|
| `D` | Không | — | — | — | Matte Slate Stone | `0.72×` · `0.25×` · `40ms` · `none` (`dim 0`, cấm sky-dome) |
| `C` | Không | — | — | — | Tempered Bronze | `0.80×` · `0.35×` · `48ms` · `none` (`dim 0`, cấm sky-dome) |
| `B` | Không | — | — | — | Brushed Cobalt Steel | `0.88×` · `0.50×` · `56ms` · `none` (`dim 0`, cấm sky-dome) |
| `A` | Không | — | — | — | Royal Amethyst Crest | `0.96×` · `0.65×` · `66ms` · `none` (`dim 0.08`, cấm sky-dome) |
| `S` | Có (`F1 < F2 < F3`) | `40` | `3 lượt` | `4–6` ô | **Gold Crest** | `1.05×` · `0.82×` · `80ms` · `focal` (`dim 0.28`, ấn tiêu điểm, không chiếm bầu trời) |
| `legendary` | Có (`F1 < F2 < F3`) | `44` | `3 lượt` | `6–8` ô | **Mythic Amber** | `1.12×` · `0.94×` · `92ms` · `horizon` (`dim 0.40`, ánh chân trời huyền thoại) |
| `mega` | Có (`F1 < F2 < F3`) | `48` | `3 lượt` | `8–10` ô | **Platinum Blade** | `1.18×` · `1.05×` · `102ms` · `field` (`dim 0.50`, trường năng lượng bạch kim) |
| `mega_s` | Có (`F1 < F2 < F3`) | `52` | `3 lượt` | `10–12` ô | **Astral Silk** | `1.24×` · `1.15×` · `112ms` · `dome` (`dim 0.58`, mái vòm tinh quang) |
| `galaxy` | Có (`F1 < F2 < F3`) | `56` | `4 lượt` | `12–14` ô | **Cosmic Nebula** | `1.32×` · `1.26×` · `122ms` · `cosmic` (`dim 0.68`, tinh vân vũ trụ) |
| `titan` | Có (`F1 < F2 < F3`) | `60` | `4 lượt` | `14–15` ô | **Reactor Titan** | `1.38×` · `1.38×` · `132ms` · `seismic` (`dim 0.74`, địa chấn lò phản ứng) |
| `ancient` | Có (`F1 < F2 < F3`) | `65` | `4 lượt` | `16` ô | **Sacred Ancient Mandala** | `1.46×` · `1.50×` · `145ms` · `sacred` (`dim 0.82`, nhật thực Mandala toàn màn hình) |

- **Bất biến cân bằng nội tuyến:** Trong cùng một `evolution_line`, mọi chỉ số gốc và tác động kỹ năng phải tăng nghiêm ngặt `Form 1 < Form 2 < Form 3`, và dải chỉ số tăng nghiêm ngặt theo thứ tự `D < C < B < A < S < legendary < mega < mega_s < galaxy < titan < ancient`.

---

## 8. Điều kiện Thắng/Thua & AI đối thủ cho GĐ1

### 8.1. Điều kiện kết thúc trận (`MatchEnded`)
1. **Hạ gục (`Knockout`)**: Ngay sau bất kỳ đòn đánh/tick nào khiến `side.hp == 0`, bên còn lại thắng ngay lập tức.
2. **Hết lượt tối đa (`TurnLimit`)**: Nếu tổng số lượt đạt `max_turns_per_match` (GĐ1: `60`), bên có tỉ lệ máu còn lại cao hơn (`hp * opponent.max_hp > opponent.hp * self.max_hp`) thắng; nếu bằng nhau, `Draw`.

### 8.2. AI đối thủ tất định (`choose_ai_action`)
Hàm `choose_ai_action(state: &MatchState, config: &CombatConfig) -> CombatAction` nằm trong `pokiwar-combat-core`, **chỉ đọc thông tin công khai** (không nhìn trước kết quả PRNG của các viên ngọc sắp rơi), cho kết quả tất định 100%:
1. **Dùng Thẻ Bài trước nếu có lợi rõ rệt**:
   - Dùng `crimson_nova` ngay nếu ước tính hạ gục được đối thủ hoặc bàn cờ có $\ge 10$ viên `Elemental`.
   - Dùng `aegis_ward` nếu chưa có `DamageReduction` và `hp < 70%` hoặc đối thủ đang đầy `Mana/Nộ`.
   - Dùng `siphon_fang` nếu đối thủ có `mana + rage >= 40` và bản thân không bị tràn.
   - Dùng `prism_shift` nếu việc biến đổi tạo được cụm ăn $\ge 4$ ô hoặc nhiều cụm cùng lúc.
2. **Chọn nước `Swap` tốt nhất**:
   - Duyệt toàn bộ nước `Swap` hợp lệ trên bàn cờ, mô phỏng **chỉ bước khớp ban đầu** (không nhìn ngọc rơi từ PRNG):
   - Điểm ưu tiên: `ShapeT / Line5 / ShapeL (+500)` > `Line4 (+380)` > tổng sát thương `Sword/Elemental` ước tính > `Shield` (tăng trọng số khi `hp < 50%`) > `Mana/Rage` (tăng trọng số khi thẻ đang gần đủ năng lượng).

Khi bằng điểm, chọn cặp ô theo thứ tự chỉ số tăng dần. AI ưu tiên thẻ theo thứ tự liệt kê ở trên và không tiêu hao RNG để chọn.
