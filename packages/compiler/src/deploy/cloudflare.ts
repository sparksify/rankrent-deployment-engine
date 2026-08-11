import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import type { DeployAdapter, DeployContext, DeployResult } from "./adapter.js";
import { slugify } from "../util/text.js";

/**
 * Cloudflare Workers Static Assets adapter.
 *
 * Astro is built as static output (no SSR adapter needed). Cloudflare serves
 * the `dist/` directory directly via Workers Static Assets, configured by a
 * generated wrangler.jsonc. Preview deploys use `wrangler versions upload`,
 * which publishes a non-production preview URL without promoting to production.
 *
 * All Cloudflare specifics live here, behind the DeployAdapter interface.
 */
export class CloudflareStaticAssetsAdapter implements DeployAdapter {
  readonly name = "cloudflare-workers-static-assets";

  private workerName(ctx: DeployContext): string {
    return `rrde-${slugify(ctx.model.site.domain.replace(/\.[a-z]+$/, ""))}`.slice(0, 54);
  }

  async prepare(ctx: DeployContext): Promise<string[]> {
    const config = {
      $schema: "node_modules/wrangler/config-schema.json",
      name: this.workerName(ctx),
      compatibility_date: "2025-01-01",
      // Static Assets: serve the built dist directory. No Worker script needed
      // for a purely static site.
      assets: {
        directory: "./dist",
        // 404s fall through to a single-page not-found; static sites use 404.html
        not_found_handling: "404-page",
      },
      observability: { enabled: true },
    };
    const configPath = join(ctx.siteDir, "wrangler.jsonc");
    writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n");
    return [`Wrote ${configPath}`, `Worker name: ${config.name}`];
  }

  async deploy(ctx: DeployContext): Promise<DeployResult> {
    const steps = await this.prepare(ctx);
    const cmd =
      ctx.environment === "preview"
        ? ["wrangler", "versions", "upload"]
        : ["wrangler", "deploy"];

    if (ctx.dryRun) {
      steps.push(`DRY RUN: would run \`${cmd.join(" ")}\` in ${ctx.siteDir}`);
      return { ok: true, environment: ctx.environment, steps };
    }

    const hasToken = Boolean(process.env.CLOUDFLARE_API_TOKEN);
    if (!hasToken) {
      steps.push("CLOUDFLARE_API_TOKEN not set — skipping live deploy (safe no-op).");
      return {
        ok: true,
        environment: ctx.environment,
        steps,
        error: undefined,
      };
    }

    steps.push(`Running: npx ${cmd.join(" ")}`);
    const proc = spawnSync("npx", cmd, { cwd: ctx.siteDir, encoding: "utf8" });
    if (proc.status !== 0) {
      return {
        ok: false,
        environment: ctx.environment,
        steps,
        error: (proc.stderr || proc.stdout || "wrangler failed").trim(),
      };
    }
    const out = proc.stdout ?? "";
    const urlMatch = out.match(/https?:\/\/[^\s]+workers\.dev[^\s]*/);
    return {
      ok: true,
      environment: ctx.environment,
      steps: [...steps, out.trim()],
      url: urlMatch?.[0],
    };
  }
}
