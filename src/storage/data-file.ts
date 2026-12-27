import type { ZodType } from "zod";
import { APP_NAME } from "../app-name";
import type { Day } from "../core/dates";
import { activeCompletions, foldRecord } from "../core/log";
import { currentRule, reviseSchedule } from "../core/schedule";
import {
  changeSchema,
  completionSchema,
  goalSchema,
  milestoneSchema,
  ruleSchema,
  settingsSchema,
  taskSchema,
  type Change,
  type Completion,
  type Entity,
  type Rule,
  type Task,
} from "../core/types";
import { SETTINGS_ID, type Repo } from "../data/repo";

/**
 * The JSON data file.
 *
 * `goals`, `milestones`, `tasks` and `settings` show how things stand now, for people to
 * read and edit. `changes` and `completions` are the full history the app is built from.
 * Where a record differs from what its own history adds up to, someone edited it by hand,
 * and the app logs that as an edit. Files without history work too: what they say, goes.
 */
export class DataFileError extends Error {}

type Raw = Record<string, unknown>;
const schemas = { goal: goalSchema, milestone: milestoneSchema, task: taskSchema, settings: settingsSchema } as const;
const SECTIONS = [
  ["goal", "goals"],
  ["milestone", "milestones"],
  ["task", "tasks"],
] as const;
type Section = (typeof SECTIONS)[number][1];

const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const keyOf = (entity: Entity, id: string) => `${entity}:${id}`;

/** Fields someone wants a record to have. No `id` means a new record, or one matched by title. */
export interface Edit {
  entity: Entity;
  id: string | null;
  fields: Raw;
  /** A schedule written as just its rule. Like in the app, it applies from today. */
  rule?: Rule;
  /** Where it is in the file, for error messages. */
  where: string;
}
export interface LooseCompletion {
  taskId: string;
  date: Day;
  type: "done" | "skip";
  where: string;
}
export interface FileData {
  changes: Change[];
  completions: Completion[];
  edits: Edit[];
  loose: LooseCompletion[];
  /** Records in the file's history that were taken out of its lists by hand. */
  removed: { entity: Entity; id: string }[];
}
export const EMPTY: FileData = { changes: [], completions: [], edits: [], loose: [], removed: [] };

const issue = (where: string, error: { issues: { path: PropertyKey[]; message: string }[] }) => {
  const { path, message } = error.issues[0]!;
  return new DataFileError(`${where}: ${path.length ? `${path.join(".")} – ` : ""}${message}`);
};

