# Hằng Số Thời Gian & Cảm Giác Chiến Đấu (`animation-timing.md`)

Trạng thái: **CHỜ DUYỆT CỔNG GIAI ĐOẠN 0**  
File cấu hình máy đọc tương ứng: [`animation-timing.json`](animation-timing.json) (`schema_version: 1`)

Chọn đúng pha cần chỉnh theo [hướng dẫn xem và đo trận đấu](combat-presentation.md). Dùng JSON cho các khoảng thời gian chung. Nhịp riêng của Pet còn phụ thuộc tư thế, mốc tiếp xúc trong clip và cách nối động tác. Giữ tốc độ phát ở 1× khi so sánh.

---

## 1. Tốc độ phát (`playback`)

| Khóa JSON | Mặc định | Khoảng chỉnh | Ý nghĩa & Tác động khi tăng / giảm |
|---|---|---|---|
| `playback.speed_presets` | `[1.0, 1.5, 2.0]` | `0.5 – 3.0` | Các mức tốc độ trên thanh điều khiển góc trận đấu. |
| `playback.hit_stop_speed_scale` | `0.5` | `0.0 – 1.0` | Hệ số co ngắn `hit_stop` khi tăng tốc trận đấu (`1 + (speed - 1) * scale`). Giảm xuống `0` để giữ nguyên lực khựng khung hình kể cả khi tua `2.0×`; tăng lên `1.0` để khựng ngắn nhanh theo tỷ lệ tua. |

---

## 2. Hoán đổi ngọc (`swap`)

| Khóa JSON | Mặc định | Khoảng chỉnh | Easing / Ý nghĩa & Tác động |
|---|---|---|---|
| `swap.duration_ms` | `160` | `100 – 280 ms` | Thời gian 2 viên ngọc trượt đổi chỗ. Nhỏ hơn = tay phản hồi nhanh kiểu tốc chiến; lớn hơn = thấy rõ quỹ đạo đổi chỗ. |
| `swap.reject_bounce_ms` | `140` | `90 – 240 ms` | Thời gian trượt qua rồi bật ngược lại khi đổi ngọc không tạo thành cụm ăn. |
| `swap.easing` | `"easeOutCubic"` | `easeOutCubic / easeOutQuad` | Đường cong giảm tốc khi viên ngọc vào ô đích. |

---

## 3. Nổ ngọc (`match_clear`)

| Khóa JSON | Mặc định | Khoảng chỉnh | Ý nghĩa & Tác động |
|---|---|---|---|
| `match_clear.anticipate_pulse_ms` | `95` | `30 – 140 ms` | Nhịp nháy sáng/phồng nhẹ các viên ngọc sắp nổ để mắt kịp nhận ra cụm nào vừa ăn. Tăng giúp dễ đọc cụm L/T; giảm làm nhịp nổ dứt khoát hơn. |
| `match_clear.burst_ms` | `155` | `90 – 260 ms` | Thời gian vỡ ngọc & tan biến vào hạt sáng. |
| `match_clear.stagger_per_cluster_ms` | `45` | `0 – 100 ms` | Độ lệch pha nếu 1 nước đi ăn 2–3 cụm cùng lúc (tạo cảm giác nổ nối đuôi thay vì nổ bùm một cục). |
| `match_clear.match4_banner_ms` | `310` | `150 – 450 ms` | Thời gian lóe chữ báo cụm đặc biệt (`4 / 5 / L / T`) ngay tại `anchor_cell`. |

---

## 4. Phản ứng khi ăn ngọc (`energy_orb`)

Sau nhịp gồng của từng cụm, Pet phản ứng tại chỗ ngay khi ngọc tan. Các phản ứng đan vào nhau khi có nhiều cụm. Vẫn cho ngọc mới rơi và cho Pet vào thế đánh khi hiệu ứng chưa tan hết. Mỗi khung xương có động tác riêng cho năm loại ngọc. Thời gian lấy đà và hồi thế còn phụ thuộc hệ, kiểu di chuyển và tốc độ trong catalog.

