import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { SiteModel } from "../types/site-model.js";

/**
 * Objective quality gates run on the immutable built output BEFORE a site is
 * production-eligible. They are deterministic static analyses of the emitted
 * HTML/CSS/bytes — chosen over a live Lighthouse run because:
 *   (1) our output is static, zero-JS: the signals Lighthouse rewards (no
 *       render-blocking JS, small payloads, correct meta/schema) are fully
 *       determinable from the artifact, and
 *   (2) determinism makes this a REGRESSION detector (the stated purpose), not a
 *       flaky vanity score that varies run-to-run.
 * A live Lighthouse pass can still be run against a preview URL for evidence,
 * but the release gate is this deterministic layer.
 *
 * Thresholds (per-category score = passed/total * 100):
 *   accessibility >= 90, performance >= 90, seo >= 95, bestPractices >= 90
 * Rationale: high enough to catch broken/obviously-poor releases, not a vanity
 * 100 that would force architectural compromises.
 */
export const THRESHOLDS = { accessibility: 90, performance: 90, seo: 95, bestPractices: 90 } as const;

// Performance budgets for a static, zero-JS local-service site (bytes).
export const BUDGETS = { homepageHtml: 60_000, css: 60_000, homepageTotal: 100_000 };

type Category = keyof typeof THRESHOLDS;
interface Check { id: string; category: Category; ok: boolean; detail: string }

export interface QualityReport {
  ok: boolean;
  scores: Record<Category, number>;
  thresholds: typeof THRESHOLDS;
  checks: Check[];
  categoriesBelowThreshold: Category[];
}

function htmlFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith(".html")) out.push(p);
    }
  };
  walk(dir);
  return out;
}

function cssBytes(dir: string): number {
  let bytes = 0;
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith(".css")) bytes += statSync(p).size;
    }
  };
  walk(dir);
  return bytes;
}

function jsFileCount(dir: string): number {
  let count = 0;
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|mjs)$/.test(p) && !p.includes("sitemap")) count++;
    }
  };
  walk(dir);
  return count;
}

