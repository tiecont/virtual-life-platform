# Lộ Trình Tái Cấu Trúc & Đóng Băng Phạm Vi (Pokiwar Roadmap — Phase 0 Charter)

Trạng thái: **GĐ0–GĐ2 ĐÃ HOÀN THÀNH · ĐANG TRIỂN KHAI GIAI ĐOẠN 3 (PVE & PROGRESSION)**  
Ngày cập nhật: 2026-12-09  
Mục tiêu: Tái cấu trúc dự án Aetheria thành kiến trúc tập trung 100% vào lõi chiến đấu giải đố đối kháng chuẩn Pokiwar, khóa chặt từng giai đoạn bằng cổng kiểm duyệt cứng trước khi mở rộng nội dung, PvE và PvP Authoritative.

---

## 1. Mục tiêu tái cấu trúc & 6 trụ cột chuẩn Pokiwar

Dự án được tổ chức xoay quanh 6 nhóm hạng mục bắt buộc để tái hiện đúng cảm giác, nhịp độ và chiều sâu chiến thuật của Pokiwar bản web gốc, đồng thời giữ nền tảng sạch để nâng cấp đồ họa và mở rộng quy mô về sau:

| # | Trụ cột | Thành phần kỹ thuật trong kiến trúc mới | Tiêu chuẩn đạt chuẩn |
|---|---|---|---|
| 1 | **Core Combat Engine** | `crates/pokiwar-combat-core` (Rust thuần, `#![forbid(unsafe_code)]`, biên dịch ra `wasm32-unknown-unknown` cho client & native cho server) | Headless & deterministic 100%; lưới 8×8, ăn 3/4/5/L/T, cascade, deadlock shuffle, tài nguyên, Buff/Debuff, Thẻ Bài; mọi hành động trả về `BattleEvent[]` có thứ tự thay vì đụng UI. |
| 2 | **Presentation & Game Feel** | `apps/pokiwar-web` (TypeScript + PixiJS 8.22.0 + Web Audio API) với `BattleDirector` & `ActionQueue` đọc trực tiếp từ `specs/pokiwar/animation-timing.json` | Nhịp thở từng bước rõ ràng: Đổi ngọc → Nổ → Năng lượng bay → Nảy thanh → Pet gồng/lao → Va chạm + VFX + Hit-stop + Rung màn hình + Số sát thương → Rơi ngọc mới. Không nổ loạn xạ. |
| 3 | **Art & Animation Pipeline** | Bộ khung chuyển động tách lớp chuẩn hóa (Idle nhịp thở/lơ lửng, Attack, Cast, Hit, Faint) + kho VFX dùng chung theo 5 hệ Ngũ Hành + Cut-in Thẻ Bài | Pet luôn có nhịp thở khi chờ lượt; kỹ năng mãn nhãn nhờ Cut-in + VFX dùng chung theo hệ thay vì vẽ hoạt ảnh tay riêng cho từng Pet. |
| 4 | **Content, Economy & Progression** | `packages/pokiwar-catalog` (data-driven JSON + schema validator) & `crates/pokiwar-balance-sim` (AI vs AI headless simulator) | Ma trận khắc chế Ngũ Hành, bậc Pet (Cơ bản → S → Mega → Galaxy/Titan), tiến hóa/đột phá, mảnh trùng, Thẻ Bài, Tinh cầu, Đá Ngũ Hành, Linh Thể, Hồn Hộ Vệ; kiểm soát lạm phát bằng simulator. |
| 5 | **Game Modes & Backend Authority** | `apps/game-runtime` + `apps/platform-api` (WebSocket Stateful Room / Actor + PostgreSQL) dùng lại chính `crates/pokiwar-combat-core` | PvE 3 Khu vực (18 ải: nhận Pet qua mốc `required_wins`, Tinh cầu mở ngoài trận) + Boss cuối khu vực + PvP Authoritative Server (`1v1` Chuyên nghiệp, `3v3` Tự do, `5v5` Thần Vực / Bá Vương). |
| 6 | **Meta & Social Worlds** | Các gói thế giới & xã hội hiện có trong repo (chỉ mở khóa lại ở Giai đoạn 4 sau khi PvE & PvP 1v1 ổn định) | Là lớp cộng hưởng bọc ngoài lõi chiến đấu, không làm phân tán hay phình phạm vi khi lõi combat chưa hoàn hảo. |

---

## 2. Tuyên ngôn đóng băng phạm vi (Scope Freeze Charter)

