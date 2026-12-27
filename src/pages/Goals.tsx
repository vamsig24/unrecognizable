import { Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { formatDay } from "../core/dates";
import { goalStatus, type GoalStatus } from "../core/progress";
import { PRIORITIES } from "../core/types";
import { useData } from "../ui/data";
import { GoalForm } from "../ui/forms";
import { Button, CategoryTag, Empty, Page, percent, Tabs } from "../ui/kit";
import { Trail } from "../ui/Trail";

const EMPTY: Record<GoalStatus, string> = {
  active: "No active goals",
  overdue: "Nothing is overdue",
  completed: "No completed goals yet",
  archived: "Nothing archived",
};

export const Goals = () => {
  const { goals, today, progressOf, milestones, contexts } = useData();
  const [filter, setFilter] = useState<GoalStatus>("active");
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();
  const count = (s: GoalStatus) => goals.filter((g) => goalStatus(g, today) === s).length;
  const shown = goals
    .filter((g) => goalStatus(g, today) === filter)
    .sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) || (a.deadline ?? "9") .localeCompare(b.deadline ?? "9"));
  return (
    <Page
      title="Goals"
      actions={
        <Button variant="primary" onClick={() => setAdding(true)}>
          <Plus size={16} aria-hidden /> New goal
        </Button>
      }
    >
      <div className="mb-4">
        <Tabs
          label="Filter goals"
          value={filter}
          onChange={setFilter}
          options={(["active", "overdue", "completed", "archived"] as const).map((s) => ({
            value: s,
            label: s[0]!.toUpperCase() + s.slice(1),
            count: count(s),
          }))}
        />
      </div>
      {shown.length ? (
        <ul className="space-y-3">
          {shown.map((g) => {
            const stops = milestones.filter((m) => m.goalId === g.id && !m.isDefault);
            const tasks = contexts.filter((c) => c.goal.id === g.id).length;
            return (
              <li key={g.id}>
                <Link to={`/goals/${g.id}`} className="card block px-5 pt-4 pb-5 transition hover:border-accent">
                  <span className="mb-3 flex items-start justify-between gap-4">
                    <span className="min-w-0">
                      <span className="clamp-anywhere block text-lg font-medium">{g.title}</span>
                      <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
                        <CategoryTag category={g.category} />
                        <span>{g.priority[0]!.toUpperCase() + g.priority.slice(1)} priority</span>
                        <span>
                          {stops.filter((m) => m.completedOn).length} of {stops.length} milestones
                        </span>
                        <span>
                          {tasks} task{tasks === 1 ? "" : "s"}
                        </span>
                        {g.deadline && <span className={filter === "overdue" ? "text-critical" : ""}>Due {formatDay(g.deadline, today)}</span>}
                      </span>
                    </span>
                    <span className="text-xl font-semibold tabular-nums">{percent(progressOf(g))}</span>
                  </span>
                  <Trail goal={g} />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty title={EMPTY[filter]} />
      )}
      {adding && <GoalForm onClose={() => setAdding(false)} onCreated={(id) => void navigate(`/goals/${id}`)} />}
    </Page>
  );
};
