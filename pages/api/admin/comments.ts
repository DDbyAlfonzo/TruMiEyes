import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { notifyClient } from "../../../lib/notify";
import { prisma } from "../../../lib/prisma";

export const MAX_REPLY_LENGTH = 1000;

/** POST { photoId, message } → the studio's reply on a photo, which the client sees under their comment. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return res.status(401).json({ error: "Please sign in again." });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const photoId = typeof req.body?.photoId === "string" ? req.body.photoId : "";
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!photoId || !message) return res.status(400).json({ error: "Write a reply first." });
  if (message.length > MAX_REPLY_LENGTH) return res.status(400).json({ error: `Keep your reply under ${MAX_REPLY_LENGTH} characters.` });

  const photo = await prisma.projectImage.findUnique({ where: { id: photoId }, select: { projectId: true, status: true } });
  if (!photo) return res.status(404).json({ error: "That photo is gone." });

  const comment = await prisma.photoComment.create({ data: { userId: session.user.id, photoId, galleryId: photo.projectId, message } });
  if (photo.status !== "HIDDEN") await notifyClient({ type: "REPLY", projectId: photo.projectId, detail: message });
  return res.status(201).json({ id: comment.id, message: comment.message, createdAt: comment.createdAt.toISOString(), fromStudio: true });
}
