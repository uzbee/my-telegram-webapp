import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { dialect, nowIso, sql } from "./db.js";
import { hashToken, readCookie } from "./auth.js";

const scrypt = promisify(scryptCb);

export const USER_SESSION_COOKIE = "user_session";
const SESSION_MS = 365 * 24 * 60 * 60 * 1000;
const SESSION_MAX_AGE_SEC = 365 * 24 * 60 * 60;
const SCRYPT_KEYLEN = 64;
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
export const MAX_IMAGE_CHARS = 180_000;
export const DEFAULT_BIO = "4 belgili Instagram username’lar. Savol bo‘lsa @CAbror ga yozing.";
export const ACCOUNT_USERNAME_MAX = 30;

export function normalizeAccountUsername(value) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/^@+/, "").trim();
}

export function accountUsernameIssue(value) {
  const username = normalizeAccountUsername(value);
  if (!username) return "empty_username";
  if (username.length > ACCOUNT_USERNAME_MAX) return "username_too_long";
  if (!/^[A-Za-z0-9._]+$/.test(username)) return "username_invalid_chars";
  return null;
}

export function accountUsernameOk(value) {
  return accountUsernameIssue(value) == null;
}

export function passwordOk(value) {
  return typeof value === "string" && value.length >= 6 && value.length <= 72;
}

export function bioOk(value) {
  return typeof value === "string" && value.length <= 160;
}

export function normalizeImageData(value) {
  if (typeof value !== "string") return "";
  const compact = value.trim().replace(/\s+/g, "");
  return compact.replace(/^data:image\/jpg;/i, "data:image/jpeg;");
}

export function imageDataIssue(value) {
  const image = normalizeImageData(value);
  if (image.length < 32) return "invalid_input";
  if (image.length > MAX_IMAGE_CHARS) return "image_too_large";
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) return "invalid_input";
  return null;
}

export function imageDataOk(value) {
  return imageDataIssue(value) == null;
}

export function isUniqueViolation(error) {
  const code = String(error?.code ?? "");
  const message = String(error?.message ?? error ?? "");
  return code === "23505"
    || code === "SQLITE_CONSTRAINT_UNIQUE"
    || code === "SQLITE_CONSTRAINT"
    || /unique constraint/i.test(message)
    || /UNIQUE constraint failed/i.test(message);
}

export function autoLoginEnabled(value) {
  return value === true || value === 1 || value === "1" || value === "t" || value === "true";
}

export function telegramAutoLoginFlag(enabled) {
  if (dialect === "postgres") return Boolean(enabled);
  return enabled ? 1 : 0;
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, SCRYPT_KEYLEN);
  return {
    salt: salt.toString("hex"),
    hash: Buffer.from(hash).toString("hex"),
  };
}

