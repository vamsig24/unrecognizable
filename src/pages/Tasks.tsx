import { Plus } from "lucide-react";
import { useState } from "react";
import { agendaFor, recentMisses } from "../core/agenda";
import { useData } from "../ui/data";
import { TaskForm } from "../ui/forms";
import { Button, Empty, Page, Tabs } from "../ui/kit";
import { TaskDialog } from "../ui/TaskDialog";
import { TaskRow, TaskSummary } from "../ui/TaskRow";

type Filter = "pending" | "overdue" | "missed" | "all";
const EMPTY: Record<Filter, [string, string]> = {
  pending: ["Nothing pending", "Tasks show up here on the days they're due."],
  overdue: ["Nothing is overdue", "One-time tasks land here once their date passes."],
  missed: ["No misses in the last two weeks", "Recurring tasks that pass undone show up here."],
  all: ["No tasks yet", "Add one to any goal."],
};

export const Tasks = () => {
  const { contexts, byTask, today, settings, goals } = useData();
  const [filter, setFilter] = useState<Filter>("pending");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const agenda = agendaFor(contexts, byTask, today, settings.weekStart);
  const items = {
    pending: [...agenda.due, ...agenda.anytime].filter((i) => i.unit.state === "due"),
    overdue: agenda.overdue,
    missed: recentMisses(contexts, byTask, today, settings.weekStart),
  };
  const list = filter === "all" ? [] : items[filter];
  const canAdd = goals.some((g) => !g.archivedOn && !g.completedOn);
  return (
    <Page
      title="Tasks"
      sub={filter === "missed" ? "Ticking a missed day records it as done on that day. Skipping it leaves your streak alone." : undefined}
      actions={
        <Button variant="primary" disabled={!canAdd} title={canAdd ? undefined : "Create a goal first"} onClick={() => setAdding(true)}>
          <Plus size={16} aria-hidden /> New task
        </Button>
      }
    >
      <div className="mb-4">
        <Tabs
          label="Filter tasks"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "pending", label: "Pending", count: items.pending.length },
            { value: "overdue", label: "Overdue", count: items.overdue.length },
            { value: "missed", label: "Missed", count: items.missed.length },
            { value: "all", label: "All", count: contexts.length },
          ]}
        />
      </div>
      {filter === "all" && contexts.length > 0 ? (
        <div className="space-y-6">
          {goals.map((g) => {
            const ids = contexts.filter((c) => c.goal.id === g.id).map((c) => c.task.id);
            return ids.length ? (
              <section key={g.id}>
                <h2 className="clamp-anywhere mb-2 font-semibold">{g.title}</h2>
                <ul className="card divide-y">
                  {ids.map((id) => (
                    <TaskSummary key={id} taskId={id} onOpen={setOpen} />
                  ))}
                </ul>
              </section>
            ) : null;
          })}
        </div>
      ) : list.length ? (
        <ul className="card divide-y">
          {list.map((item) => (
            <TaskRow
              key={`${item.ctx.task.id}:${item.unit.date}`}
              item={item}
              // A missed week is fixed by recording its last day.
              date={filter === "missed" ? item.unit.closes! : today}
              onOpen={setOpen}
            />
          ))}
        </ul>
      ) : (
        <Empty title={EMPTY[filter][0]}>{EMPTY[filter][1]}</Empty>
      )}
      {open && <TaskDialog taskId={open} onClose={() => setOpen(null)} />}
      {adding && <TaskForm onClose={() => setAdding(false)} />}
    </Page>
  );
};
