import type { NextApiRequest, NextApiResponse } from "next";
import { isEmailConfigured } from "../../lib/email";
import { isEmailFailing } from "../../lib/emailHealth";
import { prisma } from "../../lib/prisma";

/**
 * GET → { ok, database, email } for the hourly outside check (.github/workflows/health.yml).
 * It runs apart from the app's own email, so it still raises the alarm when email is what broke.
 * Answers yes or no only: no details, names or errors.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  res.setHeader("Cache-Control", "no-store");
  const database = await prisma.$queryRaw`SELECT 1`.then(() => true, () => false);
  const email = database && isEmailConfigured() && !(await isEmailFailing().catch(() => true));
  const ok = database && email;
  return res.status(ok ? 200 : 503).json({ ok, database, email });
}
