import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ApprovedAsset } from "../contract/types.js";
import type { Playbook } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
/** Repo-root playbooks directory (data, alongside contracts/ and niche-profiles/). */
export const PLAYBOOK_DIR = resolve(__dirname, "../../../../playbooks");

/** Default when no explicit playbook and no tier hint is available. */
export const DEFAULT_PLAYBOOK_ID = "local-service-conversion.v1";

/**
 * Deterministic mapping from the asset's stable build-tier hint to a playbook.
 * This is the DEFAULT selection rule: same asset → same playbook, always.
 * Playbook selection is a Deployment-Engine concern (site structure), so it is
 * intentionally NOT part of the ApprovedAsset contract; it derives from a stable
 * asset input instead.
 */
export const TIER_TO_PLAYBOOK: Record<string, string> = {
  minimal: "local-service-compact.v1",
  standard: "local-service-conversion.v1",
  authority: "local-service-authority.v1",
};

const cache = new Map<string, Playbook>();

export function loadPlaybook(id: string): Playbook {
  const cached = cache.get(id);
  if (cached) return cached;
  const p = resolve(PLAYBOOK_DIR, `${id}.json`);
  if (!existsSync(p)) throw new Error(`Unknown playbook "${id}" (looked in ${PLAYBOOK_DIR})`);
  const pb = JSON.parse(readFileSync(p, "utf8")) as Playbook;
  cache.set(id, pb);
  return pb;
}

export interface PlaybookSelection {
  id: string;
  /** Why this playbook was chosen — recorded for auditability. */
  reason: "explicit" | "tier-rule" | "default";
}

/**
 * Deterministically select a playbook id for an asset.
 * Precedence: explicit override → build-tier rule → default.
 */
export function selectPlaybookId(asset: ApprovedAsset, explicitId?: string): PlaybookSelection {
  if (explicitId) return { id: explicitId, reason: "explicit" };
  const tier = asset.portfolio.buildTierHint;
  if (tier && TIER_TO_PLAYBOOK[tier]) return { id: TIER_TO_PLAYBOOK[tier]!, reason: "tier-rule" };
  return { id: DEFAULT_PLAYBOOK_ID, reason: "default" };
}

/** Resolve the concrete Playbook for an asset (validates the id exists). */
export function resolvePlaybook(asset: ApprovedAsset, explicitId?: string): {
  playbook: Playbook;
  selection: PlaybookSelection;
} {
  const selection = selectPlaybookId(asset, explicitId);
  return { playbook: loadPlaybook(selection.id), selection };
}
