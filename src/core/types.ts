import { z } from "zod";
import { isDay } from "./dates";

// The page's security policy blocks generated code, so Zod shouldn't try to use it.
z.config({ jitless: true });

export const LIMITS = { title: 200, text: 4000 } as const;

export const CATEGORIES = [
  "Health",
  "Career",
  "Learning",
  "Finance",
  "Relationships",
  "Home",
  "Creative",
  "Other",
] as const;
export const PRIORITIES = ["high", "medium", "low"] as const;

const day = z.string().refine(isDay, "Not a valid date");
const dayOrNull = day.nullable().default(null);

/** A stretch of days when nothing is expected. `to: null` means it is still going. */
const pause = z.object({ from: day, to: day.nullable() });
export type Pause = z.infer<typeof pause>;

export const ruleSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("once"), date: day }),
  z.object({ type: z.literal("daily") }),
  /** N separate days in each week, any days. */
  z.object({ type: z.literal("weekly"), times: z.number().int().min(1).max(7) }),
  /** Chosen weekdays, every N weeks. */
  z.object({
    type: z.literal("weekdays"),
    days: z.array(z.number().int().min(0).max(6)).min(1),
    every: z.number().int().min(1).max(52).default(1),
  }),
  z.object({ type: z.literal("interval"), every: z.number().int().min(1).max(365) }),
  /** A day of the month. Short months use their last day. */
  z.object({ type: z.literal("monthly"), day: z.number().int().min(1).max(31) }),
  /** Any time before the end date, `count` times in total. */
  z.object({ type: z.literal("flexible"), count: z.number().int().min(1).max(1000) }),
]);
export type Rule = z.infer<typeof ruleSchema>;

/** A rule and the first day it applies. Earlier days keep the earlier rule. */
const revision = z.object({ from: day, rule: ruleSchema });
export type Revision = z.infer<typeof revision>;

export const goalSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(LIMITS.title),
  description: z.string().max(LIMITS.text).default(""),
  category: z.string().max(60).default("Other"),
  priority: z.enum(PRIORITIES).default("medium"),
  startDate: day,
  deadline: dayOrNull,
  completedOn: dayOrNull,
  archivedOn: dayOrNull,
  pauses: z.array(pause).default([]),
  deleted: z.boolean().default(false),
  order: z.number().default(0),
});
export type Goal = z.infer<typeof goalSchema>;

export const milestoneSchema = z.object({
  id: z.string().min(1),
  goalId: z.string().min(1),
  title: z.string().min(1).max(LIMITS.title),
  description: z.string().max(LIMITS.text).default(""),
  deadline: dayOrNull,
  completedOn: dayOrNull,
  pauses: z.array(pause).default([]),
  /** Holds tasks added straight to a goal, so simple habits need no milestone. */
  isDefault: z.boolean().default(false),
  deleted: z.boolean().default(false),
  order: z.number().default(0),
});
export type Milestone = z.infer<typeof milestoneSchema>;

export const taskSchema = z.object({
  id: z.string().min(1),
  milestoneId: z.string().min(1),
  title: z.string().min(1).max(LIMITS.title),
  notes: z.string().max(LIMITS.text).default(""),
  schedule: z.array(revision).min(1),
  startDate: day,
  endDate: dayOrNull,
  pauses: z.array(pause).default([]),
  deleted: z.boolean().default(false),
  order: z.number().default(0),
});
export type Task = z.infer<typeof taskSchema>;

export const settingsSchema = z.object({
  id: z.string().min(1),
  /** 0 = Sunday, 1 = Monday */
  weekStart: z.number().int().min(0).max(6).default(1),
});
export type Settings = z.infer<typeof settingsSchema>;

export const ENTITIES = ["goal", "milestone", "task", "settings"] as const;
export type Entity = (typeof ENTITIES)[number];
export const ACTIONS = [
  "create",
  "edit",
  "reorder",
  "complete",
  "reopen",
  "archive",
  "restore",
  "pause",
  "resume",
  "delete",
  "undelete",
] as const;
export type Action = (typeof ACTIONS)[number];

/** One saved change. The full set of these is enough to rebuild every record. */
export const changeSchema = z.object({
  id: z.string().min(1),
  clock: z.string().regex(/^\d{13}-\d{4}-.+$/),
  at: z.iso.datetime(),
  device: z.string(),
  entity: z.enum(ENTITIES),
  entityId: z.string().min(1),
  action: z.enum(ACTIONS),
  fields: z.record(z.string(), z.object({ from: z.unknown().optional(), to: z.unknown() })),
});
export type Change = z.infer<typeof changeSchema>;

/** One row of completion history. Undoing adds a row; nothing is erased. */
export const completionSchema = z.object({
  id: z.string().min(1),
  clock: z.string().regex(/^\d{13}-\d{4}-.+$/),
  at: z.iso.datetime(),
  device: z.string(),
  taskId: z.string().min(1),
  date: day,
  type: z.enum(["done", "skip", "undo"]),
  /** For "undo": the row being undone. */
  ref: z.string().default(""),
});
export type Completion = z.infer<typeof completionSchema>;

/** A task with the goal and milestone that bound it. */
export interface TaskContext {
  task: Task;
  milestone: Milestone;
  goal: Goal;
}
