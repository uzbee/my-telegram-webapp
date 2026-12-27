import { createHmac } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const password = process.env.ADMIN_PASSWORD || "";
const DUMMY_BOT_TOKEN = "123456789:TEST-DUMMY-BOT-TOKEN";
const PRIVATE_PRICE_KEYS = ["old_price", "old_price_display", "base_price", "cost"];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function assertAdminHeaderGap(page, width) {
  const boxes = await page.evaluate(() => {
    const title = document.querySelector(".admin-page .brand h1")?.getBoundingClientRect();
    const button = document.getElementById("buyerViewBtn")?.getBoundingClientRect();
    return {
      title: title ? { left: title.left, right: title.right, top: title.top, bottom: title.bottom } : null,
      button: button ? { left: button.left, right: button.right, top: button.top, bottom: button.bottom } : null,
      text: document.getElementById("buyerViewBtn")?.textContent || "",
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  assert(boxes.title && boxes.button, `admin ${width} header boxes missing`);
  assert(boxes.text.includes("Xaridor ko‘rinishi"), `admin ${width} buyer label ${boxes.text}`);
  const separatedHorizontally = boxes.title.right <= boxes.button.left - 6
    || boxes.button.right <= boxes.title.left - 6;
  const separatedVertically = boxes.title.bottom <= boxes.button.top
    || boxes.button.bottom <= boxes.title.top;
  assert(
    separatedHorizontally || separatedVertically,
    `admin ${width} header overlap title.right=${boxes.title.right} button.left=${boxes.button.left}`,
  );
  assert(boxes.scrollWidth <= boxes.innerWidth, `admin ${width} header overflow ${boxes.scrollWidth}`);
  console.log(`admin ${width} header gap: title.right=${boxes.title.right.toFixed(1)} button.left=${boxes.button.left.toFixed(1)}`);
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
    Object.keys(item).sort().join(",") === "delivery,id,is_premium,pinned,price,price_display,username",
    `${label} keys ${Object.keys(item).join(",")}`,
  );
  for (const key of PRIVATE_PRICE_KEYS) {
    assert(!(key in item), `${label} leaked ${key}`);
  }
  if (!item.price) {
    assert(item.price_display === "Kelishuv", `${label} unpriced display ${item.price_display}`);
  } else {
    assert(item.price_display === `$${item.price}` || item.price_display.startsWith("$"), `${label} price_display`);
  }
  assert(typeof item.pinned === "boolean", `${label} pinned`);
  assert(typeof item.is_premium === "boolean", `${label} is_premium`);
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
assert(health.data.total === 4651, `expected 4651, got ${health.data.total}`);

const all = await json("/api/usernames?limit=60&offset=0&sort=az");
assert(all.res.ok, "list failed");
assert(all.data.total === 4651, `storefront total ${all.data.total}`);
assert(all.data.items.length === 48 || all.data.items.length === 60, "page size");
all.data.items.forEach((item, index) => assertPublicItem(item, `list item ${index}`));

const catalog = await collectPublicItems();
assert(catalog.total === 4651, `catalog total ${catalog.total}`);
assert(catalog.items.length === 4651, `catalog length ${catalog.items.length}`);
const prices = catalog.items.filter((item) => item.price).map((item) => Number(item.price));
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
assert(range.data.total === 4651, `public min/max should be ignored, got ${range.data.total}`);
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
assert(storefront.body.includes("Hisobga kirish"), "storefront missing login title");
assert(storefront.body.includes('id="authGate"'), "storefront missing login gate");
assert(storefront.body.includes('id="profileGlass"'), "storefront missing neon profile");
assert(storefront.body.includes("Edit profile"), "storefront missing Edit profile");
assert(storefront.body.includes("Share profile"), "storefront missing Share profile");
assert(storefront.body.includes('id="reelsTab"'), "storefront missing reels tab");
assert(storefront.body.includes('id="searchPanel"'), "storefront missing search panel");
assert(storefront.body.includes("followers"), "storefront missing followers label");
assert(storefront.body.includes("100K"), "storefront missing decorative followers");
assert(storefront.body.includes("/profile.css"), "storefront missing profile styles");
assert(storefront.body.includes("/account.js"), "storefront missing account script");
assert(storefront.body.includes('id="avatarFileInput"'), "storefront missing avatar file input");
assert(storefront.body.includes('id="avatarPreview"'), "storefront missing avatar preview");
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
assert(storefront.body.includes('id="premiumGrid"'), "storefront missing premium grid");
assert(!storefront.body.includes('data-username="o222"'), "storefront should not hardcode premium o222");
assert(!storefront.body.includes('data-username="77xx"'), "storefront should not hardcode premium 77xx");
assert(!storefront.body.includes('data-username="c77r"'), "storefront should not hardcode premium c77r");
assert(storefront.body.includes('id="intro"'), "storefront missing intro overlay");
assert(storefront.body.includes("IGusr"), "storefront intro missing IGusr wordmark");
assert(storefront.body.includes("Digital Product"), "storefront intro missing Digital Product subtitle");
assert(storefront.body.includes("intro-lockup"), "storefront intro missing lockup");
assert(storefront.body.includes('id="introWavePath"'), "storefront intro missing liquid wave");
assert(storefront.body.includes("/assets/igusr-logo.png"), "storefront missing intro logo");
assert(storefront.body.includes("O‘tkazib yuborish"), "storefront missing skip button");
assert(storefront.body.includes('id="adminTopBtn"'), "storefront missing owner admin button");
assert(storefront.body.includes('href="/admin"'), "admin button should open /admin");
assert(storefront.body.includes("threads-admin-icon"), "storefront missing Threads @ admin icon");
assert(storefront.body.includes('class="admin-top-btn threads-admin-btn hidden"'), "Threads admin icon should start hidden");
assert(!storefront.body.includes('id="adminTopBtn" href="/admin">Admin</a>'), "storefront should not show the old Admin pill label");
assert(storefront.body.includes('aria-label="Admin"'), "Threads admin icon should keep the Admin action label");
assert(storefront.body.includes('id="menuBtn"'), "storefront missing menu button");
assert(storefront.body.includes('id="settingsMenuBtn"'), "storefront missing settings menu button");
assert(storefront.body.includes("Sozlamalar va faollik"), "storefront missing settings title");
assert(storefront.body.includes("Keshbek hisobi"), "storefront missing Keshbek hisobi");
assert(storefront.body.includes('id="settingsSearch"'), "storefront missing settings search");
assert(storefront.body.includes("/settings.js"), "storefront missing settings script");
assert(storefront.body.includes("/settings.css"), "storefront missing settings styles");
assert(storefront.body.includes("Keyingi $5 chegirmaga"), "storefront missing cashback remaining copy");
assert(storefront.body.includes('data-platform="telegram"'), "storefront missing telegram platform");
assert(storefront.body.includes("/assets/platforms/telegram.jpg"), "telegram logo missing");
assert(storefront.body.includes('data-cat="3L"'), "storefront missing 3L category");
assert(storefront.body.includes('class="admin-top-btn threads-admin-btn hidden"'), "owner admin button should start hidden");
assert(storefront.body.includes('class="admin-link" href="/admin"'), "footer admin link missing");
assert(storefront.body.includes("story-note"), "storefront missing decorative story note");
assert(storefront.body.includes('id="highlightAddBtn"'), "storefront missing highlight add button");
assert(storefront.body.includes('data-pattern="L"'), "storefront missing L pattern filter");
assert(storefront.body.includes('data-pattern="N"'), "storefront missing N pattern filter");
assert(storefront.body.includes('data-pattern="M"'), "storefront missing M pattern filter");
assert(storefront.body.includes('data-pattern="NL"'), "storefront missing NL pattern filter");
assert(storefront.body.includes('href="https://t.me/nx1w"'), "storefront missing creator link");
assert(storefront.body.includes("creator: @Nx1w"), "storefront missing creator label");
assert(storefront.body.includes("/assets/icons/header-logo-gold.png"), "storefront missing header gold logo");
assert(storefront.body.includes("/assets/icons/premium-logo-gold.png"), "storefront missing premium gold logo");
assert(storefront.body.includes("/assets/icons/order-box-transparent.png"), "storefront missing order box logo");
assert(storefront.body.includes('id="cartFab"'), "storefront missing My Order button");
assert(storefront.body.includes("My Order"), "storefront missing My Order label");
assert(storefront.body.includes("Savatchangiz bo‘sh"), "storefront missing empty cart copy");
assert(storefront.body.includes("Savatga qo‘shish"), "storefront missing add-to-cart copy");
assert(storefront.body.includes('src="/instagram.svg"') === false || storefront.body.includes("/instagram.svg"), "listing instagram logo path");
assert(storefront.body.includes("/assets/platforms/instagram.jpg"), "drawer instagram logo missing");

for (const iconPath of [
  "/assets/icons/header-logo-gold.png",
  "/assets/icons/premium-logo-gold.png",
  "/assets/icons/order-box-transparent.png",
]) {
  const iconRes = await fetch(`${base}${iconPath}`);
  assert(iconRes.status === 200, `${iconPath} status ${iconRes.status}`);
  const iconType = iconRes.headers.get("content-type") || "";
  assert(iconType.includes("image/png") || iconType.includes("octet-stream") || iconType.includes("png"), `${iconPath} type ${iconType}`);
}

const adminPage = await text("/admin");
assert(adminPage.res.ok, "admin html failed");
assert(!adminPage.body.includes('id="intro"'), "admin should not load intro overlay");
assert(!adminPage.body.includes("/intro.js"), "admin should not load intro.js");
assert(!adminPage.body.includes("Instant"), "admin should not show Instant");
assert(!adminPage.body.includes("Manual"), "admin should not show Manual");
assert(!adminPage.body.includes("Yetkazib berish"), "admin should not show delivery controls");
assert(adminPage.body.includes("1-qator tartibi"), "admin missing pin rank field");
assert(adminPage.body.includes("To‘lov rekvizitlari"), "admin missing payment requisites");
assert(adminPage.body.includes("Admin rejimi · tahrirlash"), "admin missing compact admin subtitle");
assert(adminPage.body.includes("Xaridor ko‘rinishi"), "admin missing buyer view button");
assert(adminPage.body.includes('class="admin-top-btn"'), "admin buyer view should use storefront gold pill");
assert(adminPage.body.includes('data-cat="premium"'), "admin missing Premium drawer category");
assert(adminPage.body.includes('data-cat="4L"'), "admin missing 4L drawer category");
assert(adminPage.body.includes('id="adminPinCount"'), "admin missing pin counter");
assert(adminPage.body.includes('id="editSheet"'), "admin missing edit sheet");
assert(adminPage.body.includes("Bekor qilish"), "admin missing undo button");
assert(adminPage.body.includes('href="/styles.css"'), "admin should load storefront styles");
assert(adminPage.body.includes('id="menuBtn"'), "admin missing hamburger menu");
assert(adminPage.body.includes('id="premiumFab"'), "admin missing Premium orb");
assert(adminPage.body.includes("+ Username qo‘shish"), "admin missing add username action");
assert(adminPage.body.includes("Rekvizitlarni tahrirlash"), "admin missing payment edit action");
assert(adminPage.body.includes("Ommaviy narx"), "admin missing bulk price action");
assert(adminPage.body.includes(">Qidirish<") || adminPage.body.includes("Qidirish</button>"), "admin missing compact search trigger");
assert(adminPage.body.includes("Chiqish"), "admin missing logout in drawer");
assert(!adminPage.body.includes('id="cartFab"'), "admin should not show My Order");
assert(!adminPage.body.includes("cart-toggle"), "admin should not show cart plus buttons");
assert(!adminPage.body.includes("Saqlash</button>\n      <button class=\"danger delete-btn\""), "admin should not keep inline card editors");
const addFormAt = adminPage.body.indexOf('id="addForm"');
const bulkFormAt = adminPage.body.indexOf('id="bulkForm"');
const payAdminAt = adminPage.body.indexOf('id="payAdminList"');
const adminSearchAt = adminPage.body.indexOf('id="adminSearch"');
const adminListAt = adminPage.body.indexOf('id="adminList"');
assert(adminSearchAt > 0 && adminSearchAt < addFormAt, "search should live in the admin toolbar above add form");
assert(addFormAt > 0 && addFormAt < bulkFormAt, "add form should sit above bulk pricing");
assert(bulkFormAt < payAdminAt && payAdminAt < adminListAt, "payment requisites should sit below bulk pricing");
assert(adminListAt > payAdminAt, "listing grid should follow payment requisites");
assert(adminPage.body.includes('id="bulkPanel"'), "admin missing bulk panel");
assert(adminPage.body.includes('id="toggleBulkBtn"'), "admin missing bulk toggle");
assert(!adminPage.body.includes("<details class=\"toolbar admin-bulk\""), "admin should not keep duplicate bulk details headers");
assert(adminPage.body.includes("1-qator o‘rni"), "admin missing Uzbek pin rank label");
assert(adminPage.body.includes("Eski narx ($)"), "admin missing old price label");
assert(adminPage.body.includes('id="addStatus"'), "add form should have inline status");
for (const id of [
  "addForm",
  "bulkForm",
  "bulkPreview",
  "bulkPreviewText",
  "bulkSample",
  "bulkConfirm",
  "adminSearch",
  "adminStatus",
  "adminCount",
  "adminList",
  "adminMore",
  "payAdminList",
]) {
  assert(adminPage.body.includes(`id="${id}"`), `admin missing #${id}`);
}

const publicPayments = await json("/api/payments");
assert(publicPayments.res.ok, "public payments failed");
assert(publicPayments.res.headers.get("cache-control") === "no-store", "payments should be no-store");
assert(Array.isArray(publicPayments.data.items) && publicPayments.data.items.length === 6, "expected 6 payment methods");
assert(publicPayments.data.items[0]?.id === "uzcard", "uzcard should be first");
assert(publicPayments.data.items[0]?.value === "8600 1234 5678 0001", "uzcard default value");
assert(publicPayments.data.items.every((item) => item.enabled === true), "public payments should be enabled");

const unauthPayments = await fetch(`${base}/api/admin/payments`);
assert(unauthPayments.status === 401, `unauth admin payments ${unauthPayments.status}`);
const unauthPayPut = await fetch(`${base}/api/admin/payments/uzcard`, {
  method: "PUT",
  headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
  body: JSON.stringify({ value: "8600 0000 0000 0000" }),
});
assert(unauthPayPut.status === 401, `unauth payment put ${unauthPayPut.status}`);

const storeJs = await text("/store.js");
assert(storeJs.body.includes("price_display"), "store.js should read sale price_display");
assert(storeJs.body.includes("Screenshot yuboraman."), "contact text missing");
assert(storeJs.body.includes("modal.priceDisplay"), "telegram text should include sale price");
assert(storeJs.body.includes("/api/payments"), "store.js should load payment methods from API");
assert(storeJs.body.includes("window.PAYMENT_METHODS"), "store.js should keep payments.js fallback");
assert(storeJs.body.includes("premium=1"), "store.js should load premium usernames from API");
assert(!storeJs.body.includes('["o222", "77xx", "c77r"]'), "store.js should not hardcode premium handles");
assert(storeJs.body.includes("igusr_cart_v1"), "store.js should persist cart in localStorage");
assert(!storeJs.body.includes("reserv"), "store.js should not add reservation logic");

const paymentsJs = await text("/payments.js");
assert(paymentsJs.body.includes("8600 1234 5678 0001"), "demo uzcard missing");
assert(paymentsJs.body.includes("DEMO"), "payments config missing DEMO notes");

const styles = await text("/styles.css");
assert(styles.body.includes("repeat(4, minmax(0, 1fr))"), "storefront grid is not 4 columns");
assert(styles.body.includes("#0b0b0d"), "black gold background missing");
assert(styles.body.includes("#d4af37"), "gold accent missing");
assert(styles.body.includes("linear-gradient(155deg, rgba(16, 28, 46, 0.92)"), "neon card glass face missing");
assert(styles.body.includes("linear-gradient(135deg, #43e5ff 0%, #2f8fff 22%"), "neon card rim missing");
assert(styles.body.includes("#62f2ff 0%, #3aa3ff 22%, #fff2c2 50%"), "selected neon rim missing");
assert(styles.body.includes("#eef6ff"), "ice-white card price missing");
assert(styles.body.includes("#fff6cc"), "hold progress highlight missing");
assert(!/\.card[^{]*\{[^}]*backdrop-filter:\s*blur/s.test(styles.body), "listing cards should not use backdrop-filter blur");
assert(!/\.card-face[^{]*\{[^}]*backdrop-filter:\s*blur/s.test(styles.body), "card face should not use backdrop-filter blur");
assert(!/\.card[^{]*\{[^}]*filter:\s*blur/s.test(styles.body), "listing cards should not use filter blur");

const unauth = await fetch(`${base}/api/admin/usernames/1`, {
  method: "PATCH",
  headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
  body: JSON.stringify({ price: "99" }),
});
assert(unauth.status === 401, `unauth write ${unauth.status}`);

const unauthList = await fetch(`${base}/api/admin/usernames`);
assert(unauthList.status === 401, `unauth admin list ${unauthList.status}`);
const unauthCreate = await fetch(`${base}/api/admin/usernames`, {
  method: "POST",
  headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
  body: JSON.stringify({ username: "nope1", price: "10" }),
});
assert(unauthCreate.status === 401, `unauth create ${unauthCreate.status}`);
const unauthDelete = await fetch(`${base}/api/admin/usernames/1`, {
  method: "DELETE",
  headers: { "sec-fetch-site": "same-origin" },
});
assert(unauthDelete.status === 401, `unauth delete ${unauthDelete.status}`);

const premiumPublic = await json("/api/usernames?premium=1&limit=60&sort=az");
assert(premiumPublic.res.ok, "public premium list failed");
assert(premiumPublic.data.total === 3, `premium total ${premiumPublic.data.total}`);
const premiumNames = premiumPublic.data.items.map((item) => item.username).sort();
assert(premiumNames.join(",") === "77xx,c77r,o222", `premium names ${premiumNames.join(",")}`);
premiumPublic.data.items.forEach((item, index) => {
  assertPublicItem(item, `premium item ${index}`);
  assert(item.is_premium === true, `${item.username} should be premium`);
});
const localC77r = premiumPublic.data.items.find((item) => item.username === "c77r");
assert(localC77r, "c77r missing from premium list");
const fourL = await json("/api/usernames?q=c77r&len=4");
assert(fourL.data.items.some((item) => item.username === "c77r"), "c77r should remain visible in 4L");
const threeLPremium = await json("/api/usernames?premium=1&len=3");
assert(threeLPremium.data.total === 3, "premium filter should ignore len and keep 3/4-char premium handles");
const cheapAfterPremium = await json("/api/usernames?sort=price_asc&limit=5");
assert(cheapAfterPremium.data.items.every((item) => item.price), "unpriced premium should not lead price_asc");
assert(Number(cheapAfterPremium.data.items[0].price) === 65, `cheapest after premium seed ${cheapAfterPremium.data.items[0].price}`);

const TINY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function enterStorefront(page, account) {
  const username = account?.username || `u${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;
  const password = account?.password || "verify-pass";
  if (!page.url().startsWith(base)) {
    await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  } else if (account?.reload) {
    await page.reload({ waitUntil: "domcontentloaded" });
  } else if (page.url() === "about:blank" || !page.url().includes("/")) {
    await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  } else {
    await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  }
  await page.waitForFunction(() => {
    const intro = document.getElementById("intro");
    const card = document.getElementById("authCard");
    const checking = document.getElementById("authChecking");
    const checkingVisible = Boolean(checking && !checking.classList.contains("hidden"));
    if (checkingVisible) return false;
    return Boolean((intro && !intro.hidden) || (card && !card.classList.contains("hidden")));
  }, null, { timeout: 10000 });
  const needsAuth = await page.locator("#authCard").evaluate((node) => !node.classList.contains("hidden")).catch(() => false);
  if (needsAuth) {
    if (account?.login) {
      await page.click("#authTabLogin");
    } else {
      await page.click("#authTabRegister");
    }
    await page.fill("#authUsername", username);
    await page.fill("#authPassword", password);
    await page.click("#authSubmit");
  }
  await page.waitForSelector("#intro:not([hidden])", { timeout: 10000 });
  await page.click("#introSkip");
  await page.waitForFunction(() => document.getElementById("intro")?.hidden);
  await page.waitForSelector("#profileGlass");
  await page.waitForSelector("#grid .card");
  return { username, password };
}

{
  const shopStats = await json("/api/shop/stats");
  assert(shopStats.res.ok, "shop stats failed");
  assert(shopStats.data.posts === 4651, `shop posts ${shopStats.data.posts}`);

  const guest = await json("/api/auth/session");
  assert(guest.res.ok && guest.data.authenticated === false, "guest session should be logged out");

  const badRegister = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ username: "ab", password: "123" }),
  });
  assert(badRegister.status === 400, `short password register ${badRegister.status}`);
  const badRegisterData = await badRegister.json();
  assert(badRegisterData.error === "invalid_password", `short password code ${badRegisterData.error}`);

  const emptyName = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ username: "@", password: "secret1" }),
  });
  assert(emptyName.status === 400, `empty username ${emptyName.status}`);
  assert((await emptyName.json()).error === "empty_username", "empty username code");

  const badChars = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ username: "bad name", password: "secret1" }),
  });
  assert(badChars.status === 400, `invalid chars ${badChars.status}`);
  assert((await badChars.json()).error === "username_invalid_chars", "invalid chars code");

  const tooLong = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ username: "a".repeat(31), password: "secret1" }),
  });
  assert(tooLong.status === 400, `too long username ${tooLong.status}`);
  assert((await tooLong.json()).error === "username_too_long", "too long code");

  const username = `acct${Date.now()}`;
  const register = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ username: `@${username}`, password: "secret1" }),
  });
  assert(register.status === 201, `register ${register.status}`);
  const registerCookie = register.headers.get("set-cookie") || "";
  assert(registerCookie.includes("user_session=") && registerCookie.includes("HttpOnly"), "register cookie");
  assert(/Max-Age=31536000/.test(registerCookie), `register cookie ttl ${registerCookie}`);
  const registered = await register.json();
  assert(registered.authenticated === true && registered.user?.username === username, "register payload strips @");
  assert(typeof registered.token === "string" && registered.token.length >= 32, "register token");
  assert(!JSON.stringify(registered).includes("secret1"), "register leaked password");
  assert(!JSON.stringify(registered).includes("password_hash"), "register leaked hash");

  const session = await fetch(`${base}/api/auth/session`, { headers: { cookie: registerCookie } });
  const sessionData = await session.json();
  assert(session.ok && sessionData.authenticated === true, "session persist");
  assert(sessionData.user?.username === username, "session username");
  const sessionCookie = session.headers.get("set-cookie") || "";
  assert(sessionCookie.includes("user_session="), "session should refresh cookie");

  const bearerSession = await fetch(`${base}/api/auth/session`, {
    headers: { authorization: `Bearer ${registered.token}` },
  });
  const bearerData = await bearerSession.json();
  assert(bearerSession.ok && bearerData.authenticated === true, "bearer session restore");
  assert(bearerData.user?.username === username, "bearer session username");
  const bearerCookie = bearerSession.headers.get("set-cookie") || "";
  assert(bearerCookie.includes("user_session="), "bearer auth should re-set cookie");

  const dup = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ username, password: "secret1" }),
  });
  assert(dup.status === 409, `duplicate register ${dup.status}`);

  const badLogin = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ username, password: "wrong-password" }),
  });
  assert(badLogin.status === 401, `bad login ${badLogin.status}`);

  const loginUser = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ username, password: "secret1" }),
  });
  assert(loginUser.status === 200, `user login ${loginUser.status}`);
  const loginCookie = loginUser.headers.get("set-cookie") || registerCookie;

  const profile = await fetch(`${base}/api/auth/profile`, {
    method: "PATCH",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie: loginCookie },
    body: JSON.stringify({ username: `${username}x`, bio: "Neon bio" }),
  });
  assert(profile.ok, `profile patch ${profile.status}`);
  const profileData = await profile.json();
  assert(profileData.user?.bio === "Neon bio", "bio not saved");

  async function freeShortUsername() {
    for (const candidate of ["A", "B", "C", "Q", "Z", "ab", "uz"]) {
      const probe = await fetch(`${base}/api/auth/register`, {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ username: candidate, password: "secret1" }),
      });
      if (probe.status === 201) {
        const created = await probe.json();
        return { username: candidate, token: created.token, cookie: probe.headers.get("set-cookie") || "" };
      }
    }
    return null;
  }

  const shortAccount = await freeShortUsername();
  assert(shortAccount, "could not allocate a free short username");
  const shortPatch = await fetch(`${base}/api/auth/profile`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      authorization: `Bearer ${shortAccount.token}`,
    },
    body: JSON.stringify({ username: `@${shortAccount.username}`, bio: "Short bio" }),
  });
  assert(shortPatch.ok, `short username patch ${shortPatch.status}`);
  const shortPatchData = await shortPatch.json();
  assert(shortPatchData.user?.username === shortAccount.username, `short username saved ${shortPatchData.user?.username}`);

  const dupPatch = await fetch(`${base}/api/auth/profile`, {
    method: "PATCH",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie: loginCookie },
    body: JSON.stringify({ username: shortAccount.username, bio: "Neon bio" }),
  });
  assert(dupPatch.status === 409, `duplicate profile username ${dupPatch.status}`);
  assert((await dupPatch.json()).error === "exists", "duplicate username code");

  const invalidPatch = await fetch(`${base}/api/auth/profile`, {
    method: "PATCH",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie: loginCookie },
    body: JSON.stringify({ username: "no spaces", bio: "Neon bio" }),
  });
  assert(invalidPatch.status === 400, `invalid profile username ${invalidPatch.status}`);
  assert((await invalidPatch.json()).error === "username_invalid_chars", "profile invalid chars code");

  const longBio = await fetch(`${base}/api/auth/profile`, {
    method: "PATCH",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie: loginCookie },
    body: JSON.stringify({ bio: "x".repeat(161) }),
  });
  assert(longBio.status === 400, `long bio ${longBio.status}`);
  assert((await longBio.json()).error === "bio_too_long", "bio too long code");

  const avatar = await fetch(`${base}/api/auth/avatar`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie: loginCookie },
    body: JSON.stringify({ image: TINY_PNG }),
  });
  assert(avatar.ok, `avatar upload ${avatar.status}`);
  const avatarData = await avatar.json();
  assert(avatarData.user?.avatarEdited === true, "avatar should lock after first upload");
  assert(avatarData.user?.avatar === TINY_PNG, "avatar data missing from upload response");
  const sessionAfterAvatar = await fetch(`${base}/api/auth/session`, { headers: { cookie: loginCookie } });
  const sessionAfterAvatarData = await sessionAfterAvatar.json();
  assert(sessionAfterAvatarData.user?.avatar === TINY_PNG, "avatar should persist in session");
  const avatarAgain = await fetch(`${base}/api/auth/avatar`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie: loginCookie },
    body: JSON.stringify({ image: TINY_PNG }),
  });
  assert(avatarAgain.status === 409, `second avatar ${avatarAgain.status}`);
  assert((await avatarAgain.json()).error === "avatar_already_edited", "second avatar code");

  const hugeImage = `data:image/png;base64,${"A".repeat(180_010)}`;
  const tooLarge = await fetch(`${base}/api/auth/avatar`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      authorization: `Bearer ${shortAccount.token}`,
    },
    body: JSON.stringify({ image: hugeImage }),
  });
  assert(tooLarge.status === 400, `large avatar ${tooLarge.status}`);
  assert((await tooLarge.json()).error === "image_too_large", "image too large code");

  const invalidAvatar = await fetch(`${base}/api/auth/avatar`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      authorization: `Bearer ${shortAccount.token}`,
    },
    body: JSON.stringify({ image: "data:text/plain;base64,SGVsbG8=" }),
  });
  assert(invalidAvatar.status === 400, `invalid avatar ${invalidAvatar.status}`);
  assert((await invalidAvatar.json()).error === "invalid_input", "invalid avatar code");

  const spacedPng = TINY_PNG.replace("base64,", "base64,\n");
  const spacedAvatar = await fetch(`${base}/api/auth/avatar`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      authorization: `Bearer ${shortAccount.token}`,
    },
    body: JSON.stringify({ image: spacedPng }),
  });
  assert(spacedAvatar.ok, `spaced avatar ${spacedAvatar.status}`);
  const spacedAvatarData = await spacedAvatar.json();
  assert(spacedAvatarData.user?.avatar === TINY_PNG, "spaced avatar should be normalized");
  const shortSession = await fetch(`${base}/api/auth/session`, {
    headers: { authorization: `Bearer ${shortAccount.token}` },
  });
  assert((await shortSession.json()).user?.avatar === TINY_PNG, "short account avatar should persist");

  for (let i = 0; i < 3; i += 1) {
    const highlight = await fetch(`${base}/api/auth/highlights`, {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie: loginCookie },
      body: JSON.stringify({ image: TINY_PNG }),
    });
    assert(highlight.status === 201, `highlight ${i + 1} ${highlight.status}`);
  }
  const highlightFull = await fetch(`${base}/api/auth/highlights`, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", cookie: loginCookie },
    body: JSON.stringify({ image: TINY_PNG }),
  });
  assert(highlightFull.status === 409, `fourth highlight ${highlightFull.status}`);

  const logoutUser = await fetch(`${base}/api/auth/logout`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      cookie: loginCookie,
      authorization: `Bearer ${registered.token}`,
    },
    body: "{}",
  });
  assert(logoutUser.ok, "user logout failed");
  const afterLogout = await fetch(`${base}/api/auth/session`, { headers: { cookie: loginCookie } });
  const afterLogoutData = await afterLogout.json();
  assert(afterLogoutData.authenticated === false, "session should end after logout");
  const afterLogoutBearer = await fetch(`${base}/api/auth/session`, {
    headers: { authorization: `Bearer ${registered.token}` },
  });
  assert((await afterLogoutBearer.json()).authenticated === false, "bearer session should end after logout");
}

function signInitData(fields, token) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) params.set(key, String(value));
  const pairs = [...params.entries()].sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0));
  const dataCheckString = pairs.map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

function userField(id, username) {
  return JSON.stringify({ id, username, first_name: "Test" });
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

async function waitForHealth(url) {
  const started = Date.now();
  while (Date.now() - started < 20000) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`telegram test server did not start at ${url}`);
}

async function withSeedServer(dbPath, fn) {
  const port = 3700 + Math.floor(Math.random() * 200);
  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      DB_PATH: dbPath,
      DATABASE_URL: "",
      ADMIN_PASSWORD: "verify-local-test-password",
      NODE_ENV: "test",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk;
  });
  child.stderr.on("data", (chunk) => {
    output += chunk;
  });
  const url = `http://127.0.0.1:${port}`;
  try {
    await waitForHealth(url);
    await fn(url, () => output);
  } catch (error) {
    error.message = `${error.message}\n${output.slice(-800)}`;
    throw error;
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
  }
}

async function withTelegramServer(env, fn) {
  const dir = mkdtempSync(path.join(tmpdir(), "tg-verify-"));
  const port = 3200 + Math.floor(Math.random() * 500);
  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      DB_PATH: path.join(dir, "app.db"),
      DATABASE_URL: "",
      BOT_TOKEN: env.BOT_TOKEN ?? "",
      ADMIN_TELEGRAM_ID: env.ADMIN_TELEGRAM_ID ?? "",
      ADMIN_TELEGRAM_USERNAME: env.ADMIN_TELEGRAM_USERNAME ?? "",
      ADMIN_PASSWORD: "verify-local-test-password",
      NODE_ENV: "test",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk;
  });
  child.stderr.on("data", (chunk) => {
    output += chunk;
  });
  const url = `http://127.0.0.1:${port}`;
  try {
    await waitForHealth(url);
    await fn(url);
  } catch (error) {
    error.message = `${error.message}\n${output.slice(-800)}`;
    throw error;
  } finally {
    child.kill("SIGTERM");
  }
}

function assertCheckShape(data, label) {
  assert(data && typeof data === "object", `${label} missing body`);
  assert(
    Object.keys(data).sort().join(",") === "autoLoginEnabled,idConfigured,isAdmin,telegramConfigured",
    `${label} keys ${Object.keys(data).join(",")}`,
  );
  const serialized = JSON.stringify(data);
  assert(!serialized.includes(DUMMY_BOT_TOKEN), `${label} leaked bot token`);
  assert(!serialized.includes("424242"), `${label} leaked telegram id`);
  assert(!serialized.includes("owneradmin"), `${label} leaked telegram username`);
}

await withTelegramServer(
  { BOT_TOKEN: DUMMY_BOT_TOKEN, ADMIN_TELEGRAM_USERNAME: "owneradmin" },
  async (url) => {
    const now = Math.floor(Date.now() / 1000);
    const validUser = signInitData(
      { auth_date: String(now), query_id: "AAE-user", user: userField(111, "owneradmin") },
      DUMMY_BOT_TOKEN,
    );
    const missing = await postJson(`${url}/api/telegram/check`, {});
    assert(missing.res.ok, "missing initData check status");
    assertCheckShape(missing.data, "missing check");
    assert(missing.data.isAdmin === false && missing.data.autoLoginEnabled === false, "missing initData should deny");

    const tampered = await postJson(`${url}/api/telegram/check`, { initData: `${validUser}&x=1` });
    assert(tampered.data.isAdmin === false, "tampered initData should deny button");
    const tamperedLogin = await postJson(`${url}/api/admin/telegram-login`, { initData: `${validUser}&x=1` });
    assert(tamperedLogin.res.status === 401, `tampered telegram-login ${tamperedLogin.res.status}`);

    const expired = signInitData(
      { auth_date: String(now - 90000), user: userField(111, "owneradmin") },
      DUMMY_BOT_TOKEN,
    );
    const expiredCheck = await postJson(`${url}/api/telegram/check`, { initData: expired });
    assert(expiredCheck.data.isAdmin === false, "expired initData should deny");
    const expiredLogin = await postJson(`${url}/api/admin/telegram-login`, { initData: expired });
    assert(expiredLogin.res.status === 401, `expired telegram-login ${expiredLogin.res.status}`);

    const usernameCheck = await postJson(`${url}/api/telegram/check`, { initData: validUser });
    assertCheckShape(usernameCheck.data, "username check");
    assert(usernameCheck.data.isAdmin === true, "username match should show admin button");
    assert(usernameCheck.data.autoLoginEnabled === false, "username match must not enable auto login");
    assert(usernameCheck.data.telegramConfigured === true, "telegramConfigured");
    assert(usernameCheck.data.idConfigured === false, "idConfigured false without numeric id");
    const usernameLogin = await postJson(`${url}/api/admin/telegram-login`, { initData: validUser });
    assert(usernameLogin.res.status === 401, `username-only telegram-login ${usernameLogin.res.status}`);
  },
);

await withTelegramServer(
  { BOT_TOKEN: DUMMY_BOT_TOKEN, ADMIN_TELEGRAM_ID: "424242", ADMIN_TELEGRAM_USERNAME: "owneradmin" },
  async (url) => {
    const now = Math.floor(Date.now() / 1000);
    const owner = signInitData(
      { auth_date: String(now), user: userField(424242, "owneradmin") },
      DUMMY_BOT_TOKEN,
    );
    const other = signInitData(
      { auth_date: String(now), user: userField(999001, "someone") },
      DUMMY_BOT_TOKEN,
    );

    const ownerCheck = await postJson(`${url}/api/telegram/check`, { initData: owner });
    assertCheckShape(ownerCheck.data, "owner check");
    assert(ownerCheck.data.isAdmin === true, "owner id should show admin button");
    assert(ownerCheck.data.autoLoginEnabled === true, "owner id should enable auto login");
    assert(ownerCheck.data.idConfigured === true, "idConfigured");

    const ownerLogin = await postJson(`${url}/api/admin/telegram-login`, { initData: owner });
    assert(ownerLogin.res.status === 200, `owner telegram-login ${ownerLogin.res.status}`);
    assert(ownerLogin.data.ok === true, "owner telegram-login body");
    const cookie = ownerLogin.res.headers.get("set-cookie");
    assert(cookie && cookie.includes("HttpOnly"), "telegram login cookie");
    const adminList = await fetch(`${url}/api/admin/usernames?limit=1`, { headers: { cookie } });
    assert(adminList.ok, `telegram session admin list ${adminList.status}`);

    const otherCheck = await postJson(`${url}/api/telegram/check`, { initData: other });
    assert(otherCheck.data.isAdmin === false, "other user should not see admin button");
    assert(otherCheck.data.autoLoginEnabled === false, "other user auto login");
    const otherLogin = await postJson(`${url}/api/admin/telegram-login`, { initData: other });
    assert(otherLogin.res.status === 401, `other user telegram-login ${otherLogin.res.status}`);

    const buyerName = `tg${Date.now()}`;
    const buyerRegister = await fetch(`${url}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ username: buyerName, password: "secret1", initData: other }),
    });
    assert(buyerRegister.status === 201, `telegram-linked register ${buyerRegister.status}`);
    const buyerBody = await buyerRegister.json();
    assert(buyerBody.token, "telegram-linked register token");

    const restored = await fetch(`${url}/api/auth/session`, {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ initData: other }),
    });
    const restoredData = await restored.json();
    assert(restored.ok && restoredData.authenticated === true, "initData should restore session");
    assert(restoredData.user?.username === buyerName, "initData restored username");
    assert(restored.headers.get("set-cookie")?.includes("user_session="), "initData restore should set cookie");

    const headerRestore = await fetch(`${url}/api/auth/session`, {
      headers: { "x-telegram-init-data": other },
    });
    assert((await headerRestore.json()).authenticated === true, "initData header should restore session");

    const buyerLogout = await fetch(`${url}/api/auth/logout`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "same-origin",
        authorization: `Bearer ${restoredData.token || buyerBody.token}`,
      },
      body: "{}",
    });
    assert(buyerLogout.ok, "telegram-linked logout failed");
    const afterBuyerLogout = await fetch(`${url}/api/auth/session`, {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ initData: other }),
    });
    assert((await afterBuyerLogout.json()).authenticated === false, "explicit logout must disable telegram auto login");

    const buyerLogin = await fetch(`${url}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ username: buyerName, password: "secret1", initData: other }),
    });
    assert(buyerLogin.ok, `telegram-linked login ${buyerLogin.status}`);
    const afterRelogin = await fetch(`${url}/api/auth/session`, {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ initData: other }),
    });
    assert((await afterRelogin.json()).authenticated === true, "login should re-enable telegram auto login");
  },
);

