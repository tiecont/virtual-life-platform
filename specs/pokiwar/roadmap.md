# Lộ Trình Tái Cấu Trúc & Đóng Băng Phạm Vi (Pokiwar Roadmap — Phase 0–5 Status)

Trạng thái: **GĐ0–GĐ4 POKIWAR FULL MVP ĐÃ HOÀN THÀNH TRÊN `main` (`PR #118–#127`) · NÂNG CẤP KIẾN TRÚC SOP v3.4 THỐNG NHẤT 11 BẬC × 3 DẠNG (64 DÒNG = 192 PET · 0 DÒNG ĐƠN DẠNG) · ĐÃ CHỐT BẢN KẾ HOẠCH GAME THƯƠNG MẠI TOÀN DIỆN (`Production v2.1 — M1 → M6`)**
Ngày cập nhật: 2026-12-18
Mục tiêu: Tái cấu trúc dự án Aetheria thành kiến trúc tập trung 100% vào lõi chiến đấu giải đố đối kháng chuẩn Pokiwar, khóa chặt từng giai đoạn bằng cổng kiểm duyệt cứng trước khi mở rộng nội dung, PvE, PvP Authoritative và phát hành Production.

---

## 1. Mục tiêu tái cấu trúc & 6 trụ cột chuẩn Pokiwar

Dự án được tổ chức xoay quanh 6 nhóm hạng mục bắt buộc để tái hiện đúng cảm giác, nhịp độ và chiều sâu chiến thuật của Pokiwar bản web gốc, đồng thời giữ nền tảng sạch để nâng cấp đồ họa và mở rộng quy mô về sau:

| # | Trụ cột | Thành phần kỹ thuật trong kiến trúc mới | Tiêu chuẩn đạt chuẩn |
|---|---|---|---|
| 1 | **Core Combat Engine** | `crates/pokiwar-combat-core` (Rust thuần, `#![forbid(unsafe_code)]`, biên dịch ra `wasm32-unknown-unknown` cho client & native cho server) | Headless & deterministic 100%; lưới 8×8, ăn 3/4/5/L/T, cascade, deadlock shuffle, tài nguyên, Buff/Debuff, Thẻ Bài; mọi hành động trả về `BattleEvent[]` có thứ tự thay vì đụng UI. |
| 2 | **Presentation & Game Feel** | `apps/pokiwar-web` (TypeScript + PixiJS 8.22.0 + Web Audio API) với `BattleDirector` & `ActionQueue` đọc trực tiếp từ `specs/pokiwar/animation-timing.json` | Nhịp thở từng bước rõ ràng: Đổi ngọc → Nổ → Năng lượng bay → Nảy thanh → Pet gồng/lao → Va chạm + VFX + Hit-stop + Rung màn hình + Số sát thương → Rơi ngọc mới. Không nổ loạn xạ. |
| 3 | **Art & Animation Pipeline** | Bộ khung chuyển động tách lớp chuẩn hóa (Idle nhịp thở/lơ lửng, Attack, Cast, Hit, Faint) + kho VFX dùng chung theo 5 hệ Ngũ Hành + Cut-in Thẻ Bài | Pet luôn có nhịp thở khi chờ lượt; kỹ năng mãn nhãn nhờ Cut-in + VFX dùng chung theo hệ thay vì vẽ hoạt ảnh tay riêng cho từng Pet. |
| 4 | **Content, Economy & Progression** | `packages/pokiwar-catalog` (data-driven JSON + schema validator) & `crates/pokiwar-balance-sim` (AI vs AI headless simulator) | Ma trận khắc chế Ngũ Hành, **thang 11 bậc thống nhất SOP v3.4 (`D → C → B → A → S → legendary → mega → mega_s → galaxy → titan → ancient`)** trong đó **mọi bậc đều có 3 dạng tiến hóa (`form: 1 → 2 → 3`)** dùng chung 1 bậc & 1 cấp độ (`Lv 1..30`), Cổng Ultimate (`Sub-S` không Ultimate; `S+` mở Ultimate cả 3 dạng), Kim Tự Tháp cân bằng/UI/Game-Feel 11 bậc, mảnh trùng, Tinh cầu, Đá Ngũ Hành, Linh Thể, Hồn Hộ Vệ; kiểm soát lạm phát bằng simulator. |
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

