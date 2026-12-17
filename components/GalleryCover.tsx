import type { ReactNode } from "react";
import type { CoverLook } from "../lib/cover";
import { cn } from "../lib/utils";

type Props = {
  look: CoverLook;
  photoUrl: string | null;
  title: string;
  meta: string;
  message?: string | null;
  /** The small version in the studio's cover picker. */
  preview?: boolean;
  children?: ReactNode;
};

/** The top of a client's gallery. The studio's picker shows the same thing smaller. */
export function GalleryCover({ look, photoUrl, title, meta, message, preview, children }: Props) {
  const split = look.style === "SPLIT";
  const centred = look.style === "CENTRED";
  const photo = photoUrl && (
    <img
      src={photoUrl}
      alt=""
      {...(preview ? {} : { "data-cover": true, fetchpriority: "high" })}
      className={cn("absolute inset-0 h-full w-full object-cover", !preview && "animate-tile-in")}
      style={{ objectPosition: `${look.focusX}% ${look.focusY}%` }}
    />
  );
  const Title = preview ? "p" : "h1";
  const words = (
    <div className={cn("min-w-0", preview ? "space-y-1.5" : "max-w-3xl space-y-3", centred && "mx-auto flex flex-col items-center text-center")}>
      <p className={cn("uppercase tracking-brand", preview ? "text-[8px]" : "text-[11px]", split ? "text-ink-soft" : "text-white/85")}>{meta}</p>
      <Title className={cn("break-words font-display font-extralight leading-[0.95]", preview ? "line-clamp-2 text-2xl" : split ? "text-5xl lg:text-7xl" : "text-5xl md:text-7xl lg:text-8xl")}>{title}</Title>
      {message && <p className={cn("max-w-xl", preview ? "line-clamp-2 text-[10px] leading-4" : "text-[15px] leading-7", split ? "text-ink-soft" : "text-white/85")}>{message}</p>}
      {centred && children && <div className="pt-4">{children}</div>}
    </div>
  );

  if (split) {
    return (
      <section className={cn("grid bg-paper text-trumi-ink", preview ? "h-full grid-cols-2" : "md:min-h-[min(68vh,680px)] md:grid-cols-2")}>
        <div className={cn("relative overflow-hidden bg-stone md:order-2", preview ? "order-2" : "h-[46vh] min-h-[280px] md:h-auto")}>{photo}</div>
        <div className={cn("flex flex-col items-start justify-center", preview ? "p-4" : "gap-8 px-4 py-10 md:px-10 lg:px-16")}>
          {words}
          {children}
        </div>
      </section>
    );
  }
  return (
    <section className={cn("relative overflow-hidden bg-trumi-ink text-white", preview ? "h-full" : "h-[52vh] min-h-[340px] md:h-[68vh] md:max-h-[680px]")}>
      {photo}
      <div className={cn("absolute inset-0", centred ? "bg-trumi-ink/45" : "bg-gradient-to-b from-trumi-ink/0 via-trumi-ink/10 to-trumi-ink/75")} />
      <div className={cn("absolute inset-x-0", centred ? "inset-y-0 flex items-center justify-center px-4" : "bottom-0")}>
        {centred ? (
          words
        ) : (
          <div className={cn("flex flex-wrap items-end justify-between gap-6", preview ? "p-4" : "mx-auto max-w-[1360px] px-4 pb-8 md:px-10 md:pb-14")}>
            {words}
            {children}
          </div>
        )}
      </div>
    </section>
  );
}