{
  const dir = mkdtempSync(path.join(tmpdir(), "seed-verify-"));
  const dbPath = path.join(dir, "app.db");
  await withSeedServer(dbPath, async (url, readOutput) => {
    const health = await fetch(`${url}/api/health`).then((res) => res.json());
    assert(health.total === 4651, `fresh seed total ${health.total}`);
    assert(/seed: inserted \d+ rows in \d+ms/.test(readOutput()), `fresh seed log: ${readOutput()}`);
  });
  await withSeedServer(dbPath, async (_url, readOutput) => {
    assert(readOutput().includes("seed: skipped (already seeded)"), `second boot log: ${readOutput()}`);
  });
  const db = new DatabaseSync(dbPath);
  db.prepare("delete from app_kv where name = ?").run("seed_version");
  const markup = db.prepare("select value from app_kv where name = ?").get("sale_markup_v1");
  assert(markup?.value === "1", "preseeded db missing sale_markup_v1");
  db.close();
  await withSeedServer(dbPath, async (_url, readOutput) => {
    assert(readOutput().includes("seed: skipped (already seeded)"), `preseeded skip log: ${readOutput()}`);
  });
  const marked = new DatabaseSync(dbPath);
  const version = marked.prepare("select value from app_kv where name = ?").get("seed_version");
  marked.close();
  assert(version?.value === "ig4_v1", "preseeded db should set seed_version");
}

