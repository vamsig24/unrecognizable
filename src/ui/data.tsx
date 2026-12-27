import { useLiveQuery } from "dexie-react-hooks";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { activeCompletions, editCount } from "../core/log";
import { goalProgress, milestoneProgress, type CompletionsByTask } from "../core/progress";
import type { Change, Completion, Goal, Milestone, Settings, TaskContext } from "../core/types";
import { db } from "../data/db";
import { DEFAULT_SETTINGS, Repo, SETTINGS_ID } from "../data/repo";

export const repo = new Repo(db);

const group = <T,>(rows: T[], key: (row: T) => string) => {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const list = map.get(k);
    if (list) list.push(row);
    else map.set(k, [row]);
  }
  return map;
};
const byOrder = (a: { order: number; id: string }, b: { order: number; id: string }) =>
  a.order - b.order || (a.id < b.id ? -1 : 1);

interface AppData {
  today: string;
  settings: Settings;
  goals: Goal[];
  milestones: Milestone[];
  contexts: TaskContext[];
  /** Completions that still stand. */
  completions: Completion[];
  byTask: CompletionsByTask;
  /** Every completion row for a task, including undone ones. */
  completionLog: Map<string, Completion[]>;
  changes: Map<string, Change[]>;
  unsynced: number;
  edits: (id: string) => number;
  progressOf: (goal: Goal) => number;
  milestoneProgressOf: (m: Milestone) => number;
}

const DataContext = createContext<AppData | null>(null);
export const useData = () => {
  const data = useContext(DataContext);
  if (!data) throw new Error("useData needs DataProvider");
  return data;
};

const useToday = () => {
  const [today, setToday] = useState(repo.today);
  useEffect(() => {
    const check = () => setToday(repo.today());
    const timer = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return today;
};

export const DataProvider = ({ children }: { children: ReactNode }) => {
  const today = useToday();
  const goals = useLiveQuery(() => db.goals.toArray(), []);
  const milestones = useLiveQuery(() => db.milestones.toArray(), []);
  const tasks = useLiveQuery(() => db.tasks.toArray(), []);
  const rows = useLiveQuery(() => db.completions.orderBy("clock").toArray(), []);
  const changeRows = useLiveQuery(() => db.changes.orderBy("clock").toArray(), []);
  const settingsRow = useLiveQuery(async () => (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS, []);

  const value = useMemo<AppData | null>(() => {
    if (!goals || !milestones || !tasks || !rows || !changeRows || !settingsRow) return null;
    const liveGoals = goals.filter((g) => !g.deleted).sort(byOrder);
    const goalById = new Map(liveGoals.map((g) => [g.id, g]));
    const liveMilestones = milestones.filter((m) => !m.deleted && goalById.has(m.goalId)).sort(byOrder);
    const milestoneById = new Map(liveMilestones.map((m) => [m.id, m]));
    const contexts = tasks
      .filter((t) => !t.deleted && milestoneById.has(t.milestoneId))
      .sort(byOrder)
      .map((task) => {
        const milestone = milestoneById.get(task.milestoneId)!;
        return { task, milestone, goal: goalById.get(milestone.goalId)! };
      });
    const completions = activeCompletions(rows);
    const byTask = group(completions, (c) => c.taskId);
    const changes = group<Change>(changeRows, (c) => c.entityId);
    const ws = settingsRow.weekStart;
    return {
      today,
      settings: settingsRow,
      goals: liveGoals,
      milestones: liveMilestones,
      contexts,
      completions,
      byTask,
      completionLog: group<Completion>(rows, (c) => c.taskId),
      changes,
      unsynced: [...changeRows, ...rows].filter((r) => !r.synced).length,
      edits: (id) => editCount(changes.get(id) ?? []),
      progressOf: (g) => goalProgress(g, liveMilestones, contexts, byTask, today, ws),
      milestoneProgressOf: (m) => milestoneProgress(m, contexts, byTask, today, ws),
    };
  }, [goals, milestones, tasks, rows, changeRows, settingsRow, today]);

  if (!value) return null;
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};
