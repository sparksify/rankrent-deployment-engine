import type { ApprovedAsset } from "../contract/types.js";
import type { GeographyNode, PagePlan, ServiceNode } from "../types/blueprint.js";
import { makeId, slugify, titleCase } from "../util/text.js";

/**
 * Build the full page inventory from the hierarchies. Page COUNT scales with
 * the build-tier hint so the same code produces a lean or an expanded site
 * without branching on niche.
 */
export function buildPageInventory(
  asset: ApprovedAsset,
  services: ServiceNode[],
  geographies: GeographyNode[],
): PagePlan[] {
  const tier = asset.portfolio.buildTierHint ?? "standard";
  const city = asset.primaryGeography.city;
  const pages: PagePlan[] = [];

  // 1. Homepage — the primary geo+service landing target.
  pages.push({
    id: "page:home",
    type: "homepage",
    slug: "/",
    workingTitle: `${titleCase(asset.primaryService.name)} in ${city}`,
    intent: asset.primaryKeyword.intent ?? "commercial",
    primaryEntity: asset.primaryService.name,
    topics: ["overview", "services offered", "service area", "why choose us", "how it works"],
    indexable: true,
  });

  // 2. Service + subservice pages.
  for (const svc of services) {
    const isSub = svc.kind === "subservice";
    pages.push({
      id: makeId("page", svc.id),
      type: isSub ? "subservice" : "service",
      slug: svc.slug,
      workingTitle: `${svc.name} in ${city}`,
      intent: svc.intent,
      primaryEntity: svc.name,
      serviceRef: svc.id,
      topics: [
        `what is ${svc.name.toLowerCase()}`,
        "process",
        "signs you need it",
        "local considerations",
      ],
      indexable: true,
    });
  }

  // 3. Location / service-area pages.
  for (const geo of geographies) {
    pages.push({
      id: makeId("page", geo.id),
      type: "location",
      slug: geo.slug,
      workingTitle: `${titleCase(asset.primaryService.name)} in ${geo.city}`,
      intent: "commercial",
      primaryEntity: geo.city,
      geoRef: geo.id,
      serviceRef: services[0]?.id,
      topics: ["local service overview", "areas covered", "local conditions", "get a quote"],
      indexable: true,
    });
  }

  // 4. Trust / conversion / support pages (always present).
  pages.push({
    id: "page:about",
    type: "about",
    slug: "/about",
    workingTitle: `About ${titleCase(city)} ${titleCase(asset.primaryService.name)}`,
    intent: "navigational",
    primaryEntity: "About",
    topics: ["who we are", "service commitment", "coverage area"],
    indexable: true,
  });
  pages.push({
    id: "page:contact",
    type: "contact",
    slug: "/contact",
    workingTitle: `Contact — Free ${titleCase(asset.primaryService.name)} Quote`,
    intent: "transactional",
    primaryEntity: "Contact",
    topics: ["request a quote", "service area", "how to reach us"],
    indexable: true,
  });
  pages.push({
    id: "page:faq",
    type: "faq",
    slug: "/faq",
    workingTitle: `${titleCase(asset.primaryService.name)} FAQs`,
    intent: "informational",
    primaryEntity: "FAQ",
    topics: ["common questions", "cost", "process", "durability"],
    indexable: true,
  });

  // 5. Supporting guides from keyword seeds. Tier controls how many.
  const guideBudget = tier === "minimal" ? 0 : tier === "authority" ? 6 : 3;
  const seeds = asset.primaryKeyword.supportingKeywords ?? [];
  for (const seed of seeds.slice(0, guideBudget)) {
    const topic = titleCase(seed.phrase);
    pages.push({
      id: makeId("page", "guide", seed.phrase),
      type: "guide",
      slug: `/guides/${slugify(seed.phrase)}`,
      workingTitle: topic,
      intent: seed.intent ?? "informational",
      primaryEntity: topic,
      topics: [seed.phrase, "local context", "practical guidance"],
      indexable: true,
    });
  }

  return pages;
}
