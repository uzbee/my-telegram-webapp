(() => {
  const intro = document.getElementById("intro");
  if (!intro) return;

  const card = document.getElementById("introCard");
  const wave = intro.querySelector(".intro-wave");
  const wavePath = document.getElementById("introWavePath");
  const lightLockup = intro.querySelector(".intro-lockup-light");
  const darkLockup = intro.querySelector(".intro-lockup-dark");
  const skipBtn = document.getElementById("introSkip");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let raf = 0;
  let finished = false;
  let started = 0;
  let running = false;

  const HOLD_END = 0.65;
  const SWEEP_END = 1.55;
  const SETTLE_END = 1.85;
  const EXIT_END = 2.55;

  function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
  }

  function cardSize() {
    const rect = card.getBoundingClientRect();
    return {
      width: Math.max(1, rect.width),
      height: Math.max(1, rect.height),
    };
  }

  function edgeX(y, width, height, progress, time) {
    const start = width * 0.62;
    const end = -width * 0.1;
    const base = start + (end - start) * progress;
    const bulge = Math.sin(progress * Math.PI);
    const amp = 10 + bulge * 28;
    const wave =
      Math.sin(y * 0.028 + time * 2.1) * amp +
      Math.sin(y * 0.061 - time * 1.35) * (amp * 0.42) +
      Math.sin((y / height) * Math.PI) * (8 + bulge * 16);
    return Math.max(-8, Math.min(width + 18, base + wave));
  }

  function buildWavePath(width, height, progress, time) {
    const steps = 40;
    const points = [];
    for (let i = 0; i <= steps; i += 1) {
      const y = (i / steps) * height;
      points.push([edgeX(y, width, height, progress, time), y]);
    }
    let d = `M 0 0 L ${points[0][0].toFixed(2)} 0`;
    for (let i = 1; i < points.length; i += 1) {
      const [x, y] = points[i];
      const [px, py] = points[i - 1];
      const cy = (py + y) / 2;
      d += ` C ${px.toFixed(2)} ${cy.toFixed(2)}, ${x.toFixed(2)} ${cy.toFixed(2)}, ${x.toFixed(2)} ${y.toFixed(2)}`;
    }
    d += ` L 0 ${height.toFixed(2)} Z`;
    return d;
  }

  function setLockups(progress) {
    if (lightLockup) lightLockup.style.opacity = String(Math.max(0, 1 - progress * 1.35));
    if (darkLockup) darkLockup.style.opacity = String(Math.max(0, Math.min(1, (progress - 0.42) / 0.4)));
  }

  function draw(elapsed) {
    const { width, height } = cardSize();
    let progress = 0;
    if (elapsed > HOLD_END && elapsed < SWEEP_END) {
      progress = easeInOut((elapsed - HOLD_END) / (SWEEP_END - HOLD_END));
    } else if (elapsed >= SWEEP_END) {
      progress = 1;
    }
    if (wave) wave.setAttribute("viewBox", `0 0 ${width} ${height}`);
    if (wavePath) wavePath.setAttribute("d", buildWavePath(width, height, progress, elapsed));
    setLockups(progress);
  }

  function finish() {
    if (finished) return;
    finished = true;
    running = false;
    cancelAnimationFrame(raf);
    raf = 0;
    intro.classList.add("is-leaving");
    intro.style.pointerEvents = "none";
    document.body.classList.remove("intro-active");
    window.setTimeout(() => {
      intro.hidden = true;
      intro.setAttribute("aria-hidden", "true");
    }, reduceMotion ? 200 : 280);
  }

  function tick(now) {
    if (finished) return;
    const elapsed = (now - started) / 1000;
    draw(elapsed);
    if (elapsed >= SETTLE_END) intro.classList.add("is-fading");
    if (elapsed >= EXIT_END) {
      finish();
      return;
    }
    raf = requestAnimationFrame(tick);
  }

  function startStoreIntro() {
    if (running || finished) return;
    running = true;
    finished = false;
    started = performance.now();
    intro.hidden = false;
    intro.classList.remove("is-leaving", "is-fading", "is-reduced");
    intro.style.pointerEvents = "auto";
    intro.setAttribute("aria-hidden", "false");
    skipBtn?.addEventListener("click", finish);

    if (reduceMotion) {
      intro.classList.add("is-reduced");
      draw(SETTLE_END);
      window.setTimeout(finish, 200);
      return;
    }

    document.body.classList.add("intro-active");
    draw(0);
    raf = requestAnimationFrame(tick);
    window.setTimeout(() => {
      if (!finished) finish();
    }, 2800);
  }

  window.startStoreIntro = startStoreIntro;
})();