### Giai đoạn 3: Vòng lặp PvE, Thu thập Pet theo mốc thắng & Tiến hóa (4–6 tuần) — *ĐÃ HOÀN THÀNH (2026-12-16)*
- **Đặc tả liên quan**: Xem chi tiết tại [pve-spec.md](pve-spec.md).
- **Quy tắc chuẩn Pokiwar gốc**:
  - **Trong trận đấu**: Thuần đối kháng 8×8 cho tới `Knockout` hoặc `TurnLimit` (giữ nguyên 100% điều kiện kết thúc trận của `pokiwar-combat-core`; **không** có cơ chế ném Tinh cầu bắt Pet giữa trận khi HP thấp).
  - **Nhận Pet PvE**: Thắng đủ số trận quy định (`required_wins`) tại từng ải Pet/Boss → nhận thẳng `milestone_pet_id` (nếu đã sở hữu Pet đó sẽ tự quy đổi thành **Mảnh Pet**).
  - **Tinh cầu (cấp 1, 2, 3)**: Vật phẩm dùng **ngoài trận** để mở/triệu hồi Pet, Mảnh Pet hoặc nguyên liệu nâng cấp theo bảng xác suất `1000‰`.
- **Phạm vi đã hoàn thành ở mốc MVP GĐ3 (`PR #119`, `#120`, `#122`, lịch sử trước khi nâng chuẩn SOP v3.4):** Mở rộng lên **5 Khu vực / 30 ải** (25 ải Pet + 5 Boss), 35 Pet ban đầu, 16 Nhiệm vụ (Hằng ngày / Hằng tuần / Thành tựu), nâng cấp Lv 1–30, tiến hóa 3 dạng bằng Đá Ngũ Hành + Linh Thể + Hồn Hộ Vệ + Mảnh Pet, quy đổi Pet trùng, lắp/nâng cấp Thẻ Bài, và Codex. *(Lưu ý kiến trúc hiện hành: mô hình cũ `basic → s → mega` và `fixed_legendary` 1 dạng đã bị **bãi bỏ hoàn toàn** và thay thế bằng chuẩn **SOP v3.4: 11 Bậc × 3 Dạng Tiến Hóa / 192 Pet** ở GĐ5 bên dưới.)* Toàn bộ trận PvE được xác thực deterministic replay (`seed + CombatAction[]`) trên `apps/game-runtime` và lưu bền vững qua PostgreSQL (`0001`–`0003` + `0074`).
- **Cổng kiểm duyệt GĐ3 (Gate 3)**: **ĐÃ QUA** (`pokiwar-balance-sim` đạt **0 Balance Flags** trên **3,780 trận** vòng tròn 35 Pet, `pokiwar-catalog validate` xanh 100%, Playwright E2E `pokiwar-full-loop` & `pokiwar-hot-reload` pass `2/2`, `17/17` GitHub Actions CI xanh).

