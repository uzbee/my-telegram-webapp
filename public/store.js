const PAGE_SIZE = 48;
const tg = window.Telegram?.WebApp;
let PAYMENTS = window.PAYMENT_METHODS || [];
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const UNPRICED_LABEL = "Kelishuv";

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
const searchPanel = document.getElementById("searchPanel");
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
const cartFab = document.getElementById("cartFab");
const cartFabBadge = document.getElementById("cartFabBadge");
const cartSheet = document.getElementById("cartSheet");
const cartEmpty = document.getElementById("cartEmpty");
const cartFilled = document.getElementById("cartFilled");
const cartList = document.getElementById("cartList");
const cartClear = document.getElementById("cartClear");
const cartCountLabel = document.getElementById("cartCountLabel");
const cartTotalLabel = document.getElementById("cartTotalLabel");
const cartCheckoutCta = document.getElementById("cartCheckoutCta");
const cartCashbackBox = document.getElementById("cartCashbackBox");
const cartCashbackText = document.getElementById("cartCashbackText");
const cartCashbackBtn = document.getElementById("cartCashbackBtn");
const checkoutCashbackBtn = document.getElementById("checkoutCashbackBtn");
const receiptCashbackRow = document.getElementById("receiptCashbackRow");
const receiptCashback = document.getElementById("receiptCashback");
const checkoutCartToggle = document.getElementById("checkoutCartToggle");
const receiptItems = document.getElementById("receiptItems");
const receiptSingleRow = document.getElementById("receiptSingleRow");
const cartToast = document.getElementById("cartToast");
const premiumView = document.getElementById("premiumView");
const premiumGrid = document.getElementById("premiumGrid");
const flipOverlay = document.getElementById("flipOverlay");
const payCarousel = document.getElementById("payCarousel");
const payDots = document.getElementById("payDots");
const flipCta = document.getElementById("flipCta");
const copyToast = document.getElementById("copyToast");
const receiptValue = document.getElementById("receiptValue");

const CART_KEY = "igusr_cart_v1";
const HOLD_ADD_MS = 5000;
const HOLD_DRIFT = 9;

const modal = {
  username: "",
  priceDisplay: "",
  method: null,
  closing: false,
  mode: "single",
  items: [],
  cashbackApplied: 0,
  cashbackRedeemed: false,
};

let cashbackAvailable = 0;
let cashbackWanted = false;

let cart = [];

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
  fromToggle: false,
  holdAddTimer: 0,
  holdCompleted: false,
  holdCard: null,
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
  const button = document.getElementById("adminTopBtn");
  if (!button) return;
  const show = () => button.classList.remove("hidden");
  try {
    const sessionRes = await fetch("/api/admin/session", { credentials: "same-origin" });
    const session = await sessionRes.json().catch(() => ({}));
    if (session.authenticated === true) show();
  } catch {
    // Keep checking Telegram identity if the admin session probe fails.
  }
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
    if (data.isAdmin === true) show();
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

const IG_CAMERA_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5.2"></rect><circle cx="12" cy="12" r="4.1"></circle><circle cx="17.3" cy="6.7" r="1" fill="white" stroke="none"></circle></svg>`;

function cardHtml(item) {
  const pinned = item.pinned === true;
  const inCart = cartHas(item.username);
  return `<article class="card${pinned ? " is-pinned" : ""}${inCart ? " is-in-cart" : ""}" data-username="${escapeHtml(item.username)}" data-price="${escapeHtml(item.price_display || "")}" data-price-raw="${escapeHtml(item.price || "")}" tabindex="0" role="button">
    ${pinned ? '<span class="pin-dot" aria-hidden="true"></span>' : ""}
    <span class="card-rim">
      <span class="card-face">
        <button class="cart-toggle" type="button" aria-label="${inCart ? "Savatdan o‘chirish" : "Savatga qo‘shish"}">${inCart ? "✓" : "+"}</button>
        <span class="logo-wrap ig-3d-badge">${IG_CAMERA_SVG}</span>
        <h2 class="username">@${escapeHtml(item.username)}</h2>
        <p class="price">${escapeHtml(item.price_display || UNPRICED_LABEL)}</p>
        <span class="card-hold-progress" aria-hidden="true"></span>
      </span>
    </span>
  </article>`;
}

