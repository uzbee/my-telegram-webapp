const PAGE_SIZE = 48;
const tg = window.Telegram?.WebApp;
let PAYMENTS = window.PAYMENT_METHODS || [];
const PREMIUM_USERNAMES = window.PREMIUM_USERNAMES || ["o222", "77xx", "c77r"];
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  q: "",
  sort: "az",
  offset: 0,
  total: 0,
  loading: false,
  len: 4,
  platform: "instagram",
  category: "4L",
  view: "catalog",
  pattern: "",
};
let drawerScrollY = 0;

const PLATFORM_LABELS = {
  instagram: "Instagram",
  telegram: "Telegram",
  whatsapp: "WhatsApp",
  youtube: "YouTube",
  facebook: "Facebook",
  tiktok: "TikTok",
};

const menuBtn = document.getElementById("menuBtn");
const drawer = document.getElementById("drawer");
const appShell = document.getElementById("appShell");
const drawerShield = document.getElementById("drawerShield");
const soonPanel = document.getElementById("soonPanel");
const soonTitle = document.getElementById("soonTitle");
const soonText = document.getElementById("soonText");
const catalogBits = [
  document.querySelector(".toolbar"),
  document.getElementById("grid"),
  document.getElementById("loadMore")?.closest(".more-wrap"),
  document.querySelector(".foot"),
];

const grid = document.getElementById("grid");
const countEl = document.getElementById("resultCount");
const emptyEl = document.getElementById("emptyState");
const loadMoreBtn = document.getElementById("loadMore");
const searchInput = document.getElementById("searchInput");
const sortSelect = document.getElementById("sortSelect");
const premiumFab = document.getElementById("premiumFab");
const premiumView = document.getElementById("premiumView");
const premiumGrid = document.getElementById("premiumGrid");
const flipOverlay = document.getElementById("flipOverlay");
const payCarousel = document.getElementById("payCarousel");
const payDots = document.getElementById("payDots");
const flipCta = document.getElementById("flipCta");
const copyToast = document.getElementById("copyToast");
const receiptValue = document.getElementById("receiptValue");

const modal = {
  username: "",
  priceDisplay: "",
  method: null,
  closing: false,
};

const MOVE_LIMIT = 9;
const HOLD_MS = 200;
const SUPPRESS_MS = 400;

const gesture = {
  id: null,
  startX: 0,
  startY: 0,
  startCard: null,
  startScrollY: 0,
  moved: false,
  scrolled: false,
  canceled: false,
  zooming: false,
  holdTimer: 0,
  suppressUntil: 0,
  container: null,
};

const backdropTap = {
  active: false,
  startX: 0,
  startY: 0,
};

let lockedScrollY = 0;
let scrollLockCount = 0;

function applyTelegram() {
  if (!tg) return;
  tg.ready();
  tg.expand();
  tg.setHeaderColor?.("#0b0b0d");
  tg.setBackgroundColor?.("#0b0b0d");
}

async function revealOwnerAdminButton() {
  const initData = window.Telegram?.WebApp?.initData;
  if (!initData) return;
  try {
    window.Telegram.WebApp.ready?.();
    const res = await fetch("/api/telegram/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ initData }),
    });
    const data = await res.json().catch(() => ({}));
    if (data.isAdmin === true) {
      document.getElementById("adminTopBtn")?.classList.remove("hidden");
    }
  } catch {
    // Storefront stays usable if Telegram verification is unavailable.
  }
}