### 2.1. Nền tảng mục tiêu duy nhất cho Giai đoạn 0–2
- **Client mục tiêu**: **Web Desktop Client** (`TypeScript + PixiJS 8.22.0 + HTML5 Canvas + Web Audio API`).
- **Lõi chiến đấu duy nhất**: **Rust (`edition 2024`, `#![forbid(unsafe_code)]`)** biên dịch thành:
  - **WebAssembly (`wasm32-unknown-unknown`)** chạy offline trực tiếp trên trình duyệt ở Giai đoạn 1–2 (không cần server, không cần đăng nhập).
  - **Native binary** chạy cho `pokiwar-balance-sim` ở Giai đoạn 2 và **Authoritative WebSocket Room Server** ở Giai đoạn 3–4.
- Mọi tính toán luật chơi, RNG, công thức sát thương, thứ tự sự kiện đều nằm 100% trong `pokiwar-combat-core`; client chỉ gửi ý định (`Swap` / `UseCard`) và phát diễn hoạt theo `BattleEvent[]`.

### 2.2. Danh sách ĐÓNG BĂNG (FROZEN — Không phát triển cho đến Cổng Giai đoạn 4)
Các module dưới đây được **giữ nguyên trong repo** (không xóa, không phá vỡ CI/migration lịch sử) nhưng bị **đóng băng phát triển** trong suốt Giai đoạn 0 → 3:
- Toàn bộ thế giới xã hội (Social Worlds): `packages/deadline-world`, `packages/lantern-lodge-world`, `packages/library-world`, `packages/lounge-world`, `packages/maid-world`, `packages/park-world`, `packages/restaurant-world`.
- Các route mạng xã hội, avatar 3D/phòng 3D, hẹn hò/dating trong `apps/portal-web` (`features/appearance`, `features/character`, `features/city`, `features/dating`, `features/hospitality`, `apps/portal-web/app/worlds/*`).
- Client gốc `apps/unity-client` (giữ làm tài liệu/kiểm chuẩn native lịch sử; không thêm tính năng Pokiwar mới vào Unity trước khi Web Golden Vertical Slice vượt cổng GĐ1–2).
- Hệ thống 19 nguyên tố / 240 draft / co-op 4 chỗ cũ trong `crates/aetheria-pet-arena` (giữ nguyên để bảo toàn khả năng tương thích migration & check cũ, không mở rộng thêm).
- Đăng nhập, cửa hàng nạp tiền, gacha, bang hội, bảng xếp hạng, sự kiện giờ vàng, tối ưu mobile/Android (`apps/mobile`).

### 2.3. Hệ nguyên tố & bộ ngọc chốt cứng (Locked Core Rules)
- **5 hệ Ngũ Hành thuần**: `Kim` (`Metal`), `Mộc` (`Wood`), `Thủy` (`Water`), `Hỏa` (`Fire`), `Thổ` (`Earth`).
- **Ma trận khắc chế**: `Kim > Mộc > Thổ > Thủy > Hỏa > Kim`.
- **5 loại ngọc trên bàn cờ 8×8**: `Sword` (Kiếm), `Shield` (Khiên), `Mana` (Mana), `Rage` (Nộ), `Elemental` (Ngũ Hành).

---

## 3. Bản đồ tái cấu trúc thư mục mục tiêu (Target Monorepo Layout)

```text
specs/pokiwar/                     # [GĐ0] Bộ đặc tả gốc & cấu hình timing chuẩn
  roadmap.md                       # Tài liệu này: lộ trình, đóng băng phạm vi, cổng kiểm duyệt
  combat-spec.md                   # Đặc tả toán học & luật lõi combat 8x8 Ngũ Hành
  battle-events.md                 # Hợp đồng BattleEvent[] & quy tắc hàng đợi BattleDirector
  animation-timing.md              # Tài liệu giải thích từng hằng số nhịp điệu & Game Feel
  animation-timing.json            # File JSON cấu hình timing nạp trực tiếp vào BattleDirector

crates/pokiwar-combat-core/        # [GĐ1] Lõi mô phỏng thuần Rust (headless, no UI/IO, deterministic)
crates/pokiwar-combat-wasm/        # [GĐ1] Cầu nối wasm-bindgen mỏng: create_match, apply_action, get_state, ai_choose_action
apps/pokiwar-web/                  # [GĐ1] Web Golden Vertical Slice (PixiJS 8 + BattleDirector + Timing Tuner, offline 100%)

packages/pokiwar-catalog/          # [GĐ2] JSON Schema + validator + dữ liệu 15 Pet khởi đầu & Thẻ Bài
crates/pokiwar-balance-sim/        # [GĐ2] Công cụ giả lập AI vs AI kiểm tra winrate & lạm phát chỉ số

apps/game-runtime/                 # [GĐ3-4] Tích hợp pokiwar-combat-core thành Authoritative Room Server
apps/platform-api/                 # [GĐ3-4] Lưu tài khoản, kho Pet, Tinh cầu, Đá Ngũ Hành, Thẻ Bài, PvE & PvP
```

