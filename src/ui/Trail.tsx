import { Check, Flag } from "lucide-react";
import { formatDay } from "../core/dates";
import { goalStatus, milestoneStatus } from "../core/progress";
import type { Goal } from "../core/types";
import { useData } from "./data";
import { cx, percent } from "./kit";

/**
 * A goal as a path with one stop per milestone. Each stretch fills with that
 * milestone's progress, so the filled length overall is the goal's progress.
 */
export const Trail = ({ goal, labels }: { goal: Goal; labels?: boolean }) => {
  const { milestones, contexts, milestoneProgressOf, progressOf, today } = useData();
  const stops = milestones.filter(
    (m) => m.goalId === goal.id && (!m.isDefault || contexts.some((c) => c.milestone.id === m.id)),
  );
  const total = progressOf(goal);
  const showLabels = labels && stops.length <= 6;
  return (
    <div role="img" aria-label={`${goal.title}: ${percent(total)} complete, ${stops.length} milestones`}>
      <div className="flex">
        {(stops.length ? stops : [null]).map((m, i, all) => {
          const value = goal.completedOn ? 1 : m ? milestoneProgressOf(m) : 0;
          const last = i === all.length - 1;
          const reached = goal.completedOn || (m && (m.completedOn || value >= 1));
          const late = m ? milestoneStatus(m, today) === "overdue" : goalStatus(goal, today) === "overdue";
          return (
            <div key={m?.id ?? "goal"} className="min-w-0 flex-1">
              <div className="flex items-center" title={m ? `${m.isDefault ? "Other tasks" : m.title}: ${percent(value)}` : undefined}>
                <div className={cx("h-1.5 flex-1 overflow-hidden bg-track", i === 0 && "rounded-l-full")}>
                  <div className="h-full bg-accent transition-[width] duration-500" style={{ width: percent(value) }} />
                </div>
                <span
                  className={cx(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border-2",
                    reached
                      ? "border-accent bg-accent text-accent-ink"
                      : late
                        ? "border-critical bg-surface text-critical"
                        : "border-track bg-surface text-muted",
                  )}
                >
                  {reached ? <Check size={12} strokeWidth={3} /> : last ? <Flag size={10} strokeWidth={2.5} /> : null}
                </span>
              </div>
              {showLabels && m && (
                <div className="hidden pt-1.5 pr-1 pl-3 text-right text-sm leading-tight sm:block">
                  <div className="truncate">{m.isDefault ? "Other tasks" : m.title}</div>
                  {m.deadline && (
                    <div className={late ? "text-critical" : "text-muted"}>{formatDay(m.deadline, today)}</div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
