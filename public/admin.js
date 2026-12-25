const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
  tg.setHeaderColor?.("#0b0b0d");
  tg.setBackgroundColor?.("#0b0b0d");
}

const PAGE_SIZE = 48;
const UNPRICED_LABEL = "Kelishuv";
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const IG_CAMERA_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5.2"></rect><circle cx="12" cy="12" r="4.1"></circle><circle cx="17.3" cy="6.7" r="1" fill="white" stroke="none"></circle></svg>`;

const loginCard = document.getElementById("loginCard");
const adminApp = document.getElementById("adminApp");
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const logoutBtn = document.getElementById("logoutBtn");
const adminList = document.getElementById("adminList");
const adminMore = document.getElementById("adminMore");
const adminCount = document.getElementById("adminCount");
const adminPinCount = document.getElementById("adminPinCount");
const adminEmpty = document.getElementById("adminEmpty");
const payAdminList = document.getElementById("payAdminList");
const editSheet = document.getElementById("editSheet");
const editForm = document.getElementById("editForm");
const undoToast = document.getElementById("undoToast");
const undoToastText = document.getElementById("undoToastText");
const undoToastBtn = document.getElementById("undoToastBtn");
const menuBtn = document.getElementById("menuBtn");
const drawer = document.getElementById("drawer");
const appShell = document.getElementById("appShell");
const drawerShield = document.getElementById("drawerShield");
const premiumFab = document.getElementById("premiumFab");
const premiumView = document.getElementById("premiumView");
const premiumGrid = document.getElementById("premiumGrid");
const searchToggleBtn = document.getElementById("searchToggleBtn");
const adminSearchPanel = document.getElementById("adminSearchPanel");

const state = {
  q: "",
  status: "available",
  tab: "4",
  pattern: "",
  offset: 0,
  total: 0,
  pinnedTotal: 0,
  items: [],
  premiumItems: [],
  loading: false,
  category: "4L",
};
let bulkPayload = null;
let editing = null;
let undoState = null;
let undoTimer = 0;
let deleteArmed = false;
let drawerScrollY = 0;

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

function showLogin(message) {
  loginCard.classList.remove("hidden");
  adminApp.classList.add("hidden");
  logoutBtn.classList.add("hidden");
  premiumFab.classList.add("hidden");
  closeEditor();
  closePremium(true);
  if (message) {
    loginError.textContent = message;
    loginError.classList.remove("hidden");
  }
}

function showAdmin() {
  loginCard.classList.add("hidden");
  adminApp.classList.remove("hidden");
  logoutBtn.classList.remove("hidden");
  premiumFab.classList.remove("hidden");
  loginError.classList.add("hidden");
}

