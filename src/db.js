import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
export const dialect = databaseUrl ? "postgres" : "sqlite";

let sqlite;
let pool;

function sqlitePath() {
  const configured = process.env.DB_PATH?.trim();
  return configured || path.join(process.cwd(), "data", "app.db");
}

function toPostgresPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

export async function initDb() {
  if (dialect === "postgres") {
    pool = new pg.Pool({ connectionString: databaseUrl, max: 5 });
    await pool.query("select 1");
  } else {
    const file = sqlitePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    sqlite = new DatabaseSync(file);
    sqlite.exec("pragma journal_mode = WAL");
    sqlite.exec("pragma foreign_keys = ON");
  }
  await migrate();
}

export async function sql(text, params = []) {
  if (dialect === "postgres") {
    const result = await pool.query(toPostgresPlaceholders(text), params);
    return result.rows;
  }
  const statement = sqlite.prepare(text);
  const trimmed = text.trim().toLowerCase();
  if (trimmed.startsWith("select") || trimmed.startsWith("with") || /\breturning\b/i.test(text)) {
    return statement.all(...params);
  }
  statement.run(...params);
  return [];
}

export async function exec(text) {
  if (dialect === "postgres") {
    await pool.query(text);
    return;
  }
  sqlite.exec(text);
}

export async function withTransaction(fn) {
  if (dialect === "postgres") {
    const client = await pool.connect();
    const txSql = async (text, params = []) => {
      const result = await client.query(toPostgresPlaceholders(text), params);
      return result.rows;
    };
    try {
      await client.query("begin");
      const result = await fn(txSql);
      await client.query("commit");
      return result;
    } catch (error) {
      try {
        await client.query("rollback");
      } catch {
        // Keep the original failure.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  sqlite.exec("begin");
  try {
    const result = await fn(sql);
    sqlite.exec("commit");
    return result;
  } catch (error) {
    sqlite.exec("rollback");
    throw error;
  }
}

async function migrate() {
  if (dialect === "postgres") {
    await exec(`
      create table if not exists usernames (
        id bigserial primary key,
        username text not null,
        username_key text not null unique,
        price numeric(12,3),
        price_display text not null,
        old_price numeric(12,3),
        old_price_display text,
        delivery text not null check (delivery in ('Instant', 'Manual')),
        status text not null default 'available' check (status in ('available', 'sold')),
        pin_rank integer,
        is_premium boolean not null default false,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      create index if not exists usernames_price_idx on usernames (price);
      create index if not exists usernames_status_idx on usernames (status);
      create table if not exists seed_tombstones (
        username_key text primary key,
        deleted_at timestamptz not null default now()
      );
      create table if not exists app_kv (
        name text primary key,
        value text not null
      );
      create table if not exists admin_sessions (
        token_hash text primary key,
        expires_at timestamptz not null
      );
      create table if not exists admin_login_attempts (
        ip text primary key,
        attempts integer not null default 0,
        window_started_at timestamptz not null default now()
      );
      create table if not exists payment_methods (
        id text primary key,
        label text not null,
        kind text not null,
        value text not null,
        note text not null default '',
        logo text not null,
        enabled integer not null default 1,
        sort_order integer not null default 0,
        updated_at text
      );
      create table if not exists users (
        id bigserial primary key,
        username text not null,
        username_key text not null unique,
        password_hash text not null,
        password_salt text not null,
        bio text not null default '',
        avatar_data text,
        avatar_edited boolean not null default false,
        telegram_user_id text,
        telegram_auto_login boolean not null default true,
        referral_code text,
        referred_by bigint,
        cashback_redeemed integer not null default 0,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      create table if not exists user_sessions (
        token_hash text primary key,
        user_id bigint not null references users(id) on delete cascade,
        expires_at timestamptz not null
      );
      create index if not exists user_sessions_user_idx on user_sessions (user_id);
      create table if not exists user_login_attempts (
        ip text primary key,
        attempts integer not null default 0,
        window_started_at timestamptz not null default now()
      );
      create table if not exists user_highlights (
        id bigserial primary key,
        user_id bigint not null references users(id) on delete cascade,
        slot integer not null check (slot >= 1 and slot <= 3),
        image_data text not null,
        created_at timestamptz not null default now(),
        unique (user_id, slot)
      );
    `);
    await exec("alter table usernames add column if not exists pin_rank integer");
    await exec("alter table usernames add column if not exists is_premium boolean not null default false");
    await exec("alter table usernames alter column price drop not null");
    await exec("create index if not exists usernames_premium_idx on usernames (is_premium)");
    await exec("alter table users add column if not exists telegram_user_id text");
    await exec("alter table users add column if not exists telegram_auto_login boolean not null default true");
    await exec("create unique index if not exists users_telegram_user_id_uidx on users (telegram_user_id) where telegram_user_id is not null");
    await migrateReferralColumns();
    return;
  }

  await exec(`
    create table if not exists usernames (
      id integer primary key,
      username text not null,
      username_key text not null unique,
      price text,
      price_display text not null,
      old_price text,
      old_price_display text,
      delivery text not null check (delivery in ('Instant', 'Manual')),
      status text not null default 'available' check (status in ('available', 'sold')),
      pin_rank integer,
      is_premium integer not null default 0,
      created_at text not null,
      updated_at text not null
    );
    create index if not exists usernames_price_idx on usernames (price);
    create index if not exists usernames_status_idx on usernames (status);
    create table if not exists seed_tombstones (
      username_key text primary key,
      deleted_at text not null
    );
    create table if not exists app_kv (
      name text primary key,
      value text not null
    );
    create table if not exists admin_sessions (
      token_hash text primary key,
      expires_at text not null
    );
    create table if not exists admin_login_attempts (
      ip text primary key,
      attempts integer not null default 0,
      window_started_at text not null
    );
    create table if not exists payment_methods (
      id text primary key,
      label text not null,
      kind text not null,
      value text not null,
      note text not null default '',
      logo text not null,
      enabled integer not null default 1,
      sort_order integer not null default 0,
      updated_at text
    );
    create table if not exists users (
      id integer primary key,
      username text not null,
      username_key text not null unique,
      password_hash text not null,
      password_salt text not null,
      bio text not null default '',
      avatar_data text,
      avatar_edited integer not null default 0,
      telegram_user_id text,
      telegram_auto_login integer not null default 1,
      referral_code text,
      referred_by integer,
      cashback_redeemed integer not null default 0,
      created_at text not null,
      updated_at text not null
    );
    create table if not exists user_sessions (
      token_hash text primary key,
      user_id integer not null,
      expires_at text not null
    );
    create index if not exists user_sessions_user_idx on user_sessions (user_id);
    create table if not exists user_login_attempts (
      ip text primary key,
      attempts integer not null default 0,
      window_started_at text not null
    );
    create table if not exists user_highlights (
      id integer primary key,
      user_id integer not null,
      slot integer not null check (slot >= 1 and slot <= 3),
      image_data text not null,
      created_at text not null,
      unique (user_id, slot)
    );
  `);

  const columns = await sql("select name, \"notnull\" as not_null from pragma_table_info('usernames')");
  if (!columns.some((column) => column.name === "pin_rank")) {
    await exec("alter table usernames add column pin_rank integer");
  }
  if (!columns.some((column) => column.name === "is_premium")) {
    await exec("alter table usernames add column is_premium integer not null default 0");
  }
  const priceColumn = columns.find((column) => column.name === "price");
  if (priceColumn && Number(priceColumn.not_null) === 1) {
    await rebuildSqliteUsernamesNullablePrice();
  }
  await exec("create index if not exists usernames_premium_idx on usernames (is_premium)");

  const userColumns = await sql("select name from pragma_table_info('users')");
  if (!userColumns.some((column) => column.name === "telegram_user_id")) {
    await exec("alter table users add column telegram_user_id text");
  }
  if (!userColumns.some((column) => column.name === "telegram_auto_login")) {
    await exec("alter table users add column telegram_auto_login integer not null default 1");
  }
  await exec("create unique index if not exists users_telegram_user_id_uidx on users (telegram_user_id) where telegram_user_id is not null");
  await migrateReferralColumns();
}

async function migrateReferralColumns() {
  if (dialect === "postgres") {
    await exec("alter table users add column if not exists referral_code text");
    await exec("alter table users add column if not exists referred_by bigint");
    await exec("alter table users add column if not exists cashback_redeemed integer not null default 0");
  } else {
    const userColumns = await sql("select name from pragma_table_info('users')");
    if (!userColumns.some((column) => column.name === "referral_code")) {
      await exec("alter table users add column referral_code text");
    }
    if (!userColumns.some((column) => column.name === "referred_by")) {
      await exec("alter table users add column referred_by integer");
    }
    if (!userColumns.some((column) => column.name === "cashback_redeemed")) {
      await exec("alter table users add column cashback_redeemed integer not null default 0");
    }
  }
  const { backfillReferralCodes } = await import("./referral.js");
  await backfillReferralCodes();
  await exec("create unique index if not exists users_referral_code_uidx on users (referral_code)");
  await exec("create index if not exists users_referred_by_idx on users (referred_by)");
}

async function rebuildSqliteUsernamesNullablePrice() {
  await exec(`
    create table usernames_nullable_price (
      id integer primary key,
      username text not null,
      username_key text not null unique,
      price text,
      price_display text not null,
      old_price text,
      old_price_display text,
      delivery text not null check (delivery in ('Instant', 'Manual')),
      status text not null default 'available' check (status in ('available', 'sold')),
      pin_rank integer,
      is_premium integer not null default 0,
      created_at text not null,
      updated_at text not null
    );
    insert into usernames_nullable_price (
      id, username, username_key, price, price_display, old_price, old_price_display,
      delivery, status, pin_rank, is_premium, created_at, updated_at
    )
    select
      id, username, username_key, price, price_display, old_price, old_price_display,
      delivery, status, pin_rank, coalesce(is_premium, 0), created_at, updated_at
    from usernames;
    drop table usernames;
    alter table usernames_nullable_price rename to usernames;
    create index if not exists usernames_price_idx on usernames (price);
    create index if not exists usernames_status_idx on usernames (status);
    create index if not exists usernames_premium_idx on usernames (is_premium);
  `);
}

export function priceExpr() {
  return dialect === "postgres" ? "price::numeric" : "cast(price as real)";
}

export function unpricedExpr() {
  return dialect === "postgres"
    ? "case when price is null then 1 else 0 end"
    : "case when price is null or trim(price) = '' then 1 else 0 end";
}

export function pricedClause() {
  return dialect === "postgres"
    ? "price is not null"
    : "price is not null and trim(price) <> ''";
}

export function premiumFlag(value) {
  return dialect === "postgres" ? Boolean(value) : (value ? 1 : 0);
}

export function isPremiumValue(value) {
  return value === true || value === 1 || value === "1" || value === "t" || value === "true";
}

export function priceTextExpr() {
  return dialect === "postgres" ? "price::text" : "price";
}

export function oldPriceTextExpr() {
  return dialect === "postgres" ? "old_price::text" : "old_price";
}

export function nowIso() {
  return new Date().toISOString();
}

export function storageInfo() {
  if (dialect === "postgres") {
    return { engine: "postgres", path: null };
  }
  return { engine: "sqlite", path: sqlitePath() };
}
