const PAGE_SIZE = 48;
const tg = window.Telegram?.WebApp;

const state = {
  q: "",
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
const sortSelect = document.getElementById("sortSelect");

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

function contactUrl(item) {
  const text = `Salom! @${item.username} username haqida ma'lumot olmoqchi edim.`;
  return `https://t.me/cabror?text=${encodeURIComponent(text)}`;
}

function openContact(url) {
  if (tg?.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, "_blank", "noopener");
}

function cardHtml(item) {
  return `<article class="card">
    <div class="logo-wrap"><img src="/instagram.svg" alt="Instagram" width="52" height="52" /></div>
    <h2 class="username">@${escapeHtml(item.username)}</h2>
    <span class="badge">${escapeHtml(item.delivery)}</span>
    <a class="contact" href="${contactUrl(item)}" target="_blank" rel="noopener">
      <span class="contact-full">Sotuvchi bilan bog‘lanish</span>
      <span class="contact-short">Aloqa</span>
    </a>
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

applyTelegram();
load({ reset: true });
