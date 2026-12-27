import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { editCount } from "../src/core/log";
import { DataFileError, parseDataFile, planImport, serialize } from "../src/storage/data-file";
import { startOver, StorageError, syncFile } from "../src/storage/store";
import { FakeFile } from "./fake-file";
import { device } from "./helpers";

type Device = ReturnType<typeof device>;
const DAY = "2026-03-02";
const seed = async ({ repo }: Device) => {
  const goalId = await repo.createGoal({ title: "Run a 10K", startDate: DAY });
  const milestoneId = await repo.createMilestone({ goalId, title: "Run 5 km", deadline: "2026-05-01" });
  const taskId = await repo.createTask({ milestoneId, title: "Easy run", startDate: DAY, schedule: [{ from: DAY, rule: { type: "daily" } }] });
  await repo.mark(taskId, DAY, "done");
  return { goalId, milestoneId, taskId };
};
const open = (d: Device, file: FakeFile) => syncFile(d.repo, file, { check: true });
const save = (d: Device, file: FakeFile) => syncFile(d.repo, file, { check: false });
const state = async ({ db }: Device) => {
  const sorted = async (t: { toArray(): Promise<{ id: string }[]> }) => (await t.toArray()).sort((a, b) => (a.id < b.id ? -1 : 1));
  return { goals: await sorted(db.goals), milestones: await sorted(db.milestones), tasks: await sorted(db.tasks), completions: (await sorted(db.completions)).map((r) => r.id), changes: (await sorted(db.changes)).map((r) => r.id) };
};
const load = async (d: Device, ...texts: string[]) => {
  const { plan, summary, empty } = await planImport(d.repo, texts.map(parseDataFile));
  await d.repo.applyImport(plan);
  return { summary, empty };
};

