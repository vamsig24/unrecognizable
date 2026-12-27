import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApi } from "../server/api";

let dir: string;
let server: Server;
let port: number;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "data-"));
  const api = createApi(dir);
  server = createServer((req, res) => void api(req, res)).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  port = (server.address() as AddressInfo).port;
});
afterEach(async () => {
  await new Promise((done) => server.close(done));
  await rm(dir, { recursive: true });
});

const send = (method: string, path: string, headers: Record<string, string> = {}, body?: string) =>
  new Promise<{ status: number; tag: string; body: string }>((done, fail) => {
    const req = request({ port, host: "127.0.0.1", method, path, headers: { Host: `localhost:${port}`, ...headers } }, (res) => {
      let text = "";
      res.on("data", (d) => (text += d)).on("end", () => done({ status: res.statusCode!, tag: String(res.headers.etag ?? ""), body: text }));
    });
    req.on("error", fail).end(body);
  });
const doc = (title: string) => JSON.stringify({ goals: [{ title }], changes: [] });
const at = (day: string) => ({ "X-Local-Time": `${day}T14:30:05` });

describe("the data file on disk", () => {
  it("starts empty, saves, and reads back exactly what was saved", async () => {
    const empty = await send("GET", "/api/data");
    expect(empty).toMatchObject({ status: 200, body: "", tag: '"none"' });
    const saved = await send("PUT", "/api/data", { "If-Match": empty.tag }, doc("Läufe 10 km ✓"));
    expect(saved.status).toBe(204);
    expect(await readFile(join(dir, "unrecognizable.json"), "utf8")).toBe(doc("Läufe 10 km ✓"));
    expect(await send("GET", "/api/data")).toMatchObject({ body: doc("Läufe 10 km ✓"), tag: saved.tag });
    expect((await send("GET", "/api/data", { "If-None-Match": saved.tag })).status).toBe(304);
    expect((await readdir(dir)).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });
  it("won't save over a file that changed, and lets only one of many saves at once win", async () => {
    await writeFile(join(dir, "unrecognizable.json"), doc("Edited by hand"));
    expect((await send("PUT", "/api/data", { "If-Match": '"none"' }, doc("Old tab"))).status).toBe(412);
    const { tag } = await send("GET", "/api/data");
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => send("PUT", "/api/data", { "If-Match": tag }, doc(`Tab ${i}`))));
    expect(results.filter((r) => r.status === 204)).toHaveLength(1);
    expect(results.filter((r) => r.status === 412)).toHaveLength(7);
  });
  it("refuses anything that isn't the app's data", async () => {
    for (const bad of ["", "not json", "[]", "null", '{"goals":[]}']) {
      expect((await send("PUT", "/api/data", { "If-Match": '"none"' }, bad)).status).toBe(400);
    }
    expect(await readdir(dir)).toEqual([]);
  });
  it("keeps one copy a day, copies on request, and drops the oldest", async () => {
    let { tag } = await send("PUT", "/api/data", { "If-Match": '"none"', ...at("2026-01-01") }, doc("one"));
    ({ tag } = await send("PUT", "/api/data", { "If-Match": tag, ...at("2026-01-02") }, doc("two")));
    ({ tag } = await send("PUT", "/api/data", { "If-Match": tag, ...at("2026-01-02") }, doc("three")));
    await send("POST", "/api/backup?reason=before-import", at("2026-01-02"));
    const backups = join(dir, "backups");
    expect((await readdir(backups)).sort()).toEqual(["unrecognizable-2026-01-02-143005-before-import.json", "unrecognizable-2026-01-02.json"]);
    expect(await readFile(join(backups, "unrecognizable-2026-01-02.json"), "utf8")).toBe(doc("one"));
    for (let i = 0; i < 65; i += 1) {
      const day = new Date(Date.UTC(2026, 1, 1 + i)).toISOString().slice(0, 10);
      ({ tag } = await send("PUT", "/api/data", { "If-Match": tag, ...at(day) }, doc(day)));
    }
    const names = (await readdir(backups)).sort();
    expect(names).toHaveLength(60);
    expect(names.at(-1)).toBe("unrecognizable-2026-04-06.json");
    expect((await send("POST", "/api/backup?reason=../../etc")).status).toBe(400);
  });
  it("turns away other websites", async () => {
    await writeFile(join(dir, "unrecognizable.json"), doc("Private"));
    const { tag } = await send("GET", "/api/data");
    expect((await send("GET", "/api/data", { Host: `evil.example:${port}` })).status).toBe(403);
    expect((await send("GET", "/api/data", { Host: "localhost.evil.example" })).status).toBe(403);
    for (const Origin of ["https://evil.example", "null", "http://localhost:9999"]) {
      expect((await send("PUT", "/api/data", { "If-Match": tag, Origin }, doc("Hacked"))).status).toBe(403);
    }
    expect((await send("PUT", "/api/data", { "If-Match": tag, Origin: `http://localhost:${port}` }, doc("Mine"))).status).toBe(204);
  });
});
