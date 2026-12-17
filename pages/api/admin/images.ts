import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { prisma } from "../../../lib/prisma";
import { checkOriginal, deleteOriginal, isOwnOriginal } from "../../../lib/originals";
import { stopRemovalForNewPhotos } from "../../../lib/removalServer";
import { deleteStoredImage, getDisplayUrl, getThumbnailUrl } from "../../../lib/storage";
import { notifyClient } from "../../../lib/notify";
import { MAX_ORIGINAL_MB, PROJECT_FOLDER, isOwnUpload } from "../../../lib/uploadRules";

/**
 * POST   { projectId, imagePath, filename, originalKey?, sectionId? } → adds an uploaded photo to a gallery.
 * PATCH  { projectId, downloadable } → allows or stops downloads for the whole gallery.
 * DELETE { photoId } → removes a photo with its favourites, labels and comments.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return res.status(401).json({ error: "Please sign in again." });

  const text = (key: string) => (typeof req.body?.[key] === "string" ? (req.body[key] as string).trim() : "");

  if (req.method === "POST") {
    const projectId = text("projectId");
    const imagePath = text("imagePath");
    const filename = text("filename").slice(0, 200);
    if (!projectId || !filename || !isOwnUpload(imagePath, process.env.CLOUDINARY_CLOUD_NAME, PROJECT_FOLDER)) {
      return res.status(400).json({ error: "Upload the photo again, then add it to the gallery." });
    }
    const project = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { id: true } });
    if (!project) return res.status(404).json({ error: "Gallery not found." });

    const originalKey = text("originalKey") || null;
    let originalBytes: number | null = null;
    if (originalKey) {
      const checked = isOwnOriginal(originalKey, projectId) ? await checkOriginal(originalKey) : null;
      if (checked === "too-big") return res.status(400).json({ error: `${filename} is over ${MAX_ORIGINAL_MB} MB. Export a smaller copy and try again.` });
      if (checked === null) return res.status(400).json({ error: "The full-size photo didn't arrive. Upload it again." });
      originalBytes = checked;
    }

    // A section deleted while photos upload doesn't lose the photo: it just has no section.
    const section = text("sectionId") ? await prisma.gallerySection.findFirst({ where: { id: text("sectionId"), projectId }, select: { id: true } }) : null;
    // Trying again after a dropped connection finds the photo that was already added.
    const added = originalKey ? await prisma.projectImage.findUnique({ where: { originalKey } }) : null;
    const image =
      added ??
      (await prisma.projectImage.create({
        data: { projectId, imagePath, filename, originalKey, originalBytes, sectionId: section?.id ?? null, status: "CLIENT_REVIEW", downloadable: true },
      }));
    await stopRemovalForNewPhotos(projectId);
    await notifyClient({ type: "PHOTOS", projectId });
    const imageUrl = await getDisplayUrl(image.imagePath, "/bg.jpg");
    return res.status(201).json({ ...image, imageUrl, thumbUrl: getThumbnailUrl(imageUrl) });
  }

  if (req.method === "PATCH") {
    const projectId = text("projectId");
    if (!projectId || typeof req.body?.downloadable !== "boolean") {
      return res.status(400).json({ error: "Choose whether downloads are allowed." });
    }
    const { count } = await prisma.projectImage.updateMany({
      where: { projectId },
      data: { downloadable: req.body.downloadable },
    });
    if (req.body.downloadable && (await prisma.projectImage.count({ where: { projectId, savedAt: null, imagePath: { not: "" } } })) > 0) {
      await prisma.clientProject.updateMany({ where: { id: projectId }, data: { removeAt: null } });
    }
    return res.status(200).json({ count });
  }

  if (req.method === "DELETE") {
    const photoId = text("photoId");
    const photo = await prisma.projectImage.findUnique({ where: { id: photoId }, select: { imagePath: true, originalKey: true, projectId: true } });
    if (!photo) return res.status(404).json({ error: "That photo is already gone." });
    await prisma.$transaction([
      prisma.photoFavorite.deleteMany({ where: { photoId } }),
      prisma.photoComment.deleteMany({ where: { photoId } }),
      prisma.photoLabel.deleteMany({ where: { photoId } }),
      prisma.selectedImage.deleteMany({ where: { projectImageId: photoId } }),
      prisma.projectImage.delete({ where: { id: photoId } }),
    ]);
    await Promise.all([deleteStoredImage(photo.imagePath), deleteOriginal(photo.originalKey)]);
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