function formatCount(n) {
  return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ta username`;
}

function priceLabel(item) {
  if (!item?.price) return UNPRICED_LABEL;
  return item.price_display || `$${item.price}`;
}

function snapshotItem(item) {
  return {
    id: item.id,
    username: item.username,
    price: item.price ?? "",
    old_price: item.old_price ?? "",
    status: item.status,
    pin_rank: item.pin_rank ?? "",
    is_premium: item.is_premium === true,
  };
}

function findItem(id) {
  return state.items.find((row) => String(row.id) === String(id))
    || state.premiumItems.find((row) => String(row.id) === String(id));
}

function renderCard(item) {
  const pinned = Number(item.pin_rank) > 0;
  const card = document.createElement("article");
  card.className = `card${pinned ? " is-pinned" : ""}${item.status === "sold" ? " is-sold" : ""}`;
  card.dataset.id = String(item.id);
  card.dataset.username = item.username;
  card.tabIndex = 0;
  card.setAttribute("role", "button");

  if (pinned) {
    const pin = document.createElement("span");
    pin.className = "pin-dot";
    pin.setAttribute("aria-hidden", "true");
    card.append(pin);
  }

  const rim = document.createElement("span");
  rim.className = "card-rim";
  const face = document.createElement("span");
  face.className = "card-face";

  const logo = document.createElement("span");
  logo.className = "logo-wrap ig-3d-badge";
  logo.innerHTML = IG_CAMERA_SVG;

  const name = document.createElement("h2");
  name.className = "username";
  name.textContent = `@${item.username}`;

  const price = document.createElement("p");
  price.className = "price";
  price.textContent = priceLabel(item);

  face.append(logo, name, price);
  if (item.is_premium) {
    const crown = document.createElement("span");
    crown.className = "admin-premium-mark";
    crown.setAttribute("aria-hidden", "true");
    face.append(crown);
  }
  if (item.status === "sold") {
    const sold = document.createElement("span");
    sold.className = "admin-sold-pill";
    sold.textContent = "Sotilgan";
    face.append(sold);
  }
  rim.append(face);
  card.append(rim);
  return card;
}

function renderPremiumCard(item) {
  const card = document.createElement("article");
  card.className = "premium-card";
  card.dataset.id = String(item.id);
  card.dataset.username = item.username;
  card.tabIndex = 0;
  card.setAttribute("role", "button");

  const img = document.createElement("img");
  img.src = "/premium-crown.svg";
  img.alt = "";
  img.width = 42;
  img.height = 42;

  const name = document.createElement("h3");
  name.textContent = `@${item.username}`;

  const price = document.createElement("p");
  price.className = "premium-price";
  price.textContent = priceLabel(item);

  const fallback = document.createElement("p");
  fallback.className = "premium-fallback";
  if (item.price) fallback.innerHTML = "&nbsp;";
  else fallback.textContent = "@CAbror";

  card.append(img, name, price, fallback);
  return card;
}

function payCard(item) {
  const article = document.createElement("article");
  article.className = "pay-admin-item";
  article.dataset.id = item.id;

  const header = document.createElement("header");
  const img = document.createElement("img");
  img.src = item.logo;
  img.alt = "";
  img.width = 28;
  img.height = 28;
  const strong = document.createElement("strong");
  strong.textContent = item.label;
  header.append(img, strong);

  const valueLabel = document.createElement("label");
  valueLabel.append("Raqam ");
  const valueInput = document.createElement("input");
  valueInput.dataset.field = "value";
  valueInput.value = item.value;
  valueInput.maxLength = 160;
  valueLabel.append(valueInput);

  const noteLabel = document.createElement("label");
  noteLabel.append("Izoh ");
  const noteInput = document.createElement("input");
  noteInput.dataset.field = "note";
  noteInput.value = item.note;
  noteInput.maxLength = 240;
  noteLabel.append(noteInput);

  const enabledLabel = document.createElement("label");
  enabledLabel.className = "pay-enabled";
  const enabledInput = document.createElement("input");
  enabledInput.dataset.field = "enabled";
  enabledInput.type = "checkbox";
  enabledInput.checked = Boolean(item.enabled);
  enabledLabel.append(enabledInput, " Faol");

  const save = document.createElement("button");
  save.className = "contact pay-save";
  save.type = "button";
  save.textContent = "Saqlash";

  const status = document.createElement("p");
  status.className = "form-status hidden";
  status.dataset.status = "";

  article.append(header, valueLabel, noteLabel, enabledLabel, save, status);
  return article;
}

function listParams() {
  const params = new URLSearchParams({
    q: state.q,
    status: state.status,
    sort: "az",
    limit: String(PAGE_SIZE),
    offset: String(state.offset),
    len: state.tab === "3" ? "3" : "4",
  });
  if (state.pattern) params.set("pattern", state.pattern);
  return params;
}

function syncDrawerActive() {
  document.querySelectorAll(".drawer-cat[data-cat]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.cat === state.category);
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

async function loadList(reset) {
  if (state.loading) return;
  state.loading = true;
  if (reset) {
    state.offset = 0;
    state.items = [];
    adminList.replaceChildren();
  }
  adminCount.textContent = "Yuklanmoqda...";
  try {
    const { res, data } = await api(`/api/admin/usernames?${listParams()}`);
    if (res.status === 401) return showLogin();
    state.total = data.total;
    state.pinnedTotal = Number(data.pinned_total ?? 0);
    const items = Array.isArray(data.items) ? data.items : [];
    state.items.push(...items);
    items.forEach((item) => adminList.append(renderCard(item)));
    state.offset += items.length;
    adminCount.textContent = formatCount(state.total);
    adminPinCount.textContent = `Pin: ${String(state.pinnedTotal).replace(/\B(?=(\d{3})+(?!\d))/g, " ")}`;
    if (state.tab === "3" && state.total === 0 && !state.q) {
      adminEmpty.textContent = "3L usernamelar tez kunda qo‘shiladi. @CAbror ga yozing.";
      adminEmpty.classList.remove("hidden");
    } else {
      adminEmpty.textContent = "Hech narsa topilmadi";
      adminEmpty.classList.toggle("hidden", state.total !== 0);
    }
    adminMore.classList.toggle("hidden", state.offset >= state.total);
  } finally {
    state.loading = false;
  }
}

async function loadPremiumCards() {
  const items = [];
  let offset = 0;
  let total = 0;
  do {
    const params = new URLSearchParams({
      premium: "1",
      sort: "az",
      limit: "60",
      offset: String(offset),
    });
    const { res, data } = await api(`/api/admin/usernames?${params}`);
    if (res.status === 401) {
      showLogin();
      return;
    }
    const page = Array.isArray(data.items) ? data.items : [];
    total = Number(data.total ?? 0);
    items.push(...page);
    offset += page.length;
    if (!page.length) break;
  } while (offset < total);
  state.premiumItems = items;
  premiumGrid.replaceChildren(...items.map(renderPremiumCard));
}

async function loadPayments() {
  const { res, data } = await api("/api/admin/payments");
  if (res.status === 401) return showLogin();
  payAdminList.replaceChildren(...(data.items || []).map(payCard));
}

async function enterAdmin() {
  showAdmin();
  await Promise.all([loadList(true), loadPayments(), loadPremiumCards()]);
}

function setEditStatus(status) {
  document.getElementById("editStatusAvailable").classList.toggle("is-active", status === "available");
  document.getElementById("editStatusSold").classList.toggle("is-active", status === "sold");
  editForm.dataset.status = status;
}

function showEditMessage(message, isError) {
  const el = document.getElementById("editStatusMsg");
  el.textContent = message;
  el.classList.toggle("error", Boolean(isError));
  el.classList.toggle("hidden", !message);
}

function resetDeleteButton() {
  deleteArmed = false;
  const btn = document.getElementById("editDelete");
  btn.textContent = "O‘chirish";
  btn.classList.remove("is-armed");
}

function openEditor(item) {
  editing = snapshotItem(item);
  document.getElementById("editSheetTitle").textContent = `@${item.username}`;
  document.getElementById("editUsername").value = item.username;
  document.getElementById("editPrice").value = item.price ?? "";
  document.getElementById("editOldPrice").value = item.old_price ?? "";
  document.getElementById("editPremium").checked = item.is_premium === true;
  const pinned = Number(item.pin_rank) > 0;
  document.getElementById("editPinToggle").checked = pinned;
  document.getElementById("editPinRank").value = pinned ? String(item.pin_rank) : "";
  setEditStatus(item.status === "sold" ? "sold" : "available");
  showEditMessage("");
  resetDeleteButton();
  editSheet.hidden = false;
  document.body.classList.add("admin-edit-open");
}

function closeEditor() {
  editSheet.hidden = true;
  document.body.classList.remove("admin-edit-open");
  editing = null;
  resetDeleteButton();
}

function currentEditBody() {
  const pinOn = document.getElementById("editPinToggle").checked;
  const pinRankRaw = document.getElementById("editPinRank").value.trim();
  return {
    username: document.getElementById("editUsername").value.trim().replace(/^@/, ""),
    price: document.getElementById("editPrice").value.trim(),
    old_price: document.getElementById("editOldPrice").value.trim(),
    is_premium: document.getElementById("editPremium").checked,
    pin_rank: pinOn ? (pinRankRaw || "1") : "",
    status: editForm.dataset.status || "available",
  };
}

function hideUndoToast() {
  undoToast.classList.add("hidden");
  undoState = null;
  clearTimeout(undoTimer);
}

function showUndoToast(message, previous) {
  undoState = previous;
  undoToastText.textContent = message;
  undoToast.classList.remove("hidden");
  clearTimeout(undoTimer);
  undoTimer = window.setTimeout(hideUndoToast, 7000);
}

function uzbekError(status, data) {
  if (status === 409 || data?.error === "exists") return "Bu username allaqachon band.";
  if (data?.error === "invalid_input") return "Username, narx yoki boshqa maydonni tekshiring.";
  if (status === 404) return "Username topilmadi.";
  return "Saqlab bo‘lmadi. Maydonlarni tekshiring.";
}

function openPremium() {
  state.category = "premium";
  syncDrawerActive();
  const rect = premiumFab.getBoundingClientRect();
  premiumView.style.setProperty("--px", `${rect.left + rect.width / 2}px`);
  premiumView.style.setProperty("--py", `${rect.top + rect.height / 2}px`);
  premiumView.hidden = false;
  premiumView.setAttribute("aria-hidden", "false");
  document.body.classList.add("premium-open");
  requestAnimationFrame(() => premiumView.classList.add("is-open"));
  loadPremiumCards();
}

function closePremium(instant) {
  if (premiumView.hidden) return;
  premiumView.classList.remove("is-open");
  if (state.category === "premium") {
    state.category = state.tab === "3" ? "3L" : "4L";
    syncDrawerActive();
  }
  const done = () => {
    premiumView.hidden = true;
    premiumView.setAttribute("aria-hidden", "true");
    document.body.classList.remove("premium-open");
  };
  if (instant || reduceMotion) done();
  else window.setTimeout(done, 520);
}

function debounce(fn, wait) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = document.getElementById("passwordInput").value;
  const { res } = await api("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    showLogin("Parol noto‘g‘ri yoki panel hali sozlanmagan.");
    return;
  }
  await enterAdmin();
});

logoutBtn.addEventListener("click", async () => {
  closeDrawer();
  await api("/api/admin/logout", { method: "POST", body: "{}" });
  showLogin();
});

document.getElementById("toggleAddBtn").addEventListener("click", () => {
  document.getElementById("addPanel").classList.toggle("hidden");
});
document.getElementById("toggleBulkBtn").addEventListener("click", () => {
  const panel = document.getElementById("bulkPanel");
  panel.classList.toggle("hidden");
  if (!panel.classList.contains("hidden")) panel.scrollIntoView({ block: "nearest" });
});
document.getElementById("togglePayBtn").addEventListener("click", () => {
  const panel = document.getElementById("payPanel");
  panel.classList.toggle("hidden");
  if (!panel.classList.contains("hidden")) panel.scrollIntoView({ block: "nearest" });
});

searchToggleBtn.addEventListener("click", () => {
  const open = adminSearchPanel.classList.toggle("hidden") === false;
  searchToggleBtn.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) document.getElementById("adminSearch").focus();
});

document.getElementById("adminPatternRow").addEventListener("click", (event) => {
  const btn = event.target.closest(".pattern-btn");
  if (!btn) return;
  state.pattern = state.pattern === btn.dataset.pattern ? "" : btn.dataset.pattern;
  document.querySelectorAll("#adminPatternRow .pattern-btn").forEach((node) => {
    node.classList.toggle("is-active", node.dataset.pattern === state.pattern);
  });
  loadList(true);
});

document.getElementById("adminSearch").addEventListener("input", debounce((event) => {
  state.q = event.target.value.trim();
  loadList(true);
}, 180));
document.getElementById("adminStatus").addEventListener("change", (event) => {
  state.status = event.target.value;
  loadList(true);
});
adminMore.addEventListener("click", () => loadList(false));

function handleCardActivate(card) {
  const item = findItem(card.dataset.id);
  if (item) openEditor(item);
}

adminList.addEventListener("click", (event) => {
  const card = event.target.closest(".card");
  if (!card) return;
  handleCardActivate(card);
});
adminList.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const card = event.target.closest(".card");
  if (!card) return;
  event.preventDefault();
  handleCardActivate(card);
});
premiumGrid.addEventListener("click", (event) => {
  const card = event.target.closest(".premium-card");
  if (!card) return;
  handleCardActivate(card);
});
premiumGrid.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const card = event.target.closest(".premium-card");
  if (!card) return;
  event.preventDefault();
  handleCardActivate(card);
});

document.getElementById("editClose").addEventListener("click", closeEditor);
editSheet.addEventListener("click", (event) => {
  if (event.target === editSheet) closeEditor();
});
document.getElementById("editPinToggle").addEventListener("change", (event) => {
  const rank = document.getElementById("editPinRank");
  if (event.target.checked && !rank.value.trim()) rank.value = "1";
  if (!event.target.checked) rank.value = "";
});
document.getElementById("editStatusAvailable").addEventListener("click", () => setEditStatus("available"));
document.getElementById("editStatusSold").addEventListener("click", () => setEditStatus("sold"));

editForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!editing) return;
  const previous = { ...editing };
  const body = currentEditBody();
  if (!body.is_premium && !body.price) {
    showEditMessage("Oddiy username uchun narx kerak.", true);
    return;
  }
  const { res, data } = await api(`/api/admin/usernames/${editing.id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    showEditMessage(uzbekError(res.status, data), true);
    return;
  }
  closeEditor();
  await Promise.all([loadList(true), loadPremiumCards()]);
  showUndoToast(`@${data.username} saqlandi.`, previous);
});

