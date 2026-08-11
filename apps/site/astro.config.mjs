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
  // Slash-less clean URLs, consistent across canonicals, sitemap, internal
  // links, and Cloudflare Workers Static Assets serving (no 307 redirect hops).
  // `build.format: "file"` emits `foo.html`; Cloudflare serves `/foo` at 200.
  trailingSlash: "never",
  integrations: [sitemap()],
  build: {
    format: "file",
  },
});
