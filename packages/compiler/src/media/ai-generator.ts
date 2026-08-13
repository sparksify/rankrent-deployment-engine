import type { DesignSystem } from "../design/types.js";
import type { MediaCandidate, MediaPlanSlot } from "./types.js";

/**
 * AI image generator (Google Gemini "Nano Banana" family via OpenRouter).
 *
 * Produces photorealistic candidates directly as JPEG bytes. Implements the same
 * `MediaGenerator` interface as the SVG diorama generator, so the pipeline
 * (plan → generate → select/QA → manifest) is unchanged — only the generator is
 * swapped. Requires OPENROUTER_API_KEY in the environment; generation is
 * NON-DETERMINISTIC and always tagged `ai_generated` (never presented as real
 * completed work). The media engine's `fit` step crops/scales each result to the
 * exact slot dimensions before QA.
 */

const STYLE = [
  "Premium commercial photography, photorealistic, full-frame DSLR, wide-angle lens, natural daylight, realistic color grade.",
  "A professional concrete-leveling crew actively repairing an existing residential concrete slab in an upscale suburban neighborhood.",
  "Workers wear proper safety gear: hard hats, high-visibility vests, work gloves, work boots.",
  "Realistic slab-lifting equipment: portable pump, hoses, injection drill, small access holes in the concrete.",
  "This is slab repair / leveling of existing concrete, NOT a fresh concrete pour.",
  "Wide landscape composition. Subjects and equipment toward the right or center-right; the left third is quieter space for headline text.",
  "No text, no words, no logos, no watermarks, no signage. No AI artifacts; correct hands and proportions.",
].join(" ");

const MODEL = process.env.RRDE_IMAGE_MODEL || "google/gemini-3-pro-image";

export class AiImageGenerator {
  readonly name = "ai-gemini.v1";
  constructor(private apiKey: string) {}

  async generate(slot: MediaPlanSlot, design: DesignSystem, variant: number): Promise<MediaCandidate> {
    void design;
    const prompt = `${STYLE}\n\nSubject: ${slot.brief.subject}\nMood: ${slot.brief.mood}`;
    const jpeg = await generateJpeg(this.apiKey, prompt, variant);
    return { slotKey: slot.key, variant, jpeg, width: slot.width, height: slot.height, provenance: "ai_generated" };
  }
}

/** Raw image payload (decoded) from OpenRouter's image model. */
export async function generateJpeg(apiKey: string, prompt: string, _variant: number): Promise<Buffer> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: "user", content: prompt }],
      modalities: ["image", "text"],
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { images?: Array<{ image_url?: { url?: string } }> } }> };
  const url = data.choices?.[0]?.message?.images?.[0]?.image_url?.url ?? "";
  const m = url.match(/^data:image\/(jpeg|png|webp);base64,(.+)$/);
  if (!m) throw new Error(`Unexpected image payload (${url.slice(0, 40)}…)`);
  return Buffer.from(m[2]!, "base64");
}

/**
 * Generate a brand lockup logo. Self-contained style prompt (the approved
 * horizontal-lockup direction); text is locked to the exact brand wording so it
 * never renames the business. Returns JPEG bytes on the requested background.
 */
export async function generateBrandLogo(
  apiKey: string,
  brand: { primary: string; secondary: string },
  variant: "light" | "dark"
): Promise<Buffer> {
  const bg = variant === "dark"
    ? "a solid dark navy (#0d1b2a) background filling the whole canvas, with white/light icon and text"
    : "a pure white background, with a dark navy (#0d1b2a) icon and text";
  const prompt = [
    "Create a professional, flat, vector-style horizontal lockup logo for a local home-services company.",
    `The wordmark must read "${brand.primary}" with "${brand.secondary}" as a smaller subtitle beneath it — spelled exactly, no other words.`,
    "A simple, geometric icon on the left; the wordmark to its right. Wide horizontal lockup, roughly 3:1 aspect ratio.",
    "Color palette: deep navy #0d1b2a and energetic orange #f25f0f.",
    bg + ".",
    "The wordmark text must be LARGE and bold, filling most of the canvas with very little empty margin around it, so it stays crisp and legible when scaled down to a small website header logo.",
    "High contrast, crisp. No photorealistic imagery, no photos, no watermarks, no extra text.",
  ].join(" ");
  return generateJpeg(apiKey, prompt, 0);
}
