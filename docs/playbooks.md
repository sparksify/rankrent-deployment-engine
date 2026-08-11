# Site Playbooks

A **playbook** is a versioned, data-driven **structural recipe**. It decides
site *structure* — which sections appear on each page type, in what order, and
with which composition variant — so the compiler can produce materially
different sites (different DOM/section composition, not just colors or copy)
from the same shared components.

Data: repo-root `playbooks/*.json`. Types: `packages/compiler/src/playbook/`.

## The three Phase-1 playbooks

| id | shape | homepage sequence (sections) |
|---|---|---|
| `local-service-conversion.v1` | Convert fast: form high, frequent CTAs, prominent grid + geography | hero(split) → services(grid) → **leadForm** → trust → process → serviceAreas(grid) → cta |
| `local-service-authority.v1` | Content depth: educational-first, guides + on-page FAQ, column geography | hero(editorial) → process(steps) → services(detailed) → **guides** → trust → serviceAreas(columns) → **faq** → cta → leadForm |
| `local-service-compact.v1` | Minimal/fast: slim hero, list services, single CTA | hero(compact) → services(list) → trust(inline) → leadForm → cta |

Differences are structural: section **count** (7 / 9 / 5), **order**, which
sections exist at all (only authority puts an FAQ + guides on the homepage; only
compact drops process + geography), and composition **recipes** (hero
split/editorial/compact; services grid/detailed/list; geography grid/columns;
footer mega/slim).

## How it works — one mechanism, no duplication

The compiler owns a **section registry** (`model/content.ts`): each section key
(`hero`, `services`, `process`, `trust`, `serviceAreas`, `leadForm`, `cta`,
`faqInline`, `guides`, `relatedLinks`, `intro`, `contactInfo`) maps to one
reusable builder. A playbook is just an ordered list of `{ section, recipe }`
slots per page type. `generateBlocks()` runs the slots for the current page
type and composes shared components. A section builder that returns `null`
(e.g. `process` on a location page) is simply skipped — that is how "optional
vs required" works.

There are **no** `if (niche === …)` or `if (site === …)` branches anywhere. The
same builders + components compose all three playbooks. Utility page types
(faq/about/contact/guide) use built-in shared layouts so playbook JSON stays
focused on the SEO-variable pages (homepage/service/location); subservices
follow the playbook's service layout.

## Deterministic selection (recorded on the Blueprint)

`selectPlaybookId(asset, explicitId?)` — precedence:

1. **explicit** override (`rrde compile --playbook <id>`),
2. **tier-rule**: `portfolio.buildTierHint` → `minimal`=compact, `standard`=conversion, `authority`=authority,
3. **default**: `local-service-conversion.v1`.

Playbook selection is a Deployment-Engine concern (site structure), so it is
**not** part of the `ApprovedAsset` contract; it derives from a stable asset
input instead. The Blueprint records `playbookId`, `playbookVersion`, and the
selection `reason`, so the same asset + same compiler/playbook versions always
produce the same structure — reproducible for SEO experimentation.

## Adding a playbook

Add `playbooks/<id>.json` with `layouts` for homepage/service/location. No
compiler code changes. If a slot references a new section key, add one builder
to the section registry; existing playbooks are unaffected.

## Integrity

Playbooks only reorder/compose components — they cannot introduce trust claims.
All copy still flows through the [niche profile](niche-profiles.md) and the
[provenance/claims gate](provenance-and-claims.md); the `unverified-claims` QA
check scans the rendered output of every composed block regardless of playbook.
