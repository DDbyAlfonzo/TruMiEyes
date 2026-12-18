import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth/[...nextauth]";
import { prisma } from "../../lib/prisma";
import { BOOKLETS_ENABLED } from "../../lib/features";
import { notifyStudio } from "../../lib/notify";
import { selectionSizeProblem } from "../../lib/pickRules";
import {
  canClientAccessProject,
  isSelectionLocked,
  validateSelectionChoices,
} from "../../lib/workflowRules";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "CLIENT") {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (req.method === "POST") {
    const { projectId, notes, selectedImageIds } = req.body;
    // `undefined` leaves any earlier booklet choice untouched while booklets are off.
    const selectedLayoutId = BOOKLETS_ENABLED ? req.body.selectedLayoutId : undefined;
    if (!projectId) {
      return res.status(400).json({ error: "Missing projectId" });
    }

    const project = await prisma.clientProject.findUnique({
      where: { id: projectId },
      select: {
        clientId: true,
        status: true,
        closesAt: true,
        photoLimit: true,
        photoMinimum: true,
        layouts: { select: { layoutId: true } },
        images: { where: { status: { in: ["CLIENT_REVIEW", "APPROVED"] } }, select: { id: true } },
      },
    });
    if (
      !project ||
      !canClientAccessProject({
        sessionUserId: session.user.id,
        sessionGalleryId: session.user.galleryId,
        projectId,
        projectClientId: project.clientId,
        projectStatus: project.status,
        closesAt: project.closesAt,
      })
    ) {
      return res.status(403).json({ error: "Project not available" });
    }

    const existing = await prisma.clientSelection.findFirst({
      where: { projectId, clientId: session.user?.id as string },
      include: { selectedImages: true },
    });

    if (isSelectionLocked(existing?.approvalStatus, project.status)) {
      return res.status(403).json({ error: "Selection locked" });
    }

    const normalizedImageIds: string[] = Array.isArray(selectedImageIds)
      ? [...new Set<string>(selectedImageIds.filter((id: unknown) => typeof id === "string"))]
      : [];
    const sizeProblem = selectionSizeProblem(normalizedImageIds.length, project);
    if (sizeProblem) return res.status(400).json({ error: sizeProblem });
    const validationError = validateSelectionChoices({
      selectedLayoutId,
      selectedImageIds: normalizedImageIds,
      allowedLayoutIds: project.layouts.map((item) => item.layoutId),
      allowedImageIds: project.images.map((image) => image.id),
    });

    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    const selection = await prisma.$transaction(async (tx) => {
      const savedSelection = existing
        ? await tx.clientSelection.update({
            where: { id: existing.id },
            data: {
              selectedLayoutId,
              notes,
              submittedAt: new Date(),
              approvalStatus: "SUBMITTED",
            },
          })
        : await tx.clientSelection.create({
            data: {
              projectId,
              clientId: session.user?.id as string,
              selectedLayoutId,
              notes,
              submittedAt: new Date(),
              approvalStatus: "SUBMITTED",
            },
          });

      await tx.selectedImage.deleteMany({ where: { selectionId: savedSelection.id } });

      if (normalizedImageIds.length > 0) {
        await tx.selectedImage.createMany({
          data: normalizedImageIds.map((imageId: string) => ({
            selectionId: savedSelection.id,
            projectImageId: imageId,
          })),
        });
      }

      await tx.photoFavorite.deleteMany({
        where: { userId: session.user?.id as string, galleryId: projectId },
      });

      if (normalizedImageIds.length > 0) {
        await tx.photoFavorite.createMany({
          data: normalizedImageIds.map((imageId: string) => ({
            userId: session.user?.id as string,
            galleryId: projectId,
            photoId: imageId,
          })),
          skipDuplicates: true,
        });
      }

      return savedSelection;
    });

    await notifyStudio({ type: "SELECTION", projectId, detail: typeof notes === "string" ? notes.trim() : null });
    return res.status(200).json(selection);
  }

  return res.status(405).json({ error: "Method not allowed" });
}
