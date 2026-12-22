// Draw a deterministic field of inclined elliptical orbits around a shared focus.
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const tau = 2 * Math.PI;
const tilt = -0.61;
const focus = [0.09, -0.04];

function draw() {
  const size = Math.min(2400, Math.round(canvas.clientWidth * devicePixelRatio));
  canvas.width = canvas.height = size;
  ctx.setTransform(size, 0, 0, size, size / 2, size / 2);
  ctx.translate(...focus);
  ctx.rotate(tilt);

  let seed = 732;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const spread = () => random() + random() + random() - 1.5;
  const orbit = (angle, a, b, twist) => {
    const x = a * (Math.cos(angle) - 0.29);
    const y = b * Math.sin(angle);
    return [x * Math.cos(twist) - y * Math.sin(twist), x * Math.sin(twist) + y * Math.cos(twist)];
  };

  for (let i = 0; i < 26000; i++) {
    const t = random();
    const dust = i % 5 === 0;
    const radius = 0.12 + 0.25 * t + spread() * (dust ? 0.1 : 0.009);
    const angle = random() * tau;
    const twist = 0.56 * Math.sin(4.2 * t - 1.65) + spread() * (dust ? 0.5 : 0.025);
    const [x, y] = orbit(angle, radius, radius * (0.51 + 0.29 * Math.cos(t * tau)), twist);
    const brightness = random() ** 3;
    const width = (0.00055 + brightness * 0.0011) * Math.max(1, 600 / size);
    ctx.fillStyle = i % 11 === 0 ? '#ff8950' : '#f0f3ff';
    ctx.globalAlpha = (dust ? 0.48 : 0.92) * (0.16 + brightness * 0.8);
    ctx.fillRect(x, y, width, width);
  }

  ctx.globalAlpha = 1;
  for (const [a, b, twist, angle] of [[0.38, 0.185, 0.49, 3.73], [0.32, 0.145, -0.25, 1.32], [0.26, 0.18, -0.55, 5.65]]) {
    ctx.beginPath();
    for (let j = 0; j <= 512; j++) ctx.lineTo(...orbit(j * tau / 512, a, b, twist));
    ctx.strokeStyle = '#ff91557a';
    ctx.lineWidth = 0.00085;
    ctx.stroke();
    const [x, y] = orbit(angle, a, b, twist);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 0.045);
    glow.addColorStop(0, '#ff8a5080');
    glow.addColorStop(1, '#ff662200');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 0.045, y - 0.045, 0.09, 0.09);
    ctx.fillStyle = '#ff945c';
    ctx.beginPath();
    ctx.arc(x, y, 0.006, 0, tau);
    ctx.fill();
  }
}
new ResizeObserver(draw).observe(canvas);
