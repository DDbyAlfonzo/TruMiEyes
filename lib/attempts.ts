import { createHash } from "crypto";
export { clientIp } from "./clientIp";
import { MAX_ACCESS_ATTEMPTS } from "./galleryAccessRules";
import { prisma } from "./prisma";

export const ATTEMPT_WINDOW_MINUTES = 15;
/** Wrong passwords from one place for one account. */
export const MAX_SIGN_INS = 5;
/** Wrong passwords for one account from anywhere, so switching networks doesn't buy endless guesses. */
export const MAX_SIGN_INS_PER_ACCOUNT = 30;
export const MAX_RESET_EMAILS = 3;
export const TOO_MANY_SIGN_INS = "TOO_MANY_SIGN_INS";

const hashed = (...parts: string[]) => createHash("sha256").update(parts.join("\n")).digest("hex");

/** Counts this try before it's checked, so a burst of guesses at once can't slip past. */
async function countTry(key: string, max: number) {
  const since = new Date(Date.now() - ATTEMPT_WINDOW_MINUTES * 60_000);
  await prisma.attemptCount.deleteMany({ where: { key, windowStart: { lt: since } } });
  const save = () => prisma.attemptCount.upsert({ where: { key }, create: { key }, update: { count: { increment: 1 } }, select: { count: true } });
  const { count } = await save().catch(save);
  return count <= max;
}

const signInKeys = (email: string, ip: string) => ({ here: hashed("sign-in", email, ip), account: hashed("sign-in", email) });

export async function canTrySignIn(email: string, ip: string) {
  const { here, account } = signInKeys(email, ip);
  return (await countTry(here, MAX_SIGN_INS)) && (await countTry(account, MAX_SIGN_INS_PER_ACCOUNT));
}

export async function clearSignInTries(email: string, ip: string) {
  const { here, account } = signInKeys(email, ip);
  await prisma.attemptCount.deleteMany({ where: { key: { in: [here, account] } } });
}

export const canRequestReset = (email: string) => countTry(hashed("reset", email), MAX_RESET_EMAILS);
/** One reminder per gallery per window, so a double tap sends one email. */
export const canSendReminder = (projectId: string) => countTry(hashed("reminder", projectId), 1);
export const canTryInvite = (ip: string) => countTry(hashed("invite", ip), MAX_SIGN_INS);

/** Old counts are useless after the window, so they're cleared as people sign in. */
export const clearOldTries = () =>
  prisma.attemptCount.deleteMany({ where: { windowStart: { lt: new Date(Date.now() - 24 * 60 * 60_000) } } });
/** One technical alert per problem per window, so a burst of the same error sends one email. */
export const canSendTechAlert = (label: string) => countTry(hashed("tech", label), 1);

/**
 * Gallery codes: each guess is counted in one step before the code is checked, so guesses sent all at once
 * still get MAX_ACCESS_ATTEMPTS in total per gallery per window, not that many each.
 */
const galleryCodeKey = (slug: string) => hashed("gallery-code", slug);
export const canTryGalleryCode = (slug: string) => countTry(galleryCodeKey(slug), MAX_ACCESS_ATTEMPTS);
export const clearGalleryCodeTries = (slug: string) => prisma.attemptCount.deleteMany({ where: { key: galleryCodeKey(slug) } });