*Ghi chú bảo toàn dữ liệu hiện tại*: Toàn bộ tài nguyên hình ảnh/âm thanh đã có trong `assets/creative/` (như các asset nhân vật, backdrop, SFX) được giữ nguyên để chọn lọc tái sử dụng trong GĐ1–2 nếu phù hợp với quy chuẩn mới, không đụng chạm hoặc hoàn nguyên các tệp đang sửa dở ngoài phạm vi GĐ0.

---

## 4. Quy tắc phân công Chủ dự án vs AI Agent

| Vai trò | Chủ dự án (Bạn) nắm quyền kiểm soát | AI Agent thực thi tối đa |
|---|---|---|
| **Luật & Dữ liệu** | Chốt `combat-spec.md`, chỉnh bảng chỉ số Pet/Thẻ bài để đúng chất Pokiwar. | Viết `crates/pokiwar-combat-core` kèm unit test phủ 100% trường hợp (ăn 3/4/5/L/T, cascade, deadlock shuffle, Ngũ Hành, 4 thẻ bài, cap extra turn). |
| **Nhịp điệu & Game Feel** | Thiết kế thứ tự `BattleEvent[]` và trực tiếp vặn thông số trong `animation-timing.json` / UI Timing Tuner cho đến khi "sướng tay". | Xây dựng `BattleDirector` & `ActionQueue` tuân thủ tuyệt đối barrier của `BattleEvent[]`, đọc mọi thời lượng từ `animation-timing.json` (không hard-code số ms trong logic). |
| **Nội dung & Cân bằng** | Duyệt bộ kỹ năng 15 Pet, duyệt quy chuẩn rig/VFX 5 hệ Ngũ Hành. | Viết validator cho `packages/pokiwar-catalog`, viết `crates/pokiwar-balance-sim` chạy hàng nghìn trận AI vs AI xuất báo cáo tỉ lệ thắng. |
| **Backend & PvP** | Duyệt luồng PvE/thu phục & quy tắc ghép trận PvP 1v1. | Viết DTO, migration DB, WebSocket Authoritative Room dùng lại `pokiwar-combat-core`, và test tích hợp chống gian lận. |

---

## 5. Lộ trình 5 Giai đoạn & Cổng kiểm duyệt cứng (Hard Stage Gates)

> **Nguyên tắc thép**: Chưa qua cổng kiểm duyệt của giai đoạn trước thì **tuyệt đối không** mở code của giai đoạn sau.

### Giai đoạn 0: Cắt gọt, Đóng băng phạm vi & Bộ đặc tả (1–2 tuần) — *ĐÃ HOÀN THÀNH*
- **Sản phẩm bàn giao**: Bộ đặc tả trong `specs/pokiwar/` (`roadmap.md`, `combat-spec.md`, `battle-events.md`, `animation-timing.md`, `animation-timing.json`).
- **Cổng kiểm duyệt GĐ0 (Gate 0)**: Chủ dự án đã duyệt thông số Ngũ Hành, 5 loại ngọc, cơ chế Thẻ Bài (`ends_turn`), giới hạn Extra Turn, thứ tự `BattleEvent[]` và bộ timing khởi điểm.

### Giai đoạn 1: "Golden Vertical Slice" — 1 Bàn cờ, 2 Pet, 4 Thẻ Bài (3–5 tuần) — *ĐÃ HOÀN THÀNH*
- **Phạm vi**: Không đăng nhập, không server, không cửa hàng. Xây `pokiwar-combat-core` + `pokiwar-combat-wasm` + `apps/pokiwar-web` với 2 Pet mẫu (`pyreclaw`, `tidelume`), 5 loại ngọc, 4 Thẻ Bài đặc trưng, AI đối thủ, âm thanh tăng cao độ theo chuỗi combo, Pet có nhịp thở khi chờ lượt, và bảng Timing Tuner trực tiếp trên web.
- **Cổng kiểm duyệt GĐ1 (Gate 1)**: Đã qua (`pokiwar-combat-core`, `pokiwar-combat-wasm`, `apps/pokiwar-web` vận hành đúng nhịp từng bước).

### Giai đoạn 2: Hệ thống hóa Dữ liệu & Công xưởng Pet/VFX (3–4 tuần) — *ĐÃ HOÀN THÀNH*
- **Phạm vi**: Chuẩn hóa 2 bộ khung chuyển động dùng chung (`walker` & `flyer`, đủ 5 trạng thái `Idle`/`Attack`/`Cast`/`Hit`/`Faint`) + kho VFX 5 hệ Ngũ Hành; mở rộng `packages/pokiwar-catalog` lên 15 Pet khởi đầu (3 Pet/hệ, mỗi hệ 1 dòng tiến hóa `basic → s → mega`) + 9 Thẻ Bài + 5 Loadout + schema validator; chạy `crates/pokiwar-balance-sim` đạt **0 Balance Flags**.
- **Cổng kiểm duyệt GĐ2 (Gate 2)**: Đã qua (Schema validator xanh 100%, 0 Balance Flags trên 600 trận vòng tròn, bộ chọn 15 Pet hoạt động trên `apps/pokiwar-web`).

