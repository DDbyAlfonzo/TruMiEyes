import { cn } from "../../lib/utils";

type SelectionProgressProps = {
  count: number;
  /** Most photos that can be picked: the gallery's limit, or what the chosen booklet holds. */
  target?: number | null;
  /** The target is the fewest they can send, so more is fine. */
  atLeast?: boolean;
  tone?: "light" | "dark";
  /** Name of the chosen booklet, shown as the label. */
  bookletName?: string | null;
  className?: string;
};

export function SelectionProgress({ count, target, atLeast, tone = "light", bookletName, className }: SelectionProgressProps) {
  const pct = target ? Math.min(100, Math.round((count / target) * 100)) : 0;
  const over = Boolean(target && count > target && !atLeast);

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <div className={cn("flex items-baseline justify-between gap-3 text-xs", tone === "light" ? "text-ink-soft" : "text-white/70")}>
        <span className="truncate">{target ? (bookletName ? `For your ${bookletName}` : over ? "Too many picked" : "Photos picked") : "Your favourites"}</span>
        <span className={cn("font-semibold tabular-nums", tone === "light" ? "text-trumi-ink" : "text-white")}>
          {target ? (atLeast && count >= target ? `${count}` : `${count} of ${target}`) : count}
        </span>
      </div>
      {target ? (
        <div
          role="progressbar"
          aria-label="Photos picked"
          aria-valuemin={0}
          aria-valuemax={target}
          aria-valuenow={Math.min(count, target)}
          aria-valuetext={`${count} of ${target}`}
          className={cn("h-1 overflow-hidden rounded-full", tone === "light" ? "bg-hairline" : "bg-white/20")}
        >
          <div
            className={cn("h-full rounded-full transition-[width] duration-500 ease-out", over ? "bg-label-amber" : "bg-trumi-red")}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}
