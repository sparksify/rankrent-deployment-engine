import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveTokens } from "../src/deploy/tokens.js";

describe("post-build token resolution", () => {
  it("substitutes placeholder tokens in text files and reports remaining", () => {
    const dir = mkdtempSync(join(tmpdir(), "rrde-tokens-"));
    writeFileSync(join(dir, "index.html"), `<a href="tel:{{TRACKING_PHONE}}">Call</a> <form action="{{LEAD_GATEWAY_ENDPOINT}}">`);
    writeFileSync(join(dir, "robots.txt"), "User-agent: *\n");
    writeFileSync(join(dir, "img.bin"), "not text");

    const report = resolveTokens(dir, {
      "{{TRACKING_PHONE}}": "+19725550142",
      "{{LEAD_GATEWAY_ENDPOINT}}": "https://leads.example.com/ingest",
    });

    expect(report.filesChanged).toBe(1);
    expect(report.remainingPlaceholders).toEqual([]);
    expect(readFileSync(join(dir, "index.html"), "utf8")).toContain('href="tel:+19725550142"');
    rmSync(dir, { recursive: true });
  });

  it("reports any placeholder tokens left unresolved (safety gate)", () => {
    const dir = mkdtempSync(join(tmpdir(), "rrde-tokens-"));
    writeFileSync(join(dir, "index.html"), "call {{TRACKING_PHONE}} now, form {{LEAD_GATEWAY_ENDPOINT}}");
    // Resolve only the phone; the gateway token must be reported as remaining.
    const report = resolveTokens(dir, { "{{TRACKING_PHONE}}": "+19725550142" });
    expect(report.remainingPlaceholders).toContain("{{LEAD_GATEWAY_ENDPOINT}}");
    expect(report.remainingPlaceholders).not.toContain("{{TRACKING_PHONE}}");
    rmSync(dir, { recursive: true });
  });
});
