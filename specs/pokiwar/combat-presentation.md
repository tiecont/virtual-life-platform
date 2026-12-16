# Thiết kế và kiểm tra chuyển động trong trận Pokiwar

Dùng khi dựng Pet trong [Pet Studio](../../docs/workflows/ADD_PET_SOP.md), chỉnh nhịp bàn cờ hoặc xem lại trận trên web. [Combat Engine](combat-spec.md) quyết định kết quả. [Sự kiện trận đấu](battle-events.md) cho biết bên nào hành động, ô nào thay đổi và lúc nào trừ máu. [Cấu hình thời gian](animation-timing.json) điều khiển cách trình bày.

## Bắt đầu từ cơ thể Pet

Trước khi tách lớp, xem ảnh đã duyệt ở đúng kích thước trong trận. Mô tả ngắn Pet tựa vào đâu, bộ phận nào dẫn động, lực truyền qua thân thế nào và sau khi chạm Pet ở tư thế nào. Nếu hai Pet chỉ khác màu hiệu ứng, xem lại tư thế và đường chuyển động trước khi làm VFX.

| Quan sát khi tắt VFX | Dấu hiệu cần sửa | Cách kiểm tra khi bật lại |
|---|---|---|
| Pet đứng thở bằng thân, vai và đầu. Chân chịu lực bám đất. | Chân cứ nhấc lên khi thở, cả hình cùng phồng hoặc trượt. | Theo dõi điểm tiếp đất qua một chu kỳ thở và lúc đổi thế. |
| Pet bay hạ thân lấy đà, cánh đập xuống rồi thân nâng lên. Chóp đuôi đổi chiều sau gốc. | Cánh vẫy nhưng thân đứng yên khi tung chiêu, đuôi xoay như một tấm cứng. | Xem cả lúc giữ độ cao, dồn lực, phản lực và trở lại dáng bay. Ánh sáng bám theo phần cánh đang chuyển động. |
| Pet đánh gần thu người, lướt thấp, xoay thân rồi chạm đích. | Chỉ dịch cả ảnh tới đối thủ, nhảy vô cớ hoặc thay động tác cận chiến bằng đạn bay. | Vệt sáng đi theo điểm bám trên phần đang chuyển động. Đối thủ phản ứng đúng lúc chạm. |
| Pet phóng hơi thở lấy đà ở ngực, cổ và đầu. | Miệng đứng yên trong khi một quả cầu bay từ giữa thân. | Luồng hơi bám theo miệng suốt lúc đầu chuyển hướng. Kiểm tra cả lúc ngừng phóng và thu thế. |

Đây là ví dụ theo hình thể. Chỉ dựng các khớp và điểm phát phù hợp với Pet đó. Dùng chung [công cụ dựng và xuất Blender](../../tools/pet-pipeline/blender-motion/README.md), thiết kế riêng tư thế, chuyển động và nhịp cho từng dạng.

## Đo đúng đoạn gây cảm giác chậm

1. **Bàn cờ.** Quan sát riêng đổi ô, nhận ra cụm, tan, rơi, nảy và trả lượt. Trong một đợt, ngọc cũ và mới dùng chung thời lượng rơi. Số hàng quyết định quãng đường nên số pixel đi mỗi giây có thể khác. Xem đồng thời một cột rơi một ô và một cột rơi nhiều ô. Kiểm tra cả ngọc mới từ ngoài mép bàn.
2. **Ăn ngọc.** Ngay khi từng cụm tan, Pet nhận ngọc có một phản ứng nhẹ riêng theo loại. Ví dụ, Mana có thể làm sáng dần dọc cánh, Khiên khiến Pet hạ trọng tâm. Phản ứng hòa vào chuyển động đang có. Để đợt tiếp theo diễn ra ngay cả khi ánh sáng còn tàn. Chỉ tổng kết một lần trước chuỗi đánh.
3. **Ra đòn.** Đo từ `pet_action_started` đến `damage_impact` cho cùng Pet, cùng động tác và cùng tốc độ phát. Mốc chạm phải nhất quán giữa đánh riêng và đánh nối. Đòn nhanh và đòn nặng có thể khác nhau ở lấy đà, tiếp xúc và hồi thế. Nếu chỉ một pha bị chậm, chỉnh pha đó theo [bảng thời gian](animation-timing.md).
4. **Nối đòn.** Xem từ lần chạm này tới lần chạm sau. Dùng đà còn lại để chuyển thế, tránh phát lại đoạn lấy đà đã diễn. Chỉ về chờ khi chuỗi kết thúc. Đổi tầm đánh có thể cần di chuyển. Pet đứng tại chỗ tung phép vẫn phải có chuyển động ở thân và các khớp.
5. **Trả lượt.** Đo từ cuối hành động tới lúc người chơi có thể thao tác. Công cụ quay trận chủ động chờ để đọc bàn sau khi mở khóa. Khoảng chờ đó không phải độ trễ nhập liệu.

## Đọc được luật chơi qua hình ảnh

