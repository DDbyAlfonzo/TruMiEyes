import { GetServerSideProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { getServerSession } from "next-auth";
import { ArrowDown, CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { authOptions } from "../api/auth/[...nextauth]";
import { prisma } from "../../lib/prisma";
import { readApiJson } from "../../lib/clientApi";
import { getDisplayUrl, getDownloadUrl, getThumbnailUrl } from "../../lib/storage";
import { canClientAccessProject, isSelectionLocked } from "../../lib/workflowRules";
import type { LabelColor } from "../../lib/labels";
import { bookletCapacity, parseSlots } from "../../lib/booklets";
import type { ClientUploadItem } from "../../lib/clientUploads";
import { toClientUploadItem } from "../../lib/clientUploadServer";
import { recordActivity } from "../../lib/activity";
import { daysUntil, formatDay, inDays } from "../../lib/dueDate";
import { limitReachedMessage } from "../../lib/photoLimit";
import { pickRulesText } from "../../lib/pickRules";
import { groupBySection, type SectionInfo } from "../../lib/sections";
import { BOOKLETS_ENABLED } from "../../lib/features";
import { STUDIO_CONTACT_NAME } from "../../lib/studio";
import { GalleryHeader } from "../../components/gallery/GalleryHeader";
import { GalleryToolbar, MobileSelectionBar } from "../../components/gallery/GalleryToolbar";
import { PhotoTile } from "../../components/gallery/PhotoTile";
import { ProofingLightbox } from "../../components/gallery/ProofingLightbox";
import { ReviewSheet } from "../../components/gallery/ReviewSheet";
import { PhotoColumns } from "../../components/PhotoColumns";
import { SentPhotoTile } from "../../components/gallery/SentPhotoTile";
import { SendPhotosSheet } from "../../components/gallery/SendPhotosSheet";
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
    createdAt: string;
    photoMinimum: number | null;
    photoLimit: number | null;
    /** Last day to send a selection, and how many days away it is. */
    due: { day: string; days: number } | null;
    shareUrl: string | null;
  };
  coverUrl: string | null;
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

const jsonPost = (url: string, body: unknown, method = "POST") =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function ClientGalleryPage({ project, coverUrl, sections, layouts, photos, favouriteIds, selection, uploads: initialUploads, initialFilter }: Props) {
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

  const locked = isSelectionLocked(approvalStatus as ApprovalStatus, project.status as ProjectStatus);
  const submitted = approvalStatus !== "PENDING";

  const visible = useMemo(
    () =>
      photos.filter((photo) => {
        const state = states[photo.id];
        if (filter === "favourites") return state.favourite;
        if (filter === "labelled") return Boolean(state.label);
        if (filter === "comments") return state.comments.length > 0;
        return true;
      }),
    [filter, photos, states],
  );

  const counts = useMemo(() => {
    const values = Object.values(states);
    return {
      all: photos.length,
      sent: uploads.length,
      favourites: values.filter((s) => s.favourite).length,
      labelled: values.filter((s) => s.label).length,
      comments: values.filter((s) => s.comments.length > 0).length,
    };
  }, [photos.length, states, uploads.length]);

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

  /** Saved photos go straight to storage, so this tells the studio they were saved. */
  const noteActivity = (body: { photoId: string } | { shared: true }) =>
    void fetch("/api/activity", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: project.id, ...body }) }).catch(() => undefined);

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

  const downloadAll = async () => {
    setZipping(true);
    try {
      const { url } = await readApiJson<{ url: string }>(
        await jsonPost("/api/downloads", { projectId: project.id }),
        "Couldn't prepare your download.",
      );
      toast.success("Your photos are being zipped. The download starts in a moment.");
      window.location.assign(url);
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

  return (
    <div
      className="gallery-theme min-h-screen"
      onClick={(event) => {
        const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[data-photo]");
        if (link?.dataset.photo) noteActivity({ photoId: link.dataset.photo });
      }}
    >
      <Head>
        <title>{`${project.title} | TruMiEyes`}</title>
        <meta name="theme-color" content="#FAFAF8" />
      </Head>

      <GalleryHeader
        shareUrl={project.shareUrl}
        shareTitle={project.title}
        onShared={() => noteActivity({ shared: true })}
        onSendPhotos={() => setSendOpen(true)}
        onDownloadAll={photos.some((photo) => photo.downloadable) ? downloadAll : undefined}
        downloading={zipping}
      />

      <section className="relative h-[52vh] min-h-[340px] overflow-hidden bg-trumi-ink md:h-[68vh] md:max-h-[680px]">
        {coverUrl && (
          <img src={coverUrl} alt="" data-cover className="absolute inset-0 h-full w-full object-cover animate-tile-in" {...{ fetchpriority: "high" }} />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-trumi-ink/0 via-trumi-ink/10 to-trumi-ink/75" />
        <div className="absolute inset-x-0 bottom-0">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-end justify-between gap-6 px-4 pb-8 md:px-10 md:pb-14">
            <div className="max-w-3xl space-y-3 text-white">
              <p className="text-[11px] uppercase tracking-brand text-white/85">
                {photos.length} {photos.length === 1 ? "photo" : "photos"} · {new Date(project.createdAt).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
              </p>
              <h1 className="break-words font-display text-5xl font-extralight leading-[0.95] md:text-7xl lg:text-8xl">
                {project.title}
              </h1>
              {project.description && <p className="max-w-xl text-[15px] leading-7 text-white/85">{project.description}</p>}
            </div>
            <a
              href="#photos"
              className="inline-flex h-12 items-center gap-2.5 rounded-full bg-white px-6 text-sm font-semibold text-trumi-ink transition hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-trumi-ink"
            >
              View photos <ArrowDown size={16} />
            </a>
          </div>
        </div>
      </section>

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
        sections={groups?.length && groups.length > 1 ? groups.map((group) => ({ id: group.id ?? "rest", title: group.title ?? "" })) : undefined}
        onFilterChange={setFilter}
        onReview={() => setReviewOpen(true)}
      />

      <main className="mx-auto max-w-[1360px] px-2 pb-32 pt-6 md:px-10 md:pb-20 md:pt-8">
        {project.status === "IN_REVIEW" && (
          <div className="mx-2 mb-6 rounded-xl bg-white p-4 text-sm leading-6 shadow-[0_0_0_1px_#E7E5E0] md:mx-0">
            <p className="font-semibold text-trumi-ink">{STUDIO_CONTACT_NAME === "the studio" ? "The studio" : STUDIO_CONTACT_NAME} asked for a few changes</p>
            <p className="text-ink-soft">{project.requestMessage || "Update your favourites and send them again."}</p>
          </div>
        )}
        {!locked && photos.length > 0 && (rules || project.due) && (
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
        {locked && (
          <div className="mx-2 mb-6 rounded-xl bg-white p-4 text-sm leading-6 shadow-[0_0_0_1px_#E7E5E0] md:mx-0">
            <p className="font-semibold text-trumi-ink">Your selection is with {STUDIO_CONTACT_NAME}</p>
            <p className="text-ink-soft">You can still browse, download, leave notes and send your own photos.</p>
          </div>
        )}

        {filter === "sent" ? (
          uploads.length === 0 ? (
            <EmptyMessage title="Nothing sent yet" body="Photos you send to the studio will show up here." />
          ) : (
            <PhotoColumns items={uploads} render={(upload) => <SentPhotoTile key={upload.id} upload={upload} />} />
          )
        ) : photos.length === 0 ? (
          <EmptyMessage title="Your photos are on their way" body="This gallery will fill up as soon as your edits are ready." />
        ) : visible.length === 0 ? (
          <EmptyMessage title="Nothing here yet" body="Heart, label or comment on a photo and it will show up in this view." />
        ) : (
          (groups ?? [{ id: null, title: null, photos: visible }]).map((group) => (
            <section key={group.id ?? "rest"} id={`section-${group.id ?? "rest"}`} aria-label={group.title ?? "Photos"} className="scroll-mt-44 [&+&]:mt-12 md:[&+&]:mt-20">
              {group.title && (
                <h2 className="mx-2 mb-4 break-words font-display text-3xl font-light leading-tight text-trumi-ink md:mx-0 md:mb-6 md:text-5xl md:font-extralight">{group.title}</h2>
              )}
              <PhotoColumns
                items={group.photos}
                render={(photo, index) => (
                  <PhotoTile
                    key={photo.id}
                    photo={photo}
                    state={states[photo.id]}
                    index={index}
                    locked={locked}
                    onOpen={() => openPhoto(photo.id)}
                    onToggleFavourite={() => toggleFavourite(photo.id)}
                  />
                )}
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

      <MobileSelectionBar
        favouriteCount={counts.favourites}
        target={target}
        atLeast={atLeast}
        bookletName={activeLayout?.name}
        locked={locked}
        onReview={() => setReviewOpen(true)}
      />

      {lightboxIndex !== null && lightboxIndex >= 0 && visible.length > 0 && (
        <ProofingLightbox
          photos={visible}
          states={states}
          index={Math.min(lightboxIndex, visible.length - 1)}
          locked={locked}
          studioName={STUDIO_CONTACT_NAME}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onToggleFavourite={toggleFavourite}
          onSetLabel={setLabel}
          onAddComment={addComment}
        />
      )}

      {reviewOpen && (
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

      {sendOpen && (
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
    },
  });
  if (
    !project ||
    !canClientAccessProject({ sessionUserId: userId, projectClientId: project.clientId, projectStatus: project.status })
  ) {
    return { notFound: true };
  }

  // Photos open in the order they're shown, section by section.
  const images = groupBySection(project.images, project.sections).flatMap((group) => group.photos);
  const [selection, favourites, uploads] = await Promise.all([
    prisma.clientSelection.findFirst({ where: { projectId, clientId: userId } }),
    prisma.photoFavorite.findMany({ where: { galleryId: projectId, userId }, select: { photoId: true } }),
    prisma.clientUpload.findMany({ where: { projectId, clientId: userId }, orderBy: { createdAt: "desc" } }),
    recordActivity(projectId, "OPENED"),
  ]);

  const photos = await Promise.all(
    images.map(async (image) => {
      const imageUrl = await getDisplayUrl(image.imagePath, "/bg.jpg");
      return {
        id: image.id,
        imageUrl,
        thumbUrl: getThumbnailUrl(imageUrl),
        downloadUrl: image.downloadable ? getDownloadUrl(image.imagePath, image.filename) : "",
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
        createdAt: project.createdAt.toISOString(),
        shareUrl: project.shareSlug && project.accessCodeHash ? `${origin}/g/${project.shareSlug}` : null,
      },
      // Still the first photo added, wherever its section sits.
      coverUrl: photos.find((photo) => photo.id === project.images[0]?.id)?.imageUrl ?? null,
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
      initialFilter: context.query.tab === "sent" || context.query.tab === "comments" ? context.query.tab : "all",
    },
  };
};
