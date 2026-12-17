import type { NextApiRequest, NextApiResponse } from "next";
import { ApprovalStatus, ProjectStatus } from "@prisma/client";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { prisma } from "../../../lib/prisma";
import { askForChanges } from "../../../lib/askForChanges";
import { notifyClient } from "../../../lib/notify";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") {
    return res.status(401).json({ error: "Unauthorized" });
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const selectionId = typeof req.body.selectionId === "string" ? req.body.selectionId : "";
  const approvalStatus =
    typeof req.body.approvalStatus === "string" ? req.body.approvalStatus : "";
  const projectStatus = typeof req.body.projectStatus === "string" ? req.body.projectStatus : "";
  const requestMessage =
    typeof req.body.requestMessage === "string" ? req.body.requestMessage.trim() : "";
  if (!selectionId || !approvalStatus) {
    return res.status(400).json({ error: "Choose a selection and a valid approval status." });
  }

  const existingSelection = await prisma.clientSelection.findUnique({
    where: { id: selectionId },
    select: { id: true, projectId: true, approvalStatus: true },
  });
  if (!existingSelection) {
    return res.status(404).json({ error: "Selection not found." });
  }

  if (!(approvalStatus in ApprovalStatus) || (projectStatus && !(projectStatus in ProjectStatus))) {
    return res.status(400).json({ error: "Choose a valid status." });
  }

  const { projectId } = existingSelection;
  await prisma.clientSelection.update({
    where: { id: existingSelection.id },
    data: { approvalStatus: approvalStatus as ApprovalStatus },
  });

  let warning: string | null = null;
  if (projectStatus) {
    const project = await prisma.clientProject.update({
      where: { id: projectId },
      data: {
        status: projectStatus as ProjectStatus,
        requestMessage: projectStatus === "IN_REVIEW" ? requestMessage || null : null,
      },
      select: { title: true, shareSlug: true, accessCodeHash: true, client: { select: { email: true } } },
    });
    if (projectStatus === "IN_REVIEW" && requestMessage) {
      await prisma.projectRequestMessage.create({
        data: { projectId, authorId: session.user?.id as string, message: requestMessage },
      });
      warning = await askForChanges({ projectId, project, message: requestMessage });
    }
  }
  if (approvalStatus === "APPROVED" && existingSelection.approvalStatus !== "APPROVED") {
    await notifyClient({ type: "APPROVED", projectId });
  }

  return res.status(200).json({ approvalStatus, warning });
}
