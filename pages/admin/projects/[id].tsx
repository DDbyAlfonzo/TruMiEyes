import { GetServerSideProps } from "next";
import { useMemo, useState } from "react";
import { useRouter } from "next/router";
import { getServerSession } from "next-auth";
import { Bell, Check, Download, FileDown, ImageIcon, PackageCheck, Pencil, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { authOptions } from "../../api/auth/[...nextauth]";
import { prisma } from "../../../lib/prisma";
import { useAppPaths } from "../../../lib/appPaths";
import type { AlbumItem } from "../../../lib/album";
import { albumInclude, toAlbumItem } from "../../../lib/albumServer";
import { describeActivity, type ActivitySummary } from "../../../lib/activityFeed";
import { readApiJson } from "../../../lib/clientApi";
import { daysUntil, formatDay, inDays, toDateInput } from "../../../lib/dueDate";
import { pickRulesText } from "../../../lib/pickRules";
import { groupBySection, type SectionInfo } from "../../../lib/sections";
import { UPLOAD_STATUSES, requestPhotoName, uploadKindName, type ClientUploadItem, type ClientUploadStatus } from "../../../lib/clientUploads";
import { toClientUploadItem } from "../../../lib/clientUploadServer";
import { labelByColor, type LabelColor } from "../../../lib/labels";
import { STATUS_NAMES } from "../../../lib/projectStatus";
import { areOriginalsOn } from "../../../lib/originals";
import { REMOVAL_DAYS, type RemovalState } from "../../../lib/removal";
import { getRemovalState } from "../../../lib/removalServer";
import { clientNameOf, formatShootDate } from "../../../lib/shoots";
import { getDisplayUrl, getThumbnailUrl } from "../../../lib/storage";
import type { AppApprovalStatus, AppProjectStatus } from "../../../lib/workflowRules";
import { HeartIcon } from "../../../components/gallery/icons";
import { AlbumTab } from "../../../components/studio/AlbumTab";
import { CoverDialog, type StudioCover } from "../../../components/studio/CoverDialog";
import { ActivityPanel } from "../../../components/studio/ActivityPanel";
import { CommentThread, type StudioComment } from "../../../components/studio/CommentThread";
import { ExportPicks } from "../../../components/studio/ExportPicks";
import { GallerySettings, type GalleryDetails } from "../../../components/studio/GallerySettings";
import { PhotoGrid } from "../../../components/studio/PhotoGrid";
import { PhotosTab } from "../../../components/studio/PhotosTab";
import type { StudioPhoto } from "../../../components/studio/types";
import { RemovalCard } from "../../../components/studio/RemovalCard";
import type { GalleryClient } from "../../../components/studio/ClientPicker";
import { SetupGuide } from "../../../components/studio/SetupGuide";
import { ShareGallery } from "../../../components/studio/ShareGallery";
import { StudioHeading, StudioShell } from "../../../components/studio/StudioShell";
import { Confirm, Empty, Modal, PillTabs, StudioButton, Switch, buttonClass, fieldClass, selectClass } from "../../../components/studio/ui";
import { cn } from "../../../lib/utils";

export type StudioGalleryProps = {
  project: GalleryDetails & {
    id: string;
    status: AppProjectStatus;
    client: GalleryClient | null;
    shareUrl: string | null;
    codeActive: boolean;
  };
  photos: StudioPhoto[];
  sections: SectionInfo[];
  removal: RemovalState;
  /** Who a draft can be given to. Empty once it's shared. */
  clients: GalleryClient[];
  /** Bytes of full-size photos stored across every gallery. Null when they aren't stored. */
  originalBytes: number | null;
  activity: ActivitySummary;
  album: AlbumItem | null;
  cover: StudioCover;
  /** What the client has grouped, so the studio can work from "Album" as well as from favourites. */
  collections: { id: string; title: string; photoIds: string[] }[];
  requests: ClientUploadItem[];
  selection: { id: string; notes: string | null; approvalStatus: AppApprovalStatus; submittedAt: string | null } | null;
  initialTab: Tab;
};

type Tab = "photos" | "picks" | "comments" | "requests" | "album" | "activity";
const TABS: Tab[] = ["photos", "picks", "requests", "comments", "album", "activity"];

const send = (url: string, method: string, body: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" });

/** "Pick 20 photos by Friday 15 January" */
function rulesSummary(details: GalleryDetails) {
  const day = (date: string) => formatDay(`${date}T12:00:00+02:00`);
  const rules = pickRulesText(details) ?? (details.dueDate ? "Pick photos" : null);
  if (rules) return details.dueDate ? `${rules} by ${day(details.dueDate)}` : rules;
  return details.closeDate ? `Closes after ${day(details.closeDate)}` : null;
}

export default function StudioGalleryPage({ project, clients, photos: initialPhotos, sections: initialSections, removal, originalBytes, activity, album: initialAlbum, cover: initialCover, collections, requests: initialRequests, selection: initialSelection, initialTab }: StudioGalleryProps) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [client, setClient] = useState(project.client);
  const clientName = clientNameOf(client);
  const [photos, setPhotos] = useState(initialPhotos);
  const [sections, setSections] = useState(initialSections);
  const [exporting, setExporting] = useState(false);
  const [album, setAlbum] = useState(initialAlbum);
  const [cover, setCover] = useState(initialCover);
  const [choosingCover, setChoosingCover] = useState(false);
  /** Which group the Picks tab shows: favourites, or one of the client's collections. */
  const [groupId, setGroupId] = useState<string | null>(null);
  const [requests, setRequests] = useState(initialRequests);
  const [deletingRequest, setDeletingRequest] = useState<ClientUploadItem | null>(null);
  const [selection, setSelection] = useState(initialSelection);
  const [status, setStatus] = useState(project.status);
  const [access, setAccess] = useState({ url: project.shareUrl, active: project.codeActive });
  const [delivering, setDelivering] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [askingChanges, setAskingChanges] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [details, setDetails] = useState<GalleryDetails>({
    title: project.title,
    description: project.description,
    shootDate: project.shootDate,
    shootType: project.shootType,
    location: project.location,
    photoMinimum: project.photoMinimum,
    photoLimit: project.photoLimit,
    dueDate: project.dueDate,
    remindClient: project.remindClient,
    closeDate: project.closeDate,
  });
  const [editing, setEditing] = useState<"all" | "rules" | null>(null);
  const router = useRouter();
  const { admin } = useAppPaths();
  const [busy, setBusy] = useState(false);
  /** Reads the gallery again after something changed more than one part of it. */
  const refresh = () => void router.replace(router.asPath.split("#")[0], undefined, { scroll: false });

  const ordered = useMemo(() => groupBySection(photos, sections).flatMap((group) => group.photos.map((photo) => ({ ...photo, section: group.id ? group.title : null }))), [photos, sections]);
  const picks = useMemo(() => ordered.filter((photo) => photo.favourite), [ordered]);
  const collection = collections.find((item) => item.id === groupId);
  const shownPicks = collection ? ordered.filter((photo) => collection.photoIds.includes(photo.id)) : picks;
  const closed = Boolean(details.closeDate) && daysUntil(`${details.closeDate}T12:00:00+02:00`) < 0;
  const commented = useMemo(() => photos.filter((photo) => photo.comments.length > 0), [photos]);
  const open = photos.find((photo) => photo.id === openId);
  const newRequests = requests.filter((request) => request.status === "NEW").length;
  const selectionWaiting = selection?.approvalStatus === "SUBMITTED" && status !== "IN_REVIEW";

  /** What an open gallery goes back to. Picks that were approved stay approved. */
  const openStatus = selection?.approvalStatus === "APPROVED" ? ("APPROVED" as const) : ("SHARED" as const);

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

  const changeStatus = (next: AppProjectStatus) =>
    attempt(async () => {
      await readApiJson(await send("/api/admin/project-status", "POST", { projectId: project.id, status: next }), "Couldn't change the status.");
      setStatus(next);
      refresh();
      setDelivering(false);
      setEditing(null);
      toast.success(next === "DRAFT" ? `${clientName} can't open this gallery any more.` : next === "COMPLETED" ? `Delivered. ${clientName} has been told.` : "This gallery isn't marked as delivered any more.");
    });

  const approve = () =>
    attempt(async () => {
      if (!selection) return;
      await readApiJson(
        await send("/api/admin/selection-status", "POST", { selectionId: selection.id, approvalStatus: "APPROVED", projectStatus: "APPROVED" }),
        "Couldn't approve the selection.",
      );
      setSelection({ ...selection, approvalStatus: "APPROVED" });
      setStatus("APPROVED");
      toast.success("Selection approved.");
    });

  const askForChanges = (message: string) =>
    attempt(async () => {
      const result = await readApiJson<{ warning?: string | null }>(
        selection
          ? await send("/api/admin/selection-status", "POST", {
              selectionId: selection.id,
              approvalStatus: "PENDING",
              projectStatus: "IN_REVIEW",
              requestMessage: message,
            })
          : await send("/api/admin/project-status", "POST", { projectId: project.id, status: "IN_REVIEW", requestMessage: message }),
        "Couldn't send your message.",
      );
      if (selection) setSelection({ ...selection, approvalStatus: "PENDING" });
      setStatus("IN_REVIEW");
      setAskingChanges(false);
      // The message always shows in the client's gallery; the API warns when the email copy didn't go out.
      if (result.warning) toast.warning("Your message is in their gallery, but no email was sent. Let them know yourself.");
      else toast.success("Your message was sent.");
    });

  const updatePhoto = (photo: StudioPhoto, changes: Partial<Pick<StudioPhoto, "status" | "downloadable">>) =>
    attempt(async () => {
      const next = { ...photo, ...changes };
      await readApiJson(
        await send("/api/admin/image-status", "POST", { photoId: photo.id, status: next.status, downloadable: next.downloadable }),
        "Couldn't update this photo.",
      );
      setPhotos((prev) => prev.map((item) => (item.id === photo.id ? { ...item, ...changes } : item)));
      if (status === "COMPLETED") refresh();
    });

  const deletePhoto = (photo: StudioPhoto) =>
    attempt(async () => {
      await readApiJson(await send("/api/admin/images", "DELETE", { photoId: photo.id }), "Couldn't delete this photo.");
      setOpenId(null);
      setPhotos((prev) => prev.filter((item) => item.id !== photo.id));
      toast.success(`${photo.filename} was deleted.`);
    });

  const setAllDownloads = (downloadable: boolean) =>
    attempt(async () => {
      await readApiJson(await send("/api/admin/images", "PATCH", { projectId: project.id, downloadable }), "Couldn't change downloads.");
      setPhotos((prev) => prev.map((photo) => ({ ...photo, downloadable })));
      if (status === "COMPLETED") refresh();
      toast.success(downloadable ? "The client can download every photo." : "Downloads are off for this gallery.");
    });

  const moveRequest = (request: ClientUploadItem, next: ClientUploadStatus) =>
    attempt(async () => {
      await readApiJson(await send("/api/admin/client-uploads", "PATCH", { id: request.id, status: next }), "Couldn't update this request.");
      setRequests((prev) => prev.map((item) => (item.id === request.id ? { ...item, status: next } : item)));
      if (status === "COMPLETED") refresh();
    });

  const remind = () =>
    attempt(async () => {
      const { emailed } = await readApiJson<{ emailed: boolean }>(await send("/api/admin/reminders", "POST", { projectId: project.id }), "Couldn't send the reminder.");
      if (emailed) toast.success(`${clientName} was reminded by email.`);
      else toast.warning("The reminder is in their gallery, but no email went out. Message them yourself.");
    });

  const movePhotos = (photoIds: string[], sectionId: string | null) => {
    const moved = new Set(photoIds);
    setPhotos((prev) => prev.map((photo) => (moved.has(photo.id) ? { ...photo, sectionId } : photo)));
  };

  const addReply = (photoId: string, comment: StudioComment) =>
    setPhotos((prev) => prev.map((item) => (item.id === photoId ? { ...item, comments: [...item.comments, comment] } : item)));

  const deleteRequest = (request: ClientUploadItem) =>
    attempt(async () => {
      await readApiJson(await send("/api/admin/client-uploads", "DELETE", { id: request.id }), "Couldn't delete this photo.");
      setRequests((prev) => prev.filter((item) => item.id !== request.id));
      setDeletingRequest(null);
      if (status === "COMPLETED") refresh();
      toast.success("Photo deleted.");
    });

  return (
    <StudioShell title={details.title}>
      <main className="mx-auto max-w-[1360px] px-4 pb-24 pt-8 md:px-10 md:pt-12">
        <p className="mb-3 break-words text-[15px] leading-6 text-ink-soft">
          {[client ? clientName : "No client yet", details.shootType, details.shootDate && formatShootDate(`${details.shootDate}T12:00:00+02:00`), details.location].filter(Boolean).join(" · ")}
        </p>
        <StudioHeading title={details.title}>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <StatusLabel status={status} />
            <StudioButton className="w-11 px-0 sm:w-auto sm:px-5" onClick={() => setEditing("all")} aria-label="Edit gallery">
              <Pencil size={16} /> <span className="hidden sm:inline">Edit</span>
            </StudioButton>
            <StudioButton className="w-11 px-0 sm:w-auto sm:px-5" onClick={() => setChoosingCover(true)} aria-label="Change cover">
              <ImageIcon size={16} /> <span className="hidden sm:inline">Cover</span>
            </StudioButton>
            {(status === "SHARED" || status === "IN_REVIEW" || status === "APPROVED") && (
              <StudioButton look={status === "APPROVED" ? "primary" : "outline"} onClick={() => setDelivering(true)} disabled={busy}>
                <PackageCheck size={16} /> Mark as delivered
              </StudioButton>
            )}
            <StudioButton look={status === "APPROVED" ? "outline" : "primary"} onClick={() => setSharing(true)}>
              <Send size={16} /> Share
            </StudioButton>
          </div>
        </StudioHeading>
        {status === "DRAFT" && (
          <SetupGuide
            photoCount={photos.length}
            coverChosen={cover.photoId !== null}
            rules={rulesSummary(details)}
            clientName={client ? clientName : null}
            onPhotos={() => {
              setTab("photos");
              requestAnimationFrame(() => document.getElementById("upload")?.scrollIntoView({ block: "center", behavior: "smooth" }));
            }}
            onCover={() => (photos.length > 0 ? setChoosingCover(true) : toast("Add a photo first, then choose the cover."))}
            onRules={() => setEditing("rules")}
            onShare={() => setSharing(true)}
          />
        )}

        {closed && status !== "DRAFT" && !removal.removedDay && (
          <p className="mt-4 text-[15px] text-trumi-ink">
            This gallery closed on {formatDay(`${details.closeDate}T12:00:00+02:00`)}, so {clientName} can't open it. To open it again, choose Edit and change the date.
          </p>
        )}

        {status === "COMPLETED" && (
          <RemovalCard
            projectId={project.id}
            clientName={clientName}
            removal={removal}
            onChange={(next) => (next.removedDay ? window.location.reload() : refresh())}
          />
        )}

        <div className="sticky top-16 z-30 -mx-4 mt-8 border-b border-hairline bg-paper/95 px-4 py-2.5 backdrop-blur-xl md:-mx-10 md:px-10">
          <PillTabs<Tab>
            label="Gallery sections"
            value={tab}
            onChange={setTab}
            items={[
              { id: "photos", label: "Photos", count: photos.length },
              { id: "picks", label: "Picks", count: picks.length, alert: selectionWaiting },
              { id: "requests", label: "Requests", count: requests.length, alert: newRequests > 0 },
              { id: "comments", label: "Comments", count: commented.reduce((total, photo) => total + photo.comments.length, 0) },
              { id: "album", label: "Album", count: album?.pages.length ?? 0, alert: album?.status === "CHANGES" && album.answeredAt !== null },
              { id: "activity", label: "Activity", count: null },
            ]}
          />
        </div>

        <div className="pt-6 md:pt-8">
          {tab === "photos" && (
            <PhotosTab
              projectId={project.id}
              photos={photos}
              sections={sections}
              busy={busy}
              originalBytes={originalBytes}
              onOpen={setOpenId}
              onAdded={(photo) => setPhotos((prev) => [...prev, photo])}
              onUploaded={refresh}
              onSetAllDownloads={setAllDownloads}
              onSections={setSections}
              onMoved={movePhotos}
            />
          )}

          {tab === "picks" && (
            <>
              <SelectionPanel
                clientName={clientName}
                pickCount={picks.length}
                details={details}
                status={status}
                selection={selection}
                busy={busy}
                onApprove={approve}
                onAskForChanges={() => setAskingChanges(true)}
                onRemind={remind}
                onExport={() => {
                  setGroupId(null);
                  setExporting(true);
                }}
              />
              {collections.length > 0 && (
                <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Photo groups">
                  {[{ id: null, title: "Favourites", photoIds: picks.map((photo) => photo.id) }, ...collections].map((item) => (
                    <button
                      key={item.id ?? "favourites"}
                      type="button"
                      aria-pressed={groupId === item.id}
                      onClick={() => setGroupId(item.id)}
                      className={cn(
                        "inline-flex h-11 items-center gap-1.5 rounded-full border px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40",
                        groupId === item.id ? "border-trumi-ink font-semibold text-trumi-ink" : "border-hairline text-trumi-ink hover:border-trumi-ink",
                      )}
                    >
                      {item.title} <span className="tabular-nums text-ink-soft">{item.photoIds.length}</span>
                    </button>
                  ))}
                  {collection && shownPicks.length > 0 && (
                    <StudioButton onClick={() => setExporting(true)}>
                      <FileDown size={16} /> Export “{collection.title}”
                    </StudioButton>
                  )}
                </div>
              )}
              {shownPicks.length > 0 && <PhotoGrid photos={shownPicks} onOpen={setOpenId} className="mt-6" />}
            </>
          )}

          {tab === "album" && <AlbumTab projectId={project.id} clientName={clientName} album={album} shared={status !== "DRAFT" && !closed} onChange={setAlbum} />}

          {tab === "activity" && <ActivityPanel activity={activity} clientName={clientName} pickCount={picks.length} />}

          {tab === "comments" &&
            (commented.length === 0 ? (
              <Empty title="No comments yet" body={`When ${clientName} leaves a note on a photo, it shows up here.`} />
            ) : (
              <ul className="divide-y divide-hairline border-y border-hairline">
                {commented.map((photo) => (
                  <li key={photo.id} className="flex gap-4 py-5 md:gap-6">
                    <button
                      type="button"
                      onClick={() => setOpenId(photo.id)}
                      aria-label={`Open ${photo.filename}`}
                      className="h-24 w-24 shrink-0 overflow-hidden rounded-md bg-stone focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40 md:h-32 md:w-32"
                    >
                      <img src={photo.thumbUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                    </button>
                    <div className="min-w-0 flex-1 space-y-3">
                      <p className="truncate text-[13px] text-ink-soft">{photo.filename}</p>
                      <CommentThread photoId={photo.id} clientName={clientName} comments={photo.comments} onReplied={(comment) => addReply(photo.id, comment)} />
                    </div>
                  </li>
                ))}
              </ul>
            ))}

          {tab === "requests" &&
            (requests.length === 0 ? (
              <Empty title="No requests yet" body={`Photos ${clientName} sends you to print or edit show up here.`} />
            ) : (
              <ul className="grid gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
                {requests.map((request) => (
                  <RequestCard key={request.id} request={request} busy={busy} onMove={(next) => moveRequest(request, next)} onDelete={() => setDeletingRequest(request)} />
                ))}
              </ul>
            ))}
        </div>
      </main>

      {open && <PhotoDialog photo={open} busy={busy} onClose={() => setOpenId(null)} onUpdate={(changes) => updatePhoto(open, changes)} onDelete={() => deletePhoto(open)} clientName={clientName} onReplied={(comment) => addReply(open.id, comment)} />}
      {deletingRequest && (
        <Confirm
          title="Delete this photo?"
          body={`${clientName} sent you this photo. Deleting it removes the photo and its instructions for both of you. You can't undo this.`}
          action="Delete photo"
          busy={busy}
          onConfirm={() => deleteRequest(deletingRequest)}
          onClose={() => setDeletingRequest(null)}
        />
      )}
      {editing && (
        <GallerySettings
          projectId={project.id}
          details={details}
          clientName={clientName}
          photoCount={photos.length}
          requestCount={requests.length}
          pickCount={picks.length}
          rulesOnly={editing === "rules"}
          status={status}
          onHide={() => changeStatus("DRAFT")}
          onUndoDelivered={() => changeStatus(openStatus)}
          onSaved={(saved) => {
            setDetails(saved);
            setEditing(null);
          }}
          onDeleted={() => {
            toast.success(`${details.title} was deleted.`);
            void router.replace(admin);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {exporting && (
        <ExportPicks
          title={collection ? `${details.title} ${collection.title}` : details.title}
          picks={shownPicks.map((photo) => ({ filename: photo.filename, section: photo.section, label: photo.label ? labelByColor[photo.label].name : null, comments: photo.comments }))}
          onClose={() => setExporting(false)}
        />
      )}
      {choosingCover && (
        <CoverDialog
          projectId={project.id}
          title={details.title}
          message={details.description}
          photos={photos.filter((photo) => !photo.removed)}
          cover={cover}
          onSaved={(saved) => {
            setCover(saved);
            setChoosingCover(false);
          }}
          onClose={() => setChoosingCover(false)}
        />
      )}
      {delivering && (
        <Confirm
          title="Mark as delivered?"
          body={`Do this once the finished photos are in the gallery. ${clientName} is told they're ready to save. ${removal.keep ? "You chose to keep these photos, so nothing is removed." : `The photos are removed ${REMOVAL_DAYS} days after ${clientName} has saved them all, and you can change that.`}${newRequests > 0 ? " There are still requests waiting for you." : ""}`}
          action="Mark as delivered"
          busy={busy}
          onConfirm={() => changeStatus("COMPLETED")}
          onClose={() => setDelivering(false)}
        />
      )}
      {sharing && (
        <ShareGallery
          dueDate={details.dueDate}
          projectId={project.id}
          client={client}
          clients={clients}
          onClientChange={setClient}
          status={status}
          photoCount={photos.length}
          access={access}
          onAccessChange={setAccess}
          openStatus={openStatus}
          onShared={() => setStatus(openStatus)}
          onClose={() => setSharing(false)}
        />
      )}
      {askingChanges && <AskForChanges clientName={clientName} busy={busy} onSend={askForChanges} onClose={() => setAskingChanges(false)} />}
    </StudioShell>
  );
}

const STATUS_DOT: Record<AppProjectStatus, string> = { DRAFT: "border-2 border-ink-soft", SHARED: "bg-[#2E7D4F]", IN_REVIEW: "bg-[#C77700]", APPROVED: "bg-[#2E7D4F]", COMPLETED: "bg-trumi-ink" };

function StatusLabel({ status }: { status: AppProjectStatus }) {
  return (
    <p className="mr-1 inline-flex h-11 items-center gap-2 text-[15px] text-trumi-ink">
      <span aria-hidden="true" className={cn("h-2.5 w-2.5 rounded-full", STATUS_DOT[status])} />
      <span className="sr-only">Status: </span>
      {STATUS_NAMES[status]}
    </p>
  );
}

function SelectionPanel({
  clientName,
  pickCount,
  details,
  status,
  selection,
  busy,
  onApprove,
  onAskForChanges,
  onRemind,
  onExport,
}: {
  clientName: string;
  pickCount: number;
  details: GalleryDetails;
  status: AppProjectStatus;
  selection: StudioGalleryProps["selection"];
  busy: boolean;
  onApprove: () => void;
  onAskForChanges: () => void;
  onRemind: () => void;
  onExport: () => void;
}) {
  const waiting = selection?.approvalStatus === "SUBMITTED" && status !== "IN_REVIEW";
  const approved = selection?.approvalStatus === "APPROVED";

  const { photoLimit, dueDate } = details;
  const choosing = !waiting && !approved && (status === "SHARED" || status === "IN_REVIEW");
  const rules = pickRulesText(details);
  const dueIn = dueDate ? daysUntil(`${dueDate}T12:00:00+02:00`) : null;
  const picked = photoLimit ? `${pickCount} of ${photoLimit} photos` : `${pickCount} ${pickCount === 1 ? "photo" : "photos"}`;
  const heading = approved
    ? "You approved this selection"
    : waiting
      ? `${clientName} chose ${picked}`
      : status === "IN_REVIEW"
        ? `${clientName} is making changes`
        : pickCount > 0
          ? `${clientName} is still choosing: ${picked} so far`
          : "No picks yet";
  const body = waiting
    ? selection?.submittedAt
      ? `Sent ${formatDate(selection.submittedAt)}. They can't change it unless you ask for changes.`
      : "They can't change it unless you ask for changes."
    : approved
      ? "Ask for changes if something needs to be swapped."
      : pickCount > 0
        ? "These are their favourites so far. They'll send them to you when they're done."
        : "Photos they mark as favourites show up here.";

  return (
    <section className="rounded-xl border border-hairline bg-white p-5 md:flex md:items-start md:justify-between md:gap-10 md:p-6">
      <div className="min-w-0">
        <h2 className="break-words text-lg font-semibold text-trumi-ink">{heading}</h2>
        <p className="mt-1 text-[15px] leading-6 text-ink-soft">{body}</p>
        {choosing && (rules || dueIn !== null) && (
          <p className={cn("mt-3 text-[15px] leading-6", dueIn !== null && dueIn < 0 ? "font-semibold text-trumi-red-deep" : "text-trumi-ink")} suppressHydrationWarning>
            {[
              rules,
              dueIn === null ? null : dueIn < 0 ? `They were due on ${formatDay(`${dueDate}T12:00:00+02:00`)}` : `Due ${inDays(dueIn)}, ${formatDay(`${dueDate}T12:00:00+02:00`)}`,
            ]
              .filter(Boolean)
              .join(". ")}
          </p>
        )}
        {selection?.notes && (
          <div className="mt-4">
            <p className="text-sm font-semibold text-trumi-ink">Their note</p>
            <p className="mt-1 max-w-2xl whitespace-pre-wrap break-words text-[15px] leading-7 text-trumi-ink">{selection.notes}</p>
          </div>
        )}
      </div>
      {(waiting || approved || choosing || pickCount > 0) && (
        <div className="mt-5 flex shrink-0 flex-wrap gap-2 md:mt-0">
          {pickCount > 0 && (
            <StudioButton onClick={onExport}>
              <FileDown size={16} /> Export picks
            </StudioButton>
          )}
          {choosing && (
            <StudioButton onClick={onRemind} disabled={busy}>
              <Bell size={16} /> Send a reminder
            </StudioButton>
          )}
          {(waiting || approved) && (
            <StudioButton onClick={onAskForChanges} disabled={busy}>
              Ask for changes
            </StudioButton>
          )}
          {waiting && (
            <StudioButton look="primary" onClick={onApprove} disabled={busy}>
              <Check size={16} /> Approve
            </StudioButton>
          )}
        </div>
      )}
    </section>
  );
}

function RequestCard({
  request,
  busy,
  onMove,
  onDelete,
}: {
  request: ClientUploadItem;
  busy: boolean;
  onMove: (next: ClientUploadStatus) => void;
  onDelete: () => void;
}) {
  return (
    <li>
      <a
        href={request.imageUrl}
        target="_blank"
        rel="noreferrer"
        className="block overflow-hidden rounded-lg bg-stone focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40"
      >
        <img src={request.thumbUrl} alt={`${request.filename}, sent by the client. Opens full size.`} loading="lazy" className="aspect-[4/3] w-full object-cover" />
      </a>
      <div className="mt-3 flex items-baseline justify-between gap-3">
        <h3 className="text-lg font-semibold text-trumi-ink">{uploadKindName[request.kind]}</h3>
        <p className="shrink-0 text-[13px] text-ink-soft">{formatDate(request.createdAt)}</p>
      </div>
      <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-6 text-trumi-ink">{request.note || "No instructions added."}</p>
      <p className="mt-1 truncate text-[13px] text-ink-soft">{request.filename}</p>
      <div className="mt-4 flex gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Status of {request.filename}</span>
          <select
            value={request.status}
            disabled={busy}
            onChange={(event) => onMove(event.target.value as ClientUploadStatus)}
            className={cn(selectClass, "h-11 rounded-full", request.status === "NEW" && "border-trumi-red")}
          >
            {UPLOAD_STATUSES.map((status) => (
              <option key={status.id} value={status.id}>
                {status.studio}
              </option>
            ))}
          </select>
        </label>
        {request.downloadUrl && (
          <a href={request.downloadUrl} download={request.filename} className={buttonClass("outline")} aria-label={`Download ${request.filename}`}>
            <Download size={16} /> Download
          </a>
        )}
        <StudioButton look="danger" className="w-11 px-0" onClick={onDelete} disabled={busy} aria-label={`Delete ${request.filename}`} title="Delete">
          <Trash2 size={16} />
        </StudioButton>
      </div>
    </li>
  );
}

function PhotoDialog({
  photo,
  clientName,
  busy,
  onClose,
  onUpdate,
  onDelete,
  onReplied,
}: {
  photo: StudioPhoto;
  clientName: string;
  onReplied: (comment: StudioComment) => void;
  busy: boolean;
  onClose: () => void;
  onUpdate: (changes: Partial<Pick<StudioPhoto, "status" | "downloadable">>) => void;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const label = photo.label ? labelByColor[photo.label] : null;

  if (confirming) {
    return (
      <Confirm
        title={`Delete ${photo.filename}?`}
        body="It's removed from the gallery for good, along with the client's comments and label on it."
        action="Delete photo"
        busy={busy}
        onConfirm={onDelete}
        onClose={() => setConfirming(false)}
      />
    );
  }

  return (
    <Modal title={photo.filename} onClose={onClose} wide>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex items-center justify-center rounded-lg bg-stone">
          <img src={photo.imageUrl} alt={photo.filename} className="max-h-[62vh] w-auto max-w-full rounded-lg object-contain" />
        </div>
        <div className="space-y-5">
          {(photo.favourite || label) && (
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-[15px] text-trumi-ink">
              {photo.favourite && (
                <span className="inline-flex items-center gap-2">
                  <HeartIcon filled className="text-trumi-red" /> Client's favourite
                </span>
              )}
              {label && (
                <span className="inline-flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ background: label.swatch }} /> {label.name}
                </span>
              )}
            </div>
          )}
          {photo.removed ? (
            <p className="text-[15px] leading-6 text-ink-soft">This photo was removed after delivery. Its name, picks and comments are still here.</p>
          ) : (
            <div className="grid gap-1">
              <Switch label="Client can see it" checked={photo.status !== "HIDDEN"} disabled={busy} onChange={(visible) => onUpdate({ status: visible ? "CLIENT_REVIEW" : "HIDDEN" })} />
              <Switch label="Client can download it" checked={photo.downloadable} disabled={busy} onChange={(downloadable) => onUpdate({ downloadable })} />
            </div>
          )}
          <div>
            <p className="mb-2 text-sm font-semibold text-trumi-ink">Comments</p>
            <CommentThread photoId={photo.id} clientName={clientName} comments={photo.comments} onReplied={onReplied} />
          </div>
          <StudioButton look="danger" onClick={() => setConfirming(true)} disabled={busy}>
            <Trash2 size={16} /> {photo.removed ? "Delete this record" : "Delete photo"}
          </StudioButton>
        </div>
      </div>
    </Modal>
  );
}

function AskForChanges({ clientName, busy, onSend, onClose }: { clientName: string; busy: boolean; onSend: (message: string) => void; onClose: () => void }) {
  const [message, setMessage] = useState("");
  return (
    <Modal title="Ask for changes" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSend(message.trim());
        }}
      >
        <label htmlFor="changes" className="mb-1.5 block text-sm font-semibold text-trumi-ink">
          Message to {clientName}
        </label>
        <textarea
          id="changes"
          rows={4}
          required
          autoFocus
          maxLength={1000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="e.g. Please pick two more portraits"
          className={cn(fieldClass, "resize-none py-3 leading-6")}
        />
        <p className="mt-1.5 text-[13px] leading-5 text-ink-soft">They'll see this in their gallery and can change their favourites again.</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <StudioButton onClick={onClose}>Cancel</StudioButton>
          <StudioButton type="submit" look="primary" disabled={busy || !message.trim()}>
            {busy ? "Sending…" : "Send message"}
          </StudioButton>
        </div>
      </form>
    </Modal>
  );
}

export const getServerSideProps: GetServerSideProps<StudioGalleryProps> = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return { redirect: { destination: "/login", permanent: false } };

  const id = context.params?.id as string;
  const project = await prisma.clientProject.findUnique({ where: { id }, include: { client: { select: { id: true, name: true, email: true } }, sections: { orderBy: { position: "asc" }, select: { id: true, title: true } }, album: { include: albumInclude }, collections: { orderBy: { createdAt: "asc" }, select: { id: true, title: true, photos: { select: { photoId: true } } } } } });
  if (!project) return { notFound: true };

  // Nobody has an empty id, so a gallery without a client shows no picks.
  const userId = project.clientId ?? "";
  const [images, uploads, selection, events, visits, downloads, removal, stored] = await Promise.all([
    prisma.projectImage.findMany({
      where: { projectId: id },
      orderBy: { uploadedAt: "asc" },
      include: {
        comments: { orderBy: { createdAt: "asc" } },
        favorites: { where: { userId }, select: { id: true } },
        labels: { where: { userId }, select: { color: true } },
      },
    }),
    prisma.clientUpload.findMany({ where: { projectId: id }, orderBy: { createdAt: "desc" } }),
    prisma.clientSelection.findFirst({ where: { projectId: id, clientId: userId } }),
    prisma.galleryActivity.findMany({ where: { projectId: id }, orderBy: { createdAt: "desc" }, take: 300 }),
    prisma.galleryActivity.count({ where: { projectId: id, type: "OPENED" } }),
    prisma.galleryActivity.count({ where: { projectId: id, type: { in: ["DOWNLOADED", "DOWNLOADED_ALL"] } } }),
    getRemovalState(id),
    areOriginalsOn() ? prisma.projectImage.aggregate({ _sum: { originalBytes: true } }) : null,
  ]);
  const clientName = clientNameOf(project.client);
  const origin = process.env.NEXTAUTH_URL?.replace(/\/$/, "") || "";
  const tab = context.query.tab as Tab;

  return {
    props: {
      project: {
        id: project.id,
        title: project.title,
        description: project.description,
        photoMinimum: project.photoMinimum,
        photoLimit: project.photoLimit,
        dueDate: toDateInput(project.dueAt),
        remindClient: project.remindClient,
        closeDate: toDateInput(project.closesAt),
        status: project.status,
        client: project.client,
        shootDate: toDateInput(project.shootDate),
        shootType: project.shootType,
        location: project.location,
        shareUrl: project.shareSlug ? `${origin}/g/${project.shareSlug}` : null,
        codeActive: Boolean(project.accessCodeHash),
      },
      photos: await Promise.all(
        images.map(async (image) => {
          const imageUrl = await getDisplayUrl(image.imagePath, "/bg.jpg");
          return {
            id: image.id,
            imageUrl,
            thumbUrl: getThumbnailUrl(imageUrl),
            downloadUrl: image.imagePath ? `/api/photos/download?id=${image.id}` : "",
            removed: image.imagePath === "",
            filename: image.filename,
            downloadable: image.downloadable,
            status: image.status,
            sectionId: image.sectionId,
            favourite: image.favorites.length > 0,
            label: (image.labels[0]?.color as LabelColor | undefined) ?? null,
            comments: image.comments.map((comment) => ({ id: comment.id, message: comment.message, createdAt: comment.createdAt.toISOString(), fromStudio: comment.userId !== userId })),
          };
        }),
      ),
      sections: project.sections,
      clients: project.status === "DRAFT" ? await prisma.user.findMany({ where: { role: "CLIENT", active: true }, select: { id: true, name: true, email: true }, orderBy: { createdAt: "desc" } }) : [],
      removal,
      originalBytes: stored ? stored._sum.originalBytes ?? 0 : null,
      album: project.album ? await toAlbumItem(project.album, userId) : null,
      cover: { photoId: project.coverImageId, style: project.coverStyle, focusX: project.coverFocusX, focusY: project.coverFocusY },
      collections: project.collections.map(({ photos, ...collection }) => ({ ...collection, photoIds: photos.map((photo) => photo.photoId) })),
      activity: {
        lastOpened: events.find((event) => event.type === "OPENED")?.createdAt.toISOString() ?? null,
        visits,
        downloads,
        items: describeActivity(
          [
            ...events.map((event) => ({ id: event.id, type: event.type, detail: event.detail, at: event.createdAt })),
            ...images.flatMap((image) =>
              image.comments.filter((comment) => comment.userId === userId).map((comment) => ({ id: comment.id, type: "COMMENTED" as const, detail: comment.message, at: comment.createdAt })),
            ),
            ...uploads.map((upload) => ({ id: upload.id, type: "SENT_PHOTOS" as const, detail: upload.note, at: upload.createdAt })),
            ...(selection?.submittedAt ? [{ id: selection.id, type: "SENT_SELECTION" as const, at: selection.submittedAt }] : []),
          ],
          clientName,
        ).slice(0, 100),
      },
      // Newest first on screen, but numbered in the order the client sent them.
      requests: await Promise.all(
        uploads.map((upload, index) =>
          toClientUploadItem({ ...upload, filename: requestPhotoName(project.client?.name ?? null, project.title, uploads.length - index, upload.imagePath) }),
        ),
      ),
      selection: selection
        ? {
            id: selection.id,
            notes: selection.notes,
            approvalStatus: selection.approvalStatus,
            submittedAt: selection.submittedAt?.toISOString() ?? null,
          }
        : null,
      initialTab: TABS.includes(tab) ? tab : "photos",
    },
  };
};
