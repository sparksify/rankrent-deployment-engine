/**
 * Niche Profile — the abstraction that makes the compiler niche-agnostic.
 *
 * The compiler's structure (hierarchies, pages, links, schema, QA) is already
 * generic. What was NOT generic was the copy/vocabulary and hero art, which had
 * been hardcoded to one niche. A Niche Profile carries that niche-varying
 * content as DATA (see repo-root `niche-profiles/*.json`), so a new niche is a
 * data input — never a code change.
 *
 * Every field has a credible generic default (niche-profiles/default.json), so
 * a niche with no profile file still produces a complete, honest site.
 *
 * A profile carries generic/service/educational copy only. It must never carry
 * business-specific trust claims (ratings, licenses, testimonials, etc.); those
 * remain gated by the provenance/claims system regardless of profile.
 */
export interface NicheProcessStep {
  title: string;
  body: string;
}

export interface NicheFaq {
  q: string;
  a: string;
}

export interface NicheProfile {
  /** Profile identifier (matches the slugified niche, or "default"). */
  id: string;
  /** Hero value proposition. Supports {niche}/{service}/{city}/{region}/{area} tokens. */
  heroValueProp: string;
  /** Optional benefit-led hero headline (falls back to "{Service} in {City}"). */
  heroHeadline?: string;
  /** Optional substring of heroHeadline to render with the accent treatment. */
  heroHeadlineAccent?: string;
  /** Conversion banner headline on the homepage. */
  ctaHeadline: string;
  /** Short blurb template for a service card. */
  serviceBlurb: string;
  /** One-line explanation of what the primary/service does. */
  problemContext: string;
  /** Local-conditions context sentence. */
  localContext: string;
  /** Ordered "how it works" steps (service-business shaped). */
  process: NicheProcessStep[];
  /** FAQ set (also drives FAQPage JSON-LD). */
  faqs: NicheFaq[];
  /** Commitment/trust block items (generatable statements only — NO trust claims). */
  commitments: NicheProcessStep[];
  /** "Why it matters" — the customer's real problem (educational, non-claim). */
  problemHeading?: string;
  problemIntro?: string;
  problemPoints?: NicheProcessStep[];
  /** Short hero reassurance chips (offers/process statements — NO trust claims). */
  heroChips: string[];
  /** Hero-adjacent reassurance strip (title + short sub-line). 4 items typical. */
  reassurance?: Array<{ title: string; sub: string }>;
  /** Conversion microcopy — configurable so it can't silently become an operator claim. */
  callCtaLabel: string;
  quoteCtaLabel: string;
  /** Hero art motif id consumed by the presentation layer (slab | striping | generic | …). */
  heroMotif: string;
  /** Method-figure badge (shown over the method image in the problem section). */
  methodLabel?: string;
  methodNote?: string;
  /**
   * Optional service-name keyword → icon-key hints. The presentation layer keeps
   * the vector shapes; this only influences SELECTION and always falls back to
   * the component's niche-neutral keyword matching. Never required.
   */
  serviceIconHints?: Record<string, string>;
}
