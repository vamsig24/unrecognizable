import { describe, expect, it } from "vitest";
import { agendaFor, recentMisses } from "../src/core/agenda";
import { addDays } from "../src/core/dates";
import { activeDayStreak, consistency, goalProgress, taskProgress, taskStreak } from "../src/core/progress";
import type { Rule } from "../src/core/types";
import { context, record } from "./helpers";

const daily: Rule = { type: "daily" };

describe("progress", () => {
  it("measures a bounded habit against everything it asks for", () => {
    const ctx = context(daily, "2026-03-02", { task: { endDate: "2026-03-11" } });
    expect(taskProgress(ctx, [record("2026-03-02"), record("2026-03-03")], "2026-03-04", 1)).toBeCloseTo(0.2);
  });
  it("builds an open-ended habit up from zero over 28 days", () => {
    const ctx = context(daily, "2026-03-02");
    expect(taskProgress(ctx, [record("2026-03-02")], "2026-03-02", 1)).toBeCloseTo(1 / 28);
    const kept = Array.from({ length: 60 }, (_, i) => record(addDays("2026-03-02", i)));
    expect(taskProgress(ctx, kept, addDays("2026-03-02", 59), 1)).toBe(1);
  });
  it("doesn't hold skipped days against you", () => {
    const ctx = context(daily, "2026-03-02", { task: { endDate: "2026-03-03" } });
    expect(taskProgress(ctx, [record("2026-03-02"), record("2026-03-03", "skip")], "2026-03-04", 1)).toBe(1);
  });
  it("averages milestones, counting completed ones as full", () => {
    const ctx = context({ type: "flexible", count: 4 }, "2026-03-02");
    const done = { ...ctx.milestone, id: "m2", completedOn: "2026-03-03" };
    const value = goalProgress(ctx.goal, [ctx.milestone, done], [ctx], new Map([["t", [record("2026-03-02")]]]), "2026-03-04", 1);
    expect(value).toBeCloseTo((0.25 + 1) / 2);
  });
  it("ignores the hidden default milestone when it holds no tasks", () => {
    const ctx = context(daily, "2026-03-02");
    const empty = { ...ctx.milestone, id: "d", isDefault: true };
    const done = { ...ctx.milestone, completedOn: "2026-03-03" };
    expect(goalProgress(ctx.goal, [empty, done], [ctx], new Map(), "2026-03-04", 1)).toBe(1);
  });
});

describe("streaks and consistency", () => {
  it("keeps a streak through skips and an unfinished today, but not a miss", () => {
    const rows = [record("2026-03-03"), record("2026-03-04", "skip"), record("2026-03-05")];
    const ctx = context(daily, "2026-03-02");
    expect(taskStreak(ctx, rows, "2026-03-06", 1)).toBe(2);
    expect(taskStreak(ctx, rows, "2026-03-07", 1)).toBe(0);
  });
  it("counts days in a row", () => {
    const rows = ["2026-03-01", "2026-03-02", "2026-03-03", "2026-03-06", "2026-03-07"].map((d) => record(d));
    expect(activeDayStreak(rows, "2026-03-08")).toEqual({ current: 2, best: 3 });
    expect(activeDayStreak(rows, "2026-03-09").current).toBe(0);
  });
  it("only judges what has closed", () => {
    const ctx = context(daily, "2026-03-02");
    const r = consistency([ctx], new Map([["t", [record("2026-03-02")]]]), "2026-03-02", "2026-03-04", "2026-03-04", 1);
    expect(r).toEqual({ done: 1, expected: 2, rate: 0.5 });
  });
});

describe("agenda", () => {
  const at = (rule: Rule, today: string, rows = new Map(), extra = {}) => agendaFor([context(rule, "2026-03-02", extra)], rows, today, 1);
  it("sorts tasks into overdue, due and any time", () => {
    expect(at({ type: "once", date: "2026-03-03" }, "2026-03-05").overdue).toHaveLength(1);
    expect(at(daily, "2026-03-05").due).toHaveLength(1);
    expect(at({ type: "flexible", count: 1 }, "2026-03-05").anytime).toHaveLength(1);
  });
  it("shows nothing for finished or archived goals, or paused tasks", () => {
    for (const extra of [
      { goal: { completedOn: "2026-03-05" } },
      { goal: { archivedOn: "2026-03-05" } },
      { milestone: { completedOn: "2026-03-05" } },
      { task: { pauses: [{ from: "2026-03-04", to: null }] } },
    ]) {
      const a = at(daily, "2026-03-05", new Map(), extra);
      expect([a.overdue, a.due, a.anytime].flat()).toHaveLength(0);
    }
  });
  it("lists recent misses, newest first", () => {
    const misses = recentMisses([context(daily, "2026-03-02")], new Map([["t", [record("2026-03-03")]]]), "2026-03-05", 1);
    expect(misses.map((m) => m.unit.date)).toEqual(["2026-03-04", "2026-03-02"]);
  });
});
