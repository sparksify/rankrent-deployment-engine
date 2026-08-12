import { describe, it, expect } from "vitest";
import { compile, fixture, stripingFixture } from "./helpers.js";
import { runQa } from "../src/qa/qa.js";
import { resolveNicheProfile } from "../src/niche/registry.js";
import type { SiteModel } from "../src/types/site-model.js";

const CONCRETE_TERMS = /\b(concrete|slab|mudjack\w*|freeze-thaw|sunken|polyurethane|driveway|garage)\b/i;
const STRIPING_TERMS = /\b(parking lot|striping|re-?stripe\w*|stall|sealcoat\w*|pavement)\b/i;

function modelText(model: SiteModel): string {
  return JSON.stringify(model.pages);
}
function typeCounts(model: SiteModel): Record<string, number> {
  const c: Record<string, number> = {};
  for (const p of model.pages) c[p.type] = (c[p.type] ?? 0) + 1;
  return c;
}

describe("Second niche: Parking Lot Striping × Charlotte", () => {
  const { model } = compile(stripingFixture());

  it("compiles a striping-appropriate service hierarchy (no concrete concepts)", () => {
    const serviceSlugs = model.pages
      .filter((p) => p.type === "service" || p.type === "subservice")
      .map((p) => p.slug);
    expect(serviceSlugs).toContain("/services/parking-lot-striping");
    expect(serviceSlugs).toContain("/services/ada-stall-striping");
    expect(serviceSlugs).toContain("/services/pavement-markings");
    expect(serviceSlugs).toContain("/services/parking-lot-sealcoating");
    // subservices nested under the primary service
    expect(serviceSlugs).toContain("/services/parking-lot-striping/fire-lane-striping");
    // and NO concrete service slugs
    expect(serviceSlugs.some((s) => /concrete|slab|mudjack|driveway|garage/.test(s))).toBe(false);
  });

  it("generates Charlotte + sensible nearby service-area pages", () => {
    const locSlugs = model.pages.filter((p) => p.type === "location").map((p) => p.slug).sort();
    expect(locSlugs).toEqual(
      [
        "/service-areas/charlotte",
        "/service-areas/concord",
        "/service-areas/gastonia",
        "/service-areas/matthews",
        "/service-areas/huntersville",
      ].sort(),
    );
  });

  it("leaks NO concrete-leveling vocabulary anywhere (copy, meta, schema)", () => {
    const blob = JSON.stringify(model);
    expect(CONCRETE_TERMS.test(blob)).toBe(false);
  });

  it("reflects the new niche in titles, copy and schema", () => {
    const blob = JSON.stringify(model);
    expect(STRIPING_TERMS.test(blob)).toBe(true);
    const home = model.pages.find((p) => p.type === "homepage")!;
    expect(home.seo.title.toLowerCase()).toContain("parking lot striping");
  });

  it("selects the striping hero motif (distinct art)", () => {
    expect(model.site.heroMotif).toBe("striping");
  });

  it("keeps conversion tokens as deploy-controlled placeholders", () => {
    expect(model.site.phoneToken).toBe("{{TRACKING_PHONE}}");
    expect(model.site.leadGatewayToken).toBe("{{LEAD_GATEWAY_ENDPOINT}}");
  });

  it("introduces no fabricated ratings/claims and passes QA", () => {
    const report = runQa(model);
    expect(report.findings.filter((f) => f.severity === "error")).toEqual([]);
    expect((model.provenance as any).hasTrustEvidence).toBe(false);
    for (const p of model.pages)
      for (const node of p.jsonLd) {
        expect("aggregateRating" in node).toBe(false);
        expect("review" in node).toBe(false);
      }
  });

  it("has unique SEO titles and descriptions", () => {
    const titles = model.pages.map((p) => p.seo.title);
    const descs = model.pages.map((p) => p.seo.description);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descs).size).toBe(descs.length);
  });

  it("has a stable structural fingerprint", () => {
    expect(typeCounts(model)).toEqual({
      homepage: 1,
      service: 4, // primary + 2 siblings + 1 adjacent
      subservice: 2,
      location: 5, // Charlotte + 4 nearby
      about: 1,
      contact: 1,
      faq: 1,
      guide: 3,
    });
  });
});

describe("Genericness: the two niches differ, and unknown niches still work", () => {
  it("produces distinct art + structure across niches", () => {
    const concrete = compile(fixture()).model;
    const striping = compile(stripingFixture()).model;
    expect(concrete.site.heroMotif).not.toBe(striping.site.heroMotif);
    expect(concrete.pages.length).not.toBe(striping.pages.length);
    expect(CONCRETE_TERMS.test(modelText(striping))).toBe(false);
    expect(STRIPING_TERMS.test(modelText(concrete))).toBe(false);
  });

  it("falls back to a credible generic profile for a niche with no profile file", () => {
    const p = resolveNicheProfile("Aardvark Wrangling");
    expect(p.id.startsWith("default:")).toBe(true);
    expect(p.heroMotif).toBe("generic");
    expect(p.process.length).toBeGreaterThan(0);
    expect(p.faqs.length).toBeGreaterThan(0);
  });

  it("compiles + passes QA for an unseen niche using the generic default", () => {
    const asset = {
      ...fixture(),
      identity: { assetId: "asset_TEST_GUTTER_CLEANING", codename: "gutter-cleaning-test" },
      targetMarket: { ...fixture().targetMarket, niche: "Gutter Cleaning" },
      primaryService: { name: "Gutter Cleaning", supportingServices: [] },
      // Neutral keyword/guide seeds so nothing references the concrete fixture.
      primaryKeyword: { phrase: "gutter cleaning service", intent: "commercial", supportingKeywords: [] },
    };
    const { model } = compile(asset as any);
    expect(model.site.heroMotif).toBe("generic");
    expect(runQa(model).ok).toBe(true);
    // no leakage from either bespoke niche
    const blob = JSON.stringify(model);
    expect(CONCRETE_TERMS.test(blob)).toBe(false);
    expect(STRIPING_TERMS.test(blob)).toBe(false);
  });
});
