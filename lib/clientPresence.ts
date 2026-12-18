/**
 * Clients are signed out as soon as they close the tab, minimise it or switch apps,
 * so a shared or borrowed phone never stays inside someone's gallery.
 *
 * A mark in sessionStorage says "this tab is signed in and still here". It's set when the client signs in,
 * dropped the moment the page is hidden, and sessionStorage itself goes when the tab is closed.
 * A client page that loads or comes back without the mark signs out and goes back to the code.
 */
const HERE = "trumi:client-here";
const BACK = "trumi:client-back";

/** Call right after a client signs in. back: where they type their code or password again. */
export function markClientHere(back: string) {
  try {
    window.sessionStorage.setItem(HERE, "1");
    window.localStorage.setItem(BACK, back);
  } catch {
    // Private mode without storage: they'll be asked again on the next page, which is the safe way round.
  }
}

export function isClientHere() {
  try {
    return window.sessionStorage.getItem(HERE) === "1";
  } catch {
    return false;
  }
}

export function markClientAway() {
  try {
    window.sessionStorage.removeItem(HERE);
  } catch {
    // ignore
  }
}

/** The code page they came from, or the sign-in page. Only paths on this site. */
export function clientBackPath() {
  try {
    const back = window.localStorage.getItem(BACK) || "";
    if (/^\/(g\/[A-Za-z0-9_-]+|login)$/.test(back)) return back;
  } catch {
    // ignore
  }
  return "/login";
}
