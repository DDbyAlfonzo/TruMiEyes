import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Camera3DHandle, CameraMood, CameraPhoto } from "../../lib/camera3d";
import { CUES, studioDeck, studioPhoto } from "../../lib/studioPhotos";
import { cn } from "../../lib/utils";

export type CameraSceneProps = CameraMood & {
  /** Someone's own photo for the lens to open onto. Leave out for the studio's work, different every time. */
  photo?: CameraPhoto;
  /** Change this to take a picture. */
  shots?: number;
  /** Change this when something was wrong. */
  refusals?: number;
  className?: string;
};

/** A finger wobbles this many pixels in a tap. */
const TAP_SLOP = 8;
const FIRST_PICTURE_MS = 1100;
const PICTURE_EVERY_MS = 5000;

const canDraw = () => {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
};

/**
 * The studio's camera, live. A picture of it shows until the 3D is ready, and stays if the device can't
 * draw 3D. It's decoration: everything it says is also said in words beside it.
 */
export function Camera3D({ photo, open, lookAway = false, busy = false, parts, shots = 0, refusals = 0, className }: CameraSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handle = useRef<Camera3DHandle | null>(null);
  const [state, setState] = useState<"waiting" | "live" | "picture">("waiting");
  const [flash, setFlash] = useState(0);
  /** Counts pictures, so each gets its own line. */
  const [pictures, setPictures] = useState(0);
  // Read once when the scene is built; later changes go through set().
  const start = useRef({ photo, mood: { open, lookAway, busy, parts } });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canDraw()) {
      setState("picture");
      return;
    }
    let gone = false;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dealName = studioDeck();
    const deal = () => studioPhoto(dealName());
    import("../../lib/camera3d")
      .then(({ createCamera3D }) =>
        createCamera3D(canvas, {
          photo: start.current.photo ?? deal(),
          deal,
          mood: start.current.mood,
          props: start.current.mood.parts === undefined,
          still,
          onReady: () => !gone && setState("live"),
          onLost: () => !gone && setState("picture"),
        }),
      )
      .then((made) => {
        if (gone) return made.dispose();
        handle.current = made;
        made.set(start.current.mood);
      })
      .catch((error) => {
        console.error("[camera-3d] Showing the picture instead", error);
        if (!gone) setState("picture");
      });
    return () => {
      gone = true;
      handle.current?.dispose();
      handle.current = null;
    };
  }, []);

  useEffect(() => {
    const mood = { open, lookAway, busy, parts };
    start.current.mood = mood;
    handle.current?.set(mood);
  }, [open, lookAway, busy, parts]);

  // It keeps taking pictures by itself, except while someone types a password or signs in. No flash for those.
  const snapping = photo === undefined && state === "live" && open > 0 && !lookAway && !busy;
  useEffect(() => {
    if (!snapping || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const snap = () => {
      if (document.visibilityState !== "visible") return;
      handle.current?.next();
      setPictures((value) => value + 1);
    };
    const first = window.setTimeout(snap, FIRST_PICTURE_MS);
    const timer = window.setInterval(snap, PICTURE_EVERY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [snapping]);

  const shoot = (keep = false) => {
    handle.current?.shoot(keep);
    setFlash((value) => value + 1);
    setPictures((value) => value + 1);
  };

  // Drag to turn it, tap to take a picture. Up-and-down swipes still scroll the page (see touch-action).
  const hold = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const grab = (event: PointerEvent<HTMLCanvasElement>) => {
    hold.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const pull = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = hold.current;
    if (!from || from.id !== event.pointerId) return;
    const x = event.clientX - from.x;
    const y = event.clientY - from.y;
    if (!from.moved && Math.hypot(x, y) < TAP_SLOP) return;
    from.moved = true;
    // Judged by the camera, which is about as wide as the shorter side.
    const size = Math.min(event.currentTarget.clientWidth, event.currentTarget.clientHeight * 1.4);
    handle.current?.turn(x / size, y / size);
  };
  const letGo = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = hold.current;
    if (!from || from.id !== event.pointerId) return;
    hold.current = null;
    handle.current?.turn(0, 0);
    if (!from.moved && event.type === "pointerup") shoot();
  };

  const lastShot = useRef(shots);
  useEffect(() => {
    if (shots === lastShot.current) return;
    lastShot.current = shots;
    // The moment they're let in, the lens stays on their own photo.
    shoot(photo !== undefined);
  }, [shots]);

  const lastRefusal = useRef(refusals);
  useEffect(() => {
    if (refusals === lastRefusal.current) return;
    lastRefusal.current = refusals;
    handle.current?.refuse();
  }, [refusals]);

  const loose = parts !== undefined && state !== "picture";

  return (
    <div aria-hidden="true" data-camera={state} className={cn("camera3d", className)}>
      <img
        src={loose ? "/lens/poster-parts.webp" : "/lens/poster.webp"}
        alt=""
        width={900}
        height={900}
        className={cn("camera3d-poster", state === "live" && "opacity-0")}
        {...{ fetchpriority: "high" }}
      />
      {/* Tap for a picture, drag to turn it. Just for fun. */}
      <canvas ref={canvasRef} onPointerDown={grab} onPointerMove={pull} onPointerUp={letGo} onPointerCancel={letGo} className={cn("camera3d-canvas", state !== "live" && "opacity-0")} />
      {pictures > 0 && (
        <span key={`cue${pictures}`} className={cn("camera3d-cue", parts !== undefined && "camera3d-cue-parts")}>
          {CUES[(pictures - 1) % CUES.length]}
        </span>
      )}
      {flash > 0 && <span key={flash} className="camera3d-flash" />}
    </div>
  );
}
