import { describe, it, expect } from "vitest";
import { validateApprovedAsset } from "../src/contract/validate.js";
import { fixture, compile } from "./helpers.js";

describe("ApprovedAsset.v1 contract", () => {
  it("accepts the benchmark fixture", () => {
    const { valid, errors } = validateApprovedAsset(fixture());
    expect(errors).toEqual([]);
    expect(valid).toBe(true);
  });

  it("rejects a missing required field (primaryService)", () => {
    const bad = fixture() as any;
    delete bad.primaryService;
    const { valid } = validateApprovedAsset(bad);
    expect(valid).toBe(false);
  });

  it("rejects the wrong contractVersion", () => {
    const bad = { ...fixture(), contractVersion: "2.0" } as any;
    const { valid } = validateApprovedAsset(bad);
    expect(valid).toBe(false);
  });

  it("rejects unknown top-level properties (additionalProperties:false)", () => {
    const bad = { ...fixture(), deploymentTarget: "cloudflare" } as any;
    const { valid } = validateApprovedAsset(bad);
    expect(valid).toBe(false);
  });

  it("accepts and applies research-supplied content (overrides niche profile)", () => {
    const asset = {
      ...fixture(),
      content: {
        brandName: "Pikes Peak Concrete Leveling",
        heroHeadline: "Lift Your Slab, Not Your Budget",
        heroHeadlineAccent: "Not Your Budget",
        reassurance: [
          { title: "Free Estimates", sub: "No obligation" },
          { title: "Local Crews", sub: "Serving {area}" },
        ],
        faqs: [{ q: "Custom question?", a: "Custom answer." }],
      },
    };
    const { valid } = validateApprovedAsset(asset);
    expect(valid).toBe(true);

    const { model } = compile(asset as any);
    const home = model.pages.find((p) => p.type === "homepage")!;
    const hero = home.blocks.find((b) => b.component === "hero")!;
    expect((hero.props as any).heading).toBe("Lift Your Slab, Not Your Budget");
    expect((hero.props as any).accentWord).toBe("Not Your Budget");
    const reassurance = home.blocks.find((b) => b.component === "reassurance")!;
    expect((reassurance.props as any).items).toHaveLength(2);
    expect(model.site.name).toBe("Pikes Peak Concrete Leveling");
  });
});
