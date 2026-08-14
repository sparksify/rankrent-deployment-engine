#!/usr/bin/env node
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { loadApprovedAsset } from "./contract/validate.js";
import { generateBlueprint } from "./blueprint/generate.js";
import type { InternalLinkStrategy } from "./types/blueprint.js";
import { buildSiteModel } from "./model/build.js";
import { runQa } from "./qa/qa.js";
import type { SiteModel } from "./types/site-model.js";
import { deploySite, rollbackSite } from "./deploy/pipeline.js";
import { runQualityGates } from "./quality/gates.js";
import { FileDeploymentHistory } from "./deploy/history.js";
import type { Environment } from "./deploy/adapter.js";
import { resolveDesignSystem } from "./design/registry.js";
import { runMediaEngine } from "./media/engine.js";
import { slugify, titleCase } from "./util/text.js";
import type { ApprovedAsset } from "./contract/types.js";
import type { CallTrackingAdapter } from "./calltracking/adapter.js";
import type { TrackingMode } from "./calltracking/types.js";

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

async function cmdDeploy(flags: Flags, defaultEnv: Environment): Promise<void> {
  const fixture = resolveFixture((flags._ as string[])[1]);
  // Environment: default per command; production requires explicit --production.
  const environment: Environment = flags.production ? "production" : (flags.target as Environment) ?? defaultEnv;

  // Post-build token resolution (tracking phone / lead gateway).
  const tokens: Record<string, string> = {};
  if (flags.tracking) tokens["{{TRACKING_PHONE}}"] = flags.tracking as string;
  else if (flags["resolve-tracking"]) {
    try {
      const asset = loadApprovedAsset(fixture);
      const { getActiveCallTracking } = await import("./store/supabase.js");
      const ct = await getActiveCallTracking(asset.identity.assetId);
      if (ct?.tracking_number) tokens["{{TRACKING_PHONE}}"] = ct.tracking_number;
      else console.warn(`no active call_tracking for ${asset.identity.assetId} — leaving placeholder inert`);
    } catch (err) {
      console.warn(`tracking resolution skipped: ${(err as Error).message}`);
    }
  }
  if (flags["lead-gateway"]) tokens["{{LEAD_GATEWAY_ENDPOINT}}"] = flags["lead-gateway"] as string;

  const report = await deploySite({
    fixture,
    environment,
    playbookId: flags.playbook as string | undefined,
    linkStrategy: flags.strategy as InternalLinkStrategy | undefined,
    origin: flags.origin as string | undefined,
    strictQuality: Boolean(flags["strict-quality"]),
    tokens: Object.keys(tokens).length ? tokens : undefined,
    now: new Date().toISOString(),
  });
  console.log(`\n=== deploy (${environment}) ===`);
  report.messages.forEach((m) => console.log(m.startsWith("  ") ? m : `• ${m}`));
  if (report.artifact) {
    const a = report.artifact;
    console.log(`\nartifact: ${a.buildId}`);
    console.log(`  status:  ${a.deployment.status} @ ${a.deployment.target}`);
    console.log(`  version: ${a.deployment.deployedVersionId ?? "(n/a)"}`);
    if (a.deployment.url) console.log(`  url:     ${a.deployment.url}`);
    console.log(`  content: ${a.build.contentHash.slice(0, 16)}… (${a.build.pageCount} pages)`);
  }
  if (report.smoke) {
    console.log(`\nsmoke ${report.smoke.ok ? "PASS" : "FAIL"} (${report.smoke.passed}/${report.smoke.passed + report.smoke.failed}):`);
    for (const c of report.smoke.checks) console.log(`  ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`);
  }
  console.log(report.ok ? "\n✓ deploy-preview complete" : `\n✗ halted at: ${report.stage}`);
  process.exit(report.ok ? 0 : 1);
}

