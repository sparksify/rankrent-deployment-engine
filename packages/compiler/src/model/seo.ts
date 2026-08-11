import type { Blueprint, PagePlan } from "../types/blueprint.js";
import type { SeoMeta } from "../types/site-model.js";
import { clamp, titleCase } from "../util/text.js";

/**
 * Deterministically derive SEO metadata for a page. Titles and descriptions
 * are unique per page (QA enforces this). Canonicals are absolute and
 * self-referential. Robots default to index,follow for indexable pages.
 */
export function buildSeo(bp: Blueprint, page: PagePlan, origin: string): SeoMeta {
  const brand = bp.brand.siteName;
  const city = bp.business.city;
  const region = bp.business.regionCode ?? bp.business.region;
  const url = canonicalUrl(origin, page.slug);

  let title: string;
  let description: string;

  switch (page.type) {
    case "homepage":
      title = `${titleCase(bp.business.primaryService)} in ${city}, ${region} | ${brand}`;
      description = `Sunken or uneven concrete in ${city}? Professional concrete leveling and slab repair across ${bp.business.serviceAreaLabel}. Get a free quote.`;
      break;
    case "service":
    case "subservice":
      // "Services" framing keeps the primary service page distinct from the
      // homepage, which owns the bare head term.
      title = `${page.primaryEntity} Services in ${city}, ${region} | ${brand}`;
      description = `${page.primaryEntity} for homes and businesses in ${city}. Learn how it works, what to expect, and request a free quote.`;
      break;
    case "location":
      // "Local Crew" framing distinguishes the primary-city service-area page
      // from the homepage (both target the primary city).
      title = `${titleCase(bp.business.primaryService)} in ${page.primaryEntity}, ${region} — Local Crew | ${brand}`;
      description = `Concrete leveling and slab repair in ${page.primaryEntity}. Local service, free quotes, and clear scope before work begins.`;
      break;
    case "faq":
      title = `${titleCase(bp.business.primaryService)} FAQs | ${brand}`;
      description = `Answers to common questions about concrete leveling in ${city}: cost, process, durability, and service area.`;
      break;
    case "about":
      title = `About ${brand} | ${titleCase(bp.business.primaryService)} in ${city}`;
      description = `${brand} provides concrete leveling and slab repair across ${bp.business.serviceAreaLabel}. Learn about our approach.`;
      break;
    case "contact":
      title = `Contact ${brand} | Free ${titleCase(bp.business.primaryService)} Quote`;
      description = `Contact ${brand} for a free concrete leveling estimate in ${city} and ${bp.business.serviceAreaLabel}.`;
      break;
    case "guide":
      title = `${page.primaryEntity} | ${brand}`;
      description = `${page.primaryEntity}: practical guidance for ${city} property owners, with local context on why slabs settle.`;
      break;
    default:
      title = `${page.workingTitle} | ${brand}`;
      description = `${page.workingTitle} in ${city}.`;
  }

  return {
    title: clamp(title, 62),
    description: clamp(description, 158),
    canonical: url,
    robots: page.indexable ? "index,follow" : "noindex,follow",
    openGraph: {
      title: clamp(title, 62),
      description: clamp(description, 158),
      type: page.type === "guide" ? "article" : "website",
      url,
      siteName: brand,
    },
  };
}

/** Build an absolute, trailing-slash-normalized canonical URL. */
export function canonicalUrl(origin: string, slug: string): string {
  const base = origin.replace(/\/+$/, "");
  if (slug === "/") return `${base}/`;
  return `${base}${slug.startsWith("/") ? slug : `/${slug}`}`;
}
