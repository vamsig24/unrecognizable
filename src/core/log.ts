import type { Change, Completion, Entity } from "./types";
import { goalSchema, milestoneSchema, settingsSchema, taskSchema } from "./types";

/**
 * Clocks order changes from several devices. They follow the wall clock but
 * never run backwards, so a change made after seeing another always sorts later.
 */
export const nextClock = (last: string, device: string, now: number): string => {
  const lastMs = Number(last.slice(0, 13)) || 0;
  const lastCount = Number(last.slice(14, 18)) || 0;
  let ms = now;
  let count = 0;
  if (now <= lastMs) {
    ms = lastMs;
    count = lastCount + 1;
    if (count > 9999) {
      ms += 1;
      count = 0;
    }
  }
  return `${String(ms).padStart(13, "0")}-${String(count).padStart(4, "0")}-${device}`;
};

export const maxClock = (clocks: Iterable<string>, start = ""): string => {
  let max = start;
  for (const c of clocks) if (c > max) max = c;
  return max;
};

const schemas = {
  goal: goalSchema,
  milestone: milestoneSchema,
  task: taskSchema,
  settings: settingsSchema,
} as const;

/**
 * Rebuilds one record from its changes: for each field, the latest change wins.
 * The result doesn't depend on the order changes arrive in, which is what lets
 * devices sync in any order and end up the same. Returns null if the changes
 * don't add up to a valid record, for example when its creation is missing.
 */
export const foldRecord = (entity: Entity, id: string, changes: Change[]): unknown | null => {
  const winner = new Map<string, { clock: string; to: unknown }>();
  for (const change of changes) {
    for (const [field, { to }] of Object.entries(change.fields)) {
      const current = winner.get(field);
      if (!current || change.clock > current.clock) winner.set(field, { clock: change.clock, to });
    }
  }
  const raw: Record<string, unknown> = {};
  for (const [field, { to }] of winner) raw[field] = to;
  const parsed = schemas[entity].safeParse({ ...raw, id });
  return parsed.success ? parsed.data : null;
};

/** How many times a record was edited. Completing, archiving and reordering don't count. */
export const editCount = (changes: Change[]): number =>
  changes.reduce((n, c) => n + (c.action === "edit" ? 1 : 0), 0);

/** Completions that still stand, after removing undone ones. */
export const activeCompletions = (rows: Completion[]): Completion[] => {
  const undone = new Set(rows.filter((r) => r.type === "undo").map((r) => r.ref));
  return rows.filter((r) => r.type !== "undo" && !undone.has(r.id));
};
