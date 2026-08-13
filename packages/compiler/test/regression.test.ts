import { describe, it, expect } from "vitest";
import { compile } from "./helpers.js";

/**
 * Structural regression guard. This intentionally pins the SHAPE of the
 * generated benchmark site (slugs, page-type counts, link-edge totals). When
 * generator/playbook behavior changes, this test's expected values must be
 * updated in the same commit — making structural changes explicit and
 * reviewable over time, per the "regenerate benchmark & compare" requirement.
 */
describe("Benchmark structural fingerprint (concrete-leveling-cos)", () => {
  const { bp, model } = compile();

  it("has a stable page inventory", () => {
    const slugs = model.pages.map((p) => p.slug).sort();
    expect(slugs).toEqual(
      [
        "/",
        "/about",
        "/contact",
        "/faq",
        "/guides/cost-to-level-a-concrete-driveway",
        "/guides/mudjacking-vs-polyurethane",
        "/guides/why-does-concrete-sink",
        "/service-areas/colorado-springs",
        "/service-areas/falcon",
        "/service-areas/fountain",
        "/service-areas/monument",
        "/services/concrete-leveling",
        "/services/concrete-leveling/mudjacking",
        "/services/concrete-leveling/polyurethane-foam-injection",
        "/services/driveway-leveling",
        "/services/garage-floor-leveling",
        "/services/patio-leveling",
        "/services/pool-deck-leveling",
        "/services/sidewalk-leveling",
      ].sort(),
    );
  });

  it("has stable page-type counts", () => {
    const counts: Record<string, number> = {};
    for (const p of model.pages) counts[p.type] = (counts[p.type] ?? 0) + 1;
    expect(counts).toEqual({
      homepage: 1,
      service: 6,
      subservice: 2,
      location: 4,
      about: 1,
      contact: 1,
      faq: 1,
      guide: 3,
    });
  });

  it("uses the intent-derived default link strategy", () => {
    expect(bp.internalLinkStrategy).toBe("service-push");
  });
});
