import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth/[...nextauth]";
import { recordActivity } from "../../lib/activity";
import { prisma } from "../../lib/prisma";
import { canClientAccessProject } from "../../lib/workflowRules";

/** POST { projectId, photoId } or { projectId, shared: true } → notes a saved photo or a shared link, for the studio's activity list. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "CLIENT") return res.status(401).json({ error: "Please sign in again." });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const projectId = typeof req.body?.projectId === "string" ? req.body.projectId : "";
  const photoId = typeof req.body?.photoId === "string" ? req.body.photoId : "";
  const project = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { clientId: true, status: true, closesAt: true } });
  if (!project || !canClientAccessProject({ sessionUserId: session.user.id, projectClientId: project.clientId, projectStatus: project.status, closesAt: project.closesAt })) {
    return res.status(403).json({ error: "This gallery isn't available." });
  }

  if (req.body?.shared === true) {
    await recordActivity(projectId, "SHARED");
    return res.status(204).end();
  }
  const photo = await prisma.projectImage.findFirst({
    where: { id: photoId, projectId, downloadable: true, status: { in: ["CLIENT_REVIEW", "APPROVED"] } },
    select: { filename: true },
  });
  if (!photo) return res.status(400).json({ error: "Choose a photo." });
  await recordActivity(projectId, "DOWNLOADED", photo.filename);
  return res.status(204).end();
}
