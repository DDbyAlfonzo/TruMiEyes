import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { recordActivity } from "../../../lib/activity";
import { notifyStudio } from "../../../lib/notify";
import { isValidShareSlug } from "../../../lib/galleryAccessRules";
import { originalDownloadUrl } from "../../../lib/originals";
import { prisma } from "../../../lib/prisma";
import { notePhotosSaved } from "../../../lib/removalServer";
import { getDownloadUrl } from "../../../lib/storage";
import { canClientAccessProject, isGalleryClosed } from "../../../lib/workflowRules";

/**
 * GET ?id=… → sends the browser to the photo's full-size file, if this person may have it. With &slug=… it's for whoever
 * has a shared collection's link. Links stay the same while the signed address behind them changes, so a gallery that's
 * been open all day still downloads.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  res.setHeader("Cache-Control", "no-store");
  const { id, slug } = req.query;
  const photo = typeof id === "string" ? await prisma.projectImage.findUnique({ where: { id }, include: { project: { select: { clientId: true, status: true, closesAt: true } } } }) : null;
  const gone = () => res.status(404).json({ error: "This photo isn't available." });
  if (!photo || photo.imagePath === "") return gone();

  const offered = photo.downloadable && photo.status !== "HIDDEN";
  let client = false;
  if (slug !== undefined) {
    const shared = isValidShareSlug(slug)
      ? await prisma.collectionPhoto.findFirst({ where: { photoId: photo.id, collection: { shareSlug: slug, user: { active: true } } }, select: { photoId: true } })
      : null;
    if (!shared || !offered || photo.project.status === "DRAFT" || isGalleryClosed(photo.project.closesAt)) return gone();
  } else {
    const session = await getServerSession(req, res, authOptions);
    if (!session?.user?.role) return res.status(401).json({ error: "Please sign in again." });
    if (session.user.role !== "ADMIN") {
      client = true;
      const { clientId, status, closesAt } = photo.project;
      if (!offered || !canClientAccessProject({ sessionUserId: session.user.id, sessionGalleryId: session.user.galleryId, projectId: photo.projectId, projectClientId: clientId, projectStatus: status, closesAt })) return gone();
    }
  }

  const url = photo.originalKey ? originalDownloadUrl(photo.originalKey, photo.filename) : getDownloadUrl(photo.imagePath, photo.filename);
  if (!url) return res.status(503).json({ error: "Full-size photos aren't available right now. Please try again later." });
  if (client) {
    await recordActivity(photo.projectId, "DOWNLOADED", photo.filename);
    await notifyStudio({ type: "DOWNLOADING", projectId: photo.projectId });
    await notePhotosSaved(photo.projectId, [photo.id]);
  }
  return res.redirect(302, url);
}
