import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import type { DeployAdapter, DeployOutcome, DeployRequest, Environment } from "./adapter.js";

/** Pinned Workers compatibility date (kept constant for reproducible config). */
const COMPAT_DATE = "2026-08-11";

/**
 * Cloudflare Workers Static Assets adapter.
 *
 * Current guidance (verified against Cloudflare + Astro docs, 2026-08): a purely
 * static Astro site (`output: "static"`) needs NO `@astrojs/cloudflare` adapter
 * and NO `main` worker script. Cloudflare serves the built `dist/` directly via
 * Workers Static Assets, configured by a generated wrangler.jsonc:
 *   { name, compatibility_date, assets: { directory, not_found_handling } }
 *
 * Preview: `wrangler versions upload` → a non-production preview workers.dev URL
 *          + a version id (used for rollback). Never touches production.
 * Production: `wrangler deploy` — HARD-GUARDED (explicit env + flag required).
 * Rollback: `wrangler rollback <version-id>`.
 *
 * All Cloudflare specifics live here, behind the DeployAdapter interface.
 */
export class CloudflareStaticAssetsAdapter implements DeployAdapter {
  readonly name = "cloudflare-workers-static-assets";

  supports(env: Environment): boolean {
    return env === "preview" || env === "production";
  }

  private authChecked = false;
  private authed = false;

  /**
   * True if Cloudflare is authenticated by EITHER method:
   *  - CLOUDFLARE_API_TOKEN in the environment (CI / token flow), or
   *  - a prior `wrangler login` (OAuth) whose creds `wrangler whoami` can read.
   * The raw token is never read into our code or artifacts — we only detect it.
   */
  private hasCredentials(): boolean {
    if (process.env.CLOUDFLARE_API_TOKEN) return true;
    if (this.authChecked) return this.authed;
    const who = spawnSync("npx", ["--no-install", "wrangler", "whoami"], { encoding: "utf8", env: process.env, timeout: 30_000 });
    const out = `${who.stdout ?? ""}${who.stderr ?? ""}`;
    this.authed = who.status === 0 && /account|logged in|associated with the email/i.test(out);
    this.authChecked = true;
    return this.authed;
  }

  async prepare(req: DeployRequest): Promise<string[]> {
    const config = {
      $schema: "node_modules/wrangler/config-schema.json",
      name: req.workerName,
      compatibility_date: COMPAT_DATE,
      // Static-assets-only: no `main`. Serve the immutable build dir itself.
      assets: { directory: ".", not_found_handling: "404-page" },
      // Preview infrastructure ONLY: workers.dev subdomain, and DELIBERATELY no
      // `routes`/`route`/custom domain — a preview deploy can never attach a
      // customer-facing production domain.
      workers_dev: true,
      observability: { enabled: true },
    };
    const path = join(req.buildDir, "wrangler.jsonc");
    writeFileSync(path, JSON.stringify(config, null, 2) + "\n");
    return [`wrote ${path}`, `worker: ${req.workerName}`, `compatibility_date: ${COMPAT_DATE}`];
  }

  /** Does this Worker already exist on the account? (drives first-deploy vs versions upload) */
  private workerExists(req: DeployRequest): boolean {
    const p = spawnSync("npx", ["--no-install", "wrangler", "deployments", "list"], { cwd: req.buildDir, encoding: "utf8", env: process.env, timeout: 60_000 });
    const out = `${p.stdout ?? ""}${p.stderr ?? ""}`;
    if (p.status !== 0) return false; // not found / no deployments ⇒ treat as new
    return !/not found|does not exist|no deployments|couldn't find|create it/i.test(out);
  }

