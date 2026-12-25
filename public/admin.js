const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
  tg.setHeaderColor?.("#0b0b0d");
  tg.setBackgroundColor?.("#0b0b0d");
}

const loginCard = document.getElementById("loginCard");
const adminApp = document.getElementById("adminApp");
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const logoutBtn = document.getElementById("logoutBtn");
const adminList = document.getElementById("adminList");
const adminMore = document.getElementById("adminMore");
const adminCount = document.getElementById("adminCount");
const adminPinCount = document.getElementById("adminPinCount");
const payAdminList = document.getElementById("payAdminList");
const editSheet = document.getElementById("editSheet");
const editForm = document.getElementById("editForm");
const undoToast = document.getElementById("undoToast");
const undoToastText = document.getElementById("undoToastText");
const undoToastBtn = document.getElementById("undoToastBtn");

const state = {
  q: "",
  status: "",
  tab: "all",
  pattern: "",
  offset: 0,
  total: 0,
  pinnedTotal: 0,
  items: [],
};
let bulkPayload = null;
let editing = null;
let undoState = null;
let undoTimer = 0;
let deleteArmed = false;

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
  closeEditor();
  if (message) {
    loginError.textContent = message;
    loginError.classList.remove("hidden");
  }
}

function showAdmin() {
  loginCard.classList.add("hidden");
  adminApp.classList.remove("hidden");
  logoutBtn.classList.remove("hidden");
  loginError.classList.add("hidden");
}

function formatCount(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function priceLabel(item) {
  if (!item?.price) return "Kelishuv";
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

function makeBadge(text, className) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

function renderCard(item) {
  const card = document.createElement("article");
  card.className = `admin-card${item.is_premium ? " is-premium" : ""}${item.status === "sold" ? " is-sold" : ""}`;
  card.dataset.id = String(item.id);
  card.tabIndex = 0;
  card.setAttribute("role", "button");

  const rim = document.createElement("span");
  rim.className = "admin-card-rim";
  const face = document.createElement("span");
  face.className = "admin-card-face";

  const name = document.createElement("h2");
  name.className = "admin-card-name";
  name.textContent = `@${item.username}`;

  const price = document.createElement("p");
  price.className = "admin-card-price";
  price.textContent = priceLabel(item);

  const badges = document.createElement("div");
  badges.className = "admin-card-badges";
  if (item.is_premium) badges.append(makeBadge("Premium", "admin-chip premium-chip"));
  if (Number(item.pin_rank) > 0) badges.append(makeBadge(`1-qator #${item.pin_rank}`, "admin-chip pin-chip"));
  badges.append(makeBadge(item.status === "sold" ? "Sotilgan" : "Sotuvda", "admin-chip"));

  face.append(name, price, badges);
  rim.append(face);
  card.append(rim);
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
    limit: "40",
    offset: String(state.offset),
  });
  if (state.tab === "3" || state.tab === "4") params.set("len", state.tab);
  if (state.tab === "premium") params.set("premium", "1");
  if (state.pattern) params.set("pattern", state.pattern);
  return params;
}

async function loadList(reset) {
  if (reset) {
    state.offset = 0;
    state.items = [];
    adminList.replaceChildren();
  }
  const { res, data } = await api(`/api/admin/usernames?${listParams()}`);
  if (res.status === 401) return showLogin();
  state.total = data.total;
  state.pinnedTotal = Number(data.pinned_total ?? 0);
  const items = Array.isArray(data.items) ? data.items : [];
  state.items.push(...items);
  items.forEach((item) => adminList.append(renderCard(item)));
  state.offset += items.length;
  adminCount.textContent = `${formatCount(state.total)} ta yozuv`;
  adminPinCount.textContent = `Pinlanganlar: ${formatCount(state.pinnedTotal)}`;
  adminMore.classList.toggle("hidden", state.offset >= state.total);
}

async function loadPayments() {
  const { res, data } = await api("/api/admin/payments");
  if (res.status === 401) return showLogin();
  payAdminList.replaceChildren(...(data.items || []).map(payCard));
}

async function enterAdmin() {
  showAdmin();
  await Promise.all([loadList(true), loadPayments()]);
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

document.getElementById("adminTabs").addEventListener("click", (event) => {
  const btn = event.target.closest(".admin-tab");
  if (!btn) return;
  state.tab = btn.dataset.tab;
  document.querySelectorAll(".admin-tab").forEach((tab) => {
    const active = tab === btn;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });
  loadList(true);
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

document.getElementById("adminSearch").addEventListener("input", (event) => {
  state.q = event.target.value.trim();
  loadList(true);
});
document.getElementById("adminStatus").addEventListener("change", (event) => {
  state.status = event.target.value;
  loadList(true);
});
adminMore.addEventListener("click", () => loadList(false));

adminList.addEventListener("click", (event) => {
  const card = event.target.closest(".admin-card");
  if (!card) return;
  const item = state.items.find((row) => String(row.id) === card.dataset.id);
  if (item) openEditor(item);
});
adminList.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const card = event.target.closest(".admin-card");
  if (!card) return;
  event.preventDefault();
  const item = state.items.find((row) => String(row.id) === card.dataset.id);
  if (item) openEditor(item);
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
  await loadList(true);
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
  await loadList(true);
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
  await loadList(true);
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

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !editSheet.hidden) closeEditor();
});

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
