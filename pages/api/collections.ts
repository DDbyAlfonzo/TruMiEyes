import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth/[...nextauth]";
import { recordActivity } from "../../lib/activity";
import { MAX_COLLECTIONS, collectionTitleProblem, type CollectionItem } from "../../lib/collections";
import { generateShareSlug } from "../../lib/galleryAccess";
import { prisma } from "../../lib/prisma";
import { canClientAccessProject } from "../../lib/workflowRules";

const SEEN = { in: ["CLIENT_REVIEW" as const, "APPROVED" as const] };
/** Longer than a gallery's, because there's no code to go with it. */
const SLUG_LENGTH = 20;

const shareUrl = (slug: string | null) => (slug ? `${process.env.NEXTAUTH_URL?.replace(/\/$/, "") || ""}/c/${slug}` : null);

/**
 * POST   { projectId, title, photoIds? } → makes a collection.
 * PATCH  { id, title } renames, { id, photoIds, add } adds or removes photos, { id, shared } turns its link on or off.
 * DELETE { id } → removes the collection, not the photos.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "CLIENT") return res.status(401).json({ error: "Please sign in again." });
  const userId = session.user.id;
  const text = (key: string) => (typeof req.body?.[key] === "string" ? (req.body[key] as string).trim() : "");
  const photoIds = Array.isArray(req.body?.photoIds) ? [...new Set(req.body.photoIds.filter((id: unknown): id is string => typeof id === "string"))] as string[] : [];

  const existing = req.method === "POST" ? null : await prisma.photoCollection.findUnique({ where: { id: text("id") }, select: { id: true, userId: true, projectId: true, title: true, shareSlug: true } });
  if (req.method !== "POST" && (!existing || existing.userId !== userId)) return res.status(404).json({ error: "That collection isn't here any more." });
  const projectId = existing?.projectId ?? text("projectId");
  const project = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { clientId: true, status: true, closesAt: true } });
  if (!project || !canClientAccessProject({ sessionUserId: userId, sessionGalleryId: session.user.galleryId, projectId, projectClientId: project.clientId, projectStatus: project.status, closesAt: project.closesAt })) {
    return res.status(403).json({ error: "This gallery isn't available." });
  }

  if (req.method === "POST") {
    const title = text("title");
    const problem = collectionTitleProblem(title);
    if (problem) return res.status(400).json({ error: problem });
    const photos = await prisma.projectImage.findMany({ where: { id: { in: photoIds }, projectId, status: SEEN }, select: { id: true } });
    const made = await prisma.$transaction(async (tx) => {
      // Locks the gallery, so several at once can't go past the limit.
      await tx.$queryRaw`SELECT "id" FROM "ClientProject" WHERE "id" = ${projectId} FOR UPDATE`;
      if ((await tx.photoCollection.count({ where: { projectId, userId } })) >= MAX_COLLECTIONS) return null;
      return tx.photoCollection.create({ data: { projectId, userId, title, photos: { create: photos.map((photo) => ({ photoId: photo.id })) } }, select: { id: true, title: true } });
    });
    if (!made) return res.status(400).json({ error: `You can make up to ${MAX_COLLECTIONS} collections.` });
    const item: CollectionItem = { ...made, photoIds: photos.map((photo) => photo.id), shareUrl: null };
    return res.status(201).json(item);
  }

  if (!existing) return res.status(404).json({ error: "That collection isn't here any more." });
  const { id } = existing;

  if (req.method === "PATCH") {
    if (typeof req.body?.shared === "boolean") {
      if (!req.body.shared) {
        await prisma.photoCollection.update({ where: { id }, data: { shareSlug: null } });
        return res.status(200).json({ shareUrl: null });
      }
      if (existing.shareSlug) return res.status(200).json({ shareUrl: shareUrl(existing.shareSlug) });
      if ((await prisma.collectionPhoto.count({ where: { collectionId: id } })) === 0) return res.status(400).json({ error: "Add some photos first, then share it." });
      const { shareSlug } = await prisma.photoCollection.update({ where: { id }, data: { shareSlug: generateShareSlug(SLUG_LENGTH) }, select: { shareSlug: true } });
      await recordActivity(projectId, "SHARED_COLLECTION", existing.title);
      return res.status(200).json({ shareUrl: shareUrl(shareSlug) });
    }
    if (typeof req.body?.add === "boolean") {
      if (photoIds.length === 0) return res.status(400).json({ error: "Choose some photos first." });
      if (req.body.add) {
        const photos = await prisma.projectImage.findMany({ where: { id: { in: photoIds }, projectId, status: SEEN }, select: { id: true } });
        await prisma.collectionPhoto.createMany({ data: photos.map((photo) => ({ collectionId: id, photoId: photo.id })), skipDuplicates: true });
      } else {
        await prisma.collectionPhoto.deleteMany({ where: { collectionId: id, photoId: { in: photoIds } } });
      }
      return res.status(200).json({ ok: true });
    }
    const title = text("title");
    const problem = collectionTitleProblem(title);
    if (problem) return res.status(400).json({ error: problem });
    await prisma.photoCollection.update({ where: { id }, data: { title } });
    return res.status(200).json({ title });
  }

  if (req.method === "DELETE") {
    await prisma.photoCollection.deleteMany({ where: { id } });
    return res.status(200).json({ ok: true });
  }
  return res.status(405).json({ error: "Method not allowed" });
}
