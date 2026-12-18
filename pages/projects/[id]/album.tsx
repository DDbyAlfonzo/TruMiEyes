import { GetServerSideProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { getServerSession } from "next-auth";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, MessageCircle, X } from "lucide-react";
import { toast } from "sonner";
import { authOptions } from "../../api/auth/[...nextauth]";
import { GalleryHeader } from "../../../components/gallery/GalleryHeader";
import { Confirm, StudioButton, fieldClass } from "../../../components/studio/ui";
import { MAX_ALBUM_NOTE, canAnswerAlbum, openNotes, type AlbumItem, type AlbumNote, type AlbumStatus } from "../../../lib/album";
import { albumInclude, toAlbumItem } from "../../../lib/albumServer";
import { readApiJson } from "../../../lib/clientApi";
import { prisma } from "../../../lib/prisma";
import { STUDIO_CONTACT_NAME } from "../../../lib/studio";
import { cn } from "../../../lib/utils";
import { canClientAccessProject } from "../../../lib/workflowRules";

type Props = { projectId: string; title: string; album: AlbumItem };

const send = (method: string, body: unknown) => fetch("/api/album", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const Studio = STUDIO_CONTACT_NAME.charAt(0).toUpperCase() + STUDIO_CONTACT_NAME.slice(1);

export default function AlbumPage({ projectId, title, album }: Props) {
  const [pages, setPages] = useState(album.pages);
  const [status, setStatus] = useState<AlbumStatus>(album.status);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<"approve" | "changes" | null>(null);
  const touchX = useRef<number | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const page = pages[index];
  const answering = canAnswerAlbum(status);
  const waiting = openNotes(pages);
  const go = (by: number) => setIndex((value) => Math.min(pages.length - 1, Math.max(0, value + by)));

  useEffect(() => setDraft(""), [index]);
  useEffect(() => {
    const strip = stripRef.current;
    const current = strip?.querySelector<HTMLElement>('[aria-current="true"]');
    if (strip && current) strip.scrollTo({ left: current.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + current.clientWidth / 2, behavior: "smooth" });
    for (const next of [pages[index + 1], pages[index - 1]]) if (next) new Image().src = next.imageUrl;
  }, [index, pages]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (confirming || (event.target as HTMLElement).closest?.("input,textarea")) return;
      if (event.key === "ArrowRight") go(1);
      if (event.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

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
  const setNotes = (pageId: string, change: (notes: AlbumNote[]) => AlbumNote[]) => setPages((prev) => prev.map((item) => (item.id === pageId ? { ...item, notes: change(item.notes) } : item)));

  const addNote = (event: FormEvent) => {
    event.preventDefault();
    void attempt(async () => {
      const note = await readApiJson<AlbumNote>(await send("POST", { pageId: page.id, message: draft.trim() }), "Couldn't save your note.");
      setNotes(page.id, (notes) => [...notes, note]);
      setDraft("");
    });
  };
  const answer = (action: "approve" | "changes") =>
    attempt(async () => {
      const saved = await readApiJson<{ status: AlbumStatus }>(await send("POST", { projectId, action }), "Couldn't send your answer.");
      setStatus(saved.status);
      setConfirming(null);
      toast.success(action === "approve" ? "Album approved." : `Your notes are with ${STUDIO_CONTACT_NAME}.`);
    });

  return (
    <div className="gallery-theme flex min-h-[100dvh] flex-col">
      <Head>
        <title>{`Album: ${title} | TruMiEyes`}</title>
        <meta name="theme-color" content="#FAFAF8" />
      </Head>
      <GalleryHeader />
      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 pb-32 pt-4 md:px-10 md:pt-6">
        <Link href={`/projects/${projectId}`} className="-ml-2 inline-flex h-11 items-center gap-2 rounded-full px-2 text-[15px] text-trumi-ink hover:text-trumi-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40">
          <ArrowLeft size={17} /> {title}
        </Link>
        <h1 className="mt-1 font-display text-4xl font-extralight leading-tight text-trumi-ink md:text-5xl">Your album</h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-7 text-ink-soft">
          {status === "SENT" && "Look through each page. Leave a note where you'd like something changed, or approve it when you're happy."}
          {status === "CHANGES" && `${Studio} is working on it. You'll hear when the new version is ready.`}
          {status === "APPROVED" && "You approved this album, so it's ready to be printed."}
        </p>

        {status !== "CHANGES" && page && (
          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
            <section aria-label={`Page ${index + 1} of ${pages.length}`} className="min-w-0">
              <div
                className="relative flex items-center justify-center rounded-xl bg-stone p-3 md:p-8"
                onTouchStart={(event) => (touchX.current = event.touches[0]?.clientX ?? null)}
                onTouchEnd={(event) => {
                  if (touchX.current === null) return;
                  const moved = event.changedTouches[0].clientX - touchX.current;
                  touchX.current = null;
                  if (Math.abs(moved) > 45) go(moved > 0 ? -1 : 1);
                }}
              >
                <img key={page.imageUrl} src={page.imageUrl} alt={`Album page ${index + 1}`} className="max-h-[62vh] w-auto max-w-full object-contain shadow-[0_14px_40px_rgba(35,31,32,0.24)] animate-tile-in" />
              </div>
              <div className="mt-3 flex items-center justify-between">
                <StudioButton look="quiet" className="w-11 px-0" onClick={() => go(-1)} disabled={index === 0} aria-label="Previous page">
                  <ChevronLeft size={20} />
                </StudioButton>
                <p className="text-[15px] tabular-nums text-trumi-ink" aria-live="polite">
                  Page {index + 1} of {pages.length}
                </p>
                <StudioButton look="quiet" className="w-11 px-0" onClick={() => go(1)} disabled={index === pages.length - 1} aria-label="Next page">
                  <ChevronRight size={20} />
                </StudioButton>
              </div>
              {pages.length > 1 && (
                <div ref={stripRef} className="mt-2 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none]">
                  {pages.map((item, position) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setIndex(position)}
                      aria-label={`Go to page ${position + 1}${openNotes([item]) ? ", has a note" : ""}`}
                      aria-current={position === index}
                      className={cn("relative flex h-16 w-20 shrink-0 items-center justify-center rounded bg-stone p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red", position === index && "ring-2 ring-trumi-ink")}
                    >
                      <img src={item.thumbUrl} alt="" loading="lazy" className="max-h-full max-w-full" />
                      {openNotes([item]) > 0 && <span className="absolute right-1 top-1 h-3 w-3 rounded-full border-2 border-white bg-trumi-red" />}
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section aria-label={`Notes on page ${index + 1}`}>
              <h2 className="text-base font-semibold text-trumi-ink">Notes on page {index + 1}</h2>
              {page.notes.length === 0 && <p className="mt-1.5 text-[15px] leading-6 text-ink-soft">{answering ? "None. Add one if you'd like something changed here." : "None."}</p>}
              <ul className="mt-3 space-y-3">
                {page.notes.map((note) => (
                  <li key={note.id} className={cn("flex items-start gap-2", note.fromStudio ? "border-l-2 border-trumi-red pl-3.5" : "rounded-xl border border-hairline bg-white py-3 pl-3.5 pr-1")}>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] text-ink-soft">
                        {note.fromStudio ? Studio : "You"}
                        {note.done && (
                          <span className="ml-2 inline-flex items-center gap-1 text-[#216B43]">
                            <Check size={13} strokeWidth={3} /> Changed
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-6 text-trumi-ink">{note.message}</p>
                    </div>
                    {answering && !note.fromStudio && !note.done && (!album.sentAt || note.createdAt > album.sentAt) && (
                      <button
                        type="button"
                        disabled={busy}
                        aria-label="Remove this note"
                        onClick={() =>
                          attempt(async () => {
                            await readApiJson(await send("DELETE", { noteId: note.id }), "Couldn't remove your note.");
                            setNotes(page.id, (notes) => notes.filter((item) => item.id !== note.id));
                          })
                        }
                        className="-mt-1.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:text-trumi-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {answering && (
                <form onSubmit={addNote} className="mt-4 space-y-2">
                  <label htmlFor="album-note" className="sr-only">
                    Note on page {index + 1}
                  </label>
                  <textarea id="album-note" rows={3} value={draft} maxLength={MAX_ALBUM_NOTE} onChange={(event) => setDraft(event.target.value)} placeholder="e.g. Swap the top photo for the one with Gran" className={cn(fieldClass, "resize-none py-3 text-[16px] leading-6")} />
                  <StudioButton type="submit" look="ink" disabled={busy || !draft.trim()}>
                    Add note
                  </StudioButton>
                </form>
              )}
            </section>
          </div>
        )}
      </main>

      {answering && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-paper/95 pb-safe backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1360px] items-center justify-end gap-2 px-4 py-3 md:px-10">
            {waiting > 0 ? (
              <>
                <p className="mr-auto hidden text-[15px] text-ink-soft sm:block">
                  {waiting} {waiting === 1 ? "note" : "notes"} not sent yet
                </p>
                <StudioButton className="flex-1 px-3 sm:flex-none sm:px-5" onClick={() => setConfirming("approve")}>
                  Approve anyway
                </StudioButton>
                <StudioButton look="primary" className="flex-1 px-3 sm:flex-none sm:px-5" onClick={() => setConfirming("changes")}>
                  <MessageCircle size={16} /> Send {waiting} {waiting === 1 ? "note" : "notes"}
                </StudioButton>
              </>
            ) : (
              <StudioButton look="primary" className="w-full sm:w-auto" onClick={() => setConfirming("approve")}>
                <Check size={16} /> Approve album
              </StudioButton>
            )}
          </div>
        </div>
      )}

      {confirming === "approve" && (
        <Confirm
          title="Approve this album?"
          body={`${waiting > 0 ? "Your notes won't be acted on. " : ""}${Studio} will treat it as final and can send it to print.`}
          action="Approve album"
          busy={busy}
          onConfirm={() => answer("approve")}
          onClose={() => setConfirming(null)}
        />
      )}
      {confirming === "changes" && (
        <Confirm
          title="Ask for these changes?"
          body={`${Studio} gets your ${waiting === 1 ? "note" : `${waiting} notes`} and sends you a new version to check.`}
          action="Send notes"
          busy={busy}
          onConfirm={() => answer("changes")}
          onClose={() => setConfirming(null)}
        />
      )}
    </div>
  );
}

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions);
  if (!session || session.user?.role !== "CLIENT") return { redirect: { destination: "/login", permanent: false } };
  const userId = session.user.id;
  const projectId = context.params?.id as string;
  const project = await prisma.clientProject.findUnique({
    where: { id: projectId },
    select: { title: true, clientId: true, status: true, closesAt: true, album: { include: albumInclude } },
  });
  if (!project || !canClientAccessProject({ sessionUserId: userId, sessionGalleryId: session.user.galleryId, projectId, projectClientId: project.clientId, projectStatus: project.status, closesAt: project.closesAt })) return { notFound: true };
  // Not sent yet, so there's nothing for the client to see.
  if (!project.album || project.album.version === 0) return { redirect: { destination: `/projects/${projectId}`, permanent: false } };
  const album = await toAlbumItem(project.album, userId);
  return {
    props: {
      projectId,
      title: project.title,
      // While the studio is changing pages, the half-finished ones stay private.
      album: album.status === "CHANGES" ? { ...album, pages: [] } : album,
    },
  };
};
