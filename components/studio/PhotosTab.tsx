import { useId, useState } from "react";
import { CheckSquare, FolderPlus, Pencil } from "lucide-react";
import { toast } from "sonner";
import { readApiJson } from "../../lib/clientApi";
import { groupBySection, type SectionInfo } from "../../lib/sections";
import { usePhotoUploads } from "../../lib/usePhotoUploads";
import { cn } from "../../lib/utils";
import type { UploadResult } from "../../lib/uploadClient";
import { FREE_ORIGINALS_GB, MAX_ORIGINAL_MB } from "../../lib/uploadRules";
import { PhotoDropzone } from "../PhotoDropzone";
import { UploadQueue } from "../UploadQueue";
import { PhotoGrid } from "./PhotoGrid";
import { SectionDialog } from "./SectionDialog";
import type { StudioPhoto } from "./types";
import { StudioButton, Switch, selectClass } from "./ui";

const send = (url: string, method: string, body: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const photoCount = (count: number) => `${count} ${count === 1 ? "photo" : "photos"}`;
/** Select boxes can't hold null. */
const NONE = "";

type Props = {
  projectId: string;
  photos: StudioPhoto[];
  sections: SectionInfo[];
  busy: boolean;
  originalBytes: number | null;
  onOpen: (id: string) => void;
  onAdded: (photo: StudioPhoto) => void;
  /** A batch finished, with at least one photo added. */
  onUploaded: () => void;
  onSetAllDownloads: (allowed: boolean) => void;
  onSections: (sections: SectionInfo[]) => void;
  onMoved: (photoIds: string[], sectionId: string | null) => void;
};

export function PhotosTab({ projectId, photos, sections, busy, originalBytes, onOpen, onAdded, onUploaded, onSetAllDownloads, onSections, onMoved }: Props) {
  const ids = useId();
  const { queue, running, add, remove, run } = usePhotoUploads({ purpose: "project", projectId, originals: originalBytes !== null });
  const [uploadTo, setUploadTo] = useState(NONE);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [editing, setEditing] = useState<SectionInfo | "new" | null>(null);
  const [saving, setSaving] = useState(false);

  const usedGb = (originalBytes ?? 0) / 1024 ** 3;
  const groups = groupBySection(photos, sections, true);
  const failed = queue.filter((item) => item.stage === "failed");
  const target = sections.some((section) => section.id === uploadTo) ? uploadTo : NONE;

  const save = async (file: UploadResult) => {
    const saved = await readApiJson<Pick<StudioPhoto, "id" | "imageUrl" | "thumbUrl" | "filename" | "downloadable" | "status" | "sectionId">>(
      await send("/api/admin/images", "POST", { projectId, imagePath: file.path, filename: file.filename, originalKey: file.originalKey, sectionId: target || null }),
      `Couldn't add ${file.filename}.`,
    );
    onAdded({ ...saved, downloadUrl: `/api/photos/download?id=${saved.id}`, favourite: false, label: null, comments: [] });
  };

  const upload = async (items?: Parameters<typeof run>[1]) => {
    const { saved, failed: missed } = await run(save, items);
    if (saved > 0) {
      toast.success(`${photoCount(saved)} added.`);
      onUploaded();
    }
    if (missed > 0) toast.error(`${photoCount(missed)} didn't upload. Try again below.`);
  };

  const attempt = async (action: () => Promise<void>) => {
    setSaving(true);
    try {
      await action();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That didn't work. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const saveSection = (title: string) =>
    attempt(async () => {
      if (editing === "new") {
        const section = await readApiJson<SectionInfo>(await send("/api/admin/sections", "POST", { projectId, title }), "Couldn't add the section.");
        onSections([...sections, section]);
        // Choosing photos and then making a section for them should need only one more tap.
        if (!selected) setUploadTo(section.id);
      } else if (editing) {
        await readApiJson(await send("/api/admin/sections", "PATCH", { id: editing.id, title }), "Couldn't rename the section.");
        onSections(sections.map((section) => (section.id === editing.id ? { ...section, title } : section)));
      }
      setEditing(null);
    });

  const moveSection = (by: -1 | 1) =>
    attempt(async () => {
      if (!editing || editing === "new") return;
      const from = sections.findIndex((section) => section.id === editing.id);
      const next = [...sections];
      next.splice(from + by, 0, next.splice(from, 1)[0]);
      await readApiJson(await send("/api/admin/sections", "PATCH", { projectId, order: next.map((section) => section.id) }), "Couldn't move the section.");
      onSections(next);
    });

  const deleteSection = () =>
    attempt(async () => {
      if (!editing || editing === "new") return;
      await readApiJson(await send("/api/admin/sections", "DELETE", { id: editing.id }), "Couldn't delete the section.");
      onMoved(photos.filter((photo) => photo.sectionId === editing.id).map((photo) => photo.id), null);
      onSections(sections.filter((section) => section.id !== editing.id));
      setEditing(null);
      toast.success("Section deleted. Its photos are still here.");
    });

  const movePhotos = (sectionId: string | null) =>
    attempt(async () => {
      const photoIds = [...(selected || [])];
      await readApiJson(await send("/api/admin/sections", "PATCH", { projectId, photoIds, sectionId }), "Couldn't move those photos.");
      onMoved(photoIds, sectionId);
      setSelected(null);
      toast.success(`${photoCount(photoIds.length)} moved${sectionId ? ` to ${sections.find((section) => section.id === sectionId)?.title}` : ""}.`);
    });

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const toggleGroup = (group: StudioPhoto[]) =>
    setSelected((prev) => {
      const next = new Set(prev);
      const all = group.every((photo) => next.has(photo.id));
      group.forEach((photo) => (all ? next.delete(photo.id) : next.add(photo.id)));
      return next;
    });

  return (
    <div className={cn("space-y-6", selected && "pb-24")}>
      {!selected && (
        <>
          {sections.length > 0 && (
            <div className="max-w-sm">
              <label htmlFor={`${ids}-to`} className="mb-1.5 block text-sm font-semibold text-trumi-ink">
                Add new photos to
              </label>
              <select id={`${ids}-to`} value={target} disabled={running} onChange={(event) => setUploadTo(event.target.value)} className={cn(selectClass, "h-12")}>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.title}
                  </option>
                ))}
                <option value={NONE}>No section</option>
              </select>
            </div>
          )}
          <div id="upload">
            <PhotoDropzone
              title={photos.length === 0 ? "Upload photos to this gallery" : "Upload more photos"}
              compact={photos.length > 0}
              disabled={running}
              maxMb={originalBytes === null ? undefined : MAX_ORIGINAL_MB}
              onFiles={(files) => {
                const { added, rejected } = add(files);
                rejected.forEach((message) => toast.error(message));
                if (added.length > 0) void upload(added);
              }}
            />
          </div>
          {originalBytes !== null && (
            <p className={cn("text-sm leading-6", usedGb >= FREE_ORIGINALS_GB * 0.8 ? "font-semibold text-trumi-red-deep" : "text-ink-soft")}>
              Full-size photos use {usedGb.toFixed(1)} GB of your {FREE_ORIGINALS_GB} GB free storage.
              {usedGb >= FREE_ORIGINALS_GB ? " Cloudflare charges for anything over that." : usedGb >= FREE_ORIGINALS_GB * 0.8 ? " Removing delivered galleries frees up space." : ""}
            </p>
          )}
          <UploadQueue queue={queue} onRemove={remove} />
          {failed.length > 0 && !running && (
            <StudioButton look="ink" onClick={() => upload(failed)}>
              Try {failed.length === 1 ? "that photo" : "those photos"} again
            </StudioButton>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        {photos.length > 0 && <Switch label="Client can download photos" checked={photos.every((photo) => photo.downloadable)} disabled={busy} onChange={onSetAllDownloads} />}
        <div className="flex flex-wrap gap-2">
          <StudioButton onClick={() => setEditing("new")}>
            <FolderPlus size={16} /> New section
          </StudioButton>
          {photos.length > 0 && sections.length > 0 && !selected && (
            <StudioButton onClick={() => setSelected(new Set())}>
              <CheckSquare size={16} /> Move photos
            </StudioButton>
          )}
        </div>
      </div>

      {groups.map((group) => (
        <section key={group.id ?? "rest"} aria-label={group.title ?? "Photos"}>
          {group.title && (
            <div className="mb-3 flex min-h-[44px] items-center gap-2">
              <h2 className="min-w-0 truncate text-lg font-semibold text-trumi-ink">{group.title}</h2>
              <span className="shrink-0 text-[15px] tabular-nums text-ink-soft">{group.photos.length}</span>
              {group.id && !selected && (
                <StudioButton look="quiet" className="w-11 px-0" aria-label={`Edit ${group.title}`} onClick={() => setEditing({ id: group.id as string, title: group.title as string })}>
                  <Pencil size={16} />
                </StudioButton>
              )}
              {selected && group.photos.length > 0 && (
                <StudioButton look="quiet" className="px-3 underline underline-offset-4" onClick={() => toggleGroup(group.photos)}>
                  {group.photos.every((photo) => selected.has(photo.id)) ? "Clear" : "Select all"}
                </StudioButton>
              )}
            </div>
          )}
          {group.photos.length > 0 ? (
            <PhotoGrid photos={group.photos} onOpen={selected ? toggle : onOpen} selected={selected ?? undefined} />
          ) : (
            <p className="rounded-xl border border-dashed border-ink-soft/30 px-5 py-6 text-[15px] text-ink-soft">No photos in this section yet. Clients won't see it until there are.</p>
          )}
        </section>
      ))}

      {selected && (
        <div className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-2xl bg-trumi-ink p-2.5 pl-5 text-white shadow-[0_18px_44px_rgba(35,31,32,0.4)]">
          <p className="min-w-[90px] flex-1 text-[15px] font-semibold" aria-live="polite">
            {selected.size === 0 ? "Tap photos to choose them" : `${selected.size} chosen`}
          </p>
          <label className={cn(selected.size === 0 && "hidden")}>
            <span className="sr-only">Move to section</span>
            <select
              value="choose"
              disabled={saving}
              onChange={(event) => movePhotos(event.target.value === NONE ? null : event.target.value)}
              className={cn(selectClass, "h-11 max-w-[190px] rounded-full font-semibold")}
            >
              <option value="choose" disabled>
                Move to…
              </option>
              {sections.map((section) => (
                <option key={section.id} value={section.id}>
                  {section.title}
                </option>
              ))}
              <option value={NONE}>No section</option>
            </select>
          </label>
          <button type="button" onClick={() => setSelected(null)} className="inline-flex h-11 items-center rounded-full px-4 text-sm font-semibold hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            Done
          </button>
        </div>
      )}

      {editing && (
        <SectionDialog
          key={editing === "new" ? "new" : editing.id}
          section={editing === "new" ? undefined : editing}
          first={editing !== "new" && sections[0]?.id === editing.id}
          last={editing !== "new" && sections[sections.length - 1]?.id === editing.id}
          busy={saving}
          onSave={saveSection}
          onMove={moveSection}
          onDelete={deleteSection}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
