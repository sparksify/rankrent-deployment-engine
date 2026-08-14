import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture } from "./helpers.js";
import { generateBlueprint } from "../src/blueprint/generate.js";
import { resolveDesignSystem } from "../src/design/registry.js";
import { buildMediaPlan } from "../src/media/plan.js";
import { SvgDioramaGenerator } from "../src/media/generator.js";
import { runMediaEngine } from "../src/media/engine.js";

const bp = generateBlueprint(fixture());
const design = resolveDesignSystem(bp.business.niche);

/** A fake but structurally-valid JPEG of exact dimensions (SOF0 marker), no browser. */
function fakeJpeg(w: number, h: number): Buffer {
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, (h >> 8) & 255, h & 255, (w >> 8) & 255, w & 255, 0x03]);
  return Buffer.concat([head, Buffer.alloc(4000), Buffer.from([0xff, 0xd9])]);
}

describe("Media Plan stage", () => {
  const plan = buildMediaPlan(bp, design);
  it("derives slots from Blueprint + Design (hero, method, area, one per primary service)", () => {
    const keys = plan.slots.map((s) => s.key);
    expect(keys).toContain("hero");
    expect(keys).toContain("method");
    expect(keys).toContain("area");
    expect(keys.filter((k) => k.startsWith("service:")).length).toBe(6);
    expect(plan.designId).toBe(design.id);
  });
  it("every slot carries a brief, dimensions, provenance policy, and alt", () => {
    for (const s of plan.slots) {
      expect(s.brief.subject.length).toBeGreaterThan(0);
      expect(s.width).toBeGreaterThan(0);
      expect(s.provenancePolicy.length).toBeGreaterThan(0);
      expect(s.alt.length).toBeGreaterThan(0);
    }
  });
});

describe("Generator", () => {
  it("is deterministic (same slot + variant → same svg) and palette-driven", async () => {
    const gen = new SvgDioramaGenerator();
    const slot = buildMediaPlan(bp, design).slots[0]!;
    const a = await gen.generate(slot, design, 0);
    const b = await gen.generate(slot, design, 0);
    const c = await gen.generate(slot, design, 1);
    expect(a.svg).toBe(b.svg);
    expect(a.svg).not.toBe(c.svg);
    expect(a.svg).toContain(design.palette.accent);
  });
});

describe("Media Engine (plan → generate → rasterize → select/QA → manifest)", () => {
  it("selects a QA-passing candidate per slot and writes a valid manifest", async () => {
    const root = mkdtempSync(join(tmpdir(), "rrde-media-"));
    const rasterize = async (_svg: string, w: number, h: number, out: string) => {
      // Stub rasterizer: exact-dimension fake JPEG (no browser).
      writeFileSync(out, fakeJpeg(w * 2, h * 2)); // 2x like the real one; AR preserved
    };
    const report = await runMediaEngine({
      bp, design,
      publicMediaDir: join(root, "public"),
      publicPrefix: "/media/concrete-leveling",
      candidatesDir: join(root, "cand"),
      manifestPath: join(root, "manifest.json"),
      rasterize, variants: 2,
    });
    expect(report.ok).toBe(true);
    expect(report.candidateCount).toBe(report.plan.slots.length * 2);
    expect(report.selections.every((s) => s.qa.ok)).toBe(true);

    const manifest = JSON.parse(readFileSync(report.manifestPath, "utf8"));
    expect(manifest.slots.hero.src).toBe("/media/concrete-leveling/hero.jpg");
    expect(manifest.slots.hero.provenance).toBe("placeholder");
    expect(manifest.slots.method.provenance).toBe("generated_diagram");
    expect(manifest.slots.area.provenance).toBe("geographic_reference");
    expect(Object.keys(manifest.slots.services).length).toBe(6);
    // Integrity: no slot is ever presented as real completed work.
    const all = [manifest.slots.hero, manifest.slots.method, manifest.slots.area, ...Object.values(manifest.slots.services)];
    expect(all.every((s: any) => s.depictsRealWork === false)).toBe(true);
    expect(existsSync(join(root, "public", "hero.jpg"))).toBe(true);
    rmSync(root, { recursive: true });
  });

  it("aggregates and persists generation cost into the manifest", async () => {
    const root = mkdtempSync(join(tmpdir(), "rrde-media-cost-"));
    const rasterize = async (_svg: string, w: number, h: number, out: string) => {
      writeFileSync(out, fakeJpeg(w * 2, h * 2));
    };
    // A generator that reports a fixed cost per candidate (like the AI generator).
    const costlyGenerator = {
      name: "costly",
      async generate(slot: any, _design: any, variant: number) {
        return { slotKey: slot.key, variant, jpeg: fakeJpeg(10, 10), width: slot.width, height: slot.height, provenance: "ai_generated", cost: 0.14 };
      },
    };
    const report = await runMediaEngine({
      bp, design,
      publicMediaDir: join(root, "public"),
      publicPrefix: "/media/concrete-leveling",
      candidatesDir: join(root, "cand"),
      manifestPath: join(root, "manifest.json"),
      rasterize, variants: 1,
      generator: costlyGenerator as any,
    });
    const manifest = JSON.parse(readFileSync(report.manifestPath, "utf8"));
    expect(report.totalCost).toBeCloseTo(0.14 * report.plan.slots.length, 2);
    expect(manifest.costUsd).toBeGreaterThan(0);
    rmSync(root, { recursive: true });
  });
});