/** Reads a data file, a backup from the Google version, or a file written by hand. */
export const parseDataFile = (text: string): FileData => {
  const clean = text.replace(/^\uFEFF/, "").trim(); // Windows Notepad can add an invisible first character.
  if (!clean) return EMPTY;
  let data: unknown;
  try {
    data = JSON.parse(clean);
  } catch (e) {
    throw new DataFileError(`This isn't valid JSON. ${e instanceof Error ? e.message : ""}`.trim());
  }
  const lists = ["goals", "milestones", "tasks", "completions", "changes"];
  if (!isObject(data) || ![...lists, "settings"].some((k) => k in (data as Raw))) {
    throw new DataFileError("This file has no goals, milestones, tasks or completions in it.");
  }
  if (typeof data.version === "number" && data.version > 2) {
    throw new DataFileError(`This file was made by a newer version of ${APP_NAME}.`);
  }
  for (const key of lists) {
    if (data[key] !== undefined && !Array.isArray(data[key])) throw new DataFileError(`“${key}” should be a list, in square brackets.`);
  }
  const list = (key: string) => (data[key] ?? []) as unknown[];

  const changes = list("changes").map((row, i) => {
    const r = changeSchema.safeParse(row);
    if (!r.success) throw issue(`changes, item ${i + 1}`, r.error);
    return r.data;
  });
  const completions: Completion[] = [];
  const loose: LooseCompletion[] = [];
  for (const [i, row] of list("completions").entries()) {
    const where = `completions, item ${i + 1}`;
    if (isObject(row) && row.clock === undefined) {
      const r = completionSchema.pick({ taskId: true, date: true, type: true }).safeParse({ type: "done", ...row });
      if (!r.success) throw issue(where, r.error);
      if (r.data.type === "undo") throw new DataFileError(`${where}: type should be “done” or “skip”.`);
      loose.push({ taskId: r.data.taskId, date: r.data.date, type: r.data.type, where });
      continue;
    }
    const r = completionSchema.safeParse(row);
    if (!r.success) throw issue(where, r.error);
    completions.push(r.data);
  }

  const logs = new Map<string, Change[]>();
  for (const c of changes) {
    const key = keyOf(c.entity, c.entityId);
    const log = logs.get(key);
    if (log) log.push(c);
    else logs.set(key, [c]);
  }
  const recorded = new Map<string, Raw>();
  for (const [key, log] of logs) {
    const record = foldRecord(log[0]!.entity, log[0]!.entityId, log) as Raw | null;
    if (record) recorded.set(key, record);
  }
  // The app writes the default settings until they're changed, so on their own they aren't an edit.
  const settingsKey = keyOf("settings", SETTINGS_ID);
  if (data.changes && !recorded.has(settingsKey)) recorded.set(settingsKey, { id: SETTINGS_ID, weekStart: 1 });

  const edits: Edit[] = [];
  const read = (entity: Entity, raw: unknown, where: string) => {
    if (!isObject(raw)) throw new DataFileError(`${where} should be an object, in curly brackets.`);
    if (raw.id !== undefined && (typeof raw.id !== "string" || !raw.id)) throw new DataFileError(`${where}: id should be text in quotes.`);
    const id = (raw.id as string | undefined) ?? null;
    const base = id ? recorded.get(keyOf(entity, id)) : undefined;
    const given: Raw = { ...raw };
    let rule: Rule | undefined;
    if (entity === "task" && isObject(given.schedule)) {
      const r = ruleSchema.safeParse(given.schedule);
      if (!r.success) throw issue(`${where}, schedule`, r.error);
      if (!base || !same(r.data, currentRule(base as Task))) rule = r.data;
      delete given.schedule;
    }
    const fields: Raw = {};
    for (const [name, schema] of Object.entries(schemas[entity].shape as Record<string, ZodType>)) {
      if (name === "id" || given[name] === undefined) continue;
      const r = schema.safeParse(given[name]);
      if (!r.success) throw issue(where, { issues: r.error.issues.map((x) => ({ ...x, path: [name, ...x.path] })) });
      if (!base || !same(r.data, base[name])) fields[name] = r.data;
    }
    if (entity === "task" && !base && fields.milestoneId === undefined && typeof given.goalId === "string") {
      fields.milestoneId = `${given.goalId}-default`;
    }
    if (!base || rule || Object.keys(fields).length) edits.push({ entity, id, fields, where, ...(rule && { rule }) });
    return id;
  };

  const removed: FileData["removed"] = [];
  for (const [entity, section] of SECTIONS) {
    const listed = new Set<string>();
    for (const [i, raw] of list(section).entries()) {
      const title = isObject(raw) && typeof raw.title === "string" ? ` (“${raw.title}”)` : "";
      const id = read(entity, raw, `${section}, item ${i + 1}${title}`);
      if (id && listed.has(id)) throw new DataFileError(`${section}, item ${i + 1}${title}: another item has the same id.`);
      if (id) listed.add(id);
    }
    if (data[section] === undefined) continue;
    for (const [key, record] of recorded) {
      if (key.startsWith(`${entity}:`) && isListed(recorded, entity, record) && !listed.has(record.id as string)) {
        removed.push({ entity, id: record.id as string });
      }
    }
  }
  if (data.settings) read("settings", { ...(data.settings as Raw), id: SETTINGS_ID }, "settings");
  return { changes, completions, edits, loose, removed };
};

/** Whether a record appears in the readable lists: not deleted, and nor is anything it belongs to. */
const isListed = (records: Map<string, Raw>, entity: Entity, record: Raw): boolean => {
  if (record.deleted) return false;
  const parent =
    entity === "milestone" ? records.get(keyOf("goal", record.goalId as string))
    : entity === "task" ? records.get(keyOf("milestone", record.milestoneId as string))
    : undefined;
  if (entity === "goal" || entity === "settings") return true;
  return parent !== undefined && isListed(records, entity === "task" ? "milestone" : "goal", parent);
};

const records = async (repo: Repo) => {
  const { goals, milestones, tasks, settings } = repo.db;
  const map = new Map<string, Raw>();
  const add = (entity: Entity, rows: object[]) => {
    for (const row of rows as Raw[]) map.set(keyOf(entity, row.id as string), row);
  };
  add("goal", await goals.toArray());
  add("milestone", await milestones.toArray());
  add("task", await tasks.toArray());
  add("settings", await settings.toArray());
  return map;
};