function formatCount(n) {
  return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ta username`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function cardHtml(item) {
  const pinned = item.pinned === true;
  return `<article class="card${pinned ? " is-pinned" : ""}" data-username="${escapeHtml(item.username)}" data-price="${escapeHtml(item.price_display || "")}" tabindex="0" role="button">
    ${pinned ? '<span class="pin-dot" aria-hidden="true"></span>' : ""}
    <div class="logo-wrap"><img src="/instagram.svg" alt="" width="52" height="52" /></div>
    <h2 class="username">@${escapeHtml(item.username)}</h2>
    <p class="price">${escapeHtml(item.price_display || "")}</p>
  </article>`;
}

function queryString(offset) {
  const params = new URLSearchParams({
    q: state.q,
    sort: state.sort,
    offset: String(offset),
    limit: String(PAGE_SIZE),
    len: String(state.len),
  });
  if (state.pattern) params.set("pattern", state.pattern);
  return params.toString();
}

function syncPatternButtons() {
  document.querySelectorAll(".pattern-btn").forEach((btn) => {
    const active = btn.dataset.pattern === state.pattern;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function setCatalogVisible(visible) {
  catalogBits.forEach((node) => node?.classList.toggle("hidden", !visible));
  if (!visible) emptyEl.classList.add("hidden");
}

function showSoon(title, text) {
  state.view = "soon";
  setCatalogVisible(false);
  soonPanel.classList.remove("hidden");
  soonTitle.textContent = title;
  soonText.textContent = text;
}

function showCatalog() {
  state.view = "catalog";
  soonPanel.classList.add("hidden");
  setCatalogVisible(true);
}

function syncDrawerActive() {
  document.querySelectorAll(".platform-btn").forEach((btn) => {
    const active = btn.dataset.platform === state.platform;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  document.querySelectorAll(".drawer-cat").forEach((btn) => {
    btn.classList.toggle("is-active", state.platform === "instagram" && btn.dataset.cat === state.category);
  });
}

function openDrawer() {
  if (document.body.classList.contains("drawer-open")) return;
  drawerScrollY = window.scrollY;
  appShell.style.top = "0px";
  appShell.classList.add("is-animating");
  document.body.classList.add("drawer-open");
  drawer.setAttribute("aria-hidden", "false");
  menuBtn.setAttribute("aria-expanded", "true");
  drawerShield.hidden = false;
  const restoreShellScroll = () => {
    appShell.scrollTop = drawerScrollY;
  };
  restoreShellScroll();
  requestAnimationFrame(restoreShellScroll);
  window.setTimeout(restoreShellScroll, 0);
  window.setTimeout(() => appShell.classList.remove("is-animating"), reduceMotion ? 0 : 380);
}

function closeDrawer() {
  if (!document.body.classList.contains("drawer-open")) return;
  appShell.classList.add("is-animating");
  document.body.classList.remove("drawer-open");
  drawer.setAttribute("aria-hidden", "true");
  menuBtn.setAttribute("aria-expanded", "false");
  drawerShield.hidden = true;
  appShell.style.top = "";
  appShell.scrollTop = 0;
  window.scrollTo(0, drawerScrollY);
  window.setTimeout(() => appShell.classList.remove("is-animating"), reduceMotion ? 0 : 380);
}

async function load({ reset }) {
  if (state.loading) return;
  state.loading = true;
  if (reset) {
    state.offset = 0;
    grid.innerHTML = "";
  }
  countEl.textContent = "Yuklanmoqda...";
  try {
    const res = await fetch(`/api/usernames?${queryString(state.offset)}`);
    const data = await res.json();
    state.total = data.total;
    grid.insertAdjacentHTML("beforeend", data.items.map(cardHtml).join(""));
    state.offset += data.items.length;
    countEl.textContent = formatCount(state.total);
    if (state.len === 3 && state.total === 0 && !state.q) {
      emptyEl.textContent = "3L usernamelar tez kunda qo‘shiladi. @CAbror ga yozing.";
      emptyEl.classList.remove("hidden");
    } else {
      emptyEl.textContent = "Hech narsa topilmadi";
      emptyEl.classList.toggle("hidden", state.total !== 0);
    }
    loadMoreBtn.classList.toggle("hidden", state.offset >= state.total);
  } catch {
    countEl.textContent = "Yuklashda xatolik yuz berdi";
  } finally {
    state.loading = false;
  }
}

function debounce(fn, wait) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function cardsIn(container) {
  return [...container.querySelectorAll(".card, .premium-card")];
}

function clearMagnify(container) {
  cardsIn(container).forEach((card) => {
    card.classList.remove("is-hot", "is-near");
  });
}

function magnifyAt(container, x, y) {
  const hit = document.elementFromPoint(x, y);
  const card = hit?.closest?.(".card, .premium-card");
  const list = cardsIn(container);
  list.forEach((item) => item.classList.remove("is-hot", "is-near"));
  if (!card || !container.contains(card)) return null;
  card.classList.add("is-hot");
  const index = list.indexOf(card);
  const columns = container.classList.contains("premium-grid")
    ? (window.innerWidth >= 720 ? 3 : 3)
    : 4;
  [index - 1, index + 1].forEach((nearIndex) => {
    if (nearIndex < 0 || nearIndex >= list.length) return;
    if (Math.floor(nearIndex / columns) !== Math.floor(index / columns) && Math.abs(nearIndex - index) === 1) {
      return;
    }
    if (Math.abs(nearIndex - index) === 1) list[nearIndex].classList.add("is-near");
  });
  return card;
}

function clicksSuppressed() {
  return Date.now() < gesture.suppressUntil;
}

function suppressClicks() {
  gesture.suppressUntil = Date.now() + SUPPRESS_MS;
}

function resetGesture(container) {
  clearTimeout(gesture.holdTimer);
  gesture.holdTimer = 0;
  gesture.id = null;
  gesture.startCard = null;
  gesture.moved = false;
  gesture.scrolled = false;
  gesture.canceled = false;
  gesture.zooming = false;
  gesture.container = null;
  if (container) clearMagnify(container);
}

function markScrollGesture() {
  if (gesture.id == null) return;
  gesture.scrolled = true;
  gesture.moved = true;
  gesture.zooming = false;
  clearTimeout(gesture.holdTimer);
  gesture.holdTimer = 0;
  if (gesture.container) clearMagnify(gesture.container);
  suppressClicks();
}

function bindMagnify(container) {
  container.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const card = event.target.closest(".card, .premium-card");
    clearTimeout(gesture.holdTimer);
    gesture.id = event.pointerId;
    gesture.startX = event.clientX;
    gesture.startY = event.clientY;
    gesture.startCard = card;
    gesture.startScrollY = window.scrollY;
    gesture.moved = false;
    gesture.scrolled = false;
    gesture.canceled = false;
    gesture.zooming = false;
    gesture.container = container;
    if (event.pointerType === "mouse" && card) magnifyAt(container, event.clientX, event.clientY);
    if (event.pointerType !== "mouse") {
      gesture.holdTimer = window.setTimeout(() => {
        if (gesture.id == null || gesture.moved || gesture.scrolled || gesture.canceled) return;
        gesture.zooming = true;
        magnifyAt(container, gesture.startX, gesture.startY);
      }, HOLD_MS);
    }
  });

  container.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse" && gesture.id == null) {
      magnifyAt(container, event.clientX, event.clientY);
      return;
    }
    if (gesture.id !== event.pointerId) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    const distance = Math.hypot(dx, dy);
    if (distance >= MOVE_LIMIT) gesture.moved = true;

    if (gesture.zooming) {
      magnifyAt(container, event.clientX, event.clientY);
      return;
    }

    if (gesture.moved && Math.abs(dy) >= Math.abs(dx)) {
      markScrollGesture();
      return;
    }

    if (gesture.moved && Math.abs(dx) > Math.abs(dy) && event.pointerType !== "mouse") {
      gesture.zooming = true;
      clearTimeout(gesture.holdTimer);
      gesture.holdTimer = 0;
      magnifyAt(container, event.clientX, event.clientY);
    }
  });

  container.addEventListener("touchmove", (event) => {
    if (gesture.zooming) event.preventDefault();
  }, { passive: false });

  const finishPointer = (event, canceled) => {
    if (gesture.id != null && event.pointerId !== gesture.id) return;
    const tapCard = gesture.startCard;
    const blocked = canceled
      || gesture.canceled
      || gesture.moved
      || gesture.scrolled
      || gesture.zooming
      || Math.abs(window.scrollY - gesture.startScrollY) > 1;
    const wasTouch = event.pointerType !== "mouse";
    resetGesture(container);
    if (blocked) {
      suppressClicks();
      return;
    }
    if (wasTouch && tapCard && flipOverlay.hidden) {
      openFlip(tapCard.dataset.username, tapCard, tapCard.dataset.price);
      suppressClicks();
    }
  };

  container.addEventListener("pointerup", (event) => finishPointer(event, false));
  container.addEventListener("pointercancel", (event) => {
    gesture.canceled = true;
    finishPointer(event, true);
  });
  container.addEventListener("touchcancel", () => {
    gesture.canceled = true;
    resetGesture(container);
    suppressClicks();
  });
  container.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse" && gesture.id == null) clearMagnify(container);
  });

  container.addEventListener("click", (event) => {
    const card = event.target.closest(".card, .premium-card");
    if (!card) return;
    if (clicksSuppressed()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.pointerType === "touch") return;
    openFlip(card.dataset.username, card, card.dataset.price);
  });

  container.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const card = event.target.closest(".card, .premium-card");
    if (!card) return;
    event.preventDefault();
    openFlip(card.dataset.username, card, card.dataset.price);
  });
}

function paymentById(id) {
  return PAYMENTS.find((item) => item.id === id) || null;
}

function shortValue(value) {
  const text = String(value || "");
  if (text.length <= 22) return text;
  return `${text.slice(0, 10)}…${text.slice(-6)}`;
}

function renderPayButtons() {
  if (!PAYMENTS.length || !payCarousel) return;
  payCarousel.innerHTML = PAYMENTS.map((method) => `
    <article class="pay-slide" data-pay="${escapeHtml(method.id)}">
      <img src="${escapeHtml(method.logo)}" alt="" />
      <strong>${escapeHtml(method.label)}</strong>
      <button class="pay-slide-value" type="button">${escapeHtml(method.value)}</button>
      <span class="pay-slide-note">${escapeHtml(method.note || "")}</span>
    </article>
  `).join("");
  if (payDots) {
    payDots.innerHTML = PAYMENTS.map((method, index) => `
      <button type="button" data-index="${index}" aria-label="${escapeHtml(method.label)}"></button>
    `).join("");
  }
}

async function loadPayments() {
  try {
    const res = await fetch("/api/payments", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    const items = Array.isArray(data?.items) ? data.items : [];
    if (!items.length) return;
    PAYMENTS = items;
    renderPayButtons();
  } catch {
    PAYMENTS = window.PAYMENT_METHODS || PAYMENTS;
    renderPayButtons();
  }
}

function contactUrl(username, method) {
  const pay = method ? ` ${method.label} orqali` : "";
  const price = modal.priceDisplay ? ` (${modal.priceDisplay})` : "";
  const text = `Salom! @${username}${price} uchun${pay} to‘lov qilmoqchiman. Screenshot yuboraman.`;
  return `https://t.me/cabror?text=${encodeURIComponent(text)}`;
}

