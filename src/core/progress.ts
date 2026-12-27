import { addDays, dayOf, diffDays, startOfWeek, type Day } from "./dates";
import { boundsOf, currentRule, unitsBetween, type Unit } from "./schedule";
import type { Completion, Goal, Milestone, TaskContext } from "./types";

/** Open-ended habits have no finish line, so progress is measured over this many days. */
export const HABIT_WINDOW = 28;

export type CompletionsByTask = Map<string, Completion[]>;

const share = (units: Unit[]) => {
  const counted = units.filter((u) => u.state !== "skipped");
  const target = counted.reduce((n, u) => n + u.target, 0);
  return target ? counted.reduce((n, u) => n + u.done, 0) / target : 0;
};

/**
 * Progress from 0 to 1.
 * - One-time and flexible tasks: times done out of times wanted.
 * - Recurring tasks with an end: done out of everything expected by the end.
 * - Open-ended recurring tasks: done over the last 28 days, building from zero.
 */
export const taskProgress = (
  ctx: TaskContext,
  completions: Completion[],
  today: Day,
  weekStart: number,
): number => {
  const { start, end } = boundsOf(ctx);
  const type = currentRule(ctx.task).type;
  if (type === "once" || type === "flexible" || end) {
    return share(unitsBetween(ctx, completions, start, end ?? today, today, weekStart));
  }
  let from = addDays(today, 1 - HABIT_WINDOW);
  if (type === "weekly") from = startOfWeek(from, weekStart);
  if (from < start) from = start;
  return share(unitsBetween(ctx, completions, from, addDays(from, HABIT_WINDOW - 1), today, weekStart));
};

const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;

export const milestoneProgress = (
  milestone: Milestone,
  contexts: TaskContext[],
  completions: CompletionsByTask,
  today: Day,
  weekStart: number,
): number =>
  milestone.completedOn
    ? 1
    : mean(
        contexts
          .filter((c) => c.milestone.id === milestone.id)
          .map((c) => taskProgress(c, completions.get(c.task.id) ?? [], today, weekStart)),
      );

/** The average of a goal's milestones, each counting equally. */
export const goalProgress = (
  goal: Goal,
  milestones: Milestone[],
  contexts: TaskContext[],
  completions: CompletionsByTask,
  today: Day,
  weekStart: number,
): number => {
  if (goal.completedOn) return 1;
  const own = milestones.filter(
    (m) => m.goalId === goal.id && (!m.isDefault || contexts.some((c) => c.milestone.id === m.id)),
  );
  return mean(own.map((m) => milestoneProgress(m, contexts, completions, today, weekStart)));
};

export type GoalStatus = "active" | "overdue" | "completed" | "archived";
export const goalStatus = (goal: Goal, today: Day): GoalStatus =>
  goal.archivedOn
    ? "archived"
    : goal.completedOn
      ? "completed"
      : goal.deadline && goal.deadline < today
        ? "overdue"
        : "active";

export type MilestoneStatus = "open" | "overdue" | "completed";
export const milestoneStatus = (m: Milestone, today: Day): MilestoneStatus =>
  m.completedOn ? "completed" : m.deadline && m.deadline < today ? "overdue" : "open";

/**
 * Current run of kept commitments. Skips don't break it, and neither does
 * something still open today or this week.
 */
export const taskStreak = (
  ctx: TaskContext,
  completions: Completion[],
  today: Day,
  weekStart: number,
): number => {
  let streak = 0;
  const units = unitsBetween(ctx, completions, boundsOf(ctx).start, today, today, weekStart);
  for (const unit of units.reverse()) {
    if (unit.kind === "single") return 0;
    if (unit.state === "done") streak += 1;
    else if (unit.state === "missed" || unit.state === "overdue") break;
  }
  return streak;
};

/** Kept and expected counts for commitments that have closed, plus any already done. */
export const consistency = (
  contexts: TaskContext[],
  completions: CompletionsByTask,
  from: Day,
  to: Day,
  today: Day,
  weekStart: number,
): { done: number; expected: number; rate: number | null } => {
  let done = 0;
  let expected = 0;
  for (const ctx of contexts) {
    const rows = completions.get(ctx.task.id) ?? [];
    for (const unit of unitsBetween(ctx, rows, from, to, today, weekStart)) {
      const date = unit.closes;
      if (unit.kind === "single" && (!date || date < from || date > to)) continue;
      if (unit.kind === "week" && (date! < from || date! > to) && unit.state !== "done") continue;
      if (!["done", "missed", "overdue"].includes(unit.state)) continue;
      done += unit.done;
      expected += unit.target;
    }
  }
  return { done, expected, rate: expected ? done / expected : null };
};

/** Days in a row with at least one completion. Today only counts once something is done. */
export const activeDayStreak = (rows: Completion[], today: Day): { current: number; best: number } => {
  const days = [...new Set(rows.filter((r) => r.type === "done").map((r) => r.date))]
    .filter((d) => d <= today)
    .sort();
  let best = 0;
  let run = 0;
  let previous: Day | null = null;
  for (const d of days) {
    run = previous && diffDays(previous, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = d;
  }
  const current = previous && diffDays(previous, today) <= 1 ? run : 0;
  return { current, best };
};

export const todayLocal = (): Day => dayOf(new Date());
