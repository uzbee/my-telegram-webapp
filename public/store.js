const PAGE_SIZE = 48;
const tg = window.Telegram?.WebApp;
const PAYMENTS = window.PAYMENT_METHODS || [];
const PREMIUM_USERNAMES = window.PREMIUM_USERNAMES || ["o222", "77xx", "c77r"];
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  q: "",
  sort: "az",
  offset: 0,
  total: 0,
  loading: false,
};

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
const flipCard = document.getElementById("flipCard");
const flipFrontName = document.getElementById("flipFrontName");
const flipBackName = document.getElementById("flipBackName");
const flipFrontPrice = document.getElementById("flipFrontPrice");
const flipBackPrice = document.getElementById("flipBackPrice");
const payGrid = document.getElementById("payGrid");
const payDetails = document.getElementById("payDetails");
const payValue = document.getElementById("payValue");
const payNote = document.getElementById("payNote");
const copyBtn = document.getElementById("copyBtn");
const flipCta = document.getElementById("flipCta");

const modal = {
  username: "",
  priceDisplay: "",
  method: null,
  closing: false,
};

const pointer = {
  id: null,
  startX: 0,
  startY: 0,
  startCard: null,
  activeCard: null,
  scrubbing: false,
  dragged: false,
  holdTimer: 0,
  suppressClick: false,
};

function applyTelegram() {
  if (!tg) return;
  tg.ready();
  tg.expand();
  tg.setHeaderColor?.("#0b0b0d");
  tg.setBackgroundColor?.("#0b0b0d");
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
  return `<article class="card" data-username="${escapeHtml(item.username)}" data-price="${escapeHtml(item.price_display || "")}" tabindex="0" role="button">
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
  });
  return params.toString();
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
    emptyEl.classList.toggle("hidden", state.total !== 0);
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

function bindMagnify(container) {
  container.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const card = event.target.closest(".card, .premium-card");
    pointer.id = event.pointerId;
    pointer.startX = event.clientX;
    pointer.startY = event.clientY;
    pointer.startCard = card;
    pointer.activeCard = card;
    pointer.scrubbing = event.pointerType !== "touch";
    pointer.dragged = false;
    pointer.suppressClick = false;
    clearTimeout(pointer.holdTimer);
    if (card) magnifyAt(container, event.clientX, event.clientY);
    if (event.pointerType === "touch") {
      pointer.holdTimer = window.setTimeout(() => {
        pointer.scrubbing = true;
        magnifyAt(container, pointer.startX, pointer.startY);
      }, 100);
    }
  });

  container.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse" && pointer.id == null) {
      magnifyAt(container, event.clientX, event.clientY);
      return;
    }
    if (pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.startX;
    const dy = event.clientY - pointer.startY;
    if (Math.hypot(dx, dy) > 10) pointer.dragged = true;
    if (!pointer.scrubbing && event.pointerType === "touch") {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
        clearTimeout(pointer.holdTimer);
        clearMagnify(container);
        return;
      }
      if (Math.abs(dx) > 10) {
        pointer.scrubbing = true;
        clearTimeout(pointer.holdTimer);
      } else {
        return;
      }
    }
    const card = magnifyAt(container, event.clientX, event.clientY);
    if (card && pointer.startCard && card !== pointer.startCard) pointer.dragged = true;
    pointer.activeCard = card;
  });

  const endPointer = (event) => {
    if (pointer.id != null && event.pointerId !== pointer.id) return;
    clearTimeout(pointer.holdTimer);
    const tapCard = pointer.startCard;
    const dragged = pointer.dragged;
    const wasTouch = event.pointerType === "touch";
    pointer.id = null;
    pointer.scrubbing = false;
    pointer.startCard = null;
    if (event.pointerType !== "mouse") clearMagnify(container);
    if (dragged) {
      pointer.suppressClick = true;
      window.setTimeout(() => {
        pointer.suppressClick = false;
      }, 280);
      return;
    }
    if (wasTouch && tapCard && !flipOverlay.hidden) return;
    if (wasTouch && tapCard) openFlip(tapCard.dataset.username, tapCard, tapCard.dataset.price);
  };

  container.addEventListener("pointerup", endPointer);
  container.addEventListener("pointercancel", endPointer);
  container.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse" && pointer.id == null) clearMagnify(container);
  });

  container.addEventListener("click", (event) => {
    const card = event.target.closest(".card, .premium-card");
    if (!card) return;
    if (pointer.suppressClick) {
      event.preventDefault();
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

function contactUrl(username, method) {
  const pay = method ? ` ${method.label} orqali` : "";
  const price = modal.priceDisplay ? ` (${modal.priceDisplay})` : "";
  const text = `Salom! @${username}${price} uchun${pay} to‘lov qilmoqchiman. Screenshot yuboraman.`;
  return `https://t.me/cabror?text=${encodeURIComponent(text)}`;
}

