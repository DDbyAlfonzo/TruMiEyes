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
  { id: "OTHER", name: "Something else", placeholder: "Tell the studio what you need" },
];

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

/** Edits and "something else" make no sense without instructions; a print can go without. */
export function validateUploadRequest({ kind, note }: { kind: unknown; note: string }) {
  if (!isUploadKind(kind)) return "Choose what you'd like done with the photo.";
  if (note.length > MAX_NOTE_LENGTH) return `Keep your note under ${MAX_NOTE_LENGTH} characters.`;
  if (kind !== "PRINT" && !note.trim()) return "Add a short note so the studio knows what to do.";
  return null;
}
