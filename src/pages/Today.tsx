import { ChevronRight, CircleAlert, Flag, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { agendaFor, weekDays, type AgendaItem } from "../core/agenda";
import { addDays, formatDay, formatLongDay, formatWeekday, relativeDay } from "../core/dates";
import { activeDayStreak, consistency, goalStatus } from "../core/progress";
import { unitsBetween } from "../core/schedule";
import { useData } from "../ui/data";
import { GoalForm, TaskForm } from "../ui/forms";
import { Button, CategoryTag, cx, Empty, Page, percent, Section } from "../ui/kit";
import { TaskDialog } from "../ui/TaskDialog";
import { TaskRow } from "../ui/TaskRow";
import { ImportButton } from "../ui/Import";
import { Trail } from "../ui/Trail";

const TaskList = ({ items, onOpen }: { items: AgendaItem[]; onOpen: (id: string) => void }) => {
  const { today } = useData();
  return (
    <ul className="card divide-y">
      {items.map((item) => (
        <TaskRow key={`${item.ctx.task.id}:${item.unit.date}`} item={item} date={today} onOpen={onOpen} />
      ))}
    </ul>
  );
};

export const Today = () => {
  const { today, goals, milestones, contexts, byTask, completions, settings, progressOf } = useData();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<"goal" | "task" | null>(null);
  const ws = settings.weekStart;

  const active = goals.filter((g) => ["active", "overdue"].includes(goalStatus(g, today)));
  const agenda = agendaFor(contexts, byTask, today, ws);
  const left = agenda.due.filter((i) => (i.unit.kind === "week" ? !i.doneToday : i.unit.state === "due")).length;
  const week = weekDays(today, ws);
  const streak = activeDayStreak(completions, today);
  const month = consistency(contexts, byTask, addDays(today, -29), today, today, ws);
  const doneThisWeek = completions.filter((c) => c.type === "done" && c.date >= week[0]! && c.date <= today).length;

  const horizon = addDays(today, 21);
  const deadlines = [
    ...active.filter((g) => g.deadline).map((g) => ({ id: g.id, goalId: g.id, title: g.title, under: "Goal", date: g.deadline! })),
    ...milestones
      .filter((m) => m.deadline && !m.completedOn && active.some((g) => g.id === m.goalId))
      .map((m) => ({ id: m.id, goalId: m.goalId, title: m.title, under: goals.find((g) => g.id === m.goalId)!.title, date: m.deadline! })),
  ]
    .filter((d) => d.date <= horizon)
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  const dayLoad = week.map((day) => {
    let expected = 0;
    let done = 0;
    for (const ctx of contexts) {
      const rows = byTask.get(ctx.task.id) ?? [];
      for (const u of unitsBetween(ctx, rows, day, day, today, ws)) {
        if (u.kind === "day" && u.state !== "skipped") {
          expected += 1;
          done += u.done;
        } else if (u.kind !== "day") {
          const n = rows.filter((r) => r.type === "done" && r.date === day).length;
          const dueHere = u.kind === "single" && u.state !== "done" && u.state !== "skipped" && u.date === day ? 1 : 0;
          expected += n + dueHere;
          done += n;
        }
      }
    }
    return { day, expected, done };
  });

  if (!goals.length) {
    return (
      <Page title={formatLongDay(today)}>
        <Empty
          title="Set your first goal"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => setAdding("goal")}>
                <Plus size={16} aria-hidden /> New goal
              </Button>
              <ImportButton />
            </div>
          }
        >
          Break it into milestones, add the tasks that get you there, and today's list builds itself.
        </Empty>
        {adding === "goal" && <GoalForm onClose={() => setAdding(null)} />}
      </Page>
    );
  }

  return (
    <Page
      title={formatLongDay(today)}
      sub={left ? `${left} thing${left === 1 ? "" : "s"} left today` : agenda.due.length ? "Everything for today is done" : "Nothing scheduled today"}
      actions={
        <>
          <Button onClick={() => setAdding("goal")}>New goal</Button>
          <Button variant="primary" disabled={!active.length} onClick={() => setAdding("task")}>
            <Plus size={16} aria-hidden /> New task
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-8">
          {agenda.overdue.length > 0 && (
            <Section title="Overdue">
              <TaskList items={agenda.overdue} onOpen={setOpen} />
            </Section>
          )}
          <Section title="Today">
            {agenda.due.length ? (
              <TaskList items={agenda.due} onOpen={setOpen} />
            ) : (
              <Empty title={contexts.length ? "Nothing scheduled today" : "No tasks yet"}>
                {contexts.length ? "Get ahead on something below, or enjoy the day off." : "Add a task to a goal and it will show up here when it's due."}
              </Empty>
            )}
          </Section>
          {agenda.anytime.length > 0 && (
            <Section title="Any time">
              <TaskList items={agenda.anytime} onOpen={setOpen} />
            </Section>
          )}
          <Section title="Goals" aside={<Link className="hover:text-ink hover:underline" to="/goals">All goals</Link>}>
            <ul className="space-y-3">
              {active.map((g) => (
                <li key={g.id}>
                  <Link to={`/goals/${g.id}`} className="card block px-4 pt-3 pb-4 transition hover:border-accent">
                    <span className="mb-2.5 flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="clamp-anywhere block font-medium">{g.title}</span>
                        <span className="flex flex-wrap items-center gap-x-3">
                          <CategoryTag category={g.category} />
                          {g.deadline && (
                            <span className={cx("text-sm", g.deadline < today ? "text-critical" : "text-muted")}>
                              Due {relativeDay(g.deadline, today)}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="text-lg font-semibold tabular-nums">{percent(progressOf(g))}</span>
                    </span>
                    <Trail goal={g} />
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <aside className="space-y-8">
          <Section title="This week" aside={<Link className="hover:text-ink hover:underline" to="/week">Plan</Link>}>
            <ol className="card grid grid-cols-7 p-2">
              {dayLoad.map(({ day, expected, done }) => (
                <li
                  key={day}
                  aria-label={`${formatWeekday(day, "long")}: ${done} of ${expected} done`}
                  className={cx("flex flex-col items-center gap-1 rounded-lg py-2", day === today && "bg-accent-soft")}
                >
                  <span className="text-sm text-muted">{formatWeekday(day, "narrow")}</span>
                  <span className={cx("font-medium tabular-nums", day === today && "text-accent")}>{Number(day.slice(8))}</span>
                  <span className="flex h-8 w-1.5 items-end overflow-hidden rounded-full bg-track" aria-hidden>
                    <span className="w-full rounded-full bg-accent" style={{ height: expected ? percent(done / expected) : 0 }} />
                  </span>
                  <span className="text-xs text-muted tabular-nums">{expected ? `${done}/${expected}` : "–"}</span>
                </li>
              ))}
            </ol>
          </Section>
          <Section title="Consistency">
            <dl className="card divide-y">
              {[
                ["Kept in the last 30 days", month.rate === null ? "–" : percent(month.rate)],
                ["Days in a row", String(streak.current)],
                ["Done this week", String(doneThisWeek)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-lg font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          </Section>
          <Section title="Coming up" aside={<Link className="hover:text-ink hover:underline" to="/milestones">Milestones</Link>}>
            {deadlines.length ? (
              <ul className="card divide-y">
                {deadlines.slice(0, 6).map((d) => (
                  <li key={d.id}>
                    <Link to={`/goals/${d.goalId}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-sunken">
                      {d.date < today ? <CircleAlert size={16} className="shrink-0 text-critical" aria-hidden /> : <Flag size={16} className="shrink-0 text-muted" aria-hidden />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{d.title}</span>
                        <span className="block truncate text-sm text-muted">{d.under}</span>
                      </span>
                      <span className={cx("text-right text-sm", d.date < today ? "text-critical" : "text-muted")}>
                        {formatDay(d.date, today)}
                        <br />
                        {relativeDay(d.date, today)}
                      </span>
                      <ChevronRight size={14} className="text-muted" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="card px-4 py-3 text-muted">No deadlines in the next three weeks.</p>
            )}
          </Section>
        </aside>
      </div>
      {open && <TaskDialog taskId={open} onClose={() => setOpen(null)} />}
      {adding === "goal" && <GoalForm onClose={() => setAdding(null)} />}
      {adding === "task" && <TaskForm onClose={() => setAdding(null)} />}
    </Page>
  );
};
