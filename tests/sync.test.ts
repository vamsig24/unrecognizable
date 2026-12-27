import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { activeCompletions, foldRecord } from "../src/core/log";
import type { AppDb } from "../src/data/db";
import { GoogleApi } from "../src/sync/google-api";
import { AccountMismatch, syncNow, unlink } from "../src/sync/sync";
import { FakeGoogle } from "./fake-google";
import { device } from "./helpers";

const setup = () => {
  const google = new FakeGoogle();
  const api = () => new GoogleApi(google.token, google.fetch, async () => {});
  return { google, sync: (d: ReturnType<typeof device>) => syncNow(d.repo, api()), api };
};
const rule = { type: "daily" } as const;
const seed = async (d: ReturnType<typeof device>, title = "Run") => {
  const goalId = await d.repo.createGoal({ title, startDate: "2026-03-02" });
  const milestoneId = await d.repo.createMilestone({ goalId, title: "10 km", deadline: "2026-04-01" });
  const taskId = await d.repo.createTask({ milestoneId, title: "Jog", startDate: "2026-03-02", schedule: [{ from: "2026-03-02", rule }] });
  return { goalId, milestoneId, taskId };
};
const state = async (db: AppDb) => ({
  goals: await db.goals.orderBy("id").toArray(),
  milestones: await db.milestones.orderBy("id").toArray(),
  tasks: await db.tasks.orderBy("id").toArray(),
  changes: (await db.changes.orderBy("id").toArray()).map((c) => c.id),
  completions: (await db.completions.orderBy("id").toArray()).map((c) => c.id),
});

describe("first sync", () => {
  it("creates one sheet with readable tabs and the full history", async () => {
    const { google, sync } = setup();
    const d = device("2026-03-04");
    const { taskId, goalId } = await seed(d);
    await d.repo.mark(taskId, "2026-03-02", "done");
    await d.repo.editGoal(goalId, { title: "Run far" });
    const result = await sync(d);
    expect(result).toMatchObject({ created: true, sent: 5, received: 0, ignored: 0, account: "me@example.com" });
    expect(google.file.tabs.map((t) => t.title)).toEqual(["Goals", "Milestones", "Tasks", "Completions", "Changes"]);
    expect(google.rows("Goals")[0]!.slice(0, 8)).toEqual(["Run far", "Other", "Medium", "Active", 3, "2026-03-02", "", 1]);
    expect(google.rows("Tasks")[0]!.slice(2, 9)).toEqual(["Jog", "Every day", "2026-03-02", "", 1, 1, 0]);
    expect(google.rows("Completions")).toHaveLength(1);
    expect(google.rows("Changes")).toHaveLength(4);
    expect(await d.db.changes.where("synced").equals(0).count()).toBe(0);
  });
  it("has nothing to do the second time", async () => {
    const { google, sync } = setup();
    const d = device();
    await seed(d);
    await sync(d);
    expect(await sync(d)).toMatchObject({ created: false, sent: 0, received: 0 });
    expect(google.files).toHaveLength(1);
    expect(google.rows("Changes")).toHaveLength(3);
  });
  it("stores text that looks like a formula as plain text", async () => {
    const { google, sync } = setup();
    const d = device();
    await d.repo.createGoal({ title: "=IMPORTXML(1)", startDate: "2026-03-02" });
    await sync(d);
    expect(google.rows("Goals")[0]![0]).toBe("=IMPORTXML(1)");
  });
  it("sends long histories in several requests", async () => {
    const { google, sync } = setup();
    const d = device();
    const { taskId } = await seed(d);
    for (let i = 0; i < 620; i += 1) await d.repo.addOne(taskId);
    await sync(d);
    expect(google.rows("Completions")).toHaveLength(620);
    expect(google.log.filter((l) => /Completions.*append/.test(l))).toHaveLength(2);
  });
});

