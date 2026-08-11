import { describe, it, expect } from "vitest";
import { validateApprovedAsset } from "../src/contract/validate.js";
import { fixture } from "./helpers.js";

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
});
