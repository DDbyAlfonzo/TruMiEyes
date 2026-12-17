/** Dates are whole days in Johannesburg (UTC+2, no daylight saving), whatever device they're set or read on. */
const ZONE = "Africa/Johannesburg";
const DAY = 24 * 60 * 60_000;
const MAX_DAYS_AHEAD = 730;

/** "2027-01-15" in Johannesburg for a moment in time, the format date inputs use. */
export const toDateInput = (value: string | Date | null) => (value ? new Date(value).toLocaleDateString("en-CA", { timeZone: ZONE }) : "");

const dayNumber = (value: string | Date | number) => Date.parse(`${new Date(value).toLocaleDateString("en-CA", { timeZone: ZONE })}T00:00:00Z`) / DAY;

/** 0 on the last day, 1 the day before, -1 the day after. */
export const daysUntil = (dueAt: string | Date, now: string | Date | number = Date.now()) => dayNumber(dueAt) - dayNumber(now);

/** "" or null → no date. Returns undefined when it isn't a real date in range. `current` may stay even once it has passed. */
export function parseDueDate(value: unknown, current: Date | null = null, now = Date.now()): Date | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const due = new Date(`${value}T23:59:59+02:00`);
  if (Number.isNaN(due.getTime()) || toDateInput(due) !== value) return undefined;
  if (current && toDateInput(current) === value) return current;
  const days = daysUntil(due, now);
  return days >= 0 && days <= MAX_DAYS_AHEAD ? due : undefined;
}

export const DUE_DATE_ERROR = "Choose a date from today, up to two years ahead.";

/** "Friday 15 January" */
export const formatDay = (value: string | Date) => new Date(value).toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long", timeZone: ZONE }).replace(",", "");

/** "today", "tomorrow", "in 5 days". Only for dates that haven't passed. */
export const inDays = (days: number) => (days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);