{
  const dir = mkdtempSync(path.join(tmpdir(), "premium-seed-"));
  const dbPath = path.join(dir, "app.db");
  const seedDb = new DatabaseSync(dbPath);
  seedDb.exec(`
    create table usernames (
      id integer primary key,
      username text not null,
      username_key text not null unique,
      price text not null,
      price_display text not null,
      old_price text,
      old_price_display text,
      delivery text not null,
      status text not null default 'available',
      pin_rank integer,
      created_at text not null,
      updated_at text not null
    );
    create table app_kv (name text primary key, value text not null);
    insert into app_kv (name, value) values ('seed_version', 'ig4_v1');
    insert into app_kv (name, value) values ('sale_markup_v1', '1');
    insert into usernames (
      id, username, username_key, price, price_display, delivery, status, created_at, updated_at
    ) values (6204, 'c77r', 'c77r', '600', '$600', 'Instant', 'available', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
  `);
  seedDb.close();

  await withSeedServer(dbPath, async (url) => {
    const premium = await fetch(`${url}/api/usernames?premium=1&limit=10`).then((res) => res.json());
    const c77r = premium.items.find((item) => item.username === "c77r");
    const o222 = premium.items.find((item) => item.username === "o222");
    const xx = premium.items.find((item) => item.username === "77xx");
    assert(c77r?.price === "600" && c77r.price_display === "$600", `existing c77r price overwritten: ${c77r?.price_display}`);
    assert(c77r?.is_premium === true, "existing c77r should be marked premium");
    assert(o222 && !o222.price && o222.price_display === "Kelishuv", "o222 should seed unpriced");
    assert(xx && !xx.price && xx.price_display === "Kelishuv", "77xx should seed unpriced");
  });

  const afterSeed = new DatabaseSync(dbPath);
  afterSeed.prepare("update usernames set is_premium = 0 where username_key = ?").run("o222");
  afterSeed.close();
  await withSeedServer(dbPath, async (url, readOutput) => {
    assert(readOutput().includes("premium seed: skipped (already seeded)"), `premium reseeding: ${readOutput()}`);
    const premium = await fetch(`${url}/api/usernames?premium=1&limit=10`).then((res) => res.json());
    assert(!premium.items.some((item) => item.username === "o222"), "unmarked o222 should stay unmarked after restart");
    const c77r = await fetch(`${url}/api/usernames?q=c77r`).then((res) => res.json());
    assert(c77r.items[0]?.price_display === "$600", "c77r price should persist across restart");
  });
}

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

