import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const engine = process.env.DATABASE_URL ? "postgres" : "sqlite";
if (!process.env.DATABASE_URL) {
  process.env.DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), "ref-db-")), "app.db");
}

const { initDb, sql } = await import("../src/db.js");
const {
  assignReferralCode,
  attachReferral,
  cashbackSnapshot,
  redeemCashback,
  referralState,
} = await import("../src/referral.js");
const { hashPassword } = await import("../src/userAuth.js");
const { nowIso } = await import("../src/db.js");

await initDb();

async function insertUser(username) {
  const hashed = await hashPassword("verify-pass");
  const stamp = nowIso();
  if (engine === "postgres") {
    const inserted = await sql(
      `insert into users (username, username_key, password_hash, password_salt, bio, avatar_edited, telegram_auto_login, cashback_redeemed, created_at, updated_at)
       values (?, ?, ?, ?, ?, false, true, 0, ?, ?)
       returning id`,
      [username, username.toLowerCase(), hashed.hash, hashed.salt, "bio", stamp, stamp],
    );
    return Number(inserted[0].id);
  }
  const id = Number((await sql("select coalesce(max(id), 0) as max_id from users"))[0]?.max_id ?? 0) + 1;
  await sql(
    `insert into users (id, username, username_key, password_hash, password_salt, bio, avatar_edited, telegram_auto_login, cashback_redeemed, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, 0, 1, 0, ?, ?)`,
    [id, username, username.toLowerCase(), hashed.hash, hashed.salt, "bio", stamp, stamp],
  );
  return id;
}

const ownerId = await insertUser(`owner${Date.now()}`);
const code = await assignReferralCode(ownerId);
assert(code.length >= 6, "owner code missing");
assert(await assignReferralCode(ownerId) === code, "code should stay stable");

const self = await attachReferral(ownerId, code);
assert(self.attached === false && self.reason === "self", `self referral ${JSON.stringify(self)}`);

for (const invited of [0, 19, 20, 21, 40]) {
  const snap = cashbackSnapshot(invited, 0);
  if (invited < 20) assert(snap.availableUsd === 0, `${invited} available`);
  if (invited === 20 || invited === 21) assert(snap.availableUsd === 5, `${invited} available`);
  if (invited === 40) assert(snap.availableUsd === 10, "40 available");
}

for (let i = 0; i < 20; i += 1) {
  const childId = await insertUser(`child${Date.now()}${i}`);
  await assignReferralCode(childId);
  const attached = await attachReferral(childId, code);
  assert(attached.attached === true, `attach ${i} failed ${JSON.stringify(attached)}`);
  const again = await attachReferral(childId, code);
  assert(again.attached === false, "duplicate attach should fail");
}

const state = await referralState(ownerId);
assert(state.invitedCount === 20, `db invited ${state.invitedCount}`);
assert(state.availableUsd === 5, `db available ${state.availableUsd}`);
const redeemed = await redeemCashback(ownerId, 5);
assert(redeemed.ok === true, "redeem should work");
assert(redeemed.availableUsd === 0, `after redeem ${redeemed.availableUsd}`);
const tooMuch = await redeemCashback(ownerId, 5);
assert(tooMuch.ok === false, "second redeem should fail");

console.log(`verify-referral-db: ${engine} checks passed`);