### Giai đoạn 4: Đấu trường PvP Authoritative, World Boss & Combat Studio — *ĐÃ HOÀN THÀNH PHẦN POKIWAR MVP (2026-12-16)*
- **Phạm vi đã hoàn thành trên `main` (`PR #119`, `#120`, `#121`, `#122`, `#123`, `#124`, `#125`, `#126`, `#127`)**:
  - Hợp nhất toàn bộ backend thành duy nhất **`apps/game-runtime`** (gỡ bỏ `crates/pokiwar-server`, tích hợp `--check-catalog`, `PgPool` giới hạn kết nối, production hardening `JWT_SECRET` / CORS / rate-limit / redaction / graceful shutdown).
  - Đấu trường **PvP Authoritative qua WebSocket (`/ws/pokiwar/v1/pvp`)** với đủ **3 chế độ**:
    1. **Chuyên nghiệp (`1v1`)**: Ghép cặp ELO, bảng xếp hạng & Mùa giải (Seasons).
    2. **Tự do (`3v3`)**: Đội hình 3 Pet, tự động chuyển Pet khi Knockout.
    3. **Thần Vực / Bá Vương (`5v5`)**: Đội hình Công/Thủ 5 Pet, đánh chiếm thứ hạng.
  - **World Boss Raid** (`12,000 HP`, tối đa 20 lượt, 3 lượt/ngày, Giờ Vàng `1.5×`, 3 mốc thưởng sát thương & Bảng xếp hạng) + **Replay Viewer** chia sẻ được.
  - **R18 Combat Studio (`/admin/pokiwar` & `?studio-preview`)**, **Dashboard v64**, **Flow Asset Library (`/admin/assets/flow-library`)**, **Pet Studio Original Library (`/api/admin/pet-studio/original/*`)**, **Operator Session Rotation (`0075`)**, và **86 runtime asset manifests** (`35/35` Pet đã khai báo `layered_parts`, `35` VFX, `5` Arena, `11` Audio; tỷ lệ Pet có cánh `2.9% ≤ 25%`).
  - *Ghi chú Social Worlds*: Các gói thế giới xã hội (`packages/*-world`, `apps/portal-web`, `apps/mobile`, `apps/unity-client`) tiếp tục giữ **đóng băng** theo quyết định kiến trúc của chủ dự án.
- **Cổng kiểm duyệt GĐ4 (Gate 4)**: **ĐÃ QUA** (Server authoritative kiểm tra 100% nước đi qua `pokiwar-combat-core`, xử lý timeout/reconnect 45s/forfeit, `17/17` CI xanh trên `main`).

### Giai đoạn 5: Pre-Production Security Hardening, Chuẩn Hóa SOP v3.4 (11 Bậc × 3 Dạng / 192 Pet) & Phát Hành Stage-2 — *ĐANG TRIỂN KHAI*
- **Đã hoàn thành (Batch 5A — 2026-12-16)**:
  1. **P0 + P1 Bảo mật & Độ tin cậy (`apps/game-runtime` + `crates/aetheria-security` + `apps/pokiwar-web`)**: Bắt buộc Bearer JWT trong `authorize_player_action()` (chặn triệt để IDOR khi thiếu header hoặc sai chủ sở hữu), fail-fast khi thiếu `DATABASE_URL` ở Production + hỗ trợ PostgreSQL TLS (`PgTlsMode` / `DATABASE_TLS_MODE=require` mặc định ở Production) + CA root bundle trong OCI image, giao dịch PostgreSQL nguyên tử (`SELECT ... FOR UPDATE`) cho `claim_world_boss_milestone_atomic`, khóa `X-Forwarded-For` sau `TRUSTED_PROXIES`, giới hạn bộ nhớ `RateLimiter` (`8,192` bucket), kiểm tra `Origin` + single-use WebSocket ticket (`/api/pokiwar/v1/auth/ws-ticket`, chặn `?token=` JWT dài hạn trên URL ở Production), CSPRNG `server_secret_salt`, và bổ sung cấu hình mẫu vào `.env.production.example`.
  2. **Đồng bộ Pet Studio Pipeline & Đổi tên Intake Draft Wave 3**: Đồng bộ 3 script `tools/pet-pipeline/{match-concept-downloads,queue-concept-series,sync-pet-review}.mjs` + luật chibi 3 dạng trong `ADD_PET_SOP.md`; đổi tên dòng draft `metal_ke_kien_tao_01..03` sang `metal_aetherblade_01..03` (**Auronis** / **Valkyron** / **Aetherion**) giữ nguyên trạng thái intake draft (`publishing: null`) và mã SHA-256/R2 gốc chờ hoàn thiện Clean Pass + Layer Rig + Publish trong `/admin/pet-studio`.
