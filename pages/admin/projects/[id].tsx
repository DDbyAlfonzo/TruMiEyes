import { GetServerSideProps } from "next";
import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/router";
import { getServerSession } from "next-auth";
import { Check, Download, EyeOff, MessageCircle, Pencil, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { authOptions } from "../../api/auth/[...nextauth]";
import { prisma } from "../../../lib/prisma";
import { useAppPaths } from "../../../lib/appPaths";
import { readApiJson } from "../../../lib/clientApi";
import { PhotoColumns } from "../../../components/PhotoColumns";
import { UPLOAD_STATUSES, requestPhotoName, uploadKindName, type ClientUploadItem, type ClientUploadStatus } from "../../../lib/clientUploads";
import { toClientUploadItem } from "../../../lib/clientUploadServer";
import { labelByColor, type LabelColor } from "../../../lib/labels";
import { STATUS_NAMES } from "../../../lib/projectStatus";
import { getDisplayUrl, getDownloadUrl, getThumbnailUrl } from "../../../lib/storage";
import { usePhotoUploads } from "../../../lib/usePhotoUploads";
import type { AppApprovalStatus, AppProjectStatus } from "../../../lib/workflowRules";
import { PhotoDropzone } from "../../../components/PhotoDropzone";
import { UploadQueue } from "../../../components/UploadQueue";
import { HeartIcon } from "../../../components/gallery/icons";
import { CommentThread, type StudioComment } from "../../../components/studio/CommentThread";
import { GallerySettings, type GalleryDetails } from "../../../components/studio/GallerySettings";
import { ShareGallery } from "../../../components/studio/ShareGallery";
import { StudioHeading, StudioShell } from "../../../components/studio/StudioShell";
import { Confirm, Empty, Modal, PillTabs, StudioButton, Switch, buttonClass, fieldClass, selectClass } from "../../../components/studio/ui";
import { cn } from "../../../lib/utils";

type PhotoStatus = "HIDDEN" | "CLIENT_REVIEW" | "APPROVED";

export type StudioPhoto = {
  id: string;
  imageUrl: string;
  thumbUrl: string;
  downloadUrl: string;
  filename: string;
  downloadable: boolean;
  status: PhotoStatus;
  favourite: boolean;
  label: LabelColor | null;
  comments: StudioComment[];
};

export type StudioGalleryProps = {
  project: {
    id: string;
    title: string;
    description: string | null;
    photoLimit: number | null;
    status: AppProjectStatus;
    clientName: string;
    shareUrl: string | null;
    codeActive: boolean;
  };
  photos: StudioPhoto[];
  requests: ClientUploadItem[];
  selection: { id: string; notes: string | null; approvalStatus: AppApprovalStatus; submittedAt: string | null } | null;
  initialTab: Tab;
};

type Tab = "photos" | "picks" | "comments" | "requests";
const TABS: Tab[] = ["photos", "picks", "requests", "comments"];

const send = (url: string, method: string, body: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" });

export default function StudioGalleryPage({ project, photos: initialPhotos, requests: initialRequests, selection: initialSelection, initialTab }: StudioGalleryProps) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [photos, setPhotos] = useState(initialPhotos);
  const [requests, setRequests] = useState(initialRequests);
  const [deletingRequest, setDeletingRequest] = useState<ClientUploadItem | null>(null);
  const [selection, setSelection] = useState(initialSelection);
  const [status, setStatus] = useState(project.status);
  const [access, setAccess] = useState({ url: project.shareUrl, active: project.codeActive });
  const [sharing, setSharing] = useState(false);
  const [askingChanges, setAskingChanges] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [details, setDetails] = useState<GalleryDetails>({ title: project.title, description: project.description, photoLimit: project.photoLimit });
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const { admin } = useAppPaths();
  const [busy, setBusy] = useState(false);

  const picks = useMemo(() => photos.filter((photo) => photo.favourite), [photos]);
  const commented = useMemo(() => photos.filter((photo) => photo.comments.length > 0), [photos]);
  const open = photos.find((photo) => photo.id === openId);
  const newRequests = requests.filter((request) => request.status === "NEW").length;
  const selectionWaiting = selection?.approvalStatus === "SUBMITTED" && status !== "IN_REVIEW";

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
      toast.success(next === "DRAFT" ? "The client can't see this gallery any more." : `Status changed to ${STATUS_NAMES[next].toLowerCase()}.`);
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
      toast.success(downloadable ? "The client can download every photo." : "Downloads are off for this gallery.");
    });

  const moveRequest = (request: ClientUploadItem, next: ClientUploadStatus) =>
    attempt(async () => {
      await readApiJson(await send("/api/admin/client-uploads", "PATCH", { id: request.id, status: next }), "Couldn't update this request.");
      setRequests((prev) => prev.map((item) => (item.id === request.id ? { ...item, status: next } : item)));
    });

  const addReply = (photoId: string, comment: StudioComment) =>
    setPhotos((prev) => prev.map((item) => (item.id === photoId ? { ...item, comments: [...item.comments, comment] } : item)));

  const deleteRequest = (request: ClientUploadItem) =>
    attempt(async () => {
      await readApiJson(await send("/api/admin/client-uploads", "DELETE", { id: request.id }), "Couldn't delete this photo.");
      setRequests((prev) => prev.filter((item) => item.id !== request.id));
      setDeletingRequest(null);
      toast.success("Photo deleted.");
    });

  return (
    <StudioShell title={details.title}>
      <main className="mx-auto max-w-[1360px] px-4 pb-24 pt-8 md:px-10 md:pt-12">
        <p className="mb-3 truncate text-[15px] text-ink-soft">{project.clientName}</p>
        <StudioHeading title={details.title}>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <label className="sr-only" htmlFor="gallery-status">
              Gallery status
            </label>
            <select
              id="gallery-status"
              value={status}
              disabled={busy}
              onChange={(event) => changeStatus(event.target.value as AppProjectStatus)}
              className={cn(selectClass, "h-11 w-auto flex-1 rounded-full sm:flex-none")}
            >
              {(Object.keys(STATUS_NAMES) as AppProjectStatus[])
                // "Changes requested" needs a message, so it's set from the Picks tab.
                .filter((value) => value !== "IN_REVIEW" || status === "IN_REVIEW")
                .map((value) => (
                  <option key={value} value={value}>
                    {STATUS_NAMES[value]}
                  </option>
                ))}
            </select>
            <StudioButton className="w-11 px-0 sm:w-auto sm:px-5" onClick={() => setEditing(true)} aria-label="Edit gallery">
              <Pencil size={16} /> <span className="hidden sm:inline">Edit</span>
            </StudioButton>
            <StudioButton look="primary" onClick={() => setSharing(true)}>
              <Send size={16} /> Share
            </StudioButton>
          </div>
        </StudioHeading>
        {status === "DRAFT" && <p className="mt-4 text-[15px] text-ink-soft">Only the studio can see this gallery until you share it.</p>}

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
            ]}
          />
        </div>

        <div className="pt-6 md:pt-8">
          {tab === "photos" && (
            <PhotosTab
              projectId={project.id}
              photos={photos}
              busy={busy}
              onOpen={setOpenId}
              onAdded={(photo) => setPhotos((prev) => [...prev, photo])}
              onSetAllDownloads={setAllDownloads}
            />
          )}

          {tab === "picks" && (
            <>
              <SelectionPanel
                clientName={project.clientName}
                pickCount={picks.length}
                photoLimit={details.photoLimit}
                status={status}
                selection={selection}
                busy={busy}
                onApprove={approve}
                onAskForChanges={() => setAskingChanges(true)}
              />
              {picks.length > 0 && <PhotoGrid photos={picks} onOpen={setOpenId} className="mt-6" />}
            </>
          )}

          {tab === "comments" &&
            (commented.length === 0 ? (
              <Empty title="No comments yet" body={`When ${project.clientName} leaves a note on a photo, it shows up here.`} />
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
                      <CommentThread photoId={photo.id} clientName={project.clientName} comments={photo.comments} onReplied={(comment) => addReply(photo.id, comment)} />
                    </div>
                  </li>
                ))}
              </ul>
            ))}

          {tab === "requests" &&
            (requests.length === 0 ? (
              <Empty title="No requests yet" body={`Photos ${project.clientName} sends you to print or edit show up here.`} />
            ) : (
              <ul className="grid gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
                {requests.map((request) => (
                  <RequestCard key={request.id} request={request} busy={busy} onMove={(next) => moveRequest(request, next)} onDelete={() => setDeletingRequest(request)} />
                ))}
              </ul>
            ))}
        </div>
      </main>

      {open && <PhotoDialog photo={open} busy={busy} onClose={() => setOpenId(null)} onUpdate={(changes) => updatePhoto(open, changes)} onDelete={() => deletePhoto(open)} clientName={project.clientName} onReplied={(comment) => addReply(open.id, comment)} />}
      {deletingRequest && (
        <Confirm
          title="Delete this photo?"
          body={`${project.clientName} sent you this photo. Deleting it removes the photo and its instructions for both of you. You can't undo this.`}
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
          clientName={project.clientName}
          photoCount={photos.length}
          requestCount={requests.length}
          pickCount={picks.length}
          onSaved={(saved) => {
            setDetails(saved);
            setEditing(false);
          }}
          onDeleted={() => {
            toast.success(`${details.title} was deleted.`);
            void router.replace(admin);
          }}
          onClose={() => setEditing(false)}
        />
      )}
      {sharing && (
        <ShareGallery
          projectId={project.id}
          clientName={project.clientName}
          status={status}
          photoCount={photos.length}
          access={access}
          onAccessChange={setAccess}
          onShared={() => setStatus("SHARED")}
          onClose={() => setSharing(false)}
        />
      )}
      {askingChanges && <AskForChanges clientName={project.clientName} busy={busy} onSend={askForChanges} onClose={() => setAskingChanges(false)} />}
    </StudioShell>
  );
}

