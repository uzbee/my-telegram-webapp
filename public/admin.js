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
const payAdminList = document.getElementById("payAdminList");

const state = { q: "", status: "", offset: 0, total: 0, items: [] };
let bulkPayload = null;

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

function pinBadge(item) {
  const rank = Number(item.pin_rank);
  if (!Number.isInteger(rank) || rank <= 0) return "";
  return `<span class="pin-badge">1-qator #${rank}</span>`;
}

function itemCard(item) {
  return `<article class="admin-item" data-id="${item.id}">
    <header>
      <h3>@${escapeHtml(item.username)}</h3>
      <div class="admin-badges">
        ${pinBadge(item)}
        <span class="badge">${item.status === "sold" ? "Sotilgan" : "Mavjud"}</span>
      </div>
    </header>
    <div class="admin-fields">
      <label>Narx <input data-field="price" value="${escapeHtml(item.price)}" /></label>
      <label>Eski narx <input data-field="old_price" value="${escapeHtml(item.old_price ?? "")}" /></label>
      <label>Holat
        <select data-field="status">
          <option value="available" ${item.status === "available" ? "selected" : ""}>Mavjud</option>
          <option value="sold" ${item.status === "sold" ? "selected" : ""}>Sotilgan</option>
        </select>
      </label>
      <label>1-qator <input data-field="pin_rank" inputmode="numeric" placeholder="—" value="${escapeHtml(item.pin_rank ?? "")}" /></label>
    </div>
    <div class="admin-actions">
      <button class="contact save-btn" type="button">Saqlash</button>
      <button class="danger delete-btn" type="button">O‘chirish</button>
    </div>
  </article>`;
}

function payCard(item) {
  return `<article class="pay-admin-item" data-id="${escapeHtml(item.id)}">
    <header>
      <img src="${escapeHtml(item.logo)}" alt="" width="28" height="28" />
      <strong>${escapeHtml(item.label)}</strong>
    </header>
    <label>Raqam <input data-field="value" value="${escapeHtml(item.value)}" maxlength="160" /></label>
    <label>Izoh <input data-field="note" value="${escapeHtml(item.note)}" maxlength="240" /></label>
    <label class="pay-enabled"><input data-field="enabled" type="checkbox" ${item.enabled ? "checked" : ""} /> Faol</label>
    <button class="contact pay-save" type="button">Saqlash</button>
    <p class="form-status hidden" data-status></p>
  </article>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function loadList(reset) {
  if (reset) {
    state.offset = 0;
    state.items = [];
    adminList.innerHTML = "";
  }
  const params = new URLSearchParams({
    q: state.q,
    status: state.status,
    sort: "az",
    limit: "40",
    offset: String(state.offset),
  });
  const { res, data } = await api(`/api/admin/usernames?${params}`);
  if (res.status === 401) return showLogin();
  state.total = data.total;
  state.items.push(...data.items);
  adminList.insertAdjacentHTML("beforeend", data.items.map(itemCard).join(""));
  state.offset += data.items.length;
  adminCount.textContent = `${String(state.total).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ta yozuv`;
  adminMore.classList.toggle("hidden", state.offset >= state.total);
}

async function loadPayments() {
  const { res, data } = await api("/api/admin/payments");
  if (res.status === 401) return showLogin();
  payAdminList.innerHTML = (data.items || []).map(payCard).join("");
}

async function enterAdmin() {
  showAdmin();
  await Promise.all([loadList(true), loadPayments()]);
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

document.getElementById("adminSearch").addEventListener("input", (event) => {
  state.q = event.target.value.trim();
  loadList(true);
});
document.getElementById("adminStatus").addEventListener("change", (event) => {
  state.status = event.target.value;
  loadList(true);
});
adminMore.addEventListener("click", () => loadList(false));

adminList.addEventListener("click", async (event) => {
  const card = event.target.closest(".admin-item");
  if (!card) return;
  const id = card.dataset.id;
  if (event.target.classList.contains("save-btn")) {
    const body = {
      price: card.querySelector('[data-field="price"]').value,
      old_price: card.querySelector('[data-field="old_price"]').value,
      status: card.querySelector('[data-field="status"]').value,
      pin_rank: card.querySelector('[data-field="pin_rank"]').value.trim(),
    };
    const { res, data } = await api(`/api/admin/usernames/${id}`, { method: "PATCH", body: JSON.stringify(body) });
    if (res.ok) {
      event.target.textContent = "Saqlangan";
      const header = card.querySelector(".admin-badges");
      if (header) {
        const statusBadge = header.querySelector(".badge");
        header.innerHTML = `${pinBadge(data)}${statusBadge ? statusBadge.outerHTML : ""}`;
      }
    }
    setTimeout(() => { event.target.textContent = "Saqlash"; }, 1200);
  }
  if (event.target.classList.contains("delete-btn")) {
    if (!confirm("Bu username o‘chirilsinmi?")) return;
    const { res } = await api(`/api/admin/usernames/${id}`, { method: "DELETE" });
    if (res.ok) card.remove();
  }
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
  const { res } = await api("/api/admin/usernames", {
    method: "POST",
    body: JSON.stringify({
      username: form.get("username"),
      price: form.get("price"),
      old_price: form.get("old_price"),
      pin_rank: pinRank,
    }),
  });
  if (res.ok) {
    event.target.reset();
    showAddStatus(`@${username} qo‘shildi.`, false);
    loadList(true);
  } else {
    showAddStatus("Qo‘shib bo‘lmadi. Username yoki narxni tekshiring.", true);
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
  const bulkDetails = document.getElementById("bulkForm").closest("details");
  if (bulkDetails) bulkDetails.open = true;
  document.getElementById("bulkPreview").classList.remove("hidden");
  document.getElementById("bulkPreviewText").textContent = `${data.count} ta username narxi o‘zgaradi.`;
  document.getElementById("bulkSample").innerHTML = data.sample
    .map((row) => `<li>@${escapeHtml(row.username)}: ${escapeHtml(row.from)} → ${escapeHtml(row.to)}</li>`)
    .join("");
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
