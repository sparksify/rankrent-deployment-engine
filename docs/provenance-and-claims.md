# Provenance & claims integrity

This is the system's integrity backbone. **AI must never manufacture business credentials or social
proof to make a site look legitimate.**

Source: `packages/compiler/src/model/claims.ts`. Enforced by: `model/content.ts`, `model/schema.ts`,
and the [QA gate](qa-gates.md).

## The rule

A **trust claim** — any business-specific factual assertion that increases perceived legitimacy —
may appear **only** if an approved evidence source supports it. Otherwise it is **omitted or
rephrased**, never fabricated.

Trust-claim kinds tracked: `rating`, `reviewCount`, `testimonial`, `licensing`, `insurance`,
`yearsInBusiness`, `completedJobs`, `staff`, `award`, `certification`, `membership`, `warranty`,
`streetAddress`.

## What *is* allowed without evidence

Generic factual/service/educational content: what a service is, how it works, why slabs settle,
process steps, service-area coverage, "free no-pressure quotes". This is `generatable` content. It
carries **no** business-specific trust assertion.

## How it is enforced (defense in depth)

1. **Content layer.** `trustOrCommitment()` renders evidence-backed items only if the gate permits;
   otherwise a generic commitment block. Deterministic copy contains no trust assertions.
2. **Schema layer.** `buildJsonLd()` builds `LocalBusiness` with only name/url/telephone-token/
   `areaServed`/`knowsAbout`. `aggregateRating`, `review`, `address` are added *only* if the gate
   permits — impossible in Phase 1.
3. **QA layer (blocking).**
   - `structured-data` fails the build if any node contains `aggregateRating`/`review` without
     evidence.
   - `unverified-claims` scans all rendered copy against `FABRICATION_SENTINELS` (e.g. "N stars",
     "licensed", "insured", "family-owned", "N years experience", "award-winning", "A+ rating") and
     fails on a match when there is no evidence. This protects future AI-generated content, not just
     today's deterministic copy.

See `packages/compiler/test/model.test.ts` and `test/qa.test.ts` for the guarantees under test.

## Phase 1 posture

The benchmark fixture has **no** `evidenceBundleId`, so `loadEvidenceStore()` returns an empty
store and every trust claim is denied. The generated site makes zero unverifiable claims. The
`LocalBusiness` schema on the homepage carries only verifiable, non-deceptive fields.

## Future: connecting real evidence

When integrated with Intelligence V2, `evidenceBundleId` will resolve to `EvidenceRecord[]`
(claim kind + value + `sourceId`). `ClaimsGate.permits()` / `evidenceFor()` already consume that
shape — the content and schema layers will light up evidence-backed trust automatically, still
gated, still auditable. The Phase 1 boundary rule (no live connection to Intelligence V2) means
this store stays empty until that integration is deliberately enabled.