export function runQualityGates(distDir: string, model: SiteModel): QualityReport {
  const checks: Check[] = [];
  const add = (id: string, category: Category, ok: boolean, detail: string) => checks.push({ id, category, ok, detail });
  const pages = htmlFiles(distDir);
  const read = (f: string) => readFileSync(f, "utf8");
  const home = join(distDir, "index.html");
  const homeHtml = existsSync(home) ? read(home) : "";
  const every = (pred: (html: string, f: string) => boolean) => pages.every((f) => pred(read(f), f));
  const countFail = (pred: (html: string) => boolean) => pages.filter((f) => !pred(read(f))).length;
  // Indexable pages only, for checks that legitimately don't apply to noindex
  // pages like 404 (which must NOT carry a canonical/description/OG).
  const indexablePages = pages.filter((f) => !/name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(read(f)));
  const everyIndexable = (pred: (html: string) => boolean) => indexablePages.every((f) => pred(read(f)));
  const countFailIndexable = (pred: (html: string) => boolean) => indexablePages.filter((f) => !pred(read(f))).length;

  // ---------------- accessibility ----------------
  add("a11y:lang", "accessibility", every((h) => /<html[^>]+lang=/.test(h)), `${countFail((h) => /<html[^>]+lang=/.test(h))} pages missing <html lang>`);
  add("a11y:viewport", "accessibility", every((h) => /name=["']viewport["']/.test(h)), "viewport meta on every page");
  add("a11y:single-h1", "accessibility", every((h) => (h.match(/<h1[\s>]/g) ?? []).length === 1), `${countFail((h) => (h.match(/<h1[\s>]/g) ?? []).length === 1)} pages without exactly one <h1>`);
  add("a11y:img-alt", "accessibility", every((h) => ![...h.matchAll(/<img\b[^>]*>/g)].some((m) => !/\balt=/.test(m[0]))), "all <img> have alt (or no <img>)");
  add("a11y:svg-labelled", "accessibility", every((h) => ![...h.matchAll(/<svg\b[^>]*>/g)].some((m) => !/aria-hidden|aria-label|role=/.test(m[0]))), "all <svg> are aria-hidden or labelled");
  add("a11y:buttons-named", "accessibility", every((h) => !/<button[^>]*>\s*<\/button>/.test(h)), "no empty buttons");

  // ---------------- performance ----------------
  const homeBytes = Buffer.byteLength(homeHtml);
  const css = cssBytes(distDir);
  const js = jsFileCount(distDir);
  add("perf:zero-js", "performance", js === 0, `${js} client JS files (budget 0)`);
  add("perf:home-html-budget", "performance", homeBytes <= BUDGETS.homepageHtml, `homepage ${homeBytes}B <= ${BUDGETS.homepageHtml}B`);
  add("perf:css-budget", "performance", css <= BUDGETS.css, `css ${css}B <= ${BUDGETS.css}B`);
  add("perf:home-total-budget", "performance", homeBytes + css <= BUDGETS.homepageTotal, `home+css ${homeBytes + css}B <= ${BUDGETS.homepageTotal}B`);
  add("perf:render-blocking", "performance", (homeHtml.match(/<link[^>]+rel=["']stylesheet["']/g) ?? []).length <= 1, `${(homeHtml.match(/<link[^>]+rel=["']stylesheet["']/g) ?? []).length} stylesheet(s) (<=1)`);
  const extAsset = [...homeHtml.matchAll(/(?:src|href)=["'](https?:\/\/[^"']+)["']/g)]
    .map((m) => m[1]!)
    .some((u) => {
      try {
        return new URL(u).host !== new URL(model.site.origin).host && /\.(css|js|mjs|png|jpe?g|webp|gif|svg|woff2?|ttf)(\?|$)/i.test(u);
      } catch { return false; }
    });
  add("perf:no-ext-assets", "performance", !extAsset, "no cross-host asset URLs on homepage");

  // ---------------- seo ----------------
  // Measure DECODED text length (HTML entities like &amp; are one character to
  // a user/search engine, not the 5 bytes of their escaped form).
  const decode = (s: string) => s
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&hellip;/g, "…");
  const titleOk = (h: string) => { const m = h.match(/<title>([^<]*)<\/title>/); if (!m) return false; const t = decode(m[1]!); return t.length >= 10 && t.length <= 62; };
  const descOk = (h: string) => { const m = h.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/); if (!m) return false; const d = decode(m[1]!); return d.length >= 50 && d.length <= 160; };
  add("seo:title", "seo", everyIndexable(titleOk), `${countFailIndexable(titleOk)} indexable pages with title outside 10-62 chars`);
  add("seo:description", "seo", everyIndexable(descOk), `${countFailIndexable(descOk)} indexable pages with description outside 50-160 chars`);
  add("seo:canonical", "seo", everyIndexable((h) => /rel=["']canonical["']/.test(h)), "canonical on every indexable page");
  add("seo:robots-meta", "seo", every((h) => /name=["']robots["']/.test(h)), "robots meta on every page");
  add("seo:og", "seo", everyIndexable((h) => /property=["']og:title["']/.test(h)), "OpenGraph on every indexable page");
  add("seo:jsonld-home", "seo", /application\/ld\+json/.test(homeHtml), "homepage has JSON-LD");
  add("seo:sitemap", "seo", existsSync(join(distDir, "sitemap-index.xml")), "sitemap emitted");
  add("seo:robots-txt", "seo", existsSync(join(distDir, "robots.txt")), "robots.txt emitted");

  // ---------------- best practices ----------------
  add("bp:doctype", "bestPractices", every((h) => /<!doctype html>/i.test(h)), "doctype on every page");
  add("bp:charset", "bestPractices", every((h) => /charset=/.test(h)), "charset on every page");
  add("bp:no-inline-handlers", "bestPractices", every((h) => !/\son\w+=["']/.test(h)), "no inline event handlers");
  add("bp:no-mixed-content", "bestPractices", every((h) => !/(?:src|href)=["']http:\/\//.test(h)), "no http:// (insecure) asset URLs");
  add("bp:custom-404", "bestPractices", existsSync(join(distDir, "404.html")), "custom 404.html present");
  add("bp:internal-links-resolve", "bestPractices", (() => {
    const broken: string[] = [];
    for (const h of [...homeHtml.matchAll(/href=["'](\/[^"'#?]*)["']/g)].map((m) => m[1]!)) {
      const target = h === "/" ? join(distDir, "index.html") : join(distDir, h.replace(/^\//, "")) + ".html";
      const dirIndex = join(distDir, h.replace(/^\//, ""), "index.html");
      const asset = join(distDir, h.replace(/^\//, ""));
      if (!existsSync(target) && !existsSync(dirIndex) && !existsSync(asset)) broken.push(h);
    }
    return broken.length === 0;
  })(), "all homepage internal links resolve to a built file");

  // ---------------- aggregate ----------------
  const scores = {} as Record<Category, number>;
  for (const cat of Object.keys(THRESHOLDS) as Category[]) {
    const cc = checks.filter((c) => c.category === cat);
    scores[cat] = cc.length ? Math.round((cc.filter((c) => c.ok).length / cc.length) * 100) : 100;
  }
  const categoriesBelowThreshold = (Object.keys(THRESHOLDS) as Category[]).filter((c) => scores[c] < THRESHOLDS[c]);
  return { ok: categoriesBelowThreshold.length === 0, scores, thresholds: THRESHOLDS, checks, categoriesBelowThreshold };
}
