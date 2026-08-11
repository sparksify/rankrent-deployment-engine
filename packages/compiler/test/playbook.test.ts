import { describe, it, expect } from "vitest";
import { resolve } from "node:path";
import { compile, fixture, homeSignature, REPO_ROOT } from "./helpers.js";
import { generateBlueprint } from "../src/blueprint/generate.js";
import { selectPlaybookId, TIER_TO_PLAYBOOK } from "../src/playbook/registry.js";
import { loadApprovedAsset } from "../src/contract/validate.js";
import { runQa } from "../src/qa/qa.js";
import type { ApprovedAsset } from "../src/contract/types.js";

const PLAYBOOKS = [
  "local-service-conversion.v1",
  "local-service-authority.v1",
  "local-service-compact.v1",
];

function withPlaybook(id: string) {
  return compile(fixture(), { playbookId: id }).model;
}

describe("Playbook selection is deterministic", () => {
  it("maps stable build-tier hints to playbooks", () => {
    const mk = (tier: string) =>
      ({ ...fixture(), portfolio: { ...fixture().portfolio, buildTierHint: tier } }) as ApprovedAsset;
    expect(selectPlaybookId(mk("minimal")).id).toBe(TIER_TO_PLAYBOOK.minimal);
    expect(selectPlaybookId(mk("standard")).id).toBe(TIER_TO_PLAYBOOK.standard);
    expect(selectPlaybookId(mk("authority")).id).toBe(TIER_TO_PLAYBOOK.authority);
  });

  it("honors an explicit override and records the reason", () => {
    const sel = selectPlaybookId(fixture(), "local-service-compact.v1");
    expect(sel).toEqual({ id: "local-service-compact.v1", reason: "explicit" });
  });

  it("records playbookId + playbookVersion + selection reason on the Blueprint", () => {
    const bp = generateBlueprint(fixture());
    expect(bp.playbookId).toBeTruthy();
    expect(bp.playbookVersion).toBeTruthy();
    expect(["explicit", "tier-rule", "default"]).toContain(bp.playbookSelection);
  });

  it("is reproducible: same asset + same playbook → identical block structure", () => {
    const a = homeSignature(withPlaybook("local-service-authority.v1"));
    const b = homeSignature(withPlaybook("local-service-authority.v1"));
    expect(a).toBe(b);
  });
});

describe("Playbooks produce materially different structures", () => {
  const models = Object.fromEntries(PLAYBOOKS.map((id) => [id, withPlaybook(id)]));
  const sigs = PLAYBOOKS.map((id) => homeSignature(models[id]!));

  it("has a distinct homepage section sequence per playbook (no convergence)", () => {
    expect(new Set(sigs).size).toBe(PLAYBOOKS.length);
  });

  it("differs in homepage section COUNT across all three", () => {
    const counts = PLAYBOOKS.map((id) => models[id]!.pages.find((p) => p.type === "homepage")!.blocks.length);
    expect(new Set(counts).size).toBe(PLAYBOOKS.length);
  });

  it("uses different component composition (section sets differ)", () => {
    const setOf = (id: string) =>
      new Set(models[id]!.pages.find((p) => p.type === "homepage")!.blocks.map((b) => b.component));
    const conv = setOf("local-service-conversion.v1");
    const auth = setOf("local-service-authority.v1");
    const comp = setOf("local-service-compact.v1");
    // authority surfaces an on-page FAQ that the others do not
    expect(auth.has("faq")).toBe(true);
    expect(conv.has("faq")).toBe(false);
    expect(comp.has("faq")).toBe(false);
    // compact omits process + geography that the others include
    expect(comp.has("process")).toBe(false);
    expect(comp.has("serviceAreaList")).toBe(false);
    expect(conv.has("serviceAreaList")).toBe(true);
  });

  it("varies footer presentation by playbook", () => {
    expect(models["local-service-compact.v1"]!.site.footerStyle).toBe("slim");
    expect(models["local-service-conversion.v1"]!.site.footerStyle).toBe("mega");
  });
});

describe("SEO/schema/QA guarantees hold across ALL playbooks", () => {
  for (const id of PLAYBOOKS) {
    it(`${id}: unique titles, FAQPage schema, valid links, no fabricated claims, QA green`, () => {
      const model = withPlaybook(id);
      // unique titles + descriptions
      const titles = model.pages.map((p) => p.seo.title);
      expect(new Set(titles).size).toBe(titles.length);
      // every page keeps a self-referential canonical
      for (const p of model.pages) {
        const expected = p.slug === "/" ? "https://example.test/" : `https://example.test${p.slug}`;
        expect(p.seo.canonical).toBe(expected);
      }
      // FAQ page still emits FAQPage schema regardless of playbook
      const faq = model.pages.find((p) => p.type === "faq")!;
      expect(faq.jsonLd.some((n) => n["@type"] === "FAQPage")).toBe(true);
      // no fabricated ratings/reviews anywhere
      for (const p of model.pages)
        for (const n of p.jsonLd) {
          expect("aggregateRating" in n).toBe(false);
          expect("review" in n).toBe(false);
        }
      // full QA passes (internal links, conversion elements, claims scan, …)
      expect(runQa(model).ok).toBe(true);
    });
  }
});

describe("Three benchmark fixtures → three different playbooks (end-to-end)", () => {
  const cases: Array<[string, string]> = [
    ["fixtures/concrete-leveling-colorado-springs.approved-asset.json", "local-service-conversion.v1"],
    ["fixtures/parking-lot-striping-charlotte.approved-asset.json", "local-service-authority.v1"],
    ["fixtures/mobile-auto-detailing-boise.approved-asset.json", "local-service-compact.v1"],
  ];

  const compiled = cases.map(([path, expectedPlaybook]) => {
    const asset = loadApprovedAsset(resolve(REPO_ROOT, path));
    const { model } = compile(asset);
    return { asset, model, expectedPlaybook };
  });

  it("each benchmark deterministically selects its intended playbook", () => {
    for (const c of compiled) expect(c.model.site.playbookId).toBe(c.expectedPlaybook);
  });

  it("all three homepages are structurally distinct (no accidental convergence)", () => {
    const sigs = compiled.map((c) => homeSignature(c.model));
    expect(new Set(sigs).size).toBe(3);
    const counts = compiled.map((c) => c.model.pages.find((p) => p.type === "homepage")!.blocks.length);
    expect(new Set(counts).size).toBe(3);
  });

  it("all three pass QA with zero fabricated claims", () => {
    for (const c of compiled) {
      expect(runQa(c.model).ok).toBe(true);
      expect((c.model.provenance as any).hasTrustEvidence).toBe(false);
    }
  });

  it("the unseen niche (detailing) uses the generic profile + compact playbook", () => {
    const det = compiled.find((c) => c.model.assetId.includes("DETAILING"))!;
    expect(det.model.site.heroMotif).toBe("generic");
    expect(det.model.site.playbookId).toBe("local-service-compact.v1");
  });
});