describe("two devices", () => {
  it("finds the existing sheet and loads everything", async () => {
    const { google, sync } = setup();
    const [a, b] = [device(), device()];
    const { taskId } = await seed(a);
    await a.repo.mark(taskId, "2026-03-02", "done");
    await sync(a);
    expect(await sync(b)).toMatchObject({ created: false, received: 4, sent: 0 });
    expect(await state(b.db)).toEqual(await state(a.db));
    expect(google.files).toHaveLength(1);
  });
  it("keeps edits to different fields, and the later one for the same field", async () => {
    const { sync } = setup();
    const [a, b] = [device(), device()];
    const { goalId } = await seed(a);
    await sync(a);
    await sync(b);
    a.clock.set("2026-03-03", 9);
    b.clock.set("2026-03-03", 10);
    await a.repo.editGoal(goalId, { title: "From A", category: "Career" });
    await b.repo.editGoal(goalId, { title: "From B", priority: "high" });
    await sync(b);
    await sync(a);
    await sync(b);
    expect(await a.db.goals.get(goalId)).toMatchObject({ title: "From B", category: "Career", priority: "high" });
    expect(await state(b.db)).toEqual(await state(a.db));
    expect(await a.db.changes.filter((c) => c.entityId === goalId && c.action === "edit").count()).toBe(2);
  });
  it("lets a device with a slow clock still change what it has seen", async () => {
    const { sync } = setup();
    const [a, b] = [device("2026-03-10"), device("2026-03-01")];
    const { goalId } = await seed(a);
    await sync(a);
    await sync(b);
    await b.repo.editGoal(goalId, { title: "Edited on B" });
    await sync(b);
    await sync(a);
    expect((await a.db.goals.get(goalId))!.title).toBe("Edited on B");
  });
  it("carries undone completions across", async () => {
    const { sync } = setup();
    const [a, b] = [device(), device()];
    const { taskId } = await seed(a);
    await a.repo.mark(taskId, "2026-03-02", "done");
    await sync(a);
    await sync(b);
    await b.repo.mark(taskId, "2026-03-02", null);
    await sync(b);
    await sync(a);
    expect(activeCompletions(await a.db.completions.toArray())).toHaveLength(0);
  });
  it("always ends up the same, whatever order things happen in", async () => {
    const step = fc.record({
      who: fc.integer({ min: 0, max: 1 }),
      what: fc.constantFrom("goal", "edit", "edit2", "done", "undo", "archive", "delete", "sync", "sync"),
      n: fc.nat(20),
      wait: fc.integer({ min: -5000, max: 5000 }),
    });
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 18 }), async (steps) => {
        const { sync } = setup();
        const devices = [device(), device()];
        for (const { who, what, n, wait } of steps) {
          const d = devices[who]!;
          d.clock.tick(wait);
          const goals = await d.db.goals.orderBy("id").toArray();
          const tasks = await d.db.tasks.orderBy("id").toArray();
          const goal = goals[n % (goals.length || 1)];
          const task = tasks[n % (tasks.length || 1)];
          if (what === "goal") await seed(d, `Goal ${n}`);
          else if (what === "sync") await sync(d);
          else if (what === "edit" && goal) await d.repo.editGoal(goal.id, { title: `Title ${n}` });
          else if (what === "edit2" && goal) await d.repo.editGoal(goal.id, { description: `Text ${n}`, title: `T${who}` });
          else if (what === "archive" && goal) await d.repo.archiveGoal(goal.id);
          else if (what === "delete" && goal) await d.repo.deleteGoal(goal.id);
          else if (what === "done" && task) await d.repo.mark(task.id, "2026-03-02", "done");
          else if (what === "undo" && task) await d.repo.mark(task.id, "2026-03-02", null);
        }
        await sync(devices[0]!);
        await sync(devices[1]!);
        await sync(devices[0]!);
        const [a, b] = await Promise.all(devices.map((d) => state(d.db)));
        expect(b).toEqual(a);
        // What's stored matches what the history says.
        for (const g of a!.goals) {
          expect(foldRecord("goal", g.id, await devices[0]!.db.changes.filter((c) => c.entityId === g.id).toArray())).toEqual(g);
        }
      }),
      { numRuns: 60 },
    );
  }, 60_000);
});

