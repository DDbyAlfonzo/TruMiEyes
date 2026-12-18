import { cn } from "../lib/utils";
import { Logo } from "./Logo";

type BrandMarkProps = {
  /** No longer used: STUDIO now sits under the logo. */
  compact?: boolean;
  size?: "sm" | "md" | "lg";
  tone?: "light" | "dark";
  className?: string;
};

const logoWidths = {
  sm: "w-[103px]",
  md: "w-[129px]",
  lg: "w-[180px]",
};

/**
 * Official TruMiEyes logo: the mark above the name.
 * `tone="light"` = white letters for dark surfaces; `tone="dark"` = ink letters for light surfaces.
 */
export function BrandMark({ size = "md", tone = "light", className }: BrandMarkProps) {
  // tone="light" means light letters, for dark surfaces.
  return <Logo tone={tone === "light" ? "dark" : "ink"} className={cn(logoWidths[size], className)} />;
}
