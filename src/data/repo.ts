import { addDays, dayOf, type Day } from "../core/dates";
import { activeCompletions, foldRecord, maxClock, nextClock } from "../core/log";
import { currentRule } from "../core/schedule";
import type { ImportPlan } from "../storage/data-file";
import {
  completionSchema,
  goalSchema,
  milestoneSchema,
  settingsSchema,
  taskSchema,
  type Action,
  type Change,
  type Completion,
  type Entity,
  type Goal,
  type Milestone,
  type Pause,
  type Settings,
  type Task,
} from "../core/types";
import { getMeta, setMeta, type AppDb } from "./db";

const schemas = {
  goal: goalSchema,
  milestone: milestoneSchema,
  task: taskSchema,
  settings: settingsSchema,
} as const;
const tableFor = (db: AppDb, entity: Entity) =>
  ({ goal: db.goals, milestone: db.milestones, task: db.tasks, settings: db.settings })[entity] as
    | AppDb["goals"]
    | AppDb["milestones"]
    | AppDb["tasks"]
    | AppDb["settings"];

const uid = () => crypto.randomUUID();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const SETTINGS_ID = "settings";
export const DEFAULT_SETTINGS: Settings = { id: SETTINGS_ID, weekStart: 1 };

type Fields<T> = Partial<Omit<T, "id">>;
export type NewGoal = Fields<Goal> & Pick<Goal, "title" | "startDate">;
export type NewMilestone = Fields<Milestone> & Pick<Milestone, "goalId" | "title">;
export type NewTask = Fields<Task> & Pick<Task, "milestoneId" | "title" | "schedule" | "startDate">;

/** Every write to the app's data goes through here, so history can't be skipped. */
export class Repo {
  constructor(
    readonly db: AppDb,
    private readonly now: () => Date = () => new Date(),
  ) {}

  today = (): Day => dayOf(this.now());

  private tables() {
    const { goals, milestones, tasks, settings, changes, completions, meta } = this.db;
    return [goals, milestones, tasks, settings, changes, completions, meta];
  }

  /** Stamps for a new row. Call inside a transaction. */
  private async stamp() {
    let device = await getMeta<string>(this.db, "device");
    if (!device) {
      device = uid().slice(0, 8);
      await setMeta(this.db, "device", device);
    }
    const now = this.now();
    const clock = nextClock((await getMeta<string>(this.db, "clock")) ?? "", device, now.getTime());
    await setMeta(this.db, "clock", clock);
    return { id: uid(), clock, at: now.toISOString(), device };
  }

  /** Saves changed fields and logs what changed. Does nothing if nothing changed. */
  private async save(entity: Entity, id: string, action: Action, next: Record<string, unknown>) {
    return this.db.transaction("rw", this.tables(), async () => {
      const table = tableFor(this.db, entity) as AppDb["goals"];
      const before = (await table.get(id)) as Record<string, unknown> | undefined;
      const record = schemas[entity].parse({ ...before, ...next, id }) as Record<string, unknown>;
      const fields: Change["fields"] = {};
      for (const key of Object.keys(record)) {
        if (key === "id" || (before && same(before[key], record[key]))) continue;
        fields[key] = before ? { from: before[key], to: record[key] } : { to: record[key] };
      }
      if (!Object.keys(fields).length) return false;
      await this.db.changes.add({
        ...(await this.stamp()),
        entity,
        entityId: id,
        action,
        fields,
        synced: 0,
      });
      await table.put(record as Goal);
      return true;
    });
  }

  private async nextOrder(rows: { order: number }[]) {
    return rows.reduce((max, r) => Math.max(max, r.order), 0) + 1;
  }

  // Goals
  async createGoal(input: NewGoal) {
    const id = uid();
    const order = await this.nextOrder(await this.db.goals.toArray());
    await this.save("goal", id, "create", { order, ...input });
    return id;
  }
  editGoal = (id: string, fields: Fields<Goal>) => this.save("goal", id, "edit", fields);
  completeGoal = (id: string) => this.save("goal", id, "complete", { completedOn: this.today() });
  archiveGoal = (id: string) => this.save("goal", id, "archive", { archivedOn: this.today() });
  deleteGoal = (id: string) => this.save("goal", id, "delete", { deleted: true });
  undeleteGoal = (id: string) => this.save("goal", id, "undelete", { deleted: false });

  /** Days spent closed become a pause, so coming back doesn't show them as missed. */
  private closedSpell(pauses: Pause[], since: Day | null): Pause[] {
    const from = since && addDays(since, 1);
    const to = addDays(this.today(), -1);
    return from && from <= to ? [...pauses, { from, to }] : pauses;
  }
  async reopenGoal(id: string) {
    const g = await this.db.goals.get(id);
    if (!g) return;
    await this.save("goal", id, "reopen", {
      completedOn: null,
      pauses: this.closedSpell(g.pauses, g.completedOn),
    });
  }
  async restoreGoal(id: string) {
    const g = await this.db.goals.get(id);
    if (!g) return;
    await this.save("goal", id, "restore", {
      archivedOn: null,
      pauses: this.closedSpell(g.pauses, g.archivedOn),
    });
  }

