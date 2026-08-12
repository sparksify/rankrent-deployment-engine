import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { slugify } from "../util/text.js";
import type { DesignSystem, MediaManifest } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "../../../..");
const DESIGN_DIR = resolve(ROOT, "design-systems");
const MEDIA_DIR = resolve(ROOT, "media");

/** Which design system a niche uses. Intentional art direction, not hashing. */
const NICHE_TO_DESIGN: Record<string, string> = {
  "concrete-leveling": "concrete-residential.v1",
};

function load<T>(dir: string, id: string): T | null {
  const p = resolve(dir, `${id}.json`);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as T) : null;
}

/** Resolve the design system for a niche (falls back to a neutral default). */
export function resolveDesignSystem(niche: string): DesignSystem {
  const id = NICHE_TO_DESIGN[slugify(niche)] ?? "default";
  const ds = load<DesignSystem>(DESIGN_DIR, id) ?? load<DesignSystem>(DESIGN_DIR, "default");
  if (!ds) throw new Error(`Missing design-systems/default.json (looked in ${DESIGN_DIR})`);
  return ds;
}

/** Resolve the media manifest for an asset (empty manifest if none). */
export function resolveMedia(assetId: string): MediaManifest {
  const m = load<MediaManifest>(MEDIA_DIR, slugify(assetId));
  return m ?? { assetId, slots: {} };
}
