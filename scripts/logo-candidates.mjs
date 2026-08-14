// Generate several logo candidates with different typography directions, using
// the committed brand-seeds as style references. Writes candidates + a review
// gallery so a human can pick the winner.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

const envFile = join(ROOT, ".env");
const env = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
const KEY = process.env.OPENROUTER_API_KEY || (env.match(/OPENROUTER_API_KEY=(.+)/) || [])[1]?.trim();
if (!KEY) { console.error("No OPENROUTER_API_KEY (env var or .env)"); process.exit(1); }
const MODEL = "google/gemini-3-pro-image";

const brand = { primary: process.argv[2] ?? "Epoxy Flooring", secondary: process.argv[3] ?? "Prosper, TX", niche: process.argv[4] ?? "epoxy flooring" };
const outDir = join(ROOT, "apps/site/public/brand", "candidates");
mkdirSync(outDir, { recursive: true });

const seedDir = join(ROOT, "brand-seeds");
const refs = (existsSync(seedDir) ? readdirSync(seedDir) : [])
  .filter((f) => /\.(jpe?g|png)$/i.test(f))
  .sort()
  .map((f) => `data:${f.endsWith(".png") ? "image/png" : "image/jpeg"};base64,${readFileSync(join(seedDir, f)).toString("base64")}`);

const directions = {
  "distinctive-display": "A bold, distinctive DISPLAY typeface with real character (e.g. a modern slab-serif or a chunky geometric display — NOT a default sans), paired with a rich, integrated emblem mark.",
  "custom-serif": "An elegant, custom SERIF wordmark with an artful, distinctive emblem — refined and premium, not generic.",
  "industrial-condensed": "A chunky, INDUSTRIAL CONDENSED sans wordmark with a confident, integrated mark — strong and durable.",
  "premium-italic": "A premium wordmark where the primary word is bold and a secondary accent word is ITALIC/script — paired with a refined, distinctive icon.",
};

async function gen(name, dir) {
  const prompt = [
    `Using the attached images ONLY as style inspiration (shape language, color palette, typography, badge/emblem treatment, and overall design vibe), create a brand-new horizontal lockup logo for a professional local ${brand.niche} company named "${brand.primary} ${brand.secondary}".`,
    "Do NOT copy any reference logo. Use their style as a starting point only.",
    `The wordmark must read "${brand.primary}" with "${brand.secondary}" as a smaller subtitle beneath it — spelled exactly, no other words.`,
    dir,
    "Wide horizontal lockup (much wider than tall).",
    "A pure white background with the logo in high contrast.",
    "No photorealistic imagery, no photos, no watermarks, no extra text.",
  ].join(" ");
  const content = [...refs.map((u) => ({ type: "image_url", image_url: { url: u } })), { type: "text", text: prompt }];
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, messages: [{ role: "user", content }], modalities: ["image", "text"] }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) { console.error(name, "HTTP", res.status, (await res.text()).slice(0, 200)); return 0; }
  const d = await res.json();
  const url = d.choices?.[0]?.message?.images?.[0]?.image_url?.url || "";
  const m = url.match(/^data:image\/(jpeg|png|webp);base64,(.+)$/);
  if (!m) { console.error(name, "no image"); return 0; }
  const file = join(outDir, `${name}.jpg`);
  writeFileSync(file, Buffer.from(m[2], "base64"));
  const cost = d.usage?.cost ?? 0;
  console.log("OK", name, `($${cost.toFixed(3)})`);
  return cost;
}

let total = 0;
for (const [name, dir] of Object.entries(directions)) {
  total += await gen(name, dir);
}
console.log(`total cost: $${total.toFixed(3)} (${Object.keys(directions).length} images)`);

// Gallery
const cards = Object.keys(directions).map((n) => `
  <div class="c"><div class="sw"><img src="/brand/candidates/${n}.jpg" alt="${n}"></div><div class="sw dark"><img src="/brand/candidates/${n}.jpg" alt=""></div><h2>${n}</h2></div>`).join("");
const gallery = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Logo candidates</title>
<style>body{font-family:system-ui,sans-serif;margin:0;background:#e9e7e3}.hd{background:#0d1b2a;color:#fff;padding:24px 32px}.hd h1{margin:0;font-size:20px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;padding:32px;max-width:1100px;margin:0 auto}.c{background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 8px 24px rgba(13,27,42,.1)}.sw{display:grid;place-items:center;padding:28px;min-height:140px}.sw.dark{background:#0d1b2a}.sw img{max-width:100%;max-height:120px}.c h2{padding:12px 16px;margin:0;font-size:14px;text-transform:capitalize;border-top:1px solid #eee}@media(max-width:700px){.grid{grid-template-columns:1fr;padding:16px}}</style></head>
<body><div class="hd"><h1>Logo candidates — ${brand.primary} ${brand.secondary}</h1><p style="color:#b9c4d1;margin:4px 0 0">Pick a direction; the winner becomes the site logo.</p></div><div class="grid">${cards}</div></body></html>`;
writeFileSync(join(outDir, "index.html"), gallery);
console.log("gallery ->", join(outDir, "index.html"));