  // Milestones
  async createMilestone(input: NewMilestone) {
    const id = uid();
    const siblings = await this.db.milestones.where("goalId").equals(input.goalId).toArray();
    await this.save("milestone", id, "create", { order: await this.nextOrder(siblings), ...input });
    return id;
  }
  editMilestone = (id: string, fields: Fields<Milestone>) => this.save("milestone", id, "edit", fields);
  completeMilestone = (id: string) =>
    this.save("milestone", id, "complete", { completedOn: this.today() });
  deleteMilestone = (id: string) => this.save("milestone", id, "delete", { deleted: true });
  undeleteMilestone = (id: string) => this.save("milestone", id, "undelete", { deleted: false });
  async reopenMilestone(id: string) {
    const m = await this.db.milestones.get(id);
    if (!m) return;
    await this.save("milestone", id, "reopen", {
      completedOn: null,
      pauses: this.closedSpell(m.pauses, m.completedOn),
    });
  }
  /** The hidden milestone for tasks added straight to a goal. Same id on every device. */
  async defaultMilestone(goalId: string) {
    const id = `${goalId}-default`;
    const existing = await this.db.milestones.get(id);
    if (!existing) {
      await this.save("milestone", id, "create", { goalId, title: "General", isDefault: true, order: 0 });
    }
    return id;
  }

  // Tasks
  async createTask(input: NewTask) {
    const id = uid();
    const siblings = await this.db.tasks.where("milestoneId").equals(input.milestoneId).toArray();
    await this.save("task", id, "create", { order: await this.nextOrder(siblings), ...input });
    return id;
  }
  editTask = (id: string, fields: Fields<Task>) => this.save("task", id, "edit", fields);
  deleteTask = (id: string) => this.save("task", id, "delete", { deleted: true });
  undeleteTask = (id: string) => this.save("task", id, "undelete", { deleted: false });
  async pauseTask(id: string) {
    const t = await this.db.tasks.get(id);
    if (!t || t.pauses.some((p) => p.to === null)) return;
    await this.save("task", id, "pause", { pauses: [...t.pauses, { from: this.today(), to: null }] });
  }
  async resumeTask(id: string) {
    const t = await this.db.tasks.get(id);
    if (!t) return;
    const yesterday = addDays(this.today(), -1);
    const pauses = t.pauses
      .map((p) => (p.to === null ? { from: p.from, to: yesterday } : p))
      .filter((p) => p.from <= p.to!);
    await this.save("task", id, "resume", { pauses });
  }

  /** Moves an item one place up or down among its siblings, changing only that item. */
  async move(entity: "milestone" | "task", id: string, direction: -1 | 1, siblingIds: string[]) {
    const table = tableFor(this.db, entity) as AppDb["tasks"];
    const rows = (await table.bulkGet(siblingIds)).filter((r) => r !== undefined);
    const index = rows.findIndex((r) => r.id === id);
    const past = rows[index + direction];
    if (index < 0 || !past) return;
    // Two devices can hand out the same position. Renumber if that has happened.
    if (new Set(rows.map((r) => r.order)).size < rows.length) {
      const ids = rows.map((r) => r.id);
      ids.splice(index + direction, 0, ...ids.splice(index, 1));
      for (const [i, rowId] of ids.entries()) await this.save(entity, rowId, "reorder", { order: i + 1 });
      return;
    }
    const beyond = rows[index + 2 * direction];
    const order = beyond ? (past.order + beyond.order) / 2 : past.order + direction;
    await this.save(entity, id, "reorder", { order });
  }

  saveSettings = (fields: Fields<Settings>) =>
    this.save("settings", SETTINGS_ID, "edit", { ...fields });

  // Completions: kept apart from edits, and undone by adding a row.
  private async addCompletion(row: Pick<Completion, "taskId" | "date" | "type"> & { ref?: string }) {
    await this.db.completions.add({
      ...completionSchema.parse({ ...(await this.stamp()), ...row }),
      synced: 0,
    });
  }

  /** Sets a day to done, skipped, or neither. */
  async mark(taskId: string, date: Day, state: "done" | "skip" | null) {
    await this.db.transaction("rw", this.tables(), async () => {
      const rows = await this.db.completions.where("taskId").equals(taskId).toArray();
      const standing = activeCompletions(rows).filter((r) => r.date === date);
      if (state && standing.length > 0 && standing.every((r) => r.type === state)) return;
      for (const row of standing) {
        await this.addCompletion({ taskId, date, type: "undo", ref: row.id });
      }
      if (state) await this.addCompletion({ taskId, date, type: state });
    });
  }

  /** Adds one more completion today. Used for "any time, N times" tasks. */
  async addOne(taskId: string) {
    await this.db.transaction("rw", this.tables(), () =>
      this.addCompletion({ taskId, date: this.today(), type: "done" }),
    );
  }

