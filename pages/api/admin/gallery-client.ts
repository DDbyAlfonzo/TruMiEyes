import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { prisma } from "../../../lib/prisma";
import { ADMIN_INBOX_ERROR } from "../../../lib/clientEmail";
import { isAdminInbox } from "../../../lib/clientEmailServer";
import { deleteStoredImage } from "../../../lib/storage";

/**
 * PATCH { projectId, clientId } → gives a gallery its client. Any earlier link and code stop working.
 *   While nobody has left anything in it, that's all. Once someone has, it answers 409 with { left }, a count of
 *   what they left, so one person's picks and notes never end up with another.
 * PATCH { projectId, clientId, clear: true } → changes the client anyway, clearing what the person before left:
 *   favourites, labels, notes, collections, sent selections and photos they sent. The studio's photos stay.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return res.status(401).json({ error: "Please sign in again." });
  if (req.method !== "PATCH") return res.status(405).json({ error: "Method not allowed" });

  const text = (key: string) => (typeof req.body?.[key] === "string" ? (req.body[key] as string) : "");
  const [gallery, client] = await Promise.all([
    prisma.clientProject.findUnique({ where: { id: text("projectId") }, select: { id: true, clientId: true, status: true } }),
    prisma.user.findFirst({ where: { id: text("clientId"), role: "CLIENT", active: true }, select: { id: true, name: true, email: true } }),
  ]);
  if (!gallery) return res.status(404).json({ error: "Gallery not found." });
  if (!client) return res.status(404).json({ error: "Choose a client from the list." });
  if (gallery.clientId === client.id) return res.status(200).json(client);
  if (await isAdminInbox(client.email)) return res.status(400).json({ error: ADMIN_INBOX_ERROR });

  const where = { projectId: gallery.id };
  const onPhotos = { galleryId: gallery.id };
  const [favourites, labels, notes, collections, selections, sent] = await Promise.all([
    prisma.photoFavorite.count({ where: onPhotos }),
    prisma.photoLabel.count({ where: onPhotos }),
    prisma.photoComment.count({ where: onPhotos }),
    prisma.photoCollection.count({ where }),
    prisma.clientSelection.count({ where }),
    prisma.clientUpload.findMany({ where, select: { id: true, imagePath: true } }),
  ]);
  const left = { favourites, labels, notes, collections, selections, sent: sent.length };
  const anything = Object.values(left).some((count) => count > 0);
  if (anything && req.body?.clear !== true) {
    return res.status(409).json({ error: "Someone has already used this gallery.", left });
  }

  await prisma.$transaction([
    prisma.photoFavorite.deleteMany({ where: onPhotos }),
    prisma.photoLabel.deleteMany({ where: onPhotos }),
    prisma.photoComment.deleteMany({ where: onPhotos }),
    prisma.photoCollection.deleteMany({ where }),
    prisma.selectedImage.deleteMany({ where: { selection: where } }),
    prisma.clientSelection.deleteMany({ where }),
    prisma.clientUpload.deleteMany({ where }),
    // Their bell no longer needs this gallery. The studio's own notices stay.
    ...(gallery.clientId ? [prisma.notification.deleteMany({ where: { projectId: gallery.id, userId: gallery.clientId } })] : []),
    prisma.clientProject.update({
      where: { id: gallery.id },
      data: {
        clientId: client.id,
        accessCodeHash: null,
        accessFailedAttempts: 0,
        accessLockedUntil: null,
        // A selection that was sent belonged to the person before, so the new client starts choosing.
        ...(gallery.status === "IN_REVIEW" || gallery.status === "APPROVED" ? { status: "SHARED" as const } : {}),
      },
    }),
  ]);
  // Their files go once nothing points at them.
  await Promise.allSettled(sent.map((upload) => deleteStoredImage(upload.imagePath)));
  return res.status(200).json({ ...client, cleared: anything });
}
