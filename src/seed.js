import { readFile } from "node:fs/promises";
import path from "node:path";
import { dialect, nowIso, sql } from "./db.js";
import { exactFromDisplay, formatPriceDisplay } from "./money.js";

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

  const total = Number((await sql("select count(*) as count from usernames"))[0]?.count ?? 0);
  return { inserted, total, source: rows.length };
}
