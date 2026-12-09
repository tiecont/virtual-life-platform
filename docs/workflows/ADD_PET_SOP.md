# **SOP v3.2: HỆ THỐNG QUẢN LÝ TOÀN BỘ GAME ASSETS & SẢN XUẤT PET CHUẨN POKIWAR**

## ***Universal Asset Versioning • 2-Stage Promotion (Local Publish \-\> Prod Release) • Dynamic Prompt Compiler • R2 Immutable Bundles • PostgreSQL • Admin Portal***

Tài liệu quy chuẩn toàn diện (Single Source of Truth) cho toàn bộ vòng đời quản lý, versioning, đóng gói và phát hành 2 chặng cho TOÀN BỘ tài nguyên game (Pet, VFX, Audio, Arena, Board, UI, Item), tích hợp dây chuyền thiết kế, sinh prompt động và kiểm định Pet chuẩn Pokiwar bản web Flash gốc.

* **Phân vai vận hành:**  
  * **Người phát triển (Creative Director / Live-Ops Admin):** Ở **Local Admin Portal**, tạo/upload và tối ưu mọi loại assets game (`pet`, `vfx`, `audio`, `arena`, `board`, `ui`, `item`) kèm versioning rồi bấm **Publish Bundle** đẩy lên Cloudflare R2. Sau khi code Production sẵn sàng, vào **Production Admin Portal** kiểm tra Compatibility Gate và bấm **Release (Go Live)** hoặc **Rollback**.  
  * **Admin Portal Dual-Mode (ADMIN\_ASSET\_MODE \= local \| production):** Một ứng dụng duy nhất chạy theo 2 chế độ an toàn: Chế độ `local` gồm Universal Asset Manager (`/admin/assets`) quản lý toàn bộ tài nguyên game và Pet Production Studio (`/admin/pet-studio`) chuyên dụng cho Pet \-\> upload raw lên R2 `intake/`, chạy pipeline tối ưu local, kiểm thử Sandbox và Publish Bundle (kèm `manifest.json`) lên R2 `bundles/` (tuyệt đối không kết nối/ghi PostgreSQL Production); Chế độ `production` khóa toàn bộ thao tác ghi ổ đĩa/CLI, mở Release Control Tower quét các bundle mới từ R2, tự động chạy Compatibility Gate, cho phép Release đơn lẻ / Batch Release nguyên tử vào PostgreSQL Production, quản lý lịch sử phiên bản và Rollback 1 chạm.  
  * **AI Coding Agent:** Triển khai hệ thống quản lý assets đa thể loại & Pet Studio, vận hành dây chuyền đóng gói trên máy local (Bước 0–7 cho Pet hoặc optimizer chuẩn cho các asset khác: đồng bộ cache theo `sha256` từ R2 về `.asset-cache/`, chạy pipeline đóng gói ra `assets/runtime/`, kiểm định schema, mô phỏng 20 trận headless); chỉ thực thi xuất Bundle lên R2 khi có lệnh Publish và tuyệt đối không tự ý ghi vào PostgreSQL Production.

# **MỤC LỤC**

* **PHẦN 1:** Hệ thống Phân bậc Pokiwar (10 Hạng mục) & Chuẩn hóa Vòng đời 8 Chặng  
* **PHẦN 2:** DNA Đồ họa Flash Vector, Quy trình Assets 2-Pass & Bản đồ Tài nguyên  
* **PHẦN 3:** Kiến trúc Dynamic Prompt Compiler (7 Trục Sáng Tạo & Biên Dịch 2 Tầng)  
* **PHẦN 4:** Kiến trúc Quản Lý & Versioning Toàn Bộ Game Assets (Universal Asset Model • Lưu trữ 3 Tầng • manifest.json • PostgreSQL Schema • Blueprint v3.2)  
* **PHẦN 5:** Đặc Tả Admin Portal Dual-Mode (Universal Asset Manager • Pet Production Studio • Production Release Control Tower & API Contract)  
* **PHẦN 6:** Quy Trình Vận Hành Local \-\> Production (Bước 0–7, Publish Bundle & Prod Release), Mẫu Lệnh Giao Việc & 14 Điều Luật Cứng cho AI Agent

# **PHẦN 1: HỆ THỐNG PHÂN BẬC POKIWAR (10 HẠNG MỤC) & VÒNG ĐỜI 8 CHẶNG**

## **1.1. Hai nhánh phát triển cốt lõi: Tiến hóa (evolvable) vs. Ngoại hình cố định (fixed\_legendary)**

Hệ thống Pet chuẩn Pokiwar tách cứng thành 2 nhánh ngay từ cấu trúc dữ liệu:

* **Nhánh 1 — Tiến hóa đổi dáng (evolvable):** Chỉ áp dụng cho **Hệ Căn Bản (Pet Thường cấp 1 \-\> 2 \-\> 3\)**. Mỗi bậc có `pet_id` và file sprite riêng, tiến hóa thông qua lên cấp và Đá Ngũ Hành.  
* **Nhánh 2 — Ngoại hình cố định (fixed\_legendary):** Áp dụng cho **tất cả các bậc từ Pet S trở lên** (Pet S, Huyền Thoại, Mega, Mega S, Galaxy, Galaxy Đột Phá, Titan, Ancient, Đặc biệt/Fantasy). Không tiến hóa đổi hình dáng; sức mạnh tăng qua Tăng Sao (Siêu tiến hóa), Đột phá kỹ năng, Linh Thể, Hồn Hộ Vệ và nâng cấp Thẻ Bài. Cấp sao chỉ thay đổi lớp hào quang (Aura) / viền khung ở UI, không đổi sprite gốc. Các biến thể (Mega vs. Mega S, Galaxy vs. Galaxy Đột Phá) là thực thể `pet_id` độc lập.

