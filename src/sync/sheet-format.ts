import { activeCompletions, editCount } from "../core/log";
import { goalProgress, goalStatus, milestoneProgress, milestoneStatus, type CompletionsByTask } from "../core/progress";
import { boundsOf, currentRule, describeRule, unitsBetween } from "../core/schedule";
import {
  changeSchema,
  completionSchema,
  type Change,
  type Completion,
  type Goal,
  type Milestone,
  type Task,
  type TaskContext,
} from "../core/types";
import type { Cell } from "./google-api";

/**
 * The spreadsheet has two kinds of tab:
 * - Completions and Changes are the stored history. Rows are only ever added.
 * - Goals, Milestones and Tasks are readable summaries, rewritten on every sync.
 */
export const HEADERS = {
  Goals: ["Goal", "Category", "Priority", "Status", "Progress %", "Start", "Deadline", "Times edited", "Description", "ID"],
  Milestones: ["Goal", "Milestone", "Status", "Progress %", "Deadline", "Times edited", "Description", "ID"],
  Tasks: ["Goal", "Milestone", "Task", "Schedule", "Start", "End", "Done", "Missed", "Times edited", "Notes", "ID"],
  Completions: ["Date", "Task", "Type", "Recorded at", "Device", "Task ID", "Undoes", "Clock", "ID"],
  Changes: ["When", "Item", "Name", "Action", "Fields changed", "Details", "Device", "Item ID", "Clock", "ID"],
} as const;
export type Tab = keyof typeof HEADERS;
export const TABS = Object.keys(HEADERS) as Tab[];
export const SUMMARY_TABS = ["Goals", "Milestones", "Tasks"] as const;

export const lastColumn = (tab: Tab) => String.fromCharCode(64 + HEADERS[tab].length);

export const changeRow = (c: Change, name: string): Cell[] => [
  c.at,
  c.entity,
  name,
  c.action,
  Object.keys(c.fields).join(", "),
  JSON.stringify(c.fields),
  c.device,
  c.entityId,
  c.clock,
  c.id,
];

export const completionRow = (c: Completion, taskName: string): Cell[] => [
  c.date,
  taskName,
  c.type,
  c.at,
  c.device,
  c.taskId,
  c.ref,
  c.clock,
  c.id,
];

const text = (value: unknown) => (value === undefined || value === null ? "" : String(value));

/** Reads stored rows, setting aside any that were damaged by hand edits. */
const parseRows = <T>(rows: unknown[][], read: (row: unknown[]) => T | null) => {
  const good: T[] = [];
  let ignored = 0;
  for (const row of rows) {
    if (!row.some((cell) => text(cell) !== "")) continue;
    const item = read(row);
    if (item) good.push(item);
    else ignored += 1;
  }
  return { rows: good, ignored };
};

export const readChanges = (rows: unknown[][]) =>
  parseRows(rows, (r): Change | null => {
    let fields: unknown;
    try {
      fields = JSON.parse(text(r[5]));
    } catch {
      return null;
    }
    const parsed = changeSchema.safeParse({
      at: text(r[0]),
      entity: text(r[1]),
      action: text(r[3]),
      fields,
      device: text(r[6]),
      entityId: text(r[7]),
      clock: text(r[8]),
      id: text(r[9]),
    });
    return parsed.success ? parsed.data : null;
  });

export const readCompletions = (rows: unknown[][]) =>
  parseRows(rows, (r): Completion | null => {
    const parsed = completionSchema.safeParse({
      date: text(r[0]),
      type: text(r[2]),
      at: text(r[3]),
      device: text(r[4]),
      taskId: text(r[5]),
      ref: text(r[6]),
      clock: text(r[7]),
      id: text(r[8]),
    });
    return parsed.success ? parsed.data : null;
  });

export interface Snapshot {
  goals: Goal[];
  milestones: Milestone[];
  tasks: Task[];
  changes: Change[];
  completions: Completion[];
  today: string;
  weekStart: number;
}

const title = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export const summaries = (s: Snapshot): Record<(typeof SUMMARY_TABS)[number], Cell[][]> => {
  const goals = s.goals.filter((g) => !g.deleted).sort((a, b) => a.order - b.order);
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const milestones = s.milestones
    .filter((m) => !m.deleted && goalById.has(m.goalId))
    .sort((a, b) => goalById.get(a.goalId)!.order - goalById.get(b.goalId)!.order || a.order - b.order);
  const milestoneById = new Map(milestones.map((m) => [m.id, m]));
  const contexts: TaskContext[] = s.tasks
    .filter((t) => !t.deleted && milestoneById.has(t.milestoneId))
    .map((task) => {
      const milestone = milestoneById.get(task.milestoneId)!;
      return { task, milestone, goal: goalById.get(milestone.goalId)! };
    })
    .sort(
      (a, b) =>
        a.goal.order - b.goal.order || a.milestone.order - b.milestone.order || a.task.order - b.task.order,
    );

  const done: CompletionsByTask = new Map();
  for (const c of activeCompletions(s.completions)) done.set(c.taskId, [...(done.get(c.taskId) ?? []), c]);
  const log = new Map<string, Change[]>();
  for (const c of s.changes) log.set(c.entityId, [...(log.get(c.entityId) ?? []), c]);
  const edits = (id: string) => editCount(log.get(id) ?? []);
  const percent = (n: number) => Math.round(n * 100);

  return {
    Goals: goals.map((g) => [
      g.title,
      g.category,
      title(g.priority),
      title(goalStatus(g, s.today)),
      percent(goalProgress(g, milestones, contexts, done, s.today, s.weekStart)),
      g.startDate,
      g.deadline ?? "",
      edits(g.id),
      g.description,
      g.id,
    ]),
    Milestones: milestones
      .filter((m) => !m.isDefault)
      .map((m) => [
        goalById.get(m.goalId)!.title,
        m.title,
        title(milestoneStatus(m, s.today)),
        percent(milestoneProgress(m, contexts, done, s.today, s.weekStart)),
        m.deadline ?? "",
        edits(m.id),
        m.description,
        m.id,
      ]),
    Tasks: contexts.map((ctx) => {
      const rows = done.get(ctx.task.id) ?? [];
      const units = unitsBetween(ctx, rows, boundsOf(ctx).start, s.today, s.today, s.weekStart);
      return [
        ctx.goal.title,
        ctx.milestone.isDefault ? "" : ctx.milestone.title,
        ctx.task.title,
        describeRule(currentRule(ctx.task)),
        ctx.task.startDate,
        ctx.task.endDate ?? "",
        rows.filter((r) => r.type === "done").length,
        units.filter((u) => u.state === "missed").length,
        edits(ctx.task.id),
        ctx.task.notes,
        ctx.task.id,
      ];
    }),
  };
};
