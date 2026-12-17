import { createHash } from "crypto";
import type { IncomingMessage, ServerResponse } from "http";
import { decode, encode, getToken } from "next-auth/jwt";
import { PASSWORD_DAYS } from "./idle";
import { prisma } from "./prisma";

/**
 * The admin accounts that have signed in on this browser, so a studio admin can move between them. It's an encrypted
 * cookie that page code can't read, and it's no use without being signed in as an admin: every switch checks that first.
 * An account drops off a week after its password was last typed (see idle.ts), when its password changes, or when it
 * stops being an active admin. Signing out, by hand or after an hour away, forgets them all.
 */
const SECURE = Boolean(process.env.NEXTAUTH_URL?.startsWith("https://") || process.env.VERCEL);
const SESSION_COOKIE = `${SECURE ? "__Secure-" : ""}next-auth.session-token`;
const ACCOUNTS_COOKIE = `${SECURE ? "__Secure-" : ""}trumi-admins`;
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const REMEMBER_MS = PASSWORD_DAYS * 24 * 60 * 60_000;
/** Keeps the list from being mistaken for a session, or the other way round. */
const SALT = "trumi-admin-accounts";
const MAX_ACCOUNTS = 8;

type Remembered = { id: string; at: number; mark: string };
type Admin = { id: string; name: string | null; email: string; passwordHash: string };
export type AdminAccount = { id: string; name: string | null; email: string; current: boolean };
type Request = IncomingMessage & { cookies: Partial<Record<string, string>> };

const secret = () => process.env.NEXTAUTH_SECRET as string;
/** Changes with the password, without giving anything away about it. */
const markOf = (admin: Admin) => createHash("sha256").update(`${admin.id}:${admin.passwordHash}`).digest("base64url").slice(0, 22);

/** Adds to any cookies already being set. */
export function addCookie(res: ServerResponse, name: string, value: string, seconds: number) {
  const before = res.getHeader("Set-Cookie");
  const cookie = `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${SECURE ? "; Secure" : ""}`;
  res.setHeader("Set-Cookie", [...(Array.isArray(before) ? before : before ? [String(before)] : []), cookie]);
}

export const forgetAdminAccounts = (res: ServerResponse) => addCookie(res, ACCOUNTS_COOKIE, "", 0);

async function readRemembered(req: Request): Promise<Remembered[]> {
  try {
    const data = await decode({ token: req.cookies[ACCOUNTS_COOKIE], secret: secret(), salt: SALT });
    return Array.isArray(data?.list) ? (data.list as Remembered[]) : [];
  } catch {
    // Expired or not ours.
    return [];
  }
}

/** The remembered admins that still count, with the one signed in now added. Saves the tidied list. */
async function load(req: Request, res: ServerResponse, currentId: string) {
  const now = Date.now();
  const remembered = (await readRemembered(req)).filter((item) => now - item.at < REMEMBER_MS);
  const admins = await prisma.user.findMany({
    where: { id: { in: [currentId, ...remembered.map((item) => item.id)] }, role: "ADMIN", active: true },
    select: { id: true, name: true, email: true, passwordHash: true },
  });
  const list = remembered.filter((item) => admins.some((admin) => admin.id === item.id && markOf(admin) === item.mark));
  const current = admins.find((admin) => admin.id === currentId);
  // Dated by when its password was typed, so being remembered never outlasts that.
  const session = await getToken({ req: req as Parameters<typeof getToken>[0]["req"], secret: secret() });
  const at = session?.uid === currentId && session.since ? session.since : now;
  const others = list.filter((item) => item.id !== currentId);
  const kept = [...others, ...(current ? [{ id: currentId, at, mark: markOf(current) }] : [])].slice(-MAX_ACCOUNTS).sort((a, b) => a.at - b.at);
  addCookie(res, ACCOUNTS_COOKIE, await encode({ token: { list: kept }, secret: secret(), salt: SALT, maxAge: SESSION_SECONDS }), SESSION_SECONDS);
  return kept.map((item) => ({ ...(admins.find((admin) => admin.id === item.id) as Admin), at: item.at }));
}

export async function listAdminAccounts(req: Request, res: ServerResponse, currentId: string): Promise<AdminAccount[]> {
  return (await load(req, res, currentId)).map(({ id, name, email }) => ({ id, name, email, current: id === currentId }));
}

/** Signs this browser in as another remembered admin. False when they need to sign in again. */
export async function switchAdminAccount(req: Request, res: ServerResponse, currentId: string, nextId: string) {
  const next = (await load(req, res, currentId)).find((admin) => admin.id === nextId);
  if (!next) return false;
  const token = await encode({ token: { name: next.name, email: next.email, sub: next.id, role: "ADMIN", uid: next.id, seen: Date.now(), since: next.at }, secret: secret(), maxAge: SESSION_SECONDS });
  addCookie(res, SESSION_COOKIE, token, SESSION_SECONDS);
  return true;
}
