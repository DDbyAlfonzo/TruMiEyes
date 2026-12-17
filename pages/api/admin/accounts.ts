import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import { listAdminAccounts, switchAdminAccount } from "../../../lib/adminAccounts";

/**
 * GET → the admin accounts this browser can switch between, including the one signed in.
 * POST { id } → switches to one of them.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return res.status(401).json({ error: "Please sign in again." });
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") return res.status(200).json(await listAdminAccounts(req, res, session.user.id));
  if (req.method === "POST") {
    // Reading the session renewed its cookie. Switching sets a different one, so that renewal is dropped.
    res.removeHeader("Set-Cookie");
    const id = typeof req.body?.id === "string" ? req.body.id : "";
    if (!(await switchAdminAccount(req, res, session.user.id, id))) return res.status(403).json({ error: "Sign in to that account again." });
    return res.status(200).json({ ok: true });
  }
  return res.status(405).json({ error: "Method not allowed" });
}
