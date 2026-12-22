import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApi } from "./api.ts";
import { handleNode } from "./node-adapter.ts";

/** Serves the built page and the API together. Local use only: it listens on 127.0.0.1. */
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const types: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml" };

export function serve(port: number, options: Parameters<typeof createApi>[0] = {}) {
  const api = createApi(options);
  const server = createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url ?? "/", "http://localhost");
      if (pathname.startsWith("/api/")) return await handleNode(api, req, res);
      const file = path.normalize(path.join(dist, pathname === "/" ? "index.html" : decodeURIComponent(pathname)));
      if (!file.startsWith(dist + path.sep)) return void res.writeHead(404).end();
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream" }).end(body);
    } catch {
      if (!res.headersSent) res.writeHead(404);
      res.end();
    }
  });
  return new Promise<typeof server>((ready) => server.listen(port, "127.0.0.1", () => ready(server)));
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4180);
  await serve(port);
  console.log(`Open http://127.0.0.1:${port}`);
}