- Thử nhận diện ngọc ở kích thước thật khi đứng yên, đang rơi và khi các ô khác bị làm tối. Bàn, chú giải, bảng đếm và HUD phải thống nhất biểu tượng và màu. Với bộ `crystal-v1`, Kiếm vàng, Khiên xanh lục, Mana là giọt xanh dương, Nộ là lửa đỏ và Điện tích hệ là sao tím. Tim biểu thị HP. Ảnh có trong bộ tài nguyên chưa đủ để thêm một loại ngọc vào luật chơi.
- Nộ đầy tự kích hoạt khi đủ điều kiện. Mỗi Pet S trở lên chỉ có một thẻ Ultimate dọc, mặt thẻ chỉ có hình. Kiểm tra đặc quyền từ blueprint tới catalog và sự kiện thật. Với Sylvathorn, so **từng vị trí** ô Hệ phát sáng với bàn trước chiêu, rồi xác nhận ngọc vẫn còn nguyên. Với Tidecrest, kiểm tra lượng Khiên nhận và các lần hồi theo lượt. Không tự thêm nổ bàn hoặc sát thương để làm hiệu ứng nổi bật hơn.

## Kiểm tra lại bằng cùng một trận

Chọn đoạn tương ứng trong video gốc và bộ tham chiếu riêng. Ghi mốc bắt đầu, chạm, kết thúc và điểm còn khác. Giữ nguyên cặp Pet, phía đứng, seed, tốc độ phát, kích thước và phiên bản dữ liệu khi so hai bản. Nếu chỉ sửa hình, đối chiếu cả kết quả trận và mốc sự kiện. Lưu video, trích đoạn và số đo ngoài Git trong `artifacts/`. Không đưa hình hay âm thanh của video tham chiếu vào game.

Ví dụ chạy từ gốc repo với [thư viện cục bộ](../../apps/pokiwar-web/README.md). Khởi động Vite bằng `POKIWAR_DUEL_REVIEW=1 pnpm --filter pokiwar-web exec vite --host 127.0.0.1 --port 5196 --strictPort` ở tiến trình riêng. Dùng thư mục mới cho mỗi lần thử. Có thể chạy thêm bước ghi với `--clean` và thư mục khác để xem khớp khi tắt VFX. Xuất MP4 từ bản đầy đủ có âm thanh.

```sh
mkdir -p artifacts
run=$(mktemp -d artifacts/duel-review-XXXXXX)
node tools/pet-pipeline/review-duel.mjs --port 5196 --player sylvathorn \
  --opponent tidecrest --seed 441 --frames 7300 --out "$run/capture"
node tools/pet-pipeline/export-duel.mjs "$run/capture" "$run/duel.mp4"
node tools/pet-pipeline/measure-duel.mjs --video "$run/duel.mp4" \
  --capture "$run/capture" --check-cadence --check-links > "$run/measure.json"
```

- Ở 60 fps, `--check-cadence` cho phép lệch tối đa một khung hình giữa các lần ra cùng đòn ở đầu và trong chuỗi. `--check-links` phát hiện về trạng thái chờ hoặc quay về điểm xuất phát sau khi đã lao xa. Nếu thiếu chuỗi hoặc thiếu đòn để đối chiếu, chọn thêm seed có tình huống đó.
- Với Sylvathorn gặp Tidecrest ở seed 441, một bản thử có **34–69 khung hình chờ ở cả 9 lần nối đòn**, dù thời gian ra cùng đòn chỉ lệch tối đa một khung hình. Sau khi sửa, cả 9 lần nối có **0 khung hình chờ**. Đây là lý do cần kiểm tra riêng từng đòn và khoảng giữa hai đòn. Các con số này mô tả trận mẫu, không quy định tốc độ cho Pet mới.
- Xem lại video ở 1× rồi mới dừng từng khung để tìm nguyên nhân. Kiểm tra điểm bám, nhịp thở, dáng trụ, phản lực, âm thanh và độ rõ của bàn. Số khung hình lặp bằng 0 vẫn có thể đi kèm cánh cứng hoặc chân trượt. Ghi riêng phần đã đo, nhận xét khi xem và phần chủ dự án đã duyệt.

## Khi đưa Pet tiếp theo vào trận

Giữ một đối thủ quen thuộc để nhìn ra khác biệt. Chọn các lượt có đủ tình huống cần xem, kể cả khi phải dùng nhiều seed. Đổi bên để kiểm tra hướng nhìn, điểm tiếp xúc và phần hình bị che ở hai mép sân.

- [ ] Tắt VFX vẫn nhận ra Pet lấy lực ở đâu, lúc nào đòn chạm và khi nào đã lấy lại thăng bằng.
- [ ] Kiểm tra phản ứng của chính Pet đó với từng loại trong năm loại ngọc, cả khi hai cụm tan sát nhau.
- [ ] So cùng động tác ở đòn mở đầu và đòn nối. Xem thêm một lần đổi loại đòn trong chuỗi nếu bộ kỹ năng cho phép.
- [ ] Đối chiếu lần đầy Nộ và lần dùng Ultimate với sự kiện tương ứng. Kiểm tra cả những ô và tài nguyên phải giữ nguyên.
- [ ] Xem từ lúc đổi ô đến lúc có thể đi nước tiếp theo, rồi xem riêng lượt kết liễu để phát hiện nhịp dư sau khi trận kết thúc.
