const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const password = process.env.ADMIN_PASSWORD || "";
const PRIVATE_PRICE_KEYS = ["old_price", "old_price_display", "base_price", "cost"];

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

function assertPublicItem(item, label) {
  assert(item && typeof item === "object", `${label} missing`);
  assert(
    Object.keys(item).sort().join(",") === "delivery,id,price,price_display,username",
    `${label} keys ${Object.keys(item).join(",")}`,
  );
  for (const key of PRIVATE_PRICE_KEYS) {
    assert(!(key in item), `${label} leaked ${key}`);
  }
  assert(item.price_display === `$${item.price}` || item.price_display.startsWith("$"), `${label} price_display`);
}

async function collectPublicItems() {
  const items = [];
  let offset = 0;
  let total = 0;
  do {
    const page = await json(`/api/usernames?limit=60&offset=${offset}&sort=az`);
    assert(page.res.ok, `list page ${offset} failed`);
    total = page.data.total;
    items.push(...page.data.items);
    offset += page.data.items.length;
    if (!page.data.items.length) break;
  } while (offset < total);
  return { items, total };
}

const health = await json("/api/health");
assert(health.res.status === 200, `health status ${health.res.status}`);
assert(health.data.ok === true, "health not ok");
assert(health.data.total === 4648, `expected 4648, got ${health.data.total}`);

const all = await json("/api/usernames?limit=60&offset=0&sort=az");
assert(all.res.ok, "list failed");
assert(all.data.total === 4648, `storefront total ${all.data.total}`);
assert(all.data.items.length === 48 || all.data.items.length === 60, "page size");
all.data.items.forEach((item, index) => assertPublicItem(item, `list item ${index}`));

const catalog = await collectPublicItems();
assert(catalog.total === 4648, `catalog total ${catalog.total}`);
assert(catalog.items.length === 4648, `catalog length ${catalog.items.length}`);
const prices = catalog.items.map((item) => Number(item.price));
assert(Math.min(...prices) === 65, `min price ${Math.min(...prices)}`);
assert(Math.max(...prices) === 190, `max price ${Math.max(...prices)}`);

for (const name of ["09bx", "0ec3", "0mxv"]) {
  const found = await json(`/api/usernames?q=${name}`);
  const item = found.data.items.find((row) => row.username === name);
  assertPublicItem(item, name);
  assert(item.price === "66" && item.price_display === "$66", `${name} expected $66, got ${item.price_display}`);
}

const search = await json("/api/usernames?q=3q0s");
assert(search.data.items.some((item) => item.username === "3q0s"), "search 3q0s");
search.data.items.forEach((item, index) => assertPublicItem(item, `search item ${index}`));

const named = await json("/api/usernames?q=hj6b");
assert(named.data.items[0]?.username === "hj6b", "search hj6b");
assertPublicItem(named.data.items[0], "hj6b");
assert(named.data.items[0].price_display === "$66.22", "hj6b sale price $66.22");

const long = await json("/api/usernames?q=lq3m");
assert(long.data.items[0]?.username === "lq3m", "search lq3m");
assertPublicItem(long.data.items[0], "lq3m");
assert(long.data.items[0].price_display === "$72.749", "lq3m sale price $72.749");

const range = await json("/api/usernames?min=25&max=50&limit=60");
assert(range.data.total === 4648, `public min/max should be ignored, got ${range.data.total}`);
range.data.items.forEach((item, index) => assertPublicItem(item, `range item ${index}`));

const instant = await json("/api/usernames?delivery=Instant&limit=20");
assert(instant.data.items.every((item) => item.delivery === "Instant"), "instant filter");
instant.data.items.forEach((item, index) => assertPublicItem(item, `instant item ${index}`));

