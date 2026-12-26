const canvas = document.querySelector('#orbits');
const ctx = canvas.getContext('2d');
const toggle = document.querySelector('#orbit-toggle');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const tau = 2 * Math.PI;
const accent = '#ff9258';

// Keep a stable field on resize. Bodies on tighter orbits move faster.
let seed = 98013;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const spread = () => random() + random() + random() - 1.5;
const particles = Array.from({ length: 12000 }, (_, i) => {
  const f = random();
  const phase = random() * tau;
  const brightness = random() ** 2;
  const dust = i % 5 === 0;
  const radius = 59 + f * 137 + spread() * (dust ? 43 : 5);
  return {
    radius, phase,
    height: radius * (.48 + .26 * Math.cos(f * tau)),
    tilt: .57 * Math.sin(4.2 * f - 1.65) + spread() * (dust ? .49 : .026),
    offset: f * 4,
    speed: .48 - .32 * f,
    width: .52 + brightness * .92,
    alpha: (dust ? .34 : .77) * (.24 + brightness),
    color: i % 12 === 0 ? accent : '#e7edf8'
  };
});

const bodies = [
  { radius: 195, height: 92, tilt: .49, phase: 3.73, speed: .42 },
  { radius: 161, height: 75, tilt: -.25, phase: 1.32, speed: .53 },
  { radius: 126, height: 89, tilt: -.55, phase: 5.65, speed: .74 }
];

let seconds = 0;
function draw() {
  const size = canvas.width;
  if (!size) return;
  const scale = size / 500;
  const unit = Math.max(1, 1.11 / scale);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.setTransform(scale, 0, 0, scale, size / 2, size / 2);
  ctx.translate(33, -14);
  ctx.rotate(-.61 + .065 * Math.sin(.23 * seconds));

  const count = Math.min(particles.length, 11 * size + 550);
  for (let i = 0; i < count; i++) {
    const p = particles[i];
    const angle = p.phase + seconds * p.speed;
    const tilt = p.tilt + .09 * Math.sin(seconds * .36 + p.offset);
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const x = p.radius * (Math.cos(angle) - .25);
    const y = p.height * Math.sin(angle);
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    ctx.fillRect(x * cos - y * sin, x * sin + y * cos, p.width * unit, p.width * unit);
  }

  for (const { radius, height, tilt, phase, speed } of bodies) {
    const angle = phase + seconds * speed;
    ctx.save();
    ctx.rotate(tilt + .05 * Math.sin(.4 * seconds));
    ctx.translate(-.25 * radius, 0);
    ctx.beginPath();
    ctx.ellipse(0, 0, radius, height, 0, 0, tau);
    ctx.lineWidth = Math.max(.68, .75 / scale);
    ctx.globalAlpha = .54;
    ctx.strokeStyle = accent;
    ctx.stroke();

    ctx.fillStyle = accent;
    for (let j = 0; j < 38; j++) {
      const a = angle - j * .007;
      ctx.globalAlpha = (1 - j / 38) * .75;
      ctx.fillRect(radius * Math.cos(a), height * Math.sin(a), 1.35 * unit, 1.35 * unit);
    }

    ctx.translate(radius * Math.cos(angle), height * Math.sin(angle));
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
    glow.addColorStop(0, accent);
    glow.addColorStop(.24, accent + '65');
    glow.addColorStop(1, accent + '00');
    ctx.globalAlpha = .67;
    ctx.fillStyle = glow;
    ctx.fillRect(-30, -30, 60, 60);
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, 4.3, 0, tau);
    ctx.fill();
    ctx.restore();
  }
}

let playing = !reducedMotion.matches;
let frame;
let lastTime;
function tick(now) {
  if (now - lastTime >= 32) {
    seconds += Math.min(.08, (now - lastTime) / 1000);
    lastTime = now;
    draw();
  }
  frame = requestAnimationFrame(tick);
}

function syncPlayback() {
  cancelAnimationFrame(frame);
  toggle.classList.toggle('playing', playing);
  toggle.setAttribute('aria-label', playing ? 'Pause animation' : 'Play animation');
  if (playing && !document.hidden) {
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }
}

new ResizeObserver(() => {
  const size = Math.min(1800, Math.round(canvas.clientWidth * devicePixelRatio));
  canvas.width = canvas.height = size;
  draw();
}).observe(canvas);
toggle.hidden = false;
toggle.addEventListener('click', () => {
  playing = !playing;
  syncPlayback();
});
reducedMotion.addEventListener('change', () => {
  playing = !reducedMotion.matches;
  syncPlayback();
});
document.addEventListener('visibilitychange', syncPlayback);
syncPlayback();
