import { FormEvent, useState } from "react";
import { Check, Plus } from "lucide-react";
import { MAX_COLLECTION_TITLE, type CollectionItem } from "../../lib/collections";
import { cn } from "../../lib/utils";
import { Modal, StudioButton, fieldClass } from "../studio/ui";

type Props = {
  collections: CollectionItem[];
  photoId: string;
  onToggle: (collection: CollectionItem, add: boolean) => void;
  onCreate: (title: string) => Promise<boolean>;
  onClose: () => void;
};

/** Puts one photo in or out of the client's collections. */
export function CollectionPicker({ collections, photoId, onToggle, onCreate, onClose }: Props) {
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    if (await onCreate(title.trim())) setTitle("");
    setBusy(false);
  };
  return (
    <Modal title="Add to a collection" onClose={onClose}>
      {collections.length > 0 && (
        <ul className="mb-6 divide-y divide-hairline border-y border-hairline">
          {collections.map((collection) => {
            const inside = collection.photoIds.includes(photoId);
            return (
              <li key={collection.id}>
                <button type="button" aria-pressed={inside} onClick={() => onToggle(collection, !inside)} className="flex min-h-[56px] w-full items-center gap-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40">
                  <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border", inside ? "border-trumi-red bg-trumi-red text-white" : "border-[#8F8D87]")}>{inside && <Check size={14} strokeWidth={3} />}</span>
                  <span className="min-w-0 flex-1 truncate text-[16px] text-trumi-ink">{collection.title}</span>
                  <span className="text-sm tabular-nums text-ink-soft">{collection.photoIds.length}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={create}>
        <label htmlFor="new-collection" className="mb-1.5 block text-sm font-semibold text-trumi-ink">
          New collection
        </label>
        <div className="flex gap-2">
          <input id="new-collection" value={title} maxLength={MAX_COLLECTION_TITLE} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. For Mom" className={cn(fieldClass, "h-11 text-[16px]")} />
          <StudioButton type="submit" look="ink" disabled={busy || !title.trim()}>
            <Plus size={16} /> Add
          </StudioButton>
        </div>
      </form>
      <StudioButton look="primary" className="mt-6 w-full" onClick={onClose}>
        Done
      </StudioButton>
    </Modal>
  );
}