const adminHeaders = {
  "content-type": "application/json",
  cookie,
  "sec-fetch-site": "same-origin",
};

const adminPays = await json("/api/admin/payments", { headers: { cookie } });
assert(adminPays.res.ok, "admin payments failed");
assert(adminPays.data.items.length === 6, "admin should see 6 payment methods");
const originalUzcard = adminPays.data.items.find((item) => item.id === "uzcard");
assert(originalUzcard?.value, "admin uzcard missing");

const badPay = await fetch(`${base}/api/admin/payments/uzcard`, {
  method: "PUT",
  headers: adminHeaders,
  body: JSON.stringify({ value: "" }),
});
assert(badPay.status === 400, `empty payment value ${badPay.status}`);
const missingPay = await fetch(`${base}/api/admin/payments/unknown`, {
  method: "PUT",
  headers: adminHeaders,
  body: JSON.stringify({ value: "8600 1234 5678 0001" }),
});
assert(missingPay.status === 404, `unknown payment ${missingPay.status}`);

const editedPay = await fetch(`${base}/api/admin/payments/uzcard`, {
  method: "PUT",
  headers: adminHeaders,
  body: JSON.stringify({ note: "VERIFY NOTE", enabled: true }),
});
assert(editedPay.ok, "payment edit failed");
const publicAfterPay = await json("/api/payments");
assert(publicAfterPay.data.items.find((item) => item.id === "uzcard")?.note === "VERIFY NOTE", "public payments did not refresh");

