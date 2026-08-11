/**
 * Site Blueprint types.
 *
 * The Blueprint is the structured, versioned PLAN produced from an
 * ApprovedAsset before any site generation happens. It is the single place
 * that decides page inventory, hierarchies, the internal-link graph, the
 * schema plan, and the requirement sets (content/trust/image/entity).
 *
 * Blueprint generation is deterministic: the same asset + the same generator
 * version always yields the same Blueprint. This is what makes builds
 * reproducible and diffable over time.
 */

export type PageType =
  | "homepage"
  | "service"
  | "subservice"
  | "location"
  | "faq"
  | "about"
  | "contact"
  | "guide";

export type InternalLinkStrategy =
  | "homepage-focused"
  | "service-push"
  | "geo-push"
  | "pillar-cluster";

export type SearchIntent = "transactional" | "commercial" | "informational" | "navigational";

/** Records exactly which deterministic generators + versions produced this artifact. */
export interface GeneratorStamp {
  engine: string;
  engineVersion: string;
  playbook: string;
  recipe: string;
}

export interface BrandIdentity {
  /** Derived site/brand name. Descriptive, not impersonating a real business. */
  siteName: string;
  tagline: string;
  /** Candidate or resolved domain (may be a placeholder in Phase 1). */
  domain: string;
  /** Voice/tone descriptors that guide deterministic copy selection. */
  voice: string[];
}

export interface ServiceNode {
  id: string;
  name: string;
  slug: string;
  kind: "primary" | "sibling" | "subservice" | "adjacent";
  /** For subservices, the id of the parent service. */
  parentId?: string;
  intent: SearchIntent;
  /** Keyword seeds associated with this service (from the contract). */
  keywords: string[];
}

export interface GeographyNode {
  id: string;
  city: string;
  slug: string;
  kind: "primary" | "nearby";
  relationship?: string;
  geo?: { lat: number; lng: number };
}

export interface PagePlan {
  id: string;
  type: PageType;
  /** Clean, trailing-slash-free path, e.g. "/services/concrete-leveling". */
  slug: string;
  /** Working title used to derive the SEO title downstream. */
  workingTitle: string;
  /** Target search intent for this specific page. */
  intent: SearchIntent;
  /** The primary entity this page is "about" (service name, city, or topic). */
  primaryEntity: string;
  serviceRef?: string;
  geoRef?: string;
  /** Topical/support coverage points this page must address. */
  topics: string[];
  indexable: boolean;
}

export interface LinkEdge {
  from: string; // page id
  to: string; // page id
  rel: "primary-nav" | "contextual" | "breadcrumb" | "footer" | "related";
  anchorHint: string;
}

export interface SchemaPlanEntry {
  pageId: string;
  /** schema.org @type names this page should emit, decided by page type. */
  types: string[];
}

export interface ConversionPlan {
  /** Placeholder token resolved at deploy time to a RankRent tracking number. */
  phoneCtaToken: string;
  /** Placeholder token for the future centralized lead gateway endpoint. */
  leadGatewayToken: string;
  primaryCta: "call" | "form";
  formFields: Array<{ name: string; label: string; type: string; required: boolean }>;
  /** Which page ids must carry a lead form (vs call-only CTA). */
  formPages: string[];
}

/** A requirement that must be satisfied (by evidence or generation) before build. */
export interface Requirement {
  id: string;
  /** Page id(s) this requirement applies to. */
  appliesTo: string[];
  description: string;
  /**
   * "generatable" = generic factual/service content AI may author.
   * "provenance-required" = business-specific trust claim; needs evidence.
   */
  gate: "generatable" | "provenance-required";
}

export interface Blueprint {
  blueprintVersion: string;
  generator: GeneratorStamp;
  assetId: string;
  clusterId?: string;
  /** Structural playbook selected for this build (deterministic, recorded for reproducibility). */
  playbookId: string;
  playbookVersion: string;
  /** How the playbook was chosen: explicit override, build-tier rule, or default. */
  playbookSelection: "explicit" | "tier-rule" | "default";
  brand: BrandIdentity;
  business: {
    niche: string;
    primaryService: string;
    city: string;
    region: string;
    regionCode?: string;
    country: string;
    geo?: { lat: number; lng: number };
    serviceAreaLabel: string;
    customerType: string;
    urgency: string;
  };
  services: ServiceNode[];
  geographies: GeographyNode[];
  pages: PagePlan[];
  internalLinkStrategy: InternalLinkStrategy;
  linkGraph: LinkEdge[];
  schemaPlan: SchemaPlanEntry[];
  conversion: ConversionPlan;
  entityRequirements: Requirement[];
  trustRequirements: Requirement[];
  imageRequirements: Requirement[];
  contentRequirements: Requirement[];
  /** Echo of provenance ids for auditability of the built asset. */
  provenance: {
    assetId: string;
    researchRunId: string;
    scoringRunId?: string;
    evidenceBundleId?: string;
    approvedAt: string;
  };
}
