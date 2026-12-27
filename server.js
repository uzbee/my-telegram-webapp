import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import {
  adminPassword,
  adminPasswordConfigured,
  clearLoginFailures,
  clearSessionCookie,
  clientIp,
  createSession,
  destroySession,
  ensureSessionSecret,
  loginAllowed,
  passwordsMatch,
  readCookie,
  recordLoginFailure,
  requireAdmin,
  requireWriteOrigin,
  SESSION_COOKIE,
  sessionIsValid,
  setSessionCookie,
} from "./src/auth.js";
import { dialect, initDb, isPremiumValue, nowIso, premiumFlag, pricedClause, sql, storageInfo } from "./src/db.js";
import { applyBulk, decimalFromUnknown, displayPrice, formatPriceDisplay, isUnpriced, UNPRICED_LABEL } from "./src/money.js";
import { PAYMENT_IDS } from "./src/paymentDefaults.js";
import { listUsernames, parseListParams, pinnedCount, publicItem, serializeUsername } from "./src/query.js";
import { seedPremiumUsernames, seedUsernames } from "./src/seed.js";
import {
  adminTelegramId,
  botToken,
  isAdminButtonMatch,
  isAdminLoginMatch,
  verifyTelegramInitData,
} from "./src/telegramAuth.js";
import {
  accountUsernameIssue,
  accountUsernameOk,
  autoLoginEnabled,
  bioOk,
  clearUserLoginFailures,
  clearUserSessionCookie,
  createUserSession,
  destroyUserSession,
  hashPassword,
  imageDataIssue,
  normalizeImageData,
  isUniqueViolation,
  linkTelegramUser,
  loadHighlights,
  loadUserById,
  loadUserByTelegramId,
  loginAllowedForUsers,
  nextUserId,
  normalizeAccountUsername,
  passwordMatches,
  passwordOk,
  publicUser,
  readBearerToken,
  readRequestInitData,
  recordUserLoginFailure,
  requireUser,
  resolveUserSession,
  setTelegramAutoLogin,
  setUserSessionCookie,
  userIdFromSession,
  DEFAULT_BIO,
  USER_SESSION_COOKIE,
} from "./src/userAuth.js";
import {
  assignReferralCode,
  attachReferral,
  publicReferralLink,
  redeemCashback,
  referralState,
} from "./src/referral.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "280kb" }));

let ready = false;
let seedInfo = { total: 0, source: 0 };

function usernameOk(value) {
  return typeof value === "string" && /^[A-Za-z0-9._]{1,30}$/.test(value);
}

function deliveryOk(value) {
  return value === "Instant" || value === "Manual";
}

function statusOk(value) {
  return value === "available" || value === "sold";
}

function parsePinRank(value) {
  if (value === undefined) return { ok: true, omit: true };
  if (value === null || value === "") return { ok: true, value: null };
  const rank = Number(value);
  if (!Number.isInteger(rank) || rank < 0 || rank > 9999) return { ok: false };
  return { ok: true, value: rank <= 0 ? null : rank };
}

function parsePremium(value) {
  if (value === undefined) return { ok: true, omit: true };
  if (value === true || value === 1 || value === "1" || value === "true") return { ok: true, value: true };
  if (value === false || value === 0 || value === "0" || value === "false" || value === "") {
    return { ok: true, value: false };
  }
  return { ok: false };
}

function parsePriceInput(value, { allowEmpty }) {
  if (value === undefined) return { ok: true, omit: true };
  if (value === null || value === "") {
    return allowEmpty ? { ok: true, value: null } : { ok: false };
  }
  const price = decimalFromUnknown(value);
  return price ? { ok: true, value: price } : { ok: false };
}

function paymentEnabled(value) {
  if (value === true || value === 1 || value === "1") return 1;
  if (value === false || value === 0 || value === "0") return 0;
  return null;
}

function publicPayment(row) {
  return {
    id: row.id,
    label: row.label,
    kind: row.kind,
    value: row.value,
    note: row.note,
    logo: row.logo,
    enabled: Number(row.enabled) === 1,
    sort_order: Number(row.sort_order),
  };
}

async function nextId() {
  const row = (await sql("select coalesce(max(id), 0) as max_id from usernames"))[0];
  return Number(row?.max_id ?? 0) + 1;
}

