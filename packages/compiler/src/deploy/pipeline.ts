import { cpSync, mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { loadApprovedAsset } from "../contract/validate.js";
import { generateBlueprint } from "../blueprint/generate.js";
import { buildSiteModel } from "../model/build.js";
import { runQa } from "../qa/qa.js";
import { runQualityGates } from "../quality/gates.js";
import { buildDeploymentArtifact, type DeploymentArtifact } from "./artifact.js";
import { serveLocal } from "./local-serve.js";
import { runSmoke, waitForReady, type SmokeResult } from "./smoke.js";
import { FileDeploymentHistory } from "./history.js";
import { LocalEmulationAdapter, type DeployAdapter, type Environment } from "./adapter.js";
import { CloudflareStaticAssetsAdapter } from "./cloudflare.js";
import { resolveTokens } from "./tokens.js";
import { slugify } from "../util/text.js";
import type { InternalLinkStrategy } from "../types/blueprint.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(__dirname, "../../../..");
const SITE_DIR = join(REPO_ROOT, "apps", "site");
const SITE_DATA = join(SITE_DIR, "src", "data", "site-model.json");
const DIST = join(SITE_DIR, "dist");
const BUILDS_DIR = join(REPO_ROOT, "builds");

export interface DeployOptions {
  fixture: string;
  environment: Environment; // local | preview | production
  playbookId?: string;
  linkStrategy?: InternalLinkStrategy;
  origin?: string;
  mode?: "preview" | "production";
  /** Block the run if quality gates fall below threshold. */
  strictQuality?: boolean;
  /** Post-build token substitutions (e.g. {{TRACKING_PHONE}} → CallRail number). */
  tokens?: Record<string, string>;
  now: string; // ISO timestamp injected by caller (keeps core testable)
}

export interface DeployReport {
  ok: boolean;
  stage: string;
  artifact?: DeploymentArtifact;
  smoke?: SmokeResult;
  messages: string[];
}

function adapterFor(env: Environment): DeployAdapter {
  return env === "local" ? new LocalEmulationAdapter() : new CloudflareStaticAssetsAdapter();
}

function workerName(assetId: string): string {
  return `rrde-${slugify(assetId)}`.slice(0, 54);
}

function astroBuild(): boolean {
  const p = spawnSync("npm", ["run", "build", "--workspace", "@rrde/site"], { cwd: REPO_ROOT, stdio: "ignore" });
  return p.status === 0;
}

/**
 * One-command preview deployment pipeline. Steps: validate → blueprint →
 * compile → QA (blocking) → build → immutable artifact (+ hash) → quality gates
 * → deploy via adapter → smoke (blocking) → record. Production is never reached
 * here unless explicitly requested AND guarded downstream.
 */
export async function deploySite(opts: DeployOptions): Promise<DeployReport> {
  const messages: string[] = [];
  const mode = opts.mode ?? (opts.environment === "production" ? "production" : "preview");

  // 1. validate input
  const asset = loadApprovedAsset(opts.fixture);
  messages.push(`validated asset ${asset.identity.assetId}`);

  // 2-3. blueprint + model
  const bp = generateBlueprint(asset, { playbookId: opts.playbookId, linkStrategy: opts.linkStrategy });
  const model = buildSiteModel(asset, bp, { origin: opts.origin, deployMode: mode });
  mkdirSync(dirname(SITE_DATA), { recursive: true });
  writeFileSync(SITE_DATA, JSON.stringify(model, null, 2) + "\n");
  messages.push(`compiled ${model.pages.length} pages · playbook ${bp.playbookId} · mode ${mode}`);

  // 4-5. QA (release-blocking)
  const qa = runQa(model);
  if (!qa.ok) {
    return { ok: false, stage: "qa", messages: [...messages, `QA failed: ${qa.summary.errors} errors — release blocked`] };
  }
  messages.push(`QA passed (${qa.summary.checks} checks)`);

  // 6. build
  if (!astroBuild()) return { ok: false, stage: "build", messages: [...messages, "astro build failed"] };

  // 6.5 post-build token resolution (tracking phone / lead gateway)
  if (opts.tokens) {
    const tokenReport = resolveTokens(DIST, opts.tokens);
    messages.push(
      `tokens: ${tokenReport.filesChanged}/${tokenReport.filesScanned} files updated` +
        (tokenReport.remainingPlaceholders.length ? ` — UNRESOLVED: ${tokenReport.remainingPlaceholders.join(", ")}` : "")
    );
  }

  // 7. immutable artifact + build dir (content-addressed)
  let artifact = buildDeploymentArtifact({ asset, bp, model, distDir: DIST, fixture: opts.fixture, mode, qa, builtAt: opts.now });
  const buildDir = join(BUILDS_DIR, artifact.buildId);
  rmSync(buildDir, { recursive: true, force: true });
  mkdirSync(buildDir, { recursive: true });
  cpSync(DIST, buildDir, { recursive: true });
  artifact.build.outputDir = buildDir;
  messages.push(`immutable build ${artifact.buildId} (${artifact.build.fileCount} files, ${artifact.build.bytes} bytes)`);

  // 8. quality gates
  const quality = runQualityGates(buildDir, model);
  artifact.quality = { scores: quality.scores, thresholds: quality.thresholds, ok: quality.ok, below: quality.categoriesBelowThreshold };
  messages.push(`quality: a11y ${quality.scores.accessibility} · perf ${quality.scores.performance} · seo ${quality.scores.seo} · bp ${quality.scores.bestPractices}${quality.ok ? "" : ` — BELOW: ${quality.categoriesBelowThreshold.join(", ")}`}`);
  if (opts.strictQuality && !quality.ok) {
    artifact.deployment = { ...artifact.deployment, environment: opts.environment, target: adapterFor(opts.environment).name, status: "blocked" };
    return { ok: false, stage: "quality", artifact, messages: [...messages, "quality gates below threshold — release blocked (--strict-quality)"] };
  }

  // 9. deploy via adapter
  const adapter = adapterFor(opts.environment);
  const req = { buildDir, workerName: workerName(asset.identity.assetId), environment: opts.environment, dryRun: false };
  const outcome = await adapter.deploy(req);
  messages.push(`deploy [${adapter.name}/${opts.environment}]: ${outcome.status}`);
  outcome.steps.forEach((s) => messages.push(`  · ${s}`));

  // 10-11. smoke against served URL, then finalize deployment record
  let smoke: SmokeResult | undefined;
  let smokeUrl = outcome.url;
  if (outcome.status === "deployed") {
    if (opts.environment === "local") {
      const server = await serveLocal(buildDir);
      smokeUrl = server.baseUrl;
      try {
        smoke = await runSmoke(server.baseUrl, model);
      } finally {
        await server.close();
      }
    } else if (outcome.url) {
      const ready = await waitForReady(outcome.url);
      if (!ready) messages.push(`warning: ${outcome.url} did not reach HTTP 200 within readiness budget — smoking anyway`);
      // Retry the full smoke a few times: a freshly-deployed Worker's deep
      // pages can propagate a little after the homepage is live.
      for (let attempt = 1; attempt <= 4; attempt++) {
        try {
          smoke = await runSmoke(outcome.url, model);
        } catch (err) {
          messages.push(`smoke threw: ${(err as Error).message}`);
          break;
        }
        if (smoke.ok || attempt === 4) break;
        await new Promise((res) => setTimeout(res, 6000));
      }
    }
    if (smoke) messages.push(`smoke: ${smoke.passed}/${smoke.passed + smoke.failed} checks passed${smoke.ok ? "" : " — FAILED"}`);
  }

  artifact.deployment = {
    environment: opts.environment,
    target: adapter.name,
    status: smoke && !smoke.ok ? "failed" : outcome.status,
    deployedVersionId: outcome.versionId,
    url: opts.environment === "local" ? null : outcome.url ?? null,
    mainUrl: opts.environment === "local" ? null : outcome.mainUrl ?? null,
    active: opts.environment === "local" ? true : outcome.active ?? null,
    smoke: smoke ? { ok: smoke.ok, passed: smoke.passed, failed: smoke.failed, checks: smoke.checks } : null,
    supersededBy: null,
    rolledBackFrom: null,
  };
  if (outcome.active === false && outcome.mainUrl) messages.push(`note: uploaded version (preview URL) is NOT the active deployment — ${outcome.mainUrl} still serves the previous active version`);

  // 12. persist artifact next to the build + record history
  writeFileSync(join(buildDir, "deployment-artifact.json"), JSON.stringify(artifact, null, 2) + "\n");
  new FileDeploymentHistory().record(artifact);

  const released = outcome.status === "deployed" && (!smoke || smoke.ok);
  return { ok: released, stage: "done", artifact, smoke, messages };
}

/**
 * Roll a preview deployment back to a previously known-good build. For local
 * emulation this re-activates the immutable build A (re-served + re-smoked) and
 * records a new "rolled-back" deployment; for cloud it invokes wrangler rollback.
 */
export async function rollbackSite(assetId: string, targetBuildId: string, now: string): Promise<DeployReport> {
  const messages: string[] = [];
  const history = new FileDeploymentHistory();
  const target = history.findByBuildId(assetId, targetBuildId);
  if (!target) return { ok: false, stage: "lookup", messages: [`no deployment ${targetBuildId} found for ${assetId}`] };
  const active = history.active(assetId);
  const buildDir = target.build.outputDir;
  if (!existsSync(buildDir)) return { ok: false, stage: "lookup", messages: [`immutable build dir missing: ${buildDir}`] };
  messages.push(`rolling back ${assetId}: ${active?.buildId ?? "(none)"} → ${targetBuildId}`);

  const env = target.deployment.environment;
  const adapter = adapterFor(env);
  const req = { buildDir, workerName: workerName(assetId), environment: env, dryRun: false };
  const outcome = await adapter.rollback(req, target.deployment.deployedVersionId ?? target.buildId);
  outcome.steps.forEach((s) => messages.push(`  · ${s}`));

  // Re-verify the restored version over real HTTP.
  let smoke: SmokeResult | undefined;
  if (env === "local") {
    const server = await serveLocal(buildDir);
    try {
      smoke = await smokeCore(server.baseUrl);
    } finally {
      await server.close();
    }
  } else if (target.deployment.mainUrl) {
    // Cloud: the active (main) workers.dev URL now serves the rolled-back version.
    smoke = await smokeCore(target.deployment.mainUrl);
  }
  if (smoke) messages.push(`post-rollback smoke: ${smoke.passed}/${smoke.passed + smoke.failed} passed${smoke.ok ? "" : " — FAILED"}`);

  const record: DeploymentArtifact = {
    ...target,
    builtAt: now,
    deployment: {
      ...target.deployment,
      status: smoke && !smoke.ok ? "failed" : "rolled-back",
      smoke: smoke ? { ok: smoke.ok, passed: smoke.passed, failed: smoke.failed, checks: smoke.checks } : target.deployment.smoke,
      supersededBy: null,
      rolledBackFrom: active?.buildId ?? null,
    },
  };
  history.record(record);
  return { ok: !smoke || smoke.ok, stage: "done", artifact: record, smoke, messages };
}

/** Lightweight core smoke (endpoints only) — used for rollback re-verification. */
async function smokeCore(baseUrl: string): Promise<SmokeResult> {
  const base = baseUrl.replace(/\/$/, "");
  const checks = [] as SmokeResult["checks"];
  const probe = async (name: string, path: string, wantCt?: string) => {
    const res = await fetch(base + path, { redirect: "manual" });
    const ct = res.headers.get("content-type") ?? "";
    checks.push({ name, ok: res.status === 200 && (!wantCt || ct.includes(wantCt)), detail: `${res.status} ${path}` });
  };
  await probe("homepage", "/");
  await probe("sitemap", "/sitemap-index.xml", "xml");
  await probe("robots", "/robots.txt");
  const notFound = await fetch(base + "/definitely-not-real", { redirect: "manual" });
  checks.push({ name: "404 handling", ok: notFound.status === 404, detail: `${notFound.status} /definitely-not-real` });
  const failed = checks.filter((c) => !c.ok).length;
  return { ok: failed === 0, passed: checks.length - failed, failed, checks };
}
