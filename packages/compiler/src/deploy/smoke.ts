import type { SiteModel } from "../types/site-model.js";

/**
 * Post-deployment smoke tests. A build that passes locally but fails after
 * deployment must NOT be considered released — the deploy pipeline runs these
 * against the served URL and blocks on failure.
 */
export interface SmokeCheck {
  name: string;
  ok: boolean;
  detail: string;
}
export interface SmokeResult {
  ok: boolean;
  passed: number;
  failed: number;
  checks: SmokeCheck[];
}

async function get(url: string): Promise<{ status: number; body: string; ct: string }> {
  try {
    const res = await fetch(url, { redirect: "manual" });
    const body = await res.text();
    return { status: res.status, body, ct: res.headers.get("content-type") ?? "" };
  } catch (err) {
    // Network/DNS/TLS error ⇒ treat as a failed check, never throw (so one
    // unreachable URL can't abort the whole smoke run / pipeline).
    return { status: 0, body: "", ct: `fetch-error: ${(err as Error).message}` };
  }
}

/**
 * Poll a URL until it truly serves (HTTP 200) or the budget elapses. A 404 is
 * NOT "ready" — a freshly-created Worker/DNS returns 404 transiently while
 * propagating, so accepting <500 would smoke too early.
 */
export async function waitForReady(url: string, attempts = 30, delayMs = 2000): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    const r = await get(url);
    if (r.status === 200) return true;
    await new Promise((res) => setTimeout(res, delayMs));
  }
  return false;
}

function rep(model: SiteModel, type: string): string | null {
  return model.pages.find((p) => p.type === type)?.slug ?? null;
}

export async function runSmoke(baseUrl: string, model: SiteModel): Promise<SmokeResult> {
  const checks: SmokeCheck[] = [];
  const base = baseUrl.replace(/\/$/, "");
  const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });

  // --- Representative pages return 200 ---
  const reps: Array<[string, string | null]> = [
    ["homepage", "/"],
    ["service page", rep(model, "service")],
    ["location page", rep(model, "location")],
    ["faq", rep(model, "faq")],
    ["about", rep(model, "about")],
    ["contact", rep(model, "contact")],
  ];
  const homeHtml = (await get(base + "/")).body;
  for (const [label, slug] of reps) {
    if (!slug) { add(`200 ${label}`, false, "page missing from model"); continue; }
    const r = await get(base + slug);
    add(`200 ${label}`, r.status === 200, `${r.status} ${slug}`);
  }

  // --- Sitemap + robots availability ---
  const sm = await get(base + "/sitemap-index.xml");
  add("sitemap available", sm.status === 200 && sm.ct.includes("xml"), `${sm.status} ${sm.ct}`);
  const rb = await get(base + "/robots.txt");
  add("robots available", rb.status === 200, `${rb.status}; references sitemap: ${/Sitemap:/i.test(rb.body)}`);

  // --- Canonical presence on homepage ---
  add("canonical present", /<link[^>]+rel=["']canonical["'][^>]*>/i.test(homeHtml), "homepage <link rel=canonical>");

  // --- Expected page count present (every indexable page serves 200) ---
  const indexable = model.pages.filter((p) => p.indexable);
  let served = 0;
  const broken: string[] = [];
  for (const p of indexable) {
    const r = await get(base + p.slug);
    if (r.status === 200) served++;
    else broken.push(`${p.slug}(${r.status})`);
  }
  add("expected page count served", served === indexable.length, `${served}/${indexable.length} indexable pages returned 200${broken.length ? "; broken: " + broken.join(", ") : ""}`);

  // --- No broken internal critical links (crawl homepage hrefs) ---
  const hrefs = [...homeHtml.matchAll(/href=["'](\/[^"'#?]*)["']/g)].map((m) => m[1]!);
  const internal = [...new Set(hrefs)].filter((h) => !h.startsWith("//"));
  const brokenLinks: string[] = [];
  for (const h of internal) {
    const r = await get(base + h);
    if (r.status >= 400) brokenLinks.push(`${h}(${r.status})`);
  }
  add("no broken internal links", brokenLinks.length === 0, `${internal.length} homepage links checked${brokenLinks.length ? "; broken: " + brokenLinks.join(", ") : ""}`);

  // --- No unexpected external asset dependency ---
  const extAssets = [...homeHtml.matchAll(/(?:src|href)=["'](https?:\/\/[^"']+)["']/g)]
    .map((m) => m[1]!)
    .filter((u) => {
      try {
        const host = new URL(u).host;
        const originHost = new URL(model.site.origin).host;
        // same-origin absolute URLs (canonical/OG) are fine; flag cross-host asset loads
        return host !== originHost && /\.(css|js|mjs|png|jpe?g|webp|gif|svg|woff2?|ttf)(\?|$)/i.test(u);
      } catch { return false; }
    });
  add("no external asset dependency", extAssets.length === 0, extAssets.length ? `external assets: ${extAssets.join(", ")}` : "0 cross-host asset loads");

  // --- Phone placeholder is safe (token, not a real number) ---
  const telLinks = [...homeHtml.matchAll(/href=["']tel:([^"']*)["']/g)].map((m) => m[1]!);
  const unsafeTel = telLinks.filter((t) => !t.includes("{{") && /\d{5,}/.test(t));
  add("phone placeholder safe", unsafeTel.length === 0, telLinks.length ? `tel targets: ${[...new Set(telLinks)].join(", ")}` : "no tel links");

  // --- Lead endpoint does not silently send leads somewhere unintended ---
  const contactSlug = rep(model, "contact");
  const contactHtml = contactSlug ? (await get(base + contactSlug)).body : homeHtml;
  const actions = [...contactHtml.matchAll(/<form[^>]+action=["']([^"']*)["']/gi)].map((m) => m[1]!);
  const unsafeAction = actions.filter((a) => /^https?:\/\//i.test(a));
  const previewInert = model.site.deployMode === "preview"
    ? actions.every((a) => a.startsWith("#") ) && /disabled/i.test(contactHtml)
    : true;
  add(
    "lead endpoint safe",
    unsafeAction.length === 0 && previewInert,
    `form actions: ${actions.join(", ") || "(none)"}; mode=${model.site.deployMode}`,
  );

  const failed = checks.filter((c) => !c.ok).length;
  return { ok: failed === 0, passed: checks.length - failed, failed, checks };
}
