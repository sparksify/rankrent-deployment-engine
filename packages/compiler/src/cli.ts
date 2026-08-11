#!/usr/bin/env node
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { loadApprovedAsset } from "./contract/validate.js";
import { generateBlueprint } from "./blueprint/generate.js";
import type { InternalLinkStrategy } from "./types/blueprint.js";
import { buildSiteModel } from "./model/build.js";
import { runQa } from "./qa/qa.js";
import type { SiteModel } from "./types/site-model.js";
import { CloudflareStaticAssetsAdapter } from "./deploy/cloudflare.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "../../.."); // src -> compiler -> packages -> root
const SITE_DIR = join(REPO_ROOT, "apps", "site");
const SITE_DATA = join(SITE_DIR, "src", "data", "site-model.json");
const BUILD_OUT = join(REPO_ROOT, "build-output");
const DIST = join(SITE_DIR, "dist");

interface Flags {
  _: string[];
  [k: string]: string | boolean | string[];
}

function parseArgs(argv: string[]): Flags {
  const flags: Flags = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else flags[key] = true;
    } else (flags._ as string[]).push(a);
  }
  return flags;
}

function writeJson(path: string, data: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
}

function resolveFixture(arg: string | undefined): string {
  if (!arg) {
    console.error("Missing <fixture> path. e.g. fixtures/concrete-leveling-colorado-springs.approved-asset.json");
    process.exit(2);
  }
  // Resolve relative paths against the directory the user invoked the command
  // from. Under npm workspace scripts, cwd is the package dir, but npm sets
  // INIT_CWD to the original working directory (repo root). Fall back to the
  // repo root so `npm run pipeline -- fixtures/...` works from anywhere.
  const base = process.env.INIT_CWD ?? process.cwd();
  const candidates = [resolve(base, arg), resolve(process.cwd(), arg), resolve(REPO_ROOT, arg)];
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    console.error(`Fixture not found: ${arg}\nTried:\n  ${candidates.join("\n  ")}`);
    process.exit(2);
  }
  return found;
}

// --- commands ---

function cmdBlueprint(flags: Flags): void {
  const asset = loadApprovedAsset(resolveFixture((flags._ as string[])[1]));
  const bp = generateBlueprint(asset, {
    linkStrategy: flags.strategy as InternalLinkStrategy | undefined,
  });
  const out = (flags.out as string) ?? join(BUILD_OUT, "blueprint.json");
  writeJson(out, bp);
  console.log(`✓ Blueprint (${bp.pages.length} pages, strategy=${bp.internalLinkStrategy}) → ${out}`);
}

function compileModel(flags: Flags): SiteModel {
  const asset = loadApprovedAsset(resolveFixture((flags._ as string[])[1]));
  const bp = generateBlueprint(asset, {
    linkStrategy: flags.strategy as InternalLinkStrategy | undefined,
  });
  const model = buildSiteModel(asset, bp, { origin: flags.origin as string | undefined });
  writeJson(join(BUILD_OUT, "blueprint.json"), bp);
  writeJson(SITE_DATA, model);
  writeJson(join(BUILD_OUT, "site-model.json"), model);
  return model;
}

function cmdCompile(flags: Flags): void {
  const model = compileModel(flags);
  console.log(`✓ Site model (${model.pages.length} pages) → ${SITE_DATA}`);
}

function loadModel(flags: Flags): SiteModel {
  const path = (flags.model as string) ?? SITE_DATA;
  if (!existsSync(path)) {
    console.error(`No site model at ${path}. Run \`rrde compile <fixture>\` first.`);
    process.exit(2);
  }
  return JSON.parse(readFileSync(path, "utf8")) as SiteModel;
}

function reportQa(model: SiteModel): boolean {
  const report = runQa(model);
  console.log(`\nQA: ${report.summary.checks} checks · ${report.summary.errors} errors · ${report.summary.warnings} warnings`);
  for (const f of report.findings) {
    const tag = f.severity === "error" ? "✗ ERROR" : "! warn";
    console.log(`  ${tag} [${f.check}]${f.page ? ` (${f.page})` : ""}: ${f.message}`);
  }
  if (report.ok) console.log("✓ QA passed (no blocking errors)\n");
  else console.log("✗ QA failed — build release blocked\n");
  return report.ok;
}

