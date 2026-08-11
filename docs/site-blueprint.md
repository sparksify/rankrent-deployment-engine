# Site Blueprint

The Blueprint is the **structured, versioned plan** produced from an `ApprovedAsset` *before* any
site is generated. Blueprint generation always precedes Site Model / rendering.

Source: `packages/compiler/src/blueprint/*.ts`. Type: `src/types/blueprint.ts`.
Output artifact: `build-output/blueprint.json`.

## What it contains

| Section | Field | Notes |
|---|---|---|
| Identity | `brand` | Descriptive site name (`"Colorado Springs Concrete Leveling"`), tagline, domain, voice. Never impersonates a real company. |
| Business | `business` | Niche, primary service, geography, service-area label, customer type, urgency. |
| Service hierarchy | `services[]` | Primary + siblings + subservices (nested slugs), each with intent + keyword seeds. |
| Geographic hierarchy | `geographies[]` | Primary city + nearby areas, each a service-area node. |
| Page inventory | `pages[]` | Every page: type, slug, working title, intent, primary entity, topics, indexability. |
| Topical coverage | `pages[].topics` | Support/topical points each page must address. |
| Internal-link graph | `linkGraph[]` | Deterministic edges: `primary-nav`, `footer`, `breadcrumb`, `contextual`, `related`. |
| Schema plan | `schemaPlan[]` | schema.org `@type`s per page (by page type). |
| Conversion | `conversion` | Deploy-controlled tokens, primary CTA, form fields, form pages. |
| Requirements | `entityRequirements`, `trustRequirements`, `imageRequirements`, `contentRequirements` | Each carries a `gate`: `generatable` or `provenance-required`. |
| Provenance | `provenance` | Echo of upstream ids for auditability. |

## Page types (Phase 1)

`homepage`, `service`, `subservice`, `location`, `faq`, `about`, `contact`, `guide`.

Page types are open-ended: adding a new one means adding a page-type value, a content generator in
`model/content.ts`, and (optionally) a schema-plan entry — the compiler core does not change.

## Determinism

`generateBlueprint(asset, opts)` is a pure function of the asset + options. The
[blueprint test](../packages/compiler/test/blueprint.test.ts) asserts byte-identical output across
runs, no dangling link edges, correct subservice nesting, and tier-scaled page counts.

## Internal-link strategies

Links are computed from the Blueprint, never invented by an LLM at content time. Strategy is a pure
function of the page set; the default is derived from `primaryKeyword.intent`:

| Strategy | Emphasis | Default for |
|---|---|---|
| `homepage-focused` | Deep pages point back to the homepage | navigational |
| `service-push` | Locations/guides funnel into service pages; services cross-link | transactional / commercial |
| `geo-push` | Services/guides funnel into location pages; locations cross-link | — |
| `pillar-cluster` | Guides (cluster) ↔ pillar service | informational |

Override with `--strategy <name>` on `blueprint`/`compile`. New strategies are added in
`blueprint/links.ts` without touching the renderer.

## Requirement gates

Every requirement is tagged:

- **`generatable`** — generic factual/service/educational content the compiler may author.
- **`provenance-required`** — a business-specific trust claim; renders only with approved evidence.

This is the hook the [claims system](provenance-and-claims.md) enforces.
