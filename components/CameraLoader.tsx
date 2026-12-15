import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { cn } from "../lib/utils";

/** Wait this long before showing the loader, so quick page changes don't flash it. */
const SHOW_AFTER_MS = 250;
/** Once shown, keep it up long enough for one open-and-close of the lens to read. */
const MIN_VISIBLE_MS = 900;

/** Full-screen camera whose lens opens and closes while something loads. */
export function CameraLoader({ label = "Loading your photos", leaving }: { label?: string; leaving?: boolean }) {
  return (
    <div role="status" className={cn("camera-loader", leaving && "camera-loader-leaving")}>
      <div className="camera-loader-stage" aria-hidden="true">
        <img src="/loader/camera.webp" alt="" width={1600} height={1240} decoding="sync" fetchPriority="high" />
        <span className="camera-loader-lens" />
      </div>
      <p className="camera-loader-label">{label}</p>
    </div>
  );
}

/** Shows the camera while Next.js fetches the next page. Mounted once in _app. */
export function RouteLoader() {
  const router = useRouter();
  const [phase, setPhase] = useState<"hidden" | "visible" | "leaving">("hidden");
  const timers = useRef<number[]>([]);
  const shownAt = useRef(0);

  useEffect(() => {
    const clear = () => {
      timers.current.forEach(window.clearTimeout);
      timers.current = [];
    };
    const later = (action: () => void, ms: number) => timers.current.push(window.setTimeout(action, ms));

    const start = (_url: string, { shallow }: { shallow: boolean }) => {
      if (shallow) return;
      clear();
      later(() => {
        shownAt.current = Date.now();
        setPhase("visible");
      }, SHOW_AFTER_MS);
    };
    const stop = () => {
      clear();
      if (!shownAt.current) return;
      later(() => {
        shownAt.current = 0;
        setPhase("leaving");
        later(() => setPhase("hidden"), 320);
      }, Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt.current)));
    };

    router.events.on("routeChangeStart", start);
    router.events.on("routeChangeComplete", stop);
    router.events.on("routeChangeError", stop);
    return () => {
      clear();
      router.events.off("routeChangeStart", start);
      router.events.off("routeChangeComplete", stop);
      router.events.off("routeChangeError", stop);
    };
  }, [router.events]);

  // Fetch the artwork once the page is idle, so it's ready before the first slow page change.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      ["/loader/camera.webp", "/loader/aperture.webp"].forEach((src) => {
        new Image().src = src;
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  return phase === "hidden" ? null : <CameraLoader label="Loading" leaving={phase === "leaving"} />;
}