function PhotosTab({
  projectId,
  photos,
  busy,
  onOpen,
  onAdded,
  onSetAllDownloads,
}: {
  projectId: string;
  photos: StudioPhoto[];
  busy: boolean;
  onOpen: (id: string) => void;
  onAdded: (photo: StudioPhoto) => void;
  onSetAllDownloads: (allowed: boolean) => void;
}) {
  const { queue, running, add, remove, run } = usePhotoUploads({ purpose: "project", projectId });

  const save = async (file: { path: string; filename: string }) => {
    const saved = await readApiJson<Pick<StudioPhoto, "id" | "imageUrl" | "thumbUrl" | "filename" | "downloadable" | "status">>(
      await send("/api/admin/images", "POST", { projectId, imagePath: file.path, filename: file.filename }),
      `Couldn't add ${file.filename}.`,
    );
    onAdded({ ...saved, downloadUrl: file.path, favourite: false, label: null, comments: [] });
  };

  const upload = async (items?: Parameters<typeof run>[1]) => {
    const { saved, failed } = await run(save, items);
    if (saved > 0) toast.success(`${saved} ${saved === 1 ? "photo" : "photos"} added.`);
    if (failed > 0) toast.error(`${failed} ${failed === 1 ? "photo" : "photos"} didn't upload. Try again below.`);
  };

  const failed = queue.filter((item) => item.stage === "failed");

  return (
    <div className="space-y-6">
      <PhotoDropzone
        title={photos.length === 0 ? "Upload photos to this gallery" : "Upload more photos"}
        compact={photos.length > 0}
        disabled={running}
        onFiles={(files) => {
          const { added, rejected } = add(files);
          rejected.forEach((message) => toast.error(message));
          if (added.length > 0) void upload(added);
        }}
      />
      <UploadQueue queue={queue} onRemove={remove} />
      {failed.length > 0 && !running && (
        <StudioButton look="ink" onClick={() => upload(failed)}>
          Try {failed.length === 1 ? "that photo" : "those photos"} again
        </StudioButton>
      )}

      {photos.length > 0 && (
        <>
          <Switch label="Client can download photos" checked={photos.every((photo) => photo.downloadable)} disabled={busy} onChange={onSetAllDownloads} />
          <PhotoGrid photos={photos} onOpen={onOpen} />
        </>
      )}
    </div>
  );
}