function setCta(username, method) {
  const price = modal.priceDisplay ? ` (${modal.priceDisplay})` : "";
  flipCta.href = contactUrl(username, method);
  flipCta.textContent = `To‘ladim — @CAbror${price}`;
}

function syncCheckout(method) {
  const price = modal.priceDisplay || "";
  document.getElementById("pillUser").textContent = `@${modal.username}`;
  document.getElementById("pillMethod").textContent = method?.label || "";
  document.getElementById("pillPrice").textContent = price;
  document.getElementById("receiptUser").textContent = `@${modal.username}`;
  document.getElementById("receiptPrice").textContent = price;
  document.getElementById("receiptPlatform").textContent = PLATFORM_LABELS[state.platform] || "Instagram";
  document.getElementById("receiptMethod").textContent = method?.label || "";
  receiptValue.textContent = method ? shortValue(method.value) : "";
  receiptValue.dataset.full = method?.value || "";
  document.getElementById("receiptTotal").textContent = price;
  const index = Math.max(0, PAYMENTS.findIndex((item) => item.id === method?.id));
  payDots?.querySelectorAll("button").forEach((dot, dotIndex) => {
    dot.classList.toggle("is-active", dotIndex === index);
  });
  setCta(modal.username, method);
}

function resetPaymentUi() {
  modal.method = null;
  if (PAYMENTS[0]) selectPayment(PAYMENTS[0].id, false);
  else syncCheckout(null);
}