- **Chỉ Thị Kiến Trúc Chủ Dự Án — SOP v3.4 (Batch 5B — 2026-12-18 — Bắt buộc áp dụng xuyên suốt mọi gói & tài liệu)**:
  1. **Thống nhất 11 Bậc (`PET_RANKS`) × 3 Dạng Tiến Hóa (`form: 1 | 2 | 3`) + 1 Cấp Độ Chung (`Lv 1..30`)**:
     - Thang bậc duy nhất: `['D', 'C', 'B', 'A', 'S', 'legendary', 'mega', 'mega_s', 'galaxy', 'titan', 'ancient']`.
     - **Bãi bỏ hoàn toàn luật 1 dạng `fixed_legendary`** cho `schema_version: "3.4.0"` và toàn bộ Catalog (`0` dòng đơn dạng). Toàn bộ 64 dòng đã duyệt đều đủ 3 dạng = **192 Pet playable** (`1 D`, `8 C`, `20 B`, `34 A`, `1 S` [`tidecrest_line`]), tiến hóa Dạng 1 → 2 tại `Lv 10` và Dạng 2 → 3 tại `Lv 20` (bảo toàn Cấp độ, EXP, Sao, Cổ Ngữ). Cấm nhầm lẫn `form: 1/2/3` với bậc `basic/s/mega`.
  2. **Cổng Mở Khóa Ultimate**: Nhóm **Sub-S (`D`, `C`, `B`, `A`)** **KHÔNG có Ultimate** ở cả 3 dạng (`Passive + Basic + Elemental + Auto-Rage`); nhóm **S+ (`S..ancient`)** mở khóa Ultimate riêng cho từng dạng `1, 2, 3` tăng tiến theo cả Dạng lẫn 7 bậc S+.
  3. **Kim Tự Tháp Cân Bằng · UI/UX · Game-Feel 11 Bậc (`D` → `ancient`)**:
     - `D/C/B/A`: khung mộc mạc gọn gàng (Đá xám → Đồng tôi → Thép lam → Thạch anh tím), chỉ số & phí tiến hóa thấp (`600‰..1250‰`), VFX/rung lắc tiết chế (`0.25×..0.65×`, cấm sky-dome vũ trụ, không Ultimate).
     - `S → legendary → mega → mega_s → galaxy → titan → ancient`: tăng tiến dải chỉ số, Mana Ultimate (`40 → 65`), Cooldown (`3 → 4`), ngân sách ngọc bàn cờ (`4–6 → 16` ô), khung UI/Thẻ (**Gold Crest → Mythic Amber → Platinum Blade → Astral Silk → Cosmic Nebula → Reactor Titan → Sacred Ancient Mandala**), và cảm giác trận từ `S` (*focal* crest không nuốt màn hình) lên đến `ancient` (*sacred* nhật thực Mandala toàn màn hình!).
- **Hạng mục ưu tiên còn lại (cần thực hiện qua `/admin/pet-studio` & `/admin/assets` theo SOP v3.4)**:
  1. **P0 Cổng SOP Luật 14 (`ui:card_frame_*`, `ui:frame_rank_*` & Board/UI)**: Tạo và duyệt đủ bộ khung thẻ 5 hệ + khung bậc `RANK_VISUAL_TIERS` qua quy trình Pet Studio / Asset Control Tower, publish bundle `board`/`ui` và đồng bộ manifest cục bộ.
  2. **P2 Nội dung Wave 3 & Stage-2 Release**: Hoàn thiện Clean Pass + Layer Rig + Publish cho các dòng 3 dạng mới trong `/admin/pet-studio`, duyệt ảnh Flow/concept tồn đọng trong `/admin/assets/flow-library`, và phát hành **Stage-2 Production** qua Production Admin Portal theo Luật 13 & 14 của SOP v3.4.

---

## 6. Ghi chú hạ tầng chuẩn bị cho Giai đoạn 1

Kiểm tra môi trường hiện tại của workspace (`2026-12-08`):
- Rust toolchain hiện có: `rustc 1.99.1`, `cargo 1.99.1`, target cài sẵn `x86_64-unknown-linux-gnu`.
- Thư viện web sẵn có trong workspace: `pixi.js 8.22.0` (`packages/pixi-scene`).
- Khi mở Giai đoạn 1 (sau khi Gate 0 được duyệt), cần bổ sung target `wasm32-unknown-unknown` (`rustup target add wasm32-unknown-unknown`) và công cụ build WASM (`wasm-pack` hoặc `wasm-bindgen-cli`) để biên dịch `crates/pokiwar-combat-wasm` phục vụ `apps/pokiwar-web`.

