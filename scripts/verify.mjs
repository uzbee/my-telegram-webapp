const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const password = process.env.ADMIN_PASSWORD || "";
const PRICE_KEYS = ["price", "price_display", "old_price", "old_price_display"];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function json(path, options) {
  const res = await fetch(`${base}${path}`, options);
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

async function text(path) {
  const res = await fetch(`${base}${path}`);
  return { res, body: await res.text() };
}

function assertNoPriceFields(item, label) {
  for (const key of PRICE_KEYS) {
    assert(!(key in item), `${label} leaked ${key}`);
  }
}

const health = await json("/api/health");
assert(health.res.status === 200, `health status ${health.res.status}`);
assert(health.data.ok === true, "health not ok");
assert(health.data.total === 4648, `expected 4648, got ${health.data.total}`);

const all = await json("/api/usernames?limit=60&offset=0&sort=az");
assert(all.res.ok, "list failed");
assert(all.data.total === 4648, `storefront total ${all.data.total}`);
assert(all.data.items.length === 48 || all.data.items.length === 60, "page size");
all.data.items.forEach((item, index) => {
  assertNoPriceFields(item, `list item ${index}`);
  assert(
    Object.keys(item).sort().join(",") === "delivery,id,username",
    `public item keys ${Object.keys(item).join(",")}`,
  );
});

const search = await json("/api/usernames?q=3q0s");
assert(search.data.items.some((item) => item.username === "3q0s"), "search 3q0s");
search.data.items.forEach((item, index) => assertNoPriceFields(item, `search item ${index}`));

const named = await json("/api/usernames?q=hj6b");
assert(named.data.items[0]?.username === "hj6b", "search hj6b");
assertNoPriceFields(named.data.items[0], "hj6b");

const long = await json("/api/usernames?q=lq3m");
assert(long.data.items[0]?.username === "lq3m", "search lq3m");
assertNoPriceFields(long.data.items[0], "lq3m");

const range = await json("/api/usernames?min=25&max=50&limit=60");
assert(range.data.total === 4648, `public min/max should be ignored, got ${range.data.total}`);
range.data.items.forEach((item, index) => assertNoPriceFields(item, `range item ${index}`));

const instant = await json("/api/usernames?delivery=Instant&limit=20");
assert(instant.data.items.every((item) => item.delivery === "Instant"), "instant filter");
instant.data.items.forEach((item, index) => {
  assertNoPriceFields(item, `instant item ${index}`);
  assert(
    Object.keys(item).sort().join(",") === "delivery,id,username",
    `public instant keys ${Object.keys(item).join(",")}`,
  );
});

const az = await json("/api/usernames?sort=az&limit=5");
const cheap = await json("/api/usernames?sort=price_asc&limit=5");
const expensive = await json("/api/usernames?sort=price_desc&limit=5");
assert(
  cheap.data.items.map((item) => item.username).join(",") === az.data.items.map((item) => item.username).join(","),
  "public price_asc should fall back to A-Z",
);
assert(
  expensive.data.items.map((item) => item.username).join(",") === az.data.items.map((item) => item.username).join(","),
  "public price_desc should fall back to A-Z",
);

const storefront = await text("/");
assert(storefront.res.ok, "storefront html failed");
assert(!storefront.body.includes("$25"), "storefront html still shows $25");
assert(!storefront.body.includes("Eng arzon"), "storefront still has price sort");
assert(!storefront.body.includes("priceChips"), "storefront still has price chips");
assert(!storefront.body.includes("themeToggle"), "storefront still has theme toggle");
assert(storefront.body.includes("A–Z"), "storefront missing A-Z sort");
assert(storefront.body.includes("Raqamli Mahsulot"), "storefront missing new brand");
assert(storefront.body.includes("hursandmiz"), "storefront missing new subtitle");
assert(!storefront.body.includes("Username Bozori"), "storefront still uses old brand");
assert(!storefront.body.includes("deliveryChips"), "storefront still has delivery chips");
assert(!storefront.body.includes("Instant"), "storefront still shows Instant");
assert(!storefront.body.includes("Manual"), "storefront still shows Manual");
assert(storefront.body.includes("Uzcard"), "storefront missing Uzcard");
assert(storefront.body.includes("Humo"), "storefront missing Humo");
assert(storefront.body.includes("Visa"), "storefront missing Visa");
assert(storefront.body.includes("Mastercard"), "storefront missing Mastercard");
assert(storefront.body.includes("BTC"), "storefront missing BTC");
assert(storefront.body.includes("USDT"), "storefront missing USDT");
assert(storefront.body.includes("max=1 soat"), "storefront missing payment warning");
assert(storefront.body.includes("o222"), "storefront missing premium o222");
assert(storefront.body.includes("77xx"), "storefront missing premium 77xx");
assert(storefront.body.includes("c77r"), "storefront missing premium c77r");

const storeJs = await text("/store.js");
assert(!storeJs.body.includes("price_display"), "store.js still reads price_display");
assert(storeJs.body.includes("Screenshot yuboraman."), "contact text missing");
assert(!storeJs.body.includes("(${price})"), "contact text still includes price");

const paymentsJs = await text("/payments.js");
assert(paymentsJs.body.includes("8600 1234 5678 0001"), "demo uzcard missing");
assert(paymentsJs.body.includes("DEMO"), "payments config missing DEMO notes");

const styles = await text("/styles.css");
assert(styles.body.includes("repeat(4, minmax(0, 1fr))"), "storefront grid is not 4 columns");
assert(styles.body.includes("#0b0b0d"), "black gold background missing");
assert(styles.body.includes("#d4af37"), "gold accent missing");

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

const adminList = await json("/api/admin/usernames?q=hj6b", { headers: { cookie } });
assert(adminList.res.ok, "admin list failed");
const original = adminList.data.items[0];
assert(original?.username === "hj6b", "admin search hj6b");
assert(original.price_display === "$26.22", "admin still exposes exact price $26.22");

const adminLong = await json("/api/admin/usernames?q=lq3m", { headers: { cookie } });
assert(adminLong.data.items[0]?.price_display === "$32.749", "admin exact price $32.749");
assert(adminLong.data.items[0]?.old_price_display === "$1000", "admin old price preserved");

const adminRange = await json("/api/admin/usernames?min=25&max=50&limit=60", { headers: { cookie } });
assert(adminRange.data.items.every((item) => Number(item.price) >= 25 && Number(item.price) <= 50), "admin price range");

const adminCheap = await json("/api/admin/usernames?sort=price_asc&limit=5", { headers: { cookie } });
const adminExpensive = await json("/api/admin/usernames?sort=price_desc&limit=5", { headers: { cookie } });
assert(Number(adminCheap.data.items[0].price) <= Number(adminCheap.data.items[4].price), "admin sort cheap");
assert(Number(adminExpensive.data.items[0].price) >= Number(adminExpensive.data.items[4].price), "admin sort expensive");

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
const afterAdmin = await json("/api/admin/usernames?q=hj6b", { headers: { cookie } });
assert(afterAdmin.data.items[0].price_display === "$26.99", "admin price did not persist");
const afterPublic = await json("/api/usernames?q=hj6b");
assertNoPriceFields(afterPublic.data.items[0], "public after admin edit");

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
const back = await json("/api/admin/usernames?q=hj6b", { headers: { cookie } });
assert(back.data.items[0].price_display === "$26.22", "price not restored");

console.log("verify: all checks passed");