function setCta(username, method) {
  flipCta.href = contactUrl(username, method);
}

function resetPaymentUi() {
  modal.method = null;
  payDetails.classList.add("hidden");
  payGrid.querySelectorAll(".pay-btn").forEach((btn) => btn.classList.remove("active"));
  copyBtn.textContent = "Nusxa olish";
  setCta(modal.username, null);
}

function selectPayment(id) {
  const method = paymentById(id);
  if (!method) return;
  modal.method = method;
  payGrid.querySelectorAll(".pay-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.pay === id);
  });
  payValue.textContent = method.value;
  payNote.textContent = method.note;
  payDetails.classList.remove("hidden");
  copyBtn.textContent = "Nusxa olish";
  setCta(modal.username, method);
}

function setFlipPrice(priceDisplay) {
  const hasPrice = Boolean(priceDisplay);
  flipFrontPrice.textContent = priceDisplay || "";
  flipBackPrice.textContent = priceDisplay || "";
  flipFrontPrice.classList.toggle("hidden", !hasPrice);
  flipBackPrice.classList.toggle("hidden", !hasPrice);
}

function openFlip(username, sourceEl, priceDisplay = "") {
  if (!username || modal.closing) return;
  modal.username = username;
  modal.priceDisplay = priceDisplay || "";
  flipFrontName.textContent = `@${username}`;
  flipBackName.textContent = `@${username}`;
  setFlipPrice(modal.priceDisplay);
  resetPaymentUi();
  flipOverlay.hidden = false;
  document.body.classList.add("modal-open");
  flipCard.classList.remove("is-open", "is-flipped", "is-closing");

  if (reduceMotion) {
    flipCard.classList.add("is-open", "is-flipped");
    return;
  }

  const rect = sourceEl?.getBoundingClientRect?.();
  if (rect) {
    flipCard.style.setProperty("--from-x", `${rect.left + rect.width / 2 - window.innerWidth / 2}px`);
    flipCard.style.setProperty("--from-y", `${rect.top + rect.height / 2 - window.innerHeight / 2}px`);
    flipCard.style.setProperty("--from-scale", `${Math.max(0.28, rect.width / Math.min(360, window.innerWidth - 24))}`);
  }
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      flipCard.classList.add("is-open", "is-flipped");
    });
  });
}

function closeFlip() {
  if (flipOverlay.hidden || modal.closing) return;
  modal.closing = true;
  if (reduceMotion) {
    flipOverlay.hidden = true;
    document.body.classList.remove("modal-open");
    flipCard.classList.remove("is-open", "is-flipped");
    modal.closing = false;
    return;
  }
  flipCard.classList.add("is-closing");
  flipCard.classList.remove("is-flipped");
  window.setTimeout(() => {
    flipCard.classList.remove("is-open", "is-closing");
    flipOverlay.hidden = true;
    document.body.classList.remove("modal-open");
    modal.closing = false;
  }, 420);
}

function openPremium() {
  const rect = premiumFab.getBoundingClientRect();
  premiumView.style.setProperty("--px", `${rect.left + rect.width / 2}px`);
  premiumView.style.setProperty("--py", `${rect.top + rect.height / 2}px`);
  premiumView.hidden = false;
  premiumView.setAttribute("aria-hidden", "false");
  document.body.classList.add("premium-open");
  requestAnimationFrame(() => premiumView.classList.add("is-open"));
}

function closePremium() {
  premiumView.classList.remove("is-open");
  const done = () => {
    premiumView.hidden = true;
    premiumView.setAttribute("aria-hidden", "true");
    document.body.classList.remove("premium-open");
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

async function copyPayment() {
  if (!modal.method) return;
  try {
    await navigator.clipboard.writeText(modal.method.value.replaceAll(" ", modal.method.kind === "card" ? " " : ""));
    copyBtn.textContent = "Nusxa olindi ✓";
  } catch {
    copyBtn.textContent = "Nusxa olish";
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
loadMoreBtn.addEventListener("click", () => load({ reset: false }));

window.addEventListener("scroll", () => {
  if (state.loading || state.offset >= state.total) return;
  if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 240) {
    load({ reset: false });
  }
});

payGrid.addEventListener("click", (event) => {
  const button = event.target.closest(".pay-btn");
  if (!button) return;
  selectPayment(button.dataset.pay);
});
copyBtn.addEventListener("click", copyPayment);
document.getElementById("flipClose").addEventListener("click", closeFlip);
document.getElementById("flipBackdrop").addEventListener("click", closeFlip);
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
});

renderPremiumCards();
bindMagnify(grid);
bindMagnify(premiumGrid);
applyTelegram();
load({ reset: true });
