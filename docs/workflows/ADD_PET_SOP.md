# **SOP v3.3: HỆ THỐNG QUẢN LÝ TOÀN BỘ GAME ASSETS & SẢN XUẤT PET CHUẨN POKIWAR**

## ***Open Combinatorial Fantasy System • Universal Asset Versioning • 2-Stage Promotion (Local Publish \-\> Prod Release) • Dynamic Prompt Compiler • R2 Immutable Bundles • PostgreSQL • Admin Portal***

Tài liệu quy chuẩn toàn diện (Single Source of Truth) cho toàn bộ vòng đời quản lý, versioning, đóng gói và phát hành 2 chặng cho TOÀN BỘ tài nguyên game (Pet, VFX, Audio, Arena, Board, UI, Item), tích hợp dây chuyền thiết kế tự do đa hệ văn hóa (**SOP v3.3 Open Combinatorial Fantasy System**), sinh prompt động và kiểm định Pet chuẩn Pokiwar bản web Flash gốc.

* **Phân vai vận hành:**  
  * **Người phát triển (Creative Director / Live-Ops Admin):** Ở **Local Admin Portal**, tạo/upload và tối ưu mọi loại assets game (`pet`, `vfx`, `audio`, `arena`, `board`, `ui`, `item`) kèm versioning rồi bấm **Publish Bundle** đẩy lên Cloudflare R2. Sau khi code Production sẵn sàng, vào **Production Admin Portal** kiểm tra Compatibility Gate và bấm **Release (Go Live)** hoặc **Rollback**.  
  * **Admin Portal Dual-Mode (ADMIN\_ASSET\_MODE \= local \| production):** Một ứng dụng duy nhất chạy theo 2 chế độ an toàn: Chế độ `local` gồm Universal Asset Manager (`/admin/assets`) quản lý toàn bộ tài nguyên game và Pet Production Studio (`/admin/pet-studio`) chuyên dụng cho Pet \-\> upload raw lên R2 `intake/`, chạy pipeline tối ưu local, kiểm thử Sandbox và Publish Bundle (kèm `manifest.json`) lên R2 `bundles/` (tuyệt đối không kết nối/ghi PostgreSQL Production); Chế độ `production` khóa toàn bộ thao tác ghi ổ đĩa/CLI, mở Release Control Tower quét các bundle mới từ R2, tự động chạy Compatibility Gate, cho phép Release đơn lẻ / Batch Release nguyên tử vào PostgreSQL Production, quản lý lịch sử phiên bản và Rollback 1 chạm.  
  * **AI Coding Agent:** Triển khai hệ thống quản lý assets đa thể loại & Pet Studio, vận hành dây chuyền đóng gói trên máy local (Bước 0–7 cho Pet hoặc optimizer chuẩn cho các asset khác: đồng bộ cache theo `sha256` từ R2 về `.asset-cache/`, chạy pipeline đóng gói ra `assets/runtime/`, kiểm định schema, mô phỏng 20 trận headless); chỉ thực thi xuất Bundle lên R2 khi có lệnh Publish và tuyệt đối không tự ý ghi vào PostgreSQL Production.

## Tên Pet, dạng tiến hóa và tuyệt kỹ

Trước khi tách lớp và khi xem lại trận, dùng [hướng dẫn thiết kế và kiểm tra chuyển động](../../specs/pokiwar/combat-presentation.md). Mỗi dạng có tư thế, điểm phát hiệu ứng và cách nối đòn riêng. Dùng thử cùng một trận khi tắt và bật VFX.

Dùng tên riêng fantasy tiếng Anh hoặc tiếng Nhật cho Pet. Giữ nguyên tên đã duyệt theo ID, kể cả khi tên thư mục khác tên hiển thị. Ví dụ, `fire_hac_viem_dao_02` là **Enjinmaru** và `tidecrest` là **Tidecrest**. Bậc, hệ và số dạng có nhãn riêng. Mô tả đặc quyền bằng tiếng Việt trong hồ sơ Pet. Mặt thẻ trong trận chỉ hiển thị hình. Khi đổi tên hiển thị, giữ ID, khóa lưu, đường dẫn nguồn và phiên bản đã phát hành.

