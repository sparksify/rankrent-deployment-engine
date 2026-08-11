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