document.getElementById("editDelete").addEventListener("click", async () => {
  if (!editing) return;
  const btn = document.getElementById("editDelete");
  if (!deleteArmed) {
    deleteArmed = true;
    btn.textContent = "Aniq o‘chirasizmi?";
    btn.classList.add("is-armed");
    return;
  }
  const { res, data } = await api(`/api/admin/usernames/${editing.id}`, { method: "DELETE" });
  if (!res.ok) {
    showEditMessage(uzbekError(res.status, data), true);
    resetDeleteButton();
    return;
  }
  closeEditor();
  await Promise.all([loadList(true), loadPremiumCards()]);
});

undoToastBtn.addEventListener("click", async () => {
  if (!undoState) return;
  const previous = undoState;
  hideUndoToast();
  const { res, data } = await api(`/api/admin/usernames/${previous.id}`, {
    method: "PATCH",
    body: JSON.stringify({
      username: previous.username,
      price: previous.price,
      old_price: previous.old_price,
      status: previous.status,
      pin_rank: previous.pin_rank,
      is_premium: previous.is_premium,
    }),
  });
  if (!res.ok) {
    showUndoToast(uzbekError(res.status, data), previous);
    return;
  }
  await Promise.all([loadList(true), loadPremiumCards()]);
});

payAdminList.addEventListener("click", async (event) => {
  if (!event.target.classList.contains("pay-save")) return;
  const card = event.target.closest(".pay-admin-item");
  if (!card) return;
  const status = card.querySelector("[data-status]");
  const { res } = await api(`/api/admin/payments/${card.dataset.id}`, {
    method: "PUT",
    body: JSON.stringify({
      value: card.querySelector('[data-field="value"]').value,
      note: card.querySelector('[data-field="note"]').value,
      enabled: card.querySelector('[data-field="enabled"]').checked,
    }),
  });
  status.classList.remove("hidden");
  status.classList.toggle("error", !res.ok);
  status.textContent = res.ok ? "Saqlandi." : "Saqlab bo‘lmadi. Qiymatni tekshiring.";
});

