-- =============================================================================
-- Call tracking + lead model (provider-agnostic system of record)
--
-- RankRent OS is the system of record; CallRail is just the telephony provider.
-- Provider specifics (CallRail company/tracker ids) live in call_tracking.config;
-- the LEAD model is provider-neutral.
--
--   call_tracking  — per-asset telephony config. One row per tracking number.
--                    'asset_tracking' = one local number per site (default);
--                    'visitor_attribution' = DNI pool (>= 4 numbers) later.
--   leads          — normalized inbound events (call/form/sms).
--   lead_events    — lifecycle: RECEIVED → ROUTED → CONTACTED → QUALIFIED →
--                    QUOTED → WON (append-only).
--   site_outcomes  — the rollup that feeds the research prediction loop
--                    (already created in 001).
-- =============================================================================

create table if not exists public.call_tracking (
  id                 uuid primary key default gen_random_uuid(),
  asset_id           text not null references public.approved_assets (asset_id),
  provider           text not null default 'callrail',
  mode               text not null default 'asset_tracking'
                       check (mode in ('asset_tracking','visitor_attribution')),
  company_id         text,                          -- provider company id (CallRail)
  tracker_id         text,                          -- provider tracker id (CallRail)
  tracking_number    text,                          -- public number shown on the site
  destination_number text,                          -- where calls route (renter/operator)
  status             text not null default 'provisioning'
                       check (status in ('provisioning','active','failed','disabled')),
  config             jsonb not null default '{}',   -- provider webhook ids, secrets, etc.
  activated_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

comment on table public.call_tracking is 'Per-asset telephony config. The number belongs to the ASSET, not the renter — routing a new renter only changes destination_number, never the public number or the site.';

-- In asset_tracking mode there is at most one ACTIVE number per asset.
create unique index if not exists uq_call_tracking_asset_active
  on public.call_tracking (asset_id)
  where mode = 'asset_tracking' and status = 'active';

create index if not exists idx_call_tracking_asset on public.call_tracking (asset_id, created_at desc);

-- -----------------------------------------------------------------------------
-- leads — normalized inbound events (provider-neutral)
-- -----------------------------------------------------------------------------
create table if not exists public.leads (
  id                   uuid primary key default gen_random_uuid(),
  asset_id             text not null references public.approved_assets (asset_id),
  channel              text not null check (channel in ('CALL','FORM','SMS')),
  provider             text,                        -- 'callrail' | null for direct form
  external_call_id     text,                        -- provider call id (durable reference)
  tracking_number      text,                        -- number the lead came in on
  caller_name          text,
  caller_number        text,
  source               text,                        -- source/referrer where available
  landing_page         text,                        -- landing page where available
  answered             boolean,
  duration_seconds     int,
  first_time_caller    boolean,
  recording_available  boolean not null default false,
  attribution          jsonb,                       -- provider attribution (campaign, etc.)
  routed_to            text,                        -- renter/operator the lead was routed to
  occurred_at          timestamptz not null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

comment on table public.leads is 'Normalized inbound lead events. recording_available stores a FLAG only — recordings stay in CallRail and are fetched by call id on demand.';

-- Idempotent ingestion: one lead per provider call id.
create unique index if not exists uq_leads_provider_call
  on public.leads (provider, external_call_id)
  where external_call_id is not null;

create index if not exists idx_leads_asset_occurred on public.leads (asset_id, occurred_at desc);

-- -----------------------------------------------------------------------------
-- lead_events — lifecycle events (append-only)
-- -----------------------------------------------------------------------------
create table if not exists public.lead_events (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references public.leads (id) on delete cascade,
  event       text not null check (event in ('RECEIVED','ROUTED','CONTACTED','QUALIFIED','QUOTED','WON','LOST','MISSED')),
  occurred_at timestamptz not null,
  payload     jsonb not null default '{}',
  created_at  timestamptz not null default now()
);

comment on table public.lead_events is 'Append-only lifecycle events for a lead (RECEIVED → ROUTED → CONTACTED → QUALIFIED → QUOTED → WON). Never mutated.';

create index if not exists idx_lead_events_lead on public.lead_events (lead_id, occurred_at);

-- keep call_tracking.updated_at fresh
drop trigger if exists trg_call_tracking_updated on public.call_tracking;
create trigger trg_call_tracking_updated
  before update on public.call_tracking
  for each row execute function public.touch_updated_at();
