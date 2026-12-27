/** Thin client for the few Drive and Sheets calls the app makes. */
const DRIVE = "https://www.googleapis.com/drive/v3";
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
const SHEET_TYPE = "application/vnd.google-apps.spreadsheet";
const MARK = { key: "waypointData", value: "1" };

export type Cell = string | number;
export interface TabInfo {
  title: string;
  sheetId: number;
}

export class GoogleError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const explain = (status: number, reason: string, message: string): string => {
  if (status === 401) return "Your Google sign-in expired. Press Sync to sign in again.";
  if (reason === "SERVICE_DISABLED" || reason === "accessNotConfigured") {
    const api = /sheets/i.test(message) ? "Google Sheets API" : "Google Drive API";
    return `The ${api} isn't turned on in your Google Cloud project. Turn it on, wait a minute, then sync again.`;
  }
  if (reason === "storageQuotaExceeded") return "Your Google Drive is full, so the sheet couldn't be saved.";
  if (status === 429) return "Google is limiting requests right now. Wait a minute, then sync again.";
  if (status >= 500) return "Google had a problem. Try syncing again shortly.";
  return `Google refused the request: ${message || `error ${status}`}`;
};

export class GoogleApi {
  constructor(
    private readonly token: string,
    private readonly fetcher: typeof fetch = (...args) => fetch(...args),
    private readonly wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  private async call<T>(url: string, init: { method?: string; body?: unknown; retry?: boolean } = {}): Promise<T> {
    const { method = "GET", body, retry = true } = init;
    for (let attempt = 0; ; attempt += 1) {
      let response: Response;
      try {
        response = await this.fetcher(url, {
          method,
          headers: {
            Authorization: `Bearer ${this.token}`,
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
      } catch {
        throw new GoogleError("Couldn't reach Google. Your changes are saved here and will sync next time.", 0);
      }
      if (response.ok) return (response.status === 204 ? undefined : await response.json()) as T;

      const detail = (await response.json().catch(() => null)) as {
        error?: { message?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] };
      } | null;
      const error = detail?.error;
      const reason = error?.details?.find((d) => d.reason)?.reason ?? error?.errors?.[0]?.reason ?? "";
      const busy =
        response.status === 429 ||
        response.status >= 500 ||
        reason === "rateLimitExceeded" ||
        reason === "userRateLimitExceeded";
      if (busy && retry && attempt < 3) {
        await this.wait(2 ** attempt * 1000 + Math.random() * 500);
        continue;
      }
      throw new GoogleError(explain(response.status, reason, error?.message ?? ""), response.status);
    }
  }

  async account(): Promise<string> {
    const r = await this.call<{ user: { emailAddress?: string; displayName?: string } }>(
      `${DRIVE}/about?fields=user(emailAddress,displayName)`,
    );
    return r.user.emailAddress ?? r.user.displayName ?? "Google account";
  }

  /** False if the file is gone, in the trash, or no longer open to this app. */
  async isUsable(id: string): Promise<boolean> {
    try {
      const file = await this.call<{ trashed?: boolean }>(
        `${DRIVE}/files/${encodeURIComponent(id)}?fields=id,trashed`,
      );
      return !file.trashed;
    } catch (e) {
      if (e instanceof GoogleError && e.status === 404) return false;
      throw e;
    }
  }

  /** The app's sheet, found by a private mark, so renaming or moving it is fine. */
  async findSheet(): Promise<string | null> {
    const q = `appProperties has { key='${MARK.key}' and value='${MARK.value}' } and mimeType='${SHEET_TYPE}' and trashed=false`;
    const params = new URLSearchParams({ q, fields: "files(id,createdTime)", orderBy: "createdTime", pageSize: "10" });
    const r = await this.call<{ files: { id: string }[] }>(`${DRIVE}/files?${params}`);
    return r.files[0]?.id ?? null;
  }

  async createSheet(name: string): Promise<string> {
    const r = await this.call<{ id: string }>(`${DRIVE}/files?fields=id`, {
      method: "POST",
      body: { name, mimeType: SHEET_TYPE, appProperties: { [MARK.key]: MARK.value } },
      retry: false, // a repeat could create a second sheet
    });
    return r.id;
  }

  async tabs(id: string): Promise<TabInfo[]> {
    const r = await this.call<{ sheets: { properties: TabInfo }[] }>(
      `${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`,
    );
    return r.sheets.map((s) => s.properties);
  }

  async restructure(id: string, requests: unknown[]) {
    await this.call(`${SHEETS}/${id}:batchUpdate`, { method: "POST", body: { requests }, retry: false });
  }

  async read(id: string, ranges: string[]): Promise<unknown[][][]> {
    const params = new URLSearchParams({ valueRenderOption: "UNFORMATTED_VALUE" });
    for (const range of ranges) params.append("ranges", range);
    const r = await this.call<{ valueRanges: { values?: unknown[][] }[] }>(
      `${SHEETS}/${id}/values:batchGet?${params}`,
    );
    return r.valueRanges.map((v) => v.values ?? []);
  }

  /** RAW input: text starting with "=" stays text and can't run as a formula. */
  async append(id: string, range: string, values: Cell[][]) {
    const params = new URLSearchParams({ valueInputOption: "RAW", insertDataOption: "INSERT_ROWS" });
    await this.call(`${SHEETS}/${id}/values/${encodeURIComponent(range)}:append?${params}`, {
      method: "POST",
      body: { values },
    });
  }

  async write(id: string, data: { range: string; values: Cell[][] }[]) {
    await this.call(`${SHEETS}/${id}/values:batchUpdate`, {
      method: "POST",
      body: { valueInputOption: "RAW", data },
    });
  }

  async clear(id: string, ranges: string[]) {
    await this.call(`${SHEETS}/${id}/values:batchClear`, { method: "POST", body: { ranges } });
  }
}
