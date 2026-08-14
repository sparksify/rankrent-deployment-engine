# Call tracking (CallRail) — provider-agnostic

RankRent OS is the system of record; **CallRail is just the telephony provider**.
Provider specifics live behind `CallTrackingAdapter` and in `call_tracking.config`;
the lead model is provider-neutral.

## Lifecycle

```
Deploy site → provision CallRail (company/tracker/number/webhooks) → number in site
  → track calls (webhook + reconcile) → qualify leads → route to renter → measure → outcomes → research
```

The tracking number belongs to the **asset**, not the renter. Swapping renters only
updates `destination_number` (`updateDestination`) — the public number and the
deployed site never change.

## Modes

- **`asset_tracking` (default)** — one local number per site. Wave-1 default.
- **`visitor_attribution`** — CallRail DNI session pool (≥4 numbers) for
  page/source-level attribution, once an asset is worth it.

## Data model (Supabase)

- `call_tracking` — per-asset telephony config (provider, mode, company/tracker id,
  tracking number, destination, status, webhook config). Unique active number per asset.
- `leads` — normalized inbound events; idempotent on `(provider, external_call_id)`.
  `recording_available` is a **flag only** — audio stays in CallRail, fetched on demand.
- `lead_events` — append-only lifecycle (`RECEIVED → ROUTED → CONTACTED → QUALIFIED → QUOTED → WON`).
- `site_outcomes` — the rollup that closes the prediction loop.

## Ingestion (webhook + reconciliation)

CallRail does **not** retry failed webhooks, so ingestion is dual-path:

1. **Webhook (fast)** — `supabase/functions/callrail-webhook` receives post-call /
   call-modified events and writes `leads`/`lead_events`. Deploy:
   `supabase functions deploy callrail-webhook`.
2. **Reconciliation (guarantee)** — `rrde reconcile-calls <assetId>` pulls the Calls
   API and back-fills anything the webhook missed. Schedule it (cron) per asset.

Both share the pure `normalizeCall` in `packages/compiler/src/calltracking/`.

## Commands

```bash
rrde provision-callrail <asset|fixture> [--dry-run] [--destination +1…] [--mode asset_tracking|visitor_attribution]
rrde reconcile-calls <assetId> [--since ISO] [--dry-run]
rrde deploy-preview <fixture> --resolve-tracking    # resolves {{TRACKING_PHONE}} → call_tracking number at deploy
rrde deploy-preview <fixture> --tracking +1972…      # explicit number
rrde deploy-preview <fixture> --lead-gateway https://…  # resolve {{LEAD_GATEWAY_ENDPOINT}}
```

`{{TRACKING_PHONE}}` / `{{LEAD_GATEWAY_ENDPOINT}}` are emitted as inert placeholders
at compile time and substituted post-build (see `deploy/tokens.ts`). A deploy with an
unresolved placeholder is reported (safety gate) rather than silently shipping a fake number.

## Env

```
CALLRAIL_API_KEY=…        # live provisioning/reconciliation
CALLRAIL_ACCOUNT_ID=…     # numeric CallRail account id
CALLRAIL_WEBHOOK_URL=…    # where CallRail posts events (edge function URL)
CALLTRACKING_DESTINATION=… # default destination (test/operator) until a renter is signed
```
