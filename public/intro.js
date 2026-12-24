(() => {
  const intro = document.getElementById("intro");
  if (!intro) return;

  const lockup = intro.querySelector(".intro-lockup");
  const logo = intro.querySelector(".intro-logo");
  const canvas = document.getElementById("introCanvas");
  const skipBtn = document.getElementById("introSkip");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ctx = canvas.getContext("2d");
  const started = performance.now();
  let raf = 0;
  let finished = false;
  let exploded = false;
  let lastTick = started;
  const sparks = [];
  const arcs = [];

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function lockupCenter() {
    const rect = lockup?.getBoundingClientRect();
    if (rect && rect.width > 0) {
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }
    return { x: window.innerWidth / 2, y: window.innerHeight * 0.48 };
  }

  function spawnBurst() {
    const origin = lockupCenter();
    sparks.length = 0;
    arcs.length = 0;
    for (let i = 0; i < 120; i += 1) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(220, 740);
      sparks.push({
        x: origin.x,
        y: origin.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: rand(1.6, 4.2),
        life: rand(0.55, 0.95),
        hue: Math.random() > 0.28 ? "#ff3a3a" : "#ffe4e4",
      });
    }
    for (let i = 0; i < 22; i += 1) {
      const angle = (i / 18) * Math.PI * 2 + rand(-0.12, 0.12);
      arcs.push({
        angle,
        dist: rand(18, 42),
        speed: rand(280, 520),
        length: rand(36, 92),
        width: rand(2.0, 3.6),
        life: rand(0.5, 0.82),
        bend: rand(-0.35, 0.35),
      });
    }
  }

  function drawBurst(dt) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const origin = lockupCenter();
    const cx = origin.x;
    const cy = origin.y;
    ctx.clearRect(0, 0, w, h);

    for (const spark of sparks) {
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vx *= 0.985;
      spark.vy *= 0.985;
      spark.life -= dt * 1.05;
      if (spark.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, spark.life);
      ctx.fillStyle = spark.hue;
      ctx.shadowColor = "rgba(255, 48, 48, 0.85)";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(spark.x, spark.y, spark.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }

    for (const arc of arcs) {
      arc.dist += arc.speed * dt;
      arc.life -= dt * 1.15;
      if (arc.life <= 0) continue;
      const a0 = arc.angle - 0.08;
      const a1 = arc.angle + 0.08 + arc.bend * 0.2;
      const r = arc.dist;
      ctx.globalAlpha = Math.max(0, arc.life);
      ctx.strokeStyle = "rgba(255, 72, 72, 0.92)";
      ctx.lineWidth = arc.width;
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(255, 40, 40, 0.8)";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, r, a0, a1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(arc.angle) * r, cy + Math.sin(arc.angle) * r);
      ctx.lineTo(
        cx + Math.cos(arc.angle + arc.bend) * (r + arc.length),
        cy + Math.sin(arc.angle + arc.bend) * (r + arc.length),
      );
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
  }

  function setLockup(elapsed) {
    if (!lockup) return;
    const t = Math.min(1, elapsed / 2.2);
    const swell = 0.42 + (1.08 - 0.42) * (t * t * (3 - 2 * t));
    const pulse = 1 + Math.sin(elapsed * 8.4) * (0.018 + t * 0.022);
    const tense = elapsed >= 1.7;
    const jitter = tense ? Math.sin(elapsed * 52) * 1.4 : Math.sin(elapsed * 16) * 0.28;
    const glow = tense ? 16 + (elapsed - 1.7) * 36 : 10 + t * 12;
    lockup.style.transform = `translate(-50%, -50%) scale(${swell * pulse}) translate(${jitter}px, ${-jitter * 0.35}px)`;
    lockup.style.filter = `drop-shadow(0 0 ${glow}px rgba(220, 20, 20, ${0.22 + t * 0.4}))`;
    lockup.style.opacity = "1";
    if (logo) logo.style.filter = `drop-shadow(0 0 ${glow}px rgba(220, 20, 20, ${0.28 + t * 0.55}))`;
  }

  function burstLockup(elapsed) {
    if (!lockup) return;
    const t = Math.min(1, (elapsed - 2.2) / 0.62);
    const scale = 1.08 + t * 0.42;
    lockup.style.transform = `translate(-50%, -50%) scale(${scale})`;
    lockup.style.filter = `drop-shadow(0 0 ${32 + t * 24}px rgba(255, 70, 70, ${0.85 - t * 0.45}))`;
    lockup.style.opacity = String(Math.max(0, 1 - t * 0.92));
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
    intro.style.pointerEvents = "none";
    document.body.classList.remove("intro-active");
    window.setTimeout(finish, reduceMotion ? 280 : 600);
  }

  function tick(now) {
    if (finished) return;
    const elapsed = (now - started) / 1000;
    const dt = Math.min(0.05, (now - lastTick) / 1000 || 1 / 60);
    lastTick = now;

    if (reduceMotion) {
      if (lockup) {
        lockup.style.transform = "translate(-50%, -50%) scale(1)";
        lockup.style.opacity = elapsed < 0.9 ? "1" : String(Math.max(0, 1 - (elapsed - 0.9) / 0.4));
      }
      if (elapsed >= 1.15) fadeOut();
      else raf = requestAnimationFrame(tick);
      return;
    }

    if (elapsed < 2.2) {
      intro.classList.add("is-swelling");
      setLockup(elapsed);
    } else if (!exploded) {
      exploded = true;
      intro.classList.add("is-burst");
      spawnBurst();
    }

    if (elapsed >= 2.2 && elapsed < 2.9) {
      burstLockup(elapsed);
      drawBurst(dt);
    }
    if (elapsed >= 2.9) {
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
  }, reduceMotion ? 1400 : 3500);
})();