---

## 7. Lộ Trình Nâng Cấp Toàn Diện Lên Game Thương Mại Thực Thụ (`Production v2.0 — M1 → M6`)

> **Tài liệu nguồn chi tiết A → Z**: Xem đầy đủ đặc tả toán học `‰`, hệ số Pet, >10.000 tổ hợp ăn ngọc bàn cờ, thiết kế Boss/Chiến Tích/Leo Tháp/Co-op, Banner/Gacha/Pity/Pet Độc Quyền, UX mua đồ tại chỗ, schema PostgreSQL và bộ công cụ Admin LiveOps tại **[full-game-production-plan.md](full-game-production-plan.md)**.

Sau khi hoàn thành nền tảng kỹ thuật 64 dòng 3 dạng = **192 Pet playable** & 192 VFX tách lớp theo **SOP v3.4**, toàn bộ quá trình hoàn thiện thành một trò chơi thương mại thực thụ (đáp ứng đồng thời 3 góc độ **Người chơi**, **Nhà phát triển** và **Nhà quản lý**) được tổ chức thành **6 Milestone khép kín (`M1 → M6`)**:

| Milestone | Trọng tâm kiến trúc & tính năng bàn giao | Các module chịu trách nhiệm | Cổng nghiệm thu cứng |
|---|---|---|---|
| **M1 — Sửa Scroll Admin, Chuẩn 11 Bậc × 3 Dạng & Chiều Sâu RPG / Bàn Cờ 192 Pet** | Sửa dứt điểm toàn bộ lỗi khóa/giật scroll trên `/admin/pokiwar`, `/admin/assets`, `/admin/pet-studio`; hoàn thiện chuẩn **SOP v3.4 (11 bậc `D..ancient` × 3 dạng, Cổng Ultimate Sub-S/S+, Kim Tự Tháp UI/VFX/Game-Feel 11 bậc)**; bổ sung **16+ chỉ số & hệ số `‰` từng Pet** (Crit, Xuyên giáp, Hút máu, Phản đòn, Hệ số Đánh thường/Hệ/Kỹ năng/Phòng thủ/Hồi phục), **10+ Nội tại**, động cơ **`BoardImpact` (>10.000 tổ hợp hình học ăn/hoán/gieo ngọc 8×8)**; hiển thị đầy đủ công thức & sơ đồ ăn ngọc trên Web Client và Combat Studio. | `apps/admin-web`, `crates/pokiwar-combat-core`, `crates/pokiwar-progression`, `packages/pokiwar-catalog`, `crates/pokiwar-balance-sim`, `apps/pokiwar-web` | `cargo test`, `pokiwar-balance-sim` = `0 Balance Flags` trên 192 Pet (64 dòng 3 dạng), Playwright headless xác nhận cuộn mượt 192–390+ dòng & phân bậc Sub-S/S+ rõ ràng. |
| **M2 — Trang Chủ Thánh Địa, Nâng Cấp Pet 5 Tab, Đa Shop & UX Mua Đồ Tại Chỗ** | Màn hình **Trang Chủ Thánh Địa** sống động (Thám hiểm treo máy, Hộp thư, Điểm danh, Chiến Tích), **Quản lý Pet 5 Tab**, **5 Cửa Hàng Đa Tệ**, **Inline Acquisition Drawer** (mua nhanh đúng số lượng thiếu hoặc ghép nguyên liệu **thẳng trên màn nâng cấp Pet** không rời trang + chuyển hướng ải có thanh Breadcrumb quay lại), Càn quét ải 3 sao, và QoL trong trận (*Auto-Hint 5s, Preview vùng ăn ngọc, Tooltip Buff/Debuff, Battle Log, Auto-Battle*). | `apps/game-runtime` (`0005`), `apps/pokiwar-web` | E2E Playwright luồng thiếu nguyên liệu trên màn Pet → mua ngay tại chỗ → tiến hóa/lên cấp thành công, và luồng chuyển hướng ải quay lại đúng Pet. |
| **M3 — Hệ Thống Banner, Gacha, Soft/Hard Pity, Bảo Hiểm 50/50, Pet Độc Quyền & Buildcraft** | Đa Banner (`limited_exclusive`, `standard` có Wishlist, `newbie`, `card_rune`, `friendship`) với **Soft Pity, Hard Pity, Bảo hiểm 50/50, Carry-over Pity, Điểm Spark & Pet Độc Quyền (`banner_exclusive`)**; **Đột phá Tinh Hồn `1★–6★`** và **6 Bộ Cổ Ngữ / Ấn Ký Ngũ Hành (Runes 6 ô — Bộ 2/4 món)** + Duyên phận Sưu tập. | `apps/game-runtime` (`0004`, `0006`), `crates/pokiwar-progression`, `apps/pokiwar-web` | Unit test thống kê 100.000 lượt quay chuẩn Pity/50-50; E2E quay Banner, nhận Pet Độc Quyền, đột phá Sao & lắp đủ bộ Cổ Ngữ. |
| **M4 — Chiến Tích, Ô Đặc Biệt, 18 Trạng Thái, 6 Archetype Boss & Leo Tháp Chiến Thuật** | **Ngọc Bom / Cầu Vồng / Ô Đóng Băng / Hỏa Ngục / Độc Chướng / Ảo Ảnh Boss**; **18 Buff/Debuff** (*Phá Giáp, Vết Thương Sâu, Câm Lặng, Bất Khuất, Ấn Diệt Vong...*); **Hệ Số Chiến Tích (`Battle Merit`) & Uy Áp Cấp Boss**; **6 Archetype Boss** (*Máu Trâu, Sát Thần One-Hit, Bàn Cờ Ảo, Phản Giáp, Hút Linh Lực, Bá Vương Đa Pha*); **Tháp Vô Tận 100+ tầng & 5 Tháp Ngũ Hành tuần** (*Tầng One-Hit máu thấp 0 hồi máu, Khiên Bất Tử, Bom Đếm Ngược, Sinh Tồn 3 Wave*) + Replay mẫu. | `crates/pokiwar-combat-core`, `crates/pokiwar-progression`, `apps/game-runtime` (`0007`), `apps/pokiwar-web` | Test Rust phủ đủ 6 Archetype Boss & 6 luật tầng Tháp; E2E vượt tầng Tháp & xem Replay mẫu. |
| **M5 — Bạn Bè, Mượn Pet Trợ Chiến & Co-op Tổ Đội Đánh Boss Thời Gian Thực (2–3 Người)** | Danh sách Bạn bè, Điểm Tình Bạn, Mượn Pet Trợ Chiến; phòng **WebSocket Co-op Raid (`/ws/pokiwar/v1/coop`)** mời bạn bè đánh chung Boss cấp cao (*Chiến Tích cao vẫn cần phối hợp tổ đội*), **Hợp Kích Tổ Đội**, **Đỡ Đòn Đồng Đội (`CoopGuard`)**, Ping gợi ý ô bàn cờ và AI dự phòng rớt mạng. | `apps/game-runtime` (`0008`), `apps/pokiwar-web` | Test tích hợp 2–3 client WebSocket cùng chinh phục Boss Bá Vương Đa Pha + cộng Điểm Tình Bạn. |
| **M6 — Pokiwar LiveOps Control Tower (`/admin`), Tân Thủ FTUE & Chuẩn Phát Hành** | Thay dashboard legacy bằng **Pokiwar LiveOps Dashboard** (CCU, Economy Sink/Source), các phân hệ `/admin/banners`, `/admin/pve-designer`, `/admin/economy`, `/admin/players` (phát thư quà, tra cứu kho/gacha, kiểm toán Anti-cheat Replay), **Winrate Heatmap** trong `/admin/pokiwar`; hoàn thiện **Tân Thủ FTUE**, 5 khung thẻ SOP Luật 14 (`ui:card_frame_*`) và kiểm định trước phát hành Stage-2. | `apps/admin-web`, `apps/platform-api`, `apps/pokiwar-web` | Toàn bộ Rust/Web/Admin/E2E/Governance CI xanh 100%, vận hành mượt & an toàn Production. |
