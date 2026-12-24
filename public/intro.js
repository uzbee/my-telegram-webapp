(() => {
  const intro = document.getElementById("intro");
  if (!intro) return;

  const logo = intro.querySelector(".intro-logo");
  const canvas = document.getElementById("introCanvas");
  const skipBtn = document.getElementById("introSkip");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ctx = canvas.getContext("2d");
  const started = performance.now();
  let raf = 0;
  let finished = false;
  let exploded = false;
  const drips = [];
  const shards = [];

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function spawnSplatter() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = w / 2;
    const cy = h * 0.48;
    shards.length = 0;
    drips.length = 0;
    for (let i = 0; i < 70; i += 1) {
      const angle = rand(0, Math.PI * 2);
      const dist = rand(20, Math.max(w, h) * 0.48);
      shards.push({
        x: cx + Math.cos(angle) * dist * 0.15,
        y: cy + Math.sin(angle) * dist * 0.15,
        vx: Math.cos(angle) * rand(40, 280),
        vy: Math.sin(angle) * rand(40, 280),
        r: rand(2, 16),
        life: 1,
      });
    }
    for (let i = 0; i < 18; i += 1) {
      drips.push({
        x: rand(w * 0.08, w * 0.92),
        y: rand(h * 0.12, h * 0.55),
        r: rand(8, 22),
        len: rand(18, 90),
        speed: rand(18, 46),
      });
    }
  }

  function drawSplatter(dt) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);
    for (const drop of drips) {
      drop.y += drop.speed * dt;
      const grd = ctx.createRadialGradient(drop.x, drop.y, 1, drop.x, drop.y, drop.r);
      grd.addColorStop(0, "#ff2a2a");
      grd.addColorStop(0.45, "#dc1414");
      grd.addColorStop(1, "#5c0000");
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.ellipse(drop.x, drop.y, drop.r, drop.r * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.beginPath();
      ctx.ellipse(drop.x - drop.r * 0.25, drop.y - drop.r * 0.28, drop.r * 0.22, drop.r * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#990000";
      ctx.lineWidth = Math.max(2, drop.r * 0.28);
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x, drop.y + drop.len);
      ctx.stroke();
      ctx.fillStyle = "#dc1414";
      ctx.beginPath();
      ctx.arc(drop.x, drop.y + drop.len, Math.max(2, drop.r * 0.22), 0, Math.PI * 2);
      ctx.fill();
    }
    for (const shard of shards) {
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;
      shard.vy += 80 * dt;
      shard.life -= dt * 0.35;
      if (shard.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, shard.life);
      ctx.fillStyle = shard.r > 9 ? "#dc1414" : "#ff2a2a";
      ctx.beginPath();
      ctx.arc(shard.x, shard.y, shard.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < 40; i += 1) {
      ctx.fillStyle = "rgba(255, 42, 42, 0.35)";
      ctx.fillRect(rand(0, w), rand(0, h), 1.2, 1.2);
    }
  }

  function setLogo(elapsed) {
    if (!logo) return;
    const t = Math.min(1, elapsed / 2.8);
    const swell = 0.32 + (1.9 - 0.32) * (t * t * (3 - 2 * t));
    const pulse = 1 + Math.sin(elapsed * 9.5) * (0.025 + t * 0.03);
    const jitter = elapsed > 2.1 ? Math.sin(elapsed * 48) * 1.6 : Math.sin(elapsed * 18) * 0.4;
    const rotate = elapsed * 18;
    const glow = elapsed > 2.1 ? 18 + (elapsed - 2.1) * 28 : 10 + t * 10;
    logo.style.transform = `translate(-50%, -50%) scale(${swell * pulse}) rotate(${rotate}deg) translate(${jitter}px, ${-jitter * 0.4}px)`;
    logo.style.filter = `drop-shadow(0 0 ${glow}px rgba(220, 20, 20, ${0.28 + t * 0.5}))`;
    logo.style.opacity = elapsed >= 2.8 ? "0" : "1";
  }

  function finish() {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    intro.classList.add("is-leaving");
    intro.style.pointerEvents = "none";
    document.body.classList.remove("intro-active");
    window.setTimeout(() => {
      intro.hidden = true;
      intro.setAttribute("aria-hidden", "true");
    }, 40);
  }

  function fadeOut() {
    if (finished) return;
    intro.classList.add("is-leaving");
    window.setTimeout(finish, reduceMotion ? 280 : 800);
  }

  function tick(now) {
    if (finished) return;
    const elapsed = (now - started) / 1000;
    if (reduceMotion) {
      if (elapsed >= 0.7) intro.classList.add("is-word");
      if (elapsed >= 2) fadeOut();
      else raf = requestAnimationFrame(tick);
      return;
    }

    if (elapsed < 2.8) {
      intro.classList.add("is-swelling");
      setLogo(elapsed);
    } else if (!exploded) {
      exploded = true;
      intro.classList.add("is-burst");
      if (logo) logo.style.opacity = "0";
      spawnSplatter();
    }

    if (elapsed >= 2.8) drawSplatter(1 / 60);
    if (elapsed >= 3.5) intro.classList.add("is-word");
    if (elapsed >= 6.2) {
      fadeOut();
      return;
    }
    raf = requestAnimationFrame(tick);
  }

  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);
  document.body.classList.add("intro-active");
  if (reduceMotion) intro.classList.add("is-reduced");
  skipBtn?.addEventListener("click", finish);
  raf = requestAnimationFrame(tick);
  window.setTimeout(() => {
    if (!finished) finish();
  }, reduceMotion ? 2300 : 7000);
})();
