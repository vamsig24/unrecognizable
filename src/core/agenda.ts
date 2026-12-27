import { addDays, startOfWeek, type Day } from "./dates";
import { boundsOf, currentRule, unitsBetween, type Unit } from "./schedule";
import type { CompletionsByTask } from "./progress";
import type { TaskContext } from "./types";

export interface AgendaItem {
  ctx: TaskContext;
  unit: Unit;
  /** Something was recorded for this task on the day in question. */
  doneToday: boolean;
}

/** What to show for a day: overdue to-dos, things due, and things to do any time. */
export const agendaFor = (
  contexts: TaskContext[],
  completions: CompletionsByTask,
  today: Day,
  weekStart: number,
) => {
  const overdue: AgendaItem[] = [];
  const due: AgendaItem[] = [];
  const anytime: AgendaItem[] = [];
  for (const ctx of contexts) {
    if (!boundsOf(ctx).active) continue;
    const rows = completions.get(ctx.task.id) ?? [];
    const doneToday = rows.some((r) => r.type === "done" && r.date === today);
    const type = currentRule(ctx.task).type;
    for (const unit of unitsBetween(ctx, rows, today, today, today, weekStart)) {
      const item = { ctx, unit, doneToday };
      if (unit.kind === "single") {
        if (unit.state === "overdue") overdue.push(item);
        else if (unit.state === "due" || (unit.state === "done" && doneToday)) {
          (type === "flexible" ? anytime : due).push(item);
        }
      } else if (unit.kind === "week") {
        // Once the week's target is met, only show it on the day it was finished.
        if (unit.state === "due" || doneToday) due.push(item);
      } else if (unit.state === "due" || unit.state === "done") due.push(item);
    }
  }
  return { overdue, due, anytime };
};

/** Missed days and weeks from recurring tasks, newest first. */
export const recentMisses = (
  contexts: TaskContext[],
  completions: CompletionsByTask,
  today: Day,
  weekStart: number,
  days = 14,
): AgendaItem[] =>
  contexts
    .filter((ctx) => boundsOf(ctx).active)
    .flatMap((ctx) =>
      unitsBetween(ctx, completions.get(ctx.task.id) ?? [], addDays(today, -days), today, today, weekStart)
        .filter((unit) => unit.state === "missed")
        .map((unit) => ({ ctx, unit, doneToday: false })),
    )
    .sort((a, b) => (a.unit.date! < b.unit.date! ? 1 : -1));

export const weekDays = (today: Day, weekStart: number, offset = 0): Day[] => {
  const first = addDays(startOfWeek(today, weekStart), offset * 7);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
};
