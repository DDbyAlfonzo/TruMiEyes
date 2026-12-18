import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { ProjectImageStatus } from "@prisma/client";
import { authOptions } from "./auth/[...nextauth]";
import { prisma } from "../../lib/prisma";
import { notifyStudio } from "../../lib/notify";
import { canClientAccessProject, canClientAsk } from "../../lib/workflowRules";

const visiblePhotoStatuses = new Set<ProjectImageStatus>([
  "CLIENT_REVIEW",
  "APPROVED",
]);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "CLIENT") {
    return res.status(401).json({ error: "Unauthorized" });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const userId = session.user.id as string;
  const photoId = typeof req.body.photoId === "string" ? req.body.photoId : "";
  const message = typeof req.body.message === "string" ? req.body.message.trim() : "";

  if (!photoId || !message) {
    return res.status(400).json({ error: "Choose a photo and add a comment." });
  }

  if (message.length > 1000) {
    return res.status(400).json({ error: "Keep your note under 1000 characters." });
  }

  const photo = await prisma.projectImage.findUnique({
    where: { id: photoId },
    include: { project: { select: { id: true, clientId: true, status: true, closesAt: true } } },
  });

  if (
    !photo ||
    !visiblePhotoStatuses.has(photo.status) ||
    !canClientAccessProject({
      sessionUserId: userId,
      sessionGalleryId: session.user.galleryId,
      projectId: photo.projectId,
      projectClientId: photo.project.clientId,
      projectStatus: photo.project.status,
      closesAt: photo.project.closesAt,
    })
  ) {
    return res.status(403).json({ error: "Photo not available." });
  }
  if (!canClientAsk(photo.project.status)) {
    return res.status(403).json({ error: "This gallery has been delivered, so it doesn't take new comments." });
  }

  const comment = await prisma.photoComment.create({
    data: {
      userId,
      photoId,
      galleryId: photo.projectId,
      message,
    },
  });

  await notifyStudio({ type: "COMMENT", projectId: photo.projectId, detail: message });
  return res.status(201).json(comment);
}
