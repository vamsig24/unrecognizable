/**
 * Calendar-date helpers. A "day" is always a local calendar date written as
 * YYYY-MM-DD. Arithmetic runs in UTC so daylight-saving changes can't shift it.
 */
export type Day = string;

const MS_PER_DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");

const toUtc = (day: Day): number => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms: number): Day => new Date(ms).toISOString().slice(0, 10);

export const isDay = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(toUtc(value)) &&
  fromUtc(toUtc(value)) === value;

/** The local calendar date of a moment in time. */
export const dayOf = (date: Date): Day =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const addDays = (day: Day, n: number): Day => fromUtc(toUtc(day) + n * MS_PER_DAY);

/** Whole days from a to b. Positive when b is later. */
export const diffDays = (a: Day, b: Day): number => Math.round((toUtc(b) - toUtc(a)) / MS_PER_DAY);

/** 0 = Sunday ... 6 = Saturday */
export const weekday = (day: Day): number => new Date(toUtc(day)).getUTCDay();
export const dayOfMonth = (day: Day): number => Number(day.slice(8));

export const daysInMonth = (day: Day): number => {
  const [y, m] = day.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

export const startOfWeek = (day: Day, weekStart: number): Day =>
  addDays(day, -((weekday(day) - weekStart + 7) % 7));

export const minDay = (...days: (Day | null | undefined)[]): Day | null =>
  days.filter((d): d is Day => Boolean(d)).reduce<Day | null>((a, b) => (a && a < b ? a : b), null);

export const eachDay = (from: Day, to: Day): Day[] => {
  const out: Day[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
};

const format = (day: Day, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(new Date(toUtc(day)));

export const formatDay = (day: Day, today?: Day): string =>
  format(day, {
    month: "short",
    day: "numeric",
    ...(today && day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });
export const formatLongDay = (day: Day): string =>
  format(day, { weekday: "long", month: "long", day: "numeric" });
export const formatWeekday = (day: Day, width: "short" | "long" | "narrow" = "short"): string =>
  format(day, { weekday: width });
export const formatMonth = (day: Day): string => format(day, { month: "short" });

/** "today", "tomorrow", "in 5 days", "3 days ago" */
export const relativeDay = (day: Day, today: Day): string => {
  const n = diffDays(today, day);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
};
