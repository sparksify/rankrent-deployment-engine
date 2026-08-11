import { createServer, type Server } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import type { AddressInfo } from "node:net";

/**
 * Minimal static file server that MIRRORS Cloudflare Workers Static Assets
 * file-serving for our `build.format: "file"` output, and is used to run smoke
 * tests / rollback verification over real HTTP without cloud credentials:
 *
 *   "/"            -> index.html
 *   "/foo"         -> foo.html          (slash-less clean URLs, 200)
 *   "/foo/bar"     -> foo/bar.html
 *   "/asset.css"   -> served with content-type
 *   unmatched      -> 404.html with HTTP 404   (not_found_handling: "404-page")
 *
 * This behavior was verified to match `wrangler dev` (the real Workers runtime)
 * against the same build. It is an operational test harness, not the compiler.
 */
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

export interface LocalServer {
  baseUrl: string;
  close: () => Promise<void>;
}

function resolveFile(root: string, urlPath: string): string | null {
  const clean = decodeURIComponent(urlPath.split("?")[0]!.split("#")[0]!);
  const rel = normalize(clean).replace(/^(\.\.(\/|\\|$))+/, "");
  if (rel === "/" || rel === "" || rel === ".") return join(root, "index.html");
  const base = join(root, rel);
  const candidates = [base, `${base}.html`, join(base, "index.html")];
  for (const c of candidates) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

export function serveLocal(root: string): Promise<LocalServer> {
  const server: Server = createServer((req, res) => {
    const file = resolveFile(root, req.url ?? "/");
    if (file) {
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      res.end(readFileSync(file));
      return;
    }
    const notFound = join(root, "404.html");
    if (existsSync(notFound)) {
      res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
      res.end(readFileSync(notFound));
    } else {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("Not found");
    }
  });
  return new Promise((resolvePromise) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolvePromise({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}
