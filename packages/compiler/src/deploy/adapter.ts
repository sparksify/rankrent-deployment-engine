import type { DeploymentStatus } from "./artifact.js";

/**
 * Deployment adapter boundary. The Site Compiler and the deploy pipeline depend
 * ONLY on this interface — never on a specific host. Cloudflare Workers Static
 * Assets is the Phase 2 implementation; a future large-scale mechanism (e.g.
 * Workers for Platforms) can implement the same interface without any change to
 * the compiler. Hosting is an operational concern, not a compiler concern.
 */

export type Environment = "local" | "preview" | "production";

export interface DeployRequest {
  /** Immutable build directory to publish (contains its own wrangler.jsonc). */
  buildDir: string;
  /** Stable worker/site name derived from the asset. */
  workerName: string;
  environment: Environment;
  /** When true, do not perform any network action — report intent only. */
  dryRun: boolean;
}

export interface DeployOutcome {
  status: DeploymentStatus;
  /** Host version/deployment id needed for rollback (or buildId for local). */
  versionId: string | null;
  /** URL that serves THIS result (versioned preview URL, or the active URL). */
  url: string | null;
  /** Stable active URL of the Worker (workers.dev), independent of version. */
  mainUrl?: string | null;
  /**
   * Whether this result is the ACTIVE deployment (serving the Worker's main
   * workers.dev URL) vs. only an uploaded version (its own preview URL, not
   * promoted to live traffic). `wrangler versions upload` ⇒ false.
   */
  active?: boolean;
  steps: string[];
  error?: string;
}

export interface DeployAdapter {
  readonly name: string;
  supports(environment: Environment): boolean;
  /** Write any host-specific config into the build dir. */
  prepare(req: DeployRequest): Promise<string[]>;
  deploy(req: DeployRequest): Promise<DeployOutcome>;
  /** Roll the active deployment back to a previously published version. */
  rollback(req: DeployRequest, versionId: string): Promise<DeployOutcome>;
}

/**
 * Local emulation "adapter": the immutable build is the active local
 * deployment. No network. The pipeline serves the build dir over HTTP (via the
 * real Workers runtime `wrangler dev`, or the local static server) to run smoke
 * tests. The versionId is the buildId — content-addressed and immutable.
 */
export class LocalEmulationAdapter implements DeployAdapter {
  readonly name = "local-emulation";
  supports(env: Environment): boolean {
    return env === "local";
  }
  async prepare(): Promise<string[]> {
    return ["local emulation: immutable build is the active local version"];
  }
  async deploy(req: DeployRequest): Promise<DeployOutcome> {
    return {
      status: "deployed",
      versionId: req.buildDir.split("/").pop() ?? "local",
      url: null,
      steps: [`local emulation active for ${req.buildDir}`],
    };
  }
  async rollback(req: DeployRequest, versionId: string): Promise<DeployOutcome> {
    return {
      status: "rolled-back",
      versionId,
      url: null,
      steps: [`local emulation rolled back to version ${versionId}`],
    };
  }
}