Pet thường có cùng `rank` qua ba dạng `form` 1, 2, 3. Pet từ S trở lên có một ngoại hình, `form: null`, `evolution: null` và một tuyệt kỹ riêng gắn với `owner_pet_id`. Không suy ra dạng của Pet từ hậu tố ảnh trong thư viện. Chỉ thay đổi bàn cờ khi hiệu ứng đã đăng ký yêu cầu. Sylvathorn đếm ngọc Hệ còn lại, còn Tidecrest nhận và hồi Khiên.

Với Pet cố định đã có `studio_key` trong catalog cục bộ, sửa thẻ `type: "ultimate"` trong blueprint. Dùng `--check` để đối chiếu và `--sync` để cập nhật thẻ đã gắn đúng chủ trong catalog. Lệnh build kiểm tra lại danh tính, chỉ số và toàn bộ thẻ trước khi ghi metadata. Quy trình này chỉ thay đổi dữ liệu cục bộ.

```sh
pnpm --filter pokiwar-catalog build
node tools/pet-pipeline/studio-combat.mjs --sync sylvathorn
node tools/pet-pipeline/studio-combat.mjs --check sylvathorn
node tools/pet-pipeline/build-pet.mjs --key sylvathorn --skip-sync
```

# **MỤC LỤC**