  async deploy(req: DeployRequest): Promise<DeployOutcome> {
    const steps = await this.prepare(req);

    // Production is never inferred: it requires an explicit environment AND an
    // explicit opt-in env var AND credentials. A mistaken command cannot publish.
    if (req.environment === "production" && process.env.RRDE_ALLOW_PRODUCTION !== "1") {
      return { status: "blocked", versionId: null, url: null, steps: [...steps, "production blocked: set RRDE_ALLOW_PRODUCTION=1 to allow (Phase 2 keeps production disabled)"] };
    }

    if (req.dryRun) {
      return { status: "built", versionId: null, url: null, steps: [...steps, "DRY RUN: would deploy (no network action)"] };
    }
    if (!this.hasCredentials()) {
      return { status: "skipped-no-credentials", versionId: null, url: null, steps: [...steps, "Cloudflare not authenticated — skipping cloud push (safe no-op). Run `wrangler login` or set CLOUDFLARE_API_TOKEN."] };
    }

    // Production uses `wrangler deploy` (guarded above). Preview: a brand-new
    // Worker cannot be created by `versions upload`, so FIRST creation uses
    // `wrangler deploy` on its workers.dev preview Worker (no custom domain);
    // once it exists, subsequent versions use `versions upload` (versioned
    // preview URL, NOT promoted to live traffic).
    const exists = req.environment === "production" ? true : this.workerExists(req);
    const firstCreate = !exists;
    const cmd = req.environment === "production" || firstCreate ? ["deploy"] : ["versions", "upload"];
    steps.push(
      firstCreate
        ? "preview Worker does not exist — creating on workers.dev via `wrangler deploy` (no custom domain)"
        : `Worker exists — \`wrangler ${cmd.join(" ")}\``,
    );

    const proc = spawnSync("npx", ["--no-install", "wrangler", ...cmd], { cwd: req.buildDir, encoding: "utf8", env: process.env, timeout: 180_000 });
    const out = `${proc.stdout ?? ""}\n${proc.stderr ?? ""}`;
    if (proc.status !== 0) {
      return { status: "failed", versionId: null, url: null, steps, error: out.trim().slice(0, 2000) };
    }
    const url = this.parsePreviewUrl(out);
    // `wrangler deploy` ⇒ this version is the ACTIVE deployment (workers.dev main
    // URL). `versions upload` ⇒ a version with its own preview URL, NOT active.
    const active = cmd[0] === "deploy";
    return {
      status: "deployed",
      versionId: this.parseVersionId(out),
      url,
      mainUrl: active ? url : this.deriveMainUrl(url, req.workerName),
      active,
      steps: [...steps, out.trim().slice(0, 1200)],
    };
  }

  /** Main (active) workers.dev URL from a versioned preview URL + worker name. */
  private deriveMainUrl(versionedUrl: string | null, workerName: string): string | null {
    if (!versionedUrl) return null;
    try {
      const parts = new URL(versionedUrl).host.split("."); // [<prefix>-<worker>, <sub>, workers, dev]
      return `https://${workerName}.${parts.slice(1).join(".")}`;
    } catch {
      return null;
    }
  }

  /** Promote an uploaded version to the ACTIVE deployment (100% traffic). */
  async promoteVersion(req: DeployRequest, versionId: string): Promise<DeployOutcome> {
    await this.prepare(req);
    const proc = spawnSync("npx", ["--no-install", "wrangler", "versions", "deploy", `${versionId}@100`, "--yes"], { cwd: req.buildDir, encoding: "utf8", env: process.env, timeout: 120_000 });
    const out = `${proc.stdout ?? ""}\n${proc.stderr ?? ""}`;
    if (proc.status !== 0) return { status: "failed", versionId, url: null, active: false, steps: [`wrangler versions deploy ${versionId}@100`], error: out.trim().slice(0, 2000) };
    return { status: "deployed", versionId, url: this.parsePreviewUrl(out), active: true, steps: [`promoted version ${versionId} to active`, out.trim().slice(0, 800)] };
  }

  async rollback(req: DeployRequest, versionId: string): Promise<DeployOutcome> {
    const steps = await this.prepare(req);
    if (req.dryRun) return { status: "built", versionId, url: null, steps: [...steps, `DRY RUN: would run \`wrangler rollback ${versionId}\``] };
    if (!this.hasCredentials()) return { status: "skipped-no-credentials", versionId, url: null, steps: [...steps, "CLOUDFLARE_API_TOKEN not set — cannot roll back in cloud (safe no-op)."] };
    const proc = spawnSync("npx", ["--no-install", "wrangler", "rollback", versionId, "--message", "rrde rollback", "--yes"], { cwd: req.buildDir, encoding: "utf8", env: process.env, timeout: 120_000 });
    const out = `${proc.stdout ?? ""}\n${proc.stderr ?? ""}`;
    if (proc.status !== 0) return { status: "failed", versionId, url: null, steps, error: out.trim().slice(0, 2000) };
    // A rollback creates a NEW active deployment from the selected version.
    return { status: "rolled-back", versionId, url: this.parsePreviewUrl(out), active: true, steps: [...steps, out.trim().slice(0, 1000)] };
  }

  private parseVersionId(out: string): string | null {
    const m = out.match(/Version ID:\s*([0-9a-f-]{8,})/i) ?? out.match(/\b([0-9a-f]{8}-[0-9a-f-]{27,})\b/i);
    return m?.[1] ?? null;
  }
  private parsePreviewUrl(out: string): string | null {
    const m = out.match(/https?:\/\/[^\s]+workers\.dev[^\s]*/);
    return m?.[0] ?? null;
  }
}
