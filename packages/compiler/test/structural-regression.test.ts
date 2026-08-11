import { describe, it, expect } from "vitest";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadApprovedAsset } from "../src/contract/validate.js";
import { compile, REPO_ROOT } from "./helpers.js";
import { structuralSignature } from "../src/quality/signature.js";

const GOLDEN_DIR = resolve(fileURLToPath(new URL(".", import.meta.url)), "golden");

/**
 * Golden structural-regression protection. Each fixture's structural signature
 * (page inventory, homepage structure, heading presence, metadata, schema
 * types, conversion elements, internal links, sitemap membership) is pinned to
 * a committed golden. An unexpected change fails here; an INTENTIONAL change is
 * applied in the same commit by regenerating: `UPDATE_GOLDEN=1 vitest run`.
 */
const FIXTURES = [
  ["concrete", "fixtures/concrete-leveling-colorado-springs.approved-asset.json"],
  ["striping", "fixtures/parking-lot-striping-charlotte.approved-asset.json"],
  ["detailing", "fixtures/mobile-auto-detailing-boise.approved-asset.json"],
] as const;

describe("Structural regression (golden signatures)", () => {
  for (const [name, path] of FIXTURES) {
    it(`${name}: matches committed structural golden`, () => {
      const asset = loadApprovedAsset(resolve(REPO_ROOT, path));
      const sig = structuralSignature(compile(asset).model);
      const goldenPath = join(GOLDEN_DIR, `${name}.signature.json`);

      if (process.env.UPDATE_GOLDEN === "1" || !existsSync(goldenPath)) {
        mkdirSync(dirname(goldenPath), { recursive: true });
        writeFileSync(goldenPath, JSON.stringify(sig, null, 2) + "\n");
      }
      const golden = JSON.parse(readFileSync(goldenPath, "utf8"));
      expect(sig).toEqual(golden);
    });
  }
});
