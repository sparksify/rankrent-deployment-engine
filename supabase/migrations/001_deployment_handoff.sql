-- =============================================================================
-- RankRent Deployment Engine — Supabase schema (handoff + monitoring)
--
-- Three tables form the research → build → deploy → monitor loop:
--   1. approved_assets  — the RESEARCH program writes a full ApprovedAsset.v1
--                         document here when it approves a market. The DEPLOYMENT
--                         engine reads it and builds the site.
--   2. deployments      — the ENGINE writes a DeploymentArtifact.v1 record back
--                         after each build/deploy so the loop is auditable.
--   3. site_outcomes    — ranking/monetization signals written over time
--                         (post-launch monitoring; the future rank dashboard).
--
-- Auth model: matches the existing single-user project (no RLS; the anon key is
-- the app key). Add RLS + a service key before going multi-user/multi-operator.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. approved_assets — the handoff (research → deployment)
-- -----------------------------------------------------------------------------
create table if not exists public.approved_assets (
  id               uuid primary key default gen_random_uuid(),
  asset_id         text not null unique,           -- identity.assetId (correlation key)
  contract_version text not null default '1.0',
  status           text not null default 'approved'
                     check (status in ('approved','building','built','deployed','failed','on_hold')),
  asset            jsonb not null,                 -- full ApprovedAsset.v1 document (schema-validated by the engine on read)
  approved_at      timestamptz,
  approved_by      text,                           -- operator/system that approved
  research_run_id  text,                           -- provenance link into research_runs / the research program
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

comment on table  public.approved_assets is 'Approved RankRent assets (niche x city). The research program inserts these; the deployment engine pulls them to build sites.';
comment on column public.approved_assets.asset is 'Full ApprovedAsset.v1 document (https://rankrent.dev/contracts/approved-asset.v1.schema.json). The engine re-validates this on read.';

create index if not exists idx_approved_assets_status
  on public.approved_assets (status, created_at desc);

-- -----------------------------------------------------------------------------
-- 2. deployments — build/deploy output (engine → Supabase)
-- -----------------------------------------------------------------------------
create table if not exists public.deployments (
  id               uuid primary key default gen_random_uuid(),
  asset_id         text not null references public.approved_assets (asset_id),
  build_id         text not null,                  -- content-addressed build id (engine)
  environment      text not null check (environment in ('preview','production')),
  domain           text,
  url              text,
  status           text not null check (status in ('built','deployed','rolled_back','failed')),
  content_hash     text,
  compiler_version text,
  playbook_id      text,
  playbook_version text,
  qa_passed        boolean,
  page_count       int,
  artifact         jsonb,                          -- full DeploymentArtifact.v1 (audit trail)
  built_at         timestamptz not null default now(),
  deployed_at      timestamptz,
  rolled_back_from text
);

comment on table public.deployments is 'Build/deploy records written by the deployment engine after each build or deploy. One asset can have many builds.';

create index if not exists idx_deployments_asset
  on public.deployments (asset_id, built_at desc);

-- -----------------------------------------------------------------------------
-- 3. site_outcomes — post-launch monitoring / ranking signals
-- -----------------------------------------------------------------------------
create table if not exists public.site_outcomes (
  id                    uuid primary key default gen_random_uuid(),
  asset_id              text not null references public.approved_assets (asset_id),
  domain                text,
  launch_date           date,
  indexed_date          date,
  first_impressions_date date,
  first_top20_date      date,
  first_top10_date      date,
  first_top3_date       date,
  first_lead_date       date,
  leads_mo              int,
  qualified_leads_mo    int,
  monetization_date     date,
  actual_mrr            int,
  actual_renter         text,
  churned_at            date,
  predicted_rankability int,
  predicted_asset_value int,
  predicted_rent_low    int,
  predicted_rent_high   int,
  notes                 text,
  updated_at            timestamptz default now()
);

comment on table public.site_outcomes is 'Post-launch ranking/monetization signals per site. Feeds the future rank/monitor dashboard.';

create index if not exists idx_site_outcomes_asset
  on public.site_outcomes (asset_id);

-- -----------------------------------------------------------------------------
-- keep updated_at fresh on approved_assets
-- -----------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_approved_assets_updated on public.approved_assets;
create trigger trg_approved_assets_updated
  before update on public.approved_assets
  for each row execute function public.touch_updated_at();