async function getById(id) {
  const rows = await sql(
    `select id, username, username_key, price, price_display, old_price, old_price_display, delivery, status, pin_rank, is_premium
     from usernames where id = ?`,
    [id],
  );
  return rows[0] ?? null;
}

app.get("/api/health", async (_req, res) => {
  if (!ready) {
    return res.status(503).json({ ok: false, status: "starting" });
  }
  const total = Number((await sql("select count(*) as count from usernames"))[0]?.count ?? 0);
  res.status(200).json({
    ok: true,
    status: "ok",
    total,
    storage: storageInfo().engine,
  });
});

app.get("/api/shop/stats", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const posts = Number((await sql("select count(*) as count from usernames"))[0]?.count ?? 0);
  res.json({ posts });
});

async function sessionUserPayload(user, token) {
  await assignReferralCode(user.id);
  const fresh = await loadUserById(user.id);
  const highlights = await loadHighlights(user.id);
  const payload = { authenticated: true, user: publicUser(fresh || user, highlights) };
  if (token) payload.token = token;
  return payload;
}

function verifiedTelegramUser(initData) {
  const token = botToken();
  if (!token || typeof initData !== "string" || initData.trim() === "") return null;
  const verified = verifyTelegramInitData(initData, token);
  if (!verified.ok || verified.user?.id == null) return null;
  return verified.user;
}

async function attachTelegramIdentity(userId, initData) {
  const telegramUser = verifiedTelegramUser(initData);
  if (!telegramUser) return;
  try {
    await linkTelegramUser(userId, telegramUser.id);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    await linkTelegramUser(userId, telegramUser.id);
  }
}

async function restoreSessionFromTelegram(req, res) {
  const telegramUser = verifiedTelegramUser(readRequestInitData(req));
  if (!telegramUser) return null;
  const user = await loadUserByTelegramId(telegramUser.id);
  if (!user || !autoLoginEnabled(user.telegram_auto_login)) return null;
  const session = await createUserSession(Number(user.id));
  setUserSessionCookie(req, res, session.token, session.expiresAt);
  return { user, token: session.token };
}

async function sendSessionState(req, res, { allowTelegramRestore }) {
  res.setHeader("Cache-Control", "no-store");
  const resolved = await resolveUserSession(req, res);
  if (resolved.user) {
    return res.json(await sessionUserPayload(resolved.user, resolved.token));
  }
  if (allowTelegramRestore) {
    const restored = await restoreSessionFromTelegram(req, res);
    if (restored) {
      return res.json(await sessionUserPayload(restored.user, restored.token));
    }
  }
  return res.json({ authenticated: false, user: null });
}

app.get("/api/auth/session", async (req, res) => {
  await sendSessionState(req, res, { allowTelegramRestore: true });
});

app.post("/api/auth/session", requireWriteOrigin, async (req, res) => {
  await sendSessionState(req, res, { allowTelegramRestore: true });
});

app.post("/api/auth/register", requireWriteOrigin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const ip = clientIp(req);
  if (!(await loginAllowedForUsers(ip))) {
    return res.status(429).json({ error: "too_many_attempts" });
  }
  const username = normalizeAccountUsername(String(req.body?.username ?? ""));
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const referralCode = typeof req.body?.referralCode === "string" ? req.body.referralCode : "";
  const usernameIssue = accountUsernameIssue(username);
  if (usernameIssue) return res.status(400).json({ error: usernameIssue });
  if (!passwordOk(password)) return res.status(400).json({ error: "invalid_password" });
  const existing = await sql("select id from users where username_key = ?", [username.toLowerCase()]);
  if (existing.length) return res.status(409).json({ error: "exists" });
  const hashed = await hashPassword(password);
  const stamp = nowIso();
  let userId;
  try {
    if (dialect === "postgres") {
      const inserted = await sql(
        `insert into users (username, username_key, password_hash, password_salt, bio, avatar_edited, telegram_auto_login, cashback_redeemed, created_at, updated_at)
         values (?, ?, ?, ?, ?, false, true, 0, ?, ?)
         returning id`,
        [username, username.toLowerCase(), hashed.hash, hashed.salt, DEFAULT_BIO, stamp, stamp],
      );
      userId = Number(inserted[0].id);
    } else {
      userId = await nextUserId();
      await sql(
        `insert into users (id, username, username_key, password_hash, password_salt, bio, avatar_edited, telegram_auto_login, cashback_redeemed, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, 0, 1, 0, ?, ?)`,
        [userId, username, username.toLowerCase(), hashed.hash, hashed.salt, DEFAULT_BIO, stamp, stamp],
      );
    }
  } catch (error) {
    if (isUniqueViolation(error)) return res.status(409).json({ error: "exists" });
    throw error;
  }
  await assignReferralCode(userId);
  await attachTelegramIdentity(userId, readRequestInitData(req));
  if (referralCode) await attachReferral(userId, referralCode);
  await clearUserLoginFailures(ip);
  const session = await createUserSession(userId);
  setUserSessionCookie(req, res, session.token, session.expiresAt);
  const user = await loadUserById(userId);
  res.status(201).json(await sessionUserPayload(user, session.token));
});

