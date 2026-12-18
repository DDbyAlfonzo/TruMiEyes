import NextAuth from "next-auth";

declare module "next-auth" {
  interface Session {
    user?: {
      id: string;
      role: "ADMIN" | "CLIENT";
      name?: string | null;
      email?: string | null;
      /** Set when they came in with a gallery's link and code: that session only opens that gallery. */
      galleryId?: string | null;
    };
  }
}
