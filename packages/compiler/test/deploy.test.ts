import { describe, it, expect } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile, fixture } from "./helpers.js";
import { runQa } from "../src/qa/qa.js";
import { buildDeploymentArtifact, hashDirectory, validateArtifact } from "../src/deploy/artifact.js";
import { runQualityGates } from "../src/quality/gates.js";
import { FileDeploymentHistory } from "../src/deploy/history.js";
import { serveLocal } from "../src/deploy/local-serve.js";
import { structuralSignature } from "../src/quality/signature.js";

function tmp(): string {
  return mkdtempSync(join(tmpdir(), "rrde-"));
}

/** A minimal, quality-gate-compliant static site in a temp dir. */
function writeGoodSite(dir: string) {
  const head = (title: string, desc: string, canon: string) =>
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
    `<title>${title}</title><meta name="description" content="${desc}">` +
    `<meta name="robots" content="index,follow"><link rel="canonical" href="${canon}">` +
    `<meta property="og:title" content="${title}"><link rel="stylesheet" href="/_astro/s.css">` +
    `<script type="application/ld+json">{"@type":"WebSite"}</script></head>`;
  const body = `<body><h1>Hi</h1><a href="/about">About</a></body></html>`;
  const DESC = "A sufficiently long meta description that comfortably sits within the fifty to one sixty character SEO window.";
  writeFileSync(join(dir, "index.html"), head("Home Title That Is Fine", DESC, "https://x.test") + body);
  writeFileSync(join(dir, "about.html"), head("About Title Here Ok", DESC, "https://x.test/about") + body);
  writeFileSync(join(dir, "404.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="w"><title>Not found here</title><meta name="robots" content="noindex,follow"></head><body><h1>404</h1></body></html>`);
  mkdirSync(join(dir, "_astro"), { recursive: true });
  writeFileSync(join(dir, "_astro", "s.css"), "body{color:#000}");
  writeFileSync(join(dir, "sitemap-index.xml"), "<x/>");
  writeFileSync(join(dir, "robots.txt"), "User-agent: *\nAllow: /\nSitemap: https://x.test/sitemap-index.xml");
}

describe("Content hashing (immutability)", () => {
  it("is deterministic and detects change", () => {
    const a = tmp(); writeFileSync(join(a, "f.txt"), "hello");
    const b = tmp(); writeFileSync(join(b, "f.txt"), "hello");
    const c = tmp(); writeFileSync(join(c, "f.txt"), "hello!!");
    expect(hashDirectory(a).hash).toBe(hashDirectory(b).hash);
    expect(hashDirectory(a).hash).not.toBe(hashDirectory(c).hash);
    rmSync(a, { recursive: true }); rmSync(b, { recursive: true }); rmSync(c, { recursive: true });
  });
});

describe("DeploymentArtifact.v1", () => {
  const { asset, bp, model } = compile();
  const qa = runQa(model);
  const dir = tmp();
  writeGoodSite(dir);

  it("builds a schema-valid artifact traceable to its inputs", () => {
    const art = buildDeploymentArtifact({ asset, bp, model, distDir: dir, fixture: "f.json", mode: "preview", qa, builtAt: "2026-08-11T00:00:00Z" });
    expect(art.artifactVersion).toBe("1.0");
    expect(art.assetId).toBe(asset.identity.assetId);
    expect(art.versions.playbookId).toBe(bp.playbookId);
    expect(art.versions.nicheProfileHash).toMatch(/^[0-9a-f]{64}$/);
    expect(art.provenance.researchRunId).toBe(asset.provenance.researchRunId);
    expect(art.build.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(validateArtifact(art).valid).toBe(true);
  });

  it("produces a content-addressed buildId (same content ⇒ same id)", () => {
    const mk = () => buildDeploymentArtifact({ asset, bp, model, distDir: dir, fixture: "f.json", mode: "preview", qa, builtAt: "2026-08-11T00:00:00Z" }).buildId;
    expect(mk()).toBe(mk());
  });

  it("NEVER contains secrets (no token-like fields)", () => {
    const art = buildDeploymentArtifact({ asset, bp, model, distDir: dir, fixture: "f.json", mode: "preview", qa, builtAt: "2026-08-11T00:00:00Z" });
    expect(JSON.stringify(art)).not.toMatch(/CLOUDFLARE_API_TOKEN|api[_-]?token|secret|bearer/i);
  });
});

describe("Quality gates", () => {
  const { model } = compile();
  it("passes a compliant static site", () => {
    const dir = tmp(); writeGoodSite(dir);
    expect(runQualityGates(dir, model).ok).toBe(true);
    rmSync(dir, { recursive: true });
  });
  it("fails performance when client JS is present", () => {
    const dir = tmp(); writeGoodSite(dir);
    mkdirSync(join(dir, "_astro"), { recursive: true });
    writeFileSync(join(dir, "_astro", "app.js"), "console.log(1)");
    const r = runQualityGates(dir, model);
    expect(r.scores.performance).toBeLessThan(100);
    rmSync(dir, { recursive: true });
  });
  it("fails SEO when an indexable page lacks a canonical", () => {
    const dir = tmp(); writeGoodSite(dir);
    writeFileSync(join(dir, "index.html"), "<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content=w><title>No canonical here ok</title><meta name=description content='" + "x".repeat(60) + "'><meta name=robots content='index'></head><body><h1>h</h1></body></html>");
    expect(runQualityGates(dir, model).scores.seo).toBeLessThan(95);
    rmSync(dir, { recursive: true });
  });
});

describe("Deployment history + supersede", () => {
  it("tracks active, supersession, and rollback lineage", () => {
    const root = tmp();
    const h = new FileDeploymentHistory(root);
    const { asset, bp, model } = compile();
    const qa = runQa(model);
    const d = tmp(); writeGoodSite(d);
    const mk = (mode: "preview") => buildDeploymentArtifact({ asset, bp, model, distDir: d, fixture: "f.json", mode, qa, builtAt: "2026-08-11T00:00:00Z" });

    const A = mk("preview");
    A.buildId = "asset-aaaa"; A.deployment.status = "deployed";
    h.record(structuredClone(A));
    const B = mk("preview");
    B.buildId = "asset-bbbb"; B.deployment.status = "deployed";
    h.record(structuredClone(B));

    expect(h.active(asset.identity.assetId)!.buildId).toBe("asset-bbbb");
    expect(h.findByBuildId(asset.identity.assetId, "asset-aaaa")!.deployment.supersededBy).toBe("asset-bbbb");

    // rollback record → A active again, references B
    const RB = structuredClone(A);
    RB.deployment.status = "rolled-back";
    RB.deployment.rolledBackFrom = "asset-bbbb";
    h.record(RB);
    const active = h.active(asset.identity.assetId)!;
    expect(active.buildId).toBe("asset-aaaa");
    expect(active.deployment.status).toBe("rolled-back");
    expect(active.deployment.rolledBackFrom).toBe("asset-bbbb");
    rmSync(root, { recursive: true });
  });
});

describe("Local serve mirrors Workers Static Assets file handling", () => {
  it("serves clean URLs (200) and a 404 page for unknown paths", async () => {
    const dir = tmp(); writeGoodSite(dir);
    const server = await serveLocal(dir);
    try {
      expect((await fetch(server.baseUrl + "/")).status).toBe(200);
      expect((await fetch(server.baseUrl + "/about")).status).toBe(200);
      const nf = await fetch(server.baseUrl + "/nope");
      expect(nf.status).toBe(404);
    } finally {
      await server.close();
      rmSync(dir, { recursive: true });
    }
  });
});

describe("Structural signature", () => {
  it("is deterministic for the same model", () => {
    const a = structuralSignature(compile().model);
    const b = structuralSignature(compile().model);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
