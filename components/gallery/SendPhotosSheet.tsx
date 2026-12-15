import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { readApiJson } from "../../lib/clientApi";
import { MAX_NOTE_LENGTH, UPLOAD_KINDS, UPLOAD_STATUSES, uploadKindName, validateUploadRequest, type ClientUploadItem, type ClientUploadKind } from "../../lib/clientUploads";
import { usePhotoUploads } from "../../lib/usePhotoUploads";
import { cn } from "../../lib/utils";
import { PhotoDropzone } from "../PhotoDropzone";
import { UploadQueue } from "../UploadQueue";
import { Modal, StudioButton, fieldClass } from "../studio/ui";

type SendPhotosSheetProps = {
  projectId: string;
  studioName: string;
  uploads: ClientUploadItem[];
  onSent: (upload: ClientUploadItem) => void;
  onRemoved: (id: string) => void;
  onClose: () => void;
};

const clientStatus = Object.fromEntries(UPLOAD_STATUSES.map((status) => [status.id, status.client]));

/** Clients send the studio their own photos, with what they'd like done. */
export function SendPhotosSheet({ projectId, studioName, uploads, onSent, onRemoved, onClose }: SendPhotosSheetProps) {
  const { queue, running, add, remove, run } = usePhotoUploads({ purpose: "client", projectId });
  const [kind, setKind] = useState<ClientUploadKind>("PRINT");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const active = UPLOAD_KINDS.find((item) => item.id === kind) || UPLOAD_KINDS[0];

  const send = async () => {
    const problem = validateUploadRequest({ kind, note });
    setError(problem || "");
    if (problem) return;
    const { saved, failed } = await run(async ({ path, filename }) => {
      const upload = await readApiJson<ClientUploadItem>(
        await fetch("/api/client-uploads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectId, imagePath: path, filename, kind, note }),
        }),
        `Couldn't send ${filename}.`,
      );
      onSent(upload);
    });
    if (saved > 0) toast.success(`${saved} ${saved === 1 ? "photo" : "photos"} sent to ${studioName}.`);
    if (failed > 0) setError(`${failed === 1 ? "One photo" : `${failed} photos`} didn't send. Tap Send to try again.`);
    else setNote("");
  };

  const takeBack = async (upload: ClientUploadItem) => {
    setRemoving(upload.id);
    try {
      await readApiJson(
        await fetch("/api/client-uploads", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: upload.id }) }),
        "Couldn't remove this photo.",
      );
      onRemoved(upload.id);
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Couldn't remove this photo.");
    } finally {
      setRemoving(null);
    }
  };

  return (
    <Modal
      title={`Send photos to ${studioName}`}
      onClose={() => {
        if (running) toast("Your photos are still uploading.");
        else onClose();
      }}
    >
      <div className="space-y-5">
        <PhotoDropzone
          title={queue.length === 0 ? "Choose photos" : "Add more photos"}
          compact
          disabled={running}
          onFiles={(files) => {
            const { rejected } = add(files);
            rejected.forEach((message) => toast.error(message));
            setError("");
          }}
        />
        <UploadQueue queue={queue} onRemove={remove} />

        {queue.length > 0 && (
          <>
            <fieldset disabled={running}>
              <legend className="mb-2 text-sm font-semibold text-trumi-ink">What would you like done?</legend>
              <div className="flex flex-wrap gap-2">
                {UPLOAD_KINDS.map((item) => (
                  <label
                    key={item.id}
                    className={cn(
                      "inline-flex h-11 cursor-pointer items-center rounded-full border px-4 text-sm transition focus-within:ring-2 focus-within:ring-trumi-red/40",
                      kind === item.id ? "border-trumi-ink bg-trumi-ink text-white" : "border-hairline bg-white text-trumi-ink hover:border-trumi-ink",
                    )}
                  >
                    <input type="radio" name="upload-kind" value={item.id} checked={kind === item.id} onChange={() => setKind(item.id)} className="sr-only" />
                    {item.name}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="upload-note" className="mb-1.5 block text-sm font-semibold text-trumi-ink">
                Instructions{kind === "PRINT" && " (optional)"}
              </label>
              <textarea
                id="upload-note"
                rows={3}
                value={note}
                maxLength={MAX_NOTE_LENGTH}
                disabled={running}
                onChange={(event) => {
                  setNote(event.target.value);
                  setError("");
                }}
                placeholder={active.placeholder}
                aria-describedby={queue.length > 1 ? "upload-note-hint" : undefined}
                className={cn(fieldClass, "resize-none py-3 leading-6")}
              />
              {queue.length > 1 && (
                <p id="upload-note-hint" className="mt-1.5 text-[13px] leading-5 text-ink-soft">
                  All {queue.length} photos get the same instructions. Send them separately if they differ.
                </p>
              )}
            </div>
            {error && (
              <p role="alert" className="text-[15px] leading-6 text-trumi-red-deep">
                {error}
              </p>
            )}
            <StudioButton look="primary" className="h-12 w-full" onClick={send} disabled={running}>
              {running ? "Sending…" : `Send ${queue.length} ${queue.length === 1 ? "photo" : "photos"}`}
            </StudioButton>
          </>
        )}

        {uploads.length > 0 && (
          <section aria-labelledby="sent-photos" className="border-t border-hairline pt-5">
            <h3 id="sent-photos" className="text-sm font-semibold text-trumi-ink">
              Photos you've sent
            </h3>
            <ul className="mt-2 divide-y divide-hairline">
              {uploads.map((upload) => (
                <li key={upload.id} className="flex items-center gap-3 py-3">
                  <img src={upload.thumbUrl} alt={upload.filename} loading="lazy" className="h-14 w-14 shrink-0 rounded-md bg-stone object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-trumi-ink">{uploadKindName[upload.kind]}</span>
                    <span className="block truncate text-sm text-ink-soft">{upload.note || upload.filename}</span>
                  </span>
                  <span className="shrink-0 text-[13px] text-trumi-ink">{clientStatus[upload.status]}</span>
                  {upload.status === "NEW" && (
                    <button
                      type="button"
                      disabled={removing === upload.id}
                      onClick={() => takeBack(upload)}
                      aria-label={`Take back ${upload.filename}`}
                      className="-mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-stone hover:text-trumi-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40 disabled:opacity-50"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}
