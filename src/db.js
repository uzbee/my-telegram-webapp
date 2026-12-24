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

async function migrate() {
  if (dialect === "postgres") {
    await exec(`
      create table if not exists usernames (
        id bigserial primary key,
        username text not null,
        username_key text not null unique,
        price numeric(12,3) not null,
        price_display text not null,
        old_price numeric(12,3),
        old_price_display text,
        delivery text not null check (delivery in ('Instant', 'Manual')),
        status text not null default 'available' check (status in ('available', 'sold')),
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
    `);
    return;
  }

  await exec(`
    create table if not exists usernames (
      id integer primary key,
      username text not null,
      username_key text not null unique,
      price text not null,
      price_display text not null,
      old_price text,
      old_price_display text,
      delivery text not null check (delivery in ('Instant', 'Manual')),
      status text not null default 'available' check (status in ('available', 'sold')),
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
  `);
}

export function priceExpr() {
  return dialect === "postgres" ? "price::numeric" : "cast(price as real)";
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
