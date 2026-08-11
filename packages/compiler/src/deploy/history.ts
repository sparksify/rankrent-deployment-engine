import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { slugify } from "../util/text.js";
import type { DeploymentArtifact } from "./artifact.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DEPLOYMENTS_DIR = resolve(__dirname, "../../../../deployments");

/**
 * Deployment history store. File-backed for this standalone phase; the
 * interface is intentionally small so it can be re-implemented against
 * RankRent OS persistence later without touching callers.
 */
export interface DeploymentHistoryStore {
  record(artifact: DeploymentArtifact): DeploymentArtifact;
  list(assetId: string): DeploymentArtifact[];
  active(assetId: string): DeploymentArtifact | null;
  findByBuildId(assetId: string, buildId: string): DeploymentArtifact | null;
}

const ACTIVE_STATUSES = new Set(["deployed", "rolled-back"]);

export class FileDeploymentHistory implements DeploymentHistoryStore {
  constructor(private readonly root: string = DEPLOYMENTS_DIR) {}

  private file(assetId: string): string {
    return join(this.root, slugify(assetId), "history.json");
  }

  list(assetId: string): DeploymentArtifact[] {
    const f = this.file(assetId);
    if (!existsSync(f)) return [];
    return JSON.parse(readFileSync(f, "utf8")) as DeploymentArtifact[];
  }

  private activeIn(records: DeploymentArtifact[]): DeploymentArtifact | null {
    for (let i = records.length - 1; i >= 0; i--) {
      const r = records[i]!;
      if (ACTIVE_STATUSES.has(r.deployment.status) && !r.deployment.supersededBy) return r;
    }
    return null;
  }

  active(assetId: string): DeploymentArtifact | null {
    return this.activeIn(this.list(assetId));
  }

  findByBuildId(assetId: string, buildId: string): DeploymentArtifact | null {
    return this.list(assetId).find((r) => r.buildId === buildId) ?? null;
  }

  /**
   * Append a deployment record. Marks the previously-active deployment as
   * superseded by this one so the audit trail never depends on mutable "latest"
   * pointers — supersession is explicit and recorded.
   */
  record(artifact: DeploymentArtifact): DeploymentArtifact {
    const records = this.list(artifact.assetId);
    // Find the prior-active record WITHIN this same array so the supersede
    // mutation is persisted when we write it back.
    const prior = this.activeIn(records);
    if (prior && prior.buildId !== artifact.buildId && ACTIVE_STATUSES.has(artifact.deployment.status)) {
      prior.deployment.supersededBy = artifact.buildId;
    }
    records.push(artifact);
    const f = this.file(artifact.assetId);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, JSON.stringify(records, null, 2) + "\n");
    return artifact;
  }
}
