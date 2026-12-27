import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { dialect, nowIso, sql } from "./db.js";
import { hashToken, readCookie } from "./auth.js";

const scrypt = promisify(scryptCb);

export const USER_SESSION_COOKIE = "user_session";
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const SCRYPT_KEYLEN = 64;
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
export const MAX_IMAGE_CHARS = 180_000;
export const DEFAULT_BIO = "4 belgili Instagram username’lar. Savol bo‘lsa @CAbror ga yozing.";

export function accountUsernameOk(value) {
  return typeof value === "string" && /^[A-Za-z0-9._]{3,24}$/.test(value);
}

export function passwordOk(value) {
  return typeof value === "string" && value.length >= 6 && value.length <= 72;
}

export function bioOk(value) {
  return typeof value === "string" && value.length <= 160;
}

export function imageDataOk(value) {
  if (typeof value !== "string") return false;
  if (value.length < 32 || value.length > MAX_IMAGE_CHARS) return false;
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value);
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
    highlights: highlights.map((item) => ({
      slot: Number(item.slot),
      image: item.image_data,
    })),
  };
}

export async function loadUserById(id) {
  const rows = await sql(
    `select id, username, username_key, bio, avatar_data, avatar_edited
     from users where id = ?`,
    [id],
  );
  return rows[0] ?? null;
}

export async function loadHighlights(userId) {
  return sql(
    "select slot, image_data from user_highlights where user_id = ? order by slot asc",
    [userId],
  );
}

export async function requireUser(req, res, next) {
  const userId = await userIdFromSession(readCookie(req, USER_SESSION_COOKIE));
  if (!userId) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(401).json({ error: "unauthorized" });
  }
  const user = await loadUserById(userId);
  if (!user) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(401).json({ error: "unauthorized" });
  }
  req.user = user;
  return next();
}

export async function nextUserId() {
  const row = (await sql("select coalesce(max(id), 0) as max_id from users"))[0];
  return Number(row?.max_id ?? 0) + 1;
}
