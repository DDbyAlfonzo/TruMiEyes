import { recordActivity } from "./activity";
import { formatDay, toDateInput } from "./dueDate";
import { notifyClient, notifyStudio } from "./notify";
import { deleteOriginal } from "./originals";
import { prisma } from "./prisma";
import { removalDate, waitingFor, type RemovalState } from "./removal";
import { deleteStoredImage } from "./storage";
import { reportProblem } from "./techAlert";

/** Photos the client can save. */
const offered = { status: { in: ["CLIENT_REVIEW" as const, "APPROVED" as const] }, downloadable: true };
const AT_ONCE = 10;

export const keptUntil = (removeAt: Date) => `They stay in your gallery until ${formatDay(removeAt)}. Check that you've saved them all.`;

export async function getRemovalState(projectId: string): Promise<RemovalState> {
  const [project, total, saved, openRequests, openAlbums, leftPhotos, leftUploads] = await Promise.all([
    prisma.clientProject.findUniqueOrThrow({ where: { id: projectId }, select: { removeAt: true, keepPhotos: true, photosRemovedAt: true } }),
    prisma.projectImage.count({ where: { projectId, ...offered } }),
    prisma.projectImage.count({ where: { projectId, ...offered, savedAt: { not: null } } }),
    prisma.clientUpload.count({ where: { projectId, status: { not: "DONE" } } }),
    prisma.album.count({ where: { projectId, status: { not: "APPROVED" }, pages: { some: {} } } }),
    prisma.projectImage.count({ where: { projectId, imagePath: { not: "" } } }),
    prisma.clientUpload.count({ where: { projectId, imagePath: { not: "" } } }),
  ]);
  return {
    day: project.removeAt ? formatDay(project.removeAt) : null,
    date: toDateInput(project.removeAt),
    keep: project.keepPhotos,
    removedDay: project.photosRemovedAt ? formatDay(project.photosRemovedAt) : null,
    left: project.photosRemovedAt ? leftPhotos + leftUploads : 0,
    total,
    saved,
    openRequests,
    albumOpen: openAlbums > 0,
  };
}

/** Starts the countdown for a delivered gallery once the client has every photo and nothing is still being worked on. */
export async function startRemovalIfReady(projectId: string) {
  const project = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { status: true, removeAt: true, keepPhotos: true, photosRemovedAt: true } });
  if (!project || project.status !== "COMPLETED" || project.removeAt || project.keepPhotos || project.photosRemovedAt) return;
  if (waitingFor(await getRemovalState(projectId), "") !== null) return;

  const removeAt = removalDate();
  // Two downloads finishing together start it once.
  const { count } = await prisma.clientProject.updateMany({ where: { id: projectId, status: "COMPLETED", removeAt: null, keepPhotos: false, photosRemovedAt: null }, data: { removeAt } });
  if (count === 0) return;
  await recordActivity(projectId, "SAVED_ALL");
  await Promise.all([
    notifyClient({ type: "REMOVING", projectId, detail: keptUntil(removeAt), repeat: true }),
    notifyStudio({ type: "SAVED_ALL", projectId, detail: `They'll be removed after ${formatDay(removeAt)}. Open the gallery to keep them longer.` }),
  ]);
}

/** Notes photos the client saved. Only counts once the gallery is delivered, so saving proofs never starts the countdown. */
export async function notePhotosSaved(projectId: string, photoIds: string[]) {
  try {
    await prisma.projectImage.updateMany({ where: { projectId, id: { in: photoIds }, savedAt: null, project: { status: "COMPLETED" } }, data: { savedAt: new Date() } });
    await startRemovalIfReady(projectId);
  } catch (error) {
    // Never stops the download itself.
    reportProblem("[removal] Couldn't note saved photos", projectId, error);
  }
}

/** A photo the client hasn't saved appeared, so any countdown stops until they have it too. */
export const stopRemovalForNewPhotos = (projectId: string) => prisma.clientProject.updateMany({ where: { id: projectId }, data: { removeAt: null, photosRemovedAt: null } });

/**
 * Deletes a gallery's photo files for good and closes it. Picks, comments and activity stay. `dueBy` makes it only go
 * ahead if the date has still passed, in case the studio moved it a moment ago.
 * Files that can't be deleted are tried again the next morning.
 */
export async function removePhotos(projectId: string, { dueBy, until }: { dueBy?: Date; until: number }) {
  const now = new Date();
  const project = await prisma.clientProject.findUnique({ where: { id: projectId }, select: { closesAt: true, photosRemovedAt: true } });
  if (!project) return;
  const started = await prisma.clientProject.updateMany({
    where: { id: projectId, status: "COMPLETED", photosRemovedAt: null, ...(dueBy ? { removeAt: { lt: dueBy } } : {}) },
    data: { photosRemovedAt: now, removeAt: null, closesAt: project.closesAt && project.closesAt < now ? project.closesAt : now },
  });
  if (started.count === 0 && !project.photosRemovedAt) return;

  const [images, uploads, pages] = await Promise.all([
    prisma.projectImage.findMany({ where: { projectId, imagePath: { not: "" } }, select: { id: true, imagePath: true, originalKey: true } }),
    prisma.clientUpload.findMany({ where: { projectId, imagePath: { not: "" } }, select: { id: true, imagePath: true } }),
    prisma.albumPage.findMany({ where: { album: { projectId } }, select: { id: true, imagePath: true } }),
  ]);
  const jobs: (() => Promise<boolean>)[] = [
    ...images.map(({ id, imagePath, originalKey }) => async () => {
      const gone = await Promise.all([deleteStoredImage(imagePath), deleteOriginal(originalKey)]);
      if (!gone.every(Boolean)) return false;
      await prisma.projectImage.updateMany({ where: { id }, data: { imagePath: "", originalKey: null, originalBytes: null, status: "HIDDEN" } });
      return true;
    }),
    ...uploads.map(({ id, imagePath }) => async () => {
      if (!(await deleteStoredImage(imagePath))) return false;
      await prisma.clientUpload.updateMany({ where: { id }, data: { imagePath: "" } });
      return true;
    }),
    ...pages.map(({ id, imagePath }) => async () => {
      if (!(await deleteStoredImage(imagePath))) return false;
      await prisma.albumPage.deleteMany({ where: { id } });
      return true;
    }),
  ];
  for (let i = 0; i < jobs.length && Date.now() < until; i += AT_ONCE) {
    await Promise.all(jobs.slice(i, i + AT_ONCE).map((job) => job().catch((error) => (reportProblem("[removal] Failed", projectId, error), false))));
  }
  // The album is only its pages, so it goes with them. Approving it stays in the activity list.
  await prisma.album.deleteMany({ where: { projectId, pages: { none: {} } } });

  if (started.count > 0) {
    await recordActivity(projectId, "PHOTOS_REMOVED");
    await notifyStudio({ type: "PHOTOS_REMOVED", projectId, detail: "Their picks and comments are still here." });
  }
}
