# Hợp Đồng Sự Kiện Chiến Đấu & Hàng Đợi Diễn Hoạt (`battle-events.md`)

Trạng thái: **CHỜ DUYỆT CỔNG GIAI ĐOẠN 0**  
Phiên bản hợp đồng: `1.0.0-phase0`  
Áp dụng cho: `crates/pokiwar-combat-core` (xuất sự kiện) $\leftrightarrow$ `apps/pokiwar-web` `BattleDirector` (trình phát)

Tài liệu này khóa chặt cấu trúc `BattleEvent[]` và thứ tự ưu tiên trên hàng đợi của `BattleDirector`. Nhờ hợp đồng này, logic chiến đấu không bao giờ can thiệp trực tiếp vào UI, còn UI không bao giờ phải đoán luật chơi hay làm nổ hiệu ứng chồng chéo cùng lúc.

---

## 1. Kiến trúc Event Stream (`BattleEventEnvelope`)

Mỗi lần gọi `apply_action(...)` trả về danh sách có thứ tự `Vec<BattleEventEnvelope>`:

```rust
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct BattleEventEnvelope {
    /// Số thứ tự tăng dần nghiêm ngặt trong TurnResolution (0, 1, 2, ...)
    pub seq: u32,
    /// Nhóm diễn hoạt: các sự kiện liên tiếp có cùng `group` trước phần tử chốt
    /// được phép chạy song song trong cùng một nhịp (VD: GemsFell + GemsSpawned).
    pub group: u16,
    /// Nếu true, BattleDirector BẮT BUỘC đợi toàn bộ nhóm/sự kiện này kết thúc
    /// trước khi bước sang sự kiện tiếp theo.
    pub blocking: bool,
    pub event: BattleEvent,
}
```

Trong mỗi kết quả, `group` bắt đầu từ 1 và tăng dần theo nhịp. Mỗi nhóm kết thúc bằng đúng một sự kiện `blocking: true`.

TypeScript tương ứng trên client (`apps/pokiwar-web`):
```ts
export interface BattleEventEnvelope {
  seq: number;
  group: number;
  blocking: boolean;
  event: BattleEvent;
}
```

---

## 2. Định nghĩa đầy đủ các loại `BattleEvent`

### 2.1. Rust Schema (`#[serde(tag = "type", rename_all = "snake_case")]`)

```rust
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Side { Player, Opponent }

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResourceKind { Shield, Mana, Rage, ElementalCharge }

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HitStopTier { Light, Medium, Heavy }

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PetActionKind { SwordStrike, ElementalCast, CardCast, GuardBuff }

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MatchEndReason { Knockout, TurnLimit }

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum BattleEvent {
    MatchStarted {
        seed: u64,
        first_actor: Side,
        cells: Vec<GemKind>, // đúng 64 phần tử
    },
    TurnStarted {
        side: Side,
        turn_number: u16,
    },
    GemsSwapped {
        actor: Side,
        from: u8,
        to: u8,
    },
    SwapRejected {
        actor: Side,
        from: u8,
        to: u8,
        reason: String,
    },
    MatchCleared {
        actor: Side,
        wave: u8,
        combo_index: u8,
        clusters: Vec<MatchClusterEvent>,
    },
    EnergyOrbsLaunched {
        actor: Side,
        source_cells: Vec<u8>,
        target_resource: ResourceKind,
        orb_count: u8,
        amount: u32,
    },
    ResourceUpdated {
        side: Side,
        mana: u16,
        rage: u16,
        shield: u32,
        elemental_charge: u16,
        delta_mana: i32,
        delta_rage: i32,
        delta_shield: i32,
        delta_elemental: i32,
    },
    CardCutInTriggered {
        actor: Side,
        slot: u8,
        card_id: String,
        card_name: String,
        element: Element,
        mana_spent: u16,
        rage_spent: u16,
        elemental_spent: u16,
    },
    BoardGemsTransformed {
        actor: Side,
        changes: Vec<GemTransformChange>,
    },
    ResourceDrained {
        actor: Side,
        target: Side,
        mana_drained: u16,
        rage_drained: u16,
        mana_gained: u16,
        rage_gained: u16,
    },
    StatusApplied {
        target: Side,
        kind: StatusKind,
        magnitude_pm: u16,
        remaining_turns: u8,
    },
    StatusTicked {
        target: Side,
        kind: StatusKind,
        damage: u32,
        target_hp_after: u32,
    },
    StatusExpired {
        target: Side,
        kind: StatusKind,
    },
    PetActionStarted {
        actor: Side,
        target: Side,
        action_kind: PetActionKind,
        element: Option<Element>,
        vfx_key: String,
    },
    DamageImpact {
        actor: Side,
        target: Side,
        raw_damage: u32,
        mitigated_damage: u32,
        shield_absorbed: u32,
        hp_damage: u32,
        target_hp_after: u32,
        target_shield_after: u32,
        element_relation: ElementRelation,
        vfx_key: String,
        hit_stop_tier: HitStopTier,
        combo_index: u8,
    },
    GemsFell {
        wave: u8,
        moves: Vec<GemFallMove>,
    },
    GemsSpawned {
        wave: u8,
        spawns: Vec<GemSpawnItem>,
    },
    BoardShuffled {
        cells: Vec<GemKind>, // đúng 64 phần tử
        reason: String,      // "deadlock" hoặc "cascade_limit"
    },
    ExtraTurnGranted {
        side: Side,
        reason: String,      // "match_shape"
        streak_count: u8,
    },
    PetFainted {
        side: Side,
    },
    TurnEnded {
        side: Side,
        next_side: Side,
        turn_number: u16,
    },
    MatchEnded {
        winner: Option<Side>, // None nếu hòa (Draw)
        reason: MatchEndReason,
        turn_number: u16,
    },
}
```

