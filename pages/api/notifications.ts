import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth/[...nextauth]";
import { isEmailConfigured } from "../../lib/email";
import type { NotificationItem } from "../../lib/notifications";
import { clientNameOf } from "../../lib/shoots";
import { prisma } from "../../lib/prisma";

export type NotificationFeed = { items: NotificationItem[]; unread: number; emailReady: boolean; emailAlerts: boolean };

const SHOWN = 50;

/**
 * GET → the signed-in person's latest notifications.
 * POST { id } or { all: true } → marks them read.
 * PATCH { emailAlerts } → turns their email copies on or off.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  const user = session?.user;
  const role = user?.role;
  if (!user || (role !== "ADMIN" && role !== "CLIENT")) return res.status(401).json({ error: "Please sign in again." });
  const userId = user.id;
  // A gallery link and code only reach that gallery's notifications.
  const onlyGallery = user.galleryId ? { projectId: user.galleryId } : {};

  if (req.method === "GET") {
    res.setHeader("Cache-Control", "no-store");
    // A gallery can go back to draft, or close, after the client was told about it.
    const where = { userId, ...onlyGallery, ...(role === "CLIENT" ? { project: { clientId: userId, status: { not: "DRAFT" as const }, OR: [{ closesAt: null }, { closesAt: { gte: new Date() } }] } } : {}) };
    const [rows, unread, settings] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: SHOWN,
        include: { project: { select: { title: true, client: { select: { name: true, email: true } } } } },
      }),
      prisma.notification.count({ where: { ...where, readAt: null } }),
      prisma.user.findUnique({ where: { id: userId }, select: { emailAlerts: true } }),
    ]);
    const feed: NotificationFeed = {
      items: rows.map((row) => ({
        id: row.id,
        type: row.type,
        projectId: row.projectId,
        galleryTitle: row.project.title,
        clientName: clientNameOf(row.project.client),
        detail: row.detail,
        count: row.count,
        read: Boolean(row.readAt),
        createdAt: row.createdAt.toISOString(),
      })),
      unread,
      emailReady: isEmailConfigured(),
      emailAlerts: settings?.emailAlerts ?? true,
    };
    return res.status(200).json(feed);
  }

  if (req.method === "POST") {
    const id = typeof req.body?.id === "string" ? req.body.id : "";
    if (!id && req.body?.all !== true) return res.status(400).json({ error: "Choose a notification." });
    const { count } = await prisma.notification.updateMany({
      where: { userId, readAt: null, ...onlyGallery, ...(id ? { id } : {}) },
      data: { readAt: new Date(), openKey: null },
    });
    return res.status(200).json({ count });
  }

  if (req.method === "PATCH") {
    if (typeof req.body?.emailAlerts !== "boolean") return res.status(400).json({ error: "Choose on or off." });
    // Email settings belong to the whole account, so a gallery link can't change them.
    if (user.galleryId) return res.status(403).json({ error: "Sign in with your email to change this." });
    await prisma.user.update({ where: { id: userId }, data: { emailAlerts: req.body.emailAlerts } });
    return res.status(200).json({ emailAlerts: req.body.emailAlerts });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
