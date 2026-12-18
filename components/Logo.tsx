import { cn } from "../lib/utils";

type LogoProps = {
  /** "ink" on light backgrounds; "dark" keeps the red MI on dark ones; "white" is all white, for red ones. */
  tone?: "ink" | "dark" | "white";
  /** Sets the width; the logo and STUDIO scale with it. */
  className?: string;
  /** Empty when a link around it already names it. */
  alt?: string;
};

const MARKS = { ink: "/brand/logo.svg", dark: "/brand/logo-white.svg", white: "/brand/logo-mono.svg" } as const;

/** The TruMiEyes logo with STUDIO set beneath the wordmark, sized to the logo's width. */
export function Logo({ tone = "ink", className, alt = "TruMiEyes Studio" }: LogoProps) {
  return (
    <span role={alt ? "img" : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true} className={cn("logo-lockup", tone === "white" ? "text-white" : "text-trumi-red", className)}>
      <img src={MARKS[tone]} alt="" className="logo-lockup-mark" />
      <span className="logo-lockup-label">Studio</span>
    </span>
  );
}
