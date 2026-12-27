import { APP_NAME } from "../app-name";
import { Download, ExternalLink, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { repo, useData } from "../ui/data";
import { GoogleSetup } from "../ui/GoogleSetup";
import { Button, Dialog, Field, Page, Section, useToast } from "../ui/kit";
import { SyncButton, useSync } from "../ui/sync";
import { getTheme, setTheme, type Theme } from "../ui/theme";

export const Settings = () => {
  const { settings, unsynced, today } = useData();
  const s = useSync();
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [setup, setSetup] = useState(false);
  // "Sign in to sync" elsewhere in the app leads here to finish the one-time setup.
  const location = useLocation();
  useEffect(() => {
    if ((location.state as { setup?: boolean } | null)?.setup) setSetup(true);
  }, [location]);
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const [confirm, setConfirm] = useState<"disconnect" | "erase" | null>(null);

  const download = async () => {
    const url = URL.createObjectURL(new Blob([await repo.exportBackup()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${APP_NAME.toLowerCase()}-backup-${today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const restore = async (f: File) => {
    try {
      const r = await repo.importBackup(await f.text());
      toast({ message: r.changes + r.completions ? `Imported ${r.changes} changes and ${r.completions} completions.` : "Everything in that backup is already here." });
    } catch (e) {
      toast({ tone: "error", message: e instanceof Error ? e.message : "That file couldn't be imported." });
    }
  };

  return (
    <Page title="Settings">
      <div className="max-w-2xl space-y-8">
        <Section title="Google Sheets">
          <div className="card space-y-4 p-5">
            {s.account ? (
              <>
                <p>
                  Linked to <strong className="clamp-anywhere">{s.account}</strong>. Changes save on this device straight
                  away and go to your sheet when you press Sync.
                </p>
                <div className="max-w-60">
                  <SyncButton onSetup={() => setSetup(true)} />
                </div>
                {s.error && <p className="text-critical">{s.error}</p>}
                <div className="flex flex-wrap gap-2">
                  {s.sheetId && (
                    <a
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3.5 font-medium hover:bg-sunken"
                      href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(s.sheetId)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink size={16} aria-hidden /> Open sheet
                    </a>
                  )}
                  <Button onClick={() => setConfirm("disconnect")}>Disconnect</Button>
                </div>
                <p className="text-sm text-muted">Make edits in the app. Anything typed into the sheet's summary tabs is replaced at the next sync.</p>
              </>
            ) : (
              <>
                <p>Sign in to save your goals to a Google Sheet in your own Drive and use them on your other devices.</p>
                <div className="max-w-60">
                  <SyncButton onSetup={() => setSetup(true)} />
                </div>
                {s.error && <p className="text-critical">{s.error}</p>}
              </>
            )}
            {!s.builtIn && s.clientId && (
              <Button variant="ghost" className="-ml-3 text-muted" onClick={() => setSetup(true)}>
                Change client ID
              </Button>
            )}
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

        <Section title="Backup">
          <div className="card space-y-3 p-5">
            <p>A backup file holds your full history. Importing adds what's missing and never replaces what's here.</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void download()}>
                <Download size={16} aria-hidden /> Download backup
              </Button>
              <Button onClick={() => file.current?.click()}>
                <Upload size={16} aria-hidden /> Import backup
              </Button>
              <input
                ref={file}
                type="file"
                accept="application/json,.json"
                aria-label="Backup file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void restore(f);
                }}
              />
            </div>
          </div>
        </Section>

        <Section title="This device">
          <div className="card space-y-3 p-5">
            <p>Removes every goal, task and record from this browser. Your Google Sheet isn't touched.</p>
            <Button variant="danger" onClick={() => setConfirm("erase")}>
              Erase data on this device
            </Button>
          </div>
        </Section>
      </div>

      {setup && (
        <Dialog title="Set up Google sign-in" onClose={() => setSetup(false)} wide>
          <GoogleSetup onSaved={() => setSetup(false)} />
        </Dialog>
      )}
      {confirm === "disconnect" && (
        <Dialog title="Disconnect Google?" onClose={() => setConfirm(null)}>
          <p>Your goals stay on this device and in your sheet, but they'll stop syncing until you sign in again.</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant="primary" onClick={() => void s.disconnect().then(() => setConfirm(null))}>
              Disconnect
            </Button>
          </div>
        </Dialog>
      )}
      {confirm === "erase" && (
        <Dialog title="Erase data on this device?" onClose={() => setConfirm(null)}>
          <p>
            {unsynced
              ? `${unsynced} change${unsynced === 1 ? " isn't" : "s aren't"} in a Google Sheet yet and will be lost for good. Sync or download a backup first to keep ${unsynced === 1 ? "it" : "them"}.`
              : "Everything here is also in your Google Sheet. Sign in again to bring it back."}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => void repo.eraseDevice().then(() => window.location.reload())}>
              Erase
            </Button>
          </div>
        </Dialog>
      )}
    </Page>
  );
};