function selectPayment(id, scroll = true) {
  const method = paymentById(id) || PAYMENTS[0];
  if (!method) return;
  modal.method = method;
  syncCheckout(method);
  if (!scroll || !payCarousel) return;
  const slide = payCarousel.querySelector(`[data-pay="${method.id}"]`);
  if (slide) {
    payCarousel.scrollTo({
      left: Math.max(0, slide.offsetLeft - 18),
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }
}

function activeSlideId() {
  if (!payCarousel) return PAYMENTS[0]?.id;
  const slides = [...payCarousel.querySelectorAll(".pay-slide")];
  const mid = payCarousel.scrollLeft + payCarousel.clientWidth / 2;
  let best = slides[0];
  let bestDist = Infinity;
  slides.forEach((slide) => {
    const center = slide.offsetLeft + slide.offsetWidth / 2;
    const dist = Math.abs(center - mid);
    if (dist < bestDist) {
      best = slide;
      bestDist = dist;
    }
  });
  return best?.dataset.pay;
}

function lockPageScroll() {
  if (scrollLockCount === 0) {
    lockedScrollY = window.scrollY;
    document.body.style.top = `-${lockedScrollY}px`;
    document.body.classList.add("modal-open");
  }
  scrollLockCount += 1;
}

function unlockPageScroll() {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount > 0) return;
  document.body.classList.remove("modal-open");
  document.body.style.top = "";
  window.scrollTo(0, lockedScrollY);
  clearMagnify(grid);
  clearMagnify(premiumGrid);
}

function openFlip(username, sourceEl, priceDisplay = "") {
  if (!username || modal.closing) return;
  loadPayments();
  modal.username = username;
  modal.priceDisplay = priceDisplay || "";
  resetPaymentUi();
  clearMagnify(grid);
  clearMagnify(premiumGrid);
  flipOverlay.hidden = false;
  lockPageScroll();
  modal.closing = false;
}

function closeFlip() {
  if (flipOverlay.hidden || modal.closing) return;
  modal.closing = true;
  flipOverlay.hidden = true;
  unlockPageScroll();
  modal.closing = false;
}

function openPremium() {
  state.category = "premium";
  syncDrawerActive();
  const rect = premiumFab.getBoundingClientRect();
  premiumView.style.setProperty("--px", `${rect.left + rect.width / 2}px`);
  premiumView.style.setProperty("--py", `${rect.top + rect.height / 2}px`);
  premiumView.hidden = false;
  premiumView.setAttribute("aria-hidden", "false");
  lockPageScroll();
  document.body.classList.add("premium-open");
  requestAnimationFrame(() => premiumView.classList.add("is-open"));
}

function closePremium() {
  premiumView.classList.remove("is-open");
  if (state.category === "premium") {
    state.category = state.len === 3 ? "3L" : "4L";
    syncDrawerActive();
  }
  const done = () => {
    premiumView.hidden = true;
    premiumView.setAttribute("aria-hidden", "true");
    document.body.classList.remove("premium-open");
    unlockPageScroll();
  };
  if (reduceMotion) done();
  else window.setTimeout(done, 520);
}

function renderPremiumCards() {
  premiumGrid.innerHTML = PREMIUM_USERNAMES.map((username) => `
    <article class="premium-card" data-username="${escapeHtml(username)}" tabindex="0" role="button">
      <img src="/premium-crown.svg" alt="" width="42" height="42" />
      <h3>@${escapeHtml(username)}</h3>
    </article>
  `).join("");
}

let toastTimer = 0;
function showCopyToast() {
  if (!copyToast) return;
  copyToast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => copyToast.classList.add("hidden"), 1400);
}

