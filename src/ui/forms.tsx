import { useState, type FormEvent } from "react";
import { dayOfMonth, formatDay, weekday, type Day } from "../core/dates";
import { currentRule, reviseSchedule } from "../core/schedule";
import {
  CATEGORIES,
  LIMITS,
  PRIORITIES,
  ruleSchema,
  type Goal,
  type Milestone,
  type Rule,
  type Task,
} from "../core/types";
import { repo, useData } from "./data";
import { Button, cx, Dialog, Field } from "./kit";

const Actions = ({ onClose, label }: { onClose: () => void; label: string }) => (
  <div className="flex justify-end gap-2 pt-2">
    <Button onClick={onClose}>Cancel</Button>
    <Button type="submit" variant="primary">
      {label}
    </Button>
  </div>
);

const ErrorNote = ({ children }: { children: string | null }) =>
  children ? (
    <p role="alert" className="rounded-lg bg-critical-soft px-3 py-2 text-critical">
      {children}
    </p>
  ) : null;

export const GoalForm = ({ goal, onClose, onCreated }: { goal?: Goal; onClose: () => void; onCreated?: (id: string) => void }) => {
  const { today } = useData();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [description, setDescription] = useState(goal?.description ?? "");
  const [category, setCategory] = useState(goal?.category ?? "Health");
  const [priority, setPriority] = useState(goal?.priority ?? "medium");
  const [startDate, setStart] = useState(goal?.startDate ?? today);
  const [deadline, setDeadline] = useState(goal?.deadline ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError("Give the goal a title.");
    if (deadline && deadline < startDate) return setError("The deadline is before the start date.");
    const fields = { title: title.trim(), description: description.trim(), category, priority, startDate, deadline: deadline || null };
    if (goal) {
      await repo.editGoal(goal.id, fields);
    } else {
      const id = await repo.createGoal(fields);
      onCreated?.(id);
    }
    onClose();
  };

  return (
    <Dialog title={goal ? "Edit goal" : "New goal"} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <Field label="Goal">
          <input className="field" value={title} maxLength={LIMITS.title} onChange={(e) => setTitle(e.target.value)} placeholder="Run a half marathon" />
        </Field>
        <Field label="Description">
          <textarea className="field min-h-20" value={description} maxLength={LIMITS.text} onChange={(e) => setDescription(e.target.value)} placeholder="Why it matters, and what done looks like" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category">
            <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Priority">
            <select className="field" value={priority} onChange={(e) => setPriority(e.target.value as Goal["priority"])}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p[0]!.toUpperCase() + p.slice(1)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Start">
            <input required type="date" className="field" value={startDate} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Deadline" hint="Leave empty for an ongoing goal">
            <input type="date" className="field" value={deadline} min={startDate} onChange={(e) => setDeadline(e.target.value)} />
          </Field>
        </div>
        <ErrorNote>{error}</ErrorNote>
        <Actions onClose={onClose} label={goal ? "Save changes" : "Create goal"} />
      </form>
    </Dialog>
  );
};

export const MilestoneForm = ({ milestone, goal, onClose }: { milestone?: Milestone; goal: Goal; onClose: () => void }) => {
  const [title, setTitle] = useState(milestone?.title ?? "");
  const [description, setDescription] = useState(milestone?.description ?? "");
  const [deadline, setDeadline] = useState(milestone?.deadline ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError("Give the milestone a title.");
    if (deadline && goal.deadline && deadline > goal.deadline) {
      return setError(`That's after the goal's deadline, ${formatDay(goal.deadline)}.`);
    }
    const fields = { title: title.trim(), description: description.trim(), deadline: deadline || null };
    if (milestone) await repo.editMilestone(milestone.id, fields);
    else await repo.createMilestone({ ...fields, goalId: goal.id });
    onClose();
  };

  return (
    <Dialog title={milestone ? "Edit milestone" : "New milestone"} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <Field label="Milestone">
          <input className="field" value={title} maxLength={LIMITS.title} onChange={(e) => setTitle(e.target.value)} placeholder="Run 10 km without stopping" />
        </Field>
        <Field label="Deadline" hint={goal.deadline ? `The goal is due ${formatDay(goal.deadline)}` : undefined}>
          <input type="date" className="field" value={deadline} max={goal.deadline ?? undefined} onChange={(e) => setDeadline(e.target.value)} />
        </Field>
        <Field label="Notes">
          <textarea className="field min-h-20" value={description} maxLength={LIMITS.text} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <Actions onClose={onClose} label={milestone ? "Save changes" : "Add milestone"} />
      </form>
    </Dialog>
  );
};

