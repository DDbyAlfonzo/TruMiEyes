import { useEffect } from "react";
import { Download, X } from "lucide-react";
import { cn } from "../../lib/utils";

type DownloadPickerProps = {
  chosen: number;
  /** Photos in view that can be downloaded. */
  available: number;
  /** Every photo in view is chosen. */
  allChosen: boolean;
  busy: boolean;
  onToggleAll: () => void;
  onDownload: () => void;
  onClose: () => void;
};

/** The bar shown while a client picks photos to download. */
export function DownloadPicker({ chosen, available, allChosen, busy, onToggleAll, onDownload, onClose }: DownloadPickerProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div role="region" aria-label="Choose photos to download" className="fixed inset-x-3 bottom-0 z-40 pb-safe md:inset-x-auto md:left-1/2 md:w-[560px] md:-translate-x-1/2 md:pb-6">
      <div className="flex items-center gap-2 rounded-full bg-trumi-ink py-2 pl-2 pr-2 text-white shadow-[0_14px_36px_rgba(35,31,32,0.35)] animate-tile-in">
        <button
          type="button"
          onClick={onClose}
          aria-label="Stop choosing photos"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <X size={18} />
        </button>
        <div className="min-w-0 flex-1 leading-tight">
          <p aria-live="polite" className="truncate text-sm font-semibold tabular-nums">
            {chosen === 0 ? "Tap photos to choose" : `${chosen} chosen`}
          </p>
          {available > 0 && (
            <button
              type="button"
              onClick={onToggleAll}
              className="-my-1 py-1 text-[13px] text-white/70 underline-offset-4 hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              {allChosen ? "Clear all" : `Choose all ${available}`}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onDownload}
          disabled={busy || available === 0}
          className={cn(
            "inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-white px-5 text-[13px] font-semibold text-trumi-ink transition hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red disabled:opacity-60",
          )}
        >
          <Download size={15} />
          {busy ? "Preparing…" : chosen === 0 ? "Download all" : `Download ${chosen}`}
        </button>
      </div>
    </div>
  );
}
