# Diễn hoạt từng Pet trong Blender

Trong Pet Studio cục bộ, chọn Pet, nạp các lớp PNG 512 × 512 ở Intake, đặt điểm xoay ở Blueprint và chọn **Xuất .zip**. Giữ nguyên ảnh đã duyệt. Bản thiết kế ở đây chỉ điều khiển hình ảnh, không thay đổi luật hoặc số lần sát thương.

## Bắt đầu một cảnh riêng

Chạy từ gốc dự án. Dùng đường dẫn mới cho từng bản. Quy trình đọc các PNG và JSON trong gói cục bộ. Không mở tệp Blender của người khác trên máy chủ.

```sh
mkdir -p artifacts/motion
env -u DISPLAY -u WAYLAND_DISPLAY blender -b --factory-startup --disable-autoexec \
  --python-exit-code 1 --python tools/pet-pipeline/blender-motion/scene.py -- \
  --layers /path/to/pet-rig.zip --save artifacts/motion/pet.blend
```

Có thể thay tệp zip bằng thư mục chứa `pet-rig.json` và `parts/`. Mặc định cảnh có các lớp ảnh với vật liệu đã đóng gói, điểm xoay và các khoảng thời gian trống. Thiết kế riêng cho từng Pet. Cảnh mới không có động tác mẫu và sẽ bị từ chối nếu giữ tư thế tĩnh.

Để tách thân thành các mảnh, truyền thêm `--layout path/to/layout.json`. Khai báo `spine` là tọa độ gốc thân, `bones` theo thứ tự cha trước con, mỗi phần gồm `name`, `parent`, `pivot`, `depth`, `contour` và `uv` nếu phần bị che cần lấy mẫu từ vùng khác cùng ảnh. Điểm tính bằng pixel từ góc trên trái. Phần thân có thể gắn vào `root`, `spine` hoặc phần đã có. Dữ liệu cho hai bộ hình hiện có ở `apps/pokiwar-web/src/scene/joint-art.ts`. Các tệp JSON trong thư mục này là khóa tạo dáng riêng, kiểm tra mã băm lớp thân khi dựng bằng `--sheet`.

## Dựng tư thế trụ

Nếu cả thân và đầu nằm trong cùng ảnh, truyền PNG vuông cho `--layers`. Vùng đầu đã được tách bằng `contour` sẽ dùng cùng ảnh với thân. Truyền cả thư mục chứa hai bản sao của ảnh có thể làm tư thế ban đầu hiện chồng lên các khớp.

Trong layout, `supports` ánh xạ tên chân sang ba khớp liên tiếp dưới `spine`. Đặt tên các khớp theo thứ tự gốc, gốc kèm hậu tố `Hinge`, gốc kèm hậu tố `Pad`. Các điểm xoay tương ứng với hông hoặc vai, đầu gối hoặc khuỷu, và cổ chân. Phần mềm dùng các mốc `Pad` để căn bàn chân với mặt sàn và giữ chân trụ khi ăn ngọc.

Trong sheet, `stance.offsets` điều chỉnh dáng thân khi đứng. Với từng chân, `stance.contacts` lưu `mark` gồm x, y của cổ chân trong hệ tọa độ ảnh 512 và góc bàn chân theo độ. `bend` chọn hướng gập khớp với giá trị 1 hoặc -1. Trường `max_flexion` giới hạn góc gập theo độ để khớp không lật khi thân hạ thấp. Blender giải hai đoạn xương cứng tại từng khóa. Trong `stance.release`, mỗi khóa gắn với số khung hình có sẵn của chiêu. Giá trị 0 giữ chân trụ, 1 thả chân theo động tác và các giá trị trung gian chuyển dần giữa hai thế. Khóa không khai báo giữ chân trụ. Kiểm tra độ lệch tại cổ chân trong suốt chu kỳ thở và dấu tiếp đất khi hồi thế. Nếu chân không với tới, chỉnh lại trọng tâm và điểm tựa trong sheet.

## Mốc tiếp đất của rig tách lớp

