# ApprovedAsset.v1 — the cross-system contract

`contracts/approved-asset.v1.schema.json` (JSON Schema, draft 2020-12) is the **only** boundary
between **RankRent Intelligence V2** and the **Deployment Engine**. Intelligence produces it; the
engine consumes it. In Phase 1 the engine consumes *fixtures* conforming to this schema and does
**not** connect to Intelligence V2, Convex, its repo, or its APIs.

## Design principles

- **Minimal & stable.** It carries only what the engine needs to compile a site. It is versioned
  (`contractVersion: "1.0"`) so both systems can evolve independently.
- **No deployment concerns.** Hosting, DNS, tracking numbers, component recipes, and QA rules are
  Deployment-Engine concerns and are deliberately excluded.
- **No intelligence concerns.** Discovery, scoring, renter economics, and portfolio *selection*
  already happened. The contract carries the *decisions*, not the analysis.
- **Seeds, not final lists.** Supporting services, nearby areas, and supporting keywords are
  *seeds*. The Blueprint owns final page-tree expansion.
- **Provenance is required.** Every asset links back to its research run (and optionally scoring
  run + evidence bundle) so deployed sites stay auditable and trust claims are traceable.

## Fields (summary)

| Field | Required | Purpose |
|---|---|---|
| `contractVersion` | ✓ | Pinned to `"1.0"`. |
| `identity` | ✓ | Stable `assetId` (+ optional `codename`) for correlation. Not a brand name. |
| `targetMarket` | ✓ | `niche`, `customerType`, `urgency`. Describes the market, not a business. |
| `primaryService` | ✓ | Primary service `name` + optional `supportingServices` seeds. |
| `primaryGeography` | ✓ | `city`/`region`/`country`, optional `geo` centroid + `nearbyAreas` seeds. |
| `primaryKeyword` | ✓ | Head `phrase` + `intent` + optional `supportingKeywords` seeds. |
| `portfolio` | ✓ | `classification`, optional `clusterId`, `buildTierHint`. |
| `domainStrategy` | | Strategy + optional `candidateDomain` (registrar automation is later). |
| `experimentTags` | | Cohort tags for later performance attribution. |
| `provenance` | ✓ | `approvedAt`, `researchRunId` (+ optional scoring/evidence ids). |

The authoritative field-level docs live inline in the JSON Schema `description`s. The TypeScript
mirror is `packages/compiler/src/contract/types.ts`.

## Validation

`loadApprovedAsset()` validates with Ajv (2020 dialect, `additionalProperties:false`) and throws a
readable error listing every violation. The compiler never proceeds on an invalid asset. See
`packages/compiler/test/contract.test.ts`.

## How the contract drives the build

| Contract field | Drives |
|---|---|
| `primaryService` + `supportingServices` | Service hierarchy → service/subservice pages |
| `primaryGeography` + `nearbyAreas` | Geo hierarchy → location/service-area pages |
| `primaryKeyword.intent` | Default internal-link strategy |
| `supportingKeywords` | Supporting guide pages |
| `portfolio.buildTierHint` | Page depth (guide budget, etc.) |
| `targetMarket.urgency` | Conversion emphasis (call vs form primary CTA) |
| `provenance.evidenceBundleId` | Whether any trust claim may render (Phase 1: absent → none) |
| `domainStrategy.candidateDomain` | Site origin / brand domain |

## Evolving the contract

Additive, backward-compatible changes can ship under `1.x` with the same `$id`. Breaking changes
mint `approved-asset.v2.schema.json` and a `contractVersion: "2.0"`; the engine can support both by
branching on `contractVersion`. Neither side should read fields not defined in the schema.

## Optional `content` block (research-supplied site copy)

Additive to `1.0`. The research run MAY supply a `content` object that overrides
the niche-profile defaults for site copy — so a research run can emit a fully
content-complete asset (headline, value prop, reassurance, process, FAQs,
commitments, problem copy, brand name) without a hand-authored niche profile.

```jsonc
{ "content": {
    "brandName": "Pikes Peak Concrete Leveling",          // overrides "{City} {Service}"
    "heroHeadline": "Fix Uneven Concrete Without Replacing It",
    "heroHeadlineAccent": "Without Replacing It",
    "heroValueProp": "We lift and stabilize … across {area}.",
    "heroChips": ["Free estimates", "Foam & mudjacking", "Residential & commercial"],
    "reassurance": [ { "title": "Free Estimates", "sub": "Transparent quotes" } ],
    "process": [ { "title": "Assess", "body": "…" } ],
    "faqs": [ { "q": "…", "a": "…" } ],
    "commitments": [ { "title": "…", "body": "…" } ],
    "problemHeading": "…", "problemIntro": "…", "problemPoints": [ … ],
    "localFacts": [ … ],                                  // reserved for the media/local layer
    "services": [ { "name": "Driveway Leveling", "description": "…", "signs": [ … ], "faqs": [ … ] } ],
    "mediaBriefs": { "hero": "…", "style": "…" },
    "logo": { "primary": "Concrete Leveling", "secondary": "Colorado Springs" }
} }
```

`content` copy must remain generic/service/educational — **no** trust claims
(ratings, reviews, licenses, warranties, years-in-business). Those stay gated by
the provenance/claims system. `services`, `localFacts`, `mediaBriefs`, and `logo`
are declared in the contract and reserved for the media/local content layers;
`brandName`, `heroHeadline*`, `heroValueProp`, `heroChips`, `reassurance`,
`process`, `faqs`, `commitments`, and `problem*` are consumed today.
