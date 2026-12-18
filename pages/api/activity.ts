import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth/[...nextauth]";
import { recordActivity } from "../../lib/activity";
import { prisma } from "../../lib/prisma";
import { canClientAccessProject } from "../../lib/workflowRules";

/** POST { projectId, shared: true } → notes a shared link, for the studio's activity list. Saved photos are noted by the download itself. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "CLIENT") return res.status(401).json({ error: "Please sign in again." });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const projectId = typeof req.body?.projectId === "string" ? req.body.projectId : "";
  const project = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { clientId: true, status: true, closesAt: true } });
  if (!project || !canClientAccessProject({ sessionUserId: session.user.id, sessionGalleryId: session.user.galleryId, projectId, projectClientId: project.clientId, projectStatus: project.status, closesAt: project.closesAt })) {
    return res.status(403).json({ error: "This gallery isn't available." });
  }

  if (req.body?.shared !== true) return res.status(400).json({ error: "Nothing to note." });
  await recordActivity(projectId, "SHARED");
  return res.status(204).end();
}
