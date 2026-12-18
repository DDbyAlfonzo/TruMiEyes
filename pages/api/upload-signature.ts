import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "./auth/[...nextauth]";
import { prisma } from "../../lib/prisma";
import { signOriginalUpload } from "../../lib/originals";
import { signDirectUpload } from "../../lib/storage";
import { PROJECT_FOLDER, clientUploadFolder } from "../../lib/uploadRules";
import { canClientAccessProject } from "../../lib/workflowRules";

/**
 * POST { purpose: "project" | "client", projectId } → signed fields for a direct Cloudinary upload.
 * With { original: filename } the studio also gets a link to store the full-size file, when that's set up.
 * Admins upload to any gallery; clients only to their own, in a folder of its own.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.role) return res.status(401).json({ error: "Please sign in again." });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const purpose = req.body?.purpose;
  const projectId = typeof req.body?.projectId === "string" ? req.body.projectId : "";
  const project = projectId
    ? await prisma.clientProject.findUnique({ where: { id: projectId }, select: { clientId: true, status: true, closesAt: true } })
    : null;

  const allowed =
    purpose === "project"
      ? session.user.role === "ADMIN"
      : purpose === "client" &&
        session.user.role === "CLIENT" &&
        project !== null &&
        canClientAccessProject({
          sessionUserId: session.user.id,
          sessionGalleryId: session.user.galleryId,
          projectId,
          projectClientId: project.clientId,
          projectStatus: project.status,
          closesAt: project.closesAt,
        });
  if (!project || !allowed) return res.status(403).json({ error: "This gallery isn't available." });

  const signed = signDirectUpload(purpose === "project" ? PROJECT_FOLDER : clientUploadFolder(projectId));
  if (!signed) return res.status(503).json({ error: "Uploads aren't set up yet. Add the Cloudinary keys to the app's settings." });
  const original = purpose === "project" && typeof req.body?.original === "string" ? signOriginalUpload(projectId, req.body.original) : null;
  return res.status(200).json({ ...signed, original });
}