Các struct con:
- `MatchClusterEvent`: `{ shape: MatchShape, gem: GemKind, cells: Vec<u8>, anchor_cell: u8 }`
- `GemTransformChange`: `{ cell: u8, from_gem: GemKind, to_gem: GemKind }`
- `GemFallMove`: `{ from: u8, to: u8, gem: GemKind }`
- `GemSpawnItem`: `{ cell: u8, gem: GemKind, drop_rows: u8 }`

---

## 3. Quy tắc thứ tự phát & hàng đợi của `BattleDirector` (Action Queue & Barriers)

### 3.1. Nhịp thở chuẩn Pokiwar cho 1 nước hoán đổi (1 Turn Beat Chart)

`BattleDirector` tiêu thụ tuần tự `BattleEventEnvelope[]`. Các bước có nhịp thở tách bạch:

```text
[1] GemsSwapped (180ms)               -- blocking: true
      │
      ▼
[2] MatchCleared (70ms gồng + 150ms nổ + banner nếu 4/5/L/T; âm thanh pitch theo combo_index)
      │                               -- blocking: true
      ▼
[3] EnergyOrbsLaunched (260ms bay vòng cung)  -- group G, blocking: false (nhiều cụm bay cùng nhịp)
    + ResourceUpdated (120ms nảy thanh)       -- chạy ngay khi hạt đầu chạm thanh
      │  [BARRIER: đợi toàn bộ group G xong]
      ▼
[4] PetActionStarted (140ms gồng + 120ms lao) -- blocking: true (nếu wave có sát thương)
      │
      ▼
[5] DamageImpact (Hit-stop 45-95ms -> Rung màn hình + VFX + Số sát thương bay 650ms + Pet thu thế)
      │                               -- blocking: true (với bước kế, trừ số sát thương trôi nền)
      ▼
[6] GemsFell + GemsSpawned (cùng group G2: rơi song song theo cột + nảy nhẹ 70ms khi chạm đáy)
      │  [BARRIER: đợi toàn bộ group G2 chạm đáy]
      ▼
[7] Pause giữa cascade (110ms) -> Nếu có wave mới, quay lại [2] với combo_index + 1
      │
      ▼
[8] BoardShuffled (nếu deadlock: 450ms banner + 320ms xáo)  -- blocking: true
      │
      ▼
[9] Tick cuối lượt → ExtraTurnGranted (nếu có) → TurnEnded → TurnStarted → tick đầu lượt → mở khóa input
    Nếu hết lượt tối đa: TurnEnded → MatchEnded, không mở lượt mới.
```

### 3.2. Nhịp cho 4 Thẻ Bài đặc trưng
- Mọi thẻ bắt đầu bằng `CardCutInTriggered` rồi một `ResourceUpdated` ở nhóm riêng để cập nhật chi phí.
- **`crimson_nova` (Nổ theo số ngọc)**: `PetActionStarted` (blocking, nhóm riêng) → `DamageImpact` (`Heavy`, blocking, nhóm kế tiếp) → `StatusApplied` (`Burn`, blocking, nhóm riêng ngay sau va chạm nếu mục tiêu còn sống).
- **`aegis_ward` (Khiên theo lượt)**: `StatusApplied` (vầng hào quang Khiên, không chặn) → `ResourceUpdated` (nảy thanh Khiên, chốt cùng nhóm). Giữ lượt.
- **`siphon_fang` (Hút Mana/Nộ)**: `ResourceDrained` (bay hạt giữa hai HUD, blocking) → cập nhật hai HUD; giữ lượt.
- **`prism_shift` (Đổi màu ngọc)**: `BoardGemsTransformed` (gợn sóng đổi màu, blocking) → xử lý cascade và deadlock nếu có; giữ lượt nếu trận còn tiếp diễn.

