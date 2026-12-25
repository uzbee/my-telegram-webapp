import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3000";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function withPage(viewport, fn) {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const context = await browser.newContext({
    viewport,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  const skip = page.locator("#introSkip");
  if (await skip.count()) {
    await skip.click();
    await page.waitForFunction(() => {
      const intro = document.getElementById("intro");
      return !intro || intro.hidden || getComputedStyle(intro).pointerEvents === "none";
    });
  }
  await page.waitForSelector(".card");
  try {
    await fn(page);
  } finally {
    await browser.close();
  }
}

async function cardCenter(page, selector = ".card") {
  return page.$eval(selector, (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
}

async function swipe(page, start, dx, dy, steps = 10) {
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: start.x, y: start.y }],
  });
  for (let i = 1; i <= steps; i += 1) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: start.x + (dx * i) / steps, y: start.y + (dy * i) / steps }],
    });
  }
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

async function modalState(page) {
  return page.evaluate(() => ({
    hidden: document.getElementById("flipOverlay").hidden,
    title: document.getElementById("flipBackName")?.textContent,
    price: document.getElementById("flipBackPrice")?.textContent,
    scrollY: window.scrollY,
    bodyScroll: document.body.classList.contains("modal-open"),
  }));
}

async function runViewport(viewport) {
  const label = `${viewport.width}x${viewport.height}`;

  await withPage(viewport, async (page) => {
    const start = await cardCenter(page);
    const before = await page.evaluate(() => window.scrollY);
    await swipe(page, start, 0, -220);
    await page.evaluate(() => {
      document.querySelector(".card")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await page.waitForTimeout(450);
    const afterUp = await modalState(page);
    assert(afterUp.hidden, `${label} vertical swipe up opened modal`);
    assert(afterUp.scrollY > before, `${label} vertical swipe up did not scroll`);
    assert((await modalState(page)).hidden, `${label} trailing click after swipe opened modal`);
  });

  await withPage(viewport, async (page) => {
    await page.evaluate(() => window.scrollTo(0, 280));
    const start = await cardCenter(page);
    const before = await page.evaluate(() => window.scrollY);
    await swipe(page, start, 0, 220);
    await page.waitForTimeout(450);
    const afterDown = await modalState(page);
    assert(afterDown.hidden, `${label} vertical swipe down opened modal`);
    assert(afterDown.scrollY < before, `${label} vertical swipe down did not scroll`);
  });

  await withPage(viewport, async (page) => {
    const start = await cardCenter(page);
    await swipe(page, start, 36, -180);
    await page.waitForTimeout(450);
    assert((await modalState(page)).hidden, `${label} diagonal swipe opened modal`);
  });

  await withPage(viewport, async (page) => {
    await page.fill("#searchInput", "09bx");
    await page.waitForFunction(() => document.querySelector(".username")?.textContent === "@09bx");
    const start = await cardCenter(page);
    await page.touchscreen.tap(start.x, start.y);
    await page.waitForTimeout(550);
    const opened = await modalState(page);
    assert(!opened.hidden, `${label} clean tap did not open modal`);
    assert(opened.title === "@09bx", `${label} modal title ${opened.title}`);
    assert(opened.price === "$66", `${label} modal price ${opened.price}`);
  });

  await withPage(viewport, async (page) => {
    const cards = await page.$$eval(".card", (els) => els.slice(0, 2).map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }));
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: cards[0].x, y: cards[0].y }],
    });
    await page.waitForTimeout(250);
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: cards[1].x, y: cards[1].y }],
    });
    const zoomed = await page.evaluate(() => document.querySelectorAll(".card.is-hot").length);
    assert(zoomed >= 1, `${label} hold-drag did not zoom a card`);
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(450);
    assert((await modalState(page)).hidden, `${label} drag-zoom release opened modal`);
  });

  await withPage(viewport, async (page) => {
    await page.fill("#searchInput", "09bx");
    await page.waitForFunction(() => document.querySelector(".username")?.textContent === "@09bx");
    const start = await cardCenter(page);
    await page.touchscreen.tap(start.x, start.y);
    await page.waitForTimeout(550);
    assert(!(await modalState(page)).hidden, `${label} modal did not open for inner swipe`);
    const face = await page.$eval(".flip-back", (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + Math.min(180, r.height / 2) };
    });
    const before = await page.evaluate(() => ({
      pageY: window.scrollY,
      faceScroll: document.querySelector(".flip-back").scrollTop,
    }));
    await swipe(page, face, 0, -140, 8);
    await page.waitForTimeout(300);
    const after = await modalState(page);
    const faceScroll = await page.$eval(".flip-back", (el) => el.scrollTop);
    assert(!after.hidden, `${label} modal closed during inner vertical swipe`);
    assert(after.scrollY === before.pageY, `${label} background scrolled while modal open`);
    assert(faceScroll >= before.faceScroll, `${label} modal inner scroll moved unexpectedly`);
  });

  await withPage(viewport, async (page) => {
    await page.click("#premiumFab");
    await page.waitForSelector("#premiumView.is-open");
    await page.waitForSelector('.premium-card[data-username="o222"]');
    await page.waitForTimeout(700);
    const start = await cardCenter(page, '.premium-card[data-username="o222"]');
    await swipe(page, start, 0, -160);
    await page.waitForTimeout(450);
    assert((await modalState(page)).hidden, `${label} premium vertical swipe opened modal`);
    const tap = await cardCenter(page, '.premium-card[data-username="o222"]');
    await page.touchscreen.tap(tap.x, tap.y);
    await page.waitForTimeout(550);
    const opened = await modalState(page);
    assert(!opened.hidden, `${label} premium tap did not open modal`);
    assert(opened.title === "@o222", `${label} premium modal title ${opened.title}`);
    assert(opened.price === "Kelishuv" || !opened.price, `${label} premium modal price ${opened.price}`);
  });

  console.log(`touch-gestures: ${label} passed`);
}

await runViewport({ width: 390, height: 844 });
await runViewport({ width: 390, height: 667 });
console.log("touch-gestures: all checks passed");