| Khóa JSON | Mặc định | Khoảng chỉnh | Ý nghĩa & Tác động |
|---|---|---|---|
| `energy_orb.flight_ms` | `260` | `160 – 450 ms` | Thời gian cộng hưởng từ các ô được đánh dấu tới Pet khi dùng Ultimate đếm ngọc. |
| `energy_orb.stagger_per_orb_ms` | `35` | `15 – 75 ms` | Giữ để đọc cấu hình cũ. Không tạo độ trễ khi ăn ngọc. |
| `energy_orb.arc_height_px` | `64` | `20 – 120 px` | Độ vồng đường đi của hiệu ứng cộng hưởng Ultimate. |
| `energy_orb.bar_flash_ms` | `120` | `60 – 220 ms` | Nhịp sáng của thanh khi nhận số liệu từ Combat Engine. |

---

## 5. Cut-in Thẻ Bài (`card_cutin`)

| Khóa JSON | Mặc định | Khoảng chỉnh | Ý nghĩa & Tác động |
|---|---|---|---|
| `card_cutin.enter_ms` | `180` | `100 – 300 ms` | Thời gian thẻ Ultimate dạng đứng trượt vào từ phía Pet. Đòn Nộ không hiện thẻ. |
| `card_cutin.hold_ms` | `420` | `220 – 700 ms` | Tham gia tính thời lượng cộng hưởng và hồi thế dự phòng. Mặt thẻ chỉ hiện hình. |
| `card_cutin.exit_ms` | `160` | `90 – 280 ms` | Khóa cấu hình được giữ lại. Web hiện ẩn thẻ theo sự kiện, không chờ thêm khoảng này. |
| `card_cutin.backdrop_dim_alpha` | `0.55` | `0.2 – 0.8` | Độ tối nền phía sau khi Cut-in xuất hiện để làm nổi bật thẻ bài. |

---

## 6. Biến đổi màu ngọc & Hút tài nguyên (`gem_transform`, `resource_drain`)

| Khóa JSON | Mặc định | Khoảng chỉnh | Ý nghĩa & Tác động |
|---|---|---|---|
| `gem_transform.wave_ms` | `240` | `140 – 400 ms` | Thời gian sóng ánh sáng quét qua từng viên ngọc biến màu (`prism_shift`). |
| `gem_transform.flash_ms` | `140` | `80 – 250 ms` | Chớp lóe ngay lúc viên ngọc đổi sang màu mới. |
| `gem_transform.stagger_per_cell_ms` | `18` | `0 – 45 ms` | Độ trễ lan truyền giữa các viên bị biến đổi để thấy hiệu ứng gợn sóng từ trái sang phải. |
| `resource_drain.flight_ms` | `300` | `180 – 500 ms` | Thời gian luồng năng lượng bị hút bay từ thanh đối thủ về thanh người dùng (`siphon_fang`). |
| `resource_drain.stagger_ms` | `40` | `15 – 90 ms` | Độ trễ giữa hạt Mana và hạt Nộ khi hút cùng lúc. |

---

## 7. Hành động Pet (`pet_action`)

Ở cùng tốc độ phát, mỗi đòn trong liên kích giữ nguyên thời lượng từ `pet_action_started` đến `damage_impact` như khi đánh riêng. Sau khi chạm, Pet tiếp đà sang thế chuẩn bị của đòn sau. Lưu mốc lấy đà đã hiển thị trong lúc chuyển thế. Khi bắt đầu phát chiêu, đi tiếp từ mốc này đến `wind` với cùng thời lượng. Không phát lại đoạn đầu khi hai đòn trùng nhau. Chỉ về vị trí chờ khi kết thúc chuỗi. Nếu đổi từ cận chiến sang chiêu tầm xa, Pet có thể lượn ra lấy khoảng cách ngay trong lượt đánh.

Chạy `measure-duel.mjs --capture CAPTURE_DIR --check-cadence --check-links` trên bản ghi 60 fps có cùng đòn ở cả hai vị trí. Kiểm tra riêng số khung hình ra chiêu, trạng thái của Pet và quãng đường di chuyển giữa các lần chạm. Một đòn đánh từ xa có thể bắt đầu ở vị trí ban đầu.