export async function passwordMatches(password, saltHex, hashHex) {
  if (!password || !saltHex || !hashHex) return false;
  try {
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(hashHex, "hex");
    const actual = Buffer.from(await scrypt(password, salt, expected.length || SCRYPT_KEYLEN));
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function cookieSecure(req) {
  const forwarded = String(req.headers["x-forwarded-proto"] ?? "");
  return req.secure || forwarded.split(",")[0].trim() === "https";
}

export function setUserSessionCookie(req, res, token, expiresAt) {
  const parts = [
    `${USER_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_MAX_AGE_SEC}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (cookieSecure(req)) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearUserSessionCookie(req, res) {
  const parts = [`${USER_SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (cookieSecure(req)) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function readBearerToken(req) {
  const header = String(req.headers.authorization ?? "");
  const match = header.match(/^Bearer\s+(\S+)/i);
  return match ? match[1].trim() : "";
}

export function readRequestInitData(req) {
  if (typeof req.body?.initData === "string" && req.body.initData.trim()) {
    return req.body.initData;
  }
  const header = req.headers["x-telegram-init-data"];
  return typeof header === "string" ? header : "";
}

export async function createUserSession(userId) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await sql("insert into user_sessions (token_hash, user_id, expires_at) values (?, ?, ?)", [
    hashToken(token),
    userId,
    expiresAt.toISOString(),
  ]);
  if (dialect === "postgres") {
    await sql("delete from user_sessions where expires_at < now()");
  } else {
    await sql("delete from user_sessions where expires_at < ?", [nowIso()]);
  }
  return { token, expiresAt };
}

export async function touchUserSession(token) {
  if (!token) return null;
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await sql("update user_sessions set expires_at = ? where token_hash = ?", [
    expiresAt.toISOString(),
    hashToken(token),
  ]);
  return expiresAt;
}

export async function destroyUserSession(token) {
  if (!token) return;
  await sql("delete from user_sessions where token_hash = ?", [hashToken(token)]);
}

export async function userIdFromSession(token) {
  if (!token) return null;
  const rows = dialect === "postgres"
    ? await sql(
      "select user_id from user_sessions where token_hash = ? and expires_at > now()",
      [hashToken(token)],
    )
    : await sql(
      "select user_id from user_sessions where token_hash = ? and expires_at > ?",
      [hashToken(token), nowIso()],
    );
  const id = Number(rows[0]?.user_id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function loginAllowedForUsers(ip) {
  const rows = await sql("select attempts, window_started_at from user_login_attempts where ip = ?", [ip]);
  const row = rows[0];
  if (!row) return true;
  const started = new Date(row.window_started_at).getTime();
  if (Date.now() - started > WINDOW_MS) {
    await sql("delete from user_login_attempts where ip = ?", [ip]);
    return true;
  }
  return Number(row.attempts) < MAX_ATTEMPTS;
}

export async function recordUserLoginFailure(ip) {
  const rows = await sql("select attempts, window_started_at from user_login_attempts where ip = ?", [ip]);
  if (!rows[0]) {
    await sql("insert into user_login_attempts (ip, attempts, window_started_at) values (?, 1, ?)", [
      ip,
      nowIso(),
    ]);
    return;
  }
  const started = new Date(rows[0].window_started_at).getTime();
  if (Date.now() - started > WINDOW_MS) {
    await sql("update user_login_attempts set attempts = 1, window_started_at = ? where ip = ?", [
      nowIso(),
      ip,
    ]);
    return;
  }
  await sql("update user_login_attempts set attempts = attempts + 1 where ip = ?", [ip]);
}

export async function clearUserLoginFailures(ip) {
  await sql("delete from user_login_attempts where ip = ?", [ip]);
}

export function publicUser(row, highlights = []) {
  return {
    id: Number(row.id),
    username: row.username,
    bio: row.bio || DEFAULT_BIO,
    avatar: row.avatar_data || "",
    avatarEdited: Number(row.avatar_edited) === 1 || row.avatar_edited === true,
    referralCode: row.referral_code || "",
    highlights: highlights.map((item) => ({
      slot: Number(item.slot),
      image: item.image_data,
    })),
  };
}

const USER_COLUMNS = "id, username, username_key, bio, avatar_data, avatar_edited, telegram_user_id, telegram_auto_login, referral_code, referred_by, cashback_redeemed";

export async function loadUserById(id) {
  const rows = await sql(
    `select ${USER_COLUMNS} from users where id = ?`,
    [id],
  );
  return rows[0] ?? null;
}

export async function loadUserByTelegramId(telegramUserId) {
  if (!telegramUserId) return null;
  const rows = await sql(
    `select ${USER_COLUMNS} from users where telegram_user_id = ?`,
    [String(telegramUserId)],
  );
  return rows[0] ?? null;
}

export async function linkTelegramUser(userId, telegramUserId) {
  if (!userId || telegramUserId == null || telegramUserId === "") return;
  const tgId = String(telegramUserId);
  await sql(
    "update users set telegram_user_id = null, updated_at = ? where telegram_user_id = ? and id <> ?",
    [nowIso(), tgId, userId],
  );
  await sql(
    "update users set telegram_user_id = ?, telegram_auto_login = ?, updated_at = ? where id = ?",
    [tgId, telegramAutoLoginFlag(true), nowIso(), userId],
  );
}

export async function setTelegramAutoLogin(userId, enabled) {
  if (!userId) return;
  await sql(
    "update users set telegram_auto_login = ?, updated_at = ? where id = ?",
    [telegramAutoLoginFlag(enabled), nowIso(), userId],
  );
}

export async function loadHighlights(userId) {
  return sql(
    "select slot, image_data from user_highlights where user_id = ? order by slot asc",
    [userId],
  );
}

export async function resolveUserSession(req, res, { refreshCookie = true } = {}) {
  const cookieToken = readCookie(req, USER_SESSION_COOKIE) || "";
  const bearerToken = readBearerToken(req);
  const candidates = [];
  if (cookieToken) candidates.push(cookieToken);
  if (bearerToken && bearerToken !== cookieToken) candidates.push(bearerToken);

  for (const token of candidates) {
    const userId = await userIdFromSession(token);
    if (!userId) continue;
    const user = await loadUserById(userId);
    if (!user) continue;
    const expiresAt = await touchUserSession(token);
    if (refreshCookie && expiresAt) {
      setUserSessionCookie(req, res, token, expiresAt);
    }
    return { user, token, source: token === cookieToken ? "cookie" : "bearer" };
  }
  return { user: null, token: null, source: null };
}

export async function requireUser(req, res, next) {
  const resolved = await resolveUserSession(req, res);
  if (!resolved.user) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(401).json({ error: "unauthorized" });
  }
  req.user = resolved.user;
  req.userSessionToken = resolved.token;
  return next();
}

export async function nextUserId() {
  const row = (await sql("select coalesce(max(id), 0) as max_id from users"))[0];
  return Number(row?.max_id ?? 0) + 1;
}
