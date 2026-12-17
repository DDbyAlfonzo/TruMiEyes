export type AlbumStatus = "DRAFT" | "SENT" | "CHANGES" | "APPROVED";
export type AlbumNote = { id: string; message: string; done: boolean; fromStudio: boolean; createdAt: string };
export type AlbumPageItem = { id: string; imageUrl: string; thumbUrl: string; filename: string; position: number; notes: AlbumNote[] };
export type AlbumItem = { status: AlbumStatus; version: number; sentAt: string | null; answeredAt: string | null; pages: AlbumPageItem[] };

export const MAX_ALBUM_PAGES = 120;
export const MAX_ALBUM_NOTE = 1000;

/** The client's own notes the studio hasn't dealt with yet. */
export const openNotes = (pages: Pick<AlbumPageItem, "notes">[]) => pages.reduce((total, page) => total + page.notes.filter((note) => !note.done && !note.fromStudio).length, 0);

/** Pages stay still while the client is looking, so what they approve is what they saw. */
export const canEditAlbum = (status: AlbumStatus) => status === "DRAFT" || status === "CHANGES";
/** The client answers only while it's with them. */
export const canAnswerAlbum = (status: AlbumStatus) => status === "SENT";
