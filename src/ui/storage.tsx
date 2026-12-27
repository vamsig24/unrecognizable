import { useLiveQuery } from "dexie-react-hooks";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { db, getMeta } from "../data/db";
import { fileApi } from "../storage/file-api";
import { DataFileError, startOver, syncFile } from "../storage/store";
import { repo, useData } from "./data";
import { Button, cx } from "./kit";

interface Storage {
  /** Why the last save failed. The change is safe in this browser and is tried again. */
  problem: string | null;
  savedAt: string | null;
  sync: (check: boolean) => Promise<void>;
  startOver: () => Promise<void>;
}
const StorageContext = createContext<Storage | null>(null);
export const useStorage = () => {
  const value = useContext(StorageContext);
  if (!value) throw new Error("useStorage needs StorageProvider");
  return value;
};
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "The app couldn't use its data file.");

/** Opens the data file before showing the app, then saves every change to it straight away. */
export const StorageProvider = ({ children }: { children: ReactNode }) => {
  const { unsynced } = useData();
  const savedAt = useLiveQuery(async () => (await getMeta<string>(db, "savedAt")) ?? null, []) ?? null;
  const [opened, setOpened] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The file itself has a mistake in it. The app stops, so it can't save over it. */
  const [broken, setBroken] = useState<string | null>(null);
  const stopped = useRef(false);

  const sync = useCallback(async (check: boolean) => {
    if (stopped.current && !check) return;
    try {
      await syncFile(repo, fileApi, { check });
      stopped.current = false;
      setBroken(null);
      setProblem(null);
      setOpened(true);
    } catch (e) {
      if (e instanceof DataFileError) {
        stopped.current = true;
        setBroken(e.message);
      } else setProblem(messageOf(e));
    }
  }, []);

  useEffect(() => {
    void sync(true);
    // Coming back to the tab picks up edits made to the file, or in another browser.
    const check = () => document.visibilityState === "visible" && void sync(true);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [sync]);

  useEffect(() => {
    if (opened && unsynced) void sync(false);
  }, [opened, unsynced, sync]);

  // Keep trying while something is waiting or the file hasn't opened yet.
  useEffect(() => {
    if (!problem) return;
    const timer = setInterval(() => void sync(!opened), 3000);
    return () => clearInterval(timer);
  }, [problem, opened, sync]);

  useEffect(() => {
    if (!unsynced) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsynced]);

  const value = useMemo<Storage>(
    () => ({ problem, savedAt, sync, startOver: () => startOver(repo, fileApi) }),
    [problem, savedAt, sync],
  );

  if (broken || !opened) {
    if (!broken && !problem) return null;
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-5 py-12">
        <h1 className="text-2xl font-semibold tracking-tight">{broken ? "There's a mistake in your data file" : "Your data file couldn't be opened"}</h1>
        <p role="alert" className="clamp-anywhere mt-3 rounded-lg bg-critical-soft p-4 text-critical">
          {broken ?? problem}
        </p>
        {broken && (
          <p className="mt-4">
            The app hasn't changed the file. Open <code>data/unrecognizable.json</code> and correct it, or copy the newest file from{" "}
            <code>data/backups</code> over it, then try again.
          </p>
        )}
        <div className="mt-6">
          <Button variant="primary" onClick={() => void sync(true)}>
            Try again
          </Button>
        </div>
      </main>
    );
  }
  return <StorageContext.Provider value={value}>{children}</StorageContext.Provider>;
};

const timeOf = (iso: string) => {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
};

/** Shows whether the latest changes are in the file. */
export const SaveStatus = ({ compact }: { compact?: boolean }) => {
  const { unsynced } = useData();
  const { problem, savedAt } = useStorage();
  const [Icon, label] = problem
    ? ([CircleAlert, "Not saved yet"] as const)
    : unsynced
      ? ([LoaderCircle, "Saving…"] as const)
      : ([CircleCheck, "Saved on this PC"] as const);
  return (
    <div role="status" className={cx("text-sm", !compact && "px-1")}>
      <p className={cx("flex items-center gap-2 font-medium", problem ? "text-critical" : "text-ink")}>
        <Icon size={16} className={problem ? "" : unsynced ? "animate-spin" : "text-accent"} aria-hidden />
        {label}
      </p>
      {!compact && (problem || savedAt) && (
        <p className={cx("mt-0.5", problem ? "text-critical" : "text-muted")}>{problem ?? `Last change ${timeOf(savedAt!)}`}</p>
      )}
    </div>
  );
};
