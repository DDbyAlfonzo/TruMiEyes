import { X } from "lucide-react";
import type { QueuedPhoto } from "../lib/usePhotoUploads";

type UploadQueueProps = { queue: QueuedPhoto[]; onRemove: (id: string) => void };

export function UploadQueue({ queue, onRemove }: UploadQueueProps) {
  if (queue.length === 0) return null;
  return (
    <ul className="divide-y divide-hairline rounded-xl border border-hairline bg-white" aria-label="Photos to upload">
      {queue.map((item) => (
        <li key={item.id} className="flex items-center gap-3 p-2.5">
          <span className="h-12 w-12 shrink-0 overflow-hidden rounded-md bg-stone">
            {/* HEIC can't be previewed in every browser; the plain tile stays when it fails. */}
            <img
              src={item.previewUrl}
              alt=""
              className="h-full w-full object-cover"
              onError={(event) => {
                event.currentTarget.style.visibility = "hidden";
              }}
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-trumi-ink">{item.file.name}</span>
            {item.stage === "uploading" && (
              <span
                role="progressbar"
                aria-label={`Uploading ${item.file.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={item.progress}
                className="mt-2 block h-1 overflow-hidden rounded-full bg-hairline"
              >
                <span className="block h-full rounded-full bg-trumi-ink transition-[width] duration-200" style={{ width: `${item.progress}%` }} />
              </span>
            )}
            {item.stage === "failed" && <span className="mt-0.5 block text-[13px] leading-5 text-trumi-red-deep">{item.message}</span>}
            {item.stage === "ready" && <span className="text-[13px] text-ink-soft">{item.file.size < 1048576 ? `${Math.ceil(item.file.size / 1024)} KB` : `${(item.file.size / 1048576).toFixed(1)} MB`}</span>}
          </span>
          {item.stage !== "uploading" && (
            <button
              type="button"
              onClick={() => onRemove(item.id)}
              aria-label={`Remove ${item.file.name}`}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-paper hover:text-trumi-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40"
            >
              <X size={16} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
