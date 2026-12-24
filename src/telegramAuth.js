import { createHmac, timingSafeEqual } from "node:crypto";

export function botToken() {
  return process.env.BOT_TOKEN?.trim() || "";
}

export function adminTelegramId() {
  const value = process.env.ADMIN_TELEGRAM_ID?.trim() || "";
  return /^\d+$/.test(value) ? value : "";
}

export function adminTelegramUsername() {
  return process.env.ADMIN_TELEGRAM_USERNAME?.trim().replace(/^@/, "").toLowerCase() || "";
}

function hmacSha256(key, data) {
  return createHmac("sha256", key).update(data).digest();
}

export function verifyTelegramInitData(rawInitData, token, maxAgeSeconds = 86400) {
  if (!token || typeof rawInitData !== "string" || rawInitData.trim() === "") {
    return { ok: false, reason: "missing" };
  }

  const params = new URLSearchParams(rawInitData);
  const hash = params.get("hash") || "";
  if (!/^[0-9a-fA-F]{64}$/.test(hash)) {
    return { ok: false, reason: "hash" };
  }

  const authRaw = params.get("auth_date") || "";
  if (!/^\d+$/.test(authRaw)) {
    return { ok: false, reason: "auth_date" };
  }
  const authDate = Number(authRaw);
  if (!Number.isInteger(authDate)) {
    return { ok: false, reason: "auth_date" };
  }

  const now = Math.floor(Date.now() / 1000);
  if (authDate > now + 300) {
    return { ok: false, reason: "future" };
  }
  if (now - authDate > maxAgeSeconds) {
    return { ok: false, reason: "expired" };
  }

  const pairs = [];
  for (const [key, value] of params.entries()) {
    if (key === "hash") continue;
    pairs.push([key, value]);
  }
  pairs.sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0));
  const dataCheckString = pairs.map(([key, value]) => `${key}=${value}`).join("\n");

  const secretKey = hmacSha256("WebAppData", token);
  const expected = hmacSha256(secretKey, dataCheckString);
  const actual = Buffer.from(hash, "hex");
  if (actual.length !== 32 || expected.length !== 32 || !timingSafeEqual(actual, expected)) {
    return { ok: false, reason: "mismatch" };
  }

  let user = null;
  const userRaw = params.get("user");
  if (userRaw) {
    try {
      const parsed = JSON.parse(userRaw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { ok: false, reason: "user" };
      }
      user = {
        id: parsed.id,
        username: parsed.username,
      };
    } catch {
      return { ok: false, reason: "user" };
    }
  }

  return { ok: true, user, authDate };
}

export function isAdminButtonMatch(user) {
  const id = adminTelegramId();
  if (id) return String(user?.id ?? "") === id;
  const username = adminTelegramUsername();
  if (username) return String(user?.username ?? "").toLowerCase() === username;
  return false;
}

export function isAdminLoginMatch(user) {
  const id = adminTelegramId();
  if (!id) return false;
  return String(user?.id ?? "") === id;
}
