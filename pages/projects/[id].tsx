import { GetServerSideProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { getServerSession } from "next-auth";
import { ArrowDown, ArrowRight, BookOpen, CalendarClock, Download } from "lucide-react";
import { toast } from "sonner";
import { authOptions } from "../api/auth/[...nextauth]";
import { prisma } from "../../lib/prisma";
import { readApiJson } from "../../lib/clientApi";
import { REMOVAL_DAYS } from "../../lib/removal";
import { getRemovalState } from "../../lib/removalServer";
import { formatShootDate } from "../../lib/shoots";
import { getDisplayUrl, getThumbnailUrl } from "../../lib/storage";
import type { ZipFile } from "../../lib/zip";
import { canClientAccessProject, canClientAsk, canClientPick, isGalleryClosed, isSelectionLocked } from "../../lib/workflowRules";
import type { LabelColor } from "../../lib/labels";
import { bookletCapacity, parseSlots } from "../../lib/booklets";
import type { ClientUploadItem } from "../../lib/clientUploads";
import { toClientUploadItem } from "../../lib/clientUploadServer";
import { recordActivity } from "../../lib/activity";
import type { AlbumStatus } from "../../lib/album";
import type { CollectionItem } from "../../lib/collections";
import { coverPhoto, coverSelect, type CoverLook } from "../../lib/cover";
import { daysUntil, formatDay, inDays } from "../../lib/dueDate";
import { limitReachedMessage } from "../../lib/photoLimit";
import { pickRulesText } from "../../lib/pickRules";
import { groupBySection, type SectionInfo } from "../../lib/sections";
import { BOOKLETS_ENABLED, LABELS_ENABLED } from "../../lib/features";
import { STUDIO_CONTACT_NAME } from "../../lib/studio";
import { GalleryCover } from "../../components/GalleryCover";
import { CollectionPicker } from "../../components/gallery/CollectionPicker";
import { CollectionsView } from "../../components/gallery/CollectionsView";
import { DownloadPicker } from "../../components/gallery/DownloadPicker";
import { DownloadSheet } from "../../components/gallery/DownloadSheet";
import { GalleryHeader } from "../../components/gallery/GalleryHeader";
import { GalleryToolbar, MobileSelectionBar } from "../../components/gallery/GalleryToolbar";
import { PhotoTile } from "../../components/gallery/PhotoTile";
import { ProofingLightbox } from "../../components/gallery/ProofingLightbox";
import { ReviewSheet } from "../../components/gallery/ReviewSheet";
import { PhotoColumns } from "../../components/PhotoColumns";
import { SentPhotoTile } from "../../components/gallery/SentPhotoTile";
import { SendPhotosSheet } from "../../components/gallery/SendPhotosSheet";
import { cn } from "../../lib/utils";
import type {
  GalleryComment,
  GalleryFilter,
  GalleryLayout,
  GalleryPhoto,
  PhotoState,
} from "../../components/gallery/types";

type Props = {
  project: {
    id: string;
    title: string;
    description: string | null;
    status: string;
    requestMessage: string | null;
    /** "12 December 2026, Cape Town", or the month it was made. */
    when: string;
    photoMinimum: number | null;
    photoLimit: number | null;
    /** Last day to send a selection, and how many days away it is. */
    due: { day: string; days: number } | null;
    shareUrl: string | null;
  };
  cover: CoverLook & { url: string | null };
  /** Null until the studio sends the album. */
  albumStatus: AlbumStatus | null;
  /** Set in the last two weeks before the gallery closes. */
  closing: { day: string; days: number } | null;
  /** Once delivered: the last day the photos are here, if that's set, and whether it will be. */
  removal: { day: string | null; automatic: boolean } | null;
  collections: CollectionItem[];
  sections: SectionInfo[];
  layouts: GalleryLayout[];
  photos: (GalleryPhoto & { comments: GalleryComment[]; label: LabelColor | null })[];
  favouriteIds: string[];
  selection: {
    selectedLayoutId: string | null;
    notes: string | null;
    approvalStatus: string;
  } | null;
  uploads: ClientUploadItem[];
  initialFilter: GalleryFilter;
};

type ProjectStatus = "DRAFT" | "SHARED" | "IN_REVIEW" | "APPROVED" | "COMPLETED";
type ApprovalStatus = "PENDING" | "SUBMITTED" | "APPROVED";

const CLOSING_NOTICE_DAYS = 14;

const jsonPost = (url: string, body: unknown, method = "POST") =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function ClientGalleryPage({ project, cover, albumStatus, closing, removal: initialRemoval, collections: initialCollections, sections, layouts, photos, favouriteIds, selection, uploads: initialUploads, initialFilter }: Props) {
  const [approvalStatus, setApprovalStatus] = useState(selection?.approvalStatus || "PENDING");
  const [states, setStates] = useState<Record<string, PhotoState>>(() => {
    const favourites = new Set(favouriteIds);
    return Object.fromEntries(
      photos.map((photo) => [photo.id, { favourite: favourites.has(photo.id), label: photo.label, comments: photo.comments }]),
    );
  });
  const [filter, setFilter] = useState<GalleryFilter>(initialFilter);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [layoutId, setLayoutId] = useState(selection?.selectedLayoutId || (layouts.length === 1 ? layouts[0].id : ""));
  const [notes, setNotes] = useState(selection?.notes || "");
  const [submitting, setSubmitting] = useState(false);
  const [uploads, setUploads] = useState(initialUploads);
  const [sendOpen, setSendOpen] = useState(false);
  const justSent = useRef(false);
  const [zipping, setZipping] = useState(false);
  const [removal, setRemoval] = useState(initialRemoval);
  const [toSave, setToSave] = useState<{ title: string; files: ZipFile[] } | null>(null);
  // Choosing photos to download: null when not choosing.
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const [collections, setCollections] = useState(initialCollections);
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const locked = isSelectionLocked(approvalStatus as ApprovalStatus, project.status as ProjectStatus);
  /** Hearts only while the gallery is shared (or reopened for changes). */
  const picking = canClientPick(project.status as ProjectStatus);
  /** Delivered galleries are for saving photos: no comments, sent photos or selection. */
  const delivered = !canClientAsk(project.status as ProjectStatus);
  const submitted = approvalStatus !== "PENDING";

  const visible = useMemo(() => {
    if (filter === "collections") {
      const inside = new Set(collections.find((collection) => collection.id === collectionId)?.photoIds);
      return photos.filter((photo) => inside.has(photo.id));
    }
    return photos.filter((photo) => {
        const state = states[photo.id];
        if (filter === "favourites") return state.favourite;
        if (filter === "labelled") return Boolean(state.label);
        if (filter === "comments") return state.comments.length > 0;
        return true;
      });
  }, [collectionId, collections, filter, photos, states]);

  const counts = useMemo(() => {
    const values = Object.values(states);
    return {
      all: photos.length,
      sent: uploads.length,
      collections: collections.length,
      favourites: values.filter((s) => s.favourite).length,
      labelled: values.filter((s) => s.label).length,
      comments: values.filter((s) => s.comments.length > 0).length,
    };
  }, [collections.length, photos.length, states, uploads.length]);

  const favourites = useMemo(() => photos.filter((photo) => states[photo.id]?.favourite), [photos, states]);
  const activeLayout = layouts.find((layout) => layout.id === layoutId) || (layouts.length === 1 ? layouts[0] : undefined);
  const limit = project.photoLimit;
  const target = limit ?? activeLayout?.capacity ?? project.photoMinimum;
  /** Only a lowest number is set, so going past it is fine. */
  const atLeast = target !== null && limit === null && !activeLayout;
  const groups = useMemo(() => (filter === "all" && sections.length > 0 ? groupBySection(visible, sections) : null), [filter, sections, visible]);
  const rules = pickRulesText(project);

  const patch = (photoId: string, update: Partial<PhotoState>) =>
    setStates((prev) => ({ ...prev, [photoId]: { ...prev[photoId], ...update } }));

  const toggleFavourite = useCallback(
    async (photoId: string) => {
      if (locked) return;
      const was = states[photoId]?.favourite;
      if (!was && limit !== null && counts.favourites >= limit) {
        toast(limitReachedMessage(limit), { id: "photo-limit" });
        return;
      }
      patch(photoId, { favourite: !was });
      try {
        await readApiJson(await jsonPost("/api/favorites", { photoId }, was ? "DELETE" : "POST"), "Couldn't save that favourite.");
      } catch (error) {
        patch(photoId, { favourite: was });
        toast.error(error instanceof Error ? error.message : "Couldn't save that favourite.");
      }
    },
    [counts.favourites, limit, locked, states],
  );

  const setLabel = async (photoId: string, color: LabelColor | null) => {
    if (locked) return;
    const previous = states[photoId]?.label ?? null;
    patch(photoId, { label: color });
    try {
      await readApiJson(await jsonPost("/api/labels", { photoId, color }), "Couldn't save that label.");
    } catch (error) {
      patch(photoId, { label: previous });
      toast.error(error instanceof Error ? error.message : "Couldn't save that label.");
    }
  };

  const addComment = async (photoId: string, message: string) => {
    try {
      const saved = await readApiJson<GalleryComment & { createdAt: string }>(
        await jsonPost("/api/comments", { photoId, message }),
        "Couldn't save your note.",
      );
      setStates((prev) => ({
        ...prev,
        [photoId]: {
          ...prev[photoId],
          comments: [...prev[photoId].comments, { id: saved.id, message: saved.message, createdAt: String(saved.createdAt) }],
        },
      }));
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save your note.");
      return false;
    }
  };

  const noteShared = () =>
    void fetch("/api/activity", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: project.id, shared: true }) }).catch(() => undefined);

  const submitSelection = async () => {
    if (locked) return;
    setSubmitting(true);
    try {
      await readApiJson(
        await jsonPost("/api/selections", {
          projectId: project.id,
          selectedLayoutId: activeLayout?.id || null,
          notes,
          selectedImageIds: favourites.map((photo) => photo.id),
        }),
        "Couldn't send your selection.",
      );
      setApprovalStatus("SUBMITTED");
      toast.success(`Sent to ${STUDIO_CONTACT_NAME}. You'll hear back soon.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't send your selection.");
    } finally {
      setSubmitting(false);
    }
  };

  const changeCollection = (id: string, change: Partial<CollectionItem>) => setCollections((prev) => prev.map((item) => (item.id === id ? { ...item, ...change } : item)));
  const complain = (error: unknown, fallback: string) => void toast.error(error instanceof Error ? error.message : fallback);

  const createCollection = async (title: string, photoIds: string[] = []) => {
    try {
      const made = await readApiJson<CollectionItem>(await jsonPost("/api/collections", { projectId: project.id, title, photoIds }), "Couldn't make the collection.");
      setCollections((prev) => [...prev, made]);
      return made;
    } catch (error) {
      complain(error, "Couldn't make the collection.");
      return null;
    }
  };
  const renameCollection = async ({ id }: CollectionItem, title: string) => {
    try {
      await readApiJson(await jsonPost("/api/collections", { id, title }, "PATCH"), "Couldn't rename the collection.");
      changeCollection(id, { title });
      return true;
    } catch (error) {
      complain(error, "Couldn't rename the collection.");
      return false;
    }
  };
  const toggleInCollection = async ({ id }: CollectionItem, photoId: string, add: boolean) => {
    const apply = (inside: boolean) =>
      setCollections((prev) => prev.map((item) => (item.id === id ? { ...item, photoIds: inside ? [...item.photoIds.filter((other) => other !== photoId), photoId] : item.photoIds.filter((other) => other !== photoId) } : item)));
    apply(add);
    try {
      await readApiJson(await jsonPost("/api/collections", { id, photoIds: [photoId], add }, "PATCH"), "Couldn't change the collection.");
    } catch (error) {
      apply(!add);
      complain(error, "Couldn't change the collection.");
    }
  };
  const shareCollection = async ({ id }: CollectionItem, shared: boolean) => {
    try {
      const { shareUrl } = await readApiJson<{ shareUrl: string | null }>(await jsonPost("/api/collections", { id, shared }, "PATCH"), "Couldn't change sharing.");
      changeCollection(id, { shareUrl });
      if (!shared) toast.success("The link no longer works.");
      return shareUrl;
    } catch (error) {
      complain(error, "Couldn't change sharing.");
      return null;
    }
  };
  const deleteCollection = async ({ id }: CollectionItem) => {
    try {
      await readApiJson(await jsonPost("/api/collections", { id }, "DELETE"), "Couldn't delete the collection.");
      setCollections((prev) => prev.filter((item) => item.id !== id));
      return true;
    } catch (error) {
      complain(error, "Couldn't delete the collection.");
      return false;
    }
  };

  const downloadZip = async (collection?: CollectionItem, photoIds?: string[]) => {
    setZipping(true);
    try {
      const answer = await readApiJson<{ url: string } | { title: string; files: ZipFile[] }>(
        await jsonPost("/api/downloads", { projectId: project.id, collectionId: collection?.id, photoIds }),
        "Couldn't prepare your download.",
      );
      if (photoIds) setChosen(null);
      if ("files" in answer) {
        setToSave(answer);
        return;
      }
      toast.success("Your photos are being zipped. The download starts in a moment.");
      window.location.assign(answer.url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't prepare your download.");
    } finally {
      setZipping(false);
    }
  };

  /** After sending, land on the photos just sent, so it's clear where they went. */
  const closeSend = () => {
    setSendOpen(false);
    if (!justSent.current) return;
    justSent.current = false;
    setFilter("sent");
    requestAnimationFrame(() => document.getElementById("photos")?.scrollIntoView({ block: "start" }));
  };

  const openPhoto = (photoId: string) => setLightboxIndex(visible.findIndex((photo) => photo.id === photoId));

  // The photos in view that can be downloaded, in gallery order.
  const pickable = useMemo(() => visible.filter((photo) => photo.downloadable), [visible]);
  const allChosen = chosen !== null && pickable.length > 0 && pickable.every((photo) => chosen.has(photo.id));
  const startChoosing = () => {
    if (filter === "sent") setFilter("all");
    setChosen(new Set());
    // From the top of the page, bring the photos into view so there's something to tap.
    const photosTop = document.getElementById("photos")?.getBoundingClientRect().top ?? 0;
    if (photosTop > window.innerHeight * 0.5) requestAnimationFrame(() => document.getElementById("photos")?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  const stopChoosing = useCallback(() => setChosen(null), []);
  const toggleChosen = useCallback(
    (photoId: string) =>
      setChosen((prev) => {
        if (!prev) return prev;
        const next = new Set(prev);
        if (!next.delete(photoId)) next.add(photoId);
        return next;
      }),
    [],
  );
  const downloadChosen = () => {
    if (!chosen) return;
    // Nothing chosen downloads everything in view; on "All photos" that's the whole gallery.
    if (chosen.size === 0 && filter === "all") {
      setChosen(null);
      return void downloadZip();
    }
    const ids = chosen.size > 0 ? photos.filter((photo) => photo.downloadable && chosen.has(photo.id)).map((photo) => photo.id) : pickable.map((photo) => photo.id);
    void downloadZip(undefined, ids);
  };

  const renderTile = (photo: GalleryPhoto, index: number) => (
    <PhotoTile
      key={photo.id}
      photo={photo}
      state={states[photo.id]}
      index={index}
      locked={locked}
      canPick={picking}
      onOpen={() => openPhoto(photo.id)}
      onToggleFavourite={() => toggleFavourite(photo.id)}
      selecting={chosen !== null}
      selected={chosen?.has(photo.id)}
      onSelect={() => toggleChosen(photo.id)}
    />
  );

  return (
    <div className="gallery-theme min-h-screen">
      <Head>
        <title>{`${project.title} | TruMiEyes`}</title>
        <meta name="theme-color" content="#FAFAF8" />
      </Head>

      <GalleryHeader
        shareUrl={project.shareUrl}
        shareTitle={project.title}
        onShared={() => noteShared()}
        onSendPhotos={delivered ? undefined : () => setSendOpen(true)}
        onDownloadAll={photos.some((photo) => photo.downloadable) ? (chosen ? stopChoosing : startChoosing) : undefined}
        choosing={chosen !== null}
        downloading={zipping}
      />

      <GalleryCover
        look={cover}
        photoUrl={cover.url}
        title={project.title}
        message={project.description}
        meta={`${photos.length} ${photos.length === 1 ? "photo" : "photos"} · ${project.when}`}
      >
        <a
          href="#photos"
          className={cn(
            "inline-flex h-12 items-center gap-2.5 rounded-full px-6 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
            cover.style === "SPLIT" ? "bg-trumi-ink text-white hover:bg-black focus-visible:ring-trumi-ink" : "bg-white text-trumi-ink hover:bg-paper focus-visible:ring-white focus-visible:ring-offset-trumi-ink",
          )}
        >
          View photos <ArrowDown size={16} />
        </a>
      </GalleryCover>

      {/* The toolbar sticks, so links to the photos aim at the spot just above it. */}
      <div id="photos" className="scroll-mt-16" />
      <GalleryToolbar
        filter={filter}
        counts={counts}
        favouriteCount={counts.favourites}
        target={target}
        atLeast={atLeast}
        bookletName={activeLayout?.name}
        locked={locked}
        canPick={picking}
        sections={groups?.length && groups.length > 1 ? groups.map((group) => ({ id: group.id ?? "rest", title: group.title ?? "" })) : undefined}
        onFilterChange={setFilter}
        onReview={() => setReviewOpen(true)}
      />

      <main className={cn("mx-auto max-w-[1360px] px-2 pt-6 md:px-10 md:pb-20 md:pt-8", picking ? "pb-32" : "pb-20")}>
        {albumStatus && filter === "all" && (
          <Link
            href={`/projects/${project.id}/album`}
            className={cn(
              "mx-2 mb-6 flex items-center gap-3.5 rounded-xl p-4 text-[15px] leading-6 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red focus-visible:ring-offset-2 focus-visible:ring-offset-paper md:mx-0 md:p-5",
              albumStatus === "SENT" ? "bg-trumi-ink text-white hover:bg-black" : "bg-white text-trumi-ink shadow-[0_0_0_1px_#E7E5E0] hover:shadow-[0_0_0_1px_#231F20]",
            )}
          >
            <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", albumStatus === "SENT" ? "bg-trumi-red" : "bg-stone")}>
              <BookOpen size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{albumStatus === "SENT" ? "Your album is ready to check" : albumStatus === "CHANGES" ? "Your album is being changed" : "You approved your album"}</span>
              <span className={cn("block", albumStatus === "SENT" ? "text-white/80" : "text-ink-soft")}>
                {albumStatus === "SENT" ? "Look through the pages, then approve it or ask for changes." : albumStatus === "CHANGES" ? "You'll hear when the new version is ready." : "Open it any time to look through the pages."}
              </span>
            </span>
            <ArrowRight size={18} className="shrink-0" />
          </Link>
        )}
        {removal && filter === "all" && photos.some((photo) => photo.downloadable) && (
          <div className="mx-2 mb-6 rounded-xl bg-white p-4 text-[15px] leading-6 shadow-[0_0_0_1px_#E7E5E0] md:mx-0 md:flex md:items-center md:justify-between md:gap-8 md:p-5">
            <div className="min-w-0">
              <p className="font-semibold text-trumi-ink">{removal.day ? `Your photos are here until ${removal.day}` : "Your finished photos are ready"}</p>
              <p className="text-ink-soft">
                {removal.day
                  ? "After that they're removed for good. Check that you've saved them all and that they open."
                  : `Save them to keep them.${removal.automatic ? ` Once you've saved them all, they stay here for another ${REMOVAL_DAYS} days.` : ""}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => downloadZip()}
              disabled={zipping}
              className="mt-4 inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-full bg-trumi-red px-5 text-sm font-semibold text-white transition hover:bg-trumi-red-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red focus-visible:ring-offset-2 disabled:opacity-60 md:mt-0 md:w-auto"
            >
              <Download size={16} /> {zipping ? "Preparing…" : "Download all"}
            </button>
          </div>
        )}
        {closing && filter === "all" && (
          <div className="mx-2 mb-6 rounded-xl bg-white p-4 text-[15px] leading-6 shadow-[0_0_0_1px_#E7E5E0] md:mx-0 md:p-5">
            <p className="font-semibold text-trumi-ink">
              This gallery closes {closing.days === 0 ? "after today" : `after ${closing.day}`}
            </p>
            <p className="text-ink-soft">Save the photos you want to keep before then.</p>
          </div>
        )}
        {project.status === "IN_REVIEW" && (
          <div className="mx-2 mb-6 rounded-xl bg-white p-4 text-sm leading-6 shadow-[0_0_0_1px_#E7E5E0] md:mx-0">
            <p className="font-semibold text-trumi-ink">{STUDIO_CONTACT_NAME === "the studio" ? "The studio" : STUDIO_CONTACT_NAME} asked for a few changes</p>
            <p className="text-ink-soft">{project.requestMessage || "Update your favourites and send them again."}</p>
          </div>
        )}
        {!locked && filter !== "collections" && filter !== "sent" && photos.length > 0 && (rules || project.due) && (
          <div className="mx-2 mb-6 flex items-start gap-3.5 rounded-xl bg-white p-4 text-[15px] leading-6 shadow-[0_0_0_1px_#E7E5E0] md:mx-0 md:items-center md:p-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-stone text-trumi-ink">
              <CalendarClock size={18} />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-trumi-ink">
                {!project.due
                  ? `${rules} for ${STUDIO_CONTACT_NAME}`
                  : project.due.days < 0
                    ? "There's still time to choose your photos"
                    : `${rules || "Choose your photos"} by ${project.due.day}`}
              </p>
              <p className="text-ink-soft">
                {project.due && project.due.days < 0
                  ? `The date was ${project.due.day}, but you can still send them.`
                  : `${project.due ? `That's ${inDays(project.due.days)}. ` : ""}Tap the heart on each one you love, then send your selection.`}
              </p>
            </div>
          </div>
        )}
        {locked && !delivered && (
          <div className="mx-2 mb-6 rounded-xl bg-white p-4 text-sm leading-6 shadow-[0_0_0_1px_#E7E5E0] md:mx-0">
            <p className="font-semibold text-trumi-ink">Your selection is with {STUDIO_CONTACT_NAME}</p>
            <p className="text-ink-soft">You can still browse, download, leave notes and send your own photos.</p>
          </div>
        )}

        {filter === "collections" ? (
          <CollectionsView
            collections={collections}
            photos={photos}
            openId={collectionId}
            zipping={zipping}
            onOpen={setCollectionId}
            onCreate={createCollection}
            onRename={renameCollection}
            onToggle={toggleInCollection}
            onShare={shareCollection}
            onDownload={downloadZip}
            onDelete={deleteCollection}
          >
            <PhotoColumns items={visible} render={renderTile} />
          </CollectionsView>
        ) : filter === "sent" ? (
          uploads.length === 0 ? (
            <EmptyMessage title="Nothing sent yet" body="Photos you send to the studio will show up here." />
          ) : (
            <PhotoColumns items={uploads} render={(upload) => <SentPhotoTile key={upload.id} upload={upload} />} />
          )
        ) : photos.length === 0 ? (
          <EmptyMessage title="Your photos are on their way" body="This gallery will fill up as soon as your edits are ready." />
        ) : visible.length === 0 ? (
          <EmptyMessage title="Nothing here yet" body={picking ? `${LABELS_ENABLED ? "Heart, label or comment on" : "Heart or comment on"} a photo and it will show up in this view.` : "Photos you hearted or commented on show up in this view."} />
        ) : (
          (groups ?? [{ id: null, title: null, photos: visible }]).map((group) => (
            <section key={group.id ?? "rest"} id={`section-${group.id ?? "rest"}`} aria-label={group.title ?? "Photos"} className="scroll-mt-44 [&+&]:mt-12 md:[&+&]:mt-20">
              {group.title && (
                <h2 className="mx-2 mb-4 break-words font-display text-3xl font-light leading-tight text-trumi-ink md:mx-0 md:mb-6 md:text-5xl md:font-extralight">{group.title}</h2>
              )}
              <PhotoColumns
                items={group.photos}
                render={renderTile}
              />
            </section>
          ))
        )}
      </main>

      <footer className="border-t border-hairline py-10 text-center">
        <img src="/brand/logo.svg" alt="TruMiEyes" className="mx-auto h-10 w-auto" />
        <Link href="/privacy" className="mt-4 inline-flex h-11 items-center px-3 text-sm text-ink-soft underline underline-offset-4 hover:text-trumi-ink">
          Privacy
        </Link>
      </footer>

      {chosen ? (
        <DownloadPicker
          chosen={chosen.size}
          available={pickable.length}
          allChosen={allChosen}
          busy={zipping}
          onToggleAll={() => setChosen(allChosen ? new Set() : new Set(pickable.map((photo) => photo.id)))}
          onDownload={downloadChosen}
          onClose={stopChoosing}
        />
      ) : picking && (
      <MobileSelectionBar
        favouriteCount={counts.favourites}
        target={target}
        atLeast={atLeast}
        bookletName={activeLayout?.name}
        locked={locked}
        onReview={() => setReviewOpen(true)}
      />
      )}

      {lightboxIndex !== null && lightboxIndex >= 0 && visible.length > 0 && (
        <ProofingLightbox
          photos={visible}
          states={states}
          index={Math.min(lightboxIndex, visible.length - 1)}
          locked={locked}
          canPick={picking}
          canComment={!delivered}
          studioName={STUDIO_CONTACT_NAME}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onToggleFavourite={toggleFavourite}
          onSetLabel={setLabel}
          onAddComment={addComment}
          onAddToCollection={setAddingId}
        />
      )}

      {addingId && (
        <CollectionPicker
          collections={collections}
          photoId={addingId}
          onToggle={(collection, add) => toggleInCollection(collection, addingId, add)}
          onCreate={async (title) => Boolean(await createCollection(title, [addingId]))}
          onClose={() => setAddingId(null)}
        />
      )}

      {reviewOpen && picking && (
        <ReviewSheet
          layouts={layouts}
          selectedLayoutId={activeLayout?.id || ""}
          favourites={favourites}
          notes={notes}
          locked={locked}
          submitting={submitting}
          submitted={submitted}
          target={target}
          atLeast={atLeast}
          rules={project}
          studioName={STUDIO_CONTACT_NAME}
          onSelectLayout={setLayoutId}
          onNotesChange={setNotes}
          onSubmit={submitSelection}
          onClose={() => setReviewOpen(false)}
        />
      )}

      {toSave && (
        <DownloadSheet
          title={toSave.title}
          files={toSave.files}
          onSaved={(photoIds) =>
            void jsonPost("/api/downloads", { projectId: project.id, photoIds }, "PUT")
              .then((response) => readApiJson<{ day: string | null }>(response, "Couldn't note the saved photos."))
              // Shows the date they're kept until, if that was the last of them.
              .then(({ day }) => setRemoval((prev) => prev && { ...prev, day }))
              .catch(() => undefined)
          }
          onClose={() => setToSave(null)}
        />
      )}

      {sendOpen && !delivered && (
        <SendPhotosSheet
          projectId={project.id}
          studioName={STUDIO_CONTACT_NAME}
          uploads={uploads}
          onSent={(upload) => {
            justSent.current = true;
            setUploads((prev) => [upload, ...prev]);
          }}
          onRemoved={(id) => setUploads((prev) => prev.filter((upload) => upload.id !== id))}
          onClose={closeSend}
        />
      )}
    </div>
  );
}

function EmptyMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-2 rounded-xl border border-dashed border-hairline px-6 py-20 text-center md:mx-0">
      <p className="font-display text-2xl font-light text-trumi-ink">{title}</p>
      <p className="mt-2 text-sm text-ink-soft">{body}</p>
    </div>
  );
}

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions);
  if (!session || session.user?.role !== "CLIENT") {
    return { redirect: { destination: "/login", permanent: false } };
  }

  const userId = session.user.id;
  const projectId = context.params?.id as string;
  const project = await prisma.clientProject.findUnique({
    where: { id: projectId },
    include: {
      layouts: { include: { layout: { include: { pages: { orderBy: { index: "asc" } } } } } },
      images: {
        where: { status: { in: ["CLIENT_REVIEW", "APPROVED"] } },
        include: {
          // Theirs and the studio's replies.
          comments: { orderBy: { createdAt: "asc" } },
          labels: { where: { userId } },
        },
        orderBy: { uploadedAt: "asc" },
      },
      sections: { orderBy: { position: "asc" }, select: { id: true, title: true } },
      coverImage: coverSelect.coverImage,
      album: { select: { status: true, version: true } },
      collections: { where: { userId }, orderBy: { createdAt: "asc" }, include: { photos: { orderBy: { addedAt: "asc" }, select: { photoId: true } } } },
    },
  });
  // Their galleries page says which ones have closed.
  if (project && project.clientId === userId && project.status !== "DRAFT" && isGalleryClosed(project.closesAt)) {
    return { redirect: { destination: "/client", permanent: false } };
  }
  if (
    !project ||
    !canClientAccessProject({ sessionUserId: userId, sessionGalleryId: session.user.galleryId, projectId, projectClientId: project.clientId, projectStatus: project.status, closesAt: project.closesAt })
  ) {
    return { notFound: true };
  }

  // Photos open in the order they're shown, section by section.
  const images = groupBySection(project.images, project.sections).flatMap((group) => group.photos);
  const [selection, favourites, uploads, removal] = await Promise.all([
    prisma.clientSelection.findFirst({ where: { projectId, clientId: userId } }),
    prisma.photoFavorite.findMany({ where: { galleryId: projectId, userId }, select: { photoId: true } }),
    prisma.clientUpload.findMany({ where: { projectId, clientId: userId }, orderBy: { createdAt: "desc" } }),
    project.status === "COMPLETED" ? getRemovalState(projectId) : null,
    recordActivity(projectId, "OPENED"),
  ]);

  const photos = await Promise.all(
    images.map(async (image) => {
      const imageUrl = await getDisplayUrl(image.imagePath, "/bg.jpg");
      return {
        id: image.id,
        imageUrl,
        thumbUrl: getThumbnailUrl(imageUrl),
        downloadUrl: image.downloadable ? `/api/photos/download?id=${image.id}` : "",
        filename: image.filename,
        downloadable: image.downloadable,
        sectionId: image.sectionId,
        label: (image.labels[0]?.color as LabelColor | undefined) ?? null,
        comments: image.comments.map((comment) => ({
          id: comment.id,
          message: comment.message,
          createdAt: comment.createdAt.toISOString(),
          fromStudio: comment.userId !== userId,
        })),
      };
    }),
  );

  const origin = process.env.NEXTAUTH_URL?.replace(/\/$/, "") || "";

  return {
    props: {
      project: {
        id: project.id,
        title: project.title,
        description: project.description,
        status: project.status,
        requestMessage: project.requestMessage,
        photoMinimum: project.photoMinimum,
        photoLimit: project.photoLimit,
        due: project.dueAt ? { day: formatDay(project.dueAt), days: daysUntil(project.dueAt) } : null,
        when: [project.shootDate ? formatShootDate(project.shootDate) : project.createdAt.toLocaleDateString("en-ZA", { month: "long", year: "numeric", timeZone: "Africa/Johannesburg" }), project.location].filter(Boolean).join(" · "),
        shareUrl: project.shareSlug && project.accessCodeHash ? `${origin}/g/${project.shareSlug}` : null,
      },
      cover: {
        // The first photo added, wherever its section sits, unless the studio chose one.
        url: photos.find((photo) => photo.id === coverPhoto(project)?.id)?.imageUrl ?? null,
        style: project.coverStyle,
        focusX: project.coverFocusX,
        focusY: project.coverFocusY,
      },
      albumStatus: project.album && project.album.version > 0 ? project.album.status : null,
      removal: removal && { day: removal.day, automatic: !removal.keep },
      closing: project.closesAt && !(project.removeAt && project.removeAt <= project.closesAt) && daysUntil(project.closesAt) <= CLOSING_NOTICE_DAYS ? { day: formatDay(project.closesAt), days: daysUntil(project.closesAt) } : null,
      collections: project.collections.map((collection) => ({
        id: collection.id,
        title: collection.title,
        photoIds: collection.photos.map((photo) => photo.photoId),
        shareUrl: collection.shareSlug ? `${origin}/c/${collection.shareSlug}` : null,
      })),
      sections: project.sections,
      layouts: await Promise.all(
        (BOOKLETS_ENABLED ? project.layouts : []).map(async ({ layout }) => ({
          id: layout.id,
          name: layout.name,
          description: layout.description,
          capacity: bookletCapacity(layout.pages.map((page) => ({ slots: parseSlots(page.slots) })), layout.pageCount),
          orientation: layout.orientation,
          previewImageUrl: await getDisplayUrl(layout.previewImagePath, "/bg.jpg"),
          pages: await Promise.all(
            layout.pages.map(async (page) => ({
              sketchUrl: getThumbnailUrl(await getDisplayUrl(page.sketchPath, "/bg.jpg"), 1200),
              slots: parseSlots(page.slots),
            })),
          ),
        })),
      ),
      photos,
      favouriteIds: favourites.map((favourite) => favourite.photoId),
      selection: selection
        ? { selectedLayoutId: selection.selectedLayoutId, notes: selection.notes, approvalStatus: selection.approvalStatus }
        : null,
      uploads: await Promise.all(uploads.map(toClientUploadItem)),
      initialFilter: context.query.tab === "sent" || context.query.tab === "comments" || context.query.tab === "collections" ? context.query.tab : "all",
    },
  };
};
