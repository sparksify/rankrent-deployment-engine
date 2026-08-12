import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import type { ApprovedAsset } from "../contract/types.js";
import type { Blueprint } from "../types/blueprint.js";
import type { SiteModel } from "../types/site-model.js";
import type { QaReport } from "../qa/qa.js";
import { hashNicheProfile } from "../niche/registry.js";
import { DEPLOY_ARTIFACT_VERSION, ENGINE_VERSION } from "../version.js";
import { slugify } from "../util/text.js";

const ARTIFACT_SCHEMA_PATH = fileURLToPath(
  new URL("../../../../contracts/deployment-artifact.v1.schema.json", import.meta.url),
);

export type DeploymentStatus =
  | "built"
  | "deployed"
  | "skipped-no-credentials"
  | "blocked"
  | "failed"
  | "superseded"
  | "rolled-back";

export interface DeploymentArtifact {
  artifactVersion: "1.0";
  assetId: string;
  codename?: string;
  buildId: string;
  builtAt: string;
  versions: {
    compiler: string;
    blueprint: string;
    siteModel: string;
    playbookId: string;
    playbookVersion: string;
    nicheProfileId: string;
    nicheProfileHash: string;
  };
  provenance: {
    researchRunId: string;
    scoringRunId: string | null;
    evidenceBundleId: string | null;
    approvedAt: string;
    approvedBy: string | null;
  };
  source: { commit: string; commitDirty: boolean; fixture: string };
  build: {
    contentHash: string;
    outputDir: string;
    pageCount: number;
    fileCount: number;
    bytes: number;
    mode: "preview" | "production";
  };
  qa: { ok: boolean; errors: number; warnings: number; checks: number };
  quality?: Record<string, unknown> | null;
  deployment: {
    environment: "local" | "preview" | "production";
    target: string;
    status: DeploymentStatus;
    deployedVersionId: string | null;
    url: string | null;
    mainUrl: string | null;
    active: boolean | null;
    smoke: Record<string, unknown> | null;
    supersededBy: string | null;
    rolledBackFrom: string | null;
  };
}

/** Deterministic sha256 over the sorted static output (relative path + bytes). */
export function hashDirectory(dir: string): { hash: string; fileCount: number; bytes: number } {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else files.push(p);
    }
  };
  walk(dir);
  files.sort();
  const h = createHash("sha256");
  let bytes = 0;
  for (const f of files) {
    const rel = relative(dir, f).split(sep).join("/");
    const data = readFileSync(f);
    bytes += data.length;
    h.update(rel);
    h.update("\0");
    h.update(data);
    h.update("\0");
  }
  return { hash: h.digest("hex"), fileCount: files.length, bytes };
}

function gitInfo(): { commit: string; dirty: boolean } {
  const rev = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" });
  const status = spawnSync("git", ["status", "--porcelain"], { encoding: "utf8" });
  return {
    commit: (rev.stdout ?? "").trim() || "unknown",
    dirty: Boolean((status.stdout ?? "").trim()),
  };
}

let validator: ReturnType<Ajv2020["compile"]> | null = null;
function getValidator() {
  if (validator) return validator;
  const schema = JSON.parse(readFileSync(ARTIFACT_SCHEMA_PATH, "utf8"));
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  validator = ajv.compile(schema);
  return validator;
}

export function validateArtifact(artifact: unknown): { valid: boolean; errors: string[] } {
  const v = getValidator();
  const valid = v(artifact) as boolean;
  return {
    valid,
    errors: (v.errors ?? []).map((e) => `${e.instancePath || "(root)"} ${e.message ?? ""}`.trim()),
  };
}

export interface BuildArtifactParams {
  asset: ApprovedAsset;
  bp: Blueprint;
  model: SiteModel;
  distDir: string;
  fixture: string;
  mode: "preview" | "production";
  qa: QaReport;
  builtAt: string;
}

/** Produce (and validate) an immutable DeploymentArtifact for a built site. */
export function buildDeploymentArtifact(p: BuildArtifactParams): DeploymentArtifact {
  const { hash, fileCount, bytes } = hashDirectory(p.distDir);
  const git = gitInfo();
  const buildId = `${p.asset.identity.codename ?? slugify(p.asset.identity.assetId)}-${hash.slice(0, 12)}`;

  const artifact: DeploymentArtifact = {
    artifactVersion: DEPLOY_ARTIFACT_VERSION as "1.0",
    assetId: p.asset.identity.assetId,
    codename: p.asset.identity.codename,
    buildId,
    builtAt: p.builtAt,
    versions: {
      compiler: ENGINE_VERSION,
      blueprint: p.bp.blueprintVersion,
      siteModel: p.model.siteModelVersion,
      playbookId: p.bp.playbookId,
      playbookVersion: p.bp.playbookVersion,
      nicheProfileId: `niche:${slugify(p.bp.business.niche)}`,
      nicheProfileHash: hashNicheProfile(p.bp.business.niche),
    },
    provenance: {
      researchRunId: p.asset.provenance.researchRunId,
      scoringRunId: p.asset.provenance.scoringRunId ?? null,
      evidenceBundleId: p.asset.provenance.evidenceBundleId ?? null,
      approvedAt: p.asset.provenance.approvedAt,
      approvedBy: p.asset.provenance.approvedBy ?? null,
    },
    source: { commit: git.commit, commitDirty: git.dirty, fixture: p.fixture },
    build: {
      contentHash: hash,
      outputDir: p.distDir,
      pageCount: p.model.pages.length,
      fileCount,
      bytes,
      mode: p.mode,
    },
    qa: { ok: p.qa.ok, errors: p.qa.summary.errors, warnings: p.qa.summary.warnings, checks: p.qa.summary.checks },
    quality: null,
    deployment: {
      environment: "local",
      target: "unset",
      status: "built",
      deployedVersionId: null,
      url: null,
      mainUrl: null,
      active: null,
      smoke: null,
      supersededBy: null,
      rolledBackFrom: null,
    },
  };

  const { valid, errors } = validateArtifact(artifact);
  if (!valid) throw new Error(`DeploymentArtifact.v1 validation failed:\n  - ${errors.join("\n  - ")}`);
  return artifact;
}
