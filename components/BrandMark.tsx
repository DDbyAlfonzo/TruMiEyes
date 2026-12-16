import { cn } from "../lib/utils";

type BrandMarkProps = {
  compact?: boolean;
  size?: "sm" | "md" | "lg";
  tone?: "light" | "dark";
  className?: string;
};

const logoHeights = {
  sm: "h-8",
  md: "h-10",
  lg: "h-14",
};

/**
 * Official TruMiEyes logo: the mark above the name.
 * `tone="light"` = white letters for dark surfaces; `tone="dark"` = ink letters for light surfaces.
 */
export function BrandMark({ compact, size = "md", tone = "light", className }: BrandMarkProps) {
  return (
    <span className={cn("inline-flex items-center gap-3", className)}>
      <img
        src={tone === "light" ? "/brand/logo-white.svg" : "/brand/logo.svg"}
        alt="TruMiEyes"
        className={cn("w-auto", logoHeights[size])}
      />
      {!compact && (
        <span className={cn("min-w-0 border-l pl-3", tone === "light" ? "border-line" : "border-hairline")}>
          <span className="block text-[10px] uppercase tracking-[0.28em] text-brand-red">Studio proofing</span>
        </span>
      )}
    </span>
  );
}
