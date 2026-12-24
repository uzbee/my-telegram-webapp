import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { dialect, nowIso, sql } from "./db.js";

export const SESSION_COOKIE = "admin_session";
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 15 * 60 * 1000;

function sha256(value) {
  return createHash("sha256").update(String(value)).digest();
}

export function passwordsMatch(input, expected) {
  const left = sha256(input ?? "");
  const right = sha256(expected ?? "");
  return timingSafeEqual(left, right);
}

export function adminPassword() {
  return process.env.ADMIN_PASSWORD?.trim() ?? "";
}

export function adminPasswordConfigured() {
  return adminPassword() !== "";
}

export async function ensureSessionSecret() {
  const existing = await sql("select value from app_kv where name = ?", ["session_secret"]);
  if (existing[0]?.value) return existing[0].value;
  const value = randomBytes(32).toString("hex");
  await sql("insert into app_kv (name, value) values (?, ?) on conflict (name) do nothing", [
    "session_secret",
    value,
  ]);
  const stored = await sql("select value from app_kv where name = ?", ["session_secret"]);
  return stored[0]?.value ?? value;
}

export function hashToken(token) {
  return sha256(token).toString("hex");
}

export async function createSession() {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await sql("insert into admin_sessions (token_hash, expires_at) values (?, ?)", [
    hashToken(token),
    expiresAt.toISOString(),
  ]);
  if (dialect === "postgres") {
    await sql("delete from admin_sessions where expires_at < now()");
  } else {
    await sql("delete from admin_sessions where expires_at < ?", [nowIso()]);
  }
  return { token, expiresAt };
}

export async function destroySession(token) {
  if (!token) return;
  await sql("delete from admin_sessions where token_hash = ?", [hashToken(token)]);
}

export async function sessionIsValid(token) {
  if (!token) return false;
  if (dialect === "postgres") {
    const rows = await sql(
      "select token_hash from admin_sessions where token_hash = ? and expires_at > now()",
      [hashToken(token)],
    );
    return rows.length > 0;
  }
  const rows = await sql(
    "select token_hash from admin_sessions where token_hash = ? and expires_at > ?",
    [hashToken(token), nowIso()],
  );
  return rows.length > 0;
}

export function readCookie(req, name) {
  const header = req.headers.cookie ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function cookieSecure(req) {
  const forwarded = String(req.headers["x-forwarded-proto"] ?? "");
  return req.secure || forwarded.split(",")[0].trim() === "https";
}

export function setSessionCookie(req, res, token, expiresAt) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (cookieSecure(req)) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(req, res) {
  const parts = [`${SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (cookieSecure(req)) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || "unknown";
}

export async function loginAllowed(ip) {
  const rows = await sql("select attempts, window_started_at from admin_login_attempts where ip = ?", [ip]);
  const row = rows[0];
  if (!row) return true;
  const started = new Date(row.window_started_at).getTime();
  if (Date.now() - started > WINDOW_MS) {
    await sql("delete from admin_login_attempts where ip = ?", [ip]);
    return true;
  }
  return Number(row.attempts) < MAX_ATTEMPTS;
}

export async function recordLoginFailure(ip) {
  const rows = await sql("select attempts, window_started_at from admin_login_attempts where ip = ?", [ip]);
  if (!rows[0]) {
    await sql("insert into admin_login_attempts (ip, attempts, window_started_at) values (?, 1, ?)", [
      ip,
      nowIso(),
    ]);
    return;
  }
  const started = new Date(rows[0].window_started_at).getTime();
  if (Date.now() - started > WINDOW_MS) {
    await sql("update admin_login_attempts set attempts = 1, window_started_at = ? where ip = ?", [
      nowIso(),
      ip,
    ]);
    return;
  }
  await sql("update admin_login_attempts set attempts = attempts + 1 where ip = ?", [ip]);
}

export async function clearLoginFailures(ip) {
  await sql("delete from admin_login_attempts where ip = ?", [ip]);
}

export function sameOriginWrite(req) {
  const site = req.headers["sec-fetch-site"];
  if (site) return site === "same-origin" || site === "none";
  const origin = req.headers.origin;
  return Boolean(origin && origin !== "null");
}

export async function requireAdmin(req, res, next) {
  const token = readCookie(req, SESSION_COOKIE);
  if (await sessionIsValid(token)) return next();
  res.setHeader("Cache-Control", "no-store");
  return res.status(401).json({ error: "unauthorized" });
}

export function requireWriteOrigin(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD") return next();
  if (sameOriginWrite(req)) return next();
  return res.status(403).json({ error: "forbidden" });
}
