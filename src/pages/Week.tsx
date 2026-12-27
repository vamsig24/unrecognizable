import { Check, ChevronLeft, ChevronRight, Minus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { weekDays } from "../core/agenda";
import { formatDay, formatLongDay, formatWeekday } from "../core/dates";
import { boundsOf, currentRule, describeRule, unitsBetween, type State } from "../core/schedule";
import type { TaskContext } from "../core/types";
import { repo, useData } from "../ui/data";
import { Button, cx, Empty, IconButton, Page } from "../ui/kit";
import { TaskDialog } from "../ui/TaskDialog";

const LABELS: Record<State | "open", string> = {
  done: "done",
  skipped: "skipped",
  missed: "missed",
  overdue: "overdue",
  due: "due",
  upcoming: "planned",
  open: "free",
};

const Cell = ({ state, label, disabled, onClick }: { state: State | "open"; label: string; disabled: boolean; onClick: () => void }) => (
  <button
    type="button"
    aria-label={`${label}, ${LABELS[state]}`}
    aria-pressed={state === "done"}
    title={`${label}, ${LABELS[state]}`}
    disabled={disabled}
    onClick={onClick}
    className={cx(
      "mx-auto flex size-9 items-center justify-center rounded-lg transition",
      state === "done" && "bg-accent text-accent-ink",
      state === "skipped" && "bg-sunken text-muted",
      state === "missed" && "border border-critical text-critical",
      state === "overdue" && "border border-critical text-critical",
      state === "due" && "border-2 border-accent",
      state === "upcoming" && "border",
      state === "open" && "border border-dashed enabled:hover:border-accent",
    )}
  >
    {state === "done" && <Check size={17} strokeWidth={2.5} aria-hidden />}
    {state === "skipped" && <Minus size={16} aria-hidden />}
    {(state === "missed" || state === "overdue") && <X size={15} aria-hidden />}
  </button>
);

export const Week = () => {
  const { contexts, byTask, today, settings } = useData();
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const days = weekDays(today, settings.weekStart, offset);
  const first = days[0]!;
  const last = days[6]!;
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // On narrow screens, bring today's column into view.
    const el = scroller.current;
    const index = days.indexOf(today);
    if (el) el.scrollLeft = index < 0 ? 0 : (el.scrollWidth - el.clientWidth) * (index / 6);
  }, [offset, today]);

  const row = (ctx: TaskContext) => {
    const rows = byTask.get(ctx.task.id) ?? [];
    const units = unitsBetween(ctx, rows, first, last, today, settings.weekStart);
    const bounds = boundsOf(ctx);
    const on = (day: string, type: "done" | "skip") => rows.some((r) => r.date === day && r.type === type);
    const week = units.find((u) => u.kind === "week");
    const single = units.find((u) => u.kind === "single");
    const cells = days.map((day): State | "open" | null => {
      if (on(day, "done")) return "done";
      if (on(day, "skip")) return "skipped";
      if (single) return single.state !== "done" && single.state !== "skipped" && single.date === day ? single.state : null;
      if (week) return day >= bounds.start && (!bounds.end || day <= bounds.end) ? "open" : null;
      return units.find((u) => u.date === day)?.state ?? null;
    });
    return { ctx, cells, week };
  };
  const rows = contexts
    .filter((c) => !c.goal.archivedOn)
    .map(row)
    .filter((r) => r.week || r.cells.some((c) => c !== null));

  return (
    <Page
      title="Week"
      sub={`${formatDay(first, today)} to ${formatDay(last, today)}`}
      actions={
        <div className="flex items-center gap-1">
          <IconButton label="Previous week" onClick={() => setOffset(offset - 1)}>
            <ChevronLeft size={18} />
          </IconButton>
          <Button disabled={offset === 0} onClick={() => setOffset(0)}>
            This week
          </Button>
          <IconButton label="Next week" onClick={() => setOffset(offset + 1)}>
            <ChevronRight size={18} />
          </IconButton>
        </div>
      }
    >
      {rows.length ? (
        <>
          <div ref={scroller} className="card relative overflow-x-auto">
            <table className="w-full min-w-[500px] border-collapse sm:min-w-[640px]">
              <thead>
                <tr className="border-b text-sm">
                  <th scope="col" className="sticky left-0 z-10 bg-surface px-3 py-2 text-left font-medium sm:px-4">
                    Task
                  </th>
                  {days.map((d) => (
                    <th key={d} scope="col" className={cx("w-12 py-2 font-medium sm:w-14", d === today ? "text-accent" : "text-muted")}>
                      <span className="sr-only">{formatLongDay(d)}</span>
                      <span aria-hidden>
                        {formatWeekday(d)}
                        <br />
                        <span className={cx("inline-flex size-7 items-center justify-center rounded-full tabular-nums", d === today && "bg-accent text-accent-ink")}>
                          {Number(d.slice(8))}
                        </span>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map(({ ctx, cells, week }) => (
                  <tr key={ctx.task.id}>
                    <th scope="row" className="sticky left-0 z-10 min-w-32 bg-surface px-3 py-2 text-left font-normal sm:px-4">
                      <button type="button" onClick={() => setOpen(ctx.task.id)} className="text-left">
                        <span className="clamp-anywhere block font-medium">{ctx.task.title}</span>
                        <span className="block text-sm text-muted">
                          {week ? `${week.done} of ${week.target} this week` : describeRule(currentRule(ctx.task))}
                        </span>
                      </button>
                    </th>
                    {cells.map((state, i) => {
                      const day = days[i]!;
                      const rule = currentRule(ctx.task);
                      return (
                        <td key={day} className={cx("py-1.5 text-center", day === today && "bg-accent-soft/50")}>
                          {state && (
                            <Cell
                              state={state}
                              label={`${ctx.task.title}, ${formatWeekday(day, "long")}`}
                              // The future can be planned around, but not ticked off.
                              disabled={day > today && rule.type !== "once"}
                              onClick={() => void repo.mark(ctx.task.id, day, state === "done" || state === "skipped" ? null : "done")}
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-muted">
            Click a day to mark it done, including days you forgot. Times-a-week tasks can be done on any day.
          </p>
        </>
      ) : (
        <Empty title="Nothing planned this week">Tasks appear here on the days they're scheduled.</Empty>
      )}
      {open && <TaskDialog taskId={open} onClose={() => setOpen(null)} />}
    </Page>
  );
};