async function copyPayment(value) {
  const text = value || modal.method?.value;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showCopyToast();
  } catch {
    showCopyToast();
  }
}

const reload = debounce(() => load({ reset: true }), 180);
searchInput.addEventListener("input", () => {
  state.q = searchInput.value.trim();
  reload();
});
sortSelect.addEventListener("change", () => {
  state.sort = sortSelect.value;
  load({ reset: true });
});
document.getElementById("patternRow")?.addEventListener("click", (event) => {
  const btn = event.target.closest(".pattern-btn");
  if (!btn) return;
  state.pattern = state.pattern === btn.dataset.pattern ? "" : btn.dataset.pattern;
  syncPatternButtons();
  load({ reset: true });
});
loadMoreBtn.addEventListener("click", () => load({ reset: false }));

window.addEventListener("scroll", () => {
  markScrollGesture();
  if (state.loading || state.offset >= state.total) return;
  if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 240) {
    load({ reset: false });
  }
}, { passive: true });

payCarousel?.addEventListener("scroll", () => {
  const id = activeSlideId();
  if (id && id !== modal.method?.id) selectPayment(id, false);
}, { passive: true });
payCarousel?.addEventListener("click", (event) => {
  const button = event.target.closest(".pay-slide-value");
  if (!button) return;
  copyPayment(button.textContent);
});
payDots?.addEventListener("click", (event) => {
  const dot = event.target.closest("button");
  if (!dot) return;
  const method = PAYMENTS[Number(dot.dataset.index)];
  if (method) selectPayment(method.id, true);
});
receiptValue?.addEventListener("click", () => copyPayment(receiptValue.dataset.full || modal.method?.value));
document.getElementById("flipClose").addEventListener("click", closeFlip);
premiumFab.addEventListener("click", openPremium);
document.getElementById("premiumClose").addEventListener("click", closePremium);
document.getElementById("premiumCloseAlt").addEventListener("click", closePremium);