  async undoCompletion(id: string) {
    await this.db.transaction("rw", this.tables(), async () => {
      const row = await this.db.completions.get(id);
      if (!row || row.type === "undo") return;
      if (await this.db.completions.where("taskId").equals(row.taskId).filter((r) => r.ref === id).count()) return;
      await this.addCompletion({ taskId: row.taskId, date: row.date, type: "undo", ref: id });
    });
  }

  /** Undoes the latest completion of a one-time or flexible task. */
  async undoLast(taskId: string) {
    const rows = await this.db.completions.where("taskId").equals(taskId).toArray();
    const last = activeCompletions(rows).sort((a, b) => (a.clock < b.clock ? -1 : 1)).at(-1);
    if (last) await this.undoCompletion(last.id);
  }

  // The data file

  /** Adds history rows, then rebuilds the records they affect. Rows already here are ignored. */
  private async merge(incoming: { changes: Change[]; completions: Completion[] }) {
    const { changes, completions } = this.db;
    const fresh = async <T extends { id: string }>(table: { bulkGet(ids: string[]): PromiseLike<unknown[]> }, rows: T[]) => {
      const known = await table.bulkGet(rows.map((r) => r.id));
      return rows.filter((_, i) => known[i] === undefined).map((r) => ({ ...r, synced: 0 as const }));
    };
    const newChanges = await fresh(changes, incoming.changes);
    const newCompletions = await fresh(completions, incoming.completions);
    await changes.bulkAdd(newChanges);
    await completions.bulkAdd(newCompletions);
    const touched = new Map(newChanges.map((c) => [`${c.entity}:${c.entityId}`, c]));
    for (const { entity, entityId } of touched.values()) {
      const log = await changes.where("[entity+entityId]").equals([entity, entityId]).toArray();
      const record = foldRecord(entity, entityId, log);
      if (record) await (tableFor(this.db, entity) as AppDb["goals"]).put(record as Goal);
    }
    await this.catchUpClock([...newChanges, ...newCompletions]);
  }
  private async catchUpClock(rows: { clock: string }[]) {
    const last = (await getMeta<string>(this.db, "clock")) ?? "";
    const seen = maxClock(rows.map((r) => r.clock), last);
    if (seen > last) await setMeta(this.db, "clock", seen);
  }

  /** Carries out an import worked out by `planImport`. Every change it makes is logged. */
  async applyImport({ changes, completions, edits, marks, undo }: ImportPlan, removed: { entity: Entity; id: string }[] = []) {
    await this.db.transaction("rw", this.tables(), async () => {
      await this.merge({ changes, completions });
      for (const { entity, id, action, fields } of edits) await this.save(entity, id, action, fields);
      for (const id of undo) await this.undoCompletion(id);
      for (const { taskId, date, type } of marks) await this.addCompletion({ taskId, date, type });
      for (const { entity, id } of removed) await this.save(entity, id, "delete", { deleted: true });
    });
  }

  /**
   * Makes this browser match the data file. Only rows that never reached the file are kept,
   * so replacing the file with an older copy really does go back to it.
   */
  async loadFile(file: { changes: Change[]; completions: Completion[] }) {
    const { goals, milestones, tasks, settings, changes, completions } = this.db;
    await this.db.transaction("rw", this.tables(), async () => {
      const keptChanges = await changes.where("synced").equals(0).toArray();
      const keptCompletions = await completions.where("synced").equals(0).toArray();
      for (const table of [goals, milestones, tasks, settings, changes, completions]) await table.clear();
      await changes.bulkPut([...keptChanges, ...file.changes.map((c) => ({ ...c, synced: 1 as const }))]);
      await completions.bulkPut([...keptCompletions, ...file.completions.map((c) => ({ ...c, synced: 1 as const }))]);
      const logs = new Map<string, Change[]>();
      for (const c of [...file.changes, ...keptChanges]) {
        const key = `${c.entity}:${c.entityId}`;
        const log = logs.get(key);
        if (log) log.push(c);
        else logs.set(key, [c]);
      }
      for (const log of logs.values()) {
        const record = foldRecord(log[0]!.entity, log[0]!.entityId, log);
        if (record) await (tableFor(this.db, log[0]!.entity) as AppDb["goals"]).put(record as Goal);
      }
      await this.catchUpClock([...file.changes, ...file.completions]);
      // Set again once hand edits are in too. Until then, the file counts as not yet read.
      await this.db.meta.delete("fileTag");
    });
  }

  async markSaved(rows: { changes: string[]; completions: string[] }, tag: string) {
    await this.db.transaction("rw", this.tables(), async () => {
      await this.db.changes.where("id").anyOf(rows.changes).modify({ synced: 1 });
      await this.db.completions.where("id").anyOf(rows.completions).modify({ synced: 1 });
      await setMeta(this.db, "fileTag", tag);
      await setMeta(this.db, "savedAt", this.now().toISOString());
    });
  }

  /** Clears everything held in this browser. */
  async clear() {
    await this.db.transaction("rw", this.tables(), async () => {
      for (const table of this.tables()) await table.clear();
    });
  }
}

export const isSingle = (task: Task) => ["once", "flexible"].includes(currentRule(task).type);