const disabledPay = await fetch(`${base}/api/admin/payments/humo`, {
  method: "PUT",
  headers: adminHeaders,
  body: JSON.stringify({ enabled: false }),
});
assert(disabledPay.ok, "disable humo failed");
const publicDisabled = await json("/api/payments");
assert(!publicDisabled.data.items.some((item) => item.id === "humo"), "disabled humo still public");
assert(publicDisabled.data.items.length === 5, "public payments should hide disabled");

const restoredPay = await fetch(`${base}/api/admin/payments/uzcard`, {
  method: "PUT",
  headers: adminHeaders,
  body: JSON.stringify({
    label: originalUzcard.label,
    value: originalUzcard.value,
    note: originalUzcard.note,
    enabled: true,
    sort_order: originalUzcard.sort_order,
  }),
});
assert(restoredPay.ok, "restore uzcard failed");
const restoredHumo = await fetch(`${base}/api/admin/payments/humo`, {
  method: "PUT",
  headers: adminHeaders,
  body: JSON.stringify({ enabled: true }),
});
assert(restoredHumo.ok, "restore humo failed");

const lastPublic = await json("/api/usernames?sort=za&limit=1");
const pinTarget = lastPublic.data.items[0];
assert(pinTarget?.username, "missing last username for pin test");
const pinAdmin = await json(`/api/admin/usernames?q=${encodeURIComponent(pinTarget.username)}`, { headers: { cookie } });
const pinRow = pinAdmin.data.items.find((item) => item.username === pinTarget.username);
assert(pinRow?.id, "admin pin target missing");

const pinned = await fetch(`${base}/api/admin/usernames/${pinRow.id}`, {
  method: "PATCH",
  headers: adminHeaders,
  body: JSON.stringify({ pin_rank: 1 }),
});
assert(pinned.ok, "pin update failed");
const pinnedBody = await pinned.json();
assert(pinnedBody.pin_rank === 1, "pin_rank not saved");
const firstAz = await json("/api/usernames?sort=az&limit=4");
assert(firstAz.data.items[0]?.username === pinTarget.username, `pinned item should lead az, got ${firstAz.data.items[0]?.username}`);
assert(firstAz.data.items[0]?.pinned === true, "pinned flag missing");
const pinnedFilter = await json("/api/admin/usernames?status=pinned&limit=10", { headers: { cookie } });
assert(pinnedFilter.data.items.some((item) => item.username === pinTarget.username), "pinned filter missed item");

const cleared = await fetch(`${base}/api/admin/usernames/${pinRow.id}`, {
  method: "PATCH",
  headers: adminHeaders,
  body: JSON.stringify({ pin_rank: "" }),
});
assert(cleared.ok, "clear pin failed");
const clearedBody = await cleared.json();
assert(clearedBody.pin_rank == null, "pin_rank not cleared");
const afterClear = await json("/api/usernames?sort=az&limit=1");
assert(afterClear.data.items[0]?.username !== pinTarget.username || afterClear.data.items[0]?.pinned === false, "cleared pin still first");

const created = await fetch(`${base}/api/admin/usernames`, {
  method: "POST",
  headers: adminHeaders,
  body: JSON.stringify({ username: "zzq9", price: "66", pin_rank: 2 }),
});
assert(created.status === 201, `create pinned username ${created.status}`);
const createdBody = await created.json();
const createdAdmin = await json("/api/admin/usernames?q=zzq9", { headers: { cookie } });
assert(createdAdmin.data.items[0]?.pin_rank === 2, "created pin_rank missing");
assert(createdAdmin.data.items[0]?.delivery === "Manual", "omitted delivery should default to Manual");
const deleted = await fetch(`${base}/api/admin/usernames/${createdBody.id}`, {
  method: "DELETE",
  headers: adminHeaders,
});
assert(deleted.ok, "cleanup created username failed");

{
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await enterStorefront(page);

  async function openCheckout(label) {
    await page.locator("#grid .card").first().click();
    await page.waitForSelector("#flipOverlay:not([hidden])");
    const box = await page.locator("#flipOverlay").boundingBox();
    assert(box, `${label} checkout missing`);
    assert(box.y >= -2 && box.y <= 12, `${label} checkout top ${box.y}`);
    assert(box.y + box.height <= 846, `${label} checkout bottom ${box.y + box.height}`);
    assert(box.height >= 600, `${label} checkout height ${box.height}`);
  }

  await openCheckout("top");
  assert(await page.locator("#receiptMethod").textContent() === "Uzcard", "checkout should start on Uzcard");
  await page.locator("#flipClose").click();
  await page.waitForFunction(() => document.getElementById("flipOverlay").hidden);

  for (let i = 0; i < 8; i += 1) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(250);
    const y = await page.evaluate(() => window.scrollY);
    if (y >= 1200) break;
  }
  await page.evaluate(() => window.scrollTo(0, Math.max(1200, window.scrollY)));
  const scrolled = await page.evaluate(() => window.scrollY);
  assert(scrolled >= 1200, `expected scrolled checkout, got ${scrolled}`);
  await page.evaluate(() => {
    const cards = [...document.querySelectorAll("#grid .card")];
    const visible = cards.find((card) => {
      const rect = card.getBoundingClientRect();
      return rect.top > 80 && rect.bottom < window.innerHeight - 20;
    });
    visible?.click();
  });
  await page.waitForSelector("#flipOverlay:not([hidden])");
  const scrolledBox = await page.locator("#flipOverlay").boundingBox();
  assert(scrolledBox, "scrolled checkout missing");
  assert(scrolledBox.y >= -2 && scrolledBox.y <= 12, `scrolled checkout top ${scrolledBox.y}`);
  assert(scrolledBox.y + scrolledBox.height <= 846, `scrolled checkout bottom ${scrolledBox.y + scrolledBox.height}`);
  assert(scrolledBox.height >= 600, `scrolled checkout height ${scrolledBox.height}`);

  await page.locator('#payDots button[data-index="1"]').click();
  await page.waitForFunction(() => document.getElementById("receiptMethod").textContent === "Humo"
    && document.querySelector('#payDots button[data-index="1"]')?.classList.contains("is-active"));
  assert(await page.locator("#receiptValue").textContent(), "humo rekvizit missing");
  assert(await page.locator('#payDots button[data-index="1"]').evaluate((node) => node.classList.contains("is-active")), "humo dot inactive");

  await page.locator('#payDots button[data-index="4"]').click();
  await page.waitForFunction(() => ["BTC", "USDT"].includes(document.getElementById("receiptMethod").textContent)
    && document.querySelector("#payDots button.is-active")?.getAttribute("data-index") === "4");
  const lateMethod = await page.locator("#receiptMethod").textContent();
  assert(lateMethod === "BTC" || lateMethod === "USDT", `late method ${lateMethod}`);
  assert(await page.locator('#payDots button.is-active').getAttribute("data-index") === "4", "late dot inactive");

  await page.locator("#flipClose").click();
  await page.waitForFunction(() => document.getElementById("flipOverlay").hidden);
  await page.click("#menuBtn");
  await page.waitForFunction(() => document.body.classList.contains("drawer-open"));
  assert(await page.locator(".platform-btn").count() === 6, "drawer should show 6 platforms");
  await browser.close();
}

