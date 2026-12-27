(() => {
  const TOKEN_KEY = "igusr_user_session";
  const settingsView = document.getElementById("settingsView");
  const keshbekView = document.getElementById("keshbekView");
  const settingsSearch = document.getElementById("settingsSearch");
  const settingsEmpty = document.getElementById("settingsEmpty");
  const settingsAdminRow = document.getElementById("settingsAdminRow");
  const settingsKeshbekStatus = document.getElementById("settingsKeshbekStatus");
  const settingsCartStatus = document.getElementById("settingsCartStatus");
  const referralToast = document.getElementById("referralToast");
  const keshbekLink = document.getElementById("keshbekLink");
  const keshbekCode = document.getElementById("keshbekCode");
  const keshbekInvited = document.getElementById("keshbekInvited");
  const keshbekAvailable = document.getElementById("keshbekAvailable");
  const keshbekEarned = document.getElementById("keshbekEarned");
  const keshbekProgressLabel = document.getElementById("keshbekProgressLabel");
  const keshbekRemainLabel = document.getElementById("keshbekRemainLabel");
  const keshbekProgressBar = document.getElementById("keshbekProgressBar");
  const keshbekProgressFill = document.getElementById("keshbekProgressFill");
  const keshbekInvitedList = document.getElementById("keshbekInvitedList");
  const keshbekInvitedEmpty = document.getElementById("keshbekInvitedEmpty");

  let referral = null;
  let toastTimer = 0;

  function sessionToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  }

  async function api(path, options = {}) {
    const headers = { "content-type": "application/json", ...(options.headers || {}) };
    const token = sessionToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const initData = window.Telegram?.WebApp?.initData || "";
    if (initData) headers["X-Telegram-Init-Data"] = initData;
    const res = await fetch(path, { credentials: "same-origin", ...options, headers });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  function showToast(message) {
    if (!referralToast) return;
    referralToast.textContent = message;
    referralToast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => referralToast.classList.add("hidden"), 1600);
  }

  function cartCount() {
    try {
      const items = JSON.parse(localStorage.getItem("igusr_cart_v1") || "[]");
      return Array.isArray(items) ? items.length : 0;
    } catch {
      return 0;
    }
  }

  function money(value) {
    return `$${Number(value || 0)}`;
  }

  function referralLink() {
    if (referral?.link) return referral.link;
    if (referral?.code) return `${location.origin}/?ref=${encodeURIComponent(referral.code)}`;
    return location.origin;
  }

  function renderReferral(data) {
    referral = data || referral;
    if (!referral) return;
    const invited = Number(referral.invitedCount || 0);
    const remaining = Number(referral.remaining ?? 20);
    const progress = Number(referral.progress || 0);
    const milestone = Number(referral.milestone || 20);
    if (settingsKeshbekStatus) {
      settingsKeshbekStatus.textContent = referral.availableUsd
        ? `${money(referral.availableUsd)} · ${invited} ta`
        : `${invited} ta`;
    }
    if (keshbekInvited) keshbekInvited.textContent = String(invited);
    if (keshbekAvailable) keshbekAvailable.textContent = money(referral.availableUsd);
    if (keshbekEarned) keshbekEarned.textContent = money(referral.earnedUsd);
    if (keshbekProgressLabel) keshbekProgressLabel.textContent = `${progress} / ${milestone}`;
    if (keshbekRemainLabel) {
      keshbekRemainLabel.textContent = referral.nextRewardLabel
        || `Keyingi $5 chegirmaga ${remaining} ta taklif qoldi`;
    }
    if (keshbekProgressBar) {
      keshbekProgressBar.setAttribute("aria-valuenow", String(progress));
      keshbekProgressBar.setAttribute("aria-valuemax", String(milestone));
    }
    if (keshbekProgressFill) {
      keshbekProgressFill.style.width = `${Math.max(0, Math.min(100, (progress / milestone) * 100))}%`;
    }
    if (keshbekCode) keshbekCode.textContent = referral.code || "--------";
    if (keshbekLink) keshbekLink.value = referralLink();
    const invitedRows = Array.isArray(referral.invited) ? referral.invited : [];
    if (keshbekInvitedList) {
      keshbekInvitedList.innerHTML = invitedRows.map((item) => {
        const when = item.createdAt ? new Date(item.createdAt).toLocaleDateString("uz-UZ") : "";
        return `<li><strong>@${String(item.username || "").replaceAll("<", "")}</strong><span>${when}</span></li>`;
      }).join("");
    }
    keshbekInvitedEmpty?.classList.toggle("hidden", invitedRows.length > 0);
    window.igusrCashback = {
      availableUsd: Number(referral.availableUsd || 0),
      invitedCount: invited,
    };
    window.dispatchEvent(new CustomEvent("igusr:cashback", { detail: window.igusrCashback }));
  }

  async function loadReferral() {
    try {
      const { res, data } = await api("/api/referral");
      if (res.ok) renderReferral(data);
    } catch {
      // Keep the last known cashback state if the request fails.
    }
  }

  function syncAdminRow() {
    const adminBtn = document.getElementById("adminTopBtn");
    const visible = Boolean(adminBtn && !adminBtn.classList.contains("hidden"));
    settingsAdminRow?.classList.toggle("hidden", !visible);
  }

  function syncCartStatus() {
    const count = cartCount();
    if (settingsCartStatus) settingsCartStatus.textContent = count ? `${count} ta` : "";
  }

  function filterSettings(query) {
    const needle = String(query || "").trim().toLowerCase();
    let visibleRows = 0;
    document.querySelectorAll("#settingsBody [data-settings-group]").forEach((group) => {
      let groupVisible = 0;
      group.querySelectorAll("[data-search]").forEach((row) => {
        if (row.id === "settingsAdminRow" && row.classList.contains("hidden") && !needle) {
          row.classList.add("is-filtered");
          return;
        }
        const hay = `${row.dataset.search || ""} ${row.textContent || ""}`.toLowerCase();
        const match = !needle || hay.includes(needle);
        const adminHidden = row.id === "settingsAdminRow" && document.getElementById("adminTopBtn")?.classList.contains("hidden");
        const show = match && !adminHidden;
        row.classList.toggle("is-filtered", !show);
        if (show) {
          groupVisible += 1;
          visibleRows += 1;
        }
      });
      group.classList.toggle("is-empty", groupVisible === 0);
    });
    settingsEmpty?.classList.toggle("hidden", visibleRows !== 0);
  }

  function openSettings() {
    if (!settingsView) return;
    keshbekView.hidden = true;
    keshbekView.setAttribute("aria-hidden", "true");
    settingsView.hidden = false;
    settingsView.setAttribute("aria-hidden", "false");
    document.body.classList.add("settings-open", "modal-open");
    if (settingsSearch) settingsSearch.value = "";
    syncAdminRow();
    syncCartStatus();
    filterSettings("");
    loadReferral();
  }

  function closeSettings() {
    const settingsOpen = Boolean(settingsView && !settingsView.hidden);
    const keshbekOpen = Boolean(keshbekView && !keshbekView.hidden);
    const bodyOpen = document.body.classList.contains("settings-open");
    if (!settingsOpen && !keshbekOpen && !bodyOpen) return;
    if (settingsView) {
      settingsView.hidden = true;
      settingsView.setAttribute("aria-hidden", "true");
    }
    if (keshbekView) {
      keshbekView.hidden = true;
      keshbekView.setAttribute("aria-hidden", "true");
    }
    document.body.classList.remove("settings-open");
    if (!document.body.classList.contains("cart-open") && document.getElementById("flipOverlay")?.hidden !== false) {
      document.body.classList.remove("modal-open");
    }
  }

  function openKeshbek() {
    if (!keshbekView) return;
    settingsView.hidden = true;
    settingsView.setAttribute("aria-hidden", "true");
    keshbekView.hidden = false;
    keshbekView.setAttribute("aria-hidden", "false");
    document.body.classList.add("settings-open", "modal-open");
    loadReferral();
  }

  function closeKeshbek() {
    openSettings();
  }

  async function copyReferral() {
    const link = referralLink();
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      keshbekLink?.select();
    }
    showToast("Havola nusxa olindi ✓");
  }

  async function shareReferral() {
    const link = referralLink();
    const text = "Raqamli Mahsulotga qo‘shiling — referal havola orqali kiring.";
    const tg = window.Telegram?.WebApp;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(shareUrl);
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: "Raqamli Mahsulot", text, url: link });
        return;
      } catch {
        // Fall through to copying the referral link.
      }
    }
    await copyReferral();
  }

  function runAction(action) {
    if (action === "keshbek") {
      openKeshbek();
      return;
    }
    if (action === "profile") {
      closeSettings();
      document.getElementById("editProfileBtn")?.click();
      return;
    }
    if (action === "saved") {
      closeSettings();
      document.getElementById("cartFab")?.click();
      return;
    }
    if (action === "premium") {
      closeSettings();
      document.getElementById("premiumFab")?.click();
      return;
    }
    if (action === "search") {
      closeSettings();
      const reels = document.getElementById("reelsTab");
      if (reels?.getAttribute("aria-expanded") !== "true") reels?.click();
      document.getElementById("searchInput")?.focus();
      return;
    }
    if (action === "catalog3" || action === "catalog4") {
      closeSettings();
      document.querySelector(`.drawer-cat[data-cat="${action === "catalog3" ? "3L" : "4L"}"]`)?.click();
      return;
    }
    if (action === "platforms") {
      closeSettings();
      document.getElementById("menuBtn")?.click();
      return;
    }
    if (action === "logout") {
      closeSettings();
      document.getElementById("accountLogoutBtn")?.click();
    }
  }

  document.getElementById("settingsMenuBtn")?.addEventListener("click", openSettings);
  document.getElementById("settingsBack")?.addEventListener("click", closeSettings);
  document.getElementById("keshbekBack")?.addEventListener("click", closeKeshbek);
  document.getElementById("keshbekCopyBtn")?.addEventListener("click", copyReferral);
  document.getElementById("keshbekShareBtn")?.addEventListener("click", shareReferral);
  settingsSearch?.addEventListener("input", () => filterSettings(settingsSearch.value));

  document.getElementById("settingsBody")?.addEventListener("click", (event) => {
    const row = event.target.closest("[data-settings-action]");
    if (!row || row.tagName === "A") return;
    event.preventDefault();
    runAction(row.dataset.settingsAction);
  });

  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (keshbekView && !keshbekView.hidden) {
      closeKeshbek();
      return;
    }
    if (settingsView && !settingsView.hidden) closeSettings();
  });

  window.igusrSettings = { openSettings, closeSettings, loadReferral };
  window.addEventListener("igusr:session", () => {
    loadReferral();
  });

  let wasLocked = document.body.classList.contains("auth-locked");
  const observer = new MutationObserver(() => {
    const locked = document.body.classList.contains("auth-locked");
    if (locked && !wasLocked) closeSettings();
    else if (!locked && wasLocked) loadReferral();
    wasLocked = locked;
  });
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
})();
