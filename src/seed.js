import { readFile } from "node:fs/promises";
import path from "node:path";
import { dialect, nowIso, sql } from "./db.js";
import { applyBulk, exactFromDisplay, formatPriceDisplay, normalizeDecimal } from "./money.js";

const SALE_MARKUP = "40";
const SALE_MARKUP_FLAG = "sale_markup_v1";

async function applySaleMarkupOnce(rows) {
  const flag = (await sql("select value from app_kv where name = ?", [SALE_MARKUP_FLAG]))[0];
  if (flag?.value === "1") return { updated: 0, skipped: true };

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

  await sql(
    "insert into app_kv (name, value) values (?, ?) on conflict (name) do update set value = excluded.value",
    [SALE_MARKUP_FLAG, "1"],
  );
  return { updated, skipped: false };
}

export async function seedUsernames() {
  const file = path.join(process.cwd(), "data", "usernames.json");
  const rows = JSON.parse(await readFile(file, "utf8"));
  const tombstones = new Set(
    (await sql("select username_key from seed_tombstones")).map((row) => row.username_key),
  );

  let inserted = 0;
  const stamp = nowIso();
  for (const row of rows) {
    const key = String(row.username).toLowerCase();
    if (tombstones.has(key)) continue;
    const price = exactFromDisplay(row.price_display, row.price);
    const oldPrice = row.old_price == null ? null : exactFromDisplay(null, row.old_price);
    const result = await sql(
      `insert into usernames (
         id, username, username_key, price, price_display, old_price, old_price_display, delivery, status, created_at, updated_at
       ) values (?, ?, ?, ?, ?, ?, ?, ?, 'available', ?, ?)
       on conflict (username_key) do nothing
       returning id`,
      [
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
      ],
    );
    inserted += result.length;
  }

  if (dialect === "postgres") {
    await sql(
      "select setval(pg_get_serial_sequence('usernames', 'id'), greatest((select coalesce(max(id), 1) from usernames), 1))",
    );
  }

  const markup = await applySaleMarkupOnce(rows);
  const total = Number((await sql("select count(*) as count from usernames"))[0]?.count ?? 0);
  return { inserted, total, source: rows.length, markupUpdated: markup.updated };
}