{
  const counts = {};
  for (const pattern of ["L", "N", "M", "NL"]) {
    const pageData = await json(`/api/usernames?pattern=${pattern}&limit=1`);
    assert(pageData.res.ok, `pattern ${pattern} failed`);
    counts[pattern] = pageData.data.total;
  }
  console.log(`pattern counts: L=${counts.L} N=${counts.N} M=${counts.M} NL=${counts.NL}`);
  const expected = { L: 0, N: 0, M: 0, NL: 0 };
  for (const item of catalog.items) {
    const clean = String(item.username || "").replace(/^@/, "").toLowerCase();
    const letters = /^[a-z]+$/.test(clean);
    const digits = /^[0-9]+$/.test(clean);
    if (letters) expected.L += 1;
    if (digits) expected.N += 1;
    if (!letters && !digits) expected.M += 1;
    if (/^[a-z0-9]{4}$/.test(clean) && (clean.match(/[a-z]/g) || []).length === 1 && (clean.match(/[0-9]/g) || []).length === 3) {
      expected.NL += 1;
    }
  }
  for (const pattern of ["L", "N", "M", "NL"]) {
    assert(counts[pattern] === expected[pattern], `pattern ${pattern} total ${counts[pattern]} expected ${expected[pattern]}`);
  }
  const nlFour = await json("/api/usernames?pattern=NL&len=4&limit=1");
  assert(nlFour.data.total === counts.NL, `NL + 4L total ${nlFour.data.total}`);

  const browser = await chromium.launch({ headless: true });
  for (const size of [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
  ]) {
    const page = await browser.newPage({ viewport: size });
    await enterStorefront(page);
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      columns: getComputedStyle(document.getElementById("grid")).gridTemplateColumns.split(" ").filter(Boolean).length,
      cardFilter: getComputedStyle(document.querySelector("#grid .card")).filter,
      faceBackdrop: getComputedStyle(document.querySelector("#grid .card-face")).backdropFilter,
    }));
    assert(overflow.scrollWidth <= overflow.innerWidth, `${size.width} overflow ${overflow.scrollWidth}`);
    assert(overflow.columns === 4, `${size.width} grid columns ${overflow.columns}`);
    assert(!overflow.cardFilter || overflow.cardFilter === "none", `${size.width} card filter ${overflow.cardFilter}`);
    assert(!overflow.faceBackdrop || overflow.faceBackdrop === "none", `${size.width} card backdrop ${overflow.faceBackdrop}`);

    if (size.width === 390) {
      await page.click("#reelsTab");
      await page.waitForFunction(() => !document.getElementById("searchPanel")?.classList.contains("hidden"));
      const creator = page.locator(".creator-link");
      assert(await creator.isVisible(), "creator link hidden");
      assert(await creator.getAttribute("href") === "https://t.me/nx1w", "creator href");
      assert((await creator.textContent())?.includes("creator: @Nx1w"), "creator text");

      const allCount = await page.locator("#resultCount").textContent();
      for (const pattern of ["L", "N", "M", "NL"]) {
        await page.click(`.pattern-btn[data-pattern="${pattern}"]`);
        await page.waitForFunction((expected) => {
          const text = document.getElementById("resultCount")?.textContent || "";
          const digits = String(expected).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
          return text.includes(digits) && text.includes("ta username") && !text.includes("Yuklanmoqda");
        }, counts[pattern]);
        const shown = await page.locator("#resultCount").textContent();
        const digits = String(counts[pattern]).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
        assert(shown?.includes(digits), `${pattern} count ${shown} expected ${digits}`);
        await page.click(`.pattern-btn[data-pattern="${pattern}"]`);
        await page.waitForFunction(() => (document.getElementById("resultCount")?.textContent || "").includes("4 651"));
      }
      assert(allCount?.includes("4 651"), "default count");

      for (let i = 0; i < 8; i += 1) {
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForTimeout(200);
        if ((await page.evaluate(() => window.scrollY)) >= 1200) break;
      }
      await page.evaluate(() => window.scrollTo(0, Math.max(1200, window.scrollY)));
      const scrolledY = await page.evaluate(() => window.scrollY);
      assert(scrolledY >= 1200, "drawer scroll setup");
      await page.evaluate(() => document.getElementById("menuBtn").click());
      await page.waitForFunction(() => document.body.classList.contains("drawer-open"));
      await page.waitForTimeout(400);
      const drawerBox = await page.locator("#appShell").boundingBox();
      assert(drawerBox, "drawer shell missing");
      assert(drawerBox.y > 40 && drawerBox.y < 160, `drawer shell top ${drawerBox.y}`);
      assert(drawerBox.y + drawerBox.height <= 846, `drawer shell bottom ${drawerBox.y + drawerBox.height}`);
      assert(drawerBox.height < 800, `drawer shell should be scaled, height ${drawerBox.height}`);
      const shellScroll = await page.evaluate(() => document.getElementById("appShell").scrollTop);
      assert(shellScroll >= 1100, `drawer shell lost scroll snapshot ${shellScroll}`);
      const visibleName = await page.evaluate(() => {
        const cards = [...document.querySelectorAll("#grid .card")];
        return cards.find((card) => {
          const rect = card.getBoundingClientRect();
          return rect.top > 120 && rect.bottom < 760;
        })?.dataset.username || "";
      });
      assert(visibleName && visibleName !== "0.a2", `drawer should keep scrolled catalog, saw ${visibleName}`);
      const fabOpacity = await page.locator("#premiumFab").evaluate((node) => getComputedStyle(node).opacity);
      assert(Number(fabOpacity) === 0, `crown fab opacity ${fabOpacity}`);
      const cartFabOpacity = await page.locator("#cartFab").evaluate((node) => getComputedStyle(node).opacity);
      assert(Number(cartFabOpacity) === 0, `cart fab opacity ${cartFabOpacity}`);
      await page.click("#drawerShield");
      await page.waitForFunction(() => !document.body.classList.contains("drawer-open"));
      const restoredY = await page.evaluate(() => window.scrollY);
      assert(Math.abs(restoredY - scrolledY) <= 2, `drawer close restored ${restoredY}, expected ${scrolledY}`);
    }

    if (size.width === 320 || size.width === 390 || size.width === 1280) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator("#grid .card").first().click();
      await page.waitForSelector("#flipOverlay:not([hidden])");
      const sheet = await page.locator(".checkout-sheet").boundingBox();
      const overlay = await page.locator("#flipOverlay").boundingBox();
      assert(sheet, `${size.width} checkout sheet missing`);
      assert(overlay, `${size.width} checkout overlay missing`);
      assert(overlay.y >= -2 && overlay.y <= 2, `${size.width} overlay top ${overlay.y}`);
      assert(overlay.height >= size.height - 2, `${size.width} overlay height ${overlay.height}`);
      assert(sheet.x >= -2, `${size.width} sheet left ${sheet.x}`);
      assert(sheet.x + sheet.width <= size.width + 2, `${size.width} sheet right ${sheet.x + sheet.width}`);
      if (size.width === 1280) {
        assert(sheet.width <= 460, `desktop sheet width ${sheet.width}`);
        assert(sheet.y >= 8, `desktop sheet top ${sheet.y}`);
        assert(sheet.y + Math.min(sheet.height, size.height) <= size.height + 2, `desktop sheet bottom`);
        const centered = Math.abs((sheet.x + sheet.width / 2) - size.width / 2);
        assert(centered <= 4, `desktop sheet not centered ${centered}`);
      } else {
        assert(sheet.width <= size.width + 1, `${size.width} sheet wider than viewport`);
        await page.locator("#flipCta").scrollIntoViewIfNeeded();
        const cta = await page.locator("#flipCta").boundingBox();
        assert(cta, `${size.width} checkout cta missing`);
        assert(cta.y >= 0 && cta.y + cta.height <= size.height + 2, `${size.width} checkout cta clipped ${cta.y}`);
      }
      await page.locator("#flipClose").click();
    }
    await page.close();
  }
  await browser.close();
}

