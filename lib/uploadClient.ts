import { readApiJson } from "./clientApi";
import { markActive } from "./idle";
import { makeGalleryCopy } from "./galleryCopy";
import { withoutLocation } from "./stripLocation";

export type UploadResult = {
  path: string;
  filename: string;
  /** Set when the full-size file was stored too. */
  originalKey?: string;
};

type UploadErrorPayload = {
  error?: string;
  message?: string;
};

export function uploadFileWithProgress(
  file: File,
  onProgress: (progress: number) => void,
) {
  return new Promise<UploadResult>((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);

    const request = new XMLHttpRequest();
    request.open("POST", "/api/upload");

    request.upload.onprogress = (event) => {
      if (!event.lengthComputable) {
        onProgress(15);
        return;
      }
      onProgress(Math.min(95, Math.round((event.loaded / event.total) * 100)));
    };

    request.onload = () => {
      let payload: UploadResult | UploadErrorPayload = {};
      try {
        payload = JSON.parse(request.responseText || "{}");
      } catch {
        payload = {};
      }

      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve(payload as UploadResult);
        return;
      }

      reject(new Error(
        ("error" in payload && payload.error) ||
          ("message" in payload && payload.message) ||
          "Upload failed. Check your storage configuration and try again.",
      ));
    };

    request.onerror = () => {
      reject(new Error("Upload failed. Check your connection and try again."));
    };

    request.onabort = () => {
      reject(new Error("Upload cancelled."));
    };

    onProgress(1);
    request.send(formData);
  });
}

export type PhotoUploadTarget = { purpose: "project" | "client"; projectId: string; /** Also store the full-size file. */ originals?: boolean };
type PhotoUploader = (file: File, target: PhotoUploadTarget, onProgress: (progress: number) => void) => Promise<UploadResult>;

/** Sends one file and resolves with the answer, or null when it never got through. */
const transfer = (method: string, url: string, body: XMLHttpRequestBodyInit, onSent: (share: number) => void) =>
  new Promise<XMLHttpRequest | null>((resolve) => {
    const request = new XMLHttpRequest();
    request.open(method, url);
    request.upload.onprogress = (event) => {
      // A long upload isn't being away.
      markActive();
      if (event.lengthComputable) onSent(event.loaded / event.total);
    };
    request.onload = () => resolve(request);
    request.onerror = () => resolve(null);
    request.send(body);
  });

const uploadDirect: PhotoUploader = async (file, { purpose, projectId, originals }, onProgress) => {
  const { uploadUrl, fields, original } = await readApiJson<{ uploadUrl: string; fields: Record<string, string>; original: { uploadUrl: string; key: string } | null }>(
    await fetch("/api/upload-signature", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ purpose, projectId, original: originals ? file.name : undefined }),
    }),
    "Couldn't start the upload. Please try again.",
  );
  onProgress(1);

  // The copy first: if this browser can't make one, nothing has been sent yet.
  const copy = original ? await makeGalleryCopy(file) : file;
  const total = copy.size + (original ? file.size : 0);

  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  form.append("file", copy, file.name);
  const answer = await transfer("POST", uploadUrl, form, (share) => onProgress(Math.max(1, Math.round((share * copy.size * 95) / total))));
  if (!answer) throw new Error(`Couldn't upload ${file.name}. Check your connection and try again.`);
  let payload: { secure_url?: string; error?: { message?: string } } = {};
  try {
    payload = JSON.parse(answer.responseText || "{}");
  } catch {
    // Handled below: no secure_url means it failed.
  }
  if (answer.status < 200 || answer.status >= 300 || !payload.secure_url) throw new Error(payload.error?.message || `Couldn't upload ${file.name}. Please try again.`);

  if (original) {
    const stored = await transfer("PUT", original.uploadUrl, file, (share) => onProgress(Math.round(((copy.size + share * file.size) * 95) / total)));
    if (!stored) throw new Error(`Couldn't store the full-size ${file.name}. Check your connection. If it keeps happening, check the storage's CORS settings.`);
    if (stored.status < 200 || stored.status >= 300) throw new Error(`The full-size storage refused ${file.name}. Please try again.`);
  }
  onProgress(100);
  return { path: payload.secure_url, filename: file.name, originalKey: original?.key };
};

let uploader: PhotoUploader = uploadDirect;

/** Uploads one photo straight to storage and resolves with its stored path. Where it was taken is removed first. */
export const uploadPhoto: PhotoUploader = async (file, target, onProgress) => uploader(await withoutLocation(file), target, onProgress);

/** Swaps the upload transport, so the demo can run without storage. */
export const setPhotoUploader = (next: PhotoUploader) => {
  uploader = next;
};
