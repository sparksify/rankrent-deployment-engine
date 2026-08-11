import type { SiteModel, RenderedPage, Block } from "../types/site-model.js";
import { FABRICATION_SENTINELS } from "../model/claims.js";

export type Severity = "error" | "warning";

export interface QaFinding {
  check: string;
  severity: Severity;
  message: string;
  page?: string;
}

export interface QaReport {
  ok: boolean; // false if any error-severity finding exists
  findings: QaFinding[];
  summary: { errors: number; warnings: number; checks: number };
}

/** Recursively collect all string values in a block's props (for text scans). */
function collectStrings(value: unknown, acc: string[]): void {
  if (typeof value === "string") acc.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, acc));
  else if (value && typeof value === "object")
    Object.values(value as Record<string, unknown>).forEach((v) => collectStrings(v, acc));
}

function pageText(page: RenderedPage): string {
  const acc: string[] = [];
  page.blocks.forEach((bl) => collectStrings(bl.props, acc));
  return acc.join(" \n ");
}

const CONVERSION_COMPONENTS = new Set(["hero", "ctaBanner", "leadForm", "contactInfo"]);
function hasConversion(page: RenderedPage): boolean {
  return page.blocks.some((b) => CONVERSION_COMPONENTS.has(b.component));
}
function hasBlock(page: RenderedPage, component: string): boolean {
  return page.blocks.some((b) => b.component === component);
}

/**
 * Run all QA checks against a compiled SiteModel. Model-level QA catches the
 * bulk of SEO/integrity errors deterministically, before Astro ever builds.
 * Build-time checks (compile success, emitted sitemap/robots files) are run
 * separately by the CLI after `astro build`.
 */
export function runQa(model: SiteModel): QaReport {
  const findings: QaFinding[] = [];
  const add = (check: string, severity: Severity, message: string, page?: string) =>
    findings.push({ check, severity, message, page });

  const slugs = new Set(model.pages.map((p) => p.slug));
  const CHECKS = [
    "internal-links",
    "duplicate-titles",
    "duplicate-descriptions",
    "canonical-consistency",
    "structured-data",
    "sitemap-coverage",
    "robots",
    "conversion-elements",
    "unverified-claims",
    "heading-structure",
    "nav-targets",
  ];

  // 1. Internal links resolve (nav, footer, breadcrumbs, per-page related).
  const linkHrefs = [
    ...model.nav.map((l) => l.href),
    ...model.footerLinks.map((l) => l.href),
  ];
  for (const href of linkHrefs) {
    if (!slugs.has(href)) add("internal-links", "error", `Link target does not resolve to a page: ${href}`);
  }
  for (const page of model.pages) {
    for (const crumb of page.breadcrumbs) {
      // Empty href = intentional non-linking section crumb; skip.
      if (crumb.href === "" || crumb.href === "/") continue;
      if (!slugs.has(crumb.href))
        add("internal-links", "error", `Breadcrumb target missing: ${crumb.href}`, page.slug);
    }
  }

  // 2 & 3. Duplicate titles / descriptions.
  dupCheck(model.pages, (p) => p.seo.title, "duplicate-titles", "title", add);
  dupCheck(model.pages, (p) => p.seo.description, "duplicate-descriptions", "description", add);

  // 4. Canonical consistency: canonical === origin + slug.
  for (const page of model.pages) {
    const expected =
      page.slug === "/" ? `${model.site.origin}/` : `${model.site.origin}${page.slug}`;
    if (page.seo.canonical !== expected)
      add("canonical-consistency", "error", `Canonical ${page.seo.canonical} != expected ${expected}`, page.slug);
  }

  // 5. Structured data well-formed + no fabricated ratings/reviews.
  for (const page of model.pages) {
    for (const node of page.jsonLd) {
      if (!node["@type"]) add("structured-data", "error", "JSON-LD node missing @type", page.slug);
      try {
        JSON.stringify(node);
      } catch {
        add("structured-data", "error", "JSON-LD node is not serializable", page.slug);
      }
      if (!model.provenance.hasTrustEvidence) {
        if ("aggregateRating" in node || "review" in node)
          add("structured-data", "error", "Rating/review in schema without evidence", page.slug);
      }
      if (node["@type"] === "FAQPage" && !Array.isArray(node.mainEntity))
        add("structured-data", "error", "FAQPage missing mainEntity array", page.slug);
    }
  }

  // 6. Sitemap coverage: indexable <=> in sitemap.
  const sitemapLocs = new Set(model.sitemap.map((s) => s.loc));
  for (const page of model.pages) {
    const loc = page.slug === "/" ? `${model.site.origin}/` : `${model.site.origin}${page.slug}`;
    if (page.indexable && !sitemapLocs.has(loc))
      add("sitemap-coverage", "error", `Indexable page missing from sitemap: ${page.slug}`, page.slug);
    if (!page.indexable && sitemapLocs.has(loc))
      add("sitemap-coverage", "error", `Noindex page present in sitemap: ${page.slug}`, page.slug);
  }

  // 7. Robots directive present + consistent with indexability.
  for (const page of model.pages) {
    if (!page.seo.robots) add("robots", "error", "Missing robots directive", page.slug);
    else if (page.indexable && page.seo.robots.includes("noindex"))
      add("robots", "error", "Indexable page marked noindex", page.slug);
  }

  // 8. Conversion elements present.
  for (const page of model.pages) {
    if (!hasConversion(page))
      add("conversion-elements", "error", "Page has no conversion element (CTA/form/phone)", page.slug);
  }
  const contact = model.pages.find((p) => p.type === "contact");
  if (contact && !hasBlock(contact, "leadForm"))
    add("conversion-elements", "error", "Contact page missing lead form", contact.slug);

  // 9. Unverified business claims scan.
  for (const page of model.pages) {
    if (model.provenance.hasTrustEvidence) continue; // evidence-backed sites may assert claims
    const text = pageText(page);
    for (const rx of FABRICATION_SENTINELS) {
      const m = text.match(rx);
      if (m) add("unverified-claims", "error", `Unverified trust claim in copy: "${m[0]}"`, page.slug);
    }
  }

  // 10. Heading structure: each page needs exactly one H1 source (hero/pageHeader).
  for (const page of model.pages) {
    const h1Blocks = page.blocks.filter(
      (b: Block) => (b.component === "hero" || b.component === "pageHeader") && "heading" in b.props,
    );
    if (h1Blocks.length === 0)
      add("heading-structure", "error", "Page has no H1 (hero/pageHeader block)", page.slug);
    else if (h1Blocks.length > 1)
      add("heading-structure", "warning", `Page has ${h1Blocks.length} H1 candidates`, page.slug);
  }

  // 11. Nav targets exist and are non-empty.
  if (model.nav.length === 0) add("nav-targets", "warning", "Primary navigation is empty");

  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;
  return {
    ok: errors === 0,
    findings,
    summary: { errors, warnings, checks: CHECKS.length },
  };
}

function dupCheck(
  pages: RenderedPage[],
  get: (p: RenderedPage) => string,
  check: string,
  label: string,
  add: (check: string, severity: Severity, message: string, page?: string) => void,
): void {
  const seen = new Map<string, string>();
  for (const p of pages) {
    const key = get(p);
    if (seen.has(key))
      add(check, "error", `Duplicate ${label} shared with ${seen.get(key)}: "${key}"`, p.slug);
    else seen.set(key, p.slug);
  }
}
