import crypto from "crypto";
import { prisma } from "./prisma";
import { hashResetToken } from "./resetToken";

/** Someone asking from the sign-in page is waiting for it; an invite from the studio may sit in an inbox for a day. */
export const RESET_LINK_HOURS = { self: 1, studio: 24 } as const;

/**
 * Makes a one-time link to choose a new password. Only the token's hash is stored, and any older link for
 * the same person stops working. The current password keeps working until a new one is chosen.
 */
export async function createResetLink(user: { id: string; email: string }, hours: number) {
  const origin = process.env.NEXTAUTH_URL?.replace(/\/$/, "");
  if (!origin) throw new Error("NEXTAUTH_URL isn't set.");
  const token = crypto.randomBytes(32).toString("hex");
  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
    prisma.passwordResetToken.create({
      data: { userId: user.id, token: hashResetToken(token), expiresAt: new Date(Date.now() + hours * 60 * 60 * 1000) },
    }),
  ]);
  return `${origin}/reset?token=${token}&email=${encodeURIComponent(user.email)}`;
}
