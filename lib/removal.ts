import { parseDueDate, toDateInput } from "./dueDate";

/** Days the photos stay after the client has saved them all. */
export const REMOVAL_DAYS = 7;
/** The client hears again this many days before. */
export const REMOVAL_NOTICE_DAYS = 2;

/** The end of the last day, like every other date here. */
export const removalDate = (now = Date.now()) => parseDueDate(toDateInput(new Date(now + REMOVAL_DAYS * 24 * 60 * 60_000)), null, now) as Date;

export type RemovalState = {
  /** "Friday 25 December", and the same day for a date field. */
  day: string | null;
  date: string;
  keep: boolean;
  removedDay: string | null;
  /** Files that couldn't be deleted yet. They're tried again every morning. */
  left: number;
  /** Photos the client can download, and how many they've saved since the gallery was delivered. */
  total: number;
  saved: number;
  openRequests: number;
  albumOpen: boolean;
};

/** What's still in the way of the countdown starting by itself. Null when nothing is. */
export function waitingFor({ total, saved, openRequests, albumOpen }: Pick<RemovalState, "total" | "saved" | "openRequests" | "albumOpen">, clientName: string) {
  if (total === 0) return "There are no photos the client can download.";
  const waits = [
    saved < total ? `${clientName} has saved ${saved} of ${total} photos` : null,
    openRequests > 0 ? `${openRequests} ${openRequests === 1 ? "request isn't" : "requests aren't"} done yet` : null,
    albumOpen ? "the album isn't approved yet" : null,
  ].filter((item): item is string => item !== null);
  if (waits.length === 0) return null;
  const text = waits.length === 1 ? waits[0] : `${waits.slice(0, -1).join(", ")} and ${waits[waits.length - 1]}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
