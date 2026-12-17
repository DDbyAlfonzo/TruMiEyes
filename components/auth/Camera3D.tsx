import { useEffect, useRef, useState } from "react";
import type { Camera3DHandle, CameraMood, CameraPhoto } from "../../lib/camera3d";
import { pickStudioPhotos, studioPhoto } from "../../lib/studioPhotos";
import { cn } from "../../lib/utils";

export type CameraSceneProps = CameraMood & {
  /** The first is in the lens; the rest hang around as prints. Leave out for the studio's own work, different every time. */
  photos?: CameraPhoto[];
  /** Change this to take a picture. */
  shots?: number;
  /** Change this when something was wrong. */
  refusals?: number;
  className?: string;
};

/** Enough to keep changing for a while without loading them all. */
const STUDIO_PHOTO_COUNT = 8;
const CHANGE_EVERY_MS = 4500;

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
export function Camera3D({ photos, open, lookAway = false, busy = false, parts, shots = 0, refusals = 0, className }: CameraSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handle = useRef<Camera3DHandle | null>(null);
  const [state, setState] = useState<"waiting" | "live" | "picture">("waiting");
  const [flash, setFlash] = useState(0);
  // Read once when the scene is built; later changes go through set().
  const start = useRef({ photos, mood: { open, lookAway, busy, parts } });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canDraw()) {
      setState("picture");
      return;
    }
    let gone = false;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    import("../../lib/camera3d")
      .then(({ createCamera3D }) =>
        createCamera3D(canvas, {
          photos: start.current.photos ?? pickStudioPhotos(STUDIO_PHOTO_COUNT).map(studioPhoto),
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

  // The photos keep changing by themselves, except while someone is typing a password or signing in.
  const changing = photos === undefined && state === "live" && !lookAway && !busy;
  useEffect(() => {
    if (!changing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => document.visibilityState === "visible" && handle.current?.next(), CHANGE_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [changing]);

  const shoot = () => {
    handle.current?.shoot();
    setFlash((value) => value + 1);
  };

  const lastShot = useRef(shots);
  useEffect(() => {
    if (shots === lastShot.current) return;
    lastShot.current = shots;
    shoot();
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
      {/* A tap takes a picture, just for fun. */}
      <canvas ref={canvasRef} onClick={shoot} className={cn("camera3d-canvas", state !== "live" && "opacity-0")} />
      {flash > 0 && <span key={flash} className="camera3d-flash" />}
    </div>
  );
}
