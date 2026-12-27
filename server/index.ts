import { readFile, stat } from "node:fs/promises";
import { statSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { createApi, DATA_FILE } from "./api.ts";

/**
 * Serves the app and its data file to this computer only. It uses nothing but Node itself.
 * Run it with `npm start`, or through Docker.
 */
const root = resolve(import.meta.dirname, "..");
const dist = join(root, "dist");
const dataDir = resolve(process.env.DATA_DIR ?? join(root, "data"));
const port = Number(process.env.PORT ?? 5175);
const host = process.env.HOST ?? "127.0.0.1";

// In a container this starts as root. Become the owner of the data folder, so the files
// it writes belong to the person who runs the app and they can open and edit them.
if (process.getuid?.() === 0) {
  try {
    const { uid, gid } = statSync(dataDir);
    if (uid !== 0) {
      process.setgroups!([gid]);
      process.setgid!(gid);
      process.setuid!(uid);
    }
  } catch {
    // No data folder yet: it's created on the first save.
  }
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};
const HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  // The page may only talk to this server, so goals can't be sent anywhere else.
  "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

const sendFile = async (url: string, res: ServerResponse) => {
  let path: string;
  try {
    path = resolve(dist, `.${decodeURIComponent(new URL(url, "http://localhost").pathname)}`);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (path !== dist && !path.startsWith(dist + sep)) {
    res.writeHead(404).end();
    return;
  }
  if (path === dist) path = join(dist, "index.html");
  try {
    if (!(await stat(path)).isFile()) throw new Error("Not a file");
    const body = await readFile(path);
    const fixed = path.startsWith(join(dist, "assets") + sep); // Their names change with their content.
    res.writeHead(200, {
      ...HEADERS,
      "Content-Type": TYPES[extname(path)] ?? "application/octet-stream",
      "Content-Length": body.length,
      "Cache-Control": fixed ? "public, max-age=31536000, immutable" : "no-cache",
    });
    res.end(body);
  } catch {
    res.writeHead(404, { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
  }
};

const api = createApi(dataDir);
const server = createServer((req, res) => {
  if (req.url?.startsWith("/api/")) void api(req, res);
  else if (req.method === "GET" || req.method === "HEAD") void sendFile(req.url ?? "/", res);
  else res.writeHead(405).end();
});
server.on("error", (e: NodeJS.ErrnoException) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${port} is already in use. Set PORT to another number.` : e.message);
  process.exit(1);
});
server.listen(port, host, () => {
  if (process.env.HOST) console.log(`Running. Data file: ${join(dataDir, DATA_FILE)}`);
  else console.log(`Open http://localhost:${port}\nYour goals are saved in ${join(dataDir, DATA_FILE)}`);
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
