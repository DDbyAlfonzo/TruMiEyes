import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { recordActivity } from "../../../lib/activity";
import { canSendReminder } from "../../../lib/attempts";
import { daysUntil, formatDay } from "../../../lib/dueDate";
import { notifyClient } from "../../../lib/notify";
import { pickRulesText } from "../../../lib/pickRules";
import { prisma } from "../../../lib/prisma";
import { isSelectionLocked } from "../../../lib/workflowRules";

/** POST { projectId } → reminds the client to send their selection, now. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return res.status(401).json({ error: "Please sign in again." });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const projectId = typeof req.body?.projectId === "string" ? req.body.projectId : "";
  const gallery = await prisma.clientProject.findUnique({
    where: { id: projectId },
    select: { status: true, dueAt: true, photoMinimum: true, photoLimit: true, selections: { select: { approvalStatus: true } } },
  });
  if (!gallery) return res.status(404).json({ error: "Gallery not found." });
  if (gallery.status === "DRAFT") return res.status(400).json({ error: "Share the gallery first. The client can't see it yet." });
  if (gallery.status === "APPROVED" || gallery.status === "COMPLETED" || gallery.selections.some((selection) => isSelectionLocked(selection.approvalStatus, gallery.status))) {
    return res.status(400).json({ error: "They've already sent their selection." });
  }
  if (!(await canSendReminder(projectId))) return res.status(429).json({ error: "You reminded them a moment ago. Give them some time." });

  const when = gallery.dueAt && daysUntil(gallery.dueAt) >= 0 ? `Please send your selection by ${formatDay(gallery.dueAt)}.` : "Please send your selection when you're ready.";
  const rules = pickRulesText(gallery);
  const emailed = await notifyClient({ type: "REMINDER", projectId, detail: rules ? `${rules}. ${when}` : when, repeat: true });
  await recordActivity(projectId, "REMINDED");
  return res.status(200).json({ emailed });
}
