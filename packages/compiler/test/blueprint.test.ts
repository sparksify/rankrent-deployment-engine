import { describe, it, expect } from "vitest";
import { generateBlueprint } from "../src/blueprint/generate.js";
import { fixture } from "./helpers.js";

describe("Blueprint generation", () => {
  it("is deterministic (same asset -> identical blueprint)", () => {
    const a = generateBlueprint(fixture());
    const b = generateBlueprint(fixture());
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
  });

  it("produces the expected page-type coverage", () => {
    const bp = generateBlueprint(fixture());
    const types = new Set(bp.pages.map((p) => p.type));
    for (const t of ["homepage", "service", "subservice", "location", "faq", "about", "contact", "guide"]) {
      expect(types.has(t as any)).toBe(true);
    }
  });

  it("has no dangling link-graph edges", () => {
    const bp = generateBlueprint(fixture());
    const ids = new Set(bp.pages.map((p) => p.id));
    for (const e of bp.linkGraph) {
      expect(ids.has(e.from)).toBe(true);
      expect(ids.has(e.to)).toBe(true);
    }
  });

  it("changes the link graph when the strategy changes", () => {
    const svc = generateBlueprint(fixture(), { linkStrategy: "service-push" });
    const geo = generateBlueprint(fixture(), { linkStrategy: "geo-push" });
    expect(JSON.stringify(svc.linkGraph)).not.toEqual(JSON.stringify(geo.linkGraph));
  });

  it("nests subservices under their parent service slug", () => {
    const bp = generateBlueprint(fixture());
    const subs = bp.services.filter((s) => s.kind === "subservice");
    expect(subs.length).toBeGreaterThan(0);
    for (const s of subs) {
      const parent = bp.services.find((p) => p.id === s.parentId);
      expect(parent).toBeTruthy();
      expect(s.slug.startsWith(parent!.slug + "/")).toBe(true);
    }
  });

  it("scales guide count with the build-tier hint", () => {
    const asset = fixture();
    const minimal = generateBlueprint({ ...asset, portfolio: { ...asset.portfolio, buildTierHint: "minimal" } });
    const standard = generateBlueprint({ ...asset, portfolio: { ...asset.portfolio, buildTierHint: "standard" } });
    const guides = (bp: ReturnType<typeof generateBlueprint>) => bp.pages.filter((p) => p.type === "guide").length;
    expect(guides(minimal)).toBe(0);
    expect(guides(standard)).toBeGreaterThan(0);
  });
});
