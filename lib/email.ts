import nodemailer from "nodemailer";

function createTransporter() {
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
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

export function emailHtml({ heading, gallery, detail, link, action, footnote }: Content) {
  const text = (value: string) => escapeHtml(value).replace(/\n/g, "<br>");
  return `<!doctype html>
<html lang="en"><body style="margin:0;background:#FAFAF8;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#231F20;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #E7E5E0;border-radius:16px;padding:32px;">
    <p style="margin:0 0 24px;font-size:14px;letter-spacing:3px;">TRU<span style="color:#D22027;">MI</span>EYES</p>
    <h1 style="margin:0 0 8px;font-size:24px;line-height:1.3;font-weight:400;">${text(heading)}</h1>
    ${gallery ? `<p style="margin:0 0 20px;font-size:15px;color:#5F5E5A;">${text(gallery)}</p>` : ""}
    ${detail ? `<p style="margin:0 0 24px;padding:16px;background:#FAFAF8;border-radius:12px;font-size:15px;line-height:1.6;">${text(detail)}</p>` : ""}
    <p style="margin:24px 0 0;"><a href="${escapeHtml(link)}" style="display:inline-block;background:#D22027;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:14px 24px;border-radius:999px;">${text(action)}</a></p>
    ${footnote ? `<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#5F5E5A;">${text(footnote)}</p>` : ""}
  </div>
</body></html>`;
}

/** Header values can't hold line breaks. */
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

async function send(to: string, subject: string, content: Content) {
  if (!isEmailConfigured()) return false;
  await createTransporter().sendMail({
    from: process.env.SMTP_FROM || "TruMiEyes <no-reply@trumieyes.co.za>",
    to,
    subject: oneLine(subject),
    text: [content.heading, content.gallery, content.detail, `${content.action}: ${content.link}`, content.footnote].filter(Boolean).join("\n\n"),
    html: emailHtml(content),
  });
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

export const sendPasswordResetEmail = ({ to, resetLink }: { to: string; resetLink: string }) =>
  send(to, "Reset your TruMiEyes password", {
    heading: "Reset your password",
    detail: "This link works for one hour.",
    link: resetLink,
    action: "Choose a new password",
    footnote: "If you didn't ask for this, you can ignore this email. Your password stays the same.",
  });
