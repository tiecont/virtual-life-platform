import assert from 'node:assert/strict';

export function referencePrompt(options) {
  const { stage, style, identity, pose } = options;
  const base = evolutionPrompt(options);
  if (stage !== 1)
    return (
      base +
      ' Giữ đúng bút pháp của ảnh 1, viền ngoài vuốt nhọn theo màu, khối sáng trong. ' +
      (stage === 2
        ? 'Giản lược hẳn trang bị, mào và trang sức so với ảnh 2. Nhìn bóng đen vẫn thấy đây là một giai đoạn trung gian.'
        : 'Phát triển hình khối đặc trưng của loài đến mức hoàn chỉnh, không chia vụn thành nhiều đường giáp.')
    );
  assert(['1951-D1', '2997-D1', '2510-D1', '1367-D1'].includes(style));
  return [
    'Vẽ lại ' + identity + ' thành DẠNG 1 chibi chiến đấu Pokiwar, một sprite Flash anime 2D duy nhất.',
    'Ảnh 1 CHỈ cho biết loài, màu, dấu hiệu nhận diện. Thiết kế lại hình khối lúc còn non. Bỏ tỷ lệ, độ phức tạp và tư thế trưởng thành.',
    'Ảnh 2 là mẫu bắt buộc về TỶ LỆ và NÉT TÔ. Giữ đúng chất chibi đó nhưng tuyệt đối không lấy tai, mặt, cánh, màu hay phụ kiện của ảnh 2.',
    'Khối đầu và mào chiếm hơn nửa dáng, thân cực gọn, chi ngắn theo giải phẫu. Mắt to sáng có điểm trắng, lanh lợi quyết tâm, riêng mặt nạ giữ đúng khe mắt gốc. Chỉ một dấu hiệu sức mạnh, giáp rất đơn giản.',
    pose + '.',
    'Viền màu đậm vuốt nhọn, màu sáng trong rực rỡ, ít nét trong, mảng rộng trơn, bóng cel sắc gọn như ảnh 2. Không thêm lông sợi, vảy, chi, cánh hay đồ vật. Không tả khối 3D, không vẽ em bé hoặc người lớn thu nhỏ.',
    'Toàn thân góc 3/4 hướng phải, lề trống 15%, rõ ở 128 px, nền phẳng xám lam nhạt. Không chữ, bóng sàn, hào quang hay cảnh.',
  ].join(' ');
}

export function growthPrompt(options) {
  const base = referencePrompt(options);
  if (options.stage === 1) return base;
  if (options.stage === 3)
    return (
      base +
      ' Dành cho cấp cuối một thay đổi lớn về đường bao lấy từ Original. Phát triển bộ phận đặc trưng đến mức tối đa, đổi thế chiến đấu và trọng tâm. Không lặp dáng trung gian rồi chỉ thêm hoa văn, ánh sáng hay phóng to.'
    );
  return [
    'Ảnh 1 là lúc nhỏ, ảnh 2 là lúc trưởng thành. Ảnh 3 chỉ làm chuẩn về MỨC TRƯỞNG THÀNH và uy lực Dạng 2.',
    'Tầm vóc chiến binh trẻ khoảng 14 tuổi nếu là hình người, hoặc giai đoạn tương ứng của loài. Đã đủ sức vào trận nhưng gọn, nhẹ, chưa có uy thế của ảnh 2. Bỏ hẳn trang bị hay cấu trúc đặc trưng chỉ có ở cấp cuối.',
    'Không lấy người, mặt, tóc, màu, phi kiếm, trang phục, vũ khí, vòng hay nền từ ảnh 3. Chỉ dùng giải phẫu, nhận diện và màu của hai ảnh đầu.',
    base,
  ].join(' ');
}

export function evolutionPrompt({ stage, identity, pose, style, hasOriginal }) {
  assert([1, 2, 3].includes(stage), 'Expected a numeric evolution stage from 1 to 3');
  assert(identity?.trim() && pose?.trim(), 'Missing visual identity or pose');
  const ink =
    'Vẽ duy nhất một sprite chiến đấu Pokiwar Flash 2D. Viền mực màu đậm nhạt, mảng tô trơn lớn, ít nét trong, bóng cel một mảng cắt sắc. Giữ màu và đặc trưng loài.';
  const framing =
    'Toàn thân góc 3/4 hướng PHẢI, khoảng trống 15% mọi phía, rõ khi thu 128 px. Nền phẳng xám lam nhạt, không chữ, bóng sàn hay cảnh. Không tự thêm chi, cánh, vật dụng, hiệu ứng, lông sợi, mặt người thật, tả khối 3D hoặc ánh sáng mềm.';
  const levels = [
    null,
    'DẠNG 1 chibi chiến đấu đáng yêu. Đầu hơi lớn, thân nhỏ, chi ngắn theo loài, ánh nhìn lanh lợi. Giản lược giáp và trang trí. Dáng chủ động sẵn sàng vào trận. Giữ đặc điểm hình thể riêng của ảnh 1.' +
      (style
        ? ' Ảnh 2 chỉ tham khảo cách đi nét và tỷ lệ. Không lấy màu, khuôn mặt hay đặc điểm loài từ ảnh 2.'
        : ''),
    'DẠNG 2 đang trưởng thành. Ảnh 1 là giai đoạn nhỏ, ảnh 2 là giai đoạn cuối. Vẽ giai đoạn giữa, đã qua tuổi con non. Đầu nhỏ tương đối so với ảnh 1, thân và chi đã phát triển, ánh mắt tập trung. Tầm vóc và đặc điểm chính mới hình thành một phần, chưa đạt sức nặng của ảnh 2. Trục thân, góc đầu, động tác và điểm tựa khác cả hai mốc.',
    'DẠNG 3 TRƯỞNG THÀNH HOÀN TOÀN. ' +
      (hasOriginal ? 'Dựa trên cấu trúc cơ thể và đặc trưng của Original ảnh 2. ' : '') +
      'Ảnh 1 chỉ để nhận diện và giữ nét vẽ. Bỏ hẳn tỷ lệ non của ảnh 1. Đầu nhỏ rõ rệt so với thân, ánh mắt sắc, trọng tâm chắc, tầm với phát triển tối đa theo giải phẫu gốc. Với hình người giữ vóc dáng chiến binh trưởng thành cách điệu, vai và chân rõ. Với linh vật không thân dùng tỷ lệ phần phụ so với khối chính. Tạo dáng có lực hoàn toàn khác ảnh 1. Thấy ngay tuổi trưởng thành khi bỏ qua giáp và hiệu ứng.',
  ];
  const text = [levels[stage], identity + '.', pose + '.', ink, framing].join(' ');
  if (stage !== 1)
    assert.doesNotMatch(
      text.normalize('NFC').replace(/\s+/gu, ' '),
      /(?:chibi|đầu (?:to|lớn|khổng lồ)|tí hon|chi ngắn|thân (?:tí|bé|ngắn)|chân ngắn|mắt (?:to|em bé)|nửa chiều cao)(?!\p{L})/iu,
      'Remove juvenile direction from D' + stage + ': ' + identity + ' / ' + pose,
    );
  return text;
}