async function cmdMedia(flags: Flags): Promise<void> {
  const asset = loadApprovedAsset(resolveFixture((flags._ as string[])[1]));
  const bp = generateBlueprint(asset, { playbookId: flags.playbook as string | undefined });
  const design = resolveDesignSystem(bp.business.niche);
  const nicheSlug = slugify(bp.business.niche);
  const publicMediaDir = join(SITE_DIR, "public", "media", nicheSlug);
  const useAi = Boolean(flags.ai);

  // Playwright: rasterizer (SVG→JPEG) and fit (AI JPEG→exact slot dims). Injected
  // so the engine core stays browser-free & unit-testable.
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ channel: "chrome" });
  const rasterize = async (svg: string, w: number, h: number, out: string) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.setContent(`<!doctype html><html><body style="margin:0">${svg}</body></html>`);
    await page.waitForTimeout(80);
    await page.screenshot({ path: out, type: "jpeg", quality: 86 });
    await ctx.close();
  };
  const fit = async (src: string, slot: { width: number; height: number }, out: string) => {
    const page = await browser.newPage();
    const b64 = readFileSync(src).toString("base64");
    // Browser-side canvas crop+scale. The compiler package is browser-free, so the
    // page function runs in the browser via an untyped evaluate + globalThis access.
    const data = await (page.evaluate as any)(
      async (arg: { b64: string; w: number; h: number }) => {
        const g = globalThis as any;
        const img = new g.Image();
        img.src = "data:image/jpeg;base64," + arg.b64;
        await img.decode();
        const c = g.document.createElement("canvas");
        c.width = arg.w; c.height = arg.h;
        const ctx = c.getContext("2d");
        const scale = Math.max(arg.w / img.naturalWidth, arg.h / img.naturalHeight);
        const sw = img.naturalWidth * scale, sh = img.naturalHeight * scale;
        ctx.drawImage(img, (arg.w - sw) / 2, (arg.h - sh) / 2, sw, sh);
        return c.toDataURL("image/jpeg", 0.86);
      },
      { b64, w: slot.width * 2, h: slot.height * 2 }
    );
    writeFileSync(out, Buffer.from(String(data).split(",")[1]!, "base64"));
    await page.close();
  };

  let generator: any;
  if (useAi) {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      console.error("`rrde media --ai` requires OPENROUTER_API_KEY in the environment.");
      await browser.close();
      process.exit(2);
    }
    const { AiImageGenerator } = await import("./media/ai-generator.js");
    generator = new AiImageGenerator(apiKey) as any;
  }

  console.log(`=== Media Engine: ${bp.business.niche} (design ${design.id}, generator ${useAi ? "ai-gemini" : "svg-diorama"}) ===`);
  try {
    const report = await runMediaEngine({
      bp,
      design,
      publicMediaDir,
      publicPrefix: `/media/${nicheSlug}`,
      candidatesDir: join(BUILD_OUT, "media-candidates", nicheSlug),
      manifestPath: join(REPO_ROOT, "media", `${slugify(asset.identity.assetId)}.json`),
      rasterize,
      fit: useAi ? fit : undefined,
      generator,
      variants: flags.variants ? Number(flags.variants) : 2,
    });
    console.log(`plan: ${report.plan.slots.length} slots · generated ${report.candidateCount} candidates`);
    for (const s of report.selections) {
      console.log(`  ${s.qa.ok ? "✓" : "✗"} ${s.slotKey} → ${s.src} [v${s.variant}, ${s.provenance}]`);
      for (const c of s.qa.checks.filter((c) => !c.ok)) console.log(`      ✗ ${c.name}: ${c.detail}`);
    }
    console.log(`manifest → ${report.manifestPath}`);
    console.log(`cost:   $${report.totalCost.toFixed(3)} (${report.candidateCount} images)`);
    console.log(report.ok ? "✓ media engine complete" : "✗ some slots failed QA");
    process.exitCode = report.ok ? 0 : 1;
  } finally {
    await browser.close();
  }
}

