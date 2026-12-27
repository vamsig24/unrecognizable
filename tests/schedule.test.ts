import { describe, expect, it } from "vitest";
import { addDays, diffDays, eachDay, isDay, startOfWeek } from "../src/core/dates";
import { reviseSchedule, unitsBetween } from "../src/core/schedule";
import type { Rule } from "../src/core/types";
import { context, record } from "./helpers";

// 2 March 2026 is a Monday.
const MON = 1;
const dates = (rule: Rule, from: string, to: string, start = from, today = from) =>
  unitsBetween(context(rule, start), [], from, to, today, MON).map((u) => u.date);
const states = (ctx: ReturnType<typeof context>, rows: ReturnType<typeof record>[], from: string, to: string, today: string) =>
  unitsBetween(ctx, rows, from, to, today, MON).map((u) => `${u.date}:${u.state}`);

describe("dates", () => {
  it("does arithmetic across months, leap days and clock changes", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
    expect(diffDays("2026-03-01", "2026-04-01")).toBe(31);
    expect(eachDay("2026-10-24", "2026-10-27")).toHaveLength(4);
  });
  it("rejects dates that don't exist", () => {
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("2026-2-3")).toBe(false);
  });
  it("starts weeks on the chosen day", () => {
    expect(startOfWeek("2026-03-04", 1)).toBe("2026-03-02");
    expect(startOfWeek("2026-03-04", 0)).toBe("2026-03-01");
    expect(startOfWeek("2026-03-01", 1)).toBe("2026-02-23");
  });
});

describe("recurring schedules", () => {
  it("handles daily, interval and weekday rules", () => {
    expect(dates({ type: "daily" }, "2026-03-02", "2026-03-04")).toEqual(["2026-03-02", "2026-03-03", "2026-03-04"]);
    expect(dates({ type: "interval", every: 3 }, "2026-03-02", "2026-03-10")).toEqual(["2026-03-02", "2026-03-05", "2026-03-08"]);
    expect(dates({ type: "weekdays", days: [1, 5], every: 1 }, "2026-03-02", "2026-03-10")).toEqual(["2026-03-02", "2026-03-06", "2026-03-09"]);
  });
  it("counts alternate weeks from the starting week", () => {
    expect(dates({ type: "weekdays", days: [2], every: 2 }, "2026-03-04", "2026-04-01")).toEqual(["2026-03-17", "2026-03-31"]);
  });
  it("uses the last day of short months", () => {
    expect(dates({ type: "monthly", day: 31 }, "2026-01-01", "2026-04-30")).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });
  it("stays inside the start, end and the milestone's deadline", () => {
    const ctx = context({ type: "daily" }, "2026-03-03", { milestone: { deadline: "2026-03-05" }, task: { endDate: "2026-03-20" } });
    expect(unitsBetween(ctx, [], "2026-03-01", "2026-03-31", "2026-03-01", MON).map((u) => u.date)).toEqual(["2026-03-03", "2026-03-04", "2026-03-05"]);
  });
  it("tells done, skipped, missed, due and upcoming apart", () => {
    const rows = [record("2026-03-02"), record("2026-03-03", "skip")];
    expect(states(context({ type: "daily" }, "2026-03-02"), rows, "2026-03-02", "2026-03-06", "2026-03-05")).toEqual([
      "2026-03-02:done",
      "2026-03-03:skipped",
      "2026-03-04:missed",
      "2026-03-05:due",
      "2026-03-06:upcoming",
    ]);
  });
  it("expects nothing while paused", () => {
    const ctx = context({ type: "daily" }, "2026-03-02", { task: { pauses: [{ from: "2026-03-03", to: "2026-03-04" }] } });
    expect(unitsBetween(ctx, [], "2026-03-02", "2026-03-05", "2026-03-09", MON).map((u) => u.date)).toEqual(["2026-03-02", "2026-03-05"]);
  });
});

describe("times a week", () => {
  const rule: Rule = { type: "weekly", times: 3 };
  const week = (rows: ReturnType<typeof record>[], today: string, ctx = context(rule, "2026-03-02")) =>
    unitsBetween(ctx, rows, "2026-03-02", "2026-03-08", today, MON)[0]!;
  it("is only missed once the target is out of reach", () => {
    expect(week([], "2026-03-06").state).toBe("due"); // Fri, Sat and Sun are left
    expect(week([], "2026-03-07").state).toBe("missed");
    expect(week([record("2026-03-02")], "2026-03-07").state).toBe("due");
  });
  it("counts different days, so a duplicate from another device doesn't inflate it", () => {
    expect(week([record("2026-03-02"), record("2026-03-02")], "2026-03-03").done).toBe(1);
  });
  it("asks for no more days than a short week has", () => {
    expect(week([], "2026-03-07", context(rule, "2026-03-07")).target).toBe(2);
  });
  it("lowers the target for a skipped day", () => {
    const u = week([record("2026-03-02"), record("2026-03-03"), record("2026-03-04", "skip")], "2026-03-08");
    expect([u.target, u.state]).toEqual([2, "done"]);
  });
});

describe("one-time and flexible tasks", () => {
  const single = (rule: Rule, today: string, rows: ReturnType<typeof record>[] = [], extra = {}) =>
    unitsBetween(context(rule, "2026-03-02", extra), rows, today, today, today, MON)[0]!;
  it("goes from upcoming to due to overdue, and stays done", () => {
    const once: Rule = { type: "once", date: "2026-03-05" };
    expect(single(once, "2026-03-04").state).toBe("upcoming");
    expect(single(once, "2026-03-05").state).toBe("due");
    expect(single(once, "2026-03-06").state).toBe("overdue");
    expect(single(once, "2026-03-20", [record("2026-03-07")]).state).toBe("done");
  });
  it("counts flexible completions and is overdue after the end date", () => {
    const flexible: Rule = { type: "flexible", count: 3 };
    expect(single(flexible, "2026-03-05", [record("2026-03-03"), record("2026-03-03")])).toMatchObject({ done: 2, target: 3, state: "due" });
    expect(single(flexible, "2026-03-11", [], { goal: { deadline: "2026-03-10" } }).state).toBe("overdue");
  });
  it("is no longer needed once its goal is complete", () => {
    expect(single({ type: "flexible", count: 1 }, "2026-03-20", [], { goal: { completedOn: "2026-03-10" } }).state).toBe("skipped");
  });
});

describe("changing a schedule", () => {
  it("leaves finished weeks alone", () => {
    const before = [{ from: "2026-03-02", rule: { type: "weekly", times: 3 } as Rule }];
    const schedule = reviseSchedule(before, { type: "weekly", times: 5 }, "2026-03-11");
    const rows = ["2026-03-02", "2026-03-03", "2026-03-04"].map((d) => record(d));
    const ctx = context(before[0]!.rule, "2026-03-02", { task: { schedule } });
    const units = unitsBetween(ctx, rows, "2026-03-02", "2026-03-15", "2026-03-11", MON);
    expect(units.map((u) => [u.target, u.state])).toEqual([[3, "done"], [5, "due"]]);
  });
  it("replaces an earlier change made the same day, and drops one that changes nothing", () => {
    const a = [{ from: "2026-03-02", rule: { type: "daily" } as Rule }];
    const b = reviseSchedule(a, { type: "interval", every: 2 }, "2026-03-10");
    expect(reviseSchedule(b, { type: "interval", every: 4 }, "2026-03-10")).toHaveLength(2);
    expect(reviseSchedule(b, { type: "daily" }, "2026-03-10")).toEqual(a);
  });
});
