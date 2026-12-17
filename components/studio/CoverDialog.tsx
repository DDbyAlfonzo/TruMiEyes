import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { toast } from "sonner";
import { readApiJson } from "../../lib/clientApi";
import { COVER_STYLES, type CoverLook } from "../../lib/cover";
import { cn } from "../../lib/utils";
import { GalleryCover } from "../GalleryCover";
import type { StudioPhoto } from "./types";
import { Modal, StudioButton } from "./ui";

export type StudioCover = CoverLook & { photoId: string | null };

type Props = { projectId: string; title: string; message: string | null; photos: StudioPhoto[]; cover: StudioCover; onSaved: (cover: StudioCover) => void; onClose: () => void };

const clamp = (value: number) => Math.round(Math.min(100, Math.max(0, value)));

/** Choose the cover photo, the part of it to keep in view, and how the name sits on it. */
export function CoverDialog({ projectId, title, message, photos, cover, onSaved, onClose }: Props) {
  const choices = photos.filter((photo) => photo.status !== "HIDDEN");
  const [draft, setDraft] = useState(cover);
  const [saving, setSaving] = useState(false);
  const photo = choices.find((item) => item.id === draft.photoId) ?? choices[0];

  const aim = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setDraft((prev) => ({ ...prev, focusX: clamp(((event.clientX - box.left) / box.width) * 100), focusY: clamp(((event.clientY - box.top) / box.height) * 100) }));
  };
  const nudge = (event: KeyboardEvent) => {
    const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[event.key];
    if (!step) return;
    event.preventDefault();
    setDraft((prev) => ({ ...prev, focusX: clamp(prev.focusX + step[0]), focusY: clamp(prev.focusY + step[1]) }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const saved = await readApiJson<StudioCover>(
        await fetch("/api/admin/cover", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, ...draft, photoId: draft.photoId ? photo.id : null }) }),
        "Couldn't save the cover.",
      );
      onSaved(saved);
      toast.success("Cover saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the cover.");
      setSaving(false);
    }
  };

  if (!photo) {
    return (
      <Modal title="Cover" onClose={onClose}>
        <p className="text-[15px] leading-7 text-ink-soft">Upload a photo the client can see first, then choose it as the cover.</p>
      </Modal>
    );
  }

  const look = { title, message, meta: `${choices.length} ${choices.length === 1 ? "photo" : "photos"}`, photoUrl: photo.imageUrl, look: draft, preview: true };
  return (
    <Modal title="Cover" onClose={onClose} wide>
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-sm font-semibold text-trumi-ink">How clients see it</p>
            <div className="flex items-end gap-3">
              <div className="aspect-[16/9] min-w-0 flex-1 overflow-hidden rounded-lg border border-hairline">
                <GalleryCover {...look} />
              </div>
              <div className={cn("aspect-[9/13] w-[26%] max-w-[170px] overflow-hidden rounded-lg border border-hairline", draft.style === "SPLIT" && "hidden")}>
                <GalleryCover {...look} />
              </div>
            </div>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-trumi-ink">Style</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {COVER_STYLES.map((style) => (
                <label
                  key={style.id}
                  className={cn(
                    "flex min-h-[56px] cursor-pointer flex-col justify-center rounded-xl border bg-white px-4 py-2.5 focus-within:ring-2 focus-within:ring-trumi-red/40",
                    draft.style === style.id ? "border-trumi-ink shadow-[inset_0_0_0_1px_#231F20]" : "border-hairline hover:border-trumi-ink",
                  )}
                >
                  <input type="radio" name="cover-style" className="sr-only" checked={draft.style === style.id} onChange={() => setDraft((prev) => ({ ...prev, style: style.id }))} />
                  <span className="text-[15px] font-semibold text-trumi-ink">{style.name}</span>
                  <span className="text-[13px] text-ink-soft">{style.about}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="space-y-5">
          <div>
            <p className="text-sm font-semibold text-trumi-ink">Keep in view</p>
            <p className="mb-2 mt-0.5 text-[13px] leading-5 text-ink-soft">Tap the most important part, like a face.</p>
            <button
              type="button"
              onPointerDown={aim}
              onKeyDown={nudge}
              aria-label={`Focus point: ${draft.focusX}% across, ${draft.focusY}% down. Use the arrow keys to move it.`}
              className="relative mx-auto block w-fit cursor-crosshair overflow-hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red"
            >
              <img src={photo.thumbUrl} alt="" draggable={false} className="max-h-[260px] w-auto max-w-full" />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-trumi-red/30 shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
                style={{ left: `${draft.focusX}%`, top: `${draft.focusY}%` }}
              />
            </button>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold text-trumi-ink">Photo</p>
            <ul className="grid max-h-[232px] grid-cols-4 gap-1.5 overflow-y-auto p-1">
              {choices.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={item.id === photo.id}
                    aria-label={`Use ${item.filename}`}
                    onClick={() => setDraft((prev) => ({ ...prev, photoId: item.id, focusX: 50, focusY: 50 }))}
                    className={cn("block aspect-square w-full overflow-hidden rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red", item.id === photo.id && "ring-2 ring-trumi-ink ring-offset-2 ring-offset-paper")}
                  >
                    <img src={item.thumbUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <div className="mt-7 flex justify-end gap-2 border-t border-hairline pt-5">
        <StudioButton onClick={onClose}>Cancel</StudioButton>
        <StudioButton look="primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save cover"}
        </StudioButton>
      </div>
    </Modal>
  );
}
