/**
 * Screenshots of the UI running against FakeApiClient.
 *   npm run build:fake && (npx vite preview --port 4173 &) && npm run screenshots
 * Third-party image hosts are unreachable in the dev sandbox (and we don't want
 * to hit them anyway), so every non-local request is answered with a generated
 * SVG placeholder of a stable colour.
 */
const { chromium } = require("playwright");
const path = require("node:path");

const BASE = process.env.BASE_URL || "http://localhost:4173";
const OUT = path.join(__dirname, "..", "screenshots");

function placeholder(url) {
  let h = 0;
  for (const c of url) h = (h * 31 + c.charCodeAt(0)) % 360;
  const isAvatar = /avatar|yt3\.ggpht|avatars\d?\.githubusercontent|guardian-logo/.test(url);
  const [w, hgt] = /shorts|oar2/.test(url) ? [540, 960] : isAvatar ? [96, 96] : [800, 520];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="hsl(${h} 45% 62%)"/><stop offset="1" stop-color="hsl(${(h + 50) % 360} 50% 38%)"/></linearGradient></defs>
<rect width="100%" height="100%" fill="url(#g)"/>
${isAvatar ? "" : `<circle cx="${w * 0.78}" cy="${hgt * 0.28}" r="${hgt * 0.11}" fill="hsl(${h} 80% 92% / .8)"/>
<path d="M0 ${hgt * 0.8} L${w * 0.3} ${hgt * 0.45} L${w * 0.55} ${hgt * 0.7} L${w * 0.75} ${hgt * 0.5} L${w} ${hgt * 0.78} V${hgt} H0Z" fill="hsl(${(h + 180) % 360} 30% 22% / .55)"/>`}
</svg>`;
}

async function shoot(browser, { name, width, height, hash, query = "", full = false, prep }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.route(
    (u) => !u.href.startsWith(BASE),
    (route) => route.fulfill({ status: 200, contentType: "image/svg+xml", body: placeholder(route.request().url()) }),
  );
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${BASE}/?latency=0${query}#/${hash}`);
  await page.waitForLoadState("networkidle");
  if (prep) await prep(page);
  if (full) {
    // Load lazy images without scrolling (scrolling past posts would mark them read).
    await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => (i.loading = "eager")));
    await page.waitForLoadState("networkidle");
  }
  await page.waitForTimeout(300);
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: full });
  if (errors.length) console.error(name, "page errors:", errors);
  console.log("wrote", path.relative(process.cwd(), file));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  const mobile = { width: 390, height: 844 };
  const desktop = { width: 1280, height: 900 };
  const atTop = async (p) => {
    await p.waitForSelector(".post-card");
    await p.evaluate(() => window.scrollTo(0, 0));
  };
  try {
    // Feed as the reader lands on it: scrolled to the oldest unread, scrollback above.
    await shoot(browser, { name: "feed-mobile", ...mobile, hash: "feed", prep: (p) => p.waitForSelector(".post-card.is-current") });
    await shoot(browser, { name: "feed-desktop", ...desktop, hash: "feed", prep: (p) => p.waitForSelector(".post-card.is-current") });
    // Top of feed: error banner + scrollback (read) posts.
    await shoot(browser, { name: "feed-top-mobile", ...mobile, hash: "feed", prep: atTop });
    // Full-page renders show every post kind.
    await shoot(browser, { name: "feed-full-mobile", ...mobile, hash: "feed", full: true, prep: atTop });
    await shoot(browser, { name: "feed-full-desktop", ...desktop, hash: "feed", full: true, prep: atTop });
    // Caught-up end state: press j until the end.
    await shoot(browser, {
      name: "caught-up-mobile",
      ...mobile,
      hash: "feed",
      prep: async (p) => {
        await p.waitForSelector(".post-card.is-current");
        for (let i = 0; i < 40 && !(await p.$(".caught-up")); i++) {
          await p.keyboard.press("j");
          await p.waitForTimeout(40);
        }
        await p.waitForSelector(".caught-up");
        await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      },
    });
    await shoot(browser, {
      name: "sources-mobile",
      ...mobile,
      hash: "sources",
      prep: async (p) => {
        await p.waitForSelector(".source-row");
        await p.getByRole("radio", { name: "Reddit" }).check();
        await p.getByLabel("Subreddit").fill("r/rust");
        await p.getByRole("button", { name: "Preview" }).click();
        await p.waitForSelector(".preview");
        await p.evaluate(() => window.scrollTo(0, 0));
      },
    });
    await shoot(browser, {
      name: "saved-mobile",
      ...mobile,
      hash: "feed",
      prep: async (p) => {
        await p.waitForSelector(".post-card.is-current");
        await p.locator(".post-card.is-current .save-button").click();
        await p.evaluate(() => (location.hash = "/saved"));
        await p.waitForSelector(".saved-entry");
      },
    });
    await shoot(browser, { name: "settings-mobile", ...mobile, hash: "settings", prep: (p) => p.waitForSelector("form") });
    await shoot(browser, { name: "signin-mobile", ...mobile, hash: "signin", query: "&signedOut", prep: (p) => p.waitForSelector("form") });
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
