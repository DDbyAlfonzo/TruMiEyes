import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { DUE_DATE_ERROR, parseDueDate } from "../../../lib/dueDate";
import { notifyClient } from "../../../lib/notify";
import { prisma } from "../../../lib/prisma";
import { getRemovalState, keptUntil, removePhotos, startRemovalIfReady } from "../../../lib/removalServer";

/** Removing a big gallery deletes every file, which can take a while. */
export const config = { maxDuration: 60 };

/**
 * PATCH { projectId, action } decides when a delivered gallery's photos are removed, and answers with where things stand.
 *   "date" with { date } → after that day.   "keep" → not until the studio says so.
 *   "auto" → a week after the client has saved them all.   "now" → straight away. This can't be undone.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return res.status(401).json({ error: "Please sign in again." });
  if (req.method !== "PATCH") return res.status(405).json({ error: "Method not allowed" });

  const { action, date } = req.body ?? {};
  const projectId = typeof req.body?.projectId === "string" ? req.body.projectId : "";
  const project = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { status: true, removeAt: true, photosRemovedAt: true } });
  if (!project) return res.status(404).json({ error: "Gallery not found." });
  if (project.status !== "COMPLETED") return res.status(409).json({ error: "Mark the gallery as delivered first." });
  if (project.photosRemovedAt) return res.status(409).json({ error: "These photos were already removed." });

  if (action === "date") {
    const removeAt = parseDueDate(date, project.removeAt);
    if (!removeAt) return res.status(400).json({ error: DUE_DATE_ERROR });
    await prisma.clientProject.updateMany({ where: { id: projectId, photosRemovedAt: null }, data: { removeAt, keepPhotos: false } });
    if (removeAt.getTime() !== project.removeAt?.getTime()) await notifyClient({ type: "REMOVING", projectId, detail: keptUntil(removeAt), repeat: true });
  } else if (action === "keep") {
    await prisma.clientProject.updateMany({ where: { id: projectId, photosRemovedAt: null }, data: { removeAt: null, keepPhotos: true } });
  } else if (action === "auto") {
    await prisma.clientProject.updateMany({ where: { id: projectId, photosRemovedAt: null }, data: { removeAt: null, keepPhotos: false } });
    await startRemovalIfReady(projectId);
  } else if (action === "now") {
    await removePhotos(projectId, { until: Date.now() + 45_000 });
  } else return res.status(400).json({ error: "Choose what to do with the photos." });

  return res.status(200).json(await getRemovalState(projectId));
}