### Giai đoạn 3: Vòng lặp PvE, Thu thập Pet theo mốc thắng & Tiến hóa (4–6 tuần) — *ĐANG TRIỂN KHAI*
- **Đặc tả liên quan**: Xem chi tiết tại [pve-spec.md](pve-spec.md).
- **Quy tắc chuẩn Pokiwar gốc**:
  - **Trong trận đấu**: Thuần đối kháng 8×8 cho tới `Knockout` (giữ nguyên 100% điều kiện kết thúc trận của `pokiwar-combat-core`; **không** có cơ chế ném Tinh cầu bắt Pet giữa trận khi HP thấp).
  - **Nhận Pet PvE**: Thắng đủ số trận quy định (`required_wins`) tại từng ải Pet/Boss → nhận thẳng `milestone_pet_id` (nếu đã sở hữu Pet đó sẽ tự quy đổi thành **Mảnh Pet**).
  - **Tinh cầu (cấp 1, 2, 3)**: Vật phẩm dùng **ngoài trận** để mở/triệu hồi Pet, Mảnh Pet hoặc nguyên liệu nâng cấp.
- **Phạm vi**: Bản đồ **3 Khu vực đầu tiên (18 ải = 3 khu vực × (5 ải Pet + 1 ải Boss cuối khu vực))**; kho Pet, nâng cấp cấp độ (`EXP + Beri`), tiến hóa `basic → s → mega` bằng **Đá Ngũ Hành + Linh Thể + Hồn Hộ Vệ + Mảnh Pet**, quy đổi Pet trùng thành Mảnh Pet, lắp/nâng cấp Thẻ Bài; nối `game-server` / `crates/pokiwar-progression` lưu tiến trình & xác thực vượt ải.
- **Cổng kiểm duyệt GĐ3 (Gate 3)**: Vòng lặp cày ải → nhận Pet theo mốc thắng → mở Tinh cầu ngoài trận → nâng cấp/tiến hóa → đánh Boss 3 Khu vực chạy ổn định qua server có kiểm chứng trạng thái, dữ liệu lưu bền vững qua PostgreSQL.

### Giai đoạn 4: Đấu trường PvP Authoritative & Mở khóa Social Worlds (4–8 tuần)
- **Phạm vi**: Đưa `pokiwar-combat-core` chạy chế độ Authoritative Room qua WebSocket cho Đấu trường PvP gồm đủ **3 chế độ chuẩn Pokiwar**:
  1. **Chuyên nghiệp (`1v1`)**: Xếp hạng solo 1v1 đối kháng trực tiếp.
  2. **Tự do (`3v3`)**: Đấu đội 3v3 linh hoạt đội hình.
  3. **Thần Vực / Bá Vương (`5v5`)**: Đấu trường quy mô 5v5 tranh hạng đỉnh cao.
  Client chỉ gửi tọa độ hoán đổi hoặc lệnh thẻ bài, server trả `BattleEvent[]` đồng bộ cho các máy. Sau khi PvE & PvP 1v1 ổn định và có phản hồi chơi thử tích cực, mở khóa lại lớp Social Worlds (thời trang, phòng trưng bày Pet, Boss khung giờ vàng).
- **Cổng kiểm duyệt GĐ4 (Gate 4)**: PvP không thể gian lận trạng thái bàn cờ/sát thương từ client, đồng bộ diễn hoạt khớp 100%, reconnect không mất trận.

---

## 6. Ghi chú hạ tầng chuẩn bị cho Giai đoạn 1

Kiểm tra môi trường hiện tại của workspace (`2026-12-08`):
- Rust toolchain hiện có: `rustc 1.99.1`, `cargo 1.99.1`, target cài sẵn `x86_64-unknown-linux-gnu`.
- Thư viện web sẵn có trong workspace: `pixi.js 8.22.0` (`packages/pixi-scene`).
- Khi mở Giai đoạn 1 (sau khi Gate 0 được duyệt), cần bổ sung target `wasm32-unknown-unknown` (`rustup target add wasm32-unknown-unknown`) và công cụ build WASM (`wasm-pack` hoặc `wasm-bindgen-cli`) để biên dịch `crates/pokiwar-combat-wasm` phục vụ `apps/pokiwar-web`.
