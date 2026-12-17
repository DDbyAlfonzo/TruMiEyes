import type { Album, AlbumComment, AlbumPage } from "@prisma/client";
import type { AlbumItem } from "./album";
import { getDisplayUrl, getThumbnailUrl } from "./storage";

type Row = Album & { pages: (AlbumPage & { comments: AlbumComment[] })[] };

export const albumInclude = { pages: { orderBy: { position: "asc" as const }, include: { comments: { orderBy: { createdAt: "asc" as const } } } } };

/** Database rows → what both the studio and the client screens show. */
export async function toAlbumItem(album: Row, clientId: string | null): Promise<AlbumItem> {
  return {
    status: album.status,
    version: album.version,
    sentAt: album.sentAt?.toISOString() ?? null,
    answeredAt: album.answeredAt?.toISOString() ?? null,
    pages: await Promise.all(
      album.pages.map(async (page) => {
        const full = await getDisplayUrl(page.imagePath, "/bg.jpg");
        return {
          id: page.id,
          imageUrl: getThumbnailUrl(full, 2400),
          thumbUrl: getThumbnailUrl(full, 700),
          filename: page.filename,
          position: page.position,
          notes: page.comments.map((comment) => ({
            id: comment.id,
            message: comment.message,
            done: comment.done,
            fromStudio: comment.userId !== clientId,
            createdAt: comment.createdAt.toISOString(),
          })),
        };
      }),
    ),
  };
}
