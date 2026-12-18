import { useCallback, useEffect, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { ACTIVE_EVERY_MS, IDLE_MINUTES, IDLE_MS, IDLE_WARNING_MS, lastActive, markActive } from "../../lib/idle";
import { clearPrivateCache } from "../../lib/pwa";
import { Modal, StudioButton } from "./ui";

const SIGNS_OF_LIFE = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"] as const;

/** Signs an admin out after an hour away, and asks first. */
export function IdleSignOut({ login }: { login: string }) {
  const { update } = useSession();
  const updateRef = useRef(update);
  updateRef.current = update;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const asking = useRef(false);
  const leaving = useRef(false);

  const leave = useCallback(async () => {
    if (leaving.current) return;
    leaving.current = true;
    await clearPrivateCache();
    await signOut({ callbackUrl: `${login}?idle=1` });
  }, [login]);

  const stay = () => {
    markActive();
    asking.current = false;
    setSecondsLeft(null);
    void updateRef.current();
  };

  useEffect(() => {
    // Opening a page is activity.
    markActive();
    let told = Date.now();
    void updateRef.current();

    const alive = () => {
      // Once it's asking, it wants an answer, not a nudge of the mouse.
      if (!asking.current) markActive();
    };
    const check = () => {
      const active = lastActive();
      const left = active + IDLE_MS - Date.now();
      if (left <= 0) return void leave();
      asking.current = left <= IDLE_WARNING_MS;
      setSecondsLeft(asking.current ? Math.ceil(left / 1000) : null);
      if (active > told && Date.now() - told >= ACTIVE_EVERY_MS) {
        told = Date.now();
        void updateRef.current();
      }
    };
    // A laptop that slept, or a phone app that was in the background, finds out as soon as it's back.
    const back = () => document.visibilityState === "visible" && check();

    SIGNS_OF_LIFE.forEach((name) => window.addEventListener(name, alive, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", back);
    const timer = window.setInterval(check, 1000);
    return () => {
      SIGNS_OF_LIFE.forEach((name) => window.removeEventListener(name, alive, { capture: true }));
      document.removeEventListener("visibilitychange", back);
      window.clearInterval(timer);
    };
  }, [leave]);

  if (secondsLeft === null) return null;
  const time = secondsLeft > 60 ? `${Math.floor(secondsLeft / 60)} min ${secondsLeft % 60} s` : `${secondsLeft} seconds`;
  return (
    <Modal title="Still there?" onClose={stay}>
      <p className="text-[15px] leading-7 text-ink-soft">
        {/* Read out once, not every second. */}
        <span className="sr-only" role="alert">
          You'll be signed out in 2 minutes because nothing has happened for a while.
        </span>
        <span aria-hidden="true">
          Nothing has happened for almost {IDLE_MINUTES === 60 ? "an hour" : `${IDLE_MINUTES} minutes`}, so you'll be signed out in <span className="font-semibold tabular-nums text-trumi-ink">{time}</span>.
        </span>
      </p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <StudioButton onClick={leave}>Sign out now</StudioButton>
        <StudioButton look="primary" onClick={stay} autoFocus>
          Stay signed in
        </StudioButton>
      </div>
    </Modal>
  );
}
