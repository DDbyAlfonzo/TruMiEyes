import { prisma } from "./prisma";
import { inboxKey } from "./clientEmail";

/** True when this email reaches the same inbox as an admin account. */
export async function isAdminInbox(email: string) {
  const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { email: true } });
  const key = inboxKey(email);
  return admins.some((admin) => inboxKey(admin.email) === key);
}
