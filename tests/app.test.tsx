// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { db } from "../src/data/db";
import { FakeFile } from "./fake-file";

let file: FakeFile;
beforeEach(async () => {
  window.location.hash = "#/";
  for (const table of db.tables) await table.clear();
  file = new FakeFile();
  vi.stubGlobal("fetch", file.fetch);
});
afterEach(async () => {
  // Let the last save finish, so it can't run on after the test.
  if (!file.down) await waitFor(async () => expect(await db.changes.where("synced").equals(0).count()).toBe(0)).catch(() => {});
  cleanup();
  vi.stubGlobal("fetch", () => Promise.reject(new Error("Tests must not use the network")));
});

const click = (name: string | RegExp, role = "button") => screen.findAllByRole(role, { name }).then((all) => fireEvent.click(all[0]!));
const fill = async (label: string | RegExp, value: string) => fireEvent.change(await screen.findByLabelText(label), { target: { value } });
const choose = async (...files: [name: string, text: string][]) =>
  fireEvent.change((await screen.findAllByLabelText("JSON files to import"))[0]!, { target: { files: files.map(([name, text]) => new File([text], name, { type: "application/json" })) } });
const addGoal = async (title: string) => {
  await click("New goal");
  await fill("Goal", title);
  await click("Create goal");
};

describe("using the app", () => {
  it("opens straight to an empty app, with nothing to set up", async () => {
    render(<App />);
    await screen.findByText("Set your first goal");
    expect(file.text).toBeNull();
  });
  it("goes from goal to milestone to task to done, saving each step to the file", async () => {
    render(<App />);
    await click("New goal");
    let dialog = within(await screen.findByRole("dialog"));
    expect(document.activeElement).toBe(dialog.getByLabelText("Goal"));
    fireEvent.click(dialog.getByRole("button", { name: "Create goal" }));
    await dialog.findByText("Give the goal a title.");
    fireEvent.change(dialog.getByLabelText("Goal"), { target: { value: "Run a half marathon" } });
    fireEvent.click(dialog.getByRole("button", { name: "Create goal" }));
    await waitFor(() => expect(file.data.goals).toMatchObject([{ title: "Run a half marathon" }]));

    await click(/Run a half marathon/, "link");
    await click("Add milestone");
    dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Milestone"), { target: { value: "Run 10 km" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add milestone" }));
    await screen.findByRole("heading", { name: "Run 10 km" });

    await click("Add task");
    dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Task"), { target: { value: "Easy jog" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add task" }));
    await screen.findByRole("button", { name: /Easy jog/ });

    await click("Today", "link");
    await click("Mark done: Easy jog", "checkbox");
    await screen.findByText("Everything for today is done");
    await waitFor(() => expect(file.data.completions).toHaveLength(1));
    expect(file.data.tasks).toMatchObject([{ title: "Easy jog", milestoneId: file.data.milestones[0].id }]);
    expect((await screen.findAllByText("Saved on this PC")).length).toBeGreaterThan(0);
  });
  it("shows edits with a count, and brings back a deleted goal", async () => {
    render(<App />);
    await addGoal("Read more");
    await click(/Read more/, "link");
    await screen.findByText("Never edited");
    await click("Edit");
    await fill("Goal", "Read 20 books");
    await click("Save changes");
    await screen.findByText("Edited once");
    expect((await screen.findAllByText("Read more"))[0]!.closest("li")!.textContent).toContain("Read more → Read 20 books");
    await click("Delete goal");
    await screen.findByText("No active goals");
    await click("Undo");
    await screen.findByRole("link", { name: /Read 20 books/ });
  });
  it("opens every page", async () => {
    render(<App />);
    for (const name of ["Goals", "Milestones", "Tasks", "Week", "Analytics", "Settings"]) {
      await click(name, "link");
      await screen.findByRole("heading", { level: 1, name });
    }
  });
});

describe("the data file", () => {
  it("shows when changes can't be saved, then saves them when the server is back", async () => {
    render(<App />);
    await screen.findByText("Set your first goal");
    file.down = true;
    await addGoal("Learn piano");
    await screen.findAllByText("Not saved yet");
    await screen.findAllByRole("link", { name: /Learn piano/ });
    file.down = false;
    await waitFor(() => expect(file.data?.goals).toHaveLength(1), { timeout: 5000 });
    await waitFor(() => expect(screen.queryByText("Not saved yet")).toBeNull());
  }, 10_000);
  it("picks up edits to the file when you come back to the app", async () => {
    render(<App />);
    await addGoal("Learn piano");
    await waitFor(() => expect(file.data?.goals).toHaveLength(1));
    file.edit((f) => (f.goals[0].title = "Learn the cello"));
    fireEvent.focus(window);
    await screen.findAllByRole("link", { name: /Learn the cello/ });
  });
  it("explains a mistake in the file and opens once it's corrected", async () => {
    file.replace('{"goals": [{"title": "Paint"]}');
    render(<App />);
    await screen.findByText("There's a mistake in your data file");
    expect(screen.getByRole("alert").textContent).toMatch(/isn't valid JSON/);
    expect(file.text).toBe('{"goals": [{"title": "Paint"]}');
    file.replace('{"goals": [{"title": "Paint"}]}');
    await click("Try again");
    await screen.findAllByRole("link", { name: /Paint/ });
  });
  it("previews an import, applies it only once confirmed, and backs up first", async () => {
    render(<App />);
    await addGoal("Learn piano");
    await waitFor(() => expect(file.data?.goals).toHaveLength(1));
    const id = file.data.goals[0].id;
    await click("Settings", "link");
    const text = JSON.stringify({ goals: [{ id, title: "Learn piano well" }, { title: "Paint" }] });
    await choose(["mine.json", text]);
    let dialog = within(await screen.findByRole("dialog"));
    dialog.getByText("Add 1 goal");
    dialog.getByText("Update 1 goal");
    dialog.getByText("Learn piano well");
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(await db.goals.count()).toBe(1);
    await choose(["mine.json", text]);
    dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Import" }));
    await screen.findByText("Import finished.");
    await waitFor(() => expect(file.data.goals.map((g: any) => g.title)).toEqual(["Learn piano well", "Paint"]));
    expect(file.backups.map((b) => b.reason)).toEqual(["before-import"]);
    await choose(["mine.json", text]);
    await screen.findByText("Everything in that file is already here.");
    await choose(["good.json", text], ["bad.json", "oops"]);
    dialog = within(await screen.findByRole("dialog"));
    dialog.getByText(/bad\.json: This isn't valid JSON/);
  });
  it("clears everything after asking, keeping a copy", async () => {
    render(<App />);
    await addGoal("Learn piano");
    await waitFor(() => expect(file.data?.goals).toHaveLength(1));
    await click("Settings", "link");
    await click("Clear all data");
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Clear all data" }));
    await screen.findByText(/Everything was cleared/);
    expect(file.data.goals).toEqual([]);
    expect(file.backups).toHaveLength(1);
    await click("Today", "link");
    await screen.findByText("Set your first goal");
  });
});