app.post("/api/auth/login", requireWriteOrigin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const ip = clientIp(req);
  if (!(await loginAllowedForUsers(ip))) {
    return res.status(429).json({ error: "too_many_attempts" });
  }
  const username = normalizeAccountUsername(String(req.body?.username ?? ""));
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const dummy = { salt: "00".repeat(16), hash: "00".repeat(64) };
  const rows = accountUsernameOk(username)
    ? await sql(
      "select id, username, username_key, password_hash, password_salt, bio, avatar_data, avatar_edited, telegram_user_id, telegram_auto_login from users where username_key = ?",
      [username.toLowerCase()],
    )
    : [];
  const row = rows[0];
  const matched = await passwordMatches(password, row?.password_salt || dummy.salt, row?.password_hash || dummy.hash);
  if (!row || !matched || !passwordOk(password)) {
    await recordUserLoginFailure(ip);
    return res.status(401).json({ error: "unauthorized" });
  }
  await attachTelegramIdentity(Number(row.id), readRequestInitData(req));
  await setTelegramAutoLogin(Number(row.id), true);
  await clearUserLoginFailures(ip);
  const session = await createUserSession(Number(row.id));
  setUserSessionCookie(req, res, session.token, session.expiresAt);
  const user = await loadUserById(Number(row.id));
  res.json(await sessionUserPayload(user, session.token));
});

app.post("/api/auth/logout", requireWriteOrigin, async (req, res) => {
  const tokens = [...new Set([
    readCookie(req, USER_SESSION_COOKIE),
    readBearerToken(req),
  ].filter(Boolean))];
  let userId = null;
  for (const token of tokens) {
    const id = await userIdFromSession(token);
    if (id) userId = id;
    await destroyUserSession(token);
  }
  if (userId) await setTelegramAutoLogin(userId, false);
  clearUserSessionCookie(req, res);
  res.json({ ok: true });
});

app.patch("/api/auth/profile", requireWriteOrigin, requireUser, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const current = req.user;
  const username = req.body?.username == null
    ? current.username
    : normalizeAccountUsername(String(req.body.username));
  const bio = req.body?.bio == null ? (current.bio || DEFAULT_BIO) : String(req.body.bio);
  const usernameIssue = accountUsernameIssue(username);
  if (usernameIssue) return res.status(400).json({ error: usernameIssue });
  if (!bioOk(bio)) return res.status(400).json({ error: "bio_too_long" });
  const clash = await sql("select id from users where username_key = ? and id <> ?", [
    username.toLowerCase(),
    current.id,
  ]);
  if (clash.length) return res.status(409).json({ error: "exists" });
  try {
    await sql(
      "update users set username = ?, username_key = ?, bio = ?, updated_at = ? where id = ?",
      [username, username.toLowerCase(), bio.trim() || DEFAULT_BIO, nowIso(), current.id],
    );
  } catch (error) {
    if (isUniqueViolation(error)) return res.status(409).json({ error: "exists" });
    throw error;
  }
  const user = await loadUserById(current.id);
  res.json(await sessionUserPayload(user, req.userSessionToken));
});

