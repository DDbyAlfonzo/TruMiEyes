import { useEffect, useRef, useState } from "react";
import Router, { useRouter } from "next/router";
import { cn } from "../lib/utils";

/** Wait this long before showing the loader, so quick page changes don't flash it. */
const SHOW_AFTER_MS = 250;
/** Once shown, keep it up long enough for one open-and-close of the lens to read. */
const MIN_VISIBLE_MS = 900;
/** Never hold a page back longer than this for its cover photo. */
const MAX_COVER_WAIT_MS = 5000;

/** A client opening their gallery always sees the camera, however fast the page arrives. */
const isGallery = (path: string) => /^\/projects\/[^/?#]+\/?(?:[?#]|$)/.test(path);

const GALLERY_LABEL = "Loading your photos";

/** Resolves once the page's cover photo (marked data-cover) is ready to paint, or has failed. */
const coverReady = () => {
  const cover = document.querySelector<HTMLImageElement>("img[data-cover]");
  if (!cover) return Promise.resolve();
  return Promise.race([
    cover.decode().catch(() => undefined),
    new Promise<void>((resolve) => window.setTimeout(resolve, MAX_COVER_WAIT_MS)),
  ]);
};

/** Full-screen camera whose lens opens and closes while something loads. */
export function CameraLoader({ label = GALLERY_LABEL, leaving }: { label?: string; leaving?: boolean }) {
  return (
    <div role="status" className={cn("camera-loader", leaving && "camera-loader-leaving")}>
      <div className="camera-loader-stage" aria-hidden="true">
        <img src="/loader/camera.webp" alt="" width={1600} height={1240} decoding="sync" />
        <span className="camera-loader-lens" />
      </div>
      <p className="camera-loader-label">{label}</p>
    </div>
  );
}

/**
 * Shows the camera while the next page loads, and while a client's gallery opens, until its cover
 * photo is ready. Mounted once in _app.
 */
export function RouteLoader() {
  const router = useRouter();
  const opensGallery = router.pathname === "/projects/[id]";
  // Rendered by the server for galleries, so the camera is the first thing a client sees.
  const [phase, setPhase] = useState<"hidden" | "visible" | "leaving">(opensGallery ? "visible" : "hidden");
  const [label, setLabel] = useState(opensGallery ? GALLERY_LABEL : "Loading");
  const openedOnGallery = useRef(opensGallery);

  useEffect(() => {
    let timers: number[] = [];
    let shownAt = 0;
    // Each start or stop gets a number, so a slow cover can't close a loader that belongs to a later page.
    let turn = 0;

    const clear = () => {
      timers.forEach(window.clearTimeout);
      timers = [];
    };
    const later = (action: () => void, ms: number) => timers.push(window.setTimeout(action, ms));
    const show = () => {
      shownAt = Date.now();
      setPhase("visible");
    };

    const start = (url: string, { shallow }: { shallow: boolean }) => {
      if (shallow) return;
      clear();
      turn += 1;
      if (shownAt) return;
      const gallery = isGallery(url);
      // Signing in is an arrival too, so the camera carries on from the lens on the sign-in page.
      const signingIn = Router.pathname === "/login" && /^\/(?:admin|client)(?:[/?#]|$)/.test(url);
      setLabel(gallery ? GALLERY_LABEL : signingIn ? (url.startsWith("/admin") ? "Opening your studio" : "Opening your galleries") : "Loading");
      if (gallery || signingIn) show();
      else later(show, SHOW_AFTER_MS);
    };

    const stop = async () => {
      clear();
      turn += 1;
      if (!shownAt) return;
      const current = turn;
      await coverReady();
      if (current !== turn) return;
      later(() => {
        shownAt = 0;
        setPhase("leaving");
        later(() => setPhase("hidden"), 320);
      }, Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt)));
    };

    if (openedOnGallery.current) {
      openedOnGallery.current = false;
      shownAt = Date.now();
      void stop();
    }

    router.events.on("routeChangeStart", start);
    router.events.on("routeChangeComplete", stop);
    router.events.on("routeChangeError", stop);
    return () => {
      turn += 1;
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

  return phase === "hidden" ? null : <CameraLoader label={label} leaving={phase === "leaving"} />;
}
