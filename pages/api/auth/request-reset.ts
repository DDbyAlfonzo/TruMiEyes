import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "../../../lib/prisma";
import { isEmailConfigured, sendPasswordResetEmail, sendResetCopy } from "../../../lib/email";
import { canRequestReset } from "../../../lib/attempts";
import { RESET_LINK_HOURS, createResetLink } from "../../../lib/passwordReset";
import { reportProblem } from "../../../lib/techAlert";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!email) {
    return res.status(400).json({ error: "Enter your email address to request a reset link." });
  }

  if (!process.env.NEXTAUTH_URL || !isEmailConfigured()) {
    return res.status(503).json({
      error: "Password reset is unavailable until email delivery is configured.",
    });
  }

  // Same answer either way, so nobody can use this to find out who has an account.
  if (!(await canRequestReset(email))) return res.status(200).json({ success: true });

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.active) {
    return res.status(200).json({ success: true });
  }

  const resetLink = await createResetLink(user, RESET_LINK_HOURS.self);
  try {
    await sendPasswordResetEmail({ to: email, resetLink, hours: RESET_LINK_HOURS.self });
    await sendResetCopy({ email, byStudio: false });
  } catch (error) {
    reportProblem("[SMTP] request-reset error", error);
  }

  return res.status(200).json({ success: true });
}
