/**
 * TypeScript mirror of contracts/approved-asset.v1.schema.json.
 *
 * The JSON Schema is the source of truth (it is the cross-system contract);
 * this interface is a hand-maintained, ergonomic view for the compiler. The
 * `validate` step guarantees any object typed as ApprovedAsset actually
 * conformed to the schema at the boundary.
 */

export type CustomerType = "residential" | "commercial" | "both";
export type Urgency = "emergency" | "high" | "considered" | "low";
export type ServiceRelationship = "sibling" | "subservice" | "adjacent";
export type AreaRelationship = "suburb" | "neighboring-city" | "county" | "neighborhood";
export type SearchIntent = "transactional" | "commercial" | "informational" | "navigational";
export type PortfolioClassification = "flagship" | "core" | "experimental" | "defensive";
export type BuildTier = "minimal" | "standard" | "authority";
export type DomainStrategyKind = "exact-match" | "partial-match" | "brandable" | "undecided";

export interface ApprovedAsset {
  contractVersion: "1.0";
  identity: {
    assetId: string;
    codename?: string;
  };
  targetMarket: {
    niche: string;
    customerType?: CustomerType;
    urgency?: Urgency;
  };
  primaryService: {
    name: string;
    supportingServices?: Array<{
      name: string;
      relationship?: ServiceRelationship;
    }>;
  };
  primaryGeography: {
    city: string;
    region: string;
    regionCode?: string;
    country: string;
    geo?: { lat: number; lng: number };
    nearbyAreas?: Array<{
      city: string;
      relationship?: AreaRelationship;
    }>;
  };
  primaryKeyword: {
    phrase: string;
    intent?: SearchIntent;
    supportingKeywords?: Array<{
      phrase: string;
      intent?: SearchIntent;
    }>;
  };
  portfolio: {
    classification: PortfolioClassification;
    clusterId?: string;
    buildTierHint?: BuildTier;
  };
  domainStrategy?: {
    strategy?: DomainStrategyKind;
    candidateDomain?: string;
  };
  experimentTags?: string[];
  provenance: {
    approvedAt: string;
    approvedBy?: string;
    researchRunId: string;
    scoringRunId?: string;
    evidenceBundleId?: string;
  };
}