/** Reconcile calls from the provider (guaranteed ingestion, complements webhooks). */
async function cmdReconcileCalls(flags: Flags): Promise<void> {
  const assetId = (flags._ as string[])[1];
  if (!assetId) {
    console.error("Usage: rrde reconcile-calls <assetId> [--since ISO] [--dry-run]");
    process.exit(2);
  }
  const dryRun = Boolean(flags["dry-run"]);
  const since = new Date((flags.since as string) ?? (Date.now() - 24 * 3600_000));

  const { CallRailAdapter, SimulatedCallRailAdapter } = await import("./calltracking/callrail.js");
  const { normalizeCall } = await import("./calltracking/normalize.js");
  let adapter: CallTrackingAdapter;
  if (dryRun) {
    adapter = new SimulatedCallRailAdapter([
      { providerCallId: "SIM-CALL-1", callerName: "Jane Doe", callerNumber: "+12145550199", answered: true, durationSeconds: 180, recordingAvailable: true, occurredAt: new Date().toISOString() },
      { providerCallId: "SIM-CALL-2", callerName: "John Smith", callerNumber: "+12145550200", answered: false, occurredAt: new Date().toISOString() },
    ]);
  } else {
    const apiKey = process.env.CALLRAIL_API_KEY, accountId = process.env.CALLRAIL_ACCOUNT_ID;
    if (!apiKey || !accountId) {
      console.error("Live reconciliation requires CALLRAIL_API_KEY + CALLRAIL_ACCOUNT_ID (or use --dry-run).");
      process.exit(2);
    }
    adapter = new CallRailAdapter(apiKey, accountId);
  }

  const { recordLead, recordLeadEvents } = await import("./store/supabase.js");
  const calls = await adapter.listCalls(since);
  let created = 0, skipped = 0;
  for (const call of calls) {
    const { lead, events } = normalizeCall(call);
    if (dryRun) {
      created++;
      console.log(`  [dry-run] ${lead.callerName ?? lead.callerNumber} ${lead.answered ? "answered" : "missed"} (${lead.durationSeconds ?? 0}s) → ${events.map((e) => e.event).join(", ")}`);
      continue;
    }
    const r = await recordLead(assetId, lead);
    if (r.created) { await recordLeadEvents(r.id, events); created++; }
    else skipped++;
  }
  console.log(`✓ reconciled ${calls.length} calls since ${since.toISOString()} (${created} new, ${skipped} existing)`);
}

/** Write a deployment record back to Supabase + advance the asset status. */
async function cmdRecordDeployment(flags: Flags): Promise<void> {  const args = flags._ as string[];
  const assetId = args[1];
  const buildId = args[2];
  const status = (args[3] ?? "built") as "built" | "deployed" | "rolled_back" | "failed";
  if (!assetId || !buildId) {
    console.error("Usage: rrde record-deployment <assetId> <buildId> [built|deployed|failed|rolled_back]");
    process.exit(2);
  }
  const { recordDeployment, setAssetStatus } = await import("./store/supabase.js");
  await recordDeployment({ asset_id: assetId, build_id: buildId, environment: "preview", status });
  const next = status === "deployed" ? "deployed" : status === "failed" ? "failed" : "built";
  await setAssetStatus(assetId, next);
  console.log(`✓ recorded deployment ${buildId} for ${assetId} (status → ${next})`);
}

async function cmdPull(flags: Flags): Promise<void> {
  const assetId = (flags._ as string[])[1];
  const { getApprovedAsset, listApprovedAssets, setAssetStatus } = await import("./store/supabase.js");
  const row = assetId ? await getApprovedAsset(assetId) : (await listApprovedAssets("approved"))[0];
  if (!row) {
    console.error(assetId ? `No approved asset "${assetId}" in Supabase` : "No 'approved' assets in Supabase");
    process.exit(1);
  }
  const out = join(REPO_ROOT, "fixtures", `${slugify(row.asset_id)}.approved-asset.json`);
  writeJson(out, row.asset);
  await setAssetStatus(row.asset_id, "building");
  console.log(`✓ Pulled approved asset "${row.asset_id}" → ${out}`);
  console.log(`  Next: rrde pipeline -- ${out}`);
}