## **1.2. Bản đồ 10 Hạng mục Pet & Ngôn ngữ Thiết kế Riêng Biệt**

| Mã Tier (tier) | Tên Hạng mục | Nhánh | Ngôn ngữ tạo hình & Ngân sách chi tiết (Tier Budget) | Ví dụ định hướng (Đa số KHÔNG cánh) |
| :---- | :---- | :---- | :---- | :---- |
| `common_1, common_2, common_3` | **1\. Hệ Căn Bản (Pet Thường)** | `evolvable` | Tỷ lệ gọn tròn 1.5–2.2 đầu, thân thiện, ít giáp, nổi bật đặc trưng sinh học tự nhiên (lông, vỏ đá, lá, vây cá, đốm lửa). Tối đa 3 màu chính. | Cáo lửa, thạch hổ, rùa mầm cây, cua sắt, tinh linh nấm, slime nguyên tố. |
| `S` | **2\. Pet S** | `fixed_legendary` | Khởi đầu nhóm cao cấp: sắc nét, nhỏ gọn nhưng giàu cá tính, có 1 đạo cụ/vũ khí gọn hoặc giáp vai tinh gọn. Cấm gắn vòng thiên hà hay hào quang quá lớn. | Bọ ngựa pha lê, tiểu kiếm sĩ thú nhân, sói băng bọc giáp chân, phù thủy đèn lồng. |
| `legendary` | **3\. Huyền Thoại** | `fixed_legendary` | Mang sắc thái thần thoại & biểu tượng nguyên tố thuần khiết. Uy nghiêm nhờ dáng đứng, hoa văn cổ ngữ trên thân và vật thể nguyên tố xoay quanh. | Kỳ lân sừng pha lê, hồ ly chín đuôi, rồng phương Đông không cánh, cự quy cõng đền cổ. |
| `mega` | **4\. Mega** | `fixed_legendary` | Đẩy mạnh tính sắc bén và vũ trang sinh học. Thân hình gọn gàng, góc cạnh, vuốt/sừng/gai phát triển mạnh, khí chất chiến thú thuần chiến đấu. | Hổ chiến bọc vuốt plasma, linh miêu lưỡi đao, cá mập ngư lôi, chiến binh sói giáp gai. |
| `mega_s` | **5\. Mega S** | `fixed_legendary` | Mảnh mai, tinh xảo và mang tính siêu nhiên/ma thuật hơn Mega thường. Độ tương phản cao, thêm dải lụa năng lượng, vương miện hoặc pháp khí/nhạc cụ. | Hải yêu cổ cầm, vũ công song luân lửa, tử thần lưỡi hái bóng tối, kiếm cơ băng giá. |
| `galaxy` | **6\. Galaxy** | `fixed_legendary` | Đỉnh cao phong cách Flash Tiên hiệp – Vũ trụ. Nhân hình/bán nhân 4.5–5.5 đầu hoặc cự thú tối tân; **bất đối xứng táo bạo**, vũ khí ngoại cỡ, dải lụa dài và ấn chú/hào quang sau lưng. | Ma kiếm sĩ tay cự giáp quái thú, con rối điều khiển dây tơ, pháp sư hút năng lượng, cung thủ tinh linh. |
| `galaxy_awakened` | **7\. Galaxy Đột Phá** | `fixed_legendary` | Phiên bản Thức Tỉnh độc lập: giáp nứt lộ lõi ánh sáng cực gắt, vũ khí biến dạng lớn hơn, ấn trận thiên hà phía sau đậm nét hơn bản Galaxy gốc. | Dạng thức tỉnh năng lượng vũ trụ của các Galaxy chủ lực. |
| `titan` | **8\. Titan** | `fixed_legendary` | Cảm giác "Nặng – Bất khả xâm phạm – Khổng lồ thu nhỏ". Khối hình học dày, vai cực rộng, khớp đá/cơ khí lộ rõ, lõi lò phản ứng phát sáng ở ngực/vai. | Cự nhân dung nham, pháo đài cơ khí hai vai gắn đại bác, kỵ sĩ khiên tháp cổ đại. |
| `ancient` | **9\. Ancient (Cổ Đại)** | `fixed_legendary` | Siêu thực, thoát ly hình dáng người/thú thường. Cấu trúc đối xứng thần thánh hoặc hình học thiêng liêng (vòng sao đồng tâm, nhiều tay, thiên nhãn, nhật nguyệt). | Thần thú gắn vòng chân lý, thái cực song sinh Âm–Dương, thiên nhãn tinh cầu, thần long ấn chú. |
| `special_fantasy` | **10\. Đặc biệt / Fantasy** | `fixed_legendary` | Phá cách theo chủ đề văn hóa/mùa lễ hội để làm phong phú Album (cổ trang tiên hiệp, lễ hội, cướp biển, cyberpunk, tri ân sinh vật kinh điển). | Nhân vật cổ trang tiên hiệp, chiến binh lễ hội, linh thú chủ đề sự kiện. |

## **1.3. Quy tắc vào trận: Xuất hiện đồng thời (simultaneous\_idle) — KHÔNG có Spawn**

* Hai Pet của phe ta và phe địch **đứng sẵn đồng thời ở hai bên bàn cờ** ngay khi kết thúc chuyển cảnh mở màn và lập tức chạy hoạt ảnh chờ lượt (`Idle`).  
* **Hệ quả kỹ thuật bắt buộc:** Loại bỏ hoàn toàn trạng thái `Spawn`, hoạt ảnh `spawn` và âm thanh `spawn` riêng của từng Pet khỏi State Machine, Blueprint và Admin Portal. Hệ thống chỉ phát 1 âm thanh mở trận dùng chung (`sfx_battle_start`).

## **1.4. Toàn bộ 8 chặng vòng đời chuẩn của 1 Pet**

