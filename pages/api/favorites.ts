import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { ProjectImageStatus } from "@prisma/client";
import { authOptions } from "./auth/[...nextauth]";
import { prisma } from "../../lib/prisma";
import { limitReachedMessage } from "../../lib/photoLimit";
import { canClientAccessProject, isSelectionLocked } from "../../lib/workflowRules";

const visiblePhotoStatuses = new Set<ProjectImageStatus>([
  "CLIENT_REVIEW",
  "APPROVED",
]);

async function getClientPhoto(photoId: string, userId: string, galleryId: string | null | undefined) {
  const photo = await prisma.projectImage.findUnique({
    where: { id: photoId },
    include: { project: { select: { id: true, clientId: true, status: true, closesAt: true } } },
  });

  if (
    !photo ||
    !visiblePhotoStatuses.has(photo.status) ||
    !canClientAccessProject({
      sessionUserId: userId,
      sessionGalleryId: galleryId,
      projectId: photo.projectId,
      projectClientId: photo.project.clientId,
      projectStatus: photo.project.status,
      closesAt: photo.project.closesAt,
    })
  ) {
    return null;
  }

  return photo;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "CLIENT") {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const userId = session.user.id as string;
  const photoId =
    typeof req.body.photoId === "string"
      ? req.body.photoId
      : typeof req.query.photoId === "string"
        ? req.query.photoId
        : "";

  if (!photoId) {
    return res.status(400).json({ error: "Missing photoId." });
  }

  const photo = await getClientPhoto(photoId, userId, session.user.galleryId);
  if (!photo) {
    return res.status(403).json({ error: "Photo not available." });
  }

  const selection = await prisma.clientSelection.findFirst({
    where: { projectId: photo.projectId, clientId: userId },
    select: { approvalStatus: true },
  });
  if (isSelectionLocked(selection?.approvalStatus, photo.project.status)) {
    return res.status(403).json({
      error: photo.project.status === "COMPLETED" ? "This gallery has been delivered, so favourites can't be changed." : "Your selection was sent, so it can't be changed right now.",
    });
  }

  if (req.method === "POST") {
    const galleryId = photo.projectId;
    const full = await prisma.$transaction(async (tx) => {
      // Locks the gallery row, so two taps at once can't both take the last place.
      const [gallery] = await tx.$queryRaw<{ photoLimit: number | null }[]>`SELECT "photoLimit" FROM "ClientProject" WHERE "id" = ${galleryId} FOR UPDATE`;
      const limit = gallery?.photoLimit ?? null;
      if (limit !== null) {
        // Photos the studio has hidden don't use up a place, because the client can't remove them.
        const others = await tx.photoFavorite.count({
          where: { userId, galleryId, photoId: { not: photoId }, photo: { status: { in: [...visiblePhotoStatuses] } } },
        });
        if (others >= limit) return limit;
      }
      await tx.photoFavorite.upsert({
        where: { userId_photoId: { userId, photoId } },
        create: { userId, photoId, galleryId },
        update: {},
      });
      return null;
    });
    if (full !== null) return res.status(409).json({ error: limitReachedMessage(full) });
    return res.status(200).json({ ok: true });
  }

  if (req.method === "DELETE") {
    await prisma.photoFavorite.deleteMany({ where: { userId, photoId } });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
