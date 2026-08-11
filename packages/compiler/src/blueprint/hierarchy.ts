import type { ApprovedAsset, SearchIntent } from "../contract/types.js";
import type { GeographyNode, ServiceNode } from "../types/blueprint.js";
import { makeId, slugify, titleCase } from "../util/text.js";

/**
 * Expand the contract's service seeds into a concrete service hierarchy.
 * The primary service is always the root; siblings and subservices are derived
 * from `supportingServices`. Subservices nest under the primary service by
 * default (the contract's `relationship` hint drives this).
 */
export function buildServiceHierarchy(asset: ApprovedAsset): ServiceNode[] {
  const primaryName = titleCase(asset.primaryService.name);
  const primaryId = makeId("service", primaryName);
  const primary: ServiceNode = {
    id: primaryId,
    name: primaryName,
    slug: `/services/${slugify(primaryName)}`,
    kind: "primary",
    intent: (asset.primaryKeyword.intent ?? "commercial") as SearchIntent,
    keywords: [asset.primaryKeyword.phrase],
  };

  const rest: ServiceNode[] = (asset.primaryService.supportingServices ?? []).map((s) => {
    const name = titleCase(s.name);
    const kind = s.relationship === "subservice" ? "subservice" : s.relationship ?? "sibling";
    const isSub = kind === "subservice";
    return {
      id: makeId("service", name),
      name,
      slug: isSub
        ? `${primary.slug}/${slugify(name)}`
        : `/services/${slugify(name)}`,
      kind: kind as ServiceNode["kind"],
      parentId: isSub ? primaryId : undefined,
      intent: "commercial",
      keywords: [`${name.toLowerCase()} ${asset.primaryGeography.city.toLowerCase()}`],
    };
  });

  return [primary, ...rest];
}

/**
 * Expand geography seeds into a service-area hierarchy. The primary city is the
 * root location; nearby areas become additional service-area pages.
 */
export function buildGeographyHierarchy(asset: ApprovedAsset): GeographyNode[] {
  const primaryCity = asset.primaryGeography.city;
  const primary: GeographyNode = {
    id: makeId("geo", primaryCity),
    city: primaryCity,
    slug: `/service-areas/${slugify(primaryCity)}`,
    kind: "primary",
    geo: asset.primaryGeography.geo,
  };

  const nearby: GeographyNode[] = (asset.primaryGeography.nearbyAreas ?? []).map((a) => ({
    id: makeId("geo", a.city),
    city: titleCase(a.city),
    slug: `/service-areas/${slugify(a.city)}`,
    kind: "nearby",
    relationship: a.relationship,
  }));

  return [primary, ...nearby];
}