/** Provision call tracking for an asset (create company/tracker/number, route, webhooks). */
async function cmdProvisionCallrail(flags: Flags): Promise<void> {
  const arg = (flags._ as string[])[1];
  if (!arg) {
    console.error("Usage: rrde provision-callrail <assetId | fixture> [--destination +1…] [--mode asset_tracking|visitor_attribution] [--dry-run]");
    process.exit(2);
  }

  const { getApprovedAsset, recordCallTracking } = await import("./store/supabase.js");
  const base = process.env.INIT_CWD ?? process.cwd();
  const filePath = [resolve(base, arg), resolve(process.cwd(), arg), resolve(REPO_ROOT, arg)].find((p) => existsSync(p));
  let asset: ApprovedAsset;
  if (filePath) {
    asset = loadApprovedAsset(filePath);
  } else {
    const row = await getApprovedAsset(arg);
    if (!row) { console.error(`No approved asset "${arg}" in Supabase`); process.exit(1); }
    asset = row.asset;
  }

  const assetId = asset.identity.assetId;
  const mode = (flags.mode as TrackingMode) ?? "asset_tracking";
  const destination =
    (flags.destination as string) ?? process.env.CALLTRACKING_DESTINATION ?? "+15555550142"; // test destination until a renter is signed
  const dryRun = Boolean(flags["dry-run"]);

  const { CallRailAdapter, SimulatedCallRailAdapter } = await import("./calltracking/callrail.js");
  let adapter: CallTrackingAdapter;
  if (dryRun) {
    adapter = new SimulatedCallRailAdapter();
  } else {
    const apiKey = process.env.CALLRAIL_API_KEY;
    const accountId = process.env.CALLRAIL_ACCOUNT_ID;
    if (!apiKey || !accountId) {
      console.error("Live provisioning requires CALLRAIL_API_KEY + CALLRAIL_ACCOUNT_ID (or use --dry-run).");
      process.exit(2);
    }
    adapter = new CallRailAdapter(apiKey, accountId);
  }

  const bp = generateBlueprint(asset);
  const provision = await adapter.provision({
    assetId,
    assetName: asset.content?.brandName ?? bp.brand.siteName,
    serviceArea: bp.business.serviceAreaLabel,
    destinationNumber: destination,
    mode,
    webhookUrl: process.env.CALLRAIL_WEBHOOK_URL,
  });

  if (!dryRun) await recordCallTracking(assetId, provision);

  console.log(`✓ ${dryRun ? "[dry-run] " : ""}tracking provisioned for ${assetId}`);
  console.log(`  number:   ${provision.trackingNumber}`);
  console.log(`  routes →  ${provision.destinationNumber} (${provision.mode})`);
  console.log(`  tracker:  ${provision.trackerId} · company: ${provision.companyId} · webhooks: ${provision.webhookIds.length}`);
}

async function cmdBrand(flags: Flags): Promise<void> {  const asset = loadApprovedAsset(resolveFixture((flags._ as string[])[1]));
  const bp = generateBlueprint(asset);
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    console.error("`rrde brand` requires OPENROUTER_API_KEY in the environment.");
    process.exit(2);
  }
  const nicheSlug = slugify(bp.business.niche);
  const brandDir = join(SITE_DIR, "public", "brand", nicheSlug);
  const manifestPath = join(REPO_ROOT, "media", `${slugify(asset.identity.assetId)}.json`);
  const { generateBrandLogo } = await import("./media/ai-generator.js");

  mkdirSync(brandDir, { recursive: true });
  console.log(`=== Brand logo: ${bp.brand.siteName} ===`);
  const logo = asset.content?.logo ?? {};
  const primary = titleCase(logo.primary ?? bp.business.primaryService);
  const secondary = logo.secondary ?? bp.business.city;

  // Style-reference seed logos (committed brand-seeds) drive the lockup's look.
  const seedDir = join(REPO_ROOT, "brand-seeds");
  const refs = (existsSync(seedDir) ? readdirSync(seedDir) : [])
    .filter((f) => /\.(jpe?g|png)$/i.test(f))
    .sort()
    .map((f) => {
      const p = join(seedDir, f);
      const mime = f.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
      return `data:${mime};base64,${readFileSync(p).toString("base64")}`;
    });

  let logoCost = 0;
  for (const variant of ["light", "dark"] as const) {
    const { buffer, cost } = await generateBrandLogo(apiKey, { primary, secondary }, variant, bp.business.niche, refs);
    const file = join(brandDir, `logo-${variant}.jpg`);
    writeFileSync(file, buffer);
    logoCost += cost;
    console.log(`  ✓ logo-${variant}.jpg`);
  }

  // Attach the logos to the committed media manifest so the compiler consumes them.
  const manifest = existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, "utf8"))
    : { assetId: asset.identity.assetId, slots: {} };
  manifest.slots = manifest.slots ?? {};
  const mk = (variant: string) => ({
    src: `/brand/${nicheSlug}/logo-${variant}.jpg`,
    alt: `${bp.brand.siteName} logo`,
    provenance: "ai_generated",
    kind: "logo",
    depictsRealWork: false,
  });
  manifest.slots.logoLight = mk("light");
  manifest.slots.logoDark = mk("dark");
  manifest.logoCostUsd = Number(logoCost.toFixed(4));
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`manifest → ${manifestPath}`);
  console.log(`cost:    $${logoCost.toFixed(3)} (logo)`);
}

