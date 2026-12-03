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
const reference = document.querySelector('#flow-reference');
const time = document.querySelector('#time');
const play = document.querySelector('#play');
const replay = document.querySelector('#replay');
const status = document.querySelector('#status');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
let sheet, aura, glow, beam, impact, motes, animation;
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

// The near-side foreclaw at (1470, 824) on the 1672 × 941 combat plate sets the study contact.
const target = { x: 1470 / 1672 * 960, y: 824 / 941 * 560 };
const actorScale = 0.80;
const actorOrigin = { x: 26, y: 10 };

function drawRelease(seconds, cell) {
  if (seconds <= 5.22 || seconds >= 6.62) return;
  ctx.save();
  // R02 already carries straight alpha. The R01 comparison uses its original RGB-on-black sheet.
  ctx.globalCompositeOperation = impact ? 'source-over' : 'lighter';
  if (seconds < 6.28) {
    const [, , tipX, tipY] = blade[cell];
    const x = actorOrigin.x + (left + tipX) * actorScale;
    const y = actorOrigin.y + (top + tipY) * actorScale;
    const length = Math.hypot(target.x - x, target.y - y);
    // The art enters at x=0, tapers to a point at x=1254, and is centered on row 191.
    const travel = Math.min(1, Math.max(0, (seconds - 5.22) / 0.22));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(target.y - y, target.x - x));
    ctx.globalAlpha = Math.min(1, (6.28 - seconds) / 0.34);
    if (impact) {
      // R02 socket (361,282) and tip (1773,282): grow uniformly from the socket to the reference target.
      const releaseScale = length / (1773 - 361) * travel;
      ctx.scale(releaseScale, releaseScale);
      ctx.drawImage(beam, -361, -282);
    } else {
      const scale = length / 1254;
      ctx.beginPath();
      ctx.rect(0, -190 * scale, 1376 * scale, 380 * scale);
      ctx.clip();
      ctx.drawImage(beam, 0, 4, 1376, 374, -length * (1 - travel), -187 * scale, 1376 * scale, 374 * scale);
    }
    ctx.restore();
  }
  if (seconds >= 5.44 && seconds < 6.25) {
    // Contact center at source (343, 630). The burst and ground ring share this registration.
    const age = seconds - 5.44;
    const scale = (0.22 + 0.10 * Math.min(1, age / 0.16)) * (impact ? 0.71 : 1);
    ctx.globalAlpha = Math.min(1, age / 0.05, (6.25 - seconds) / 0.40);
    if (impact) ctx.drawImage(impact, target.x - 470 * scale, target.y - 322 * scale, impact.width * scale, impact.height * scale);
    else ctx.drawImage(beam, 2, 392, 678, 372, target.x - 341 * scale, target.y - 238 * scale, 678 * scale, 372 * scale);
  }
  if (seconds >= 5.62) {
    const age = seconds - 5.62;
    const scale = (0.28 + age * 0.05) * (motes ? 0.70 : 1);
    ctx.globalAlpha = Math.min(1, age / 0.16, (6.62 - seconds) / 0.55);
    if (motes) ctx.drawImage(motes, target.x - 490 * scale, target.y - 263 * scale - 18 * age, motes.width * scale, motes.height * scale);
    else ctx.drawImage(beam, 696, 392, 676, 372, target.x - 338 * scale, target.y - 256 * scale - 18 * age, 676 * scale, 372 * scale);
  }
  ctx.restore();
}

// Orbit the complete R02 plate in a tilted plane. Each successive pair of source
// flanks climbs around the same vertical axis, widening above the planted feet.
function drawChargeVortex(seconds) {
  const charge = seconds - 0.80;
  if (charge <= 0 || seconds >= 5.62) return;
  const lifetime = 2.35;
  const axis = left + 247;
  const release = Math.min(1, (5.62 - seconds) / 0.64);
  for (const birth of [0, 0.74, 1.48, 2.22, 2.96, 3.70]) {
    const age = charge - birth;
    if (age <= 0 || age >= lifetime) continue;
    const rise = age / lifetime;
    const angle = 2.95 * age + 1.15 * birth;
    const radius = 0.17 + 0.055 * rise;
    const height = top + 457 - 380 * rise;
    const opacity = Math.min(1, age / 0.23, (lifetime - age) / 0.40) * release;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.translate(axis, height);
    ctx.scale(1, 0.28);
    ctx.rotate(angle);
    ctx.scale(radius, radius);
    ctx.drawImage(aura, -aura.width / 2, -aura.height / 2);
    ctx.restore();
  }
}

