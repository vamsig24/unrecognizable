/**
 * An in-memory Drive and Sheets, close enough to the real APIs to catch mistakes:
 * it checks the token, enforces tab sizes, drops trailing blanks on read, and can
 * fail on demand, including after a write has already gone through.
 */
interface Tab {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
  cells: (string | number)[][];
}
interface File {
  id: string;
  name: string;
  trashed: boolean;
  createdTime: number;
  appProperties: Record<string, string>;
  tabs: Tab[];
}
type Failure = { match: RegExp; status: number; reason?: string; afterWrite?: boolean; times?: number };

export class FakeGoogle {
  files: File[] = [];
  account = "me@example.com";
  token = "good-token";
  log: string[] = [];
  failures: Failure[] = [];
  private nextId = 1;

  get file() {
    return this.files.find((f) => !f.trashed)!;
  }
  tab = (title: string, file = this.file) => file.tabs.find((t) => t.title === title)!;
  rows = (title: string) => this.tab(title).cells.slice(1).filter((r) => r.some((c) => c !== ""));

  fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const line = `${method} ${decodeURIComponent(url.pathname)}`;
    this.log.push(line);
    const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    const fail = (status: number, message: string, reason = "") =>
      respond(status, { error: { message, errors: [{ reason }] } });

    const auth = new Headers(init?.headers).get("Authorization");
    if (auth !== `Bearer ${this.token}`) return fail(401, "Invalid Credentials", "authError");

    const failure = this.failures.find((f) => f.match.test(line) && (f.times ?? 1) > 0);
    if (failure) {
      failure.times = (failure.times ?? 1) - 1;
      if (!failure.afterWrite) return fail(failure.status, "Injected failure", failure.reason);
    }
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const result = this.handle(method, url, body);
    if (failure?.afterWrite) throw new TypeError("network dropped");
    return "error" in result ? fail(result.status, result.error) : respond(200, result.ok);
  };

  private handle(method: string, url: URL, body: any): { ok: unknown } | { status: number; error: string } {
    const path = decodeURIComponent(url.pathname);
    if (path === "/drive/v3/about") return { ok: { user: { emailAddress: this.account } } };
    if (path === "/drive/v3/files" && method === "GET") {
      const key = /key='([^']+)' and value='([^']+)'/.exec(url.searchParams.get("q") ?? "")!;
      const files = this.files
        .filter((f) => !f.trashed && f.appProperties[key[1]!] === key[2])
        .sort((a, b) => a.createdTime - b.createdTime);
      return { ok: { files: files.map((f) => ({ id: f.id })) } };
    }
    if (path === "/drive/v3/files" && method === "POST") {
      const id = `sheet-${this.nextId}`;
      this.files.push({
        id,
        name: body.name,
        trashed: false,
        createdTime: this.nextId++,
        appProperties: body.appProperties,
        tabs: [{ sheetId: 0, title: "Sheet1", rowCount: 1000, columnCount: 26, cells: [] }],
      });
      return { ok: { id } };
    }
    let m = /^\/drive\/v3\/files\/(.+)$/.exec(path);
    if (m) {
      const f = this.files.find((x) => x.id === m![1]);
      return f ? { ok: { id: f.id, trashed: f.trashed } } : { status: 404, error: "File not found" };
    }
    m = /^\/v4\/spreadsheets\/([^/:]+)(.*)$/.exec(path);
    const file = m && this.files.find((x) => x.id === m![1]);
    if (!m || !file) return { status: 404, error: "Requested entity was not found." };
    const rest = m[2]!;

    if (rest === "") return { ok: { sheets: file.tabs.map((t) => ({ properties: { sheetId: t.sheetId, title: t.title } })) } };
    if (rest === ":batchUpdate") {
      for (const request of body.requests) {
        if (request.addSheet) {
          const p = request.addSheet.properties;
          if (file.tabs.some((t) => t.title === p.title || t.sheetId === p.sheetId)) return { status: 400, error: "duplicate tab" };
          file.tabs.push({ sheetId: p.sheetId, title: p.title, ...p.gridProperties, cells: [] });
        } else if (request.deleteSheet) {
          file.tabs = file.tabs.filter((t) => t.sheetId !== request.deleteSheet.sheetId);
          if (!file.tabs.length) return { status: 400, error: "You can't remove all the sheets" };
        } else {
          const id = (request.repeatCell?.range ?? request.addProtectedRange?.protectedRange.range)?.sheetId;
          if (!file.tabs.some((t) => t.sheetId === id)) return { status: 400, error: "No grid with that id" };
        }
      }
      return { ok: {} };
    }

    const parse = (range: string) => {
      const r = /^(\w+)!([A-Z])(\d+)(?::([A-Z])(\d+)?)?$/.exec(range);
      const tab = r && file.tabs.find((t) => t.title === r[1]);
      if (!r || !tab) return null;
      const column = (s: string) => s.charCodeAt(0) - 64;
      return { tab, row: Number(r[3]), col: column(r[2]!), endCol: r[4] ? column(r[4]) : column(r[2]!) };
    };
    const bad = (range: string) => ({ status: 400, error: `Unable to parse range: ${range}` });

    if (rest === "/values:batchGet") {
      const out = [];
      for (const range of url.searchParams.getAll("ranges")) {
        const p = parse(range);
        if (!p || p.row > p.tab.rowCount || p.endCol > p.tab.columnCount) return bad(range);
        const values = p.tab.cells.slice(p.row - 1).map((r) => {
          const row = [...r];
          while (row.length && (row.at(-1) === "" || row.at(-1) === undefined)) row.pop();
          return row;
        });
        while (values.length && !values.at(-1)!.length) values.pop();
        out.push(values.length ? { values } : {});
      }
      return { ok: { valueRanges: out } };
    }
    if (rest === "/values:batchUpdate") {
      if (body.valueInputOption !== "RAW") return { status: 400, error: "expected RAW" };
      for (const { range, values } of body.data) {
        const p = parse(range);
        if (!p) return bad(range);
        if (p.row - 1 + values.length > p.tab.rowCount) return { status: 400, error: "exceeds grid limits" };
        values.forEach((row: (string | number)[], i: number) => {
          if (row.length > p.tab.columnCount) throw new Error("too wide");
          p.tab.cells[p.row - 1 + i] = [...row];
        });
        for (let i = 0; i < p.tab.cells.length; i += 1) p.tab.cells[i] ??= [];
      }
      return { ok: {} };
    }
    if (rest === "/values:batchClear") {
      for (const range of body.ranges) {
        const p = parse(range);
        if (!p || p.row > p.tab.rowCount) return bad(range);
        p.tab.cells = p.tab.cells.slice(0, p.row - 1);
      }
      return { ok: {} };
    }
    const append = /^\/values\/(.+):append$/.exec(rest);
    if (append) {
      if (url.searchParams.get("valueInputOption") !== "RAW") return { status: 400, error: "expected RAW" };
      const p = parse(append[1]!);
      if (!p) return bad(append[1]!);
      for (const row of body.values) {
        for (const cell of row) if (String(cell).length > 50_000) return { status: 400, error: "cell too long" };
        p.tab.cells.push([...row]);
      }
      p.tab.rowCount = Math.max(p.tab.rowCount, p.tab.cells.length);
      return { ok: {} };
    }
    return { status: 400, error: `unhandled ${method} ${path}` };
  }
}
