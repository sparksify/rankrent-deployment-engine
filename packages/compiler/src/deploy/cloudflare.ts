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

  private hasCredentials(): boolean {
    return Boolean(process.env.CLOUDFLARE_API_TOKEN);
  }

  async prepare(req: DeployRequest): Promise<string[]> {
    const config = {
      $schema: "node_modules/wrangler/config-schema.json",
      name: req.workerName,
      compatibility_date: COMPAT_DATE,
      // Static-assets-only: no `main`. Serve the immutable build dir itself.
      assets: { directory: ".", not_found_handling: "404-page" },
      observability: { enabled: true },
    };
    const path = join(req.buildDir, "wrangler.jsonc");
    writeFileSync(path, JSON.stringify(config, null, 2) + "\n");
    return [`wrote ${path}`, `worker: ${req.workerName}`, `compatibility_date: ${COMPAT_DATE}`];
  }

  async deploy(req: DeployRequest): Promise<DeployOutcome> {
    const steps = await this.prepare(req);

    // Production is never inferred: it requires an explicit environment AND an
    // explicit opt-in env var AND credentials. A mistaken command cannot publish.
    if (req.environment === "production") {
      if (process.env.RRDE_ALLOW_PRODUCTION !== "1") {
        return { status: "blocked", versionId: null, url: null, steps: [...steps, "production blocked: set RRDE_ALLOW_PRODUCTION=1 to allow (Phase 2 keeps production disabled)"] };
      }
    }

    const cmd = req.environment === "production" ? ["deploy"] : ["versions", "upload"];

    if (req.dryRun) {
      return { status: "built", versionId: null, url: null, steps: [...steps, `DRY RUN: would run \`wrangler ${cmd.join(" ")}\` in ${req.buildDir}`] };
    }
    if (!this.hasCredentials()) {
      return { status: "skipped-no-credentials", versionId: null, url: null, steps: [...steps, "CLOUDFLARE_API_TOKEN not set — skipping cloud push (safe no-op). Set it and re-run to publish."] };
    }

    steps.push(`running: wrangler ${cmd.join(" ")}`);
    const proc = spawnSync("npx", ["--no-install", "wrangler", ...cmd], { cwd: req.buildDir, encoding: "utf8", env: process.env });
    const out = `${proc.stdout ?? ""}\n${proc.stderr ?? ""}`;
    if (proc.status !== 0) {
      return { status: "failed", versionId: null, url: null, steps, error: out.trim().slice(0, 2000) };
    }
    return {
      status: "deployed",
      versionId: this.parseVersionId(out),
      url: this.parsePreviewUrl(out),
      steps: [...steps, out.trim().slice(0, 1000)],
    };
  }

  async rollback(req: DeployRequest, versionId: string): Promise<DeployOutcome> {
    const steps = await this.prepare(req);
    if (req.dryRun) return { status: "built", versionId, url: null, steps: [...steps, `DRY RUN: would run \`wrangler rollback ${versionId}\``] };
    if (!this.hasCredentials()) return { status: "skipped-no-credentials", versionId, url: null, steps: [...steps, "CLOUDFLARE_API_TOKEN not set — cannot roll back in cloud (safe no-op)."] };
    const proc = spawnSync("npx", ["--no-install", "wrangler", "rollback", versionId, "--message", "rrde rollback"], { cwd: req.buildDir, encoding: "utf8", env: process.env });
    const out = `${proc.stdout ?? ""}\n${proc.stderr ?? ""}`;
    if (proc.status !== 0) return { status: "failed", versionId, url: null, steps, error: out.trim().slice(0, 2000) };
    return { status: "rolled-back", versionId, url: this.parsePreviewUrl(out), steps: [...steps, out.trim().slice(0, 1000)] };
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
