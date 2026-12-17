import { useEffect, useRef, useState, type CSSProperties } from "react";
import Router, { useRouter } from "next/router";
import { pickStudioPhotos, studioPhotoSmall } from "../lib/studioPhotos";
import { cn } from "../lib/utils";

/** Wait this long before showing the loader, so quick page changes don't flash it. */
const SHOW_AFTER_MS = 250;
/** Once shown, keep it up long enough for a picture to be taken and land. */
const MIN_VISIBLE_MS = 1300;
/** Never hold a page back longer than this for its cover photo. */
const MAX_COVER_WAIT_MS = 5000;

/** A client opening their gallery always sees the camera, however fast the page arrives. */
const isGallery = (path: string) => /^\/projects\/[^/?#]+\/?(?:[?#]|$)/.test(path);

const GALLERY_LABEL = "Loading your photos";

const FIRST_SHOT_MS = 120;
const SHOT_EVERY_MS = 1000;

/** What the photographer says with each picture. */
const CUES = ["Say cheese!", "Hold that smile", "Chin up a little", "Gorgeous, one more", "Look this way", "Now a silly one", "That's the one!"];

/** Where each print lands around the camera, as shares of the space to each side, and how it's turned. On a phone the lower ones go under the words. */
const SPOTS = [
  { x: -0.9, y: -0.82, phoneY: -0.82, turn: -13 },
  { x: 0.92, y: -0.74, phoneY: -0.74, turn: 11 },
  { x: -1, y: 0.5, phoneY: 1.2, turn: 9 },
  { x: 0.02, y: -0.98, phoneY: -1.06, turn: 3 },
  { x: 0.98, y: 0.56, phoneY: 1.26, turn: -10 },
];

type Print = { id: number; src: string; spot: (typeof SPOTS)[number] };

/** Resolves once the page's cover photo (marked data-cover) is ready to paint, or has failed. */
const coverReady = () => {
  const cover = document.querySelector<HTMLImageElement>("img[data-cover]");
  if (!cover) return Promise.resolve();
  return Promise.race([
    cover.decode().catch(() => undefined),
    new Promise<void>((resolve) => window.setTimeout(resolve, MAX_COVER_WAIT_MS)),
  ]);
};

/** Full-screen camera that takes pictures while something loads. Each one pops out as a print. */
export function CameraLoader({ label = GALLERY_LABEL, leaving }: { label?: string; leaving?: boolean }) {
  const [prints, setPrints] = useState<Print[]>([]);
  const shot = prints.length ? prints[prints.length - 1].id : 0;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const names = pickStudioPhotos(8);
    let taken = 0;
    const shoot = () => {
      const index = taken;
      taken += 1;
      // A sixth print lands on the first, so the screen never fills up.
      setPrints((prev) => [...prev.slice(1 - SPOTS.length), { id: taken, src: studioPhotoSmall(names[index % names.length]), spot: SPOTS[index % SPOTS.length] }]);
    };
    let every = 0;
    const first = window.setTimeout(() => {
      shoot();
      every = window.setInterval(shoot, SHOT_EVERY_MS);
    }, FIRST_SHOT_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, []);

  return (
    <div role="status" className={cn("camera-loader", leaving && "camera-loader-leaving")}>
      <div className="camera-loader-prints" aria-hidden="true">
        {prints.map(({ id, src, spot }) => (
          <span key={id} className="camera-loader-print" style={{ "--x": spot.x, "--y": spot.y, "--phone-y": spot.phoneY, "--turn": `${spot.turn}deg` } as CSSProperties}>
            <img src={src} alt="" width={220} height={220} />
          </span>
        ))}
      </div>
      <div className="camera-loader-stage" aria-hidden="true">
        {/* Two names for the same kick, so it starts again with every picture. */}
        <div className={cn("camera-loader-body", shot > 0 && (shot % 2 ? "camera-loader-kick-a" : "camera-loader-kick-b"))}>
          <img src="/loader/camera.webp" alt="" width={1600} height={1240} decoding="sync" />
          <span key={`lens${shot}`} className={cn("camera-loader-lens", shot > 0 && "camera-loader-click")} />
          {shot > 0 && <span key={`burst${shot}`} className="camera-loader-burst" />}
        </div>
      </div>
      <p key={`cue${shot}`} className="camera-loader-cue" aria-hidden="true">
        {CUES[Math.max(0, shot - 1) % CUES.length]}
      </p>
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
        later(() => setPhase("hidden"), 420);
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
