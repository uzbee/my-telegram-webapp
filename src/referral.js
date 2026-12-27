import { randomBytes } from "node:crypto";
import { nowIso, sql, withTransaction } from "./db.js";

export const REFERRAL_MILESTONE = 20;
export const REFERRAL_REWARD_USD = 5;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

export function normalizeReferralCode(value) {
  if (typeof value !== "string") return "";
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
}

export function referralCodeOk(value) {
  const code = normalizeReferralCode(value);
  return code.length >= 6 && code.length <= 16;
}

function randomReferralCode() {
  const bytes = randomBytes(CODE_LENGTH);
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

export function cashbackSnapshot(invitedCount, redeemedUsd) {
  const invited = Math.max(0, Number(invitedCount) || 0);
  const redeemed = Math.max(0, Number(redeemedUsd) || 0);
  const earnedUsd = Math.floor(invited / REFERRAL_MILESTONE) * REFERRAL_REWARD_USD;
  const availableUsd = Math.max(0, earnedUsd - redeemed);
  const progress = invited % REFERRAL_MILESTONE;
  const remaining = progress === 0 ? REFERRAL_MILESTONE : REFERRAL_MILESTONE - progress;
  const towardNext = invited > 0 && progress === 0 ? REFERRAL_MILESTONE : progress;
  return {
    invitedCount: invited,
    milestone: REFERRAL_MILESTONE,
    rewardUsd: REFERRAL_REWARD_USD,
    progress: towardNext,
    remaining,
    earnedUsd,
    redeemedUsd: redeemed,
    availableUsd,
    nextRewardLabel: `Keyingi $5 chegirmaga ${remaining} ta taklif qoldi`,
  };
}

export async function assignReferralCode(userId) {
  if (!userId) return "";
  const existing = await sql("select referral_code from users where id = ?", [userId]);
  const current = normalizeReferralCode(existing[0]?.referral_code || "");
  if (current) return current;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const code = randomReferralCode();
    try {
      await sql(
        "update users set referral_code = ?, updated_at = ? where id = ? and (referral_code is null or referral_code = '')",
        [code, nowIso(), userId],
      );
      const stored = await sql("select referral_code from users where id = ?", [userId]);
      const saved = normalizeReferralCode(stored[0]?.referral_code || "");
      if (saved) return saved;
    } catch (error) {
      const message = String(error?.message ?? error ?? "");
      if (!/unique/i.test(message) && error?.code !== "23505") throw error;
    }
  }
  throw new Error("referral_code_assign_failed");
}

export async function backfillReferralCodes() {
  const rows = await sql("select id from users where referral_code is null or referral_code = ''");
  for (const row of rows) {
    await assignReferralCode(Number(row.id));
  }
}

export async function findUserIdByReferralCode(code) {
  const normalized = normalizeReferralCode(code);
  if (!referralCodeOk(normalized)) return null;
  const rows = await sql("select id from users where referral_code = ?", [normalized]);
  const id = Number(rows[0]?.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function attachReferral(newUserId, rawCode) {
  const referrerId = await findUserIdByReferralCode(rawCode);
  if (!referrerId || !newUserId) return { attached: false, reason: "invalid" };
  if (Number(referrerId) === Number(newUserId)) return { attached: false, reason: "self" };
  const current = await sql("select referred_by, telegram_user_id from users where id = ?", [newUserId]);
  if (!current[0]) return { attached: false, reason: "missing" };
  if (current[0].referred_by != null && current[0].referred_by !== "") {
    return { attached: false, reason: "already" };
  }
  const telegramId = current[0].telegram_user_id ? String(current[0].telegram_user_id) : "";
  if (telegramId) {
    const clash = await sql(
      "select id from users where telegram_user_id = ? and id <> ? and referred_by is not null",
      [telegramId, newUserId],
    );
    if (clash.length) return { attached: false, reason: "duplicate" };
  }
  await sql(
    "update users set referred_by = ?, updated_at = ? where id = ? and referred_by is null",
    [referrerId, nowIso(), newUserId],
  );
  const check = await sql("select referred_by from users where id = ?", [newUserId]);
  const attached = Number(check[0]?.referred_by) === Number(referrerId);
  return { attached, reason: attached ? "ok" : "race", referrerId };
}

async function invitedCountFor(userId) {
  const row = (await sql("select count(*) as count from users where referred_by = ?", [userId]))[0];
  return Number(row?.count ?? 0);
}

async function redeemedFor(userId) {
  const row = (await sql("select cashback_redeemed from users where id = ?", [userId]))[0];
  return Number(row?.cashback_redeemed ?? 0);
}

export async function listInvitedUsers(userId) {
  return sql(
    "select username, created_at from users where referred_by = ? order by created_at desc, id desc",
    [userId],
  );
}

export async function referralState(userId) {
  const code = await assignReferralCode(userId);
  const invitedCount = await invitedCountFor(userId);
  const redeemedUsd = await redeemedFor(userId);
  const invited = await listInvitedUsers(userId);
  return {
    code,
    ...cashbackSnapshot(invitedCount, redeemedUsd),
    invited: invited.map((row) => ({
      username: row.username,
      createdAt: row.created_at,
    })),
  };
}

export function publicReferralLink(req, code) {
  const forwardedProto = String(req.headers["x-forwarded-proto"] ?? "").split(",")[0].trim();
  const proto = forwardedProto || (req.secure ? "https" : "http");
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost").split(",")[0].trim();
  return `${proto}://${host}/?ref=${encodeURIComponent(code)}`;
}

export async function redeemCashback(userId, amountUsd) {
  const amount = Number(amountUsd);
  if (!Number.isInteger(amount) || amount < REFERRAL_REWARD_USD || amount % REFERRAL_REWARD_USD !== 0) {
    return { ok: false, error: "invalid_amount" };
  }
  return withTransaction(async (tx) => {
    const invitedRow = (await tx("select count(*) as count from users where referred_by = ?", [userId]))[0];
    const userRow = (await tx("select cashback_redeemed from users where id = ?", [userId]))[0];
    if (!userRow) return { ok: false, error: "unauthorized" };
    const snapshot = cashbackSnapshot(invitedRow?.count, userRow.cashback_redeemed);
    if (amount > snapshot.availableUsd) return { ok: false, error: "insufficient_cashback" };
    const nextRedeemed = snapshot.redeemedUsd + amount;
    await tx(
      "update users set cashback_redeemed = ?, updated_at = ? where id = ?",
      [nextRedeemed, nowIso(), userId],
    );
    return {
      ok: true,
      redeemedNow: amount,
      ...cashbackSnapshot(snapshot.invitedCount, nextRedeemed),
    };
  });
}