### 3.3. Bảng quy tắc Barrier & Song song

| Sự kiện | `blocking` | Dùng chung `group`? | Quy tắc thực thi của `BattleDirector` |
|---|---|---|---|
| `MatchStarted`, `TurnStarted` | `true` | Không | Dựng/reset bàn cờ, cập nhật chỉ báo lượt. |
| `GemsSwapped`, `SwapRejected` | `true` | Không | Hoán đổi 2 ô trong `swap.duration_ms` (hoặc rung trả về nếu rejected). |
| `MatchCleared` | `true` | Không | Gồng nhẹ (`anticipate_pulse_ms`), nổ hạt + phát SFX nâng cao độ theo `combo_index`, xóa ô trên lưới. |
| `EnergyOrbsLaunched` | `false` | Có (cùng 1 wave) | Sinh các hạt ánh sáng bay vòng cung từ `source_cells` tới đúng thanh `target_resource`. |
| `ResourceUpdated` | `true` | Chốt nhóm quỹ đạo hoặc nhóm của `aegis_ward`; các lần cập nhật khác có nhóm riêng | Cập nhật thanh HUD và flash thanh (`bar_flash_ms`). Nếu có hạt bay, cập nhật khi hạt chạm đích. |
| `CardCutInTriggered` | `true` | Không | Làm tối nền, trượt banner Thẻ Bài vào-giữ-ra (`card_cutin.*`), khóa thao tác trong khi chạy. |
| `BoardGemsTransformed` | `true` | Không | Lật/biến màu từng ô trong `changes` theo độ trễ `stagger_per_cell_ms`. |
| `ResourceDrained` | `true` | Không | Hạt hút bay từ thanh mục tiêu về thanh người dùng (`resource_drain.flight_ms`), sau đó cập nhật cả 2 HUD. |
| `StatusApplied` | `true` riêng; `false` khi đi cùng `ResourceUpdated` của `aegis_ward` | Chỉ dùng chung cho `aegis_ward` | Bật hiệu ứng trạng thái. Burn của `crimson_nova` vào nhóm mới ngay sau `DamageImpact`. |
| `StatusTicked` | `true` | Không | Hiển thị tick đầu lượt (sát thương hoặc hồi Khiên) trước khi phát tick/hết hạn tiếp theo. `damage` là lượng HP thực mất. `ResourceUpdated` theo ngay trong nhóm riêng nếu Khiên đổi. |
| `StatusExpired` | `true` | Không | Tắt hiệu ứng sau tick cuối hoặc trước khi chuyển lượt nếu trạng thái hết hạn cuối lượt. |
| `TurnEnded` | `true` | Không | Chốt lượt hiện tại trước `TurnStarted` hoặc `MatchEnded`. Với lượt thưởng, `next_side` trùng `side`. |
| `PetActionStarted` | `true` | Nhóm riêng trước `DamageImpact` | Pet gồng thế (`windup_ms`) rồi lao tới / giơ tay tung chiêu (`lunge_ms` / `cast_pose_ms`). |
| `DamageImpact` | `true` | Không | Dừng khung hình theo `hit_stop_tier`, bật VFX tại mục tiêu, rung sân đấu, chớp trắng mục tiêu, bắn số sát thương (số sát thương trôi nền không chặn bước rơi ngọc sau khi hit-stop + thu thế xong), cập nhật HP/Shield. |
| `GemsFell` & `GemsSpawned` | `GemsFell`: `false`, `GemsSpawned`: `true` | **Có (cùng `group`)** | Chạy song song toàn bộ ngọc rơi & ngọc mới sinh từ trên bàn cờ; chỉ khi viên cuối cùng nảy chạm đáy (`bounce_settle_ms`) mới qua bước tiếp. |
| `BoardShuffled` | `true` | Không | Hiện thông báo hết nước đi (`deadlock.banner_ms`), xáo 64 ô về vị trí mới (`deadlock.shuffle_ms`). |
| `ExtraTurnGranted` | `true` | Không | Hiện banner "THÊM LƯỢT!" (`turn.extra_turn_banner_ms`) trước khi chốt lượt hiện tại. |
| `PetFainted`, `MatchEnded` | `true` | Không | Phát hoạt ảnh ngã gục, hiện bảng Victory/Defeat. |

