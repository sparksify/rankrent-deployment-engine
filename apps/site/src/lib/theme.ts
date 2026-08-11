/**
 * Deterministic per-site palette.
 *
 * The brand hue is derived from a stable seed (the site name) so different
 * sites look visually distinct — reinforcing "no identical-site footprint" —
 * while staying reproducible. Hue is constrained to a trustworthy blue→indigo
 * band; the CTA accent stays a fixed warm tone for contrast/conversion.
 *
 * This is a presentation-layer helper. It does not touch the compiler/model.
 */
export interface Palette {
  brandH: number;
  accentH: number;
}

export function paletteFor(seed: string): Palette {
  // FNV-1a hash — deterministic, no randomness.
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const brandH = 200 + (Math.abs(h) % 45); // 200..244: blue → indigo
  return { brandH, accentH: 26 }; // 26: warm orange CTA
}
