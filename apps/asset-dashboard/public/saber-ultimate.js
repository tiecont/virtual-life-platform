// Times are review choreography in seconds. Cells are one-based, row-major in the retained Ultimate sheet.
const poses = [
  [0, 1, 'Chờ'], [0.45, 2, 'Vào thế'], [0.8, 3, 'Rút kiếm lấy đà'],
  [1.55, 4, 'Nâng kiếm'], [2.05, 5, 'Tụ lực'], [2.55, 6, 'Tụ lực'],
  [3.25, 7, 'Giữ kiếm trên cao'], [4.05, 8, 'Đỉnh tụ lực'],
  [4.70, 9, 'Xoay vai'], [4.86, 10, 'Vung kiếm'], [5.04, 11, 'Chém tới'],
  [5.22, 12, 'Phóng về bên phải'], [5.48, 13, 'Giữ hướng phóng'],
  [6.28, 14, 'Thu kiếm'], [6.90, 15, 'Hồi thế'], [7.48, 16, 'Trở về chờ'],
];
// Source blade guard and tip in each 512 px tile. During the overhead pose, the existing sheet clips the tip.
const blade = {
  3: [326, 201, 397, 24], 4: [319, 159, 283, 2], 5: [272, 117, 251, 2],
  6: [269, 119, 248, 2], 7: [268, 116, 249, 2], 8: [267, 117, 242, 2],
  9: [222, 169, 373, 80], 10: [168, 145, 75, 25], 11: [345, 266, 476, 126],
  12: [329, 333, 495, 417], 13: [326, 330, 494, 396],
};
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const video = document.querySelector('video');
const time = document.querySelector('#time');
const play = document.querySelector('#play');
const replay = document.querySelector('#replay');
const status = document.querySelector('#status');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
let sheet, aura, glow, animation;
const left = 54, top = 22;

async function loadImage(src) {
  const image = new window.Image();
  image.src = src;
  await image.decode();
  return image;
}

function keySheet(image) {
  const source = document.createElement('canvas');
  source.width = source.height = 2048;
  const buffer = source.getContext('2d');
  buffer.drawImage(image, 0, 0);
  const pixels = buffer.getImageData(0, 0, 2048, 2048);
  const rgba = pixels.data;
  for (let i = 0; i < rgba.length; i += 4) {
    // Only remove the sampled saturated pink key. Preserve the authored poses and light source marks.
    if (rgba[i] > 215 && rgba[i + 1] < 75 && rgba[i + 2] > 95 && rgba[i + 2] < 185) rgba[i + 3] = 0;
  }
  buffer.putImageData(pixels, 0, 0);
  return source;
}

function draw(seconds) {
  const [, cell, name] = poses.findLast(([start]) => seconds >= start);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (seconds >= 0.8 && seconds < 6.9) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, (seconds - 0.8) / 2.3, (6.9 - seconds) / 1.6));
    ctx.drawImage(aura, left + 40, 16, 384, 512);
    ctx.restore();
  }
  const index = cell - 1;
  ctx.drawImage(sheet, index % 4 * 512, Math.floor(index / 4) * 512, 512, 512, left, top, 512, 512);
  if (blade[cell]) {
    const [x, y, tipX, tipY] = blade[cell];
    // Map the centerline of the full transparent plate (tip y=70, base y=2090) to this source blade.
    const scale = Math.hypot(tipX - x, tipY - y) / 2020;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(0.85, (seconds - 0.8) / 1.2, (6.28 - seconds) / 0.65));
    ctx.translate(left + x, top + y);
    ctx.rotate(Math.atan2(tipY - y, tipX - x) + Math.PI / 2);
    ctx.scale(scale, scale);
    ctx.drawImage(glow, -864, -2090);
    ctx.restore();
  }
  document.querySelector('#pose').textContent = name + ' · Ô nguồn ' + cell + '/16';
  document.querySelector('#clock').value = seconds.toFixed(2) + ' / 8.00 s';
  time.value = String(seconds);
}

function pause() {
  video.pause();
  window.cancelAnimationFrame(animation);
  play.textContent = 'Phát';
}

function tick() {
  const seconds = Math.min(8, video.currentTime);
  draw(seconds);
  if (seconds >= 8 || video.ended) { pause(); return; }
  if (!video.paused) animation = window.requestAnimationFrame(tick);
}

async function start() {
  if (video.currentTime >= 7.99) video.currentTime = 0;
  try {
    await video.play();
    if (video.paused) return;
    play.textContent = 'Tạm dừng';
    window.cancelAnimationFrame(animation);
    tick();
  } catch {
    status.textContent = 'Nhấn Phát để xem bản dựng.';
  }
}

play.addEventListener('click', () => video.paused ? start() : pause());
replay.addEventListener('click', () => { video.currentTime = 0; start(); });
time.addEventListener('input', () => {
  pause();
  video.currentTime = Number(time.value);
  draw(Number(time.value));
});
reduced.addEventListener('change', () => { if (reduced.matches) pause(); });
video.addEventListener('error', () => { pause(); status.textContent = 'Không tải được phim xoáy sáng.'; });

async function loadStudy() {
  const [raw, auraImage, glowImage] = await Promise.all([
    loadImage(canvas.dataset.sheet), loadImage(canvas.dataset.aura), loadImage(canvas.dataset.glow),
  ]);
  if (raw.width !== 2048 || raw.height !== 2048 || [auraImage, glowImage].some(img => img.width !== 1728 || img.height !== 2304)) {
    throw new Error('Unexpected source dimensions');
  }
  sheet = keySheet(raw);
  aura = auraImage;
  glow = glowImage;
  draw(0);
  if (video.readyState < 2) await new Promise((resolve, reject) => {
    if (video.error) return reject(video.error);
    video.addEventListener('loadeddata', resolve, { once: true });
    video.addEventListener('error', reject, { once: true });
  });
  play.disabled = replay.disabled = time.disabled = false;
  status.textContent = '';
  if (!reduced.matches) await start();
}
loadStudy().catch(() => { status.textContent = 'Không đọc được nguồn đã ghim. Vui lòng kiểm tra bản gốc.'; });