function PhotoGrid({ photos, onOpen, className }: { photos: StudioPhoto[]; onOpen: (id: string) => void; className?: string }) {
  return (
    <PhotoColumns
      items={photos}
      className={className}
      render={(photo) => {
        const label = photo.label ? labelByColor[photo.label] : null;
        return (
          <div key={photo.id} className="mb-2 md:mb-3">
            <button
              type="button"
              onClick={() => onOpen(photo.id)}
              className="group relative block w-full overflow-hidden rounded-md bg-stone text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
            >
              <img
                src={photo.thumbUrl}
                alt={photo.filename}
                loading="lazy"
                decoding="async"
                className={cn("block min-h-[80px] w-full transition duration-700 ease-out group-hover:scale-[1.025]", photo.status === "HIDDEN" && "opacity-40")}
              />
              <span className="absolute inset-x-2 bottom-2 flex flex-wrap items-center gap-1.5">
                {photo.status === "HIDDEN" && (
                  <Badge>
                    <EyeOff size={13} /> Hidden
                  </Badge>
                )}
                {photo.favourite && (
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-trumi-red text-white">
                    <HeartIcon filled className="h-3.5 w-3.5" />
                    <span className="sr-only">Client's favourite</span>
                  </span>
                )}
                {label && (
                  <Badge>
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: label.swatch }} /> {label.name}
                  </Badge>
                )}
                {photo.comments.length > 0 && (
                  <Badge>
                    <MessageCircle size={13} /> {photo.comments.length}
                    <span className="sr-only">comments</span>
                  </Badge>
                )}
              </span>
            </button>
          </div>
        );
      }}
    />
  );
}

