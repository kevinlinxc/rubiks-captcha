// Demo only, not part of the package. Throws cube-coloured stickers out of
// the middle of `rect`, then cleans up after itself.
const COLORS = ['#f5f5f2', '#ffd600', '#c91a33', '#ff660d', '#00a366', '#0d5cc7'];
const COUNT = 140, GRAVITY = 1500, DRAG = 1.6, LIFE = 3.2;

export function confetti(rect) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  // Above the cube panel, and never in the way of a click.
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2147483647;pointer-events:none';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);

  const x0 = rect.left + rect.width / 2, y0 = rect.top + rect.height / 2;
  const bits = Array.from({ length: COUNT }, (_, i) => {
    // Mostly upwards, spread about 75 degrees to each side.
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = 500 + Math.random() * 900;
    return {
      x: x0, y: y0, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      size: 7 + Math.random() * 6, color: COLORS[i % COLORS.length],
      spin: Math.random() * 6, spinV: (Math.random() - 0.5) * 12, flip: Math.random() * 6, flipV: 5 + Math.random() * 8,
    };
  });

  let last, age = 0;
  const step = (now) => {
    const dt = Math.min(0.033, (now - (last ?? now)) / 1000);
    last = now;
    age += dt;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalAlpha = Math.min(1, (LIFE - age) / 0.6);
    let alive = false;
    for (const b of bits) {
      const k = Math.exp(-DRAG * dt);
      b.vx *= k;
      b.vy = b.vy * k + GRAVITY * dt * 0.6;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.spin += b.spinV * dt;
      b.flip += b.flipV * dt;
      if (b.y > H + 20) continue;
      alive = true;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.spin);
      g.scale(1, Math.cos(b.flip)); // tumbling
      g.fillStyle = b.color;
      g.strokeStyle = 'rgba(0,0,0,.18)'; // so white ones show on a white card
      g.beginPath();
      g.roundRect(-b.size / 2, -b.size / 2, b.size, b.size, b.size * 0.2);
      g.fill();
      g.stroke();
      g.restore();
    }
    if (alive && age < LIFE) requestAnimationFrame(step);
    else canvas.remove();
  };
  requestAnimationFrame(step);
}
