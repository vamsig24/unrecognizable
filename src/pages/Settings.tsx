import { Download } from "lucide-react";
import { useState } from "react";
import { APP_NAME } from "../app-name";
import { serialize } from "../storage/data-file";
import { repo, useData } from "../ui/data";
import { ImportButton } from "../ui/Import";
import { Button, Dialog, Field, Page, Section, useToast } from "../ui/kit";
import { SaveStatus, useStorage } from "../ui/storage";
import { getTheme, setTheme, type Theme } from "../ui/theme";

export const Settings = () => {
  const { settings, today } = useData();
  const storage = useStorage();
  const toast = useToast();
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const [confirming, setConfirming] = useState(false);

  const download = async () => {
    const { text } = await serialize(repo);
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${APP_NAME.toLowerCase()}-${today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const startOver = async () => {
    setConfirming(false);
    try {
      await storage.startOver();
      toast({ message: "Everything was cleared. The old file is in data/backups." });
    } catch (e) {
      toast({ tone: "error", message: e instanceof Error ? e.message : "Nothing was cleared. Try again." });
    }
  };

  return (
    <Page title="Settings">
      <div className="max-w-2xl space-y-8">
        <Section title="Your data file">
          <div className="card space-y-4 p-5">
            <p>
              Everything saves by itself to <code className="rounded-md bg-sunken px-1.5 py-0.5">data/unrecognizable.json</code>, in
              the app's folder on this computer. Nothing is sent anywhere else.
            </p>
            <SaveStatus />
            <p className="text-sm text-muted">
              You can open that file and edit it. The app picks up your edits when you come back to it, and lists them in each
              item's history. A copy from each day you use the app is kept in data/backups.
            </p>
          </div>
        </Section>

        <Section title="Import and export">
          <div className="card space-y-3 p-5">
            <p>
              Import a JSON file to add new items and update the ones you have. You'll see what will change first, and nothing
              is deleted because it's missing from the file.
            </p>
            <div className="flex flex-wrap gap-2">
              <ImportButton />
              <Button onClick={() => void download()}>
                <Download size={16} aria-hidden /> Download a copy
              </Button>
            </div>
          </div>
        </Section>

        <Section title="Preferences">
          <div className="card grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Week starts on">
              <select className="field" value={settings.weekStart} onChange={(e) => void repo.saveSettings({ weekStart: Number(e.target.value) })}>
                <option value={1}>Monday</option>
                <option value={0}>Sunday</option>
                <option value={6}>Saturday</option>
              </select>
            </Field>
            <Field label="Theme">
              <select
                className="field"
                value={theme}
                onChange={(e) => {
                  const next = e.target.value as Theme;
                  setTheme(next);
                  setThemeState(next);
                }}
              >
                <option value="system">Match device</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </Field>
          </div>
        </Section>

        <Section title="Start over">
          <div className="card space-y-3 p-5">
            <p>Clears every goal, task and record. The current file is copied to data/backups first.</p>
            <Button variant="danger" onClick={() => setConfirming(true)}>
              Clear all data
            </Button>
          </div>
        </Section>
      </div>

      {confirming && (
        <Dialog title="Clear all data?" onClose={() => setConfirming(false)}>
          <p>Your goals, tasks and history will be removed from the app. You can get them back by importing the copy in data/backups.</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => void startOver()}>
              Clear all data
            </Button>
          </div>
        </Dialog>
      )}
    </Page>
  );
};
