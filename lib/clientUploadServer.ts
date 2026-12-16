import type { ClientUpload } from "@prisma/client";
import type { ClientUploadItem } from "./clientUploads";
import { getDisplayUrl, getDownloadUrl, getThumbnailUrl } from "./storage";

/** Database row → what the gallery and studio screens render. */
export async function toClientUploadItem(upload: ClientUpload): Promise<ClientUploadItem> {
  const imageUrl = await getDisplayUrl(upload.imagePath, "/bg.jpg");
  return {
    id: upload.id,
    imageUrl,
    thumbUrl: getThumbnailUrl(imageUrl, 600),
    downloadUrl: getDownloadUrl(upload.imagePath, upload.filename),
    filename: upload.filename,
    kind: upload.kind,
    note: upload.note,
    status: upload.status,
    createdAt: upload.createdAt.toISOString(),
  };
}
