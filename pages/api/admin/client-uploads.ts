import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { prisma } from "../../../lib/prisma";
import { isUploadStatus } from "../../../lib/clientUploads";
import { deleteStoredImage } from "../../../lib/storage";

/**
 * PATCH  { id, status } → moves a client's photo request along.
 * DELETE { id } → deletes the photo and its instructions for good, whatever its status.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return res.status(401).json({ error: "Please sign in again." });
  if (req.method !== "PATCH" && req.method !== "DELETE") return res.status(405).json({ error: "Method not allowed" });

  const id = typeof req.body?.id === "string" ? req.body.id : "";

  if (req.method === "DELETE") {
    const upload = await prisma.clientUpload.findUnique({ where: { id }, select: { imagePath: true } });
    if (!upload) return res.status(404).json({ error: "That photo is already gone." });
    await prisma.clientUpload.deleteMany({ where: { id } });
    await deleteStoredImage(upload.imagePath);
    return res.status(200).json({ ok: true });
  }

  const status = req.body?.status;
  if (!id || !isUploadStatus(status)) return res.status(400).json({ error: "Choose a request and a status." });

  const { count } = await prisma.clientUpload.updateMany({ where: { id }, data: { status } });
  if (count === 0) return res.status(404).json({ error: "The client removed this request." });
  return res.status(200).json({ id, status });
}
