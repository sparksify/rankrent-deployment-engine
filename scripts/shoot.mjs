// Reusable screenshot + basic visual-QA tool (Playwright, drives installed Chrome).
// Usage: node scripts/shoot.mjs <shotsJsonPath>
// shots: [{ url, out, width, height?, mobile?, waitMs?, fullPage? }]
import { chromium } from "playwright";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const shots = JSON.parse(readFileSync(process.argv[2], "utf8"));
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const s of shots) {
    const context = await browser.newContext({
      viewport: { width: s.width, height: s.height ?? (s.mobile ? 844 : 900) },
      deviceScaleFactor: 2,
      isMobile: !!s.mobile,
      hasTouch: !!s.mobile,
    });
    const page = await context.newPage();
    try {
      await page.goto(s.url, { waitUntil: "load", timeout: 60000 }).catch(() => {});
      await page.waitForTimeout(s.waitMs ?? 800);
      // scroll through to trigger any lazy content, then back to top
      await page.evaluate(async () => {
        await new Promise((r) => { let y = 0; const t = setInterval(() => { window.scrollTo(0, y); y += 800; if (y > document.body.scrollHeight) { clearInterval(t); r(); } }, 60); });
        window.scrollTo(0, 0);
      }).catch(() => {});
      await page.waitForTimeout(400);
      mkdirSync(dirname(s.out), { recursive: true });
      if (s.selector) {
        const el = await page.$(s.selector);
        if (el) await el.screenshot({ path: s.out });
        else console.log(`  (selector not found: ${s.selector})`);
      } else {
        await page.screenshot({ path: s.out, fullPage: s.fullPage !== false });
      }
      let qa = {};
      try {
        qa = await page.evaluate(() => {
          const de = document.documentElement;
          return {
            overflow: de.scrollWidth - de.clientWidth,
            imgs: document.images.length,
            broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length,
            tel: document.querySelectorAll('a[href^="tel:"]').length,
            forms: document.querySelectorAll("form").length,
            h: de.scrollHeight,
          };
        });
      } catch {}
      console.log(`${s.out} :: ${s.width}px${s.mobile ? " mobile" : ""} h=${qa.h ?? "?"} overflow=${qa.overflow ?? "?"} imgs=${qa.imgs ?? "?"}(broken ${qa.broken ?? "?"}) tel=${qa.tel ?? "?"} forms=${qa.forms ?? "?"}`);
    } catch (e) {
      console.log(`${s.out} :: ERROR ${e.message.split("\n")[0]}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