app.post("/api/auth/avatar", requireWriteOrigin, requireUser, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const current = req.user;
  if (Number(current.avatar_edited) === 1 || current.avatar_edited === true) {
    return res.status(409).json({ error: "avatar_already_edited" });
  }
  const image = normalizeImageData(typeof req.body?.image === "string" ? req.body.image : "");
  const imageIssue = imageDataIssue(image);
  if (imageIssue) return res.status(400).json({ error: imageIssue });
  const editedFlag = dialect === "postgres" ? true : 1;
  const unlocked = dialect === "postgres" ? false : 0;
  await sql(
    "update users set avatar_data = ?, avatar_edited = ?, updated_at = ? where id = ? and avatar_edited = ?",
    [image, editedFlag, nowIso(), current.id, unlocked],
  );
  const user = await loadUserById(current.id);
  if (!(Number(user.avatar_edited) === 1 || user.avatar_edited === true) || user.avatar_data !== image) {
    return res.status(409).json({ error: "avatar_already_edited" });
  }
  res.json(await sessionUserPayload(user, req.userSessionToken));
});

app.post("/api/auth/highlights", requireWriteOrigin, requireUser, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const image = normalizeImageData(typeof req.body?.image === "string" ? req.body.image : "");
  const imageIssue = imageDataIssue(image);
  if (imageIssue) return res.status(400).json({ error: imageIssue });
  const existing = await loadHighlights(req.user.id);
  if (existing.length >= 3) return res.status(409).json({ error: "highlights_full" });
  const used = new Set(existing.map((item) => Number(item.slot)));
  let slot = 1;
  while (used.has(slot) && slot <= 3) slot += 1;
  if (slot > 3) return res.status(409).json({ error: "highlights_full" });
  const stamp = nowIso();
  if (dialect === "postgres") {
    await sql(
      "insert into user_highlights (user_id, slot, image_data, created_at) values (?, ?, ?, ?)",
      [req.user.id, slot, image, stamp],
    );
  } else {
    const nextId = Number((await sql("select coalesce(max(id), 0) as max_id from user_highlights"))[0]?.max_id ?? 0) + 1;
    await sql(
      "insert into user_highlights (id, user_id, slot, image_data, created_at) values (?, ?, ?, ?, ?)",
      [nextId, req.user.id, slot, image, stamp],
    );
  }
  const user = await loadUserById(req.user.id);
  res.status(201).json(await sessionUserPayload(user));
});

app.get("/api/referral", requireUser, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const state = await referralState(req.user.id);
  res.json({
    ...state,
    link: publicReferralLink(req, state.code),
  });
});

app.post("/api/referral/redeem", requireWriteOrigin, requireUser, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const amount = req.body?.amount == null ? 5 : Number(req.body.amount);
  const result = await redeemCashback(req.user.id, amount);
  if (!result.ok) {
    const status = result.error === "unauthorized" ? 401 : 400;
    return res.status(status).json({ error: result.error });
  }
  const state = await referralState(req.user.id);
  res.json({
    ...state,
    redeemedNow: result.redeemedNow,
    link: publicReferralLink(req, state.code),
  });
});

app.get("/api/usernames", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const params = parseListParams(req.query, false);
  const result = await listUsernames(params);
  res.json({
    items: result.items.map(publicItem),
    total: result.total,
    offset: params.offset,
    limit: params.limit,
  });
});

app.get("/api/payments", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const rows = await sql(
    `select id, label, kind, value, note, logo, enabled, sort_order
     from payment_methods
     where enabled = 1
     order by sort_order asc, id asc`,
  );
  res.json({ items: rows.map(publicPayment) });
});

function telegramCheckPayload(initData) {
  const token = botToken();
  const telegramConfigured = token !== "";
  const idConfigured = adminTelegramId() !== "";
  const denied = {
    isAdmin: false,
    autoLoginEnabled: false,
    telegramConfigured,
    idConfigured,
  };
  if (!telegramConfigured || typeof initData !== "string" || initData.trim() === "") {
    return denied;
  }
  const verified = verifyTelegramInitData(initData, token);
  if (!verified.ok) return denied;
  return {
    isAdmin: isAdminButtonMatch(verified.user),
    autoLoginEnabled: isAdminLoginMatch(verified.user),
    telegramConfigured,
    idConfigured,
  };
}

app.post("/api/telegram/check", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const initData = typeof req.body?.initData === "string" ? req.body.initData : "";
  res.json(telegramCheckPayload(initData));
});

