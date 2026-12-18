import { prisma } from "./prisma";
import { reportProblem } from "./techAlert";

export type ActivityType = "OPENED" | "DOWNLOADED" | "DOWNLOADED_ALL" | "SHARED" | "REMINDED" | "SHARED_COLLECTION" | "ALBUM_CHANGES" | "ALBUM_APPROVED" | "SAVED_ALL" | "PHOTOS_REMOVED";

/** Coming back within this time, or refreshing, is the same visit. */
const VISIT_MINUTES = 30;

/** Never throws: keeping a record mustn't stop the client seeing their photos. */
export async function recordActivity(projectId: string, type: ActivityType, detail?: string | null) {
  try {
    if (type === "OPENED") {
      const recent = await prisma.galleryActivity.findFirst({
        where: { projectId, type, createdAt: { gt: new Date(Date.now() - VISIT_MINUTES * 60_000) } },
        select: { id: true },
      });
      if (recent) return;
    }
    await prisma.galleryActivity.create({ data: { projectId, type, detail: detail?.slice(0, 200) || null } });
  } catch (error) {
    reportProblem("[activity] Failed", type, projectId, error);
  }
}
