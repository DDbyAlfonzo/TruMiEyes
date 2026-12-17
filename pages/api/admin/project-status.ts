import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { daysUntil, formatDay } from "../../../lib/dueDate";
import { prisma } from "../../../lib/prisma";
import { askForChanges } from "../../../lib/askForChanges";
import { notifyClient } from "../../../lib/notify";
import type { AppProjectStatus } from "../../../lib/workflowRules";

const STATUSES = new Set<AppProjectStatus>(["DRAFT", "SHARED", "IN_REVIEW", "APPROVED", "COMPLETED"]);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") {
    return res.status(401).json({ error: "Unauthorized" });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const projectId = typeof req.body.projectId === "string" ? req.body.projectId : "";
  const status = typeof req.body.status === "string" ? req.body.status : "";
  const requestMessage =
    typeof req.body.requestMessage === "string" ? req.body.requestMessage.trim() : "";
  if (!projectId || !status) {
    return res.status(400).json({ error: "Choose a project and a valid status." });
  }
  if (!STATUSES.has(status as AppProjectStatus)) {
    return res.status(400).json({ error: "Choose a valid status." });
  }
  const before = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { status: true, clientId: true } });
  if (!before) return res.status(404).json({ error: "Gallery not found." });
  if (status !== "DRAFT" && !before.clientId) return res.status(409).json({ error: "Choose a client before you share this gallery." });

  // Saved photos count from delivery, so what they saved while choosing doesn't start the countdown to removal.
  if (status === "COMPLETED" && before.status !== "COMPLETED") await prisma.projectImage.updateMany({ where: { projectId }, data: { savedAt: null } });
  const project = await prisma.clientProject.update({
    where: { id: projectId },
    data: {
      ...(before.status !== status ? { removeAt: null } : {}),
      status: status as AppProjectStatus,
      requestMessage: status === "IN_REVIEW" ? requestMessage || null : null,
    },
    select: { title: true, dueAt: true, shareSlug: true, accessCodeHash: true, client: { select: { email: true } } },
  });

  let warning: string | null = null;
  if (status === "IN_REVIEW" && requestMessage) {
    await prisma.projectRequestMessage.create({
      data: { projectId, authorId: session.user?.id as string, message: requestMessage },
    });
    warning = await askForChanges({ projectId, project, message: requestMessage });
  } else if (before.status !== status) {
    if (before.status === "DRAFT") {
      const due = project.dueAt && daysUntil(project.dueAt) >= 0 ? `Please send your selection by ${formatDay(project.dueAt)}.` : null;
      await notifyClient({ type: "SHARED", projectId, detail: due });
    }
    else if (status === "APPROVED") await notifyClient({ type: "APPROVED", projectId });
    else if (status === "COMPLETED") await notifyClient({ type: "DELIVERED", projectId });
  }

  return res.status(200).json({ status, warning });
}
