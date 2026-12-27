import { CircleAlert, Minus, Pause, Plus, Repeat, SkipForward, Undo2 } from "lucide-react";
import type { AgendaItem } from "../core/agenda";
import { formatDay, formatWeekday, relativeDay } from "../core/dates";
import { taskStreak } from "../core/progress";
import { currentRule, describeRule } from "../core/schedule";
import { repo, useData } from "./data";
import { cx, IconButton, useToast } from "./kit";

export const useMark = () => {
  const toast = useToast();
  return async (item: AgendaItem, next: "done" | "skip" | null, date: string) => {
    const { task } = item.ctx;
    if (item.unit.kind === "single" && next === null) await repo.undoLast(task.id);
    else await repo.mark(task.id, date, next);
    if (next === "skip") {
      toast({
        message: `Skipped “${task.title}”. Streaks aren't affected.`,
        action: { label: "Undo", run: () => void repo.mark(task.id, date, null) },
      });
    }
  };
};

export const CheckButton = ({ checked, label, onClick }: { checked: boolean; label: string; onClick: () => void }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    aria-label={label}
    onClick={onClick}
    className="group -m-2 flex size-10 shrink-0 items-center justify-center rounded-full"
  >
    <span
      className={cx(
        "flex size-6 items-center justify-center rounded-full border-2 transition",
        checked ? "border-accent bg-accent text-accent-ink" : "border-muted/60 group-hover:border-accent",
      )}
    >
      <svg viewBox="0 0 12 12" className={cx("size-3.5 transition", checked ? "opacity-100" : "opacity-0 group-hover:opacity-40")} aria-hidden>
        <path d="M2.5 6.5 5 9l4.5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  </button>
);

const Pips = ({ done, target }: { done: number; target: number }) => (
  <span className="inline-flex items-center gap-1" aria-hidden>
    {Array.from({ length: target }, (_, i) => (
      <span key={i} className={cx("size-2 rounded-full", i < done ? "bg-accent" : "bg-track")} />
    ))}
  </span>
);

/** A task that can be acted on. `date` is the day a tick is recorded against. */
export const TaskRow = ({ item, date, onOpen }: { item: AgendaItem; date: string; onOpen: (taskId: string) => void }) => {
  const { today, byTask, settings } = useData();
  const mark = useMark();
  const { ctx, unit } = item;
  const { task, goal, milestone } = ctx;
  const rule = currentRule(task);
  const counted = rule.type === "flexible" && rule.count > 1;
  const rows = byTask.get(task.id) ?? [];
  const checked =
    unit.kind === "week" ? rows.some((r) => r.type === "done" && r.date === date) : unit.state === "done";
  const streak = rule.type === "once" || rule.type === "flexible" ? 0 : taskStreak(ctx, rows, today, settings.weekStart);

  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      {counted ? (
        <IconButton label={`Add one to ${task.title}`} className="-m-1.5 border text-accent" onClick={() => void repo.addOne(task.id)}>
          <Plus size={16} />
        </IconButton>
      ) : (
        <CheckButton
          checked={checked}
          label={`${checked ? "Mark not done" : "Mark done"}: ${task.title}`}
          onClick={() => void mark(item, checked ? null : "done", unit.kind === "day" ? unit.date! : date)}
        />
      )}
      <button type="button" onClick={() => onOpen(task.id)} className="min-w-0 flex-1 text-left">
        <span className={cx("clamp-anywhere block font-medium", checked && "text-muted line-through decoration-1")}>{task.title}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
          <span className="max-w-full truncate">{milestone.isDefault ? goal.title : `${goal.title} › ${milestone.title}`}</span>
          {unit.kind === "week" && (
            <span className="inline-flex items-center gap-1.5">
              <Pips done={unit.done} target={unit.target} />
              {unit.done} of {unit.target} this week
            </span>
          )}
          {counted && <span>{`${unit.done} of ${unit.target}`}</span>}
          {unit.state === "overdue" && unit.date && (
            <span className="inline-flex items-center gap-1 text-critical">
              <CircleAlert size={14} aria-hidden /> Was due {relativeDay(unit.date, today)}
            </span>
          )}
          {unit.state === "missed" && unit.date && (
            <span className="inline-flex items-center gap-1 text-critical">
              <CircleAlert size={14} aria-hidden />
              {unit.kind === "week"
                ? `Missed: ${unit.done} of ${unit.target}, week of ${formatDay(unit.date, today)}`
                : `Missed ${formatWeekday(unit.date)}, ${formatDay(unit.date, today)}`}
            </span>
          )}
          {streak > 1 && (
            <span className="inline-flex items-center gap-1">
              <Repeat size={13} aria-hidden /> {streak} {rule.type === "weekly" ? "weeks" : "in a row"}
            </span>
          )}
        </span>
      </button>
      {counted && unit.done > 0 && (
        <IconButton label={`Take one back from ${task.title}`} onClick={() => void repo.undoLast(task.id)}>
          <Undo2 size={16} />
        </IconButton>
      )}
      {!checked && unit.kind !== "week" && !counted && (
        <IconButton label={`Skip ${task.title}`} onClick={() => void mark(item, "skip", unit.kind === "day" ? unit.date! : date)}>
          <SkipForward size={16} />
        </IconButton>
      )}
    </li>
  );
};

/** A task in a plain list, with its schedule instead of a tick box. */
export const TaskSummary = ({ taskId, onOpen, children }: { taskId: string; onOpen: (id: string) => void; children?: React.ReactNode }) => {
  const { contexts, byTask } = useData();
  const ctx = contexts.find((c) => c.task.id === taskId);
  if (!ctx) return null;
  const paused = ctx.task.pauses.some((p) => p.to === null);
  const count = (byTask.get(taskId) ?? []).filter((r) => r.type === "done").length;
  return (
    <li className="flex items-center gap-2 px-4 py-2">
      <button type="button" onClick={() => onOpen(taskId)} className="min-w-0 flex-1 text-left">
        <span className="clamp-anywhere block font-medium">{ctx.task.title}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
          {paused ? (
            <span className="inline-flex items-center gap-1">
              <Pause size={13} aria-hidden /> Paused
            </span>
          ) : (
            <span>{describeRule(currentRule(ctx.task))}</span>
          )}
          <Minus size={10} aria-hidden />
          <span>done {count === 1 ? "once" : `${count} times`}</span>
        </span>
      </button>
      {children}
    </li>
  );
};
