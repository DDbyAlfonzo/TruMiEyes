import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth/[...nextauth]";
import { recordActivity } from "../../lib/activity";
import { prisma } from "../../lib/prisma";
import { getZipUrl } from "../../lib/storage";
import { canClientAccessProject } from "../../lib/workflowRules";

/** Cloudinary builds one zip from at most this many files. */
const ZIP_LIMIT = 1000;

/** POST { projectId } → link to a zip of every photo the client is allowed to download. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "CLIENT") return res.status(401).json({ error: "Please sign in again." });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const projectId = typeof req.body?.projectId === "string" ? req.body.projectId : "";
  const project = await prisma.clientProject.findUnique({
    where: { id: projectId },
    select: {
      title: true,
      clientId: true,
      status: true,
      images: { where: { status: { in: ["CLIENT_REVIEW", "APPROVED"] }, downloadable: true }, select: { imagePath: true } },
    },
  });
  if (
    !project ||
    !canClientAccessProject({ sessionUserId: session.user.id, projectClientId: project.clientId, projectStatus: project.status })
  ) {
    return res.status(403).json({ error: "This gallery isn't available." });
  }
  if (project.images.length === 0) return res.status(400).json({ error: "There are no photos to download yet." });
  if (project.images.length > ZIP_LIMIT) {
    return res.status(400).json({ error: "This gallery is too big to download in one go. Open a photo to save it." });
  }

  const url = getZipUrl(project.images.map((image) => image.imagePath), project.title);
  if (!url) return res.status(503).json({ error: "Download all isn't available right now. You can still save photos one by one." });
  await recordActivity(projectId, "DOWNLOADED_ALL");
  return res.status(200).json({ url });
}
