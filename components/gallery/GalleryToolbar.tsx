import { ArrowRight } from "lucide-react";
import { LABELS_ENABLED } from "../../lib/features";
import { cn } from "../../lib/utils";
import { SelectionProgress } from "./SelectionProgress";
import type { GalleryFilter } from "./types";

type GalleryToolbarProps = {
  filter: GalleryFilter;
  counts: Record<GalleryFilter, number>;
  favouriteCount: number;
  target?: number | null;
  atLeast?: boolean;
  /** Links to each part of the gallery, when it has parts. */
  sections?: { id: string; title: string }[];
  bookletName?: string | null;
  locked: boolean;
  /** False once the gallery is delivered: the picking progress and Review button go away. */
  canPick?: boolean;
  onFilterChange: (filter: GalleryFilter) => void;
  onReview: () => void;
};

const FILTERS: { id: GalleryFilter; label: string }[] = [
  { id: "all", label: "All photos" },
  { id: "sent", label: "You sent" },
  { id: "favourites", label: "Favourites" },
  { id: "collections", label: "Collections" },
  { id: "labelled", label: "Labelled" },
  { id: "comments", label: "Comments" },
];

export function GalleryToolbar({
  filter,
  counts,
  favouriteCount,
  target,
  atLeast,
  sections,
  bookletName,
  locked,
  canPick = true,
  onFilterChange,
  onReview,
}: GalleryToolbarProps) {
  return (
    <div className="sticky top-16 z-30 border-b border-hairline bg-paper/90 backdrop-blur-xl supports-[backdrop-filter]:bg-paper/80">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-4 px-4 py-3 md:px-10">
        <div role="tablist" aria-label="Filter photos" className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 [scrollbar-width:none]">
          {FILTERS.filter(
            (item) =>
              (item.id !== "sent" || counts.sent > 0 || filter === "sent") &&
              (item.id !== "labelled" || LABELS_ENABLED) &&
              // Once delivered, favourites only stay as a view if some were picked.
              (item.id !== "favourites" || canPick || counts.favourites > 0),
          ).map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(item.id)}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] transition md:h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40",
                  active
                    ? "border-trumi-ink bg-trumi-ink text-white"
                    : "border-hairline text-trumi-ink hover:border-trumi-ink",
                )}
              >
                {item.label}
                <span className={cn("tabular-nums", active ? "text-white/70" : "text-ink-soft")}>{counts[item.id]}</span>
              </button>
            );
          })}
        </div>

        {canPick && (
        <div className="hidden shrink-0 items-center gap-5 md:flex">
          <SelectionProgress count={favouriteCount} target={target} atLeast={atLeast} bookletName={bookletName} className="w-60" />
          <button
            type="button"
            onClick={onReview}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-trumi-ink px-5 text-[13px] font-semibold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/50"
          >
            {locked ? "View selection" : "Review selection"}
            <ArrowRight size={15} />
          </button>
        </div>
        )}
      </div>
      {sections && (
        <nav aria-label="Parts of this gallery" className="mx-auto flex max-w-[1360px] gap-6 overflow-x-auto px-4 [scrollbar-width:none] md:px-10">
          {sections.map((section) => (
            <a
              key={section.id}
              href={`#section-${section.id}`}
              className="-mt-1.5 inline-flex h-11 shrink-0 items-center whitespace-nowrap text-sm text-trumi-ink underline-offset-8 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-trumi-red/40"
            >
              {section.title}
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}

/** Floating selection bar for phones (the toolbar's progress + CTA move here). */
export function MobileSelectionBar({
  favouriteCount,
  target,
  atLeast,
  locked,
  onReview,
  bookletName,
}: Pick<GalleryToolbarProps, "favouriteCount" | "target" | "atLeast" | "bookletName" | "locked" | "onReview">) {
  return (
    <div className="fixed inset-x-3 bottom-0 z-30 pb-safe md:hidden">
      <div className="flex items-center gap-3 rounded-full bg-trumi-ink py-2 pl-5 pr-2 text-white shadow-[0_14px_36px_rgba(35,31,32,0.35)]">
        <SelectionProgress count={favouriteCount} target={target} atLeast={atLeast} bookletName={bookletName} tone="dark" className="min-w-0 flex-1" />
        <button
          type="button"
          onClick={onReview}
          className="inline-flex h-11 shrink-0 items-center rounded-full bg-white px-5 text-[13px] font-semibold text-trumi-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red"
        >
          {locked ? "View" : "Review"}
        </button>
      </div>
    </div>
  );
}
