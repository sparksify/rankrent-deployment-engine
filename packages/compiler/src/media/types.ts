import type { MediaProvenance } from "../design/types.js";

/**
 * Media Engine — a structured pipeline STAGE (not bolted onto the compiler):
 *   Blueprint → Design System → Media Plan → Generate Candidates → Select/QA →
 *   Media Manifest → Compile → Visual QA
 *
 * The plan is derived from structured facts (Blueprint + Design System). A
 * generator produces candidate images from the plan's art-direction briefs; a
 * selector QA-checks and chooses one per slot; the result is the MediaManifest
 * the compiler consumes. Generators are swappable (SVG diorama today; an AI or
 * licensed-stock provider later) without changing the pipeline shape.
 */

export interface MediaBrief {
  subject: string;
  mood: string;
}

export interface MediaPlanSlot {
  key: string; // "hero" | "method" | "area" | "service:<id>"
  role: "hero" | "service" | "method" | "area";
  serviceId?: string;
  width: number;
  height: number;
  brief: MediaBrief;
  /** Provenance kinds acceptable for a PRODUCTION image in this slot. */
  provenancePolicy: MediaProvenance[];
  alt: string;
}

export interface MediaPlan {
  assetId: string;
  niche: string;
  designId: string;
  slots: MediaPlanSlot[];
}

export interface MediaCandidate {
  slotKey: string;
  variant: number;
  /** SVG source (diorama generators) — rasterized by the engine. */
  svg?: string;
  /** JPEG source (AI/stock generators) — written directly, then optionally fit. */
  jpeg?: Buffer;
  /** OpenRouter-reported generation cost (USD), when produced by the AI generator. */
  cost?: number;
  width: number;
  height: number;
  provenance: MediaProvenance;
}

export interface MediaCheck { name: string; ok: boolean; detail: string }
export interface MediaQa { ok: boolean; checks: MediaCheck[] }

export interface MediaSelection {
  slotKey: string;
  variant: number;
  src: string;
  provenance: MediaProvenance;
  qa: MediaQa;
}

export interface MediaEngineReport {
  plan: MediaPlan;
  candidateCount: number;
  selections: MediaSelection[];
  manifestPath: string;
  /** Sum of OpenRouter generation costs across all candidates (USD). */
  totalCost: number;
  ok: boolean;
}