app.post("/api/admin/telegram-login", requireWriteOrigin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const ip = clientIp(req);
  if (!(await loginAllowed(ip))) {
    return res.status(429).json({ error: "too_many_attempts" });
  }

  const token = botToken();
  const initData = typeof req.body?.initData === "string" ? req.body.initData : "";
  const verified = token ? verifyTelegramInitData(initData, token) : { ok: false };
  if (!verified.ok || !isAdminLoginMatch(verified.user)) {
    await recordLoginFailure(ip);
    return res.status(401).json({ error: "unauthorized" });
  }

  await clearLoginFailures(ip);
  const session = await createSession();
  setSessionCookie(req, res, session.token, session.expiresAt);
  res.json({ ok: true });
});

app.get("/api/admin/session", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const authed = await sessionIsValid(readCookie(req, SESSION_COOKIE));
  res.json({
    authenticated: authed,
    passwordConfigured: adminPasswordConfigured(),
  });
});

app.post("/api/admin/login", requireWriteOrigin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!adminPasswordConfigured()) {
    return res.status(401).json({ error: "unauthorized" });
  }
  const ip = clientIp(req);
  if (!(await loginAllowed(ip))) {
    return res.status(429).json({ error: "too_many_attempts" });
  }
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const expected = adminPassword();
  const dummy = "0".repeat(Math.max(expected.length, 16));
  const matched = passwordsMatch(password, expected || dummy) && expected !== "";
  if (!matched) {
    await recordLoginFailure(ip);
    return res.status(401).json({ error: "unauthorized" });
  }
  await clearLoginFailures(ip);
  const session = await createSession();
  setSessionCookie(req, res, session.token, session.expiresAt);
  res.json({ ok: true });
});