const addStatus = document.getElementById("addStatus");

function showAddStatus(message, isError) {
  addStatus.textContent = message;
  addStatus.classList.toggle("error", Boolean(isError));
  addStatus.classList.remove("hidden");
}

document.getElementById("addForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const username = String(form.get("username") || "").trim().replace(/^@/, "");
  const pinRank = String(form.get("pin_rank") || "").trim();
  const isPremium = form.get("is_premium") === "on";
  const price = String(form.get("price") || "").trim();
  if (!isPremium && !price) {
    showAddStatus("Oddiy username uchun narx kiriting.", true);
    return;
  }
  const { res, data } = await api("/api/admin/usernames", {
    method: "POST",
    body: JSON.stringify({
      username,
      price,
      old_price: form.get("old_price"),
      pin_rank: pinRank,
      is_premium: isPremium,
    }),
  });
  if (res.ok) {
    event.target.reset();
    showAddStatus(`@${username} qo‘shildi.`, false);
    loadList(true);
    loadPremiumCards();
  } else {
    showAddStatus(uzbekError(res.status, data), true);
  }
});

document.getElementById("bulkForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  bulkPayload = {
    min: form.get("min"),
    max: form.get("max"),
    mode: form.get("mode"),
    amount: form.get("amount"),
  };
  const { res, data } = await api("/api/admin/bulk/preview", {
    method: "POST",
    body: JSON.stringify(bulkPayload),
  });
  if (!res.ok) return alert("Ommaviy yangilash uchun qiymatlarni tekshiring.");
  document.getElementById("bulkPanel").classList.remove("hidden");
  document.getElementById("bulkPreview").classList.remove("hidden");
  document.getElementById("bulkPreviewText").textContent = `${data.count} ta username narxi o‘zgaradi.`;
  const sample = document.getElementById("bulkSample");
  sample.replaceChildren();
  (data.sample || []).forEach((row) => {
    const li = document.createElement("li");
    li.textContent = `@${row.username}: ${row.from} → ${row.to}`;
    sample.append(li);
  });
});

