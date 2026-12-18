import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth/[...nextauth]";
import { prisma } from "../../lib/prisma";
import { MAX_UPLOADS_PER_GALLERY, isUploadKind, validateUploadRequest } from "../../lib/clientUploads";
import { notifyStudio } from "../../lib/notify";
import { startRemovalIfReady } from "../../lib/removalServer";
import { deleteStoredImage } from "../../lib/storage";
import { clientUploadFolder, isOwnUpload } from "../../lib/uploadRules";
import { toClientUploadItem } from "../../lib/clientUploadServer";
import { canClientAccessProject, canClientAsk } from "../../lib/workflowRules";
import { STUDIO_CONTACT_NAME } from "../../lib/studio";

/**
 * POST   { projectId, imagePath, filename, kind, note } → sends a photo to the studio.
 * DELETE { id } → takes it back, while the studio hasn't started on it.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "CLIENT") return res.status(401).json({ error: "Please sign in again." });
  const clientId = session.user.id;

  if (req.method === "POST") {
    const text = (key: string) => (typeof req.body?.[key] === "string" ? (req.body[key] as string).trim() : "");
    const projectId = text("projectId");
    const imagePath = text("imagePath");
    const filename = text("filename").slice(0, 200);
    const note = text("note");
    const kind = req.body?.kind;

    const invalid = validateUploadRequest({ kind, note });
    if (invalid || !isUploadKind(kind)) return res.status(400).json({ error: invalid });

    const project = await prisma.clientProject.findUnique({
      where: { id: projectId },
      select: { clientId: true, status: true, closesAt: true, _count: { select: { uploads: true } } },
    });
    if (
      !project ||
      !canClientAccessProject({ sessionUserId: clientId, sessionGalleryId: session.user.galleryId, projectId, projectClientId: project.clientId, projectStatus: project.status, closesAt: project.closesAt })
    ) {
      return res.status(403).json({ error: "This gallery isn't available." });
    }
    if (!canClientAsk(project.status)) {
      return res.status(403).json({ error: "This gallery has been delivered, so it doesn't take new photos." });
    }
    if (!filename || !isOwnUpload(imagePath, process.env.CLOUDINARY_CLOUD_NAME, clientUploadFolder(projectId))) {
      return res.status(400).json({ error: "Upload the photo again, then send it." });
    }
    if (project._count.uploads >= MAX_UPLOADS_PER_GALLERY) {
      return res.status(400).json({ error: `You've reached the limit of ${MAX_UPLOADS_PER_GALLERY} photos for this gallery.` });
    }

    const upload = await prisma.clientUpload.create({
      data: { projectId, clientId, imagePath, filename, kind, note: note || null },
    });
    // There's work to do again, so the photos stay until it's done.
    await prisma.clientProject.updateMany({ where: { id: projectId }, data: { removeAt: null } });
    await notifyStudio({ type: "REQUEST", projectId, detail: note || null });
    return res.status(201).json(await toClientUploadItem(upload));
  }

  if (req.method === "DELETE") {
    const id = typeof req.body?.id === "string" ? req.body.id : "";
    const upload = await prisma.clientUpload.findUnique({ where: { id }, select: { clientId: true, projectId: true, imagePath: true } });
    if (!upload || upload.clientId !== clientId) return res.status(404).json({ error: "That photo isn't here any more." });
    // Conditional delete: if the studio starts on it at the same moment, the studio wins.
    const { count } = await prisma.clientUpload.deleteMany({ where: { id, clientId, status: "NEW" } });
    if (count === 0) return res.status(409).json({ error: `${STUDIO_CONTACT_NAME} has already started on this one.` });
    await deleteStoredImage(upload.imagePath);
    await startRemovalIfReady(upload.projectId);
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
