import { dialect, oldPriceTextExpr, priceExpr, priceTextExpr, sql } from "./db.js";
import { decimalFromUnknown } from "./money.js";

const PINNED_FIRST = `case when pin_rank is null or pin_rank <= 0 then 1 else 0 end asc,
  case when pin_rank is null or pin_rank <= 0 then 0 else pin_rank end asc`;

const SORTS = {
  price_asc: `${priceExpr()} asc, username_key asc`,
  price_desc: `${priceExpr()} desc, username_key asc`,
  az: `${PINNED_FIRST}, username_key asc`,
  za: "username_key desc",
};

const PUBLIC_SORTS = new Set(["az", "za", "price_asc", "price_desc"]);

function patternClause(pattern) {
  const lengthExpr = dialect === "postgres" ? "char_length(username_key)" : "length(username_key)";
  if (dialect === "postgres") {
    if (pattern === "L") return "username_key ~ '^[a-z]+$'";
    if (pattern === "N") return "username_key ~ '^[0-9]+$'";
    if (pattern === "NL") {
      return "username_key ~ '^[a-z0-9]{4}$' and char_length(regexp_replace(username_key, '[^a-z]', '', 'g')) = 1 and char_length(regexp_replace(username_key, '[^0-9]', '', 'g')) = 3";
    }
    return "username_key !~ '^[a-z]+$' and username_key !~ '^[0-9]+$'";
  }
  if (pattern === "L") return "username_key not glob '*[^a-z]*'";
  if (pattern === "N") return "username_key not glob '*[^0-9]*'";
  if (pattern === "NL") {
    return `${lengthExpr} = 4 and username_key not glob '*[^a-z0-9]*' and (
      (substr(username_key, 1, 1) glob '[a-z]') +
      (substr(username_key, 2, 1) glob '[a-z]') +
      (substr(username_key, 3, 1) glob '[a-z]') +
      (substr(username_key, 4, 1) glob '[a-z]')
    ) = 1`;
  }
  return "username_key glob '*[^a-z]*' and username_key glob '*[^0-9]*'";
}

export function parseListParams(query, includeSold) {
  const limitRaw = Number(query.limit ?? 48);
  const offsetRaw = Number(query.offset ?? 0);
  const requestedSort = String(query.sort ?? "az");
  const publicRequest = !includeSold;
  const status = String(query.status ?? "");
  const pinned = String(query.pinned ?? "") === "1" || status === "pinned";
  const lenRaw = String(query.len ?? "");
  const patternRaw = String(query.pattern ?? "").toUpperCase();
  return {
    q: String(query.q ?? "").trim().slice(0, 32),
    min: publicRequest ? "" : String(query.min ?? ""),
    max: publicRequest ? "" : String(query.max ?? ""),
    delivery: String(query.delivery ?? ""),
    sort: publicRequest
      ? (PUBLIC_SORTS.has(requestedSort) ? requestedSort : "az")
      : requestedSort,
    status: pinned ? "" : status,
    pinned,
    len: lenRaw === "3" || lenRaw === "4" ? Number(lenRaw) : 0,
    pattern: ["L", "N", "M", "NL"].includes(patternRaw) ? patternRaw : "",
    offset: Number.isFinite(offsetRaw) ? Math.max(0, Math.floor(offsetRaw)) : 0,
    limit: Number.isFinite(limitRaw) ? Math.min(60, Math.max(1, Math.floor(limitRaw))) : 48,
    includeSold,
  };
}

export async function listUsernames(params) {
  const where = [];
  const values = [];

  if (!params.includeSold) {
    where.push("status = 'available'");
  } else if (params.status === "available" || params.status === "sold") {
    values.push(params.status);
    where.push("status = ?");
  }

  if (params.pinned) {
    where.push("pin_rank is not null and pin_rank > 0");
  }

  const lengthExpr = dialect === "postgres" ? "char_length(username_key)" : "length(username_key)";
  if (params.len === 3) {
    where.push(`${lengthExpr} = 3`);
  } else if (params.len === 4) {
    where.push(`${lengthExpr} <> 3`);
  }

  if (params.pattern) {
    where.push(patternClause(params.pattern));
  }

  if (params.q) {
    values.push(`%${params.q.toLowerCase()}%`);
    where.push("username_key like ?");
  }

  const min = decimalFromUnknown(params.min);
  if (min) {
    values.push(min);
    where.push(`${priceExpr()} >= ?`);
  }
  const max = decimalFromUnknown(params.max);
  if (max) {
    values.push(max);
    where.push(`${priceExpr()} <= ?`);
  }

  if (params.delivery === "Instant" || params.delivery === "Manual") {
    values.push(params.delivery);
    where.push("delivery = ?");
  }

  const whereSql = where.length ? `where ${where.join(" and ")}` : "";
  const orderSql = SORTS[params.sort] ?? SORTS.az;
  const total = Number(
    (await sql(`select count(*) as count from usernames ${whereSql}`, values))[0]?.count ?? 0,
  );

  const items = await sql(
    `select id, username, ${priceTextExpr()} as price, price_display,
            ${oldPriceTextExpr()} as old_price, old_price_display, delivery, status, pin_rank
     from usernames
     ${whereSql}
     order by ${orderSql}
     limit ? offset ?`,
    [...values, params.limit, params.offset],
  );

  return {
    items: items.map((row) => ({
      ...row,
      id: Number(row.id),
      price: String(row.price),
      old_price: row.old_price == null ? null : String(row.old_price),
      pin_rank: row.pin_rank == null || Number(row.pin_rank) <= 0 ? null : Number(row.pin_rank),
    })),
    total,
  };
}

export function publicItem(row) {
  return {
    id: row.id,
    username: row.username,
    price: row.price,
    price_display: row.price_display,
    delivery: row.delivery,
    pinned: Number(row.pin_rank) > 0,
  };
}
