import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadApprovedAsset } from "../src/contract/validate.js";
import { generateBlueprint } from "../src/blueprint/generate.js";
import { buildSiteModel } from "../src/model/build.js";
import type { ApprovedAsset } from "../src/contract/types.js";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
export const REPO_ROOT = resolve(__dirname, "../../..");
export const FIXTURE = resolve(
  REPO_ROOT,
  "fixtures/concrete-leveling-colorado-springs.approved-asset.json",
);
export const STRIPING_FIXTURE = resolve(
  REPO_ROOT,
  "fixtures/parking-lot-striping-charlotte.approved-asset.json",
);

export function fixture(): ApprovedAsset {
  return loadApprovedAsset(FIXTURE);
}

export function stripingFixture(): ApprovedAsset {
  return loadApprovedAsset(STRIPING_FIXTURE);
}

import type { BlueprintOptions } from "../src/blueprint/generate.js";

export function compile(asset: ApprovedAsset = fixture(), opts: BlueprintOptions = {}) {
  const bp = generateBlueprint(asset, opts);
  const model = buildSiteModel(asset, bp, { origin: "https://example.test" });
  return { asset, bp, model };
}

/** Ordered homepage component sequence — the structural fingerprint of a site. */
export function homeSignature(model: { pages: Array<{ type: string; blocks: Array<{ component: string }> }> }): string {
  const home = model.pages.find((p) => p.type === "homepage")!;
  return home.blocks.map((b) => b.component).join(">");
}
