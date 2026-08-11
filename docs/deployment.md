# Deployment architecture

## Target: Cloudflare Workers Static Assets

Astro builds **static** output (`output: "static"`, no SSR adapter). Cloudflare serves the `dist/`
directory directly via **Workers Static Assets**, configured by a generated `wrangler.jsonc`. A
purely static site needs no Worker script.

Why this over Pages: Workers Static Assets is Cloudflare's current recommended path for new static
+ (optionally later) dynamic projects, keeping a single deploy surface if an asset ever needs an
edge function (e.g. a lead-gateway proxy) without re-platforming.

## The adapter boundary

All host specifics live behind `deploy/adapter.ts`:

```ts
interface DeployAdapter {
  name: string;
  prepare(ctx): Promise<string[]>;   // write host config (wrangler.jsonc)
  deploy(ctx): Promise<DeployResult>; // run (or simulate) the deploy
}
```

`CloudflareStaticAssetsAdapter` (`deploy/cloudflare.ts`) is the Phase 1 implementation. The
compiler is not coupled to Cloudflare — another adapter can be dropped in without touching the
compiler.

## Generated `wrangler.jsonc`

`prepare()` writes:

```jsonc
{
  "name": "rrde-<domain-slug>",
  "compatibility_date": "2025-01-01",
  "assets": { "directory": "./dist", "not_found_handling": "404-page" },
  "observability": { "enabled": true }
}
```

Astro emits `404.html`, which Cloudflare serves for unmatched routes.

## Environments & safety

`rrde deploy` defaults to a **dry run** — it writes config and prints the exact command it *would*
run, executing nothing. Escalation is explicit:

| Invocation | Behavior |
|---|---|
| `rrde deploy --preview` | Dry run: `wrangler versions upload` (non-production preview) |
| `rrde deploy --preview --live` | Runs it **only if** `CLOUDFLARE_API_TOKEN` is set; otherwise safe no-op |
| `rrde deploy --production` | `wrangler deploy` (guarded the same way) |

No live network deploy happens without both an explicit flag and credentials in the environment.

## Road to one-command deploy

The vertical slice proves `fixture → blueprint → model → QA → static build → dry-run deploy`. To
reach `Approved Asset → one-command production deploy`:

1. **Live wrangler auth** — provide `CLOUDFLARE_API_TOKEN` (+ account id) in the deploy env; the
   adapter already shells to `wrangler` and parses the preview URL.
2. **Token resolution at deploy time** — resolve `{{TRACKING_PHONE}}` and
   `{{LEAD_GATEWAY_ENDPOINT}}` from deploy config into `dist/` (a post-build substitution pass), so
   the same build can be re-pointed to a different operator without recompiling.
3. **Custom domain / DNS** — attach `domainStrategy.candidateDomain` via a **modular** DNS/registrar
   step (see [future-boundaries.md](future-boundaries.md)); kept off the critical path so the site
   compiler is never blocked on registrar automation.
4. **One command** — a `rrde ship <fixture>` that runs `pipeline` then `deploy --production --live`,
   failing closed on any QA error.

Items 1–2 are small and well-scoped; item 3 is intentionally deferred and isolated.

---

# Phase 2 — Deployment Operationalization

Phase 2 proves: `ApprovedAsset → Blueprint → compile → QA → immutable build →
deployment artifact → preview deployment → smoke test → history → rollback`.
The Site Compiler is frozen; everything here is the operational layer.

## Environments

| env | deploys? | how | notes |
|---|---|---|---|
| `local` | ✅ | immutable build served over real HTTP by a local Workers-Static-Assets emulation (validated against `wrangler dev`) | no credentials needed; runs full smoke + rollback |
| `preview` | ✅ (credentialed) | `wrangler versions upload` → a non-production `workers.dev` URL | requires `CLOUDFLARE_API_TOKEN`; never touches production |
| `production` | ❌ (Phase 2) | `wrangler deploy` | **hard-guarded**: requires an explicit `production` environment AND `RRDE_ALLOW_PRODUCTION=1` AND credentials. Never inferred from defaults. |

A mistaken command cannot publish to production: without the explicit env +
opt-in var, the adapter returns status `blocked` and does nothing.