const cheap = await json("/api/usernames?sort=price_asc&limit=5");
const expensive = await json("/api/usernames?sort=price_desc&limit=5");
assert(Number(cheap.data.items[0].price) <= Number(cheap.data.items[4].price), "public sort cheap");
assert(Number(expensive.data.items[0].price) >= Number(expensive.data.items[4].price), "public sort expensive");
assert(Number(cheap.data.items[0].price) === 65, `cheapest should be 65, got ${cheap.data.items[0].price}`);
assert(Number(expensive.data.items[0].price) === 190, `most expensive should be 190, got ${expensive.data.items[0].price}`);

const storefront = await text("/");
assert(storefront.res.ok, "storefront html failed");
assert(!storefront.body.includes("priceChips"), "storefront still has price chips");
assert(!storefront.body.includes("themeToggle"), "storefront still has theme toggle");
assert(storefront.body.includes("A–Z"), "storefront missing A-Z sort");
assert(storefront.body.includes("Narx ↑"), "storefront missing price sort");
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
assert(!/premium-card[\s\S]*\$\d/.test(storefront.body), "premium cards should not invent prices");
assert(storefront.body.includes('id="intro"'), "storefront missing intro overlay");
assert(!storefront.body.includes("IGusr"), "storefront should not show IGusr wordmark");
assert(storefront.body.includes("/assets/igusr-logo.png"), "storefront missing intro logo");
assert(storefront.body.includes("O‘tkazib yuborish"), "storefront missing skip button");

const adminPage = await text("/admin");
assert(adminPage.res.ok, "admin html failed");
assert(!adminPage.body.includes('id="intro"'), "admin should not load intro overlay");
assert(!adminPage.body.includes("/intro.js"), "admin should not load intro.js");

const storeJs = await text("/store.js");
assert(storeJs.body.includes("price_display"), "store.js should read sale price_display");
assert(storeJs.body.includes("Screenshot yuboraman."), "contact text missing");
assert(storeJs.body.includes("modal.priceDisplay"), "telegram text should include sale price");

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

const unauthList = await fetch(`${base}/api/admin/usernames`);
assert(unauthList.status === 401, `unauth admin list ${unauthList.status}`);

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

const adminNine = await json("/api/admin/usernames?q=09bx", { headers: { cookie } });
assert(adminNine.data.items[0]?.price_display === "$66", "admin 09bx should be $66");

const adminList = await json("/api/admin/usernames?q=hj6b", { headers: { cookie } });
assert(adminList.res.ok, "admin list failed");
const original = adminList.data.items[0];
assert(original?.username === "hj6b", "admin search hj6b");
assert(original.price_display === "$66.22", "admin still exposes exact price $66.22");

const adminLong = await json("/api/admin/usernames?q=lq3m", { headers: { cookie } });
assert(adminLong.data.items[0]?.price_display === "$72.749", "admin exact price $72.749");
assert(adminLong.data.items[0]?.old_price_display === "$1000", "admin old price preserved");

const adminRange = await json("/api/admin/usernames?min=65&max=90&limit=60", { headers: { cookie } });
assert(adminRange.data.items.every((item) => Number(item.price) >= 65 && Number(item.price) <= 90), "admin price range");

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
  body: JSON.stringify({ price: "66.99" }),
});
assert(edited.ok, "edit failed");
const afterAdmin = await json("/api/admin/usernames?q=hj6b", { headers: { cookie } });
assert(afterAdmin.data.items[0].price_display === "$66.99", "admin price did not persist");
const afterPublic = await json("/api/usernames?q=hj6b");
assertPublicItem(afterPublic.data.items[0], "public after admin edit");
assert(afterPublic.data.items[0].price_display === "$66.99", "storefront did not receive admin price");

const restored = await fetch(`${base}/api/admin/usernames/${original.id}`, {
  method: "PATCH",
  headers: {
    "content-type": "application/json",
    cookie,
    "sec-fetch-site": "same-origin",
  },
  body: JSON.stringify({ price: "66.22", old_price: "" }),
});
assert(restored.ok, "restore failed");
const back = await json("/api/admin/usernames?q=hj6b", { headers: { cookie } });
assert(back.data.items[0].price_display === "$66.22", "price not restored");

console.log("verify: all checks passed");
