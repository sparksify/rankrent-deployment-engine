import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Blueprint } from "../types/blueprint.js";
import type { DesignSystem, MediaManifest, MediaSlot } from "../design/types.js";
import { buildMediaPlan } from "./plan.js";
import { SvgDioramaGenerator, type MediaGenerator } from "./generator.js";
import type { MediaEngineReport, MediaPlanSlot, MediaQa, MediaSelection } from "./types.js";

/** Rasterizer is INJECTED so the engine core stays browser-free & testable. */
export type RasterizeFn = (svg: string, width: number, height: number, outPath: string) => Promise<void>;

/** Optional fit pass for binary (AI/stock) candidates: crop+scale to exact slot dims. */
export type FitFn = (srcPath: string, slot: MediaPlanSlot, outPath: string) => Promise<void>;

export interface MediaEngineOptions {
  bp: Blueprint;
  design: DesignSystem;
  publicMediaDir: string; // e.g. apps/site/public/media/concrete
  publicPrefix: string; // e.g. /media/concrete
  candidatesDir: string; // scratch dir for candidates
  manifestPath: string; // media/<assetId>.json
  rasterize: RasterizeFn;
  /** For binary (AI/stock) generators: crop+scale candidates to the exact slot dims. */
  fit?: FitFn;
  variants?: number;
  generator?: MediaGenerator;
}

/** Read JPEG intrinsic dimensions from SOF markers (no image lib). */
function jpegSize(buf: Buffer): { w: number; h: number } | null {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let o = 2;
  while (o < buf.length) {
    if (buf[o] !== 0xff) { o++; continue; }
    const marker = buf[o + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { h: buf.readUInt16BE(o + 5), w: buf.readUInt16BE(o + 7) };
    }
    o += 2 + buf.readUInt16BE(o + 2);
  }
  return null;
}

/** Select/QA stage: validate a rasterized candidate against its plan slot. */
function qaImage(file: string, slot: MediaPlanSlot): MediaQa {
  const checks = [] as MediaQa["checks"];
  const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });
  const ok = existsSync(file);
  add("exists", ok, file);
  let buf: Buffer | null = null;
  if (ok) buf = readFileSync(file);
  add("is-jpeg", !!buf && buf[0] === 0xff && buf[1] === 0xd8, "magic FFD8");
  const bytes = ok ? statSync(file).size : 0;
  add("bytes-in-range", bytes >= 3_000 && bytes <= 1_400_000, `${bytes}B`);
  const dim = buf ? jpegSize(buf) : null;
  const planAR = slot.width / slot.height;
  const ar = dim ? dim.w / dim.h : 0;
  add("aspect-ratio", !!dim && Math.abs(ar - planAR) < 0.02, dim ? `${dim.w}x${dim.h} (ar ${ar.toFixed(3)} vs ${planAR.toFixed(3)})` : "no dims");
  add("resolution", !!dim && dim.w >= slot.width, dim ? `${dim.w}w >= ${slot.width}` : "no dims");
  return { ok: checks.every((c) => c.ok), checks };
}

function publicNameFor(slot: MediaPlanSlot): string {
  return `${slot.key.replace(/:/g, "-")}.jpg`; // hero.jpg | method.jpg | area.jpg | service-<id>.jpg
}

/**
 * Run the Media Engine stage end-to-end: plan → generate N candidates per slot →
 * rasterize → select the first QA-passing candidate → write the resolved
 * MediaManifest that the compiler consumes.
 */
export async function runMediaEngine(opts: MediaEngineOptions): Promise<MediaEngineReport> {
  const plan = buildMediaPlan(opts.bp, opts.design);
  const gen = opts.generator ?? new SvgDioramaGenerator();
  const variants = opts.variants ?? 2;
  mkdirSync(opts.publicMediaDir, { recursive: true });
  mkdirSync(opts.candidatesDir, { recursive: true });

  const selections: MediaSelection[] = [];
  const slots: MediaManifest["slots"] = {};
  let candidateCount = 0;
  let totalCost = 0;

  for (const slot of plan.slots) {
    const candidates = await Promise.all(
      Array.from({ length: variants }, (_, v) => gen.generate(slot, opts.design, v))
    );
    candidateCount += candidates.length;
    totalCost += candidates.reduce((sum, c) => sum + (c.cost ?? 0), 0);
    const rastered: Array<{ variant: number; provenance: MediaSlot["provenance"]; file: string; qa: MediaQa }> = [];
    for (const c of candidates) {
      const file = join(opts.candidatesDir, `${slot.key.replace(/:/g, "-")}-v${c.variant}.jpg`);
      if (c.jpeg) {
        const raw = `${file}.raw.jpg`;
        writeFileSync(raw, c.jpeg);
        if (opts.fit) await opts.fit(raw, slot, file);
        else copyFileSync(raw, file);
      } else {
        await opts.rasterize(c.svg ?? "", c.width, c.height, file);
      }
      rastered.push({ variant: c.variant, provenance: c.provenance, file, qa: qaImage(file, slot) });
    }
    const chosen = rastered.find((r) => r.qa.ok) ?? rastered[0]!;

    const publicName = publicNameFor(slot);
    const dest = join(opts.publicMediaDir, publicName);
    copyFileSync(chosen.file, dest);
    const src = `${opts.publicPrefix}/${publicName}`;

    selections.push({ slotKey: slot.key, variant: chosen.variant, src, provenance: chosen.provenance, qa: chosen.qa });
    const mslot: MediaSlot = { src, alt: slot.alt, provenance: chosen.provenance, kind: slot.role, depictsRealWork: false };
    if (slot.role === "hero") { mslot.focal = "50% 60%"; slots.hero = mslot; }
    else if (slot.role === "method") slots.method = mslot;
    else if (slot.role === "area") slots.area = mslot;
    else if (slot.serviceId) (slots.services ??= {})[slot.serviceId] = mslot;
  }

  const manifest: MediaManifest = {
    assetId: opts.bp.assetId,
    costUsd: Number(totalCost.toFixed(4)),
    // Preserve the logo cost written by `rrde brand` across media re-runs.
    logoCostUsd: prevManifest(opts.manifestPath)?.logoCostUsd,
    slots: {
      hero: slots.hero,
      method: slots.method,
      area: slots.area,
      services: slots.services,
      // Preserve non-media slots (brand lockup written by `rrde brand`) across
      // media re-runs so a media regeneration never clobbers the logo.
      logoLight: prevManifest(opts.manifestPath)?.slots?.logoLight,
      logoDark: prevManifest(opts.manifestPath)?.slots?.logoDark,
    },
  };
  mkdirSync(dirname(opts.manifestPath), { recursive: true });
  writeFileSync(opts.manifestPath, JSON.stringify(manifest, null, 2) + "\n");

  return { plan, candidateCount, selections, manifestPath: opts.manifestPath, totalCost, ok: selections.every((s) => s.qa.ok) };
}

/** Read the previously-committed manifest (if any) to preserve non-media slots. */
function prevManifest(path: string): MediaManifest | null {
  if (!existsSync(path)) return null;
  try { return JSON.parse(readFileSync(path, "utf8")) as MediaManifest; } catch { return null; }
}