function parsePriceNumber(value) {
  const raw = String(value ?? "").replace(/[^0-9.]/g, "");
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

function formatMoney(value) {
  const rounded = Math.round(Number(value) * 1000) / 1000;
  if (!Number.isFinite(rounded)) return "$0";
  if (Number.isInteger(rounded)) return `$${rounded}`;
  return `$${String(rounded)}`;
}

function cartHas(username) {
  return cart.some((item) => item.username === username);
}

function readCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.username === "string" && item.username)
      .map((item) => ({
        username: String(item.username),
        price: item.price ?? "",
        price_display: item.price_display || (item.price ? `$${item.price}` : ""),
        platform: item.platform || "instagram",
        missing: item.missing === true,
      }));
  } catch {
    return [];
  }
}

function writeCart() {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart.map((item) => ({
      username: item.username,
      price: item.price,
      price_display: item.price_display,
      platform: item.platform,
    }))));
  } catch {
    // Cart stays in memory if storage is unavailable.
  }
}

function payableCartItems() {
  return cart.filter((item) => item.missing !== true);
}

function cartTotalValue() {
  return payableCartItems().reduce((sum, item) => sum + parsePriceNumber(item.price_display || item.price), 0);
}

function cartTotalDisplay() {
  return formatMoney(cartTotalValue());
}

function userAuthHeaders() {
  const headers = { "content-type": "application/json" };
  try {
    const token = localStorage.getItem("igusr_user_session") || "";
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // Cookie session is enough when storage is blocked.
  }
  return headers;
}

function payableCheckoutTotal() {
  if (modal.mode === "multi") {
    return (modal.items || []).reduce((sum, item) => sum + parsePriceNumber(item.price_display || item.price), 0);
  }
  return parsePriceNumber(modal.priceDisplay);
}

function maxApplicableCashback(total) {
  const available = Math.max(0, Number(cashbackAvailable) || 0);
  const cap = Math.floor(Math.max(0, total) / 5) * 5;
  return Math.min(available, cap);
}

function appliedCashbackFor(total) {
  if (!cashbackWanted) return 0;
  return maxApplicableCashback(total);
}

function discountedTotal(total) {
  return Math.max(0, total - appliedCashbackFor(total));
}

