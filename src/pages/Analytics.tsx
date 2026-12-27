import { useMemo, useState, type ReactNode } from "react";
import { weekDays } from "../core/agenda";
import { addDays, formatDay, formatLongDay, formatMonth } from "../core/dates";
import { activeDayStreak, consistency } from "../core/progress";
import { useData } from "../ui/data";
import { Button, cx, Empty, Page, percent } from "../ui/kit";

const Chart = ({ title, note, table, children }: { title: string; note: string; table: { head: string[]; rows: (string | number)[][] }; children: ReactNode }) => {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="card p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="text-sm text-muted">{note}</p>
        </div>
        <Button variant="ghost" className="-mt-1 -mr-2 text-sm text-muted" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
          {asTable ? "Chart" : "Table"}
        </Button>
      </div>
      {asTable ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted">
                {table.head.map((h) => (
                  <th key={h} className="py-1.5 pr-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {table.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j} className="clamp-anywhere py-1.5 pr-3 tabular-nums">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  );
};

/** Shown on hover and keyboard focus of the mark it sits in. */
const Tip = ({ children, align = "center", below }: { children: ReactNode; align?: "left" | "center" | "right"; below?: boolean }) => (
  <span
    role="tooltip"
    className={cx(
      "pointer-events-none absolute z-20 hidden rounded-lg bg-ink px-2.5 py-1.5 text-left text-sm whitespace-nowrap text-page shadow-lg group-hover:block group-focus-visible:block",
      below ? "top-full mt-1.5" : "bottom-full mb-1.5",
      align === "center" && "left-1/2 -translate-x-1/2",
      align === "left" && "left-0",
      align === "right" && "right-0",
    )}
  >
    {children}
  </span>
);

/** Starts a scrolling chart at its newest end. */
const showLatest = (el: HTMLElement | null) => {
  if (el) el.scrollLeft = el.scrollWidth;
};

const WEEKS = 12;
const HEAT_WEEKS = 26;

export const Analytics = () => {
  const { contexts, byTask, completions, today, settings, goals } = useData();
  const ws = settings.weekStart;

  const weeks = useMemo(
    () =>
      Array.from({ length: WEEKS }, (_, i) => {
        const days = weekDays(today, ws, i - WEEKS + 1);
        const to = days[6]! > today ? today : days[6]!;
        return { from: days[0]!, current: days[6]! >= today, ...consistency(contexts, byTask, days[0]!, to, today, ws) };
      }),
    [contexts, byTask, today, ws],
  );
  const byGoal = useMemo(
    () =>
      goals
        .filter((g) => !g.archivedOn)
        .map((g) => ({ goal: g, ...consistency(contexts.filter((c) => c.goal.id === g.id), byTask, addDays(today, -29), today, today, ws) }))
        .filter((r) => r.rate !== null)
        .sort((a, b) => b.rate! - a.rate!),
    [goals, contexts, byTask, today, ws],
  );
  const perDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of completions) if (c.type === "done") map.set(c.date, (map.get(c.date) ?? 0) + 1);
    return map;
  }, [completions]);

  const total = completions.filter((c) => c.type === "done").length;
  const streak = activeDayStreak(completions, today);
  const month = consistency(contexts, byTask, addDays(today, -29), today, today, ws);
  const heat = Array.from({ length: HEAT_WEEKS }, (_, i) => weekDays(today, ws, i - HEAT_WEEKS + 1));
  const peak = Math.max(4, ...heat.flat().map((d) => perDay.get(d) ?? 0));
  const level = (n: number) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / peak) * 4)));

  if (!total) {
    return (
      <Page title="Analytics">
        <Empty title="Nothing to chart yet">Complete a few tasks and your patterns will show up here.</Empty>
      </Page>
    );
  }

  return (
    <Page title="Analytics">
      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Kept in the last 30 days", month.rate === null ? "–" : percent(month.rate), `${month.done} of ${month.expected}`],
          ["Days in a row", streak.current, "with something done"],
          ["Longest run", streak.best, "days"],
          ["Done in total", total.toLocaleString(), "completions"],
        ].map(([label, value, note]) => (
          <div key={label} className="card px-4 py-3">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-3xl font-semibold">{value}</dd>
            <dd className="text-sm text-muted">{note}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Chart
          title="Kept each week"
          note="Share of scheduled tasks done, last 12 weeks"
          table={{ head: ["Week of", "Done", "Scheduled", "Kept"], rows: weeks.map((w) => [formatDay(w.from, today), w.done, w.expected, w.rate === null ? "–" : percent(w.rate)]) }}
        >
          <div className="grid grid-cols-[2.5rem_1fr] text-sm text-muted">
            <div className="relative h-44" aria-hidden>
              {[1, 0.5, 0].map((v) => (
                <span key={v} className="absolute right-2 translate-y-1/2 tabular-nums" style={{ bottom: percent(v) }}>
                  {percent(v)}
                </span>
              ))}
            </div>
            <div className="relative h-44">
              {[1, 0.5, 0].map((v) => (
                <span key={v} aria-hidden className="absolute inset-x-0 border-t" style={{ bottom: percent(v) }} />
              ))}
              <div className="absolute inset-0 flex items-end">
                {weeks.map((w, i) => (
                  <div
                    key={w.from}
                    tabIndex={0}
                    aria-label={`Week of ${formatDay(w.from, today)}: ${w.rate === null ? "nothing scheduled" : `${percent(w.rate)}, ${w.done} of ${w.expected}`}`}
                    className="group relative flex h-full flex-1 items-end justify-center rounded hover:bg-sunken/60"
                  >
                    <div className="w-3/5 max-w-6 rounded-t bg-accent" style={{ height: w.rate === null ? 0 : percent(w.rate) }} />
                    <Tip align={i < 3 ? "left" : i > 8 ? "right" : "center"}>
                      <strong>{w.rate === null ? "Nothing scheduled" : percent(w.rate)}</strong>
                      <br />
                      {w.rate !== null && `${w.done} of ${w.expected}, `}week of {formatDay(w.from, today)}
                      {w.current && " so far"}
                    </Tip>
                  </div>
                ))}
              </div>
            </div>
            <span />
            <div className="mt-1.5 flex" aria-hidden>
              {weeks.map((w, i) => (
                <span key={w.from} className="flex-1 text-center whitespace-nowrap">
                  {i % 4 === 0 ? formatDay(w.from, today) : i === WEEKS - 1 ? "Now" : ""}
                </span>
              ))}
            </div>
          </div>
        </Chart>

        <Chart
          title="Kept by goal"
          note="Last 30 days"
          table={{ head: ["Goal", "Done", "Scheduled", "Kept"], rows: byGoal.map((r) => [r.goal.title, r.done, r.expected, percent(r.rate!)]) }}
        >
          {byGoal.length ? (
            <ul className="space-y-3">
              {byGoal.slice(0, 8).map((r) => (
                <li key={r.goal.id} tabIndex={0} className="group relative" aria-label={`${r.goal.title}: ${percent(r.rate!)}, ${r.done} of ${r.expected}`}>
                  <div className="truncate text-sm">{r.goal.title}</div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <div className="h-3.5 min-w-0.5 rounded-r bg-accent" style={{ width: percent(r.rate!) }} />
                    </div>
                    <span className="w-11 text-right text-sm font-medium tabular-nums">{percent(r.rate!)}</span>
                  </div>
                  <Tip align="left">
                    <strong>{percent(r.rate!)}</strong>, {r.done} of {r.expected} done
                  </Tip>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">Nothing has come due in the last 30 days.</p>
          )}
        </Chart>

        <div className="min-w-0 lg:col-span-2">
          <Chart
            title="Completions by day"
            note="Last 26 weeks"
            table={{ head: ["Day", "Completions"], rows: heat.flat().filter((d) => perDay.has(d)).reverse().map((d) => [formatDay(d, today), perDay.get(d)!]) }}
          >
            <div ref={showLatest} className="relative overflow-x-auto pb-1" tabIndex={0} aria-label="Completions by day. Use the table view for exact numbers.">
              <div className="flex w-max gap-[3px]">
                {heat.map((days, w) => (
                  <div key={days[0]} className="flex w-[18px] flex-col gap-[3px]">
                    <span className="h-5 text-sm whitespace-nowrap text-muted" aria-hidden>
                      {days.some((d) => d.endsWith("-01")) ? formatMonth(days[6]!) : ""}
                    </span>
                    {days.map((d, row) => {
                      const n = perDay.get(d) ?? 0;
                      return d > today ? (
                        <span key={d} className="size-[18px]" />
                      ) : (
                        <span key={d} className="group relative size-[18px] rounded" style={{ background: `var(--heat-${level(n)})` }}>
                          <Tip below={row < 3} align={w < 6 ? "left" : w > 19 ? "right" : "center"}>
                            <strong>{n} done</strong>
                            <br />
                            {formatLongDay(d)}
                          </Tip>
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-3 flex items-center gap-1.5 text-sm text-muted">
              None
              {[0, 1, 2, 3, 4].map((l) => (
                <span key={l} aria-hidden className="size-3.5 rounded-sm" style={{ background: `var(--heat-${l})` }} />
              ))}
              {peak} a day
            </div>
          </Chart>
        </div>
      </div>
    </Page>
  );
};