1. **Ngoài trận – Album / Chưa sở hữu:** Bóng đen (`silhouette`), hệ Ngũ Hành, bậc hiếm và gợi ý nguồn thu thập.  
2. **Ngoài trận – Kho Pet & Đội hình:** Chân dung (`portrait_128`), khung phẩm chất/sao, hoạt ảnh `Idle` ở trang chi tiết.  
3. **Ngoài trận – Nâng cấp sức mạnh:** Tiến hóa đổi sang `pet_id` mới (`evolvable`) hoặc Đột phá / Tăng sao / Bật lớp Aura (`fixed_legendary`).  
4. **Trong trận – Chờ lượt (Idle & Status):** Chuyển động thở/lơ lửng/vẫy đuôi-dải lụa liên tục \+ hiển thị lớp `back_aura` xoay nhẹ \+ biểu tượng hiệu ứng (Khiên, Bỏng, Đóng băng, Choáng, Hào quang đầy Nộ).  
5. **Trong trận – Đánh thường (Normal Attack):** Kích hoạt khi ghép ngọc Kiếm. Gồm 2 kiểu: **Cận chiến** (lao tới \-\> đánh \-\> `hit-stop` \-\> lùi về) hoặc **Tầm xa** (gồng nhẹ \-\> bắn đạn/tia năng lượng từ `cast_origin` \-\> nổ tại `hit_center` mục tiêu).  
6. **Trong trận – Hấp thụ tài nguyên (Resource Absorb):** Hạt năng lượng bay từ ngọc Khiên/Mana/Nộ vừa nổ về phía Pet \-\> Pet lóe sáng hấp thụ hoặc dựng lớp VFX khiên.  
7. **Trong trận – Kích hoạt Thẻ Bài / Đánh Nộ (Skill Card):** Tối nền màn hình \-\> Trượt ảnh Thẻ Bài (`Card Cut-in`) \+ tên chiêu \+ SFX \-\> Pet vào tư thế `Cast` \-\> Tác động bàn cờ (`Board Mutation`) \-\> Bắn VFX chiêu thức \-\> Rung màn hình \+ nhảy số sát thương.  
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

70% hiệu ứng thuộc **Thư viện Dùng Chung** (5 khung thẻ bài Ngũ Hành, bộ Motion Presets theo body\_plan, gói VFX 5 hệ, gói SFX mặc định 5 hệ, từ điển Board Mutation Primitives). Danh mục Assets đầu vào cho mỗi Pet mới:

| STT | Chặng vòng đời | Asset đầu vào (Lưu trên R2 intake/\<pet\_id\>/, khai báo r2\_key trong blueprint.json) | Loại | Bắt buộc | Nguồn sinh từ Dynamic Compiler |
| :---- | :---- | :---- | :---- | :---- | :---- |
| 1 | Duyệt thần thái & Lưu trữ gốc | `concept_raw.png` | Ảnh 2D | Khuyên lưu | Sinh bằng prompts/01\_concept.txt (Bước 1A). |
| 2 | Idle, Đánh thường, Hit, Faint, Victory, Album, Kho | `core_body_raw.png` | Ảnh 2D | **Bắt buộc** | Sinh bằng prompts/02\_clean\_pass.txt từ concept\_raw.png. Agent tách nền bằng BiRefNet/RMBG-2.0 sinh sprite.webp, portrait\_128.webp, silhouette.webp. |
| 3 | Hào quang nền xoay/phát sáng riêng | `back_aura_raw.png` | Ảnh 2D | Tùy chọn (Galaxy/Ancient) | Tách lớp vòng ấn/vầng sáng nền để render chế độ Additive sau lưng Pet (hoặc trỏ ID từ kho aura\_vfx dùng chung). |
| 4 | Chuyển động đa lớp (Vũ khí, dải lụa, đuôi, cánh) | `parts/body.png, parts/weapon.png, parts/ribbon.png...` | Ảnh 2D tách lớp | Tùy chọn (Pet S+) | Cắt nhanh 2–4 lớp từ core\_body\_raw.png bằng Krita/Photoshop để gắn rig chuyển động độc lập. |
| 5 | Tiến hóa đổi dáng (Chỉ Pet Thường) | `<id>_02, <id>_03 (thư mục intake riêng)` | Ảnh 2D | Chỉ evolvable | Sinh bằng prompts/03\_evolution.txt (Img2Img kế thừa mặt & bảng màu cấp trước). |
| 6 | Bật Thẻ Bài kỹ năng (Card Cut-in) | `cards/<skill_id>_art.png` | Ảnh 2D (16:9 / 4:3) | **Bắt buộc (có fallback)** | Sinh bằng prompts/04\_skill\_card.txt kèm ảnh tham chiếu core\_body\_raw.png. Agent tự ghép khung Ngũ Hành \+ chi phí. |
| 7 | Đánh thường (Ăn ngọc Kiếm) | `audio/attack_normal.wav` | Âm thanh SFX | Tùy chọn (Fallback hệ) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4A (0.4s–0.8s, khớp chất liệu material). |
| 8 | Kích hoạt Thẻ Bài / Tung Nộ | `audio/skill_<skill_id>.wav` | Âm thanh SFX/Cry | **Khuyên bắt buộc Pet S+** | Sinh bằng prompts/05\_audio\_sfx.txt mục 4B (1.0s–1.8s). |
| 9 | Trúng đòn (Hit) | `audio/hit_voice.wav` | Âm thanh Voice/SFX | Tùy chọn (Fallback) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4C (0.25s–0.5s). |
| 10 | Gục ngã (Faint) | `audio/faint.wav` | Âm thanh Voice/SFX | Tùy chọn (Fallback) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4D (0.6s–1.2s). |
| 11 | Chiến thắng (Victory) | `audio/victory.wav` | Âm thanh Voice/SFX | Tùy chọn (Fallback) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4E (0.7s–1.3s). |
| 12 | Toàn bộ dữ liệu, trục thiết kế & kịch bản trận | `blueprint.json` | JSON v3.0 | **Bắt buộc** | Admin Portal tự khởi tạo sẵn 80% trong Git repo, bạn hoàn thiện chỉ số, execution\_sequence và liên kết r2\_key. |

