import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Check, CircleAlert, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { formatDay, relativeDay } from "../core/dates";
import { goalStatus, milestoneStatus } from "../core/progress";
import type { Milestone } from "../core/types";
import { repo, useData } from "../ui/data";
import { GoalForm, MilestoneForm, TaskForm } from "../ui/forms";
import { ChangeHistory } from "../ui/History";
import { Bar, Button, CategoryTag, cx, Empty, IconButton, Page, percent, Section, useToast } from "../ui/kit";
import { TaskDialog } from "../ui/TaskDialog";
import { TaskSummary } from "../ui/TaskRow";
import { Trail } from "../ui/Trail";

type Form = { kind: "goal" } | { kind: "milestone"; milestone?: Milestone } | { kind: "task"; milestoneId?: string } | null;

export const GoalDetail = () => {
  const { id = "" } = useParams();
  const { goals, milestones, contexts, today, progressOf, milestoneProgressOf, edits } = useData();
  const [form, setForm] = useState<Form>(null);
  const [open, setOpen] = useState<string | null>(null);
  const toast = useToast();
  const navigate = useNavigate();
  const goal = goals.find((g) => g.id === id);
  if (!goal) {
    return (
      <Page title="Goal not found">
        <Link className="underline" to="/goals">
          Back to goals
        </Link>
      </Page>
    );
  }

  const status = goalStatus(goal, today);
  const live = status === "active" || status === "overdue";
  const own = milestones.filter((m) => m.goalId === goal.id);
  const stops = own.filter((m) => !m.isDefault);
  const loose = contexts.filter((c) => c.goal.id === goal.id && c.milestone.isDefault);
  const tasks = contexts.filter((c) => c.goal.id === goal.id);
  const names = new Map([...own.filter((m) => !m.isDefault).map((m) => [m.id, m.title] as const), ...tasks.map((c) => [c.task.id, c.task.title] as const)]);
  const count = edits(goal.id);

  const removeGoal = async () => {
    await repo.deleteGoal(goal.id);
    void navigate("/goals");
    toast({ message: `Deleted “${goal.title}”.`, action: { label: "Undo", run: () => void repo.undeleteGoal(goal.id) } });
  };
  const removeMilestone = async (m: Milestone) => {
    await repo.deleteMilestone(m.id);
    toast({ message: `Deleted “${m.title}” and its tasks.`, action: { label: "Undo", run: () => void repo.undeleteMilestone(m.id) } });
  };

  const taskList = (ids: string[], movable: boolean) => (
    <ul className="divide-y">
      {ids.map((taskId, i) => (
        <TaskSummary key={taskId} taskId={taskId} onOpen={setOpen}>
          {movable && ids.length > 1 && (
            <span className="flex">
              <IconButton label="Move task up" disabled={i === 0} onClick={() => void repo.move("task", taskId, -1, ids)}>
                <ArrowUp size={16} />
              </IconButton>
              <IconButton label="Move task down" disabled={i === ids.length - 1} onClick={() => void repo.move("task", taskId, 1, ids)}>
                <ArrowDown size={16} />
              </IconButton>
            </span>
          )}
        </TaskSummary>
      ))}
    </ul>
  );

  return (
    <Page
      title={goal.title}
      sub={
        <span className="flex flex-wrap items-center gap-x-3">
          <CategoryTag category={goal.category} />
          <span>{goal.priority[0]!.toUpperCase() + goal.priority.slice(1)} priority</span>
          {goal.deadline && live && (
            <span className={cx(status === "overdue" && "text-critical")}>
              Due {formatDay(goal.deadline, today)}, {relativeDay(goal.deadline, today)}
            </span>
          )}
          {goal.completedOn && <span>Completed {formatDay(goal.completedOn, today)}</span>}
          {goal.archivedOn && <span>Archived {formatDay(goal.archivedOn, today)}</span>}
          <span>{count === 0 ? "Never edited" : `Edited ${count === 1 ? "once" : `${count} times`}`}</span>
        </span>
      }
      actions={
        <>
          <Button onClick={() => setForm({ kind: "goal" })}>
            <Pencil size={16} aria-hidden /> Edit
          </Button>
          {status === "archived" ? (
            <Button onClick={() => void repo.restoreGoal(goal.id)}>
              <ArchiveRestore size={16} aria-hidden /> Restore
            </Button>
          ) : (
            <Button onClick={() => void repo.archiveGoal(goal.id)}>
              <Archive size={16} aria-hidden /> Archive
            </Button>
          )}
          {status === "completed" && (
            <Button onClick={() => void repo.reopenGoal(goal.id)}>
              <RotateCcw size={16} aria-hidden /> Reopen
            </Button>
          )}
          {live && (
            <Button variant="primary" onClick={() => void repo.completeGoal(goal.id)}>
              <Check size={16} aria-hidden /> Complete goal
            </Button>
          )}
        </>
      }
    >
      <div className="card mb-8 px-5 pt-4 pb-5">
        <div className="mb-3 text-4xl font-semibold">{percent(progressOf(goal))}</div>
        <Trail goal={goal} labels />
        {goal.description && <p className="clamp-anywhere mt-4 max-w-prose whitespace-pre-wrap">{goal.description}</p>}
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-8">
          <Section
            title="Milestones"
            aside={
              live && (
                <Button onClick={() => setForm({ kind: "milestone" })}>
                  <Plus size={16} aria-hidden /> Add milestone
                </Button>
              )
            }
          >
            {stops.length ? (
              <ol className="space-y-3">
                {stops.map((m, i) => {
                  const ids = contexts.filter((c) => c.milestone.id === m.id).map((c) => c.task.id);
                  const state = milestoneStatus(m, today);
                  const order = stops.map((s) => s.id);
                  const value = milestoneProgressOf(m);
                  return (
                    <li key={m.id} className="card">
                      <div className="px-4 pt-3 pb-3">
                        <div className="flex flex-wrap items-start justify-between gap-x-3">
                          <div className="min-w-0 flex-1 basis-52">
                            <h3 className="clamp-anywhere font-semibold">{m.title}</h3>
                            <p className="flex flex-wrap gap-x-3 text-sm text-muted">
                              {m.completedOn ? (
                                <span className="inline-flex items-center gap-1">
                                  <Check size={14} aria-hidden /> Completed {formatDay(m.completedOn, today)}
                                </span>
                              ) : m.deadline ? (
                                <span className={cx("inline-flex items-center gap-1", state === "overdue" && "text-critical")}>
                                  {state === "overdue" && <CircleAlert size={14} aria-hidden />}
                                  Due {formatDay(m.deadline, today)}, {relativeDay(m.deadline, today)}
                                </span>
                              ) : (
                                <span>No deadline</span>
                              )}
                              {edits(m.id) > 0 && <span>Edited {edits(m.id) === 1 ? "once" : `${edits(m.id)} times`}</span>}
                            </p>
                          </div>
                          <div className="-mr-2 flex">
                            <IconButton label={`Move ${m.title} up`} disabled={i === 0} onClick={() => void repo.move("milestone", m.id, -1, order)}>
                              <ArrowUp size={16} />
                            </IconButton>
                            <IconButton label={`Move ${m.title} down`} disabled={i === stops.length - 1} onClick={() => void repo.move("milestone", m.id, 1, order)}>
                              <ArrowDown size={16} />
                            </IconButton>
                            <IconButton label={`Edit ${m.title}`} onClick={() => setForm({ kind: "milestone", milestone: m })}>
                              <Pencil size={16} />
                            </IconButton>
                            <IconButton label={`Delete ${m.title}`} onClick={() => void removeMilestone(m)}>
                              <Trash2 size={16} />
                            </IconButton>
                          </div>
                        </div>
                        {m.description && <p className="clamp-anywhere mt-1 whitespace-pre-wrap">{m.description}</p>}
                        <div className="mt-2.5 flex items-center gap-3">
                          <div className="flex-1">
                            <Bar value={value} label={`${m.title} progress`} />
                          </div>
                          <span className="text-sm font-medium tabular-nums">{percent(value)}</span>
                        </div>
                      </div>
                      {ids.length > 0 && <div className="border-t">{taskList(ids, true)}</div>}
                      {live && (
                        <div className="flex flex-wrap gap-1 border-t px-2 py-1.5">
                          {!m.completedOn && (
                            <Button variant="ghost" onClick={() => setForm({ kind: "task", milestoneId: m.id })}>
                              <Plus size={16} aria-hidden /> Add task
                            </Button>
                          )}
                          {m.completedOn ? (
                            <Button variant="ghost" onClick={() => void repo.reopenMilestone(m.id)}>
                              <RotateCcw size={16} aria-hidden /> Reopen
                            </Button>
                          ) : (
                            <Button variant="ghost" onClick={() => void repo.completeMilestone(m.id)}>
                              <Check size={16} aria-hidden /> Mark complete
                            </Button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <Empty title="No milestones yet">Split the goal into stages with their own deadlines, or add tasks straight to the goal below.</Empty>
            )}
          </Section>
          <Section
            title={stops.length ? "Tasks without a milestone" : "Tasks"}
            aside={
              live && (
                <Button onClick={() => setForm({ kind: "task" })}>
                  <Plus size={16} aria-hidden /> Add task
                </Button>
              )
            }
          >
            {loose.length ? <div className="card">{taskList(loose.map((c) => c.task.id), true)}</div> : <p className="card px-4 py-3 text-muted">None.</p>}
          </Section>
        </div>
        <aside className="space-y-6">
          <Section title="Change history">
            <div className="card max-h-[32rem] overflow-y-auto px-4 py-3">
              <ChangeHistory ids={[goal.id, ...names.keys()]} names={names} />
            </div>
          </Section>
          <Button variant="danger" className="w-full" onClick={() => void removeGoal()}>
            <Trash2 size={16} aria-hidden /> Delete goal
          </Button>
        </aside>
      </div>

      {form?.kind === "goal" && <GoalForm goal={goal} onClose={() => setForm(null)} />}
      {form?.kind === "milestone" && <MilestoneForm goal={goal} milestone={form.milestone} onClose={() => setForm(null)} />}
      {form?.kind === "task" && <TaskForm place={{ goalId: goal.id, milestoneId: form.milestoneId }} onClose={() => setForm(null)} />}
      {open && <TaskDialog taskId={open} onClose={() => setOpen(null)} />}
    </Page>
  );
};