document.getElementById("bulkConfirm").addEventListener("click", async () => {
  if (!bulkPayload) return;
  const { res } = await api("/api/admin/bulk/apply", {
    method: "POST",
    body: JSON.stringify({ ...bulkPayload, confirm: true }),
  });
  if (res.ok) {
    document.getElementById("bulkPreview").classList.add("hidden");
    loadList(true);
  }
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
  document.querySelectorAll(".platform-btn").forEach((node) => {
    const active = node === btn && btn.dataset.platform === "instagram";
    node.classList.toggle("is-active", node.dataset.platform === "instagram");
    node.setAttribute("aria-pressed", node.dataset.platform === "instagram" ? "true" : "false");
  });
  if (btn.dataset.platform === "instagram") closeDrawer();
});

document.getElementById("drawerCats").addEventListener("click", (event) => {
  const btn = event.target.closest(".drawer-cat[data-cat]");
  if (!btn) return;
  const cat = btn.dataset.cat;
  closeDrawer();
  if (cat === "premium") {
    openPremium();
    return;
  }
  closePremium(true);
  state.category = cat;
  state.tab = cat === "3L" ? "3" : "4";
  syncDrawerActive();
  loadList(true);
});

premiumFab.addEventListener("click", openPremium);
document.getElementById("premiumClose").addEventListener("click", () => closePremium());
document.getElementById("premiumCloseAlt").addEventListener("click", () => closePremium());