function cmdQa(flags: Flags): void {
  const ok = reportQa(loadModel(flags));
  process.exit(ok ? 0 : 1);
}

function runAstroBuild(): boolean {
  console.log("→ astro build (static output)…");
  const proc = spawnSync("npm", ["run", "build", "--workspace", "@rrde/site"], {
    cwd: REPO_ROOT,
    stdio: "inherit",
  });
  return proc.status === 0;
}

/** Post-build checks against emitted files (complements model-level QA). */
function checkDist(): boolean {
  const checks: Array<[string, boolean]> = [
    ["dist/ exists", existsSync(DIST)],
    ["index.html emitted", existsSync(join(DIST, "index.html"))],
    ["sitemap emitted", existsSync(join(DIST, "sitemap-index.xml")) || existsSync(join(DIST, "sitemap-0.xml")) || existsSync(join(DIST, "sitemap.xml"))],
    ["robots.txt emitted", existsSync(join(DIST, "robots.txt"))],
  ];
  let ok = true;
  console.log("\nBuild-output QA:");
  for (const [label, pass] of checks) {
    console.log(`  ${pass ? "✓" : "✗"} ${label}`);
    if (!pass) ok = false;
  }
  return ok;
}

function cmdBuild(): void {
  const ok = runAstroBuild() && checkDist();
  process.exit(ok ? 0 : 1);
}

async function cmdDeploy(flags: Flags): Promise<void> {
  const model = loadModel(flags);
  const adapter = new CloudflareStaticAssetsAdapter();
  const environment = flags.production ? "production" : "preview";
  const result = await adapter.deploy({
    distDir: DIST,
    siteDir: SITE_DIR,
    model,
    environment,
    dryRun: Boolean(flags["dry-run"]) || !flags.production && !flags.live,
  });
  console.log(`\nDeploy adapter: ${adapter.name} (${result.environment})`);
  result.steps.forEach((s) => console.log(`  · ${s}`));
  if (result.url) console.log(`  → ${result.url}`);
  if (!result.ok) {
    console.error(`✗ Deploy failed: ${result.error}`);
    process.exit(1);
  }
  console.log("✓ Deploy step complete");
}

async function cmdPipeline(flags: Flags): Promise<void> {
  console.log("=== RankRent Deployment Engine — full pipeline ===\n");
  const model = compileModel(flags);
  console.log(`✓ Validated asset, generated blueprint + model (${model.pages.length} pages)`);
  const qaOk = reportQa(model);
  if (!qaOk) {
    console.error("Pipeline halted: model QA failed.");
    process.exit(1);
  }
  const buildOk = runAstroBuild() && checkDist();
  if (!buildOk) {
    console.error("Pipeline halted: build failed.");
    process.exit(1);
  }
  console.log("\n✓ Pipeline complete: fixture → blueprint → model → QA → static build");
  console.log(`  Static output: ${DIST}`);
  console.log("  Next: `rrde deploy --preview` (dry-run) or `--live` with CLOUDFLARE_API_TOKEN set.");
}

async function main(): Promise<void> {
  const flags = parseArgs(process.argv.slice(2));
  const cmd = (flags._ as string[])[0];
  switch (cmd) {
    case "blueprint":
      return cmdBlueprint(flags);
    case "compile":
      return cmdCompile(flags);
    case "qa":
      return cmdQa(flags);
    case "build":
      return cmdBuild();
    case "deploy":
      return cmdDeploy(flags);
    case "pipeline":
      return cmdPipeline(flags);
    default:
      console.log(
        [
          "RankRent Deployment Engine (rrde)",
          "",
          "Usage:",
          "  rrde blueprint <fixture> [--strategy s] [--out path]",
          "  rrde compile   <fixture> [--origin https://…] [--strategy s]",
          "  rrde qa        [--model path]",
          "  rrde build",
          "  rrde deploy    [--preview|--production] [--dry-run] [--live]",
          "  rrde pipeline  <fixture> [--origin …]",
        ].join("\n"),
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
