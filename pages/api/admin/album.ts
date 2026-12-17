import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { MAX_ALBUM_NOTE, MAX_ALBUM_PAGES, canEditAlbum, type AlbumStatus } from "../../../lib/album";
import { albumInclude, toAlbumItem } from "../../../lib/albumServer";
import { notifyClient } from "../../../lib/notify";
import { prisma } from "../../../lib/prisma";
import { deleteStoredImage } from "../../../lib/storage";
import { PROJECT_FOLDER, isOwnUpload } from "../../../lib/uploadRules";

const APPROVED = "The client approved this album. Reopen it before you change anything.";
const WITH_CLIENT = "The client has this album. Take it back before you change anything.";
const locked = (status: AlbumStatus) => (status === "APPROVED" ? APPROVED : WITH_CLIENT);

/**
 * POST   { projectId, imagePath, filename } adds a page. With pageId, it replaces that page's picture and keeps its notes.
 *        { projectId, action: "send" } sends it to the client. { projectId, action: "reopen" } takes it back to change it.
 * PATCH  { projectId, order: [ids] } reorders. { noteId, done } ticks a note. { pageId, message } answers on a page.
 * DELETE { pageId } removes a page with its notes.
 * Changes answer with the whole album, so the screen always matches what's saved.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return res.status(401).json({ error: "Please sign in again." });
  const text = (key: string) => (typeof req.body?.[key] === "string" ? (req.body[key] as string).trim() : "");

  const answer = async (projectId: string, code = 200) => {
    const album = await prisma.album.findUnique({ where: { projectId }, include: { ...albumInclude, project: { select: { clientId: true } } } });
    return res.status(code).json(album ? await toAlbumItem(album, album.project.clientId) : null);
  };
  const findPage = (id: string) => prisma.albumPage.findUnique({ where: { id }, include: { album: { select: { id: true, projectId: true, status: true } } } });

  if (req.method === "POST") {
    const projectId = text("projectId");
    const gallery = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { status: true, album: { select: { id: true, status: true, _count: { select: { pages: true } } } } } });
    if (!gallery) return res.status(404).json({ error: "Gallery not found." });
    const { album } = gallery;

    if (text("action") === "send") {
      if (!album || album._count.pages === 0) return res.status(400).json({ error: "Upload the album's pages first." });
      if (gallery.status === "DRAFT") return res.status(400).json({ error: "Share the gallery first. The client can't see it yet." });
      // Only one of two quick taps gets through, so the client hears once.
      const { count } = await prisma.album.updateMany({ where: { id: album.id, status: { in: ["DRAFT", "CHANGES"] } }, data: { status: "SENT", sentAt: new Date(), answeredAt: null, version: { increment: 1 } } });
      if (count === 0) return res.status(409).json({ error: album.status === "APPROVED" ? APPROVED : "The client already has this album." });
      await notifyClient({ type: "ALBUM_SENT", projectId, detail: "Look through each page, then approve it or ask for changes.", repeat: true });
      return answer(projectId);
    }
    if (text("action") === "reopen") {
      await prisma.album.updateMany({ where: { projectId, status: { in: ["APPROVED", "SENT"] } }, data: { status: "CHANGES", answeredAt: null } });
      await prisma.clientProject.updateMany({ where: { id: projectId }, data: { removeAt: null } });
      return answer(projectId);
    }

    const imagePath = text("imagePath");
    const filename = text("filename").slice(0, 200);
    if (!filename || !isOwnUpload(imagePath, process.env.CLOUDINARY_CLOUD_NAME, PROJECT_FOLDER)) return res.status(400).json({ error: "Upload the page again." });
    if (album && !canEditAlbum(album.status)) return res.status(409).json({ error: locked(album.status) });

    if (text("pageId")) {
      const page = await findPage(text("pageId"));
      if (!page || page.album.projectId !== projectId) return res.status(404).json({ error: "That page is already gone." });
      await prisma.albumPage.update({ where: { id: page.id }, data: { imagePath, filename } });
      await deleteStoredImage(page.imagePath);
      return answer(projectId);
    }
    const added = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ClientProject" WHERE "id" = ${projectId} FOR UPDATE`;
      const { id } = await tx.album.upsert({ where: { projectId }, create: { projectId }, update: {}, select: { id: true } });
      const last = await tx.albumPage.aggregate({ where: { albumId: id }, _max: { position: true }, _count: true });
      if (last._count >= MAX_ALBUM_PAGES) return false;
      // Pages upload a few at a time and can finish out of order, so their number comes from the file order when given.
      const place = Number.isInteger(req.body?.position) && req.body.position >= 0 && req.body.position < 100_000 ? (req.body.position as number) : (last._max.position ?? -1) + 1;
      // An album in progress keeps the gallery's photos until it's approved.
      await tx.clientProject.updateMany({ where: { id: projectId }, data: { removeAt: null } });
      await tx.albumPage.create({ data: { albumId: id, imagePath, filename, position: place } });
      return true;
    });
    if (!added) return res.status(400).json({ error: `An album can have up to ${MAX_ALBUM_PAGES} pages.` });
    return answer(projectId, 201);
  }

  if (req.method === "PATCH") {
    if (Array.isArray(req.body?.order)) {
      const projectId = text("projectId");
      const order = req.body.order as unknown[];
      const album = await prisma.album.findUnique({ where: { projectId }, select: { status: true, pages: { select: { id: true } } } });
      if (!album) return res.status(404).json({ error: "There's no album here yet." });
      if (!canEditAlbum(album.status)) return res.status(409).json({ error: locked(album.status) });
      if (album.pages.length !== order.length || new Set(order).size !== order.length || album.pages.some((page) => !order.includes(page.id))) {
        return res.status(409).json({ error: "The pages changed. Refresh and try again." });
      }
      await prisma.$transaction((order as string[]).map((id, position) => prisma.albumPage.update({ where: { id }, data: { position } })));
      return answer(projectId);
    }
    if (text("noteId")) {
      if (typeof req.body?.done !== "boolean") return res.status(400).json({ error: "Choose done or not done." });
      const note = await prisma.albumComment.findUnique({ where: { id: text("noteId") }, select: { id: true, page: { select: { album: { select: { projectId: true } } } } } });
      if (!note) return res.status(404).json({ error: "That note is already gone." });
      await prisma.albumComment.update({ where: { id: note.id }, data: { done: req.body.done } });
      return answer(note.page.album.projectId);
    }
    const page = await findPage(text("pageId"));
    const message = text("message");
    if (!page) return res.status(404).json({ error: "That page is already gone." });
    if (!message || message.length > MAX_ALBUM_NOTE) return res.status(400).json({ error: message ? `Keep it under ${MAX_ALBUM_NOTE} characters.` : "Write a reply first." });
    await prisma.albumComment.create({ data: { pageId: page.id, userId: session.user.id, message } });
    return answer(page.album.projectId);
  }

  if (req.method === "DELETE") {
    const page = await findPage(text("pageId"));
    if (!page) return res.status(404).json({ error: "That page is already gone." });
    if (!canEditAlbum(page.album.status)) return res.status(409).json({ error: locked(page.album.status) });
    await prisma.albumPage.delete({ where: { id: page.id } });
    await deleteStoredImage(page.imagePath);
    return answer(page.album.projectId);
  }
  return res.status(405).json({ error: "Method not allowed" });
}
