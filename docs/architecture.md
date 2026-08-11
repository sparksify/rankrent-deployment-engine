# Architecture

## Mental model: an SEO site *compiler*

The system behaves like a compiler, not a website builder:

| Compiler concept | Here |
|---|---|
| Source input | `ApprovedAsset.v1` fixture (validated at the boundary) |
| Intermediate representation | **Site Blueprint** (the plan) → **Site Model** (render-ready) |
| Backend/codegen | Data-driven **Astro** app that renders the Site Model to static HTML |
| Linker | Deterministic internal-link graph generation |
| Static analysis / lint | **QA gate** (blocking) |
| Target/host | **Deploy adapter** (Cloudflare Workers Static Assets in Phase 1) |

Every stage is **deterministic**: the same asset + the same generator version always produces the
same Blueprint, Model, and output. That is what makes builds reproducible, diffable, and
attributable to a playbook/recipe version later.

## Pipeline stages

```
loadApprovedAsset()      contract/validate.ts   Ajv 2020 validation at the boundary
  → generateBlueprint()  blueprint/*.ts         plan: brand, hierarchies, pages, links, schema, requirements
  → buildSiteModel()     model/*.ts             resolve SEO, blocks, links, JSON-LD; apply claims gate
  → [write]              apps/site/src/data/site-model.json
  → runQa()              qa/qa.ts               11 model-level checks (blocking on error)
  → astro build          apps/site              static output (dist/)
  → checkDist()          cli.ts                 build-output QA (index/sitemap/robots present)
  → DeployAdapter        deploy/*.ts            Cloudflare (preview/production), behind an interface
```

## Why a data-driven Astro app (not codegen)

Rather than generating `.astro` source files per site, the compiler emits a single
`site-model.json` that one reusable Astro app renders via `getStaticPaths`. This means:

- **Reproducible & diffable**: the source of truth is data, not generated code.
- **Machine-editable**: agents inspect/patch one JSON model, not scattered templates.
- **Multi-site ready**: swapping the model swaps the site; the renderer is shared.
- **No identical-site footprint**: components carry named **recipes/variants**, and the block set
  differs by page type, so DOM/copy vary across sites.

## Component/block system

A page is an ordered list of **blocks**: `{ component, recipe, props }`. The Astro app maps
`component` → an Astro component and passes `props`. `recipe` selects a layout variant. This keeps
the renderer dumb and the compiler in control of structure. See
[components-and-page-types.md](components-and-page-types.md).

## Determinism & versioning

`version.ts` stamps `engineVersion`, `playbook`, and `recipe` into every Blueprint and Model.
Content is template-driven (no runtime LLM) so output is stable. AI-assisted content is a
documented future extension that must preserve determinism-at-a-version and pass the same claims
gate. The [regression test](../packages/compiler/test/regression.test.ts) pins the benchmark's
structural fingerprint so behavioral changes are explicit in review.

## Key decisions (ADR-style)

1. **npm workspaces**, TS compiler + Astro app. No pnpm dependency; Node ≥ 20.
2. **Contract-first**: JSON Schema is the source of truth; a hand-maintained TS mirror gives
   ergonomics. Validation happens once, at the boundary.
3. **Static Astro, no SSR adapter**: purely static output served by Cloudflare Workers Static
   Assets. No database, no server runtime attached to individual sites.
4. **Provenance-gated claims** are a first-class subsystem, not an afterthought — see
   [provenance-and-claims.md](provenance-and-claims.md).
5. **Deploy behind an adapter interface** so the compiler is never coupled to one host.
