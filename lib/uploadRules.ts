/** Cloudinary's limit on the free plan. Raise it when the plan changes, or uploads fail with a confusing error. */
export const MAX_UPLOAD_MB = 10;
export const ACCEPTED_FORMATS = ["jpg", "jpeg", "png", "webp", "heic", "heif"];
export const ACCEPT_ATTRIBUTE = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

export const PROJECT_FOLDER = "trumieyes/project-images";
export const clientUploadFolder = (projectId: string) => `trumieyes/client-uploads/${projectId}`;

/** Returns a message when a file can't be uploaded, or null when it's fine. */
export function checkPhotoFile(file: { name: string; size: number }) {
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  if (!ACCEPTED_FORMATS.includes(extension)) return `${file.name} isn't a photo we can use. Choose a JPG, PNG, WebP or HEIC.`;
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `${file.name} is over ${MAX_UPLOAD_MB} MB. Export a smaller copy and try again.`;
  return null;
}

/** "https://res.cloudinary.com/x/image/upload/v17/trumieyes/a/b.jpg" → "trumieyes/a/b" */
export function publicIdFromUrl(url: string) {
  const match = url.match(/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/(?:v\d+\/)?(.+)\.[a-z0-9]+$/i);
  return match ? decodeURIComponent(match[1]) : null;
}

/** True only for a photo in our own Cloudinary account, inside the expected folder. */
export function isOwnUpload(url: string, cloudName: string | undefined, folder: string) {
  if (!cloudName || !url.startsWith(`https://res.cloudinary.com/${cloudName}/image/upload/`)) return false;
  const publicId = publicIdFromUrl(url);
  return Boolean(publicId && publicId.startsWith(`${folder}/`) && !publicId.includes(".."));
}
