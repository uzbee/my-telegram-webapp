const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const password = process.env.ADMIN_PASSWORD || "";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function json(path, options) {
  const res = await fetch(`${base}${path}`, options);
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

const health = await json("/api/health");
assert(health.res.status === 200, `health status ${health.res.status}`);
assert(health.data.ok === true, "health not ok");
assert(health.data.total === 4648, `expected 4648, got ${health.data.total}`);

const all = await json("/api/usernames?limit=60&offset=0&sort=az");
assert(all.res.ok, "list failed");
assert(all.data.total === 4648, `storefront total ${all.data.total}`);
assert(all.data.items.length === 48 || all.data.items.length === 60, "page size");

const search = await json("/api/usernames?q=3q0s");
assert(search.data.items.some((item) => item.username === "3q0s"), "search 3q0s");

const price = await json("/api/usernames?q=hj6b");
assert(price.data.items[0]?.price_display === "$26.22", "exact price $26.22");

const long = await json("/api/usernames?q=lq3m");
assert(long.data.items[0]?.price_display === "$32.749", "exact price $32.749");
assert(long.data.items[0]?.old_price_display === "$1000", "old price preserved");

const range = await json("/api/usernames?min=25&max=50&limit=60");
assert(range.data.items.every((item) => Number(item.price) >= 25 && Number(item.price) <= 50), "price range");

const instant = await json("/api/usernames?delivery=Instant&limit=20");
assert(instant.data.items.every((item) => item.delivery === "Instant"), "instant filter");

const cheap = await json("/api/usernames?sort=price_asc&limit=5");
const expensive = await json("/api/usernames?sort=price_desc&limit=5");
assert(Number(cheap.data.items[0].price) <= Number(cheap.data.items[4].price), "sort cheap");
assert(Number(expensive.data.items[0].price) >= Number(expensive.data.items[4].price), "sort expensive");

const unauth = await fetch(`${base}/api/admin/usernames/1`, {
  method: "PATCH",
  headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
  body: JSON.stringify({ price: "99" }),
});
assert(unauth.status === 401, `unauth write ${unauth.status}`);

if (!password) {
  const login = await fetch(`${base}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ password: "anything" }),
  });
  assert(login.status === 401, "login locked without password");
  console.log("verify: public checks passed; admin password unset");
  process.exit(0);
}

const login = await fetch(`${base}/api/admin/login`, {
  method: "POST",
  headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
  body: JSON.stringify({ password }),
});
assert(login.status === 200, `login ${login.status}`);
const cookie = login.headers.get("set-cookie");
assert(cookie && cookie.includes("HttpOnly"), "httponly cookie");

const original = price.data.items[0];
const edited = await fetch(`${base}/api/admin/usernames/${original.id}`, {
  method: "PATCH",
  headers: {
    "content-type": "application/json",
    cookie,
    "sec-fetch-site": "same-origin",
  },
  body: JSON.stringify({ price: "26.99" }),
});
assert(edited.ok, "edit failed");
const after = await json("/api/usernames?q=hj6b");
assert(after.data.items[0].price_display === "$26.99", "storefront did not update");

const restored = await fetch(`${base}/api/admin/usernames/${original.id}`, {
  method: "PATCH",
  headers: {
    "content-type": "application/json",
    cookie,
    "sec-fetch-site": "same-origin",
  },
  body: JSON.stringify({ price: "26.22", old_price: "" }),
});
assert(restored.ok, "restore failed");
const back = await json("/api/usernames?q=hj6b");
assert(back.data.items[0].price_display === "$26.22", "price not restored");

console.log("verify: all checks passed");
