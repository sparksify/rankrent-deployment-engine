// Local preview server for the built site (apps/site/dist).
// Serves files exactly as the Astro static build emits them (`.html` clean
// files, no URL rewriting) so internal links, canonicals, and assets resolve
// exactly as they will in production (Workers Static Assets).
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const DIST = join(ROOT, "apps", "site", "dist");
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".txt": "text/plain",
  ".json": "application/json",
  ".ico": "image/x-icon",
};

const server = createServer((req, res) => {
  let pathname = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  if (pathname.endsWith("/")) pathname += "index.html";
  let file = normalize(join(DIST, pathname));
  // Clean-URL resolution: `/services/foo` → `services/foo.html`, matching
  // Workers Static Assets (the production target), which serves extensionless
  // routes at 200 via `build.format: "file"`.
  if (!existsSync(file) && !extname(file)) {
    file = `${file}.html`;
  }
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }
  res.writeHead(200, { "Content-Type": MIME[extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
});

server.listen(PORT, () => {
  console.log(`\n  RankRent site preview → http://localhost:${PORT}/\n`);
  console.log(`  Serving ${DIST}\n  Press Ctrl+C to stop.\n`);
});
