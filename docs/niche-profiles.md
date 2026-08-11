# Niche profiles

The abstraction that keeps the compiler **genuinely niche-agnostic**.

The compiler's *structure* (hierarchies, page inventory, internal links, schema
plan, QA) was always generic. The niche-varying part — **copy vocabulary and
hero art** — used to be hardcoded to concrete leveling. Niche profiles move that
content into **data**, so a new niche is a data input, never a code change.

## Where they live

Repo-root `niche-profiles/*.json` (data, alongside `contracts/` and
`fixtures/`). Loaded by `packages/compiler/src/niche/registry.ts`.

- `default.json` — a credible **generic** profile used for any niche without a
  specific file. This is what makes an unseen niche still build a complete site.
- `concrete-leveling.json`, `parking-lot-striping.json` — niche specifics.

## What a profile carries

| Field | Used for |
|---|---|
| `heroValueProp` | Hero subheading + homepage meta description |
| `ctaHeadline` | Homepage conversion banner |
| `serviceBlurb` | Service-card blurbs |
| `problemContext` / `localContext` | Service & location page body copy |
| `process[]` | "How it works" / "What to expect" steps |
| `faqs[]` | FAQ page **and** FAQPage JSON-LD (single source) |
| `heroMotif` | Which SVG hero scene the presentation layer renders (`slab` / `striping` / `generic`) |

Templates support `{niche}`, `{service}`, `{city}`, `{region}`, `{area}` tokens
(interpolated by `fill()`), so one string adapts to service pages, location
pages, etc.

## Resolution & merge

`resolveNicheProfile(niche)` slugifies the niche, loads `niche-profiles/<slug>.json`
if present, and **merges it over the default** — so a partial profile is valid
and a missing profile degrades gracefully to the generic default.

## Guardrails

- A profile carries only generic/service/educational copy. It must **never**
  carry business-specific trust claims (ratings, licenses, testimonials, years
  in business…). Those remain gated by the [provenance/claims system](provenance-and-claims.md)
  regardless of profile, and the `unverified-claims` QA check still scans all
  rendered copy.
- Hero motifs are **illustrative diagrams**, not photos of real jobs, so they
  assert nothing about a specific business.

## Adding a niche

1. (Optional) add `niche-profiles/<niche-slug>.json`. Skip it and the generic
   default is used.
2. (Optional) add a hero motif to `apps/site/src/components/art/HeroArt.astro`
   and reference it via `heroMotif`; otherwise `generic` is used.
3. (Optional) add service-name keyword→icon mappings in `ServiceIcon.astro`;
   otherwise the niche-neutral default icon is used.

No compiler logic changes. Proven by the two fixtures (concrete leveling,
parking lot striping) and the `Gutter Cleaning` generic-default test in
`test/multi-niche.test.ts`.
