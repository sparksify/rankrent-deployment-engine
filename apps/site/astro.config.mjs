import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The site origin is data-driven: it comes from the compiled site model so
 * canonicals, OpenGraph URLs, and the generated sitemap all match what the
 * compiler emitted. If no model is present yet, fall back to a placeholder so
 * `astro dev` still boots.
 */
const modelPath = fileURLToPath(new URL("./src/data/site-model.json", import.meta.url));
let site = "https://example.com";
try {
  if (existsSync(modelPath)) {
    const model = JSON.parse(readFileSync(modelPath, "utf8"));
    if (model?.site?.origin) site = model.site.origin;
  }
} catch {
  // keep fallback
}

export default defineConfig({
  site,
  output: "static",
  trailingSlash: "ignore",
  // Minimize client JS: no framework integrations. Static HTML/CSS only.
  integrations: [sitemap()],
  build: {
    // Emit clean directory-style URLs (dir/index.html) for pretty paths.
    format: "directory",
  },
});
