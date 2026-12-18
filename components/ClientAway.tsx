import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { clientBackPath, isClientHere, markClientAway } from "../lib/clientPresence";

// Runs before paint in the browser; on the server it's a no-op.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The client pages. Studio pages never use these paths. */
const isClientPage = (path: string) => path === "/client" || path.startsWith("/projects/");

/** Ends the session and returns to the code page, as a full page load so nothing from the gallery stays behind. */
function leave() {
  markClientAway();
  void fetch("/api/client/leave", { method: "POST", keepalive: true, credentials: "same-origin" })
    .catch(() => undefined)
    .finally(() => window.location.replace(`${clientBackPath()}?away=1`));
}

/**
 * Signs a client out as soon as they close the tab, minimise it or switch away.
 *
 * - Closing the tab: sessionStorage goes with it, so the next visit finds no mark and asks for the code.
 *   Client pages stay hidden until that check passes, so nothing shows for a moment first.
 * - Minimising or switching: the moment the page comes back, they're sent to the code. If the page keeps running
 *   while away (most computers), the session also ends on the server a second later.
 * - Reloading or moving between pages keeps them in: the page is gone before that second is up.
 * Studio accounts are left alone; they have their own idle sign-out.
 */
export function ClientAway({ children }: { children: ReactNode }) {
  const { pathname } = useRouter();
  const { data, status } = useSession();
  const guarded = isClientPage(pathname);
  const isClient = data?.user?.role === "CLIENT";
  const [cleared, setCleared] = useState(false);
  const away = useRef(false);

  useBeforePaint(() => {
    if (!guarded || status === "loading") return;
    if (!isClient || isClientHere()) setCleared(true);
    else leave();
  }, [guarded, status, isClient]);

  useEffect(() => {
    if (!isClient) return;
    let timer = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        away.current = true;
        timer = window.setTimeout(() => {
          markClientAway();
          void fetch("/api/client/leave", { method: "POST", keepalive: true, credentials: "same-origin" }).catch(() => undefined);
        }, 1000);
      } else if (away.current) {
        window.clearTimeout(timer);
        leave();
      }
    };
    // Back from the browser's back/forward cache counts as coming back.
    const onShow = (event: PageTransitionEvent) => event.persisted && leave();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onShow);
    };
  }, [isClient]);

  if (!guarded) return <>{children}</>;
  return <div style={cleared ? undefined : { visibility: "hidden" }}>{children}</div>;
}
