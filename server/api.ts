import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, open, readdir, readFile, rename, rm } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";

/** Everything the app knows lives in this one file, inside the data folder. */
export const DATA_FILE = "unrecognizable.json";
export const BACKUPS = "backups";
const KEEP_BACKUPS = 60;
const MAX_BYTES = 100 * 1024 * 1024;
const NO_FILE = "none";

const tagOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 32);
const isMissing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === "ENOENT";

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Only pages served from this computer may use the API. Without this check, a website open
 * in the same browser could try to read or replace the data file.
 */
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
const assertLocal = (req: IncomingMessage) => {
  const host = req.headers.host ?? "";
  if (!LOCAL.has(host.replace(/:\d+$/, ""))) throw new HttpError(403, "Open the app at localhost.");
  const origin = req.headers.origin;
  if (origin && origin !== `http://${host}`) throw new HttpError(403, "Requests from other sites aren't allowed.");
};

const readBody = async (req: IncomingMessage) => {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > MAX_BYTES) throw new HttpError(413, "That's too much data to save.");
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
};

/** The app's storage: reads and writes the data file, and keeps copies of it. */
export const createApi = (dataDir: string) => {
  const file = join(dataDir, DATA_FILE);
  const backups = join(dataDir, BACKUPS);

  const read = async () => {
    try {
      const text = await readFile(file, "utf8");
      return { text, tag: tagOf(text) };
    } catch (e) {
      if (isMissing(e)) return { text: "", tag: NO_FILE };
      throw e;
    }
  };

  /** Copies the data file. Without a reason, at most one copy a day. */
  const backUp = async (req: IncomingMessage, reason = "") => {
    const sent = String(req.headers["x-local-time"] ?? "");
    const at = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(sent) ? sent : new Date().toISOString().slice(0, 19);
    const label = reason ? `${at.replace("T", "-").replaceAll(":", "")}-${reason}` : at.slice(0, 10);
    const name = DATA_FILE.replace(".json", `-${label}.json`);
    await mkdir(backups, { recursive: true });
    const existing = (await readdir(backups)).filter((f) => f.endsWith(".json")).sort();
    if (existing.includes(name)) return;
    try {
      await copyFile(file, join(backups, name));
    } catch (e) {
      if (isMissing(e)) return; // Nothing saved yet, so nothing to copy.
      throw e;
    }
    for (const old of [...existing, name].sort().slice(0, -KEEP_BACKUPS)) await rm(join(backups, old));
  };

  /** Writes a new file beside the old one, then swaps it in, so a crash can't leave half a file. */
  const write = async (text: string) => {
    await mkdir(dataDir, { recursive: true });
    const temp = join(dataDir, `.${DATA_FILE}.${randomUUID().slice(0, 8)}.tmp`);
    try {
      const handle = await open(temp, "w");
      try {
        await handle.writeFile(text, "utf8");
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temp, file);
    } catch (e) {
      await rm(temp, { force: true });
      throw e;
    }
  };

  // One request at a time touches the file, so two tabs can't overwrite each other.
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const result = queue.then(work, work);
    queue = result.catch(() => {});
    return result;
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    assertLocal(req);
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (path === "/api/data" && req.method === "GET") {
      const { text, tag } = await inTurn(read);
      res.setHeader("ETag", `"${tag}"`);
      if (req.headers["if-none-match"] === `"${tag}"`) {
        res.writeHead(304).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(text);
      return;
    }
    if (path === "/api/data" && req.method === "PUT") {
      const text = await readBody(req);
      try {
        const data = JSON.parse(text) as { changes?: unknown };
        if (!Array.isArray(data?.changes)) throw new Error();
      } catch {
        throw new HttpError(400, "That isn't the app's data, so it wasn't saved.");
      }
      const tag = await inTurn(async () => {
        if (req.headers["if-match"] !== `"${(await read()).tag}"`) return null;
        await backUp(req); // The first save each day keeps a copy of how things stood before it.
        await write(text);
        return tagOf(text);
      });
      if (!tag) throw new HttpError(412, "The data file changed since it was last read.");
      res.setHeader("ETag", `"${tag}"`);
      res.writeHead(204).end();
      return;
    }
    if (path === "/api/backup" && req.method === "POST") {
      const reason = new URL(req.url!, "http://localhost").searchParams.get("reason") ?? "";
      if (!/^[a-z-]{1,40}$/.test(reason)) throw new HttpError(400, "Give a short reason for the backup.");
      await inTurn(() => backUp(req, reason));
      res.writeHead(204).end();
      return;
    }
    throw new HttpError(404, "Not found.");
  };

  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      await handle(req, res);
    } catch (e) {
      let status = 500;
      let message = "The app couldn't use its data file.";
      const code = (e as NodeJS.ErrnoException)?.code;
      if (e instanceof HttpError) ({ status, message } = e);
      else if (code === "EACCES" || code === "EPERM" || code === "EROFS") message = "The app isn't allowed to write to its data folder. Check the folder's permissions.";
      else if (code === "ENOSPC") message = "The disk is full, so the app can't save.";
      if (status === 500) console.error(e);
      if (!res.headersSent) res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: message }));
    }
  };
};
