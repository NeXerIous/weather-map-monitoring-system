// Perspective projection in camera space; z is distance in focal lengths.
export function animate(canvas, weather, paused) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const scene = canvas.parentElement;
  const rain = weather === "rain",
    sunny = weather === "sun";
  const particles = Array.from({ length: rain ? 850 : 420 }, () => ({
    x: Math.random(),
    y: Math.random(),
    z: 0.45 + Math.random() * 2,
    phase: Math.random() * 6.28,
  }));
  let w,
    h,
    frame,
    last = 0,
    t = 0,
    active = false,
    mx = 0,
    my = 0,
    x = 0,
    y = 0;
  function resize() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio, 1.5);
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw();
  }
  function birds() {
    const mobile = w < 760;
    const centerX =
      w * (mobile ? 0.28 : 0.548) + w * 0.055 * Math.sin(t * 0.17);
    const centerY = h * (mobile ? 0.26 : 0.265) + 14 * Math.cos(t * 0.35);
    for (let i = 0; i < 6; i++) {
      const z = 1 + i * 0.14 + 0.16 * Math.sin(t * 0.45 + i);
      const lift = Math.sin(t * 4 + i * 1.3) * 4;
      ctx.save();
      ctx.translate(
        centerX + ((i % 2 ? 1 : -1) * i * 21 + x * 10) / z,
        centerY + (i * 12 + Math.cos(i * 9 + t) * 9 + y * 12) / z,
      );
      const scale = ((mobile ? 0.7 : 1) * 1.25) / z;
      ctx.scale(scale, scale);
      ctx.rotate(0.23 * Math.sin(i + t));
      ctx.fillStyle = "rgba(30,57,64," + 0.86 / z + ")";
      ctx.beginPath();
      ctx.moveTo(-10, lift);
      ctx.quadraticCurveTo(-4, lift - 2, 0, 0);
      ctx.quadraticCurveTo(4, lift - 2, 10, lift);
      ctx.quadraticCurveTo(5, lift, 0, 2.5);
      ctx.quadraticCurveTo(-5, lift, -10, lift);
      ctx.fill();
      ctx.restore();
    }
  }
  function draw() {
    ctx.clearRect(0, 0, w, h);
    if (sunny) {
      birds();
      return;
    }
    ctx.fillStyle = "white";
    ctx.strokeStyle = "#f7ffff";
    for (const p of particles) {
      const z = p.z;
      const px =
        ((((p.x * (w + 120) +
          (Math.sin(t + p.phase) * 12 - t * (rain ? 86 : 14) + x * 28) / z) %
          (w + 120)) +
          w +
          120) %
          (w + 120)) -
        60;
      const py =
        ((p.y * (h + 60) + (t * (rain ? 580 : 58) + y * 18) / z + h + 60) %
          (h + 60)) -
        30;
      ctx.globalAlpha = Math.min(1, (rain ? 0.65 : 1.2) / z);
      ctx.beginPath();
      if (rain) {
        ctx.lineWidth = 1 / z;
        ctx.moveTo(px, py);
        ctx.lineTo(px - 2 / z, py + 16 / z);
        ctx.stroke();
      } else {
        ctx.arc(px, py, 2 / z, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  function loop(now) {
    frame = requestAnimationFrame(loop);
    if (now - last < 32) return;
    t += Math.min(50, now - last) / 1000;
    last = now;
    x += (mx - x) * 0.08;
    y += (my - y) * 0.08;
    scene.style.setProperty("--pan", `${x * 8}px`);
    scene.style.setProperty(
      "--rise",
      `${y * 5 - Math.min(1, Math.max(0, -scene.getBoundingClientRect().top / h)) * h * 0.11}px`,
    );
    draw();
  }
  function pointer(e) {
    mx = 0.5 - e.clientX / innerWidth;
    my = 0.5 - e.clientY / innerHeight;
  }
  const size = new ResizeObserver(resize);
  size.observe(canvas);
  const visibility = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting === active) return;
    active = entry.isIntersecting;
    if (active && !paused) frame = requestAnimationFrame(loop);
    else cancelAnimationFrame(frame);
  });
  visibility.observe(canvas);
  if (!paused) window.addEventListener("pointermove", pointer);
  return () => {
    size.disconnect();
    visibility.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", pointer);
    ctx.clearRect(0, 0, w, h);
    scene.style.removeProperty("--pan");
    scene.style.removeProperty("--rise");
  };
}
