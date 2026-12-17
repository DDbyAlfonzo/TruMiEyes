import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { prisma } from "../../../lib/prisma";

/**
 * PATCH { projectId, clientId } → gives a draft gallery its client. They can be swapped until they've left something in
 * it, so one person's picks and comments never end up with another. Any earlier link and code stop working.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return res.status(401).json({ error: "Please sign in again." });
  if (req.method !== "PATCH") return res.status(405).json({ error: "Method not allowed" });

  const text = (key: string) => (typeof req.body?.[key] === "string" ? (req.body[key] as string) : "");
  const [gallery, client] = await Promise.all([
    prisma.clientProject.findUnique({ where: { id: text("projectId") }, select: { id: true, clientId: true } }),
    prisma.user.findFirst({ where: { id: text("clientId"), role: "CLIENT", active: true }, select: { id: true, name: true, email: true } }),
  ]);
  if (!gallery) return res.status(404).json({ error: "Gallery not found." });
  if (!client) return res.status(404).json({ error: "Choose a client from the list." });

  if (gallery.clientId !== client.id) {
    const { count } = await prisma.clientProject.updateMany({
      where: {
        id: gallery.id,
        status: "DRAFT",
        photoFavorites: { none: {} },
        photoLabels: { none: {} },
        photoComments: { none: {} },
        selections: { none: {} },
        uploads: { none: {} },
        collections: { none: {} },
      },
      data: { clientId: client.id, accessCodeHash: null, accessFailedAttempts: 0, accessLockedUntil: null },
    });
    if (count === 0) return res.status(409).json({ error: "This gallery was already shared, so its client can't change. Make a new gallery for someone else." });
  }
  return res.status(200).json(client);
}
