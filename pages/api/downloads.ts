import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth/[...nextauth]";
import { recordActivity } from "../../lib/activity";
import { isValidShareSlug } from "../../lib/galleryAccessRules";
import { prisma } from "../../lib/prisma";
import { getZipUrl } from "../../lib/storage";
import { canClientAccessProject, isGalleryClosed } from "../../lib/workflowRules";

/** Cloudinary builds one zip from at most this many files. */
const ZIP_LIMIT = 1000;

const photos = { where: { status: { in: ["CLIENT_REVIEW" as const, "APPROVED" as const] }, downloadable: true }, select: { imagePath: true } };

/**
 * POST { projectId } → link to a zip of every photo the client may download.
 *      { projectId, collectionId } → just the photos in one of their collections.
 *      { slug } → a shared collection, for whoever has its link.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const reply = async (title: string, paths: string[], record?: () => Promise<void>) => {
    if (paths.length === 0) return res.status(400).json({ error: "There are no photos to download yet." });
    if (paths.length > ZIP_LIMIT) return res.status(400).json({ error: "There are too many photos to download in one go. Open a photo to save it." });
    const url = getZipUrl(paths, title);
    if (!url) return res.status(503).json({ error: "Download all isn't available right now. You can still save photos one by one." });
    await record?.();
    return res.status(200).json({ url });
  };

  const { slug, collectionId } = req.body ?? {};
  if (slug !== undefined) {
    const shared = isValidShareSlug(slug)
      ? await prisma.photoCollection.findUnique({
          where: { shareSlug: slug },
          select: { title: true, user: { select: { active: true } }, project: { select: { status: true, closesAt: true } }, photos: { where: { photo: photos.where }, select: { photo: { select: photos.select } } } },
        })
      : null;
    if (!shared || !shared.user.active || shared.project.status === "DRAFT" || isGalleryClosed(shared.project.closesAt)) return res.status(404).json({ error: "These photos aren't shared any more." });
    return reply(shared.title, shared.photos.map(({ photo }) => photo.imagePath));
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "CLIENT") return res.status(401).json({ error: "Please sign in again." });
  const projectId = typeof req.body?.projectId === "string" ? req.body.projectId : "";
  const project = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { title: true, clientId: true, status: true, closesAt: true, images: photos } });
  if (!project || !canClientAccessProject({ sessionUserId: session.user.id, projectClientId: project.clientId, projectStatus: project.status, closesAt: project.closesAt })) {
    return res.status(403).json({ error: "This gallery isn't available." });
  }

  if (collectionId !== undefined) {
    const collection = await prisma.photoCollection.findFirst({
      where: { id: String(collectionId), projectId, userId: session.user.id },
      select: { title: true, photos: { where: { photo: photos.where }, select: { photo: { select: photos.select } } } },
    });
    if (!collection) return res.status(404).json({ error: "That collection isn't here any more." });
    return reply(collection.title, collection.photos.map(({ photo }) => photo.imagePath), () => recordActivity(projectId, "DOWNLOADED_ALL", collection.title));
  }
  return reply(project.title, project.images.map((image) => image.imagePath), () => recordActivity(projectId, "DOWNLOADED_ALL"));
}
