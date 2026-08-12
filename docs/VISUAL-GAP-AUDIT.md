# Visual Gap Audit — Concrete Leveling × Colorado Springs

Benchmark: `https://concretelevelingcoloradosprings.com/` (quality reference only —
no copy, imagery, branding, or section designs are reused).
Screenshots: `docs/audit/{benchmark,current}-{desktop,mobile}.png`
(desktop 1440px, mobile 390px, full-page).

## Verdict

Placed side by side, the benchmark reads as a **real, professionally-built local
contractor website**; our current generated site reads as a **technically correct
engineering prototype**. The engine is sound — the presentation is not sellable.

## Why the benchmark feels credible and ours doesn't

| Dimension | Benchmark | Our current site | Gap |
|---|---|---|---|
| **Hero** | Full-bleed dark **photo** of a real crew, mountains behind; bold headline with an accent word; two high-contrast CTAs; an eyebrow tag | Light-gray band with a flat **SVG cross-section diagram** beside text | Diagram-led vs image-led — the single biggest tell |
| **Imagery** | Photography in hero, every service card, the "why" section, and the quote block | **Zero photography**; tiny gray line icons only | No visual language of real work |
| **Typography** | Strong display face, clear H1→body hierarchy, an italic/script accent word | Default-looking bold Inter; flat hierarchy; no display character | Reads "template" |
| **Color / art direction** | Deliberate **teal + navy**, cohesive, evokes clean/water/trust | Arbitrary orange + blue/indigo (was hue-hashed) | Feels unconsidered |
| **Section rhythm** | Alternating **white / warm-gray / full-width teal** bands; split layouts; a stats band | Mostly white with two gray bands; every section the same centered column | Monotone, no rhythm |
| **Cards** | Photo-topped service cards with features + button; secondary services as small chips; overlapping badges | **Endless identical bordered white cards**, same width, same layout, tiny icon | The classic "AI template" look |
| **Service presentation** | Clear primary-vs-secondary hierarchy, imagery, feature bullets | Flat 3-up grid, interchangeable | No hierarchy |
| **Trust treatment** | Rich (badges, star bar, stats, testimonials) — *but fabricated; we must not copy these* | Three generic "commitment" cards | We need **non-fabricated** but visually rich trust (method, transparency, process) |
| **"Why it matters" / method** | Dedicated split section, feature list + photo + overlapping "20+ yrs" badge | Absent | Missing the persuasion middle |
| **Process** | Not a flat card row — integrated visually | Four identical numbered white cards | Flat |
| **Service area** | Integrated split with a **map graphic** + area list + badges | Four identical pin cards (a link list) | Feels like a sitemap, not a place |
| **Quote / lead capture** | Designed **split**: form card on left, map + "Same Day / Free Estimates" on right | Plain centered HTML form in a white card | Doesn't look like a conversion experience |
| **Footer** | Multi-column, trust badges, disclosures | Multi-column dark — **actually decent** | Closest-to-parity element |
| **CTA prominence** | Phone + "Get a Quote" persistent in header; CTAs recur naturally | Header "Call now"; a couple CTAs | Adequate but generic styling |
| **Mobile** | Photo-rich, tidy header | Header nav **wraps/cramped** (no hamburger); same identical stacked cards | Needs real mobile nav + a sticky call affordance |
| **Whitespace / density** | Purposeful, substantial, confident | Thin, floaty, low density | Feels lightweight |
| **Perceived legitimacy / value** | "A company I'd hire" | "A generated demo" | The whole point |

## What must NOT be replicated

The benchmark's credibility leans partly on **fabricated trust**: "Angi Approved",
"HomeAdvisor Screened", "4.8 star average", "20,000+ jobs", "20+ years",
"<1% callback", named testimonials, a 2-year warranty. Our provenance/claims gate
forbids all of these without evidence. We must reach equal **perceived
professionalism** through *method transparency, technical education, process
clarity, real geographic relevance, and factually-supportable benefits* — not
invented social proof.

## Root causes (what to fix in the presentation layer)

1. **No image system.** SVG diagrams were fine for proving determinism; they are
   not a product visual language. Introduce a first-class media layer with real
   `<img>` slots (hero + service + method + area), image-led hero.
2. **No design system as art direction.** Deterministic hue-hashing is not a
   design strategy. Introduce a versioned, intentionally art-directed
   `DesignSystem.v1` (palette, type scale, spacing, elevation, section
   treatments) tuned for residential trade: grounded, durable, trustworthy.
3. **One layout repeated.** Every section is the same centered card grid. Add
   real composition: full-bleed hero, contrast bands, split sections, overlapping
   elements, primary/secondary hierarchy, editorial whitespace.
4. **Default typography.** Add an intentional self-hosted font pairing and a real
   type scale (display / H1 / H2 / eyebrow / body / small).
5. **Generic conversion styling.** Rebuild the quote section and CTAs to look like
   a real conversion experience (keeping the safe preview placeholders).

## Scope of the fix (this sprint)

Rebuild **three** pages to a gold standard — Homepage, primary **Concrete
Leveling** service page, primary **Colorado Springs** location page — proving a
new Design System + Media architecture, without weakening determinism,
provenance, QA, zero-JS, schema, or the Cloudflare pipeline. Other pages stay
functional until the standard is approved.