describe("when things go wrong", () => {
  it("retries when Google is busy", async () => {
    const { google, sync } = setup();
    const d = device();
    await seed(d);
    google.failures.push({ match: /Changes.*append/, status: 503, times: 2 }, { match: /batchGet/, status: 429, times: 1 });
    expect(await sync(d)).toMatchObject({ sent: 3 });
  });
  it("doesn't repeat rows when the connection drops after a write went through", async () => {
    const { google, sync } = setup();
    const d = device();
    await seed(d);
    google.failures.push({ match: /Changes.*append/, status: 0, afterWrite: true });
    await expect(sync(d)).rejects.toThrow(/saved here/);
    expect(await d.db.changes.where("synced").equals(0).count()).toBe(3);
    await sync(d);
    expect(google.rows("Changes")).toHaveLength(3);
    expect(await d.db.changes.where("synced").equals(0).count()).toBe(0);
  });
  it("restores rows and tabs deleted from the sheet, and skips damaged rows", async () => {
    const { google, sync } = setup();
    const d = device();
    const { taskId } = await seed(d);
    await d.repo.mark(taskId, "2026-03-02", "done");
    await sync(d);
    google.file.tabs = google.file.tabs.filter((t) => t.title !== "Completions");
    google.tab("Changes").cells.splice(1, 1);
    google.tab("Changes").cells[1]![5] = "oops";
    google.tab("Goals").cells[1]![0] = "Typed by hand";
    const r = await sync(d);
    expect(r).toMatchObject({ ignored: 1, sent: 3, received: 0 });
    expect(google.rows("Completions")).toHaveLength(1);
    expect(google.rows("Goals")[0]![0]).toBe("Run");
    expect(await d.db.goals.count()).toBe(1);
  });
  it("makes a new sheet if the old one was put in the trash", async () => {
    const { google, sync } = setup();
    const d = device();
    await seed(d);
    await sync(d);
    google.file.trashed = true;
    expect(await sync(d)).toMatchObject({ created: true, sent: 3 });
    expect(google.rows("Changes")).toHaveLength(3);
  });
  it("still finds the sheet after it is renamed", async () => {
    const { google, sync } = setup();
    const a = device();
    await seed(a);
    await sync(a);
    google.file.name = "My stuff";
    expect(await sync(device())).toMatchObject({ created: false, received: 3 });
  });
  it("won't mix two accounts", async () => {
    const { google, sync } = setup();
    const d = device();
    await seed(d);
    await sync(d);
    google.account = "other@example.com";
    const writes = google.log.length;
    await expect(sync(d)).rejects.toThrow(AccountMismatch);
    expect(google.log.slice(writes)).toEqual(["GET /drive/v3/about"]);
    await unlink(d.repo);
    expect(await d.db.goals.count()).toBe(1);
    expect(await d.db.changes.where("synced").equals(0).count()).toBe(3);
  });
  it("explains expired sign-ins and APIs that aren't turned on", async () => {
    const { google, sync } = setup();
    const d = device();
    google.failures.push({ match: /about/, status: 403, reason: "accessNotConfigured" });
    await expect(sync(d)).rejects.toThrow(/isn't turned on/);
    const old = new GoogleApi("stale", google.fetch, async () => {});
    await expect(syncNow(d.repo, old)).rejects.toThrow(/expired/);
  });
  it("clears old summary rows after a goal is deleted", async () => {
    const { google, sync } = setup();
    const d = device();
    const { goalId } = await seed(d);
    await seed(d, "Second");
    await sync(d);
    await d.repo.deleteGoal(goalId);
    await sync(d);
    expect(google.rows("Goals").map((r) => r[0])).toEqual(["Second"]);
    expect(google.rows("Tasks")).toHaveLength(1);
  });
});