window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!editSheet.hidden) closeEditor();
  else if (!premiumView.hidden) closePremium();
  else if (document.body.classList.contains("drawer-open")) closeDrawer();
});

window.addEventListener("scroll", () => {
  if (state.loading || state.offset >= state.total) return;
  if (adminApp.classList.contains("hidden")) return;
  if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 240) {
    loadList(false);
  }
}, { passive: true });

async function tryTelegramLogin() {
  const initData = window.Telegram?.WebApp?.initData;
  if (!initData) return false;
  try {
    window.Telegram.WebApp.ready?.();
    const { res } = await api("/api/admin/telegram-login", {
      method: "POST",
      body: JSON.stringify({ initData }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

syncDrawerActive();

const session = await api("/api/admin/session");
if (session.data.authenticated) {
  await enterAdmin();
} else if (await tryTelegramLogin()) {
  const refreshed = await api("/api/admin/session");
  if (refreshed.data.authenticated) {
    await enterAdmin();
  } else if (!session.data.passwordConfigured) {
    showLogin("Admin panel ADMIN_PASSWORD o‘rnatilmaguncha yopiq.");
  } else {
    showLogin();
  }
} else if (!session.data.passwordConfigured) {
  showLogin("Admin panel ADMIN_PASSWORD o‘rnatilmaguncha yopiq.");
} else {
  showLogin();
}
