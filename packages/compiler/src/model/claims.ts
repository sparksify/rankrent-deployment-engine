import type { ApprovedAsset } from "../contract/types.js";

/**
 * Provenance-aware claims system.
 *
 * A "trust claim" is any business-specific factual assertion that would make a
 * site look more legitimate: ratings, review counts, testimonials, licensing,
 * insurance, years in business, completed-job counts, named staff, awards,
 * certifications, memberships, warranties, addresses.
 *
 * Rule: a trust claim may appear ONLY if an approved evidence source supports
 * it. In Phase 1 the evidence source is the asset's `evidenceBundleId`. With no
 * bundle, every trust claim is denied and the content layer must omit or
 * neutralize it. The AI/compiler MUST NEVER manufacture these to appear
 * legitimate.
 */

export type TrustClaimKind =
  | "rating"
  | "reviewCount"
  | "testimonial"
  | "licensing"
  | "insurance"
  | "yearsInBusiness"
  | "completedJobs"
  | "staff"
  | "award"
  | "certification"
  | "membership"
  | "warranty"
  | "streetAddress";

export interface EvidenceRecord {
  kind: TrustClaimKind;
  value: unknown;
  sourceId: string;
}

/**
 * A minimal evidence store abstraction. Phase 1 has no live store; a bundle id
 * would resolve to records in Intelligence V2 later. Until then, the store is
 * empty and all trust claims are denied.
 */
export interface EvidenceStore {
  bundleId: string | null;
  records: EvidenceRecord[];
}

export function loadEvidenceStore(asset: ApprovedAsset): EvidenceStore {
  // Phase 1 boundary: we do NOT connect to Intelligence V2. Even if a bundle id
  // is present we have no approved way to fetch it here, so the store is empty.
  return { bundleId: asset.provenance.evidenceBundleId ?? null, records: [] };
}

export class ClaimsGate {
  constructor(private readonly store: EvidenceStore) {}

  /** True only if an approved evidence record backs this claim kind. */
  permits(kind: TrustClaimKind): boolean {
    return this.store.records.some((r) => r.kind === kind);
  }

  /** Return the backing evidence for a claim, or null if not permitted. */
  evidenceFor(kind: TrustClaimKind): EvidenceRecord | null {
    return this.store.records.find((r) => r.kind === kind) ?? null;
  }

  /** True if ANY trust claim is permitted (drives whether trust blocks render). */
  hasAnyTrust(): boolean {
    return this.store.records.length > 0;
  }
}

/**
 * Guardrail token: fabricated trust content is never allowed to reach output.
 * If any of these phrases appear in generated copy without evidence, QA fails.
 * (Deterministic content never emits them; this protects future AI content.)
 */
export const FABRICATION_SENTINELS = [
  /\b\d+(\.\d+)?\s*(?:star|stars)\b/i,
  /\b\d+\+?\s*(?:reviews?|ratings?)\b/i,
  /\b(?:licensed|insured|bonded)\b/i,
  /\bfamily[- ]owned\b/i,
  /\b\d+\+?\s*years?\s+(?:of\s+)?(?:experience|in business)\b/i,
  /\b\d{3,}\+?\s*(?:jobs|projects|homes|customers)\s+(?:completed|served)\b/i,
  /\baward[- ]winning\b/i,
  /\bBBB\b|\bA\+\s*rating\b/i,
];