### 3.4. Quy tắc tốc độ phát (`1.0×`, `1.5×`, `2.0×`)
- Mọi thời lượng diễn hoạt thông thường chia cho `speed_multiplier` (`duration / speed`).
- **Ngoại lệ Hit-stop**: để giữ lực đấm ở tốc độ `2.0×`, `hit_stop` chỉ thu ngắn theo hệ số `1 + (speed - 1) * hit_stop_speed_scale` (với `hit_stop_speed_scale = 0.5`, tức `2.0×` dùng `hit_stop / 1.5` thay vì giảm một nửa).
- Thứ tự `seq` và các rào chắn `blocking` **không bao giờ thay đổi** ở bất kỳ tốc độ nào.

---

## 4. Ví dụ JSON cụ thể của 1 lượt hoàn chỉnh (Swap 4 viên Kiếm + 1 tầng Cascade)

```json
[
  { "seq": 0, "group": 1, "blocking": true,
    "event": { "type": "gems_swapped", "actor": "player", "from": 34, "to": 35 } },
  { "seq": 1, "group": 2, "blocking": true,
    "event": {
      "type": "match_cleared", "actor": "player", "wave": 1, "combo_index": 1,
      "clusters": [
        { "shape": "line4", "gem": "sword", "cells": [19, 27, 35, 43], "anchor_cell": 27 }
      ]
    }
  },
  { "seq": 2, "group": 3, "blocking": true,
    "event": {
      "type": "pet_action_started", "actor": "player", "target": "opponent",
      "action_kind": "sword_strike", "element": null, "vfx_key": "slash_physical"
    }
  },
  { "seq": 3, "group": 4, "blocking": true,
    "event": {
      "type": "damage_impact", "actor": "player", "target": "opponent",
      "raw_damage": 153, "mitigated_damage": 109, "shield_absorbed": 0, "hp_damage": 109,
      "target_hp_after": 1191, "target_shield_after": 0,
      "element_relation": "neutral", "vfx_key": "slash_physical",
      "hit_stop_tier": "medium", "combo_index": 1
    }
  },
  { "seq": 4, "group": 5, "blocking": false,
    "event": {
      "type": "gems_fell", "wave": 1,
      "moves": [
        { "from": 11, "to": 43, "gem": "mana" },
        { "from": 3, "to": 35, "gem": "shield" }
      ]
    }
  },
  { "seq": 5, "group": 5, "blocking": true,
    "event": {
      "type": "gems_spawned", "wave": 1,
      "spawns": [
        { "cell": 3, "gem": "mana", "drop_rows": 1 },
        { "cell": 11, "gem": "mana", "drop_rows": 2 },
        { "cell": 19, "gem": "mana", "drop_rows": 3 },
        { "cell": 27, "gem": "elemental", "drop_rows": 4 }
      ]
    }
  },
  { "seq": 6, "group": 6, "blocking": true,
    "event": {
      "type": "match_cleared", "actor": "player", "wave": 2, "combo_index": 2,
      "clusters": [
        { "shape": "line3", "gem": "mana", "cells": [3, 11, 19], "anchor_cell": 11 }
      ]
    }
  },
  { "seq": 7, "group": 7, "blocking": false,
    "event": {
      "type": "energy_orbs_launched", "actor": "player",
      "source_cells": [3, 11, 19], "target_resource": "mana", "orb_count": 3, "amount": 30
    }
  },
  { "seq": 8, "group": 7, "blocking": true,
    "event": {
      "type": "resource_updated", "side": "player",
      "mana": 30, "rage": 0, "shield": 0, "elemental_charge": 0,
      "delta_mana": 30, "delta_rage": 0, "delta_shield": 0, "delta_elemental": 0
    }
  },
  { "seq": 9, "group": 8, "blocking": false,
    "event": { "type": "gems_fell", "wave": 2, "moves": [] }
  },
  { "seq": 10, "group": 8, "blocking": true,
    "event": {
      "type": "gems_spawned", "wave": 2,
      "spawns": [
        { "cell": 3, "gem": "sword", "drop_rows": 1 },
        { "cell": 11, "gem": "elemental", "drop_rows": 2 },
        { "cell": 19, "gem": "shield", "drop_rows": 3 }
      ]
    }
  },
  { "seq": 11, "group": 9, "blocking": true,
    "event": {
      "type": "extra_turn_granted", "side": "player",
      "reason": "match_shape", "streak_count": 1
    }
  },
  { "seq": 12, "group": 10, "blocking": true,
    "event": { "type": "turn_ended", "side": "player", "next_side": "player", "turn_number": 1 } },
  { "seq": 13, "group": 11, "blocking": true,
    "event": { "type": "turn_started", "side": "player", "turn_number": 2 } }
]
```
