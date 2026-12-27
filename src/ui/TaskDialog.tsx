import { Pause, Pencil, Play, Trash2 } from "lucide-react";
import { useState } from "react";
import { formatDay } from "../core/dates";
import { taskProgress, taskStreak } from "../core/progress";
import { boundsOf, currentRule, describeRule, unitsBetween } from "../core/schedule";
import { repo, useData } from "./data";
import { TaskForm } from "./forms";
import { ChangeHistory, CompletionHistory } from "./History";
import { Bar, Button, Dialog, percent, Tabs, useToast } from "./kit";

export const TaskDialog = ({ taskId, onClose }: { taskId: string; onClose: () => void }) => {
  const { contexts, byTask, today, settings, edits } = useData();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<"completions" | "changes">("completions");
  const ctx = contexts.find((c) => c.task.id === taskId);
  if (!ctx) return null;
  const { task, goal, milestone } = ctx;
  if (editing) return <TaskForm task={task} onClose={() => setEditing(false)} />;

  const rows = byTask.get(taskId) ?? [];
  const units = unitsBetween(ctx, rows, boundsOf(ctx).start, today, today, settings.weekStart);
  const paused = task.pauses.some((p) => p.to === null);
  const rule = currentRule(task);
  const recurring = rule.type !== "once" && rule.type !== "flexible";
  const progress = taskProgress(ctx, rows, today, settings.weekStart);
  const count = edits(taskId);
  const end = boundsOf(ctx).end;

  const remove = async () => {
    await repo.deleteTask(taskId);
    onClose();
    toast({ message: `Deleted “${task.title}”.`, action: { label: "Undo", run: () => void repo.undeleteTask(taskId) } });
  };

  return (
    <Dialog title={task.title} onClose={onClose} wide>
      <div className="space-y-5">
        <div>
          <p className="clamp-anywhere text-muted">{milestone.isDefault ? goal.title : `${goal.title} › ${milestone.title}`}</p>
          <p>
            {describeRule(rule)}
            {rule.type !== "once" && `, from ${formatDay(task.startDate, today)}${end ? ` to ${formatDay(end, today)}` : ""}`}
            {paused && " (paused)"}
          </p>
          {task.notes && <p className="clamp-anywhere mt-2 whitespace-pre-wrap">{task.notes}</p>}
        </div>
        <div>
          <div className="mb-1 flex justify-between text-sm">
            <span className="text-muted">{recurring && !end ? "Kept up over 28 days" : "Progress"}</span>
            <span className="font-medium tabular-nums">{percent(progress)}</span>
          </div>
          <Bar value={progress} label="Task progress" />
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Done", rows.filter((r) => r.type === "done").length],
            ["Missed", units.filter((u) => u.state === "missed").length],
            ["Skipped", rows.filter((r) => r.type === "skip").length],
            recurring
              ? [rule.type === "weekly" ? "Weeks in a row" : "In a row", taskStreak(ctx, rows, today, settings.weekStart)]
              : ["Times edited", count],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-sunken px-3 py-2">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="text-xl font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setEditing(true)}>
            <Pencil size={16} aria-hidden /> Edit
          </Button>
          {recurring && (
            <Button onClick={() => void (paused ? repo.resumeTask(taskId) : repo.pauseTask(taskId))}>
              {paused ? <Play size={16} aria-hidden /> : <Pause size={16} aria-hidden />}
              {paused ? "Resume" : "Pause"}
            </Button>
          )}
          <Button variant="danger" onClick={() => void remove()}>
            <Trash2 size={16} aria-hidden /> Delete
          </Button>
        </div>
        <div className="space-y-3">
          <Tabs
            label="History"
            value={tab}
            onChange={setTab}
            options={[
              { value: "completions", label: "Completion history" },
              { value: "changes", label: `Edits (${count})` },
            ]}
          />
          {tab === "completions" ? <CompletionHistory taskId={taskId} /> : <ChangeHistory ids={[taskId]} />}
        </div>
      </div>
    </Dialog>
  );
};
