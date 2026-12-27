import { formatDay, formatMonth, isDay } from "../core/dates";
import { describeRule } from "../core/schedule";
import type { Action, Change, Completion, Revision } from "../core/types";
import { useData } from "./data";

const FIELD_NAMES: Record<string, string> = {
  title: "Title",
  description: "Description",
  notes: "Notes",
  category: "Category",
  priority: "Priority",
  startDate: "Start",
  endDate: "End",
  deadline: "Deadline",
  schedule: "Schedule",
  milestoneId: "Milestone",
  goalId: "Goal",
};
const VERBS: Record<Action, string> = {
  create: "Created",
  edit: "Edited",
  reorder: "Reordered",
  complete: "Marked complete",
  reopen: "Reopened",
  archive: "Archived",
  restore: "Restored",
  pause: "Paused",
  resume: "Resumed",
  delete: "Deleted",
  undelete: "Brought back",
};

const when = (iso: string) => {
  const date = new Date(iso);
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

const Value = ({ field, value }: { field: string; value: unknown }) => {
  const { milestones, goals } = useData();
  let text: string;
  if (value === null || value === undefined || value === "") text = "none";
  else if (field === "schedule") text = describeRule((value as Revision[]).at(-1)!.rule);
  else if (field === "milestoneId") text = milestones.find((m) => m.id === value)?.title ?? "a deleted milestone";
  else if (field === "goalId") text = goals.find((g) => g.id === value)?.title ?? "a deleted goal";
  else if (typeof value === "string" && isDay(value)) text = formatDay(value);
  else text = String(value);
  return <span className="clamp-anywhere">{text.length > 160 ? `${text.slice(0, 160)}…` : text}</span>;
};

/** What changed and when. Completions are listed separately. */
export const ChangeHistory = ({ ids, names }: { ids: string[]; names?: Map<string, string> }) => {
  const { changes } = useData();
  const rows: Change[] = ids
    .flatMap((id) => changes.get(id) ?? [])
    .filter((c) => c.action !== "reorder")
    .sort((a, b) => (a.clock < b.clock ? 1 : -1));
  if (!rows.length) return <p className="text-muted">No changes yet.</p>;
  return (
    <ol className="space-y-3">
      {rows.slice(0, 100).map((c) => (
        <li key={c.id} className="border-l-2 pl-3">
          <p className="text-sm text-muted">{when(c.at)}</p>
          <p className="clamp-anywhere font-medium">
            {VERBS[c.action]}
            {names?.get(c.entityId) ? ` ${c.entity} “${names.get(c.entityId)}”` : ""}
          </p>
          {c.action === "edit" && (
            <ul className="text-sm">
              {Object.entries(c.fields)
                .filter(([f]) => FIELD_NAMES[f])
                .map(([field, { from, to }]) => (
                  <li key={field}>
                    <span className="text-muted">{FIELD_NAMES[field]}: </span>
                    <span className="text-muted line-through decoration-1">
                      <Value field={field} value={from} />
                    </span>{" "}
                    → <Value field={field} value={to} />
                  </li>
                ))}
            </ul>
          )}
        </li>
      ))}
      {rows.length > 100 && <li className="text-sm text-muted">Showing the latest 100 of {rows.length}. The rest are in your sheet and backups.</li>}
    </ol>
  );
};

export const CompletionHistory = ({ taskId }: { taskId: string }) => {
  const { completionLog } = useData();
  const rows: Completion[] = [...(completionLog.get(taskId) ?? [])].reverse();
  const undone = new Set(rows.filter((r) => r.type === "undo").map((r) => r.ref));
  const shown = rows.filter((r) => r.type !== "undo");
  if (!shown.length) return <p className="text-muted">Nothing recorded yet.</p>;
  return (
    <ul className="divide-y">
      {shown.slice(0, 60).map((r) => (
        <li key={r.id} className="flex flex-wrap justify-between gap-x-3 py-1.5">
          <span className={undone.has(r.id) ? "text-muted line-through" : ""}>
            {r.type === "done" ? "Done" : "Skipped"} for {formatMonth(r.date)} {Number(r.date.slice(8))}
          </span>
          <span className="text-sm text-muted">
            {undone.has(r.id) ? "undone, " : ""}recorded {when(r.at)}
          </span>
        </li>
      ))}
      {shown.length > 60 && <li className="py-1.5 text-sm text-muted">Showing the latest 60 of {shown.length}.</li>}
    </ul>
  );
};
