import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { isCoverStyle, isFocus } from "../../../lib/cover";
import { prisma } from "../../../lib/prisma";

/** PATCH { projectId, photoId | null, style, focusX, focusY } → sets the gallery's cover. Null goes back to the first photo. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return res.status(401).json({ error: "Please sign in again." });
  if (req.method !== "PATCH") return res.status(405).json({ error: "Method not allowed" });

  const { projectId, photoId, style, focusX, focusY } = req.body ?? {};
  if (typeof projectId !== "string" || !isCoverStyle(style) || !isFocus(focusX) || !isFocus(focusY)) return res.status(400).json({ error: "Choose a cover and a style." });
  if (photoId !== null) {
    const photo = typeof photoId === "string" ? await prisma.projectImage.findFirst({ where: { id: photoId, projectId }, select: { status: true } }) : null;
    if (!photo) return res.status(404).json({ error: "That photo isn't in this gallery any more." });
    if (photo.status === "HIDDEN") return res.status(400).json({ error: "The client can't see that photo. Show it first, or choose another." });
  }
  const { count } = await prisma.clientProject.updateMany({
    where: { id: projectId },
    data: { coverImageId: photoId, coverStyle: style, coverFocusX: focusX, coverFocusY: focusY },
  });
  if (count === 0) return res.status(404).json({ error: "Gallery not found." });
  return res.status(200).json({ photoId, style, focusX, focusY });
}
