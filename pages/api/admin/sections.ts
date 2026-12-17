import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { prisma } from "../../../lib/prisma";
import { MAX_SECTIONS, MAX_SECTION_TITLE } from "../../../lib/sections";

const ids = (value: unknown) => (Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string"))] : []);

/**
 * POST   { projectId, title } → adds a section at the end.
 * PATCH  { id, title } → renames it. { projectId, order: [ids] } → reorders. { projectId, photoIds, sectionId | null } → moves photos.
 * DELETE { id } → removes the section. Its photos stay in the gallery.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return res.status(401).json({ error: "Please sign in again." });

  const text = (key: string) => (typeof req.body?.[key] === "string" ? (req.body[key] as string).trim() : "");
  const title = text("title");
  const titleError = !title ? "Give the section a name." : title.length > MAX_SECTION_TITLE ? `Keep the name under ${MAX_SECTION_TITLE} characters.` : null;

  if (req.method === "POST") {
    const projectId = text("projectId");
    if (titleError) return res.status(400).json({ error: titleError });
    const result = await prisma.$transaction(async (tx) => {
      // Locks the gallery, so two sections added at once don't get the same place.
      const [gallery] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "ClientProject" WHERE "id" = ${projectId} FOR UPDATE`;
      if (!gallery) return "missing" as const;
      const sections = await tx.gallerySection.findMany({ where: { projectId }, select: { title: true, position: true } });
      if (sections.length >= MAX_SECTIONS) return "full" as const;
      if (sections.some((section) => section.title.toLowerCase() === title.toLowerCase())) return "same" as const;
      return tx.gallerySection.create({ data: { projectId, title, position: Math.max(-1, ...sections.map((section) => section.position)) + 1 }, select: { id: true, title: true } });
    });
    if (result === "missing") return res.status(404).json({ error: "Gallery not found." });
    if (result === "full") return res.status(400).json({ error: `A gallery can have up to ${MAX_SECTIONS} sections.` });
    if (result === "same") return res.status(409).json({ error: "There's already a section with that name." });
    return res.status(201).json(result);
  }

  if (req.method === "PATCH") {
    const projectId = text("projectId");
    if (Array.isArray(req.body?.order)) {
      const order = ids(req.body.order);
      const sections = await prisma.gallerySection.findMany({ where: { projectId }, select: { id: true } });
      if (sections.length !== order.length || sections.some((section) => !order.includes(section.id))) {
        return res.status(409).json({ error: "The sections changed. Refresh the page and try again." });
      }
      await prisma.$transaction(order.map((id, position) => prisma.gallerySection.update({ where: { id }, data: { position } })));
      return res.status(200).json({ ok: true });
    }
    if (Array.isArray(req.body?.photoIds)) {
      const photoIds = ids(req.body.photoIds);
      const sectionId = req.body.sectionId === null ? null : text("sectionId");
      if (photoIds.length === 0) return res.status(400).json({ error: "Choose some photos first." });
      if (sectionId !== null && !(await prisma.gallerySection.findFirst({ where: { id: sectionId, projectId }, select: { id: true } }))) {
        return res.status(404).json({ error: "That section is gone. Refresh the page." });
      }
      const { count } = await prisma.projectImage.updateMany({ where: { id: { in: photoIds }, projectId }, data: { sectionId } });
      return res.status(200).json({ count });
    }
    if (titleError) return res.status(400).json({ error: titleError });
    const { count } = await prisma.gallerySection.updateMany({ where: { id: text("id") }, data: { title } });
    if (count === 0) return res.status(404).json({ error: "That section is gone. Refresh the page." });
    return res.status(200).json({ title });
  }

  if (req.method === "DELETE") {
    await prisma.gallerySection.deleteMany({ where: { id: text("id") } });
    return res.status(200).json({ ok: true });
  }
  return res.status(405).json({ error: "Method not allowed" });
}
