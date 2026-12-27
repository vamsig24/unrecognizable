import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { activeCompletions, editCount, foldRecord, nextClock } from "../src/core/log";
import { AppDb } from "../src/data/db";
import { Repo } from "../src/data/repo";
import { device } from "./helpers";

const seed = async (repo: Repo) => {
  const goalId = await repo.createGoal({ title: "Run", startDate: "2026-03-02" });
  const milestoneId = await repo.createMilestone({ goalId, title: "10 km" });
  const taskId = await repo.createTask({ milestoneId, title: "Jog", startDate: "2026-03-02", schedule: [{ from: "2026-03-02", rule: { type: "daily" } }] });
  return { goalId, milestoneId, taskId };
};

it("keeps the saved-data names from before the app was renamed", async () => {
  // Changing any of these hides goals people already have.
  expect(new AppDb().name).toBe("waypoint");
  const source = await readFile("src/sync/google-api.ts", "utf8");
  expect(source).toContain('key: "waypointData", value: "1"');
});

describe("edits", () => {
  it("records what changed and when, and counts saves", async () => {
    const { repo, db, clock } = device();
    const { goalId } = await seed(repo);
    clock.set("2026-03-04");
    await repo.editGoal(goalId, { title: "Run far", priority: "high" });
    await repo.editGoal(goalId, { title: "Run far" });
    const log = await db.changes.orderBy("clock").filter((c) => c.entityId === goalId).toArray();
    expect(log.map((c) => c.action)).toEqual(["create", "edit"]);
    expect(log[1]!.fields).toEqual({ title: { from: "Run", to: "Run far" }, priority: { from: "medium", to: "high" } });
    expect(log[1]!.at).toBe(clock.now().toISOString());
    expect(editCount(log)).toBe(1);
  });
  it("doesn't count completing, archiving or reordering as edits", async () => {
    const { repo, db } = device();
    const { goalId, milestoneId } = await seed(repo);
    const other = await repo.createMilestone({ goalId, title: "21 km" });
    await repo.move("milestone", other, -1, [milestoneId, other]);
    await repo.completeGoal(goalId);
    await repo.reopenGoal(goalId);
    await repo.archiveGoal(goalId);
    expect(editCount(await db.changes.toArray())).toBe(0);
    const rows = await db.milestones.orderBy("id").toArray();
    expect(rows.sort((a, b) => a.order - b.order).map((m) => m.title)).toEqual(["21 km", "10 km"]);
  });
  it("rejects invalid data without logging anything", async () => {
    const { repo, db } = device();
    const { goalId } = await seed(repo);
    const before = await db.changes.count();
    await expect(repo.editGoal(goalId, { deadline: "2026-02-31" })).rejects.toThrow();
    expect(await db.changes.count()).toBe(before);
  });
  it("can reorder items that ended up with the same position", async () => {
    const { repo, db } = device();
    const { goalId } = await seed(repo);
    const ids = [];
    for (const title of ["A", "B", "C"]) ids.push(await repo.createMilestone({ goalId, title, order: 5 }));
    await repo.move("milestone", ids[2]!, -1, ids);
    const rows = (await db.milestones.bulkGet(ids)).map((m) => m!).sort((a, b) => a.order - b.order);
    expect(rows.map((m) => m.title)).toEqual(["A", "C", "B"]);
  });
});

describe("completions", () => {
  it("stay separate from edits, and undoing keeps the record", async () => {
    const { repo, db } = device();
    const { taskId } = await seed(repo);
    const changes = await db.changes.count();
    await repo.mark(taskId, "2026-03-02", "done");
    await repo.mark(taskId, "2026-03-02", "done");
    await repo.mark(taskId, "2026-03-02", null);
    await repo.mark(taskId, "2026-03-02", "skip");
    const rows = await db.completions.orderBy("clock").toArray();
    expect(rows.map((r) => r.type)).toEqual(["done", "undo", "skip"]);
    expect(activeCompletions(rows).map((r) => r.type)).toEqual(["skip"]);
    expect(await db.changes.count()).toBe(changes);
  });
  it("add up for tasks done several times", async () => {
    const { repo, db } = device();
    const { taskId } = await seed(repo);
    await repo.addOne(taskId);
    await repo.addOne(taskId);
    await repo.undoLast(taskId);
    expect(activeCompletions(await db.completions.toArray())).toHaveLength(1);
  });
});

