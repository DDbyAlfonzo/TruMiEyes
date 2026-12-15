/**
 * DEMO ONLY: answers the app's API calls from the sample data in demoStore, so /demo pages run the real
 * screens without a database. Any 6-digit code ending in 1 is "wrong"; anything else opens the gallery.
 */
import { clientOf, demoState, saveDemo, type DemoPhoto, type DemoProject } from "./demoStore";
import { setPhotoUploader } from "./uploadClient";
import { zipFiles } from "./demoZip";

let installed = false;
const newId = () => Math.random().toString(36).slice(2, 10);

const findPhoto = (id: string): { project?: DemoProject; photo?: DemoPhoto } => {
  for (const project of demoState().projects) {
    const photo = project.photos.find((item) => item.id === id);
    if (photo) return { project, photo };
  }
  return {};
};

/** Shrinks a chosen photo so it can be kept in this tab. Nothing leaves the device. */
async function shrink(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error(`This browser can't open ${file.name} in the demo. Try a JPG or PNG.`);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.78);
}

type Body = Record<string, any>;
type Reply = [body: unknown, status?: number];

async function answer(path: string, method: string, body: Body): Promise<Reply> {
  const state = demoState();
  const project = state.projects.find((item) => item.id === body.projectId);
  const isStudio = window.location.pathname.startsWith("/demo/admin") || window.location.pathname === "/demo/login";

  if (path === "/api/auth/session") {
    const user = state.users.find((item) => item.id === (isStudio ? "studio" : "thandi")) || state.users[0];
    return [{ user: { name: user.name, email: user.email, role: user.role, id: user.id }, expires: "2099-01-01" }];
  }
  if (path === "/api/auth/csrf") return [{ csrfToken: "demo" }];
  if (path === "/api/auth/providers") {
    const provider = (id: string) => ({ id, name: id, type: "credentials", signinUrl: `/api/auth/signin/${id}`, callbackUrl: `/api/auth/callback/${id}` });
    return [{ gallery: provider("gallery"), credentials: provider("credentials") }];
  }
  if (path === "/api/auth/callback/credentials") return [{ url: `${window.location.origin}/demo/admin` }];
  if (path === "/api/auth/callback/gallery") {
    return String(body.code || "").endsWith("1")
      ? [{ url: `${window.location.origin}/api/auth/error?error=CredentialsSignin` }, 401]
      : [{ url: `${window.location.origin}/demo/gallery` }];
  }
  if (path === "/api/auth/signout") return [{ url: String(body.callbackUrl || "/demo/login") }];
  if (path === "/api/auth/request-reset") return [{ error: "Password reset is off in the demo. Any email and password signs you in." }, 503];

  if (path === "/api/favorites" || path === "/api/labels" || path === "/api/comments") {
    const { photo } = findPhoto(body.photoId);
    if (!photo) return [{ error: "Photo not available." }, 404];
    if (path === "/api/favorites") photo.favourite = method === "POST";
    if (path === "/api/labels") photo.label = body.color;
    if (path === "/api/comments") {
      const comment = { id: newId(), message: String(body.message), createdAt: new Date().toISOString() };
      photo.comments = [...photo.comments, comment];
      return [comment, 201];
    }
    return [{ ok: true }];
  }
  if (path === "/api/selections" && project) {
    project.selection = { id: project.selection?.id || newId(), notes: body.notes || null, approvalStatus: "SUBMITTED", submittedAt: new Date().toISOString() };
    if (project.status === "IN_REVIEW") project.status = "SHARED";
    return [project.selection];
  }
  if (path === "/api/client-uploads") {
    if (method === "DELETE") {
      state.projects.forEach((item) => (item.uploads = item.uploads.filter((upload) => upload.id !== body.id)));
      return [{ ok: true }];
    }
    if (!project) return [{ error: "Gallery not found." }, 404];
    const upload = {
      id: newId(),
      imageUrl: body.imagePath,
      thumbUrl: body.imagePath,
      downloadUrl: body.imagePath,
      filename: body.filename,
      kind: body.kind,
      note: String(body.note || "").trim() || null,
      status: "NEW" as const,
      createdAt: new Date().toISOString(),
    };
    project.uploads = [upload, ...project.uploads];
    return [upload, 201];
  }
  if (path === "/api/downloads" && project) {
    const photos = project.photos.filter((photo) => photo.downloadable && photo.status !== "HIDDEN");
    if (photos.length === 0) return [{ error: "There are no photos to download yet." }, 400];
    return [{ url: await zipFiles(photos.map((photo) => ({ name: photo.filename, url: photo.src }))) }];
  }

  if (path === "/api/admin/images") {
    if (method === "DELETE") {
      const { project: owner } = findPhoto(body.photoId);
      if (owner) owner.photos = owner.photos.filter((photo) => photo.id !== body.photoId);
      return [{ ok: true }];
    }
    if (!project) return [{ error: "Gallery not found." }, 404];
    if (method === "PATCH") {
      project.photos.forEach((photo) => (photo.downloadable = body.downloadable));
      return [{ count: project.photos.length }];
    }
    const photo: DemoPhoto = {
      id: newId(),
      src: body.imagePath,
      filename: body.filename,
      downloadable: true,
      status: "CLIENT_REVIEW",
      favourite: false,
      label: null,
      comments: [],
    };
    project.photos = [...project.photos, photo];
    return [{ ...photo, imageUrl: photo.src, thumbUrl: photo.src }, 201];
  }
  if (path === "/api/admin/image-status") {
    const { photo } = findPhoto(body.photoId);
    if (photo) Object.assign(photo, { status: body.status, downloadable: body.downloadable });
    return [{ ok: true }];
  }
  if (path === "/api/admin/client-uploads") {
    state.projects.forEach((item) => item.uploads.forEach((upload) => upload.id === body.id && (upload.status = body.status)));
    return [{ ok: true }];
  }
  if (path === "/api/admin/project-status" && project) {
    project.status = body.status;
    project.requestMessage = body.status === "IN_REVIEW" ? body.requestMessage || null : null;
    return [{ warning: null }];
  }
  if (path === "/api/admin/selection-status") {
    const owner = state.projects.find((item) => item.selection?.id === body.selectionId);
    if (owner?.selection) {
      owner.selection.approvalStatus = body.approvalStatus;
      owner.status = body.projectStatus;
      owner.requestMessage = body.projectStatus === "IN_REVIEW" ? body.requestMessage || null : null;
    }
    return [{ warning: null }];
  }
  if (path === "/api/admin/gallery-access" && project) {
    project.codeActive = method === "POST";
    return [{ url: `${window.location.origin}/demo`, code: "123456" }];
  }
  if (path === "/api/admin/projects") {
    const created: DemoProject = {
      id: newId(),
      title: body.title,
      description: body.description || null,
      clientId: body.clientId,
      status: "DRAFT",
      requestMessage: null,
      createdAt: new Date().toISOString(),
      codeActive: false,
      photos: [],
      uploads: [],
      selection: null,
    };
    state.projects = [created, ...state.projects];
    return [created, 201];
  }
  if (path === "/api/admin/users") {
    const email = String(body.email).trim().toLowerCase();
    if (state.users.some((user) => user.email === email)) return [{ error: "A user with this email already exists." }, 409];
    const user = { id: newId(), name: body.name || null, email, role: body.role, active: true, createdAt: new Date().toISOString() };
    state.users = [user, ...state.users];
    return [{ ...user, temporaryPassword: "Demo-only-password" }, 201];
  }
  if (path.startsWith("/api/admin/users/")) {
    const id = path.split("/").pop();
    const user = state.users.find((item) => item.id === id);
    if (!user) return [{ error: "User not found." }, 404];
    if (method === "DELETE") {
      if (state.projects.some((item) => item.clientId === id)) {
        user.active = false;
        return [{ deleted: false, message: `${user.name || user.email} can no longer sign in. Their galleries are kept.` }];
      }
      state.users = state.users.filter((item) => item.id !== id);
      return [{ deleted: true }];
    }
    if (body.action === "reset-password") {
      user.active = true;
      return [{ temporaryPassword: "Demo-only-password" }];
    }
    Object.assign(user, body);
    return [user];
  }
  if (path === "/api/admin/account") {
    const studio = state.users.find((user) => user.id === "studio");
    if (studio) Object.assign(studio, { name: body.name, email: body.email });
    return [{ ok: true }];
  }
  return [{ ok: true }];
}

export function installDemoMocks() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const realFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = new URL(url, window.location.origin).pathname;
    if (!path.startsWith("/api/")) return realFetch(input, init);

    let body: Body = {};
    if (init?.body instanceof URLSearchParams) body = Object.fromEntries(init.body);
    else if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = Object.fromEntries(new URLSearchParams(init.body));
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
    const [reply, status = 200] = await answer(path, (init?.method || "GET").toUpperCase(), body);
    saveDemo();
    return new Response(JSON.stringify(reply), { status, headers: { "Content-Type": "application/json" } });
  };

  setPhotoUploader(async (file, _target, onProgress) => {
    for (const progress of [15, 40, 70, 90]) {
      onProgress(progress);
      await new Promise((resolve) => setTimeout(resolve, 160));
    }
    const path = await shrink(file);
    onProgress(100);
    return { path, filename: file.name };
  });
}

export { clientOf };
