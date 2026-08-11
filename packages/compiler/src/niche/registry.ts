import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { slugify } from "../util/text.js";
import type { NicheProfile } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
/** Repo-root niche-profiles directory (data, alongside contracts/ and fixtures/). */
export const PROFILE_DIR = resolve(__dirname, "../../../../niche-profiles");

function loadFile(id: string): Partial<NicheProfile> | null {
  const p = resolve(PROFILE_DIR, `${id}.json`);
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, "utf8")) as Partial<NicheProfile>;
}

let cachedDefault: NicheProfile | null = null;
function defaultProfile(): NicheProfile {
  if (cachedDefault) return cachedDefault;
  const d = loadFile("default");
  if (!d) throw new Error(`Missing niche-profiles/default.json (looked in ${PROFILE_DIR})`);
  cachedDefault = d as NicheProfile;
  return cachedDefault;
}

/**
 * Resolve a niche profile by niche name. A specific profile (matched by
 * slugified niche) is merged over the generic default, so partial profiles work
 * and any unknown niche still yields a complete, credible profile.
 */
export function resolveNicheProfile(niche: string): NicheProfile {
  const def = defaultProfile();
  const specific = loadFile(slugify(niche));
  if (!specific) return { ...def, id: `default:${slugify(niche)}` };
  return { ...def, ...specific };
}

/** Minimal {token} interpolation; unknown tokens resolve to empty string. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}

/** sha256 of the RESOLVED niche profile (default-merged) — for the deploy artifact. */
export function hashNicheProfile(niche: string): string {
  const profile = resolveNicheProfile(niche);
  return createHash("sha256").update(JSON.stringify(profile)).digest("hex");
}
