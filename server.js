import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import {
  adminPassword,
  adminPasswordConfigured,
  clearLoginFailures,
  clearSessionCookie,
  clientIp,
  createSession,
  destroySession,
  ensureSessionSecret,
  loginAllowed,
  passwordsMatch,
  readCookie,
  recordLoginFailure,
  requireAdmin,
  requireWriteOrigin,
  SESSION_COOKIE,
  sessionIsValid,
  setSessionCookie,
} from "./src/auth.js";
import { dialect, initDb, nowIso, sql, storageInfo } from "./src/db.js";
import { applyBulk, decimalFromUnknown, formatPriceDisplay } from "./src/money.js";
import { listUsernames, parseListParams, publicItem } from "./src/query.js";
import { seedUsernames } from "./src/seed.js";
import {
  adminTelegramId,
  botToken,
  isAdminButtonMatch,
  isAdminLoginMatch,
  verifyTelegramInitData,
} from "./src/telegramAuth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));

let ready = false;
let seedInfo = { total: 0, source: 0 };

function usernameOk(value) {
  return typeof value === "string" && /^[A-Za-z0-9._]{1,30}$/.test(value);
}

function deliveryOk(value) {
  return value === "Instant" || value === "Manual";
}

function statusOk(value) {
  return value === "available" || value === "sold";
}

async function nextId() {
  const row = (await sql("select coalesce(max(id), 0) as max_id from usernames"))[0];
  return Number(row?.max_id ?? 0) + 1;
}

async function getById(id) {
  const rows = await sql(
    `select id, username, username_key, price, price_display, old_price, old_price_display, delivery, status
     from usernames where id = ?`,
    [id],
  );
  return rows[0] ?? null;
}

app.get("/api/health", async (_req, res) => {
  if (!ready) {
    return res.status(503).json({ ok: false, status: "starting" });
  }
  const total = Number((await sql("select count(*) as count from usernames"))[0]?.count ?? 0);
  res.status(200).json({
    ok: true,
    status: "ok",
    total,
    storage: storageInfo().engine,
  });
});

app.get("/api/usernames", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const params = parseListParams(req.query, false);
  const result = await listUsernames(params);
  res.json({
    items: result.items.map(publicItem),
    total: result.total,
    offset: params.offset,
    limit: params.limit,
  });
});

function telegramCheckPayload(initData) {
  const token = botToken();
  const telegramConfigured = token !== "";
  const idConfigured = adminTelegramId() !== "";
  const denied = {
    isAdmin: false,
    autoLoginEnabled: false,
    telegramConfigured,
    idConfigured,
  };
  if (!telegramConfigured || typeof initData !== "string" || initData.trim() === "") {
    return denied;
  }
  const verified = verifyTelegramInitData(initData, token);
  if (!verified.ok) return denied;
  return {
    isAdmin: isAdminButtonMatch(verified.user),
    autoLoginEnabled: isAdminLoginMatch(verified.user),
    telegramConfigured,
    idConfigured,
  };
}

app.post("/api/telegram/check", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const initData = typeof req.body?.initData === "string" ? req.body.initData : "";
  res.json(telegramCheckPayload(initData));
});

app.post("/api/admin/telegram-login", requireWriteOrigin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const ip = clientIp(req);
  if (!(await loginAllowed(ip))) {
    return res.status(429).json({ error: "too_many_attempts" });
  }

  const token = botToken();
  const initData = typeof req.body?.initData === "string" ? req.body.initData : "";
  const verified = token ? verifyTelegramInitData(initData, token) : { ok: false };
  if (!verified.ok || !isAdminLoginMatch(verified.user)) {
    await recordLoginFailure(ip);
    return res.status(401).json({ error: "unauthorized" });
  }

  await clearLoginFailures(ip);
  const session = await createSession();
  setSessionCookie(req, res, session.token, session.expiresAt);
  res.json({ ok: true });
});