* **PHẦN 1:** Hệ thống Phân bậc Pokiwar (10 Hạng mục) & Chuẩn hóa Vòng đời 8 Chặng  
* **PHẦN 2:** DNA Đồ họa Flash Vector, Quy trình Assets 2-Pass & Bản đồ Tài nguyên  
* **PHẦN 3:** Kiến trúc Dynamic Prompt Compiler v3.3 (Tách Hình Thể & Khung Vật Lý • Cultural Motif • Composition Geometry • Biên Dịch 2 Tầng & Random Mutation)  
* **PHẦN 4:** Kiến trúc Quản Lý & Versioning Toàn Bộ Game Assets (Universal Asset Model • Lưu trữ 3 Tầng • manifest.json • PostgreSQL Schema • Blueprint v3.3)  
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
5. **Trong trận – Đánh thường.** Khi ghép ngọc Kiếm, diễn đòn theo hình thể. Pet cận chiến tiếp cận và chạm đích. Pet đánh xa truyền lực tới điểm phát đang chuyển động. Trong liên kích, giữ nhịp ra chiêu thường và nối từ thế vừa chạm sang động tác tiếp theo. Chỉ trở về thế chờ sau đòn cuối nếu trận còn tiếp diễn.
6. **Trong trận – Hấp thụ tài nguyên (Resource Absorb)**. Ngay khi từng cụm ngọc bắt đầu tan, Pet đang ăn ngọc phản ứng nhẹ bằng các khớp và ánh sáng riêng cho Kiếm, Khiên, Mana, Nộ hoặc Hệ. Nối phản ứng vào nhịp thở, chuyển động cánh, đuôi và đòn kế tiếp. Không bay hạt từ ngọc lên thanh tài nguyên. Chọn thời gian lấy đà, ra đòn và hồi thế theo đặc điểm khung xương, hệ và tốc độ của Pet. Chỉ cập nhật chỉ số theo sự kiện của Combat Engine.
7. **Trong trận – Nộ và Ultimate.** Khi thanh Nộ đầy, Combat Engine tự kích hoạt đòn Nộ sau chuỗi ngọc. HUD nháy thanh Nộ, không hiện thẻ và không chờ người chơi bấm. Chỉ Pet S trở lên có một thẻ Ultimate độc quyền dạng đứng, hiển thị ảnh và không in tên chiêu. Tác động lên bàn cờ, trạng thái và số lần gây sát thương phải khớp với sự kiện của engine. Khiên có thể giữ lượt mà không gây sát thương.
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
| 5 | Tiến hóa đổi dáng (Chỉ Pet Thường) | `<id>_02, <id>_03 (thư mục intake riêng)` | Ảnh 2D | Chỉ evolvable | Sinh bằng prompts/03\_evolution.txt (Img2Img kế thừa mặt & bảng màu cấp trước). |
| 6 | Bật Thẻ Bài kỹ năng (Card Cut-in) | `cards/<skill_id>_art.png` | Ảnh 2D (16:9 / 4:3) | **Bắt buộc (có fallback)** | Sinh bằng prompts/04\_skill\_card.txt kèm ảnh tham chiếu core\_body\_raw.png. Agent tự ghép khung Ngũ Hành \+ chi phí. |
| 7 | Đánh thường (Ăn ngọc Kiếm) | `audio/attack_normal.wav` | Âm thanh SFX | Tùy chọn (Fallback hệ) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4A (0.4s–0.8s, khớp chất liệu material). |
| 8 | Kích hoạt Thẻ Bài / Tung Nộ | `audio/skill_<skill_id>.wav` | Âm thanh SFX/Cry | **Khuyên bắt buộc Pet S+** | Sinh bằng prompts/05\_audio\_sfx.txt mục 4B (1.0s–1.8s). |
| 9 | Trúng đòn (Hit) | `audio/hit_voice.wav` | Âm thanh Voice/SFX | Tùy chọn (Fallback) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4C (0.25s–0.5s). |
| 10 | Gục ngã (Faint) | `audio/faint.wav` | Âm thanh Voice/SFX | Tùy chọn (Fallback) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4D (0.6s–1.2s). |
| 11 | Chiến thắng (Victory) | `audio/victory.wav` | Âm thanh Voice/SFX | Tùy chọn (Fallback) | Sinh bằng prompts/05\_audio\_sfx.txt mục 4E (0.7s–1.3s). |
| 12 | Toàn bộ dữ liệu, trục thiết kế & kịch bản trận | `blueprint.json` | JSON v3.0 | **Bắt buộc** | Admin Portal tự khởi tạo sẵn 80% trong Git repo, bạn hoàn thiện chỉ số, execution\_sequence và liên kết r2\_key. |

*\*Toàn bộ file ảnh .png và âm thanh .wav đầu vào được upload lên Cloudflare R2 từ Admin Portal (không commit file nhị phân vào Git); chỉ blueprint.json và prompts/\*.txt nằm trực tiếp trong Git repo.\**

# **PHẦN 3: KIẾN TRÚC DYNAMIC PROMPT COMPILER v3.3 (OPEN COMBINATORIAL FANTASY SYSTEM)**

Để mở khóa độ đa dạng tạo hình không giới hạn mà vẫn khóa chặt DNA 2D Flash Vector và khả năng vận hành của Combat Engine, Dynamic Prompt Compiler v3.3 tách đôi **Hình thể thị giác (`entity_archetype`)** khỏi **Khung chuyển động vật lý (`motion_rig`)**, đồng thời bổ sung trục **Motif văn hóa (`cultural_motif`)** và **Bố cục hình học (`composition_geometry`)**.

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

### **Trục 2 — Cấp bậc (tier)**

Chọn 1 trong 10 mã tại Bảng 1.2 (`common_1, common_2, common_3, S, legendary, mega, mega_s, galaxy, galaxy_awakened, titan, ancient, special_fantasy`).

