import type { ReactNode } from "react";
import { Check, EyeOff, MessageCircle } from "lucide-react";
import { labelByColor } from "../../lib/labels";
import { cn } from "../../lib/utils";
import { HeartIcon } from "../gallery/icons";
import { PhotoColumns } from "../PhotoColumns";
import type { StudioPhoto } from "./types";

const Badge = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-white/95 px-2.5 text-[13px] font-semibold text-trumi-ink">{children}</span>
);

type Props = {
  photos: StudioPhoto[];
  onOpen: (id: string) => void;
  /** Present while choosing photos: tapping one ticks it instead of opening it. */
  selected?: Set<string>;
  className?: string;
};

export function PhotoGrid({ photos, onOpen, selected, className }: Props) {
  return (
    <PhotoColumns
      items={photos}
      className={className}
      render={(photo) => {
        const label = photo.label ? labelByColor[photo.label] : null;
        const ticked = selected?.has(photo.id);
        return (
          <div key={photo.id} className="mb-2 md:mb-3">
            <button
              type="button"
              onClick={() => onOpen(photo.id)}
              aria-pressed={selected ? ticked : undefined}
              className={cn(
                "group relative block w-full overflow-hidden rounded-md bg-stone text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
                ticked && "ring-[3px] ring-trumi-ink ring-offset-2 ring-offset-paper",
              )}
            >
              <img
                src={photo.thumbUrl}
                alt={photo.filename}
                loading="lazy"
                decoding="async"
                className={cn("block min-h-[80px] w-full transition duration-700 ease-out", !selected && "group-hover:scale-[1.025]", photo.status === "HIDDEN" && !photo.removed && "opacity-40")}
              />
              {photo.removed && <span className="absolute inset-x-3 top-3 truncate text-[13px] text-ink-soft">{photo.filename}</span>}
              {selected && (
                <span
                  aria-hidden="true"
                  className={cn("absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white shadow", ticked ? "bg-trumi-ink text-white" : "bg-black/25")}
                >
                  {ticked && <Check size={15} strokeWidth={3} />}
                </span>
              )}
              <span className="absolute inset-x-2 bottom-2 flex flex-wrap items-center gap-1.5">
                {photo.status === "HIDDEN" && !photo.removed && (
                  <Badge>
                    <EyeOff size={13} /> Hidden
                  </Badge>
                )}
                {photo.favourite && (
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-trumi-red text-white">
                    <HeartIcon filled className="h-3.5 w-3.5" />
                    <span className="sr-only">Client's favourite</span>
                  </span>
                )}
                {label && (
                  <Badge>
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: label.swatch }} /> {label.name}
                  </Badge>
                )}
                {photo.comments.length > 0 && (
                  <Badge>
                    <MessageCircle size={13} /> {photo.comments.length}
                    <span className="sr-only">comments</span>
                  </Badge>
                )}
              </span>
            </button>
          </div>
        );
      }}
    />
  );
}
