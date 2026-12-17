import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";

export type ViewerPhoto = { id: string; imageUrl: string; thumbUrl: string; filename: string; downloadUrl: string };

const ROUND = "inline-flex h-12 w-12 items-center justify-center rounded-full text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";

/** Full-screen photos with nothing to fill in, for people a collection was shared with. */
export function PhotoViewer({ photos, index, onIndexChange, onClose }: { photos: ViewerPhoto[]; index: number; onIndexChange: (index: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  const photo = photos[index];
  const go = (by: number) => onIndexChange((index + by + photos.length) % photos.length);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") go(1);
      if (event.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-label={`Photo ${index + 1} of ${photos.length}`} tabIndex={-1} className="fixed inset-0 z-50 flex flex-col bg-trumi-ink outline-none">
      <div className="flex h-16 shrink-0 items-center justify-between px-3 text-white">
        <button type="button" onClick={onClose} aria-label="Close" className={ROUND}>
          <X size={20} />
        </button>
        <span className="text-sm tabular-nums text-white/80">
          {index + 1} of {photos.length}
        </span>
        {photo.downloadUrl ? (
          <a href={photo.downloadUrl} download={photo.filename} aria-label={`Download ${photo.filename}`} className={ROUND}>
            <Download size={19} />
          </a>
        ) : (
          <span className="w-12" />
        )}
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4 md:px-20"
        onTouchStart={(event) => (touchX.current = event.touches[0]?.clientX ?? null)}
        onTouchEnd={(event) => {
          if (touchX.current === null) return;
          const moved = event.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(moved) > 45) go(moved > 0 ? -1 : 1);
        }}
      >
        <img key={photo.id} src={photo.imageUrl} alt={photo.filename} className="max-h-full max-w-full object-contain animate-tile-in" />
        {photos.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className={`${ROUND} absolute left-4 top-1/2 hidden -translate-y-1/2 md:inline-flex`}>
              <ChevronLeft size={22} />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next photo" className={`${ROUND} absolute right-4 top-1/2 hidden -translate-y-1/2 md:inline-flex`}>
              <ChevronRight size={22} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
