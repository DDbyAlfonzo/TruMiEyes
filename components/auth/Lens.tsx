import { useEffect, useId, useRef, useState } from "react";
import { BLADES, bladePath } from "../../lib/aperture";
import { cn } from "../../lib/utils";

export type LensPhoto = { src: string; position?: string };

type LensProps = {
  /** Shown behind the glass. More than one takes turns, with a shutter click in between. */
  photos: LensPhoto[];
  /** 0 is shut, 1 is wide open. */
  open: number;
  /** Blades keep moving while something loads. */
  busy?: boolean;
  /** Change this to click the shutter once, e.g. after a wrong password. */
  click?: number;
  className?: string;
};

const NEXT_PHOTO_MS = 6000;
const SHUT_MS = 340;
const MOVE_MS = 420;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The studio's lens, front on. Three layers: the photo, the blades (drawn live, so they can stop anywhere),
 * and a render of the barrel and glass with a clear centre.
 */
export function Lens({ photos, open, busy = false, click = 0, className }: LensProps) {
  const id = useId().replace(/:/g, "");
  const bladeRef = useRef<SVGPathElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const now = useRef(open);
  const [firstPath] = useState(() => bladePath(open));
  const [index, setIndex] = useState(0);
  const [shut, setShut] = useState(false);
  const lastClick = useRef(click);
  const target = shut ? 0 : open;

  // Moves the blades to where they should be, or back and forth while busy.
  useEffect(() => {
    const draw = (value: number) => {
      now.current = value;
      bladeRef.current?.setAttribute("d", bladePath(value));
    };
    if (reducedMotion()) {
      draw(target);
      return;
    }
    const from = now.current;
    let frame = 0;
    let start = 0;
    const tick = (time: number) => {
      start ||= time;
      const elapsed = time - start;
      if (busy) {
        // Eases in from wherever the blades are, then breathes between nearly shut and half open.
        const blend = Math.min(1, elapsed / 300);
        draw(from * (1 - blend) + (0.36 - 0.28 * Math.cos(elapsed / 190)) * blend);
        frame = requestAnimationFrame(tick);
        return;
      }
      const t = Math.min(1, elapsed / MOVE_MS);
      draw(from + (target - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [busy, target]);

  // Next photo: shut, swap behind the blades, open.
  const resting = open === 1 && !busy;
  useEffect(() => {
    if (photos.length < 2 || !resting || reducedMotion()) return;
    let swap = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setShut(true);
      swap = window.setTimeout(() => {
        setIndex((value) => (value + 1) % photos.length);
        setShut(false);
      }, MOVE_MS + 60);
    }, NEXT_PHOTO_MS);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(swap);
      setShut(false);
    };
  }, [photos.length, resting]);

  useEffect(() => {
    if (click === lastClick.current) return;
    lastClick.current = click;
    if (reducedMotion()) return;
    setShut(true);
    const timer = window.setTimeout(() => setShut(false), SHUT_MS);
    return () => window.clearTimeout(timer);
  }, [click]);

  // With a mouse, the photo shifts slightly behind the glass, so the lens seems to look at the pointer.
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches || reducedMotion()) return;
    const look = (event: PointerEvent) => {
      const box = lensRef.current?.getBoundingClientRect();
      if (!box) return;
      const x = (event.clientX - (box.left + box.width / 2)) / window.innerWidth;
      const y = (event.clientY - (box.top + box.height / 2)) / window.innerHeight;
      lensRef.current?.style.setProperty("--look-x", `${(x * 5).toFixed(2)}%`);
      lensRef.current?.style.setProperty("--look-y", `${(y * 5).toFixed(2)}%`);
    };
    window.addEventListener("pointermove", look, { passive: true });
    return () => window.removeEventListener("pointermove", look);
  }, []);

  return (
    <div ref={lensRef} aria-hidden="true" className={cn("lens", className)}>
      <div className="lens-glass">
        <div className="lens-photos">
          {photos.map((photo, i) => (
            <img
              key={photo.src}
              src={photo.src}
              alt=""
              // Both are needed straight away: the next photo must be ready before the shutter opens on it.
              className={i === index ? "opacity-100" : "opacity-0"}
              style={{ objectPosition: photo.position }}
            />
          ))}
        </div>
        <svg viewBox="-50 -50 100 100" className="absolute inset-0 h-full w-full">
          <defs>
            <linearGradient id={`${id}-metal`} gradientUnits="userSpaceOnUse" x1="-30" y1="20" x2="26" y2="46">
              <stop offset="0" stopColor="#1c1d21" />
              <stop offset="0.3" stopColor="#4a4c54" />
              <stop offset="0.52" stopColor="#a4a7b0" />
              <stop offset="0.7" stopColor="#5a5c65" />
              <stop offset="1" stopColor="#26272c" />
            </linearGradient>
            <path ref={bladeRef} id={`${id}-blade`} d={firstPath} />
          </defs>
          {Array.from({ length: BLADES }, (_, i) => (
            <g key={i} transform={`rotate(${(i * 360) / BLADES})`}>
              <use href={`#${id}-blade`} fill={`url(#${id}-metal)`} stroke="#08080a" strokeWidth="0.35" strokeLinejoin="round" />
              {/* Light falls from the top left, so blades on the far side are darker. */}
              <use href={`#${id}-blade`} fill="#000" opacity={(0.26 + 0.24 * Math.cos((i / BLADES) * 2 * Math.PI - 0.9)).toFixed(2)} />
            </g>
          ))}
        </svg>
      </div>
      <img
        src="/lens/front-1400.webp"
        srcSet="/lens/front-700.webp 700w, /lens/front-1400.webp 1400w"
        sizes="(min-width: 1024px) 46vw, 66vw"
        width={1400}
        height={1400}
        alt=""
        className="lens-front"
        {...{ fetchpriority: "high" }}
      />
    </div>
  );
}
