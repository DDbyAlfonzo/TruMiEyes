import { daysUntil } from "./dueDate";

export type ReminderKind = "SOON" | "LAST_DAY" | "OVERDUE" | "CLOSING" | "REMOVAL";

/** Days before the date that the first reminder goes out. */
const SOON_DAYS = 3;
/** Stop telling the studio about a date once it's this old, e.g. when reminders are switched on late. */
const FORGET_AFTER_DAYS = 14;

/** A week's warning that a gallery is about to close, so there's time to save the photos. */
export const CLOSING_DAYS = 7;
export const isClosingSoon = (closesAt: Date, now: number | Date = Date.now()) => {
  const days = daysUntil(closesAt, now);
  return days >= 0 && days <= CLOSING_DAYS;
};

/** Which selection reminder a gallery needs today, if any. A missed day still gets its "soon" reminder the next morning. */
export function reminderFor(dueAt: Date, now: number | Date = Date.now()): ReminderKind | null {
  const days = daysUntil(dueAt, now);
  if (days === 0) return "LAST_DAY";
  if (days > 0 && days <= SOON_DAYS) return "SOON";
  if (days < 0 && days >= -FORGET_AFTER_DAYS) return "OVERDUE";
  return null;
}
