import type { Blueprint, PagePlan } from "../types/blueprint.js";
import type { Breadcrumb } from "../types/site-model.js";
import type { ClaimsGate } from "./claims.js";
import { canonicalUrl } from "./seo.js";

/**
 * Build JSON-LD from KNOWN STRUCTURED FACTS ONLY.
 *
 * Hard rule: never emit aggregateRating, review, award, license, foundingDate,
 * numberOfEmployees, or any trust property unless the ClaimsGate permits it via
 * approved evidence. In Phase 1 nothing is permitted, so LocalBusiness carries
 * only name, url, areaServed, and (placeholder) telephone.
 */
export function buildJsonLd(
  bp: Blueprint,
  page: PagePlan,
  origin: string,
  breadcrumbs: Breadcrumb[],
  claims: ClaimsGate,
  faqItems: Array<{ q: string; a: string }> | null,
): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const plan = bp.schemaPlan.find((s) => s.pageId === page.id);
  const types = plan?.types ?? [];
  const url = canonicalUrl(origin, page.slug);

  const areaServed = bp.geographies.map((g) => ({ "@type": "City", name: g.city }));

  const localBusiness = (): Record<string, unknown> => {
    const node: Record<string, unknown> = {
      "@type": "LocalBusiness",
      "@id": `${origin}/#business`,
      name: bp.brand.siteName,
      url: `${origin}/`,
      // Placeholder telephone token resolved at deploy time to a tracking number.
      telephone: bp.conversion.phoneCtaToken,
      areaServed,
      knowsAbout: bp.services.map((s) => s.name),
    };
    // Evidence-gated properties — only if approved evidence exists.
    if (claims.permits("rating")) {
      const r = claims.evidenceFor("rating");
      if (r) node.aggregateRating = r.value;
    }
    if (claims.permits("streetAddress")) {
      const a = claims.evidenceFor("streetAddress");
      if (a) node.address = a.value;
    }
    return node;
  };

  if (types.includes("WebSite")) {
    out.push({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: bp.brand.siteName,
      url: `${origin}/`,
    });
  }
  if (types.includes("LocalBusiness")) {
    out.push({ "@context": "https://schema.org", ...localBusiness() });
  }
  if (types.includes("Service")) {
    out.push({
      "@context": "https://schema.org",
      "@type": "Service",
      name: page.primaryEntity,
      serviceType: page.primaryEntity,
      provider: { "@type": "LocalBusiness", name: bp.brand.siteName, url: `${origin}/` },
      areaServed,
      url,
    });
  }
  if (types.includes("FAQPage") && faqItems && faqItems.length > 0) {
    out.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqItems.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    });
  }
  if (types.includes("Article")) {
    out.push({
      "@context": "https://schema.org",
      "@type": "Article",
      headline: page.primaryEntity,
      about: page.primaryEntity,
      url,
      publisher: { "@type": "Organization", name: bp.brand.siteName },
    });
  }
  if (types.includes("ContactPage")) {
    out.push({ "@context": "https://schema.org", "@type": "ContactPage", url });
  }
  if (types.includes("AboutPage")) {
    out.push({ "@context": "https://schema.org", "@type": "AboutPage", url });
  }
  if (types.includes("BreadcrumbList") && breadcrumbs.length > 1) {
    out.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: breadcrumbs.map((c, i) => {
        const item: Record<string, unknown> = {
          "@type": "ListItem",
          position: i + 1,
          name: c.label,
        };
        // Only linkable crumbs carry an `item` URL (non-linking section
        // crumbs have an empty href). Google allows omitting item on a crumb.
        if (c.href) item.item = canonicalUrl(origin, c.href);
        return item;
      }),
    });
  }

  return out;
}
