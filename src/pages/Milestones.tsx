import { Check, CircleAlert } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { formatDay, relativeDay } from "../core/dates";
import { milestoneStatus, type MilestoneStatus } from "../core/progress";
import { useData } from "../ui/data";
import { Bar, cx, Empty, Page, percent, Tabs } from "../ui/kit";

export const Milestones = () => {
  const { milestones, goals, today, milestoneProgressOf } = useData();
  const [filter, setFilter] = useState<MilestoneStatus>("open");
  const rows = milestones
    .filter((m) => !m.isDefault)
    .map((m) => ({ m, goal: goals.find((g) => g.id === m.goalId)!, status: milestoneStatus(m, today) }))
    .filter(({ goal, m }) => !goal.archivedOn && (!goal.completedOn || m.completedOn));
  const shown = rows
    .filter((r) => r.status === filter)
    .sort((a, b) =>
      filter === "completed"
        ? b.m.completedOn!.localeCompare(a.m.completedOn!)
        : (a.m.deadline ?? "9").localeCompare(b.m.deadline ?? "9"),
    );
  return (
    <Page title="Milestones" sub="Every milestone across your goals, soonest deadline first">
      <div className="mb-4">
        <Tabs
          label="Filter milestones"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "open", label: "Open", count: rows.filter((r) => r.status === "open").length },
            { value: "overdue", label: "Overdue", count: rows.filter((r) => r.status === "overdue").length },
            { value: "completed", label: "Completed", count: rows.filter((r) => r.status === "completed").length },
          ]}
        />
      </div>
      {shown.length ? (
        <ul className="card divide-y">
          {shown.map(({ m, goal, status }) => (
            <li key={m.id}>
              <Link to={`/goals/${goal.id}`} className="grid grid-cols-1 items-center gap-x-6 gap-y-1 px-4 py-3 hover:bg-sunken sm:grid-cols-[minmax(0,1fr)_180px_150px]">
                <span className="min-w-0">
                  <span className="clamp-anywhere block font-medium">{m.title}</span>
                  <span className="block truncate text-sm text-muted">{goal.title}</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="flex-1">
                    <Bar value={milestoneProgressOf(m)} label={`${m.title} progress`} />
                  </span>
                  <span className="w-10 text-right text-sm tabular-nums">{percent(milestoneProgressOf(m))}</span>
                </span>
                <span className={cx("inline-flex items-center gap-1 text-sm sm:justify-end", status === "overdue" ? "text-critical" : "text-muted")}>
                  {status === "overdue" && <CircleAlert size={14} aria-hidden />}
                  {status === "completed" && <Check size={14} aria-hidden />}
                  {m.completedOn
                    ? formatDay(m.completedOn, today)
                    : m.deadline
                      ? `${formatDay(m.deadline, today)}, ${relativeDay(m.deadline, today)}`
                      : "No deadline"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title={filter === "open" ? "No open milestones" : filter === "overdue" ? "Nothing is overdue" : "No completed milestones yet"}>
          {filter === "open" ? "Open a goal to add one." : undefined}
        </Empty>
      )}
    </Page>
  );
};