Khi các phần chân đã nằm trong ảnh thân và không có bộ khớp `Pad`, ghi `sole` trong layout theo tọa độ Y của mặt tiếp đất trên ảnh 512 px, tính từ mép trên. Đối chiếu `ameton.layout.json`, `krystagon.layout.json` và `kuroba.layout.json` với các sheet cùng tên. Dùng đúng ảnh có SHA-256 trong sheet. Blender giữ mốc trong cảnh và xuất vào performance. Client căn gốc một lần khi nạp, giữ nguyên dịch chuyển trong lúc diễn. Không dùng mốc này cho Pet bay lơ lửng.

Kiểm tra chân so với vòng nền ở tư thế chờ, khung chạm và lúc thu đòn. Chạy lại build và mô phỏng sau khi đổi mốc. Dùng `tools/asset-pipeline/upload-pinned-intake.mjs pet PET_KEY` cho JSON rig sau khi duyệt. Công cụ xác minh hash trước và sau khi tải. Quy trình publish bundle riêng vẫn áp dụng.

## Tư thế bay và nối đòn

Với Pet giữ độ cao khi chờ, dùng khớp bay tự do trong layout và đặt góc gập chân trong từng khóa. Bỏ `supports` và `stance` khi không có điểm trụ. Kiểm tra độ cao thân theo cánh, độ trễ của đuôi và khoảng trống dưới chân ở cả hai hướng. Giữ động tác hạ thấp khi lao vào, nâng thân khi lấy lại khoảng cách và hạ cánh khi gục.

Với đòn phun hơi hoặc phát sáng từ cánh, đặt đường bay trong hai kênh `x` và `y` của khớp `spine`. Kiểm tra cả thế bay thường và lần nối đòn từ cự ly gần. Vị trí `body` chiếu xuống sàn làm tâm bóng và xác định tâm hiệu ứng Khiên. Mốc `emitter` và các mốc đầu cánh tiếp tục điều khiển điểm phát khi thân di chuyển.

Đặt phần tiếp đà ở đầu đoạn sau `contact`. Khi còn đòn kế tiếp, Pet giữ cự ly giao đấu. Đòn lướt có vũ khí ở tay phụ chuyển thế từ 18% đoạn hồi để giữ đà vung tay. Các đòn khác dùng 35% để thân có thời gian nâng lên. Sau đó, tư thế cũ tiếp tục chuyển động trong lúc Pet lấy đà cho chiêu mới. Khung đầu của chiêu mới tiếp nối phần lấy đà đã hiển thị. Chỉ phần cuối chuỗi sử dụng toàn bộ đoạn quay về vị trí chờ. Kiểm tra cả hai đòn giống nhau liên tiếp và tình huống đổi từ cận chiến sang tầm xa.

## Điểm bám và nhịp chuyển động

Gắn `socket` trực tiếp vào phần có chuyển động. Trường `point` dùng tọa độ trên ảnh gốc. Điểm `emitter` theo miệng, `wingL`, `wingR`, `fanL`, `fanR` theo từng đầu cánh, `claw` theo móng, `offhand` theo tay còn lại. Chỉ đặt những điểm có trên cơ thể Pet. Dùng khóa riêng cho từng đòn, kể cả hồi thế sau khi chạm. Với Pet bay, kiểm tra khung thấp nhất của thân, thời điểm đập xuống, thời điểm đạt độ cao tối đa và độ trễ của đuôi. Đặt các khớp đuôi theo đường cong, từ gốc đến chóp, mỗi khớp làm con của khớp liền trước. Với Pet chạy, kiểm tra chân trụ và khoảng cách chạm trên sân ở tỷ lệ thật.

Chạy `review-duel.mjs` với `--clean` rồi chạy lại cùng seed có VFX để so tư thế, điểm phát và va chạm. Kiểm tra `timing.json` và `battle.json` để xác nhận số lần chạm. Thời gian của hiệu ứng kéo dài qua va chạm không tạo thêm sát thương.

