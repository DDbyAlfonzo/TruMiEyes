/**
 * The same inbox can be written many ways: case, a +tag, and for Gmail any dots.
 * Comparing this form catches a client account that is really an admin's own inbox.
 */
export function inboxKey(email: string) {
  const [rawUser = "", rawDomain = ""] = email.trim().toLowerCase().split("@");
  const domain = rawDomain === "googlemail.com" ? "gmail.com" : rawDomain;
  let user = rawUser.split("+")[0];
  if (domain === "gmail.com") user = user.replace(/\./g, "");
  return `${user}@${domain}`;
}

export const ADMIN_INBOX_ERROR = "That email belongs to a studio account. Use the client's own email, so the gallery shows their name.";