* **Quy tắc tự động (Tier Budget Guardrail):**  
  * `common_1/2/3`: Bắt buộc `progression_type = "evolvable"`, tối giản 3 màu, cấm vòng thiên hà/hào quang lớn.  
  * `S`: Bắt buộc `fixed_legendary`, độ chi tiết vừa đủ sắc nét, tối đa 1–2 mảnh năng lượng nhỏ bay kèm, cấm hào quang quá lớn để giữ khoảng trống phân cấp cho Mega/Galaxy.  
  * `mega / mega_s`: Mở khóa giáp vũ trang sinh học sắc nhọn hoặc dải lụa siêu nhiên, độ tương phản cao.  
  * `galaxy / galaxy_awakened / titan / ancient`: Mở khóa luật bất đối xứng cực đoan hoặc đối xứng thần thánh Mandala, viền vàng/bạc tinh xảo, lõi trắng phát quang cực mạnh và `back_aura` ấn trận/vầng sáng phía sau.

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
13. **Bơm Bộ lọc Loại trừ Động (Dynamic Negative Injection):** Giữ nguyên bộ lọc cấm 3D, cấm bóng sàn, tự động bơm `NO WINGS` khi `silhouette_anchor !== 'winged_majesty'`, bơm `no chibi` cho `tier !== 'common_1'`, và giới hạn hào quang thiên hà ở bậc `common_1..3, S`.  
14. **Xuất đồng bộ trọn gói 5 file Prompt \+ Draft `blueprint.json` v3.3 (`schema_version: "3.3.0"`):** `01_concept.txt`, `02_clean_pass.txt`, `03_evolution.txt` (null với bậc S+), `04_skill_card.txt`, `05_audio_sfx.txt`.

### **Hàm Đột Biến Ngẫu Nhiên: `generateRandomMutation(currentWingRatio)`**

Phối ngẫu nhiên các cặp trục **đối lập về văn hóa và vật liệu** (ví dụ `xuanhuan` × `cyber_mecha`, `gothic_abyss` × `royal_celestial`, `wood` × `mecha`, `living_relic` × `radiant_emblem` × `sacred_symmetry`) để gợi ý nhanh ý tưởng dị biến trên Tab 1. Nếu `currentWingRatio >= 25%` (hoặc `>= 0.25`), hàm **tự động loại `winged_majesty`** khỏi tập lựa chọn.

### **Tầng 2 & Reference Deconstructor (Vision LLM — Chỉ chạy tại Local)**

Widget **Reference Deconstructor** gọi `POST /api/admin/pet-studio/deconstruct-reference` (chặn cứng ở `production` mode) với system prompt chỉ cho phép AI **bóc tách cấu trúc thiết kế trừu tượng** (tỷ lệ, bố cục, tương phản sáng tối, motif văn hóa, điểm neo) và viết lại thành **`seed` nguyên bản 100%** + tự điền toàn bộ trục Tab 1.

# **PHẦN 4: KIẾN TRÚC QUẢN LÝ & VERSIONING TOÀN BỘ GAME ASSETS (SOP v3.3)**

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

## **4.3. Hợp đồng manifest.json Thống Nhất cho Mọi Loại Asset (Bundle Manifest v3.3)**

Mỗi khi bấm Publish Bundle ở Local, CLI sinh ra file `bundles/<asset_type>/<asset_key>/<version>/manifest.json` theo cấu trúc chuẩn sau (`3.3.0` cho bundle v3.3 có `motion_rigs`, vẫn tương thích ngược với `3.2.0`):