## Dựng và kiểm tra

1. Dùng camera trực giao, chỉnh các đối tượng con theo khớp, vị trí và góc quay. Giữ UV, hình gốc và tỷ lệ nhân vật. Khi tay chuyển qua thân hoặc đuôi đổi chiều, kiểm tra các chỗ khuất và thứ tự lớp bằng thuộc tính `order`. Cảnh dùng các mảnh cứng có cha con. Bộ xuất đọc ma trận vật thể, không xuất mô phỏng vải, biến dạng đỉnh, thay đổi camera hoặc vật liệu.
2. Ở Timeline, chọn từng đoạn `idle`, `sword_strike`, `elemental_cast`, `rage_skill`, `card_cast`, `guard_buff`, `hit`, `faint`. Tạo dáng và nhịp khác nhau. Đặt các marker `.start`, `.wind`, `.release`, `.contact` và `.end` theo thứ tự. Dùng Graph Editor để chỉnh gia tốc và độ trễ. Hai Pet vào thẳng trạng thái chờ. Khi quay về thế, nối mượt với khung đầu.
3. Trong thuộc tính tùy chỉnh `timeline` của Scene, đặt tên hiển thị `title` và loại trình diễn `kind` cho từng đoạn. Giá trị `body` giữ vị trí, `dash` di chuyển, `wave` truyền hiệu ứng ra xa, `field` tạo vùng hiệu ứng trên sàn. Với `dash`, đặt `gap` theo khoảng cách hai gốc tại điểm chạm, tạo keyframe cho thuộc tính `approach` của `root` từ 0 đến 1 rồi về 0. Hình dáng và thời gian do người dựng quyết định. Mốc chạm đồng bộ với sự kiện game. Giữ nguyên quy tắc combat.
4. Lưu một bản Blender có thể sửa tiếp. Xuất JSON từ cảnh đã lưu bằng lệnh sau.

```sh
env -u DISPLAY -u WAYLAND_DISPLAY blender -b --factory-startup --disable-autoexec \
  artifacts/motion/pet.blend --python-exit-code 1 \
  --python tools/pet-pipeline/blender-motion/scene.py -- \
  --export artifacts/motion/pet.json
```

5. Trong Blueprint, chọn **Nhập chuyển động Blender**. Xem từng chiêu ở 1× trước, sau đó dùng nút lấy đà, phát chiêu, chạm mục tiêu, đổi hướng và thanh tua. Kiểm tra cả hai phía. Khung xem này cô lập chuyển động, không hiển thị VFX, bàn ngọc hoặc camera rung. Nếu đổi ảnh nguồn, phải dựng và xuất lại. **Gỡ chuyển động khỏi bản nháp** cho phép quay về rig theo lớp trước khi lưu.
6. Chọn **Lưu rig vào Intake**, sau đó Build trong tab Publish. Dùng chế độ cục bộ và giữ các cổng duyệt riêng trước khi phát hành. Cách tương đương cho bản nháp đã có đủ lớp trong bộ nhớ đệm cục bộ được ghi dưới đây. Lệnh bind chỉ thay tham chiếu cấu hình rig trong blueprint đang làm.

```sh
pnpm --filter @aetheria/pet-layer-rig build
node --import tsx tools/pet-pipeline/blender-motion/bind.ts PET_KEY artifacts/motion/pet.json
node tools/pet-pipeline/build-pet.mjs --key PET_KEY --skip-sync
```

Sau Build, kiểm tra trong trận có và không có hiệu ứng. Đối chiếu nhịp và độ rõ với video riêng của chủ dự án. Nếu muốn khôi phục, dùng tham chiếu cấu hình trước đó mà lệnh bind đã in ra và chạy lại Build. Không ghi đè bundle đã phát hành.

## Thử chuyển động với một ảnh vuông đã duyệt