*\*Toàn bộ file ảnh .png và âm thanh .wav đầu vào được upload lên Cloudflare R2 từ Admin Portal (không commit file nhị phân vào Git); chỉ blueprint.json và prompts/\*.txt nằm trực tiếp trong Git repo.\**

# **PHẦN 3: KIẾN TRÚC DYNAMIC PROMPT COMPILER (7 TRỤC SÁNG TẠO & BIÊN DỊCH 2 TẦNG)**

Thay vì dùng các mẫu prompt cố định gây đồng phục hóa, toàn bộ quá trình sinh prompt (ảnh \+ thẻ bài \+ âm thanh) được vận hành bởi **Dynamic Pet Prompt Compiler** gồm **7 Trục Thông Số** và **2 Tầng Biên Dịch**.

## **3.1. Bộ 7 Trục Thông Số Đầu Vào (Đầu vào cho UI Admin Portal)**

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

### **Trục 2 — Cấp bậc (tier)**

Chọn 1 trong 10 mã tại Bảng 1.2 (`common_1, common_2, common_3, S, legendary, mega, mega_s, galaxy, galaxy_awakened, titan, ancient, special_fantasy`).

* **Quy tắc tự động (Tier Budget Guardrail):**  
  * `common_1/2/3`: Bắt buộc `progression_type = "evolvable"`, tối giản 3 màu, cấm vòng thiên hà/hào quang lớn.  
  * `S`: Bắt buộc `fixed_legendary`, độ chi tiết vừa đủ sắc nét, tối đa 1–2 mảnh năng lượng nhỏ bay kèm, cấm hào quang quá lớn để giữ khoảng trống phân cấp cho Mega/Galaxy.  
  * `mega / mega_s`: Mở khóa giáp vũ trang sinh học sắc nhọn hoặc dải lụa siêu nhiên, độ tương phản cao.  
  * `galaxy / galaxy_awakened / titan / ancient`: Mở khóa luật bất đối xứng cực đoan, viền vàng/bạc tinh xảo, lõi trắng phát quang cực mạnh và `back_aura` ấn trận/vầng sáng phía sau.

### **Trục 3 — Chất liệu chủ đạo (material) — Tác động cả Hình ảnh lẫn Âm thanh SFX**

| Mã (id) | Tên hiển thị | Từ vựng Hình ảnh biên dịch | Từ vựng Âm thanh SFX tự động ghép |
| :---- | :---- | :---- | :---- |
| `crystal` | Tinh thể / Pha lê | `sharp angular faceted translucent crystal plates, internal glowing energy veins, crisp prismatic specular highlights` | `resonant crystal chime, sharp glass-blade slice, sparkling gem shatter` |
| `organic` | Sinh học (Lông/Vảy/Lá) | `sleek stylized fur/scales/botanical plates, razor-pointed tufts, glossy natural vector shading` | `ferocious swift claw swipe, crisp elemental whoosh, nimble creature cry` |
| `armored_metal` | Giáp cổ / Kim loại | `ornate segmented polished alloy armor with crisp metallic filigree trim, sharp beveled edges (no dirty scratches)` | `sharp metallic blade clang, heavy armored impact, resonant steel ring` |
| `pure_energy` | Năng lượng thuần khiết | `luminous elemental spirit body formed of stylized hard-edged plasma/flame/water streams, blinding white-core luminance` | `crackling plasma surge, ethereal resonant chime, high-voltage energy burst` |
| `mecha` | Cơ khí / Công nghệ | `thick interlocking geometric mecha plates, visible precision joints, glowing reactor cores and visor optics` | `hydraulic servo punch, heavy bass mechanical slam, charging laser hum` |
| `shadow_cloth` | Vải lụa / Bóng tối / Rối | `flowing elongated razor-tipped silk ribbons, ornate dark cloth folds, ethereal floating threads or spirit seals` | `eerie silk whip snap, hollow spectral echo, ominous mystical bell` |

### **Trục 4 — Hình thể & Khung chuyển động (body\_plan) — Ánh xạ thẳng vào Motion Preset**

