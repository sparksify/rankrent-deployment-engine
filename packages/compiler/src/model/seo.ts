import type { Blueprint, PagePlan } from "../types/blueprint.js";
import type { SeoMeta } from "../types/site-model.js";
import type { NicheProfile } from "../niche/types.js";
import { fill } from "../niche/registry.js";
import { clamp, titleCase } from "../util/text.js";

/**
 * Deterministically derive SEO metadata for a page. Titles/descriptions are
 * niche-neutral templates driven by the asset's service/geography plus the
 * niche profile (never hardcoded to one niche). Titles are unique per page (QA
 * enforces this); canonicals are absolute and self-referential; robots default
 * to index,follow for indexable pages.
 */
export function buildSeo(bp: Blueprint, page: PagePlan, origin: string, profile: NicheProfile): SeoMeta {
  const brand = bp.brand.siteName;
  const city = bp.business.city;
  const region = bp.business.regionCode ?? bp.business.region;
  const service = titleCase(bp.business.primaryService);
  const url = canonicalUrl(origin, page.slug);
  const valueProp = fill(profile.heroValueProp, {
    niche: bp.business.niche,
    service: bp.business.primaryService,
    city,
    region: bp.business.region,
    area: bp.business.serviceAreaLabel,
  });

  let title: string;
  let description: string;

  switch (page.type) {
    case "homepage":
      title = `${service} in ${city}, ${region} | ${brand}`;
      description = `${valueProp} Serving ${bp.business.serviceAreaLabel}. Get a free quote.`;
      break;
    case "service":
    case "subservice":
      title = `${page.primaryEntity} Services in ${city}, ${region} | ${brand}`;
      description = `${page.primaryEntity} for homes and businesses in ${city}. Learn how it works, what to expect, and request a free quote.`;
      break;
    case "location":
      title = `${service} in ${page.primaryEntity}, ${region} — Local Crew | ${brand}`;
      description = `${service} in ${page.primaryEntity}. Local service, free quotes, and a clear scope before work begins.`;
      break;
    case "faq":
      title = `${service} FAQs | ${brand}`;
      description = `Answers to common questions about ${bp.business.primaryService.toLowerCase()} in ${city}: cost, process, timing, and service area.`;
      break;
    case "about":
      title = `About ${brand} | ${service} in ${city}`;
      description = `${brand} provides ${bp.business.primaryService.toLowerCase()} across ${bp.business.serviceAreaLabel}. Learn about our approach.`;
      break;
    case "contact":
      title = `Contact ${brand} | Free ${service} Quote`;
      description = `Contact ${brand} for a free ${bp.business.primaryService.toLowerCase()} estimate in ${city} and ${bp.business.serviceAreaLabel}.`;
      break;
    case "guide":
      title = `${page.primaryEntity} | ${brand}`;
      description = `${page.primaryEntity}: practical guidance for ${city} property owners, with local context.`;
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
