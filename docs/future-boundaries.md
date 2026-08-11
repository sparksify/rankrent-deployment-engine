# Future boundaries

Explicit statement of what this engine does **not** do, and where extension points live. The point
is to architect for the future without building it prematurely.

## Hard boundaries (do not cross in Phase 1)

- **No RankRent Intelligence here.** No market discovery, niche/opportunity scoring, renter
  economics, keyword-market selection, or portfolio *selection*. The engine consumes the approved
  asset and trusts the contract.
- **No live integration with Intelligence V2.** No connection to its Convex, repo, or APIs. The two
  systems are built in parallel and share exactly one thing: the versioned `ApprovedAsset.v1`
  contract. Integration comes after both sides are stable.
- **No database / CMS / server runtime attached to an individual site.** Sites are static assets.
- **No visual CMS.** The operator is RankRent OS / AI, not a nontechnical human editing pages.
  Source stays machine-inspectable and machine-editable.

## Extension points (interfaces exist, implementation deferred)

| Capability | Where it hooks in | Status |
|---|---|---|
| Real trust evidence | `EvidenceStore` / `ClaimsGate` (`model/claims.ts`) | Interface ready; store empty until integration |
| AI-assisted content/images | `model/content.ts` generators | Must stay deterministic-at-a-version + pass the claims gate |
| Additional page types | `PageType` + `blueprint/pages.ts` + `model/content.ts` | Open-ended by design |
| Additional link strategies | `blueprint/links.ts` (`InternalLinkStrategy`) | Add a strategy; renderer unchanged |
| Alternate hosts | `DeployAdapter` (`deploy/adapter.ts`) | Cloudflare implemented; others pluggable |
| Domain / DNS / registrar | New modular adapter, off the critical path | Not started (deliberately) |
| Deploy-time token resolution | Post-build substitution into `dist/` | Specified in [deployment.md](deployment.md) |

## Multi-site / cluster deployment

`ApprovedAsset.portfolio.clusterId` groups several `City × Service` assets that may later route to
the same operator. The architecture already supports this without new assumptions:

- The renderer is **model-driven** — one asset → one model → one site. N assets → N independent
  sites, no shared runtime.
- Conversion is **token-based** — many sites can point at one centralized lead gateway and a shared
  or per-site tracking number, so an operator change is a config change, not a rebuild.
- Generation is **versioned** — cluster-wide A/B of playbooks/recipes is attributable via
  `experimentTags` + generator stamps.

Full cluster *orchestration* (fan-out over a cluster, per-site domains, routing rules) is **not**
implemented in Phase 1. Nothing here makes it harder later.

## Conversion / lead platform

Phase 1 ships placeholder tokens (`{{TRACKING_PHONE}}`, `{{LEAD_GATEWAY_ENDPOINT}}`) and a plain
HTML form. The full CRM/routing platform (RankRent-owned numbers, call tracking, lead dedup,
operator routing, billing) is out of scope and intentionally not started — but the site is already
architected to plug into it without a rebuild.