app.get("/api/admin/session", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const authed = await sessionIsValid(readCookie(req, SESSION_COOKIE));
  res.json({
    authenticated: authed,
    passwordConfigured: adminPasswordConfigured(),
  });
});

app.post("/api/admin/login", requireWriteOrigin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!adminPasswordConfigured()) {
    return res.status(401).json({ error: "unauthorized" });
  }
  const ip = clientIp(req);
  if (!(await loginAllowed(ip))) {
    return res.status(429).json({ error: "too_many_attempts" });
  }
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const expected = adminPassword();
  const dummy = "0".repeat(Math.max(expected.length, 16));
  const matched = passwordsMatch(password, expected || dummy) && expected !== "";
  if (!matched) {
    await recordLoginFailure(ip);
    return res.status(401).json({ error: "unauthorized" });
  }
  await clearLoginFailures(ip);
  const session = await createSession();
  setSessionCookie(req, res, session.token, session.expiresAt);
  res.json({ ok: true });
});

app.post("/api/admin/logout", requireWriteOrigin, async (req, res) => {
  await destroySession(readCookie(req, SESSION_COOKIE));
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get("/api/admin/usernames", requireAdmin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const params = parseListParams(req.query, true);
  const result = await listUsernames(params);
  res.json(result);
});

app.post("/api/admin/usernames", requireWriteOrigin, requireAdmin, async (req, res) => {
  const username = String(req.body?.username ?? "").trim();
  const price = decimalFromUnknown(req.body?.price);
  const oldPrice = req.body?.old_price === "" || req.body?.old_price == null
    ? null
    : decimalFromUnknown(req.body.old_price);
  const delivery = req.body?.delivery ?? "Instant";
  const status = req.body?.status ?? "available";
  if (!usernameOk(username) || !price || (req.body?.old_price && !oldPrice) || !deliveryOk(delivery) || !statusOk(status)) {
    return res.status(400).json({ error: "invalid_input" });
  }
  const existing = await sql("select id from usernames where username_key = ?", [username.toLowerCase()]);
  if (existing.length) return res.status(409).json({ error: "exists" });
  const id = dialect === "postgres" ? null : await nextId();
  const stamp = nowIso();
  if (dialect === "postgres") {
    const inserted = await sql(
      `insert into usernames (username, username_key, price, price_display, old_price, old_price_display, delivery, status, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       returning id`,
      [
        username,
        username.toLowerCase(),
        price,
        formatPriceDisplay(price),
        oldPrice,
        oldPrice ? formatPriceDisplay(oldPrice) : null,
        delivery,
        status,
        stamp,
        stamp,
      ],
    );
    return res.status(201).json({ id: Number(inserted[0].id) });
  }
  await sql(
    `insert into usernames (id, username, username_key, price, price_display, old_price, old_price_display, delivery, status, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      username,
      username.toLowerCase(),
      price,
      formatPriceDisplay(price),
      oldPrice,
      oldPrice ? formatPriceDisplay(oldPrice) : null,
      delivery,
      status,
      stamp,
      stamp,
    ],
  );
  res.status(201).json({ id });
});

app.patch("/api/admin/usernames/:id", requireWriteOrigin, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "invalid_input" });
  const current = await getById(id);
  if (!current) return res.status(404).json({ error: "not_found" });

  const username = req.body?.username == null ? current.username : String(req.body.username).trim();
  const price = req.body?.price == null ? String(current.price) : decimalFromUnknown(req.body.price);
  let oldPrice = current.old_price == null ? null : String(current.old_price);
  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, "old_price")) {
    oldPrice = req.body.old_price === "" || req.body.old_price == null ? null : decimalFromUnknown(req.body.old_price);
  }
  const delivery = req.body?.delivery ?? current.delivery;
  const status = req.body?.status ?? current.status;
  if (!usernameOk(username) || !price || (oldPrice !== null && !decimalFromUnknown(oldPrice)) || !deliveryOk(delivery) || !statusOk(status)) {
    return res.status(400).json({ error: "invalid_input" });
  }
  const clash = await sql("select id from usernames where username_key = ? and id <> ?", [
    username.toLowerCase(),
    id,
  ]);
  if (clash.length) return res.status(409).json({ error: "exists" });

  await sql(
    `update usernames
     set username = ?, username_key = ?, price = ?, price_display = ?, old_price = ?, old_price_display = ?,
         delivery = ?, status = ?, updated_at = ?
     where id = ?`,
    [
      username,
      username.toLowerCase(),
      price,
      formatPriceDisplay(price),
      oldPrice,
      oldPrice ? formatPriceDisplay(oldPrice) : null,
      delivery,
      status,
      nowIso(),
      id,
    ],
  );
  const updated = await getById(id);
  res.json({
    id,
    username: updated.username,
    price: String(updated.price),
    price_display: updated.price_display,
    old_price: updated.old_price == null ? null : String(updated.old_price),
    old_price_display: updated.old_price_display,
    delivery: updated.delivery,
    status: updated.status,
  });
});

app.delete("/api/admin/usernames/:id", requireWriteOrigin, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "invalid_input" });
  const current = await getById(id);
  if (!current) return res.status(404).json({ error: "not_found" });
  await sql("delete from usernames where id = ?", [id]);
  await sql(
    "insert into seed_tombstones (username_key, deleted_at) values (?, ?) on conflict (username_key) do nothing",
    [current.username_key, nowIso()],
  );
  res.json({ ok: true });
});

async function bulkPreview(body) {
  const min = decimalFromUnknown(body?.min);
  const max = decimalFromUnknown(body?.max);
  const mode = body?.mode;
  const amount = decimalFromUnknown(body?.amount) ?? (mode === "percent" && /^-?\d+(\.\d{1,3})?$/.test(String(body?.amount ?? ""))
    ? String(body.amount)
    : null);
  if (!min || !max || !["add", "subtract", "percent"].includes(mode) || amount == null) {
    return { error: "invalid_input" };
  }
  const rows = await sql(
    `select id, username, price, price_display from usernames
     where ${dialect === "postgres" ? "price::numeric" : "cast(price as real)"} >= ?
       and ${dialect === "postgres" ? "price::numeric" : "cast(price as real)"} <= ?
     order by id asc`,
    [min, max],
  );
  const changes = rows.map((row) => {
    const next = applyBulk(String(row.price), mode, amount);
    return {
      id: Number(row.id),
      username: row.username,
      from: row.price_display,
      to: formatPriceDisplay(next),
      next,
    };
  });
  return { count: changes.length, sample: changes.slice(0, 8), changes };
}

app.post("/api/admin/bulk/preview", requireWriteOrigin, requireAdmin, async (req, res) => {
  const preview = await bulkPreview(req.body ?? {});
  if (preview.error) return res.status(400).json({ error: preview.error });
  res.json({ count: preview.count, sample: preview.sample });
});

app.post("/api/admin/bulk/apply", requireWriteOrigin, requireAdmin, async (req, res) => {
  if (req.body?.confirm !== true) return res.status(400).json({ error: "confirm_required" });
  const preview = await bulkPreview(req.body ?? {});
  if (preview.error) return res.status(400).json({ error: preview.error });
  const stamp = nowIso();
  for (const change of preview.changes) {
    await sql("update usernames set price = ?, price_display = ?, updated_at = ? where id = ?", [
      change.next,
      change.to,
      stamp,
      change.id,
    ]);
  }
  res.json({ ok: true, updated: preview.count });
});

app.get("/admin", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.use(express.static(path.join(__dirname, "public"), { index: "index.html", extensions: ["html"] }));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "server_error" });
});

async function start() {
  await initDb();
  await ensureSessionSecret();
  seedInfo = await seedUsernames();
  ready = true;
  app.listen(PORT, HOST, () => {
    console.log(`Username bozori ${HOST}:${PORT} da ishga tushdi`);
    console.log(`Seed: ${seedInfo.total} ta yozuv (${storageInfo().engine})`);
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