async function cmdRollback(flags: Flags): Promise<void> {
  const args = flags._ as string[];
  const assetId = args[1];
  const target = args[2];
  if (!assetId || !target) {
    console.error("Usage: rrde rollback <assetId> <buildId>");
    process.exit(2);
  }
  const report = await rollbackSite(assetId, target, new Date().toISOString());
  report.messages.forEach((m) => console.log(m.startsWith("  ") ? m : `• ${m}`));
  if (report.smoke) {
    console.log(`\nsmoke ${report.smoke.ok ? "PASS" : "FAIL"} (${report.smoke.passed}/${report.smoke.passed + report.smoke.failed})`);
    for (const c of report.smoke.checks) console.log(`  ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`);
  }
  console.log(report.ok ? "\n✓ rollback complete" : `\n✗ rollback failed at: ${report.stage}`);
  process.exit(report.ok ? 0 : 1);
}

function cmdHistory(flags: Flags): void {
  const assetId = (flags._ as string[])[1];
  const history = new FileDeploymentHistory();
  if (!assetId) {
    console.error("Usage: rrde history <assetId>");
    process.exit(2);
  }
  const records = history.list(assetId);
  const activeId = history.active(assetId)?.buildId;
  console.log(`Deployment history for ${assetId} (${records.length} records):\n`);
  for (const r of records) {
    const flag = r.buildId === activeId && !r.deployment.supersededBy ? " ← ACTIVE" : "";
    console.log(`  ${r.builtAt}  ${r.buildId}  [${r.deployment.environment}/${r.deployment.status}]${flag}`);
    console.log(`      playbook ${r.versions.playbookId}@${r.versions.playbookVersion} · compiler ${r.versions.compiler} · commit ${r.source.commit.slice(0, 8)}`);
    console.log(`      smoke ${r.deployment.smoke ? ((r.deployment.smoke as any).ok ? "pass" : "FAIL") : "n/a"}` +
      (r.deployment.supersededBy ? ` · superseded-by ${r.deployment.supersededBy}` : "") +
      (r.deployment.rolledBackFrom ? ` · rolled-back-from ${r.deployment.rolledBackFrom}` : ""));
  }
}

function cmdQuality(flags: Flags): void {
  const model = loadModel(flags);
  const dir = (flags.dir as string) ?? DIST;
  const q = runQualityGates(dir, model);
  console.log(`\nQuality gates (${dir}):`);
  for (const cat of Object.keys(q.thresholds) as Array<keyof typeof q.thresholds>) {
    const ok = q.scores[cat] >= q.thresholds[cat];
    console.log(`  ${ok ? "✓" : "✗"} ${cat}: ${q.scores[cat]} (min ${q.thresholds[cat]})`);
  }
  for (const c of q.checks.filter((c) => !c.ok)) console.log(`    ✗ ${c.id}: ${c.detail}`);
  console.log(q.ok ? "✓ quality gates passed" : `✗ below threshold: ${q.categoriesBelowThreshold.join(", ")}`);
  process.exit(q.ok ? 0 : 1);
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
    case "pipeline":
      return cmdPipeline(flags);
    case "deploy-preview":
      return cmdDeploy(flags, "preview");
    case "deploy-local":
      return cmdDeploy(flags, "local");
    case "deploy":
      return cmdDeploy(flags, (flags.target as Environment) ?? "local");
    case "media":
      return cmdMedia(flags);
    case "brand":
      return cmdBrand(flags);
    case "pull":
      return cmdPull(flags);
    case "record-deployment":
      return cmdRecordDeployment(flags);
    case "provision-callrail":
      return cmdProvisionCallrail(flags);
    case "reconcile-calls":
      return cmdReconcileCalls(flags);
    case "rollback":
      return cmdRollback(flags);
    case "history":
      return cmdHistory(flags);
    case "quality":
      return cmdQuality(flags);
    default:
      console.log(
        [
          "RankRent Deployment Engine (rrde)",
          "",
          "Generation:",
          "  rrde blueprint <fixture> [--strategy s] [--out path]",
          "  rrde compile   <fixture> [--origin https://…] [--playbook id]",
          "  rrde qa        [--model path]",
          "  rrde build",
          "",
          "Deployment (Phase 2):",
          "  rrde deploy-preview <fixture> [--target local|preview] [--playbook id] [--strict-quality]",
          "      local  = real HTTP smoke via local Workers-assets emulation (no creds)",
          "      preview= Cloudflare workers.dev (requires CLOUDFLARE_API_TOKEN)",
          "  rrde rollback <assetId> <buildId>   roll a preview back to a known-good build",
          "  rrde history  <assetId>             inspect deployment history",
          "  rrde quality  [--dir dist]          run objective quality gates",
          "",
          "Production deploy is intentionally disabled in Phase 2 (guarded).",
        ].join("\n"),
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
