import assert from 'node:assert/strict';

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
