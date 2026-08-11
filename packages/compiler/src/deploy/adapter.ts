import type { SiteModel } from "../types/site-model.js";

/**
 * Deployment adapter boundary. The compiler is NOT permanently coupled to any
 * one host: it produces a static build and hands it to whatever adapter is
 * configured. Cloudflare is the Phase 1 implementation; others can be added
 * without touching the compiler.
 */

export interface DeployContext {
  /** Absolute path to the built static output directory (Astro dist). */
  distDir: string;
  /** Absolute path to the site app root (where host config is written). */
  siteDir: string;
  model: SiteModel;
  /** Target environment. Phase 1 supports "preview" (non-production). */
  environment: "preview" | "production";
  /** When true, do not execute network/deploy commands — just report intent. */
  dryRun: boolean;
}

export interface DeployResult {
  ok: boolean;
  environment: string;
  /** Human-readable steps taken or that would be taken. */
  steps: string[];
  /** Deployment/preview URL if one was produced. */
  url?: string;
  /** Any error message when ok === false. */
  error?: string;
}

export interface DeployAdapter {
  readonly name: string;
  /** Write host-specific config (e.g. wrangler.jsonc) into the site dir. */
  prepare(ctx: DeployContext): Promise<string[]>;
  /** Perform (or simulate) the deployment. */
  deploy(ctx: DeployContext): Promise<DeployResult>;
}
