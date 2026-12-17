import NextAuth from "next-auth";

declare module "next-auth" {
  interface Session {
    user?: {
      id: string;
      role: "ADMIN" | "CLIENT";
      name?: string | null;
      email?: string | null;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: "ADMIN" | "CLIENT";
    uid?: string;
    /** Last activity and last password, in milliseconds (see lib/idle.ts). */
    seen?: number;
    since?: number;
  }
}
