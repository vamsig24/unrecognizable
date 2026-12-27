import Dexie, { type Table } from "dexie";
import type { Change, Completion, Goal, Milestone, Settings, Task } from "../core/types";

/** 1 once the row is in the data file. */
export type Synced = { synced: 0 | 1 };

/**
 * The browser's working copy. The data file is the real one: see `storage/store.ts`.
 * Changes wait here until they're in the file, so nothing is lost if the server is stopped.
 */
export class AppDb extends Dexie {
  goals!: Table<Goal, string>;
  milestones!: Table<Milestone, string>;
  tasks!: Table<Task, string>;
  settings!: Table<Settings, string>;
  changes!: Table<Change & Synced, string>;
  completions!: Table<Completion & Synced, string>;
  meta!: Table<{ key: string; value: unknown }, string>;

  constructor(name = "unrecognizable-local") {
    super(name);
    this.version(1).stores({
      goals: "id",
      milestones: "id, goalId",
      tasks: "id, milestoneId",
      settings: "id",
      changes: "id, clock, synced, [entity+entityId]",
      completions: "id, clock, synced, taskId, date",
      meta: "key",
    });
  }
}

export const db = new AppDb();

export const getMeta = async <T>(store: AppDb, key: string): Promise<T | undefined> =>
  (await store.meta.get(key))?.value as T | undefined;
export const setMeta = (store: AppDb, key: string, value: unknown) => store.meta.put({ key, value });