| Mã (id) | Tên hiển thị | Tỷ lệ & Tư thế biên dịch | Motion Preset Client |
| :---- | :---- | :---- | :---- |
| `starter_critter` | Thú nhỏ gọn (Chibi) | 1.5–1.8 đầu, thân tròn gọn, mắt to biểu cảm, đứng 4 chân hoặc nhún nhẹ. | `motion_critter_hop` |
| `agile_quadruped` | Dã thú bốn chân sắc bén | Dáng thú săn mồi thanh thoát (hổ, sói, cáo, linh miêu), không chibi, tư thế vồ hoặc lao chéo. | `motion_quadruped_prowl` |
| `insectoid_armored` | Côn trùng / Giáp xác chiến | Thân phân đốt sắc cạnh (bọ ngựa, bọ cạp, bọ cánh cứng), chân mảnh gác mũi, lưỡi càng sắc. | `motion_insect_dart` |
| `celestial_humanoid` | Nhân hình Tinh Linh | Tỷ lệ 3.5–4.2 đầu kiểu 2D JRPG, dáng lơ lửng thanh thoát, mắt sáng sắc lạnh, giáp tinh xảo. | `motion_hover_warrior` |
| `xuanhuan_avatar` | Thần Chiến / Ma Thần Á Đông | Tỷ lệ 4.5–5.5 đầu kiểu Shadow Sword (đầu nhỏ sắc, tóc dựng dài bồng bềnh, chân thon kết thúc mũi giáp nhọn chữ V, đứng choãi rộng). | `motion_avatar_stance` |
| `mystic_puppeteer` | Pháp sư / Tiên tử / Rối ma | Tỷ lệ 2.8–3.5 đầu, trang phục lụa dài bay lượn, cầm pháp khí/đèn lồng/dây tơ điều khiển. | `motion_mystic_float` |
| `heavy_titan` | Cự nhân / Hiệp sĩ trọng giáp | Khối hình học đầm chắc, vai cực rộng, trụ vững nặng nề, khiên tháp hoặc trọng pháo. | `motion_titan_heavy` |
| `serpentine_dragon` | Rồng Đông Á / Linh xà | Thân uốn lượn chữ S gọn trong khung vuông, không chân hoặc chân ngắn, bờm và vây sắc bén. | `motion_serpent_coil` |
| `floating_entity` | Thực thể nguyên tố lơ lửng | Không chân (hồn lửa, thủy linh, tinh cầu cổ đại), thân kết thúc bằng xoáy năng lượng hoặc dải sáng. | `motion_entity_orbit` |
| `duo_rider` | Song sinh / Kỵ sĩ & Rối | Hai thực thể phối hợp thành 1 khối thống nhất (tiểu tinh linh cưỡi cự thú hoặc pháp sư kèm rối chiến sau lưng). | `motion_duo_sync` |

### **Trục 5 — Điểm neo bóng dáng (silhouette\_anchor) — Luật Chống Spam Cánh**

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

### **Trục 6 — Khí chất (vibe)**

Chọn 1 trong 6 sắc thái: `fierce_agile` (Sắc lạnh – Nhanh nhẹn), `regal_mystic` (Thần bí – Cao quý), `brutal_heavy` (Cuồng bạo – Nặng nề), `mischievous_dark` (Tinh quái – Hiểm ác), `ancient_divine` (Cổ đại – Uy nghiêm), `playful_bright` (Thân thiện – Tươi sáng — mặc định cho `common_1`).

### **Trục 7 — Ý tưởng hạt nhân (seed) & Ghi chú bất đối xứng**

Ô nhập văn bản tự do ngắn gọn (1–2 câu tiếng Việt hoặc tiếng Anh) để định danh nét độc bản không trùng lặp (ví dụ: "bọ ngựa pha lê rừng cổ có 1 càng lưỡi liềm khổng lồ", "kiếm khách bán thân quấn băng có cánh tay trái bọc đầu rồng sắt và đại kiếm vắt chéo sau lưng").

## **3.2. Cơ chế Biên Dịch 2 Tầng trong Code**

### **Tầng 1: Deterministic Rule Engine (Bắt buộc — Chạy tức thì 0ms trong Admin Portal)**

Hàm thuần `compilePetPrompts(axes: PetDesignAxes): CompiledPromptBundle` thực hiện 4 phép tính cứng:

