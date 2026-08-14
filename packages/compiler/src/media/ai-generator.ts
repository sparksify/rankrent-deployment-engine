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
  "A professional home-services crew actively working on a residential property.",
  "Workers wear appropriate work attire and safety gear.",
  "Realistic, trade-specific tools and equipment; the finished result should feel close.",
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
    const { buffer, cost } = await generateJpeg(this.apiKey, prompt, variant);
    return { slotKey: slot.key, variant, jpeg: buffer, width: slot.width, height: slot.height, provenance: "ai_generated", cost };
  }
}

/** A decoded image plus the OpenRouter-reported cost for that generation (USD). */
export interface GeneratedImage {
  buffer: Buffer;
  cost: number;
}

/** Raw image payload (decoded) from OpenRouter's image model. */
export async function generateJpeg(
  apiKey: string,
  prompt: string,
  _variant: number,
  refs?: string[]
): Promise<GeneratedImage> {
  const content =
    refs && refs.length
      ? [...refs.map((u) => ({ type: "image_url", image_url: { url: u } })), { type: "text", text: prompt }]
      : prompt;
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      messages: [{ role: "user", content }],
      modalities: ["image", "text"],
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as {
    usage?: { cost?: number };
    choices?: Array<{ message?: { images?: Array<{ image_url?: { url?: string } }> } }>;
  };
  const url = data.choices?.[0]?.message?.images?.[0]?.image_url?.url ?? "";
  const m = url.match(/^data:image\/(jpeg|png|webp);base64,(.+)$/);
  if (!m) throw new Error(`Unexpected image payload (${url.slice(0, 40)}…)`);
  return { buffer: Buffer.from(m[2]!, "base64"), cost: data.usage?.cost ?? 0 };
}

/**
 * Generate a brand lockup logo. Self-contained style prompt (the approved
 * horizontal-lockup direction); text is locked to the exact brand wording so it
 * never renames the business. Returns JPEG bytes on the requested background.
 */
export async function generateBrandLogo(
  apiKey: string,
  brand: { primary: string; secondary: string },
  variant: "light" | "dark",
  niche?: string,
  refs?: string[]
): Promise<GeneratedImage> {
  const bg = variant === "dark"
    ? "a solid dark navy (#0d1b2a) background filling the whole canvas, with white/light icon and text"
    : "a pure white background, with a dark navy (#0d1b2a) icon and text";
  const industry = niche ? `a professional local ${niche.toLowerCase()} company` : "a professional local home-services company";
  const prompt = [
    `Using the attached images ONLY as style inspiration (shape language, color palette, typography, badge/emblem treatment, and overall design vibe), create a brand-new horizontal lockup logo for ${industry} named "${brand.primary} ${brand.secondary}".`,
    "Do NOT copy any reference logo. Use their style as a starting point only.",
    `The wordmark must read "${brand.primary}" with "${brand.secondary}" as a smaller subtitle beneath it — spelled exactly, no other words.`,
    "A bold, distinctive DISPLAY typeface with real character (e.g. a modern slab-serif or a chunky geometric display — NOT a default/generic sans-serif), paired with a rich, integrated emblem mark.",
    "Wide horizontal lockup (much wider than tall).",
    bg + ".",
    "High contrast, legible. No photorealistic imagery, no photos, no watermarks, no extra text.",
  ].join(" ");
  return generateJpeg(apiKey, prompt, 0, refs);
}