function draw(seconds) {
  const [, cell, name] = poses.findLast(([start]) => seconds >= start);
  ctx.fillStyle = '#151b23';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(actorOrigin.x, actorOrigin.y);
  ctx.scale(actorScale, actorScale);
  drawChargeVortex(seconds);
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
  ctx.restore();
  drawRelease(seconds, cell);
  document.querySelector('#pose').textContent = name + ' · Ô nguồn ' + cell + '/16';
  document.querySelector('#clock').value = seconds.toFixed(2) + ' / 8.00 s';
  time.value = String(seconds);
  document.querySelector('#compare').hash = 't=' + seconds.toFixed(3);
}

let playing = false;
let startedAt = 0;
let position = 0;

function syncReference() {
  if (!reference.open) return;
  if (!video.hasAttribute('src')) {
    video.preload = 'auto';
    video.src = video.dataset.src;
    video.load();
  }
  if (video.readyState < 1) return;
  video.currentTime = position;
  if (playing) video.play().catch(() => {});
  else video.pause();
}

function pause() {
  playing = false;
  video.pause();
  window.cancelAnimationFrame(animation);
  play.textContent = 'Phát';
}

function tick(now) {
  if (!playing) return;
  position = Math.min(8, (now - startedAt) / 1000);
  draw(position);
  if (position >= 8) pause();
  else animation = window.requestAnimationFrame(tick);
}

function start() {
  if (position >= 8) position = 0;
  window.cancelAnimationFrame(animation);
  startedAt = window.performance.now() - position * 1000;
  playing = true;
  play.textContent = 'Tạm dừng';
  syncReference();
  tick(window.performance.now());
}

play.addEventListener('click', () => playing ? pause() : start());
replay.addEventListener('click', () => { position = 0; start(); });
time.addEventListener('input', () => {
  pause();
  position = Number(time.value);
  draw(position);
  syncReference();
});
reduced.addEventListener('change', () => { if (reduced.matches) pause(); });
reference.addEventListener('toggle', () => {
  if (reference.open) syncReference();
  else video.pause();
});
video.addEventListener('loadedmetadata', syncReference);

async function loadStudy() {
  const hasExtracts = Boolean(canvas.dataset.impact);
  const [raw, auraImage, glowImage, beamImage, impactImage, motesImage] = await Promise.all([
    loadImage(canvas.dataset.sheet), loadImage(canvas.dataset.aura), loadImage(canvas.dataset.glow), loadImage(canvas.dataset.beam),
    ...(hasExtracts ? [loadImage(canvas.dataset.impact), loadImage(canvas.dataset.motes)] : []),
  ]);
  if (raw.width !== 2048 || raw.height !== 2048 || beamImage.width !== (hasExtracts ? 1920 : 1376) ||
    beamImage.height !== (hasExtracts ? 528 : 768) ||
    (hasExtracts && [impactImage, motesImage].some(img => img.width !== 960 || img.height !== 535)) ||
    [auraImage, glowImage].some(img => img.width !== 1728 || img.height !== 2304)) {
    throw new Error('Unexpected source dimensions');
  }
  sheet = keySheet(raw);
  aura = auraImage;
  glow = glowImage;
  beam = beamImage;
  impact = impactImage;
  motes = motesImage;
  draw(0);
  play.disabled = replay.disabled = time.disabled = false;
  status.textContent = '';
  const at = new window.URLSearchParams(window.location.hash.slice(1)).get('t');
  if (at !== null && Number.isFinite(Number(at))) {
    position = Math.max(0, Math.min(8, Number(at)));
    draw(position);
  } else if (!reduced.matches) start();
}
loadStudy().catch(() => { status.textContent = 'Không đọc được nguồn đã ghim. Vui lòng kiểm tra bản gốc.'; });
