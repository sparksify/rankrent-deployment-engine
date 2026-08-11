# Component & page-type model

## Blocks

A rendered page is an ordered list of **blocks**:

```ts
interface Block { component: string; recipe: string; props: Record<string, unknown>; }
```

The compiler decides the blocks (`model/content.ts`); the Astro app maps `component` → an Astro
component via a registry in `apps/site/src/pages/[...slug].astro` and renders `props`. The renderer
holds **no business logic**.

## Component library (Phase 1)

| `component` | Role | Notes |
|---|---|---|
| `hero` | Page H1 + primary CTA | recipes: `-primary`, `-service`, `-location` |
| `pageHeader` | Simple H1 for utility pages | |
| `richText` | Prose section | |
| `serviceGrid` | Cards linking to services | recipes: default, `-children`, `-compact` |
| `process` | Numbered "how it works" steps | |
| `trust` | Commitment/trust block | **evidence-gated** — see below |
| `serviceAreaList` | Cards linking to locations | |
| `leadForm` | Lead capture → gateway token | no renter identity hard-coded |
| `ctaBanner` | Call / quote conversion band | |
| `faq` | Q&A accordion (`<details>`, no JS) | mirrors FAQPage JSON-LD |
| `contactInfo` | Call + service-area info | |
| `guideBody` | Long-form guide prose | |
| `relatedLinks` | Contextual internal links | fed by the link graph |

Global chrome — `Header`, `Footer`, `Breadcrumbs` — is rendered by `layouts/Base.astro` from the
model's `nav`, `footerLinks`, and per-page `breadcrumbs`.

## Recipes (avoiding an identical-site footprint)

Every block carries a **recipe** string (default family `recipe-a`). Recipes select layout/style
variants (e.g. `hero-primary` vs `hero-location`) so different sites do not share identical DOM or
copy. Because the block *set* also varies by page type, structural fingerprints differ across
niches. New recipes are added in the component + CSS without compiler changes.

## Trust block is evidence-gated

`trust` renders one of two recipes decided by the [claims gate](provenance-and-claims.md):

- `recipe-a-evidence` — only when approved evidence exists (assembles evidence-backed items).
- `recipe-a-commitment` — otherwise: generic, non-fabricated commitments (free quotes, local
  service area, clear scope). **Never** licensing, ratings, testimonials, years-in-business, etc.

In Phase 1 (no evidence bundle) only the commitment recipe is used.

## Conversion components use deploy-controlled tokens

`hero`, `ctaBanner`, `contactInfo`, `Header`, `Footer` render the call action as
`tel:{{TRACKING_PHONE}}`; `leadForm` posts to `{{LEAD_GATEWAY_ENDPOINT}}`. These placeholders are
resolved at deploy time to a RankRent-owned tracking number and centralized lead gateway, so the
operator behind an asset can change without rebuilding the site. See
[deployment.md](deployment.md).

## Presentation & image layer (deterministic SVG)

Visuals are a **presentation-layer** concern — they live entirely in the Astro
app and require no compiler/model changes.

- **Design system** (`styles/global.css`): HSL design tokens driven by
  `--brand-h` / `--accent-h`, a type scale, spacing, cards, buttons, and section
  rhythm.
- **Per-site palette** (`lib/theme.ts`): a deterministic FNV-1a hash of the site
  name picks a brand hue in a trustworthy blue→indigo band, injected as CSS
  custom properties on `<html>` in `Base.astro`. Different sites look distinct
  but reproducible — reinforcing "no identical-site footprint".
- **Generated SVG art** (`components/art/`): `HeroArt` (a level-slab cross-
  section scene), `ServiceIcon` (line icon chosen from the service name),
  `BrandMark` (logo), and `Icon` (UI glyphs). All inline, palette-aware, and
  **self-contained** — zero binaries, zero network image requests (~20 KB
  homepage, still 0 client JS).

**Integrity:** hero art is explicitly *illustrative* (a diagram, not a photo of
a real job), so it asserts no trust claim. There is no photographic "our work"
imagery, which would require provenance. When real photos are introduced later,
they carry descriptive alt text and pass the [claims gate](provenance-and-claims.md);
a pluggable image-provider boundary is the natural extension point.

## Adding a page type

1. Add the type to `PageType` (`types/blueprint.ts`).
2. Emit its pages in `blueprint/pages.ts`.
3. Add a `TYPES_BY_PAGE` entry in `blueprint/schema-plan.ts`.
4. Add a content generator branch in `model/content.ts`.
5. (If a new component is needed) add the `.astro` component + registry entry.

No changes to validation, QA, or the deploy adapter are required.
