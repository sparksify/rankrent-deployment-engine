import type { ApprovedAsset } from "../contract/types.js";
import type { Blueprint, InternalLinkStrategy } from "../types/blueprint.js";
import { BLUEPRINT_VERSION, DEFAULT_RECIPE, ENGINE, ENGINE_VERSION } from "../version.js";
import { deriveBrand } from "./brand.js";
import { buildGeographyHierarchy, buildServiceHierarchy } from "./hierarchy.js";
import { buildLinkGraph } from "./links.js";
import { buildPageInventory } from "./pages.js";
import { buildConversionPlan, buildRequirements } from "./requirements.js";
import { buildSchemaPlan } from "./schema-plan.js";
import { resolvePlaybook } from "../playbook/registry.js";

export interface BlueprintOptions {
  /** Override the internal-link strategy; otherwise derived from intent. */
  linkStrategy?: InternalLinkStrategy;
  recipe?: string;
  /** Explicit playbook id override; otherwise selected deterministically from the asset. */
  playbookId?: string;
}

/** Choose a default link strategy from the primary keyword intent. */
function defaultStrategy(asset: ApprovedAsset): InternalLinkStrategy {
  const intent = asset.primaryKeyword.intent ?? "commercial";
  if (intent === "transactional" || intent === "commercial") return "service-push";
  if (intent === "informational") return "pillar-cluster";
  return "homepage-focused";
}

/**
 * Deterministically generate a Site Blueprint from an ApprovedAsset. This MUST
 * run before any site generation. Same asset + same options => same Blueprint.
 */
export function generateBlueprint(asset: ApprovedAsset, opts: BlueprintOptions = {}): Blueprint {
  const strategy = opts.linkStrategy ?? defaultStrategy(asset);
  const services = buildServiceHierarchy(asset);
  const geographies = buildGeographyHierarchy(asset);
  const pages = buildPageInventory(asset, services, geographies);
  const linkGraph = buildLinkGraph(pages, services, geographies, strategy);
  const schemaPlan = buildSchemaPlan(pages);
  const reqs = buildRequirements(asset, pages);
  const conversion = buildConversionPlan(asset, pages);
  const brand = deriveBrand(asset);
  const { playbook, selection } = resolvePlaybook(asset, opts.playbookId);

  return {
    blueprintVersion: BLUEPRINT_VERSION,
    generator: {
      engine: ENGINE,
      engineVersion: ENGINE_VERSION,
      playbook: playbook.id,
      recipe: opts.recipe ?? DEFAULT_RECIPE,
    },
    assetId: asset.identity.assetId,
    clusterId: asset.portfolio.clusterId,
    playbookId: playbook.id,
    playbookVersion: playbook.version,
    playbookSelection: selection.reason,
    brand,
    business: {
      niche: asset.targetMarket.niche,
      primaryService: asset.primaryService.name,
      city: asset.primaryGeography.city,
      region: asset.primaryGeography.region,
      regionCode: asset.primaryGeography.regionCode,
      country: asset.primaryGeography.country,
      geo: asset.primaryGeography.geo,
      serviceAreaLabel: `${asset.primaryGeography.city} & surrounding ${asset.primaryGeography.region}`,
      customerType: asset.targetMarket.customerType ?? "both",
      urgency: asset.targetMarket.urgency ?? "considered",
    },
    services,
    geographies,
    pages,
    internalLinkStrategy: strategy,
    linkGraph,
    schemaPlan,
    conversion,
    entityRequirements: reqs.entity,
    trustRequirements: reqs.trust,
    imageRequirements: reqs.image,
    contentRequirements: reqs.content,
    provenance: {
      assetId: asset.identity.assetId,
      researchRunId: asset.provenance.researchRunId,
      scoringRunId: asset.provenance.scoringRunId,
      evidenceBundleId: asset.provenance.evidenceBundleId,
      approvedAt: asset.provenance.approvedAt,
    },
  };
}