flipCta.addEventListener("click", (event) => {
  if (tg?.openTelegramLink) {
    event.preventDefault();
    tg.openTelegramLink(flipCta.href);
  }
});

window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!flipOverlay.hidden) closeFlip();
  else if (!premiumView.hidden) closePremium();
  else if (document.body.classList.contains("drawer-open")) closeDrawer();
});

menuBtn.addEventListener("click", () => {
  if (document.body.classList.contains("drawer-open")) closeDrawer();
  else openDrawer();
});

drawerShield.addEventListener("click", closeDrawer);
let shieldStartX = 0;
drawerShield.addEventListener("pointerdown", (event) => {
  shieldStartX = event.clientX;
});
drawerShield.addEventListener("pointerup", (event) => {
  if (shieldStartX - event.clientX > 36) closeDrawer();
});

document.getElementById("platformRow").addEventListener("click", (event) => {
  const btn = event.target.closest(".platform-btn");
  if (!btn) return;
  const platform = btn.dataset.platform;
  state.platform = platform;
  syncDrawerActive();
  closeDrawer();
  if (platform === "instagram") {
    state.category = state.len === 3 ? "3L" : "4L";
    showCatalog();
    load({ reset: true });
    return;
  }
  showSoon(
    `${PLATFORM_LABELS[platform]} usernamelari tez kunda qo‘shiladi`,
    "Hozircha faqat Instagram katalogi ochiq. Savol bo‘lsa @CAbror ga yozing.",
  );
});

document.getElementById("drawerCats").addEventListener("click", (event) => {
  const btn = event.target.closest(".drawer-cat");
  if (!btn) return;
  const cat = btn.dataset.cat;
  state.platform = "instagram";
  state.category = cat;
  syncDrawerActive();
  closeDrawer();
  if (cat === "premium") {
    showCatalog();
    openPremium();
    return;
  }
  state.len = cat === "3L" ? 3 : 4;
  showCatalog();
  load({ reset: true });
});

document.getElementById("soonBack").addEventListener("click", () => {
  state.platform = "instagram";
  state.category = "4L";
  state.len = 4;
  syncDrawerActive();
  showCatalog();
  load({ reset: true });
});

renderPremiumCards();
bindMagnify(grid);
bindMagnify(premiumGrid);
applyTelegram();
revealOwnerAdminButton();
syncDrawerActive();
syncPatternButtons();
loadPayments();
load({ reset: true });