describe("saving to the file", () => {
  it("writes readable lists, and another browser opens exactly the same data", async () => {
    const [a, b, file] = [device(), device(), new FakeFile()];
    await open(a, file);
    expect(file.text).toBeNull();
    const { goalId } = await seed(a);
    await a.repo.saveSettings({ weekStart: 0 });
    await save(a, file);
    expect(file.data).toMatchObject({ version: 2, goals: [{ id: goalId, title: "Run a 10K" }], milestones: [{ title: "Run 5 km" }], tasks: [{ title: "Easy run" }], settings: { weekStart: 0 } });
    expect(await a.db.changes.where("synced").equals(0).count()).toBe(0);
    await open(b, file);
    expect(await state(b)).toEqual(await state(a));
    const writes = file.writes;
    await open(a, file);
    await open(b, file);
    expect(file.writes).toBe(writes);
  });
  it("keeps changes made while the server is stopped, and saves them afterwards", async () => {
    const [a, file] = [device(), new FakeFile()];
    await open(a, file);
    file.down = true;
    const { goalId } = await seed(a);
    await expect(save(a, file)).rejects.toThrow(StorageError);
    file.down = false;
    await open(a, file);
    expect(file.data.goals[0].id).toBe(goalId);
    expect(file.data.completions).toHaveLength(1);
  });
  it("keeps both sides when two tabs save at once", async () => {
    const [a, b, file] = [device(), device(), new FakeFile()];
    await open(a, file);
    await open(b, file);
    await a.repo.createGoal({ title: "From A", startDate: DAY });
    await b.repo.createGoal({ title: "From B", startDate: DAY });
    file.beforeWrite = () => save(b, file).then(() => undefined);
    await save(a, file);
    await open(b, file);
    expect(file.data.goals.map((g: any) => g.title).sort()).toEqual(["From A", "From B"]);
    expect(await state(a)).toEqual(await state(b));
  });
  it("leaves deleted items, and what was in them, out of the lists but in the history", async () => {
    const [a, b, file] = [device(), device(), new FakeFile()];
    await open(a, file);
    const { goalId } = await seed(a);
    await a.repo.deleteGoal(goalId);
    await save(a, file);
    expect([file.data.goals, file.data.milestones, file.data.tasks]).toEqual([[], [], []]);
    await open(b, file);
    expect(await b.db.changes.where("synced").equals(0).count()).toBe(0);
    await b.repo.undeleteGoal(goalId);
    await save(b, file);
    expect(file.data.tasks).toHaveLength(1);
  });
  it("goes back to an older copy when the file is replaced with one", async () => {
    const [a, file] = [device(), new FakeFile()];
    await open(a, file);
    const { goalId } = await seed(a);
    await save(a, file);
    const older = file.text!;
    a.clock.tick();
    await a.repo.editGoal(goalId, { title: "Changed later" });
    await save(a, file);
    file.replace(older);
    await open(a, file);
    expect((await a.db.goals.get(goalId))!.title).toBe("Run a 10K");
  });
  it("starts over with an empty file and keeps a copy that can be imported", async () => {
    const [a, file] = [device(), new FakeFile()];
    await open(a, file);
    await seed(a);
    await save(a, file);
    const before = await state(a);
    await startOver(a.repo, file);
    expect(file.data).toMatchObject({ goals: [], changes: [], completions: [] });
    expect(await a.db.goals.count()).toBe(0);
    expect(file.backups).toHaveLength(1);
    await load(a, file.backups[0]!.text);
    expect(await state(a)).toEqual(before);
  });
  it("ends up the same everywhere after random work in three browsers", async () => {
    let r = 7;
    const stopped = (e: unknown) => expect(e).toBeInstanceOf(StorageError);
    const rnd = (n: number) => (r = (r * 16807) % 2147483647) % n;
    for (let round = 0; round < 25; round += 1) {
      const file = new FakeFile();
      const all = [device(), device(), device()];
      for (const d of all) await open(d, file);
      for (let step = 0; step < 25; step += 1) {
        const d = all[rnd(3)]!;
        d.clock.tick(rnd(5000));
        const goals = await d.db.goals.toArray();
        const tasks = await d.db.tasks.toArray();
        const goal = goals[rnd(Math.max(1, goals.length))];
        const task = tasks[rnd(Math.max(1, tasks.length))];
        const what = rnd(8);
        if (what === 0 || !goal) await d.repo.createGoal({ title: `G${step}`, startDate: DAY });
        else if (what === 1) await d.repo.editGoal(goal.id, { title: `Edit ${step}` });
        else if (what === 2) await d.repo.createTask({ milestoneId: await d.repo.defaultMilestone(goal.id), title: `T${step}`, startDate: DAY, schedule: [{ from: DAY, rule: { type: "daily" } }] });
        else if (what === 3 && task) await d.repo.mark(task.id, DAY, (["done", "skip", null] as const)[rnd(3)]!);
        else if (what === 4) await d.repo.deleteGoal(goal.id);
        else if (what === 5 && file.data?.goals.length) file.edit((f) => (f.goals[0].title = `By hand ${step}`));
        else if (what === 6) await open(d, file).catch(stopped);
        else file.down = rnd(3) === 0;
        await save(d, file).catch(stopped);
      }
      file.down = false;
      for (const d of [...all, ...all]) await open(d, file);
      const first = await state(all[0]!);
      for (const d of all) expect(await state(d)).toEqual(first);
      expect(parseDataFile(file.text ?? "")).toMatchObject({ edits: file.text ? expect.any(Array) : [], removed: [] });
      expect(parseDataFile((await serialize(all[0]!.repo)).text).edits.filter((e) => e.entity !== "settings")).toEqual([]);
    }
  });
});

