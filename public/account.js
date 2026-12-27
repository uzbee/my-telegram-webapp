(() => {
  const BOT_URL = "https://t.me/Tahlilbek_bot";
  const SHARE_TEXT = "Raqamli Mahsulot — username do‘koni";
  const DEFAULT_AVATAR = "/assets/icons/header-logo-gold.png";
  const TOKEN_KEY = "igusr_user_session";
  const REF_KEY = "igusr_referral_code";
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
  const avatarPreview = document.getElementById("avatarPreview");
  const avatarLockNote = document.getElementById("avatarLockNote");
  const avatarEditHint = document.getElementById("avatarEditHint");
  const editProfileError = document.getElementById("editProfileError");
  const shareToast = document.getElementById("shareToast");
  const authReferralHint = document.getElementById("authReferralHint");
  const searchPanel = document.getElementById("searchPanel");
  const reelsTab = document.getElementById("reelsTab");
  const gridTab = document.getElementById("gridTab");

  const ERROR_MESSAGES = {
    empty_username: "Username kiriting.",
    username_too_long: "Username 30 belgidan oshmasin.",
    username_invalid_chars: "Username faqat harf, raqam, nuqta va pastki chiziqdan iborat bo‘lsin.",
    exists: "Bu username band. Boshqasini tanlang.",
    bio_too_long: "Bio 160 belgidan oshmasin.",
    avatar_already_edited: "Profil rasmini faqat 1 marta o‘zgartirish mumkin.",
    avatar_locked: "Profil rasmini faqat 1 marta o‘zgartirish mumkin.",
    image_too_large: "Rasm juda katta. Boshqa rasm tanlang.",
    invalid_image: "Faqat JPEG, PNG yoki WEBP rasm tanlang.",
    invalid_password: "Parol kamida 6 belgi bo‘lsin.",
    invalid_input: "Ma’lumotlarni tekshirib qayta saqlang.",
    unauthorized: "Username yoki parol noto‘g‘ri.",
    too_many_attempts: "Juda ko‘p urinish. Biroz kuting.",
    highlights_full: "Faqat 3 ta highlight qo‘yish mumkin.",
  };

  let mode = "login";
  let currentUser = null;
  let sessionToken = "";
  let toastTimer = 0;
  let avatarUploadBusy = false;
  const MAX_IMAGE_CHARS = 180000;
  const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

  function showError(node, message) {
    if (!node) return;
    node.textContent = message || "";
    node.classList.toggle("hidden", !message);
  }

  function messageFor(error, fallback) {
    return ERROR_MESSAGES[error] || fallback;
  }

  function normalizeUsername(value) {
    return String(value || "").trim().replace(/^@+/, "").trim();
  }

  function usernameIssue(value) {
    const username = normalizeUsername(value);
    if (!username) return "empty_username";
    if (username.length > 30) return "username_too_long";
    if (!/^[A-Za-z0-9._]+$/.test(username)) return "username_invalid_chars";
    return null;
  }

  function telegramInitData() {
    return window.Telegram?.WebApp?.initData || "";
  }

  function normalizeReferralCode(value) {
    return String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
  }

  function readReferralFromEnvironment() {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get("ref") || params.get("tgWebAppStartParam") || "";
    const fromTelegram = window.Telegram?.WebApp?.initDataUnsafe?.start_param || "";
    const hashParams = new URLSearchParams(String(window.location.hash || "").replace(/^#/, ""));
    const fromHash = hashParams.get("ref") || hashParams.get("tgWebAppStartParam") || "";
    return normalizeReferralCode(fromQuery || fromTelegram || fromHash);
  }

  function storedReferralCode() {
    try {
      return normalizeReferralCode(localStorage.getItem(REF_KEY) || sessionStorage.getItem(REF_KEY) || "");
    } catch {
      return "";
    }
  }

  function persistReferralCode(code) {
    const normalized = normalizeReferralCode(code);
    if (!normalized) return storedReferralCode();
    try {
      localStorage.setItem(REF_KEY, normalized);
    } catch {
      // Keep going with sessionStorage if localStorage is blocked.
    }
    try {
      sessionStorage.setItem(REF_KEY, normalized);
    } catch {
      // Ignore storage access errors in locked-down WebViews.
    }
    return normalized;
  }

  function clearReferralCode() {
    try {
      localStorage.removeItem(REF_KEY);
    } catch {
      // Ignore storage access errors.
    }
    try {
      sessionStorage.removeItem(REF_KEY);
    } catch {
      // Ignore storage access errors.
    }
  }

  function captureReferralCode() {
    const incoming = readReferralFromEnvironment();
    const code = incoming ? persistReferralCode(incoming) : storedReferralCode();
    const showHint = Boolean(code) && mode === "register";
    authReferralHint?.classList.toggle("hidden", !showHint);
    return code;
  }

  function cloudStorage() {
    return window.Telegram?.WebApp?.CloudStorage || null;
  }

  function withTimeout(promise, ms, fallback) {
    return Promise.race([
      promise,
      new Promise((resolve) => {
        window.setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  }

  function cloudGet(key) {
    const store = cloudStorage();
    if (!store?.getItem) return Promise.resolve("");
    return withTimeout(new Promise((resolve) => {
      try {
        store.getItem(key, (error, value) => resolve(error ? "" : String(value || "")));
      } catch {
        resolve("");
      }
    }), 900, "");
  }

  function cloudSet(key, value) {
    const store = cloudStorage();
    if (!store?.setItem) return Promise.resolve();
    return withTimeout(new Promise((resolve) => {
      try {
        store.setItem(key, value, () => resolve());
      } catch {
        resolve();
      }
    }), 900);
  }

  function cloudRemove(key) {
    const store = cloudStorage();
    if (!store?.removeItem) return Promise.resolve();
    return withTimeout(new Promise((resolve) => {
      try {
        store.removeItem(key, () => resolve());
      } catch {
        resolve();
      }
    }), 900);
  }

  async function readStoredToken() {
    try {
      const local = localStorage.getItem(TOKEN_KEY) || "";
      if (local) return local;
    } catch {
      // Ignore storage access errors in locked-down WebViews.
    }
    return cloudGet(TOKEN_KEY);
  }

  async function persistToken(token) {
    sessionToken = token || "";
    if (!sessionToken) return;
    try {
      localStorage.setItem(TOKEN_KEY, sessionToken);
    } catch {
      // Continue with CloudStorage if localStorage is blocked.
    }
    await cloudSet(TOKEN_KEY, sessionToken);
  }

  async function clearStoredToken() {
    sessionToken = "";
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Ignore storage access errors.
    }
    await cloudRemove(TOKEN_KEY);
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
    captureReferralCode();
  }

  async function api(path, options = {}) {
    const headers = { "content-type": "application/json", ...(options.headers || {}) };
    if (sessionToken && !headers.Authorization) {
      headers.Authorization = `Bearer ${sessionToken}`;
    }
    const initData = telegramInitData();
    if (initData && !headers["X-Telegram-Init-Data"]) {
      headers["X-Telegram-Init-Data"] = initData;
    }
    const res = await fetch(path, {
      credentials: "same-origin",
      ...options,
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (data?.token) await persistToken(data.token);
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

  function applyAvatarPreview(src) {
    const next = src || DEFAULT_AVATAR;
    if (profileAvatar) profileAvatar.src = next;
    if (avatarPreview) avatarPreview.src = next;
  }

  function renderUser(user) {
    currentUser = user;
    if (!user) return;
    if (profileUsername) profileUsername.textContent = user.username;
    if (profileBio) profileBio.textContent = user.bio || "";
    applyAvatarPreview(user.avatar || DEFAULT_AVATAR);
    renderHighlights(user);
    if (editUsernameInput) editUsernameInput.value = user.username;
    if (editBioInput) editBioInput.value = user.bio || "";
    const locked = user.avatarEdited === true;
    if (avatarFileInput) {
      avatarFileInput.disabled = locked;
      if (locked) avatarFileInput.value = "";
    }
    avatarLockNote?.classList.toggle("hidden", !locked);
    avatarEditHint?.classList.toggle("hidden", locked);
  }

  function unlockApp() {
    document.body.classList.remove("auth-locked");
    authGate?.classList.add("hidden");
    authChecking?.classList.add("hidden");
    authCard?.classList.add("hidden");
    window.startStoreIntro?.();
    window.dispatchEvent(new CustomEvent("igusr:session"));
  }

  function lockApp() {
    document.body.classList.add("auth-locked");
    authGate?.classList.remove("hidden");
    authChecking?.classList.add("hidden");
    authCard?.classList.remove("hidden");
    currentUser = null;
  }

  function keepChecking() {
    document.body.classList.add("auth-locked");
    authGate?.classList.remove("hidden");
    authChecking?.classList.remove("hidden");
    authCard?.classList.add("hidden");
  }

  function imageFileIssue(file) {
    if (!file) return "invalid_image";
    if (Number(file.size) > MAX_SOURCE_BYTES) return "image_too_large";
    const type = String(file.type || "").toLowerCase();
    if (type && !type.startsWith("image/")) return "invalid_image";
    return null;
  }

  function loadHtmlImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("decode"));
      };
      img.src = url;
    });
  }

  async function decodeImage(file) {
    if (typeof createImageBitmap === "function") {
      try {
        return await createImageBitmap(file);
      } catch {
        // Telegram WebView and some phone formats need the Image fallback.
      }
    }
    return loadHtmlImage(file);
  }

  function canvasToDataUrl(canvas, quality) {
    const webp = canvas.toDataURL("image/webp", quality);
    if (webp.startsWith("data:image/webp")) return webp;
    const jpeg = canvas.toDataURL("image/jpeg", quality);
    if (jpeg.startsWith("data:image/jpeg") || jpeg.startsWith("data:image/jpg")) return jpeg;
    return canvas.toDataURL("image/png");
  }

  function imageDataLooksValid(value) {
    return typeof value === "string"
      && value.length >= 32
      && value.length <= MAX_IMAGE_CHARS
      && /^data:image\/(jpeg|jpg|png|webp);base64,/.test(value);
  }

  async function compressImage(file, maxSide = 280, quality = 0.72) {
    const source = await decodeImage(file);
    const width = source.width || source.naturalWidth || 0;
    const height = source.height || source.naturalHeight || 0;
    if (!width || !height) {
      source.close?.();
      throw new Error("decode");
    }
    let side = maxSide;
    let nextQuality = quality;
    let dataUrl = "";
    try {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const scale = Math.min(1, side / Math.max(width, height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("decode");
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        dataUrl = canvasToDataUrl(canvas, nextQuality);
        if (imageDataLooksValid(dataUrl)) return dataUrl;
        side = Math.max(96, Math.round(side * 0.75));
        nextQuality = Math.max(0.45, nextQuality - 0.08);
      }
    } finally {
      source.close?.();
    }
    if (dataUrl.length > MAX_IMAGE_CHARS) {
      const error = new Error("too_large");
      error.code = "image_too_large";
      throw error;
    }
    throw new Error("decode");
  }

  async function waitForAvatarIdle() {
    while (avatarUploadBusy) {
      await new Promise((resolve) => window.setTimeout(resolve, 40));
    }
  }

  async function saveAvatarFromFile(file) {
    const issue = imageFileIssue(file);
    if (issue) {
      showError(editProfileError, messageFor(issue));
      return false;
    }
    try {
      const image = await compressImage(file, 256, 0.74);
      applyAvatarPreview(image);
      const avatarRes = await api("/api/auth/avatar", {
        method: "POST",
        body: JSON.stringify({ image }),
      });
      if (!avatarRes.res.ok) {
        applyAvatarPreview(currentUser?.avatar || DEFAULT_AVATAR);
        showError(
          editProfileError,
          messageFor(avatarRes.data.error, "Rasm saqlanmadi. Boshqa rasm tanlang."),
        );
        return false;
      }
      renderUser(avatarRes.data.user);
      return true;
    } catch (error) {
      applyAvatarPreview(currentUser?.avatar || DEFAULT_AVATAR);
      const code = error?.code === "image_too_large" ? "image_too_large" : "invalid_image";
      showError(
        editProfileError,
        messageFor(code, "Rasmni o‘qib bo‘lmadi. JPEG, PNG yoki WEBP tanlang."),
      );
      return false;
    }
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

  async function restoreSession() {
    sessionToken = await readStoredToken();
    const first = await api("/api/auth/session");
    if (first.res.ok && first.data.authenticated && first.data.user) return first.data;
    const initData = telegramInitData();
    if (!initData) return null;
    const restored = await api("/api/auth/session", {
      method: "POST",
      body: JSON.stringify({ initData }),
    });
    if (restored.res.ok && restored.data.authenticated && restored.data.user) return restored.data;
    return null;
  }

  authTabLogin?.addEventListener("click", () => setMode("login"));
  authTabRegister?.addEventListener("click", () => setMode("register"));

  authForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    showError(authError, "");
    const username = normalizeUsername(authUsername.value);
    const password = authPassword.value;
    const issue = usernameIssue(username);
    if (issue) {
      showError(authError, messageFor(issue));
      return;
    }
    if (mode === "register" && (password.length < 6 || password.length > 72)) {
      showError(authError, messageFor("invalid_password"));
      return;
    }
    const path = mode === "register" ? "/api/auth/register" : "/api/auth/login";
    const referralCode = mode === "register" ? captureReferralCode() : "";
    try {
      const { res, data } = await api(path, {
        method: "POST",
        body: JSON.stringify({
          username,
          password,
          initData: telegramInitData(),
          ...(referralCode ? { referralCode } : {}),
        }),
      });
      if (!res.ok) {
        if (res.status === 409) showError(authError, messageFor("exists"));
        else if (res.status === 429) showError(authError, messageFor("too_many_attempts"));
        else if (data.error) showError(authError, messageFor(data.error, "Username yoki parol noto‘g‘ri."));
        else showError(authError, "Username yoki parol noto‘g‘ri.");
        return;
      }
      if (data.token) await persistToken(data.token);
      if (mode === "register") clearReferralCode();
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
    const username = normalizeUsername(editUsernameInput.value);
    const bio = editBioInput.value;
    const issue = usernameIssue(username);
    if (issue) {
      showError(editProfileError, messageFor(issue));
      return;
    }
    if (bio.length > 160) {
      showError(editProfileError, messageFor("bio_too_long"));
      return;
    }
    try {
      const pendingAvatar = avatarFileInput?.files?.[0] || null;
      await waitForAvatarIdle();
      const { res, data } = await api("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({ username, bio }),
      });
      if (!res.ok) {
        showError(editProfileError, messageFor(data.error, "Ma’lumotlarni tekshirib qayta saqlang."));
        return;
      }
      renderUser(data.user);
      if (pendingAvatar && currentUser && !currentUser.avatarEdited) {
        avatarUploadBusy = true;
        try {
          const saved = await saveAvatarFromFile(pendingAvatar);
          if (!saved) return;
        } finally {
          avatarUploadBusy = false;
        }
      }
      closeEditSheet();
    } catch {
      showError(editProfileError, "Saqlashda xatolik yuz berdi.");
    }
  });

  avatarFileInput?.addEventListener("change", async () => {
    const file = avatarFileInput.files?.[0];
    showError(editProfileError, "");
    if (!file || !currentUser || currentUser.avatarEdited) return;
    if (avatarUploadBusy) return;
    avatarUploadBusy = true;
    try {
      await saveAvatarFromFile(file);
    } finally {
      avatarUploadBusy = false;
      if (avatarFileInput && !currentUser?.avatarEdited) avatarFileInput.value = "";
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
    const issue = imageFileIssue(file);
    if (issue) {
      showShareToast(messageFor(issue, "Highlight uchun JPEG, PNG yoki WEBP tanlang."));
      return;
    }
    try {
      const image = await compressImage(file, 220, 0.7);
      const { res, data } = await api("/api/auth/highlights", {
        method: "POST",
        body: JSON.stringify({ image }),
      });
      if (!res.ok) {
        showShareToast(messageFor(data.error, "Highlight saqlanmadi."));
        return;
      }
      renderUser(data.user);
    } catch (error) {
      const code = error?.code === "image_too_large" ? "image_too_large" : "invalid_image";
      showShareToast(messageFor(code, "Highlight saqlanmadi."));
    }
  });

  async function logout() {
    try {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
    } catch {
      // Still clear local credentials if the network request fails.
    }
    await clearStoredToken();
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
    captureReferralCode();
    setMode("login");
    keepChecking();
    try {
      const restored = await restoreSession();
      if (restored?.user) {
        if (restored.token) await persistToken(restored.token);
        renderUser(restored.user);
        await refreshPosts();
        unlockApp();
        return;
      }
    } catch {
      // Stay on the login gate after the silent check finishes.
    }
    lockApp();
  }

  boot();
})();