11. **Khóa DNA Thế giới (WORLD\_LOCK\_V3):**  
    * `2010s Asian Flash webgame RPG monster/hero sprite (AoQi Legend / Aola Star / Pokiwar aesthetic), razor-sharp dynamic black/colored ink lineart with crisp tapered tips, sleek glossy hard-edged vector gradients, vibrant high-contrast colors, three-quarter dynamic combat stance facing RIGHT.`  
    * `Full body and all weapons/ribbons completely inside frame with at least 15% empty margin on all four sides, centered, isolated on a clean flat solid deep midnight-navy background (#0B0A18) so bright white-core highlights pop vividly.`  
    * *(Riêng common\_1 đổi nền sang \#FFFFFF và nới viền sang clean bold dark outlines, crisp flat-to-soft Flash vector shading).*  
12. **Giao thoa Hệ × Chất liệu (Element × Material Matrix):** Tra bảng tổ hợp 7×6 để tạo cụm mô tả màu sắc \+ chất liệu mượt mà (ví dụ `wood + crystal` \-\> *"faceted translucent emerald-jade crystal plates with glowing lime-gold leaf-vein cores"*).  
13. **Bơm Bộ lọc Loại trừ Động (Dynamic Negative Injection):**  
    * Luôn có: `no 3D render, no Blender, no Unreal Engine, no plastic/clay texture, no photorealism, no Western comic grit or rusty metal scratches, no painterly oil brushstrokes, no floor, no cast shadow, no skill-buff hexagonal shield overlay, no text, no UI border, no cropped limbs/weapons`.  
    * Nếu `silhouette_anchor !== 'winged_majesty'`: tự động cộng **`NO WINGS, no feathered wings, no insect wings, no energy wings`**.  
    * Nếu `tier !== 'common_1'`: tự động cộng `no chibi, no baby proportions, no oversized cute head, no cute round cartoon eyes`.  
    * Nếu `tier` thuộc `['common_1', 'common_2', 'common_3', 'S']`: tự động cộng `no giant galaxy halo ring behind back, no excessive visual clutter`.  
14. **Xuất đồng bộ trọn gói 5 file Prompt:**  
    * **`01_concept.txt (Bước 1A):`** Ghép đầy đủ DNA \+ 7 trục \+ Creative Seed \+ Dynamic Negative.  
    * **`02_clean_pass.txt (Bước 1B — Img2Img):`** Clean production sprite pass based strictly on the attached concept art. Preserve 100% of the creature's exact design, pose, face, armor, weapons, dynamic tapered lineart, and glossy Flash vector gradients. Remove any cast shadow, floating detached dust, soft foggy outer glow/mist bleeding into the background, and background magic rings so the character has razor-clean solid outer silhouette edges on a flat solid deep midnight-navy (\#0B0A18) background for lossless AI alpha matting. Do not redesign or alter proportions.  
    * **`03_evolution.txt (Chỉ sinh khi progression_type === 'evolvable'):`** Prompt Img2Img kế thừa mặt và bảng màu cấp trước để nâng lên cấp 2/3.  
    * **`04_skill_card.txt (Tranh mặt Thẻ Bài 16:9 / 4:3):`** 2010s Asian Flash anime RPG skill card illustration featuring the attached \[SUBJECT\], preserving exact proportions, tapered lineart, and glossy vector gradient shading of the attached sprite. Dynamic action close-up shot unleashing \[SKILL\_ACTION\_DESCRIPTION\], dramatic angular speed lines and stylized hard-edged \[ELEMENT \+ MATERIAL\] energy burst background. High contrast focal point centered in frame, readable at small UI scale. No text, no numbers, no card frame border, no 3D render.  
    * **`05_audio_sfx.txt (Bộ 5 Prompt âm thanh khớp element + material + tier):`** Gồm 4A (attack\_normal.wav, 0.4s–0.8s), 4B (skill\_\<id\>.wav, 1.0s–1.8s), 4C (hit\_voice.wav, 0.25s–0.5s), 4D (faint.wav, 0.6s–1.2s), 4E (victory.wav, 0.7s–1.3s).

### **Tầng 2: Creative Weaver (Tùy chọn — Nút "Nâng cấp sáng tạo bằng AI" trên Admin Portal)**

Nhận bản nháp từ Tầng 1 và gọi LLM API (Gemini / OpenAI) với system prompt chỉ được phép **trau chuốt câu chữ hình ảnh, tăng độ bất đối xứng và chi tiết độc bản cho seed**, nhưng **cấm xóa hoặc làm yếu bất kỳ từ khóa nào trong WORLD\_LOCK\_V3 và DYNAMIC\_NEGATIVE**.

# **PHẦN 4: KIẾN TRÚC QUẢN LÝ & VERSIONING TOÀN BỘ GAME ASSETS (SOP v3.2)**

## **4.1. Danh mục Toàn bộ Loại Assets được Quản lý & Serve trong Game (asset\_type)**

Mọi tài nguyên phục vụ cho Client/Server game đều được chuẩn hóa dưới cùng một mô hình **Versioned Asset Bundle** định danh bằng bộ ba `(asset_type, asset_key, version)`. Không còn bất kỳ asset tĩnh nào hardcode ngoài tầm kiểm soát của Admin Portal:

| Mã asset\_type | Phạm vi tài nguyên trong game | Sản phẩm runtime được tối ưu & serve | Yêu cầu QA / Kiểm định riêng |
| :---- | :---- | :---- | :---- |
| `pet` | Toàn bộ vòng đời Pet & Thẻ Bài kỹ năng | `sprite.webp, back_aura.webp, parts/*.webp, portrait_128.webp, silhouette.webp, cards/*_final.webp, audio/*.ogg/.mp3, runtime_meta.json, qc_preview.png` | Pass Schema v3.2 \+ 20 trận giả lập headless (crashes \=== 0\) \+ Pet Sandbox QC |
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

## **4.3. Hợp đồng manifest.json Thống Nhất cho Mọi Loại Asset (Bundle Manifest v3.2)**

Mỗi khi bấm Publish Bundle ở Local, CLI sinh ra file `bundles/<asset_type>/<asset_key>/<version>/manifest.json` theo cấu trúc chuẩn sau:

```json
{
  "manifest_version": "3.2.0",
  "asset_type": "pet",
  "asset_key": "wood_jade_mantis_s",
  "display_name": "Bọ Ngựa Ngọc Bích",
  "version": "v1.0.0-9c4f21a8",
  "content_sha256": "9c4f21a87e2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d",
  "r2_prefix": "bundles/pet/wood_jade_mantis_s/v1.0.0-9c4f21a8/",
  "files": [
    { "path": "sprite.webp", "r2_key": "bundles/pet/wood_jade_mantis_s/v1.0.0-9c4f21a8/sprite.webp", "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "size_bytes": 68420, "mime_type": "image/webp" },
    { "path": "portrait_128.webp", "r2_key": "bundles/pet/wood_jade_mantis_s/v1.0.0-9c4f21a8/portrait_128.webp", "sha256": "589152346b4c96570530b213f5b14f832b86b18c6da585a47b4452a500095931", "size_bytes": 12450, "mime_type": "image/webp" },
    { "path": "runtime_meta.json", "r2_key": "bundles/pet/wood_jade_mantis_s/v1.0.0-9c4f21a8/runtime_meta.json", "sha256": "ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb", "size_bytes": 2180, "mime_type": "application/json" }
  ],
  "required_capabilities": {
    "min_engine_schema": "3.2.0",
    "board_ops": ["CONVERT_GEMS"],
    "motion_presets": ["motion_insect_dart"],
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
    "blueprint": { "comment": "Snapshot đầy đủ blueprint.json v3.2 (hoặc metadata loại asset tương ứng)" },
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
│   ├── asset-manifest-core/               # Schema v3.2, Compatibility Gate validator & Version parser dùng chung
│   ├── pet-prompt-compiler/               # Tầng 1 Rule Engine 7 trục & blueprint template cho Pet
│   └── storage-r2/                        # Module cấu hình & uploader Cloudflare R2 sẵn có trong repo
├── assets/
│   ├── style-guide/
│   │   ├── references/                    # Ảnh mẫu chuẩn DNA Flash Vector
│   │   └── registries/                    # Danh mục năng lực code (board_ops, motions, statuses, vfx_contracts)
│   ├── intake/                            # [GIT TRACKED] Chỉ lưu JSON metadata & prompts/*.txt (KHÔNG binary)
│   │   ├── pet/<pet_id>/
│   │   │   ├── blueprint.json             # Schema v3.2 chứa AssetRef trỏ R2 intake/pet/<pet_id>/...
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
        └── ADD_PET_SOP.md                 # Bản sao nội bộ SOP v3.2 trong repo
```

## **4.6. Mẫu chuẩn blueprint.json cho Pet (Schema v3.2)**

```json
{
  "schema_version": "3.2.0",
  "pet": {
    "id": "wood_jade_mantis_s",
    "name": "Bọ Ngựa Ngọc Bích",
    "element": "wood",
    "tier": "S",
    "progression_type": "fixed_legendary",
    "design_axes": {
      "element": "wood",
      "tier": "S",
      "material": "crystal",
      "body_plan": "insectoid_armored",
      "silhouette_anchor": "asymmetric_limb",
      "vibe": "fierce_agile",
      "has_wings": false,
      "seed": "Bọ ngựa tinh thể ngọc bích rừng cổ với 1 càng lưỡi liềm khổng lồ bất đối xứng"
    },
    "attack_style": "melee",
    "scale_ratio": 0.9,
    "acquisition": {
      "methods": ["stage_boss_drop", "shard_exchange"],
      "album_hint": "Thu thập mảnh tại Tinh Cầu Rừng Pha Lê hoặc Đấu Trường Thảo."
    },
    "evolution": null,
    "fixed_upgrade": {
      "max_stars": 5,
      "breakthrough_levels": [25, 45, 65],
      "aura_vfx_by_star": {
        "3": "vfx_aura_wood_crystal_t1",
        "5": "vfx_aura_wood_crystal_t2"
      }
    },
    "base_stats": { "hp": 1580, "atk": 195, "def": 110, "crit_rate": 0.18 }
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
    "motion_preset": "motion_insect_dart",
    "idle": { "motion": "insect_poised_breathe", "ambient_vfx": "vfx_wood_crystal_glint" },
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
      "id": "ngoc_liem_doat_menh",
      "name": "Ngọc Liềm Đoạt Mệnh",
      "type": "active_card",
      "rarity": "S",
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
      "cost": { "mana": 120, "rage": 80 },
      "cooldown_turns": 2,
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

## **5.3. Đặc tả Pet Production Studio (/admin/pet-studio) — Gắn trực tiếp vào Universal Asset Manager**

Giữ nguyên toàn bộ thiết kế 4 Tab chuyên sâu cho Pet từ bản trước, điều chỉnh Tab 4 khớp mô hình 2 chặng:

* **Tab 1 — Dynamic Prompt Studio:** Thanh Wing Quota Meter \<= 25%, bộ chọn 7 trục, xem trước 5 prompt tức thì, nút Khởi tạo Intake trong Git (assets/intake/pet/\<pet\_id\>/).  
* **Tab 2 — Asset Intake, Live Arena QC & Lưu R2:** Kéo-thả ảnh 2-Pass \+ âm thanh, Live Arena Mockup 128px / 200px \+ Audio QC Bar \+ nút Lưu Assets lên R2 & Cập nhật Repo (upload lên R2 intake/pet/\<pet\_id\>/... qua module R2 có sẵn, tính sha256 và ghi blueprint.json).  
* **Tab 3 — Blueprint & Skill Sequence Editor:** Khóa fixed\_legendary cho bậc S+, khóa simultaneous\_idle (không Spawn), dropdown execution\_sequence khóa theo Registry và tự động trích xuất danh sách asset\_dependencies (vfx, ui, audio).  
* **Tab 4 — Local Pipeline Runner, Pet Sandbox & Publish Bundle (local mode):** Chạy Bước 0 (sync-intake từ R2 về .asset-cache/) \-\> Bước 1–7 local ra assets/runtime/pet/\<pet\_id\>/. Test trên Pet Sandbox 7 nút (không có nút Spawn). Nút Publish Pet Bundle to R2 (chỉ mở khi pass Validate \+ 20 trận sim 0 crash \+ tick QC Sandbox): tự động đóng gói manifest.json, đẩy immutable lên R2 bundles/pet/\<pet\_id\>/\<version\>/ và cập nhật khối publishing trong blueprint.json. Sau đó hiển thị thông báo mở Production Release Control Tower để kiểm tra Compatibility Gate và bấm Go Live.

## **5.4. Hợp đồng API Bridge & Production Control API**

* **Nhóm Local Studio API (chỉ bật khi ADMIN\_ASSET\_MODE=local):**  
  * `GET /api/admin/assets/local-overview` — Danh sách intake/runtime local, thống kê theo asset\_type và wing\_ratio.  
  * `GET /api/admin/assets/registries` — Trả về toàn bộ Code Registries (board\_ops, motions, statuses) và danh sách Asset Keys hiện có.  
  * `POST /api/admin/pet-studio/compile` — Biên dịch 7 trục \-\> 5 prompt \+ nháp blueprint.json v3.2.  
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
Đọc kỹ toàn bộ tài liệu SOP v3.2 tại `docs/workflows/ADD_PET_SOP.md` (đặc biệt Phần 4, Phần 5 và Phần 6).

Nhiệm vụ: Triển khai hệ thống Universal Asset Versioning & Dual-Mode Admin Portal (`ADMIN_ASSET_MODE = local | production`), bao gồm:
1. Package dùng chung `packages/asset-manifest-core/` (Schema manifest v3.2, Compatibility Gate validator, Version parser) và `packages/pet-prompt-compiler/` (7 trục, Tier Budget, Dynamic Negative Injection, xuất 5 prompt + blueprint v3.2).
2. Cài đặt PostgreSQL Schema (4 bảng: `game_assets`, `game_asset_versions`, `asset_release_batches`, `game_catalog_state`) cùng Redis cache invalidation theo `catalog_version`.
3. Universal Asset Manager tại `/admin/assets`: Live Catalog, Intake form cho 6 loại asset phi-Pet, và Production Release Control Tower (Release Queue, Compatibility Gate, Batch Release nguyên tử, Version Diff & 1-Click Rollback).
4. Nâng cấp Pet Production Studio tại `/admin/pet-studio` gắn vào Asset Manager: 4 Tab hoàn chỉnh, đổi nút ghi Prod DB thành nút Publish Bundle lên R2 `bundles/pet/`.
5. Bộ CLI scripts trong `tools/asset-pipeline/` và `tools/pet-pipeline/`: hỗ trợ Bước 0 `sync-intake` tải cache về `.asset-cache/`, đóng gói local và `publish-bundle`.

Ràng buộc bắt buộc:
- Môi trường Local tuyệt đối không kết nối hay ghi vào PostgreSQL Production; chỉ Publish Bundle lên R2 `bundles/`.
- Mọi asset trên R2 `bundles/` là bất biến (`Cache-Control: immutable`); cấm ghi đè version cũ.
- Compatibility Gate phải chặn cứng Release nếu thiếu capability code hoặc asset dependency.
- Giữ nguyên 100% quy chuẩn Pet Pokiwar: `fixed_legendary` cho S+, `simultaneous_idle` (không Spawn), tỷ lệ cánh <= 25%.
```

### **Mẫu Lệnh B — Giao Agent chạy dây chuyền đóng gói & xuất bản Bundle cho 1 Asset/Pet mới**

```
Thực hiện quy trình sản xuất & đóng gói tài nguyên mới theo đúng tài liệu `docs/workflows/ADD_PET_SOP.md` (SOP v3.2).

- Target Asset Type: [ĐIỀN_TYPE, vd: pet, vfx, audio, arena, board, ui, item]
- Target Asset Key: [ĐIỀN_KEY, vd: wood_jade_mantis_s]
- Metadata: assets/intake/[TYPE]/[KEY]/ (blueprint.json v3.2 hoặc asset.json)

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
3. **Cấm gán tiến hóa đổi dáng cho Pet bậc S+:** Mọi tier từ S, legendary, mega, mega\_s, galaxy, galaxy\_awakened, titan, ancient đến special\_fantasy bắt buộc là fixed\_legendary với evolution: null.  
4. **Bảo vệ Luật Đa dạng & Chống Spam Cánh:** Trình biên dịch bắt buộc bơm NO WINGS vào Negative khi silhouette\_anchor \!== "winged\_majesty", và Admin Portal phải cảnh báo nếu tỷ lệ Pet có cánh trong Catalog vượt 25%.  
5. **Giữ đúng DNA Flash Vector & Tách nền AI Alpha Matting:** Không dùng khóa màu chroma-key thô làm hỏng giáp sáng/tinh thể; luôn dùng BiRefNet/RMBG-2.0 \+ edge defringe, tuyệt đối không vẽ lại hay áp bộ lọc làm mờ lên core\_body\_raw.png.  
6. **Phân lớp Độc lập core\_body và back\_aura:** Hào quang nền tách riêng phải được cấu hình hòa trộn additive phía sau nhân vật, không gộp bết vào silhouette cắt nền của thân chính.  
7. **100% Data-Driven — Cấm Hardcode theo Pet ID:** Không bao giờ viết rẽ nhánh if (pet.id \=== '...') trong combat-core hay battle-director.  
8. **Nguyên tắc Dừng Sớm (Fail-Fast):** Thiếu file, sai schema v3.2, hoặc thiếu tham chiếu Registry phải ngắt pipeline ngay và xuất danh sách lỗi cụ thể.  
9. **Chỉ thực thi CLI Script Định Danh:** Mọi bước xử lý từ Agent hoặc Admin Portal đều gọi cùng một bộ script chuẩn tại tools/pet-pipeline/ và tools/asset-pipeline/; không viết script ad-hoc riêng lẻ.  
10. **Chuẩn hóa Âm thanh Đồng nhất (-14 LUFS):** Cắt khoảng lặng, chuẩn hóa độ lớn \-14 LUFS, cảnh báo thời lượng vượt ngưỡng và hỗ trợ fallback theo cả (element, material).  
11. **Bắt buộc Mô phỏng Headless trước khi Nghiệm thu:** Chưa vượt qua kiểm định schema và tối thiểu 20 trận balance-sim đạt 0 crash thì tuyệt đối không đánh dấu Pet hoàn thành.  
12. **Bảo tồn Dữ liệu Gốc & Bất Biến Phiên Bản trên R2:** Tuyệt đối không commit file ảnh/âm thanh nhị phân vào Git repo (chỉ lưu r2\_key \+ sha256 trong JSON); không xóa dữ liệu raw trên R2 intake/; tuyệt đối không ghi đè thư mục bundles/\<type\>/\<key\>/\<version\>/ đã publish — mọi sửa đổi bắt buộc tạo version mới.  
13. **Cô Lập Môi Trường Local và Production (2-Stage Promotion):** Môi trường Local chỉ được phép Publish Bundle lên R2 bundles/ kèm manifest.json, tuyệt đối không kết nối hay ghi trực tiếp vào PostgreSQL Production. Mọi hành động Release / Rollback vào Production DB chỉ thực thi qua Production Admin Portal.  
14. **Bắt Buộc Vượt Qua Compatibility Gate & Transaction Nguyên Tử Trước Khi Serve:** Production Admin Portal phải chặn cứng (khóa nút Release) nếu bản code Production hiện tại thiếu bất kỳ năng lực nào trong required\_capabilities hoặc thiếu asset\_dependencies chưa được release (trừ khi nằm chung Batch Release). Mọi lệnh Release/Rollback phải chạy trong 1 PostgreSQL transaction nguyên tử và tăng catalog\_version \+ làm mới Redis cache ngay sau commit.