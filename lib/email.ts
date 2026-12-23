import nodemailer from "nodemailer";

function createTransporter() {
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    // Trimmed, so a space or line break pasted with the password doesn't lock the app out.
    auth: { user: process.env.SMTP_USER?.trim(), pass: process.env.SMTP_PASS?.trim() },
    // Someone is waiting on the page while this sends, so give up quickly.
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
}

export function isEmailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

/** Names, titles and comments are typed by people, so they're never trusted as HTML. */
export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] as string);

type Content = {
  heading: string;
  gallery?: string | null;
  detail?: string | null;
  link: string;
  action: string;
  footnote?: string | null;
};

/** Email apps don't show SVG, so emails use a PNG of the logo from the app's own address. */
const emailLogoUrl = () => {
  const origin = process.env.NEXTAUTH_URL?.replace(/\/$/, "");
  return origin ? `${origin}/brand/logo-email.png` : null;
};

export function emailHtml({ heading, gallery, detail, link, action, footnote }: Content, logoUrl = emailLogoUrl()) {
  const text = (value: string) => escapeHtml(value).replace(/\n/g, "<br>");
  return `<!doctype html>
<html lang="en"><body style="margin:0;background:#FAFAF8;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#231F20;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #E7E5E0;border-radius:16px;padding:32px;">
    ${logoUrl
      ? `<img src="${escapeHtml(logoUrl)}" alt="TruMiEyes" width="120" height="37" style="display:block;margin:0 0 28px;border:0;height:auto;">`
      : `<p style="margin:0 0 24px;font-size:14px;letter-spacing:3px;">TRU<span style="color:#D22027;">MI</span>EYES</p>`}
    <h1 style="margin:0 0 8px;font-size:24px;line-height:1.3;font-weight:400;">${text(heading)}</h1>
    ${gallery ? `<p style="margin:0 0 20px;font-size:15px;color:#5F5E5A;">${text(gallery)}</p>` : ""}
    ${detail ? `<p style="margin:0 0 24px;padding:16px;background:#FAFAF8;border-radius:12px;font-size:15px;line-height:1.6;">${text(detail)}</p>` : ""}
    <p style="margin:24px 0 0;"><a href="${escapeHtml(link)}" style="display:inline-block;background:#D22027;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:14px 24px;border-radius:999px;">${text(action)}</a></p>
    ${footnote ? `<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#5F5E5A;">${text(footnote)}</p>` : ""}
  </div>
  <p style="max-width:520px;margin:16px auto 0;text-align:center;font-size:12px;color:#8A8884;">Sent by TruMiEyes Studio</p>
</body></html>`;
}

/** Header values can't hold line breaks. */
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

export const SENDER_NAME = "TruMiEyes Studio";

/**
 * Who hears about what:
 * - The studio inbox (George) gets everything about clients: comments, downloads, selections, photos sent,
 *   password resets. Other admins still see it in the app's notifications, but get no email.
 * - The technical inbox (Alfonzo) gets problems: emails that didn't send, failed jobs, storage errors.
 * STUDIO_INBOX and TECH_INBOX change them; an empty STUDIO_INBOX goes back to emailing every admin.
 */
export const studioCopyAddress = () =>
  (process.env.STUDIO_INBOX ?? process.env.STUDIO_COPY_EMAIL ?? "george@trumieyes.co.za").trim().toLowerCase();
export const techInbox = () => (process.env.TECH_INBOX ?? "ddbyalfonzo@gmail.com").trim().toLowerCase();

/**
 * Every email comes from "TruMiEyes", whichever account sends it. Gmail only sends from its own address,
 * so the address is SMTP_FROM's when it's the sending account's, and the sending account's otherwise.
 */
export function sender() {
  const user = process.env.SMTP_USER?.trim() || "";
  const configured = process.env.SMTP_FROM?.match(/<([^>]+)>/)?.[1] ?? process.env.SMTP_FROM?.trim() ?? "";
  const isGmail = /(^|\.)(gmail|googlemail)\.com$/i.test(process.env.SMTP_HOST || "") || /@(gmail|googlemail)\.com$/i.test(user);
  const address = configured.includes("@") && !(isGmail && configured.toLowerCase() !== user.toLowerCase()) ? configured : user;
  return { name: SENDER_NAME, address };
}

async function send(to: string, subject: string, content: Content) {
  if (!isEmailConfigured()) return false;
  // Loaded here, so code that only builds emails never needs the database.
  const { noteEmailResult } = await import("./emailHealth");
  try {
    await createTransporter().sendMail({
      from: sender(),
      to,
      subject: oneLine(subject),
      text: [content.heading, content.gallery, content.detail, `${content.action}: ${content.link}`, content.footnote].filter(Boolean).join("\n\n"),
      html: emailHtml(content),
    });
  } catch (error) {
    await noteEmailResult(false).catch(() => undefined);
    throw error;
  }
  await noteEmailResult(true).catch(() => undefined);
  return true;
}

export const sendActivityEmail = ({ to, ...content }: Content & { to: string }) =>
  send(to, content.gallery ? `${content.heading}: ${content.gallery}` : content.heading, content);

export const sendRequestChangesEmail = ({ to, projectTitle, message, link }: { to: string; projectTitle: string; message: string; link?: string }) =>
  send(to, `A few changes for ${projectTitle}`, {
    heading: "A few changes to your selection",
    gallery: projectTitle,
    detail: message,
    link: link || `${process.env.NEXTAUTH_URL?.replace(/\/$/, "") || ""}/login`,
    action: "Update your selection",
    footnote: link?.includes("/g/") ? "You may be asked for the 6-digit code that came with your link." : null,
  });

const lifetime = (hours: number) => (hours === 1 ? "one hour" : hours === 24 ? "24 hours" : `${hours} hours`);

export const sendPasswordResetEmail = ({ to, resetLink, hours = 1 }: { to: string; resetLink: string; hours?: number }) =>
  send(to, "Reset your TruMiEyes password", {
    heading: "Reset your password",
    detail: `This link works for ${lifetime(hours)}.`,
    link: resetLink,
    action: "Choose a new password",
    footnote: "If you didn't ask for this, you can ignore this email. Your password stays the same.",
  });

/** Sent when the studio resets someone's password for them. */
export const sendStudioResetEmail = ({ to, name, resetLink, hours }: { to: string; name?: string | null; resetLink: string; hours: number }) =>
  send(to, "Choose a new TruMiEyes password", {
    heading: name ? `Hi ${name.split(" ")[0]}, choose a new password` : "Choose a new password",
    detail: `TruMiEyes Studio has sent you a link to choose a new password. It works for ${lifetime(hours)}.`,
    link: resetLink,
    action: "Choose a new password",
    footnote: "Until you choose a new one, your current password still works. Didn't expect this? You can ignore this email.",
  });

/**
 * Tells the studio inbox that someone asked for a new password. The link itself only goes to its owner:
 * anyone holding it could set the password.
 */
export async function sendResetCopy({ email, byStudio }: { email: string; byStudio: boolean }) {
  const to = studioCopyAddress();
  if (!to || to === email.trim().toLowerCase()) return false;
  const origin = process.env.NEXTAUTH_URL?.replace(/\/$/, "") || "";
  return send(to, `Password reset for ${email}`, {
    heading: byStudio ? "A reset link was sent" : "Someone asked to reset their password",
    detail: `${email} ${byStudio ? "was sent" : "asked for"} a link to choose a new password, ${new Date().toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}.`,
    link: `${origin}/admin/users`,
    action: "Open people",
    footnote: "For safety, the reset link only goes to its owner. If this wasn't expected, you can stop them signing in from People.",
  });
}

/** A plain technical alert: no client wording, no branding beyond the header. */
export const sendTechEmail = ({ subject, detail }: { subject: string; detail: string }) => {
  const to = techInbox();
  if (!to) return Promise.resolve(false);
  const origin = process.env.NEXTAUTH_URL?.replace(/\/$/, "") || "";
  return send(to, `[TruMiEyes tech] ${subject}`, {
    heading: subject,
    detail,
    link: "https://vercel.com/dashboard",
    action: "Open Vercel logs",
    footnote: `From ${origin || "the app"}. Alerts for the same problem are sent at most once every 15 minutes; the full details are in the Vercel logs.`,
  });
};
