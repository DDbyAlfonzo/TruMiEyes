import { FormEvent, useState, type ReactNode } from "react";
import { ArrowLeft, Check, Download, Link2Off, Pencil, Plus, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MAX_COLLECTION_TITLE, type CollectionItem } from "../../lib/collections";
import { cn } from "../../lib/utils";
import { PhotoColumns } from "../PhotoColumns";
import { Confirm, Field, Modal, StudioButton } from "../studio/ui";
import type { GalleryPhoto } from "./types";

type Props = {
  collections: CollectionItem[];
  photos: GalleryPhoto[];
  openId: string | null;
  zipping: boolean;
  onOpen: (id: string | null) => void;
  onCreate: (title: string) => Promise<CollectionItem | null>;
  onRename: (collection: CollectionItem, title: string) => Promise<boolean>;
  onToggle: (collection: CollectionItem, photoId: string, add: boolean) => void;
  onShare: (collection: CollectionItem, shared: boolean) => Promise<string | null>;
  onDownload: (collection: CollectionItem) => void;
  onDelete: (collection: CollectionItem) => Promise<boolean>;
  /** Draws the collection's photos with the gallery's own tiles. */
  children: ReactNode;
};

const photoCount = (count: number) => `${count} ${count === 1 ? "photo" : "photos"}`;