{
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const cartAccount = await enterStorefront(page);
  await page.evaluate(() => localStorage.removeItem("igusr_cart_v1"));
  await enterStorefront(page, { ...cartAccount, login: true, reload: true });

  const icons = await page.evaluate(() => {
    const header = document.querySelector(".brand-logo");
    const premium = document.querySelector("#premiumFab img");
    const cart = document.querySelector("#cartFab img");
    return {
      header: header?.naturalWidth || 0,
      premium: premium?.naturalWidth || 0,
      cart: cart?.naturalWidth || 0,
      headerSrc: header?.getAttribute("src") || "",
      listingIg: document.querySelector("#grid .logo-wrap img")?.getAttribute("src") || "",
      listingSvg: Boolean(document.querySelector("#grid .logo-wrap svg")),
      listingBadge: Boolean(document.querySelector("#grid .ig-3d-badge")),
      drawerIg: document.querySelector('.platform-btn[data-platform="instagram"] img')?.getAttribute("src") || "",
    };
  });
  assert(icons.header > 0, `header logo naturalWidth ${icons.header}`);
  assert(icons.premium > 0, `premium logo naturalWidth ${icons.premium}`);
  assert(icons.cart > 0, `order logo naturalWidth ${icons.cart}`);
  assert(icons.headerSrc.includes("header-logo-gold.png"), "header logo src");
  assert(icons.listingSvg, "listing cards should use inline Instagram camera SVG");
  assert(icons.listingBadge, "listing cards should use 3D Instagram badge");
  assert(!icons.listingIg, `listing cards should not load an external Instagram image, got ${icons.listingIg}`);
  assert(icons.drawerIg.includes("/assets/platforms/instagram.jpg"), "drawer instagram logo changed");

  const cards = page.locator("#grid .card");
  const names = [];
  for (let i = 0; i < 3; i += 1) {
    const card = cards.nth(i);
    names.push(await card.getAttribute("data-username"));
    await card.locator(".cart-toggle").click();
    await page.waitForTimeout(80);
  }
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("igusr_cart_v1") || "[]"));
  assert(stored.length === 3, `cart stored ${stored.length}`);
  assert(names.every((name) => stored.some((item) => item.username === name)), "stored usernames mismatch");
  assert(await page.locator("#cartFabBadge").textContent() === "3", "badge should be 3");
  assert(await page.locator("#cartFabBadge").evaluate((node) => !node.classList.contains("hidden")), "badge hidden");

  await enterStorefront(page, { ...cartAccount, login: true, reload: true });
  const restored = await page.evaluate(() => JSON.parse(localStorage.getItem("igusr_cart_v1") || "[]"));
  assert(restored.length === 3, `cart persist ${restored.length}`);
  assert(await page.locator("#cartFabBadge").textContent() === "3", "badge after reload");

  await page.locator("#grid .card").nth(0).locator(".cart-toggle").click();
  await page.waitForFunction(() => document.getElementById("cartFabBadge")?.textContent === "2");
  await page.locator("#cartFab").click();
  await page.waitForSelector("#cartSheet:not([hidden])");
  const remaining = await page.locator("#cartList .cart-row").count();
  assert(remaining === 2, `cart rows after remove ${remaining}`);
  const totalAfterRemove = await page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem("igusr_cart_v1") || "[]");
    return items.reduce((sum, item) => sum + Number(String(item.price_display || item.price).replace(/[^0-9.]/g, "")), 0);
  });
  const totalLabel = await page.locator("#cartTotalLabel").textContent();
  assert(totalLabel?.includes(String(Math.round(totalAfterRemove * 1000) / 1000).replace(/\.0+$/, "")) || totalLabel?.includes("$"), `total label ${totalLabel}`);

  await page.locator("#cartSheetClose").click();
  await page.waitForFunction(() => document.getElementById("cartSheet")?.hidden);

  await page.evaluate(() => localStorage.setItem("igusr_cart_v1", JSON.stringify([])));
  await enterStorefront(page, { ...cartAccount, login: true, reload: true });
  const multiNames = [];
  const multiPrices = [];
  for (let i = 0; i < 3; i += 1) {
    const card = page.locator("#grid .card").nth(i);
    multiNames.push(await card.getAttribute("data-username"));
    multiPrices.push(await card.getAttribute("data-price"));
    await card.locator(".cart-toggle").click();
  }
  const expectedTotal = multiPrices.reduce((sum, price) => sum + Number(String(price).replace(/[^0-9.]/g, "")), 0);
  const expectedDisplay = Number.isInteger(Math.round(expectedTotal * 1000) / 1000)
    ? `$${Math.round(expectedTotal * 1000) / 1000}`
    : `$${Math.round(expectedTotal * 1000) / 1000}`;
  await page.locator("#cartFab").click();
  await page.waitForSelector("#cartSheet:not([hidden])");
  assert(await page.locator("#cartList .cart-row").count() === 3, "my order should list 3 items");
  await page.locator("#cartCheckoutCta").click();
  await page.waitForSelector("#flipOverlay:not([hidden])");
  const receiptText = await page.locator("#receiptItems").textContent();
  for (const name of multiNames) {
    assert(receiptText?.includes(`@${name}`), `receipt missing @${name}`);
  }
  const receiptTotal = await page.locator("#receiptTotal").textContent();
  assert(receiptTotal === expectedDisplay || receiptTotal?.includes(String(expectedTotal)), `receipt total ${receiptTotal} expected ${expectedDisplay}`);
  const cta = await page.locator("#flipCta").getAttribute("href");
  assert(cta?.startsWith("https://t.me/cabror?text="), `cta href ${cta}`);
  const decoded = decodeURIComponent(cta.split("text=")[1] || "");
  for (const name of multiNames) {
    assert(decoded.includes(`@${name}`), `telegram text missing @${name}: ${decoded}`);
  }
  assert(decoded.includes("to‘lov") || decoded.includes("to'lov") || decoded.includes("to‘lov qilmoqchiman") || decoded.includes("Screenshot"), `telegram text ${decoded}`);
  await page.locator("#flipClose").click();
  await page.waitForFunction(() => document.getElementById("flipOverlay")?.hidden);
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("igusr_cart_v1") || "[]"));
  assert(kept.length === 3, "cart should stay intact after checkout cta path");

  await page.waitForTimeout(450);
  await page.locator("#grid .card").first().click();
  await page.waitForSelector("#flipOverlay:not([hidden])");
  assert(await page.locator("#checkoutCartToggle").isVisible(), "single checkout cart toggle missing");
  await page.locator("#flipClose").click();

  const firstCard = page.locator("#grid .card").nth(4);
  const box = await firstCard.boundingBox();
  assert(box, "hold card missing");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(400);
  await page.mouse.up();
  await page.waitForTimeout(200);
  const afterShort = await page.evaluate(() => JSON.parse(localStorage.getItem("igusr_cart_v1") || "[]"));
  assert(afterShort.length === 3, `short press should not add, cart ${afterShort.length}`);
  if (!(await page.locator("#flipOverlay").evaluate((node) => node.hidden))) {
    await page.locator("#flipClose").click();
    await page.waitForFunction(() => document.getElementById("flipOverlay")?.hidden);
  }

  const dragBox = await page.locator("#grid .card").nth(5).boundingBox();
  await page.mouse.move(dragBox.x + dragBox.width / 2, dragBox.y + dragBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(dragBox.x + dragBox.width / 2, dragBox.y + dragBox.height / 2 + 24, { steps: 4 });
  await page.waitForTimeout(300);
  await page.mouse.up();
  const afterDrag = await page.evaluate(() => JSON.parse(localStorage.getItem("igusr_cart_v1") || "[]"));
  assert(afterDrag.length === 3, `drag should not add, cart ${afterDrag.length}`);

  const holdCard = page.locator("#grid .card").nth(6);
  const holdName = await holdCard.getAttribute("data-username");
  const holdBox = await holdCard.boundingBox();
  await page.mouse.move(holdBox.x + holdBox.width / 2, holdBox.y + holdBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(350);
  assert(await holdCard.evaluate((node) => node.classList.contains("is-holding")), "hold progress missing");
  await page.waitForTimeout(4800);
  await page.waitForFunction((name) => {
    const items = JSON.parse(localStorage.getItem("igusr_cart_v1") || "[]");
    return items.some((item) => item.username === name);
  }, holdName);
  await page.waitForSelector(".cart-fly-chip", { timeout: 1200 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  assert(await page.locator("#flipOverlay").evaluate((node) => node.hidden), "hold release opened checkout");
  assert(await page.locator("#cartFabBadge").textContent() === "4", `badge after hold ${await page.locator("#cartFabBadge").textContent()}`);

  const toggle = page.locator("#grid .card").nth(7).locator(".cart-toggle");
  const toggleBox = await toggle.boundingBox();
  const beforeSwipeToggle = await page.evaluate(() => JSON.parse(localStorage.getItem("igusr_cart_v1") || "[]").length);
  await page.mouse.move(toggleBox.x + toggleBox.width / 2, toggleBox.y + toggleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(toggleBox.x + toggleBox.width / 2, toggleBox.y + 40, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  const afterSwipeToggle = await page.evaluate(() => JSON.parse(localStorage.getItem("igusr_cart_v1") || "[]").length);
  assert(afterSwipeToggle === beforeSwipeToggle, "vertical swipe toggled cart");
  assert(await page.locator("#flipOverlay").evaluate((node) => node.hidden), "swipe on plus opened checkout");

  await browser.close();
}

{
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const checking = document.getElementById("authChecking");
    const card = document.getElementById("authCard");
    return Boolean(checking?.classList.contains("hidden") && card && !card.classList.contains("hidden"));
  });
  assert(await page.locator("#authGate").isVisible(), "login gate should show for guests");
  assert(await page.locator("#authCard").isVisible(), "login card should show after silent check");
  const account = await enterStorefront(page);
  assert(await page.locator("#adminTopBtn").evaluate((node) => node.classList.contains("hidden")), "regular users should not see Threads admin icon");
  const posts = await page.locator("#statPosts").textContent();
  assert(posts?.replace(/\s/g, "") === "4651" || posts?.includes("4 651"), `posts stat ${posts}`);
  assert(await page.locator(".profile-stats").textContent().then((text) => text.includes("100K") && text.includes("5")), "decorative stats missing");
  const storyEvents = await page.locator(".story-note").evaluate((node) => getComputedStyle(node).pointerEvents);
  assert(storyEvents === "none", `story note pointer events ${storyEvents}`);
  assert(await page.locator("#searchPanel").evaluate((node) => node.classList.contains("hidden")), "search panel should start collapsed");
  await page.click("#reelsTab");
  await page.waitForFunction(() => !document.getElementById("searchPanel")?.classList.contains("hidden"));
  assert(await page.locator("#searchInput").isVisible(), "reels should open search");
  await page.click("#reelsTab");
  await page.waitForFunction(() => document.getElementById("searchPanel")?.classList.contains("hidden"));
  await page.click("#menuBtn");
  await page.waitForFunction(() => document.body.classList.contains("drawer-open"));
  assert(await page.locator(".platform-btn").count() === 6, "plus button should open existing drawer");
  await page.click("#drawerShield");
  await page.waitForFunction(() => !document.body.classList.contains("drawer-open"));
  await page.click("#settingsMenuBtn");
  await page.waitForSelector("#settingsView:not([hidden])");
  assert(await page.locator("#settingsTitle").textContent() === "Sozlamalar va faollik", "settings title mismatch");
  assert(await page.locator('[data-settings-action="keshbek"]').isVisible(), "Keshbek hisobi row missing");
  await page.fill("#settingsSearch", "keshbek");
  assert(await page.locator('[data-settings-action="profile"]').evaluate((node) => node.classList.contains("is-filtered")), "settings search should hide unrelated rows");
  await page.fill("#settingsSearch", "");
  await page.click('[data-settings-action="keshbek"]');
  await page.waitForSelector("#keshbekView:not([hidden])");
  await page.waitForFunction(() => (document.getElementById("keshbekCode")?.textContent || "").length >= 6);
  assert((await page.locator("#keshbekRemainLabel").textContent())?.includes("Keyingi $5 chegirmaga"), "keshbek remaining copy missing");
  await page.click("#keshbekBack");
  await page.waitForSelector("#settingsView:not([hidden])");
  await page.click("#settingsBack");
  await page.waitForFunction(() => document.getElementById("settingsView")?.hidden);
  await page.click("#editProfileBtn");
  await page.waitForSelector("#editProfileSheet:not([hidden])");
  await page.fill("#editBioInput", "Yangilangan bio");
  let savedName = "";
  for (const candidate of ["@A", "B", "C", "Q", "Z", "ab", "uz"]) {
    await page.fill("#editUsernameInput", candidate);
    await page.click("#editProfileForm button[type='submit']");
    const editClosed = await page.waitForFunction(() => document.getElementById("editProfileSheet")?.hidden, null, { timeout: 2500 }).then(() => true).catch(() => false);
    if (editClosed) {
      savedName = candidate.replace(/^@/, "");
      break;
    }
    const errorText = await page.locator("#editProfileError").textContent();
    if (!errorText?.includes("band")) throw new Error(`edit profile failed: ${errorText}`);
  }
  assert(savedName, "could not save a short profile username");
  assert((await page.locator("#profileBio").textContent())?.includes("Yangilangan bio"), "edited bio missing");
  assert((await page.locator("#profileUsername").textContent()) === savedName, `short username not saved: ${savedName}`);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const checking = document.getElementById("authChecking");
    const card = document.getElementById("authCard");
    const intro = document.getElementById("intro");
    if (card && !card.classList.contains("hidden")) return false;
    return Boolean((intro && !intro.hidden) || (checking && checking.classList.contains("hidden") && document.getElementById("profileGlass")));
  }, null, { timeout: 10000 });
  assert(await page.locator("#authCard").evaluate((node) => node.classList.contains("hidden")), "login card should not flash after reload");
  await enterStorefront(page, { ...account, login: true, reload: true });
  assert((await page.locator("#profileUsername").textContent()) === savedName, "session should persist after reload");
  await page.close();

  {
    const avatarPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const avatarAccount = await enterStorefront(avatarPage);
    const beforeAvatar = await avatarPage.locator("#profileAvatar").getAttribute("src");
    assert(beforeAvatar?.includes("header-logo-gold.png"), `default avatar ${beforeAvatar}`);
    await avatarPage.click("#editProfileBtn");
    await avatarPage.waitForSelector("#editProfileSheet:not([hidden])");
    const pngPath = path.join(tmpdir(), `avatar-${Date.now()}.png`);
    writeFileSync(pngPath, Buffer.from(TINY_PNG.split(",")[1], "base64"));
    await avatarPage.setInputFiles("#avatarFileInput", pngPath);
    await avatarPage.waitForFunction(() => {
      const src = document.getElementById("profileAvatar")?.getAttribute("src") || "";
      return src.startsWith("data:image/");
    }, null, { timeout: 8000 });
    const previewSrc = await avatarPage.locator("#avatarPreview").getAttribute("src");
    assert(previewSrc?.startsWith("data:image/"), `avatar preview ${previewSrc}`);
    await avatarPage.click("#editProfileClose");
    await avatarPage.waitForFunction(() => document.getElementById("editProfileSheet")?.hidden);
    const liveSrc = await avatarPage.locator("#profileAvatar").getAttribute("src");
    assert(liveSrc?.startsWith("data:image/"), `profile avatar after select ${liveSrc}`);
    await enterStorefront(avatarPage, { ...avatarAccount, login: true, reload: true });
    const reloadedSrc = await avatarPage.locator("#profileAvatar").getAttribute("src");
    assert(reloadedSrc?.startsWith("data:image/"), `avatar should persist after reload ${reloadedSrc}`);
    await avatarPage.click("#editProfileBtn");
    await avatarPage.waitForSelector("#editProfileSheet:not([hidden])");
    assert(await avatarPage.locator("#avatarFileInput").isDisabled(), "avatar input should lock after first upload");
    assert(await avatarPage.locator("#avatarLockNote").isVisible(), "avatar lock note missing");
    await avatarPage.close();
  }

  {
    const invalidPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await enterStorefront(invalidPage);
    await invalidPage.click("#editProfileBtn");
    await invalidPage.waitForSelector("#editProfileSheet:not([hidden])");
    const badPath = path.join(tmpdir(), `avatar-bad-${Date.now()}.txt`);
    writeFileSync(badPath, "not-an-image");
    await invalidPage.setInputFiles("#avatarFileInput", badPath);
    await invalidPage.waitForFunction(() => {
      const text = document.getElementById("editProfileError")?.textContent || "";
      return text.includes("JPEG") || text.includes("PNG") || text.includes("WEBP") || text.includes("rasm");
    }, null, { timeout: 5000 });
    const invalidError = await invalidPage.locator("#editProfileError").textContent();
    assert(invalidError && invalidError.length > 8, `invalid avatar error ${invalidError}`);
    const unchanged = await invalidPage.locator("#profileAvatar").getAttribute("src");
    assert(unchanged?.includes("header-logo-gold.png"), `invalid file changed avatar ${unchanged}`);
    await invalidPage.close();
  }

  for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const sized = await browser.newPage({ viewport: size });
    await enterStorefront(sized);
    const overflow = await sized.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    assert(overflow.scrollWidth <= overflow.innerWidth, `profile ${size.width} overflow ${overflow.scrollWidth}`);
    await sized.close();
  }
  await browser.close();
}