describe("editing the file by hand", () => {
  const ready = async () => {
    const [a, file] = [device(), new FakeFile()];
    await open(a, file);
    const ids = await seed(a);
    await save(a, file);
    a.clock.tick();
    return { a, file, ...ids };
  };
  it("picks up edits, logs them, and writes them into the history", async () => {
    const { a, file, goalId, taskId } = await ready();
    file.edit((f) => {
      f.goals[0].title = "Run a marathon";
      f.goals[0].deadline = "2026-12-01";
      f.tasks[0].notes = "Slowly";
      f.settings.weekStart = 6;
    });
    await open(a, file);
    expect(await a.db.goals.get(goalId)).toMatchObject({ title: "Run a marathon", deadline: "2026-12-01" });
    expect((await a.db.tasks.get(taskId))!.notes).toBe("Slowly");
    expect((await a.db.settings.toArray())[0]!.weekStart).toBe(6);
    const log = await a.db.changes.where("[entity+entityId]").equals(["goal", goalId]).toArray();
    expect(editCount(log)).toBe(1);
    expect(log.find((c) => c.action === "edit")!.fields.title).toEqual({ from: "Run a 10K", to: "Run a marathon" });
    expect(parseDataFile(file.text!).edits).toEqual([]);
  });
  it("adds new items without ids, finishing them off, and removes ones taken out", async () => {
    const { a, file, goalId, taskId, milestoneId } = await ready();
    file.edit((f) => {
      f.goals.push({ title: "Read more" });
      f.tasks = [{ goalId, title: "Stretch", schedule: { type: "weekly", times: 3 } }];
      f.completions.push({ taskId, date: "2026-03-01" });
    });
    await open(a, file);
    expect((await a.db.goals.toArray()).map((g) => g.title).sort()).toEqual(["Read more", "Run a 10K"]);
    const stretch = (await a.db.tasks.toArray()).find((t) => t.title === "Stretch")!;
    expect(stretch).toMatchObject({ milestoneId: `${goalId}-default`, schedule: [{ rule: { type: "weekly", times: 3 } }] });
    expect((await a.db.tasks.get(taskId))!.deleted).toBe(true);
    expect((await a.db.milestones.get(milestoneId))!.deleted).toBe(false);
    expect(await a.db.completions.count()).toBe(2);
    expect(file.data.goals.every((g: any) => g.id && g.startDate)).toBe(true);
    const settled = file.text;
    await open(a, file);
    expect(file.text).toBe(settled);
  });
  it("stops at a mistake without changing the file or what's waiting to be saved", async () => {
    const { a, file, goalId } = await ready();
    const good = file.text!;
    const mistakes: [string, RegExp][] = [
      [good.slice(0, -40), /isn't valid JSON/],
      ['{"hello":1}', /no goals/],
      [good.replace('"deadline": "2026-05-01"', '"deadline": "May 1"'), /milestones, item 1 \(“Run 5 km”\): deadline – Not a valid date/],
      [good.replace('"version": 2', '"version": 3'), /newer version/],
      [JSON.stringify({ ...JSON.parse(good), tasks: [{ title: "Lost", milestoneId: "nope", schedule: { type: "daily" } }] }), /tasks, item 1 \(“Lost”\): no milestone has the id “nope”/],
      [JSON.stringify({ ...JSON.parse(good), goals: {} }), /“goals” should be a list/],
    ];
    await a.repo.editGoal(goalId, { description: "Waiting to be saved" });
    for (const [text, message] of mistakes) {
      file.replace(text);
      const { writes } = file;
      await expect(open(a, file)).rejects.toThrow(message);
      await expect(open(a, file)).rejects.toThrow(DataFileError);
      expect(file.text).toBe(text);
      expect(file.writes).toBe(writes);
    }
    file.replace(`\uFEFF${good}`);
    await open(a, file);
    expect(file.data.goals[0]).toMatchObject({ title: "Run a 10K", description: "Waiting to be saved" });
    expect(file.data.tasks).toHaveLength(1);
  });
});

describe("importing files", () => {
  it("brings an exported file into an empty app, and adds nothing the second time", async () => {
    const [a, b] = [device(), device()];
    await seed(a);
    const { text } = await serialize(a.repo);
    const { summary } = await load(b, text);
    expect(summary).toMatchObject({ added: { goal: ["Run a 10K"], milestone: ["Run 5 km"], task: ["Easy run"] }, completions: 1 });
    expect(await state(b)).toEqual(await state(a));
    expect((await load(b, text)).empty).toBe(true);
  });
  it("updates the app from an exported file that was edited", async () => {
    const a = device();
    const { goalId, taskId } = await seed(a);
    const data = JSON.parse((await serialize(a.repo)).text);
    data.goals[0].priority = "high";
    data.completions[0].date = "2026-03-01";
    data.tasks = [];
    a.clock.tick();
    await a.repo.editGoal(goalId, { description: "Newer, made in the app" });
    const { summary } = await load(a, JSON.stringify(data));
    expect(summary).toMatchObject({ updated: { goal: ["Run a 10K"], task: [] }, removed: { task: [] }, completions: 1, undone: 1 });
    expect(await a.db.goals.get(goalId)).toMatchObject({ priority: "high", description: "Newer, made in the app" });
    expect((await a.db.tasks.get(taskId))!.deleted).toBe(false);
    expect((await load(a, JSON.stringify(data))).empty).toBe(true);
  });
  it("lets the newest change win when the file is just older", async () => {
    const a = device();
    const { goalId, milestoneId } = await seed(a);
    const { text } = await serialize(a.repo);
    a.clock.tick();
    await a.repo.editGoal(goalId, { title: "Newer title" });
    await a.repo.deleteMilestone(milestoneId);
    expect((await load(a, text)).empty).toBe(true);
    expect((await a.db.goals.get(goalId))!.title).toBe("Newer title");
  });
  it("takes a simple file written by hand, matching by title, and can bring back deleted items", async () => {
    const a = device();
    const { goalId, taskId } = await seed(a);
    await a.repo.deleteGoal(goalId);
    const simple = JSON.stringify({ goals: [{ id: goalId, title: "Run a 10K" }, { title: "Save money", category: "Finance" }], completions: [{ taskId, date: DAY }, { taskId, date: "2026-03-03", type: "skip" }] });
    const { summary } = await load(a, simple);
    expect(summary).toMatchObject({ added: { goal: ["Run a 10K", "Save money"] }, completions: 1 });
    await load(a, JSON.stringify({ goals: [{ title: "Save money", priority: "low" }] }));
    expect((await a.db.goals.toArray()).filter((g) => g.title === "Save money")).toMatchObject([{ priority: "low", category: "Finance" }]);
  });
  it("reads the example in the README, and importing it again another day changes nothing", async () => {
    const a = device();
    const example = (await readFile("README.md", "utf8")).match(/```json\n([\s\S]*?)```/)![1]!;
    expect((await load(a, example)).summary.added).toMatchObject({ goal: ["Run a 10 km race"], milestone: ["Run 6 km"], task: ["Easy run", "Stretch"] });
    a.clock.set("2026-03-20");
    expect((await load(a, example)).empty).toBe(true);
  });
  it("applies a changed schedule from today, and accepts every kind", async () => {
    const a = device();
    const { taskId } = await seed(a);
    a.clock.set("2026-03-10");
    const rules = [{ type: "weekdays", days: [1, 3] }, { type: "weekly", times: 3 }, { type: "interval", every: 2 }, { type: "monthly", day: 31 }, { type: "once", date: "2026-04-01" }, { type: "flexible", count: 12 }];
    for (const schedule of rules) {
      await load(a, JSON.stringify({ tasks: [{ id: taskId, schedule }] }));
      expect((await a.db.tasks.get(taskId))!.schedule).toMatchObject([{ from: DAY, rule: { type: "daily" } }, { from: "2026-03-10", rule: schedule }]);
    }
    await expect(load(a, JSON.stringify({ tasks: [{ id: taskId, schedule: { type: "sometimes" } }] }))).rejects.toThrow(/tasks, item 1, schedule: type/);
  });
  it("reads several files at once, in any order", async () => {
    const a = device();
    await load(a, JSON.stringify({ milestones: [{ id: "m1", goalId: "g1", title: "Half way" }] }), JSON.stringify({ goals: [{ id: "g1", title: "Paint" }] }));
    expect(await a.db.milestones.get("m1")).toMatchObject({ goalId: "g1", title: "Half way" });
  });
  it("imports a backup from the Google version", async () => {
    const [a, b] = [device(), device()];
    await seed(a);
    const { changes, completions } = JSON.parse((await serialize(a.repo)).text);
    await load(b, JSON.stringify({ app: "waypoint", version: 1, exportedAt: "2026-03-02T09:00:00.000Z", changes, completions }));
    expect(await state(b)).toEqual(await state(a));
  });
  it("changes nothing when any part of a file is wrong", async () => {
    const a = device();
    await seed(a);
    const before = await state(a);
    for (const bad of ["null", "[]", "{}", '{"goals":[{"title":""}]}', '{"goals":[{"title":"x","priority":"urgent"}]}', '{"goals":[{"title":"ok"}],"completions":[{"taskId":"nope","date":"2026-03-02"}]}', '{"goals":[{"id":"a","title":"x"},{"id":"a","title":"y"}]}', '{"changes":[{"id":"x"}]}']) {
      await expect(load(a, bad)).rejects.toThrow(DataFileError);
    }
    expect(await state(a)).toEqual(before);
  });
});
