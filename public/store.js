const PAGE_SIZE = 48;
const tg = window.Telegram?.WebApp;

const state = {
  q: "",
  min: "",
  max: "",
  delivery: "",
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
const minPrice = document.getElementById("minPrice");
const maxPrice = document.getElementById("maxPrice");
const sortSelect = document.getElementById("sortSelect");
const themeToggle = document.getElementById("themeToggle");

function applyTelegram() {
  if (!tg) return;
  tg.ready();
  tg.expand();
  const scheme = tg.colorScheme;
  if (scheme === "dark" || scheme === "light") {
    setTheme(scheme, false);
  }
  const bg = tg.themeParams?.bg_color;
  if (bg) document.documentElement.style.setProperty("--tg-bg", bg);
}

function currentTheme() {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

function setTheme(theme, persist = true) {
  document.documentElement.setAttribute("data-theme", theme);
  themeToggle.textContent = theme === "dark" ? "Qorong‘i" : "Yorug‘";
  document.querySelector('meta[name="theme-color"]').setAttribute("content", theme === "dark" ? "#1e2329" : "#efe8dc");
  if (persist) localStorage.setItem("theme", theme);
}

function initTheme() {
  const saved = localStorage.getItem("theme");
  if (saved === "dark" || saved === "light") setTheme(saved, false);
  else if (window.matchMedia("(prefers-color-scheme: dark)").matches) setTheme("dark", false);
  else setTheme("light", false);
}

function formatCount(n) {
  return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ta username`;
}

function contactUrl(item) {
  const price = item.price_display || `$${item.price}`;
  const text = `Salom! @${item.username} (${price}) username haqida ma'lumot olmoqchi edim.`;
  return `https://t.me/cabror?text=${encodeURIComponent(text)}`;
}

function openContact(url) {
  if (tg?.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, "_blank", "noopener");
}

function cardHtml(item) {
  const old = item.old_price_display
    ? `<span class="old-price">${escapeHtml(item.old_price_display)}</span>`
    : "";
  return `<article class="card">
    <div class="logo-wrap"><img src="/instagram.svg" alt="Instagram" width="52" height="52" /></div>
    <h2 class="username">@${escapeHtml(item.username)}</h2>
    <div class="price-row"><span class="price">${escapeHtml(item.price_display)}</span>${old}</div>
    <span class="badge">${escapeHtml(item.delivery)}</span>
    <a class="contact" href="${contactUrl(item)}" target="_blank" rel="noopener">Sotuvchi bilan bog‘lanish</a>
  </article>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function queryString(offset) {
  const params = new URLSearchParams({
    q: state.q,
    min: state.min,
    max: state.max,
    delivery: state.delivery,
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
    bindContactButtons();
  } catch {
    countEl.textContent = "Yuklashda xatolik yuz berdi";
  } finally {
    state.loading = false;
  }
}

function bindContactButtons() {
  grid.querySelectorAll(".contact").forEach((link) => {
    if (link.dataset.bound) return;
    link.dataset.bound = "1";
    link.addEventListener("click", (event) => {
      if (tg?.openTelegramLink) {
        event.preventDefault();
        openContact(link.href);
      }
    });
  });
}

function debounce(fn, wait) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

document.getElementById("priceChips").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  document.querySelectorAll("#priceChips .chip").forEach((chip) => chip.classList.remove("active"));
  button.classList.add("active");
  state.min = button.dataset.min;
  state.max = button.dataset.max;
  minPrice.value = state.min;
  maxPrice.value = state.max;
  load({ reset: true });
});

document.getElementById("deliveryChips").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  document.querySelectorAll("#deliveryChips .chip").forEach((chip) => chip.classList.remove("active"));
  button.classList.add("active");
  state.delivery = button.dataset.delivery;
  load({ reset: true });
});

const reload = debounce(() => load({ reset: true }), 180);
searchInput.addEventListener("input", () => {
  state.q = searchInput.value.trim();
  reload();
});
minPrice.addEventListener("input", () => {
  state.min = minPrice.value;
  document.querySelectorAll("#priceChips .chip").forEach((chip) => chip.classList.remove("active"));
  reload();
});
maxPrice.addEventListener("input", () => {
  state.max = maxPrice.value;
  document.querySelectorAll("#priceChips .chip").forEach((chip) => chip.classList.remove("active"));
  reload();
});
sortSelect.addEventListener("change", () => {
  state.sort = sortSelect.value;
  load({ reset: true });
});
loadMoreBtn.addEventListener("click", () => load({ reset: false }));
themeToggle.addEventListener("click", () => setTheme(currentTheme() === "dark" ? "light" : "dark"));

window.addEventListener("scroll", () => {
  if (state.loading || state.offset >= state.total) return;
  if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 240) {
    load({ reset: false });
  }
});

initTheme();
applyTelegram();
load({ reset: true });
