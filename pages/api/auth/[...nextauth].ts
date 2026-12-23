import type { NextApiRequest, NextApiResponse } from "next";
import NextAuth, { type NextAuthOptions } from "next-auth";
import { getToken } from "next-auth/jwt";
import CredentialsProvider from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { TOO_MANY_SIGN_INS, canTryGalleryCode, canTrySignIn, clearGalleryCodeTries, clearOldTries, clearSignInTries, clientIp } from "../../../lib/attempts";
import { forgetAdminAccounts, listAdminAccounts } from "../../../lib/adminAccounts";
import { isSessionOver } from "../../../lib/idle";
import { prisma } from "../../../lib/prisma";
import {
  canOpenGalleryByLink,
  isAccessLocked,
  isValidAccessCodeFormat,
  isValidShareSlug,
  nextFailedAccessState,
  normalizeAccessCode,
} from "../../../lib/galleryAccess";

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) return null;
        const email = credentials.email.trim().toLowerCase();
        const ip = clientIp(req?.headers);
        // The sign-in page turns this code into a message.
        if (!(await canTrySignIn(email, ip))) throw new Error(TOO_MANY_SIGN_INS);
        const user = await prisma.user.findUnique({ where: { email } });
        if (!user || !user.active) return null;
        const isValid = await compare(credentials.password, user.passwordHash);
        if (!isValid) return null;
        await clearSignInTries(email, ip);
        await clearOldTries();
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        };
      },
    }),
    // Clients open a shared gallery with its link + 6-digit code — no account password needed.
    // A successful code signs them in as the gallery's client, so all existing access rules apply.
    CredentialsProvider({
      id: "gallery",
      name: "Gallery code",
      credentials: {
        slug: { label: "Gallery", type: "text" },
        code: { label: "Code", type: "text" },
      },
      async authorize(credentials) {
        const slug = credentials?.slug;
        const code = normalizeAccessCode(credentials?.code);
        if (!isValidShareSlug(slug) || !isValidAccessCodeFormat(code)) return null;

        const project = await prisma.clientProject.findUnique({
          where: { shareSlug: slug },
          include: { client: true },
        });
        if (!project || !project.accessCodeHash || !canOpenGalleryByLink(project.status, project.closesAt)) return null;
        if (project.client?.role !== "CLIENT" || !project.client.active) return null;
        if (isAccessLocked(project.accessLockedUntil)) return null;
        // Counted before checking, so a burst of guesses at once can't get past the limit.
        if (!(await canTryGalleryCode(slug))) return null;

        const isValid = await compare(code, project.accessCodeHash);
        if (!isValid) {
          const next = nextFailedAccessState(project.accessFailedAttempts);
          await prisma.clientProject.update({
            where: { id: project.id },
            data: { accessFailedAttempts: next.attempts, accessLockedUntil: next.lockedUntil },
          });
          return null;
        }

        await clearGalleryCodeTries(slug);
        if (project.accessFailedAttempts > 0 || project.accessLockedUntil) {
          await prisma.clientProject.update({
            where: { id: project.id },
            data: { accessFailedAttempts: 0, accessLockedUntil: null },
          });
        }

        return {
          id: project.client.id,
          email: project.client.email,
          name: project.client.name,
          role: project.client.role,
          // The code is for this gallery, so the session only opens this gallery.
          galleryId: project.id,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        token.role = (user as any).role;
        token.uid = (user as any).id;
        // Cleared on any other sign-in, so an email and password always opens the whole account.
        token.galleryId = (user as any).galleryId ?? null;
        token.seen = token.since = Date.now();
        return token;
      }
      if (isSessionOver(token)) {
        delete token.role;
        delete token.uid;
        return token;
      }
      // Only the page saying someone is there counts. Background checks, like the bell's, don't keep a session alive.
      if (trigger === "update" || token.seen === undefined) token.seen = Date.now();
      token.since ??= Date.now();
      // Re-check the account on every session read, so removing or deactivating someone (or changing
      // their role) takes effect straight away instead of when their cookie expires.
      if (token.uid) {
        const account = await prisma.user.findUnique({
          where: { id: token.uid as string },
          select: { active: true, role: true, passwordChangedAt: true },
        });
        // A password reset signs out every session that began before it, wherever it is.
        const resetSince = account?.passwordChangedAt && Number(token.since) < account.passwordChangedAt.getTime();
        if (account?.active && !resetSince) {
          token.role = account.role;
        } else {
          delete token.role;
          delete token.uid;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).role = token.role;
        (session.user as any).id = token.uid;
        (session.user as any).galleryId = (token.galleryId as string | null | undefined) ?? null;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
};

/** An admin signing in to a second account keeps the first to switch back to. Signing out, or in from scratch, forgets them all. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const action = Array.isArray(req.query.nextauth) ? req.query.nextauth[0] : "";
  if (req.method === "POST") {
    const token = action === "callback" ? await getToken({ req, secret: process.env.NEXTAUTH_SECRET }) : null;
    if (token?.role === "ADMIN" && token.uid && !isSessionOver(token)) await listAdminAccounts(req, res, token.uid as string);
    else if (action === "signout" || action === "callback") forgetAdminAccounts(res);
  }
  return NextAuth(req, res, authOptions);
}
