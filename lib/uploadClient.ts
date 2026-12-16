import { readApiJson } from "./clientApi";

export type UploadResult = {
  path: string;
  filename: string;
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

export type PhotoUploadTarget = { purpose: "project" | "client"; projectId: string };
type PhotoUploader = (file: File, target: PhotoUploadTarget, onProgress: (progress: number) => void) => Promise<UploadResult>;

const uploadDirect: PhotoUploader = async (file, target, onProgress) => {
  const { uploadUrl, fields } = await readApiJson<{ uploadUrl: string; fields: Record<string, string> }>(
    await fetch("/api/upload-signature", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(target),
    }),
    "Couldn't start the upload. Please try again.",
  );

  return new Promise((resolve, reject) => {
    const form = new FormData();
    Object.entries(fields).forEach(([key, value]) => form.append(key, value));
    form.append("file", file);

    const request = new XMLHttpRequest();
    request.open("POST", uploadUrl);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.min(95, Math.round((event.loaded / event.total) * 100)));
    };
    request.onload = () => {
      let payload: { secure_url?: string; error?: { message?: string } } = {};
      try {
        payload = JSON.parse(request.responseText || "{}");
      } catch {
        // Handled below: no secure_url means it failed.
      }
      if (request.status >= 200 && request.status < 300 && payload.secure_url) {
        onProgress(100);
        resolve({ path: payload.secure_url, filename: file.name });
        return;
      }
      reject(new Error(payload.error?.message || `Couldn't upload ${file.name}. Please try again.`));
    };
    request.onerror = () => reject(new Error(`Couldn't upload ${file.name}. Check your connection and try again.`));
    onProgress(1);
    request.send(form);
  });
};

let uploader: PhotoUploader = uploadDirect;

/** Uploads one photo straight to storage and resolves with its stored path. */
export const uploadPhoto: PhotoUploader = (file, target, onProgress) => uploader(file, target, onProgress);

/** Swaps the upload transport, so the demo can run without storage. */
export const setPhotoUploader = (next: PhotoUploader) => {
  uploader = next;
};