## Cloudflare architecture (verified against current docs, 2026-08)

Static Astro (`output: "static"`) needs **no** `@astrojs/cloudflare` adapter and
**no** `main` worker script. Cloudflare serves the built dir directly via
**Workers Static Assets**, configured by a generated `wrangler.jsonc`:

```jsonc
{ "name": "rrde-<asset>", "compatibility_date": "2026-08-11",
  "assets": { "directory": ".", "not_found_handling": "404-page" } }
```

Astro emits `build.format: "file"` + `trailingSlash: "never"` so slash-less
clean URLs are consistent across canonicals, sitemap, internal links, and
Cloudflare serving (**no 307 redirect hops** — a real defect this phase caught
and fixed). Preview = `wrangler versions upload`; rollback = `wrangler rollback
<version-id>` (Cloudflare retains the 100 most recent versions). All Cloudflare
specifics live behind `DeployAdapter`, so a later move to **Workers for
Platforms** needs no compiler change.

## One-command preview

```
rrde deploy-preview <fixture> [--target local|preview] [--playbook id] [--strict-quality]
```

Pipeline: validate → blueprint → compile → **QA (blocking)** → build → immutable
content-addressed artifact → **quality gates** → deploy via adapter → **smoke
(blocking)** → write artifact + record history. A build that passes locally but
fails smoke after deployment is **not** released.

## Deployment artifact (`DeploymentArtifact.v1`)

`contracts/deployment-artifact.v1.schema.json`. Immutable, schema-validated,
content-addressed (`buildId = <codename>-<sha256[:12]>`). Captures asset id,
build id/timestamp, compiler/blueprint/site-model/playbook/niche-profile
versions + profile hash, upstream provenance ids, source commit (+dirty),
content hash, output location, QA result, quality scores, and the deployment
record (environment, target, status, version id, url, smoke, supersededBy,
rolledBackFrom). It **never** contains secrets. Written to
`builds/<buildId>/deployment-artifact.json` and appended to file-backed history.

## Smoke tests (`rrde` runs them automatically)

Homepage + representative service/location/faq/about/contact return 200; sitemap
+ robots available; canonical present; every indexable page serves 200; no
broken internal links; no cross-host asset dependency; phone placeholder is an
inert token (not a real number); lead-form action is inert/placeholder (never a
live endpoint); expected page count served.

## Quality gates (`rrde quality`)

Deterministic static analysis of the built output — accessibility, performance,
SEO, best-practices. Chosen over live Lighthouse because our output is static
and zero-JS: the signals are fully determinable from the artifact, and
determinism makes this a **regression detector** (the goal) rather than a flaky
score. Thresholds: a11y ≥ 90, perf ≥ 90, seo ≥ 95, best-practices ≥ 90 — high
enough to catch broken/obviously-poor releases without forcing a vanity 100. All
three fixtures score 100/100/100/100.

## History & rollback

File-backed per asset (`deployments/<asset>/history.json`) behind a
`DeploymentHistoryStore` interface (swappable for RankRent OS later). Records are
immutable; supersession and rollback lineage are explicit (`supersededBy`,
`rolledBackFrom`) so the audit trail never relies on mutable "latest" state.

```
rrde history <assetId>
rrde rollback <assetId> <buildId>
```

Rollback re-activates the immutable target build (re-served + re-smoked for
local; `wrangler rollback <version-id>` for cloud) and appends a `rolled-back`
record. Rolled back: the served content/version. NOT rolled back:
history records (append-only audit trail) and deploy-time config/secrets.

## Preview safety

Preview builds render a persistent ribbon and an **inert** lead form (disabled
inputs, `action="#preview-form-inactive"`) so a visitor cannot believe they
submitted a real request, and no data can reach any endpoint. Phone stays an
inert `{{TRACKING_PHONE}}` token. `{{LEAD_GATEWAY_ENDPOINT}}` is never wired to a
live endpoint in this phase.

## Secrets

`CLOUDFLARE_API_TOKEN` is read from the environment only — never written to
generated source, artifacts, history, or committed files. `builds/` and
`deployments/` are gitignored runtime state.