{
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${base}/admin`, { waitUntil: "domcontentloaded" });
  await page.fill("#passwordInput", password);
  await page.click("#loginForm button[type='submit']");
  await page.waitForSelector("#adminApp:not(.hidden)");
  await page.waitForSelector("#adminList .card");

  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    columns: getComputedStyle(document.getElementById("adminList")).gridTemplateColumns.split(" ").filter(Boolean).length,
    cards: document.querySelectorAll("#adminList .card").length,
    cartToggle: document.querySelectorAll(".cart-toggle").length,
    cartFab: Boolean(document.getElementById("cartFab")),
    badge: Boolean(document.querySelector("#adminList .ig-3d-badge")),
    searchHidden: document.getElementById("adminSearchPanel")?.classList.contains("hidden"),
    buyer: document.getElementById("buyerViewBtn")?.textContent || "",
  }));
  assert(layout.scrollWidth <= layout.innerWidth, `admin 390 overflow ${layout.scrollWidth}`);
  assert(layout.columns === 4, `admin 390 columns ${layout.columns}`);
  assert(layout.cards >= 4, `admin cards ${layout.cards}`);
  assert(layout.cartToggle === 0, "admin cards should not include cart toggles");
  assert(!layout.cartFab, "admin should not render My Order");
  assert(layout.badge, "admin cards should reuse Instagram badge");
  assert(layout.searchHidden, "admin search should start collapsed");
  assert(layout.buyer.includes("Xaridor ko‘rinishi"), "admin buyer view label");

  await page.locator("#adminList .card").first().click();
  await page.waitForSelector("#editSheet:not([hidden])");
  assert(await page.locator("#editUsername").inputValue(), "edit sheet username missing");
  await page.locator("#editClose").click();
  await page.waitForFunction(() => document.getElementById("editSheet")?.hidden);

  await page.click("#searchToggleBtn");
  await page.waitForFunction(() => !document.getElementById("adminSearchPanel")?.classList.contains("hidden"));
  await page.fill("#adminSearch", "c77r");
  await page.waitForFunction(() => document.querySelector('#adminList .card[data-username="c77r"]'));
  await page.fill("#adminSearch", "");
  await page.waitForSelector("#adminList .card");

  await page.click("#menuBtn");
  await page.waitForFunction(() => document.body.classList.contains("drawer-open"));
  assert(await page.locator('.drawer-cat[data-cat="3L"]').isVisible(), "admin drawer missing 3L");
  assert(await page.locator('.drawer-cat[data-cat="4L"]').isVisible(), "admin drawer missing 4L");
  assert(await page.locator('.drawer-cat[data-cat="premium"]').isVisible(), "admin drawer missing Premium");
  assert(await page.locator("#logoutBtn").isVisible(), "admin drawer missing Chiqish");
  await page.click("#drawerShield");
  await page.waitForFunction(() => !document.body.classList.contains("drawer-open"));

  await page.click("#premiumFab");
  await page.waitForSelector("#premiumView.is-open");
  await page.waitForSelector('#premiumGrid .premium-card[data-username="c77r"]');
  const premiumText = await page.locator("#premiumGrid").textContent();
  assert(premiumText?.includes("@c77r"), "admin premium missing c77r");
  assert(premiumText?.includes("@77xx"), "admin premium missing 77xx");
  assert(premiumText?.includes("@o222"), "admin premium missing o222");
  assert(premiumText?.includes("Kelishuv") || premiumText?.includes("$"), "admin premium missing price labels");
  await page.locator('#premiumGrid .premium-card[data-username="c77r"]').click();
  await page.waitForSelector("#editSheet:not([hidden])");
  assert(await page.locator("#editUsername").inputValue() === "c77r", "premium card should open admin editor");
  await page.locator("#editClose").click();

  await assertAdminHeaderGap(page, 390);
  await page.close();

  for (const size of [
    { width: 320, height: 568 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
  ]) {
    const sized = await browser.newPage({ viewport: size });
    await sized.goto(`${base}/admin`, { waitUntil: "domcontentloaded" });
    if (await sized.locator("#loginCard").evaluate((node) => !node.classList.contains("hidden"))) {
      await sized.fill("#passwordInput", password);
      await sized.click("#loginForm button[type='submit']");
    }
    await sized.waitForSelector("#adminList .card");
    const overflow = await sized.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      columns: getComputedStyle(document.getElementById("adminList")).gridTemplateColumns.split(" ").filter(Boolean).length,
    }));
    assert(overflow.scrollWidth <= overflow.innerWidth, `admin ${size.width} overflow ${overflow.scrollWidth}`);
    assert(overflow.columns === 4, `admin ${size.width} columns ${overflow.columns}`);
    await assertAdminHeaderGap(sized, size.width);
    await sized.close();
  }
  await browser.close();
}

{
  const { cashbackSnapshot } = await import("../src/referral.js");
  const cases = [
    [0, 0, 0, 20, 0],
    [19, 0, 19, 1, 0],
    [20, 0, 20, 20, 5],
    [21, 0, 1, 19, 5],
    [40, 0, 20, 20, 10],
    [40, 5, 20, 20, 5],
  ];
  for (const [invited, redeemed, progress, remaining, available] of cases) {
    const snap = cashbackSnapshot(invited, redeemed);
    assert(snap.progress === progress, `progress ${invited}/${redeemed} => ${snap.progress}`);
    assert(snap.remaining === remaining, `remaining ${invited}/${redeemed} => ${snap.remaining}`);
    assert(snap.availableUsd === available, `available ${invited}/${redeemed} => ${snap.availableUsd}`);
    assert(snap.nextRewardLabel === `Keyingi $5 chegirmaga ${remaining} ta taklif qoldi`, "remaining label");
  }
}

{
  const stamp = Date.now();
  async function registerUser(username, referralCode, ip) {
    const res = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "same-origin",
        "x-forwarded-for": ip,
      },
      body: JSON.stringify({
        username,
        password: "verify-pass",
        ...(referralCode ? { referralCode } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }
  async function referralFor(token) {
    const res = await fetch(`${base}/api/referral`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  const owner = await registerUser(`refown${stamp}`, "", `203.0.113.${(stamp % 200) + 1}`);
  assert(owner.res.status === 201, `referral owner register ${owner.res.status}`);
  const ownerToken = owner.data.token;
  const first = await referralFor(ownerToken);
  assert(first.res.ok, "referral state failed");
  assert(first.data.invitedCount === 0, `new owner invited ${first.data.invitedCount}`);
  assert(first.data.remaining === 20, `new owner remaining ${first.data.remaining}`);
  assert(first.data.code && first.data.code.length >= 6, "referral code missing");
  const stable = await referralFor(ownerToken);
  assert(stable.data.code === first.data.code, "referral code should stay stable");

  const selfTry = await registerUser(`refself${stamp}`, first.data.code, `203.0.113.${((stamp + 3) % 200) + 1}`);
  assert(selfTry.res.status === 201, "referred register should succeed");
  const afterOne = await referralFor(ownerToken);
  assert(afterOne.data.invitedCount === 1, `invited after one ${afterOne.data.invitedCount}`);

  const dup = await registerUser(`refself${stamp}`, first.data.code, `203.0.113.${((stamp + 4) % 200) + 1}`);
  assert(dup.res.status === 409, "duplicate username should not count twice");
  const afterDup = await referralFor(ownerToken);
  assert(afterDup.data.invitedCount === 1, "duplicate registration counted");

  for (let i = 0; i < 18; i += 1) {
    const invited = await registerUser(`refi${stamp}n${i}`, first.data.code, `198.51.100.${(i % 200) + 1}`);
    assert(invited.res.status === 201, `invite ${i} status ${invited.res.status}`);
  }
  const at19 = await referralFor(ownerToken);
  assert(at19.data.invitedCount === 19, `expected 19 invites, got ${at19.data.invitedCount}`);
  assert(at19.data.availableUsd === 0, `19 invites should not award cashback, got ${at19.data.availableUsd}`);
  assert(at19.data.remaining === 1, `19 invites remaining ${at19.data.remaining}`);

  const twentieth = await registerUser(`refi${stamp}n19`, first.data.code, "198.51.100.220");
  assert(twentieth.res.status === 201, "20th invite failed");
  const at20 = await referralFor(ownerToken);
  assert(at20.data.invitedCount === 20, `expected 20 invites, got ${at20.data.invitedCount}`);
  assert(at20.data.availableUsd === 5, `20 invites should award $5, got ${at20.data.availableUsd}`);
  assert(at20.data.progress === 20, `20 invites progress ${at20.data.progress}`);

  const twentyFirst = await registerUser(`refi${stamp}n20`, first.data.code, "198.51.100.221");
  assert(twentyFirst.res.status === 201, "21st invite failed");
  const at21 = await referralFor(ownerToken);
  assert(at21.data.invitedCount === 21, `expected 21 invites, got ${at21.data.invitedCount}`);
  assert(at21.data.availableUsd === 5, `21 invites available ${at21.data.availableUsd}`);
  assert(at21.data.remaining === 19, `21 invites remaining ${at21.data.remaining}`);

  for (let i = 21; i < 40; i += 1) {
    const invited = await registerUser(`refi${stamp}n${i}`, first.data.code, `192.0.2.${(i % 200) + 1}`);
    assert(invited.res.status === 201, `invite ${i} status ${invited.res.status}`);
  }
  const at40 = await referralFor(ownerToken);
  assert(at40.data.invitedCount === 40, `expected 40 invites, got ${at40.data.invitedCount}`);
  assert(at40.data.availableUsd === 10, `40 invites should award $10, got ${at40.data.availableUsd}`);

  const redeem = await fetch(`${base}/api/referral/redeem`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({ amount: 5 }),
  });
  const redeemed = await redeem.json().catch(() => ({}));
  assert(redeem.ok, `redeem failed ${redeem.status}`);
  assert(redeemed.availableUsd === 5, `available after redeem ${redeemed.availableUsd}`);
}

console.log("verify: all checks passed");
