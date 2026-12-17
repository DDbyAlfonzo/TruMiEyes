import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../../lib/prisma";
import { recordActivity } from "../../../lib/activity";
import { daysUntil, formatDay } from "../../../lib/dueDate";
import { notifyClient, notifyStudio } from "../../../lib/notify";
import { pickRulesText } from "../../../lib/pickRules";
import { REMOVAL_NOTICE_DAYS } from "../../../lib/removal";
import { keptUntil, removePhotos } from "../../../lib/removalServer";
import { CLOSING_DAYS, isClosingSoon, reminderFor } from "../../../lib/reminders";

export const config = { maxDuration: 60 };

const DAY = 24 * 60 * 60_000;

/**
 * Runs every morning (see vercel.json). Each reminder is claimed in the database before it's sent, so
 * running this twice, or someone opening the address, never sends one twice. It returns nothing private.
 * Set CRON_SECRET in hosting to refuse everyone but Vercel.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: "Unauthorized" });
  res.setHeader("Cache-Control", "no-store");

  // Nobody wants a reminder in the middle of the night.
  const hour = (new Date().getUTCHours() + 2) % 24;
  if (process.env.NODE_ENV === "production" && process.env.REMINDERS_ANY_TIME !== "true" && (hour < 7 || hour >= 20)) return res.status(200).json({ ok: true });

  const now = Date.now();
  /** Leaves time to answer before the host stops this. Whatever is left is done tomorrow. */
  const stopAt = now + 45_000;
  const galleries = await prisma.clientProject.findMany({
    where: {
      status: { in: ["SHARED", "IN_REVIEW"] },
      OR: [{ closesAt: null }, { closesAt: { gte: new Date(now) } }],
      dueAt: { gte: new Date(now - 15 * DAY), lte: new Date(now + 5 * DAY) },
    },
    select: {
      id: true,
      status: true,
      dueAt: true,
      remindClient: true,
      photoMinimum: true,
      photoLimit: true,
      selections: { select: { approvalStatus: true } },
    },
  });

  for (const gallery of galleries) {
    const dueAt = gallery.dueAt as Date;
    const sent = gallery.status !== "IN_REVIEW" && gallery.selections.some((selection) => selection.approvalStatus !== "PENDING");
    const kind = reminderFor(dueAt, now);
    if (sent || !kind || (kind !== "OVERDUE" && !gallery.remindClient)) continue;

    const claimed = await prisma.galleryReminder.createMany({ data: [{ projectId: gallery.id, kind, dueAt }], skipDuplicates: true });
    if (claimed.count === 0) continue;

    if (kind === "OVERDUE") await notifyStudio({ type: "OVERDUE", projectId: gallery.id, detail: `The date was ${formatDay(dueAt)}.` });
    else {
      const when = kind === "LAST_DAY" ? "Today is the last day to send your selection." : `Please send your selection by ${formatDay(dueAt)}.`;
      const rules = pickRulesText(gallery);
      await notifyClient({ type: "REMINDER", projectId: gallery.id, detail: rules ? `${rules}. ${when}` : when, repeat: true });
      await recordActivity(gallery.id, "REMINDED");
    }
  }
  const closing = await prisma.clientProject.findMany({
    where: { status: { not: "DRAFT" }, closesAt: { gte: new Date(now), lte: new Date(now + (CLOSING_DAYS + 1) * DAY) } },
    select: { id: true, closesAt: true },
  });
  for (const gallery of closing) {
    const closesAt = gallery.closesAt as Date;
    if (!isClosingSoon(closesAt, now)) continue;
    const claimed = await prisma.galleryReminder.createMany({ data: [{ projectId: gallery.id, kind: "CLOSING", dueAt: closesAt }], skipDuplicates: true });
    if (claimed.count > 0) {
      await notifyClient({ type: "CLOSING", projectId: gallery.id, detail: `You can open it until ${formatDay(closesAt)}. Save your photos before then.`, repeat: true });
    }
  }

  const leaving = await prisma.clientProject.findMany({
    where: { status: "COMPLETED", removeAt: { gte: new Date(now), lte: new Date(now + (REMOVAL_NOTICE_DAYS + 1) * DAY) } },
    select: { id: true, removeAt: true },
  });
  for (const gallery of leaving) {
    const removeAt = gallery.removeAt as Date;
    if (daysUntil(removeAt, now) > REMOVAL_NOTICE_DAYS) continue;
    const claimed = await prisma.galleryReminder.createMany({ data: [{ projectId: gallery.id, kind: "REMOVAL", dueAt: removeAt }], skipDuplicates: true });
    if (claimed.count > 0) await notifyClient({ type: "REMOVING", projectId: gallery.id, detail: keptUntil(removeAt), repeat: true });
  }

  // Last, so a slow delete never holds up a reminder. Includes files that couldn't be deleted on an earlier day.
  const due = await prisma.clientProject.findMany({
    where: {
      status: "COMPLETED",
      OR: [
        { photosRemovedAt: null, removeAt: { lt: new Date(now) } },
        { photosRemovedAt: { not: null }, OR: [{ images: { some: { imagePath: { not: "" } } } }, { uploads: { some: { imagePath: { not: "" } } } }, { album: { pages: { some: {} } } }] },
      ],
    },
    select: { id: true },
  });
  for (const gallery of due) {
    if (Date.now() > stopAt) break;
    await removePhotos(gallery.id, { dueBy: new Date(now), until: stopAt });
  }
  return res.status(200).json({ ok: true });
}