| Khóa JSON | Mặc định | Khoảng chỉnh | Ý nghĩa & Tác động |
|---|---|---|---|
| `pet_action.windup_ms` | `140` | `70 – 240 ms` | Với rig Blender, dùng giá trị lớn hơn giữa mốc lấy đà của clip và thông số này trước khi điều chỉnh theo động tác, hệ và hình thể. |
| `pet_action.focus_ms` | `145` | `0 – 1000 ms` | Pet chuyển dần từ nhịp thở hoặc tư thế tiếp đà sang tư thế chuẩn bị của mỗi đòn Kiếm hoặc Ngũ Hành có rig Blender. |
| `pet_action.settle_ms` | `105` | `0 – 800 ms` | Sau đòn cuối, cả hai Pet trở lại nhịp thở trong khi số sát thương mờ dần. Bỏ qua khi hạ gục. |
| `pet_action.lunge_ms` | `120` | `70 – 220 ms` | Thời gian Pet lao tới mục tiêu (cho đòn Kiếm / cận chiến). |
| `pet_action.cast_pose_ms` | `220` | `120 – 360 ms` | Thời gian giữ dáng tung phép/chưởng cho đòn Ngũ Hành hoặc Thẻ Bài. |
| `pet_action.recover_ms` | `180` | `100 – 300 ms` | Thời gian Pet lướt về vị trí đứng ban đầu sau khi va chạm. |
| `pet_action.lunge_distance_px` | `96` | `40 – 160 px` | Quãng đường lao tới phía đối thủ khi đánh thường. |

---

## 8. Va chạm, Hit-stop & Rung màn hình (`impact`)

| Khóa JSON | Mặc định | Khoảng chỉnh | Ý nghĩa & Tác động |
|---|---|---|---|
| `impact.hit_stop_light_ms` | `45` | `20 – 80 ms` | Khựng khung hình cho đòn đánh nhỏ (ăn 3 Kiếm/Ngũ Hành wave 1). |
| `impact.hit_stop_medium_ms` | `65` | `40 – 110 ms` | Khựng khung hình cho đòn 4/5/L/T hoặc combo cao. |
| `impact.hit_stop_heavy_ms` | `95` | `60 – 160 ms` | Khựng khung hình cho Thẻ Bài nổ sát thương lớn (`crimson_nova`). |
| `impact.screen_shake_ms` | `180` | `100 – 320 ms` | Thời gian sân đấu rung nhẹ sau va chạm. |
| `impact.shake_px_light` | `4` | `1 – 8 px` | Biên độ rung (px) của tier `Light`. |
| `impact.shake_px_medium` | `8` | `4 – 14 px` | Biên độ rung (px) của tier `Medium`. |
| `impact.shake_px_heavy` | `14` | `8 – 24 px` | Biên độ rung (px) của tier `Heavy`. |
| `impact.damage_number_pop_ms` | `650` | `400 – 950 ms` | Thời gian số sát thương nảy lên rồi mờ dần (chạy song song nền, không chặn rơi ngọc sau `hit_stop`). |
| `impact.hit_flash_ms` | `110` | `60 – 200 ms` | Chớp trắng/đỏ trên Pet trúng đòn. |
| `impact.vfx_linger_ms` | `220` | `120 – 400 ms` | Thời gian VFX va chạm tan hết trên mục tiêu. |

---

## 9. Rơi ngọc & Đổ liên hoàn (`board_refill`, `cascade`)