const RULE_TYPES: { value: Rule["type"]; label: string }[] = [
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "A number of times each week" },
  { value: "weekdays", label: "On certain weekdays" },
  { value: "interval", label: "Every few days" },
  { value: "monthly", label: "Once a month" },
  { value: "once", label: "One time, on a date" },
  { value: "flexible", label: "Any time" },
];

const NumberInput = ({ value, onChange, min, max, label }: { value: number; onChange: (n: number) => void; min: number; max: number; label: string }) => (
  <input
    type="number"
    aria-label={label}
    className="field w-20"
    min={min}
    max={max}
    required
    value={Number.isNaN(value) ? "" : value}
    onChange={(e) => onChange(e.target.valueAsNumber)}
  />
);

const RuleEditor = ({ rule, onChange, start, weekStart }: { rule: Rule; onChange: (r: Rule) => void; start: Day; weekStart: number }) => {
  const pick = (type: Rule["type"]) => {
    const defaults: Record<Rule["type"], Rule> = {
      daily: { type: "daily" },
      weekly: { type: "weekly", times: 3 },
      weekdays: { type: "weekdays", days: [weekday(start)], every: 1 },
      interval: { type: "interval", every: 2 },
      monthly: { type: "monthly", day: dayOfMonth(start) },
      once: { type: "once", date: start },
      flexible: { type: "flexible", count: 1 },
    };
    onChange(defaults[type]);
  };
  return (
    <fieldset className="space-y-3 rounded-xl bg-sunken p-4">
      <Field label="How often">
        <select className="field" value={rule.type} onChange={(e) => pick(e.target.value as Rule["type"])}>
          {RULE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </Field>
      {rule.type === "weekly" && (
        <div className="flex items-center gap-2">
          <NumberInput label="Times per week" min={1} max={7} value={rule.times} onChange={(times) => onChange({ ...rule, times })} />
          days a week, whichever days suit you
        </div>
      )}
      {rule.type === "weekdays" && (
        <>
          <div role="group" aria-label="Weekdays" className="flex flex-wrap gap-1.5">
            {Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7).map((d) => {
              const on = rule.days.includes(d);
              const name = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]!;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange({ ...rule, days: on ? rule.days.filter((x) => x !== d) : [...rule.days, d].sort() })}
                  className={cx("min-h-10 min-w-12 rounded-lg border px-2 font-medium", on ? "border-accent bg-accent text-accent-ink" : "bg-surface")}
                >
                  {name}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            Every
            <NumberInput label="Weeks between" min={1} max={52} value={rule.every} onChange={(every) => onChange({ ...rule, every })} />
            {rule.every === 1 ? "week" : "weeks"}
          </div>
        </>
      )}
      {rule.type === "interval" && (
        <div className="flex items-center gap-2">
          Every
          <NumberInput label="Days between" min={1} max={365} value={rule.every} onChange={(every) => onChange({ ...rule, every })} />
          days
        </div>
      )}
      {rule.type === "monthly" && (
        <div className="flex flex-wrap items-center gap-2">
          On day
          <NumberInput label="Day of the month" min={1} max={31} value={rule.day} onChange={(day) => onChange({ ...rule, day })} />
          {rule.day > 28 && <span className="text-sm text-muted">Shorter months use their last day</span>}
        </div>
      )}
      {rule.type === "once" && (
        <Field label="Date">
          <input type="date" required className="field" value={rule.date} onChange={(e) => onChange({ ...rule, date: e.target.value })} />
        </Field>
      )}
      {rule.type === "flexible" && (
        <div className="flex items-center gap-2">
          <NumberInput label="Times in total" min={1} max={1000} value={rule.count} onChange={(count) => onChange({ ...rule, count })} />
          {rule.count === 1 ? "time, before the end date" : "times in total, before the end date"}
        </div>
      )}
    </fieldset>
  );
};

/** `place` says where a new task goes. Without it, the form asks. */
export const TaskForm = ({ task, place, onClose }: { task?: Task; place?: { goalId: string; milestoneId?: string }; onClose: () => void }) => {
  const { today, goals, milestones, settings } = useData();
  const current = task && milestones.find((m) => m.id === task.milestoneId);
  const open = goals.filter((g) => (!g.archivedOn && !g.completedOn) || g.id === current?.goalId);
  const [goalId, setGoalId] = useState(current?.goalId ?? place?.goalId ?? open[0]?.id ?? "");
  const [milestoneId, setMilestoneId] = useState(
    current ? (current.isDefault ? "" : current.id) : (place?.milestoneId ?? ""),
  );
  const [title, setTitle] = useState(task?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [rule, setRule] = useState<Rule>(task ? currentRule(task) : { type: "daily" });
  const [startDate, setStart] = useState(task?.startDate ?? today);
  const [endDate, setEnd] = useState(task?.endDate ?? "");
  const [error, setError] = useState<string | null>(null);

  const goal = goals.find((g) => g.id === goalId);
  const choices = milestones.filter((m) => m.goalId === goalId && !m.isDefault && (!m.completedOn || m.id === milestoneId));
  const milestone = choices.find((m) => m.id === milestoneId);
  const limit = [milestone?.deadline, goal?.deadline].filter((d): d is string => Boolean(d)).sort()[0];
  const started = task && task.startDate < today;
  const ruleChanged = task && JSON.stringify(ruleSchema.safeParse(rule).data) !== JSON.stringify(currentRule(task));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError("Give the task a title.");
    if (!goal) return setError("Choose a goal for this task.");
    const parsed = ruleSchema.safeParse(rule);
    if (!parsed.success) {
      return setError(rule.type === "weekdays" && !rule.days.length ? "Choose at least one weekday." : "Check the schedule: a number or date is missing or out of range.");
    }
    if (endDate && endDate < startDate) return setError("The end date is before the start date.");
    if (limit && startDate > limit) return setError(`This starts after its deadline, ${formatDay(limit)}, so it would never be due.`);
    const target = milestoneId || (await repo.defaultMilestone(goal.id));
    const fields = { title: title.trim(), notes: notes.trim(), milestoneId: target, startDate, endDate: endDate || null };
    if (task) {
      const schedule = !ruleChanged
        ? task.schedule
        : started
          ? reviseSchedule(task.schedule, parsed.data, today)
          : [{ from: startDate, rule: parsed.data }];
      await repo.editTask(task.id, { ...fields, schedule });
    } else {
      await repo.createTask({ ...fields, schedule: [{ from: startDate, rule: parsed.data }] });
    }
    onClose();
  };

  return (
    <Dialog title={task ? "Edit task" : "New task"} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <Field label="Task">
          <input className="field" value={title} maxLength={LIMITS.title} onChange={(e) => setTitle(e.target.value)} placeholder="Easy 5 km run" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Goal">
            <select
              className="field"
              value={goalId}
              onChange={(e) => {
                setGoalId(e.target.value);
                setMilestoneId("");
              }}
            >
              {open.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Milestone">
            <select className="field" value={milestoneId} onChange={(e) => setMilestoneId(e.target.value)}>
              <option value="">None</option>
              {choices.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <RuleEditor rule={rule} onChange={setRule} start={startDate || today} weekStart={settings.weekStart} />
        {started && ruleChanged && (
          <p className="text-sm text-muted">The new schedule applies from today. Earlier days keep the old one.</p>
        )}
        {rule.type !== "once" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Start">
              <input type="date" required className="field" value={startDate} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="End" hint={limit ? `Ends by ${formatDay(limit)} at the latest` : "Leave empty to keep going"}>
              <input type="date" className="field" min={startDate} max={limit} value={endDate} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </div>
        )}
        <Field label="Notes">
          <textarea className="field min-h-16" value={notes} maxLength={LIMITS.text} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <Actions onClose={onClose} label={task ? "Save changes" : "Add task"} />
      </form>
    </Dialog>
  );
};

