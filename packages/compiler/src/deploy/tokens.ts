import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";

/**
 * Post-build token resolution. The compile step emits inert placeholder tokens
 * (`{{TRACKING_PHONE}}`, `{{LEAD_GATEWAY_ENDPOINT}}`) so a preview can never
 * leak a real number or endpoint. At deploy time we substitute the resolved
 * values into the built files — so the SAME build can be re-pointed to a
 * different operator/renter without recompiling.
 */

const TEXT_EXTS = new Set([".html", ".css", ".js", ".json", ".xml", ".txt", ".svg", ".webmanifest"]);

export interface TokenResolutionReport {
  filesScanned: number;
  filesChanged: number;
  /** Placeholder tokens still present after substitution (should be empty for a live deploy). */
  remainingPlaceholders: string[];
}

function walk(dir: string, fn: (file: string) => void): void {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, fn);
    else fn(p);
  }
}

export function resolveTokens(dir: string, tokens: Record<string, string>): TokenResolutionReport {
  const report: TokenResolutionReport = { filesScanned: 0, filesChanged: 0, remainingPlaceholders: [] };
  const entries = Object.entries(tokens).filter(([, v]) => typeof v === "string" && v.length > 0);

  walk(dir, (file) => {
    if (!TEXT_EXTS.has(extname(file))) return;
    report.filesScanned++;
    let content = readFileSync(file, "utf8");
    let changed = false;
    for (const [token, value] of entries) {
      if (content.includes(token)) {
        content = content.split(token).join(value);
        changed = true;
      }
    }
    if (changed) {
      writeFileSync(file, content);
      report.filesChanged++;
    }
    // Safety gate: any remaining `{{TOKEN}}` in a live build is a placeholder leak.
    const leftovers = content.match(/\{\{[A-Z_]+\}\}/g) ?? [];
    for (const t of leftovers) if (!report.remainingPlaceholders.includes(t)) report.remainingPlaceholders.push(t);
  });

  return report;
}
