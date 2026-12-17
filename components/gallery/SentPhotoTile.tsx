import { UPLOAD_STATUSES, uploadKindName, type ClientUploadItem } from "../../lib/clientUploads";

const clientStatus = Object.fromEntries(UPLOAD_STATUSES.map((status) => [status.id, status.client]));

/** A photo the client sent to the studio, with what they asked for and how far along it is. */
export function SentPhotoTile({ upload }: { upload: ClientUploadItem }) {
  return (
    <figure className="mb-5">
      <a
        href={upload.imageUrl}
        target="_blank"
        rel="noreferrer"
        className="block overflow-hidden rounded-md bg-stone focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
      >
        <img src={upload.thumbUrl} alt={`${uploadKindName[upload.kind]} request. Opens full size.`} loading="lazy" decoding="async" className="block min-h-[80px] w-full" />
      </a>
      <figcaption className="px-1 pt-2">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-[15px] font-semibold text-trumi-ink">{uploadKindName[upload.kind]}</span>
          <span className="shrink-0 text-[13px] text-ink-soft">{clientStatus[upload.status]}</span>
        </span>
        {upload.note && <span className="mt-0.5 line-clamp-2 break-words text-sm leading-5 text-ink-soft">{upload.note}</span>}
      </figcaption>
    </figure>
  );
}
