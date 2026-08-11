/** Deterministic text helpers. No randomness — builds must be reproducible. */

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

export function titleCase(input: string): string {
  const small = new Set(["and", "or", "the", "a", "an", "of", "in", "for", "to", "vs"]);
  return input
    .split(/\s+/)
    .map((w, i) => {
      const lower = w.toLowerCase();
      if (i !== 0 && small.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

/** Truncate to a max length on a word boundary (for meta descriptions). */
export function clamp(input: string, max: number): string {
  if (input.length <= max) return input;
  const cut = input.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${cut.slice(0, lastSpace > 40 ? lastSpace : cut.length).trimEnd()}…`;
}

/** Stable, human-readable id from parts. */
export function makeId(...parts: string[]): string {
  return parts.map((p) => slugify(p)).filter(Boolean).join(":");
}
