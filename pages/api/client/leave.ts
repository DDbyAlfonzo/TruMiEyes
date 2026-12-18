import type { NextApiRequest, NextApiResponse } from "next";
import { getToken } from "next-auth/jwt";

/**
 * POST → ends a client's session by expiring its cookie. Sent as a client closes, minimises or leaves the tab.
 * Studio sessions are never touched here; they have their own idle sign-out.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();
  const token = await getToken({ req });
  if (token?.role === "CLIENT") {
    const expired = Object.keys(req.cookies)
      .filter((name) => /^(__Secure-)?next-auth\.session-token(\.\d+)?$/.test(name))
      .map((name) => `${name}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax${name.startsWith("__Secure-") ? "; Secure" : ""}`);
    if (expired.length) res.setHeader("Set-Cookie", expired);
  }
  res.setHeader("Cache-Control", "no-store");
  return res.status(204).end();
}
