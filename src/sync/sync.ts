import { APP_NAME, SHEET_NAME } from "../app-name";
import { DEFAULT_SETTINGS, SETTINGS_ID, type Repo } from "../data/repo";
import { getMeta, setMeta } from "../data/db";
import type { Cell, GoogleApi } from "./google-api";
import {
  changeRow,
  completionRow,
  HEADERS,
  lastColumn,
  readChanges,
  readCompletions,
  summaries,
  SUMMARY_TABS,
  TABS,
  type Tab,
} from "./sheet-format";

/** Rows per request, to stay well under Google's recommended 2 MB. */
const CHUNK = 500;
const GRID_ROWS = 2000;

export class AccountMismatch extends Error {
  constructor(
    readonly linked: string,
    readonly used: string,
  ) {
    super(
      `This device is linked to ${linked}, but you signed in as ${used}. Nothing was synced. To switch accounts, disconnect in Settings first.`,
    );
  }
}

export interface SyncResult {
  sheetId: string;
  account: string;
  created: boolean;
  sent: number;
  received: number;
  /** Rows in the sheet that couldn't be read, usually after a hand edit. */
  ignored: number;
}

const all = (tab: Tab) => `${tab}!A2:${lastColumn(tab)}`;

const prepareTabs = async (api: GoogleApi, id: string) => {
  const existing = await api.tabs(id);
  const byTitle = new Map(existing.map((t) => [t.title, t.sheetId]));
  const missing = TABS.filter((t) => !byTitle.has(t));
  if (missing.length) {
    const used = new Set(existing.map((t) => t.sheetId));
    let next = 101;
    const requests: unknown[] = [];
    for (const tab of missing) {
      while (used.has(next)) next += 1;
      const sheetId = next;
      used.add(sheetId);
      const columnCount = HEADERS[tab].length;
      requests.push(
        {
          addSheet: {
            properties: {
              sheetId,
              title: tab,
              index: TABS.indexOf(tab),
              gridProperties: { rowCount: GRID_ROWS, columnCount, frozenRowCount: 1 },
            },
          },
        },
        {
          repeatCell: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
            cell: { userEnteredFormat: { textFormat: { bold: true } } },
            fields: "userEnteredFormat.textFormat.bold",
          },
        },
        {
          addProtectedRange: {
            protectedRange: {
              range: { sheetId },
              description: `${APP_NAME} manages this tab. Make changes in the app.`,
              warningOnly: true,
            },
          },
        },
      );
    }
    // A new spreadsheet comes with one empty tab. Remove it, but only from a sheet with none of ours.
    if (missing.length === TABS.length && existing.length === 1) {
      requests.push({ deleteSheet: { sheetId: existing[0]!.sheetId } });
    }
    await api.restructure(id, requests);
  }
  await api.write(id, TABS.map((tab) => ({ range: `${tab}!A1`, values: [[...HEADERS[tab]]] })));
};

/**
 * Two-way sync. History rows are only ever added and each has a unique id, so an
 * interrupted sync is finished by the next one without losing or repeating anything.
 */
export const syncNow = async (repo: Repo, api: GoogleApi): Promise<SyncResult> => {
  const { db } = repo;
  const account = await api.account();
  const linked = await getMeta<string>(db, "account");
  if (linked && linked !== account) throw new AccountMismatch(linked, account);

  // Find the sheet: the one used last, else one made on another device, else a new one.
  let sheetId = (await getMeta<string>(db, "sheetId")) ?? null;
  let created = false;
  if (sheetId && !(await api.isUsable(sheetId))) sheetId = null;
  sheetId ??= await api.findSheet();
  if (!sheetId) {
    sheetId = await api.createSheet(SHEET_NAME);
    created = true;
  }
  await setMeta(db, "account", account);
  await setMeta(db, "sheetId", sheetId);
  await prepareTabs(api, sheetId);

  // Bring in what other devices added.
  const [changeCells = [], completionCells = []] = await api.read(sheetId, [all("Changes"), all("Completions")]);
  const remoteChanges = readChanges(changeCells);
  const remoteCompletions = readCompletions(completionCells);
  const received = await repo.merge({ changes: remoteChanges.rows, completions: remoteCompletions.rows }, 1);

  // Send what the sheet doesn't have, which also restores rows deleted from it by hand.
  const inSheet = new Set([...remoteChanges.rows, ...remoteCompletions.rows].map((r) => r.id));
  const [goals, milestones, tasks, changes, completions, settings] = await Promise.all([
    db.goals.toArray(),
    db.milestones.toArray(),
    db.tasks.toArray(),
    db.changes.orderBy("clock").toArray(),
    db.completions.orderBy("clock").toArray(),
    db.settings.get(SETTINGS_ID),
  ]);
  const names = new Map([...goals, ...milestones, ...tasks].map((r) => [r.id, r.title]));
  const push = async (tab: Tab, rows: Cell[][]) => {
    for (let i = 0; i < rows.length; i += CHUNK) {
      await api.append(sheetId, `${tab}!A1:${lastColumn(tab)}1`, rows.slice(i, i + CHUNK));
    }
  };
  const newChanges = changes.filter((c) => !inSheet.has(c.id));
  const newCompletions = completions.filter((c) => !inSheet.has(c.id));
  await push("Changes", newChanges.map((c) => changeRow(c, names.get(c.entityId) ?? "Settings")));
  await push("Completions", newCompletions.map((c) => completionRow(c, names.get(c.taskId) ?? "")));
  await db.changes.where("id").anyOf(changes.map((c) => c.id)).modify({ synced: 1 });
  await db.completions.where("id").anyOf(completions.map((c) => c.id)).modify({ synced: 1 });

  // Rewrite the readable tabs, then clear any leftover rows below them.
  const views = summaries({
    goals,
    milestones,
    tasks,
    changes,
    completions,
    today: repo.today(),
    weekStart: (settings ?? DEFAULT_SETTINGS).weekStart,
  });
  // Summaries are capped to fit their tab. The full data is in Changes either way.
  for (const tab of SUMMARY_TABS) views[tab] = views[tab].slice(0, GRID_ROWS - 2);
  await api.write(
    sheetId,
    SUMMARY_TABS.filter((t) => views[t].length).map((t) => ({ range: `${t}!A2`, values: views[t] })),
  );
  await api.clear(sheetId, SUMMARY_TABS.map((t) => `${t}!A${views[t].length + 2}:${lastColumn(t)}`));

  await setMeta(db, "lastSync", new Date().toISOString());
  return {
    sheetId,
    account,
    created,
    sent: newChanges.length + newCompletions.length,
    received: received.changes + received.completions,
    ignored: remoteChanges.ignored + remoteCompletions.ignored,
  };
};

/** Unlinks this device. Data stays here and in the Sheet. */
export const unlink = async (repo: Repo) => {
  await repo.db.meta.bulkDelete(["account", "sheetId", "lastSync"]);
  await repo.db.changes.toCollection().modify({ synced: 0 });
  await repo.db.completions.toCollection().modify({ synced: 0 });
};
