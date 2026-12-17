/**
 * Admins are signed out after an hour without activity, and need their password at least once a week. Clients aren't:
 * they can only open their own galleries, and come back over days to choose. The server keeps the time, so closing the
 * tab or changing the page's code doesn't get around it.
 */
export const IDLE_MINUTES = 60;
export const IDLE_MS = IDLE_MINUTES * 60_000;
/** Time to answer "Still there?". */
export const IDLE_WARNING_MS = 2 * 60_000;
export const PASSWORD_DAYS = 7;
/** How often being active is passed on to the server. */
export const ACTIVE_EVERY_MS = 60_000;

/** `seen` is the last activity and `since` the last password, both in milliseconds. */
export type SessionTimes = { role?: unknown; seen?: unknown; since?: unknown };

export function isSessionOver({ role, seen, since }: SessionTimes, now = Date.now()) {
  if (role !== "ADMIN") return false;
  // The server hears about activity up to a minute late, so it waits that much longer than the page does.
  if (typeof seen === "number" && now - seen > IDLE_MS + ACTIVE_EVERY_MS) return true;
  return typeof since === "number" && now - since > PASSWORD_DAYS * 24 * 60 * 60_000;
}

const ACTIVE_KEY = "trumi:active";
let here = 0;

/** Notes that someone is using the app. Shared between tabs, so one busy tab keeps them all signed in. */
export function markActive(now = Date.now()) {
  // Moving the mouse does this constantly; once a second is plenty.
  if (now - here < 1000) return;
  here = now;
  try {
    window.localStorage.setItem(ACTIVE_KEY, String(now));
  } catch {
    // This tab still knows.
  }
}

export function lastActive() {
  try {
    return Math.max(here, Number(window.localStorage.getItem(ACTIVE_KEY)) || 0);
  } catch {
    return here;
  }
}
