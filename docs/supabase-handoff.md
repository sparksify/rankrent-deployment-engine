# Supabase handoff — research ⇄ deployment

The Deployment Engine and the research program (LeadGenScout) exchange data
through a Supabase project. The engine never talks to the research app directly;
it reads/writes a few tables over PostgREST.

## Credentials

Set in `.env` (gitignored):

```
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_ANON_KEY=eyJ…            # reads/writes rows (single-user project, no RLS)
SUPABASE_SERVICE_ROLE_KEY=eyJ…    # optional — for future imports/multi-user
```

## Tables

| Table | Written by | Purpose |
|---|---|---|
| `approved_assets` | **research program** | The handoff: one row per approved niche×city. |
| `deployments` | **engine** | Immutable build/deploy audit per asset. |
| `site_outcomes` | monitor/rank layer | Post-launch ranking/monetization signals. |

Schema: `supabase/migrations/001_deployment_handoff.sql`.

## The contract: `approved_assets`

The research program inserts one row when it approves a market:

```jsonc
{
  "asset_id": "asset_01HZX_CONCRETE_LEVELING_COS",  // unique, stable; = identity.assetId
  "status": "approved",                              // approved | building | built | deployed | failed | on_hold
  "approved_by": "operator:steve",
  "approved_at": "2026-08-13T22:00:00Z",
  "asset": { /* the full ApprovedAsset.v1 document */ }
}
```

`asset` is the exact `ApprovedAsset.v1` JSON (`contracts/approved-asset.v1.schema.json`).
The engine re-validates it on read, so a malformed row fails loudly at build time
rather than producing a bad site.

## The loop

```
research program ──INSERT approved_assets (status=approved)──▶ Supabase
        │                                                       ▲
        ▼                                                       │
rrde pull <assetId>   (writes fixture, status→building)          │
        │                                                       │
rrde pipeline -- <fixture>   (compile + QA + static build)       │
        │                                                       │
rrde record-deployment <assetId> <buildId> [built|deployed]  ────┘
        (writes deployments row, status→built/deployed)
```

Commands:

```bash
rrde pull                          # next 'approved' asset → fixture
rrde pull <assetId>                # a specific asset → fixture
rrde record-deployment <assetId> <buildId> [built|deployed|failed|rolled_back]
```

The engine module is `packages/compiler/src/store/supabase.ts`
(`getApprovedAsset`, `listApprovedAssets`, `setAssetStatus`, `recordDeployment`).
