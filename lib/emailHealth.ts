import { prisma } from "./prisma";

const KEY = "health:email-failed";
/** How long one failed email keeps the health check red, unless an email gets through first. */
export const EMAIL_FAILURE_HOURS = 24;

/** Remembers whether the last email got through, so the health check can tell when email is broken. */
export async function noteEmailResult(sent: boolean) {
  if (sent) {
    await prisma.attemptCount.deleteMany({ where: { key: KEY } });
    return;
  }
  const now = new Date();
  await prisma.attemptCount.upsert({ where: { key: KEY }, create: { key: KEY, windowStart: now }, update: { windowStart: now, count: { increment: 1 } } });
}

/** True when the last email failed within the last day. */
export async function isEmailFailing() {
  const failed = await prisma.attemptCount.findUnique({ where: { key: KEY }, select: { windowStart: true } });
  return Boolean(failed && Date.now() - failed.windowStart.getTime() < EMAIL_FAILURE_HOURS * 3_600_000);
}
