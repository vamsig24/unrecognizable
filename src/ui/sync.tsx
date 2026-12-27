import { useLiveQuery } from "dexie-react-hooks";
import { CloudOff, LoaderCircle, RefreshCw } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { SHEET_NAME } from "../app-name";
import { db, getMeta, setMeta } from "../data/db";
import { GoogleApi, GoogleError } from "../sync/google-api";
import { currentToken, forgetToken, loadGoogle, signIn, signOut } from "../sync/google-auth";
import { syncNow, unlink, type SyncResult } from "../sync/sync";
import { repo, useData } from "./data";
import { Button, cx, useToast } from "./kit";

const BUILT_IN_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "").trim();

interface SyncState {
  ready: boolean;
  clientId: string;
  /** The client ID came from the build, so there is nothing to set up. */
  builtIn: boolean;
  account: string | null;
  sheetId: string | null;
  lastSync: string | null;
  busy: boolean;
  error: string | null;
  sync: () => Promise<SyncResult | null>;
  disconnect: () => Promise<void>;
  saveClientId: (value: string) => Promise<void>;
}
const SyncContext = createContext<SyncState | null>(null);
export const useSync = () => {
  const state = useContext(SyncContext);
  if (!state) throw new Error("useSync needs SyncProvider");
  return state;
};

const summary = (r: SyncResult) => {
  if (r.created) return `Created “${SHEET_NAME}” in your Google Drive and saved everything to it.`;
  if (!r.sent && !r.received) return "Already up to date.";
  return `Synced. ${r.sent} sent, ${r.received} received.`;
};

export const SyncProvider = ({ children }: { children: ReactNode }) => {
  const toast = useToast();
  const meta = useLiveQuery(async () => {
    const [clientId, account, sheetId, lastSync] = await Promise.all(
      ["clientId", "account", "sheetId", "lastSync"].map((k) => getMeta<string>(db, k)),
    );
    return { clientId, account, sheetId, lastSync };
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientId = BUILT_IN_CLIENT_ID || meta?.clientId || "";
  const account = meta?.account ?? null;

  useEffect(() => {
    // If this fails, the click will retry and report it.
    if (clientId) void loadGoogle().catch(() => {});
  }, [clientId]);

  const sync = useCallback(async () => {
    if (busy || !clientId) return null;
    setBusy(true);
    setError(null);
    try {
      const token = await signIn(clientId, account ?? undefined);
      const work = () => syncNow(repo, new GoogleApi(token));
      // One sync at a time, even with the app open in several tabs.
      const result = navigator.locks ? await navigator.locks.request("waypoint-sync", work) : await work();
      toast({ message: summary(result) });
      if (result.ignored) {
        toast({
          tone: "error",
          message: `${result.ignored} row${result.ignored === 1 ? "" : "s"} in the sheet couldn't be read and ${result.ignored === 1 ? "was" : "were"} left out.`,
        });
      }
      return result;
    } catch (e) {
      // An expired token, or one for the wrong account, must not be used again.
      if (!(e instanceof GoogleError) || e.status === 401) forgetToken();
      const message = e instanceof Error ? e.message : "Sync failed. Try again.";
      setError(message);
      toast({ tone: "error", message });
      return null;
    } finally {
      setBusy(false);
    }
  }, [account, busy, clientId, toast]);

  const value = useMemo<SyncState>(
    () => ({
      ready: meta !== undefined,
      clientId,
      builtIn: Boolean(BUILT_IN_CLIENT_ID),
      account,
      sheetId: meta?.sheetId ?? null,
      lastSync: meta?.lastSync ?? null,
      busy,
      error,
      sync,
      disconnect: async () => {
        if (currentToken(clientId)) await signOut();
        forgetToken();
        await unlink(repo);
        setError(null);
      },
      saveClientId: async (v) => {
        forgetToken();
        await setMeta(db, "clientId", v.trim());
      },
    }),
    [meta, clientId, account, busy, error, sync],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
};

const ago = (iso: string) => {
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / 1440)} d ago`;
};

export const syncLabel = (s: SyncState, unsynced: number) => {
  if (s.busy) return "Syncing…";
  if (!s.account) return "Saved on this device only";
  if (s.error) return "Last sync failed";
  if (unsynced) return `${unsynced} change${unsynced === 1 ? "" : "s"} to sync`;
  return s.lastSync ? `Synced ${ago(s.lastSync)}` : "Not synced yet";
};

export const SyncButton = ({ compact, onSetup }: { compact?: boolean; onSetup: () => void }) => {
  const s = useSync();
  const { unsynced } = useData();
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  const label = syncLabel(s, unsynced);
  const Icon = s.busy ? LoaderCircle : s.account ? RefreshCw : CloudOff;
  return (
    <div className={cx(compact ? "flex items-center gap-2" : "space-y-1.5")}>
      <Button
        variant={s.account && unsynced ? "primary" : "secondary"}
        className={compact ? "" : "w-full"}
        disabled={s.busy}
        onClick={() => (s.clientId ? void s.sync() : onSetup())}
        title={label}
      >
        <Icon size={16} className={s.busy ? "animate-spin" : ""} aria-hidden />
        {s.account ? "Sync" : "Sign in to sync"}
      </Button>
      {!compact && (
        <p className={cx("px-1 text-sm", s.error ? "text-critical" : "text-muted")} role="status">
          {label}
        </p>
      )}
    </div>
  );
};