app.post("/api/admin/logout", requireWriteOrigin, async (req, res) => {
  await destroySession(readCookie(req, SESSION_COOKIE));
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get("/api/admin/usernames", requireAdmin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const params = parseListParams(req.query, true);
  const result = await listUsernames(params);
  res.json({
    ...result,
    pinned_total: await pinnedCount(),
  });
});

app.post("/api/admin/usernames", requireWriteOrigin, requireAdmin, async (req, res) => {
  const username = String(req.body?.username ?? "").trim();
  const premium = parsePremium(req.body?.is_premium);
  const isPremium = premium.omit ? false : premium.value;
  const priceParsed = parsePriceInput(req.body?.price, { allowEmpty: isPremium });
  const oldPrice = req.body?.old_price === "" || req.body?.old_price == null
    ? null
    : decimalFromUnknown(req.body.old_price);
  const delivery = req.body?.delivery == null || req.body?.delivery === "" ? "Manual" : req.body.delivery;
  const status = req.body?.status ?? "available";
  const pin = parsePinRank(req.body?.pin_rank);
  if (
    !usernameOk(username)
    || !premium.ok
    || !priceParsed.ok
    || priceParsed.omit
    || (req.body?.old_price && !oldPrice)
    || !deliveryOk(delivery)
    || !statusOk(status)
    || !pin.ok
  ) {
    return res.status(400).json({ error: "invalid_input" });
  }
  const price = priceParsed.value;
  const priceDisplay = isUnpriced(price) ? UNPRICED_LABEL : formatPriceDisplay(price);
  const pinRank = pin.omit ? null : pin.value;
  const existing = await sql("select id from usernames where username_key = ?", [username.toLowerCase()]);
  if (existing.length) return res.status(409).json({ error: "exists" });
  const id = dialect === "postgres" ? null : await nextId();
  const stamp = nowIso();
  if (dialect === "postgres") {
    const inserted = await sql(
      `insert into usernames (username, username_key, price, price_display, old_price, old_price_display, delivery, status, pin_rank, is_premium, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       returning id`,
      [
        username,
        username.toLowerCase(),
        price,
        priceDisplay,
        oldPrice,
        oldPrice ? formatPriceDisplay(oldPrice) : null,
        delivery,
        status,
        pinRank,
        premiumFlag(isPremium),
        stamp,
        stamp,
      ],
    );
    return res.status(201).json({ id: Number(inserted[0].id) });
  }
  await sql(
    `insert into usernames (id, username, username_key, price, price_display, old_price, old_price_display, delivery, status, pin_rank, is_premium, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      username,
      username.toLowerCase(),
      price,
      priceDisplay,
      oldPrice,
      oldPrice ? formatPriceDisplay(oldPrice) : null,
      delivery,
      status,
      pinRank,
      premiumFlag(isPremium),
      stamp,
      stamp,
    ],
  );
  res.status(201).json({ id });
});

app.patch("/api/admin/usernames/:id", requireWriteOrigin, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "invalid_input" });
  const current = await getById(id);
  if (!current) return res.status(404).json({ error: "not_found" });

  const username = req.body?.username == null ? current.username : String(req.body.username).trim();
  const premium = parsePremium(
    Object.prototype.hasOwnProperty.call(req.body ?? {}, "is_premium") ? req.body.is_premium : undefined,
  );
  const nextPremium = premium.omit ? isPremiumValue(current.is_premium) : premium.value;
  const priceParsed = parsePriceInput(
    Object.prototype.hasOwnProperty.call(req.body ?? {}, "price") ? req.body.price : undefined,
    { allowEmpty: nextPremium },
  );
  const price = priceParsed.omit
    ? (isUnpriced(current.price) ? null : String(current.price))
    : priceParsed.value;
  let oldPrice = current.old_price == null ? null : String(current.old_price);
  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, "old_price")) {
    oldPrice = req.body.old_price === "" || req.body.old_price == null ? null : decimalFromUnknown(req.body.old_price);
  }
  const delivery = req.body?.delivery == null || req.body?.delivery === "" ? current.delivery : req.body.delivery;
  const status = req.body?.status ?? current.status;
  const pin = parsePinRank(
    Object.prototype.hasOwnProperty.call(req.body ?? {}, "pin_rank") ? req.body.pin_rank : undefined,
  );
  if (
    !usernameOk(username)
    || !premium.ok
    || !priceParsed.ok
    || (!nextPremium && isUnpriced(price))
    || (oldPrice !== null && !decimalFromUnknown(oldPrice))
    || !deliveryOk(delivery)
    || !statusOk(status)
    || !pin.ok
  ) {
    return res.status(400).json({ error: "invalid_input" });
  }
  const pinRank = pin.omit
    ? (current.pin_rank == null || Number(current.pin_rank) <= 0 ? null : Number(current.pin_rank))
    : pin.value;
  const clash = await sql("select id from usernames where username_key = ? and id <> ?", [
    username.toLowerCase(),
    id,
  ]);
  if (clash.length) return res.status(409).json({ error: "exists" });

  const priceDisplay = isUnpriced(price) ? UNPRICED_LABEL : formatPriceDisplay(price);
  await sql(
    `update usernames
     set username = ?, username_key = ?, price = ?, price_display = ?, old_price = ?, old_price_display = ?,
         delivery = ?, status = ?, pin_rank = ?, is_premium = ?, updated_at = ?
     where id = ?`,
    [
      username,
      username.toLowerCase(),
      price,
      priceDisplay,
      oldPrice,
      oldPrice ? formatPriceDisplay(oldPrice) : null,
      delivery,
      status,
      pinRank,
      premiumFlag(nextPremium),
      nowIso(),
      id,
    ],
  );
  const updated = serializeUsername(await getById(id));
  res.json(updated);
});

app.get("/api/admin/payments", requireAdmin, async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const rows = await sql(
    `select id, label, kind, value, note, logo, enabled, sort_order
     from payment_methods
     order by sort_order asc, id asc`,
  );
  res.json({ items: rows.map(publicPayment) });
});

app.put("/api/admin/payments/:id", requireWriteOrigin, requireAdmin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const id = String(req.params.id || "");
  if (!PAYMENT_IDS.has(id)) return res.status(404).json({ error: "not_found" });
  const current = (await sql(
    "select id, label, kind, value, note, logo, enabled, sort_order from payment_methods where id = ?",
    [id],
  ))[0];
  if (!current) return res.status(404).json({ error: "not_found" });

  const label = req.body?.label == null ? current.label : String(req.body.label).trim();
  const value = req.body?.value == null ? current.value : String(req.body.value).trim();
  const note = req.body?.note == null ? current.note : String(req.body.note);
  const enabled = req.body?.enabled == null ? Number(current.enabled) : paymentEnabled(req.body.enabled);
  const sortOrder = req.body?.sort_order == null ? Number(current.sort_order) : Number(req.body.sort_order);
  if (
    label.length < 1 || label.length > 40
    || value.length < 1 || value.length > 160
    || note.length > 240
    || enabled == null
    || !Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 999
  ) {
    return res.status(400).json({ error: "invalid_input" });
  }

  await sql(
    `update payment_methods
     set label = ?, value = ?, note = ?, enabled = ?, sort_order = ?, updated_at = ?
     where id = ?`,
    [label, value, note, enabled, sortOrder, nowIso(), id],
  );
  const updated = (await sql(
    "select id, label, kind, value, note, logo, enabled, sort_order from payment_methods where id = ?",
    [id],
  ))[0];
  res.json(publicPayment(updated));
});

app.delete("/api/admin/usernames/:id", requireWriteOrigin, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "invalid_input" });
  const current = await getById(id);
  if (!current) return res.status(404).json({ error: "not_found" });
  await sql("delete from usernames where id = ?", [id]);
  await sql(
    "insert into seed_tombstones (username_key, deleted_at) values (?, ?) on conflict (username_key) do nothing",
    [current.username_key, nowIso()],
  );
  res.json({ ok: true });
});

async function bulkPreview(body) {
  const min = decimalFromUnknown(body?.min);
  const max = decimalFromUnknown(body?.max);
  const mode = body?.mode;
  const amount = decimalFromUnknown(body?.amount) ?? (mode === "percent" && /^-?\d+(\.\d{1,3})?$/.test(String(body?.amount ?? ""))
    ? String(body.amount)
    : null);
  if (!min || !max || !["add", "subtract", "percent"].includes(mode) || amount == null) {
    return { error: "invalid_input" };
  }
  const rows = await sql(
    `select id, username, price, price_display from usernames
     where ${pricedClause()}
       and ${dialect === "postgres" ? "price::numeric" : "cast(price as real)"} >= ?
       and ${dialect === "postgres" ? "price::numeric" : "cast(price as real)"} <= ?
     order by id asc`,
    [min, max],
  );
  const changes = rows.map((row) => {
    const next = applyBulk(String(row.price), mode, amount);
    return {
      id: Number(row.id),
      username: row.username,
      from: displayPrice(row.price, row.price_display),
      to: formatPriceDisplay(next),
      next,
    };
  });
  return { count: changes.length, sample: changes.slice(0, 8), changes };
}

app.post("/api/admin/bulk/preview", requireWriteOrigin, requireAdmin, async (req, res) => {
  const preview = await bulkPreview(req.body ?? {});
  if (preview.error) return res.status(400).json({ error: preview.error });
  res.json({ count: preview.count, sample: preview.sample });
});

app.post("/api/admin/bulk/apply", requireWriteOrigin, requireAdmin, async (req, res) => {
  if (req.body?.confirm !== true) return res.status(400).json({ error: "confirm_required" });
  const preview = await bulkPreview(req.body ?? {});
  if (preview.error) return res.status(400).json({ error: preview.error });
  const stamp = nowIso();
  for (const change of preview.changes) {
    await sql("update usernames set price = ?, price_display = ?, updated_at = ? where id = ?", [
      change.next,
      change.to,
      stamp,
      change.id,
    ]);
  }
  res.json({ ok: true, updated: preview.count });
});

app.get("/admin", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.use(express.static(path.join(__dirname, "public"), { index: "index.html", extensions: ["html"] }));

app.use((err, _req, res, _next) => {
  if (err?.type === "entity.too.large" || err?.status === 413 || err?.statusCode === 413) {
    return res.status(413).json({ error: "image_too_large" });
  }
  console.error(err);
  res.status(500).json({ error: "server_error" });
});

async function start() {
  await initDb();
  await ensureSessionSecret();
  seedInfo = await seedUsernames();
  await seedPremiumUsernames();
  seedInfo.total = Number((await sql("select count(*) as count from usernames"))[0]?.count ?? 0);
  ready = true;
  app.listen(PORT, HOST, () => {
    console.log(`Username bozori ${HOST}:${PORT} da ishga tushdi`);
    console.log(`Seed: ${seedInfo.total} ta yozuv (${storageInfo().engine})`);
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
