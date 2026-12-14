// A small static file server for the sheet and the studio.
// Serves the repo root, plus /vendor/ mapped to the p5 and p5.brush builds.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const VENDOR = {
  "/vendor/p5.min.js": "node_modules/p5/lib/p5.min.js",
  "/vendor/p5.brush.js": "node_modules/p5.brush/dist/p5.brush.js",
};

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jsonl": "application/x-ndjson; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

export function startServer({ port = 0, host = "127.0.0.1" } = {}) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    let rel = VENDOR[url.pathname] ?? decodeURIComponent(url.pathname).slice(1);
    if (rel === "" ) rel = "studio/index.html";
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(ROOT + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await fs.readFile(file);
      res.writeHead(200, {
        "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
        "cache-control": "no-store",
      });
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const { port } = server.address();
      resolve({ server, url: `http://${host}:${port}`, close: () => server.close() });
    });
  });
}