export function CollectionsView({ collections, photos, openId, zipping, onOpen, onCreate, onRename, onToggle, onShare, onDownload, onDelete, children }: Props) {
  const [naming, setNaming] = useState<"new" | "rename" | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const open = collections.find((collection) => collection.id === openId);
  const byId = new Map(photos.map((photo) => [photo.id, photo]));

  const during = async <T,>(action: () => Promise<T>) => {
    setBusy(true);
    try {
      return await action();
    } finally {
      setBusy(false);
    }
  };

  const name = naming && (
    <NameDialog
      title={naming === "new" ? "New collection" : "Rename collection"}
      initial={naming === "rename" ? open?.title : ""}
      busy={busy}
      onClose={() => setNaming(null)}
      onSave={(title) =>
        during(async () => {
          if (naming === "rename") {
            if (open && (await onRename(open, title))) setNaming(null);
            return;
          }
          const made = await onCreate(title);
          if (!made) return;
          setNaming(null);
          onOpen(made.id);
          setChoosing(true);
        })
      }
    />
  );

  if (!open) {
    return (
      <div className="mx-2 md:mx-0">
        {collections.length === 0 ? (
          <div className="rounded-xl border border-dashed border-ink-soft/30 px-6 py-16 text-center">
            <p className="font-display text-2xl font-light text-trumi-ink">Make a collection</p>
            <p className="mx-auto mt-2 max-w-md text-[15px] leading-7 text-ink-soft">Group photos under a name, like “For Mom” or “Album”. You can download a collection or share just those photos.</p>
            <StudioButton look="primary" className="mt-6" onClick={() => setNaming("new")}>
              <Plus size={16} /> New collection
            </StudioButton>
          </div>
        ) : (
          <>
            <StudioButton onClick={() => setNaming("new")}>
              <Plus size={16} /> New collection
            </StudioButton>
            <ul className="mt-6 grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-3 md:gap-x-6 xl:grid-cols-4">
              {collections.map((collection) => {
                const shown = collection.photoIds.map((id) => byId.get(id)).filter((photo): photo is GalleryPhoto => Boolean(photo));
                return (
                  <li key={collection.id}>
                    <button type="button" onClick={() => onOpen(collection.id)} className="block w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40 focus-visible:ring-offset-4 focus-visible:ring-offset-paper">
                      <span className={cn("grid aspect-[4/3] gap-1 overflow-hidden rounded-lg bg-stone", shown.length >= 3 ? "grid-cols-[2fr_1fr] grid-rows-2" : shown.length === 2 && "grid-cols-2")}>
                        {shown.slice(0, shown.length >= 3 ? 3 : shown.length).map((photo, index) => (
                          <img key={photo.id} src={photo.thumbUrl} alt="" loading="lazy" className={cn("h-full min-h-0 w-full object-cover", index === 0 && shown.length >= 3 && "row-span-2")} />
                        ))}
                      </span>
                      <span className="mt-3 block truncate text-[17px] font-semibold text-trumi-ink">{collection.title}</span>
                      <span className="mt-0.5 block text-sm text-ink-soft">
                        {photoCount(shown.length)}
                        {collection.shareUrl && ", shared"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {name}
      </div>
    );
  }

  const count = open.photoIds.filter((id) => byId.has(id)).length;
  return (
    <div>
      <div className="mx-2 mb-6 md:mx-0">
        <button type="button" onClick={() => (choosing ? setChoosing(false) : onOpen(null))} className="-ml-2 inline-flex h-11 items-center gap-2 rounded-full px-2 text-[15px] text-trumi-ink hover:text-trumi-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40">
          <ArrowLeft size={17} /> {choosing ? open.title : "All collections"}
        </button>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div className="min-w-0">
            <h2 className="break-words font-display text-3xl font-light leading-tight text-trumi-ink md:text-5xl md:font-extralight">{choosing ? "Choose photos" : open.title}</h2>
            <p className="mt-1.5 text-[15px] text-ink-soft" aria-live="polite">
              {choosing ? `Tap photos to add or remove them. ${photoCount(count)} in this collection.` : photoCount(count)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {choosing ? (
              <StudioButton look="primary" onClick={() => setChoosing(false)}>
                Done
              </StudioButton>
            ) : (
              <>
                <StudioButton look={count === 0 ? "primary" : "outline"} onClick={() => setChoosing(true)}>
                  <Plus size={16} /> Choose photos
                </StudioButton>
                {count > 0 && (
                  <>
                    <StudioButton onClick={() => setSharing(true)}>
                      <Share2 size={16} /> {open.shareUrl ? "Shared" : "Share"}
                    </StudioButton>
                    <StudioButton onClick={() => onDownload(open)} disabled={zipping} aria-label="Download this collection" className="w-11 px-0">
                      <Download size={16} />
                    </StudioButton>
                  </>
                )}
                <StudioButton onClick={() => setNaming("rename")} aria-label="Rename this collection" className="w-11 px-0">
                  <Pencil size={16} />
                </StudioButton>
                <StudioButton look="danger" onClick={() => setDeleting(true)} aria-label="Delete this collection" className="w-11 px-0">
                  <Trash2 size={16} />
                </StudioButton>
              </>
            )}
          </div>
        </div>
      </div>

      {choosing ? (
        <PhotoColumns
          items={photos}
          render={(photo) => {
            const inside = open.photoIds.includes(photo.id);
            return (
              <button
                key={photo.id}
                type="button"
                aria-pressed={inside}
                aria-label={photo.filename}
                onClick={() => onToggle(open, photo.id, !inside)}
                className="relative mb-2 block w-full overflow-hidden rounded-md bg-stone focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red focus-visible:ring-offset-2 focus-visible:ring-offset-paper md:mb-3"
              >
                <img src={photo.thumbUrl} alt="" loading="lazy" className={cn("block min-h-[80px] w-full transition", inside && "scale-[0.94] rounded-md")} />
                <span className={cn("absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white shadow", inside ? "bg-trumi-red text-white" : "bg-black/25")}>{inside && <Check size={16} strokeWidth={3} />}</span>
              </button>
            );
          }}
        />
      ) : count === 0 ? (
        <p className="mx-2 rounded-xl border border-dashed border-ink-soft/30 px-6 py-14 text-center text-[15px] text-ink-soft md:mx-0">This collection is empty. Choose photos to fill it.</p>
      ) : (
        children
      )}

      {name}
      {sharing && <ShareDialog collection={open} count={count} busy={busy} onShare={(shared) => during(() => onShare(open, shared))} onClose={() => setSharing(false)} />}
      {deleting && (
        <Confirm
          title={`Delete “${open.title}”?`}
          body={`The photos stay in your gallery.${open.shareUrl ? " The link you shared stops working." : ""}`}
          action="Delete collection"
          busy={busy}
          onConfirm={() => during(async () => {
            if (await onDelete(open)) onOpen(null);
            setDeleting(false);
          })}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>
  );
}

function NameDialog({ title, initial = "", busy, onSave, onClose }: { title: string; initial?: string; busy: boolean; onSave: (title: string) => void; onClose: () => void }) {
  const [value, setValue] = useState(initial);
  return (
    <Modal title={title} onClose={onClose}>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          onSave(value.trim());
        }}
      >
        <Field label="Name" value={value} onChange={(event) => setValue(event.target.value)} placeholder="e.g. For Mom" maxLength={MAX_COLLECTION_TITLE} autoFocus required />
        <div className="mt-6 flex justify-end gap-2">
          <StudioButton onClick={onClose}>Cancel</StudioButton>
          <StudioButton type="submit" look="primary" disabled={busy || !value.trim()}>
            {busy ? "Saving…" : "Save"}
          </StudioButton>
        </div>
      </form>
    </Modal>
  );
}

function ShareDialog({ collection, count, busy, onShare, onClose }: { collection: CollectionItem; count: number; busy: boolean; onShare: (shared: boolean) => Promise<string | null>; onClose: () => void }) {
  const send = async (url: string) => {
    try {
      if (navigator.share) return await navigator.share({ title: collection.title, url });
      await navigator.clipboard.writeText(url);
      toast.success("Link copied.");
    } catch {
      // The share sheet was closed, or copying is blocked; the link is on screen either way.
    }
  };
  return (
    <Modal title="Share these photos" onClose={onClose}>
      <p className="text-[15px] leading-7 text-ink-soft">
        Anyone with the link can see {count === 1 ? "this photo" : `these ${count} photos`} and save the ones you can download. They don't need a code, and they can't see the rest of your gallery.
      </p>
      {collection.shareUrl ? (
        <div className="mt-5 space-y-3">
          <p className="break-all rounded-xl border border-hairline bg-white p-3.5 text-[15px] leading-6 text-trumi-ink">{collection.shareUrl}</p>
          <StudioButton look="primary" className="w-full" onClick={() => send(collection.shareUrl as string)}>
            <Share2 size={16} /> Send the link
          </StudioButton>
          <StudioButton className="w-full" onClick={() => onShare(false)} disabled={busy}>
            <Link2Off size={16} /> Stop sharing
          </StudioButton>
        </div>
      ) : (
        <StudioButton look="primary" className="mt-6 w-full" onClick={() => onShare(true)} disabled={busy}>
          {busy ? "One moment…" : "Create link"}
        </StudioButton>
      )}
    </Modal>
  );
}
