(() => {
  const BOT_URL = "https://t.me/Tahlilbek_bot";
  const SHARE_TEXT = "Raqamli Mahsulot — username do‘koni";
  const DEFAULT_AVATAR = "/assets/icons/header-logo-gold.png";
  const authGate = document.getElementById("authGate");
  const authCard = document.getElementById("authCard");
  const authChecking = document.getElementById("authChecking");
  const authForm = document.getElementById("authForm");
  const authUsername = document.getElementById("authUsername");
  const authPassword = document.getElementById("authPassword");
  const authSubmit = document.getElementById("authSubmit");
  const authError = document.getElementById("authError");
  const authTabLogin = document.getElementById("authTabLogin");
  const authTabRegister = document.getElementById("authTabRegister");
  const authTitle = document.getElementById("authTitle");
  const profileUsername = document.getElementById("profileUsername");
  const profileAvatar = document.getElementById("profileAvatar");
  const profileBio = document.getElementById("profileBio");
  const statPosts = document.getElementById("statPosts");
  const highlightsRow = document.getElementById("highlightsRow");
  const highlightAddBtn = document.getElementById("highlightAddBtn");
  const highlightFileInput = document.getElementById("highlightFileInput");
  const editSheet = document.getElementById("editProfileSheet");
  const editForm = document.getElementById("editProfileForm");
  const editUsernameInput = document.getElementById("editUsernameInput");
  const editBioInput = document.getElementById("editBioInput");
  const avatarFileInput = document.getElementById("avatarFileInput");
  const avatarLockNote = document.getElementById("avatarLockNote");
  const editProfileError = document.getElementById("editProfileError");
  const shareToast = document.getElementById("shareToast");
  const searchPanel = document.getElementById("searchPanel");
  const reelsTab = document.getElementById("reelsTab");
  const gridTab = document.getElementById("gridTab");

  let mode = "login";
  let currentUser = null;
  let toastTimer = 0;

  function showError(node, message) {
    if (!node) return;
    node.textContent = message || "";
    node.classList.toggle("hidden", !message);
  }

  function setMode(next) {
    mode = next;
    const register = mode === "register";
    authTabLogin?.classList.toggle("is-active", !register);
    authTabRegister?.classList.toggle("is-active", register);
    authTabLogin?.setAttribute("aria-selected", register ? "false" : "true");
    authTabRegister?.setAttribute("aria-selected", register ? "true" : "false");
    if (authTitle) authTitle.textContent = register ? "Ro‘yxatdan o‘tish" : "Hisobga kirish";
    if (authSubmit) authSubmit.textContent = register ? "Hisob yaratish" : "Kirish";
    if (authPassword) authPassword.autocomplete = register ? "new-password" : "current-password";
    showError(authError, "");
  }

  async function api(path, options = {}) {
    const res = await fetch(path, {
      credentials: "same-origin",
      headers: { "content-type": "application/json", ...(options.headers || {}) },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  function formatPosts(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }

  async function refreshPosts() {
    try {
      const { res, data } = await api("/api/shop/stats");
      if (res.ok && statPosts) statPosts.textContent = formatPosts(Number(data.posts || 0));
    } catch {
      // Keep the last known count if stats are unavailable.
    }
  }

  function renderHighlights(user) {
    if (!highlightsRow || !highlightAddBtn) return;
    highlightsRow.querySelectorAll(".highlight-saved").forEach((node) => node.remove());
    const items = Array.isArray(user?.highlights) ? user.highlights : [];
    items.forEach((item, index) => {
      const wrap = document.createElement("div");
      wrap.className = "highlight-item highlight-saved";
      wrap.innerHTML = `<span class="highlight-circle"><img alt="" src="${item.image}" /></span><span class="highlight-label">${index + 1}</span>`;
      highlightsRow.appendChild(wrap);
    });
    const full = items.length >= 3;
    highlightAddBtn.classList.toggle("hidden", full);
    highlightAddBtn.disabled = full;
  }

  function renderUser(user) {
    currentUser = user;
    if (!user) return;
    if (profileUsername) profileUsername.textContent = user.username;
    if (profileBio) profileBio.textContent = user.bio || "";
    if (profileAvatar) profileAvatar.src = user.avatar || DEFAULT_AVATAR;
    renderHighlights(user);
    if (editUsernameInput) editUsernameInput.value = user.username;
    if (editBioInput) editBioInput.value = user.bio || "";
    const locked = user.avatarEdited === true;
    if (avatarFileInput) {
      avatarFileInput.disabled = locked;
      avatarFileInput.value = "";
    }
    avatarLockNote?.classList.toggle("hidden", !locked);
  }

  function unlockApp() {
    document.body.classList.remove("auth-locked");
    authGate?.classList.add("hidden");
    authChecking?.classList.add("hidden");
    authCard?.classList.add("hidden");
    window.startStoreIntro?.();
  }

  function lockApp() {
    document.body.classList.add("auth-locked");
    authGate?.classList.remove("hidden");
    authChecking?.classList.add("hidden");
    authCard?.classList.remove("hidden");
    currentUser = null;
  }

  async function compressImage(file, maxSide = 280, quality = 0.72) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL("image/webp", quality);
    if (webp.startsWith("data:image/webp")) return webp;
    return canvas.toDataURL("image/jpeg", quality);
  }

  function showShareToast(message) {
    if (!shareToast) return;
    shareToast.textContent = message;
    shareToast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => shareToast.classList.add("hidden"), 1600);
  }

  async function shareProfile() {
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(BOT_URL)}&text=${encodeURIComponent(SHARE_TEXT)}`;
    const tg = window.Telegram?.WebApp;
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(shareUrl);
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: "Raqamli Mahsulot", text: SHARE_TEXT, url: BOT_URL });
        return;
      } catch {
        // Fall through to copying the bot link.
      }
    }
    try {
      await navigator.clipboard.writeText(BOT_URL);
    } catch {
      // Clipboard may be blocked; still confirm the address.
    }
    showShareToast("Bot manzili nusxa olindi ✓");
  }

  function openEditSheet() {
    if (!currentUser || !editSheet) return;
    renderUser(currentUser);
    showError(editProfileError, "");
    editSheet.hidden = false;
    document.body.classList.add("modal-open");
  }

  function closeEditSheet() {
    if (!editSheet) return;
    editSheet.hidden = true;
    document.body.classList.remove("modal-open");
  }

  function toggleSearchPanel(forceOpen) {
    if (!searchPanel || !reelsTab) return;
    const open = forceOpen ?? searchPanel.classList.contains("hidden");
    searchPanel.classList.toggle("hidden", !open);
    reelsTab.classList.toggle("is-active", open);
    reelsTab.setAttribute("aria-expanded", open ? "true" : "false");
    gridTab?.classList.toggle("is-active", !open);
    gridTab?.setAttribute("aria-pressed", open ? "false" : "true");
  }

  authTabLogin?.addEventListener("click", () => setMode("login"));
  authTabRegister?.addEventListener("click", () => setMode("register"));

  authForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    showError(authError, "");
    const username = authUsername.value.trim();
    const password = authPassword.value;
    const path = mode === "register" ? "/api/auth/register" : "/api/auth/login";
    try {
      const { res, data } = await api(path, {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        if (res.status === 409) showError(authError, "Bu username band. Boshqasini tanlang.");
        else if (res.status === 429) showError(authError, "Juda ko‘p urinish. Biroz kuting.");
        else if (res.status === 400) showError(authError, "Username 3–24 belgi, parol kamida 6 belgi bo‘lsin.");
        else showError(authError, "Username yoki parol noto‘g‘ri.");
        return;
      }
      renderUser(data.user);
      await refreshPosts();
      unlockApp();
    } catch {
      showError(authError, "Kirishda xatolik yuz berdi. Qayta urinib ko‘ring.");
    }
  });

  document.getElementById("editProfileBtn")?.addEventListener("click", openEditSheet);
  document.getElementById("profileHandle")?.addEventListener("click", openEditSheet);
  document.getElementById("editProfileClose")?.addEventListener("click", closeEditSheet);
  editSheet?.addEventListener("click", (event) => {
    if (event.target === editSheet) closeEditSheet();
  });
  document.getElementById("shareProfileBtn")?.addEventListener("click", shareProfile);

  editForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    showError(editProfileError, "");
    try {
      const { res, data } = await api("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({
          username: editUsernameInput.value.trim(),
          bio: editBioInput.value,
        }),
      });
      if (!res.ok) {
        showError(editProfileError, res.status === 409 ? "Bu username band." : "Ma’lumotlarni tekshirib qayta saqlang.");
        return;
      }
      renderUser(data.user);
      const file = avatarFileInput?.files?.[0];
      if (file && currentUser && !currentUser.avatarEdited) {
        const image = await compressImage(file, 256, 0.74);
        const avatarRes = await api("/api/auth/avatar", {
          method: "POST",
          body: JSON.stringify({ image }),
        });
        if (!avatarRes.res.ok) {
          showError(editProfileError, avatarRes.res.status === 409
            ? "Profil rasmini faqat 1 marta o‘zgartirish mumkin."
            : "Rasm saqlanmadi. Boshqa rasm tanlang.");
          return;
        }
        renderUser(avatarRes.data.user);
      }
      closeEditSheet();
    } catch {
      showError(editProfileError, "Saqlashda xatolik yuz berdi.");
    }
  });

  highlightAddBtn?.addEventListener("click", () => {
    if ((currentUser?.highlights || []).length >= 3) return;
    highlightFileInput?.click();
  });

  highlightFileInput?.addEventListener("change", async () => {
    const file = highlightFileInput.files?.[0];
    highlightFileInput.value = "";
    if (!file) return;
    try {
      const image = await compressImage(file, 220, 0.7);
      const { res, data } = await api("/api/auth/highlights", {
        method: "POST",
        body: JSON.stringify({ image }),
      });
      if (!res.ok) {
        showShareToast(res.status === 409 ? "Faqat 3 ta highlight qo‘yish mumkin." : "Highlight saqlanmadi.");
        return;
      }
      renderUser(data.user);
    } catch {
      showShareToast("Highlight saqlanmadi.");
    }
  });

  async function logout() {
    await api("/api/auth/logout", { method: "POST", body: "{}" });
    closeEditSheet();
    lockApp();
    setMode("login");
    if (authPassword) authPassword.value = "";
  }

  document.getElementById("editLogoutBtn")?.addEventListener("click", logout);
  document.getElementById("accountLogoutBtn")?.addEventListener("click", logout);

  reelsTab?.addEventListener("click", () => toggleSearchPanel());
  gridTab?.addEventListener("click", () => toggleSearchPanel(false));

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && editSheet && !editSheet.hidden) closeEditSheet();
  });

  async function boot() {
    setMode("login");
    try {
      const { res, data } = await api("/api/auth/session");
      if (res.ok && data.authenticated && data.user) {
        renderUser(data.user);
        await refreshPosts();
        unlockApp();
        return;
      }
    } catch {
      // Stay on the login gate.
    }
    lockApp();
  }

  boot();
})();