describe("closing and coming back", () => {
  it("doesn't count time spent archived or paused", async () => {
    const { repo, db, clock } = device("2026-03-02");
    const { goalId, taskId } = await seed(repo);
    clock.set("2026-03-05");
    await repo.archiveGoal(goalId);
    await repo.pauseTask(taskId);
    clock.set("2026-03-20");
    await repo.restoreGoal(goalId);
    await repo.resumeTask(taskId);
    expect(await db.goals.get(goalId)).toMatchObject({ archivedOn: null, pauses: [{ from: "2026-03-06", to: "2026-03-19" }] });
    expect((await db.tasks.get(taskId))!.pauses).toEqual([{ from: "2026-03-05", to: "2026-03-19" }]);
  });
  it("leaves no pause when reopened the same day", async () => {
    const { repo, db } = device();
    const { goalId } = await seed(repo);
    await repo.completeGoal(goalId);
    await repo.reopenGoal(goalId);
    expect((await db.goals.get(goalId))!.pauses).toEqual([]);
  });
});

describe("persistence and backups", () => {
  it("survives closing and reopening the database", async () => {
    const { repo, db, clock } = device();
    const { goalId, taskId } = await seed(repo);
    await repo.mark(taskId, "2026-03-02", "done");
    db.close();
    const again = new AppDb(db.name);
    expect((await again.goals.get(goalId))!.title).toBe("Run");
    expect(await again.completions.count()).toBe(1);
    await new Repo(again, clock.now).editGoal(goalId, { title: "Still works" });
    expect((await again.goals.get(goalId))!.title).toBe("Still works");
  });
  it("restores a backup onto an empty device, and importing twice adds nothing", async () => {
    const a = device();
    const b = device();
    const { taskId } = await seed(a.repo);
    await a.repo.mark(taskId, "2026-03-02", "done");
    const file = await a.repo.exportBackup();
    await b.repo.importBackup(file);
    expect(await b.db.tasks.toArray()).toEqual(await a.db.tasks.toArray());
    expect(await b.repo.importBackup(file)).toEqual({ changes: 0, completions: 0 });
  });
  it("refuses files that aren't valid backups and changes nothing", async () => {
    const { repo, db } = device();
    for (const bad of ["not json", "null", "{}", '{"app":"waypoint","version":2,"changes":[],"completions":[]}', '{"app":"waypoint","version":1,"changes":[{"id":"x"}],"completions":[]}']) {
      await expect(repo.importBackup(bad)).rejects.toThrow(/backup/);
    }
    expect(await db.changes.count()).toBe(0);
  });
  it("erases everything but the client ID", async () => {
    const { repo, db } = device();
    await seed(repo);
    await db.meta.put({ key: "clientId", value: "abc" });
    await repo.eraseDevice();
    expect(await db.goals.count()).toBe(0);
    expect(await db.meta.toArray()).toEqual([{ key: "clientId", value: "abc" }]);
  });
});

describe("change clocks", () => {
  it("never run backwards, even if the device clock does", () => {
    const a = nextClock("", "x", 1_000);
    const b = nextClock(a, "x", 500);
    const c = nextClock(b, "x", 500);
    expect(a < b && b < c).toBe(true);
    let last = `0000000001000-9999-x`;
    last = nextClock(last, "x", 1);
    expect(last > "0000000001000-9999-x").toBe(true);
  });
  it("gives no record when the creation is missing", () => {
    expect(foldRecord("goal", "g", [])).toBeNull();
  });
});
