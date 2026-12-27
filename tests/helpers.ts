import { AppDb } from "../src/data/db";
import { Repo } from "../src/data/repo";
import type { Goal, Milestone, Rule, Task, TaskContext } from "../src/core/types";

export class Clock {
  constructor(public time: Date) {}
  now = () => new Date(this.time);
  set(day: string, hour = 9) {
    const [y, m, d] = day.split("-").map(Number) as [number, number, number];
    this.time = new Date(y, m - 1, d, hour);
  }
  tick(ms = 1000) {
    this.time = new Date(this.time.getTime() + ms);
  }
}

let n = 0;
export const device = (day = "2026-03-02") => {
  const clock = new Clock(new Date());
  clock.set(day);
  const db = new AppDb(`test-${(n += 1)}`);
  return { clock, db, repo: new Repo(db, clock.now) };
};

export const context = (
  rule: Rule,
  start: string,
  extra: { task?: Partial<Task>; milestone?: Partial<Milestone>; goal?: Partial<Goal> } = {},
): TaskContext => ({
  goal: { id: "g", title: "Goal", description: "", category: "Health", priority: "medium", startDate: start, deadline: null, completedOn: null, archivedOn: null, pauses: [], deleted: false, order: 1, ...extra.goal },
  milestone: { id: "m", goalId: "g", title: "M", description: "", deadline: null, completedOn: null, pauses: [], isDefault: false, deleted: false, order: 1, ...extra.milestone },
  task: { id: "t", milestoneId: "m", title: "T", notes: "", schedule: [{ from: start, rule }], startDate: start, endDate: null, pauses: [], deleted: false, order: 1, ...extra.task },
});

let c = 0;
export const record = (date: string, type: "done" | "skip" = "done") => ({
  id: `c${(c += 1)}`,
  clock: `0000000000001-0000-x`,
  at: `${date}T12:00:00.000Z`,
  device: "x",
  taskId: "t",
  date,
  type,
  ref: "",
});
