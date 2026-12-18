import { v2 as cloudinary } from "cloudinary";
import { ACCEPTED_FORMATS, publicIdFromUrl } from "./uploadRules";
import { reportProblem } from "./techAlert";

const hasCloudinaryConfig = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET,
);

let configured = false;

function configureCloudinary() {
  if (!hasCloudinaryConfig) {
    return false;
  }

  if (!configured) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    configured = true;
  }

  return true;
}

export function isStorageConfigured() {
  return configureCloudinary();
}

export async function uploadImage(filePath: string, filename: string) {
  if (!configureCloudinary()) {
    throw new Error("Cloudinary is not configured for production uploads.");
  }

  const result = await cloudinary.uploader.upload(filePath, {
    folder: "trumieyes/project-images",
    resource_type: "image",
    use_filename: true,
    unique_filename: true,
    overwrite: false,
    context: { filename },
  });

  return {
    secureUrl: result.secure_url,
    publicId: result.public_id,
  };
}

function isCloudinaryUrl(path: string) {
  return /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(path);
}

function applyCloudinaryTransform(path: string, transform: string) {
  if (!isCloudinaryUrl(path) || path.includes(`/${transform}/`)) {
    return path;
  }

  return path.replace("/image/upload/", `/image/upload/${transform}/`);
}

export async function getSignedUrl(path: string) {
  if (path.startsWith("/") || path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }

  throw new Error("Stored image path is not a Cloudinary URL.");
}

/** Shown in place of a photo whose file has been removed. */
const REMOVED_PHOTO = "/photo-removed.svg";

export async function getDisplayUrl(path: string, fallbackPath = "/bg.jpg") {
  if (path === "") return REMOVED_PHOTO;
  try {
    const url = await getSignedUrl(path);
    return applyCloudinaryTransform(url, "f_auto,q_auto");
  } catch (error) {
    reportProblem("[storage] Failed to resolve asset URL", path, error);
    return fallbackPath;
  }
}

/** Link that saves the original file, when Cloudinary has it. Pass the stored path, not a display URL, or the client gets a compressed copy. */
export function getDownloadUrl(path: string, filename?: string) {
  if (path === "") return "";
  // Cloudinary adds the extension itself and rejects dots and slashes in the attachment name.
  const name = filename?.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}_-]+/gu, "_");
  // fl_original skips the account's default compression, so clients and the studio get print-quality files.
  return applyCloudinaryTransform(path, `fl_original,fl_attachment${name ? `:${encodeURIComponent(name)}` : ""}`);
}

/**
 * Signs a direct browser → Cloudinary upload. Photos never pass through our server, so hosting
 * body limits (4.5 MB on Vercel) don't block full-size files, and the API secret stays private.
 */
export function signDirectUpload(folder: string) {
  if (!configureCloudinary()) return null;
  const params = {
    allowed_formats: ACCEPTED_FORMATS.join(","),
    folder,
    timestamp: Math.round(Date.now() / 1000),
    unique_filename: "true",
    use_filename: "true",
  };
  const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET as string);
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload`,
    fields: { ...params, timestamp: String(params.timestamp), api_key: process.env.CLOUDINARY_API_KEY as string, signature },
  };
}

/** Short-lived link to a zip of the original files. */
export function getZipUrl(paths: string[], name: string) {
  if (!configureCloudinary()) return null;
  const publicIds = paths.map(publicIdFromUrl).filter((id): id is string => Boolean(id));
  if (publicIds.length === 0) return null;
  return cloudinary.utils.download_zip_url({
    public_ids: publicIds,
    resource_type: "image",
    flatten_folders: true,
    target_public_id: name.replace(/[^\p{L}\p{N}_-]+/gu, "_") || "photos",
  });
}

/** True when the file is gone. Never throws: the caller decides whether a leftover file matters. */
export async function deleteStoredImage(path: string) {
  const publicId = publicIdFromUrl(path);
  if (!publicId) return true;
  if (!configureCloudinary()) return false;
  try {
    const { result } = await cloudinary.uploader.destroy(publicId, { resource_type: "image", invalidate: true });
    if (result === "ok" || result === "not found") return true;
    reportProblem("[storage] Failed to delete image", publicId, result);
  } catch (error) {
    reportProblem("[storage] Failed to delete image", publicId, error);
  }
  return false;
}

/** Width-capped variant for grids and filmstrips (Cloudinary only; other URLs pass through). */
export function getThumbnailUrl(path: string, width = 900) {
  return applyCloudinaryTransform(path, `c_limit,w_${width}`);
}