async function refreshCashback() {
  try {
    const res = await fetch("/api/referral", {
      credentials: "same-origin",
      headers: userAuthHeaders(),
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    cashbackAvailable = Number(data.availableUsd || 0);
  } catch {
    // Keep the last known cashback balance.
  }
  syncCashbackUi();
  if (flipOverlay && !flipOverlay.hidden) {
    if (modal.method) syncCheckout(modal.method);
    else syncCashbackUi();
  }
}

function syncCashbackUi() {
  const cartTotal = cartTotalValue();
  const cartApply = maxApplicableCashback(cartTotal);
  const cartDiscount = appliedCashbackFor(cartTotal);
  cartCashbackBox?.classList.toggle("hidden", cartApply <= 0 && cashbackAvailable <= 0);
  if (cartCashbackText) {
    cartCashbackText.textContent = cartDiscount
      ? `Keshbek qo‘llandi: −${formatMoney(cartDiscount)}`
      : `Mavjud keshbek: ${formatMoney(cashbackAvailable)}`;
  }
  if (cartCashbackBtn) {
    cartCashbackBtn.textContent = cashbackWanted && cartDiscount ? "Keshbekni olib tashlash" : "Keshbekni qo‘llash";
    cartCashbackBtn.classList.toggle("is-applied", Boolean(cashbackWanted && cartDiscount));
    cartCashbackBtn.disabled = cartApply <= 0 && !cashbackWanted;
  }
  if (cartTotalLabel && cartSheet && !cartSheet.hidden) {
    const shown = cashbackWanted ? formatMoney(discountedTotal(cartTotal)) : cartTotalDisplay();
    cartTotalLabel.textContent = `Jami ${shown}`;
  }
  if (cartCheckoutCta && cartSheet && !cartSheet.hidden) {
    const shown = cashbackWanted ? formatMoney(discountedTotal(cartTotal)) : cartTotalDisplay();
    cartCheckoutCta.textContent = `To‘lovga o‘tish (${shown})`;
  }

  const checkoutTotal = payableCheckoutTotal();
  const checkoutApply = maxApplicableCashback(checkoutTotal);
  const checkoutDiscount = modal.cashbackApplied || appliedCashbackFor(checkoutTotal);
  checkoutCashbackBtn?.classList.toggle("hidden", flipOverlay.hidden || (checkoutApply <= 0 && !checkoutDiscount));
  if (checkoutCashbackBtn) {
    checkoutCashbackBtn.textContent = checkoutDiscount ? "Keshbekni olib tashlash" : `Keshbekni qo‘llash (−${formatMoney(checkoutApply)})`;
    checkoutCashbackBtn.classList.toggle("is-applied", Boolean(checkoutDiscount));
  }
}

async function redeemAppliedCashback() {
  const amount = modal.cashbackApplied || appliedCashbackFor(payableCheckoutTotal());
  if (!amount || modal.cashbackRedeemed) return true;
  try {
    const res = await fetch("/api/referral/redeem", {
      method: "POST",
      credentials: "same-origin",
      headers: userAuthHeaders(),
      body: JSON.stringify({ amount }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showCartToast("Keshbek qo‘llanmadi");
      return false;
    }
    cashbackAvailable = Number(data.availableUsd || 0);
    modal.cashbackRedeemed = true;
    cashbackWanted = false;
    window.igusrSettings?.loadReferral?.();
    return true;
  } catch {
    showCartToast("Keshbek qo‘llanmadi");
    return false;
  }
}

function showCartToast(message) {
  if (!cartToast) return;
  cartToast.textContent = message;
  cartToast.classList.remove("hidden");
  clearTimeout(showCartToast.timer);
  showCartToast.timer = window.setTimeout(() => cartToast.classList.add("hidden"), 1400);
}

function pulseCartFab() {
  if (!cartFab) return;
  cartFab.classList.remove("is-bounce");
  cartFabBadge?.classList.remove("is-pop");
  void cartFab.offsetWidth;
  cartFab.classList.add("is-bounce");
  cartFabBadge?.classList.add("is-pop");
  window.setTimeout(() => {
    cartFab.classList.remove("is-bounce");
    cartFabBadge?.classList.remove("is-pop");
  }, 440);
}

function flyChipToCart(sourceEl, username) {
  pulseCartFab();
  if (reduceMotion || !sourceEl || !cartFab) return;
  const from = sourceEl.getBoundingClientRect();
  const to = cartFab.getBoundingClientRect();
  const startX = from.left + from.width / 2;
  const startY = from.top + from.height / 2;
  const endX = to.left + to.width / 2;
  const endY = to.top + to.height / 2;
  const chip = document.createElement("div");
  chip.className = "cart-fly-chip";
  chip.dataset.username = username;
  chip.textContent = `@${username}`;
  chip.style.left = `${startX}px`;
  chip.style.top = `${startY}px`;
  document.body.appendChild(chip);
  const midX = (startX + endX) / 2 + 28;
  const midY = Math.min(startY, endY) - 36;
  const animation = chip.animate([
    { transform: "translate(-50%, -50%) scale(1)", opacity: 1, offset: 0 },
    {
      transform: `translate(calc(-50% + ${midX - startX}px), calc(-50% + ${midY - startY}px)) scale(0.9)`,
      opacity: 0.95,
      offset: 0.48,
    },
    {
      transform: `translate(calc(-50% + ${endX - startX}px), calc(-50% + ${endY - startY}px)) scale(0.32)`,
      opacity: 0.12,
      offset: 1,
    },
  ], { duration: 650, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" });
  animation.onfinish = () => chip.remove();
}

function refreshCartUi() {
  const count = cart.length;
  if (cartFabBadge) {
    cartFabBadge.textContent = count > 99 ? "99+" : String(count);
    cartFabBadge.classList.toggle("hidden", count === 0);
  }
  document.querySelectorAll("#grid .card").forEach((card) => {
    const active = cartHas(card.dataset.username);
    card.classList.toggle("is-in-cart", active);
    const toggle = card.querySelector(".cart-toggle");
    if (toggle) {
      toggle.textContent = active ? "✓" : "+";
      toggle.setAttribute("aria-label", active ? "Savatdan o‘chirish" : "Savatga qo‘shish");
    }
  });
  if (checkoutCartToggle && modal.mode === "single" && modal.username) {
    const active = cartHas(modal.username);
    checkoutCartToggle.textContent = active ? "Savatda — o‘chirish" : "Savatga qo‘shish";
  }
  if (!cartSheet || cartSheet.hidden) return;
  renderCartSheet();
}

function renderCartSheet() {
  const count = cart.length;
  cartEmpty?.classList.toggle("hidden", count !== 0);
  cartFilled?.classList.toggle("hidden", count === 0);
  if (!cartList) return;
  cartList.innerHTML = cart.map((item) => `
    <div class="cart-row${item.missing ? " is-missing" : ""}" data-username="${escapeHtml(item.username)}">
      <div>
        <div class="cart-row-name">@${escapeHtml(item.username)}</div>
        ${item.missing ? '<span class="cart-row-missing">Katalogda yo‘q</span>' : ""}
      </div>
      <div class="cart-row-price">${escapeHtml(item.price_display || "")}</div>
      <button class="cart-row-remove" type="button" data-username="${escapeHtml(item.username)}" aria-label="O‘chirish">×</button>
    </div>
  `).join("");
  const total = cashbackWanted ? formatMoney(discountedTotal(cartTotalValue())) : cartTotalDisplay();
  if (cartCountLabel) cartCountLabel.textContent = `${count} ta`;
  if (cartTotalLabel) cartTotalLabel.textContent = `Jami ${total}`;
  if (cartCheckoutCta) {
    cartCheckoutCta.textContent = `To‘lovga o‘tish (${total})`;
    cartCheckoutCta.disabled = payableCartItems().length === 0;
  }
  syncCashbackUi();
}

function addToCart(item, sourceEl, { silentDuplicate = false } = {}) {
  if (!item?.username) return false;
  if (cartHas(item.username)) {
    pulseCartFab();
    if (!silentDuplicate) showCartToast("Allaqachon savatda");
    return false;
  }
  cart.push({
    username: item.username,
    price: item.price ?? "",
    price_display: item.price_display || (item.price ? `$${item.price}` : ""),
    platform: item.platform || state.platform || "instagram",
    missing: false,
  });
  writeCart();
  refreshCartUi();
  flyChipToCart(sourceEl, item.username);
  return true;
}

function removeFromCart(username) {
  cart = cart.filter((item) => item.username !== username);
  writeCart();
  refreshCartUi();
}

function toggleCartItem(item, sourceEl) {
  if (!item?.username) return;
  if (cartHas(item.username)) removeFromCart(item.username);
  else addToCart(item, sourceEl);
}

function itemFromCard(card) {
  if (!card) return null;
  return {
    username: card.dataset.username,
    price: card.dataset.priceRaw || parsePriceNumber(card.dataset.price),
    price_display: card.dataset.price || "",
    platform: state.platform || "instagram",
  };
}

async function lookupUsername(username) {
  try {
    const res = await fetch(`/api/usernames?q=${encodeURIComponent(username)}&limit=8`);
    const data = await res.json().catch(() => ({}));
    const items = Array.isArray(data?.items) ? data.items : [];
    return items.find((row) => row.username === username) || null;
  } catch {
    return null;
  }
}

async function syncCartFromCatalog(loadedItems = []) {
  const byName = new Map(loadedItems.map((item) => [item.username, item]));
  let changed = false;
  for (const item of cart) {
    let live = byName.get(item.username);
    if (!live) live = await lookupUsername(item.username);
    if (live) {
      if (item.price !== live.price || item.price_display !== live.price_display || item.missing) {
        item.price = live.price;
        item.price_display = live.price_display;
        item.missing = false;
        changed = true;
      }
    } else if (!item.missing) {
      item.missing = true;
      changed = true;
    }
  }
  if (changed) writeCart();
  refreshCartUi();
}

function openCartSheet() {
  if (!cartSheet) return;
  renderCartSheet();
  cartSheet.hidden = false;
  document.body.classList.add("cart-open");
  lockPageScroll();
  syncCartFromCatalog();
  refreshCashback();
}

function closeCartSheet() {
  if (!cartSheet || cartSheet.hidden) return;
  cartSheet.hidden = true;
  document.body.classList.remove("cart-open");
  unlockPageScroll();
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
  if (visible && searchPanel && document.getElementById("reelsTab")?.getAttribute("aria-expanded") !== "true") {
    searchPanel.classList.add("hidden");
  }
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
    syncCartFromCatalog(data.items);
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
  gesture.fromToggle = false;
  if (container) clearMagnify(container);
}

function clearHoldAdd(card = gesture.holdCard) {
  clearTimeout(gesture.holdAddTimer);
  gesture.holdAddTimer = 0;
  if (card) card.classList.remove("is-holding");
  if (!gesture.holdCompleted) gesture.holdCard = null;
}

function startHoldAdd(card) {
  clearHoldAdd();
  gesture.holdCompleted = false;
  gesture.holdCard = card;
  if (!card) return;
  gesture.holdAddTimer = window.setTimeout(() => {
    if (!gesture.holdCard || gesture.moved || gesture.scrolled || gesture.canceled) return;
    gesture.holdCompleted = true;
    card.classList.remove("is-holding");
    const item = itemFromCard(card);
    addToCart(item, card);
    try {
      navigator.vibrate?.(35);
    } catch {
      // Vibration is optional.
    }
    gesture.suppressUntil = Date.now() + 1200;
  }, HOLD_ADD_MS);
  window.setTimeout(() => {
    if (gesture.holdCard === card && gesture.holdAddTimer && !gesture.moved && !gesture.scrolled) {
      card.classList.add("is-holding");
    }
  }, 120);
}

function markScrollGesture() {
  if (gesture.id == null) return;
  gesture.scrolled = true;
  gesture.moved = true;
  gesture.zooming = false;
  clearTimeout(gesture.holdTimer);
  gesture.holdTimer = 0;
  clearHoldAdd();
  if (gesture.container) clearMagnify(gesture.container);
  suppressClicks();
}

function bindMagnify(container) {
  container.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const toggle = event.target.closest(".cart-toggle");
    const card = event.target.closest(".card, .premium-card");
    clearTimeout(gesture.holdTimer);
    clearHoldAdd();
    gesture.holdCompleted = false;
    gesture.id = event.pointerId;
    gesture.startX = event.clientX;
    gesture.startY = event.clientY;
    gesture.startCard = toggle ? null : card;
    gesture.fromToggle = Boolean(toggle);
    gesture.startScrollY = window.scrollY;
    gesture.moved = false;
    gesture.scrolled = false;
    gesture.canceled = false;
    gesture.zooming = false;
    gesture.container = container;
    if (toggle) {
      gesture.toggleStartX = event.clientX;
      gesture.toggleStartY = event.clientY;
      gesture.toggleEl = toggle;
      return;
    }
    if (card?.classList.contains("card")) startHoldAdd(card);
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
    if (distance >= HOLD_DRIFT) clearHoldAdd();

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
    const fromToggle = gesture.fromToggle;
    const toggleEl = gesture.toggleEl;
    const holdDone = gesture.holdCompleted;
    const blocked = canceled
      || gesture.canceled
      || gesture.moved
      || gesture.scrolled
      || gesture.zooming
      || holdDone
      || Math.abs(window.scrollY - gesture.startScrollY) > 1;
    const wasTouch = event.pointerType !== "mouse";
    const toggleDrift = fromToggle
      ? Math.hypot(event.clientX - (gesture.toggleStartX || 0), event.clientY - (gesture.toggleStartY || 0))
      : 0;
    clearHoldAdd(gesture.holdCard);
    gesture.holdCompleted = false;
    resetGesture(container);
    if (holdDone) {
      suppressClicks();
      return;
    }
    if (fromToggle) {
      if (!blocked && toggleEl && toggleDrift < HOLD_DRIFT) {
        const card = toggleEl.closest(".card");
        toggleCartItem(itemFromCard(card), card);
      }
      suppressClicks();
      return;
    }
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
    const toggle = event.target.closest(".cart-toggle");
    if (toggle) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const card = event.target.closest(".card, .premium-card");
    if (!card) return;
    if (clicksSuppressed() || gesture.holdCompleted) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.pointerType === "touch") return;
    openFlip(card.dataset.username, card, card.dataset.price);
  });

  container.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (event.target.closest(".cart-toggle")) return;
    const card = event.target.closest(".card, .premium-card");
    if (!card) return;
    event.preventDefault();
    openFlip(card.dataset.username, card, card.dataset.price);
  });

  container.addEventListener("contextmenu", (event) => {
    if (event.target.closest(".card, .premium-card")) event.preventDefault();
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

let payScrollLock = 0;

function renderPayButtons() {
  if (!PAYMENTS.length || !payCarousel) return;
  payScrollLock += 1;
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
  if (modal.method) {
    const index = Math.max(0, PAYMENTS.findIndex((item) => item.id === modal.method.id));
    payDots?.querySelectorAll("button").forEach((dot, dotIndex) => {
      dot.classList.toggle("is-active", dotIndex === index);
    });
  }
  requestAnimationFrame(() => {
    payScrollLock = Math.max(0, payScrollLock - 1);
  });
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
    if (!flipOverlay.hidden) {
      requestAnimationFrame(() => {
        const method = paymentById(modal.method?.id) || PAYMENTS[0];
        if (!method || !payCarousel) return;
        modal.method = method;
        syncCheckout(method);
        const slide = payCarousel.querySelector(`[data-pay="${method.id}"]`);
        if (!slide) return;
        payScrollLock += 1;
        payCarousel.scrollTo({ left: Math.max(0, slide.offsetLeft - 18), behavior: "auto" });
        requestAnimationFrame(() => {
          payScrollLock = Math.max(0, payScrollLock - 1);
        });
      });
    }
  } catch {
    PAYMENTS = window.PAYMENT_METHODS || PAYMENTS;
    renderPayButtons();
  }
}

function checkoutUsernames() {
  if (modal.mode === "multi") return (modal.items || []).map((item) => `@${item.username}`);
  return modal.username ? [`@${modal.username}`] : [];
}

function checkoutPriceLabel() {
  const rawTotal = payableCheckoutTotal();
  if (modal.cashbackApplied) return formatMoney(Math.max(0, rawTotal - modal.cashbackApplied));
  return modal.priceDisplay || "";
}

function contactUrl(username, method) {
  const pay = method ? ` ${method.label} orqali` : "";
  const display = checkoutPriceLabel();
  const price = display ? ` (${display})` : "";
  const names = modal.mode === "multi" ? checkoutUsernames().join(", ") : `@${username}`;
  const cashbackNote = modal.cashbackApplied ? ` Keshbek −${formatMoney(modal.cashbackApplied)}.` : "";
  const text = `Salom! ${names}${price} uchun${pay} to‘lov qilmoqchiman.${cashbackNote} Screenshot yuboraman.`;
  return `https://t.me/cabror?text=${encodeURIComponent(text)}`;
}

function setCta(username, method) {
  const display = checkoutPriceLabel();
  const price = display ? ` (${display})` : "";
  flipCta.href = contactUrl(username, method);
  flipCta.textContent = `To‘ladim — @CAbror${price}`;
}

function syncCheckout(method) {
  const rawTotal = payableCheckoutTotal();
  modal.cashbackApplied = appliedCashbackFor(rawTotal);
  const price = modal.cashbackApplied
    ? formatMoney(Math.max(0, rawTotal - modal.cashbackApplied))
    : (modal.priceDisplay || "");
  const multi = modal.mode === "multi";
  const names = checkoutUsernames();
  document.getElementById("pillUser").textContent = multi ? `${names.length} ta` : (names[0] || "@");
  document.getElementById("pillMethod").textContent = method?.label || "";
  document.getElementById("pillPrice").textContent = price;
  receiptSingleRow?.classList.toggle("hidden", multi);
  receiptItems?.classList.toggle("hidden", !multi);
  if (multi && receiptItems) {
    receiptItems.innerHTML = (modal.items || []).map((item) => `
      <div class="receipt-item"><span>@${escapeHtml(item.username)}</span><strong>${escapeHtml(item.price_display || "")}</strong></div>
    `).join("");
  } else {
    document.getElementById("receiptUser").textContent = `@${modal.username}`;
    document.getElementById("receiptPrice").textContent = price;
  }
  document.getElementById("receiptPlatform").textContent = PLATFORM_LABELS[state.platform] || "Instagram";
  document.getElementById("receiptMethod").textContent = method?.label || "";
  receiptValue.textContent = method ? shortValue(method.value) : "";
  receiptValue.dataset.full = method?.value || "";
  document.getElementById("receiptTotal").textContent = price;
  receiptCashbackRow?.classList.toggle("hidden", !modal.cashbackApplied);
  if (receiptCashback) receiptCashback.textContent = modal.cashbackApplied ? `−${formatMoney(modal.cashbackApplied)}` : "−$0";
  const index = Math.max(0, PAYMENTS.findIndex((item) => item.id === method?.id));
  payDots?.querySelectorAll("button").forEach((dot, dotIndex) => {
    dot.classList.toggle("is-active", dotIndex === index);
  });
  if (checkoutCartToggle) {
    checkoutCartToggle.classList.toggle("hidden", multi || !modal.username);
    if (!multi && modal.username) {
      checkoutCartToggle.textContent = cartHas(modal.username) ? "Savatda — o‘chirish" : "Savatga qo‘shish";
    }
  }
  setCta(modal.username, method);
  syncCashbackUi();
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
    payScrollLock += 1;
    payCarousel.scrollTo({
      left: Math.max(0, slide.offsetLeft - 18),
      behavior: reduceMotion ? "auto" : "smooth",
    });
    window.setTimeout(() => {
      payScrollLock = Math.max(0, payScrollLock - 1);
    }, reduceMotion ? 0 : 480);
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
  modal.mode = "single";
  modal.items = [];
  modal.username = username;
  modal.priceDisplay = priceDisplay || "";
  modal.cashbackApplied = 0;
  modal.cashbackRedeemed = false;
  refreshCashback();
  resetPaymentUi();
  clearMagnify(grid);
  clearMagnify(premiumGrid);
  flipOverlay.hidden = false;
  lockPageScroll();
  modal.closing = false;
}

function openCartCheckout() {
  const items = payableCartItems();
  if (!items.length || modal.closing) return;
  closeCartSheet();
  loadPayments();
  modal.mode = "multi";
  modal.items = items.map((item) => ({ ...item }));
  modal.username = items[0].username;
  modal.priceDisplay = cartTotalDisplay();
  modal.cashbackApplied = 0;
  modal.cashbackRedeemed = false;
  refreshCashback();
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

function premiumPriceLabel(item) {
  if (item?.price) return item.price_display || `$${item.price}`;
  return UNPRICED_LABEL;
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
  loadPremiumCards();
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

function renderPremiumCards(items = []) {
  premiumGrid.innerHTML = items.map((item) => {
    const priceLabel = premiumPriceLabel(item);
    const fallback = item.price ? "&nbsp;" : "@CAbror";
    return `
    <article class="premium-card" data-username="${escapeHtml(item.username)}" data-price="${escapeHtml(priceLabel)}" data-price-raw="${escapeHtml(item.price || "")}" tabindex="0" role="button">
      <img src="/premium-crown.svg" alt="" width="42" height="42" />
      <h3>@${escapeHtml(item.username)}</h3>
      <p class="premium-price">${escapeHtml(priceLabel)}</p>
      <p class="premium-fallback">${fallback}</p>
    </article>
  `;
  }).join("");
}

async function loadPremiumCards() {
  try {
    const items = [];
    let offset = 0;
    let total = 0;
    do {
      const res = await fetch(`/api/usernames?premium=1&limit=60&offset=${offset}&sort=az`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      const page = Array.isArray(data?.items) ? data.items : [];
      total = Number(data?.total ?? 0);
      items.push(...page);
      offset += page.length;
      if (!page.length) break;
    } while (offset < total);
    renderPremiumCards(items);
  } catch {
    renderPremiumCards([]);
  }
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
  if (payScrollLock) return;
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
cartFab?.addEventListener("click", openCartSheet);
document.getElementById("cartSheetClose")?.addEventListener("click", closeCartSheet);
cartSheet?.addEventListener("click", (event) => {
  if (event.target === cartSheet) closeCartSheet();
});
cartClear?.addEventListener("click", () => {
  cart = [];
  writeCart();
  refreshCartUi();
  renderCartSheet();
});
cartList?.addEventListener("click", (event) => {
  const btn = event.target.closest(".cart-row-remove");
  if (!btn) return;
  removeFromCart(btn.dataset.username);
  renderCartSheet();
});
cartCheckoutCta?.addEventListener("click", openCartCheckout);
cartCashbackBtn?.addEventListener("click", () => {
  cashbackWanted = !cashbackWanted;
  renderCartSheet();
});
checkoutCashbackBtn?.addEventListener("click", () => {
  cashbackWanted = !cashbackWanted;
  if (modal.method) syncCheckout(modal.method);
  else syncCashbackUi();
});
window.addEventListener("igusr:cashback", (event) => {
  cashbackAvailable = Number(event.detail?.availableUsd || 0);
  syncCashbackUi();
});
checkoutCartToggle?.addEventListener("click", () => {
  if (modal.mode !== "single" || !modal.username) return;
  const card = grid.querySelector(`.card[data-username="${CSS.escape(modal.username)}"]`);
  toggleCartItem({
    username: modal.username,
    price: card?.dataset.priceRaw || parsePriceNumber(modal.priceDisplay),
    price_display: modal.priceDisplay,
    platform: state.platform || "instagram",
  }, card || checkoutCartToggle);
});
document.getElementById("premiumClose").addEventListener("click", closePremium);
document.getElementById("premiumCloseAlt").addEventListener("click", closePremium);

flipCta.addEventListener("click", async (event) => {
  if (modal.cashbackApplied && !modal.cashbackRedeemed) {
    event.preventDefault();
    const redeemed = await redeemAppliedCashback();
    if (!redeemed) return;
    if (modal.method) syncCheckout(modal.method);
  }
  if (tg?.openTelegramLink) {
    event.preventDefault();
    tg.openTelegramLink(flipCta.href);
  }
});

window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (document.body.classList.contains("settings-open")) return;
  if (!flipOverlay.hidden) closeFlip();
  else if (cartSheet && !cartSheet.hidden) closeCartSheet();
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

cart = readCart();
refreshCartUi();
loadPremiumCards();
bindMagnify(grid);
bindMagnify(premiumGrid);
applyTelegram();
revealOwnerAdminButton();
syncDrawerActive();
syncPatternButtons();
loadPayments();
load({ reset: true });
syncCartFromCatalog();
