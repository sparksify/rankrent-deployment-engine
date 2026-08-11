import { describe, it, expect } from "vitest";
import { runQa } from "../src/qa/qa.js";
import { compile } from "./helpers.js";
import type { SiteModel } from "../src/types/site-model.js";

function clone(m: SiteModel): SiteModel {
  return JSON.parse(JSON.stringify(m));
}

describe("QA gate", () => {
  it("passes a well-formed model with zero errors", () => {
    const { model } = compile();
    const report = runQa(model);
    expect(report.findings.filter((f) => f.severity === "error")).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it("fails on duplicate titles", () => {
    const { model } = compile();
    const bad = clone(model);
    bad.pages[1]!.seo.title = bad.pages[0]!.seo.title;
    const report = runQa(bad);
    expect(report.ok).toBe(false);
    expect(report.findings.some((f) => f.check === "duplicate-titles")).toBe(true);
  });

  it("fails on a fabricated trust claim in copy", () => {
    const { model } = compile();
    const bad = clone(model);
    bad.pages[0]!.blocks.push({
      component: "richText",
      recipe: "recipe-a",
      props: { paragraphs: ["We are a fully licensed and insured, award-winning team with 4.9 stars."] },
    });
    const report = runQa(bad);
    expect(report.ok).toBe(false);
    expect(report.findings.some((f) => f.check === "unverified-claims")).toBe(true);
  });

  it("fails on a rating injected into schema without evidence", () => {
    const { model } = compile();
    const bad = clone(model);
    (bad.pages[0]!.jsonLd[1] as any).aggregateRating = { "@type": "AggregateRating", ratingValue: 5 };
    const report = runQa(bad);
    expect(report.ok).toBe(false);
    expect(report.findings.some((f) => f.check === "structured-data")).toBe(true);
  });

  it("fails on a broken internal nav link", () => {
    const { model } = compile();
    const bad = clone(model);
    bad.nav.push({ href: "/does-not-exist", targetPageId: "x", anchor: "Nope", rel: "primary-nav" });
    const report = runQa(bad);
    expect(report.ok).toBe(false);
    expect(report.findings.some((f) => f.check === "internal-links")).toBe(true);
  });
});
