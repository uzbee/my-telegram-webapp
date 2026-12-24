import { readFile } from "node:fs/promises";
import path from "node:path";
import { dialect, nowIso, sql, withTransaction } from "./db.js";
import { applyBulk, exactFromDisplay, formatPriceDisplay, normalizeDecimal } from "./money.js";
import { DEFAULT_PAYMENT_METHODS } from "./paymentDefaults.js";

const SALE_MARKUP = "40";
const SALE_MARKUP_FLAG = "sale_markup_v1";
const SEED_VERSION_FLAG = "seed_version";
const SEED_VERSION = "ig4_v1";
const BATCH_SIZE = 250;

async function kvGet(name) {
  return (await sql("select value from app_kv where name = ?", [name]))[0]?.value ?? null;
}

async function kvSet(name, value) {
  await sql(
    "insert into app_kv (name, value) values (?, ?) on conflict (name) do update set value = excluded.value",
    [name, value],
  );
}

async function applySaleMarkupOnce(rows) {
  const flag = await kvGet(SALE_MARKUP_FLAG);
  if (flag === "1") return { updated: 0, skipped: true };

  const seedByKey = new Map(
    rows.map((row) => [String(row.username).toLowerCase(), row]),
  );
  const existing = await sql("select id, username_key, price from usernames");
  const stamp = nowIso();
  let updated = 0;

  for (const row of existing) {
    const seed = seedByKey.get(row.username_key);
    if (!seed) continue;
    const salePrice = exactFromDisplay(seed.price_display, seed.price);
    const current = normalizeDecimal(String(row.price));
    if (current === salePrice) continue;
    const previousBase = applyBulk(salePrice, "subtract", SALE_MARKUP);
    if (current !== previousBase) continue;
    await sql(
      "update usernames set price = ?, price_display = ?, updated_at = ? where id = ?",
      [salePrice, seed.price_display || formatPriceDisplay(salePrice), stamp, row.id],
    );
    updated += 1;
  }

  await kvSet(SALE_MARKUP_FLAG, "1");
  return { updated, skipped: false };
}

export async function seedPaymentMethods() {
  const stamp = nowIso();
  for (const row of DEFAULT_PAYMENT_METHODS) {
    await sql(
      `insert into payment_methods (id, label, kind, value, note, logo, enabled, sort_order, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (id) do nothing`,
      [row.id, row.label, row.kind, row.value, row.note, row.logo, row.enabled, row.sort_order, stamp],
    );
  }
}

function usernameInsertSql(count) {
  const placeholders = Array.from({ length: count }, () => "(?, ?, ?, ?, ?, ?, ?, ?, 'available', ?, ?)").join(", ");
  return `insert into usernames (
      id, username, username_key, price, price_display, old_price, old_price_display, delivery, status, created_at, updated_at
    ) values ${placeholders}
    on conflict (username_key) do nothing
    returning id`;
}

async function insertUsernameBatches(rows, tombstones) {
  const stamp = nowIso();
  const pending = [];
  for (const row of rows) {
    const key = String(row.username).toLowerCase();
    if (tombstones.has(key)) continue;
    const price = exactFromDisplay(row.price_display, row.price);
    const oldPrice = row.old_price == null ? null : exactFromDisplay(null, row.old_price);
    pending.push([
      row.id,
      row.username,
      key,
      price,
      row.price_display || formatPriceDisplay(price),
      oldPrice,
      oldPrice ? formatPriceDisplay(oldPrice) : null,
      row.delivery,
      stamp,
      stamp,
    ]);
  }

  let inserted = 0;
  await withTransaction(async (txSql) => {
    for (let index = 0; index < pending.length; index += BATCH_SIZE) {
      const batch = pending.slice(index, index + BATCH_SIZE);
      const result = await txSql(usernameInsertSql(batch.length), batch.flat());
      inserted += result.length;
    }
  });
  return inserted;
}

export async function seedUsernames() {
  const started = Date.now();
  await seedPaymentMethods();

  const marker = await kvGet(SEED_VERSION_FLAG);
  if (marker === SEED_VERSION) {
    const total = Number((await sql("select count(*) as count from usernames"))[0]?.count ?? 0);
    console.log("seed: skipped (already seeded)");
    return { inserted: 0, total, source: 0, markupUpdated: 0, skipped: true };
  }

  const totalExisting = Number((await sql("select count(*) as count from usernames"))[0]?.count ?? 0);
  const markupFlag = await kvGet(SALE_MARKUP_FLAG);
  if (totalExisting > 0 && markupFlag === "1") {
    await kvSet(SEED_VERSION_FLAG, SEED_VERSION);
    console.log("seed: skipped (already seeded)");
    return { inserted: 0, total: totalExisting, source: 0, markupUpdated: 0, skipped: true };
  }

  const file = path.join(process.cwd(), "data", "usernames.json");
  const rows = JSON.parse(await readFile(file, "utf8"));
  const tombstones = new Set(
    (await sql("select username_key from seed_tombstones")).map((row) => row.username_key),
  );

  const inserted = await insertUsernameBatches(rows, tombstones);

  if (dialect === "postgres") {
    await sql(
      "select setval(pg_get_serial_sequence('usernames', 'id'), greatest((select coalesce(max(id), 1) from usernames), 1))",
    );
  }

  const markup = await applySaleMarkupOnce(rows);
  await kvSet(SEED_VERSION_FLAG, SEED_VERSION);
  const total = Number((await sql("select count(*) as count from usernames"))[0]?.count ?? 0);
  console.log(`seed: inserted ${inserted} rows in ${Date.now() - started}ms`);
  return { inserted, total, source: rows.length, markupUpdated: markup.updated, skipped: false };
}
