import {
  addDays,
  dayOfMonth,
  daysInMonth,
  diffDays,
  eachDay,
  formatDay,
  minDay,
  startOfWeek,
  weekday,
  type Day,
} from "./dates";
import type { Completion, Pause, Revision, Rule, Task, TaskContext } from "./types";

/** The rule in force on a day. Days before the first revision use the first one. */
export const ruleOn = (task: Task, day: Day): Revision => {
  const sorted = [...task.schedule].sort((a, b) => (a.from < b.from ? -1 : 1));
  return sorted.filter((r) => r.from <= day).at(-1) ?? sorted[0]!;
};
export const currentRule = (task: Task): Rule =>
  [...task.schedule].sort((a, b) => (a.from < b.from ? -1 : 1)).at(-1)!.rule;

/**
 * Applies a new rule from a day onward. Past days keep the rule they had, so
 * changing 3x to 5x a week never turns finished weeks into misses.
 */
export const reviseSchedule = (schedule: Revision[], rule: Rule, from: Day): Revision[] => {
  const kept = schedule.filter((r) => r.from < from);
  const last = [...kept].sort((a, b) => (a.from < b.from ? -1 : 1)).at(-1);
  if (last && JSON.stringify(last.rule) === JSON.stringify(rule)) return kept;
  return [...kept, { from, rule }];
};

export interface Bounds {
  start: Day;
  /** Last day anything can be expected. Null when open-ended. */
  end: Day | null;
  pauses: Pause[];
  /** False once the goal is completed or archived, or the milestone is completed. */
  active: boolean;
}

export const boundsOf = ({ task, milestone, goal }: TaskContext): Bounds => ({
  start: task.startDate,
  end: minDay(
    task.endDate,
    milestone.deadline,
    goal.deadline,
    milestone.completedOn,
    goal.completedOn,
    goal.archivedOn,
  ),
  pauses: [...task.pauses, ...milestone.pauses, ...goal.pauses],
  active: !goal.completedOn && !goal.archivedOn && !milestone.completedOn,
});

const isPaused = (pauses: Pause[], day: Day) =>
  pauses.some((p) => p.from <= day && (!p.to || day <= p.to));
const inBounds = (b: Bounds, day: Day) =>
  day >= b.start && (!b.end || day <= b.end) && !isPaused(b.pauses, day);

const falls = ({ rule, from }: Revision, day: Day, anchor: Day, weekStart: number): boolean => {
  const base = from > anchor ? from : anchor;
  switch (rule.type) {
    case "daily":
      return true;
    case "weekdays": {
      const weeks = diffDays(startOfWeek(base, weekStart), startOfWeek(day, weekStart)) / 7;
      return rule.days.includes(weekday(day)) && weeks % rule.every === 0;
    }
    case "interval":
      return diffDays(base, day) % rule.every === 0;
    case "monthly":
      return dayOfMonth(day) === Math.min(rule.day, daysInMonth(day));
    default:
      return false;
  }
};

export type State = "done" | "skipped" | "missed" | "overdue" | "due" | "upcoming";

/** One thing the schedule expects: a day, a week with a target, or a single to-do. */
export interface Unit {
  kind: "day" | "week" | "single";
  /** The due day; for a week, its first day. Null for a flexible task with no end date. */
  date: Day | null;
  /** Last day it can still be done on time. */
  closes: Day | null;
  target: number;
  done: number;
  state: State;
}

/**
 * Everything a task expects between two days, with its state. Missed and overdue
 * are worked out here from the schedule and completions, never stored.
 */
export const unitsBetween = (
  ctx: TaskContext,
  completions: Completion[],
  from: Day,
  to: Day,
  today: Day,
  weekStart: number,
): Unit[] => {
  const bounds = boundsOf(ctx);
  const doneDays = new Set(completions.filter((c) => c.type === "done").map((c) => c.date));
  const skipDays = new Set(completions.filter((c) => c.type === "skip").map((c) => c.date));
  const rule = currentRule(ctx.task);

  if (rule.type === "once" || rule.type === "flexible") {
    const target = rule.type === "once" ? 1 : rule.count;
    const done = Math.min(target, completions.filter((c) => c.type === "done").length);
    const date = rule.type === "once" ? rule.date : bounds.end;
    const state: State =
      done >= target
        ? "done"
        : skipDays.size > 0 || !bounds.active
          ? "skipped" // also when its goal or milestone is finished: no longer needed
          : date && date < today
            ? "overdue"
            : (rule.type === "once" && rule.date > today) ||
                bounds.start > today ||
                isPaused(bounds.pauses, today)
              ? "upcoming"
              : "due";
    return [{ kind: "single", date, closes: date, target, done, state }];
  }

  const units: Unit[] = [];
  const first = from > bounds.start ? from : bounds.start;
  const last = minDay(to, bounds.end)!;
  for (let week = startOfWeek(first, weekStart); week <= last; week = addDays(week, 7)) {
    const weekEnd = addDays(week, 6);
    const open = eachDay(week, weekEnd).filter((d) => inBounds(bounds, d));
    if (!open.length) continue;
    const closes = open.at(-1)!;
    const weekRule = ruleOn(ctx.task, closes).rule;

    if (weekRule.type === "weekly") {
      // A short first or last week can't ask for more days than it has.
      const skipped = open.filter((d) => skipDays.has(d) && !doneDays.has(d)).length;
      const wanted = Math.min(weekRule.times, open.length);
      const target = Math.max(0, wanted - skipped);
      const done = open.filter((d) => doneDays.has(d)).length;
      const left = open.filter((d) => d >= today && !doneDays.has(d) && !skipDays.has(d)).length;
      const state: State =
        done >= target
          ? target === 0
            ? "skipped"
            : "done"
          : week > today
            ? "upcoming"
            : target - done > left
              ? "missed"
              : "due";
      units.push({ kind: "week", date: week, closes, target, done: Math.min(done, target), state });
      continue;
    }

    for (const day of open) {
      if (day < first || day > last) continue;
      if (!falls(ruleOn(ctx.task, day), day, bounds.start, weekStart)) continue;
      const state: State = doneDays.has(day)
        ? "done"
        : skipDays.has(day)
          ? "skipped"
          : day < today
            ? "missed"
            : day === today
              ? "due"
              : "upcoming";
      units.push({
        kind: "day",
        date: day,
        closes: day,
        target: 1,
        done: state === "done" ? 1 : 0,
        state,
      });
    }
  }
  return units;
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const ordinal = (n: number) => {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${tail}`;
};

export const describeRule = (rule: Rule): string => {
  switch (rule.type) {
    case "once":
      return `Once, ${formatDay(rule.date)}`;
    case "daily":
      return "Every day";
    case "weekly":
      return rule.times === 1 ? "Once a week" : `${rule.times} times a week`;
    case "weekdays": {
      const names = [...rule.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAY_NAMES[d]);
      return `${names.join(", ")}${rule.every > 1 ? `, every ${rule.every} weeks` : ""}`;
    }
    case "interval":
      return rule.every === 1 ? "Every day" : `Every ${rule.every} days`;
    case "monthly":
      return `Monthly on the ${ordinal(rule.day)}`;
    case "flexible":
      return rule.count === 1 ? "Any time" : `Any time, ${rule.count} times`;
  }
};
