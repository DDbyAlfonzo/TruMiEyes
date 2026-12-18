import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth/[...nextauth]";
import { recordActivity } from "../../lib/activity";
import { startRemovalIfReady } from "../../lib/removalServer";
import { MAX_ALBUM_NOTE, canAnswerAlbum } from "../../lib/album";
import { notifyStudio } from "../../lib/notify";
import { prisma } from "../../lib/prisma";
import { canClientAccessProject } from "../../lib/workflowRules";
import { STUDIO_CONTACT_NAME } from "../../lib/studio";

const NOT_NOW = "The album isn't with you right now, so it can't be changed.";

/**
 * POST   { pageId, message } → leaves a note on a page.
 *        { projectId, action: "approve" | "changes" } → answers the studio.
 * DELETE { noteId } → takes back a note that hasn't been sent.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "CLIENT") return res.status(401).json({ error: "Please sign in again." });
  const userId = session.user.id;
  const galleryId = session.user.galleryId;
  const text = (key: string) => (typeof req.body?.[key] === "string" ? (req.body[key] as string).trim() : "");
  const gallery = { select: { id: true, clientId: true, status: true, closesAt: true } };
  const allowed = (project: { id: string; clientId: string | null; status: Parameters<typeof canClientAccessProject>[0]["projectStatus"]; closesAt: Date | null } | undefined) =>
    project !== undefined && canClientAccessProject({ sessionUserId: userId, sessionGalleryId: galleryId, projectId: project.id, projectClientId: project.clientId, projectStatus: project.status, closesAt: project.closesAt });

  if (req.method === "POST" && text("action")) {
    const projectId = text("projectId");
    const action = text("action");
    if (action !== "approve" && action !== "changes") return res.status(400).json({ error: "Choose approve or changes." });
    const album = await prisma.album.findUnique({ where: { projectId }, select: { id: true, project: gallery } });
    if (!album || !allowed(album.project)) return res.status(403).json({ error: "This album isn't available." });
    const open = await prisma.albumComment.findMany({ where: { page: { albumId: album.id }, userId, done: false }, select: { message: true }, take: 2 });
    if (action === "changes" && open.length === 0) return res.status(400).json({ error: "Add a note to the page you'd like changed first." });

    const { count } = await prisma.album.updateMany({ where: { id: album.id, status: "SENT" }, data: { status: action === "approve" ? "APPROVED" : "CHANGES", answeredAt: new Date() } });
    if (count === 0) return res.status(409).json({ error: NOT_NOW });
    const type = action === "approve" ? ("ALBUM_APPROVED" as const) : ("ALBUM_CHANGES" as const);
    await Promise.all([notifyStudio({ type, projectId, detail: action === "changes" && open.length === 1 ? open[0].message : null, repeat: true }), recordActivity(projectId, type)]);
    if (action === "approve") await startRemovalIfReady(projectId);
    return res.status(200).json({ status: action === "approve" ? "APPROVED" : "CHANGES" });
  }

  if (req.method === "POST") {
    const message = text("message");
    const page = await prisma.albumPage.findUnique({ where: { id: text("pageId") }, select: { id: true, album: { select: { status: true, project: gallery } } } });
    if (!page || !allowed(page.album.project)) return res.status(403).json({ error: "This page isn't available." });
    if (!canAnswerAlbum(page.album.status)) return res.status(409).json({ error: NOT_NOW });
    if (!message || message.length > MAX_ALBUM_NOTE) return res.status(400).json({ error: message ? `Keep it under ${MAX_ALBUM_NOTE} characters.` : "Write a note first." });
    const note = await prisma.albumComment.create({ data: { pageId: page.id, userId, message }, select: { id: true, message: true, done: true, createdAt: true } });
    return res.status(201).json({ ...note, createdAt: note.createdAt.toISOString(), fromStudio: false });
  }

  if (req.method === "DELETE") {
    const note = await prisma.albumComment.findUnique({ where: { id: text("noteId") }, select: { id: true, userId: true, createdAt: true, page: { select: { album: { select: { status: true, sentAt: true, project: gallery } } } } } });
    if (!note || note.userId !== userId || !allowed(note.page.album.project)) return res.status(404).json({ error: "That note isn't here any more." });
    const { status, sentAt } = note.page.album;
    // Notes from an earlier round were already sent to the studio.
    if (!canAnswerAlbum(status) || (sentAt && note.createdAt < sentAt)) return res.status(409).json({ error: `${STUDIO_CONTACT_NAME} already has that note.` });
    await prisma.albumComment.delete({ where: { id: note.id } });
    return res.status(200).json({ ok: true });
  }
  return res.status(405).json({ error: "Method not allowed" });
}