/** The whole data file as text, and the rows in it that weren't in the file before. */
export const serialize = async (repo: Repo) => {
  const { db } = repo;
  return db.transaction("r", [db.goals, db.milestones, db.tasks, db.settings, db.changes, db.completions], async () => {
    const all = await records(repo);
    const changes = await db.changes.orderBy("clock").toArray();
    const completions = await db.completions.orderBy("clock").toArray();
    const readable = (entity: Entity) =>
      [...all]
        .filter(([key, r]) => key.startsWith(`${entity}:`) && isListed(all, entity, r))
        .map(([, { deleted: _, ...rest }]) => rest)
        .sort((a, b) => (a.order as number) - (b.order as number));
    const strip = <T extends { synced: 0 | 1 }>({ synced: _, ...row }: T) => row;
    const { id: _, ...settings } = all.get(keyOf("settings", SETTINGS_ID)) ?? { id: SETTINGS_ID, weekStart: 1 };
    const file = {
      app: "unrecognizable",
      version: 2,
      savedAt: new Date().toISOString(),
      note: "You can edit goals, milestones, tasks, settings and completions here, then reload the app. Leave every id and the changes list as they are.",
      goals: readable("goal"),
      milestones: readable("milestone"),
      tasks: readable("task"),
      settings,
      completions: completions.map(strip),
      changes: changes.map(strip),
    } satisfies Record<Section, unknown> & Raw;
    return {
      text: `${JSON.stringify(file, null, 2)}\n`,
      unsaved: {
        changes: changes.filter((c) => !c.synced).map((c) => c.id),
        completions: completions.filter((c) => !c.synced).map((c) => c.id),
      },
    };
  });
};

export interface ResolvedEdit {
  entity: Entity;
  id: string;
  action: "create" | "edit";
  fields: Raw;
}
export interface ImportPlan {
  changes: Change[];
  completions: Completion[];
  edits: ResolvedEdit[];
  marks: { taskId: string; date: Day; type: "done" | "skip" }[];
  /** Completions whose day or kind was changed by hand: the old one is undone. */
  undo: string[];
}

/** Turns hand edits into exact changes, checking them against what the app will hold. Edits `after` to match. */
const resolveEdits = (edits: Edit[], after: Map<string, Raw>, today: Day): ResolvedEdit[] => {
  const out: ResolvedEdit[] = [];
  const live = (entity: Entity) => [...after].filter(([key, r]) => key.startsWith(`${entity}:`) && !r.deleted).map(([, r]) => r);
  const parentKey = { goal: null, milestone: "goalId", task: "milestoneId", settings: null } as const;
  const put = (edit: ResolvedEdit, record: Raw) => {
    out.push(edit);
    after.set(keyOf(edit.entity, edit.id), record);
  };
  for (const { entity, id: given, fields: written, rule, where } of [...edits].sort((a, b) => ORDER[a.entity] - ORDER[b.entity])) {
    const fields = { ...written };
    const parent = parentKey[entity];
    const siblings = () => live(entity).filter((r) => !parent || r[parent] === fields[parent]);
    if (parent && typeof fields[parent] === "string") {
      const parentEntity = entity === "task" ? "milestone" : "goal";
      const parentId = fields[parent] as string;
      const goalId = parentId.replace(/-default$/, "");
      if (entity === "task" && !after.has(keyOf("milestone", parentId)) && parentId.endsWith("-default") && after.has(keyOf("goal", goalId))) {
        const general = { goalId, title: "General", isDefault: true, order: 0 };
        put({ entity: "milestone", id: parentId, action: "create", fields: general }, milestoneSchema.parse({ ...general, id: parentId }));
      }
      if (!after.has(keyOf(parentEntity, parentId))) {
        throw new DataFileError(`${where}: no ${parentEntity} has the id “${parentId}”.`);
      }
    }
    const id = given ?? (siblings().find((r) => r.title === fields.title)?.id as string | undefined) ?? crypto.randomUUID();
    const current = after.get(keyOf(entity, id));
    if (rule) {
      if (!current) fields.schedule = [{ from: fields.startDate ?? today, rule }];
      else if (!same(rule, currentRule(current as Task))) fields.schedule = reviseSchedule((current as Task).schedule, rule, today);
    }
    if (current) {
      const changed = Object.fromEntries(Object.entries(fields).filter(([k, v]) => !same(v, current[k])));
      if (current.deleted && Object.keys(fields).length) changed.deleted = false;
      if (Object.keys(changed).length) put({ entity, id, action: "edit", fields: changed }, { ...current, ...changed });
      continue;
    }
    const order = siblings().reduce((max, r) => Math.max(max, r.order as number), 0) + 1;
    const full = { ...(entity === "goal" || entity === "task" ? { startDate: today } : {}), ...(entity === "settings" ? {} : { order }), ...fields };
    const record = schemas[entity].safeParse({ ...full, id });
    if (!record.success) throw issue(where, record.error);
    put({ entity, id, action: "create", fields: full }, record.data as Raw);
  }
  return out;
};
const ORDER: Record<Entity, number> = { goal: 0, milestone: 1, task: 2, settings: 3 };

