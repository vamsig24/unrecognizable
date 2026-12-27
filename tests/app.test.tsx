// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { db } from "../src/data/db";
import { forgetToken, SCOPE } from "../src/sync/google-auth";
import { FakeGoogle } from "./fake-google";

const CLIENT = "123-abc.apps.googleusercontent.com";
let google: FakeGoogle;
let requests: { client_id: string; scope: string; login_hint?: string }[];
let respond: (config: any) => void;

beforeEach(async () => {
  window.location.hash = "#/";
  for (const table of db.tables) await table.clear();
  forgetToken();
  google = new FakeGoogle();
  requests = [];
  respond = (config) => config.callback({ access_token: google.token, expires_in: 3600, scope: SCOPE });
  vi.stubGlobal("fetch", google.fetch);
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: (config) => ({
          requestAccessToken: (options) => {
            requests.push({ client_id: config.client_id, scope: config.scope, ...options });
            respond(config);
          },
        }),
        revoke: (_token, done) => done?.(),
      },
    },
  };
});
afterEach(() => {
  cleanup();
  vi.stubGlobal("fetch", () => Promise.reject(new Error("Tests must not use the network")));
});

const click = (name: string | RegExp, role = "button") => screen.findAllByRole(role, { name }).then((all) => fireEvent.click(all[0]!));
const fill = async (label: string | RegExp, value: string) => fireEvent.change(await screen.findByLabelText(label), { target: { value } });
const withClientId = () => db.meta.put({ key: "clientId", value: CLIENT });

describe("signing in", () => {
  it("asks for a client ID first, then offers Google sign-in", async () => {
    render(<App />);
    await screen.findByText("Set up Google sign-in");
    await fill("Client ID", "not an id");
    await click("Save client ID");
    await screen.findByText(/doesn't look like a client ID/);
    await fill("Client ID", CLIENT);
    await click("Save client ID");
    await screen.findByRole("button", { name: "Sign in with Google" });
  });
  it("explains Google's warnings before sign-in and leads back to the steps", async () => {
    await withClientId();
    render(<App />);
    await screen.findByText(/hasn't verified this app/);
    expect(screen.getByRole("link", { name: "Test users" }).getAttribute("href")).toContain("/auth/audience");
    await click("Back to the setup steps");
    expect(((await screen.findByLabelText("Client ID")) as HTMLInputElement).value).toBe(CLIENT);
    await click("Save client ID");
    await screen.findByRole("button", { name: "Sign in with Google" });
  });
  it("signs in, creates the sheet and opens the app", async () => {
    await withClientId();
    render(<App />);
    await click("Sign in with Google");
    await screen.findByText("Set your first goal");
    expect(requests).toEqual([{ client_id: CLIENT, scope: SCOPE, prompt: "" }]);
    expect(google.files).toHaveLength(1);
    expect(await db.meta.get("account")).toMatchObject({ value: "me@example.com" });
    expect(JSON.stringify(await db.meta.toArray())).not.toContain(google.token);
  });
  it("stays on the welcome screen with a reason when sign-in is cancelled or refused", async () => {
    await withClientId();
    respond = (config) => config.error_callback({ type: "popup_closed" });
    render(<App />);
    await click("Sign in with Google");
    await screen.findAllByText(/closed before sign-in finished/);
    respond = (config) => config.callback({ access_token: google.token, scope: "openid" });
    await click("Sign in with Google");
    await screen.findAllByText(/needs the Google Drive permission/);
    expect(google.log).toHaveLength(0);
  });
  it("works without an account", async () => {
    render(<App />);
    await click(/Skip for now/);
    await screen.findByText("Set your first goal");
    expect(google.log).toHaveLength(0);
  });
  it("opens the setup steps from the sync button on any page, Settings included", async () => {
    render(<App />);
    await click(/Skip for now/);
    for (const page of ["Goals", "Settings"]) {
      await click(page, "link");
      await click("Sign in to sync");
      const dialog = within(await screen.findByRole("dialog"));
      expect(dialog.getByLabelText("Client ID")).toBeTruthy();
      fireEvent.click(dialog.getByRole("button", { name: "Close" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
  });
  it("reuses the sign-in, then asks again with the linked account once it expires", async () => {
    await withClientId();
    render(<App />);
    await click("Sign in with Google");
    await screen.findByText("Set your first goal");
    await click("Sync");
    await screen.findByText("Already up to date.");
    expect(requests).toHaveLength(1);
    google.token = "new-token";
    await click("Sync");
    await screen.findAllByText(/sign-in expired/);
    await click("Sync");
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]!.login_hint).toBe("me@example.com");
    // Let that sync finish, so it can't run on after the test.
    await waitFor(async () => expect(screen.getAllByRole("button", { name: "Sync" })[0]).toHaveProperty("disabled", false));
  });
});

describe("using the app", () => {
  it("goes from goal to milestone to task to done, and syncs it", async () => {
    await withClientId();
    render(<App />);
    await click("Sign in with Google");
    await click("New goal");
    let dialog = within(await screen.findByRole("dialog"));
    expect(document.activeElement).toBe(dialog.getByLabelText("Goal"));
    fireEvent.click(dialog.getByRole("button", { name: "Create goal" }));
    await dialog.findByText("Give the goal a title.");
    fireEvent.change(dialog.getByLabelText("Goal"), { target: { value: "Run a half marathon" } });
    fireEvent.click(dialog.getByRole("button", { name: "Create goal" }));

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
    await click("Sync");
    await waitFor(() => expect(google.rows("Completions")).toHaveLength(1));
    expect(google.rows("Tasks")[0]!.slice(0, 4)).toEqual(["Run a half marathon", "Run 10 km", "Easy jog", "Every day"]);
  });
  it("shows edits with a count, and brings back a deleted goal", async () => {
    render(<App />);
    await click(/Skip for now/);
    await click("New goal");
    await fill("Goal", "Read more");
    await click("Create goal");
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
    await click(/Skip for now/);
    for (const name of ["Goals", "Milestones", "Tasks", "Week", "Analytics", "Settings"]) {
      await click(name, "link");
      await screen.findByRole("heading", { level: 1, name });
    }
  });
});
