const action = document.querySelector('#action');
const canvas = document.querySelector('canvas');
const context = canvas.getContext('2d');
const play = document.querySelector('#play');
const replay = document.querySelector('#replay');
const status = document.querySelector('#status');
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
let sheet;
let frame = 0;
let timer;

function draw() {
  context.clearRect(0, 0, 512, 512);
  context.drawImage(sheet, (frame % 4) * 512, Math.floor(frame / 4) * 512, 512, 512, 0, 0, 512, 512);
}

function pause() {
  clearInterval(timer);
  timer = undefined;
  play.textContent = 'Phát';
}

function start() {
  pause();
  if (frame === 15) frame = 0;
  draw();
  play.textContent = 'Tạm dừng';
  timer = setInterval(() => {
    frame = (frame + 1) % 16;
    draw();
    if (frame === 15 && action.value !== 'idle') pause();
  }, 125);
}

async function loadAction() {
  pause();
  play.disabled = replay.disabled = true;
  status.textContent = 'Đang tải…';
  context.clearRect(0, 0, 512, 512);
  const image = new window.Image();
  sheet = image;
  image.src = action.selectedOptions[0].dataset.image;
  try {
    await image.decode();
  } catch {
    if (sheet === image) status.textContent = 'Không tải được ảnh nguồn.';
    return;
  }
  if (sheet !== image) return;
  if (image.naturalWidth !== 2048 || image.naturalHeight !== 2048) {
    status.textContent = 'Kích thước ảnh nguồn không khớp.';
    return;
  }
  frame = 0;
  draw();
  play.disabled = replay.disabled = false;
  status.textContent = '16 khung hình · 8 khung/giây';
  if (!motion.matches) start();
}

action.addEventListener('change', loadAction);
play.addEventListener('click', () => timer === undefined ? start() : pause());
replay.addEventListener('click', () => { frame = 0; start(); });
motion.addEventListener('change', () => { if (motion.matches) pause(); });
loadAction();
