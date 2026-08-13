import type { ApprovedAsset } from "../contract/types.js";

/**
 * Supabase store — the research ⇄ deployment bridge.
 *
 * The research program (LeadGenScout) writes `approved_assets` rows; the engine
 * reads them here, builds the site, and writes `deployments` rows back. Thin
 * REST layer over PostgREST using SUPABASE_URL + a key from the environment.
 * No RLS in the single-user project, so the anon key can read/write; a
 * service_role key is required for imports once multi-user RLS lands.
 */

function url(): string {
  const u = process.env.SUPABASE_URL;
  if (!u) throw new Error("SUPABASE_URL not set");
  return u;
}
function key(): string {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!k) throw new Error("SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_ANON_KEY) not set");
  return k;
}

async function rest<T = unknown>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(`${url()}/rest/v1/${path}`, {
    ...opts,
    headers: {
      apikey: key(),
      authorization: `Bearer ${key()}`,
      "content-type": "application/json",
      ...(opts.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`supabase ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

export interface ApprovedAssetRow {
  id: string;
  asset_id: string;
  contract_version: string;
  status: "approved" | "building" | "built" | "deployed" | "failed" | "on_hold";
  asset: ApprovedAsset;
  approved_at: string | null;
  approved_by: string | null;
  research_run_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeploymentRow {
  asset_id: string;
  build_id: string;
  environment: "preview" | "production";
  domain?: string;
  url?: string;
  status: "built" | "deployed" | "rolled_back" | "failed";
  content_hash?: string;
  compiler_version?: string;
  playbook_id?: string;
  playbook_version?: string;
  qa_passed?: boolean;
  page_count?: number;
  artifact?: Record<string, unknown>;
  deployed_at?: string;
  rolled_back_from?: string;
}

export async function getApprovedAsset(assetId: string): Promise<ApprovedAssetRow | null> {
  const rows = await rest<ApprovedAssetRow[]>(`approved_assets?asset_id=eq.${encodeURIComponent(assetId)}&limit=1`);
  return rows[0] ?? null;
}

export async function listApprovedAssets(status = "approved"): Promise<ApprovedAssetRow[]> {
  return rest<ApprovedAssetRow[]>(`approved_assets?status=eq.${status}&order=created_at.asc&limit=500`);
}

export async function setAssetStatus(assetId: string, status: ApprovedAssetRow["status"]): Promise<void> {
  await rest(`approved_assets?asset_id=eq.${encodeURIComponent(assetId)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
    headers: { prefer: "return=minimal" },
  });
}

export async function recordDeployment(row: DeploymentRow): Promise<void> {
  await rest("deployments", {
    method: "POST",
    body: JSON.stringify([row]),
    headers: { prefer: "return=minimal" },
  });
}
