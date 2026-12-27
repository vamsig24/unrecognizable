/** The app's small server isn't answering, or it couldn't use the file. Nothing is lost: see `store.ts`. */
export class StorageError extends Error {}

export interface FileApi {
  /** The file's text and a tag that changes whenever the file does. Null if it still matches `tag`. */
  read(tag: string | null): Promise<{ text: string; tag: string } | null>;
  /** Saves only if the file still matches `tag`. Returns its new tag, or null if something else changed it. */
  write(text: string, tag: string): Promise<string | null>;
  /** Keeps a copy of the file in the backups folder. */
  backUp(reason: string): Promise<void>;
}

/** Names the backup copies by the clock on the wall, which a container doesn't know. */
const localTime = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
};

const call = async (path: string, init: RequestInit): Promise<Response> => {
  let res: Response;
  try {
    res = await fetch(path, { cache: "no-store", ...init, headers: { ...init.headers, "X-Local-Time": localTime() } });
  } catch {
    throw new StorageError("The app isn't running, so changes can't reach the file. Start it again and they'll be saved.");
  }
  if (res.ok || res.status === 304 || res.status === 412) return res;
  const reason = await res.json().then((b: { error?: string }) => b.error, () => undefined);
  throw new StorageError(reason ?? "The app couldn't use its data file.");
};
const tagIn = (res: Response) => (res.headers.get("ETag") ?? "").replaceAll('"', "");

export const fileApi: FileApi = {
  async read(tag) {
    const res = await call("/api/data", { headers: tag ? { "If-None-Match": `"${tag}"` } : {} });
    return res.status === 304 ? null : { text: await res.text(), tag: tagIn(res) };
  },
  async write(text, tag) {
    const res = await call("/api/data", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-Match": `"${tag}"` },
      body: text,
    });
    return res.status === 412 ? null : tagIn(res);
  },
  async backUp(reason) {
    await call(`/api/backup?reason=${encodeURIComponent(reason)}`, { method: "POST" });
  },
};
