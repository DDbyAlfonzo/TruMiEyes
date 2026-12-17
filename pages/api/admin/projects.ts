import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { DUE_DATE_ERROR, parseDueDate, toDateInput } from "../../../lib/dueDate";
import { parsePickRules } from "../../../lib/pickRules";
import { deleteOriginal } from "../../../lib/originals";
import { prisma } from "../../../lib/prisma";
import { MAX_LOCATION, parseShootDate, parseShootType } from "../../../lib/shoots";
import { deleteStoredImage } from "../../../lib/storage";

/** Deleting a big gallery removes every file, which can take a while. */
export const config = { maxDuration: 60 };

const MAX_TITLE = 120;
const MAX_DESCRIPTION = 400;
const DELETE_AT_ONCE = 20;

/**
 * POST   { title, description, shootDate, shootType, location, photoMinimum, photoLimit, dueDate, remindClient, closeDate, clientId? } → creates
 *          a draft gallery. It can get its client later (see gallery-client.ts).
 * PATCH  { projectId, and the same details } → changes its details.
 * DELETE { projectId, title } → deletes it with everything in it. The name is checked, so it can't happen by accident.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (req.method === "GET") {
    const projects = await prisma.clientProject.findMany({
      select: {
        id: true,
        title: true,
        status: true,
        createdAt: true,
        client: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return res.status(200).json(projects);
  }

  const text = (key: string) => (typeof req.body?.[key] === "string" ? (req.body[key] as string).trim() : "");
  const title = text("title");
  const description = text("description");

  if (req.method === "POST" || req.method === "PATCH") {
    if (!title) return res.status(400).json({ error: "Give the gallery a name." });
    if (title.length > MAX_TITLE) return res.status(400).json({ error: `Keep the name under ${MAX_TITLE} characters.` });
    if (description.length > MAX_DESCRIPTION) return res.status(400).json({ error: `Keep the message under ${MAX_DESCRIPTION} characters.` });
    const rules = parsePickRules(req.body?.photoMinimum, req.body?.photoLimit);
    if (typeof rules === "string") return res.status(400).json({ error: rules });
    const current = req.method === "PATCH" ? await prisma.clientProject.findUnique({ where: { id: text("projectId") }, select: { dueAt: true, closesAt: true } }) : null;
    if (req.method === "PATCH" && !current) return res.status(404).json({ error: "Gallery not found." });
    // A date that has passed may stay while other details change.
    const dueAt = parseDueDate(req.body?.dueDate, current?.dueAt ?? null);
    if (dueAt === undefined) return res.status(400).json({ error: DUE_DATE_ERROR });
    const closesAt = parseDueDate(req.body?.closeDate, current?.closesAt ?? null);
    if (closesAt === undefined) return res.status(400).json({ error: `For the closing date: ${DUE_DATE_ERROR}` });
    if (closesAt && dueAt && closesAt < dueAt) return res.status(400).json({ error: "The gallery can't close before the date they choose by." });
    const shootDate = parseShootDate(req.body?.shootDate);
    if (shootDate === undefined) return res.status(400).json({ error: "Check the date of the shoot." });
    const shootType = parseShootType(req.body?.shootType);
    if (shootType === undefined) return res.status(400).json({ error: "Choose a type from the list." });
    const location = text("location");
    if (location.length > MAX_LOCATION) return res.status(400).json({ error: `Keep the location under ${MAX_LOCATION} characters.` });
    const data = { title, description: description || null, shootDate, shootType, location: location || null, ...rules, dueAt, closesAt, remindClient: req.body?.remindClient !== false };

    if (req.method === "POST") {
      const client = text("clientId") ? await prisma.user.findFirst({ where: { id: text("clientId"), role: "CLIENT" }, select: { id: true } }) : null;
      if (text("clientId") && !client) return res.status(404).json({ error: "Choose a client for this gallery." });
      return res.status(201).json(await prisma.clientProject.create({ data: { ...data, clientId: client?.id ?? null }, select: { id: true } }));
    }

    const { count } = await prisma.clientProject.updateMany({ where: { id: text("projectId") }, data });
    if (count === 0) return res.status(404).json({ error: "Gallery not found." });
    return res.status(200).json({ ...data, shootDate: toDateInput(shootDate), dueAt: undefined, closesAt: undefined, dueDate: toDateInput(dueAt), closeDate: toDateInput(closesAt) });
  }

  if (req.method === "DELETE") {
    const projectId = text("projectId");
    const project = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { title: true } });
    if (!project) return res.status(404).json({ error: "That gallery is already gone." });
    if (project.title.trim() !== title) return res.status(400).json({ error: "That isn't the gallery's name." });

    const files = await prisma.$transaction(async (tx) => {
      const [images, uploads, pages] = await Promise.all([
        tx.projectImage.findMany({ where: { projectId }, select: { imagePath: true, originalKey: true } }),
        tx.clientUpload.findMany({ where: { projectId }, select: { imagePath: true } }),
        tx.albumPage.findMany({ where: { album: { projectId } }, select: { imagePath: true } }),
      ]);
      await tx.photoFavorite.deleteMany({ where: { galleryId: projectId } });
      await tx.photoComment.deleteMany({ where: { galleryId: projectId } });
      await tx.photoLabel.deleteMany({ where: { galleryId: projectId } });
      await tx.selectedImage.deleteMany({ where: { selection: { projectId } } });
      await tx.clientSelection.deleteMany({ where: { projectId } });
      await tx.clientUpload.deleteMany({ where: { projectId } });
      await tx.projectImage.deleteMany({ where: { projectId } });
      await tx.projectLayout.deleteMany({ where: { projectId } });
      await tx.projectNote.deleteMany({ where: { projectId } });
      await tx.projectRequestMessage.deleteMany({ where: { projectId } });
      await tx.clientProject.delete({ where: { id: projectId } });
      return [
        ...[...images, ...uploads, ...pages].map((item) => () => deleteStoredImage(item.imagePath)),
        ...images.map((item) => () => deleteOriginal(item.originalKey)),
      ];
    }, { timeout: 20_000 });

    for (let i = 0; i < files.length; i += DELETE_AT_ONCE) {
      await Promise.all(files.slice(i, i + DELETE_AT_ONCE).map((remove) => remove()));
    }
    return res.status(200).json({ deleted: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
