import { StorageError, type FileApi } from "../src/storage/file-api";

/** Stands in for the app's server and the data file on disk. */
export class FakeFile implements FileApi {
  text: string | null = null;
  version = 0;
  backups: { reason: string; text: string }[] = [];
  writes = 0;
  down = false;
  /** Runs just before a write, to act as another tab getting in first. */
  beforeWrite: (() => Promise<void> | void) | null = null;

  get tag() {
    return this.text === null ? "none" : `v${this.version}`;
  }
  get data() {
    return JSON.parse(this.text ?? "null");
  }
  /** Someone edits the file by hand. */
  edit(change: (data: any) => void) {
    const data = this.data;
    change(data);
    this.replace(JSON.stringify(data));
  }
  replace(text: string) {
    this.text = text;
    this.version += 1;
  }
  private check() {
    if (this.down) throw new StorageError("The app isn't running");
  }
  async read(tag: string | null) {
    this.check();
    return tag === this.tag ? null : { text: this.text ?? "", tag: this.tag };
  }
  async write(text: string, tag: string) {
    this.check();
    const first = this.beforeWrite;
    this.beforeWrite = null;
    await first?.();
    if (tag !== this.tag) return null;
    this.replace(text);
    this.writes += 1;
    return this.tag;
  }
  async backUp(reason: string) {
    this.check();
    if (this.text !== null) this.backups.push({ reason, text: this.text });
  }

  /** The same file, answering the way the real server does. */
  fetch = async (path: string, init: RequestInit = {}): Promise<Response> => {
    if (this.down) throw new TypeError("Failed to fetch");
    const headers = init.headers as Record<string, string>;
    const etag = () => ({ ETag: `"${this.tag}"` });
    if (path.startsWith("/api/backup")) {
      await this.backUp(new URL(path, "http://localhost").searchParams.get("reason")!);
      return new Response(null, { status: 204 });
    }
    if (path !== "/api/data") throw new Error(`Unexpected request: ${path}`);
    if (init.method === "PUT") {
      const saved = await this.write(init.body as string, headers["If-Match"]!.replaceAll('"', ""));
      return saved ? new Response(null, { status: 204, headers: etag() }) : new Response("{}", { status: 412 });
    }
    if (headers["If-None-Match"] === `"${this.tag}"`) return new Response(null, { status: 304, headers: etag() });
    return new Response(this.text ?? "", { headers: etag() });
  };
}