| Khóa JSON | Mặc định | Khoảng chỉnh | Ý nghĩa & Tác động |
|---|---|---|---|
| `board_refill.fall_ms` | `200` | `100 – 350 ms` | Một đồng hồ chung cho toàn đợt. Ngọc cũ và ngọc mới rơi cùng lúc và chạm đích cùng khung hình. Số hàng chỉ xác định quãng đường. |
| `board_refill.bounce_settle_ms` | `65` | `30 – 130 ms` | Độ nảy nhẹ khi viên ngọc chạm đáy ô, tạo cảm giác "nặng tay" như Pokiwar. |
| `cascade.pause_between_waves_ms` | `55` | `50 – 220 ms` | Khoảng lặng cực ngắn sau khi ngọc chạm đáy để mắt nhận ra cụm mới vừa tự khớp trước khi nổ wave tiếp theo. |
| `cascade.tally_ms` | `410` | `0 – 900 ms` | Tổng kết một lần trước chuỗi tấn công, ngay khi bàn ẩn. |
| `cascade.tally_stagger_ms` | `85` | `0 – 150 ms` | Độ lệch giữa hai loại ngọc trên hàng tổng kết. |

Các sự kiện `gems_fell` và `gems_spawned` cùng nhóm dùng chung tiến độ rơi. Trong mỗi cột, đặt sẵn ngọc mới thành một dải phía trên mép bàn, mỗi viên cách nhau một ô. Sau khi lấp đầy, dùng chung một nhịp nảy trước khi kiểm tra đợt tiếp theo. Các đợt chỉ cộng tài nguyên không cần chờ hàng tổng kết.

---

## 10. Deadlock, Lượt đi & Nhịp thở Pet (`deadlock`, `turn`, `pet_idle`)

| Khóa JSON | Mặc định | Khoảng chỉnh | Ý nghĩa & Tác động |
|---|---|---|---|
| `deadlock.banner_ms` | `450` | `250 – 750 ms` | Thời gian hiện thông báo "Hết nước đi — Đang xáo bàn!". |
| `deadlock.shuffle_ms` | `320` | `180 – 520 ms` | Thời gian 64 viên ngọc bay/xoay về vị trí mới. |
| `turn.extra_turn_banner_ms` | `355` | `300 – 800 ms` | Thời gian hiện banner "THÊM LƯỢT!" khi ăn 4/5/L/T. |
| `turn.handoff_pause_ms` | `145` | `100 – 400 ms` | Nhịp nghỉ chuyển quyền điều khiển giữa Người chơi và AI. |
| `turn.ai_think_delay_ms` | `640` | `150 – 800 ms` | Khoảng đọc bàn trước khi máy chọn nước đi. Người chơi có thể thao tác ngay khi được trả lượt. |
| `pet_idle.breath_cycle_ms` | `2200` | `1400 – 3200 ms` | Chu kỳ hít thở nhẹ (scale Y) liên tục khi Pet đứng chờ lượt. |
| `pet_idle.breath_scale_y` | `0.035` | `0.015 – 0.06` | Biên độ phồng/xẹp nhịp thở (3.5%). |
| `pet_idle.float_cycle_ms` | `2600` | `1600 – 3800 ms` | Chu kỳ nhún/lơ lửng nhẹ (dùng cho Pet bay hoặc chuyển động phụ). |
| `pet_idle.float_amplitude_px` | `6` | `2 – 14 px` | Biên độ nhún/lơ lửng theo trục dọc (px). |

---

## 11. Âm thanh phản hồi theo chuỗi Combo (`audio`)

| Khóa JSON | Mặc định | Khoảng chỉnh | Ý nghĩa & Tác động |
|---|---|---|---|
| `audio.combo_pitch_step_semitones` | `1.5` | `0.5 – 2.5` | Số nửa cung (semitones) tăng thêm cho tiếng nổ ngọc ở mỗi tầng `combo_index` (`wave 1 = +0`, `wave 2 = +1.5`, `wave 3 = +3.0`, ...). |
| `audio.combo_pitch_max_semitones` | `12.0` | `6.0 – 18.0` | Trần tăng cao độ tối đa (1 quãng tám = 12 semitones) để tiếng combo dài không bị chói tai. |
| `audio.match_sfx_gain` | `0.85` | `0.0 – 1.0` | Âm lượng tiếng nổ ngọc. |
| `audio.impact_sfx_gain` | `0.95` | `0.0 – 1.0` | Âm lượng tiếng va chạm & kỹ năng Thẻ Bài. |
