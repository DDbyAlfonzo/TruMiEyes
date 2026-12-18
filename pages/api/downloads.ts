import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth/[...nextauth]";
import { recordActivity } from "../../lib/activity";
import { notifyStudio } from "../../lib/notify";
import { formatDay } from "../../lib/dueDate";
import { isValidShareSlug } from "../../lib/galleryAccessRules";
import { originalDownloadUrl } from "../../lib/originals";
import { prisma } from "../../lib/prisma";
import { notePhotosSaved } from "../../lib/removalServer";
import { getDownloadUrl, getZipUrl } from "../../lib/storage";
import { canClientAccessProject, isGalleryClosed } from "../../lib/workflowRules";
import type { ZipFile } from "../../lib/zip";

/** Cloudinary builds one zip from at most this many files. */
const ZIP_LIMIT = 1000;
/** Long enough to save a big gallery in parts on a slow connection. */
const LINK_SECONDS = 6 * 60 * 60;

const photos = {
  where: { status: { in: ["CLIENT_REVIEW" as const, "APPROVED" as const] }, downloadable: true },
  select: { id: true, imagePath: true, filename: true, originalKey: true, originalBytes: true },
};
type Photo = { id: string; imagePath: string; filename: string; originalKey: string | null; originalBytes: number | null };

/**
 * POST { projectId } → every photo the client may download.
 *      { projectId, collectionId } → just the photos in one of their collections.
 *      { projectId, photoIds } → just the photos they picked.
 *      { slug } → a shared collection, for whoever has its link.
 *   Answers { url } for a zip that's ready to download. When photos have full-size originals it answers { files }
 *   instead: those are too big to pass through our server, so the browser collects them and makes the zip.
 * PUT  { projectId, photoIds } → the browser finished saving these. Answers { day }, the last day they're kept, if that's set now.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST" && req.method !== "PUT") return res.status(405).json({ error: "Method not allowed" });

  const reply = async (title: string, chosen: Photo[], projectId?: string, collection?: string) => {
    if (chosen.length === 0) return res.status(400).json({ error: "There are no photos to download yet." });
    if (chosen.some((photo) => photo.originalKey)) {
      const files: ZipFile[] = chosen.flatMap((photo) => {
        const url = photo.originalKey ? originalDownloadUrl(photo.originalKey, photo.filename, LINK_SECONDS) : getDownloadUrl(photo.imagePath, photo.filename);
        return url ? [{ id: photo.id, name: photo.filename, url, bytes: photo.originalBytes }] : [];
      });
      if (files.length < chosen.length) return res.status(503).json({ error: "Download all isn't available right now. Please try again later." });
      return res.status(200).json({ title, files });
    }
    if (chosen.length > ZIP_LIMIT) return res.status(400).json({ error: "There are too many photos to download in one go. Open a photo to save it." });
    const url = getZipUrl(chosen.map((photo) => photo.imagePath), title);
    if (!url) return res.status(503).json({ error: "Download all isn't available right now. You can still save photos one by one." });
    if (projectId) {
      await recordActivity(projectId, "DOWNLOADED_ALL", collection);
      await notePhotosSaved(projectId, chosen.map((photo) => photo.id));
    }
    return res.status(200).json({ url });
  };

  const { slug, collectionId } = req.body ?? {};
  if (req.method === "POST" && slug !== undefined) {
    const shared = isValidShareSlug(slug)
      ? await prisma.photoCollection.findUnique({
          where: { shareSlug: slug },
          select: { title: true, user: { select: { active: true } }, project: { select: { status: true, closesAt: true } }, photos: { where: { photo: photos.where }, select: { photo: { select: photos.select } } } },
        })
      : null;
    if (!shared || !shared.user.active || shared.project.status === "DRAFT" || isGalleryClosed(shared.project.closesAt)) return res.status(404).json({ error: "These photos aren't shared any more." });
    return reply(shared.title, shared.photos.map(({ photo }) => photo));
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "CLIENT") return res.status(401).json({ error: "Please sign in again." });
  const projectId = typeof req.body?.projectId === "string" ? req.body.projectId : "";
  const project = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { title: true, clientId: true, status: true, closesAt: true, images: photos } });
  if (!project || !canClientAccessProject({ sessionUserId: session.user.id, sessionGalleryId: session.user.galleryId, projectId, projectClientId: project.clientId, projectStatus: project.status, closesAt: project.closesAt })) {
    return res.status(403).json({ error: "This gallery isn't available." });
  }

  // One heads-up while it's unread, however many photos or zips follow.
  if (req.method === "POST") await notifyStudio({ type: "DOWNLOADING", projectId });

  if (req.method === "PUT") {
    const finished = new Set(Array.isArray(req.body?.photoIds) ? (req.body.photoIds as unknown[]) : []);
    const saved = project.images.filter((photo) => finished.has(photo.id));
    if (saved.length === 0) return res.status(400).json({ error: "Choose photos." });
    await recordActivity(projectId, "DOWNLOADED_ALL", `${saved.length} ${saved.length === 1 ? "photo" : "photos"}`);
    await notePhotosSaved(projectId, saved.map((photo) => photo.id));
    const { removeAt } = await prisma.clientProject.findUniqueOrThrow({ where: { id: projectId }, select: { removeAt: true } });
    return res.status(200).json({ day: removeAt ? formatDay(removeAt) : null });
  }

  if (collectionId !== undefined) {
    const collection = await prisma.photoCollection.findFirst({
      where: { id: String(collectionId), projectId, userId: session.user.id },
      select: { title: true, photos: { where: { photo: photos.where }, select: { photo: { select: photos.select } } } },
    });
    if (!collection) return res.status(404).json({ error: "That collection isn't here any more." });
    return reply(collection.title, collection.photos.map(({ photo }) => photo), projectId, collection.title);
  }
  if (req.body?.photoIds !== undefined) {
    const ids = Array.isArray(req.body.photoIds) ? (req.body.photoIds as unknown[]).filter((id): id is string => typeof id === "string").slice(0, ZIP_LIMIT + 1) : [];
    const picked = new Set(ids);
    const chosen = project.images.filter((photo) => picked.has(photo.id));
    if (chosen.length === 0) return res.status(400).json({ error: "Choose the photos to download." });
    const count = `${chosen.length} ${chosen.length === 1 ? "photo" : "photos"}`;
    return reply(`${project.title} - ${count}`, chosen, projectId, count);
  }
  return reply(project.title, project.images, projectId);
}
