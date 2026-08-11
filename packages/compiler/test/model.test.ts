import { describe, it, expect } from "vitest";
import { compile } from "./helpers.js";

describe("Site Model compilation", () => {
  const { model } = compile();

  it("emits unique SEO titles and descriptions", () => {
    const titles = model.pages.map((p) => p.seo.title);
    const descs = model.pages.map((p) => p.seo.description);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descs).size).toBe(descs.length);
  });

  it("builds self-referential canonicals from the origin", () => {
    for (const p of model.pages) {
      const expected = p.slug === "/" ? "https://example.test/" : `https://example.test${p.slug}`;
      expect(p.seo.canonical).toBe(expected);
    }
  });

  it("never emits aggregateRating/review without evidence", () => {
    for (const p of model.pages) {
      for (const node of p.jsonLd) {
        expect("aggregateRating" in node).toBe(false);
        expect("review" in node).toBe(false);
      }
    }
    expect((model.provenance as any).hasTrustEvidence).toBe(false);
  });

  it("keeps conversion tokens as deploy-controlled placeholders", () => {
    expect(model.site.phoneToken).toBe("{{TRACKING_PHONE}}");
    expect(model.site.leadGatewayToken).toBe("{{LEAD_GATEWAY_ENDPOINT}}");
  });

  it("gives every page a conversion element", () => {
    const conv = new Set(["hero", "ctaBanner", "leadForm", "contactInfo"]);
    for (const p of model.pages) {
      expect(p.blocks.some((b) => conv.has(b.component))).toBe(true);
    }
  });

  it("lists every indexable page in the sitemap exactly once", () => {
    const indexable = model.pages.filter((p) => p.indexable).length;
    expect(model.sitemap.length).toBe(indexable);
  });
});
