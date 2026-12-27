import { Upload } from "lucide-react";
import { useRef, useState } from "react";
import { DataFileError, parseDataFile, planImport, type ImportPlan, type ImportSummary } from "../storage/data-file";
import { fileApi } from "../storage/file-api";
import { repo } from "./data";
import { Button, Dialog, useToast } from "./kit";

const SHOWN = 5;
const ENTITY = { goal: "goal", milestone: "milestone", task: "task" } as const;
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

const lines = (s: ImportSummary) => {
  const out: { text: string; names: string[] }[] = [];
  for (const [verb, lists] of [["Add", s.added], ["Update", s.updated], ["Remove", s.removed]] as const) {
    for (const entity of ["goal", "milestone", "task"] as const) {
      const names = lists[entity];
      if (names.length) out.push({ text: `${verb} ${count(names.length, ENTITY[entity])}`, names });
    }
  }
  if (s.completions) out.push({ text: `Add ${count(s.completions, "completed or skipped day")}`, names: [] });
  if (s.undone) out.push({ text: `Take back ${count(s.undone, "completed or skipped day")}`, names: [] });
  if (s.settings) out.push({ text: "Change your settings", names: [] });
  return out.length ? out : [{ text: "Add history details", names: [] }];
};

/** Picks JSON files, shows what they would change, and imports them once confirmed. */
export const ImportButton = () => {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ plan: ImportPlan; summary: ImportSummary; names: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = async (files: File[]) => {
    try {
      const parsed = [];
      for (const file of files) {
        try {
          parsed.push(parseDataFile(await file.text()));
        } catch (e) {
          if (e instanceof DataFileError && files.length > 1) throw new DataFileError(`${file.name}: ${e.message}`);
          throw e;
        }
      }
      const { plan, summary, empty } = await planImport(repo, parsed);
      if (empty) toast({ message: "Everything in that file is already here." });
      else setPending({ plan, summary, names: files.map((f) => f.name).join(", ") });
    } catch (e) {
      setError(e instanceof Error ? e.message : "That file couldn't be read.");
    }
  };
  const run = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await fileApi.backUp("before-import");
      await repo.applyImport(pending.plan);
      toast({ message: "Import finished." });
      setPending(null);
    } catch (e) {
      setPending(null);
      setError(e instanceof Error ? e.message : "The import didn't finish.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button onClick={() => input.current?.click()}>
        <Upload size={16} aria-hidden /> Import JSON
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        accept="application/json,.json"
        aria-label="JSON files to import"
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void choose(files);
        }}
      />
      {pending && (
        <Dialog title="Import this file?" onClose={() => setPending(null)}>
          <p className="clamp-anywhere text-muted">{pending.names}</p>
          <ul className="mt-3 space-y-2">
            {lines(pending.summary).map(({ text, names }) => (
              <li key={text}>
                <strong className="font-semibold">{text}</strong>
                {names.length > 0 && (
                  <span className="clamp-anywhere block text-muted">
                    {names.slice(0, SHOWN).join(", ")}
                    {names.length > SHOWN && ` and ${names.length - SHOWN} more`}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-muted">Everything else stays as it is. A copy of your current file goes to data/backups first.</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setPending(null)}>Cancel</Button>
            <Button variant="primary" disabled={busy} onClick={() => void run()}>
              Import
            </Button>
          </div>
        </Dialog>
      )}
      {error && (
        <Dialog title="Nothing was imported" onClose={() => setError(null)}>
          <p className="clamp-anywhere">{error}</p>
          <div className="mt-5 flex justify-end">
            <Button variant="primary" onClick={() => setError(null)}>
              OK
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
};
