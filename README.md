# RankRent Deployment Engine

An **SEO site compiler**. It takes an *approved* RankRent opportunity and compiles it into a
lightweight, fast, schema-rich static local lead-generation website — then runs QA and produces a
deployable build.

```
ApprovedAsset.v1 (fixture)
  → Site Blueprint        (plan: identity, pages, hierarchies, link graph, schema plan, requirements)
  → Site Model            (render-ready: SEO, blocks, resolved links, JSON-LD, provenance-gated claims)
  → Astro static site     (zero-JS by default, clean URLs)
  → QA gate               (blocking on errors)
  → Cloudflare deploy     (Workers Static Assets, behind an adapter)
```

This is **not** a website builder and not a CMS. The intelligence (market research, scoring,
portfolio construction, approval) lives **upstream** in RankRent Intelligence V2. This engine
begins *only after* an asset is approved and trusts the `ApprovedAsset.v1` contract as its single
input boundary. See [`docs/future-boundaries.md`](docs/future-boundaries.md).

## Quickstart

```bash
npm install

# End-to-end: validate → blueprint → model → QA → static build
npm run pipeline -- fixtures/concrete-leveling-colorado-springs.approved-asset.json

# Or step by step:
npm run blueprint -- fixtures/concrete-leveling-colorado-springs.approved-asset.json   # build-output/blueprint.json
npm run compile   -- fixtures/concrete-leveling-colorado-springs.approved-asset.json   # apps/site/src/data/site-model.json
npm run qa                                                                             # gate (exit 1 on errors)
npm run build:site                                                                     # apps/site/dist
npm test                                                                               # 24 tests

# Local preview of the generated site
npm run dev:site
```

### Phase 2 — deploy to preview (no production)

```bash
# One command: validate → blueprint → compile → QA → immutable build →
# artifact → quality gates → deploy → smoke → history record.
npm run rrde -- deploy-preview fixtures/concrete-leveling-colorado-springs.approved-asset.json --target local

# Cloudflare workers.dev preview (requires CLOUDFLARE_API_TOKEN in the env):
npm run rrde -- deploy-preview <fixture> --target preview

npm run rrde -- history  <assetId>            # inspect the deployment audit trail
npm run rrde -- rollback <assetId> <buildId>  # roll a preview back to a known-good build
npm run rrde -- quality  --dir apps/site/dist # objective quality gates
```

`local` runs the full workflow (real HTTP smoke + rollback) against a local
Workers-Static-Assets emulation with no credentials. Production deploys are
intentionally **disabled** in Phase 2 (hard-guarded). See
[docs/deployment.md](docs/deployment.md#phase-2--deployment-operationalization).

The proof fixture is `Concrete Leveling × Colorado Springs, CO`. All code is generic across
niches and geographies — the fixture is data, not a special case.

## Layout

| Path | What it is |
|------|-----------|
| `contracts/approved-asset.v1.schema.json` | The versioned cross-system contract (JSON Schema, draft 2020-12) |
| `fixtures/` | Approved-asset fixtures the engine consumes |
| `packages/compiler/` | TypeScript compiler: contract → blueprint → model → QA → deploy adapter |
| `apps/site/` | Data-driven Astro app. Renders `site-model.json`. No business logic. |
| `docs/` | Architecture, contract, blueprint, components, provenance, QA, deployment, boundaries |
| `build-output/` | Generated blueprint + model artifacts (gitignored) |

## Documentation

- [Architecture](docs/architecture.md)
- [ApprovedAsset.v1 contract](docs/approved-asset-contract.md)
- [Site Blueprint](docs/site-blueprint.md)
- [Niche profiles (multi-niche genericness)](docs/niche-profiles.md)
- [Site Playbooks (structural variation)](docs/playbooks.md)
- [Media Engine (image pipeline stage)](docs/media-engine.md)
- [Visual gap audit](docs/VISUAL-GAP-AUDIT.md)
- [Component & page-type model](docs/components-and-page-types.md)
- [Provenance & claims integrity](docs/provenance-and-claims.md)
- [QA gates](docs/qa-gates.md)
- [Deployment architecture + Phase 2 operations](docs/deployment.md)
- `contracts/deployment-artifact.v1.schema.json` — immutable deployment record
- [Future boundaries](docs/future-boundaries.md)

## What remains to reach one-command production deployment

The vertical slice proves `fixture → blueprint → model → QA → static build → (dry-run deploy)`.
To reach `Approved Asset → one-command production deploy`, the remaining work is tracked in
[`docs/deployment.md`](docs/deployment.md#road-to-one-command-deploy). In short: wire live
`wrangler` auth, resolve the tracking-phone + lead-gateway tokens at deploy time, and attach the
custom-domain/DNS step (kept modular and out of the critical path).