const Badge = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-white/95 px-2.5 text-[13px] font-semibold text-trumi-ink">{children}</span>
);

function SelectionPanel({
  clientName,
  pickCount,
  photoLimit,
  status,
  selection,
  busy,
  onApprove,
  onAskForChanges,
}: {
  clientName: string;
  pickCount: number;
  photoLimit: number | null;
  status: AppProjectStatus;
  selection: StudioGalleryProps["selection"];
  busy: boolean;
  onApprove: () => void;
  onAskForChanges: () => void;
}) {
  const waiting = selection?.approvalStatus === "SUBMITTED" && status !== "IN_REVIEW";
  const approved = selection?.approvalStatus === "APPROVED";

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
        {selection?.notes && (
          <div className="mt-4">
            <p className="text-sm font-semibold text-trumi-ink">Their note</p>
            <p className="mt-1 max-w-2xl whitespace-pre-wrap break-words text-[15px] leading-7 text-trumi-ink">{selection.notes}</p>
          </div>
        )}
      </div>
      {(waiting || approved) && (
        <div className="mt-5 flex shrink-0 flex-wrap gap-2 md:mt-0">
          <StudioButton onClick={onAskForChanges} disabled={busy}>
            Ask for changes
          </StudioButton>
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
        <a href={request.downloadUrl} download={request.filename} className={buttonClass("outline")} aria-label={`Download ${request.filename}`}>
          <Download size={16} /> Download
        </a>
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
          <div className="grid gap-1">
            <Switch label="Client can see it" checked={photo.status !== "HIDDEN"} disabled={busy} onChange={(visible) => onUpdate({ status: visible ? "CLIENT_REVIEW" : "HIDDEN" })} />
            <Switch label="Client can download it" checked={photo.downloadable} disabled={busy} onChange={(downloadable) => onUpdate({ downloadable })} />
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold text-trumi-ink">Comments</p>
            <CommentThread photoId={photo.id} clientName={clientName} comments={photo.comments} onReplied={onReplied} />
          </div>
          <StudioButton look="danger" onClick={() => setConfirming(true)} disabled={busy}>
            <Trash2 size={16} /> Delete photo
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
  const project = await prisma.clientProject.findUnique({ where: { id }, include: { client: { select: { id: true, name: true, email: true } } } });
  if (!project) return { notFound: true };

  const userId = project.clientId;
  const [images, uploads, selection] = await Promise.all([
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
  ]);
  const origin = process.env.NEXTAUTH_URL?.replace(/\/$/, "") || "";
  const tab = context.query.tab as Tab;

  return {
    props: {
      project: {
        id: project.id,
        title: project.title,
        description: project.description,
        photoLimit: project.photoLimit,
        status: project.status,
        clientName: project.client.name || project.client.email,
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
            downloadUrl: getDownloadUrl(image.imagePath, image.filename),
            filename: image.filename,
            downloadable: image.downloadable,
            status: image.status,
            favourite: image.favorites.length > 0,
            label: (image.labels[0]?.color as LabelColor | undefined) ?? null,
            comments: image.comments.map((comment) => ({ id: comment.id, message: comment.message, createdAt: comment.createdAt.toISOString(), fromStudio: comment.userId !== userId })),
          };
        }),
      ),
      // Newest first on screen, but numbered in the order the client sent them.
      requests: await Promise.all(
        uploads.map((upload, index) =>
          toClientUploadItem({ ...upload, filename: requestPhotoName(project.client.name, project.title, uploads.length - index, upload.imagePath) }),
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