```json
{
  "manifest_version": "3.3.0",
  "asset_type": "pet",
  "asset_key": "light_solar_astrolabe_ancient",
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

## **4.6. Mẫu chuẩn blueprint.json cho Pet (Schema v3.3)**

```json
{
  "schema_version": "3.3.0",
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
      "entity_archetype": "beast_mythic",
      "motion_rig": "grounded_agile",
      "cultural_motif": ["xuanhuan", "tribal_primal"],
      "composition_geometry": "asymmetric_dynamic",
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

### Thư viện ảnh Google Flow (`/admin/assets/flow-library`)

**Quy tắc sản xuất từ thư viện ảnh**

1. Chủ dự án đã phê duyệt toàn bộ ảnh và thư mục con trong `artifacts/pokiwar-production/local-gallery/` làm tư liệu concept nội bộ để tham khảo thiết kế Pet cho Aetheria. Ghi tên Pet, đường dẫn ảnh trong gallery và trạng thái từng dạng trước khi viết prompt. Quy trình dùng đường dẫn local làm căn cứ chọn ảnh và bỏ bước xác minh nguồn bên ngoài bằng tìm kiếm web, tra cứu tên nhân vật hoặc đối chiếu SHA-256.
2. Khi người dùng chỉ định một Pet khớp duy nhất trong `local-gallery`, tiến hành ngay quy trình ba dạng trên Google Flow và nhập Admin. Chỉ hỏi người dùng chọn mục khi nhiều mục trong gallery trùng tên và yêu cầu chưa chỉ rõ mục nào. Dùng tỷ lệ, dáng, chất liệu và motif từ concept để phát triển thiết kế riêng cho Aetheria. Giữ nguyên các master Aetheria đã có và ưu tiên tạo dạng còn thiếu.
3. Kiểm tra các dạng đã có trong Flow và Admin trước khi tạo. Khi chủ dự án đã chọn ảnh cho hai dạng của cùng Pet, dùng cả hai làm mẫu trực quan và chỉ tạo dạng còn thiếu. Nếu đã có Dạng 1 và Dạng 3, yêu cầu Dạng 2 có tỷ lệ ở giữa, đủ khả năng chiến đấu và giữ Dạng 3 là mốc uy lực cao nhất. Với thiết kế Aetheria đã có, giữ nhận diện qua hình thể, bảng màu và chi tiết đặc trưng. Với ảnh tham khảo từ trò chơi khác, dùng bố cục, tỷ lệ, bảng màu và nhịp tạo hình để phát triển thiết kế riêng cho Aetheria.
4. Chạy từng lượt trên Google Flow với **Nano Banana 3 · Image · 2K · x1**. Dùng một prompt ngắn cho mỗi dạng. Chỉ rõ chủ thể trong ảnh đính kèm, giữ dấu nhận diện chung và nêu một thay đổi chính về tư thế, hành động hoặc cách dùng năng lực. Dạng 1 là baby chibi bé xíu, đầu và mắt cân với thân. Dạng 2 cỡ vừa, thể hiện khả năng chiến đấu qua một hành động rõ ràng, ví dụ dựng cấu kiện để đỡ đòn. Dạng 3 trưởng thành, có khí chất và aura riêng thể hiện khả năng điều khiển sức mạnh. Kiểm tra ảnh và tải bản gốc 2K trước khi chạy dạng tiếp theo.
5. Lưu ba ảnh gốc 2K, prompt đã dùng và link kết quả Flow trong thư mục riêng của Pet dưới `artifacts/pokiwar-production/library/`. Ghi model và đường dẫn ảnh concept local cùng thông tin của bộ. Nhập ảnh vào Admin ở công đoạn Concept, cùng tên Pet và cùng bậc đề xuất, rồi mở lại thư viện để xác nhận đủ **3/3 dạng**. Trình ba ảnh cạnh nhau theo thứ tự Dạng 1–3 để chủ dự án duyệt concept. Chờ duyệt trước khi chạy Clean Pass, sync storage hoặc publish.

Thư viện lưu ảnh gốc trong `.asset-cache/intake/flow-library/`, bỏ qua ảnh trùng SHA-256 và cho phép sửa phân loại. Bộ lọc bậc, dạng và chủ đề mỹ thuật hoạt động độc lập.

Nút **Sync với storage** sao lưu một chiều ảnh gốc và từng phiên bản metadata vào `intake/flow-library/` của bucket riêng. Admin đọc `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` và `S3_FORCE_PATH_STYLE` từ env phía server. Ảnh đã sync vẫn cần đi qua các bước duyệt, đóng gói và phát hành của SOP trước khi xuất hiện trong game.

## **5.3. Đặc tả Pet Production Studio (/admin/pet-studio) — Gắn trực tiếp vào Universal Asset Manager**

Ở bước duyệt concept, dùng [Thư viện ảnh Google Flow](#thư-viện-ảnh-google-flow-adminassetsflow-library) để xem đủ ba dạng và đối chiếu prompt gốc. Sau khi chủ dự án duyệt, dùng ảnh gốc đã duyệt cho Google Flow Layer Intake trong Tab 2.

Giữ nguyên toàn bộ thiết kế 4 Tab chuyên sâu cho Pet từ bản trước, điều chỉnh Tab 4 khớp mô hình 2 chặng:

* **Tab 1 — Dynamic Prompt Studio (SOP v3.3 Open Combinatorial):** Thanh Wing Quota Meter \<= 25%, bộ chọn `entity_archetype` (5) \+ `motion_rig` (6) \+ `cultural_motif` (chọn 1 hoặc phối tối đa 2) \+ `composition_geometry` (4, bỏ ép `facing RIGHT` với `sacred_symmetry`), nút **`Random Mutation`** phối dị biến tránh cánh khi `>= 25%`, và widget **`Reference Deconstructor`** (chỉ bật ở `ADMIN_ASSET_MODE=local`, kéo-thả ảnh tham khảo để Vision LLM bóc tách ngữ pháp thiết kế trừu tượng thành `seed` nguyên bản và auto-fill Tab 1). Xem trước 5 prompt tức thì và bấm Khởi tạo Intake trong Git (`assets/intake/pet/<pet_id>/`).
* **Tab 2 — Asset Intake, Live Arena QC & Lưu R2:** Kéo-thả ảnh 2-Pass \+ âm thanh, Live Arena Mockup 128px / 200px \+ Audio QC Bar \+ nút Lưu Assets lên R2 & Cập nhật Repo (upload lên R2 intake/pet/\<pet\_id\>/... qua module R2 có sẵn, tính sha256 và ghi blueprint.json).  
* **Tab 3 — Blueprint & Skill Sequence Editor:** Khóa fixed\_legendary cho bậc S+, khóa simultaneous\_idle (không Spawn), dropdown execution\_sequence khóa theo Registry và tự động trích xuất danh sách asset\_dependencies (vfx, ui, audio).  
* **Tab 4 — Local Pipeline Runner, Pet Sandbox & Publish Bundle (local mode):** Chạy Bước 0 (sync-intake từ R2 về .asset-cache/) \-\> Bước 1–7 local ra assets/runtime/pet/\<pet\_id\>/. Test trên Pet Sandbox 7 nút (không có nút Spawn). Nút Publish Pet Bundle to R2 (chỉ mở khi pass Validate \+ 20 trận sim 0 crash \+ tick QC Sandbox): tự động đóng gói manifest.json, đẩy immutable lên R2 bundles/pet/\<pet\_id\>/\<version\>/ và cập nhật khối publishing trong blueprint.json. Sau đó hiển thị thông báo mở Production Release Control Tower để kiểm tra Compatibility Gate và bấm Go Live.

## **5.4. Hợp đồng API Bridge & Production Control API**

* **Nhóm Local Studio API (chỉ bật khi ADMIN\_ASSET\_MODE=local):**  
  * `GET /api/admin/assets/local-overview` — Danh sách intake/runtime local, thống kê theo asset\_type và wing\_ratio.  
  * `GET /api/admin/assets/registries` — Trả về toàn bộ Code Registries (`board_ops`, `motion_rigs`, `motion_presets`, `statuses`) và danh sách Asset Keys hiện có.  
  * `POST /api/admin/pet-studio/compile` — Biên dịch bộ trục SOP v3.3 (hoặc tương thích ngược `body_plan`) \-\> 5 prompt \+ nháp `blueprint.json` v3.3.  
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