Áp dụng cho ảnh thư viện cục bộ đã có quyết định duyệt, chưa có bộ lớp riêng. Dùng bố cục riêng theo hình thể. Trong `--layout`, khai báo `pixels` bằng chiều rộng thực, đặt `role` là `head` cho đầu và `body` cho các vùng thân. Khai báo `contour` từng vùng theo hệ tọa độ 512 × 512. Cả hai vai trò cùng dùng một ảnh. Kiểm tra viền các khớp ở góc xoay lớn vì ảnh không chứa phần bị khuất.

Ví dụ dưới đây dựng cảnh Mộc S và đặt bản xuất vào thư mục xem thử của web. Dùng đường dẫn lưu mới và giữ bản cũ để đối chiếu.

```sh
rig=tools/pet-pipeline/blender-motion
art=artifacts/pokiwar-production/library/lo-02/flow/layers/1954-D2.png
store=artifacts/pokiwar-production/motion
mkdir -p "$store"
hash=$(sha256sum "$art" | cut -d' ' -f1)
env -u DISPLAY -u WAYLAND_DISPLAY blender -b --factory-startup --disable-autoexec \
  --python-exit-code 1 --python "$rig/scene.py" -- \
  --layers "$art" --layout "$rig/sylvathorn.layout.json" --sheet "$rig/sylvathorn.json" \
  --save "$store/$hash.blend" --export "$store/$hash.json"
```

Web ưu tiên rig trong manifest. Với ảnh thư viện, web kiểm tra nguồn duyệt, SHA-256 và dữ liệu chuyển động trước khi dựng. Chuyển tệp JSON ra khỏi thư mục này rồi tải lại tài nguyên để quay về ảnh tĩnh. Quy trình này chỉ dành cho xem thử cục bộ. Muốn nhập vào Pet Studio và phát hành vẫn cần bộ lớp và các bước duyệt bên trên.

Để quay một trận từ trình duyệt ẩn, chạy Vite cục bộ rồi dùng `node tools/pet-pipeline/review-duel.mjs --port 5197 --player pyremane --opponent sylvathorn --seed 65 --out artifacts/motion/duel`. Dùng cổng thực tế và thư mục trống. Đối chiếu `battle.json` với `timing.json`. Mỗi mục `surges` ghi lượt, bên đánh và các ô Hệ trước khi đánh. Công cụ báo lỗi nếu một đòn chỉ đọc ngọc lại làm thay đổi bàn.

## Atlas và điểm bám hiệu ứng

Mỗi Pet dùng một bộ đường bao, khớp cha con và bảng tư thế riêng. Khi dùng một atlas, tách vùng UV theo khớp trên đúng ảnh PNG có mã SHA-256 ghi trong bảng tư thế. Thêm `socket` vào vùng chuyển động để trình diễn hiệu ứng theo tọa độ tại khung đang vẽ. `point` dùng tọa độ pixel của atlas gốc. `offhand` bám tay thứ hai của Sylvathorn. `emitter` theo đầu của Tidecrest. Xem tệp `.layout.json` của từng Pet. Kiểm tra lúc thu đòn và đứng chờ để phát hiện chỗ khớp hở hoặc cánh đứng yên.

Ví dụ sau chạy từ gốc dự án với intake và atlas đã nhập. Lệnh bind ghi cấu hình vào bản nháp cục bộ. Chỉ dùng `--atlas` cho atlas 512 px có hai vùng vai trò body và head và mã nguồn khớp bản nháp.

```sh
id=tidecrest
rig=tools/pet-pipeline/blender-motion
out=$(mktemp -d)
env -u DISPLAY -u WAYLAND_DISPLAY /usr/bin/blender -b --factory-startup --disable-autoexec \
  --python-exit-code 1 --python "$rig/scene.py" -- \
  --layers ".asset-cache/intake/pet/$id/core_body_raw.png" \
  --layout "$rig/$id.layout.json" --sheet "$rig/$id.json" \
  --save "$out/$id.blend" --export "$out/$id.json"
node --import tsx "$rig/bind.ts" "$id" "$out/$id.json" --atlas
node tools/pet-pipeline/build-pet.mjs --key "$id" --skip-sync
```
