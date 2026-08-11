import type { PagePlan, SchemaPlanEntry } from "../types/blueprint.js";

/**
 * Decide which schema.org @types each page should emit, purely by page type.
 * The PLAN lists intended types; the actual JSON-LD is built later from known
 * structured facts only (see model/schema.ts). Nothing here authorizes
 * fabricating ratings, reviews, or credentials.
 */
const TYPES_BY_PAGE: Record<PagePlan["type"], string[]> = {
  homepage: ["WebSite", "LocalBusiness"],
  service: ["Service", "BreadcrumbList"],
  subservice: ["Service", "BreadcrumbList"],
  location: ["Service", "BreadcrumbList"],
  faq: ["FAQPage", "BreadcrumbList"],
  about: ["AboutPage", "LocalBusiness", "BreadcrumbList"],
  contact: ["ContactPage", "LocalBusiness", "BreadcrumbList"],
  guide: ["Article", "BreadcrumbList"],
};

export function buildSchemaPlan(pages: PagePlan[]): SchemaPlanEntry[] {
  return pages.map((p) => ({ pageId: p.id, types: TYPES_BY_PAGE[p.type] }));
}
