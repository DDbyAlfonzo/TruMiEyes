import { STUDIO_CONTACT_NAME } from "./studio";
export type ClientUploadKind = "PRINT" | "EDIT" | "OTHER";
export type ClientUploadStatus = "NEW" | "IN_PROGRESS" | "DONE";

export type ClientUploadItem = {
  id: string;
  imageUrl: string;
  thumbUrl: string;
  /** Original file, for the studio. */
  downloadUrl: string;
  filename: string;
  kind: ClientUploadKind;
  note: string | null;
  status: ClientUploadStatus;
  createdAt: string;
};

export const UPLOAD_KINDS: { id: ClientUploadKind; name: string; placeholder: string }[] = [
  { id: "PRINT", name: "Print", placeholder: "Size and how many, e.g. two A4 prints, matt" },
  { id: "EDIT", name: "Edit", placeholder: "What should change, e.g. brighten the faces" },
  { id: "OTHER", name: "Something else", placeholder: `Tell ${STUDIO_CONTACT_NAME} what you need` },
];

/** What clients can ask for now. Prints are off for the time being; old print requests still show by name. */
export const SENDABLE_KINDS = UPLOAD_KINDS.filter((kind) => kind.id !== "PRINT");

export const uploadKindName = Object.fromEntries(UPLOAD_KINDS.map((kind) => [kind.id, kind.name])) as Record<ClientUploadKind, string>;

export const UPLOAD_STATUSES: { id: ClientUploadStatus; studio: string; client: string }[] = [
  { id: "NEW", studio: "New", client: "Sent" },
  { id: "IN_PROGRESS", studio: "In progress", client: "In progress" },
  { id: "DONE", studio: "Done", client: "Done" },
];

export const MAX_UPLOADS_PER_GALLERY = 200;
export const MAX_NOTE_LENGTH = 1000;

export const isUploadKind = (value: unknown): value is ClientUploadKind => UPLOAD_KINDS.some((kind) => kind.id === value);
export const isUploadStatus = (value: unknown): value is ClientUploadStatus => UPLOAD_STATUSES.some((status) => status.id === value);

/** Edits and "something else" make no sense without instructions. */
export function validateUploadRequest({ kind, note }: { kind: unknown; note: string }) {
  if (!SENDABLE_KINDS.some((item) => item.id === kind)) return "Choose what you'd like done with the photo.";
  if (note.length > MAX_NOTE_LENGTH) return `Keep your note under ${MAX_NOTE_LENGTH} characters.`;
  if (kind !== "PRINT" && !note.trim()) return `Add a short note so ${STUDIO_CONTACT_NAME} knows what to do.`;
  return null;
}

const fileNamePart = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40);

/** "Alfonzo-Test-1-01.jpg". Phones call every camera photo "image.jpg", so the studio gets a name it can tell apart. */
export function requestPhotoName(clientName: string | null, galleryTitle: string, number: number, imagePath: string) {
  const extension = imagePath.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() || "jpg";
  return `${[fileNamePart(clientName || "") || "Client", fileNamePart(galleryTitle), String(number).padStart(2, "0")].filter(Boolean).join("-")}.${extension}`;
}
