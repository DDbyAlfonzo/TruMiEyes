import { FormEvent, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, MessageCircle, RefreshCw, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MAX_ALBUM_NOTE, canEditAlbum, openNotes, type AlbumItem, type AlbumPageItem } from "../../lib/album";
import { readApiJson } from "../../lib/clientApi";
import { formatDay } from "../../lib/dueDate";
import { uploadPhoto } from "../../lib/uploadClient";
import { ACCEPT_ATTRIBUTE, checkPhotoFile } from "../../lib/uploadRules";
import { usePhotoUploads } from "../../lib/usePhotoUploads";
import { cn } from "../../lib/utils";
import { PhotoDropzone } from "../PhotoDropzone";
import { UploadQueue } from "../UploadQueue";
import { Confirm, Modal, StudioButton, fieldClass } from "./ui";

const send = (method: string, body: unknown) => fetch("/api/admin/album", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

type Props = { projectId: string; clientName: string; album: AlbumItem | null; shared: boolean; onChange: (album: AlbumItem | null) => void };

/** The finished album's pages: upload, send to the client, work through their notes, send again. */
export function AlbumTab({ projectId, clientName, album, shared, onChange }: Props) {
  const { queue, running, add, remove, run } = usePhotoUploads({ purpose: "project", projectId });
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const places = useRef(new Map<string, number>());
  const pages = album?.pages ?? [];
  const status = album?.status ?? "DRAFT";
  const editable = canEditAlbum(status);
  const waiting = openNotes(pages);
  const open = pages.find((page) => page.id === openId);
  const failed = queue.filter((item) => item.stage === "failed");

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const change = async (method: string, body: unknown, failure: string) => onChange(await readApiJson<AlbumItem | null>(await send(method, body), failure));

  /** Ticks straight away, and unticks if it couldn't be saved. */
  const tick = (noteId: string, done: boolean) => {
    if (!album) return;
    onChange({ ...album, pages: pages.map((page) => ({ ...page, notes: page.notes.map((note) => (note.id === noteId ? { ...note, done } : note)) })) });
    void attempt(async () => {
      try {
        await change("PATCH", { noteId, done }, "Couldn't save that.");
      } catch (error) {
        onChange(album);
        throw error;
      }
    });
  };

  const upload = async (items?: Parameters<typeof run>[1]) => {
    let latest = pages.length;
    const { saved, failed: missed } = await run(async (file) => {
      const next = await readApiJson<AlbumItem>(await send("POST", { projectId, imagePath: file.path, filename: file.filename, position: places.current.get(file.filename) }), `Couldn't add ${file.filename}.`);
      // Answers can come back out of order; keep the fullest one.
      if (next.pages.length >= latest) {
        latest = next.pages.length;
        onChange(next);
      }
    }, items);
    if (saved > 0) toast.success(`${plural(saved, "page")} added.`);
    if (missed > 0) toast.error(`${plural(missed, "page")} didn't upload. Try again below.`);
  };

  const heading = {
    DRAFT: pages.length === 0 ? "Let them check the album before it's printed" : "Ready to send",
    SENT: `${clientName} is checking the album`,
    CHANGES: waiting > 0 ? `${clientName} asked for ${plural(waiting, "change")}` : "All changes done",
    APPROVED: `${clientName} approved the album`,
  }[status];
  const body = {
    DRAFT: pages.length === 0 ? "Export each page or spread as a JPG and upload them here. They're put in order by file name." : `${clientName} can't see these pages until you send them.`,
    SENT: `Sent ${album?.sentAt ? formatDay(album.sentAt) : ""}. They can leave a note on any page, then approve it or ask for changes.`,
    CHANGES: waiting > 0 ? "Open a page to see their notes. Replace the page, mark the note as done, then send the album again." : "Send the album again when you're happy with it.",
    APPROVED: `Approved ${album?.answeredAt ? formatDay(album.answeredAt) : ""}. It's ready to print.`,
  }[status];

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-hairline bg-white p-5 md:flex md:items-start md:justify-between md:gap-10 md:p-6">
        <div className="min-w-0">
          <h2 className="break-words text-lg font-semibold text-trumi-ink">{heading}</h2>
          <p className="mt-1 max-w-2xl text-[15px] leading-6 text-ink-soft">{body}</p>
        </div>
        {pages.length > 0 && (
          <div className="mt-5 flex shrink-0 flex-wrap gap-2 md:mt-0">
            {editable ? (
              <StudioButton look="primary" disabled={busy || running || !shared} title={shared ? undefined : "Share the gallery first"} onClick={() => attempt(async () => {
                await change("POST", { projectId, action: "send" }, "Couldn't send the album.");
                toast.success(`${clientName} can check the album now.`);
              })}>
                <Send size={16} /> {album && album.version > 0 ? "Send again" : `Send to ${clientName}`}
              </StudioButton>
            ) : (
              <StudioButton disabled={busy} onClick={() => attempt(() => change("POST", { projectId, action: "reopen" }, "Couldn't reopen the album."))}>
                {status === "APPROVED" ? "Reopen album" : "Take it back"}
              </StudioButton>
            )}
          </div>
        )}
      </section>
      {editable && pages.length > 0 && !shared && <p className="text-[15px] text-ink-soft">Share the gallery first, then you can send the album.</p>}

      {editable && (
        <>
          <PhotoDropzone
            title={pages.length === 0 ? "Upload the album's pages" : "Add more pages"}
            compact={pages.length > 0}
            disabled={running}
            onFiles={(files) => {
              const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
              const { added, rejected } = add(sorted);
              rejected.forEach((message) => toast.error(message));
              const from = Math.max(-1, ...pages.map((page) => page.position)) + 1;
              added.forEach((item, index) => places.current.set(item.file.name, from + index));
              if (added.length > 0) void upload(added);
            }}
          />
          <UploadQueue queue={queue} onRemove={remove} />
          {failed.length > 0 && !running && (
            <StudioButton look="ink" onClick={() => upload(failed)}>
              Try {failed.length === 1 ? "that page" : "those pages"} again
            </StudioButton>
          )}
        </>
      )}

      {pages.length > 0 && (
        <ol className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-3 md:gap-x-5 xl:grid-cols-4">
          {pages.map((page, index) => {
            const left = openNotes([page]);
            return (
              <li key={page.id}>
                <button type="button" onClick={() => setOpenId(page.id)} aria-label={`Open page ${index + 1}`} className="group block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red focus-visible:ring-offset-4 focus-visible:ring-offset-paper">
                  <span className="flex aspect-[4/3] items-center justify-center rounded-md bg-stone p-2">
                    <img src={page.thumbUrl} alt="" loading="lazy" className="max-h-full max-w-full shadow-[0_6px_18px_rgba(35,31,32,0.18)]" />
                  </span>
                  <span className="mt-2 flex min-h-[28px] items-center justify-between gap-2 text-[15px] text-trumi-ink">
                    Page {index + 1}
                    {left > 0 ? (
                      <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-trumi-red px-2.5 text-[13px] font-semibold text-white">
                        <MessageCircle size={13} /> {left}
                        <span className="sr-only">notes to look at</span>
                      </span>
                    ) : page.notes.length > 0 ? (
                      <span className="inline-flex items-center gap-1 text-[13px] text-ink-soft">
                        <Check size={14} /> Done
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {open && (
        <PageDialog
          key={open.id}
          projectId={projectId}
          page={open}
          number={pages.indexOf(open) + 1}
          total={pages.length}
          clientName={clientName}
          editable={editable}
          busy={busy}
          attempt={attempt}
          change={change}
          onTick={tick}
          onMove={(by) =>
            attempt(async () => {
              const order = pages.map((page) => page.id);
              const from = order.indexOf(open.id);
              order.splice(from + by, 0, order.splice(from, 1)[0]);
              await change("PATCH", { projectId, order }, "Couldn't move the page.");
            })
          }
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

function PageDialog({
  projectId,
  page,
  number,
  total,
  clientName,
  editable,
  busy,
  attempt,
  change,
  onTick,
  onMove,
  onClose,
}: {
  projectId: string;
  page: AlbumPageItem;
  number: number;
  total: number;
  clientName: string;
  editable: boolean;
  busy: boolean;
  attempt: (action: () => Promise<void>) => Promise<void>;
  change: (method: string, body: unknown, failure: string) => Promise<void>;
  onTick: (noteId: string, done: boolean) => void;
  onMove: (by: -1 | 1) => void;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [draft, setDraft] = useState("");

  const replace = (file: File | undefined) => {
    if (!file) return;
    const problem = checkPhotoFile(file);
    if (problem) return void toast.error(problem);
    void attempt(async () => {
      try {
        setProgress(1);
        const { path, filename } = await uploadPhoto(file, { purpose: "project", projectId }, setProgress);
        await change("POST", { projectId, pageId: page.id, imagePath: path, filename }, "Couldn't replace the page.");
        toast.success(`Page ${number} replaced.`);
      } finally {
        setProgress(null);
      }
    });
  };
  const reply = (event: FormEvent) => {
    event.preventDefault();
    void attempt(async () => {
      await change("PATCH", { pageId: page.id, message: draft.trim() }, "Couldn't send your reply.");
      setDraft("");
    });
  };

  if (confirming) {
    return (
      <Confirm
        title={`Delete page ${number}?`}
        body="The page and its notes are removed for good."
        action="Delete page"
        busy={busy}
        onConfirm={() => attempt(async () => {
          await change("DELETE", { pageId: page.id }, "Couldn't delete the page.");
          onClose();
        })}
        onClose={() => setConfirming(false)}
      />
    );
  }
  return (
    <Modal title={`Page ${number} of ${total}`} onClose={onClose} wide>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex items-center justify-center rounded-lg bg-stone p-3">
          <img src={page.imageUrl} alt={`Page ${number}`} className="max-h-[62vh] w-auto max-w-full object-contain shadow-[0_10px_30px_rgba(35,31,32,0.2)]" />
        </div>
        <div className="space-y-6">
          {editable && (
            <div className="space-y-2">
              <input ref={fileRef} type="file" accept={ACCEPT_ATTRIBUTE} className="hidden" tabIndex={-1} aria-hidden="true" data-testid="page-input" onChange={(event) => { replace(event.target.files?.[0]); event.target.value = ""; }} />
              <StudioButton look="ink" className="w-full" disabled={busy} onClick={() => fileRef.current?.click()}>
                <RefreshCw size={16} /> {progress !== null ? `Uploading ${progress}%` : "Replace this page"}
              </StudioButton>
              <div className="flex gap-2">
                <StudioButton className="flex-1 px-3" disabled={busy || number === 1} onClick={() => onMove(-1)}>
                  <ArrowLeft size={16} /> Earlier
                </StudioButton>
                <StudioButton className="flex-1 px-3" disabled={busy || number === total} onClick={() => onMove(1)}>
                  Later <ArrowRight size={16} />
                </StudioButton>
              </div>
            </div>
          )}
          <div>
            <p className="text-sm font-semibold text-trumi-ink">Notes</p>
            {page.notes.length === 0 && <p className="mt-1 text-[15px] text-ink-soft">None on this page.</p>}
            <ul className="mt-2 space-y-3">
              {page.notes.map((note) => (
                <li key={note.id} className={cn(note.fromStudio ? "border-l-2 border-trumi-red pl-3.5" : "rounded-xl border border-hairline bg-white p-3.5")}>
                  <p className="text-[13px] text-ink-soft">{note.fromStudio ? "You" : clientName}</p>
                  <p className={cn("whitespace-pre-wrap break-words text-[15px] leading-6 text-trumi-ink", note.done && "line-through decoration-ink-soft/60")}>{note.message}</p>
                  {!note.fromStudio && (
                    <label className="mt-1 inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 text-[15px] text-trumi-ink">
                      <input type="checkbox" checked={note.done} disabled={busy} onChange={(event) => onTick(note.id, event.target.checked)} className="h-5 w-5 accent-[#231F20]" />
                      Done
                    </label>
                  )}
                </li>
              ))}
            </ul>
            {page.notes.length > 0 && (
              <form onSubmit={reply} className="mt-3 flex gap-2">
                <input aria-label={`Reply to ${clientName}`} placeholder="Reply" value={draft} maxLength={MAX_ALBUM_NOTE} onChange={(event) => setDraft(event.target.value)} className={cn(fieldClass, "h-11")} />
                <StudioButton type="submit" look="ink" disabled={busy || !draft.trim()}>
                  Reply
                </StudioButton>
              </form>
            )}
          </div>
          {editable && (
            <StudioButton look="danger" onClick={() => setConfirming(true)} disabled={busy}>
              <Trash2 size={16} /> Delete page
            </StudioButton>
          )}
        </div>
      </div>
    </Modal>
  );
}
