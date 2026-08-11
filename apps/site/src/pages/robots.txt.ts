import type { APIRoute } from "astro";
import { model } from "../lib/model.ts";

/**
 * Static robots.txt. Allows crawling and points at the sitemap that
 * @astrojs/sitemap emits (sitemap-index.xml). Origin comes from the model.
 */
export const GET: APIRoute = () => {
  const origin = model.site.origin.replace(/\/+$/, "");
  const body = [
    "User-agent: *",
    "Allow: /",
    "",
    `Sitemap: ${origin}/sitemap-index.xml`,
    "",
  ].join("\n");
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