export interface ImportSummary {
  added: Record<"goal" | "milestone" | "task", string[]>;
  updated: Record<"goal" | "milestone" | "task", string[]>;
  removed: Record<"goal" | "milestone" | "task", string[]>;
  settings: boolean;
  /** Days ticked or skipped that the import adds, and ones it takes back. */
  completions: number;
  undone: number;
}

/** Works out what importing some files would do, without changing anything. */
export const planImport = async (repo: Repo, files: FileData[]): Promise<{ plan: ImportPlan; summary: ImportSummary; empty: boolean }> => {
  const { db } = repo;
  const before = await records(repo);
  const haveChanges = await db.changes.toArray();
  const haveCompletions = await db.completions.toArray();
  const fresh = <T extends { id: string }>(rows: T[], have: { id: string }[]) => {
    const known = new Set(have.map((r) => r.id));
    return [...new Map(rows.map((r) => [r.id, r])).values()].filter((r) => !known.has(r.id));
  };
  const changes = fresh(files.flatMap((f) => f.changes), haveChanges);
  const completions = fresh(files.flatMap((f) => f.completions), haveCompletions);

  // How each record will stand once the new history is in.
  const after = new Map(before);
  const touched = new Map(changes.map((c) => [keyOf(c.entity, c.entityId), c]));
  if (touched.size) {
    const logs = new Map<string, Change[]>([...touched.keys()].map((k) => [k, []]));
    for (const c of [...haveChanges, ...changes]) logs.get(keyOf(c.entity, c.entityId))?.push(c);
    for (const [key, c] of touched) {
      const record = foldRecord(c.entity, c.entityId, logs.get(key)!) as Raw | null;
      if (record) after.set(key, record);
    }
  }
  const edits = resolveEdits(files.flatMap((f) => f.edits), after, repo.today());

  const standing = activeCompletions([...haveCompletions, ...completions]);
  const marks: ImportPlan["marks"] = [];
  const undo: string[] = [];
  // Counts rows for the same day, so "any time" tasks can be done twice in one day.
  const wanted = new Map<string, number>();
  const mark = (taskId: string, date: Day, type: "done" | "skip") => {
    const key = `${taskId}:${date}:${type}`;
    const nth = (wanted.get(key) ?? 0) + 1;
    wanted.set(key, nth);
    const have = standing.filter((r) => r.taskId === taskId && r.date === date && r.type === type && !undo.includes(r.id)).length;
    if (nth > have) marks.push({ taskId, date, type });
  };
  const mine = new Map(haveCompletions.map((r) => [r.id, r]));
  const isStanding = new Set(standing.map((r) => r.id));
  for (const row of files.flatMap((f) => f.completions)) {
    const own = mine.get(row.id);
    if (!own || row.type === "undo" || (own.date === row.date && own.type === row.type && own.taskId === row.taskId)) continue;
    if (!isStanding.has(row.id)) continue;
    undo.push(row.id);
    mark(row.taskId, row.date, row.type);
  }
  for (const { taskId, date, type, where } of files.flatMap((f) => f.loose)) {
    if (!after.has(keyOf("task", taskId))) throw new DataFileError(`${where}: no task has the id “${taskId}”.`);
    mark(taskId, date, type);
  }

  const lists = () => ({ goal: [] as string[], milestone: [] as string[], task: [] as string[] });
  const summary: ImportSummary = { added: lists(), updated: lists(), removed: lists(), settings: false, completions: 0, undone: 0 };
  for (const [key, record] of after) {
    const entity = key.slice(0, key.indexOf(":")) as Entity;
    const old = before.get(key);
    if (entity === "settings") {
      summary.settings = !same(old?.weekStart ?? 1, record.weekStart);
      continue;
    }
    if (record.isDefault) continue; // The hidden milestone behind simple habits.
    const wasLive = old !== undefined && isListed(before, entity, old);
    const isLive = isListed(after, entity, record);
    const title = String(record.title);
    if (!wasLive && isLive) summary.added[entity].push(title);
    else if (wasLive && !isLive) summary.removed[entity].push(title);
    else if (isLive && !same(old, record)) summary.updated[entity].push(title);
  }
  const wasStanding = activeCompletions(haveCompletions);
  summary.completions = standing.filter((r) => !mine.has(r.id)).length + marks.length;
  summary.undone = wasStanding.filter((r) => !isStanding.has(r.id)).length + undo.length;
  const plan = { changes, completions, edits, marks, undo };
  return { plan, summary, empty: !changes.length && !completions.length && !edits.length && !marks.length && !undo.length };
};
